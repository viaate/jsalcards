# Report: the joined back part of the iPhone alerts (side/real-back)

**State: joined, reviewed, repaired, everything switched off. All of GitHub's checks are green. One push with checks was used of the three.**

| | |
|---|---|
| Commit to land | `a71487463b4445abbd8487131bdf3fa275a5fec8` on `side/real-back` (a fast-forward from `side/real-server`; the live branch is one of its ancestors) |
| Its checks | CI 51985611673: success, all 18 jobs. Status 51985611679: test success, deploy skipped. API 51985611754 and Preview 51985611711: skipped, as on every side branch |
| Sender's own run 51978755187 | read to the end: success, every job. Nothing to repair |
| Not in it | `side/real-sender-fast` (lands later, alone) |

## 1. What was joined

Three merge commits on b04e67a, histories kept: server (c6fff07), sender (8031c1e), weather (1828245). Git found no clash. One was hidden: the contract (C1) wants a switch for each weather file, and the weather part had one for both. It now has `now` and `bus_hour`, each `"off"`, `"shadow"` or `"on"`. Shadow writes under `v1-shadow/weather/`, where no app reads.

Your decisions:

| | Done |
|---|---|
| a. 5,000 phones | `MAX_PHONES`; docs/notify.md, Free plan use, has the numbers and "To raise it" |
| b. Friends' pace | docs/accounts.md: every minute for 5 minutes, then every 5. No route limits reading, so no limit had to move. The shared examples hold no pace |
| c. Joining after 3:30 PM | no trace of such a rule; 3:30 PM is only the start of picking |
| d. New code after a removal | one call, `POST /v1/friends/code`, tested and in the shared example; docs say it |
| e. No machine while off | the `watch` job reads `phones.yaml` in its last step and gives `phones=on/off`; `phones` has `needs` and `if`. `watch` runs every time and nothing else waits for it. A file that can't be read means off, with a warning. A test takes the new parts out and compares the old jobs with their old hash |
| f. 30% and `started` | docs/notify.md, "What the app can count on" |
| g. The rest | left as built |

## 2. Off means nothing changes

| What | Held by |
|---|---|
| Every old API route | the old test files pass; `golden.test.ts` "are served nowhere: with both switches off the same calls answer 404". Once, by hand: 1,238 same requests over 40 old routes to the old and the new Worker gave the same status, headers and bodies, and the old tables the same row counts |
| The chances and other forecast files | `test_weather_now.py`: `test_the_chances_are_the_same_to_the_byte...`, `test_each_file_has_a_switch_of_its_own` |
| The live reader | no file of its code changed; `live_version()` is the same in both trees (`live-ec39a93011036679`) |
| Every web push | `test_phones.py`: `test_the_web_sender_never_loads_it`, `test_whatever_breaks_here_the_site_sends_what_it_always_did` |
| The switches land off | `switches.test.ts`, `test_the_switches_land_off_and_only_on_is_on`, the config test in `test_weather_now.py` |
| The old jobs of the live run | `test_live_ingest_changes_only_its_group` |

Alone: PHONES, FRIENDS (`switches.test.ts`, all four pairs); alerts (most of `test_phones.py`), card (`test_alerts_off_sends_the_card_alone`); `now`, `bus_hour` (nine pairs in `test_each_file_has_a_switch_of_its_own`).

**What does change with everything off** (all small, none on the site's pages):

- the site's second live address also lets `live/opens.json`, `weather/now.json` and `weather/bus-hour.json` through (contract C6);
- the new DELETE routes answer (by contract, so a phone can always be taken away);
- the daily run also sweeps the empty new tables and writes the two totals, 0, once;
- the `watch` job makes one more read of GitHub's API, 10 seconds at most a try.

## 3. What the review found

Repaired, with tests:

1. **Friends' picks and counts had no limit on changes.** One phone could have used up the database's rows for the day, and stopped the site's own notifications with them. Now about 2,400 changes a UTC day from one address.
2. The weather switch, above.
3. The `phones` job took a machine in every run just to say it was off (your decision e).

Looked at and sound: route security, ids and keys (random, one answer for every wrong key), body sizes, logs (no token, no key), time zones and day change, two runs at once, a run that dies, a long pass (stops well inside its 220-second turn and the 4-minute job).

**Free database on a big storm day**, all of it on, 5,000 phones, 3,000 friends, 1,000 accounts with notifications: about **93,000 rows written of 100,000 and 2.1 million read of 5 million**. The sender's part is counted in a test (27,027 written, 324,035 read); phones signing up and friends are our sums from counted rows. It fits up to about 1,500 accounts. A day with 2,000 new phones on top doesn't fit. It is close: look at Cloudflare's own count after the first real storm.

**To decide or do, not changed here:**

1. **The privacy page isn't true yet for these parts. It must change before PHONES or FRIENDS goes on.** `web/src/copy-legal.ts` doesn't name a phone's saved schools, says Call it shows your username, and says addresses are used only for sign-in limits. Its words need the owner's yes, so I left it.
2. The admin log says "Other change" for the two friends deletions until `web/src/copy-account.ts` has words for them. Before FRIENDS.
3. Somebody with many addresses can fill the 5,000 places with made-up phones, or use up a large part of a day's rows. Limits slow it (60 an hour for one address, 2,000 a day in all). The way out is the switch.
4. Someone who knows a phone's Apple token can take over its row. Tokens are secret and never shown or logged.
5. A phone that signs up again in the very seconds of a send may lose one line of what it was told, and hear one thing twice.

## 4. Not proven

- Nothing was ever sent to Apple: the sender ran only against a made-up Apple. Open until the keys are there: sound on a card's start, a start with a channel (iOS 18 and later), a card's end reaching a phone that was off, the broadcast host.
- Speed on Cloudflare's real database, and the real count of rows.
- The new steps in a real live-ingest run. They were run as shell steps in tests, against a made-up GitHub.
- The iPhone app against this branch: not looked at here.

## 5. Landing, then switching on, one at a time

**Land** after Jan 2, 2027, all switches off. The last commit of the push must not say [skip ci], or the API doesn't deploy. Must be green before anything else:

- **API** workflow: "npm run check && npm test"; `wrangler d1 migrations apply` with `0007_phones.sql` and `0008_friends.sql` both listed as applied; `wrangler deploy`; the notice "The accounts API answers at .../v1/health"; "Make the notification key pair once" saying `kept`.
- **CI** and **Status** (the second live address) green.
- The next two **live-ingest** runs green, `phones` skipped, and in `watch` the line "phones: both switches are off". `notify` as always.
- A `POST /v1/phones` with `{}` answers 404.

| Step | Switch | Before it | Green when | Way back |
|---|---|---|---|---|
| 1 | `PHONES = "on"`, `api/wrangler.toml` | the landing green; the privacy page live | API run green; a test phone signs up, changes and goes | `"off"` and push. A phone can still delete itself; rows go after 90 days |
| 2 | Apple's three secrets, by the owner | docs/notify.md, What the owner does | nothing sends yet | delete the secrets |
| 3 | `alerts: "on"`, `pipeline/config/phones.yaml` | 1 and 2; our own phone signed up | `phones` runs, green, no warning; our phone gets one alert, once | `"off"` and push; the next run skips the job |
| 4 | `card: "on"`, same file | some quiet days of 3; the app ends a doubled card itself | one storm morning on our phones: starts, changes, ends | card `"off"` **first**, alerts still on, wait for two live runs so running cards end, then alerts if wanted. With both off at once, cards stay up until they go stale (90 minutes) |
| 5 | `FRIENDS = "on"`, `api/wrangler.toml` | privacy page; admin log words; not on the same day as 1 | API run green; two phones make, join, pick, look, leave | `"off"` and push. Leaving still works |
| 6 | `now: "shadow"`, later `"on"`, `pipeline/config/weather-now.yaml` | the landing green | the next forecast run (they last up to 320 minutes) logs `predict: weather:` and the file is under `v1-shadow/weather/`, then `v1/weather/` | `"off"` and push, seen by the next forecast run. The old file gets too old by itself |
| 7 | `bus_hour`, the same way | 6 is quiet | the same | the same |

**Way back for the landing itself:** with all switches off nothing needs it. If it must go, revert the code but keep the two migration files: the tables are empty, no old code reads them, and Cloudflare doesn't undo a migration.

## 6. Run here

On this machine, on the files of the commit above, all green: api types and tests (228, 36 and 1); status types and tests (139); web types, format, copy lint, lint and site tests (5,247, 13 skipped); pipeline ruff, format, `mypy --strict`, tests (32,869, 600 skipped for data that isn't in the repository) and timing tests (53).

Not run here, only on GitHub: the browser tests (e2e), web speed, social, the storm drill and the coverage bar over all parts together. The comparison of the old and the new Worker was a one-off script and isn't in the repository.
