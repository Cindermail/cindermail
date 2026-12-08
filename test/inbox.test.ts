import { test } from "node:test";
import assert from "node:assert/strict";
import { createAddress, revokeAddress, revokeAllAddresses } from "../src/core/db.ts";
import { createDispatcher } from "../src/core/dispatch.ts";
import { handleInboundEmail } from "../src/core/email.ts";
import {
  deleteInboxMessage,
  inboxKey,
  listInbox,
  purgeDeleted,
  purgeInbox,
  readInboxAttachment,
  readInboxMessage,
  setInboxSettings,
  type BlobStore,
} from "../src/core/inbox.ts";
import { owner, testDb } from "./helpers.ts";

const DAY = 86400;
const RAW = [
  "From: shop@e.com",
  "Subject: receipt",
  'Content-Type: multipart/mixed; boundary="b"',
  "",
  "--b",
  "Content-Type: text/plain",
  "",
  "your order shipped",
  "--b",
  "Content-Type: application/pdf",
  'Content-Disposition: attachment; filename="r.pdf"',
  "",
  "PDFBYTES",
  "--b--",
].join("\r\n");

async function setup(allowed = true) {
  const { db, raw } = testDb();
  const objects = new Map<string, Uint8Array>();
  const blobs: BlobStore = {
    put: async (k, v) => void objects.set(k, v),
    get: async (k) => objects.get(k) ?? null,
    delete: async (keys) => keys.forEach((k) => objects.delete(k)),
  };
  const inbox = { db, blobs, key: await inboxKey("a-long-test-secret") };
  const address = await createAddress(db, owner("u1"), "ex.com", DAY, false, null);
  const dispatcher = createDispatcher([
    { name: "discord", deliver: async () => ({ success: true }), notify: async () => ({ success: true }) },
  ]);
  const receive = (to = address) =>
    handleInboundEmail({ to, from: "shop@e.com", raw: RAW }, db, dispatcher, undefined, {
      ...inbox,
      allowed: async () => allowed,
    });
  return { db, raw, objects, inbox, address, receive };
}

test("nothing is kept unless the owner turned the inbox on and their tier allows it", async () => {
  const off = await setup();
  await off.receive();
  assert.equal(off.objects.size, 0);

  const gated = await setup(false);
  await setInboxSettings(gated.db, owner("u1"), true, 7);
  await gated.receive();
  assert.equal(gated.objects.size, 0);
});

test("stored mail is encrypted, readable by its owner only", async () => {
  const { db, raw, objects, inbox, receive } = await setup();
  await setInboxSettings(db, owner("u1"), true, 7);
  await receive();

  const stored = [...objects.values()].map((v) => Buffer.from(v).toString("latin1")).join("");
  const row = JSON.stringify(raw.prepare("SELECT * FROM inbox_messages").get());
  for (const secret of ["your order shipped", "PDFBYTES", "receipt", "shop@e.com"]) {
    assert.ok(!stored.includes(secret) && !row.includes(secret), secret);
  }

  const [item] = await listInbox(inbox, owner("u1"));
  assert.equal(item?.subject, "receipt");
  const message = await readInboxMessage(inbox, owner("u1"), item!.id);
  assert.match(message!.text, /your order shipped/);
  assert.equal(message!.attachments[0]?.filename, "r.pdf");
  assert.match(new TextDecoder().decode((await readInboxAttachment(inbox, owner("u1"), item!.id, 0))!), /PDFBYTES/);

  assert.deepEqual(await listInbox(inbox, owner("u2")), []);
  assert.equal(await readInboxMessage(inbox, owner("u2"), item!.id), null);
  assert.equal(await readInboxAttachment(inbox, owner("u2"), item!.id, 0), null);
  assert.equal(await deleteInboxMessage(db, owner("u2"), item!.id), false);
});

test("torch, torch all, delete and turning it off hide mail at once and the purge erases it", async () => {
  const ways = {
    torch: (c: Awaited<ReturnType<typeof setup>>) => revokeAddress(c.db, owner("u1"), c.address),
    torchAll: (c: Awaited<ReturnType<typeof setup>>) => revokeAllAddresses(c.db, owner("u1")),
    delete: async (c: Awaited<ReturnType<typeof setup>>) =>
      deleteInboxMessage(c.db, owner("u1"), (await listInbox(c.inbox, owner("u1")))[0]!.id),
    turnOff: (c: Awaited<ReturnType<typeof setup>>) => setInboxSettings(c.db, owner("u1"), false, 7),
  };
  for (const [name, remove] of Object.entries(ways)) {
    const c = await setup();
    await setInboxSettings(c.db, owner("u1"), true, 7);
    await c.receive();
    assert.equal(c.objects.size, 2, name);
    await remove(c);
    assert.deepEqual(await listInbox(c.inbox, owner("u1")), [], name);
    // The cheap pass that follows a command is enough for all of these.
    await purgeDeleted(c.inbox);
    assert.equal(c.objects.size, 0, name);
    assert.equal(c.raw.prepare("SELECT COUNT(*) AS n FROM inbox_messages").get()!.n, 0, name);
  }
});

test("the keep time is limited to the choices and shortening it removes older mail", async () => {
  const { db, raw, inbox, receive } = await setup();
  assert.equal(await setInboxSettings(db, owner("u1"), true, 365), false);
  await setInboxSettings(db, owner("u1"), true, 30);
  await receive();
  raw.exec("UPDATE inbox_messages SET received_at = received_at - 2 * 86400");
  assert.equal((await listInbox(inbox, owner("u1"))).length, 1);
  await setInboxSettings(db, owner("u1"), true, 1);
  assert.deepEqual(await listInbox(inbox, owner("u1")), []);
});

test("mail still delivers if inbox storage fails", async () => {
  const { db, inbox } = await setup();
  await setInboxSettings(db, owner("u1"), true, 7);
  const address = await createAddress(db, owner("u1"), "ex.com", DAY, false, null);
  let delivered = 0;
  const dispatcher = createDispatcher([
    { name: "discord", deliver: async () => (delivered++, { success: true }), notify: async () => ({ success: true }) },
  ]);
  const broken = { ...inbox, blobs: { ...inbox.blobs, put: async () => { throw new Error("down"); } } };
  await handleInboundEmail({ to: address, from: "s@e.com", raw: RAW }, db, dispatcher, undefined, {
    ...broken,
    allowed: async () => true,
  });
  assert.equal(delivered, 1);
});

test("the daily sweep catches expiry, in more than one batch", async () => {
  const { db, raw, objects, inbox, receive } = await setup();
  await setInboxSettings(db, owner("u1"), true, 7);
  for (let i = 0; i < 95; i++) await receive();
  raw.exec("UPDATE addresses SET permanent = 0, expires_at = 0");
  assert.equal(await purgeDeleted(inbox), 0);
  assert.equal(await purgeInbox(inbox), 95);
  assert.equal(objects.size, 0);
});

test("finding mail to erase uses its index instead of reading everything", async () => {
  const { raw } = await setup();
  const plan = JSON.stringify(raw.prepare("EXPLAIN QUERY PLAN SELECT id, files FROM inbox_messages WHERE deleted = 1 LIMIT 90").all());
  assert.match(plan, /idx_inbox_messages_deleted/);
});
