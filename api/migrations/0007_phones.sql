-- iPhones that want alerts, with no account (docs/accounts.md, Phones and friends). Additive and
-- safe on the live database: new tables only. Nothing here sends anything: the sender runs in
-- GitHub Actions (pipeline/snowlight/notify) and reads these tables over the Cloudflare API.

-- One row per iPhone: its id and the SHA-256 of the secret it was given, the address Apple gave
-- it (token), its schools (a JSON list of {id, name}, home school first) and its choices, as
-- notify_settings has them. card and start_token are for the storm card. sent is what the sender
-- already told it, and the sender alone fills it; failures and failing_since count Apple's
-- refusals in a row. The days are UTC. A phone not seen for 90 days is deleted (src/phones.ts).
CREATE TABLE phones (
  id TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  env TEXT NOT NULL CHECK (env IN ('production', 'sandbox')),
  schools TEXT NOT NULL,
  status INTEGER NOT NULL,
  chance INTEGER NOT NULL,
  threshold INTEGER NOT NULL,
  night_before INTEGER NOT NULL,
  night_time TEXT NOT NULL,
  quiet_from TEXT NOT NULL,
  quiet_to TEXT NOT NULL,
  card INTEGER NOT NULL DEFAULT 0,
  start_token TEXT,
  sent TEXT NOT NULL DEFAULT '{}',
  created_on TEXT NOT NULL,
  seen_on TEXT NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0,
  failing_since INTEGER
);

-- Which phones saved a school, so the sender reads only the phones a change is about. The Worker
-- writes it, and only when a phone's schools change.
CREATE TABLE phone_schools (
  school_id TEXT NOT NULL,
  phone_id TEXT NOT NULL REFERENCES phones (id) ON DELETE CASCADE,
  PRIMARY KEY (school_id, phone_id)
) WITHOUT ROWID;

CREATE INDEX phone_schools_phone ON phone_schools (phone_id);

-- The sender's own memory (rows seen and card). The Worker never reads it.
CREATE TABLE phone_state (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
