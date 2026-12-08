-- Lets the cleanup that follows a command find mail waiting to be erased
-- without reading every stored email.
--
--   wrangler d1 execute cinderbox --remote --file=migrations/0011_index_deleted_inbox.sql

CREATE INDEX IF NOT EXISTS idx_inbox_messages_deleted ON inbox_messages(deleted) WHERE deleted = 1;
