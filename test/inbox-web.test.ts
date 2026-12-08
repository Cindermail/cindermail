import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCommandConfig, type CommandConfig } from "../src/core/config.ts";
import { createAddress, getAddress } from "../src/core/db.ts";
import { inboxKey, setInboxSettings, storeInboxMessage, type BlobStore } from "../src/core/inbox.ts";
import { handleInboxRequest, SESSION_COOKIE, type InboxWebDeps } from "../src/web/inbox-api.ts";
import { owner, testDb } from "./helpers.ts";

const ORIGIN = "https://inbox.example.com";

// Discord's two OAuth calls, answering as whoever `code` names.
const discord = (async (url: string | URL | Request, init?: RequestInit) => {
  if (String(url).endsWith("/oauth2/token")) {
    return Response.json({ access_token: new URLSearchParams(init!.body as URLSearchParams).get("code") });
  }
  const id = new Headers(init!.headers).get("Authorization")!.replace("Bearer ", "");
  return Response.json({ id, username: `user-${id}` });
}) as typeof fetch;

async function setup(config: CommandConfig = buildCommandConfig({})) {
  const { db, raw } = testDb();
  const objects = new Map<string, Uint8Array>();
  const blobs: BlobStore = {
    put: async (k, v) => void objects.set(k, v),
    get: async (k) => objects.get(k) ?? null,
    delete: async (keys) => keys.forEach((k) => objects.delete(k)),
  };
  const deps: InboxWebDeps = {
    inbox: { db, blobs, key: await inboxKey("test-secret") },
    config,
    createAddress: (d, o, ttl, permanent, note) => createAddress(d, o, "ex.com", ttl, permanent, note),
    oauth: { clientId: "app", clientSecret: "shh" },
    fetcher: discord,
  };

  const signIn = async (id: string) => {
    const start = await handleInboxRequest(new Request(`${ORIGIN}/inbox/login`), deps);
    const state = new URL(start.headers.get("Location")!).searchParams.get("state")!;
    const back = await handleInboxRequest(
      new Request(`${ORIGIN}/inbox/callback?code=${id}&state=${state}`, {
        headers: { Cookie: start.headers.getSetCookie()[0]!.split(";")[0]! },
      }),
      deps
    );
    return back.headers.getSetCookie().find((c) => c.startsWith(SESSION_COOKIE))!.split(";")[0]!;
  };
  const get = (cookie: string, path: string) =>
    handleInboxRequest(new Request(`${ORIGIN}/inbox/api/${path}`, { headers: { Cookie: cookie } }), deps);
  const post = (cookie: string, body: object, path = "action", from = ORIGIN) =>
    handleInboxRequest(
      new Request(`${ORIGIN}/inbox/api/${path}`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: from, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      deps
    );
  return { db, raw, objects, deps, signIn, get, post };
}

const withFile = (to: string) => ({
  from: "s@e.com",
  to,
  subject: "hi",
  text: "body",
  attachments: [{ filename: "a'b.html", contentType: "text/html", size: 5, content: new TextEncoder().encode("<x/>!").buffer as ArrayBuffer }],
});

test("sign-in sets a hashed session, and a forged callback gets none", async () => {
  const { raw, deps, signIn, get } = await setup();
  const forged = await handleInboxRequest(new Request(`${ORIGIN}/inbox/callback?code=1&state=nope`), deps);
  assert.equal(forged.headers.getSetCookie().length, 0);
  assert.equal((await get("", "state")).status, 401);

  const cookie = await signIn("1");
  assert.equal((await get(cookie, "state")).status, 200);
  const stored = JSON.stringify(raw.prepare("SELECT * FROM web_sessions").all());
  assert.ok(!stored.includes(cookie.split("=")[1]!));
});

test("writes from another site are refused", async () => {
  const { raw, signIn, post } = await setup();
  const cookie = await signIn("1");
  assert.equal((await post(cookie, { type: "new", days: 0 }, "action", "https://evil.example")).status, 403);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM addresses").get()!.n, 0);
});

test("one user can't see or change another's addresses or mail", async () => {
  const { db, deps, signIn, get, post } = await setup();
  const address = await createAddress(db, owner("1"), "ex.com", 86400, true, "mine");
  await setInboxSettings(db, owner("1"), true, 7);
  const id = await storeInboxMessage(deps.inbox, owner("1"), withFile(address));
  const other = await signIn("2");

  for (const type of ["note", "extend", "torch"]) {
    const result = await (await post(other, { type, address, note: "x", days: 1 })).json();
    assert.equal((result as { ok: boolean }).ok, false, type);
  }
  assert.equal(((await (await post(other, { type: "delete", id })).json()) as { ok: boolean }).ok, false);
  assert.equal((await get(other, `messages/${id}`)).status, 404);
  assert.equal((await get(other, `messages/${id}/files/0`)).status, 404);
  assert.equal((await getAddress(db, address))?.note, "mine");
});

test("attachments download as opaque bytes, and torching erases them", async () => {
  const { db, objects, deps, signIn, get, post } = await setup();
  const cookie = await signIn("1");
  const address = await createAddress(db, owner("1"), "ex.com", 86400, true, null);
  await setInboxSettings(db, owner("1"), true, 7);
  const id = await storeInboxMessage(deps.inbox, owner("1"), withFile(address));

  const file = await get(cookie, `messages/${id}/files/0`);
  assert.equal(file.headers.get("Content-Type"), "application/octet-stream");
  assert.match(file.headers.get("Content-Disposition")!, /^attachment; filename\*=UTF-8''a%27b\.html$/);
  assert.equal(await file.text(), "<x/>!");

  await post(cookie, { type: "torch", address });
  assert.equal(objects.size, 0);
  assert.equal((await get(cookie, `messages/${id}`)).status, 404);
});

test("a tier without the inbox gets nothing but the explanation", async () => {
  const { signIn, get, post } = await setup(buildCommandConfig({}, { limitsFor: async () => ({ inbox: false }) }));
  const cookie = await signIn("1");
  assert.deepEqual(await (await get(cookie, "state")).json(), { name: "user-1", avatar: null, allowed: false });
  assert.equal((await post(cookie, { type: "new", days: 0 })).status, 403);
});

test("web actions follow the same limits as the bot", async () => {
  const { signIn, post } = await setup(buildCommandConfig({ MAX_ACTIVE_ADDRESSES: "1", RATE_LIMIT_NEW_MAX: "0" }));
  const cookie = await signIn("1");
  const make = async () => (await (await post(cookie, { type: "new", days: 0 })).json()) as { ok: boolean; message: string };
  assert.equal((await make()).ok, true);
  assert.match((await make()).message, /already have 1\/1/);
});

test("sign out everywhere ends every session for that user only", async () => {
  const { signIn, get, post } = await setup();
  const [a, b, other] = [await signIn("1"), await signIn("1"), await signIn("2")];
  await post(a, { everywhere: true }, "logout");
  assert.equal((await get(a, "state")).status, 401);
  assert.equal((await get(b, "state")).status, 401);
  assert.equal((await get(other, "state")).status, 200);
});

test("settings can report storage and delete all stored mail, for that user only", async () => {
  const { db, objects, deps, signIn, get, post } = await setup();
  for (const id of ["1", "2"]) {
    await setInboxSettings(db, owner(id), true, 7);
    await storeInboxMessage(deps.inbox, owner(id), withFile(await createAddress(db, owner(id), "ex.com", 86400, true, null)));
  }
  const cookie = await signIn("1");
  const usage = async () => ((await (await get(cookie, "state")).json()) as { usage: { count: number; bytes: number } }).usage;
  assert.equal((await usage()).count, 1);
  assert.ok((await usage()).bytes > 0);
  await post(cookie, { type: "clearMail" });
  assert.equal((await usage()).count, 0);
  assert.equal(objects.size, 2);
});
