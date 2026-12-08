-- Adds the web inbox: mail kept, readable by the deployment, for owners who
-- turn it on. Bodies and attachments live in an R2 bucket; this table holds
-- what is needed to list them. Off unless the deployment has a bucket and an
-- INBOX_KEY, and the owner opts in.
--
-- Only needed for databases created before this existed; schema.sql already
-- includes it for fresh installs.
--
--   wrangler d1 execute cinderbox --remote --file=migrations/0010_add_inbox.sql

ALTER TABLE owner_preferences ADD COLUMN inbox INTEGER NOT NULL DEFAULT 0;
ALTER TABLE owner_preferences ADD COLUMN inbox_days INTEGER NOT NULL DEFAULT 7;

CREATE TABLE inbox_messages (
  id TEXT PRIMARY KEY,
  owner_type TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  address TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  size INTEGER NOT NULL,
  unread INTEGER NOT NULL DEFAULT 1,
  files INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_inbox_messages_owner ON inbox_messages(owner_type, owner_id, received_at);

-- Web inbox sign-ins. Only a hash of each session token is stored, so reading
-- this table doesn't let anyone use one.
CREATE TABLE web_sessions (
  token_hash TEXT PRIMARY KEY,
  owner_type TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  -- Discord profile picture URL, shown on the settings page.
  avatar TEXT,
  expires_at INTEGER NOT NULL
);
