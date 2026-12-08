// Whoever runs a deployment owns its abuse-vs-friction tradeoff, so these are
// env vars rather than hardcoded. Defaults suit a deployment other people can
// reach; someone running it just for themselves can raise every
// RATE_LIMIT_*_MAX, or set it to 0 to drop that command's limit entirely.
import type { OwnerRef } from "./types.ts";

export interface RateLimitConfig {
  windowSeconds: number;
  maxCount: number;
}

export interface OwnerLimits {
  maxActiveAddresses: number;
  // Longest an address may live. Unset means no cap, permanent included.
  maxExpiryDays?: number;
  // Whether this owner may use the web inbox, where the deployment has one.
  inbox: boolean;
}

export interface CommandConfig {
  maxActiveAddresses: number;
  // Per-owner limits, for a deployment that wraps this one and has its own
  // idea of who gets what. Anything left out falls back to the deployment's
  // setting. Unset (the normal case) means everyone is treated the same.
  limitsFor?: (owner: OwnerRef) => Promise<Partial<OwnerLimits>>;
  addressTtlSeconds: number;
  rateLimits: Record<string, RateLimitConfig | null>;
  // Whether this deployment can build "View full email" links at all, which
  // takes a PUBLIC_URL to point them at. False makes /webview say so
  // instead of letting someone switch on a feature that would then silently
  // do nothing.
  webviewAvailable: boolean;
}

function parseIntEnv(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function rateLimitFromEnv(
  env: Record<string, string | undefined>,
  prefix: string,
  defaultWindowSeconds: number,
  defaultMaxCount: number
): RateLimitConfig | null {
  const maxCount = parseIntEnv(env[`${prefix}_MAX`], defaultMaxCount);
  if (maxCount === 0) {
    return null; // explicitly disabled for this command
  }
  return {
    windowSeconds: parseIntEnv(env[`${prefix}_WINDOW_SECONDS`], defaultWindowSeconds),
    maxCount,
  };
}

// PUBLIC_URL is typed by hand into a prompt, and "view.example.com" is the
// natural thing to type. Without a scheme the links built from it come out
// as "view.example.com/v/..." which chat clients don't make clickable, so a
// bare hostname gets https:// rather than silently producing dead links.
// Returns undefined for blank, so unset and empty both mean "no webview".
export function normalizePublicUrl(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export async function limitsFor(config: CommandConfig, owner: OwnerRef): Promise<OwnerLimits> {
  const own = (await config.limitsFor?.(owner)) ?? {};
  return {
    maxActiveAddresses: own.maxActiveAddresses ?? config.maxActiveAddresses,
    maxExpiryDays: own.maxExpiryDays,
    inbox: own.inbox ?? true,
  };
}

// The "Deploy to Cloudflare" form won't accept an empty field, so "none" is
// how someone leaves a setting unset there. Applied to env on the way into
// the Worker, so nothing downstream has to know about it.
export function dropNoneValues<T extends object>(env: T): T {
  const out = { ...env } as Record<string, unknown>;
  for (const [key, value] of Object.entries(out)) {
    if (typeof value === "string" && value.trim().toLowerCase() === "none") {
      delete out[key];
    }
  }
  return out as T;
}

export function buildCommandConfig(
  env: Record<string, string | undefined>,
  overrides: Partial<CommandConfig> = {}
): CommandConfig {
  return {
    maxActiveAddresses: parseIntEnv(env.MAX_ACTIVE_ADDRESSES, 5),
    webviewAvailable: normalizePublicUrl(env.PUBLIC_URL) !== undefined,
    addressTtlSeconds: parseIntEnv(env.ADDRESS_TTL_SECONDS, 10 * 24 * 60 * 60),
    rateLimits: {
      new: rateLimitFromEnv(env, "RATE_LIMIT_NEW", 30, 1),
      list: rateLimitFromEnv(env, "RATE_LIMIT_LIST", 60, 15),
      extend: rateLimitFromEnv(env, "RATE_LIMIT_EXTEND", 60, 15),
      torch: rateLimitFromEnv(env, "RATE_LIMIT_TORCH", 60, 15),
      note: rateLimitFromEnv(env, "RATE_LIMIT_NOTE", 60, 15),
      remind: rateLimitFromEnv(env, "RATE_LIMIT_REMIND", 60, 15),
      webview: rateLimitFromEnv(env, "RATE_LIMIT_WEBVIEW", 60, 15),
    },
    ...overrides,
  };
}
