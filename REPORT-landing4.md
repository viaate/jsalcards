# Report: landing4, five pieces of work in one tree

**Ready to land: `side/landing4` at `d6cd94c4662865b344cc6a4197d2faf943a3ca57`, CI run 51794626749 green, all 15 jobs.**
It stands on `side/land3` (d9de8c6), which must be live first. Best hour: **Sat Jan 2, 2027, 17:45Z to 19:30Z** (12:45 to 2:30 PM Eastern). Hard limit: **Mon Jan 4, 08:00Z**.

- `live_version()`: `live-ec39a93011036679` before, `live-ec39a93011036679` after. **The same**, so no quiet moment is needed for it.
- No chance moves outside the day right after a winter closing.
- The push posts nothing.
- Before the push somebody with access to the settings must look for a variable (see "What the lead must decide", 1).

## What a visitor sees differently

1. The day after a winter closing follows its forecast high. 32 degrees or less: 49% in Missouri and Kentucky, 14% elsewhere. 45 or more: 8% and 1%. Before, it was 32% everywhere. First such day: Tue Jan 5.
2. When a winter storm watch or cold watch is out and no alert counts yet, the panel says so. The chance does not move for it. This can show from Sun Jan 3, 08:00Z.
3. The words are shorter and plainer in the Why card, How Snowlight guesses, settings, flights, school pages and the 404 page. On a Monday it says "School was off on Friday".
4. "Oakville school" now finds Oakville Elementary and its like.
5. The terms say what flakes are for: fun in the Call it game, no cash value, not for sale.

Nothing else can be seen. Season marks and `feels_7am` are sent for the iPhone app; the site reads neither. The video tool is not in the site.

## What is in the tree

First parents, from the bottom:

| Commit | What |
|---|---|
| c1511f6 | merge of side/model-land (5ac7e1a), no clash |
| 39825d2 | merge of side/words (5807a26; the branch's tip 8dbf398 has the same tree), 7 files settled by hand |
| 2b5036b | ddd6b46: `marks` in season.json |
| 735f19f | 73e480e: `feels_7am`, switch on |
| d09734a | merge of side/town-six (01f3049), no clash |
| ce2fc6a | web part of 0af2e8d: the word "school" in the search |
| a73b236 | small repairs a to d |
| 2c447af | the approved words of the terms |
| 4786049 | merge of side/town-ten (58e376b), no clash |
| 26ac783 | repairs after the review: words, tests, docs |
| d6cd94c | repairs after the second check: search, two tests, the way back in the docs |

**Small repairs.** a: LATE is closed unscored, in the table and as a dated note under the registered text; the pinned text is untouched. b: both tests of ee34a80 are in. c: "its state" is "this state"; the other line is now "That number counts how often these alerts come here, too." d: done, see decision 2. e: none repaired, listed under "Known gaps".

**When a chances file is too big**, words now give way in this order: `feels_7am`, the watch, the late alert, alert over. A test holds it.

**The search.** Checked on the real index with 31,363 texts: the school meant is on the list for 23,787 of 25,800, from 21,762. No nonsense hit. Typing is not slower in the bench (p95 1.7 to 1.9 ms, limit 8). One fault was found and repaired: names written "... Schools" had dropped (of 418 such schools 15 had left the list; 1 does now). Known and left: with the map far away, the exact name typed can leave the list (about 3 to 5 in 1,000), as schools near the map go first. The idea is the app's, the details are not the same: the app also drops "the" and "my", reads "hs" and "ps121", and lists up to 60. **After this repair the app should follow it.**

## Heads and runs

| Head | Run | Result |
|---|---|---|
| 2c447af | CI 51781880331 | red: two tests held the How page to its old words; repaired in 26ac783 |
| 26ac783 | none | pushed with "[skip ci]" |
| d6cd94c | CI 51794626749 | **green**, all 15 jobs (13:46Z to 14:02Z, Dec 25) |

Two of the four allowed CI pushes were used.

**Run here**

| Check | At | Result |
|---|---|---|
| Whole pipeline suite with coverage | 2c447af | 2 failed (above), all others passed, coverage 96% |
| Why words, closed parts, watch and all of tests/social | 26ac783 | 3,356 passed, 43 skipped |
| ruff, format, mypy --strict | before 26ac783; ruff on the changed tests after | clean. mypy on the last test edits: CI only |
| Web unit tests, whole | 26ac783 | 5,219 passed, 13 skipped |
| Search and all of src/app/tests | d6cd94c | 1,250 passed |
| web check | d6cd94c | clean |
| Playwright | not here | CI only |
| 12 reviewers who built nothing, each checked by a second | 2c447af to 26ac783 | nothing open that stops the landing |

**Sizes** (gzip): page 15,825 of 16,000 (175 left). First script 28,604 of 28,820.

**Video tool:** the site and the get page were built with and without it. Every file is byte for byte the same, source maps too. It brings no workflow file, and no workflow names it. Posting needs a person to start a command with `--yes` or `publish`.

**Old and new code side by side:** seven made-up situations (calm, midweek, Monday, Jan 4, both sides of the January holiday), the storm drill, and 13 passes on real inputs of Dec 21 to 23, with West Virginia and New Mexico dropped first. `p_no_school`, `p_delay` and `previous` are equal in every cell outside the rule. Only `why.watch`, `feels_7am` and `why.base.borrowed` differ there. The last can change the reason on Jan 4, Jan 18 and 19 and Feb 15 and 16, not the chance.

**A page left open:** the old site with new files and the new site with old files both show the right number, on school and district links, the map, the school pages and with the service worker. The old site shows an after-closing day without its Why. The old pipeline refuses a new file: one pass without "Up from".

**Pictures:** 21 days after a closing (Wednesday, Monday, Tuesday after the holiday; Missouri, Kentucky, Ohio; phone and desktop, light and dark), How Snowlight guesses, settings at four widths, terms, school link, search, flights, 404, school pages. No cut words, overlaps or wrong days in the new parts.

## The landing, step by step

1. Put land3 live. Let one whole live-read run and one whole predict run go by on it (about 6 hours).
2. Is there a variable `PREDICT_OUTLOOK` (repository, or environment `live`)? Delete it. See decision 1.
3. Check that nothing else landed. It must say `ahead` and 0:
   ```sh
   gh api "repos/viaate/jsalcards/compare/claude%2Fkeen-faraday-oy7yqw...side%2Flanding4" --jq '.status,.behind_by'
   ```
   If not, merge the live branch in, push to the side branch, wait for CI. Never force.
4. Note the runs under way:
   ```sh
   for w in predict live-read; do gh api "repos/viaate/jsalcards/actions/workflows/$w.yml/runs?per_page=10" \
     --jq '.workflow_runs[]|select(.status!="completed")|[.name,.id,.head_sha[0:7],.status,.run_started_at]|@tsv'; done
   ```
5. `git push origin d6cd94c4662865b344cc6a4197d2faf943a3ca57:refs/heads/claude/keen-faraday-oy7yqw`
6. **First 20 minutes.** Five runs, all `success`: CI, Preview, API, Getsnowlight, iOS words watch. No social-post.
   ```sh
   gh api "repos/viaate/jsalcards/actions/runs?head_sha=d6cd94c4662865b344cc6a4197d2faf943a3ca57&event=push" --jq '.workflow_runs[]|[.id,.name,.status,.conclusion]|@tsv'
   curl -s -o /dev/null -w '%{http_code}\n' https://snowlightmap.com/      # 200
   ```
   Preview's `deploy` may say `cancelled` if a newer Preview of the same commit took its place; then that one must be `success`. API deploys the accounts worker again (new words in the flight mail, no database change). Open a school, How Snowlight guesses and the terms.
7. **First hour.** Chances and closings come from the old runs, as before. The How page already tells the new rule. Leave predict and live-read alone: each changes over by itself within 5 h 25 min.
8. **First new live-read run.** It must become `true`:
   ```sh
   curl -s https://viaate.github.io/snowlight-live/v1/live/season.json | jq 'has("marks")'
   ```
   Do not count rows or marks: the two sealed states are in it. `false` after 30 minutes: look for `its days are left out` in the log. The counts are right all the same.
9. **First new predict run.** The log says `the branch head`, `PREDICT_OUTLOOK: off`, and passes `ok`. Then this count, which leaves the two sealed states out (**do not use the command in the model-land report, it counts them in**):
   ```sh
   M=$(curl -s https://snowlightmap.com/data/files.json | jq -r '.files["schools/meta.json"]')
   curl -s "https://snowlightmap.com/data/$M" | jq '.districts.ids' > ids.json
   curl -s https://viaate.github.io/snowlight-live/v1/predictions/latest.json | jq --slurpfile ids ids.json '
     [.districts[] | select($ids[0][.district] | tostring | test("^(54|35)") | not) | .days[]] as $d | {generated_at, days,
     high: [$d[]|select(.why.base.kind=="after_high")]|length,
     watch: [$d[]|select(.why.watch!=null)]|length,
     feels: [$d[]|select(.feels_7am!=null)]|length}'
   ```
   `high` must be 0 before Mon Jan 4, 08:00Z, and `generated_at` under 45 minutes old.

| Day | What can happen | Look at |
|---|---|---|
| Sat Jan 2 | change-over | all three counts 0 |
| Sun Jan 3, from 08:00Z | Monday enters the file; `watch` may rise | a school under a watch: right watch, right day |
| Mon Jan 4, from 08:00Z | Tuesday enters; `feels`, and after closings `high` | log line `predict: day after: ... (M not read)`: M near 0. A large M means the highs did not read; those days say 32% (Missouri) or 8% |
| Tue Jan 5 | first day of the rule | one such school: number, headline and first row agree |

**If it lands after Jan 3,** use the three steps under "If it lands later than Jan 3" in docs/predict.md.

**The iPhone checks.** "iOS words watch" gives a warning and stays green. For ff65467 it was green without a warning; earlier pushes with the warning were green too. No other check goes red. But **the next push that touches `ios/` fails** until the app lane has ported the words, and so would a README edit there.

## The way back

Tried at d6cd94c in a copy. Take "[skip ci]" out of the last commit's message, or no check and no deploy of the push's own starts.

| Take back | How | Clash |
|---|---|---|
| Everything | `git read-tree -u --reset d9de8c6`, then commit. Gives exactly land3 | none |
| The rule by the high, by config (**fastest**) | in `pipeline/config/predict.yaml`: `day_after_high.serve: "off"`, `day_after_lent: "on"`. 32% again. Five tests hold the settings, listed below | - |
| `feels_7am` | `feels_7am: false` in the same file | - |
| Search | `git revert d6cd94c ce2fc6a` | none |
| Video tool | `git revert d6cd94c 26ac783`, then `-m 1 4786049`, `-m 1 d09734a`. Or simply delete the files | none |
| Words | revert in order: d6cd94c, 26ac783, 2c447af, a73b236, `-m 1` 39825d2 | none |
| Rule by code | the same, then 735f19f, 2b5036b, `-m 1` c1511f6 | none |
| `marks` | revert d6cd94c, 26ac783, 735f19f, 2b5036b | none |

Reverting d6cd94c and 26ac783 also takes the review's repairs back. Put the terms line and the LATE note back afterwards.

**If chances are wrong:** 1. Bad enough to hide: `predict blank`, run from the new code. 2. The config lines, pushed. 3. To be faster, **start a new predict run first**, then cancel the one under way. A cancel alone can start a waiting run on the old commit for 320 minutes. 4. Older code last: it refuses a file with `after_high`, `feels_7am` or `why.watch`, at the cost of one pass without "Up from".

Tests a config way back must change: in `tests/predict/`: `test_after_high.py` (`test_the_shipped_rule_gives_the_chances_of_its_ruling`, `test_the_switch_is_one_line_and_its_words_are_checked`, `test_a_rule_that_cannot_be_is_refused`), `test_why_steps.py::test_the_how_page_says_how_the_next_day_follows_its_forecast_high`, `test_feels.py::test_the_committed_config_says_it_and_a_config_without_the_line_does_not`.

## What a visitor downloads

| gzip | Today | February, made up: low / middle / high |
|---|---|---|
| season.json before | 3.4 KB | 15 / 36 / 83 KB |
| season.json with `marks` | 5.0 KB | 36 / 118 / 342 KB |
| predictions/latest.json, added by `feels_7am`, watch and the rule | 0 | about 13 KB to 85 KB, on 0.6 to 1.1 MB |
| of that, `feels_7am` alone | 0 | about 3 to 24 KB (6 bytes a day) |
| one part file | 0 | about 0.2 to 1 KB, on 7 to 8 KB |

season.json is loaded when a school panel opens, about once a day per visitor, and nothing waits for it. No limit is reached.

## What the lead must decide

1. **`PREDICT_OUTLOOK`.** Settings could not be read from here. If a variable holds `shadow`, the closed outlook test runs on. No chance depends on it.
2. **The terms.** They promise to say on the site first when they change in a way that matters. The flakes line now allows selling flakes back inside the game. Is a notice needed? The file also says no word changes without the owner; this line was changed because the brief asked for it.
3. **`marks` before the app reads it.** Fine today. By February each panel visitor may load 20 to 80 KB nobody reads. Either the app ships soon, or the days go in a file of their own.
4. **Kentucky's 49% and the other numbers of the rule** are model-land's rulings; this lane checked only that the tree serves them.

## Known gaps, not repaired

- From the model-land report, section 4: a slow host can hang the snow forecast reader; the config refuses `full: [mo, ky, wv, nm]`; the rest as listed there, and its to-dos (read the highs before Jan 11).
- From the xposts report: an iPhone test that depends on order; a district across a state line can be told twice.
- docs/predict.md has a table of December closing counts by state from public scoreboards, and one row joins West Virginia with another state. It does not come from the sealed file. It came in with model-land.
- Light theme: "Turn off everywhere" and "Delete account" are hard to read (contrast about 2.6 to 1). At 320 px "Blocked in site settings" is cut. Both older than this tree.
- No workflow runs the 80 tests of `social/zernio`; they pass by hand.
- CI's web job took 11 min 31 s at d6cd94c, of a limit of 15. On land3 it took 7 min 12 s. About a minute of it is the video tool's tests. Worth watching.
- `ios/README.md` says the site's search shows its answer as it is. No longer true; left for the app lane, as an `ios/` edit starts the failing check.

## Not checked

- A real push, deploy or cancel; the live site with this tree; Safari, Firefox, a real phone.
- Real days right after a closing under an alert: none in the inputs that could be read. The live reader of highs was not run; the highs were made up.
- The live predict reader of a real watch. The iPhone app: nothing built or run.
- The full-size drill in February weather. February sizes are guesses.
- The pipeline suite as a whole at the last two commits here (they change tests, docs and social facts only); CI runs it.
- The pictures of settings, flights and links are from 2c447af; the words they show have not changed since. Nothing was pictured at d6cd94c, whose one site change is the search order.

**A slip:** one reviewer printed one national row count of the public season.json before leaving out West Virginia and New Mexico. It was not split by state and was used for nothing.

---

# Appendix: the iPhone app's sentences that have to change with this tree

For the app lane. Words: `side/landing4` at d6cd94c. The commands below ran at 2c447af; a second look at 26ac783 gave the same exits, and `ios/` is the same in all three. `side/app-polish` has moved on to c281d03 since; its lines were not looked up again. Every Swift line number is that tree's; "ap" is `side/app-polish` ccb4908 (where the app is now), fetched to a repo of my own. No Swift was compiled or run (Linux, no Xcode).

## What the checks say

| Command (at 2c447af) | Result |
|---|---|
| `node ios/tools/sync-fixtures.mjs --check` | exit 0: 11 pipeline copies, 7 tour word files and 24 tour fixtures match |
| `node ios/tools/gen-golden.mjs --check` | **exit 1, not 2**: it loads and runs whole in about 6 s, and answers differ |
| the same in write mode, then `--check` again | exit 0 both times. It asks for `RulesVersion.number` 27 to 28 (on app-polish and app-widgets, which are at 29, that is 30) |
| `gen-golden --check` with the site's own build setting `by_high`, against the files just written | exit 1: `chance-details` and `late-alert` differ (see "Set the switch first") |

Golden families whose answers change: `copy`, `details`, `next-chance`, `school-states`, `school-view`, `chance-details`, `late-alert`. No other family changes. `--check` stays red, so **any push that touches `ios/` fails its check until the goldens, the Swift words and RulesVersion are done**. A web push does not start the app's checks; it starts only the words watch, which warns.

## Do this first: two settings of the golden generator

1. **Set the switch first.** The site is built with `__DAY_AFTER_LENT__ = 'by_high'`. `gen-golden.mjs` never sets it, so `everyDayAfter()` (`web/src/app/steps.ts:1088`) is false there and the goldens hold sentences the live site does not say. On an ordinary day counted over other places' days (`borrowed`), right after a day off, with no alert, the site has no headline (or only the late alert's line or the watch's). The generator says "School was off the day before. No winter warning or advisory is out now." 1 `chance-details` case and 9 `late-alert` cases are wrong this way. Set `globalThis.__DAY_AFTER_LENT__` from `web/tools/day-after-switch.ts` before the site's modules load. If you regenerate without this, the tables below will not match your goldens in those 10 cases.
   Set it BEFORE the import of `./node-register.mjs`: `const { dayAfterLent } = await import('../../web/tools/day-after-switch.ts'); globalThis.__DAY_AFTER_LENT__ = dayAfterLent();`. After that import the generator stops with exit 4. Tried, it works.
2. **Pass a state.** The generator calls the site with `state: null` (`gen-golden.mjs:2790`, `:2904`). For `after_high` in Missouri that adds "We use Missouri's list in other states too.", which is false there. Pass the school's state; the app has it in `Files/SchoolRecord.swift:76` (`record.state`).

The goldens have **no case** of `after_high`, `days_off`, a watch, a day after days off (Friday), "1 degree" or an ice amount that reads 0. Add them, and raise `maxBytes` of `chance-details` (`gen-golden.mjs:2577`, ap 2584): 254,113 of 255,000 bytes are used. `late-alert` is at 101,302 of 105,000.

Slots: `{D}` district, `{day}` weekday, `{share}` "more than 3 in 10" and so on, `{deg}` a temperature in words, `{A winter advisory}` the day's alert with its article, `{closedWhen}` see "New rule: closedWhen". Web sources are in `web/src/copy-chance.ts` unless said.

## Tables, file by file

All under `ios/SnowlightCore/Sources/SnowlightCore/`.

### Words/SiteWords.swift (ap: two lines lower)

| line | old | new | web source |
|---|---|---|---|
| 142 (ap 144) | The next chance shows up here the day before school. | The chance of no school shows up here the day before each school day. | `waitLine` :63 |
| 148 (150) | Students and staff. | For students and staff. | `copy-details.ts` students_and_staff |
| 150 (152) | Staff report, students stay home. | Staff go in, students stay home. | `copy-details.ts` staff_report |
| 152 (154) | Staff report late. | Staff start late too. | `copy-details.ts` staff_late |

### Words/ChanceDetailWords.swift (same lines on ap)

| line | old | new | web source |
|---|---|---|---|
| 175-178 | {n} degrees / {n} degrees below zero, always | 1 degree / 1 degree below zero at 1 and -1. All others as before. Used by the bus stop lines, the spoken cold and `coldLine` | `degreeCount`, `degreesSaid` :1779 |
| 409-413 | (start titles) | keep all; add "No warning or advisory for this day" (a watch) and "First day back after a storm" (`days_off`) | `startWatch` :2797, `startDaysOff` :2800 |
| 480-484 | No change from the National Weather Service forecast’s {snow / snow or ice / snow or cold / snow, ice or cold}. | The National Weather Service forecast’s {the same} does not change the chance. | `still` :2896 |
| 489 | School was off the day before. | School was off {closedWhen}. | `closedWhen` :589 |
| 493 | {D} gets more {alerts} than a typical district. Places like that close less often on each one. | {D} gets more {alerts} than a typical district. Places like that close less often when one comes. | `moreOwn` :1911 |
| 497 | … Places like that close more on each one. | … Places like that close more when one comes. | `fewerOwn` :1913 |
| 556, 557, 560, 563, 564 | School was off the day before. … | School was off {closedWhen}. … (the rest is unchanged) | `after`, `afterOut` :1954-1970 |
| 605, 612 | School was closed or remote for winter weather the day before. In Missouri, {share} districts have no school the next day too.{ We use Missouri’s number here.} | School was closed or remote for winter weather {closedWhen}. In Missouri, {share} districts have no school {the next day too / the next school day}.{ We use Missouri’s number here.} The second form when closedWhen is not "the day before" | `afterRecord` :2019, `nextDaySaid` :596 |
| 610 | {before} {alert} The chance starts no lower than with no alert. In Missouri, {share} districts have no school the next day.{lent} | {before} {alert} In Missouri, {share} districts have no school {the next day too / the next school day}. The chance starts at least that high.{lent} | `afterFloor` :2077 |
| 619-621 | {start} {It starts no lower than / The chance starts no lower than on} a winter advisory day like this. In Missouri, {share} districts have no school on those days. | {start} We look at winter advisory days{ right after a day off}. In Missouri, {share} districts have no school on them. The chance starts at least that high. | `floorRecord` :2090 |
| 629 | That number already counts how often these alerts come here. | That number counts how often these alerts come here, too. | `fallbackPlace` :2279 |
| 634 | That is as low as the National Weather Service forecast can take it here. | The National Weather Service forecast can lower the chance only this far. | `FORECAST_LOW` :2107 |
| 636 | The National Weather Service forecast’s snow cannot lower it more than this here. | The National Weather Service forecast’s snow can lower the chance only this far. | `floorSnow` :2188 |
| 654-657 | The National Weather Service forecast cannot lower it more here. So the {ice and cold do / ice does / cold does} not change it. | The National Weather Service forecast can lower the chance only this far. The {the same} not bring it back up. | `lowNoChange` :2186 |
| 669 | The National Weather Service forecast is left out of this chance. That keeps days off in one winter in a normal range. | The National Weather Service forecast is left out of this chance. With it, a winter would have too many days off. | `limit` :2200 |
| 687 | We look at private schools near it. | We look at private schools near here. | `ordinaryWhoPrivate` :2291 |
| 689 | We look at {districts / private schools} in its county. | … in this county. | `ordinaryWho` :2284 |
| 691 | … in its state. | … in this state. | the same |
| 693 | … in its part of the country. | … in this part of the country. | the same |
| 706-708, for a Missouri list row only | {Share} of those days had no school. | School was off {again }on {share} of them. "again" for a day after and its floor, not for an alert day; share in lower case ("fewer than 1 in 20", "half"). Rows from own or pooled days keep the old sentence | `ordRecordShare` :2264, `shareWords` :1807 |
| 713-717 | This chance comes from Missouri’s list of school days lost to weather. Those are days with no winter alert, right after a winter day with no school. | This chance comes from Missouri’s list of school days lost to weather. We look at the school day after a day off for winter weather. No winter alert was out on those days. | `ordRecord` :2221 |
| the same, late alert | … Those are days right after a winter day with no school. They had no winter alert before school. | … We look at the school day after a day off for winter weather. No winter alert was out before school on those days. | the same |
| the same, a watch and no late alert (new) | (none) | … We look at the school day after a day off for winter weather. No winter warning or advisory was out on those days. | the same |
| 722-735 | This chance comes from Missouri’s own list of school days lost to weather. Those are {days with a winter storm warning / winter advisory days / cold warning days}{, right after a day with no school}. | This chance comes from Missouri’s own list of school days lost to weather. We look at {winter storm warning days / winter advisory days / cold warning days}{, right after a day with no school}. | `ordRecordAlert` :2260, `RECORD_DAYS` :211 |
| 739 | A day with {a blizzard warning} starts no lower. | With {a blizzard warning}, the chance starts at least that high. | `ordFloor` :2268 |
| 743 | With {a winter advisory}, this day starts no lower. | With {a winter advisory}, the chance starts at least that high. | `ordAfterFloor` :2271 |
| 934 | It leaves 0 inches of ice. | It leaves a little ice. (only when the amount reads 0) | :2713 |

Unchanged there: calm and late alert lines, `alertSaid`, the plain alert day of the list, "Those are days right after a day with no school for snow.", `recordLent`, said open, the trial step, the other "not in this chance" lines, cold, blizzard, tropical and private lines, the ice and high caps.

The site has one more form for snow, ice and cold when the line above says the chance moved the other way ("The forecast has {more / less} snow than usual here. That keeps the chance {up / down}." and so on, `andMoves`). The app shows the moved line on My School and this sentence on the Why page, and the goldens pass no moved line. It can stay out unless a design puts the two together.

### Words/ChanceDetailWhy.swift, Words/ChanceDetailLines.swift, Files/ChanceDetailFile.swift: no sentence, but they pick them

| place | change |
|---|---|
| ChanceDetailFile 76-89, 361-423 | `chanceBase` returns nil for a kind it does not know. Add `after_high` {points, high? whole -70 to 135, lower?, alert? or weather?, never both and never without high} and `days_off` {state MO, storm} |
| ChanceDetailFile 185-197, 620-630, 698 | read `why.watch {alert: winter_storm_watch or extreme_cold_watch, at}`: only where the base names no alert and is not `class`, and `at` is before 9 AM of the day. One it cannot read is left out alone |
| ChanceDetailFile 671-681 | the trial step is allowed on `after_high` that has an alert or weather |
| ChanceDetailWhy 126-127 | `trialView` copies the why: carry the watch |
| ChanceDetailWhy 380-452 | give the day to the after lines; use the list's own share sentence for list rows; add the watch line, the two new bases and the new titles; for a `borrowed` base with no alert, say only the late alert's or the watch's line |
| ChanceDetailLines 219-229 (ap 334-338) | the `dayAlert` switch: `after_high` with an alert shows that alert's card; `days_off` shows none |
| Days/SchoolCalendar.swift | add `schoolDayBefore` (below) |
| State/RulesVersion.swift | 27 to 28 (ap and app-widgets: 29 to 30), with `rules-version.json` |

(On ap, ChanceDetailFile is one line lower from line 13 on, and more after 246, where `feelsAtSeven` was added.)

## New sentences the app has none of

### New rule: closedWhen

`schoolDayBefore(day)`: Monday gives Friday; a Tuesday dated 16 to 22 in January or February gives the Friday before; any other day gives the day before. `closedWhen` is "the day before" when that is one day back, else "on {weekday}", so "on Friday". Every sentence with "the day before" above needs it. (`web/src/data/school-calendar.ts:55`, `copy-chance.ts:589`.)

### `after_high`: right after a winter closing, by the forecast high

Served from Tue Jan 5, 2027 on. Today the app shows the right chance and no Why for it. O = "School was off {closedWhen}".

| when | headline (`afterHigh` :2030, `highFloor` :2047) |
|---|---|
| high under 32 | {O}, and it stays below freezing. The forecast high is {deg}. On cold days like this, more schools stay closed. |
| high 32 | {O}, and it does not get above freezing. The forecast high is 32 degrees. On cold days like this, more schools stay closed. |
| 33 to 44 | {O}. The forecast high is {deg}. The colder it stays, the higher the chance. |
| 33 to 44, snow or ice raised it | {O}. The forecast high is {deg}. (the last sentence is left out) |
| 45 and up | {O}, but it warms up to {deg}. On days this warm, most schools open again. |
| no high | {O}. We have no forecast high for {day}. So the chance starts at a set number. |
| an alert, 32 or under | {O}, {and it stays below freezing / and it does not get above freezing}. {A winter advisory is out too. / A winter advisory was out for {day}. It is over now.} On cold days like this, more schools stay closed. |
| an alert, 33 to 44 | {O}. The forecast high is {deg}. {the same alert sentence} The colder it stays, the higher the chance. |
| an alert, 45 and up | {O}. The forecast high is {deg}. {the same alert sentence} |

With no alert, one more follows after a space: the late alert's line; or the watch's line; or, where snow or ice raised it, "The forecast has snow or ice, so the chance goes up."

First row of the sum. Title: "Right after a day with no school", or the alert's own name. Text (`ordHigh` :2228), in this order:

1. A high, or a state that starts lower: "This chance comes from Missouri’s list of school days lost to weather. We look at the school day after a day off for winter weather." No high and not lower: the `recordAfter` text above, then "School was off again on {share} of them."
2. A high: "The chance is highest when the day’s high is 32 degrees or less. It is lowest at 45 degrees or more."
3. Lower: "In most other states, fewer schools stay closed a second day, so we start lower."
4. An alert: "With no alert, this day starts at {the row’s own number, like 49%}. With {a winter advisory}, the chance starts at least that high."
5. Not lower and the state is not Missouri: "We use Missouri’s list in other states too."

### A watch (`watch` :1998, `riseOf` in `steps.ts:1110`)

"{A winter storm watch / A cold watch} is out for {day}. The National Weather Service is watching for {a big storm / very cold air}." then, if snow or ice raised the chance, "The forecast has snow or ice, so the chance goes up." then, if it applies, "If the watch turns into a warning, this chance {goes up / can go up}." or, after the snow sentence, "If the watch turns into a warning, it {goes up / can go up} more."

"goes up" when no snow or ice raised it and the base is not lent. Lent is a borrowed Missouri list base, or `after_high` that is not lower and has 32 points or more. In the other cases a winter storm watch says "can go up" and a cold watch says nothing. Nothing either on a day school was said to be on.

It replaces the calm day's "No winter warning or advisory is out…" line. After a day-after, list, `after_high` or `days_off` headline it follows after one space. After a district's own `day_after` headline the watch's own snow sentence and the word "more" are left out, since that headline has said the snow (the site passes `watched(false)`). Where a late alert's line stands, it is left out. Title: "No warning or advisory for this day" on a calm day.

### `days_off` (its switch is off, so no file has it now; can wait)

Headline (:2058): "{A winter advisory / A winter storm warning / An ice storm warning / A blizzard warning} was out over the days off. In Missouri, {share} districts have no school the first day back." then the late or watch line. Row (:2245): "This chance comes from Missouri’s list of school days lost to weather. Those are first days back after {a winter advisory / a winter storm, ice storm or blizzard warning}. {They had no winter alert. / They had no winter alert before school. / They had no winter warning or advisory.} {Share} of those days had no school." Title: "First day back after a storm".

## The app's own words (not forced; needs an approval)

`Words/AppWords.swift:91` (ap: `callItBeforeSchool`) says "the day before school" and notes that the site's own fallback ends that way. It no longer does. The app's line "Your next pick shows up here the day before school." is still true. `app-words.txt` has it too (ap line 56). Tests with it: `CallItTests:581`, `KeptRunTests:969`, `CallItNextTests:343`, `tour-words/light-callit-waits.txt:13`. Leave it, or only mend the comment. No other line of `app-words.txt` changes.

## Tests, tour words and docs that hold an old sentence

| file under `ios/` | line | old part | new part |
|---|---|---|---|
| SnowlightCore/Tests/SnowlightCoreTests/ChanceDetailsTests.swift | 186 (ap 190) | That number already counts how often these alerts come here. | That number counts how often these alerts come here, too. |
| tools/tour-words/dark-myschool-night, dark-myschool-why, dark-school-page-chance, light-myschool-night, light-myschool-why (.txt) | 53 | the same | the same |
| tools/tour-words/light-myschool-delayed-next.txt (ap only) | 57 | the same | the same |
| tools/tour-words/light-myschool-calm.txt, light-myschool-why-calm.txt | 24 | districts in its state | districts in this state |
| tools/tour-words/light-myschool-closed-cold.txt, light-myschool-closed-first.txt (ap only) | 28 | the same | the same |
| Tests/…/Fixtures/tour-words/light-myschool-closed-cold.txt (ap only) | 28 | the same (`sync-fixtures` copies it) | the same |
| README.md | 1455 (ap 1530, app-widgets 1502) | The next chance shows up here the day before school. | the new wait line |
| tools/gen-golden.mjs | 3024 (ap 3041) | three sentence joins it looks for: "School was off the day before. A", "the next day too. A", "Missouri’s number here. A" | still right for a school day after a school day; add "on Friday. A" with the new cases |

The tour's "closed next" screens and `UITests/SchoolsTapTests.swift:365` (ap) say "School was off the day before" and "Right after a day with no school" of a Wednesday: they stay right. The tour fixtures are not on `after_high`; a tour picture of it needs a new one.

## Checked, and nothing to change

- Site words that changed but are not in the app: flights, trips, account, notify, the pages, how it works, legal, the page `<noscript>` text, the search's "school" word. A grep of `ios/` for the old sentences finds none; the app opens those pages on the site and holds only their titles, which are the same (`pages` golden unchanged).
- `copy.ts`, `copy-format.ts`, `copy-season.ts`, `copy-share.ts` did not change.
- The site's habit box, "places this chance counts" rows and record list changed too. The app draws none of them.
- app-polish and app-widgets have none of the new sentences yet. On app-widgets the widget and live card files hold no changed sentence of their own.
- The search's new "school" rule: the app's README (ap 1688) says the app does the same in its own engine. I did not compare the two with real queries.

## Not checked

No Swift build or test. No picture of any screen. The new cases were read from the site's own code run in Node with made-up days, not from a live file. `pipeline/tests/predict/golden/watch_predictions.json` is new and `sync-fixtures.mjs` does not copy it; it would serve the app's watch tests.

## Where the site's code for the new parts is

`web/src/copy-chance.ts`: `closedWhen`, `nextDaySaid`, `WATCH_WORDS`, `headline` (`after`, `afterOut`, `calmOut`, `late`, `watch`, `afterRecord`, `afterHigh`, `highFloor`, `daysOff`), `row` (`ordHigh`, `ordHighEnds`, `ordHighFloor`, `ordHighLower`, `ordDaysOff`, `ordRecord`, `ordRecordShare`). `web/src/app/steps.ts`: `ordinaryView`, the cases `after_high` and `days_off`. `web/src/data/school-calendar.ts`: `schoolDayBefore`.
