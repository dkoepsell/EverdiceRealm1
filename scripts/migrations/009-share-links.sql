-- Opt-in public links to a hero (/hero/:token) or a finished adventure
-- (/tale/:token). No row = not shared; turning sharing off deletes the row.
-- Additive and idempotent: safe to re-run.
-- Run by hand (never db:push on prod): psql everdice -f scripts/migrations/009-share-links.sql
CREATE TABLE IF NOT EXISTS share_links (
  id serial PRIMARY KEY,
  token text NOT NULL,
  kind text NOT NULL,
  target_id integer NOT NULL,
  user_id integer NOT NULL,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_share_links_token ON share_links (token);
CREATE UNIQUE INDEX IF NOT EXISTS uq_share_links_target ON share_links (kind, target_id);
