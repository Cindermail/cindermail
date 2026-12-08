import type { SqlExecutor } from "./storage.ts";

// Real checks behind the status page and /health. Only a name, up or down,
// and how long it took ever leave here: this is public, and error text from
// these calls can carry tokens or internals.
export interface HealthCheck {
  name: string;
  ok: boolean;
  ms: number;
}

export interface Health {
  status: "ok" | "degraded";
  checks: HealthCheck[];
}

const TIMEOUT_MS = 4000;

async function timed(name: string, probe: () => Promise<boolean>): Promise<HealthCheck> {
  const started = Date.now();
  let ok = false;
  try {
    ok = await probe();
  } catch {
    // Down is the whole answer.
  }
  return { name, ok, ms: Date.now() - started };
}

// Each platform check asks "who am I" with the bot's own token, so a revoked
// or wrong token shows up as down instead of only as mail quietly not
// arriving. Platforms that aren't set up aren't listed.
export async function checkHealth(
  db: SqlExecutor,
  env: Record<string, unknown>,
  fetcher: typeof fetch = fetch
): Promise<Health> {
  const enabled = String(env.ADAPTERS ?? "").split(",").map((s) => s.trim());
  const request = (url: string, init: RequestInit = {}) =>
    fetcher(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });

  const probes = [
    timed("Database", async () => (await db.first("SELECT 1 AS up")) !== null),
  ];
  if (enabled.includes("discord") && env.DISCORD_TOKEN) {
    probes.push(
      timed("Discord delivery", async () => {
        const res = await request("https://discord.com/api/v10/users/@me", {
          headers: { Authorization: `Bot ${env.DISCORD_TOKEN}` },
        });
        return res.ok;
      })
    );
  }
  if (enabled.includes("telegram") && env.TELEGRAM_BOT_TOKEN) {
    probes.push(
      timed("Telegram delivery", async () => (await request(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getMe`)).ok)
    );
  }
  if (enabled.includes("slack") && env.SLACK_BOT_TOKEN) {
    probes.push(
      timed("Slack delivery", async () => {
        const res = await request("https://slack.com/api/auth.test", {
          method: "POST",
          headers: { Authorization: `Bearer ${env.SLACK_BOT_TOKEN}` },
        });
        // Slack answers 200 even for a bad token.
        return res.ok && ((await res.json()) as { ok?: boolean }).ok === true;
      })
    );
  }

  const checks = await Promise.all(probes);
  return { status: checks.every((c) => c.ok) ? "ok" : "degraded", checks };
}
