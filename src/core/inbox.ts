// The web inbox's storage. Unlike the webview, the deployment can read what
// it keeps here (it has to, to show an inbox), so it is encrypted at rest
// with a key held as a secret, off by default, and deleted as soon as there
// is no reason to keep it.
//
// One rule makes deletion safe: every read joins against a live address. A
// torched or expired address takes its mail out of sight in the same moment,
// from every code path, and a purge then erases the stored objects.
import type { SqlExecutor } from "./storage.ts";
import type { OwnerRef, ParsedMail } from "./types.ts";

export const INBOX_DAY_CHOICES = [1, 3, 7, 14, 30] as const;
export const INBOX_DEFAULT_DAYS = 7;
// Per owner. Past this the oldest mail goes first.
export const INBOX_MAX_BYTES = 200 * 1024 * 1024;

export interface BlobStore {
  put(key: string, value: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  delete(keys: string[]): Promise<void>;
}

export interface Inbox {
  db: SqlExecutor;
  blobs: BlobStore;
  key: CryptoKey;
}

export interface InboxSummary {
  id: string;
  address: string;
  receivedAt: number;
  expiresAt: number;
  unread: boolean;
  files: number;
  from: string;
  subject: string;
  snippet: string;
}

export interface InboxMessage extends InboxSummary {
  text: string;
  html?: string;
  attachments: { filename: string; contentType: string; size: number }[];
}

// Any long random string works as the secret (`openssl rand -hex 32`).
export async function inboxKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

// `context` is authenticated but not stored, so a stored object can't be
// swapped for another one and still open.
async function seal(key: CryptoKey, context: string, plain: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(context) },
    key,
    plain as BufferSource
  );
  const out = new Uint8Array(iv.length + sealed.byteLength);
  out.set(iv);
  out.set(new Uint8Array(sealed), iv.length);
  return out;
}

async function unseal(key: CryptoKey, context: string, sealed: Uint8Array): Promise<Uint8Array> {
  const opened = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: sealed.slice(0, 12) as BufferSource, additionalData: new TextEncoder().encode(context) },
    key,
    sealed.slice(12) as BufferSource
  );
  return new Uint8Array(opened);
}

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const encodeJson = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const decodeJson = <T>(bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes)) as T;

const bodyKey = (id: string) => `m/${id}`;
const fileKey = (id: string, index: number) => `m/${id}/${index}`;

export async function getInboxSettings(db: SqlExecutor, owner: OwnerRef): Promise<{ enabled: boolean; days: number }> {
  const row = await db.first<{ inbox: number; inbox_days: number }>(
    `SELECT inbox, inbox_days FROM owner_preferences WHERE owner_type = ? AND owner_id = ?`,
    owner.type,
    owner.id
  );
  return { enabled: row?.inbox === 1, days: row?.inbox_days ?? INBOX_DEFAULT_DAYS };
}

// Turning it off, or shortening the time, takes effect immediately.
export async function setInboxSettings(
  db: SqlExecutor,
  owner: OwnerRef,
  enabled: boolean,
  days: number
): Promise<boolean> {
  if (!(INBOX_DAY_CHOICES as readonly number[]).includes(days)) {
    return false;
  }
  await db.run(
    `INSERT INTO owner_preferences (owner_type, owner_id, inbox, inbox_days) VALUES (?, ?, ?, ?)
     ON CONFLICT(owner_type, owner_id) DO UPDATE SET inbox = excluded.inbox, inbox_days = excluded.inbox_days`,
    owner.type,
    owner.id,
    enabled ? 1 : 0,
    days
  );
  await db.run(
    `UPDATE inbox_messages SET deleted = 1, summary = ''
     WHERE owner_type = ? AND owner_id = ? AND (? = 0 OR received_at <= ?)`,
    owner.type,
    owner.id,
    enabled ? 1 : 0,
    Math.floor(Date.now() / 1000) - days * 86400
  );
  return true;
}

export async function storeInboxMessage(inbox: Inbox, owner: OwnerRef, mail: ParsedMail): Promise<string | null> {
  const size =
    new TextEncoder().encode(mail.text + (mail.html ?? "")).byteLength +
    mail.attachments.reduce((sum, a) => sum + a.size, 0);
  if (size > INBOX_MAX_BYTES) {
    return null;
  }
  const id = crypto.randomUUID();
  const attachments = mail.attachments.map((a) => ({ filename: a.filename, contentType: a.contentType, size: a.size }));
  for (const [index, a] of mail.attachments.entries()) {
    await inbox.blobs.put(fileKey(id, index), await seal(inbox.key, fileKey(id, index), new Uint8Array(a.content)));
  }
  const body = { text: mail.text, html: mail.html, attachments };
  await inbox.blobs.put(bodyKey(id), await seal(inbox.key, bodyKey(id), encodeJson(body)));
  const summary = {
    from: mail.from,
    subject: mail.subject,
    snippet: mail.text.replace(/\s+/g, " ").trim().slice(0, 140),
  };
  // Last, so a row never points at objects that weren't written.
  await inbox.db.run(
    `INSERT INTO inbox_messages (id, owner_type, owner_id, address, received_at, size, files, summary)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    owner.type,
    owner.id,
    mail.to,
    Math.floor(Date.now() / 1000),
    size,
    attachments.length,
    toBase64(await seal(inbox.key, id, encodeJson(summary)))
  );
  return id;
}

// What an owner may see: their rows, not deleted, on a live address of theirs,
// within their chosen time. Every read below goes through this.
const VISIBLE = `
  FROM inbox_messages m
  JOIN addresses a ON a.address = m.address AND a.owner_type = m.owner_type AND a.owner_id = m.owner_id
  JOIN owner_preferences p ON p.owner_type = m.owner_type AND p.owner_id = m.owner_id
  WHERE m.owner_type = ? AND m.owner_id = ? AND m.deleted = 0 AND p.inbox = 1
    AND a.revoked = 0 AND (a.permanent = 1 OR a.expires_at > ?)
    AND m.received_at + p.inbox_days * 86400 > ?`;

interface Row {
  id: string;
  address: string;
  received_at: number;
  unread: number;
  files: number;
  summary: string;
  inbox_days: number;
}

const COLUMNS = `SELECT m.id, m.address, m.received_at, m.unread, m.files, m.summary, p.inbox_days`;

async function toSummary(inbox: Inbox, row: Row): Promise<InboxSummary> {
  const summary = decodeJson<{ from: string; subject: string; snippet: string }>(
    await unseal(inbox.key, row.id, fromBase64(row.summary))
  );
  return {
    id: row.id,
    address: row.address,
    receivedAt: row.received_at,
    expiresAt: row.received_at + row.inbox_days * 86400,
    unread: row.unread === 1,
    files: row.files,
    ...summary,
  };
}

export async function listInbox(inbox: Inbox, owner: OwnerRef, limit = 200): Promise<InboxSummary[]> {
  const now = Math.floor(Date.now() / 1000);
  const rows = await inbox.db.all<Row>(
    `${COLUMNS} ${VISIBLE} ORDER BY m.received_at DESC LIMIT ?`,
    owner.type,
    owner.id,
    now,
    now,
    limit
  );
  return Promise.all(rows.map((row) => toSummary(inbox, row)));
}

async function visibleRow(inbox: Inbox, owner: OwnerRef, id: string): Promise<Row | null> {
  const now = Math.floor(Date.now() / 1000);
  return inbox.db.first<Row>(`${COLUMNS} ${VISIBLE} AND m.id = ?`, owner.type, owner.id, now, now, id);
}

export async function readInboxMessage(inbox: Inbox, owner: OwnerRef, id: string): Promise<InboxMessage | null> {
  const row = await visibleRow(inbox, owner, id);
  const sealed = row && (await inbox.blobs.get(bodyKey(id)));
  if (!row || !sealed) {
    return null;
  }
  const body = decodeJson<Pick<InboxMessage, "text" | "html" | "attachments">>(
    await unseal(inbox.key, bodyKey(id), sealed)
  );
  await inbox.db.run(`UPDATE inbox_messages SET unread = 0 WHERE id = ?`, id);
  return { ...(await toSummary(inbox, row)), unread: false, ...body };
}

export async function readInboxAttachment(
  inbox: Inbox,
  owner: OwnerRef,
  id: string,
  index: number
): Promise<Uint8Array | null> {
  const row = await visibleRow(inbox, owner, id);
  if (!row || !Number.isInteger(index) || index < 0 || index >= row.files) {
    return null;
  }
  const sealed = await inbox.blobs.get(fileKey(id, index));
  return sealed && unseal(inbox.key, fileKey(id, index), sealed);
}

export async function deleteInboxMessage(db: SqlExecutor, owner: OwnerRef, id: string): Promise<boolean> {
  const result = await db.run(
    `UPDATE inbox_messages SET deleted = 1, summary = '' WHERE id = ? AND owner_type = ? AND owner_id = ? AND deleted = 0`,
    id,
    owner.type,
    owner.id
  );
  return result.changes > 0;
}

export async function inboxUsage(db: SqlExecutor, owner: OwnerRef): Promise<{ count: number; bytes: number }> {
  const row = await db.first<{ count: number; bytes: number }>(
    `SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes FROM inbox_messages
     WHERE owner_type = ? AND owner_id = ? AND deleted = 0`,
    owner.type,
    owner.id
  );
  return { count: row?.count ?? 0, bytes: row?.bytes ?? 0 };
}

export async function clearInbox(db: SqlExecutor, owner: OwnerRef): Promise<number> {
  const result = await db.run(
    `UPDATE inbox_messages SET deleted = 1, summary = '' WHERE owner_type = ? AND owner_id = ? AND deleted = 0`,
    owner.type,
    owner.id
  );
  return result.changes;
}

// D1 allows 100 bound values in one statement.
const PURGE_BATCH = 90;
// Bounds one run. Anything left goes on the next.
const MAX_BATCHES = 50;

type Dead = { id: string; files: number };

// Objects first: if that fails, the rows stay and are retried.
async function erase(inbox: Pick<Inbox, "db" | "blobs">, dead: Dead[]): Promise<void> {
  if (!dead.length) {
    return;
  }
  await inbox.blobs.delete(
    dead.flatMap(({ id, files }) => [bodyKey(id), ...Array.from({ length: files }, (_, i) => fileKey(id, i))])
  );
  await inbox.db.run(
    `DELETE FROM inbox_messages WHERE id IN (${dead.map(() => "?").join(", ")})`,
    ...dead.map((row) => row.id)
  );
}

async function eraseAll(inbox: Pick<Inbox, "db" | "blobs">, next: () => Promise<Dead[]>): Promise<number> {
  let total = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const dead = await next();
    await erase(inbox, dead);
    total += dead.length;
    if (dead.length < PURGE_BATCH) {
      break;
    }
  }
  return total;
}

// Cheap enough to run after every command: it only ever reads rows already
// marked, through their own index.
export async function purgeDeleted(inbox: Pick<Inbox, "db" | "blobs">): Promise<number> {
  return eraseAll(inbox, () =>
    inbox.db.all<Dead>(`SELECT id, files FROM inbox_messages WHERE deleted = 1 LIMIT ?`, PURGE_BATCH)
  );
}

// The full sweep, which reads all stored mail, so it belongs on the daily cron
// only: mail on expired addresses or past its time, and the oldest mail of any
// owner over the size cap.
export async function purgeInbox(inbox: Pick<Inbox, "db" | "blobs">): Promise<number> {
  const now = Math.floor(Date.now() / 1000);
  await inbox.db.run(
    `UPDATE inbox_messages SET deleted = 1, summary = '' WHERE id IN (
       SELECT id FROM (
         SELECT id, SUM(size) OVER (PARTITION BY owner_type, owner_id ORDER BY received_at DESC, id) AS total
         FROM inbox_messages WHERE deleted = 0
       ) WHERE total > ?
     )`,
    INBOX_MAX_BYTES
  );
  return eraseAll(inbox, () =>
    inbox.db.all<Dead>(
      `SELECT m.id, m.files FROM inbox_messages m
       LEFT JOIN addresses a ON a.address = m.address AND a.owner_type = m.owner_type AND a.owner_id = m.owner_id
         AND a.revoked = 0 AND (a.permanent = 1 OR a.expires_at > ?)
       LEFT JOIN owner_preferences p ON p.owner_type = m.owner_type AND p.owner_id = m.owner_id AND p.inbox = 1
       WHERE m.deleted = 1 OR a.address IS NULL OR p.owner_id IS NULL OR m.received_at + p.inbox_days * 86400 <= ?
       LIMIT ?`,
      now,
      now,
      PURGE_BATCH
    )
  );
}
