# Report: xposts-land

**Ready to merge.** Branch `side/xposts-land`, head `ff65467dbcf2dc8655e24ad768b2ebf7546987c4`, on top of
`7293ad8` (the live branch had not moved at the push). It was pushed once. Nothing was posted, and there
was no call to X.

**Merge it between 1 PM and 6:30 PM Eastern, or after 1 AM and before 5 AM.** No closings window is open
then. See "What to know before landing".

## GitHub's checks on the head

| Run | Result |
| --- | --- |
| CI 51757412108 | green |
| Status 51757412139 | green |
| iOS core 51757412052 | green |
| iOS words watch 51757412102 | green |
| iOS app 51757412129 | green, with one job red that is allowed to fail |
| API, Preview, Getsnowlight | skipped on a side branch |

The red job is `duo (xcode-27, may fail)`, test `ChanceDetailsTests.testACalmDay`. This branch changes no
file under `ios/`, and the same test passed in the other jobs of the same head.

- **Cause:** the test walks `family.files.keys`, a Swift dictionary, so its order is random in each run.
  When it meets "night, no comparison, less" (one case only) before the calm key, `XCTUnwrap` records a
  failure even inside `try?`. Found by reading the test and its fixture, not by reproducing it.
- **Fix, not made here:** skip the keys that start with "night" before calling `model` in that test. It
  can turn red on any branch until then.

## What is in it

1. **The join** of `7293ad8` and `f90674a` (merge `9189db4`), both sides kept. In `post.py` the morning is
   compared with what still stands from the evening (`evening_word`).
2. **The two decisions** (`0e47cc8`): the third morning report, and Rhode Island by its own name. On the
   school directory Rhode Island is the only state that one metro nearly covers (Providence holds 92% of
   its schools; next are Las Vegas with 58% of Nevada's and Wilmington with 54% of Delaware's). New
   Hampshire has no metro near that, and Hawaii is not among the states the reports know. D.C.'s own
   district alone reads "Washington, D.C. area ... D.C. Public Schools: all 115 closed".
3. **Repairs after a fresh review** (`ff65467`). Seven reviewers read the diff, the rehearsed days and the
   cards, and two more tried to refute what they found. Fixed, each with a test unless noted:
   - A morning repeated the evening's closings when the story turned from a metro into its big district.
   - After "delays tomorrow" and then "the big district is closed tomorrow", a morning back at delays said
     nothing, or said "up from" a number we had taken back.
   - One morning could tell a metro, then a district across the state line that the metro had counted.
   - D.C.'s closings could be hidden behind its own district's delays, or held back after them.
   - One Illinois district had an unreadable name (no test of its own).
   - The post page's search stayed empty after a failed download. It now asks again.
   - Lines in docs and comments that were no longer true.

`pipeline/snowlight/sources/xaccounts.py` and `social-post.yml` differ from the live branch only by what
the side lane already had. Nothing was changed there here.

## What a follower sees (made-up closings, real directory, Eastern times)

| Day | Posts |
| --- | --- |
| One state | 7:08 PM Newark area, Ohio; 7:48 PM Ohio 190; 5:38 AM Ohio 1,822, "up from 190 last night" |
| Eight states at once | 8:28 and 9:08 PM one district each; 5:38 AM Michigan; 6:18 AM Ohio; the rest held |
| Delays turn to closings | 7:08 PM 289 delayed; 6:58 AM 308 closed |
| A huge district alone | 6:18 AM "all 186 schools closed", once |
| Closings over four hours | 5:38 AM Boston area 215. Later growth is not told (existing rule) |
| The list goes dark and comes back | one post, nothing twice (whole, in part, and with an old file) |
| Two storms in one day | evening and 5:38 AM New Hampshire; 7:38 AM Salt Lake City area 80; 8:58 AM Utah 530, as the third |
| Caps reached | 4 posts, then all held |
| Two small delays, then a big city | Hartford 126, Albany 84, then 7:38 AM Chicago area 1,191 closed, as the third |
| Rhode Island | evening one district; 5:38 AM Rhode Island 245 (80%) |
| D.C. | 5:38 AM its district delayed; 6:58 AM closed; 8:18 AM Washington, D.C. area 1,487 |
| Chance, Jan 5, 0 / 3 / 60 areas | none / Ohio 4:08 PM and Pennsylvania 5:28 PM / New York State and Texas, the rest held by 2 a day |
| First runs after landing | nothing old and nothing twice; with no closings, no post |
| The way back, after the morning's posts | nothing twice, the next day normal |

Every text was at most 280 characters, had no @ and differed from the one before. Counts and shares were
recounted by a script. The rehearsal used a stand-in for X and for the database.

**Cards:** 19 were made by the real renderer with made-up closings (closed, delayed, remote, chance) and
looked at in full size and at 360 px. Words, counts, colors and zones were right and nothing was cut off.
The templates are unchanged. These cards were made before the repairs, which touch no card code.

## What to know before landing

- **Inside an open window** the live version's rows for a single district do not name its city. For that
  one window the new code could tell the city's area as delayed after its big district was told as closed,
  or repeat a district's evening closings the next morning. Outside the windows, with no district report
  out for the coming morning, neither can happen.
- **Going back inside a window** can repeat one single-district report, since the old code cannot read its
  slot. This was seen once in rehearsal. Go back between the windows, or switch the reports off first.
- An evening with 2 reports leaves the morning only 2 (both are on the same UTC day), so no third then.
- **Left as it is:** a district across a state line can still be told again if its metro was told earlier
  and has since dropped out of the run's stories.

## What to watch in the first runs

    gh api "repos/viaate/jsalcards/actions/workflows/social-post.yml/runs?per_page=10" \
      -q '.workflow_runs[]|[.id,.display_title,.status,.conclusion,.created_at]|@tsv'
    gh api "repos/viaate/jsalcards/actions/runs/RUN_ID/jobs" -q '.jobs[]|[.id,.name,.conclusion]|@tsv'
    gh api "repos/viaate/jsalcards/actions/jobs/JOB_ID/logs" | grep -aE 'social: |::(error|warning)::'

- Good in the render job: "the storm stories are storm-...", then "the storm-1 card is style c", up to 3.
- Good in the post job: "took the render job's ...", then "posted storm-... as ...", or "...: not posted"
  with its reason. A quiet map is green with no post.
- Bad: "the render job's cards were not taken", "the render failed every try", "is refused", or two posts
  about one place in one part without a worse status in the second.
- What was posted (reads only): `SELECT slot, state, claimed_at FROM social_posts WHERE slot LIKE 'storm-%'
  ORDER BY claimed_at DESC LIMIT 10` and `SELECT slot, lead, count FROM social_storms ORDER BY slot DESC LIMIT 10`.

## How to take it back

- **Only the reports:** `STORM_POSTS = off` (or `CHANCE_POSTS = off`) in `social/facts.md` and
  `social/facts-at-launch.md`, one commit. A run already going must be cancelled.
- **All of it:** `git revert -m 1 MERGE_COMMIT` on the live branch, between the windows. The database needs
  no change.

## Checks run here

- `tests/social`: 3,259 passed, 43 skipped, with browsers. 39 of the skips are queue rules that do not
  apply now, 2 need a folder of real days, 1 a deployed directory, 1 a queued post already sent.
- `tests/notify`, `tests/stations`, `tests/predict/test_lines.py`, `tests/live/test_storm_start.py`:
  4,104 passed. `mypy --strict`, ruff check and format: clean.
- Web: check, lint, format:check and lint:copy clean. The full vitest run had 4,566 passed and 1 failed; the
  failure was a mistake in a new test. It was corrected and all of `src/post` passed; CI ran the rest.
- Post page: there is no Playwright spec of the page itself. `shell.spec.ts`'s test of its build step passed
  on desktop (its phone copy skips itself). The built page was also driven in Chromium with made-up
  closings: a town, a ZIP code, words, accounts and picture.

## Not checked

- Nothing was sent to X, and no workflow was started. The live watch, the relay between real jobs and the
  real database were not exercised.
- The first live render on GitHub's machine with January's map.
- The accounts on the post page were not looked up on X.
- Whether the closings lists carry entries on a holiday; a report would tell them as given.
