# Report: the sender of iPhone alerts and storm cards (lane 2)

**State: built, reviewed three times, repaired, switched off. CI green.**

| | |
|---|---|
| Branch to merge | `side/real-sender` at 8031c1e (from b04e67a) |
| CI run | 51978755187, on 8031c1e, every job green |
| CI run before it | 51976353491, on 150b8da: one test failed. The check that guards the private closing records read two names in the new code as a use of them. Both are renamed or rewritten; the check is unchanged |
| Port probe run | 51976353584, green |
| Later, alone | `side/real-sender-fast` at 016f257: one change (4e11d84) and a merge of 8031c1e. No CI run of its own |

With both switches `"off"` in `pipeline/config/phones.yaml` and no Apple secret, a run says one line and stops.

## Decide before you merge
1. **The job asks GitHub for one more machine in every live-ingest run, also while it is off.** If GitHub strands that machine, the next runs wait, as already happens with `notify`. A repository variable in the job's `if` would avoid it while off, but that is a setting, so I did not make one. The contract names a job in live-ingest.yml, so I kept it there.
2. **The free database plan is the real limit on phones.** A storm day with 10,000 phones is about 0.66 M rows read and 61,000 written (your guess: 0.7 M and 52,000). The site's own notifications write 49,000 with 5,000 accounts, and the limit is 100,000 for everything. So 10,000 phones fit with about 1,000 such accounts, not more. When writes run out, web notifications stop too. docs/notify.md says so.

## Proven, and how
- **A fake Apple over real HTTP/2 and TLS** (`tests/notify/apple.py`, 53 tests in `test_apns.py`): headers, bodies to the byte, each answer in the brief, channels made and deleted, dead connections. Also: Apple closes with requests under way, closes in the middle of an answer, lowers its limit under load, refuses single requests, is slow, or never answers.
- **Storm, 10,000 phones, real HTTP/2, one closing pass**: 33,617 alerts in 28 s. The pass that started 7,334 cards took 6.5 s. Limit in the brief: 200 s.
- **Storm, whole day**: measured with 2,000 phones over HTTP/2 (132,959 read, 12,638 written, slowest pass 3.2 s). The suite's 10,000-phone day has a quick stand-in for Apple and holds under 750,000 read and 65,000 written. A host that takes only 50 requests a second still ends the pass under 160 s.
- **Dry runs over the public history, 1,500 made-up phones, one pass every 30 minutes**, below. In both: no alert twice, no card started after its call, none left running, no channel left.
- **166 random mornings** (killed runs, lost answers, missing files, gaps of up to 3 hours, calls that change): no alert missing or doubled, every card ended. Two mornings had a doubled card start (question 2). Two cards started for a school whose listing had come and gone before 4:30 AM. 26 mornings ended with a channel still there: in the three I opened, the test day stopped before noon in Chicago, when it is deleted. I did not open the other 23. This script is not in the repo.
- **The web sender sends the same bytes** with the new job failing: a test compares them.
- `live_version()` is `live-ec39a93011036679` before and after.
- **On this machine**: all of tests/notify (371), all of tests/live (6,282), the workflow tests, ruff, `mypy --strict snowlight tests`. The full tests/live run here was before the last small edits; CI ran everything on the final commit. The storm, dry-run and random-morning numbers are from just before those edits too (the port in a header, two names).
- **Ports**: api.push.apple.com:443 and api-manage-broadcast.push.apple.com:2196 both open from a GitHub machine, HTTP/2, certificate good.

| Dry run | Alerts (status, chance, night) | Cards from 30% / 50% / 70% | Channels | Ends |
|---|---|---|---|---|
| Dec 15 | 3,192 / 0 / 296 | 10 / 0 / 0 | 4 / 0 / 0 | 8 at 6:00, 2 at 8:00 |
| Dec 23 | 176 / 669 / 630 | 792 / 329 / 71 | 433 / 218 / 42 | all at 8:00 |

All cards started at 5:00. 8:00 is the 30-minute step: with a pass every 5 minutes a card with no call goes at 7:45 (tested). I stopped a 5-minute dry run part way when the code changed and did not repeat it.

## Not proven
- Nothing was ever sent to Apple, and there is no key yet. **On a real phone, look at**: does the card's start make a sound (Apple's pages name no sure way to start without one), does the start work with a channel (iOS 18 or later), does an `end` reach a phone that was off.
- Apple's pages do not agree on the host for broadcasts: the server list says api.push.apple.com, some samples say api-broadcast.push.apple.com. The code uses the first.
- D1's real speed with 10,000 full rows.
- `side/real-sender-fast`: only its own 91 script tests, ruff and mypy on its test file, on this machine. Run CI on it before it lands.

## What the reviews found, all repaired unless listed below
- Apple closing a connection could stop a pass and ring everyone again, or put two cards on a phone. The HTTP library could also lock up when Apple lowered its limit. The sender now has its own small connection on `h2` (new file `notify/wire.py`, not in your list of files).
- With over half of old installs gone, living phones waited up to an hour. Now all get theirs in the first pass; nobody is deleted. It stops only at 19 of 20 of 200 or more.
- A card could stay up for hours because of a neighbour school with no card, a phone that changed schools, or a gap past noon. A pass with old live files could cost the whole card.
- With a wrong key or Apple down, each pass read every waiting phone again. Now it waits 30 or 15 minutes.
- Apple would have seen a new sign-in token every 5 minutes. It now sees one each half hour.

Left as they are:
- A long pass (up to 4 minutes) can hold the next live-ingest run back by up to 5 minutes.
- If the site is being deployed as a pass begins, the wait uses up part of its sending time; the rest goes out at the next pass.
- With more than 12 schools that differ from their district, the rest show the district's word. The log counts them. The contract fixes 12.

## Questions
1. **From what chance is it a storm morning?** The contract does not say. I chose 30% (`STORM` in `card.py`). On Dec 23 nearly every card from 30% was for a school that never called. On Dec 15, 50% would have shown none, though 1,582 schools had a status.
2. **May the card's `started` be written before the push?** The contract says after Apple took it. A run that dies in between can give up to 200 phones a second card. Writing first would give them none instead. Or the app ends a doubled card itself.
3. **Are these fine?** Early dismissal: the card goes 30 minutes after the call. "After the call" counts from when the sender first saw it. A delay with no start counts from 8:00 AM, one with no length as 2 hours. A start with no answer counts as started. A phone that is off gets its card only within 30 minutes. A test build (`sandbox`) gets alerts but no card.

## For the owner, to switch it on
docs/notify.md, "What the owner does": tick Push Notifications and Broadcast for the app id, make the key, set the three secrets, then `alerts: "on"`, later `card: "on"`. Time-sensitive alerts also need that capability in the app.

## How to take it back
- Fastest: both switches `"off"`. In the middle of a morning switch the card off first and wait two passes, or cards stay up until Apple takes them down.
- All of it: revert the merge. No database change and no setting comes with it. The rows it wrote in `phone_state` can be deleted.
- The fast start: revert 4e11d84. The watch then checks every 5 minutes as before.
