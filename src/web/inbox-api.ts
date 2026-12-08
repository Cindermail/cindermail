// The web inbox's server side: Discord sign-in, sessions, and a small JSON
// API. Every change goes through the same functions, limits and rate limits
// as the bot's commands, and acts only for the signed-in Discord user.
import {
  BAD_EXPIRY_MESSAGE,
  capExpiry,
  type CreateAddressFn,
  MAX_NOTE_LENGTH,
  overExpiryCapMessage,
  parseExpiry,
} from "../core/commands.ts";
import { limitsFor, type CommandConfig } from "../core/config.ts";
import {
  countActiveAddresses,
  deleteWebviewMessagesForOwner,
  extendAddress,
  getExpiryReminderPreference,
  getWebviewPreference,
  listActiveAddresses,
  revokeAddress,
  revokeAllAddresses,
  setAddressNote,
  setExpiryReminderPreference,
  setWebviewPreference,
} from "../core/db.ts";
import {
  clearInbox,
  deleteInboxMessage,
  getInboxSettings,
  INBOX_MAX_BYTES,
  inboxUsage,
  type Inbox,
  listInbox,
  purgeDeleted,
  readInboxAttachment,
  readInboxMessage,
  setInboxSettings,
} from "../core/inbox.ts";
import { checkAndIncrement } from "../core/ratelimit.ts";
import type { SqlExecutor } from "../core/storage.ts";
import type { OwnerRef } from "../core/types.ts";
import { renderInboxPage } from "./inbox-page.ts";

export interface InboxWebDeps {
  inbox: Inbox;
  config: CommandConfig;
  createAddress: CreateAddressFn;
  oauth: { clientId: string; clientSecret: string };
  fetcher?: typeof fetch;
}

export const SESSION_COOKIE = "__Host-cm_session";
const STATE_COOKIE = "__Host-cm_state";
const SESSION_SECONDS = 7 * 86400;

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const randomToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");

function cookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) {
      return value.join("=");
    }
  }
  return undefined;
}

const setCookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

export async function createSession(
  db: SqlExecutor,
  owner: OwnerRef,
  name: string,
  avatar: string | null = null
): Promise<string> {
  const token = randomToken();
  await db.run(
    `INSERT INTO web_sessions (token_hash, owner_type, owner_id, name, avatar, expires_at) VALUES (?, ?, ?, ?, ?, ?)`,
    await sha256(token),
    owner.type,
    owner.id,
    name,
    avatar,
    Math.floor(Date.now() / 1000) + SESSION_SECONDS
  );
  return token;
}

export async function deleteExpiredSessions(db: SqlExecutor): Promise<void> {
  await db.run(`DELETE FROM web_sessions WHERE expires_at <= ?`, Math.floor(Date.now() / 1000));
}

async function session(
  db: SqlExecutor,
  request: Request
): Promise<{ owner: OwnerRef; name: string; avatar: string | null; hash: string } | null> {
  const token = cookie(request, SESSION_COOKIE);
  if (!token) {
    return null;
  }
  const hash = await sha256(token);
  const row = await db.first<{ owner_type: string; owner_id: string; name: string; avatar: string | null }>(
    `SELECT owner_type, owner_id, name, avatar FROM web_sessions WHERE token_hash = ? AND expires_at > ?`,
    hash,
    Math.floor(Date.now() / 1000)
  );
  return row && { owner: { type: row.owner_type, id: row.owner_id }, name: row.name, avatar: row.avatar, hash };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

const redirect = (location: string, cookies: string[] = []) => {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const value of cookies) {
    headers.append("Set-Cookie", value);
  }
  return new Response(null, { status: 302, headers });
};

function login(request: Request, deps: InboxWebDeps): Response {
  const state = randomToken();
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({
    client_id: deps.oauth.clientId,
    response_type: "code",
    scope: "identify",
    redirect_uri: `${new URL(request.url).origin}/inbox/callback`,
    state,
  }).toString();
  return redirect(url.toString(), [setCookie(STATE_COOKIE, state, 600)]);
}

// The state cookie ties the callback to a login this browser started. The
// Discord token is used once, to learn the user's id, and thrown away.
async function callback(request: Request, deps: InboxWebDeps): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== cookie(request, STATE_COOKIE)) {
    return redirect("/inbox?error=signin");
  }
  const fetcher = deps.fetcher ?? fetch;
  const tokenResponse = await fetcher("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: deps.oauth.clientId,
      client_secret: deps.oauth.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: `${url.origin}/inbox/callback`,
    }),
  });
  if (!tokenResponse.ok) {
    return redirect("/inbox?error=signin");
  }
  const { access_token } = (await tokenResponse.json()) as { access_token: string };
  const userResponse = await fetcher("https://discord.com/api/v10/users/@me", {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (!userResponse.ok) {
    return redirect("/inbox?error=signin");
  }
  const user = (await userResponse.json()) as { id: string; username: string; avatar?: string | null };
  // Only a well-formed hash becomes a URL; anything else means no picture.
  const avatar = /^(a_)?[0-9a-f]{32}$/.test(user.avatar ?? "")
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`
    : null;
  const token = await createSession(deps.inbox.db, { type: "discord", id: user.id }, user.username, avatar);
  return redirect("/inbox", [setCookie(SESSION_COOKIE, token, SESSION_SECONDS), setCookie(STATE_COOKIE, "", 0)]);
}

async function state(deps: InboxWebDeps, owner: OwnerRef, name: string, avatar: string | null) {
  const { db } = deps.inbox;
  const limits = await limitsFor(deps.config, owner);
  if (!limits.inbox) {
    return { name, avatar, allowed: false };
  }
  const settings = await getInboxSettings(db, owner);
  const addresses = await listActiveAddresses(db, owner);
  return {
    name,
    avatar,
    allowed: true,
    settings: {
      ...settings,
      remind: await getExpiryReminderPreference(db, owner),
      webview: await getWebviewPreference(db, owner),
      webviewAvailable: deps.config.webviewAvailable,
    },
    quota: limits.maxActiveAddresses,
    usage: { ...(await inboxUsage(db, owner)), max: INBOX_MAX_BYTES },
    addresses: addresses.map((a) => ({
      address: a.address,
      id: a.short_id,
      note: a.note,
      permanent: a.permanent === 1,
      expiresAt: a.expires_at,
    })),
    messages: await listInbox(deps.inbox, owner),
  };
}

type Action = { type?: string; address?: string; note?: string; days?: number; id?: string; value?: boolean };

// Same buckets as the bot, so the web isn't a way around a command's limit.
const RATE_KEY: Record<string, string> = {
  new: "new",
  note: "note",
  extend: "extend",
  torch: "torch",
  torchAll: "torch",
  remind: "remind",
  webview: "webview",
};

async function act(deps: InboxWebDeps, owner: OwnerRef, body: Action): Promise<{ ok: boolean; message: string }> {
  const { db } = deps.inbox;
  const fail = (message: string) => ({ ok: false, message });
  const done = (message: string) => ({ ok: true, message });
  const type = String(body.type);

  const key = Object.hasOwn(RATE_KEY, type) ? RATE_KEY[type]! : undefined;
  const limit = key ? deps.config.rateLimits[key] : undefined;
  if (key && limit && !(await checkAndIncrement(db, owner.type, owner.id, key, limit.windowSeconds, limit.maxCount))) {
    return fail("Rate limited, try again shortly.");
  }

  const limits = await limitsFor(deps.config, owner);
  const address = typeof body.address === "string" ? body.address : "";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, MAX_NOTE_LENGTH) : "";
  const expiry = () => {
    const parsed = parseExpiry(Number.isInteger(body.days) ? body.days! : -1, deps.config.addressTtlSeconds);
    return parsed && { parsed, allowed: capExpiry(parsed, limits.maxExpiryDays, false) };
  };

  switch (type) {
    case "new": {
      const e = expiry();
      if (!e) return fail(BAD_EXPIRY_MESSAGE.replaceAll("`", ""));
      if (!e.allowed) return fail(overExpiryCapMessage(limits.maxExpiryDays));
      const count = await countActiveAddresses(db, owner);
      if (count >= limits.maxActiveAddresses) {
        return fail(`You already have ${count}/${limits.maxActiveAddresses} active addresses. Torch one before creating another.`);
      }
      const created = await deps.createAddress(db, owner, e.allowed.ttlSeconds, e.allowed.permanent, note || null);
      return done(`Created ${created}`);
    }
    case "note":
      return (await setAddressNote(db, owner, address, note))
        ? done(note ? "Note saved." : "Note cleared.")
        : fail("Not found or not yours.");
    case "extend": {
      const e = expiry();
      if (!e) return fail(BAD_EXPIRY_MESSAGE.replaceAll("`", ""));
      if (!e.allowed) return fail(overExpiryCapMessage(limits.maxExpiryDays));
      return (await extendAddress(db, owner, address, e.allowed.ttlSeconds, e.allowed.permanent))
        ? done("Expiry updated.")
        : fail("Not found or not yours.");
    }
    case "torch":
      return (await revokeAddress(db, owner, address)) ? done(`Torched ${address} and its mail.`) : fail("Not found or not yours.");
    case "torchAll":
      return done(`Torched ${await revokeAllAddresses(db, owner)} addresses and their mail.`);
    case "delete":
      return (await deleteInboxMessage(db, owner, String(body.id))) ? done("Email deleted.") : fail("Not found.");
    case "clearMail":
      return done(`Deleted ${await clearInbox(db, owner)} stored emails.`);
    case "inbox": {
      const days = Number(body.days);
      return (await setInboxSettings(db, owner, body.value === true, days)) ? done("Inbox updated.") : fail("Pick 1, 3, 7, 14 or 30 days.");
    }
    case "remind":
      await setExpiryReminderPreference(db, owner, body.value === true);
      return done("Reminder setting saved.");
    case "webview":
      if (body.value === true && !deps.config.webviewAvailable) return fail("Webview isn't set up here.");
      await setWebviewPreference(db, owner, body.value === true);
      if (body.value !== true) await deleteWebviewMessagesForOwner(db, owner);
      return done("Webview setting saved.");
    default:
      return fail("Unknown action.");
  }
}

export async function handleInboxRequest(request: Request, deps: InboxWebDeps, ctx?: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const { db } = deps.inbox;
  const get = request.method === "GET";

  if (get && path === "/inbox") {
    const nonce = randomToken().slice(0, 32);
    return new Response(renderInboxPage(nonce), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        // Email bodies render in a sandboxed frame that inherits this and
        // adds its own stricter rule; https images only load there after the
        // reader asks.
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: https:; connect-src 'self'; frame-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`,
      },
    });
  }
  if (get && path === "/inbox/login") return login(request, deps);
  if (get && path === "/inbox/callback") return callback(request, deps);
  if (!path.startsWith("/inbox/api/")) return new Response("not found", { status: 404 });

  // Writes must come from this page: same origin and a JSON body, which a
  // form on another site can't send.
  if (
    !get &&
    (request.headers.get("Origin") !== url.origin || !request.headers.get("Content-Type")?.startsWith("application/json"))
  ) {
    return json({ error: "forbidden" }, 403);
  }
  const user = await session(db, request);
  if (!user) return json({ error: "signed out" }, 401);

  if (path === "/inbox/api/logout" && request.method === "POST") {
    const { everywhere } = (await request.json().catch(() => ({}))) as { everywhere?: boolean };
    if (everywhere) {
      await db.run(`DELETE FROM web_sessions WHERE owner_type = ? AND owner_id = ?`, user.owner.type, user.owner.id);
    } else {
      await db.run(`DELETE FROM web_sessions WHERE token_hash = ?`, user.hash);
    }
    return json({ ok: true }, 200, { "Set-Cookie": setCookie(SESSION_COOKIE, "", 0) });
  }
  if (get && path === "/inbox/api/state") return json(await state(deps, user.owner, user.name, user.avatar));

  // Everything past here is the inbox itself, which is tier-gated.
  if (!(await limitsFor(deps.config, user.owner)).inbox) return json({ error: "not on your plan" }, 403);

  const message = path.match(/^\/inbox\/api\/messages\/([0-9a-f-]{36})(?:\/files\/(\d{1,3}))?$/);
  if (get && message) {
    const found = await readInboxMessage(deps.inbox, user.owner, message[1]!);
    if (!found) return json({ error: "not found" }, 404);
    if (message[2] === undefined) return json(found);
    const index = Number(message[2]);
    const bytes = await readInboxAttachment(deps.inbox, user.owner, message[1]!, index);
    if (!bytes) return json({ error: "not found" }, 404);
    const name = found.attachments[index]?.filename ?? "attachment";
    // Always a download of opaque bytes: an attachment is sender-controlled
    // and must never render on this origin.
    return new Response(bytes as BodyInit, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/'/g, "%27")}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "no-store",
      },
    });
  }

  if (request.method === "POST" && path === "/inbox/api/action") {
    const body = (await request.json().catch(() => ({}))) as Action;
    const result = await act(deps, user.owner, body);
    // Anything just removed is erased right away rather than at night.
    const purge = purgeDeleted(deps.inbox).catch(() => 0);
    if (ctx) ctx.waitUntil(purge);
    else await purge;
    return json(result);
  }
  return json({ error: "not found" }, 404);
}
