# Report: model-land

## Short

`side/model-land` is ready to be merged. Head `5ac7e1a`, started from `7293ad8` (live since Dec 25,
06:45Z) with `bb6e391` merged in. Every
GitHub check on it is green: CI run 51773563255.

- **Land it before Mon Jan 4, 2027.** One ordinary push is enough. The first day the new rule can touch is
  Tue Jan 5. Nothing a visitor sees about a chance changes before that.
- **The live branch has moved** since I started: it is at `ff65467` now (18 commits: posts, cards, the post
  page). It merges with `5ac7e1a` with no clash. I ran the whole suite on the two joined
  here, and it is green (section 7). Playwright has not run on the join.
- **The next iPhone push fails** until the golden files are made again (section 5).
- **Before Jan 11**: read the highs for West Virginia and New Mexico (section 6, item 1).

| Commit | What it did |
|---|---|
| `3455fcd` | The join: `7293ad8` + `bb6e391` |
| `d5d3d5c` | Kentucky takes Missouri's level (`full: [mo, ky]`); "on Friday" words |
| `3f0693c` | The rule by the forecast high is asked in the WV and NM test, in a frozen file of its own |
| `c927fd6` | Words repaired; no watch sentence where school said it is on |
| `ee8bfa4` | Highs read stops after 15 s; closed districts found faster; landing steps in the docs |
| `22fe535` | Docs only |
| `4d19325` | Repairs from the last review |
| `5ac7e1a` | A type repaired in one test |

### Runs

| Commit | Run | Result |
|---|---|---|
| `4d19325` | CI 51769122178 | Red in one job, "pipeline checks": mypy could not tell the type of a lambda in a test I wrote (`tests/predict/test_state_highs.py`). All else green |
| `4d19325` | Preview 51769122195 | Skipped, as on every side branch |
| `5ac7e1a` | CI 51773563255 | Green in all 15 jobs |
| `5ac7e1a` | Preview 51773563123 | Skipped |

Two of the four pushes with checks were used.

## 1. What a visitor sees differently

Only on a school day right after a day school was off under a winter alert. In a comparison of 45 made-up
cases on the old and the new code, 14 were the same, and no sentence on the new side was false.

### The number

A day with no alert, before the forecast's snow is added. It was 32% in every state.

| Forecast high | 20 or 32 | 38 | 45 or 60 | No high read |
|---|---|---|---|---|
| Missouri, Kentucky | 49% | 24% | 8% | 32% |
| Every other state | 14% | 5% | 1% | 8% |

With 3 inches of snow in the forecast, at 20 / 32 / 38 / 45 / 60 degrees / no high: Missouri 49, 49, 24, 17, 17,
32; Kentucky 49, 49, 24, 16, 16, 32; Michigan 14, 14, 13, 13, 13, 13.

An alert day right after a closing starts no lower than the larger of 32% and this number. So a Kentucky
advisory day at 32 degrees or less starts at 49%.

Not changed: Mon Jan 4 and Martin Luther King Jr. Day (1%), and private schools the day after a closing.

### The sentences

On a Monday, or a Tuesday after a holiday Monday, "the day before" is "on Friday".

| When | The words |
|---|---|
| Under 32 | School was off the day before, and it stays below freezing. The forecast high is 25 degrees. On cold days like this, more schools stay closed. |
| 32 | School was off the day before, and it does not get above freezing. The forecast high is 32 degrees. On cold days like this, more schools stay closed. |
| 33 to 44 | School was off the day before. The forecast high is 38 degrees. The colder it stays, the higher the chance. |
| 33 to 44, raised by snow | School was off the day before. The forecast high is 38 degrees. The forecast has snow or ice, so the chance goes up. |
| 45 or more | School was off the day before, but it warms up to 52 degrees. On days this warm, most schools open again. |
| 45 or more, raised by snow | The same, then: The forecast has snow or ice, so the chance goes up. |
| No high | School was off the day before. We have no forecast high for Tuesday. So the chance starts at a set number. |
| Alert, under 32 | School was off the day before, and it stays below freezing. A winter advisory is out too. On cold days like this, more schools stay closed. |
| Alert, 33 or more | School was off the day before. The forecast high is 34 degrees. A winter advisory is out too. The colder it stays, the higher the chance. |
| The alert ended | "A winter advisory was out for Thursday. It is over now." in place of "A winter advisory is out too." |
| A watch | A winter storm watch is out for Wednesday. The National Weather Service is watching for a big storm. If the watch turns into a warning, this chance goes up. (Or "can go up", or "it can go up more".) |
| A cold watch | A cold watch is out for Wednesday. The National Weather Service is watching for very cold air. |

**The start row** is titled "Right after a day with no school":

> This chance comes from Missouri's list of school days lost to weather. Those are days right after a winter
> day with no school. The chance is highest at 32 degrees or less. It is lowest at 45 degrees or more.

Kentucky adds "We use Missouri's list in other states too." The states with the lower level add "In most
other states, fewer schools stay closed a second day, so we start lower."

**Missouri's own record**, where it is still named, now says "the next school day": "School was closed or
remote for winter weather on Friday. In Missouri, more than 3 in 10 districts have no school the next school
day."

**How Snowlight guesses** now says of that day:

> They stayed closed more often when it stayed cold. So the chance follows the next day's forecast high. It is
> highest at 32 degrees or less, and lowest at 45 degrees or more. Kentucky's own school calendars show much
> the same on cold days. So a day like this starts at the same chance there. In most other states, fewer
> schools stay closed a second day, so the chance starts lower there. We use this when school was off under a
> winter alert and the next day has none. If the next day has an alert, it never starts lower than about 1 in
> 3, in any state. It also never starts lower than the same day would with no alert. If we have no forecast
> high for that day, the chance starts at a set number.

## 2. Landing, and what to watch

The full order is in `docs/predict.md`, "Landing it and going back". Late, after Jan 3: push first with
`day_after_high.serve: "off"` and `day_after_lent: "on"`, wait for the deploy, then turn both lines.

**Right after the push.** The site must be up before a file can hold the new words' base.

```sh
gh api "repos/viaate/jsalcards/actions/workflows/preview.yml/runs?per_page=5" \
  --jq '.workflow_runs[]|[.id,.head_branch,.head_sha[0:7],.status,.conclusion]|@tsv'
gh api "repos/viaate/jsalcards/actions/runs/RUN/jobs?per_page=50" \
  --jq '.jobs[]|[.name,.status,.conclusion]|@tsv'        # RUN: the id above; "deploy" must be success
```

**The first predict run on the new code.** A run under way keeps its old code for up to 320 minutes. Find
the first one whose commit is the landed one:

```sh
gh api "repos/viaate/jsalcards/actions/workflows/predict.yml/runs?per_page=5" \
  --jq '.workflow_runs[]|[.id,.head_sha[0:7],.status,.conclusion,.run_started_at]|@tsv'
JOB=$(gh api "repos/viaate/jsalcards/actions/runs/RUN/jobs" --jq '.jobs[0].id')
gh api "repos/viaate/jsalcards/actions/jobs/$JOB/logs" > predict.log   # a finished job; while it runs, the web page
grep -E "predict: (pass|day after|days off|dark|no parts|the host did not)|high was not read" predict.log
```

| Line | Good | Look closer |
|---|---|---|
| `predict: pass N (grid) ok in ... s` | Every pass | `dark` |
| `predict: day after: ... N by the day's forecast high (M not read) and K alert days held up by it` | From Jan 4 on, after a day with closings under an alert. M near 0 | M large: those days say 32% or 8% |
| `...: the day's high was not read: ...` | None. Alaska and Hawaii never have one | The same place on pass after pass |
| `predict: the host did not take the parts`, `predict: no parts this pass` | None | More than two passes in a row: a link to one school may be old |

**The public file.** Before Jan 4, 08:00Z the count has to be 0. After it, the count is above 0 only if
schools closed the day before.

```sh
curl -s https://viaate.github.io/snowlight-live/v1/predictions/latest.json | jq '{generated_at, days,
  after_high: [.districts[].days[] | select(.why.base.kind == "after_high")] | length,
  no_high: [.districts[].days[] | select(.why.base.kind == "after_high" and .why.base.high == null)] | length}'
curl -sI https://viaate.github.io/snowlight-live/v1/predictions/parts/0.json | head -1     # 200
```

Then open one school with such a day on the site: the headline, the start row and the number must agree.

## 3. Taking a piece back

Each setting counts from the next predict run; the trial's from the next pass. The tests that hold a setting
and the table near the top of `docs/predict.md` must say the new one in the same commit.

| Piece | Do this | Then |
|---|---|---|
| The rule by the high | In `pipeline/config/predict.yaml`, both: `day_after_high.serve: "off"` and `day_after_lent: "on"` | 32% in every state, as today |
| The high alone | `day_after_high.serve: "off"` | Missouri 32%, all others about 1%, Kentucky too |
| Kentucky | `full: [mo]`, and take the two sentences on Kentucky out of `nextDayCopy.by_high` in `web/src/copy-how.ts` | Kentucky 1% to 14% |
| A storm over the days off (off now) | `days_off.mo.serve: "off"` | As today |
| The trial | `serve: off` in `pipeline/config/trial.yaml` | Chances without it from the next pass |
| The added test question | Do not take it back once a state is scored. It changes no served number | |
| The code | First the two lines of the first row; wait for a file with no `after_high`; then the older code. The older code refuses a file that has one | As the first row |
| All chances | `docs/predict.md`, "To stop the chances" (`predict blank`) | None |

I ran these on three made-up days at `4d19325`. With the trial off, and with the days off off, the file is
byte for byte the one without them. With the high off and the lent line on, it differs from what is live only
in the watch (`why.watch`) and in `why.base.borrowed`. The old site shown a new file gives the right number
and no words.

## 4. For you to decide or know

1. **January's judging.** The table in `docs/predict.md` allows two changes that are not a config line: a
   smaller L (0.9), and going back to 32% in Missouri and Kentucky alone. Both need code. No line can raise
   Missouri and Kentucky.
2. **`full: [mo, ky, wv, nm]`**, what a pass of the test would allow, is refused by `config.py` until wv and nm
   are let in.
3. **West Virginia's counts of this winter in public.** `bb6e391` brought a docs row that split the 2 days of
   this winter by state. The row no longer does, but the side branches' history has it, and an older row near
   line 1564 of `docs/predict.md`, live before this work, still has such counts. I did not use either.
4. The registered watch test gets no rows from days a district said are on.
5. The snow forecast's reader can still hang on a very slow host. The highs' reader now stops at 15 s; the
   snow one was not changed, only written down.
6. The Kentucky figures in the docs are yours. I did not count them again.

## 5. The words the iPhone app needs

Nothing under `ios/` was changed. Until this is done the app shows the right chance with no reason, and
`node ios/tools/gen-golden.mjs --check` fails, so the next iPhone push fails.

- **The new base** `after_high`: `points`, `high` (left out when it was not read), `lower` (left out when
  false), and at most one of `alert` or `weather`, never without a `high`.
- **The headlines**: every row of the table in section 1, with "on Friday". In `web/src/copy-chance.ts`:
  `afterHigh`, `highFloor`, and the watch lines.
- **The start row's title and words**: `ordHigh`, `ordHighEnds`, `ordHighLower`, `ordAfterFloor` ("With a winter
  advisory, this day starts no lower."). At a day with no high in Missouri or Kentucky the row says Missouri's
  record instead.
- **The base sentence** (function `afterHigh`): "This day comes right after a day with no school. The forecast
  high is 38 degrees, and the chance follows it." With no high: "This day comes right after a day with no
  school. We have no forecast high for it. So the chance starts at a set number." An alert day puts "It starts
  no lower than if no alert were out." in front; a lower state puts `ordHighLower` behind.
- **Changed words**: "the next school day" and "on Friday" in Missouri's record lines; no watch line where
  school said it is on.
- **The day before**: `schoolDayBefore` in `web/src/data/school-calendar.ts`.
- Then `node ios/tools/sync-fixtures.mjs`, `node ios/tools/gen-golden.mjs`, and the rules version it prints
  into `RulesVersion.swift`.

## 6. Still to do by the lead

1. **Read the highs** before the school-day files come (West Virginia's is due Jan 11), from `pipeline/`:
   `uv run snowlight predict state-highs --state WV --weather DIR/WV/weather.parquet --out DIR/WV`, then the same
   for NM. About 36 and 30 minutes. My copies were temporary and are gone with my machine.
2. Then the score, once, with `--highs` for both states. The exact command is in `docs/predict.md`, "What to run
   for it". It is refused without the highs.
3. The highs begin in 2018-19. So 1,512 of 2,164 possible district-days in West Virginia have one, and 1,378 of
   2,300 in New Mexico.

I opened no closing of either state and never ran the scorer on real files: the rehearsal used real alerts,
real highs and made-up closings.

## 7. Checks

**On my machine, at `4d19325`:** pipeline 4,638 + 8,236 + 18,310 tests passed, 600 skipped in the last part, 53
timing tests passed, coverage 96%, ruff clean; web check, lint, format and build clean, 344 copy tests and
4,510 others passed. At `5ac7e1a` I ran mypy (clean, 1,017 files), ruff and the one changed test file again.

**On my machine, `5ac7e1a` joined with `ff65467`** (the join was not pushed): pipeline 4,741 + 8,236 + 18,497
tests passed, 600 skipped in the last part, 53 timing tests passed, coverage 96%, ruff and mypy clean; web
check, lint, format and build clean, 344 copy tests and 4,613 others passed, 13 skipped.

**Speed**, three rounds each, old against new, on a quiet machine, before the last repairs: a full pass after a
ten-state storm 29.4 s and 29.0 s; the leaderboard 11.1 ms and 11.3 ms (limit 50); most memory 961 MB and 1,061
MB. A slow or silent host for the highs costs a pass 15 s at most.

**Not checked:**

- The deployed site, and how long a real landing takes on GitHub.
- The iPhone app itself.
- Playwright on my machine, and Playwright on the join with `ff65467`. GitHub ran it on `5ac7e1a`.
- Speed after the last two repairs (more files kept in memory: 6 to 16; the 404 answer).
- A whole pass against a slow host, end to end. Only the highs' part was tried.
- Share cards and notifications in the reader comparison.
- The numbers of alert days with this winter's live levels. Those above use the registered starts.
- `state-test-levels --check` on Missouri's real history.
- Older code reading the new frozen record's `hi`: read in the code, not run.
- The nine-day version of the take-back proof ran on `3455fcd` only; the three-day one on `4d19325`.
