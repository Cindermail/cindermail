import { verifyKey } from "discord-interactions";
import { createDiscordAdapter } from "./adapters/discord/index.ts";
import { createTelegramAdapter } from "./adapters/telegram/index.ts";
import { handleTelegramWebhookRequest } from "./adapters/telegram/webhook.ts";
import { createSlackAdapter } from "./adapters/slack/index.ts";
import { handleSlackCommandRequest, handleSlackInteractionRequest } from "./adapters/slack/webhook.ts";
import {
  buildCommandConfig,
  dropNoneValues,
  limitsFor,
  normalizePublicUrl,
  type CommandConfig,
} from "./core/config.ts";
import { handleInteraction, type DiscordInteraction } from "./adapters/discord/interactions.ts";
import {
  backfillShortIds,
  createAddress,
  deleteExpiredWebviewMessages,
  getCounters,
  getWebviewMessage,
  type Counters,
} from "./core/db.ts";
import { createDispatcher } from "./core/dispatch.ts";
import { handleInboundEmail, type InboxContext, type WebviewContext } from "./core/email.ts";
import { inboxKey, purgeDeleted, purgeInbox } from "./core/inbox.ts";
import { createR2BlobStore } from "./storage/r2.ts";
import { deleteExpiredSessions, handleInboxRequest } from "./web/inbox-api.ts";
import { sendExpiryWarnings } from "./core/expiry-warning.ts";
import { checkHealth, type Health } from "./core/health.ts";
import type { CreateAddressFn } from "./core/commands.ts";
import type { MailAdapter } from "./core/types.ts";
import { isWebviewId } from "./core/webview.ts";
import { renderCounterPage } from "./counter-page.ts";
import { renderWebviewPage } from "./webview-page.ts";
import { createMailtmAddress } from "./receivers/mailtm/address.ts";
import { runMailtmCleanup } from "./receivers/mailtm/cleanup.ts";
import { pollOnce } from "./receivers/mailtm/poller.ts";
import { createD1Executor } from "./storage/d1.ts";
import pkg from "../package.json";

// One Worker, two modes, picked by whether DISPOSABLE_DOMAIN is set:
//
//   set   -> your own domain. Mail arrives through Email Routing's catch-all
//            hitting email() below. Needs DNS and a zone.
//   unset -> no domain. Addresses come from the Cindermail public API and
//            their API is polled on a cron instead, no domain, no DNS, no
//            Email Routing. email() is never invoked because nothing routes
//            mail here.
//
// Everything else (commands, storage, delivery, cleanup, the status page) is
// identical between them, which is why this is a runtime branch rather than
// two entrypoints to keep in sync.
export interface Env {
  DB: D1Database;
  // Optional: leave unset to run without a domain.
  DISPOSABLE_DOMAIN?: string;
  ADAPTERS: string;
  DISCORD_TOKEN: string;
  DISCORD_PUBLIC_KEY: string;
  DISCORD_APPLICATION_ID: string;
  // Only needed if ADAPTERS includes "telegram". Used both to deliver
  // outbound mail/reminders to Telegram users, and (if you're pointing
  // Telegram's webhook at this Worker rather than a separate one -- see
  // docs/telegram-adapter.md) to reply to commands.
  TELEGRAM_BOT_TOKEN?: string;
  // Only needed if you're handling the Telegram webhook on this Worker.
  // Unused if you deploy src/telegram-worker.ts separately instead.
  TELEGRAM_WEBHOOK_SECRET?: string;
  // Only needed if ADAPTERS includes "slack". Used both to deliver outbound
  // mail/reminders to Slack users and to reply to slash commands.
  SLACK_BOT_TOKEN?: string;
  // Verifies incoming slash command requests are really from Slack.
  SLACK_SIGNING_SECRET?: string;
  // Public origin of this Worker ("https://mail.example.com"), used to
  // build "View full email" links. Unset means the webview is off for the
  // whole deployment regardless of anyone's /webview setting: a link needs
  // a hostname, and the email() handler has no request to infer one from.
  PUBLIC_URL?: string;
  // The web inbox needs both: a bucket for stored mail and a secret to
  // encrypt it with. Missing either, nothing is ever stored.
  INBOX?: R2Bucket;
  INBOX_KEY?: string;
  // Sign-in for the web inbox page, from the Discord application's OAuth2 tab.
  DISCORD_CLIENT_SECRET?: string;
  // Optional overrides for core/config.ts defaults, see
  // docs/configuration.md for the full list of accepted vars.
  [key: string]: unknown;
}

// Matches the daily schedule in wrangler.jsonc. Every other cron that fires
// is the frequent no-domain poll, which no-ops immediately in domain mode.
const CLEANUP_CRON = "0 3 * * *";

// Cloudflare doesn't cache a Worker's own responses at the edge, so the
// Cache-Control header on /counters alone never stopped a request from
// reaching D1. Memoized per isolate instead: public, display-only numbers.
const COUNTERS_TTL_MS = 5 * 60 * 1000;
let countersMemo: { at: number; value: Counters } | null = null;

// Health checks call out to the chat platforms, so a public endpoint must not
// run them on every hit.
const HEALTH_TTL_MS = 60 * 1000;
let healthMemo: { at: number; value: Health } | null = null;

// Interaction and slash-command payloads are a few KB. Refuse anything far
// larger before buffering it, since the body is read before it can be
// authenticated.
const MAX_SIGNED_BODY_BYTES = 64 * 1024;

function usesOwnDomain(env: Env): boolean {
  return !!env.DISPOSABLE_DOMAIN && env.DISPOSABLE_DOMAIN.trim() !== "";
}

function webviewContext(env: Env): WebviewContext | undefined {
  const baseUrl = normalizePublicUrl(env.PUBLIC_URL);
  return baseUrl ? { baseUrl } : undefined;
}

async function inboxContext(env: Env, config: CommandConfig): Promise<InboxContext | undefined> {
  if (!env.INBOX || !env.INBOX_KEY) {
    return undefined;
  }
  return {
    db: createD1Executor(env.DB),
    blobs: createR2BlobStore(env.INBOX),
    key: await inboxKey(env.INBOX_KEY),
    allowed: async (owner) => (await limitsFor(config, owner)).inbox,
  };
}

// Where a new address comes from is the only thing that differs between the
// two modes. createMailtmAddress already has the right shape; createAddress
// needs the domain bound in.
function createAddressFor(env: Env): CreateAddressFn {
  const domain = env.DISPOSABLE_DOMAIN;
  return usesOwnDomain(env)
    ? (executor, owner, ttl, permanent, note) => createAddress(executor, owner, domain as string, ttl, permanent, note)
    : createMailtmAddress;
}

function buildAdapters(env: Env): MailAdapter[] {
  const enabled = env.ADAPTERS.split(",").map((s) => s.trim());
  const adapters: MailAdapter[] = [];
  if (enabled.includes("discord")) {
    adapters.push(createDiscordAdapter(env.DISCORD_TOKEN));
  }
  if (enabled.includes("telegram") && env.TELEGRAM_BOT_TOKEN) {
    adapters.push(createTelegramAdapter(env.TELEGRAM_BOT_TOKEN));
  }
  if (enabled.includes("slack") && env.SLACK_BOT_TOKEN) {
    adapters.push(createSlackAdapter(env.SLACK_BOT_TOKEN));
  }
  return adapters;
}

// The Worker, built so another project can depend on this one and adjust
// command settings per deployment (for example a per-owner address cap)
// without copying any of it. `extend` runs per request because it usually
// needs env, such as the database.
export function createWorker(extend?: (env: Env) => Partial<CommandConfig>) {
  return {
    async fetch(request: Request, rawEnv: Env, ctx?: ExecutionContext): Promise<Response> {
      // Any command may have torched something, so the stored mail behind it
      // is erased right after the reply rather than at the nightly run.
      if (request.method === "POST" && rawEnv.INBOX && ctx) {
        const bucket = rawEnv.INBOX;
        ctx.waitUntil(
          new Promise((resolve) => setTimeout(resolve, 3000))
            .then(() => purgeDeleted({ db: createD1Executor(rawEnv.DB), blobs: createR2BlobStore(bucket) }))
            .catch((err) => console.warn(`inbox purge skipped: ${err instanceof Error ? err.message : String(err)}`))
        );
      }
      const env = dropNoneValues(rawEnv);
      const url = new URL(request.url);

      if (request.method === "GET" && url.pathname === "/") {
        return new Response(renderCounterPage(pkg.version), {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "X-Content-Type-Options": "nosniff",
            // The page is one inline <style>, one inline <script> and a
            // same-origin fetch to /counters; nothing else is allowed to load.
            "Content-Security-Policy":
              "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          },
        });
      }

      if (request.method === "POST" && url.pathname === "/telegram-webhook") {
        return handleTelegramWebhookRequest(request, env, createD1Executor(env.DB), extend?.(env));
      }

      if (request.method === "POST" && url.pathname === "/slack/commands") {
        return handleSlackCommandRequest(request, env, createD1Executor(env.DB), extend?.(env));
      }

      if (request.method === "POST" && url.pathname === "/slack/interactions") {
        return handleSlackInteractionRequest(request, env, createD1Executor(env.DB));
      }

      // /v/<id> is the page, /v/<id>/data the sealed body it fetches. Neither
      // is authenticated beyond the unguessable id, which is all the id is
      // worth: without the key from the link's fragment, the ciphertext is
      // noise, and the fragment never arrives here.
      if (request.method === "GET" && url.pathname.startsWith("/v/")) {
        const rest = url.pathname.slice("/v/".length);
        const wantsData = rest.endsWith("/data");
        const id = wantsData ? rest.slice(0, -"/data".length) : rest;
        if (!isWebviewId(id)) {
          return new Response("not found", { status: 404 });
        }

        if (!wantsData) {
          return new Response(renderWebviewPage(), {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "X-Content-Type-Options": "nosniff",
              "Referrer-Policy": "no-referrer",
              // Inherited by the sandboxed iframe holding the email, which is
              // what blocks the sender's remote images and trackers from
              // loading. img-src allows data: so inlined images still render.
              "Content-Security-Policy":
                "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; font-src data:; frame-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
              // A webview link is a bearer token in a URL. Keep it out of
              // every cache between here and the browser.
              "Cache-Control": "no-store",
            },
          });
        }

        const sealed = await getWebviewMessage(createD1Executor(env.DB), id);
        if (!sealed) {
          // 410 rather than 404 so the page can tell "expired, that was
          // expected" from "never existed".
          return new Response("gone", { status: 410, headers: { "Cache-Control": "no-store" } });
        }
        return Response.json(
          { iv: sealed.iv, ct: sealed.ciphertext },
          { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } }
        );
      }

      // 503 when anything is down, so an outside uptime monitor can alert on
      // the status code alone.
      if (request.method === "GET" && url.pathname === "/health") {
        const now = Date.now();
        if (!healthMemo || now - healthMemo.at > HEALTH_TTL_MS) {
          healthMemo = { at: now, value: await checkHealth(createD1Executor(env.DB), env) };
        }
        return Response.json(healthMemo.value, {
          status: healthMemo.value.status === "ok" ? 200 : 503,
          headers: { "Cache-Control": "no-store" },
        });
      }

      if (url.pathname === "/inbox" || url.pathname.startsWith("/inbox/")) {
        const config = buildCommandConfig(env as Record<string, string | undefined>, extend?.(env));
        const inbox = await inboxContext(env, config);
        if (!inbox || !env.DISCORD_CLIENT_SECRET) {
          return new Response("The web inbox isn't set up on this deployment.", { status: 404 });
        }
        return handleInboxRequest(
          request,
          {
            inbox,
            config,
            createAddress: createAddressFor(env),
            oauth: { clientId: env.DISCORD_APPLICATION_ID, clientSecret: env.DISCORD_CLIENT_SECRET },
          },
          ctx
        );
      }

      if (request.method === "GET" && url.pathname === "/counters") {
        const now = Date.now();
        if (!countersMemo || now - countersMemo.at > COUNTERS_TTL_MS) {
          countersMemo = { at: now, value: await getCounters(createD1Executor(env.DB)) };
        }
        const counters = countersMemo.value;
        // Public and unauthenticated, and the user count is a full scan of the
        // addresses table. Cache so hammering this can't run up D1 reads; the
        // page's own client-side cache only hits this every 30 minutes at
        // most anyway, so nothing here needs to be fresher.
        return Response.json(counters, {
          // Counts only, so another page (a separate status site) may read them.
          headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" },
        });
      }

      if (request.method === "POST" && url.pathname === "/interactions") {
        const signature = request.headers.get("X-Signature-Ed25519");
        const timestamp = request.headers.get("X-Signature-Timestamp");
        if (!signature || !timestamp) {
          return new Response("missing signature headers", { status: 401 });
        }
        if (Number(request.headers.get("Content-Length") ?? 0) > MAX_SIGNED_BODY_BYTES) {
          return new Response("payload too large", { status: 413 });
        }
        const rawBody = await request.text();

        const isValid = await verifyKey(rawBody, signature, timestamp, env.DISCORD_PUBLIC_KEY);
        if (!isValid) {
          return new Response("invalid request signature", { status: 401 });
        }
        // verifyKey proves Discord signed this, not when. Same 5-minute window
        // the Slack handler enforces, so a captured request can't be replayed.
        if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
          return new Response("stale request", { status: 401 });
        }

        let interaction: DiscordInteraction;
        try {
          interaction = JSON.parse(rawBody) as DiscordInteraction;
        } catch {
          return new Response("malformed interaction payload", { status: 400 });
        }

        if (interaction.type === 1) {
          return Response.json({ type: 1 });
        }

        if (interaction.type === 2 || interaction.type === 3) {
          const db = createD1Executor(env.DB);
          const config = buildCommandConfig(env as Record<string, string | undefined>, extend?.(env));
          const result = await handleInteraction(interaction, db, createAddressFor(env), config);
          return Response.json(result);
        }

        return new Response("unsupported interaction type", { status: 400 });
      }

      return new Response("not found", { status: 404 });
    },

    async email(message: ForwardableEmailMessage, rawEnv: Env): Promise<void> {
      const env = dropNoneValues(rawEnv);
      const db = createD1Executor(env.DB);
      const dispatcher = createDispatcher(buildAdapters(env));
      await handleInboundEmail(
        { to: message.to, from: message.from, raw: message.raw },
        db,
        dispatcher,
        webviewContext(env),
        await inboxContext(env, buildCommandConfig(env as Record<string, string | undefined>, extend?.(env)))
      );
    },

    async scheduled(event: ScheduledEvent, rawEnv: Env): Promise<void> {
      const env = dropNoneValues(rawEnv);
      const db = createD1Executor(env.DB);

      // Not gated on this Worker's own DISPOSABLE_DOMAIN: a public-API-backed
      // address can exist in this same database even when this Worker is in
      // domain mode, created by another adapter (e.g. the Telegram Worker)
      // that's independently in no-domain mode. pollOnce already no-ops cheaply
      // when there's nothing public-API-backed to poll, so there's no benefit to
      // skipping the call based on a setting that no longer tells you whether
      // any row actually needs it.
      if (event.cron !== CLEANUP_CRON) {
        const config = buildCommandConfig(env as Record<string, string | undefined>, extend?.(env));
        await pollOnce(db, createDispatcher(buildAdapters(env)), webviewContext(env), await inboxContext(env, config));
        return;
      }

      // Before the cleanup below, so an address can't be deleted in the same
      // run that was about to warn about it. Only reaches owners who opted in
      // via /remind, and never throws, so a reminder failure can't stop
      // cleanup from running.
      await sendExpiryWarnings(db, createDispatcher(buildAdapters(env)));

      // Convenience only, so a failure is logged and never allowed to stop the
      // cleanup below.
      try {
        await backfillShortIds(db);
      } catch (err) {
        console.warn(`short id backfill skipped: ${err instanceof Error ? err.message : String(err)}`);
      }

      // Stored inbox mail that nothing can see anymore: torched, expired,
      // deleted or past its time.
      if (env.INBOX) {
        try {
          await purgeInbox({ db, blobs: createR2BlobStore(env.INBOX) });
        } catch (err) {
          console.warn(`inbox purge skipped: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      try {
        await deleteExpiredSessions(db);
      } catch (err) {
        console.warn(`session cleanup skipped: ${err instanceof Error ? err.message : String(err)}`);
      }

      // Sealed webview bodies past their week. Same best-effort treatment as
      // the backfill above: a deployment that hasn't applied migration 0009
      // has no table here, and that must not cost it the address cleanup.
      try {
        await deleteExpiredWebviewMessages(db);
      } catch (err) {
        console.warn(`webview cleanup skipped: ${err instanceof Error ? err.message : String(err)}`);
      }

      // Same reasoning as the poll above: runMailtmCleanup handles both kinds
      // of row in one pass (it deletes each mailbox on the API's side first
      // for public-API-backed rows, which plain deleteExpiredAndRevoked can't
      // do, then runs that and deleteStaleRateLimits regardless), so it's a
      // strict superset of the domain-only path rather than an alternative
      // to it.
      await runMailtmCleanup(db);
    },
  };
}

export default createWorker();
