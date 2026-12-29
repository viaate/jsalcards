-- Small groups of friends for the game Call it, with no account (docs/accounts.md, Phones and
-- friends). Additive and safe on the live database: new tables only.

-- A group of up to 10 people: its time zone, the ref of its keeper (who can remove people) and
-- the SHA-256 of its invite code while there is one (code_until: when it ends, Unix ms). Its
-- school is never sent or kept. Every group made before June 30 goes on that day (src/friends.ts).
CREATE TABLE friend_groups (
  id TEXT PRIMARY KEY,
  code_hash TEXT UNIQUE,
  code_until INTEGER,
  zone TEXT NOT NULL,
  keeper TEXT NOT NULL,
  made_on TEXT NOT NULL
);

-- One person in one group: the SHA-256 of the key their phone made, a short ref the others know
-- them by, the name the others see (name_key: that name in the form two are compared by,
-- src/usernames/check.ts shownName), their newest pick (day and side; looked: they saw the others'
-- picks for that day) and the counts their phone keeps. A person not seen for 60 days is deleted.
CREATE TABLE friend_members (
  key_hash TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES friend_groups (id) ON DELETE CASCADE,
  ref TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  color INTEGER NOT NULL,
  day TEXT,
  side TEXT,
  looked INTEGER NOT NULL DEFAULT 0,
  streak INTEGER,
  right_picks INTEGER,
  told_picks INTEGER,
  flakes INTEGER,
  seen_on TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  UNIQUE (group_id, name_key),
  UNIQUE (group_id, ref)
);

-- Who the keeper removed: that key cannot join this group again. Gone with the group.
CREATE TABLE friend_bars (
  group_id TEXT NOT NULL REFERENCES friend_groups (id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL,
  PRIMARY KEY (group_id, key_hash)
);
