// Thin wrapper around the Cindermail public API, which has the same paths and
// replies as mail.tm's. Addresses made by older versions live on mail.tm, so
// every call says which of the two it's for:
//   GET  /domains                     -> list of usable domains
//   POST /accounts                    -> create a mailbox
//   POST /token                       -> auth, get a bearer token
//   GET  /messages                    -> list messages (no reliable seen=
//                                         filter despite the API accepting
//                                         it, so the poller just deletes
//                                         each message after processing
//                                         instead of tracking seen state)
//   GET  /sources/{id}                -> { data: "<raw MIME as a string>" },
//                                         which postal-mime accepts directly
//   DELETE /messages/{id}             -> 204
//   DELETE /accounts/{id}             -> 204
export const CINDERMAIL_API = "https://api.cindermail.xyz";
export const MAILTM_API = "https://api.mail.tm";

export class MailtmApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function mailtmFetch(api: string, path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new MailtmApiError(response.status, `${api}${path} failed: ${response.status} ${body}`);
  }
  return response;
}

function authHeader(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

// The active domain changes rarely; caching it per isolate drops one of the
// sequential round trips /new makes inside Discord's and Slack's
// 3-second reply window. The fetch itself is read-only, so it's safe to
// time out.
const DOMAIN_CACHE_SECONDS = 600;
let cachedDomain: { domain: string; fetchedAt: number } | undefined;

export async function getActiveDomain(): Promise<string> {
  const now = Date.now() / 1000;
  if (cachedDomain && now - cachedDomain.fetchedAt < DOMAIN_CACHE_SECONDS) {
    return cachedDomain.domain;
  }
  const response = await mailtmFetch(CINDERMAIL_API, "/domains", { signal: AbortSignal.timeout(1500) });
  const body = (await response.json()) as { "hydra:member": { domain: string; isActive: boolean }[] };
  const active = body["hydra:member"].find((d) => d.isActive);
  if (!active) {
    throw new Error("the Cindermail public API has no domains available right now");
  }
  cachedDomain = { domain: active.domain, fetchedAt: now };
  return active.domain;
}

export async function createAccount(api: string, address: string, password: string): Promise<{ id: string }> {
  const response = await mailtmFetch(api, "/accounts", {
    method: "POST",
    body: JSON.stringify({ address, password }),
  });
  const body = (await response.json()) as { id: string };
  return { id: body.id };
}

export async function getToken(api: string, address: string, password: string): Promise<string> {
  const response = await mailtmFetch(api, "/token", {
    method: "POST",
    body: JSON.stringify({ address, password }),
  });
  const body = (await response.json()) as { token: string };
  return body.token;
}

export interface MailtmMessageSummary {
  id: string;
  sourceUrl: string;
  // Bytes, as reported by the API. 0 if absent.
  size: number;
}

export async function listMessages(api: string, token: string): Promise<MailtmMessageSummary[]> {
  const response = await mailtmFetch(api, "/messages", { headers: authHeader(token) });
  const body = (await response.json()) as { "hydra:member": { id: string; sourceUrl: string; size?: number }[] };
  return body["hydra:member"].map((m) => ({ id: m.id, sourceUrl: m.sourceUrl, size: Number(m.size) || 0 }));
}

export async function fetchSource(api: string, token: string, sourceUrl: string): Promise<string> {
  const response = await mailtmFetch(api, sourceUrl, { headers: authHeader(token) });
  const body = (await response.json()) as { data: string };
  return body.data;
}

export async function deleteMessage(api: string, token: string, messageId: string): Promise<void> {
  await mailtmFetch(api, `/messages/${messageId}`, { method: "DELETE", headers: authHeader(token) });
}

export async function deleteAccount(api: string, token: string, accountId: string): Promise<void> {
  await mailtmFetch(api, `/accounts/${accountId}`, { method: "DELETE", headers: authHeader(token) });
}
