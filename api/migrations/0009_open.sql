-- The Snowlight API for other people's programs (docs/open-api.md). Additive and safe on the live
-- database: new tables only. No index on anything a call changes, so that a call writes one row
-- in open_accounts and one in open_days and nothing else.

-- One row per account that made a key. The count is the account's, whichever of its keys asks:
-- used is this month's calls (UTC, YYYY-MM), used_1 and used_2 say which key they came through,
-- in_minute counts the calls and finds of one clock minute, finds the id searches of one day.
-- mark is the random id of the newest counted call (src/open/count.ts). What was asked is never kept.
CREATE TABLE open_accounts (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free',
  terms INTEGER NOT NULL,
  month TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  used_1 INTEGER NOT NULL DEFAULT 0,
  used_2 INTEGER NOT NULL DEFAULT 0,
  last_month INTEGER NOT NULL DEFAULT 0,
  minute INTEGER NOT NULL DEFAULT 0,
  in_minute INTEGER NOT NULL DEFAULT 0,
  day TEXT NOT NULL,
  finds INTEGER NOT NULL DEFAULT 0,
  mark TEXT NOT NULL DEFAULT '',
  made_at INTEGER NOT NULL
) WITHOUT ROWID;

-- At most two keys an account. key_hash is the SHA-256 of the key, which is shown once and never
-- kept. hint is its last four characters. stopped: the admin stopped it.
CREATE TABLE open_keys (
  key_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES open_accounts (user_id) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK (slot IN (1, 2)),
  name TEXT NOT NULL,
  hint TEXT NOT NULL,
  stopped INTEGER NOT NULL DEFAULT 0,
  made_at INTEGER NOT NULL,
  UNIQUE (user_id, slot)
) WITHOUT ROWID;

-- What all keys together did on one UTC day, held under a ceiling so that the site keeps its share
-- of the database (src/open/plans.ts).
CREATE TABLE open_days (
  day TEXT PRIMARY KEY,
  asks INTEGER NOT NULL DEFAULT 0,
  finds INTEGER NOT NULL DEFAULT 0,
  changes INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
