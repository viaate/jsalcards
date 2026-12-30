# Snow-day chances: runbook

`snowlight predict` (pipeline/snowlight/predict) gives every public school district, and
every private school of the contiguous states, a chance of no school today and tomorrow,
every school day, in `predictions/latest.json`
on the live host, beside `live/closings.json`. The page reads it from the live root
(`VITE_SNOWLIGHT_LIVE_ROOT`, defaulted in `.github/workflows/preview.yml` to
`https://viaate.github.io/snowlight-live/v1/`) and hides it once it is 90 minutes old.

Piece 1 (this): pooled rates per weather situation, the base alone in "How we got N%",
and the district's own record where it has one. Late October means 1% almost
everywhere: 1% is the lowest number shown. Numbers rise when the weather service issues a
winter storm warning or advisory for the area.

## What is built, and what the rest waits for

As of Dec 25, 2026, and the rows on each district's own history and a state's own level as of Dec 27.
One row for each part that is built, or whose test is written, and that does not move a chance yet or
can still be taken back. The counts come from the public files under
`https://viaate.github.io/snowlight-live/v1/` on Dec 24, 2026 (`competitor/trial/switch.json`,
`competitor/trial/fits.json`, `competitor/scoreboard.json`, `predictions/switch.json`,
`predictions/read-audit.json`, `predictions/learn.json`), for school days through Dec 23, 2026, and
they go on changing there. The table only sums up: the section named in a row holds its whole rule.

*On*: it serves. *Shadow*: it runs beside the passes and moves nothing. *Off*: it moves nothing.
*Closed*: it is not coming, and the reason is at the head of its section.

| Part | Now | What it needs, and where that stands | Who or what decides | Next date |
|---|---|---|---|---|
| The trial, C ("The trial on the passes"; docs/competitor.md, "The rule") | off, switches itself | 8 closing storms (4 so far), 2 of them in Missouri (1), 300 closed district-days (403, met), better than the chance without it on all 8 measures (3), and since Dec 22 a gain on 5 storms of the fair board (0). Then state by state: 3 alert days of its own (no state has more than 2) and a state key of +1.0 or less. Missouri (+3.3), Kentucky (+2.3), Michigan (+2.0), Arkansas (+1.7) and Illinois (+1.4) are over that and held, so a switch would change nothing there | its rule, in the competitor job; `serve` in `config/trial.yaml` can only stop it | none set: it is asked again after every finished school day |
| The bus hour timing ("The live switch") | off, switches itself | 8 dates on which it moves a chance (0), over 10 date-classes (0), 3 states (0) and 300 rows (0), then 3 confident looks in a row (0) | the live switch, in `predict read-labels` | none set: the first storm morning with labels |
| The class levels' own learning ("The storm-class levels", the ramp; "The read labels") | on, with no weight yet | Alert mornings whose lists were shown to be read whole. An advisory has its full weight at 300 rows (0), 8 storms (0) and 15 market-days (0), a warning and a cold day at 100 rows and 8 storms each (0; of the cold days only true first ones that felt like -5 F or colder count). 4,935 advisory and 1,272 snow warning district-days went by, 470 and 102 of them on a list we cover, and none passed the reading rule. That rule stays as strict as it is | itself, at the start of every predict run | none set: the first storm morning read whole |
| The check of the levels of Dec 22 ("The levels of Dec 22", "Going back") | on: the levels serve, and the check can send them back | School days from Jan 4, 2027: 3 storms, 30 closed and 100 open alert district-days (none yet, no such day has come) | the line `competitor: levels:` says stay or go back, on the fair choice of districts (the lead's ruling of Dec 25, 2026). The registered rows stand beside it with their own verdict, and a warning line says so where the two differ. The lead makes the commit to go back | Mon Jan 11, 2027, then each Monday; the last time Apr 1, 2027, or the 30th date with a closing if that is sooner |
| Where an extreme cold warning day starts ("Where an extreme cold warning day starts") | on: 80% where such days are rare, 9% where the place gets many and in North Dakota, a line between. One line takes it back (`cold_start.serve: "off"`) | 100 known district-days on true first days in one state (none yet). Under 30% with no school where we said 50% or more, or over 70% where we said 30% or less, and that state's start is set by hand the same day | the lead, by the line `cold start:` of `predict learn` | each school day with a cold warning, Jan 4 to Mar 31, 2027 |
| A very cold morning with no cold warning out ("A very cold morning with no warning") | on (`cold_morning.serve`): up to 56% with a cold weather advisory out (62% in Missouri) and 10% with none (11% in Ohio and Missouri), less where such cold is more usual. That one line takes it back; never put older code back while a file with such a day is up | Mornings with no cold weather advisory out on which the rule in full would say 10% or more, with school elsewhere in the state. Over about 16% closed: three quarters of the way in place of half. Over about 28%: in full. Under 5%: half is too much | the lead: down by hand the same day, up only by a new plan | after the first 10 such mornings, then monthly |
| Each district's own part ("Each district's own part in shadow") | shadow | Districts labeled on alert mornings, from the same reading as the class levels (0 rows, so no district has a part), then its gates (each-school P7y, P7) | the lead, after the gates | none set |
| Each district's own history ("Each district's own history") | on: it moves the snow and ice alert days from Mon Jan 4, 2027 on, a raise at half strength, the rest at a half or a quarter. Taking it back is a revert of its commit | Nothing to go on at half and quarter strength. To go to whole strength: 10 storms of this winter with a moved district, or 5 in one state (none yet) | the lead; a strength only by the rules in its section | Feb 1 and Mar 15, 2027, the only two days a strength may change |
| A state's own level, for the first alert day of a storm ("A state's own level") | on for the first day of a storm: Ohio's advisory days, North Dakota's advisory and storm warning days. Taking it back is a revert of its commit | Nothing there: their check says better. Every other state and class: a check that says so | the lead | none set |
| The older learner ("The model learns on its own") | on, nothing swapped in yet | 100 storm district-days to hold out (32, all of Dec 14 to 17), on 3 storm days in 2 states and at most half the live days, then no worse there than the model served now | its own check, in every predict run | none set |
| Wind alerts ("The G-W1 wind screen") | off, recorded only | 300 windy rows (27), on 30 dates (6), with 5 dates each in 3 regions (0); counted Nov 29, 2026 | the screen; a rule is written only if it passes | June 2027 |
| Closings with no alert ("The no-alert read before 4 PM") | on: such a day has followed the forecast from its first file since Dec 21 | Nothing. The test of the hours before 4 PM no longer decides, it is worked out once as a report | nobody | Apr 1, 2027, or the 30th date with a closing if that is sooner |
| Alerts that were called off ("The alert is over") | off: whether one still counts depends on when the passes ran, as before | A new rule. Two were tried on Dec 22 and neither passed; no other is registered | the lead, by a new registered test | none set |
| The test named LATE | closed, unscored | Nothing. Its rule was never written into these docs and its text is lost, so no file is scored by it, and West Virginia's and New Mexico's days belong to the state test alone | the lead, Dec 25, 2026 | none |
| A higher start on a watch day ("A watch is out") | off, not built | From Jan 4, 2027: 100 district-days with a watch named, on 5 storms, 3 of them closed (none yet) | its registered test, one look | the first Monday the floors are met, Apr 1, 2027 at the latest |
| No alert, right after a storm, in other states ("No alert, right after a storm") | off: a test, nothing scored | The files of West Virginia (due Jan 11) and New Mexico (due Jan 19), and 100 district-days on 5 dates for each question, the two added on Dec 25 about the forecast high included | its registered test, scored once | when both files are in; from Jan 26, 2027 with those that are; closed after Mar 31, 2027 |
| The day after a closing by its forecast high, in every state ("The day after a winter closing, by the forecast high") | on: a day with no alert says 8% to 49% in Missouri and Kentucky and 1% to 14% in every other state, less the warmer it gets. One line takes it back (`serve: "off"` under `day_after_high`) | School days to judge it by: 8 dates with 10 or more districts in each of two groups of states (none yet) | the measure written in its section, then a ruling | the day a group's 8th such date is in, Mar 31, 2027 at the latest |
| Kentucky's days at Missouri's level by the forecast high (same section) | on: a day with no alert says 8% to 49% there. One word takes it back (`ky` in `full`) | The same 8 dates as the row above, Kentucky's days judged with Missouri's as one group. Not proven yet: that it beats a flat 32% there, and its thaws | the lead, Dec 25, 2026 | with the row above. It can first show on Tue Jan 5, 2027 |
| Missouri's number for the day after a closing, in other states, on a day with no alert ("The day after a winter closing in every state") | off: the forecast high took its place. 3 of 264 such days had no school where it said 32% | Nothing: the project's owner asked for a lower number there | the owner, Dec 25, 2026 | none |
| The same number as the floor of a day with an alert, in other states ("The day after a winter closing in every state") | on, as since Dec 19, 2026: such a day starts no lower than 32%. One line takes it away (`day_after_lent: "off"`) | Days to judge it by: 17 so far, 1 closed, 13 of them one state's on one day, none under a cold alert | the lead | none set |
| Missouri's own number on the first day back after a weekend or a day off ("The day after a winter closing in Missouri", "One number for two kinds of day") | on: the forecast high's chance, as on any day right after a closing. It said 36% on average there and 140 of 849 closed (16.5%), but with every date alike 32% and 31% | The records of West Virginia and New Mexico, scored. Until then the two kinds of day keep one rule (the lead's ruling of Dec 25, 2026): the split was seen before any rule, so no test can pass it on Missouri's record | the lead | when the state test is scored, Jan 26, 2027 or sooner if both files are in. It can first show on Mon Jan 11, after a closing on Fri Jan 8 |
| A storm over the days off, in Missouri ("A storm over the days off") | off: built, one line turns it on | The records of West Virginia and New Mexico, scored. Until then it stays off (the lead's ruling of Dec 25, 2026), as no state's record has judged it and on Missouri's own rows neither number, 21% or 42%, is proven better than 1% by the state test's limits ("What it rests on") | the lead | when the state test is scored, Jan 26, 2027 or sooner if both files are in |
| The night-before outlook ("The night-before outlook") | closed | Nothing | the lead, Dec 24, 2026 | none |
| The reasons' terms, the districts next door and the usual posting time ("The reasons (piece 3)") | closed | Nothing | the lead, Dec 24, 2026 | none |
| The usual call time in the chance ("The usual call time") | closed; its view in the log stays | Nothing | the lead, Dec 24, 2026 | none |

## The model as fit (piece 1, round 2)

- Labels (`predict labels`, internal): 5,134 district-days a station that carries the
  district read that morning (06:30 to 09:30 local): 1,547 no school, 109 delayed, 732 open,
  2,746 unknown. A district is labeled only from what a kept morning list can show
  (`snowlight/predict/labels.py`); unknown, never open, when:
  - the replay step dropped the station's only morning read (`dropped_read`, 163);
  - the station has fewer than 5 populated captures in the archive, so a whole list cannot
    be told from a partial one (`thin_station`, 1,458; its empty reads still count);
  - on a storm day the list held under half the station's median rows (`small_capture`,
    35), or only an empty list with no market peer reading (`empty_uncorroborated`, 66; a
    list whose silence says nothing, `SILENT_LISTS`, is no such peer);
  - a list named the district in a row the replay step did not light (`listed_unread`,
    434: the 100-label audit found eight such districts labeled open while their rows
    said closed or delayed);
  - on a storm day it was absent from the lists while at least half of its market closed
    (`absent_in_storm`, 176: the audit found districts left off full lists that day);
  - a likely break day (`break`, 162), or more than a tenth but under half lit
    (`partly_lit`, 252).
  A station carries a district from the first day it listed it (never earlier), when it
  listed it on 2 or more days.
  Label reason rule 2 (Nov 3, 2026, `labels.reason_rule`): flooding, severe storms and a
  hurricane are a weather closing only on a day whose class is `tropical`; on any other
  class they are never positive, as heat and a power outage are not. A likely break day is
  also the general Election Day, Veterans Day as observed (the Friday or Monday for a
  weekend one), Columbus Day and Good Friday, so a planned day off, listed or not, labels
  nothing. Neither changed a label here: none of the labeled dates is one of those four
  days, and no flooding, storm or hurricane closing was lit on a labeled day.
- The 100-label audit (`out/internal/predict/labels-audit.{md,jsonl}` and
  `labels-audit-verdicts.md`, internal: they hold list rows): every label with its morning
  reads, its rows and a verdict. 50 of 50 no-school labels are correct (the row says closed
  or remote for the day). Of 50 open labels: 2 correct by their rows (school ran), 47
  consistent (an empty list on a quiet day, or absent from a full list), 1 doubtful (a
  statewide district of state schools). No label in the sample is wrong by its rows.
- Rates (`snowlight/predict/pool.py`): own rate from 4 labeled days, a pooled level from
  8, each `m` chosen per level and class group by leave-one-season-out log loss inside the
  training seasons only (grid 1 to 1024), all fixed before the backtest ran. Round 1's
  values (m = 1024 everywhere, own 1,024 days, levels 64) were picked after looking at the
  walk-forward test seasons, so that backtest was not out of sample, and in effect it
  published the national rate per situation.
- The base sentence is true of what it names (spec addenda b and d): a level is named only
  when its own days hold at least half the weight (`n >= m`) and the share the website says
  for its published chance is true of that level's recorded days, `y` closed or remote of
  `n` (`snowlight/predict/share.py`, `says_true`): an exact share ("3 in 4") only when `y/n`
  rounds to the same whole percent, "more than 3 in 5" only when `y/n` is above 3/5,
  "almost never" (1%, the floor) only under 1 in 20 and "almost always" (99%, the ceiling)
  only over 19 in 20. Otherwise the base moves up the chain to the nation ("Districts across
  the country ...", contract C1b: `PooledBase.scope` may be `nation`), whose rate is its
  record `Y/N`, so its sentence is true by construction. The share rule is one rule in two
  languages: `pipeline/tests/predict/golden/shares.json` holds it for every percent and both
  `tests/predict/test_share.py` and `web/src/copy.test.ts` check their side against it.
  `tests/predict/test_truth.py` checks, with exact fractions, every cell of the committed
  model and of a served model against the counts of the level it names. With the committed
  model the bases name the nation, region, state, county and nearby districts; no district's
  own record is named (a shrunk own rate does not round to its own few days), so no record
  is shown under a base.
- A situation with fewer than 30 labeled days in the nation is not modeled: it publishes its
  fallback's rates, never the 1 in 2 of an empty count. The config allows lake effect snow,
  blizzard, ice, cold and tropical warnings to take the winter storm warning's rates, and
  the day after a snow day (plain or advisory) the same weather's without it; the committed
  model borrows only for ice, lake_snow, tropical, none_after and advisory_after (blizzard
  and cold have enough labeled days and are modeled). Its base is `borrowed` (contract C1c, `AlertBase`, `SimilarDaysBase` and
  `PooledBase` carry `borrowed`), and the sentence names the days it counts first: "The
  chance is counted over recorded days with a winter storm warning. Districts across the
  country closed or went remote on 9 in 10 of them." Today ice, lake effect snow and
  tropical warnings borrow the winter storm warning's days, and the day after a snow day the
  plain or advisory day's. The advisory and cold classes mix VTEC codes and lake effect snow
  and tropical warnings have no published alert kind, so their bases name the weather of
  the days counted instead (addendum e, E2; `SimilarDaysBase.weather` and
  `PooledBase.weather`, additive): "recorded winter advisory days" (winter weather,
  freezing rain and lake effect snow advisories), "recorded cold warning days" (extreme
  cold and wind chill warnings), "recorded lake effect snow warning days", "recorded
  hurricane or tropical storm warning days". The name claims the share over all the place's
  days of that weather, so it is said only where that is true (`serve.whole_weather`): never
  over the days after a snow day (the advisory days after one are a smaller set, said "days
  like this"), and over the other advisory days only where the level the base names holds no
  advisory day after a snow day (in the same source: recorded, or read live for a live base).
  The committed model holds none, so today every advisory base names it; once live days
  after a snow day are counted, the levels holding them say "days like this" again, and a
  base anchored on the live days names it less as the winter goes on (the nation's level
  holds every district's days, so one such day there takes the name from every pooled
  base). Keeping it would take the borrowed form ("recorded winter advisory days that did
  not follow a recorded snow day") on a day that is not borrowed, which waits for the
  owner's word on the copy. Days
  with no winter alert always say "days like this". The share check
  (`tests/predict/test_truth.py`) judges a named sentence against all the weather's days. A
  borrowed day after a snow day says "The chance is counted over
  recorded days like this that did not follow a recorded snow day" (or "recorded winter
  advisory days that did not follow a recorded snow day"): the counted days are
  those whose previous school day is not labeled no school, and most have no record of that
  day at all, so the sentence never says they did not follow a snow day (`web/src/copy.test.ts`
  pins it, and every "snow day" in a base sentence is "a recorded snow day").
- Every base sentence counts the recorded days, in the past tense (spec addendum
  2026-10-20 d, item 4), and says "closed or went remote", since a day with no school counts
  both (55 of the 1,547 no-school labels are remote): "Districts in Shawnee Mission’s region
  closed or went remote on 3 in 4 of their recorded days with a winter storm warning." (a
  pooled count is of district-days), "Shawnee Mission almost never closed or went remote on
  recorded days like this.", "After a recorded snow day, Shawnee Mission stayed closed or
  went remote the next day 1 time in 4." No sentence claims a share of all the warnings the
  weather service issues (`web/src/copy.test.ts`, "counts every base over the recorded
  days").
- "Recorded days with a winter storm warning" (and a blizzard or ice storm warning) means
  the district-days whose weather class was that alert's (`snowlight/predict/situations.py`):
  the strongest class that, with itself or a stronger class, covered at least half of the
  district's schools (`covered_share`), from alerts issued by the morning snapshot. A day
  whose blizzard or ice storm warning outranked the winter storm warning is counted as a
  blizzard or ice day, and a warning over fewer schools or issued after the snapshot does
  not count, so the sentence's days are the ones the class counted, the same rule that
  gives today's class and so today's base. The share in the sentence is true of those days
  (`tests/predict/test_truth.py`); it is not measured over every day any winter storm warning
  touched the district (the archive keeps one class per district-day).
- Backtest (`out/internal/predict/backtest/report.md`, internal), with the truth rule above
  and, since 2026-10-25, the per-fold rule: each fold trains on labels built only from the
  seasons before its test season (station audiences, gates and markets too; the fold label
  files `folds/labels-before-YYYY-07-01.parquet` that `predict label-audit` writes; see the
  label audit below); `--labels-rule whole` re-runs the earlier rule for comparison. Storm
  district-day Brier 0.0612 against 0.0974 for the national rate per class (B0), all rows
  0.0418 against 0.0665; pooled G1 passes with and without 2020-21. 177 storm rows of 2020-21
  (179 rows in all) are not scored: the 2020-21 fold's labels hold no rows of their situation.
  On the same 1,208 storm rows the earlier rule scored 0.1166 against B0's 0.1267; the report
  says so under its rule line, with the rows each rule left unmodeled per season (and
  `metrics.json` under `per_fold_beside_whole`). Under the earlier rule: 0.1090 against 0.1188 on
  1,385 storm rows, all rows 0.0774 against 0.0844.
  The truth rule costs accuracy: before it (round 3, a 0.05 tolerance) the storm Brier was
  0.0888. The national rate per class and region (B1) scores 0.0659 (0.1053 under the earlier
  rule); that is reported, not gated.
- Piece 1 gate (spec addendum 2026-10-20 d): G4 (the leakage tests in `tests/predict`, run by
  pytest with every gate, `test_fold_labels.py` among them; the report does not compute it) and
  pooled G1 (model against B0, with and without 2020-21) gate piece 1, and both pass. G1 per
  season, G2 and G3 are reported, not gated, because the model and B0 are judged on the same
  labels, which the archive biases high under alerts (earlier rule in brackets):
  - G1 by season (amended gate, addendum b): 2023-24 (567 storm rows) -0.0107 against B0, within
    the 0.005 tolerance [+0.0117, over it]; the other seasons have under 300 storm rows: 2020-21
    (8) -0.0600 [185 rows, -0.0093], 2021-22 (20) +0.0119 [+0.0121], 2022-23 (225) -0.1348
    [+0.0072], 2024-25 (131) -0.0511 [-0.1524], 2025-26 (257) -0.0016 [-0.0012].
  - G2: fails one bin: 0.8 to 0.9 (333 rows, 11 storm-day clusters, mean chance 0.872, observed
    0.988) [every bin with enough rows and clusters within its bound].
  - G3: closings given 50% or more 98.4% against B0's 100% at precision 0.941 against B0's
    0.886 [91.4% against 98.1%, 0.889 against 0.896].
- Launch gate (before the public launch, addendum d item 3): the storm classes' absolute
  levels are re-anchored on live-read days (complete daily reads of every list this winter)
  by piece 3's automatic retrain under its no-worse rule. Until then the alert-class chances
  are what the recorded storms say, and the why sentence says exactly that.
- Known bias: the archive holds lists mostly from storm days it was asked to capture, and
  absence on a storm day is no longer read as open, so the labeled rates under a warning
  are high (winter storm warning 817 of 860 closed, advisory 495 of 667). The nation's
  sentence is true of the labeled days, not of every warning the weather service issues.
- The day after a closing comes from the live ingest's day timeline for the school day
  before (`live/days/<day>.json` on the live host; which day that is, one calendar tells
  everywhere: "A storm over the days off", below): a district at least half of whose
  schools showed closed or remote for weather at the morning read's end (09:30 local,
  `labels.read_until`) or at that day's last change, each view with its own reason, as the
  record counts a day off (Dec 15, 2026: before, the last change alone, so a district whose
  source put the next day's line in place of the day's before midnight, a dark last change,
  was not counted; private schools the same). A closing that names a weather reason
  counts on any day; one that names no reason counts on a day the district's weather class
  was an alert class, as the labels count it (`labels.weather_positive`; Dec 14, 2026: before,
  it never counted, so on Dec 14 only 2 of the 192 districts closed were flagged). The
  district's class is the one the passes took at its 9 PM snapshot the evening before (the
  pass state's snapshot record, the one the labels read); a class not taken, or taken more
  than `learn.snapshot_slack_minutes` early, counts only a weather reason. A private school's
  class is its own from the alerts the pass still remembers (no snapshot holds private
  schools), so after a weekend its no-reason closing may not count. Only a timeline the host
  does not hold means no district had the day off; one that cannot be read, or that indexes
  another directory and shows a closing for a weather reason, darkens the pass (such a
  timeline's closings with no reason are left out, as before). A pass that read a day timeline
  logs one line, `predict: day after: <day>: N closed <day before> (M naming a reason; classes
  known for K of D), R from a state's record; A alert days from a state's record (L after a day
  with no school); F alert days at the day after's floor` for each of its days, then `; H by the day's
  forecast high (U not read) and M alert days held up by it` where there are any (`no school day just
  before it` in place of the closed count, on a day the record has off and on the first day back
  from a longer break): K of 0 means the
  snapshot record did not hold the day before (missing, taken too early or for another
  directory), so only closings that name a reason counted. The first pass after a deploy should
  show about as many closed as the day's list, H the day-after cells whose chance follows the
  forecast high ("The day after a winter closing, by the forecast high"), R those from Missouri's
  record (with that switch off: in Missouri and, while its number is lent, in the other states), A
  the Missouri alert days served from its record, L of them later days ("Missouri's alert days from
  its own record"), and F the alert days right after a winter closing that start at the record of the day after ("The day after a winter closing in every
  state", the floor).

## The storm-class levels (advisory-sane L3): what an alert day serves

Every advisory, warning and cold day is served from its **class's level**, never from an
archive closure share (`config/predict.yaml` `serve.anchor: true`,
`pipeline/snowlight/predict/anchor.py`). The archive's lists were picked from storm mornings
and big pages (it read 0.28% of plain mornings, 7.4% of advisory mornings and 20.6% of warning
mornings), so its shares (74% to 93% on an advisory day) say how the lists were picked, not how
often districts close. The days with no alert (`none`, `none_after`) stay on the chain above,
but for a Missouri day after a winter closing, which takes the state's own record ("The day after a
winter closing in Missouri"); a ruling of Dec 15, 2026 lends it to every other state
("The day after a winter closing in every state"). A Missouri district's advisory, snow warning and
cold days take
Missouri's own record in place of the class's level, with no standing and no region delta
("Missouri's alert days from its own record").

- **Classes** (`live_score.classes`): `advisory` (winter weather, freezing rain and lake effect
  snow advisories, and the day after a closing under one), `cold` (extreme cold warnings; since
  Dec 29, 2026 such a day starts by how many of them the place gets a winter, "Where an extreme cold
  warning day starts", and its class level is what it keeps where it does not feel cold),
  `warning` (winter storm, lake effect snow, ice storm, blizzard and tropical warnings: one
  level until a kind has 5 live dates).
- **The level** is `E_e[sigmoid(alpha + o + e)]`, the mean over a market-day effect `e ~ N(0,
  1.5^2)` (20-point Gauss-Hermite), at the posterior mean of `alpha` (the plug-in level). The
  prior on `alpha` is normal, its mean set so a reference district's level is the registered
  target. Since Dec 22, 2026 that is **25% for advisory** (80% band 12.7% to 42.3%), 10% for
  cold (3.6% to 23.1%) and **57% for warning** (30.7% to 80.2%), from Missouri's record and a
  registered test ("The levels of Dec 22", below). Before, it was the capture-corrected target:
  10% for advisory (4.3% to 20.6%), 10% for cold and 45% for warning (21.2% to 71.0%), from the
  capture-odds correction (k about 26.4) and the sampling bound; the days with no alert and the
  A that C reads are still worked out from those. The delay chance is `(1 - p) x q`, `q` from
  Beta(1.1, 8.9) (11%) updated on the rows not closed. *Lead ruling (Oct 31): serve the plug-in
  level (registered).* The spec's words ("posterior mean of the marginal") would serve the Bayes
  predictive chance, which with no live label is 26.4% advisory, 12.0% cold and 56.1% warning
  (11.5%, 12.0% and 45.6% at the levels before Dec 22); its prior table and the registered L0
  comment ("mean solved so the level at the prior mean is the target") give the plug-in. The
  predictive (advisory 0.2644) is reported in `anchor.json` (`predictive`), not served; L4's frozen
  scorer judges calibration, and its shrink fallback acts on misfit.
- **The district's standing.** `o = delta_region + 0.5 x`, `x = -ln((f + 0.5) / (f_ref + 0.5))`
  with `f` the district's school days of the class a winter (2015-16 to 2024-25) and `f_ref`
  the national median over districts with at least one (advisory 4.0, warning 1.4, cold 0.3):
  a district that gets many advisories closes on a smaller share of them (Methow Valley, 9.4 a
  winter: 7% at the 10% level), one that rarely gets any on a larger share (at most 3 times the
  odds). A share, never a count: with the exposure weight 0.5, the closures a winter (`f x p`) still
  rise with `f`. A district with no history of its own (no eligible schools: charter and virtual
  districts) takes its county's median days and says nothing of its standing. The region delta is
  half the archive's log odds ratio of the region against the nation, clipped to 1, only for the
  advisory class (the spec's G7: "today only the advisory Northeast qualifies") and only where the
  region's archive record has level support (30 days, 3 dates, no date over half): today advisory
  Northeast, -0.415. The warning class's region shares sit at the archive's ceiling (Ohio Valley 106
  of 107 closed against 1,027 of 1,071 nationally, a log odds ratio resting on one open day), so
  warning and cold take no region delta. A delta moves the level relatively; the archive's own share
  never sets one.
- **The live update** (Addendum B2). The posterior of `alpha` is refit, every process, on the
  outcome-blind live labels of `predict read-labels` (L1's private record
  `out/internal/predict/reads/`: `no_school`, `delayed`, and `unnamed` counted open, owner O5),
  read through one adapter (`snowlight/predict/anchor_labels.py`), from 2026-10-27 on, each
  market-day one cluster of the random effect. An unnamed row counts open with the list's
  sensitivity: `P(unnamed) = 1 - s (p + (1 - p) q)`, `s_A` from Beta(9, 1) and `s_B` from Beta(4,
  2) updated by the closed co-listing trials; tier B rows enter only once `s_B` is at least 0.7
  over 20 trials on 5 dates. With 30 live market-days `tau` is chosen from 1, 1.5, 2 and 2.5 by
  marginal likelihood, and with the ramp below only once the class's ramp is full: until then
  it is the registered 1.5 (at an unchanged `alpha` another `tau` alone would move the advisory
  level from 25.0% to 21.7% or 30.8%, and one date of 30 markets would free it). With no
  record (L1 not on the head, or no day labeled) the level is the
  prior's, which is correct. The record is kept forever, so the adapter skips a day file
  before 2026-10-27 by its name, unread (its trials too): a process reads only the days the
  fit can use, and a test holds a winter-sized record (100 days, 60,000 rows) to the 10 s bar,
  read and fit together.
  - *The market-day integral.* Each market-day's likelihood is a function of `alpha + e` alone;
    it is tabled once on the `alpha` grid's own points and summed against the `N(0, tau^2)`
    density (the trapezoid rule on an even grid: exact to under 1e-6 for any market-day whose
    likelihood is wider than one grid step). The registered 20-point Gauss-Hermite rule on
    `N(0, tau^2)` was inaccurate once a market-day holds hundreds of rows, as live advisory and
    warning markets will: its likelihood in `e` is then far narrower than the nodes' spacing
    (simulated, 80 sets with heavy-tailed market sizes: level errors up to 0.035, a band that
    could exclude the converged answer; the grid's level matches a 120-node rule to under 1e-4
    in every set, its band ends to 0.007). `quadrature_points` now sets only a level's mean over
    `e` (a smooth integrand, where 20 points are exact to 1e-6). *Lead ruling (Oct 31):
    accepted*, the grid market-day integral for each market-day's likelihood, with the
    registered 20-point quadrature for the served level.
  - *The delay share.* `q` is fitted with `p` in every unnamed row's likelihood (an unnamed row
    may hide a closing as well as a delay), at the posterior mean of `alpha`, in turn with
    `alpha` until it moves under 1e-4. Fitted as if no unnamed row could hide a closing, it came
    out low on warning days (0.092 at a true 0.10 at warning 45%, 0.085 at 70%); now 0.100 and
    0.104.
  - *The list sensitivity per row* (R2-S4). `s` is one list's naming rate
    (the registered estimand `named`, which L1 notes is biased low), while an unnamed row means
    no list named the district all day, and a row may be read by several. If the lists' misses
    were independent, a row read by `k` lists would hide fewer closings (`1 - (1 - s)^k`); the
    trials cannot tell, since they condition on a list having named the district, and misses a
    district causes (it told no list) are common to every list. L3 keeps the registered form
    and reports, per class, the unnamed rows read by two lists or more (`multi_list` in
    `anchor.json`), the rows the one-list form may overstate. *Lead ruling (Oct 31): keep one
    list's sensitivity per unnamed row (registered)*; the lead revisits once L1's real record
    shows the multi-list share.
  - *Speed and checks.* A row's offset is counted in whole grid steps (0.015, at most half a
    step off), each label's log chance is tabled once on the grid, and the grid is computed in
    full only where a coarse pass finds the posterior within e^-40 of its top: a season of rows
    of all three classes (240 market-days of 40 to 60 districts each) fits in about 0.2 s of
    one core. The fit is checked against scipy's adaptive quadrature (posterior mean of `alpha`
    to 1e-3, `q` to 2e-4), against an independent fine-grid integration of a 300-row market-day
    (mean and both band ends), and by simulated recovery (true levels 5%, 10%, 25% and 45%:
    mean estimates within 0.02, `q` within 0.005 of its true 0.10).
  - *The 80% band* (in `anchor.json` and the log line; not served). In simulations with
    heavy-tailed market sizes and the real exposure offsets it covers the truth in 21 to 26 of
    30 replicates at warning levels 30% to 70%, 32 of 40 at 30% over 80 market-days, and 22 to
    27 of 30 at advisory levels 3% to 25% over 15 to 60 market-days (it was 16 to 28 of 30,
    mostly under 20, with the fixed rule and the low `q`). It does not carry the uncertainty of
    `q`, `s` or the choice of `tau`, so it can still run narrow at the edges (22 of 30 at 3%
    and at 25%), and narrower when the lists name fewer closings: the figures above are at a
    list sensitivity of 0.9; at 0.7 it covered about 20 of 30 at advisory 10% over 60
    market-days, with the point estimate still unbiased (mean 0.100, `q` 0.102). L4 should
    read it as a guide, not a calibrated interval.
- **The ramp, the storm and the cap** (predict-next ONE-STORM, `live_update.ramp:
  "capped_storms"`). One storm is far too little to know a class's level (3 market-days cannot
  tell a true 45% warning level from anything between 20% and 71%), so one storm cannot move a
  level far, and each later storm adds to it. (The two tables below, and the numbers said with
  them, were made in November at the levels then served, 10%, 45% and 10%; the ramp itself has
  not changed, and the other numbers are at today's levels.)
  - *A storm* is a class's mornings with at most one weekday between them
    (`ramp_storm_gap: 1`). Monday, Tuesday and Wednesday are one storm. Monday and Wednesday
    are one: a morning the record lost, or one taken back, does not split a storm. Friday and
    Monday are one, and so are Friday and Tuesday, and Thursday and the next Monday. Monday
    and Thursday are two. A weekday with no school counts as a day between, so a holiday
    between makes two: a storm on the Wednesday before Thanksgiving and one on the Monday
    after are two storms, as are the last day before the winter break and the first after it.
    A storm is the class's own (a warning on Monday and one on Thursday are two warning
    storms even with advisory rows between), and mornings in different markets on
    neighbouring days are one storm, as markets on one date are.
  - *What a storm may count for.* Each market-day counts its information about the level,
    from its row count alone, never from a label: `n / (n + c)` whole market-days for `n`
    rows (`c` 3.35 for advisory, 6.50 for cold, 2.61 for warning). A lone row counts 0.23 for
    advisory, 0.13 for cold and 0.28 for warning; a market-day of hundreds of rows counts almost 1,
    because it fixes the level only to that day's own spread. The start (the level with no live row)
    counts 3.11 market-days for advisory, 1.56 for warning and 2.25 for cold. No storm may hold more
    than the class's registered share (`supply.<class>.max_date_share`: 25% advisory, 40% warning
    and cold) of all of it, the start counted in: a storm over its share is tempered to it, whether
    it has one morning or five. Because the start is counted the cap acts from the first storm on,
    and it never lowers an earlier storm when a storm is added. The delay share has the same cap of
    its own: a storm's rows not labeled closed against that start's 10 rows, so a first storm's open
    rows count 3.33 rows (advisory) or 6.67 (warning, cold) there, however many they are.
  - *The ramp.* The served level, both ends of its band and the delay share go from the
    start toward that tempered posterior by a weight `w`: the least of the class's rows,
    storms and market-days over their registered full counts (`ramp_advisory: {rows: 300,
    storms: 8, market_days: 15}`, `ramp_warning` and `ramp_cold: {rows: 100, storms: 8}`),
    never over 1. A storm counts as one once it holds a whole market-day of information
    after the cap (a lone-row storm counts 0.13 to 0.28), and the market-days are counted by
    their information. With no row in use the served numbers are the start itself, the same
    as before this piece; at `w` 1 they are the tempered posterior itself, with `tau` chosen
    as built.
  - *What it does.* A first storm, whatever it holds (1 to 5 mornings, 1 to 1,000 rows a
    market, 1 to 100 markets, any labels), moves a warning from 57% to at most about 63% or
    down to about 49%, an advisory or cold level by at most 6 points, and the chance of a
    delay by at most 5. As built, one storm of 3 markets of 100 rows would move a warning to 8%
    (none closed) or 92% (all closed). Counted as one storm, three mornings of such a storm
    serve what one morning serves (60.6% all closed, 52.4% none closed). Later storms that
    agree are not bounded: storms of 3 markets all closed, a week apart, move a warning 56.9%
    to 60.6%, 70.3%, 76.8% (as built 91.7%, 94.1%, 94.8%), and two storms labeled in one
    refit move a level by both (a warning by up to about 21 points).
  - *What lowers the weight.* While the newest date's rows are the only change to the rows
    in use, `w` cannot fall, and `tau`, once free, stays free. It can fall when rows leave
    or storms join: a take-back ("To drop a misread day"), tier B leaving (it is judged anew
    from all trials at every fit, so a newest date of misses can take every tier B row
    out), a day file that stops reading, a lost labels cache, and rows that join two storms
    into one (a morning labeled between a Monday storm and a Thursday storm). The level is
    then the ramped fit of the rows in use, as defined, and the line says the lower count.
  - *The price is slower learning when the start is far off.* Mean error of the served
    level in points after 1, 3, 8 and 16 storms, on 200 made-up winters a case (storms a week
    apart, each of 1 to 3 markets of 60 to 100 rows a morning; seeded, in memory).

    One morning a storm:

    | Class, true level | As built | With the ramp |
    |---|---|---|
    | advisory 10 (the start is right) | 2.3, 2.3, 1.9, 1.8 | 0.2, 0.8, 1.8, 1.8 |
    | advisory 5 | 3.3, 2.1, 1.4, 1.4 | 4.8, 3.7, 1.5, 1.4 |
    | advisory 25 | 10.7, 6.4, 4.0, 2.8 | 14.8, 12.5, 4.6, 2.8 |
    | warning 45 (the start is right) | 8.5, 6.5, 4.5, 3.5 | 0.8, 2.4, 4.5, 3.5 |
    | warning 25 | 11.1, 6.7, 3.9, 3.0 | 19.0, 13.8, 3.9, 3.0 |
    | warning 65 | 11.9, 8.0, 4.8, 3.5 | 19.1, 14.3, 4.8, 3.5 |
    | cold 10 (the start is right) | 2.9, 2.7, 2.1, 1.8 | 0.3, 1.0, 2.1, 1.8 |
    | cold 5 | 3.0, 1.8, 1.3, 1.1 | 4.7, 3.4, 1.3, 1.1 |
    | cold 25 | 9.6, 6.6, 4.0, 3.2 | 14.6, 11.8, 4.1, 3.2 |

    One to three mornings a storm, a market's effect shared by the storm's mornings (what a
    real storm does):

    | Class, true level | As built | With the ramp |
    |---|---|---|
    | advisory 10 (the start is right) | 3.3, 3.2, 2.5, 1.9 | 0.2, 1.0, 2.4, 1.9 |
    | advisory 5 | 3.1, 2.0, 1.6, 1.2 | 4.8, 3.5, 1.6, 1.2 |
    | advisory 25 | 8.8, 6.5, 4.3, 3.1 | 14.7, 12.2, 4.4, 3.1 |
    | warning 45 (the start is right) | 10.8, 7.6, 5.3, 3.6 | 0.9, 2.8, 5.3, 3.6 |
    | warning 25 | 10.2, 6.7, 4.6, 3.4 | 18.9, 12.9, 4.7, 3.4 |
    | warning 65 | 11.2, 7.8, 5.2, 3.9 | 18.9, 13.3, 5.1, 3.9 |
    | cold 10 (the start is right) | 4.1, 3.4, 2.5, 1.9 | 0.3, 1.2, 2.3, 1.9 |
    | cold 5 | 2.7, 2.1, 1.8, 1.3 | 4.7, 3.0, 1.7, 1.3 |
    | cold 25 | 9.1, 6.7, 4.4, 3.3 | 14.5, 11.6, 4.4, 3.3 |

    In plain numbers, at the 45% start: if the true warning level were 25% or 65%, we would be
    about 19 points off after the first storm where the fit as built would be 10 to 12,
    about 13 to 14 against 7 to 8 after three, and the same from eight on (about 4 to 5, then
    3 to 4). Where the start is right it is the other way round: under 1 point off after the
    first storm against 8 to 11. The largest one-storm step among a winter's first 6 storms
    is, at the 95th percentile of winters, 5.2 to 8.1 points for warning with the ramp (21.9
    to 33.9 as built), 1.8 to 5.4 for advisory (5.1 to 20.3) and 1.9 to 5.8 for cold (6.0 to
    22.3).
  - *The morning the ramp fills* (`w` first reaches 1, and `tau` may be chosen anew) is the
    9th storm at the median of such winters (60 a case, 14 storms of one to three
    mornings). The step that morning is, for warning, 1.8 to 2.0 points on average, 4.7 to
    5.6 at the 95th percentile and 8.3 at most, with `tau` chosen anew in 16 to 19 of 60
    winters; for cold 0.9 to 1.7, 2.1 to 3.7 and 6.7; for advisory 0.9 to 1.6, 2.1 to 4.4 and
    6.5.
  - *The fit as built is made on every run* beside the served one (one more fit a class),
    for the log line and `anchor.json` only: it is what `ramp: "off"` would serve. If that
    fit raises, the served fit is untouched, the line says `built unavailable` and the run
    warns `anchor: the fit as built of <class>: <error type>: not in the line`.
- **To turn the ramp off** (a reviewed change on the default branch, by the lead's word).
  Three edits in one commit: (1) `config/predict.yaml`: `ramp: "off"`, quotes kept (a bare
  `off` is YAML's false: the config loads, the settings refuse it with the way to write it,
  and every predict run would stop at its start); (2) `predict/config.py`: `LIVE_SCORE_SHA256`
  recomputed, with a dated sentence in its docstring, and its sentence in the dated history below;
  (3) `tests/predict/test_retention.py`: the one assert of the committed `ramp`. Before pushing, `cd
  pipeline && uv run python -c "from snowlight.predict.config import PredictConfig as C; from
  snowlight.predict.anchor import AnchorSettings as A; print(A.of(C.load()).ramp)"` prints `off`. It
  acts at the next process start. What families see on the first file after: each class with rows
  goes from its ramped level to its as-built one, the `built` figure of the last line before (after
  a first warning storm of 3 markets of 100 rows, all closed, 60.6% to 91.7%), with no new "Up from"
  on those days on that file; a chance carried across a person's 30, 50 or 70% line sends that push.
  A class with no row does not move. The line then says `ramp off`, the take-back still works, the
  bus switch does not restart, and the frozen rows after it carry the new sha256. Turning it on
  again is the same three edits back.
- **Deferred** (Addendum B2 makes the live update a pure posterior over per-class label
  counts): the registered live region and state deviations (`standing.live_region_sd` 0.5,
  `live_state_sd` 0.4, from 5 live dates) and the warning split by alert kind (`split`, from 5
  live dates) are not fitted in L3; a test keeps them so until a later piece takes them up.
- **The day after a closing under an advisory** (`advisory_after`) is served as a plain
  advisory day, at the advisory level, and says the advisory sentence: the class has one level.
- **Plausibility** (G6, Addendum A item 5, before anything serves). Implied closures a winter =
  the sum over classes of `f x p`. Four steps, over the deployed districts:
  1. *The registered pull.* A district over 6 is pulled toward its class levels on the
     log-odds scale (`level + s (district - level)`, `s` down from 1 in steps of 0.05, never
     below the level) to the largest `s` that passes.
  2. *The cap (kept by the lead's ruling of Oct 31 as the G6 backstop on published chances,
     with the class shrink of step 4; both act only when a published value would break G6).*
     The districts over 6 are the most
     exposed ones, whose exposure already puts them under their class level, so pulling them
     toward it adds closures and the registered rule cannot reach 6. Such a district takes the
     `s` with the fewest closures, then one downward shift of every class's log-odds, the least
     that brings it to 6. The levels of Dec 22 need it with no live label: on the served path
     (18,227 deployed districts, county exposure and region deltas included) advisory 25% and
     warning 57% cap 88 districts, and 118 with the cold starts of Dec 29, 2026. Before it was none;
     advisory 21% and warning 71% would cap 150, advisory 15% and warning 85% 336.
  3. *The registered national steps.* While a national clause fails (advisory mean at most 1.0
     and p99 at most 3.0, advisory and warning mean at most 2.0), the districts with the most
     implied closures take one more step each toward their level, in that order, until it
     passes. A round finds how many must step by bisection (a step must lower a district's
     closures and add none of advisory, or of advisory and warning, so every clause only eases
     as more step), at most 20 rounds: the same districts as one at a time, in milliseconds.
  4. *A class level the national clauses refuse* (every movable district at its level and a
     clause still failing) is shrunk toward its prior: `alpha = prior + w (posterior -
     prior)`, `w` down from 1 in the pull's steps until the clauses pass (advisory alone; with
     the advisory and warning clause, warning too). The priors pass, so a live update cannot
     serve an implausible nation; this is Addendum A item 4's fallback, taken earlier. On
     today's exposure and starts, an advisory level that live storms teach alone is held to about
     29.5% this way (the p99 clause; one taught 30% to 40% serves at 29.0% to 29.7%). Warnings
     taught with it, or alone, reach the advisory and warning clause: there about 7,550 districts
     over their class levels take national steps down to them, three or four steps more with every
     tenth of a point the advisory level is taught (a state far over that level comes down by up to
     about 13 points on the way, 44% to 31%), and past that both levels are held near 30% and 68%,
     or warnings alone near 79%.
  The three national clauses are asked with room for what serves on top of the levels ("Room under
  the national limits", below), so what is served holds them too.
  Every clause is judged on the chances **as published** (to the hundredth, with the 1% floor),
  never only on the raw ones: rounding adds up to half a hundredth of a class's days a winter,
  so a capped district rounded up would be served over 6 (at advisory 21% and warning 71%, 97
  districts at up to 6.11). A district rounding would put over 6 takes, class by class from
  the one rounding raised most, the hundredth under its raw chance instead, and the national
  steps check the published chances throughout; the log line and `anchor.json` report the
  published figures, which publishing then keeps.
  The pass logs `predict: anchor plausibility: advisory mean 0.79 p99 2.52, advisory and warning
  mean 1.64, most 6.00;
  pulled 0, capped 118, shrunk 0` (districts pulled and capped, classes
  shrunk) for every serving model it builds (the outlook's too, and the one at the levels before
  Dec 22, its line opening `earlier levels:`), warns (an Actions annotation) where more
  districts are capped than `serve.capped_most` (120; 100, the limit the levels were admitted
  under, until the cold starts of Dec 29, 2026),
  a class is shrunk or a clause still fails, and writes it to `anchor.json` (`plausibility`:
  before and after, pulled, capped, rounds, failing, shrunk, the served levels). Those are
  today's numbers on the served path with no live label, all as published. Until Dec 22, 2026
  nothing was pulled or capped (advisory mean 0.31 and p99 0.87, advisory and warning mean 0.97,
  most 5.51), and any capped district warned.
- **What it serves** since Dec 22, 2026 (the live head's directory, no live label, before any
  forecast term). Advisory 0.272 on average (p10 0.18, p50 0.25, p90 0.42), warning 0.58 (0.26 to
  0.68), cold 0.11; averaged over the days districts actually get, 22.0%, 53.2% and 8.6%.
- **What it served at first** (dry run of the live head's directory, no live label, at the levels
  before Dec 22). Advisory: 0.80 mean on the chain, 0.116 from the class (p10 0.07, p50 0.10, p90
  0.21); warning 0.95, then 0.46 (0.27 to 0.57); cold 0.77, then 0.11. The exposure
  term centres on the median district, not on the day-weighted mean, so averaged over the
  advisory days districts actually get the served chance is 8.6% (warning 41.5%, cold 8.6%).
  *Lead ruling (Oct 31): no re-centring on the day-weighted mean now*: about 8.6% over the
  advisory days districts get is near 1 in 10, as the spec asks. L4 reports the day-weighted
  served mean per class, and the lead revisits with scored nights. On October 28, Methow Valley
  SD (advisory) went from 93% to 7%, and Yosemite-Wawona's advisory chance from 74% to 13%.
- **Private schools** take the same levels at their county's exposure, with no private offset,
  and never say a standing.
- **The sentence.** The base is `class` (`ClassBase`): "Districts like Yosemite-Wawona close or
  go remote on 1 in 8 winter advisory days." The share is true to the whole percent by the
  record sentences' own rule (`shareOf`: an exact plain share, else "more than" the largest
  under it, "more than 1 in 2" for 57%), never hedged. Where the district's standing holds of
  the number shown (its exposure says it gets more of the class's alerts than most districts
  and its chance is under the class level by a published point, or fewer and over it) and the
  two read as different shares: "Methow Valley gets more winter advisories than most, so it
  closes or goes remote on a smaller share of them: 1 in 14." (a share, never "fewer of them":
  a district that gets more advisories may close on more of them in all). The share is joined
  with no-break spaces, so a phone never wraps it. A share that is not exact is bounded the way
  the sentence points: a smaller share "under" the smallest plain share over it ("under 2 in
  5" for 34% to 39%), a larger one "more than" the largest under it; the fixed words are at
  most 136 characters. "Half of" says "half of the days with a blizzard warning". The warning
  class is named by the storms it warns of, never by amounts, and from the district's own
  history: "winter storm warnings" for a district that had no hurricane or tropical storm
  warning day in the winters its standing counts, "storm warnings" for one that had (the
  base's additive `tropical` flag, sent on a warning-class day from the exposure file's list;
  a private school takes its county's). A reader of an older file, or one without the flag,
  says winter storm warnings. Every more and fewer claim stays true against most districts
  with these names: on the committed exposure, 4,194 more and 3,768 fewer winter storm warning
  claims (each against the other districts' winter warning days) and 398 more and 1,007 fewer
  storm warning claims (against all warning days), 0 false. An advisory or extreme cold alert
  names its own class. For a Northeast
  district the advisory region delta (-0.415) also lowers the chance, so the "so" of a "more"
  standing credits the whole gap to its advisory count; the line stays true (the number shown
  is under the usual level and the district does get more advisories), and a capped
  district's shift does the same. The base carries the class level (`usual`) for that check. It
  never says "recorded".
- **Previous chances across a change of method.** A storm day's cell whose last chance came
  from the other method carries no previous chance: the first pass that serves it from its
  class level (the old chain's 93% is another method's number, not the storm weakening), and
  the first pass after `serve.anchor` is turned off (the class level's 7% beside the chain's
  93% would read as the storm worsening). A day that was quiet at the last pass keeps its
  previous chance when an alert comes ("Up from 3% at 5 PM" is an earlier forecast of the same
  day), and so does a storm day whose alert has passed. A day counts as stormy when its
  forecast named weather (a quiet outlook day with forecast snow counts too, so it drops a true
  previous chance rather than show a false one).
- **Previous chances on the morning a level moves** (predict-next ONE-STORM). A class's
  level moves at a process start: a refit on a newly labeled date, a take-back, tier B
  entering or leaving, or a deploy that changes the levels. That is no change in the
  weather, so on the first file after it no day served from that class in both files makes
  a new previous chance ("Up from 45%" beside 47% would read as the storm worsening), the
  days the forecast moved and the private schools included. A previous chance the last file
  already carried ("Up from 3% at 5 PM", made when the alert came) stays while the chance
  now shown is on the same side of it, and is dropped where the level took the chance to it
  or across it. A district whose class changed keeps its previous chance, and the next file
  compares as before. A pass reads this from the last public file only (a class has moved
  when some district's class base points differ between the two files), so a refit too small
  to move any district's whole point is not seen. With each district's own history on, only a
  district without a number of its own tells of its class (`serve._class_moves`): a new storm
  moves the starts of some districts, and then only those say no previous chance. If the forecast read fails on that first
  pass, an adjusted day shows its bare class level for that one pass, with no previous
  chance, and the next pass that reads the forecast shows the forecast's chance again. One
  thing this does not hold back: a refit can carry a chance across a person's 30, 50 or 70%
  alert line (a warning day going from 48% to 52%), and that sends the person's "high chance"
  push once, with no change in the weather.
- **Learning.** `predict learn` builds the models it scores and compares with the class anchor
  too, as the passes build them (`cli.learn_builder`), so its no-worse decision scores every
  storm-class cell on the class level that serves it, the same in the committed and the
  learned model, and rests on the days with no alert; the chain's storm numbers, which no
  longer serve, never decide a swap.
- **Turning it off** (`serve.anchor: false`): only outside an alert evening. Every storm-class
  cell then serves the chain's numbers again (74% to 93% on an advisory day), with no previous
  chance, and the chance pushes fire on them: a school whose chain chance is over a
  subscriber's threshold sends its first "chance" push that evening.
- **Files.** `data/predict/exposure.json.gz` (codes and counts: each district's class days a
  winter in tenths, county medians, the national references, the archive's nation and region
  tallies of each class, and the districts and counties with a hurricane or tropical storm
  warning day in the winters) is built by `snowlight predict exposure --work <labels folder>`
  from `weather.parquet`, `districts.parquet` and `labels.parquet`; the same inputs give the
  same bytes. The command refuses to write a file whose class levels at the priors (no live
  label) fail G6 over the districts it holds, after the pull and the backstop, so such a file
  never reaches a pass (the committed one passes, with 89 of its districts held at 6). A
  file without the tropical list does not read (the pass then serves the class levels alone,
  with no standing). A pass logs one line, `predict: anchor: advisory 0.250 (0.127-0.423) q 0.110
  rows 0 on 0 dates; warning 0.569 (0.307-0.802) q 0.110 rows 0 on 0 dates; cold 0.100 (0.036-0.231)
  q 0.110 rows 0 on 0 dates; ramp advisory w 0.000 no rows, warning w 0.000 no rows, cold w
  0.000 no rows; tempered none; take-back none listed; 9 labeled days` (counts and numbers
  only). After a first advisory storm of two mornings of 3 markets of 100 rows it reads
  `...; ramp advisory w 0.125 by storms 1.00 of 8 raw 0.226 q 0.124 built 0.191 q 0.166,
  warning w 0.000 no rows, cold w 0.000 no rows; tempered advisory 2026-12-02 x2 level 0.651
  to 0.250 delays 0.982 to 0.250; take-back 1 day listed (1 in the record), 3 rows listed (2
  in the record); 11 labeled days`: per class the ramp weight and the count that holds it
  under 1 (`by rows 212 of 300`, `by storms 1.00 of 8`, `by market_days 0.94 of 15`, or
  `full`), `raw` the tempered posterior's level and delay share, and `built` the fit as
  built's (what `ramp: "off"` would serve); each storm held to its share with its first
  date, its mornings (`x2`) and its share before and after, in the level and in the delay
  share (six are named, then `and N more`); and each take-back list with what it names and
  what of it the record holds. With `ramp: "off"` the two segments read `ramp off`. The
  pass keeps the private report `out/internal/predict/anchor.json` (never
  published; per class the level, the prior's and the predictive, the band, `q`, `tau`, the
  sensitivities, rows, market-days, dates, `k_eff` and `multi_list`, and `ramp`: the weight,
  its three counts and their full counts, the start, the tempered posterior, the fit as
  built and every tempered storm; the rule's name, `ramp`; the take-back counts, `left_out`;
  the labels' days and the last labeled day, `through`; the plausibility outcome). An exposure
  file that does not read
  leaves every unit at its class level. `anchor.json` is not kept after the job: no workflow
  caches or stores it. Until L4 stores the score history (L4 is the next piece but one in this
  lane), the two log lines of each pass (`predict: anchor:` and `predict: anchor
  plausibility:`) in the Actions logs are the record.
- **The lead's rulings (Oct 31)** (also in `config/predict.yaml`'s plausibility comments): (1)
  the cap and the class shrink beyond the registered pull are kept as the G6 backstop on
  published chances, acting only when a published value would break G6 (with them the
  effective ceiling of about 29% on the advisory reference level), and the log line counts
  pulled, capped and shrunk (since Dec 22, 2026 the cap acts at every build, on 88 districts then
  and 118 since Dec 29, and the pass warns past `serve.capped_most`, 120); (2) the plug-in level serves
  (registered), the
  predictive mean (0.1146 then, 0.2644 now) is reported, not served, and L4's frozen scorer judges
  calibration, its shrink fallback acting on misfit; (3) no re-centring on the day-weighted mean now
  (8.6% over the advisory days districts got was near 1 in 10; 22.0% since Dec 22), L4 reports the
  day-weighted served mean per class and the lead revisits with scored nights; (4) accepted: the
  grid market-day integral for each market-day's likelihood, with the registered 20-point quadrature
  for the served level; (5) one list's sensitivity per unnamed row is kept (registered),
  `anchor.json` reports the multi-list rows, and the lead revisits once L1's real record shows their
  share.

Not yet here: the
nightly scorer with its shrink toward the prior (L4). With L2's held record cancelled, nothing
in L3 freezes the candidate variants (C-v2, C-prior, C-flat, C-exp) at 20:07 D-1 and 05:07 D;
the fit is deterministic from the committed exposure file and the append-only label record
(the labels of days before D, `through` in `anchor.json`), so L4 can rebuild each frozen
variant exactly, or keep them in the private evidence store: L4's call, with the lead.


## The forecast adjustment (advisory-sane L5): the forecast within the class

With `serve.anchor` and `serve.forecast_adjust: "on"`, the forecast for the school morning moves
each advisory and warning day's chance within its class (Addendum A item 3,
`pipeline/snowlight/predict/forecast_adjust.py`). The class level of the section above is the
start, `p0`; from the first pass whose file holds the day, each pass's newest forecast read (an
NDFD run at most 3 hours old, the district's 50% value over its deciding schools), and from the
day's class snapshot on (9 PM the evening before on the school's clock) the read at that
snapshot, adds transparent terms on the log-odds scale, each with a physical reason. Every read
counts its snow and ice from the snapshot. (Until Dec 21, 2026 only the snapshot's read did: "The
forecast from the day's first pass", below.) It is our own method; nothing in it reads a closure
share.

**The numbers in this section and the next** (usual snows, chances at an amount of snow, the
class averages and the grids) were measured in November 2026 at the levels then served, advisory
10% and warning 45%. The method has not changed. Since Dec 22, 2026 the start is 25% and 57% and
each usual snow is solved again at it ("The levels of Dec 22", below), so an alert day's chance
at the same snow is higher than these tables say.

- **Snow against the district's own climate** (both ways): `1.0 x ln((s + 0.5) / (u + 0.5))`,
  `s` the window's snow from the snapshot on (the periods ending 06, 12 and 18 UTC on the day, the
  period under way then only for its part after it: SF-R5-1 is fixed first, so snow
  already on the ground is never counted as coming), `u` the district's usual snow on days of
  the class (below). The same inches matter more where snow is rare: an inch over Atlanta's
  usual 0.65 in raises its advisory chance far more than an inch under Buffalo's usual 1.96 in
  lowers Buffalo's. Where a district's days of the class are often icy, its `u` counts the ice
  days and is over its usual snow alone `u_a` (`u` solved with its ice days as quiet ones), so
  the same inches count for a little less there: a documented limit (PHYS-R3-S1 (i), counted
  below). Round 4 anchored the term at `u_a` (never under 0 from `u_a` up); the lead withdrew
  the anchor on Nov 1, since its flat stretch from `u_a` to `u` let the ice and timing terms
  make more snow lower the chance (with 0.1 in of ice Memphis-Shelby's warning fell from 65% at
  1.5 in to 55% at 5 in; at 0.25 in of ice the chance fell with more snow in 9,522 districts'
  advisory days and 7,276 districts' warning days). `u_a` is the snow line's second bar only
  (below).
- **Timing** (both ways): snow from 10 PM the evening before to 9 AM on the school's clock is on
  the roads for the buses, with little time to plow; snow earlier in the evening is plowed by
  morning, and snow after 9 AM falls on a school day already under way. Each deciding school's
  own snow in those hours is counted first (each period's snow taken as even through it), and
  the district takes the 50% value of it by the same rule as `s` (`snow_commute`). The snow
  weighed by its hours is `W = (0.5 s + 0.5 commute) / even`, `even` the window's even weight
  (`0.5 + 0.5 x` the share of the window's hours inside 10 PM to 9 AM, taken at most 0.9, so
  snow at least 80% inside those hours never lowers the chance, in Alaska and Hawaii too), and
  the term is `ln((W + 0.5) / (s + 0.5))`, held within 0.4 either way, a band phased in from no
  snow to half an inch (0.4 x min(1, s / 0.5)). In every zone the overnight period raises it
  (Eastern 1 to 7 AM +0.15, Central midnight to 6 AM +0.13, Mountain 11 PM to 5 AM +0.10,
  Pacific 10 PM to 4 AM +0.09, for 4 inches over a usual 3) and snow ending by evening or
  falling after 9 AM lowers it. This is L5's timing, served until Nov 3, 2026; then the bus
  hour timing term served in its place (`timing_bus`: snow before 7 AM against snow after it,
  measured on past winters; "The bus hour timing term" below), and with it off the timing is
  this one exactly. Since Nov 4, 2026 (predict-next TIMING-AUTO) no timing serves:
  `timing_after_bus` is 1.0, so the timing part is 0 everywhere and no timing line shows; the
  bus term at its fit 0.95 is the live switch's on arm, served only once it is consistently
  better on live storm mornings ("The live switch" below).
- **Ice** (adds only): an inch of the window's ice counts as 25 inches of snow on top of the
  day's snow (a tenth of an inch as 2.5 inches): `ln((s F + 25 i + 0.5) / (s F + 0.5))`. A
  trace of ice adds a little to a dusting's term (Buffalo's advisory: 1% with no ice, 2% with
  0.01 in), never the jump to a raise that replacing the snow term made. With snow follow on
  ("Snow follow" below) the ice is 10 inches of snow an inch and the offset 1.0, in one measure.
- **Cold at the bus stop** (adds only, snow classes): 0.02 a degree that it feels below 15 F at
  7 AM, at most 0.3.
- **One log.** Snow, timing and ice together are `ln((W + 25 i + 0.5) / (u + 0.5))` (`W` held
  to the timing band), one usual `u` for every forecast (the anchor withdrawn, above). `s`
  and the commute snow are each a 50% value of a quantity that only grows with any school's
  snow in any period, `W` only grows with both, and the band's edges
  only rise with `s` (the settings are refused otherwise: (0.5 + 0.5) x 0.4 <= 1.0 x 0.5), so
  more snow in any period at any deciding school, more ice or more cold never lowers the
  chance. Round 2 took the timing factor from the periods' own 50% values while `s` was the 50%
  value of the schools' totals; where the deciding schools differed, the two did not match and
  adding snow could lower the chance (PHYS-R2-B1: New York advisory 28% to 27% when 1.9 in was
  added after 7 AM at one of two schools, Los Angeles warning 75% to 72%; through the reader now
  29% and 75%). Tests add snow to each period at one school and at every school of districts of
  2 to 7 deciding schools through the reader, in Eastern, Central, Mountain and Pacific time and
  both classes, and to each period of one-school districts on a grid: never lower. A probe of
  432,000 additions through the reader, each checked in both classes (six zones, Alaska and
  Hawaii too, 2 to 7 schools independent or sharing one timing pattern with 30% noise), found
  none lower the total or the published chance (round 2: 53,005 of 960,000 lowered the total).
  Through the path serving takes (`fa.adjusted` with the snow alone's `u_a` and
  `serve._order_cap`'s cap) on the deployed directory, every one of 18,227 districts' advisory
  and winter storm, lake effect, ice storm and blizzard warning days, snow 0 to 8 in even or
  late in the window, ice 0, 0.05, 0.1 and 0.25 in, and 10, -5 and -20 F beside 25 F (0 to 8
  in, even, with and without 0.1 in of ice): 0 falls with more snow, 0 with more ice, 0 with
  more cold (the round-4 anchor: 14,558 advisory and 17,973 warning steps fell at 0.25 in of
  ice). A test runs the same grid through the same path on
  the committed climate's icy districts (the 30 warning and 10 advisory districts whose `u` is
  most over `u_a`), the named ones and every 400th, and one through `forecast_file`; both fail
  on the round-4 code (6,331 falls).
  A timing line names the heaviest snow by the hour where that is on the term's side, else
  the period on its side with the most snow by the hour
  (`snow_hours`: "The forecast has snow 12 to 6 AM, just before the buses."). The periods' 50%
  values only name the hours, and only where they add up to at least half of `s`: where the
  deciding schools' snow falls at different hours no one period stands for them, and the
  timing's points are said with the snow line instead (the chance is the same; PHYS-R2-S3).
- **Bounds** on the terms together: advisory -0.7 to +2.0 (25% moves between about 14% and 71%);
  warning -0.4 to +1.5. A 9 PM read cannot see snow already down (SF-R5-1 counts only the snow
  still to come), so a forecast of no new snow lowers a warning day only a little and an
  advisory day to about half its level, no less (PHYS-R3-S2, the lead's ruling of Nov 1: round
  3's -1.5 took 82% of districts' 0.00 in advisory days under half their level and 6.6% to
  1%). Each pass's shift note gives the share of each class's district-days at its lower bound.
  `QUIET` (0.1 in, what a quiet day's code stands for) is assumed, a POSTLAND check: measuring
  it on live advisory nights is on the after-landing list.
- **Class order** (PHYS-R3-S1 (ii)): for the same forecast, an advisory day's chance is never
  over the same district's winter storm, lake effect, ice storm or blizzard warning day's: the
  advisory's terms are held under `logit(lowest warning chance) - logit(p0)` (the warning
  situations' chances unrounded, a blizzard warning's its class level), so the published
  advisory chance never passes the published warning chance. The warning class is solved first
  and the advisory's `u` is solved with the cap in, so the advisory class still averages its
  level. The cap only lowers, and is the lowest of chances that each only rise with snow, ice
  and cold, so the direction rules hold. On the deployed directory every warning level at its
  -0.4 bound is still over the advisory level (the least gap 0.56 log-odds; since Dec 22, 2026 in
  all but one district, "The levels of Dec 22"), so the cap never takes an advisory day under its
  level. Round 3 put an advisory day over the warning day in
  279 of 255,178 district-forecasts (0 to 8 in, with and without 0.1 in of ice; Arkansas mostly)
  and over a blizzard warning day in 36,429; now none: 0 of 2,150,786 for each warning
  situation through `serve._order_cap` (the grid of the One log above). Tests hold it over
  every committed-climate district and morning on the solve's chances, through
  `serve._order_cap` and `fa.adjusted` on the served grid, and through `forecast_file` (every
  class of the order on the same day and forecast).
  A blizzard warning day keeps its class level (PHYS-S8):
  its wind is the hazard as much as the new snow and wind is not a term, so a ground blizzard
  with little new snow is never lowered; and since the class's climate does not tell blizzard
  days apart, raising them without ever lowering them would put their days about 6 points over
  their level (52% for 46%). A cold day is not moved (the cold is the class itself), nor a
  tropical storm or hurricane warning day (its hazard is not the snow).
- **From the day's first pass on** (since Dec 21, 2026: "The forecast from the day's first
  pass", below): every school day the file holds is read, tomorrow from midnight Los Angeles
  time at the start of today, at the pass until its 9 PM snapshot and at the snapshot from then
  on. A Saturday evening pass still says nothing of Monday's forecast (Monday joins the file at
  midnight Los Angeles time on Sunday), and "overnight" always means the night before the day.
  (From Nov 1 to Dec 21, 2026 a day with an alert kept its class level until 9 PM, turn-on items
  8 and 10's first option. An earlier read was built and tested from Dec 15 to 19, 2026: "An
  earlier forecast read", below. From Dec 20 a day with no alert class followed the forecast from
  4 PM: "The no-alert read from 4 PM".)
- **No forecast** (the run did not list or read, none at most 3 hours old, an unknown code, a
  deciding school with no snow value in the run, such as one off the lower 48's grid, a day
  said open, a private school, which has no deciding schools of its own to read): no term,
  the chance is the class level and no forecast line shows, unless the last file holds the same
  district-day's lines at the same class level (below).

**The reader's limits** (B1). The adjustment reads through the outlook's bounded reader
(`outlook_live.settled_reader` over `forecast_reader`): 10 s per request (5 s to connect), 2
tries, the day listings once a pass (`Listings(again=False)`), and every request inside the
pass's 60 s (`ADJUST_SECONDS`, a `Budget` started each pass). Every lookup, connect, read, redirect
and wait ends by then (`nbm.bounded_client`, since Dec 25, 2026), so whatever the host does it holds
a pass 60 s at most: "A slow host never holds a pass", below, has the proof and the other readers.
A day is read at each zone's fixed 9 PM snapshot, so a run's
values are kept until the day they were read for has passed everywhere (`prune_days`), not
4 hours as the outlook keeps them: round 2 dropped them after 4 hours and re-read every zone's
run on every pass from about 1 to 4 AM local on, the passes that matter most (S-R2-2, on the
real feed for Oct 30: 21.7 to 27.6 s a pass, all 18,227 districts read). Now the first pass
after each zone's 9 PM reads its run (one to five runs a night: about 22 to 30 s of the 60 s
for all five together) and later passes of the same process read nothing new. (Since Dec 21, 2026
every pass before a day's snapshots reads the newest run too, one new run at most passes, 6 to 10 s,
and a run no later read can use is dropped, `prune_reads`: "The forecast from the day's first pass",
below.) The cache is per
process: the predict job is one `snowlight predict run --until +320m` process that restarts
every 320 minutes, so each restart's first pass reads every zone's snapshot run again (the same
22 to 30 s), at least two full reads a night; the cache is not kept across restarts. Zones are
read largest first by their deciding districts, so a pass whose time runs out part-way leaves
the fewest districts unread (T-R3-S1).

A run read that fails part-way (an element that does not read, a range read that fails twice,
the pass's 60 s running out mid-run) is a failed read, never a read (T-R3-B1): it gives no
district of its zones a forecast, is never kept, and leaves those zones unread (`error`) with
one warning line a cause naming the zones and their runs ("forecast: 2026-10-30
America/Chicago (run 03:47Z): not read, read again next pass: snow: read: the pass's 60 s of
forecast reads are up"). The same snapshot's lines then stand (below), with no previous
chance, and the next pass reads the run again with its own 60 s; the read memory for previous
chances counts only district-days read without error. Round 3 kept such a run as read (every
district code 13, no line), so on the real feed a 4 s budget swung all 18,227 adjusted
district-days to their class level with "Down from N%" until the day was over. The outlook
(S7-F) reads through the same function, so a partly read run is a skipped sample there, never
one recorded as unknown. A host that takes requests and never answers costs a pass at most its 60 s
(then the class levels with no previous chance), never the 14 minutes the history's reader (30 s
limits, 6 tries, listings again on every read) would take, so the chances never fall behind the
alerts.

**A failed read keeps the last lines** (PHYS-S7). A read that fails gives the last file's chance
and lines for that district-day where its class level and the alert or weather its base names are
the same (a lake effect snow warning's lines are never kept for a winter storm warning at the same
level: PHYS-R2-S4); never a swing to the class level and back. From the snapshot on every pass
reads the same run, so those are the same snapshot's lines once a pass since it read the day, and
before that the newest read's (since Dec 21, 2026; until then only a file made at or after the
snapshot held lines to keep). Where the class level or the situation changed (a new alert, the
live labels) or no file holds the lines, the class level.

**Calibration: each district's days still average its class level, over its 9 PM forecasts.** (An
earlier read has no such balance: "The forecast from the day's first pass", below.) `u` is solved
per district and class level (bisection on `ln(u + 0.5)` in 0 to 30 in) so that over the forecasts
the district had on its own days of the class, its adjusted chance averages `p0`. Those forecasts
are the forecast history's 9 PM codes (2018-19 to 2025-26) on the weather history's class days,
`data/predict/forecast-climate.json.gz` (codes and counts only, 236 KB, built by `snowlight
predict forecast-climate --codes <codes folder> --window whole|still_to_come --work <labels
folder>`; the same inputs give the same bytes). Each code stands for its bucket's middle (0.5-2
in 1.2; 2-4 3; 4-6 5; 6-9 7.5; 9 or more 11), a quiet day (and a cold or ice day, whose snow is
under half an inch or not known) for 0.1 in; each snow or ice day's 7 AM is cold as the
district's own quiet and cold mornings are, since the codes keep a morning's feel only on a
day with under half an inch of snow while the live cold term counts a cold snowy morning too
(PHYS-S1: the cold term is in the solve). The codes keep the window's total alone, so each
day's snow is taken as even through the window, with the timing term even snow has in its zone:
none where the window's even weight is under the 0.9 cap (Eastern, Central, Mountain), and
where the cap holds it the solve counts it (Pacific 1.0205 times the snow inside the log;
Alaska and Hawaii more), so those zones' days still average their level (PHYS-R2-S2: round 2
left it out, about +0.01 log-odds in Pacific time and +0.05 in Alaska on the class level). With
the bus hour timing term on (below), even snow has no timing term in any lower-48 zone, so
their factor is exactly 1 (Pacific's too), and Alaska's and Hawaii's are 1.0013 and 1.0055 (L5:
1.0570 and 1.0606); no district of the committed climate is in Alaska or Hawaii time. No timing
(`timing_after_bus` 1.0, served since TIMING-AUTO) makes every zone's factor exactly 1, Alaska's
and Hawaii's too. A
district with few days of a class takes 10 days' worth of its county's mix (its region's where
the county has under 30). A place with no region of its own in the climate (it holds no Alaska
or Hawaii rows) never borrows the nation's: its days keep their class level (S-R2-1; on the
deployed directory every district has a region). Each situation's level is solved on its own
(the situations of a class share one level today: PHYS-S4).

The file says how its codes counted the period under way at 9 PM (`window`): `whole`, as the
history was collected before SF-R5-1 was fixed. A `whole` climate's amounts are scaled to the
fixed window by the zone's share of the window still to come at 9 PM (each period's snow even
through its 6 hours, the window's even through its periods), averaged over five school days
from November to March (daylight time in November and March; in Hawaii and Alaska 9 PM falls
after the first period, so only the later periods count): Eastern 0.900, Central 0.844,
Mountain 0.789, Pacific 0.733, Alaska 0.944, Hawaii 0.917. A climate built from codes collected
the fixed way says `still_to_come` and is not scaled; a file that says neither is refused (the
class levels alone), so a rebuild can never be scaled twice (PHYS-S5, S2, S10).

The calibration is exact on those code values. How far the live days can sit off it (dry run of
the live head's directory, the published chances averaged over each district's days, the
solved `u` held): a live quiet day that reads 0.00 in instead of 0.1 takes the advisory class
average from 0.1156 to 0.1131 (1 district in 100 has its own days 11% or more under its level,
the median 1% under), one that reads 0.2 in to 0.1188 (1 in 100 10% or more over), 0.4 in to
0.1253; snow spread evenly through each bucket instead of at its middle, 0.1161 (1 in 100 2%
under or 3.5% over). Warning days: 0.4570 to 0.4593 for 0.0 to 0.2 in (round 4's anchor: advisory
0.1112 to 0.1216, warning 0.4552 to 0.4611, where a quiet day sat on the steep part of its
phase). How live quiet days read is a POSTLAND check (`QUIET`). Live snow is not even through the window, so a
day's timing term is not even snow's: over random shapes (each period's rate drawn at random,
1 to 6 in, January and March), its mean less the solve's even snow's is -0.008 to +0.002
log-odds in Eastern, Central and Mountain time, -0.007 to -0.026 in Pacific, -0.003 to -0.001
in Hawaii and +0.007 to -0.042 in Alaska (round 2 left the cap's part out: +0.005 to +0.015
in Pacific, about +0.05 in Alaska and Hawaii); under a point at a 45% level. Re-measured for
the bus hour timing term (each 6-hour period's snow drawn at random, 1 to 6 in, a period under
way for its part, January and March, a usual of 3 in, the registered class slopes, 2,000
shapes each): -0.000 to +0.001 log-odds in every lower-48 zone, -0.003 to +0.001 in Alaska and
0.000 in Hawaii; L5's at the same slopes is -0.005 to +0.000 in Eastern, Central and Mountain
time, +0.005 to -0.064 in Pacific, +0.020 to -0.094 in Alaska and -0.002 to -0.001 in Hawaii.
Each pass logs the class's mean shift
(`forecast adjustment: advisory N days, M moved, mean +0.0012`), so a drift shows at once.

Ice days set `u` too: ice only adds, so a district whose days of a class are often ice days
balances them with a higher usual snow, and its snow-only days are moved against that `u`: the
same inches count for less there (PHYS-R3-S1 (i), a documented limit since the lead's ruling of
Nov 1). Of the 1,443 warning districts with at least 5 days of their own and 30% or more of
them ice days, 2,068 snow-only warning cells (0, 1, 2, 3, 4, 6 and 8 in, no ice) over `u_a` are
lowered, in 1,389 of those districts; over all 18,227 districts 6,384 of the 67,659 cells over
`u_a` (in 5,412 districts), by at most 10 points. Memphis-Shelby's warning (`u` 3.55 in, 1.50
alone): 0 to 2 in 35% (its lower bound), 2.5 in 38%, 3 in 41%, 4 in 48%, 5 in 53%, 6 in 57%, 8 in
63%; with 0.1 in of ice 48% at 1.5 in, 62% at 5 in, never falling. Round 4's anchor lowered none
of those cells but broke the direction rule (above), and a total that keeps both is a
follow-up piece. The line between `u_a` and `u` says no comparison (below). A test pins the
limit's count on the committed climate at its test levels (5,394 cells), so any change to it
shows.

Three guards keep the average true:

- A district whose days of a class no `u` can balance keeps its class level on those days,
  which is calibrated: on the committed files none of the 18,227 (round 4's anchor left 296
  districts' advisory days and 165 districts' warning days without one).
- G6 is checked again on the adjusted chances as published (to the hundredth, with the floor),
  averaged over each district's days and mornings (a class's at its highest situation's): a
  district whose days would then come to more than 6 closures a winter (and more than at its
  class levels) is not adjusted at all. At the levels of Dec 22 that is 3 districts (none before).
- Then every G6 clause is asserted on those adjusted means in `build_model` (PHYS-R3-S3, the
  lead's ruling of Nov 1): the national advisory mean (at most 1.0) and p99 (3.0), the advisory
  and warning mean, and the most of any district. Where a clause fails, and the adjustment makes
  it worse than the class levels do, as few districts as it takes stay at their class levels
  (`serve._hold_back`): those whose closures a winter the adjustment raises the most go first,
  alike in the directory's order, and where only the p99 fails, those over it before any other.
  Every other district keeps the forecast. Until Dec 28, 2026 such a clause turned the adjustment
  off for every district. The pass warns: `predict: forecast adjustment plausibility: advisory
  mean 0.998 ...; 412 more held back at them for the national limits`. Should a clause fail even so
  (it cannot by its own rule: with every raised district held, none comes to more than the class
  levels do), every district stays at its class level and the line says `FAILS advisory_mean: the
  class levels serve, no adjustment`. Every pass logs the line. Tests cover all three.

**Room under the national limits** (Dec 28, 2026). The anchor lowers the class levels to a national
limit until they just pass. Whatever serves on top of them then came out a hair over it, and that
hair took the forecast from all 18,227 districts at once. So the national clauses are asked with
what serves on top already counted (`anchor.OnTop`, `serve._on_top`):

- *The forecast*: 0.002 a day (`forecast_adjust.ROUNDED`) on every advisory and warning day. A
  district's usual snow is solved to its class level exactly; only publishing in hundredths moves
  its average, by half a hundredth at most, and over the country the ups and downs nearly cancel.
  Tried at 56 pairs of levels, advisory 5% to 60% with warning 30% to 96%: at most +0.0007 an
  advisory day and +0.0010 a warning day, and +0.017 on the p99, where the room is about 0.03.
- *A state's own record* (Missouri's alert days): each class at the higher of its first days'
  chance and its share over all its days, where that is over the class level. It adds about 0.02
  closings a winter to the country's advisory and warning mean.
- *A state's own level* (`serve._levels_at_most`): each class it is switched on for, at the class
  levels before any room is made and before any cold start, where it is over them. Ohio's advisory
  days add about 0.04. Each
  district's own part needs no room of its own: it leaves every state's average where it was, to a
  tenth of a point, and the forecast's room holds many times what it adds.

With today's levels no clause is near its limit and the room changes no byte. Near a limit it costs
the class levels a little. Both taught together from there up to 45% and 95%, the advisory level
ends 0.6 of a point lower on average and 1.0 at most, the warning level 1.3 and 2.6. Warnings taught
alone, up to 95%, end 2 points lower on average (81% serves at 79%) and 4 at most. Levels
no pull can bring under a limit with the room (the registered starts themselves would have to be
over it) are asked without the states' own levels, then without the records, then without any, and
the guard above does the rest. The log's `anchor plausibility` line says `held with room for the
forecast and the states' records:` and the three figures the clauses were asked on, where a class
was lowered or a district took a national step.

**Where cold days start stays out of it** (Dec 29, 2026). The national clauses are about advisories
and warnings, and the way to a limit goes in coarse steps. So they are settled first as if every cold
day were at its class level (`Anchor.without_line`), and the rates with the cold starts take that
result over: the same classes lowered, the same districts stepped down (`Anchor.rates`, `settled`).
Only then the limit of 6 closings a winter reads the cold starts. Without this, the few districts
that limit holds lower left room for the others, and the steps to a national limit came out
elsewhere: with an advisory day taught 38% and a warning day 62%, nearly all of the 18,227 districts
got other advisory and warning days, by up to 11 points (16 at the worst level tried). Now 170 do,
each held at 6 a winter, by 1 to 4 points. At today's levels no national step is taken and this
changes no byte. A state's own level leans toward its districts' levels as they are there too
(`serve._own_levels`).

**What it does** (dry run of the live head's directory, no live label, the committed climate):

| | advisory | warning |
|---|---|---|
| usual snow `u`, median (p10 to p90) | 1.45 in (0.42 to 2.23) | 3.19 in (1.15 to 5.43) |
| usual snow alone (ice days as quiet), median (p10 to p90) | 1.16 in (0.27 to 1.83) | 2.78 in (0.90 to 5.28) |
| districts with no `u` (class level) | 0 (round 4: 296) | 0 (round 4: 165) |
| class average, class level then adjusted (published, over each district's days) | 0.1158, 0.1156 | 0.4586, 0.4581 |
| most any district's average moves | 0.0048 | 0.0047 |
| a 0.00 in day: mean, p5 to p95 | 0.065, 0.03 to 0.13 (round 3: 0.046, 0.01 to 0.13) | |
| a 0.00 in day under half its level, at 1%, at the lower bound | 0%, 0%, 87% (round 3: 82%, 6.6%, 47%) | |

G6 at the class levels: advisory mean 0.310 and p99 0.868, advisory and warning mean 0.971, most
5.51; with the adjustment (expected over each district's days and mornings): 0.310 and 0.876, 0.971,
most 5.54 (L5's; with the snow amount term on, below); no district over 6 either way. The check in
`build_model` passes every clause (0 districts held at their class levels for the most).

**Worked examples** (a forecast even through the window, 25 F at 7 AM; each district's served
level and usual snow):

| Forecast snow | 0 | 0.3 in | 1 in | 2 in | 4 in | 6 in | 10 in |
|---|---|---|---|---|---|---|---|
| Atlanta, advisory (level 16%, usual 0.65 in, 0.44 alone) | 9% | 12% | 20% | 29% | 43% | 49% | 49% |
| Buffalo, advisory (level 6%, usual 1.96 in, 1.73 alone) | 3% | 3% | 4% | 6% | 10% | 14% | 21% |
| Atlanta, warning (level 49%, usual 1.62 in, 0.93 alone) | 39% | 39% | 40% | 53% | 67% | 75% | 81% |
| Buffalo, warning (level 38%, usual 5.70 in) | 29% | 29% | 29% | 29% | 31% | 39% | 51% |

(Round 4, with the anchor: Atlanta advisory 9, 13, 19, 29, 42, 49, 49%; Buffalo advisory 3, 3,
4, 6, 10, 14, 21%; Atlanta warning 39, 39, 49, 49, 60, 69, 78%.) A dusting (0.3 in) takes
Atlanta's advisory to 12% and 6 inches nearly quadruples it, held at Atlanta's warning level
(49%) by the class order; Buffalo, where an advisory's inch or two is ordinary, moves from 3%
(its lower bound) to 14% over the same range. Atlanta's warning days are often icy, so its
warning `u` (1.62 in) is over its snow alone's 0.93 in and an inch of snow lowers its warning
day to 40% (the documented limit above; round 4's anchor held it at 49%). Three inches on an
Atlanta advisory day: 40% falling overnight into the commute, 37% spread evenly, 32% after 9
AM; 0.15 in of ice alone 41%; 2 inches at -10 F feels 36% (29% at 25 F). Memphis-Shelby's
warning (level 45%, `u` 3.55 in) from 0 to 8 in: 35, 35, 35, 35, 35, 38, 41, 48, 53, 57, 63% at
0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6 and 8 in.

**October 28** (the 9 PM PDT read of Oct 27, run 03:47Z, 0.00 in still to come at each): Methow
Valley SD went from 93% (the chain) to 7% (L3's class level) to 4% (round 3: 3%), at the
advisory's lower bound, its usual advisory snow 1.01 in (0.96 in alone); Yosemite-Wawona from
74% to 13% to 7%, at the bound too, usual 0.46 in (0.45 alone; Stehekin 7% to 4%, usual 0.78
in). Each says one line: "The 8:47 PM forecast has no new snow by 11 AM, less than usual here."

**The lines.** A moved day says its terms as lines on the class base, split by Shapley values in
whole points that add up to the chance (the base's points plus the lines' is the chance shown):

- `snow_total` with `against: "here"` ("The 8:47 PM forecast has 1 to 3 inches by 10 AM, more
  than usual here."), the range only where every deciding school's forecast is in it and on the
  line's side of the usual snow, "overnight" only of snow every deciding school gets overnight.
  "More" or "less than usual here" holds against both `u` and the usual snow alone `u_a`: a
  forecast between them is lowered (the documented limit above) but never called more or less
  snow than usual (`against: "none"`, the range alone); one under both says less, one over
  both more.
  Where the deciding schools' snow lies on both sides of the usual snow (one school gets 6
  inches, another none), `against: "none"`: the range alone, "The 8:47 PM forecast has 0 to 6
  inches by 10 AM.", never "less snow than usual here" of a district one of whose deciding
  schools gets 6 inches (SF-R4-1).
- `timing` (the heaviest snow by the hour, S6) or `snow_hours` (above).
- `ice`, said with the window's end: "The 8:47 PM forecast has freezing rain leaving 0.2 inches
  of ice by 1 PM." (by 12 PM Central), since the window's ice can fall after the buses.
- `wind_chill`.
- Since Nov 1, 2026 every forecast line says "The forecast has ...", never when its run was
  issued, neither its time nor its day (the owner's ruling, chart-on and its follow-up, below;
  turn-on item 11). The timing lines carry no run of their own and need none.

A term worth no whole point says nothing; a day no term moves by a point is the class level
with no line. The period under way at the snapshot counts for its part still to come at an even
rate through its 6 hours (NDFD gives no finer split): where snow fell early in that period, up
to its share already down is still counted (at most the period under way's part, about 4 of 6
hours in the East at 9 PM; PHYS-S6). The range a line states holds every deciding school's
amount as read, so it is as true as that reading.

**Previous chances.** A storm-class day's chance that moved only because the forecast arrived
(the last pass did not read the day) or because this pass's read failed
with no last lines to keep carries no previous chance: "Down from 10%" would
read as the storm weakening. Nor does one at its class level in the last file that this pass's
forecast moves, unless the pass that made that file is known to have read it: the loop keeps
the district-days its last pass read, by that file's time, so a failed read followed by one
that works is never said as "Up from 10%" (S-R2-3); after a restart it is not known, and no
previous chance is said. A day's first file has no last chance, so the forecast it opens with is
never said as a change. Between two files that both read it, the change
is the forecast's (a read that moved it under a point and one that moves it now too) and is
said ("Up from 25% at 9 PM").

**Cost.** Solving `u` (and the usual snow alone) per level with the cold mix adds about 4.7 s CPU
to a model build (9.8 and 9.3 s without, 13.9 and 14.6 s with, on this machine; the class
order's solve adds about 3 s more: 17.5 s under the heavy lock on Nov 1, round 4 17.4 s against
14.4 s side by side); a zone's first forecast read of a night takes about 10 s for one run
(1.3 s CPU) and 22 to 30 s for all five (30.2 s on Nov 1 for Oct 30's runs), later passes of
the same process read nothing new, and each job restart (every 320 minutes) reads them all
again; a file with every district under an advisory and a forecast on day one takes 4.2
s CPU instead of 2.1 s and 10.5 MB raw instead of 7.3 MB, inside the worst case
(`tests/predict/test_loop.py` holds every adjusted day to it).

**Registered.** The numbers are `live_score.forecast_adjustment` (S7 addendum i, 2026-11-01,
revised the same day before any row was scored: `ice_snow`, `timing_even_max`, the timing
phase-in; revision 2, no value changed: the school-by-school timing, the timing band, even
snow's timing in the solve and the snow alone in the words; revision 3: `bounds_advisory`
-0.7, the snow term anchored at the snow alone, the class order and G6 asserted on the
adjusted chances; `LIVE_SCORE_SHA256` f03c3d9a...; the anchor was withdrawn the same day by the
lead's ruling, with no registered value changed);
L4's frozen scorer scores the chance as served. Revised Nov 2, 2026 (predict-next SNOW-AMOUNT,
below): `snow_amount` (false), `snow_amount_high` (3.0) and `snow_amount_floor_ratio` (3.0)
added, no served value changed, `LIVE_SCORE_SHA256` e3903496.... Revised Nov 3, 2026
(predict-next SNOW-AMOUNT-2, below), for rows after it: `snow_amount` true,
`snow_amount_slope_advisory` (1.65) and `snow_amount_slope_warning` (3.0) added,
`LIVE_SCORE_SHA256` a228204e...: each class's slope is its own (not `snow_per_log`'s 1.0), the
total bends toward 3.0 over the upper bounds instead of stopping, and the snow alone's floor
holds (below); the description above is the term off. Revised Nov 3, 2026 (predict-next
BUS-TIMING, below), for rows after it: `timing_bus` true, `timing_after_bus` (0.95) and
`timing_bus_share_max` (0.8) added, `LIVE_SCORE_SHA256` 78861639...: the timing weighs snow
before the bus hour (7 AM) against snow after it in place of 10 PM to 9 AM. Revised Nov 4, 2026
(predict-next TIMING-AUTO, "The live switch" below), for rows after it: `timing_after_bus` 1.0 (no
timing) and `switch_bus_timing` added, `LIVE_SCORE_SHA256` ce2a224e...: the bus term's 0.95 is
the live switch's on arm, served only once it is consistently better on live storm mornings.
Revised Nov 10, 2026 (predict-next ONE-STORM, "The storm-class levels" above):
`live_update.ramp` ("capped_storms"), `ramp_storm_gap` (1) and each class's `ramp_<class>`
added, `LIVE_SCORE_SHA256` 7707b6ec...: the served level and delay share ramp from the start
by the class's rows, storms and market-days, no storm holds more than its registered share,
and `tau` stays registered until the ramp is full; no served value changed: no class row was
in use, so it is for every row there will be. Revised Dec 9, 2026 ("Snow follow", below), for rows
after it: `snow_follow` on and its `snow_follow_*` values added, `LIVE_SCORE_SHA256`
ab8fd013...: alert days take one precipitation measure and a no-alert day rises with its forecast.
Revised Dec 22, 2026 ("The levels of Dec 22", below), for rows after it: `prior.advisory` 0.25
for 0.10 and `prior.warning` 0.57 for 0.45, and `earlier_levels` added (the levels before, which
the no-alert days and the A that C reads keep), `LIVE_SCORE_SHA256` 69a690bf....
Turning it off (`serve.forecast_adjust: "off"`) serves the class levels alone, as L3 did, with
no previous chance on a day the forecast had moved.

**Other users of the window.** Since SF-R5-1 the forecast history's live codes count the period
under way for its part still to come. The outlook (S7-F, shadow) and piece 3's reason terms
(off) were fit on codes that counted it whole, so the outlook shadow's private scoring now
compares codes from a slightly shorter window (Pacific 9 PM: about 27% less of an even window)
and the reason terms would read them so too; both are on their turn-on lists to be refit on
codes of the fixed window before either serves (S3). The night chart (off) names its heaviest
hours from the hourly blend, which will rarely equal an NDFD period: a timing line beside it
makes the panel leave the sum out (it fails closed, never false); before the chart turns on,
the timing line must be aligned with the chart's heaviest hours or the check relaxed for the
adjustment's lines (S7, on the chart's turn-on list).

**After it lands** (for the integrator, POSTLAND): deploy the web before the first file with
the adjustment on and confirm the service worker updates (an old client leaves the sum out for
a day with an `against: "here"` or `"none"` line or a `snow_hours` line: never false); on the
first storm nights report the share of advisory and warning district-days with a forecast read,
the share at each class's lower bound (the shift note), the quiet-day window snow (to check
`QUIET`), how ice-heavy districts' snow warnings moved, any pass whose read failed part-way
(its warning line) and the read time of the first pass after each job restart,
the logged mean shift per class, the pass's forecast read time (p50 and most) and an
Oct-28-style spot check; watch CI for the full pytest, desktop and phone e2e and Lighthouse.

## The snow amount term (predict-next SNOW-AMOUNT and SNOW-AMOUNT-2: on)

The owner asked (Nov 2) that the forecast snow amount, against the place's normal, drive the
chance: under L5 a typical warning district stops at 79% from about 15 inches up, so 15 and 30
inches read the same. SNOW-AMOUNT built a term that keeps rising and landed it off, judged by a
rule that could not judge it (below). SNOW-AMOUNT-2 judged it again by a fair test, found it no
worse than L5, and switched it on (`live_score.forecast_adjustment.snow_amount: true`, with
each class's own slope), for rows after Nov 3, 2026.

**Why the first rule was unfair.** It scored the absolute log loss and Brier score of each
arm's chances on the archive's alert days. The archive's dates were picked because there was a
storm (the owner's ruling O6), so most districts on them closed: a model that says a high
chance everywhere scores well there whatever it knows about which districts close, and the
score mixes how high a date's chances run with how well they are spread across its districts.
The term's whole point is the spread (more snow than usual, a higher chance than a district
with less), so a level score could not judge it. The forecast history's codes also stop at "9
inches or more", so the archive cannot show what happens over 9 inches either way.

**The fair test.** A season is held out at a time: each class's slope is fit on the other
seasons only and the held-out season's dates are scored. The score is the conditional
log-likelihood of which districts closed on each date and class, given how many closed (the
conditional logit, exact by the recursion over the date's districts), per district-day. Given
the count, a date's level cancels: adding the same amount to every district's chance on a date
changes nothing (checked: L5 plus 3.0 log-odds everywhere scores exactly L5's), so only the
order and spread within a date count. A date and class where every district closed (or none)
says nothing and scores 0 for both arms. The arms:

- (a) L5 as served before: slope 1.0, the class bounds clipping, `u` and the snow alone's usual
  solved with the term off.
- (b) the term on as built (below), each class's slope fit on the training seasons by the same
  conditional likelihood on a grid of 0.05 from 0.8 to 3.0, `u` and the snow alone's usual
  re-solved with the term on at that slope, `H` 3.0 unless the training seasons prefer 4.0 by
  more than 2 log-likelihood units at its own best slope. The grid starts at 0.8, not 0.5:
  under 0.8 the timing band's lower edge would fall as the snow rises (`(m + c) timing_max <=
  a m`, which `AdjustSettings.of` enforces for every slope). It stops at 3.0: on the archive's
  dates where nearly every district closed a steeper slope keeps scoring a little better
  without bound (the within-date slope's bootstrap upper bounds run to 4 and 5), so past 3.0
  the fit says nothing the record supports. `H` 2.0 is not a choice: it must be over the
  advisory's upper bound, 2.0.

Rows: the archive's labeled district-days joined to the forecast history's 9 PM codes on
advisory and winter storm, lake effect and ice storm warning days, 2018-19 on (1,436
district-days on 24 dates; 609 advisory on 18, 827 warning on 11), each code's amounts as the
climate counts them, the snow even through the window (the history keeps the window's total
alone) and the cold of a cold code's morning. Each district's `u` is solved from the committed
climate at the class's typical level (advisory 0.1158, warning 0.4586), with no class order
cap; the climate counts every season, the held-out one's too, so the normal is not held out
(the same for both arms; a small part of each district's count). 90% bounds are a date-block
bootstrap of the difference (2,000 draws of the held-out dates):

| rows | district-days | dates | date-classes that say something | L5 | term on | on less L5 | 90% bounds |
|---|---|---|---|---|---|---|---|
| all | 1,436 | 24 | 15 | -0.1207 | -0.1194 | +0.0013 | -0.0011 to +0.0035 |
| advisory | 609 | 18 | 8 | -0.1528 | -0.1538 | -0.0010 | -0.0068 to +0.0035 |
| warning | 827 | 11 | 7 | -0.0970 | -0.0940 | +0.0030 | +0.0005 to +0.0080 |

(log-likelihood per district-day, higher is better; a model with no information, every
district alike, scores -0.1261.) Within-date concordance (pairs on the same date and class,
one closed and one not: the share where the closed one had the higher chance, ties half):

| rows | pairs | L5 | term on |
|---|---|---|---|
| all | 4,346 | 0.618 | 0.642 |
| advisory | 2,009 | 0.700 | 0.689 |
| warning | 2,337 | 0.547 | 0.602 |

The slopes fit with each season held out (2018-19, 2020-21 to 2025-26): advisory 2.80, 1.65,
1.65, 2.05, 1.50, 1.55, 1.65; warning 3.0 in every fold but 2022-23's 2.85. On every season
they are 1.65 (advisory) and 3.0 (warning), the registered `snow_amount_slope_advisory` and
`snow_amount_slope_warning`. The warning's slope sits at the top of its range in 6 of 7
folds: the record says only that it is steep. `H` 3.0 and 4.0 score the same on the training
seasons (to the third decimal over every season; 31 held-out days pass a class bound), so `H`
stays 3.0 (SA-R2-S3: the fold's choice of `H` is a tie, not a measurement).

**The decision.** The rule (the lead's, Nov 3): on if the overall difference is 0 or more and
its lower 90% bound is -0.005 or more per district-day, neither class is worse by more than
0.005, and every safety rule below holds. Overall +0.0013 (bounds -0.0011 to +0.0035);
advisory -0.0010, warning +0.0030: it passes, so the term is on.

The test's limits, from the review: it leaves out the class order cap serving applies, which
moves 27 advisory rows; with the cap the result is +0.0012 overall and -0.0012 advisory, so the
decision holds. It scores at the national class levels, not each district's own served level.
The gain is thin and comes mostly from one 2022-23 warning date: without it the overall
difference is +0.0003.

For information only, the old absolute score with each class's intercept fit on the training
seasons: log loss 0.4440 for L5 and 0.4506 for the term on. It cannot decide because the
archive's dates were picked for their storms: most districts on them closed, so the score
rewards whatever runs a date's chances high, and a model that said a high chance everywhere
would beat both arms on it.

**What the record cannot show.** The codes stop at 9 inches or more (bucket 5, 11 inches in
the climate), so no archive day shows the effect of 12, 18 or 30 inches: the bend over the
class bound toward `H` 3.0 is a choice, not a measurement. With the warning's slope of 3.0 a
typical warning day nears the asymptote by about 12 inches (94% from 12 to 30 inches as
published, still rising unrounded); a higher `H` would keep it rising further, and no record
here can say which is right.

**The term** (`forecast_adjust.saturated`, `floor_lift` and `AdjustSettings.for_class`, with
`snow_amount` on):

- Each class has its own slope `a` (`snow_amount_slope_<class>`) in place of `snow_per_log`
  for snow, timing and ice (one log), in the solve and serving alike; the timing band is held
  to `timing_max` either way at every slope.
- The total (snow, timing and ice as one log, with the cold) is never under the snow alone's
  floor `min(0, a ln((W + 0.5) / (b + 0.5)))`, `W` the snow weighed by its hours and `b` the
  usual snow alone (ice days as quiet), but never under `u / 3` and never over `u`
  (`snow_amount_floor_ratio` 3). So snow from what the snow alone makes usual up never lowers
  a day because the place's days of the class are often icy (PHYS-R3-S1 (i)); the floor and
  the total each only rise with snow, so the larger does too. The floor has no cold: the snow
  alone's usual is solved with the ice days' mornings as quiet ones. The anchor at `u / 3` or
  more keeps the solve determinate: anchored at a snow alone's usual near a quiet day's trace,
  a floor held every day of the class at its level or over whatever `u` was, so the solve ran
  to its 30-inch end. With the term on as registered, `u` is under 3 times its snow alone's
  usual for 92.5% of advisory and 97.7% of warning districts (every 4th of the committed
  climate, at the typical levels), so for them the anchor is the snow alone's usual; for the
  rest it is `u / 3`.
- Up to the class's upper bound (+2.0 advisory, +1.5 warning) the total is held as L5 holds it
  (at the class's slope); over it, it bends toward 3.0 instead of stopping, `high + (3.0 -
  high) tanh((T - high) / (3.0 - high))`: slope 1 at the bound, so it is continuous and keeps
  rising, never reaching 3.0. The lower bounds stay hard (-0.7, -0.4: a 9 PM read cannot see
  snow already down, PHYS-R3-S2).
- The solve and serving hold the total in one function (`saturated`, with the class order's
  cap as the most it may be), so each code's total in the solve is the served total for that
  forecast, and each district's days of each class still average its class level as served.
  Serving splits the held total back over the terms (`bounded`); where the class order's cap
  is under 0 and under the lowering terms' sum (or every term is 0), there is no raising term
  to scale, so the lowering terms (or the snow's) take the rest and the sum is still the
  solve's total (SA-R2-S4: no deployed cap is under 0, the least gap being 0.56 log-odds, but
  the guard holds the two equal whatever the levels).
- The chance never falls with more snow. It is level only where the floor holds a day at its
  class level (snow between the floor's anchor and `u`), at the class's lower bound, or near
  the asymptote at whole points.
- The words stay true with no new copy: a lift is the snow term's points, and a snow line
  compares the forecast with both `u` and `u_a`, so a day the floor holds up between them says
  the range alone, never more or less snow than usual. The frozen record keeps the lifted snow
  term in `raw` and the asymptote as `hi` (SA-R2-S5, out of scope here: the bend's start, the
  class's upper bound, is not recorded; it is the registered bound).

**Safety, with the term on as registered** (every district of the committed climate, 13,404, solved
as serving solves it at four mixes of class levels): every advisory, snow warning, lake effect and
ice storm usual is solved (none unsolved, none at the 30-inch end), G6 holds (no check failing; the
first predict run with the term on, 41618702328, logged advisory mean 0.311 p99 0.889, advisory and
warning mean 0.973, most 5.59, 0 districts at their class levels), and over 0 to 30 inches with ice
(0, 0.05, 0.25 in), timing (even, overnight, late) and cold (25 F, -20 F) no chance falls for every
7th district (0 falls). A residual plateau remains (SA-R2-S1): at advisory 30% and warning 85%
levels, 2 of 13,404 districts whose advisory days are almost all traces solve to any usual from 0.09
to 0.27 inches (their chance at 1 inch reads 56 to 67% across that range); at the typical levels and
at 5, 20 and 45% advisory levels none does.

Tests (`tests/predict/test_snow_amount.py`): the block is registered on with its slopes, and
off it is L5 exactly, with and without the class order's cap; a bad block is refused (an
asymptote not over every upper bound, a floor ratio under 1, a slope that is not a number, not
over 0 or too flat for the timing band); on, the chance never falls with more snow over a grid
of usuals (0.3 to 6 in), snow-alone usuals, ice (0 to 0.25 in), timing (even, overnight, late)
and cold, nor with more ice or cold; up to the bound it is L5's shape at the class's slope,
and 18, 24, 30 and 60 inches each read higher, under the asymptote; for every code and cold
morning, usual, snow-alone usual and cap (under 0 too), off and on, the served terms add up to
the solve's total, and over 3,000 random term sets and caps the split terms add up to the held
total with each term keeping its sign; an icy place's snow over its snow alone's usual never
lowers its day; random climates still average their level; every 15th committed-climate
district solves, none at the 30-inch end, and G6 holds; over 1 to 30 inches each solved
district's chance never falls, is level only where the floor holds it or at the lower bound,
and rises strictly from its usual up; through the served path the class order, the direction
and the floor and ceiling hold. `tests/predict/test_forecast_adjust.py` holds L5's own terms
(the term off).

**The owner's table** (a forecast even through the window, no ice, 25 F; each district's usual
and snow-alone usual solved as serving solves them (`serve._usual_snow`), with the term off for
before and on for after; every advisory cell through `serve._order_cap`, as serving holds it;
typical: the district with the median usual of the committed climate at the national levels,
advisory 11.58% and warning 45.86%, for each class, as picked when the term was measured; the bus
hour timing on or off gives every cell the same, since the snow is even):

| place, class | 1 in | 2 in | 4 in | 6 in | 9 in | 12 in | 18 in | 24 in | 30 in |
|---|---|---|---|---|---|---|---|---|---|
| typical warning district, warning (level 46%, usual 3.37 in), before | 36% | 36% | 50% | 59% | 68% | 73% | 79% | 79% | 79% |
| typical warning district, warning (level 46%, usual 3.05 in), after | 36% | 36% | 63% | 84% | 92% | 94% | 94% | 94% | 94% |
| typical advisory district, advisory (level 12%, usual 1.46 in), before | 9% | 14% | 23% | 30% | 39% | 45% | 46% | 46% | 46% |
| typical advisory district, advisory (level 12%, usual 1.80 in), after | 8% | 13% | 28% | 42% | 46% | 46% | 46% | 46% | 46% |
| low usual (Atlanta), warning (level 49%, usual 1.62 in), before | 40% | 53% | 67% | 75% | 81% | 81% | 81% | 81% | 81% |
| low usual (Atlanta), warning (level 49%, usual 2.39 in), after | 39% | 49% | 78% | 91% | 94% | 95% | 95% | 95% | 95% |
| low usual (Atlanta), advisory (level 16%, usual 0.65 in), before | 20% | 29% | 43% | 49% | 49% | 49% | 49% | 49% | 49% |
| low usual (Atlanta), advisory (level 16%, usual 0.87 in), after | 18% | 34% | 49% | 49% | 49% | 49% | 49% | 49% | 49% |
| high usual (Buffalo), warning (level 38%, usual 5.70 in), before | 29% | 29% | 31% | 39% | 48% | 55% | 65% | 71% | 73% |
| high usual (Buffalo), warning (level 38%, usual 6.39 in), after | 29% | 29% | 29% | 34% | 62% | 78% | 89% | 92% | 92% |
| high usual (Buffalo), advisory (level 6%, usual 1.96 in), before | 4% | 6% | 10% | 14% | 20% | 24% | 32% | 32% | 32% |
| high usual (Buffalo), advisory (level 6%, usual 2.21 in), after | 3% | 6% | 13% | 21% | 34% | 38% | 38% | 38% | 38% |

**The class order caps every advisory day.** `serve._order_cap` holds an advisory day at or under
the lowest chance any of the same district's winter warning situations has with the same
forecast, and a blizzard warning is never moved by the forecast, so it keeps the district's
warning level: an advisory day never serves over its district's warning level. Atlanta's
advisory stops at 49%, its warning level, from 6 inches before and from 4 inches after;
Buffalo's at 38% from 12 inches after; the typical advisory district's at 46% from 18 inches
before and from 9 inches after. Without the cap the term on would read Atlanta's advisory 57 to
79% from 4 inches and the typical advisory district's 57 to 72% from 9 inches: serving never
publishes those. Under the cap, the term still moves an advisory day from 1 to about 6 inches
(the typical district 30% at 6 inches before, 42% after).

With the term on, the snow amount moves a warning day much more: a typical warning district
reads 63% at 4 inches and 84% at 6 (L5 50 and 59%). Each usual is solved again so the class's
days still average its level: some rise (Buffalo's warning 5.70 to 6.39 inches, Atlanta's 1.62
to 2.39) and some fall (the typical warning district's 3.37 to 3.05), and amounts under a usual
that rose read a little lower (Buffalo's warning 34% at 6 inches, L5 39%; Atlanta's warning 49% at
2 inches, L5 53%). From about 12 inches a warning day nears the asymptote (above).

## Snow follow (Dec 9, 2026: the chance follows the forecast's snow and ice amounts)

**What changed.** The owner asked for the public chance to count how many inches the forecast
has. With `live_score.forecast_adjustment.snow_follow` on (the one switch, committed on), from a
day's 9 PM snapshot on (the evening before, on the school's clock) every winter day follows the
same forecast read. (Since Dec 21, 2026 every day follows each pass's newest read from its first
file on, and the 9 PM read from then on: "The forecast from the day's first pass", below.) Alert
days take its snow `s` and ice `i` still to come by the window's end
at half the deciding schools (`DistrictForecast.snow`, `.ice`), as L5 does; no-alert days take
its code (`DistrictForecast.code`), as the evaluation scored them. This is "C before tuning" of
the model fix round: today's chance (A) plus the snow-amount terms, nothing refit on this
winter's rows.

- **Alert days (advisory and warning classes)** take one precipitation measure in place of L5's
  (the bench's fix 1, B-1): the snow term is `a ln((1 + s + 10 i) / (1 + u))` on top of the class
  level, so less snow than the usual `u` lowers the day and more raises it. The switch serves
  `snow_follow_offset` 1.0 as `snow_offset` (0.5 off), `snow_follow_ice_snow` 10 as `ice_snow`
  (25 off: 0.1 in of ice counts as 1 in of snow), `snow_follow_timing_max` 0.2 as `timing_max`
  (0.4 off; no timing serves, so it only keeps the timing band's check with the wider offset)
  and the slopes `snow_follow_slope_advisory` 1.25 and `snow_follow_slope_warning` 3.0 (1.65 and
  3.0 off), picked walk-forward by the within-date likelihood on every archive winter. Each
  district's usual snow is solved again on this measure when the model is built, so its class
  days still average its class level. Everything else is today's: the bounds (advisory -0.7 to
  2.0, warning -0.4 to 1.5), the bend toward 3.0, the snow-alone floor, the advisory order cap
  and the national check. Cold, blizzard, tropical and private-school days take no term.
- **No-alert days** (`none`, `none_after`): where the read's code is a snow or ice code (1-8:
  half an inch of snow or more, or 0.01 in of ice or more, `forecast_adjust.NO_ALERT_CODES`),
  p = max(A, min(round(sigmoid(logit A + b x), 2), p_adv)) within the floor and ceiling, with
  x = ln(1 + (s_c + 10 i_c) k) (`forecast_adjust.no_alert_measure`): `s_c` and `i_c` the code's
  snow and ice as the climate takes them (`SNOW_CODE`, `ICE_CODE`: 1.2, 3, 5, 7.5 and 11 in for
  the snow buckets, 0.05, 0.15 and 0.3 in of ice with 0.1 in of snow for the ice codes) and `k`
  the zone's window scale (`Climate.scale`, the factor the alert-day climate terms use), the form
  `score_c.py` scored. A quiet code (0, under half an inch) or a cold code (9-12) does not move
  the day, whatever tenths the read has. `b` = `snow_follow_no_alert_slope` 2.64 (a weighted
  logistic fit of closings on the forecast history's 9 PM codes of every no-alert district-day
  since 2018), and p_adv the same district's chance as a winter advisory day (`advisory_after`
  after a day off) with the same read, at the levels it was scored at (since Dec 22, 2026 the
  model at the levels before that day, `ServeModel.earlier_model`: "The levels of Dec 22",
  below) (`serve._no_alert` asks `serve._adjusted`, which writes
  nothing for it, only where the uncapped ramp rises), so the classes keep their order: no
  alert, then advisory, then warning (`forecast_adjust.no_alert_chance`; since that day in all but
  about 10 districts on much snow, the same section). This order holds for
  A's chain only: the cap is A's advisory chance, and after a switch an active advisory day shows
  C, which can be below it, so the How page says "before the test step" for it and the panel no
  longer says it. The
  advisory-to-warning order holds under C too (its warning term and its weight on A's chance are
  both positive, with the same key and blend), and is said as it is. A raised day carries
  one line: on a snow code the snow coming as the deciding schools' range with no comparison
  (`snow_total`, `against: none`), on an ice code the ice; a raise with no line is not served.
  The 49% cap an earlier draft of this switch held is not served: the form evaluated below has
  none, and the advisory cap already bounds a no-alert day.
- **Missing or failed reads.** A district-day with no read this pass keeps the last file's raise
  from the same snapshot at the same chain chance (as alert days keep theirs), else today's
  chance: the chain's on a no-alert day, the class level on an alert day. Neither the arrival of
  the 9 PM raise nor its loss to a failed read is said as "Up from" or "Down from". Each pass's
  log notes them beside the forecast adjustment's note (`serve.follow_note`): "snow follow: N
  no-alert district-days from 9 PM, R raised by this pass's read, U with no read (K kept the last
  file's raise, the rest the chain's chance)". (Since Dec 21, 2026 a day opens with its read, a
  failed read keeps the last raise at any hour, and the note reads "N no-alert district-days":
  "The forecast from the day's first pass", below.)
- **Off** (`snow_follow: false`): every setting and every file is today's, byte for byte
  (tests/predict/test_snow_follow.py, and the replays below).
- **The words.** The panel's no-alert and day-after headlines say the forecast's snow or ice
  raised the chance (since stage 2, not that it never goes past an advisory day, which only A's
  chain keeps); an alert day's snow line already says "less snow than usual here, so the chance
  goes down". The How page says the chance follows how much snow and ice the forecast has, on
  alert days more raising it and less than usual lowering it, that 0.1 in of ice counts like 1 in
  of snow, that a no-alert day rises from half an inch of snow or any ice by the snow buckets'
  steps (from 0.10 in of ice, the ice in place of the snow) and, before the test step, never goes
  above an advisory day with the same forecast, that the 6-day and national checks are on
  alert-day chances, and that a forecast that pushes the country's chances too high is left out
  where it adds the most (`serve._hold_back`; before that rule it was out of every chance, and
  still is where nothing else helps). (A failing check fills the usual snow with NaN at full shape,
  so `cli._adjusting` stays true; `serve._no_alert` reads `adjust_check.failing` and serves the
  chain's chance, a kept raise included; the served model's check, though the raise's cap comes from
  the model at the levels before Dec 22. A district whose alert days are held at their class levels
  alone, by `district_max` or for a national limit, still takes its no-alert raise, capped at the
  chance that model gives its advisory day with the same read, which follows the forecast where it
  is not held there: 3 districts, "The levels of Dec 22".)

**The evidence** (C before tuning against A, the same rows each time; scratch harness, no live
label fitted anything; ECE the expected calibration error, a false alarm a row at 50% or more
that stayed open):

| Rows | Measure | A | Snow follow (C) |
|---|---|---|---|
| Past-winter board (78 days, school-days) | Brier | 0.098 | 0.082 |
| | ECE | 11.5% | 7.6% |
| | Closings caught | 73.8% | 88.6% |
| | False alarms | 2,296 | 2,192 |
| Rhode Island, fresh | Brier | 0.071 | 0.062 |
| | ECE | 9.8% | 9.3% |
| | False alarms at 50% | 3,126 | 2,540 |
| Missouri, fresh | Brier | 0.155 | 0.150 |
| | ECE | 18.0% | 14.9% |
| | AUC | 0.555 | 0.687 |
| Kentucky | Brier | 0.481 | 0.459 |
| Texas | Brier | 0.485 | 0.472 |
| | AUC (the one measure slightly worse) | 0.537 | 0.521 |
| Round 2 pooled, leave one state out | Brier | 0.097 | 0.084 |
| | ECE | 9.9% | 5.9% |
| Round 2 pooled, forward | Brier | 0.076 | 0.071 |
| | ECE | 6.6% | 5.3% |

The board's A is the chain's walk-forward chance, not the served one: on its alert rows it has
no forecast term, so the board measures A plus these terms against A alone, not B-1 against L5's
term. That narrower comparison was made on the archive's walk-forward winters (2020-21 to
2025-26, 3,163 labeled district-days, 1,476 on alert days) and B-1 did not win it: at the 9 PM
read Brier 0.19297 against L5's 0.18884 and 7 district-days at 50% or more that stayed open
against 6; at the evening issue Brier 0.19541 against 0.19593 with 2 each. The owner's ruling is
to serve the amounts on every day, so the switch serves B-1 with that result on record.

**Parity with the evaluation.** Five past issues (Nov 13 morning and evening, Nov 19, Dec 3 and
Dec 8 mornings; 164,043 cells) were replayed through the pass's own code with their recorded
9 PM reads. With the switch off, every file equals today's code's byte for byte. With it on,
every cell was checked against `score_c.py`'s own rule at the live values, recomputed from each
read's code rather than from the serving's inputs: each of the 621 alert-day cells is the chance
of the B-1 build the evaluation scored (today's code with offset 1.0, ice 10, timing_max 0.2 and
slopes 1.25 and 3.0), and each of the 163,422 no-alert cells is max(A, min(round(sigmoid(logit A
+ 2.64 x), 2), p_adv)) with x from the code's amounts times the zone's window scale on codes 1-8
and no raise otherwise, A the chain's chance and p_adv that build's advisory chance with the same
read. 0 cells differ; 798 no-alert cells are raised, the most to 13%, and no delay chance moves.
(A first draft fed the read's raw inches into the ramp, which raised 2,001 cells, 1,199 of them on
quiet codes the evaluation leaves alone; its replay had compared the serving with itself, so it
missed that.) On the 78-day board's 3,230 district-days the switch-on build, with the served
`forecast_adjust.no_alert_chance` given each row's code and scale, gives the same C as the
evaluation's formula on every row (0 differ; at the live values in place of the walk-forward ones
its school-day Brier is 0.0807).

**What comes next.** A second candidate, C (the trial), runs alongside this one this winter and
is served in its place only once its live record proves it better on every measure and every
check on the pass holds ("The trial beside the chance without it" and "The trial on the passes"
below, and docs/competitor.md).

**Known limits.** The no-alert ramp reads the code, as it was fit and scored, so a day's
amount inside its bucket does not move it (2.1 and 3.9 in read the same), and a day with 0.3 in
does not rise. The code is one per day, and 0.10 in of ice or more outranks every snow step
(`ndfd.PRIORITY`), so a no-alert day with 8 in of snow and 0.12 in of ice reads its ice step
(about 11% from 1%) and not its snow step (about 74%). The five replays had no no-alert day on an
ice code. No-alert closings that name no reason count as unknown in the labels, so the fit's
closings are those with a stated weather reason, and the raise is cautious.

## An earlier forecast read (Dec 15 to 19, 2026: built, held, not served)

**What was asked, and what is served.** Until 9 PM the evening before, every no-alert day reads
the 1% floor and every alert day its bare class level, however much snow the forecast has. The
owner asked that the chance use the forecast before 9 PM the evening before. On Dec 15 the lead
ruled that every pass use its newest forecast read for every day the file shows, and the
forecast lane built that: from 8 PM two evenings before on the school's clock, every pass's
newest run moved no-alert and alert days alike, and from the 9 PM snapshot the snapshot's run
held. Two reviews held the build on Dec 19 (below), and the lead's rulings of that day narrowed
it to no-alert days and set the test that decides it before any score ("The no-alert read before
9 PM", below). **No lead passed that test, so on Dec 19 nothing was served differently:** before
9 PM a no-alert day showed the floor and an alert day its class level, and from the 9 PM snapshot
on the snapshot's read moved both, exactly as before Dec 15. The build's code, its tests and its
words on the How page and the panel are gone. On Dec 20 the lead's rulings served the no-alert
read from 4 PM ("The no-alert read from 4 PM", below); alert days still waited for 9 PM. On Dec 21
the owner decided that every day follows the forecast from its first file on, and that is served
("The forecast from the day's first pass", below).

**When a day can be read.** A predictions file holds today and tomorrow in Los Angeles time
(`serve.forecast_zone`, `calendar.forecast_days`), so a school day is first in a file at
midnight Los Angeles time at the start of the day before: 2 AM Central, 3 AM Eastern, 28 to 31
hours before 7 AM on the school day in every deployed (contiguous) zone. The build's first read,
8 PM two evenings before (35 hours), could never serve, and neither could its panel line "We add
it at 8 PM <day>". Its claim that 8 PM two evenings before is the first whole hour every zone
can read was also wrong: in Eastern daylight time 8 PM is 00:00 UTC, when no run of the day is
listed yet (all 572 lead rows read at 00:00 UTC have no code, and 741 of the 3,432 at 35 hours).
Served then (to Dec 21, 2026), an alert day before its snapshot said "We add it at 9 PM <day>" on
the school's clock: it was in the file from midnight Los Angeles time the day before until then,
so the line was reachable and true.

**Why A1's gates still stand.** The Dec 8 evening read (A1, "The registry: one candidate, A1,
the evening read") failed T3 (the closed-or-delayed Brier), C4 (the 6+ inch bin moved away from
its observed rate) and C2-L (the walk-forward chain). The 9 PM term alone fails the same gates
against the class level on the board's morning rows:

| On the board's alert rows | Class level alone | The 9 PM read (served) |
|---|---|---|
| C4 bins 0.1-2 / 2-6 / 6+ in, morning issue (observed 0.010 / 0.139 / 0.605) | 0.129 / 0.243 / 0.275 | 0.086 / 0.189 / 0.234 (6+ in moves away) |
| T3 closed-or-delayed Brier, morning issue | 0.16676 | 0.18591 (worse) |
| C2-L against the walk-forward chain (archive) | | 0.19681 against 0.0658 (fails; the capture gap) |

So those gates test the alert-day snow term itself, not only its lead. They were set before any
score, though, and nothing written after them may stand in for them: the build's lead-time test
compared the earlier reads with the class level, and against the same day's 9 PM read the 35 h
read is worse on alert days (read minus 9 PM, Brier, 95% range 0.0065 to 0.0555). A1's gates
still stood for alert days, which is why an alert day was not moved before 9 PM until the owner's
decision of Dec 21, 2026, which does not say they pass. Every check on
the terms (the national and 6-day checks, `district_max`, the class bounds and the advisory
cap) is unchanged.

**The lead-time scores** (a scratch harness, aggregates only). Every archive label day since
2018-08 with a forecast at each lead: 1,736 no-alert district-days (130 closed, 71 dates) and
1,696 advisory and snow warning district-days (1,430 closed, 32 dates). The chance at each lead is
the served one from that lead's code: on alert days the calibration's own code-to-chance table
(the archive engine C2 scored), on no-alert days `forecast_adjust.no_alert_chance` under the
advisory cap. The codes at 8 AM, 1 PM, 7 PM, 9 PM and 1 AM are the forecast history's
(`ndfd-districts`, samples 0, 5, 11, 13 and 17); those at 8 PM two evenings before, 2 AM and 7 AM
were read for these days by the pass's own reader (`forecast_live.forecasts` at a fixed moment,
the runs listed for the night), which gives the history's code at 8 AM on every district-day it
was checked on (94 of 94). Lead is hours before 7 AM on the school day. These are raw scores;
the second review's capture-mapped, AUC and shuffled results follow the table.

| Read (lead) | No-alert Brier: read / 9 PM / floor | No-alert log loss: read / 9 PM / floor | Alert Brier: read / 9 PM / class level | Alert log loss: read / 9 PM / class level |
|---|---|---|---|---|
| 48 h | no run listed for the day yet: not readable | | | |
| 8 PM two evenings before (35 h; never served: not yet in the file) | 0.07172 / 0.06978 / 0.07349 | 0.3156 / 0.2884 / 0.3542 | 0.41300 / 0.38469 / 0.42797 | 1.1659 / 1.0771 / 1.2018 |
| 2 AM the day before (29 h) | 0.07185 | 0.3172 | 0.40689 | 1.1539 |
| 7 AM the day before (24 h; the same run as 8 AM on every row) | 0.07162 | 0.3206 | 0.38177 | 1.1067 |
| 1 PM the day before (18 h) | 0.07165 | 0.3213 | 0.37411 | 1.0911 |
| 7 PM the day before (12 h) | 0.06970 | 0.2869 | 0.38369 | 1.0758 |
| 9 PM, the snapshot (10 h) | 0.06978 | 0.2884 | 0.38469 | 1.0771 |
| 1 AM on the day (6 h; not served) | 0.07056 | 0.3013 | 0.43517 | 1.2002 |

- **Raw scores reward any rise on these rows.** Before 9 PM every read beats the floor and the
  class level in raw Brier and log loss, but these rows are storm-picked (alert days 84% closed,
  no-alert days 7.5% closed against a 1% floor), so raw scores favor whatever reads higher: the
  no-alert reads shuffled across rows, which carry no skill, also beat the floor (Brier 0.0730
  against 0.0735).
- **On C2's capture map** (class rows' odds times 26.4, as C2 scored them), advisory reads from 7
  AM to 1 PM the day before score worse than the class level (Brier 0.1804 against 0.1749, log
  loss 0.543 against 0.523), and so do all alert reads pooled there in Brier (0.1226 against
  0.1221). At 35 h the pooled alert Brier is 0.1206 against 0.1221 and 0.1159 at 9 PM.
- **AUC (ranking).** Advisory reads at 24 to 18 h rank worse than the class level (0.62 against
  0.67); pooled alert reads at 35 h 0.693 against 0.731, and warning reads at 35 h 0.505 against
  0.683. No-alert reads: 0.60 at 35 h, 0.59 at 29 h, 0.57 at 24 to 18 h, 0.71 at 9 PM.
- **By season.** The no-alert read is worse than the floor in log loss in at most 1 of 7 seasons
  (2018 and 2020 to 2025). Pooled alert reads are worse than the class level in 1 to 3 of 7, and
  warning reads at 35 and 29 h in 4 of 6 seasons with warning rows.
- **No shrink.** Held out by season (each season's weight picked on the others by log loss, `w`
  from 0 to 1 by 0.05, the read's term times `w` toward the floor or class level), every held-out
  season picks `w` = 1 at every lead before 9 PM on no-alert days, and on alert days every season
  but one at 35 hours (0.45), where the held-out shrunk Brier is worse than none (0.41834 against
  0.41300). Split by class the picks wander and every one scores worse held out than no shrink.
- **After 9 PM the snapshot holds**, for a physical reason, not a score: the window counts only
  snow still to come, so a run read after 9 PM leaves out the snow already on the ground by then,
  which the 9 PM read counts. (On raw scores the 1 AM read is worse than the 9 PM read; on the
  capture map it is better, alert 0.108 against 0.116 and advisory 0.144 against 0.164, with a
  higher AUC, 0.789 against 0.761. Neither is why it holds.)
- **Limits.** The alert rows are the archive's storm-picked mornings, so their scores compare
  reads with each other, not with the live closing rate. The archive engine reads the code, not
  the inches, as C2 did.

**What the build would have served** (the build's own replay, a scratch harness through
`serve.forecast_file`, aggregates only). Two published passes under the 9 PM rule and under the
build, with the inputs the files served and NDFD read from AWS by the pass's own reader at the
pass's minute; the 9 PM arm equals the published Dec 15 file in all 36,454 cells, and Sunday's in
17,984 of 18,227 (the rest are Missouri's alert days, served on its record since). Sunday Dec 13,
10:07 AM CST, for Monday: 363 of 17,563 no-alert districts above 1% and 289 of 664 alert
districts off their level. Tuesday Dec 15, 8:13 AM CST, for Wednesday: 896 of 18,022 no-alert
districts above 1% and 162 of 205 alert districts moved; Tuesday itself unchanged (9 PM held).
Every no-alert district with a calm read or no read stayed at 1%. None of this is served:

| State | Mon Dec 14 (Sun 10:07 AM): no-alert above 1%, median / most | Alert moved, median shift | Wed Dec 16 (Tue 8:13 AM): no-alert above 1%, median / most | Alert moved, median shift |
|---|---|---|---|---|
| Arkansas | 2 of 243, 6% / 6% | 39 of 47, +7 | | |
| Colorado | 4 of 186, 4% / 5% | | 10 of 186, 5% / 6% | |
| Idaho | 36 of 154, 6% / 10% | 32 of 36, -4 | | |
| Illinois | 37 of 727, 6% / 6% | 102 of 193, -2 | | |
| Indiana | 8 of 435, 6% / 7% | | 4 of 435, 7% / 7% | |
| Kansas | 8 of 290, 6% / 6% | | | |
| Kentucky | | | 39 of 175, 7% / 7% | |
| Maryland | | | | 1 of 1, +5 |
| Michigan | 2 of 881, 5% / 5% | | 18 of 837, 5% / 11% | 38 of 44, -3 |
| Missouri | 36 of 323, 6% / 14% | 5 of 243, +1 | | |
| Montana | 49 of 324, 5% / 28% | 56 of 70, -2 | 28 of 363, 5% / 9% | 31 of 31, -3 |
| Nebraska | | | 4 of 273, 5% / 5% | |
| New York | | | 305 of 1,108, 3% / 5% | |
| Ohio | | | 228 of 880, 7% / 16% | 91 of 127, +2 |
| Oklahoma | 49 of 505, 6% / 22% | 20 of 38, +3 | | |
| Oregon | 3 of 202, 6% / 6% | 3 of 4, -1 | | |
| Pennsylvania | | | 207 of 753, 4% / 6% | |
| South Dakota | 1 of 151, 4% / 4% | | 11 of 151, 5% / 6% | |
| Tennessee | | | 1 of 149, 7% / 7% | |
| Utah | 121 of 155, 6% / 12% | | | |
| Virginia | | | 1 of 147, 7% / 7% | |
| Washington | | 31 of 31, -4 | | |
| West Virginia | | | 25 of 60, 7% / 7% | 1 of 2, +6 |
| Wyoming | 5 of 61, 5% / 6% | | 8 of 61, 5% / 6% | |
| Districts with no state on file | 2 of 172, 5% / 6% | 1 of 2, -4 | 7 of 174, 6% / 6% | |

An alert day's shift is in points from its level (less snow than usual lowers it).

**What was served then** (Dec 19, 2026). The same two passes replayed (the same harness, NDFD
read afresh) on origin as pushed (8687379) and on the docs-only change these results came with
give the same chance, why and read in every cell: 0 of 36,454 cells differ on Dec 15 and 0 of
18,227 on Dec 13. For Monday, 0 of 17,563 no-alert districts rise above 1% and 0 of 664 alert
districts move (the build: 363 and 289); for Wednesday, 0 of 18,022 and 0 of 205 (the build: 896
and 162). The origin arm equals the published Dec 15 file in all 36,454 cells. The harness gives
each arm only the day-after districts the published file shows (its state record bases), so it
says nothing of the day-after change itself; that change's own replay is in "The day after a
winter closing in every state".

**Proof.** The 15 tests the build failed (`tests/predict/test_drill.py` 5,
`test_trial_pass.py` 8 and `test_why_steps.py` 2) pass unchanged: the drill's risk rows B1 (a
no-alert day with snow forecast shows 1% at 4 PM the day before), C3 (an alert day keeps its class
level at 8 PM and takes the forecast at 9:30 PM) and B2 (Missouri's record for the day after, 32%
for Wednesday at 4 PM Tuesday), the stage-1 bytes the trial passes and the storm story publish,
and the forecast step's `fc` 0 before 9 PM. Every test the build changed or added is as it was
before it. They guard the 9 PM rule: of the 261 tests in those three files and in
`test_forecast_adjust.py`, `test_snow_follow.py` and `test_frozen.py`, 26 fail on the build's
code, and 12 on the code built for the Dec 19 rulings and not served (a no-alert day read from
midnight Los Angeles time, an alert day at 9 PM), among them the drill's B1 row and its stage-1
story bytes, the reader's zones before the snapshot and the snow follow's 9 PM arrival.

## The no-alert read before 9 PM: the test set before any score (Dec 19, 2026)

Two reviews held the Dec 15 change above. The lead's rulings: before the 9 PM snapshot the
newest read moves only no-alert days. An alert-class day keeps its class level until 9 PM, as
before Dec 15, because A1's pre-registered gates (T3, C4 and C2-L, "The registry: one candidate,
A1, the evening read") failed for alert rows and nothing here may stand in for them. A day's
first read is when the forecast file first holds it: midnight Los Angeles time at the start of
the day before (`serve.forecast_zone`, `calendar.forecast_days`). The test below decides from
which lead the no-alert read serves. It was written and committed before any of its numbers was
computed; the results follow it, and nothing in it is changed after them.

**Rows.** The lead-time harness's archive rows ("The lead-time scores" above): every archive
label since 2018-08 with no alert class (weather 0) that has the forecast history's codes and the
pass reader's 29 h and 24 h reads, as that harness joined them: 1,736 no-alert district-days, 130
closed, on 71 dates, in the seasons 2018 and 2020 to 2025.

**Leads.** Every whole hour from the first read to 8 PM the evening before. Lead L is the read
at 7 AM on the school day less L hours, on the row's own clock. The first read is latest on the
clock in the Pacific zone (midnight, 31 h); every deployed zone is contiguous, so the leads are
31 h to 11 h (8 PM). Every row is read at every lead, so each lead scores the same rows. The
9 PM read (10 h, the snapshot) is scored beside them, not tested: it serves now.

**Codes.** Leads 23 h to 11 h are the forecast history's samples 0 to 12 (`code_filled`: the
history's reader at that hour, the newest run at most 3 hours old). Leads 31 h to 24 h are read
by the pass's own reader at a fixed moment over the runs listed for the night, as lead2 read its
29 h and 24 h codes: those two are reused, and 31, 30, 28, 27, 26 and 25 h are read by this
branch's reader. Before the snapshot that reader takes, where the newest run gives a district no
code (13), the newest earlier run at most 3 hours old that gives one, and else no read. On the
history's leads the same rule is applied from the history's own samples: a code 13 takes the code
of the latest earlier sample of the night whose run is at most 3 hours old at the hour asked. A
row with no code at a lead reads the floor, as a pass with no read serves it.

**The read's chance.** `forecast_adjust.no_alert_chance` on the row's chance with no read (the
chain's chance, `level`: 1% on nearly every row), its code and its zone's window scale, capped at
the district's advisory class level (before 9 PM an advisory day keeps its class level, so that
is the advisory chance with the same read), rounded and floored as served. The floor is the
chance with no read.

**The test, at each lead.** A lead passes when all four hold:

1. **Brier** on C2's capture-mapped scale: the read's is below the floor's. C2's map
   (`aeng.capture_mapped`) multiplies the odds of class rows by 26.4 and leaves no-alert rows as
   they are (C2 measured the capture gap on class rows only), so on these rows it is the plain
   Brier.
2. **Log loss** on the same scale: the read's is below the floor's.
3. **AUC above 0.5.** The read's AUC (ties count half), with a 95% interval from 2,000 bootstrap
   draws of season-day clusters (every row of one school date drawn together, dates drawn with
   replacement; seed 20261219): its lower end is above 0.5.
4. **AUC above a shuffled read.** The same lower end is above the shuffled-read baseline: the
   97.5th percentile of the AUC of the lead's reads shuffled across its rows (2,000 shuffles, seed
   20261219), a read with the same chances and no skill.

**Per season.** For every lead, each season's rows, closed rows, Brier and log loss of the read
and the floor, and AUC, as a report (not a gate).

**The decision.** The no-alert read serves from the earliest lead from which every later lead
passes: the longest lead L* such that every lead from L* down to 11 h passes. Before 7 AM less L*
hours on the school's clock (and before the file holds the day) a no-alert day shows the floor.
If 11 h fails, no lead passes: the change then does nothing before 9 PM, the code stops there
(no-alert days wait for 9 PM as before Dec 15), and these docs say so plainly.

**Reported beside it, not gates.** The 9 PM read on the same measures; the variant that maps
every row's odds by 26.4 (as the second review did); each lead's Brier and AUC against the 9 PM
read's.

### The alert-day floor before 9 PM (tried once)

Under the ruling, before 9 PM a no-alert district with snow forecast can read above a nearby
advisory district: the advisory day keeps its class level, and the no-alert day rises toward
its own district's advisory level. The rule tried once: **before 9 PM an alert-class day reads no
lower than the no-alert read for the same forecast**: its chance is the higher of its class level
and the no-alert ramp (`forecast_adjust.no_alert_chance` at the district's no-alert chance with
the day's read, without the advisory cap), its delay chance at most 1 less that chance.

**Rows and read.** A1's own board rows: the Competitor board's frame of Oct 28 to Dec 4 (both
issues, the board's school-day weights and NBM snow), as A1's screen scored them. The rule moves
only alert rows before 9 PM: the evening file's alert rows whose zone had not reached its 9 PM
snapshot at the file's minute. Their read is the newest run at the file's minute, by this
branch's reader (the runs listed for the night); every other row keeps the chance the board
served, which on those rows is the class level.

**Gates, as A1's screen ran them** (`modelfix/harness/py/screen.py`: `c1_pass` and `c4_test`),
against the class level the evening file served:

- **T3**: the closed-or-delayed Brier is no worse, on the every-closing and the winter board.
- **C4**: on the board's alert rows, binned by NBM forecast snow 0.1-2 / 2-6 / 6+ in, the
  candidate's bin means rise, and every bin moves closer to its observed rate than the served
  chance, by at least 0.005.

It ships only if both pass. If either fails it is left out, and the How page and these docs say
that before 9 PM a no-alert district can read above an advisory district nearby, and why.

### The results (computed Dec 19, 2026, after the test above was committed)

The test above was first committed at 21:36:16 UTC on Dec 19, 2026 (the local reflog time of
that commit), and the first of its numbers was computed at 21:51 UTC; in this history the
commit that adds the test alone keeps that time as its author date, and its text is as it was
committed, byte for byte.

**No lead passes, so nothing changes before 9 PM** (Dec 19; for the rulings of Dec 20, see "The
no-alert read from 4 PM", below). The 1,736 no-alert district-days (130 closed, 71 dates), each
read at every lead on its own clock (the history's code 13 at a sample: none from 8 AM to 8 PM,
7 at 9 PM and none of them recoverable from an earlier sample; the reads at 31, 30 and 28 hours
found no listed run with a code on 15, 8 and 26 rows, which read the floor):

| Lead (clock the day before) | Brier: read / floor | Log loss: read / floor | AUC (95% season-day interval) | Shuffled 97.5th | Passes |
|---|---|---|---|---|---|
| 31 h (midnight) | 0.07152 / 0.07349 | 0.3184 / 0.3542 | 0.577 (0.447 to 0.718) | 0.536 | no: 3, 4 |
| 30 h (1 AM) | 0.07153 / 0.07349 | 0.3185 / 0.3542 | 0.576 (0.445 to 0.718) | 0.537 | no: 3, 4 |
| 29 h (2 AM) | 0.07135 / 0.07349 | 0.3148 / 0.3542 | 0.588 (0.460 to 0.732) | 0.537 | no: 3, 4 |
| 28 h (3 AM) | 0.07135 / 0.07349 | 0.3148 / 0.3542 | 0.589 (0.461 to 0.732) | 0.537 | no: 3, 4 |
| 27 h (4 AM) | 0.07122 / 0.07349 | 0.3122 / 0.3542 | 0.601 (0.479 to 0.750) | 0.535 | no: 3, 4 |
| 26 h (5 AM) | 0.07109 / 0.07349 | 0.3116 / 0.3542 | 0.599 (0.471 to 0.750) | 0.536 | no: 3, 4 |
| 25 h (6 AM) | 0.07163 / 0.07349 | 0.3219 / 0.3542 | 0.562 (0.442 to 0.699) | 0.536 | no: 3, 4 |
| 24 h (7 AM) | 0.07153 / 0.07349 | 0.3205 / 0.3542 | 0.574 (0.452 to 0.707) | 0.535 | no: 3, 4 |
| 23 h (8 AM) | 0.07153 / 0.07349 | 0.3205 / 0.3542 | 0.574 (0.452 to 0.707) | 0.535 | no: 3, 4 |
| 22 h (9 AM) | 0.07153 / 0.07349 | 0.3205 / 0.3542 | 0.574 (0.452 to 0.707) | 0.535 | no: 3, 4 |
| 21 h (10 AM) | 0.07153 / 0.07349 | 0.3205 / 0.3542 | 0.574 (0.452 to 0.707) | 0.535 | no: 3, 4 |
| 20 h (11 AM) | 0.07158 / 0.07349 | 0.3215 / 0.3542 | 0.570 (0.448 to 0.699) | 0.535 | no: 3, 4 |
| 19 h (noon) | 0.07157 / 0.07349 | 0.3213 / 0.3542 | 0.572 (0.449 to 0.701) | 0.534 | no: 3, 4 |
| 18 h (1 PM) | 0.07157 / 0.07349 | 0.3213 / 0.3542 | 0.572 (0.450 to 0.702) | 0.534 | no: 3, 4 |
| 17 h (2 PM) | 0.07145 / 0.07349 | 0.3192 / 0.3542 | 0.581 (0.463 to 0.711) | 0.534 | no: 3, 4 |
| 16 h (3 PM) | 0.07107 / 0.07349 | 0.3129 / 0.3542 | 0.608 (0.472 to 0.738) | 0.534 | no: 3, 4 |
| 15 h (4 PM) | 0.06955 / 0.07349 | 0.2850 / 0.3542 | 0.728 (0.528 to 0.898) | 0.531 | no: 4 |
| 14 h (5 PM) | 0.06960 / 0.07349 | 0.2858 / 0.3542 | 0.719 (0.521 to 0.885) | 0.532 | no: 4 |
| 13 h (6 PM) | 0.06960 / 0.07349 | 0.2858 / 0.3542 | 0.719 (0.521 to 0.885) | 0.532 | no: 4 |
| 12 h (7 PM) | 0.06960 / 0.07349 | 0.2858 / 0.3542 | 0.718 (0.521 to 0.885) | 0.533 | no: 4 |
| 11 h (8 PM) | 0.06966 / 0.07349 | 0.2867 / 0.3542 | 0.712 (0.511 to 0.883) | 0.535 | no: 4 |
| 10 h (9 PM, the snapshot: beside, not tested) | 0.06978 / 0.07349 | 0.2884 / 0.3542 | 0.710 (0.512 to 0.879) | 0.535 |  |

Passes: the numbers of the conditions above that a lead fails (1 and 2 the Brier and log loss
against the floor, 3 the AUC above 0.5, 4 the AUC above the shuffled read).

A correction to the test's "Leads" paragraph, which stays as committed: midnight Pacific is the
earliest local hour any zone first holds the day, so it is the longest lead (31 h), not the
latest. A row in another zone first holds its day at 1 to 3 AM on its own clock (30 to 28 h), so
the 31 to 29 h reads score rows of those zones at moments they could not have been served. It
changes no verdict: no lead passed.

- **Conditions 1 and 2** (Brier and log loss below the floor's; on these rows C2's map is the
  plain scale) hold at every lead from 31 h to 11 h.
- **Condition 3** (the AUC interval above 0.5) holds only from 4 PM (15 h) to 8 PM (11 h).
- **Condition 4 fails at every lead**, the 9 PM read included (its interval's lower end 0.512
  against the shuffled read's 0.535): the 130 closings fall on few dates, so drawing whole dates
  leaves the interval wide, while a shuffled read's AUC stays near 0.5. An independent check
  (whole dates repeated, the plain AUC, 500 draws of another seed) gives at 8 PM a lower end of
  0.509 against a shuffled 0.531, and at 9 PM 0.511 against 0.532: the same verdict.
- 8 PM (11 h) fails, so no lead has every later lead passing. **The change does nothing before 9
  PM**: a no-alert day keeps the floor and an alert day its class level until the 9 PM snapshot,
  as before Dec 15, and the code stops there. The code built for the rulings (a no-alert day read
  from when the file first holds it, a read only from a listed run with a code for the district)
  is not served. The owner's request is not met by this change. (That was Dec 19. On Dec 20, with
  these results seen, the lead dropped condition 4 and served the read from 4 PM, where
  conditions 1 to 3 hold at every later lead: "The no-alert read from 4 PM", below.)

**By season** (the read's AUC on each season's no-alert rows; "LL worse" where its log loss is
worse than the floor's; no AUC where a season's rows have no closing):

| Lead | 2018-19 | 2020-21 | 2021-22 | 2022-23 | 2023-24 | 2024-25 | 2025-26 |
|---|---|---|---|---|---|---|---|
| Rows (closed) | 97 (41) | 90 (13) | 168 (23) | 660 (16) | 142 (35) | 330 (2) | 249 (0) |
| 31 h | 0.57 | 0.86 | 0.48 | 0.40 (LL worse) | 0.56 | 0.89 | n/a |
| 30 h | 0.57 | 0.86 | 0.47 | 0.40 (LL worse) | 0.56 | 0.89 | n/a |
| 29 h | 0.60 | 0.86 | 0.47 | 0.40 (LL worse) | 0.56 | 0.89 | n/a |
| 28 h | 0.62 | 0.86 | 0.47 | 0.40 (LL worse) | 0.56 | 0.89 | n/a |
| 27 h | 0.62 | 0.86 | 0.49 | 0.39 (LL worse) | 0.56 | 0.93 | n/a |
| 26 h | 0.62 | 0.87 | 0.49 | 0.38 (LL worse) | 0.56 | 0.93 | n/a |
| 25 h | 0.52 | 0.87 | 0.49 | 0.38 (LL worse) | 0.56 | 0.93 | n/a |
| 24 h | 0.52 | 0.87 | 0.49 | 0.41 (LL worse) | 0.56 | 0.93 | n/a |
| 23 h | 0.52 | 0.87 | 0.49 | 0.41 (LL worse) | 0.56 | 0.93 | n/a |
| 22 h | 0.52 | 0.87 | 0.49 | 0.41 (LL worse) | 0.56 | 0.93 | n/a |
| 21 h | 0.52 | 0.87 | 0.49 | 0.41 (LL worse) | 0.56 | 0.93 | n/a |
| 20 h | 0.51 | 0.87 | 0.49 | 0.41 (LL worse) | 0.56 | 0.93 | n/a |
| 19 h | 0.51 | 0.87 | 0.49 | 0.41 (LL worse) | 0.56 | 0.93 | n/a |
| 18 h | 0.51 | 0.87 | 0.49 | 0.41 (LL worse) | 0.56 | 0.93 | n/a |
| 17 h | 0.52 | 0.87 | 0.49 | 0.42 (LL worse) | 0.56 | 0.93 | n/a |
| 16 h | 0.52 | 0.87 | 0.49 | 0.42 (LL worse) | 0.66 | 0.97 | n/a |
| 15 h | 0.61 | 0.86 | 0.49 | 0.48 (LL worse) | 0.99 | 0.97 | n/a |
| 14 h | 0.60 | 0.86 | 0.50 | 0.46 (LL worse) | 0.99 | 0.97 | n/a |
| 13 h | 0.60 | 0.86 | 0.50 | 0.46 (LL worse) | 0.99 | 0.97 | n/a |
| 12 h | 0.60 | 0.86 | 0.50 | 0.46 (LL worse) | 0.99 | 0.97 | n/a |
| 11 h | 0.60 | 0.86 | 0.50 | 0.44 (LL worse) | 0.99 | 0.97 | n/a |
| 10 h | 0.60 | 0.87 | 0.52 | 0.44 (LL worse) | 0.91 | 0.97 | n/a |

**Beside the test (not gates).** Mapping every row's odds by 26.4, as the second review did, the
read is worse than the floor at every lead, 9 PM included (Brier 0.1015 at 9 PM, 0.1057 at 8 PM,
0.1275 at 8 AM, against 0.0877): the reason C2 maps class rows only. Against the 9 PM read, the
reads from 4 PM to 8 PM are a little better in Brier (by 0.0001 to 0.0002) and rank a little
higher (AUC 0.002 to 0.018 more; 0.00246 at 8 PM); every read from 3 PM back to midnight is
worse (Brier 0.0013 to 0.0019 more, AUC 0.10 to 0.15 less). The one season whose read scores
worse than the floor in log loss at every lead (2022-23) is worse at 9 PM too.

**The alert-day floor (tried once): left out.** On A1's board rows the rule moves 30
evening rows (105 school-days), all in the Mountain and Pacific zones, whose evening file
came before their 9 PM snapshot; the read is the newest run at the file's minute. T3 passes: the
closed-or-delayed Brier falls from 0.18700 to 0.18543 on the every-closing board and from 0.03098
to 0.02910 on the winter board. **C4 fails**: the alert rows' bins by NBM forecast snow go from
0.104 / 0.229 / 0.237 to 0.106 / 0.238 / 0.306 against observed 0.008 / 0.164 / 0.547, so the
0.1-2 and 2-6 inch bins move away from their observed rates (by 0.0014 and 0.0092) while the 6+
inch bin moves 0.069 closer. So the floor is left out. On Dec 19 no no-alert read served before 9
PM either, so the case it was for did not arise then. When the read served from 4 PM (Dec 20 and
21) it did, and the How page said so ("The no-alert read from 4 PM", below); since alert days
follow the same read, every hour is as it always was from 9 PM.

## The no-alert read before 4 PM: the forward test set before any 2026-27 score at its leads (Dec 20, 2026)

The lead's rulings of Dec 20, 2026, made on the results of the Dec 19 test above, serve the
no-alert read from 4 PM the evening before on the school's own clock (lead 15 h) and hold every
earlier lead until this test passes it. This test was written and committed before any 2026-27
no-alert district-day was scored at the leads it reads (28 h to 16 h), and before the commit
that serves the read from 4 PM. 2026-27 board rows (Oct 28 to Dec 4) were scored earlier at the
evening and 9 PM reads (Snow follow; A1), and nothing the read uses was fit on them. Nothing in
it is changed after its numbers. It is out of sample: the rows the Dec 19 test scored hold no
2026-27 district-day, and their last school year (2025-26) holds no closing.

**Rows.** The 2026-27 school year's district-days with no alert class (weather 0) that the
archive labels give an outcome (`snowlight predict labels`, the builder of the rows the Dec 19
test scored: no school, delayed or open; unknown left out), from Aug 1, 2026 to the evaluation
date, in the deployed (contiguous) zones. A row is closed when its outcome is no school. The
same labels and weather history code as the Dec 19 rows, run on the 2026-27 archive.

**Leads.** Every whole hour from 28 h to 16 h before 7 AM on the school day, on the row's own
clock (3 AM to 3 PM the day before). 28 h is the longest lead at which every deployed zone's
file holds the day (midnight Los Angeles time is 3 AM Eastern); 31 to 29 h would be servable in
some zones only and are not tested. Every row is read at every lead, so each lead scores the
same rows.

**Codes.** At each lead the pass's own reader with the rules it serves from 4 PM
(`forecast_live.forecasts` before the class snapshot: the runs listed for the night, the newest
at most 3 hours old that gives the district a code, else the newest earlier one at most 3 hours
old that gives one, else no read), at the lead's moment, from NOAA's NDFD archive on AWS (NCEI's
where AWS has no copy of a run). A row with no read at a lead reads the floor, as a pass with no
read serves it.

**The read's chance.** As served from 4 PM: `forecast_adjust.no_alert_chance` on the row's
chance with no read, its code and its zone's window scale, capped at the district's advisory
class level, rounded and floored as served.

**The criterion, at each lead.** The read's AUC (ties count half) over the lead's rows, with
2,000 bootstrap draws of school-date clusters (every row of one date drawn together, dates drawn
with replacement; seed 20261220). The lead passes when the 5th percentile of the drawn AUCs is
above 0.5.

**When.** Scored once: on April 1, 2027, or as soon as the rows hold 30 distinct dates with a
closing, whichever comes first. Until then only the count of closing dates is looked at (from the
labels alone, with no read made or scored).

**The decision.** The no-alert read serves from the longest lead L* of 28 h to 16 h such that
every lead from L* down to 16 h passes: from 7 AM less L* on the school's clock. If 16 h fails,
nothing changes, and the read keeps serving from 4 PM. No lead is tested again without a new
registration.

**Reported beside it, not gates.** At each lead the Brier and log loss of the read and of the
floor, the AUC's 95% interval, and the same measures at 4 PM to 8 PM (15 h to 11 h) and for the
9 PM read on the same rows.

**What it needs, and what is kept** (checked Dec 20, 2026):

- **The closings.** The labels builder reads the closings lists the Internet Archive keeps
  (`archive-captures.yml` fetches them); the live host's history keeps the closings file of every
  live pass, and the outcome-blind read labels keep each morning's districts with no school in
  the evidence store. Kept.
- **The forecast reads at 28 h to 16 h.** Not recorded: a pass reads a no-alert day only from
  4 PM, and the forecast history's workflow covers 2018-19 to 2025-26. They are read at the
  evaluation from NOAA's public archive, as the Dec 19 test read its 31 to 24 h reads. The gap,
  plainly: if NOAA's archives no longer hold this winter's runs by then, the reads cannot be
  made; a night with no listed run reads the floor at that lead, and the count of such rows is
  reported with each lead.

### Dec 21, 2026: the forward test no longer decides what is served

The section above stands as it was written, byte for byte. On Dec 21, 2026 the owner decided that
the chance follows the forecast from the first file that holds a day ("The forecast from the day's
first pass", below). That is a decision about the product, taken before any 2026-27 row was scored
at 28 h to 16 h and not on any result, so this test can no longer choose the lead a no-alert day is
read from. It is still computed once, by its own rules and on its own date, and published here as
a report: at each lead whether the read ranked this winter's closings above chance, with the
measures it reports beside. "As served from 4 PM" in it keeps the meaning it had when it was
written: the cap is the district's advisory class level, and each read counts the snow and ice
from its own hour. A served read before 9 PM differs from it in both since Dec 21: its cap is the
advisory day's chance with the same read, and it counts from 9 PM, as the 9 PM read does. If every
lead fails, these docs say so as plainly as if it had decided.

## The no-alert read from 4 PM (Dec 20, 2026: served, the lead's rulings)

**Served from Dec 20, 2026 until the change of Dec 21.** Since then every day, with an alert or
without one, follows the forecast from its first file ("The forecast from the day's first pass",
below). This section says what was served in between and why, as it was written.

**What is served**, hour by hour on the school's own clock, for a school day D:

- **Before 4 PM the evening before**, a day with no alert class shows exactly what it showed
  before this change: the floor, or a record's start such as the day after a winter closing. A
  district's panel says so in its quiet line, "The National Weather Service forecast is not in
  this chance yet. We add it at 4 PM <weekday>.", worded from the file's own time
  (`chance.waitsForFirstRead`: a file made before 4 PM the evening before on the school's
  clock). Never on a private school's day (the forecast does not change it), an alert day's
  (which waits for 9 PM, as before) or a day with a line of its own.
- **From 4 PM to the 9 PM snapshot** each pass reads the newest NDFD run listed for the night,
  at most 3 hours old, that gives the district a code; where the newest gives none (13), the
  newest earlier listed run at most 3 hours old that gives one, and else no read
  (`forecast_live._coded`, the reader rules of the Dec 19 rulings). A no-alert day takes
  `forecast_adjust.no_alert_chance` on that read, never over the district's advisory class
  level (before 9 PM an advisory day keeps its class level) and never under its chance with no
  read. A pass whose read fails keeps the last file's raise from 4 PM on, at the same start
  (PHYS-S7: never a swing to the floor and back). `forecast_adjust.first_read` is 4 PM on the
  wall clock (`FIRST_READ`), so on the Sunday the clocks change it is still 4 PM there.
- **From the 9 PM snapshot** the snapshot's read holds, as before: every pass reads the run that
  was newest at 9 PM, so once a pass from 9 PM has read the day, its chance is the one the 9 PM
  rule gave before this change. A pass whose read fails keeps the last file's raise
  (`serve._kept`): the 9 PM read's where a file since 9 PM read the day, and where none has (the
  9:07 PM pass's read failed, and so did every later one's), the last raise from 4 PM on, kept
  until a pass's read works, and the 9 PM read then holds (the lead's ruling of Dec 20, 2026):
  never a swing to the start and back. Two things can differ from 9 PM on: a raise from 8:37 PM that the
  9 PM read moves is said as "Up from" or "Down from" the 8:37 PM chance, since it is the
  forecast changing, where before the raise arrived at 9 PM with no previous chance; and where
  the 9:07 PM read fails, the 8:37 PM raise shows until a read works, where before the day
  showed its start (there was no raise to keep).
- **Alert days are unchanged**: an advisory or warning day keeps its class level until its 9 PM
  snapshot, says "We add it at 9 PM <weekday>." (`fc` 0), and takes the snapshot's read from
  then on. A1's gates ("The registry: one candidate, A1, the evening read") still stand for
  them. One word can differ: where an alert comes to a day after 4 PM that the read had raised,
  its "Up from" names the raised chance it showed before, not the start.
- **Records and floors are unchanged.** The day after a winter closing starts at its record and
  the read only raises it, never over the district's advisory day after a closing before 9 PM
  (so a 32% record day whose advisory level is lower does not rise before 9 PM); Missouri's
  advisory days stay on the state's record, and the cap of a no-alert day there is the class's
  advisory chance, as before; an alert day right after a closing starts no lower than the record
  (the after-floor rule); the national and 6-day checks hold the 4 PM read as they hold the 9 PM
  one. Tests: `tests/predict/test_first_read.py`.

**Why 4 PM: condition 4 was dropped after the results were seen.** The Dec 19 test above
required four conditions at a lead, and no lead passed. On Dec 20, after those results were
seen, the lead dropped condition 4, because it rejects the read already served: the 9 PM read
(AUC 0.710, 95% date-cluster interval 0.512 to 0.879) fails it against a shuffled read's 97.5th
percentile of 0.535. Condition 4 sets the lower end of a date-cluster interval against a
row-level null, so it asks for two margins at once, and with 130 closings on 71 dates even the
served read cannot meet both. The 4 PM start is the test's own serving rule (the earliest lead
from which every later lead passes) applied to conditions 1 to 3 alone: they hold at 15 h
(4 PM) and at every later lead, and condition 3 fails at 16 h (3 PM) and at every earlier lead.
This is a decision taken after the results, not a test passed as registered. The step from 3 PM
to 4 PM rests largely on one season: 2023-24 (35 of the 130 closings) goes from an AUC of 0.66 to
0.99, the next largest step is 2018-19's 0.52 to 0.61 (by season, above), and the pooled 4 PM
interval's lower end is 0.528, so the forward test's measures at 4 PM to 8 PM on 2026-27,
reported beside it, are also a check of the 4 PM start. Of the three,
condition 3 is the one that says much: on these storm-picked rows (7.5% of them closed, against
a 1% floor) a read with no skill also beats the floor in Brier and log loss (shuffled across
rows, Brier 0.0730 against 0.0735), so conditions 1 and 2 hold for any read that rises.

**Before 4 PM the read is not shown to rank closings better than chance.** On the 1,736
no-alert district-days of the archive (130 closed, on 71 dates, in the winters 2018-19 and
2020-21 to 2025-26), the read's AUC at each lead before 4 PM, with its 95% date-cluster interval:
31 h 0.577 (0.447 to 0.718), 30 h 0.576 (0.445 to 0.718), 29 h 0.588 (0.460 to 0.732), 28 h
0.589 (0.461 to 0.732), 27 h 0.601 (0.479 to 0.750), 26 h 0.599 (0.471 to 0.750), 25 h 0.562
(0.442 to 0.699), 24 h to 21 h 0.574 (0.452 to 0.707), 20 h 0.570 (0.448 to 0.699), 19 h 0.572
(0.449 to 0.701), 18 h 0.572 (0.450 to 0.702), 17 h 0.581 (0.463 to 0.711) and 16 h (3 PM) 0.608
(0.472 to 0.738). Every interval holds 0.5. From 4 PM: 0.728 (0.528 to 0.898) at 4 PM and 0.712
(0.511 to 0.883) at 8 PM, against 0.710 at 9 PM. Whether a lead before 4 PM serves is left to the
forward test above, on this winter's days.

**What a family sees, zone by zone.** The predict workflow's passes run on every :07 and :37 (its
20-minute schedule only restarts a chain that broke), with an extra pass when the alerts change
(at most one per 10 minutes). In December 2026 a grid pass's file was on the live host 30 s after
its minute at the median, 45 s at the 90th percentile and 172 s at most (895 grid passes, from
the live host's commit times), and an open panel reads the file again every 5 minutes
(`LIVE_SIDE_POLL_MS`). Every deployed zone keeps whole-hour time, so in each the first pass to
read a no-alert day is its 4:07 PM pass (or an alert-driven pass after 4 PM, if one comes first),
and the snapshot's is its 9:07 PM pass:

| Zone (standard time) | Last pass at the start alone | First read | Last newest-run pass | Snapshot pass |
|---|---|---|---|---|
| Eastern | 3:37 PM (20:37 UTC) | 4:07 PM (21:07 UTC) | 8:37 PM (01:37 UTC) | 9:07 PM (02:07 UTC) |
| Central | 3:37 PM (21:37 UTC) | 4:07 PM (22:07 UTC) | 8:37 PM (02:37 UTC) | 9:07 PM (03:07 UTC) |
| Mountain and Arizona | 3:37 PM (22:37 UTC) | 4:07 PM (23:07 UTC) | 8:37 PM (03:37 UTC) | 9:07 PM (04:07 UTC) |
| Pacific | 3:37 PM (23:37 UTC) | 4:07 PM (00:07 UTC) | 8:37 PM (04:37 UTC) | 9:07 PM (05:07 UTC) |

So from about 4:08 PM, and on a page within 5 minutes more, a no-alert district with half an inch
of snow or more (or any ice) in the forecast reads above its start; the ten passes from 4:07 to
8:37 PM each take the newest run (the weather service issues one about every hour, so a chance
can step up or down as the forecast does); from 9:07 PM the 9 PM run holds to the morning. An
alert district's forecast waits through the evening and moves it at 9:07 PM (where the test step
is on, that step can move it from 6:30 PM, as before). The file is one for the nation, so a pass
reads each zone on its own clock: the 21:07 UTC pass reads Eastern's next day and not yet
Central's. In daylight time every UTC hour is one earlier (Arizona's are not). No district is
deployed in Alaska, Hawaii or Atlantic time.

**Can a no-alert district read above an alert district from 4 to 9 PM?** Within one district,
no: before 9 PM the raise is capped at the district's own advisory class level, and its warning
level is higher still. Missouri keeps the one exception it had from 9 PM before this change: its
advisory days serve the state's record, and a no-alert day's cap is the class's advisory chance,
which the record's level can be under (the How page says of the cap: "For that limit, we leave out
any state's own list."). Between districts, yes: a no-alert district rises toward its own advisory
level while an advisory district next door keeps its own class level until 9 PM, and the levels
differ by district. In the replays below, a no-alert district read above an alert district next
door at one of the passes on three of the five storm evenings (5, 18 and 2 districts), and never
in the base.

The rule tried once for this case (an alert day reads no lower than the no-alert read for the
same forecast, "The alert-day floor before 9 PM (tried once)" above) was tested on A1's board
rows before 9 PM, and every row it moved came from an evening file made at 6:37 to 7:37 PM on
the school's clock (Mountain and Pacific): all inside the 4 PM to 9 PM window, so the window's
rows are those same rows and its verdict is the window's. Run again on this change's code with
the window (`forecast_adjust.first_read` to the snapshot) and NDFD read afresh, it moves the same
30 rows (105 school-days): T3 passes (0.18700 to 0.18543 and 0.03098 to 0.02910) and C4 fails
(the 0.1-2 and 2-6 inch bins move away from their observed rates, by 0.0014 and 0.0092). It is
left out, and the How page says that until 9 PM a district with no alert can show a higher chance
than a district near it with an advisory, because the advisory day waits for 9 PM, and that
letting alert days use the earlier forecast too moved their chances away from how often schools
closed on days with less than 6 inches forecast.

**The words.** The How page says that alert days look at the forecast at 9 PM the evening before
and days with no alert from 4 PM; that from 4 PM to 9 PM each new forecast is used when it comes
out and at 9 PM that forecast is kept until the morning, because a later one would leave out snow
already fallen; that a raise never goes above a winter advisory day's chance with the same
forecast (before 9 PM, that is the advisory day's start, which does not use the forecast); the
disclosure above; and "We count the National Weather Service forecast" with no hour in "What we
do not count". The panel's wait lines are above. The first script carries none of these words
(the How page and the panel's words load with their own code).

**The first script.** Built as deployed (`e2e/shell.spec.ts`'s deployed build), this change's
first script held the same 74,778 characters as origin's but for the chunk names it lists, and
their new hashes took it to 28,827 B gzipped, over the fixed 28,820 B budget (origin: 28,816 B).
The room comes from words that load later: MapLibre's control labels (`mapLocale`, MapLibre's
ids for the site's own words in `copy.map`, which only the map's code reads) moved from
`src/copy.ts` to `src/map/basemap/locale.ts`, so they load with the map's code after the first
paint. The words themselves are unchanged and still live in `copy.map`. The first script is then
74,514 characters and 28,720 B gzipped as deployed, and 28,681 to 28,682 B in the end-to-end
tests' build and CI's perf builds (28,783 to 28,790 B on origin); the map's own chunk, which loads
after the first paint, grows by 62 B gzipped.

**What the replays show** (a scratch harness through `serve.forecast_file`, aggregates only).
Twenty published passes of the month's five storm evenings (the evenings before the school days
with the most alert districts: Dec 3, 13, 14, 15 and 16), four an evening at 21:07, 23:07, 01:07
and 03:37 UTC (Dec 14's first at 21:17: its 21:07 file was not uploaded), so each zone's 4 PM to
9 PM is read at least twice; each made on origin (8687379, the base; a04edb4 after it changes
only the CI and the end-to-end tests) and on this change (the head) from the inputs the
published file shows (its classes, its day-after record districts and the districts with an
alert out), with NDFD read afresh from AWS by each arm's own pass reader at the pass's minute
and no last file. Each cell is placed by its own zone's clock for its day: before 4 PM the
evening before, from 4 PM to its 9 PM snapshot, or from the snapshot on. A district is counted
once an evening, at its highest:

| Evening | No-alert districts raised above their start from 4 PM to 9 PM, by state: count (median / most) | Cells changed before 4 PM | Alert cells changed | Cells changed from 9 PM | Base = published |
|---|---|---|---|---|---|
| Thu Dec 3 (for Fri Dec 4) | 99: no state on file 1 (6% / 6%); CA 5 (5% / 5%); ID 9 (6% / 6%); MT 81 (6% / 6%); OR 1 (6% / 6%); WY 2 (6% / 6%) | 0 of 13,672 | 0 | 0 of 86,519 | 145,598 of 145,816 |
| Sun Dec 13 (for Mon Dec 14) | 271: no state on file 1 (6% / 6%); AR 2 (6% / 6%); CO 10 (6% / 8%); ID 29 (6% / 8%); IL 19 (6% / 6%); IN 42 (7% / 7%); KS 7 (6% / 6%); ME 2 (3% / 3%); MI 28 (7% / 7%); MO 19 (6% / 10%); MT 14 (6% / 13%); OK 29 (6% / 6%); OR 3 (6% / 6%); UT 61 (6% / 6%); WY 5 (6% / 11%) | 0 of 13,672 | 0 | 0 of 86,519 | 71,920 of 72,908 |
| Mon Dec 14 (for Tue Dec 15) | 644: CO 1 (6% / 6%); ID 9 (6% / 6%); IL 24 (6% / 6%); IN 223 (7% / 12%); MI 274 (7% / 10%); OH 110 (7% / 11%); OR 1 (5% / 5%); WA 1 (5% / 5%); WI 1 (6% / 6%) | 0 of 13,672 | 0 | 0 of 86,519 | 145,410 of 145,816 |
| Tue Dec 15 (for Wed Dec 16) | 1,123: no state on file 8 (6% / 6%); CO 20 (6% / 8%); IN 29 (7% / 7%); KS 1 (6% / 6%); KY 25 (6% / 7%); MI 23 (7% / 7%); MT 42 (6% / 8%); NE 10 (6% / 6%); NY 348 (6% / 7%); OH 251 (7% / 10%); PA 292 (7% / 7%); SD 6 (6% / 6%); TN 12 (6% / 7%); UT 11 (6% / 6%); VA 3 (7% / 7%); WV 24 (7% / 9%); WY 18 (6% / 9%) | 0 of 13,672 | 0 | 0 of 86,519 | 145,816 of 145,816 |
| Wed Dec 16 (for Thu Dec 17) | 1,772: no state on file 5 (6% / 7%); IA 27 (6% / 6%); ID 20 (5% / 5%); IL 415 (6% / 6%); IN 28 (6% / 6%); KY 16 (7% / 7%); ME 90 (6% / 7%); MI 422 (7% / 7%); MN 265 (6% / 6%); MT 1 (6% / 6%); NH 21 (6% / 6%); NY 1 (5% / 5%); VT 3 (6% / 6%); WA 13 (5% / 5%); WI 445 (6% / 6%) | 0 of 13,672 | 0 | 0 of 86,519 | 145,816 of 145,816 |

- Every cell before 4 PM, every alert cell and every cell from 9 PM is the same in both arms (a
  digest of the whole cell; the replays have no last file, so no previous chance). Only no-alert
  cells from 4 PM to 9 PM differ, and every one of them is raised above its start; none is
  lowered. The raises run from 3% to 13% (Montana, Dec 13).
- A no-alert district shown above an alert district next door (the file's neighbours) at one of
  the passes: 0, 0, 5, 18 and 2 districts on the five evenings, and none in the base.
- The base equals the published file in every cell on Dec 15 and 16. The rest are not this
  change: on Dec 13 and 14, Missouri's alert days (247 and 94 to 109 cells), which origin has
  served from the state's own list since Dec 15; on Dec 3, 54 to 56 cells of Dec 3 itself,
  raised by the snow follow, which serves since Dec 9.

**Tests.** New: `tests/predict/test_first_read.py` (the first read at 4 PM on each US clock,
5 hours before the snapshot and 15 before 7 AM, with the day in the file by then; the Sundays the
clocks spring forward and fall back, still 4 PM there, Arizona unchanged; at 3:59 PM a no-alert
day is exactly as with no read and at 4:00 PM it takes the read, in a Central and a Mountain
district and on the Monday after the clocks spring forward there, and in a district put on each
deployed clock (Eastern, Central, Mountain, Arizona and Pacific) and on the Mondays after the
clocks spring forward and fall back in Eastern and Pacific time (the whole file at 3:59 PM equal
to the one with no read, and at 4:00 PM a raise by the read no higher than the advisory level); a
quiet read or none leaves the floor; alert days at their class level with `fc` 0 from before 4 PM
to 8:59 PM, as with no read, and moved from 9 PM; from 9 PM the snapshot's read at every later
pass, and a failed read keeping the last raise (the 9 PM read's from a file since 9 PM, and before
9 PM one from 4 PM on); failed reads at 9:07 and 9:37 PM keeping the 8:47 PM raise with no move
said, the next pass whose read works showing the 9 PM read (as a pass with no last file shows it)
and a failed read after it keeping that, and a 9 PM read that gives no raise holding too (in place
of a test that asserted the drop to the start, on the lead's ruling above); no "Up from" at 4 PM; the day after
a closing at its record's start, raised only above it; at every pass from 4 PM to 10 PM and any
snow, no district under its chance with no read and no no-alert day over its advisory level
before 9 PM; the national, district and advisory bounds; and the whole file before 4 PM equal to
the one with no read); in `tests/predict/test_drill.py`, that the read from 4 PM
changes the storm drill's uploads only in no-alert days from 4 PM to 9 PM (and a previous chance
named after them); in the web, the 4 PM wait line on a district's calm day, a record's day and the
day after a day off, and never on a private school's day, a Missouri advisory day on the state's
own list, an alert class day (which waits for 9 PM), a cold day or a calm day with a line of its
own (`steps.test.ts`), and its clock in five zones and on both Sundays (`chance.test.ts`).

Changed on purpose, each for the new rule: the reader reads each zone from its 4 PM (Monday's
first at Sunday 4 PM Central, then Mountain), not only past 9 PM, so a 03:07 UTC pass also reads
Mountain's day (`test_forecast_adjust.py`: the reader, the failed and part-read runs, which now
fail for both zones, and the run cache, which keeps a run a later read can use:
`outlook_live.prune_reads`); a snowy no-alert day rises from 4 PM capped at its advisory level,
and its raise "arrives" at 4 PM (`test_snow_follow.py`); the pass's note counts no-alert days
read from 4 PM; the forecast step's `fc` 0 and the left-out order hold an alert day to 9 PM past
its 4 PM (`test_why_steps.py`); the How page's words on a calm day and its first read
(`test_why_steps.py`); the drill reads nothing before 3:59 PM where it read
nothing before 8:59 PM; the stage-1 bytes are checked on the drill with the read put back at
9 PM, as the record-off story already puts Missouri's records back; and a Pacific school's panel
past 7:30 AM on a Wednesday may name Wednesday in one place, its calm Thursday's wait for 4 PM
Wednesday, while the day rolled past still leaves no chance, title or weekday anywhere else
(`under-way.test.ts`); and the copy tests read `mapLocale` from its new module
(`src/copy.test.ts`). Nothing was skipped, loosened or deleted.

**Mutations** (the rule's seven test files, 311 tests, all passing as built): the first read moved
to 3 PM fails 37 of them, moved to 5 PM 35, put on Central time in every zone 27, and on each
zone's standard time all year 8; alert days taking the read from 4 PM (in `serve._adjusted`) 36;
the 9 PM snapshot removed (every pass reads its newest run) 6; the advisory cap removed 19; the
reader's fallback to an earlier listed run with a code removed 1; and a failed read keeping a
no-alert raise only from a file made since 9 PM once 9 PM has come (the rule before the lead's
ruling on a failed read at 9 PM) 1, only from a file made since the snapshot at every pass
(origin's) 2, and never 3. In the web, over the whole suite (4,150 tests, all passing as built):
the wait line's hour moved to 3 PM or to 5 PM fails 2 each, and read on the school day rather than
the evening before 2 (all in `chance.test.ts`); the wait line shown on a private school's day 1,
on a day of alert weather (the `named === null` guard removed) 2, and on a day with a line of its
own (the `why.reasons.length === 0` guard removed) 1 (all in `steps.test.ts`).

**Still to come.** Whether the read serves before 4 PM is decided by the forward test set before
any 2026-27 score at its leads ("The no-alert read before 4 PM: the forward test", above). (Dec 21,
2026: the owner decided it first; the test is still scored as a report.)

## The forecast from the day's first pass (Dec 21, 2026: served, the owner's decision)

**What was decided.** No hour of the clock starts the forecast. Tomorrow's chance follows the
forecast from the moment tomorrow's chance shows, with an alert or without one. It replaces the 4
PM start of Dec 20 on days with no alert and the 9 PM start on alert days. It is a decision about
the product, not a result. For days with no alert it was taken before any 2026-27 day was scored at
28 h to 16 h. Alert days had been scored this winter at 6 to 9 PM: A1, the evening read, on the
board's rows (Dec 8), where it failed three gates, and the alert-day floor (Dec 19), which failed
one. Both results were in these docs when the decision was taken.

**What is served**, for a school day D:

- **From the first pass whose file holds D**, which is midnight Los Angeles time at the start of
  D-1 (`serve.forecast_zone`, `calendar.forecast_days`): 3 AM Eastern, 2 AM Central, 1 AM
  Mountain, midnight Pacific. Every pass reads the newest NDFD run listed for the night, at most 3
  hours old, that gives the district a code; where the newest gives none, the newest earlier one
  at most 3 hours old that does, and else no read (`forecast_live._coded`, unchanged). There is no
  other gate: `forecast_adjust.first_read` and `FIRST_READ` are gone, and so is the code that held
  an alert day to its snapshot. On a school day the page turns to tomorrow at 7:30 AM on the
  school's clock, or once its buses have run (`web/src/app/chance.ts`, `headlineDay`), hours after
  tomorrow's first read. On a Sunday, and on the last day of a break, the next school day shows
  from its first file, which already holds its read.
- **Every read counts the snow and ice from 9 PM the evening before**
  (`forecast_live.counted_from`), whatever the hour of its pass: the run is the newest at the pass,
  but its amounts, its code, each period and the overnight part are the ones a 9 PM read of that
  run would have. The usual snow a day is held against, the slopes and the timing's even weight are
  all of forecasts counted from 9 PM. So one unchanged forecast gives one chance from the first
  file to the morning, and before 9 PM only a new run moves it. A read counted from its own pass
  would not do that: the window opens at 00 UTC (4 PM Pacific, 7 PM Eastern, in winter), so all day
  it would hold up to five hours of snow more than the usual it is held against, and lose it half
  hour by half hour until 9 PM, each step said as "Down from" with nothing in the forecast changed
  ("What the replays show", below). Snow the forecast has before 9 PM is in no read, as it never
  was in the 9 PM one.
- **From the 9 PM class snapshot** the snapshot's read holds until the morning, as before: a later
  run leaves out the snow already on the ground. Once a pass from 9 PM has read the day, its
  chance is the one it was before this change, on every kind of day.
- **An alert day** takes the same terms on the read it always took at 9 PM: more snow than usual
  raises it, less lowers it, inside its class's bounds, and it never goes above the same
  district's warning day with the same read. A blizzard, cold or tropical day still takes no
  forecast, and Missouri's record days take the terms exactly where they took them at 9 PM (its
  advisory days alone).
- **A day with no alert** rises by its read, never above the same district's chance as an advisory
  day with the same read. Until Dec 20 to 21 the cap before 9 PM was the bare advisory level,
  since the advisory day took no read then; now both follow the same one, so the order inside a
  district holds on the read at every hour, as it did from 9 PM.
- **A pass whose read fails** keeps the last file's lines, on alert days too, at the same start and
  the same alert (`serve._kept`; PHYS-S7: never a swing to the start and back), from the day's
  first read on. Where the 9 PM read fails, the last read before it stays until a read from the
  snapshot works, which then holds. A day no pass has read shows its start; an alert day then says
  that no forecast came in (`fc` 2).
- **Today and tomorrow** are both in the file and never share a read: today keeps last night's
  snapshot read while tomorrow follows the newest run. A day off is not read at all
  (`outlook_live.settled_reader`), so weekends and breaks cost no reads.

Nothing else moved: no slope, bound, level, record, national or 6-day check, or rule of the test
step. The test step reads the served chance as its start, so in its evening phase before 9 PM (6:30
to 9 PM on the school's clock) an alert day's start is now the followed chance, not the bare level.
Two records that serve nothing take the chance of about 8 PM as their base too: each district's own
part in shadow (its nightly fit starts from the 8:07 PM frozen row, `lines.live_rows`) and the
outlook's private record (its 8 PM chance beside the published one). From Dec 21, 2026 that chance
has the forecast in it on alert days, so rows from before and after the change are not alike.

**What the archive says about it, plainly.** Nothing below was the reason for the decision, and
none of it shows an early read ranks days well:

- **It was fit at 9 PM alone.** The usual snow, the slopes and the balance that keeps each
  district's days at their class level all come from 9 PM forecasts. Nothing was fit before 9 PM,
  so before then nothing holds an alert day's average at its level, and in both replayed mornings
  below most alert days sat under it.
- **Days with no alert.** On the 1,736 archive district-days the read scores better than the flat
  floor in Brier and log loss at every hour from midnight on (0.0711 to 0.0716 against 0.0735, and
  0.312 to 0.322 against 0.354, before 4 PM), but these rows are storm-picked and a read with no
  skill beats the floor there too (0.0730). **Before 4 PM the read is not shown to rank the days
  that closed above the days that did not**: its AUC is 0.56 to 0.61 and every 95% interval holds
  0.5. From 4 PM it is 0.71 to 0.73 with an interval above 0.5. ("The no-alert read before 9 PM".)
- **Alert days.** Every earlier read beats the bare class level in raw Brier and log loss, on rows
  84% closed, where whatever reads higher scores better. On the capture map advisory reads from 7
  AM to 1 PM are slightly worse than the class level (Brier 0.1804 against 0.1749, log loss 0.543
  against 0.523), and they rank worse than it (AUC 0.62 against 0.67) ("An earlier forecast
  read"). A1, the evening read, failed three of its gates on the board's rows and still fails them:
  the closed-or-delayed Brier, the 6 inch and over days moving away from how often schools closed,
  and the walk-forward chain. The 9 PM read, served since November, fails the same three ("Why
  A1's gates still stand").
- **These scores counted each read's snow from its own hour**, as the archive's codes do, not from
  9 PM as a served read does. A served read before 9 PM has not been scored in that form, so the
  numbers above describe a close relative of it, not the read itself.
- So a morning chance is an honest reading of an early forecast, not a better one. It will move
  more than before, up and down, until 9 PM.

The pre-registered forward test keeps its date and its rules and is now a report ("Dec 21, 2026:
the forward test no longer decides what is served", above).

**Who is told, and when.** Everything that reacts to a changed chance, checked for a chance that
first comes in at 2 to 3 AM:

- **Chance notifications** (`snowlight/notify/rules.py`, after each pass). They are about tomorrow,
  held in the account's quiet hours (10 PM to 5 AM on the school's clock unless changed), sent
  once a school-day when the chance first reaches the account's threshold and once more after a
  20-point rise, and dropped by the push service after 45 minutes. A chance that comes in at 3 AM
  is not sent then; the first pass after 5 AM sends it once if it still holds, however often the
  forecast moved in between (`tests/notify/test_rules.py`). Before this change an alert day over
  the threshold at its bare level was sent at the same minute; now the forecast decides which are,
  so a heavy forecast is told from 5 AM the day before and a light one is not. An account that
  turned its quiet hours off can be told at any hour, as before.
- **The evening check** is sent once at the account's time, 8 PM unless changed: alert days now
  give it the followed chance rather than the bare level.
- **Email.** The site sends none about a chance.
- **"Up from" and "Down from".** A day's first file has no last chance, so the forecast it opens
  with is never said as a change. Nor is a forecast that arrives after a pass that had none, or
  after a restart (`serve._forecast`, `arrived`). A new run that moves the chance is said from the
  last chance: the forecast did change. The same run never moves it, nor does an hour passing.
- **Posts on X** run at their own three times a day and take the next day not under way anywhere,
  so the hour a day joins the file starts nothing. The page, its school pages, the search answers
  and the share cards read the file as it is.

**The time a pass has.** The weather service issues about two runs an hour, and one run serves
every zone, so before a day's snapshots most half-hour passes read one new run: 6 to 10 s, the
listings included, of the 60 s in `ADJUST_SECONDS` (30 passes of Dec 20 and 21, 2026, replayed).
Only the later of the file's two days still reads new runs: by the time it joins, the earlier one's
snapshots have passed in every zone. The most a pass can need is the first pass of a new process:
29 to 31 s by day (five runs) and 45 s late in the evening, with today's snapshot runs and
tomorrow's newest (eight runs, 689 requests), the worst case. `prune_reads` drops a run once it is
over 4 hours old and too old for any zone's snapshot, so the values held stay at the last 4 hours
of runs for tomorrow and the snapshots' for today: at most 13 runs (97 MB) in a chain of half-hour
passes.

**The words.** The panel no longer says when the forecast comes. An alert day in a file made before
this change says only "The National Weather Service forecast is not in this chance yet.", true of
that file whenever it is read; the 4 PM line on days with no alert and its clock
(`waitsForFirstRead`) are gone. The panel can now show tomorrow's forecast in the morning, when "by
1 PM" alone would read as today's, so while today's same hour is still to come its window's end
names the day: "by 1 PM Tuesday" in a line, "About 4 inches of snow by 1 PM Tue" in a row's title,
short because the full weekday took a second line at 390 px and the panel past its height there
(`copy-chance.ts`, `ahead`). The cold does the same for its 7 AM, which is still to come on a
Sunday or on a morning whose own school day is already posted: "At 7 AM Tuesday it will feel like 5
degrees or colder.", "Cold at 7 AM Tue", and the headline; so would a timing line's hours, were
that term on. From that hour on the words are the ones they were. No line says which run it read,
so a morning run reads as an evening one does. The How page says that the chance follows the
forecast as soon as the page shows a day, uses each new one, keeps the last where one does not come
in and can go up and down, that the 9 PM one is kept until the morning, and that the snow and ice
count from 9 PM the evening before; the paragraph on why alert days waited is gone. The posts'
facts (`social/facts.md`) say that the forecast moves an alert day from the first chance shown for
it.

**What the replays show** (the scratch harness of "The no-alert read from 4 PM", through
`serve.forecast_file`, counts only). Two published passes, each made by the rule before this change
(origin, 1b7d1be: 4 PM on days with no alert, 9 PM on alert days) and by this one, from the inputs
the published file shows and with NDFD read from AWS by each arm's own pass reader at the pass's
minute, so from the runs that counted then (15:46 UTC on Dec 13 and 13:46 UTC on Dec 21). On Dec
21 the old rule gives the published file in all 36,454 cells; on Dec 13 in 17,984 of 18,227, the
other 243 being Missouri's alert days, served from the state's own list since Dec 15.

| Pass, for the next school day | No-alert districts above 1%: old rule | New rule: count, median, most | Alert districts moved off their level: old rule | New rule: moved (up / down), median move, range |
|---|---|---|---|---|
| Sun Dec 13, 10:07 AM Central, for Monday (a storm week) | 0 of 17,563 | 279, 6%, 22% | 0 of 664 | 308 (94 / 214), -2 points, -9 to +11 |
| Mon Dec 21, 9:07 AM Eastern, for Tuesday | 0 of 17,896 | 245, 5%, 20% | 0 of 331 | 322 (26 / 296), -2 points, -10 to +38 |

- Most alert days go down: a morning forecast has less than the usual snow for their class at most
  of them. By class, for Tuesday, advisories go from a median of 6% to 4% and winter storm warnings
  from 39% to 30% (23% to 76%); for Monday, advisories stay at 12% (3% to 40%) and the 8 warnings go
  from 35.5% to 28%.
- No day with no alert is lowered. Monday Dec 21 itself, past its 9 PM snapshot, is the same in
  every cell of both arms, its chance, its words and its lines: only days before their 9 PM move.
- **An evening passing moves nothing.** The half-hour passes of Sunday Dec 20 for Monday, each
  with the last one's file, were made with reads counted from their own pass, as this change was
  first built, and from 9 PM, as it is served. From 4:07 to 9:06 PM Pacific the first took 69 of
  the 193 Pacific warning districts down and none up (a median of 13 points, 36 at most), 137 of
  the 322 Pacific advisory districts, and 15 of the 81 Mountain warning ones (median 10, most 23);
  the second moved none of them: no run of that evening changed the forecast there. In the day's
  first file 72 of 207 Pacific warnings read higher counted from the pass (a median of 16 points,
  28 at most) than the same run counted from 9 PM. From 9:06 PM Pacific on, Monday is the
  published file's in every one of 18,227 cells at each pass.
- The first pass of a process read both days on Dec 21 in 30 s of its 60 (24 s under the old rule,
  today's snapshot runs alone); a pass that read tomorrow's one new run alone took 8 s, the
  listings included. On Sunday Dec 13 the old rule spent 24 s reading Sunday, a day with no school;
  this one does not read it. The districts' part of the file grows by 1% (7.05 MB for 6.97, and
  399 kB for 394 compressed).

**Tests.** `tests/predict/test_first_read.py`: no start hour is left in the code; each day joins
the file at midnight Los Angeles time on every US clock and on the Sundays the clocks change, and
can be read then; the first file takes its read, on alert days and days with no alert, on each
deployed clock, on a Wednesday and on both Mondays, and every later pass to 9 PM and past it gives
the same chance for the same read; an alert day over, at and under its usual snow; quiet or no
reads; a failed read before 9 PM, at 9 PM and after, on both kinds of day, until a 9 PM read works,
a raise kept only where the day still starts where it did; through the real reader, hourly runs
that all hold one forecast giving one read, one chance and no "Down from" at twelve passes from the
first file to the morning, on every deployed clock and on both Mondays, and a later run with more
snow raising the day, said as a change; the arrival never said as a change and each later one said;
the day after a closing raised only from its record; no day with no alert under its chance with no
read or over its advisory day, nor that over its warning day, at passes all day at seven snow
amounts; the national, district and advisory bounds at every pass; and today and tomorrow each on
its own read. `test_forecast_adjust.py`: the reader reads nothing on a Saturday, Monday from
midnight Los Angeles time, and today at its snapshot beside tomorrow at the pass.
`tests/notify/test_rules.py`: the 3 AM chance above.

Changed on purpose, each to hold the new rule as strictly: `test_first_read.py` was the 4 PM rule's
and is this one's; the tests that held a day still before its hour now hold it to the 9 PM chance
for the same read (`test_forecast_adjust.py`, `test_snow_follow.py`, `test_why_steps.py`); a frozen
8:07 PM row says what the pass read, and an old row's `before` still reads (`test_frozen.py`); the
drill's B1 and C3 are pinned as gone and B2 as raised from Missouri's 32% ("The storm drill"); and
the web's wait lines and its window's end (`steps.test.ts`, `chance.test.ts`, `under-way.test.ts`,
`copy-chance.test.ts`, and the phone's height in `e2e/app.spec.ts`).
The stage-1 bytes still hold: `tests/predict/nine_pm.py` puts the 9 PM read back, for alert days
too, and the drill's story and the trial's passes then publish and freeze, byte for byte, what the
code before stage 2 did. So this change moves nothing but days before their 9 PM, and
`test_the_read_from_the_first_pass_changes_only_days_before_their_9_pm` says so file by file.

**Mutations** (the rule's five test files and the drill's check of its reader, 241 tests, all passing
as built; each mutant in a scratch copy). The reader starting a day at 6 AM or 4 PM fails 18 of them,
at 9 PM 24; reading days off 4; every pass reading its newest run after 9 PM 7; the snow counted from
the pass 19, only an earlier run's (where the newest has no code) 1, and the live reader dropping
where to count from 1; alert lines kept only from a file since 9 PM 4, a raise on a day with no alert
4, and that raise kept from any start 1; the cap at the bare advisory level 10, and no cap 27; a
forecast that arrives said as a change 3; and a failed read dropping its lines 9.

## The levels of Dec 22 (Dec 22, 2026: served, the result of a registered test)

**What changed.** An advisory day now starts at **25%** and a warning day at **57%** at a usual
district (`live_score.prior`; 10% and 45% before). A cold day still started at 10% (since Dec 29 it
has a rule of its own: "Where an extreme cold warning day starts"). The start is all that moved: the
slopes on the forecast's snow and ice, the bounds, the class order, the reads, each
district's standing and region, Missouri's record levels and the rule of 6 closings a winter are as
they were, and each district's usual snow is solved again so its days still average its new level.
No chance of a day with no alert moved, and no C.

| Class | Start before | Start now | 80% band of the start | Late start at the usual district |
|---|---|---|---|---|
| Advisory | 10% | 25% | 12.7% to 42.3% | 8% (10% before) |
| Warning | 45% | 57% | 30.7% to 80.2% | 5% (6% before) |
| Cold | 10% | 10% | 3.6% to 23.1% | 10% |

**What still reads the levels before it** (`live_score.earlier_levels`, all three classes at 10%,
45% and 10%, with `read_by` naming both readers). Two parts were built on the old levels, so they
keep them. The model is built a second time from those starts (`anchor_labels.earlier_anchor`,
`serve.with_earlier`, `ServeModel.earlier_model`): the same rates, live labels, exposure, forecast
climate and code, only the starts differ, so what the live labels teach moves both.

- **Every day with no alert** is worked out on it. Its rise by the forecast is capped at the chance
  the same district's advisory day would have with the same read, and that cap was scored at the old
  levels; at the new ones it would let such days rise far more, which no test looked at. So no day
  with no alert moves. It is still never over the district's advisory day with the same read in all
  but 10 of the 18,227 districts, each on 5 inches of snow or more (3 of them, by a point, on 0.4 in
  of ice too): by 1 point in 7, and in the 3 whose alert days are now held at their class levels
  (below) by 4 to 18 points, 34% against 16% at 14 inches. This season's evening reads hold no such
  day. Live labels that raise the levels can make them more.
- **The A that C reads** (below).

It is one more build a process and directory, on its first pass: 39 s more on a builder's machine
(95 s against 57 s) and under 100 MB more memory at the most (1,436 MB against 1,348 MB). Later
passes cost the same as before, with a storm over 37% of the districts too (42 to 47 s of CPU
against 48 to 53). The pass's log says its plausibility lines too, as `predict: earlier levels:
anchor plausibility: ...`. Where it does not build, or fails on a day with no alert, the pass serves
all the same, with a warning: every day with no alert in the file takes the served model's cap (the
file is made again whole, `serve.EarlierModelError`, so it never holds days of both), and the trial
is off for the run. Where the served model's own national check fails with nothing left to hold back
("Room under the national limits"), the forecast is out of every chance, the days with no alert
included, as before.

**The rule, and its result.** The candidates, their order, the sets, every gate and the ladder of
levels were written down and hashed before the first score, and nothing moved after it. The live
board's outcomes were known when the candidates were designed, so it could not admit a change
alone: Rhode Island was the independent gate. The two precision guards on that board had 18 days
said at 50% or more, under the 20 they need, so they were only reported. Three changes were judged
in turn, each on top of what was already in:

| Candidate | What it was | Verdict |
|---|---|---|
| The whole window | the forecast period under way counted whole, as the climate was fitted | out: its primary bound was +0.0024 against +0.002; every guard held |
| **The levels** | advisory 25%, warning 57% | **in**: every gate and guard held |
| A steeper advisory day | more rise for more snow than usual | out: it moved 2 warning chances, where none was allowed, so it was never scored (tried again the same day with that clause eased, and out again: "The 24-hour forecast read", below) |

The levels against the code of that morning, on the same district-days (A before is that code; a
Brier score is lower when better; the interval is 90%, by storm on the live board and by date in the
states' records):

| Set | District-days | Closed | A said before, now | Change in Brier |
|---|---|---|---|---|
| The live board this winter, Missouri out (the gate) | 1,106 at two issues, 2,192 rows | 489 rows | | -0.044 (-0.094 to -0.008) |
| Rhode Island, ten winters (the second gate: at most +0.005) | 1,662 on 63 dates | | | -0.020 (-0.039 to -0.001) |
| ... its warning days | 614 on 22 dates | 67.1% | 39.9%, 52.3% | -0.054 (-0.085 to -0.017) |
| ... its advisory days | 1,048 on 52 dates | 11.7% | 7.3%, 19.6% | -0.0004 (-0.019 to +0.018) |
| Missouri's record at the class levels (the evidence itself, no gate) | 9,848 on 53 dates | 43.1% advisory, 80.9% warning | 9.7%, 24.2% and 46.9%, 59.7% | -0.079 (-0.101 to -0.057) |
| Ohio's closing file, ten winters (looked at after, report only) | 23,290 | 37.5% advisory, 66.9% warning | 10.0%, 24.9% and 43.1%, 55.2% | -0.068 advisory, -0.047 warning |

Said plainly:

- **The live board's gain is three storms.** The Upper Midwest and the South from Dec 14 and the
  Ohio Valley from Dec 11 carry 99% of it. The interval holds with any one of them out, barely.
- **Rhode Island supports the warning level and not the advisory one.** Its advisory days closed
  12% of the time, and A now says 20% on average, over the truth by 8 points (it was under it by 4);
  the change in Brier there is nil and the log loss is a little worse. The advisory level rests on
  Missouri's record and the December storms; Ohio agrees with both levels, and was not in the test.
- **Rhode Island's rows hold the pandemic winter** (found Dec 26, 2026, on a second reading of the
  same files; the test was not scored again). The state's list of days at home begins in the fall of
  2021, so a storm day taught at home in 2020-21 stands in the counts above as a day with school: at
  least 93 of the 202 open warning days and most likely 117 of the 1,048 advisory days are from that
  winter. Without it about 80% of its warning days closed, not 67.1%, and 13% to 14% of its advisory
  days, not 11.7%. Its "ten winters" are eight: one sheet is a copy of another, and one winter is
  the pandemic. What the rows were for stands: a warning start of 57% was still under the truth
  there, and an advisory start of 25% still over it.
- Ohio's and Missouri's days with no record count as open, so their closed shares are floors.

**What it does not fix.** It raises a class's level and hardly ranks the days inside it. On the
live board without Missouri the score goes from 0.183 to 0.139 (the competitor's is 0.103), but at
50% A still misses nearly every closing: 18 of 489 rows caught, from 2 (the competitor catches 349,
with 177 false alarms; A has none). Among advisory rows alone the chance that A puts a day that
closed over one that did not is 0.54, from 0.52 (the competitor 0.72). On Dec 15 it ranks the
advisory districts backwards, before and after (0.36 and 0.38).

**What else it does**, each known before it was served:

- **Missouri's advisory days follow the forecast.** The record's level stays 39%, and the same cap
  rule holds (an advisory day is never over the district's warning day with the same forecast). But
  the ice storm, lake effect snow and blizzard warnings are now at the higher class level, so the
  cap sits higher, and 545 more Missouri districts find a usual snow that balances ("Missouri's
  alert days from its own record", below, said they had none): all 566 now follow the forecast
  around the same 39% average. Over this season's alert days the median is 48%, 36% to 59%, where
  370 of 380 cells had read 39%. On a light forecast such a day can now read under 39% (32% at the
  least on half an inch; 10 cells this season, by up to 3 points).
- **One Montana district's advisory day can stand over its light-snow warning day**, 29% against
  27%: it has no usual snow for advisory days, so its advisory day does not move, while its warning
  day falls on a light forecast. The registered grid did not hold it; a check of every district
  after the test did. It ships as scored, with no new rule for it.
- **Three other Montana districts no longer follow the forecast on advisory and warning days.** With
  it, their winter would now come to more than 6 closings, so the rule of 6 (`district_max` on the
  adjusted days, unchanged) holds both kinds of day at their class levels, 16% and 45%, whatever the
  forecast says; the build's log line counts them ("3 districts at their class levels for the most",
  0 before). A big storm there reads far lower than it did: a winter storm warning day with 8 inches
  forecast read 86% to 87% and with 14 inches 91%, now 45%; an advisory day with 14 inches read 34%,
  now 16%. None of Montana's 951 alert cells this season reads lower than before. It is the stack as
  scored, with no new rule for it, and live labels that raise the levels can hold more districts
  this way.
- **An alert that ends overnight now takes more with it.** Where a warning ended between the evening
  and the morning file (85 district-days this season) A went from 30% on average to 5%; it now goes
  from 41% to 5%. Where an advisory ended (653), from 5% to 3%, now from 14% to 3%. The drop was
  there before and is wider now. On the live board it is not harmless: of 31 such district-days 14
  closed and 17 opened late, and A would now say 28% in the evening (15% before) and 7% in the
  morning.
- **Warning days with almost no snow in the forecast read too high.** In Rhode Island and Ohio 403
  warning district-days had no snow or ice in the forecast. 21% closed; A said 34% on them and now
  says 46%. This season 75 district-days under a warning or an advisory with less than an inch
  forecast show 40% or more, most of them in California and Idaho, whose outcomes are not known.
- **More open warning days read 50% or more**, which is where the "high chance" push starts unless
  a person moved it: 152 of Rhode Island's 202 open warning days (2 before), 169 of 255 in
  Missouri's record. Of the warning days said at 50% or more, 70% closed in Rhode Island, 82% in
  Missouri and 79% in Ohio. Rhode Island's two numbers lean on the pandemic winter (above): at least
  93 of the 202 days were most likely days at home, so they make this look worse than it is.
- **Private schools take their class's new level with no forecast behind it**, as they took the old
  one: 25% on an advisory day and 57% on a warning day at a usual county, whatever the forecast has.
- **88 districts are held at 6 closings a winter** with no live label (none before): the most
  exposed ones, whose warning and cold levels come down a little with the hold (cold in 61 of them
  by up to 5 points; warning in 7, in California, by 1, by up to 3 with some amounts of snow, and
  with it their advisory days on much snow by 1 or 2). The registered limit was 100
  (`serve.capped_most`; 120 since Dec 29, 2026, when the cold starts brought the count to 118):
  the pass warns past it, and up to it the log line says how many. With the
  advisory level at 25% the national check leaves the live labels little room above: it holds that
  level to about 29%.
- **The second day of the file and the outlook** (in shadow) take the same levels. Nothing here
  tested the second day.
- **The shadow parts start from it too.** Each district's own part in shadow is fitted from the frozen
  chance, which is higher on alert days from here on, so its rows before and after are not alike.
  `lines.exposure_of` keeps 10% and 45%: they belong to that part's own registered rule.

**The first file at the new levels.** The levels move between two files with nothing changed in the
weather, and what a family reads says so, by the rules a refit has followed since November
("Previous chances on the morning a level moves", above): no day served from an advisory or warning
level in both files gets a new "Up from" on that file, private schools' days too, and one already
carried ("Up from 3% at 5 PM") stays only while the chance is still on the same side of it. Two gaps
in that rule were closed with this change. A Missouri record day keeps its 39% start while the
forecast begins to move it, so it is now held to the same rule (`serve._forecast`'s `follow`, and
the standing file's stamp where the day already followed the forecast). And a private school's level
is now seen to move from the schools' own days (`serve._moved_private`), for a storm in Missouri
alone, where no public district is served from a class level. What does react is a person's own
line: a school whose chance for tomorrow goes over 30, 50 or 70% that way sends its "high chance"
push once, by day only (the push waits out the person's quiet hours, 10 PM to 5 AM unless changed),
and a second one only where the first was already sent and the chance is 20 points higher. Its words
give tomorrow's chance and nothing about why.

**What the site says.** The How page says that the two starts were raised this winter, from 10% to
25% and from 45% to 57%, and why: Missouri's list, Ohio's list behind both, Rhode Island's behind
the warning start only, with its 12% of advisory days beside it. With the starts of a cold warning day
("Where an extreme cold warning day starts") and the most a very cold morning can start at ("A very cold morning with no warning", said only while that
rule is on) it is the only exception to that page's rule of naming no number that moves: it says what we did, so it stays true when live storms
move the starts after, and `test_why_steps.py` holds both numbers to `live_score.prior`. The page
also says that the limit on a day with no alert and the test step still work from the starts before
this winter's changes, and says of the class order only what the forecast does (it never lifts an advisory day
above a storm warning day), since the district above keeps 29% whatever the forecast. The panel's
line where a kind of day has no usual snow (the why's `fc` 8 or 9) now says that there is no usual
snow to compare with, where it said there were no past forecasts: with `fc` 9 there are some, but
no amount of snow balances its days. That line shows on one district's advisory days now
(Missouri's advisory days are on its record, whose why has lines of its own). The admin view says
that Snowlight (its name for A) starts at the new levels since Dec 22, that the test version (C) is
still on the old ones, and that earlier days keep the chance shown then.

**The A that C reads.** C was fitted on A at the levels before Dec 22, so it still reads that A, the
whole chain of it on alert days: the start, the usual snow solved at it, the class order, Missouri's
record days and floors, and the forecast's terms. The pass makes it beside the file by the file's
own steps (`serve.TrialReads`, one `day_call` for both), for every alert district-day, and never
publishes it. What C is compared with, on the board, by the switch rule and where the pass judges
where C may serve, and what it would take the place of, is A as published. C's fit, its rule, its
thresholds and its switch are untouched, and C on a pass's inputs is what it was before the change,
to the whole percent.

- The beside record is schema 3: `reads` lists `[k, a]` for every active district of the day, `a`
  the A that C read, beside each row's `a`, A as published. A file the pass made no C of its own for
  (the blend not ready, or made between the two issues' half hours) that the pairs job may still
  pair carries the reads alone, with `read.ready` false.
- The job makes C from the same `reads`, and each C file's row keeps it as its last value,
  `a_read`, which the in-season fits read; the rule and the boards read `a`. A C file from before
  has no `a_read`: C read its `a`. A record of schema 1 or 2 is of a file made at the old levels, so
  its `a` is what C read.
- A file made since `serving.reads_from` (Dec 22, 18:00 UTC) with no `reads` for it makes no C: it
  would otherwise read A as published, which it was not fitted on. It is asked for again and given
  up after two days, as any C that does not compute. A file made before the evening phase opens
  still gives C the file's own A.
- A pass whose forecast read fails keeps the last read's A for C as it does for the file. The last
  file holds only A as published, so the state keeps the other (`trial_reads`: the days the forecast
  moved, by the level they moved from). The first pass at the new levels takes it from the last
  file, which was made at the old ones.

**Going back.** Each Monday from Jan 11, 2027 the served levels and the ones before are scored on
the live board from Jan 4 on, Missouri out, with the same measures. Nothing is decided before 3
storms, 30 closings under an alert and 100 open alert district-days. The levels go back when the 90%
interval of the change in Brier is wholly above 0, or fewer than 70% of 20 or more days said at 50%
closed, or the plausibility check fails on a live build. On April 1, 2027, or after 30 dates with a
closing under an alert, the test is done once more on those days alone and said here. Going back is
one commit of three edits: `live_score.prior` takes the values `earlier_levels` holds (one model
then serves everything: `anchor.earlier_priors` gives none), `LIVE_SCORE_SHA256` with its dated
sentence, and the tests that pin today's levels. It is not a revert of the code: the C files made
since carry `a_read`, which the code before does not read.

**Going back: how it is counted (added Dec 24, 2026, before any of its days and before any code for
it).** The paragraph above stands as written and is changed in nothing. This settles what it leaves
open. No outcome was read for it.

1. **The rows that decide.** Every district that a C file holds at an issue (evening or morning) of
   a school day from Jan 4, 2027, outside Missouri, with an outcome by the live boards' own truth
   (docs/competitor.md, "Our side, and the truth"): the choice in use on the day the rule was
   written. One row a district and issue, each of weight 1. Every such row is under an alert class.
   *Now* is A as published (the C file's `a`), *before* the same chance at the levels before Dec 22
   (its `a_read`), both on the same rows. An issue whose C file does not hold both is left out for
   both: one made before Dec 22, or before the evening phase, where `a_read` only repeats `a`. The
   same measures weighted by schools stand beside, to be read only.
2. **The counts.** A storm is a climate region's days with such a district, its outcome known or
   not, at most one calendar day apart, as on the fair board. The 3 storms are storms with a scored
   row, and the 90% range draws those whole storms again, 2,000 times. The 30 closings and the 100
   open ones are district-days: a district once a day, a delay open. The days said at 50% are
   counted as the test of Dec 22 counted its 18: a district at an issue, by the chance now.
3. **When.** Whole weeks, through the last Sunday whose weekdays are all over for the trial's rule.
   A week is scored once and stands until the next one, so the answer moves once a week: on a Monday,
   or a day or two later where the list of the districts read on its Friday never came. Each week
   counts every row since Jan 4. While a floor is not met only counts are said, no Brier score.
4. **The last time.** "Those days" are the days of this check, from Jan 4 on, never pooled with the
   days the levels were admitted on. The last one is the 30th date with a closing under an alert, or
   Apr 1, 2027 if that comes first, and no later day is counted. If a floor is still not met then,
   nothing was decided and the levels stay.
5. **The fair choice, beside it.** The same counts and measures on the same districts and issues, by
   the fair board's choice and truth (`fair.py`, Dec 23; docs/competitor.md, "The fair board"). The
   boards' own choice takes in nearly every closing and few of the open days, so it favours any
   higher chance: it could hardly ever send the levels back.
6. **Which one decides.** The registered rows, unless the lead rules before Jan 4, 2027 that the fair
   ones do. Then the floors and both countable reasons are read on the fair rows instead.
   **RULING, to be filled in by the lead before Jan 4, 2027: none yet. Without one the registered
   rows decide.**
7. **To be read only, deciding nothing:** the same without the rows of Jan 4 to 8, as some districts
   may still be on their break; and by the fair choice each class's rows, storms, share closed and
   mean chance now and before. The class is read from the C file: a warning by its flag (lake effect
   snow in it), an advisory where there is no flag and the chance now is over the one before, and
   cold for the rest, as the cold level did not move. On the two issues made at the new levels so far
   (Dec 23, 2,262 rows, chances alone) that names the same class as our file on every row. (Since
   Dec 29, 2026 the row says its class itself, and cold rows are left out: the ruling below.) An
   advisory day of the few districts held at 6 closings a winter can read no higher than before, and
   is then counted as cold.

The third reason to go back, the plausibility check on a live build, is in the predict run's log and
in no count here, so a person must look there each time. Since Dec 28, 2026 a level at a national
limit no longer makes the check fail ("Room under the national limits"): the log then says the
levels were `shrunk` or districts `held back`, which is a warning to look at and not a `FAILS`.

**RULING of Dec 25, 2026, by the lead, before any of the check's days exists: the fair choice
decides.** The seven points above stand as they were written on Dec 24, and this fills the open line
of point 6. No outcome of a day the check counts was read for it: the first is Jan 4, 2027.

- *Why.* The boards' own choice takes in nearly every closing and few of the open days, so it favours
  any higher chance and could hardly ever send the levels back (point 5). A check that can only say
  "stay" checks nothing. The fair choice picks the districts before the day.
- *What is read on the fair rows.* Both countable reasons, the floors as registered (3 storms, 30
  closed and 100 open district-days: none is moved) and the 30th date with a closing, on which the
  check ends (point 4).
- *The registered rows stay beside it* with a verdict of their own, `wait`, `stay` or `back`, by the
  same rule and by the same floors counted on their own rows. It decides nothing. A choice short of a
  floor still says counts alone (point 3), whatever the other one says.
- *Where the two verdicts differ*, one of them still waiting counted as a difference, the run warns in
  a line of its own that names both.

It is one constant, `levels_check.DECIDES`, and it does not change once a day is counted.

**RULING of Dec 29, 2026, by the lead, before any of the check's days exists: rows of cold warning
days are left out of the check of the Dec 22 levels.** They start by a rule of their own since that
day ("Where an extreme cold warning day starts"), which moves them by up to 70 points. Neither set of
levels has anything to do with that, so in the check they would only hide what it asks. From then on
each row of a C file says its class
(`class`), and a cold one counts nowhere: not in the floors, not in the storms, not in either choice of
districts. A file from before it is read as it was, by point 7.

**Going back: how to read it and what to do (added Dec 24, 2026, with its code).** The code is
`snowlight/competitor/levels_check.py`, run by `competitor score`; docs/competitor.md ("Live, from
now on") says what the scoreboard's `levels` key holds.

1. **Read one line.** From Monday, Jan 11, 2027, open the newest run of the competitor workflow,
   step "Score the days that are over", and find `competitor: levels:`. Every run says it:
   - `WAIT (through <Sunday>), ...: 2 storms (3 needed), ...`: the fair rows are short of a floor, so
     nothing is decided. The levels stay.
   - `STAY (through <Sunday>), ...: Brier ...`: the floors are met and neither countable reason holds.
   - `GO BACK (through <Sunday>), ...: <why>. ...`, also a warning on the run's page: the levels go
     back.
   - Right after the brackets, what the registered rows say: `and by the boards' rows too`, or `but by
     the boards' rows STAY, which decides nothing` (or `WAIT`, or `GO BACK (<why>)`). Their numbers are
     in the line `beside it, the boards' rows, ...`.
   - Where the two differ there is a warning of its own, `the two choices of districts differ: the fair
     choice GO BACK (<why>), the boards' rows STAY. The first one decides: the levels go back`. Do
     what the first one says. `STAY` on the boards' rows beside `GO BACK` is what the ruling above
     expects, and no reason to wait. The other way round is odd, as those rows lean toward staying:
     look into it, but it sends nothing back by itself. A `WAIT` on one side alone is over once that
     side has its floors.
   - "the last time" in the brackets: the check has ended, and a last `WAIT` leaves the levels as
     they are. Write that result here.
   - `no week checked yet`, or on a Monday the Sunday of eight days before: the trial's rule still
     waits for a day of the last week (a Friday whose list never came is given up on Tuesday at
     10:00 UTC). Look again the next day.
   - `not scored`: the trial's part or the check failed. The line after it, where there is one, is
     the last good one.
2. **Then look for the third reason.** In the newest predict run's log, the step that runs
   `snowlight predict run`, find `predict: anchor plausibility:` and `predict: forecast adjustment
   plausibility:`. If either says `FAILS`, which is also a warning on that run's page, the levels go
   back whatever the line above says. `shrunk` or `held back` alone is no `FAILS`. The same two that
   start `predict: earlier levels:` are about the levels before Dec 22 and do not count.
3. **To go back, one commit of three edits, and the words the third brings with it:**
   - `pipeline/config/predict.yaml`, under `live_score.prior`, the values `earlier_levels` holds:
     `advisory: {target: 0.10, alpha_mean: -2.953, alpha_sd: 0.85}` and
     `warning: {target: 0.45, alpha_mean: -0.284, alpha_sd: 1.20}`. `cold` and `earlier_levels` stay
     as they are.
   - `pipeline/snowlight/predict/config.py`: `LIVE_SCORE_SHA256`, with a dated sentence there and
     one in the dated history above. `cd pipeline && uv run python -c "from snowlight.predict.config
     import PredictConfig as C, live_score_sha256 as s; print(s(C.load()))"` prints the new one.
   - the tests that pin today's levels. This is the long one, so make it before it is needed. With
     the first two edits alone, tried on a copy on Dec 24, 135 tests in ten files of
     `pipeline/tests/predict` fail: `test_retention.py` (1: the values and the sha256),
     `test_levels.py` (29: it compares the two sets of levels, so its config must then hold the
     higher ones itself), `test_first_read.py` (55), `test_anchor.py` (26),
     `test_forecast_adjust.py` (8), `test_snow_follow.py` (6), `test_trial_pass.py` (5),
     `test_alert_record.py` (2), `test_drill.py` (2) and `test_why_steps.py` (1). The failures
     looked at pin a number of the levels of Dec 22 or say that a second model is there; none was a
     fault of the levels before. The try took in about three quarters of that folder's tests and
     few of the other folders', so run the whole suite.
   - `test_why_steps.py` holds the How page's two numbers to `live_score.prior`, so the words change
     in the same commit: all that `web/src/copy-how.ts` says of the raised starts (held by
     `web/src/tests/copy-chance.test.ts`), and the admin view's line on Dec 22 in
     `web/src/copy-account.ts`.
4. **After going back**, one model serves everything. The line then says `the levels before Dec 22
   are served again; no longer checked`, and the key keeps its last block.

**Added Dec 24, 2026: both sides hold the lent floor.** Outside Missouri an alert day right after a
closing starts no lower than 32% ("The day after a winter closing in every state"). Both models are
built from that one setting, so where the levels of either are under it `a` and `a_read` both say
32%: such a row moves the change toward 0, and an advisory day so held is counted as cold (point 7
above; not since Dec 29, 2026, when the row says its class itself). Turned off
(`day_after_lent: "off"`), the floor would go from both together. The forecast
high's own floor ("The day after a winter closing, by the forecast high"), up to 49% in Kentucky, is in
both the same way.

**Proof.** The code as committed, run by its own pass (`cli._pass_file`, nothing patched) on the
stored inputs of four issues, two evenings and two mornings (Dec 11, 14, 15 and 17, 2026), beside
the code before it on the same inputs:

- all 72,908 chances of the issues' days, with their late starts, are the ones the test scored: 0
  differ. 2,292 of those cells have an alert and 2,205 of them moved.
- all 143,309 district-days with no alert in the four files are the same in every field: 0 differ.
- C on all 1,949 active districts is what it was: 0 differ in the pass, in its record and in the
  file the competitor job makes from them, where A as published moved on 1,862. The job's own C
  equals the pass's on every one.

**Tests.** `tests/predict/test_levels.py` holds the two readers of the earlier levels against models
the config of the day before builds: the days with no alert in every field, and the A that C reads
on every storm class, Missouri's record days, floors and days off, after failed reads and on the
first pass after the change, and that no alert day says it moved on that file. `test_trial_pass.py`
holds C the same on every pass of a story and that a failure in the second model never darkens a
pass, `test_trial_board.py` that a fit reads `a_read` and never `a`, `test_drill.py` that the storm
drill's days with no alert are the same, and `tests/competitor/test_trial_parity.py` the job's
side. The stage-1 bytes still hold: `world.before_dec_22` puts the levels back, and the drill's
story and the trial's passes then publish and freeze, byte for byte, what the code before stage 2
did. A test that pinned the old levels pins the new ones as strictly.

## The 24-hour forecast read (Dec 22, 2026: tried, not served, the result of a registered test)

**What was tried.** The forecast's part of a chance counts snow and ice from 9 PM the evening before,
so what falls in the afternoon and early evening is left out. The change counted the four whole
forecast periods from noon to noon Central instead, on alert days and on days with no alert, against
past forecasts counted the same way, with each district's usual snow solved again. **It failed, so no
chance changed: the read still starts at 9 PM.**

**The rule, and its result.** The arm, the sets, every gate and every guard were written down and
hashed before the first score, and it was scored once. The live board's outcomes were known by then,
so the two states' records decided. A negative change in Brier score is better; intervals are 90%, by
date in the records and by storm on the live board.

| What was asked | Result | Limit | |
|---|---|---|---|
| Change in Brier, the two states equally, the level of each class taken out (11,510 district-days: Rhode Island on 63 dates, Missouri on 53) | +0.0010 (-0.0042 to +0.0058; with a second seed -0.0040 to +0.0060). Rhode Island +0.0022, Missouri -0.0002 | upper end below 0 | **out** |
| The same with the level left in | +0.0019 (-0.0041 to +0.0073) | at most 0 | **out** |
| Open warning days said at 50% or more, per 100 | Rhode Island 75.2 to 72.8; Missouri 66.3 to 68.6 (169 to 175 of 255) | 2.0 more | **out** in Missouri, by one day |
| Closings caught at 50%, and at 25% | 41.5% to 36.5%; 82.7% to 79.6% | 1 point fewer | **out**, both |
| Order inside a day (log-likelihood a district-day, higher is better) | +0.0024 (-0.0025 to +0.0078; second seed -0.0024 to +0.0077) | at least 0, lower end at least -0.005 | in |
| The live board this winter, Missouri out (2,192 rows, 25 storms) | -0.015 (-0.047 to +0.003) | at most 0 | in |

Every other gate and guard that was judged held (the words are judged on a build, and there was none).
A failure here says "not shown", not "shown to be wrong".

- **On the live board it looked far better, and that did not count for it.** Closings caught at 25%
  went from 218 to 364 of 489 and the chance that a day that closed stands over one that did not, on
  the same day, from 0.69 to 0.85. Worked out after the score, so it explains and tests nothing:
  nearly all of that is one storm, Dec 15. Without that day the change in Brier is +0.0020, worse.
- **Why it lost**, worked out after the score too: the usual snow is solved again on 24 hours, so a
  storm that falls only after 6 PM Central is held against a bigger usual and reads lower. In the
  records most such warning days closed.
- **Days with no alert.** Over all 28,778,977 of them in eight winters each zone's average moved by at
  most 0.0135 points, inside the limit of 0.02, which was ruled before the score to be over every such
  day. Over the 751,809 with snow or ice in the forecast alone, every zone moved by more than that:
  Central -0.15 points, Mountain -0.30, Pacific +0.34, Eastern +0.25, Arizona +0.70 (the nation +0.09,
  from 5.45% to 5.54%). The change should not be read as one that leaves those days alone.

**A steeper advisory day, tried a second time.** It is the third candidate of the table above in "The
levels of Dec 22", with the clause that stopped it there eased before any score. It is out again, by
another guard and with no outcome read: it lowers days with no alert. The Eastern zone's average falls
by 0.0326 points (Mountain 0.0273) where 0.02 is the limit, and by 0.0247 on top of the 24-hour read,
and the days with no alert at 25% or more go from 7,329 to 4,212. A no-alert day may not read over the
same district's advisory day, and the steeper rise makes that advisory day read lower on middling
snow. Whether it sorts advisory days better was never computed.

Neither change may be scored again on these days. A change that failed may come back only under a new
registered rule, on live days from Jan 4, 2027 that no change was scored on.

## Levels raised by a state's own record (Dec 23, 2026: tried, not served, the result of a registered test)

**What was tried.** The share of schools that close on the same kind of alert day differs a lot from
state to state, and our starting levels hardly do. The change learned a level for the state and for
each district from the winters before, for advisory days and for storm-warning days, and used it
only where it was higher than ours. An advisory could rise only on a day when at least 30% of the
state's districts were under a snow alert. **It failed, so no chance changed.**

**The set.** North Dakota's own school calendars, 2016-17 to 2025-26 without the pandemic months: the
state sent them on request, and no model had read them. The labels were built and sealed by a lane
that saw no chance, a reader from outside checked 57 days blind, and one fault found that way was
repaired first (a "storm day" that stands alone in the state is mostly a day kept in reserve). The
plan and its hash came before the one score. A second count from the plan's words gave every number
of the rule again.

**The rule, and its result**, over eight winters, each learned from the winters before it. A negative
change in Brier score is better; intervals are 90%, by storm, and no storm counts for more than one
day of the whole state.

| Each kind of day alone | Advisory (5,875 district-days, 89 storms) | Storm warning (3,546 district-days, 44 storms) | Limit |
|---|---|---|---|
| Change in Brier | +0.00005, **out** | +0.0012, **out** | at most 0 |
| Its upper end | +0.0001 | +0.0022 | at most +0.005 |
| Winter storm warnings, blizzard warnings | does not apply | +0.0012 and +0.0013, **out** | at most 0 each |
| Chances of 50% or more that were right | 2 of 19, too few to judge | 46.2% (upper end 55.6%) | upper end at least half |
| Mean chance against the share that closed | 23.1% against 6.1%, **out** | 50.7% against 41.6% | at most 10 points over |

Both kinds are out, so nothing ships, in North Dakota or in Ohio, which would have followed it.

- **Why it failed.** By its own calendars North Dakota closes less often than we say, on both kinds of
  day and in every winter, so there was nothing for a state's level to raise. Only single districts
  rose, 30 advisory and 297 warning district-days, and those chances got slightly worse.
- **It does not show that raising fails** in a state that closes more often than we say: that was
  never put to the test here.
- **The calendars may miss closings.** A school that never entered its lost days reads as open, so the
  shares above lean low. About one district-day in five could not be judged and is left out.
- **A level that may also fall was only reported, and it is no result.** It would have been better here
  (-0.022 to -0.028 in Brier, by two ways to read its rules). It needs its own registered test, on
  another state's calendars.

No level may be scored again on North Dakota's snow-alert days. Its days under a cold warning alone
were never read.

## Levels by place, and by Illinois' own record (Dec 23, 2026: tested, nothing served, the result of a registered test)

**What was tried.** Two changes, on advisory days and on storm-warning days. *By place:* raise a
district's start where it gets few alerts and lies outside built-up country, by a rule learned from
Ohio, Rhode Island and Missouri. *By its own record:* learn a level for the state and for each
district from the winters before, up or down. **No chance changed.**

**The set.** Illinois' public school calendars, 2016-17 to 2025-26 without 2020-21: 849 of 911 districts, 26,374
known district-days with an alert, in 65 advisory and 25 warning storms. They were read and sealed by
a lane that saw no chance. The plan, its hash and every limit came before the one score, and a second
count with other code gave all 314 numbers again. A change in Brier score below 0 is better.

| | By place | By its own record |
|---|---|---|
| Advisory days raised | +0.0404, **out** | -0.0083, stands (397 district-days) |
| Advisory days lowered | not tried | -0.0154, stands (17,136 district-days) |
| Warning days raised | +0.0274, **out** | +0.0033, **out** |
| Warning days lowered | not tried | 3 storms, too few, **out** |
| Advisory days together, after the first winter | | -0.0131 (95%: -0.0185 to -0.0079) |

- **By place is out.** On the advisory days it raised it said 39.8% and 19.5% closed; on warning days
  81.1% against 61.1%. The order of the places was right, the levels were far too high. The plan's
  words for it are "not shown", for the file may lack closings, so it is no proof against the idea.
- **By its own record passed, and still nothing is served.** Its gain is in the lowering, and a lower
  start may be served only when enough closings posted elsewhere are on the state's file. 261 were
  looked up before the score and 221 were on it, one fewer than the 85% asked. What was left, raises in 37
  districts, is not shown to be better than today (-0.00015, 95%: -0.00045 to +0.00012; worked out
  after the result was known), so it stays out too.
- **What it says about today's chances.** On Illinois' advisory days we start at about 25% and the
  file has 13% closed; on warning days we say 59.0% (the days by place would raise) and 61.1% closed.
  It is the second state, after North Dakota, whose calendars close less on advisory days than we
  say. Both files lean to open, so this alone lowers nothing.
- **Built-up places** closed on 5% of advisory days and the others on 20%. Part of that gap may be
  closings the file misses, and none of it says anything about one city's own level.

Neither change may be scored again on these days.

## Where an extreme cold warning day starts (Dec 29, 2026: served, a ruling and one look, not a sealed proof)

**What changed.** A day under an extreme cold warning started at about 10% everywhere but Missouri
(5% to 12%). Where such days are rare that was far too low: on those of Illinois, Ohio and Missouri
about 8 in 10 schools closed or went remote. Such a day now starts by how many of them the place gets
a winter (`pipeline/snowlight/predict/cold_start.py`; `config/predict.yaml`, `cold_start`):

| Extreme cold warning days a winter | A first such day | The day after a day with no school |
|---|---|---|
| Up to 0.8 | 80% | 96% |
| 0.9 | 72% | 92% |
| 1.0 | 64% | 87% |
| 1.1 | 56% | 79% |
| 1.3 | 40% | 59% |
| 1.5 | 27% | 39% |
| 1.8 | 14% | 17% |
| 2 or more | 9% | 9% |
| North Dakota, every district | 9% | 9% |
| Missouri | 77%, its own record, not moved | 96%, its own record, not moved |

The last column is for a day with no school that had no winter alert itself. Where it had one, no alert
day after it starts under 32% (up to 49% by its forecast high: "The day after a winter closing in every
state"), so there the 9% and the 17% read 32% or more, as before.

The numbers hold where it is forecast to feel like -5 F or colder at 7 AM. **This is a ruling on
records that were already read, and one look at one more state. It is not a sealed proof, and no page
may call it one.**

**Decided before the look.** The plan, with every number of the rule but North Dakota's, was written
and signed before the outcome of any cold day in North Dakota was read.

- *Where 80% and 96% come from.* First days are days with no cold warning in the 4 days before and no
  closing on the last school day, and not forecast to feel warmer than 0 F at 7 AM. Not every one was
  forecast under 0 F: a day with no forecast on file stayed in (498 of the 1,188 strict first days in
  Illinois, 30 of 525 in Ohio, 183 of 431 in Missouri; without those the 80.8% below would be 84%). Each
  state's cold spells count nearly alike, and each state counts the same. *Strict* leaves the doubtful
  days out. *Loose* counts them as days with school. Days with school at home count as days without
  school.

  | Share with no school | Illinois | Ohio | Missouri | All three |
  |---|---|---|---|---|
  | First days, strict | 95% | 93% | 87% | 92% |
  | First days, loose | 89% | 61% | 67% | 73% |
  | The day after a closing, strict | 98% | 98% | 97% | 98% |
  | The day after a closing, loose | 98% | 97% | 93% | 96% |

  The middle of 92% and 73% (on the log-odds, as all below) is 84%. Averaged over the doubt about a
  state nobody has read, it is 80.8%, served as 80%. After a closing the same gives 96.7%, served as
  96%, the number Missouri's own record has.
- *Up to 0.8 days a winter it is flat*, because inside the three states nothing fell with the number
  of such days. From 2 days on it is North Dakota's number. Between them runs a straight line.
  Nobody has counted there, and the file says so (`rests: between`).
- *A run of cold days.* Where school was held on the cold day before, the next one starts lower: 80%,
  52%, 37%, 28%, 23% where they are rare; 56%, 34%, 24%, 19%, 16% at 1.1 a winter; 9%, 6%, 5%, 4%, 4%
  in North Dakota. It is what is left of the districts that would have closed (`lean`, a spread of 2.0
  on the log-odds). Two cold days belong to one run when they are at most 4 days apart (`run_gap`).
- *How cold it feels.* The start counts in full at -5 F or colder at 7 AM, not at all at 15 F or
  warmer (the day then keeps the 5% to 12% it had), and in between in a straight line: where such days
  are rare 62% at 0 F, 41% at 5 F, 22% at 10 F. The last forecast read for the morning counts. With no
  forecast read the day keeps what it had. A later day of a run never reads more on a warmer morning than
  on a colder one: where the run's own number is under what the day had, the day takes it at any feel
  (North Dakota's 6%, 5%, 4%, 4% against the 6% or 7% of before).

**What the look said** (once, Dec 29, 2026; counted again by a second program, equal; state counts only).
North Dakota's own school calendars, winters ending 2017 to 2026 without the days of March 2020 to May
2021: 4,499 school days of 168 districts under a cold warning alone, 45 dates in 21 cold spells. Open
2,983, a late start 85, closed 207, at home 32, not known 1,192.

| Kind of day | Strict: days, no school | Loose: days, no school |
|---|---|---|
| First days | 1,847, 5.6% | 2,212, 4.7% |
| After a cold day with school held | 1,015, 5.3% | 1,339, 4.1% |
| After a closing | 308, 25.6% | 308, 25.6% |
| The day before not known (left out) | 137, 2.2% | 189, 1.1% |

- *Schools there rarely close on a first extreme cold day.* With the spells nearly alike the share is
  5.2% strict and 4.1% loose. The house rule for a state's own number (spells over spells + 4 of the
  way from the 80%) makes that 8.9%. 80% fits the state very badly: a Brier score of 0.609, against
  0.049 for the start before.
- *9% is no better there than the 6% it replaces.* It is a little worse (0.0033 with the spells alike,
  0.0036 with the days alike), inside the 0.01 the plan allowed. It leans up on purpose: calendars miss
  about one closing in seven.
- *The day after a closing got no number of its own.* The rule gave 34%, and held out spell by spell
  that was worse than the start before by 0.0392, over the limit. So it takes the first day's 9%, or the
  floor of "The day after a winter closing in every state" where that is higher.
- *Printed, and it decided nothing:* after one, two, three and four cold days with school, 42 of 742, 10
  of 173, 1 of 43 and 0 of 23 had none. One winter carries most of the closings: 65 of 294 first days in
  the one ending in 2019, 38 of 1,553 in all the others.

No outcome of a North Dakota cold day may be scored again for a change of these numbers. Its days under
a snow alert stay closed too ("Levels raised by a state's own record").

**By state**, a first cold day at -5 F or colder, before any live label. The mean of the districts with a
count of their own, then the lowest and the highest; *before* is the mean of the class level. A district
without one (most are charter districts) takes its county's: with those Minnesota's mean is 58%. The
limit of 6 closings a winter is not in the table: with it Montana's mean is 60% and Colorado's 77%.

| State | Before | Now |
|---|---|---|
| North Dakota | 6% | 9% |
| Minnesota | 8% | 52% (9% to 80%) |
| South Dakota | 8% | 55% (9% to 80%) |
| Nebraska | 8% | 61% (9% to 80%) |
| Montana | 9% | 61% (9% to 80%) |
| Iowa | 8% | 70% (22% to 80%) |
| Bureau of Indian Education | 11% | 71% (9% to 80%) |
| Wyoming | 9% | 72% (40% to 80%) |
| Idaho | 11% | 75% (9% to 80%) |
| Colorado | 10% | 78% (33% to 80%) |
| Kansas | 9% | 79% (56% to 80%) |
| Wisconsin | 10% | 80% (72% to 80%) |
| Every other state but Missouri | 10% to 12% | 80% |

**How it can be wrong.**

- *It could fairly be anything from 65% to 90% where such days are rare.* Of the 2,144 first days in
  the three states 2,087 come from two winters. Without one winter at a time the number is 71% to 85%;
  with the winters drawn anew it is 66% to 88%.
- *A state nobody has read can be another North Dakota.* The number of cold days a winter is all the
  rule knows of a place. Kansas, Wisconsin or New York may close less than the three states, or more.
- *Between 0.8 and 2 days a winter the line is a hedge.* Two ends were read and nothing between.
- *A run rests on the spread alone* outside North Dakota, where the shares it gives are close to what
  was seen (6%, 6%, 2%, 0% against 6%, 5%, 4%, 4%).
- *Late starts* keep their 11% of the days with school. None of this looked at them.
- *Private schools* take the number at their county, Missouri's too. No record of them stands behind it.
  A run of cold days does not lower it: nothing proves that such a school held classes.

**The rest of the rule.**

- *A true first day* has no cold warning day in the 4 days before it, each of them known by its class
  (the pass's own 9 PM classes), and no closing on the last school day. A snow day earlier in the week,
  with school since, leaves it one (`cold_days.py`).
- *A run needs proof.* School counts as held on a cold day only by the proof the site already asks for:
  the district shows no closing taken back, and either enough of its schools show a late start, or a list
  that was read whole shows next to none of it (`display`). A day most districts have off proves nothing.
  What is not known adds nothing: the start stays where it is.
- *After a day with no school* the start is a floor: never under the day's first-day start, nor under
  the floor of 32% or the high's number.
- *Two alerts.* Where a stronger alert (a storm, ice or blizzard warning) or a winter advisory is out for
  the same day, the day starts at the greater of the two starts. If that is the cold's, its base says so
  and names the other alert. If it is the other alert's, the day is that alert's day as before, forecast
  and all.
- *The forecast's snow and ice* raise no cold day, as before.
- *The rule of 6 closings a winter* reads the new starts, so a cold start can be held a few points lower
  where a district gets many alert days. 70 districts have an advisory or warning day held 1 to 4 points
  lower too (39 in Montana, 27 in New York, 4 in Colorado). **What the forecast may do on a snow day is
  settled as if the cold days still stood at the class level** (`Anchor.without_line`,
  `serve._before_line`): no district loses the forecast's adjustment because of its cold days. Counted
  with the cold starts, ten districts (nine in New York, one in Montana) would have lost it, some with
  half their chance on a day of heavy snow. The price: the days off of those ten can add up to 6.05 an
  average winter, forecast and all, where the limit is 6.
- *Live days move the line.* Only true first days that felt like -5 F or colder teach it, each at its own
  place on the line, with a spread of 1.3 (`alpha_sd`). It is one number for the whole country. In
  made-up storms of 60 districts in 20 markets, 80% becomes 77%, 41% and 1% after 1, 3 and 8 storms in
  which nobody closes, 78%, 62% and 24% where a fifth close, and 81%, 90% and 99% where nine in ten do.
  What a cold day was served with is kept beside its label, in `reads/cold/<day>.json` (private: it names
  districts).
- *The trial (C)* puts no step on a day that starts here, so on it C is A: both sides of its board get the
  same chance, and where such a day starts moves neither ahead. Its fits still learn from these days, with
  the A they read before (`earlier_levels.cold`, still 10%).
- *Not moved:* Missouri, on any kind of day; every day with no alert; the limits on days with no alert;
  the level of an advisory or a warning, at a national limit too ("Where cold days start stays out of
  it", above); the outlook's shadow, but for its cold days.

**With the states' own records** (each district's own part and a state's own level, "Each district's
own history" below). Those are about snow and ice alert days only, so neither has a number for a cold
day, and neither moves one:

- *North Dakota's own number for cold days is the 9% above* (`cold_start.states`), and Missouri's is its
  record's. A state's own level or a district's part is never put on top of them.
- *With a winter advisory or a storm warning for the same day* the greater of the two starts counts, as
  everywhere. The storm's is then the state's own level where that is on, with the district's part in it.
  So a first advisory day in Ohio that is a cold warning day too starts at the cold's 80% where such cold
  is rare, and at the state's own 47% or so on a morning that will not feel that cold.
- *The rule of 6 closings a winter* counts both. A district that would go over it with its state's own
  level beside its cold starts keeps the class level, and the log says how many do. A district's part
  stops short of 6 in the same way.
- *What the forecast may do* on such a district's snow days is settled with its cold days at the class
  level, as for every other (`serve._solved_again`).
- *"Up from"*: from a state's own level to a cold start, or back, the alert is what changed, so the day
  says what its chance was.
- *The frozen record* keeps the chance without the part (`prb`) on a day whose advisory beside the cold
  gave the chance too.

**What the file says.** Such a day's base is a kind of its own, `cold_start`: `points`; `rests`, what the
number stands on (`three_states`, `between`, `often`, `own` for North Dakota itself, `winter` for a number
set by hand); `run`, the cold days in a row with school held; `after`, no school the day before; `felt`
where the start does not count in full (`part`, `none`, `unread`); and the day's `weather`, or the
stronger `alert` beside it. Every other field is as it was, and the kind is new so that a reader from
before it shows the chance and says nothing of where it starts: the iPhone app's reader leaves a base it
does not know out. A chance that changed only because of the new rule gets no "Up from".

**What the site says.** `web/src/data/forecast-detail.ts` reads the base, and leaves the whole reason out
where it does not know one of its values. The panel (`coldView` in `web/src/app/steps.ts`, the words in
`web/src/copy-chance.ts`) then says the cold warning, one sentence of where the number comes from, and how
many such days the place gets a winter (from the standing file; without it, only that they are rare or
common):

| `rests` | The sentence beside the number |
|---|---|
| `three_states` | "We look at Illinois, Ohio and Missouri. Schools there closed or went remote on about 8 in 10 days like this." |
| `between` | "We don't know yet how often schools close on such days here." |
| `often` | "Schools in North Dakota get many of them and rarely close for one." |
| `own` | "Schools in North Dakota rarely close for one." |
| `winter` | "We set this start by what schools in this state did this winter." |

A day after a day off says the share after a closing ("more than 9 in 10"), a run of cold days says how
many of them had school, and a morning that will not feel that cold, or was not read, says that instead.
A start this winter's days or the limit on days off moved by more than 5 points says that it is lower or
higher than the share right before it. The How page has a section of its own, "Cold warning days", with
the 80%, the 9%, the span the 80% could be in (65% to 90%), and what nobody has counted.

"Districts like yours close on 8 in 10 such days" may be said of no place that has no record of its own.
What is true: in Illinois, Ohio and Missouri, schools closed or went remote on about 8 in 10 such days.
Where the file says that a cold warning is over (`why.alert_over`), only the cold warning is said to be:
the file does not tell whether a stronger alert beside it is.

**The switch.** `cold_start.serve: "off"` puts everything back: every cold day starts at its class level
again, and the served file is the same byte for byte as from the code before
(`test_cold_start.py`; checked on the whole directory for eleven kinds of night). It counts from the next
predict run. What was kept meanwhile stays in the private record and is not read.

**The stop rule** (Jan 4 to Mar 31, 2027; signed with the plan). The lead looks on each school day with a
cold warning, once the morning's lists are read (after 17:00Z). If a state has 100 or more known
district-days on true first days, and under 30% had no school where we said 50% or more, its cold start is
set by hand the same day to the middle, on the log-odds, of our start and what was seen. The same upward:
over 70% without school where we said 30% or less.

- *What prints it.* `predict learn` says one line a state on every run, `cold start: IL: 120 known
  district-days on first cold days, 12% with no school; ...`. Where the rule is met the line is also a
  warning on the run's page and names the number to set.
- *Setting it.* A person writes it in `cold_start.by_hand`, for example `{il: 0.55}`: the mean of the
  state's districts on a first day. The whole state moves by one step on the log-odds, runs and days
  after a closing too, and its days say `rests: winter`. `{}` is none. Missouri is never set here.
- *Two readings.* The 100 days are all the state's known first days. The line also says how many of them
  were said at 50% or more, so a rule met by a handful of them is seen as that.
- *Low for the morning, not for the start.* Days said at 30% or less only because the morning was warm, or
  its forecast was not read, can meet the rule where the start is already as high as what was seen. The line
  then says that, and names no number.

**The check of the levels of Dec 22** leaves these days out, by a ruling made before any day it counts:
"Rows of cold warning days are left out of the check of the Dec 22 levels." Each row of the trial's file
says the day's class from now on (`class`, docs/competitor.md), and a file from before it is read as it
was. `serve.capped_most`, the number of districts held at 6 closings a winter past which a pass warns, is
120 (100 before): the real build holds 118 with the cold starts (96 districts and 22 private schools) and
88 without (78 and 10).

**What holds it.** `test_cold_start.py` (the line and its edges, the switch, two alerts, private schools,
the limit), `test_cold_days.py` (runs, proof, holidays, what teaches, the stop rule),
`test_levels_check.py` and `test_trial_parity.py` (the class of each row), and the storm drill's
`extcold` story. `test_why_steps.py` holds every number the site's two pages name to `cold_start`;
`forecast-detail.test.ts`, `steps.test.ts` and `copy-chance.test.ts` hold the reader and the words.

## A very cold morning with no warning (built Dec 30, 2026)

A morning that feels far below zero can close schools though no extreme cold warning is out. Where such
cold is rare, the plain chance of such a day, 1%, is far too low. `config/predict.yaml`, `cold_morning`
(one switch, on) gives such a morning a start of its own
(`pipeline/snowlight/predict/cold_morning.py`), from how rare that cold is there and how cold it is
forecast to feel at 7 AM. It leans on the cold warning rule above (its cap, its run rule), so with
`cold_start` off it is off too.

| School mornings a winter as cold as this one or colder | With a cold weather advisory out | With none |
|---|---|---|
| Up to 1 | 56% | 10% |
| 1.5 | 33% | 7% |
| 2 | 20% | 5% |
| 3 | 9% | 3% |
| 4 | 5% | 2% |
| 6 | 2% | 1% |
| 8 or more | 1% | 1% |
| Illinois, up to 1 | 43% | 8% |
| Ohio, up to 1 | 61% | 11% |
| Missouri, up to 1 | 62% | 11% |
| North Dakota, every district | 1% | 1% |

- **Where the numbers come from.** The rule and how it would be judged were written and signed before the
  one look at the records of Illinois, Ohio and Missouri, on Dec 29, 2026. The states with a record have
  their own number; everybody else has the number that fits all three best. That number is not firm: it
  hangs on two mornings, Jan 30, 2019 and Jan 21, 2025, and on nearly all of them an advisory was out.
- **With no advisory out it is half as strong** (half of the way from 1%, on the log-odds). That is a ruling
  made after the results were known: of 814 such mornings on which the full number said 10% or more, 27
  closed. It only takes away. An advisory that could not be read counts as none.
- **How cold.** The numbers hold where it is forecast to feel like -10 F or colder. From 5 F on nothing is
  added, and between the two the start comes in on the log-odds: at -5 F a cold that comes once a winter
  starts at 20%, at 0 F at 5%.
- **Between the counts.** The three counts stand at -4, -14 and -24 F, the usual feel of their steps, with
  straight lines between them.
- **Near a state line** the numbers of Illinois, Ohio and Missouri run into the next state's over 50 km on
  each side, half and half at the line, by how far the nearest district of the other state is.
- **Never over a cold warning.** The start is at most what a first extreme cold warning day would start at
  in the same place on the same morning.
- **A cold spell.** Each earlier morning of the spell (at most 4 days apart) that felt 5 F or colder and on
  which school was held lowers the next one, by the run rule of the warning days, each with the start it
  had. A cold that comes once a winter, day after day: 56, 34, 24, 19, 16% with an advisory out, 10, 7, 5,
  5, 4% with none.

A number of the block is a ruling. Down may be done by hand under this winter's watch: `strength` for
every state's mornings without an advisory, or `by_hand` for all of one state's (`{il: 0.5}` keeps half of
its number's way). All the way down is 0.01, as the settings refuse a 0: `by_hand: {il: 0.01}` puts
Illinois down to 1%, with an advisory out and without (the next state's districts near its line keep
theirs), and `strength: 0.01` puts every state's mornings without one there. Up only by a new plan. Nothing
learns them.

### Is a cold weather advisory out?

`pipeline/snowlight/predict/cold_advisories.py` answers it for each district's day, by the rule an alert
has for its class: in effect between 6 PM the evening before and 9 AM, local time, over at least half the
district's schools. The wind chill advisory, its name before October 2024, counts the same. A school under
a cold warning counts with the advisory's, as every class counts a stronger one, and as the numbers were
found: a district with 45% of its schools under each has an advisory day, where neither alone would make
it one. Over 12 very cold days of past winters that was 3 district-days in all. An advisory makes no class
and starts no extra pass, so it waits for the next :07 or :37.

An advisory that runs to 8 AM leaves the feed at 8, while the morning it was out for goes on. So the
pass keeps each one by zone for 30 hours, in its private state (`cold_advisories`, only with the switch
on). What left the feed counts on only where it was really out for the morning:

- it reached the end it stated, or its office said that it was about to run out;
- or it was under way when it was last seen, from 5 AM of the day itself: schools had decided by it. It
  then counts for that day alone.

Any other one that is gone before its stated end was taken back and counts for nothing, whether or not
anybody saw the cancel (the feed never holds one), and so does a zone that an update leaves out. One last
seen more than 90 minutes before its end (our own reading had a gap) counts as none, as one that cannot
be read does. An update of an advisory under way gives its own time as the start, so the first start is
kept.

### The mornings before

A day's morning is gone from the forecast once it is over, and where no warning was out nothing else kept
how cold it felt. So with the switch on every pass keeps, in its private state (`cold_mornings`), the last
feel it read of each district's morning, for its own days and 14 days back: at most 24 KB for a day that is
very cold everywhere, under 1 KB for a mild one. A read that fails keeps the last. It keeps the time of the
last uploaded file too: a day whose feel that file's pass did not have moves for a first read or a switch,
not for its weather, and says no chance before.

`pipeline/snowlight/predict/cold_spell.py` walks back from each very cold morning one school day at a time,
up to four days (`cold_start.run_gap`) before the earliest cold morning so far. A morning counts as cold
where it felt 5 F or colder, or had a cold warning; a closing ends the spell. It lowers the next one only
where school is known to have been held:

- **by the district's own list**, the rule of the cold warning days (the learn step now reads the lists of
  these days too);
- **or by its neighbors'**, where it has no list: at least 5 districts within 50 miles that were in such
  cold that morning are known, and at least 8 in 10 of them held school.

A morning nobody knows of lowers nothing and ends nothing. Each one that counts does so with the start it
had: a warning day's own, else the number above. A cold warning day itself keeps its own rule to the byte,
and only earlier warning days count in its run.

A private school takes the morning of the nearest public district with a forecast, but for the word that
school was open, which nothing shows of it.

Any failure here leaves these mornings at the chance they have without the rule, and one of the
advisories' part alone leaves them as with none out; the pass's log says so.

### As served

`serve.forecast_file` makes each day by every other rule first, then compares: the day is served from its
very cold morning only where that gives more, in whole points (`serve._or_very_cold`). The two are never
added, and no number ever falls. So a day with snow in the forecast, a snow alert's day, and the day after a
closing each keep their own number wherever it is the greater. With a cold weather advisory out and both
the same (1% where such cold is usual), a day with no reason of its own names the cold too, so the page can
say that the advisory is out. The late start keeps its share of the days with school. A day with an extreme
cold warning keeps its own rule, a day a school said it is open stays at 1%, and the chance the trial reads
(`TrialReads`) knows nothing of these mornings.

The why's base is a kind of its own, `cold_morning`:

| Field | What it says |
|---|---|
| `points` | the chance |
| `feels` | how cold it is forecast to feel at 7 AM, in whole degrees F |
| `often` | on how many school mornings a winter it gets that cold there or colder, 0 for under half a morning; none above 0 F, where nobody counted, and below -24 F only the 0 |
| `own` | the number is the state's own (Illinois, Ohio, Missouri, North Dakota) |
| `out` | a cold weather advisory is out (`advisory`), came out since the chance the day shows as its last (`new`), or was out, is over and still counts (`over`) |
| `open` | how many days before school was last held on a morning as cold as this one (at most 3 degrees warmer) or colder, by the district's own list |
| `without` | what the day would read without the cold, where no advisory is out now: phones go by it |
| `alert`, `weather` | a snow alert is out for the day too; it then says nothing of `own`, `out` and `open`, for room |

An older page that does not know the kind shows the chance with no reason under it. An older pipeline reads
such a file as none, so **the code goes out before the switch**: first everything with the switch off, then,
once the forecast job runs on it (its log names the commit), the switch alone. On the way back turn the
switch off; never put older code back while a file with such a day is up.

**What the chance was.** "Up from" is said as on any other day where the weather moved it: colder air, an
advisory that came out, a warning in its place. A day that moves onto such a start or off it shows no new
one where the last file's pass did not know its feel, or was made with the rule off: that is a switch, a new
version or a first read, not the weather.

**Private schools** say what the district next door says. Their days share one table of at most 9,000
outlooks: where it overflows they say it with no `often`, then with no `feels` either, before anything else
is left out. `serve.possible_outlooks` counts these days without the two. The list of all that could ever be
named is then longer than the table (15,429 with the model of Dec 30, 2026, against 7,809 without these
mornings), so that last step no longer proves by itself that every table fits. One evening names far
fewer (2,298 at most below), and one over 9,000 would leave the private schools out of the file, never a district.

### What it moves (four evenings, run on Dec 30, 2026)

The whole pass over all 18,227 districts, with the rule off and on. Real were how cold each district was
forecast to feel (the history's codes, in steps of 10 degrees) and where a cold weather advisory or a cold
warning was out; made up were the degree inside each step and where it snows. No closing was read.

| School morning | Move, 8 PM, no advisory yet | Move, 9:30 PM, advisories out | At 10% or more | At 30% or more | The highest |
|---|---|---|---|---|---|
| Jan 21, 2025 | 6,339 | 6,675 | 3,084 | 1,771 | 62% |
| Jan 30, 2019 (most of the cold under a warning) | 845 | 870 | 699 | 114 | 61% |
| Jan 20, 2026 | 2,743 | 2,853 | 885 | 449 | 61% |
| Jan 30, 2024, in a mild week | 18 | 18 | 0 | 0 | 4% |

No chance of a day without school is lower with the rule on, for a district or a private school. The chance
of a late start goes down where the other goes up, by at most 4 points: it stays the same share of the days
with school. With the rule off every file and every frozen day are those of the code before it, byte for
byte. The file of Jan 21, 2025 is 10.2 MB, against 9.2 MB with the rule off, and names 2,298 outlooks at most.

### What is kept to judge it, and what never learns from it

- **The frozen record** ("The frozen record", `cm`) keeps every such morning from the first pass with the
  switch on, served by the rule or not, under a cold warning or not. The start is kept as if an advisory
  were out, so any other strength can be worked out later from the same rows. Where the rule serves the
  day, the row has no chance before rounding (`pr`, `qr`) and none without the district's own part (`prb`),
  and `v` is null: every fit and score that reads those leaves the day out, by the rule each already has for
  a day it cannot read.
- **The trial** ("The trial on the passes") never sees it. The chance it starts from is the one without the
  cold, and where the cold gives the greater one the pass shows the plain page's words and no step of C, so
  the day is no active one. A snow alert's day the cold took over leaves the trial for that pass too.
- **The boards** score what was served. A very cold morning with no snow alert is a day with no alert
  there, a cold weather advisory out or not (docs/competitor.md).
- **Nothing learns from these days this winter**, neither the class levels, nor a district's own part, nor
  this rule itself.

### What the site says

Under the chance, in this order, each line only where its case is there (`chanceFormat.plain.headline.coldMorning`,
`web/src/copy-chance.ts`; the reader is `web/src/data/forecast-detail.ts`):

1. the watch, or the alert that starts too late for the day, as on any other day;
2. "A winter advisory is out for Tuesday. But the cold sets this chance.", where a snow alert is out;
3. "It will feel like 14 degrees below zero at 7 AM.", or "It will be very cold at 7 AM." where a full table
   left the feel out;
4. "A cold weather advisory is out now." under a chance that just went up for it, "A cold weather advisory is
   out, not a warning." else, or "A cold weather advisory is out for that day." while another winter alert is
   out too (a cold warning until noon today, say; the file does not say which). Once it is over: "A cold
   weather advisory was out. It is over now, but it still sets this chance.", of no day, as one that ended at
   midnight counts for the morning after too. With none and no other winter alert out: "No cold warning is
   out.";
5. "It gets this cold here about one school morning a winter.", "... about 3 school mornings a winter.", "Cold
   like this is very rare here on school mornings." (under half a morning), or below -24 F, where nobody
   counted, "This is one of the coldest mornings here.", but only where the day starts over 1%: at 1% cold
   near that comes there about six mornings a winter or more (or it is North Dakota), and nothing is said;
6. "School was open on Monday, and it was just as cold then.", by the district's own list;
7. "We don't know yet how often schools here close for cold like this.", in every state but the four with
   their own number, and not beside a snow alert.

The one row of the sum says that the rarer such cold is there, the higher the day starts, or, where it starts
at 1%, that no day starts lower. With no advisory it adds "With no cold weather advisory out for 7 AM Tuesday,
it starts much lower.": of that morning alone, as one may be out right now for today, or start at 10 AM on the
day itself. It never says that the chance is low. A value the page does not know leaves the whole reason out
and keeps the number. The page How Snowlight guesses has one paragraph on such mornings while the switch is on, read from
`config/predict.yaml` when the site is built (`web/tools/cold-morning-switch.ts`); its two numbers, 62% and
11%, are held to that file by a test. The post page never calls such a chance a snow day.

### How often a place gets such cold

`data/predict/cold-mornings.json.gz` (89 KB, weather counts alone, no outcome) holds for 18,011 districts
three counts: the school mornings a winter that the forecast of 9 PM the evening before had feeling 0, -10
and -20 F or colder at 7 AM, in hundredths, over the winters 2018-19 to 2025-26. It is read by
`pipeline/snowlight/predict/cold_places.py` and built by

```
snowlight predict cold-mornings --codes <codes folder>
```

from the forecast history's codes (`codes-<year>.parquet`, "The forecast adjustment" above). A school
morning is a weekday from October to May that the site's own calendar calls a school day, and no fixed
day off. Where the 9 PM forecast could not be read, the last one of that evening that could stands for it
(from 6 PM on). A winter counts by the share of its school mornings from December to February that could
be read, and one read under 93% in any state stops the build. The same codes give the same bytes. Each
summer: collect the new winter's codes, run the command (it prints how far each state moved) and commit
the file.

West Virginia and New Mexico are not counted: their part in the state test is signed and unopened. Their
216 districts, and any district the file does not know, take the counts of the nearest one it does.

## Each district's own history (built Dec 26, 2026; on from Jan 4, 2027)

**What it is.** On the very same mornings some districts have no school more often than the
districts around them, and some less often. From a state's own school records one number is worked
out for each district, and it moves the district's chance a little on snow and ice alert days: up
where it has no school more often than its neighbors, down where it has less often. The district's
state as a whole stays where it was. **It is on** (`own_part.serve: 1.0`) from the school day of
Jan 4, 2027 on, at the strengths below. With `serve: 0.0` no chance reads the file, and every public
byte is what it was without it.

The code is `pipeline/snowlight/predict/own_part.py` (the file, the bounds, the balance),
`own_winter.py` (this winter's storms) and the hook in `serve.py` (`_with_parts`, `served_from`).
The numbers are made outside this repository from the states' records; no dated day, no name and no
outcome is in it.

### From the number to the chance

`theta` is how much more readily a district has no school than the districts within 25 miles on the
same morning, in log odds; `n` is the number of storms it rests on.

    t   = min(theta, 2n/(n+4))                    where theta is 0 or more
        = max(theta, -min(1.5n/(n+4), 1))         under 0, where the filing guard holds
        = the same, but never under its start     under 0, no guard, a closing of its own on file
    new = 1 / (1 + exp(-(log odds of the chance + kappa x strength x t + a)))

`kappa` is 0.30 on an advisory day and 0.15 on a storm, ice storm, blizzard or lake effect snow
warning day. `a` is one number for each state and kind of day: it is worked out **after** the
strengths, so that the average chance of the state's ordinary districts that have a part is what
it was. At full strength a 25% chance becomes 38% at the most and 20% at the least, before `a`.
`a` never turns a district against its own number: a district with more days without school than
its neighbors is never lowered by it, nor one with fewer raised. Where it would be, its chance
stays, and `a` is worked out with that in it. So where the page says that a district's past storms raise or lower its chance, they do. By edition 1 that is 24 districts of Ohio, a point each.

Why so little of the number is used: the evening before, nobody knows yet how hard the storm will
hit. Over all the storms that could come, a habit moves the average chance by about a quarter of
itself. Added whole it made the chance worse, in both states it was developed on.

| Who or when | What it gets |
|---|---|
| A district with no storm on file, or in a state with no record | nothing, to the bit, and no `a` either, until a storm of this winter is in (below) |
| A district whose number is under 0 and that never filed a closing for the weather | nothing: a closing nobody filed looks just like a school that stayed open |
| The filing guard | it filed a day without school in at least half of its winters; it did not read as open on 2 mornings or more, and over a tenth of them, when 9 in 10 of its neighbors had none; and it had at least 1 day fewer than its neighbors on the mornings that could go either way |
| A charter district with rows of its own | half (its record was never part of the proof), and lowered only with the guard |
| The morning after the district itself had no school | the raise only, never lowered |
| Days with no snow or ice alert, cold days, tropical days, days off, days said open | nothing, byte for byte |
| Private schools | nothing: no record names them |
| A day that serves the trial's C | nothing in its chance: C never has the part. The day's start has it, and C's own step takes it back. The late start under C is A's, so that can move by a point |
| Missouri's days off that its record does not count | nothing |
| West Virginia and New Mexico (ids from 54 and 35) | nothing: their records are kept for a test, and one row of theirs in the file refuses the whole file |
| North Dakota and Illinois, on days that start from the class level | 0.33 and 0.60 of the strength: they close far less often than the class level says, so the same move would be too many points |

A raise never lifts a district over 6 closings a winter (`district_max`) nor an advisory day over
its own warning day: it stops short of both. A district whose part would take the forecast out of
its days has none on them: the forecast says more. A floor stays a floor. The strength of warning
days is never more than the same direction's on advisory days.

On a school day Missouri's record does not count (Jan 18, 2027 is one), its districts start from the
class level as in the other states, but without the part, and the page has no row on it. The other
states keep theirs that day.

**This winter's days** come in every night while the switch is on, from the labels of
`predictions/learn.json`, for the mornings from Jan 4, 2027 on. Only proven days count (half of the
schools or more had no school; or the list was read whole that morning and named almost none of
them), a storm counts only when it is over, and a part moves at most half a unit a night, about 3
points of a 25% chance. A district outside the states with records can get its first part that way.

**Checked again after the parts are in**, every time the model is built: the national limits, the
forecast's own check, and each state's average chance, which may not move by more than a tenth of a
point (before the chances are rounded to whole points: in a small state the rounding can add as much
again). If one fails, or the file is missing, cut off or not the pinned one, **no part is served in
that pass** and the log says so in one line that starts with `OWN PART OFF`. The rest of the pass is
what it is without the part.

### What must not see it

- **The trial's C** is worked out from the A at the earlier levels, which is built without the part.
- **The frozen record** keeps `prb`, the chance without the part, on every row the part moved. The
  shadow parts, the scores of the parts and every fit read `prb` where it is there. If they read
  `pr`, the next fit would take the part out again.
- **"Up from"**: a day whose start moved with the part (switched on or off, another strength, a new
  storm of this winter) does not say it was another chance before, in that one file. A day whose
  start stayed goes on saying it, in the same class too. A record's day (Missouri's, or a state's own
  level's) that the forecast moves needs one thing more: the last file has to show that the advisory
  and the warning level both held, on a day of a district with no number. Without that it says
  nothing in that one file.
- **The fair board** starts anew after `own_part.a_changed`, Jan 3, 2027 (docs/competitor.md), the last
  day before the part came on, and again when it is taken back.

What the part adds to each district's day, in points, stands in the standing file (`history`), and the
page says it in a row of its own ("The why, step by step", below). `latest.json` keeps its form.

**Old readers.** A page opened before the site had that row passes over the field. Its chance is right and
its rows add up, but under a district's past days it still says that they "do not change" the chance.
It says so until it is loaded again, which it does by itself the first time it is hidden once the
newer site is ready. The iPhone app never said it.

### The files

`pipeline/data/records/own/own-ed<n>.csv.gz`, one line for each district, pinned by the SHA-256 of
its uncompressed bytes (`own_part.sha256`). Its columns:
`leaid, state, m, v, n_s, line, flags, tier, days, none, home, near, storms, winters, all`. `m` and
`v` are the number and its variance, `line` where the number starts (a district more built up than
its neighbors a little under 0), `flags` the sum of 1 (the guard holds), 2 (it filed a closing of
its own) and 4 (a charter district). The last eight are the ready made rows of "How easily a school
closes", below. A new file is a new edition.

Edition 1 has 2,684 districts: 979 in Ohio, 846 in Illinois, 558 in Missouri, 165 in North Dakota, 72
in South Carolina and 64 in Rhode Island. 375 of them are charter districts, and 1,440 have a ready
made row. It holds no day, no name and no district of West Virginia or New Mexico. Beside it
`own-levels-ed1.csv` (`own_part.levels_sha256`) has the counts of days by state for "A state's own
level", below. `test_own_part.py` and `test_habits.py` look at every line of both.

### How it is proven

One script, fixed and hashed before any state was scored (SHA-256 `7d099636...`), scores a state
once. It learns each winter from the winters before it, and asks only about districts beside each
other: whether the state as a whole reads too high or too low does not enter. Its answer is the
**best multiple**: how many times the move that would be served would have been best. 1 is just
right; under 0.5 the move does harm. The range is 95%, by whole storms.

Three answers get a verdict and a strength of their own: raised on advisory days, lowered on advisory
days, and warning days.

| Verdict | When | Strength |
|---|---|---|
| good | the whole range is 0.5 or more | 1.0 |
| real, size not sure | the range is over 0 and the best is 0.5 or more | 0.5 |
| weak | anything else | the best multiple itself, held to between 0.10 and 0.25 |
| wrong way | the whole range is under 0 | 0 there, and said openly |

The verdict of Ohio (winters from 2021-22 on), Illinois, North Dakota and Rhode Island **together**
serves every state with a record. A state whose own range lies whole under 0.5 takes its own weak
strength. Missouri and Ohio's winters to 2019-20 are where the rule was made, so they prove nothing.

**Opened state, unseen question.** Other questions had been asked of Ohio, Illinois, North Dakota and
Rhode Island before, so they are not fresh states; this question had never been asked of them. Only
South Carolina is fresh. It is a check of the direction and can't pass or fail the part alone.

**The answers.** Each state was scored once, on Dec 26, 2026. In each field: the best multiple, its
95% range and the verdict. All of it is by state or together, never by district.

| State | Storms, districts | Raised, advisory days | Lowered, advisory days | Warning days | Of two districts within 25 miles, one closed: the one with the higher part |
|---|---|---|---|---|---|
| Ohio, 2021-22 on | 36, 665 | 0.63 (0.36 to 0.90), real, size not sure | 0.57 (0.32 to 0.83), real, size not sure | 0.65 (-0.16 to 1.83), weak | 61.8% of 20,532 pairs |
| Illinois | 64, 846 | 1.41 (0.95 to 1.87), good | 1.48 (0.92 to 2.04), good | 1.12 (0.57 to 1.68), good | 61.5% of 34,741 |
| North Dakota | 98, 165 | 2.33 (0.96 to 3.70), good | 1.75 (0.54 to 2.96), good | 2.42 (1.47 to 3.38), good | 59.3% of 1,802 |
| Rhode Island | 30, 42 | 0.61 (-1.03 to 2.29), weak | -0.08 (-2.83 to 2.67), weak | -0.21 (-0.92 to 0.50), weak | 51.8% of 1,025 |
| South Carolina (fresh, not in the line below) | 8, 69 | too few days to tell | too few days to tell | 3.99 (-4.90 to 12.88), weak | 52.4% of 42 |
| **The first four together** | 139, 134 and 75 storms with a moved district | **1.15 (0.46 to 1.84), real, size not sure** | **1.07 (0.33 to 1.81), real, size not sure** | **0.96 (-0.06 to 1.98), weak** | |
| **The strength** | | **0.5** | **0.5, and 0.25 where the check below is not passed** | **0.25** | |

- **The order of the districts was right more often than not in each of Illinois' 8 winters** (56% to
  67% of the pairs; 50% is a coin). In Rhode Island and South Carolina it is hardly better than a coin.
- **Rhode Island and South Carolina prove nothing by themselves.** They have few districts and few
  storms; their districts get the strengths of the first four together. South Carolina points the
  right way with all its days in one (1.19, but from -1.07 to 3.44).
- Each verdict is read with the days starting from the state's own level, where a move has its right
  size. The class level is too high for North Dakota and Illinois, so the same move is too many points
  there; that is why their strength is cut on those days (above).
- **Read from the class levels, both advisory answers together would be "good"** (raised 0.81, from
  0.62 to 1.01; lowered 0.74, from 0.54 to 0.94), and the strength 1.0. The plan had named the other
  reading as the one that counts, so this one changes nothing.
- **Side runs, set before the score, that can change nothing.** Illinois with its winters without any
  closing on file read as "had school" and not as unknown: 1.45, 1.29 and 1.92, good three times,
  64.3% of 64,364 pairs. Rhode Island's and South Carolina's say what their rows say: weak, or too few.
- No state's whole range lies under 0.5, so no state has a strength of its own. The nearest is Rhode
  Island's on warning days, which ends at 0.503; under 0.5 its strength there would be 0.10.

**Lowering needs one more check**, because a district that forgets to file closings looks strict in
the score as well: of 20 or more closings posted elsewhere in the lowered districts, at most 15% may
be missing from the state's file. Where that has not passed, lowering runs at half, 0.25.

| State | Posted closings in lowered districts | Missing from the state's file | Passed |
|---|---|---|---|
| Ohio | 32 | 5, 16% | no, by one day |
| Illinois | 27 | 6, 22% | no |
| North Dakota, Rhode Island, South Carolina | no such lists, or too few | | no |
| Missouri | | | yes, by a second record: the state's yearly count of school hours lost, where its strict districts lost 4 to 8 hours less than the ones near them |

None of the eleven was on file as a day with school: those days are unknown there.

**What the strengths come to.** An advisory day of 25% becomes at most 31% in Missouri and Ohio, 29% in
Illinois and 27% in North Dakota, and at least 22% in Missouri and 24% in the others. By edition 1
2,567 districts have a part and 1,452 of them move by a point or more on some kind of day. The largest
moves of a day's level are 6 points up and 4 down. A state's average stays where it was: 0.000 before
the rounding, and as shown North Dakota's is the furthest off, by 0.105.

**The running checks** are on Feb 1 and Mar 15, 2027, and on no other day. The same script reads the
proven days from Jan 4, 2027 on, against the chances without the part (`prb`). The rules were written on
Dec 27, 2026, before any of those days:

- **All states, to 1.0**, each of the three answers alone. Both must hold: the new days alone have 10
  storms or more with a moved district, a best multiple of 0.5 or more and a 95% range over 0; and the
  new storms put together with the first four states' above have their whole 97.5% range at 0.5 or more
  (97.5% because there are two more looks).
- **One state, to 1.0**, only where its own answer above is "good" (Illinois and North Dakota): its own new
  days have 5 such storms or more, 0.5 or more and a 95% range over 0. The cut on days that start from
  the class level stays.
- **Lowering over half** needs the check of the posted closings passed on the days from Jan 4 on too.
- **Down:** a whole 95% range of the new days under 0 takes that answer to its weak strength (0.10 to 0.25).
- With fewer than 5 storms nothing changes either way. Whatever else is seen is written down and
  changes nothing.

### Switching it on, and the way back

1. **Done:** the files are in `pipeline/data/records/own/`, their hashes in `own_part.sha256` and
   `own_part.levels_sha256`, the strengths in `up`, `down` and `warnings` (a state's own number under
   `states`). A hash is of the text, not of the packed file. A wrong one would only show as a warning in
   the log, so a test reads every file the config pins (`test_own_part.py`).
2. **Done:** `serve: 1.0` and `a_changed: 2027-01-03` (the day before the first day served with it)
   switch it on. The first chance of a school day is kept for good at 8:07 PM the evening before, on
   each time zone's clock, so the new run has to be going by then: for Mon Jan 4, 2027 the last push is
   at 00:50Z that day, and only with a forced hand-over. Is it later, `a_changed` moves a day with it,
   in the same commit.
3. **Look at the public file**, since a run that is still going gives no log:
   `predictions/standing/<stamp>.json`, the stamp in `latest.json`. Its field `history` has one row
   for each district that moves, in points. No row: the pass took the part out itself, because a
   state's average moved by more than a tenth of a point or a file is not the pinned one. Go back then,
   or when a row says more than 8 points up or 5 down, and look why: at these strengths edition 1 gives
   6 and 4. The pass's log says the same once the run is over: how many districts have a part, how many
   move, the largest moves each way and every state's balance, or `OWN PART OFF` and why. These are
   moves of a day's level. A chance that follows the snow in the forecast can move a little further: in
   a made-up storm the shown chances moved by 7 points up and 3 down at the most.

**The way back is to revert the commit that switched it on.** The words that say it is on (the How
page, `social/facts.md`, this section, the test of the switch) are in that commit, so `serve: 0.0` alone
leaves them untrue and the tests red. Where more was switched on after it, the newest goes first: a
state's own level, then the part, then the rows of "How easily a school closes". A revert empties
`a_changed`, or puts back an older day: where a school day was served with the part, set it to the last
such day in the same push, or the fair board counts those days as today's. The next predict run serves
the chances without it, at the latest after about five and a half hours, or in about 8 minutes with a
forced hand-over; the files may stay.

### A state's own level (a second switch, on in two states)

Every state starts an alert day from the same class level (25% on an advisory day, 57% on a warning
day, less or more by how many such days a district gets). By their own records some states close far
more or far less often than that. `own_part.state_level` says for which days a state's districts
start from the state's own share instead, by class and by kind of day:

    state_level: {oh: {advisory: [first]}, nd: {advisory: [first], warning: [first]}}

**It is on for these three.** Every other day and every other state but Missouri starts from the class
levels. Off is an empty one (`state_level: {}`). `first` is a day the district had school before,
`later` one right after a day without. A warning day here is a storm, ice storm, blizzard or lake
effect snow warning day alike.

    share' = min(share / (1 - missing), 1.2 x share)
    level  = the class level moved N/(N+4) of the way to share', in log odds

`missing` is the share of closings the state's file is known to lack, `N` the state's storms of that
kind. With fewer than 5 storms the class level stays; later days with fewer than 5 take the share of
all days (the file's line `all`). The shares stand in `own-levels-ed<n>.csv`, pinned by
`own_part.levels_sha256`; the code is `state_levels.py`.

- **Only the days that are switched on change** (`serve._of_level`). They are served from a second
  model with the state's level in it, whose usual snow is solved again, so the forecast moves such a
  day as it moves any. Every other day of the same districts, and every other state, stays byte for
  byte, and so do C and Missouri's record.
- **The same checks hold.** A district that would come to more than 6 closings a winter with its
  state's level keeps the class level, and the log says how many do; the rest of the state has its
  own. The class levels leave room for the states' under the national limits ("Room under the
  national limits"). If a national limit or the forecast's check fails all the same, no state's own
  level is served in that pass and the log says so (`STATE LEVEL OFF`). An advisory day never starts
  over the district's own storm warning day.
- **The forecast can always move the day.** Where the state's level comes so near the district's
  warning day that no usual snow fits it, the day would show the same chance for an inch of snow as
  for a foot. There the level goes back toward the class level, a point at a time, until one fits.
  In Ohio that is 209 of 1,007 districts: 74 start at 47%, the others at 38% to 43%. The log says how
  many.
- **With each district's own history on**, the districts of such a day start from the state's level at
  whole strength; the smaller strength of North Dakota and Illinois is for the days that start from
  the class level.
- **The why** names the state's own records as the day's start (`state_record`, as Missouri's). The
  page says how the state's days compare with most states', never a count ("The why, step by step").
- **It is never called proven.** The states' shares were looked at before this rule was written. A class
  of days may be switched on, and its first days only, where a check of each winter by the winters
  before it says the state's share is better than the class level. The table has the change in Brier
  score x1000 (under 0 is better) and its 95% range. Later days stay off everywhere.

  | State, class | All its days | First days | May be switched on |
  |---|---|---|---|
  | North Dakota, advisory | -32.5 (-43.1 to -21.2) | -33.8 (-44.1 to -22.8) | yes |
  | North Dakota, warning | -11.7 (-26.6 to +2.5) | -19.0 (-35.3 to -2.6) | yes |
  | Ohio, advisory | -42.1 (-84.0 to -0.2) | -32.4 (-72.3 to +7.4) | yes: better on all days together, on first days alone it only leans that way |
  | Ohio, warning | -11.1 (-75.2 to +84.4) | -31.4 (-103.1 to +57.8) | no, can't tell |
  | Illinois, advisory | -8.2 (-17.4 to +2.3) | -6.3 (-12.8 to +0.2) | no, can't tell |
  | Illinois, warning | -8.3 (-115.4 to +113.2) | -7.4 (-124.7 to +123.6) | no, can't tell |
  | Rhode Island, South Carolina | | | no, can't tell in either class |
- **What it does**: Ohio's first advisory days from 25% to 48% (47% on average, with the districts
  above), North Dakota's from 24% to 8% and its first warning days from 50% to 48%, on average.
- A day in the evening file that turns from a first to a later day goes back to the class level and the
  floor of the day after. In Ohio that is lower than the first day's.
- The night-before outlook, which is off, does not read it.

- **"Up from"**: when such a day's alert becomes another one (an advisory a storm warning, or the
  other way), it says what its chance was, as everywhere else. Only a level switched on or off says
  nothing in that one file. Missouri's record says nothing in both cases.

The way back is to revert the commit that switched the state on, before the part's own (above).

## The bus hour timing term (predict-next BUS-TIMING; off since TIMING-AUTO: the live switch's on arm)

**Since Nov 4, 2026 no timing serves** (predict-next TIMING-AUTO, the owner's ruling: no timing
scored best): `timing_after_bus` is 1.0 with `timing_bus` on, so `W = s`, the timing part is 0 and
no period is named. The bus term at `o` 0.95, as measured below, is the live switch's on arm: it
serves again only once it is consistently better than no timing on live storm mornings, and goes
back off when it falls behind ("The live switch" below). Everything below is the term as measured
and as it served from Nov 3 to Nov 4.

The owner asked (Nov 2) that snow down by the time the buses go out raise the chance. L5's
timing (above) was set by hand: snow from 10 PM to 9 AM weighs 1, snow outside it 0.5, held to
0.4 log-odds either way, and no fair test had measured it (every test took each archive day's
snow as even through the window). BUS-TIMING replaces it with a weight measured on past winters
by the bus hour, switched on by the within-date test with each season held out, for rows after
Nov 3, 2026 (`live_score.forecast_adjustment.timing_bus: true`).

**The bus hour.** 7 AM on each district's own clock (`ndfd.bus_time`, the cold term's hour).
No source gives district bus times, first buses run about 6:15 to 7:30, and the forecast's
6-hour periods (each taken even through its hours) cannot resolve finer: half an hour moves a
twelfth of a period. The web's timing words stay free of bus times ("The forecast has the
heaviest snow 12 to 6 AM.", no bus clause), so no line names a bus time the pipeline does not
have.

**The term** (`forecast_adjust.window_even`, `weighed`, `bus_weight` and `_named`, with
`timing_bus` on):

- `snow_bus`: each deciding school's own window snow from the snapshot to 7 AM (each period's
  snow even through it), the district's 50% value taken by the same rule as `s`, never over
  `s`, school by school first, so it only grows with any school's snow in any period.
- `W = (o s + (1 - o) snow_bus) / even_bus`, `even_bus = o + (1 - o) min(f, F)`: `f` the
  window's share before 7 AM by the hour, `F` 0.8 (`timing_bus_share_max`: snow at least 80%
  before the bus hour never lowers), `o` 0.95 (`timing_after_bus`, what snow after the bus hour
  weighs against snow before it). The term is L5's log with this `W`, `a ln((W + 0.5) / (s +
  0.5))`, in L5's band (0.4 either way, phased in to half an inch) and at each class's slope.
- Zero point: even snow gives `snow_bus = f s`, so `W = s` and a timing part of 0 wherever `f <=
  0.8`. At 9 PM `f` is 0.625 in Eastern (0.588 daylight), 0.667 Central, 0.714 Mountain, 0.769
  Pacific (0.714 daylight), 0.833 Alaska (0.769 daylight) and 0.909 Hawaii, and it only falls
  as the snapshot moves later, so every lower-48 zone has no timing part for even snow at every
  snapshot to the bus hour and a solve factor of exactly 1. Only Alaska (standard time) and
  Hawaii cap it: factors 1.0013 and 1.0055 (L5: Pacific 1.0205, Alaska 1.0570, Hawaii 1.0606).
  The factor is solved at 9 PM; in Alaska the cap holds until 11 PM and in Hawaii until 3 AM,
  after which an unchanged even forecast's timing part goes from at most +0.016 log-odds (Hawaii,
  warning slope) to 0 while the usual keeps the 9 PM factor (a bound for the newest-run piece).
- The timing line weighs each period by `o + (1 - o) g`, `g` its share before 7 AM, against
  `even_bus`; a line that raises names only a period more than half before 7 AM, one that
  lowers only a period more than half after it, else its points go with the snow line. At 9 PM
  the split period is 12-18 UTC (Eastern daylight: 06-12 UTC, 5/6 before): Central's (1/6
  before) is never named by a line that raises; Pacific standard (3/6), Alaska standard (4/6)
  and Alaska daylight time's (3/6) are named by neither; Hawaii's (5/6) may be named by a line
  that raises.
- More snow in any period at any school, more ice or more cold, or snow moved before the bus
  hour, never lowers the chance: `W` only rises with `snow_bus` and with `s`, `even_bus` is a
  constant of the window, and the band's edges only rise with `s`.

**What the archive can and cannot show** (a row: a labelled advisory or warning district-day,
2018-19 on, that the replay read; a date-class is informative when it has a closed and an open
row):

- The forecast history's codes hold one bucket of the window total per sample hour, so 0 of
  the 1,436 labelled district-days carry snow before or after the bus hour; the 4 AM code is a
  run 7 hours later, not a split of the 9 PM one. The codes alone cannot show timing.
- The archived NDFD runs can be replayed: the 9 PM read through the live reader on 26
  zone-nights (24 dates), 0 failed, gives each row's `snow_bus`. Rows: 1,436 on 24 dates, 29
  date-classes; 15 informative date-classes (928 rows, 13 dates), with 157 open district-days
  in all, most of them on two date-classes (2023-03-14 and the 2023-02-28 advisory day).
- The hourly blend's archive (NOAA's no-cost `noaa-nbm-grib2-pds` bucket) holds the 1-hour
  snowfall from the 2020-09-29 12 UTC cycle on: 17 of the 24 dates, 1,209 rows, 22
  date-classes and 11 of the 15 informative ones. Read at each zone's 9 PM (the cycle 2 hours
  before, one a 9 PM pass could read: 18 zone-nights, 0 failed), its before-bus share
  correlates 0.933 with the NDFD replay's (mean difference 0.081), its window total 0.913.

**The test** (the snow amount term's within-date test: per date and class, the exact
conditional log-likelihood of which districts closed given how many, per district-day; each
season held out in turn; date-block bootstrap 90% bounds, 2,000 draws; every arm at today's
served settings: snow amount on, slopes 1.65 and 3.0, no class order cap). Arms: (a) L5's
timing as served; (b) the bus term, `o` fit on the training seasons over 0.0 to 0.9 by 0.1 and
0.95 (ties to the largest, the weakest timing, since the record does not show the effect), the
usual re-solved at its factor; (n) no timing (`o` 1.0). The rule: on only if (b - a) is at
least 0 at the point with its lower bound at least -0.005, no class's (b - a) is under -0.005,
and every safety check holds.

- Profile, all seasons (fit grid, then 1.0): 0.0 -169.124, 0.3 -169.769, 0.5 -169.571, 0.8
  -168.400, 0.9 -167.881, 0.95 -167.614, 1.0 -167.356; L5 -169.292. Both classes rise from 0.3
  or 0.4 to 1.0. Every fold's training profile peaks at 0.95 and picks it (the 2022-23 and
  2023-24 seasons carry most of the held-out signal; 2025-26 has no informative date-class).
- (b) less (a): +0.0012 (-0.0000 to +0.0029); advisory +0.0019 (-0.0004 to +0.0058); warning
  +0.0006 (+0.0002 to +0.0010). The rule holds: on at `o` 0.95.
- (n) less (a): +0.0013 (+0.0000 to +0.0033); advisory +0.0022 (-0.0004 to +0.0064); warning
  +0.0007 (+0.0002 to +0.0013). L5 at its hand-set strength measurably lowers the warning
  class's within-date likelihood.
- (n) less (b): +0.0002 (+0.0000 to +0.0004); advisory +0.0002 (-0.0000 to +0.0006); warning
  +0.0001 (+0.0001 to +0.0002).
- Concordance (4,346 pairs): L5 0.645, the bus term 0.672, no timing with L5's usual 0.674
  (it differs from (n) only on 66 Pacific rows, whose usual L5 inflates by 1.0205).
- Size at 0.95, the timing part on the rows: advisory mean +0.003 (sd 0.014, largest 0.042),
  warning -0.020 (sd 0.044, largest 0.091); L5's +0.017 (sd 0.083) and -0.039 (sd 0.175).
- The blend's hours (information only, the 1,209 covered rows: the bus term with `snow_bus` as
  `s` times the blend's before-bus share, the NDFD amount kept): profile 0.0 -142.316, 0.5
  -141.521, 0.95 -141.487; the NDFD-timed 0.5 -143.734, 0.95 -141.658; no timing -141.395; L5
  -143.371. The blend's timing less the NDFD's at 0.5: +0.0018 (-0.0001 to +0.0054); at 0.95
  +0.0001 (-0.0000 to +0.0004); less no timing at 0.5 -0.0001 (-0.0007 to +0.0008).

**The finding.** On this record neither the 9 PM forecast's 6-hour periods nor the blend's hours
rank districts within a storm date by timing: no timing scores best. The rule switches the bus term
on at the weakest timing the fit grid holds, which removes L5's hand-set 10 PM to 9 AM weighting,
whose swings reached the 0.4 band (measurably worse on warning days), and keeps the factor wired,
measured and refittable. The band stays registered and holds the bus term too; only the weighting
changed, and at `o` 0.95 the term's largest value on the archive rows is 0.091 log-odds, so the band
rarely binds. The measured `o` is the grid's top, not an interior optimum; `o` 1.0 (the term 0
everywhere, every factor 1) is the registered way to drop timing, and that is the owner's call, not
the fit's. The owner made it on Nov 3 (TIMING-AUTO): no timing serves from Nov 4, since (n) less
(b) above passes the switching rule, and the bus term switches on by itself only once live storm
mornings show it consistently better ("The live switch"). Serving the blend's hours is a later piece: it must first be calibrated against NDFD
(their amounts differ), its reader splits the CONUS and Alaska files, and on this record it would
not pass against no timing either.

**Safety, with the term on as registered** (every district of the committed climate, 13,404,
solved as serving solves it at four mixes of class levels): G6 holds (no check failing), every
advisory, snow warning, lake effect and ice storm usual is solved within 1e-6 of its level
(none unsolved, none at the 30-inch end); Eastern, Central, Mountain and Arizona usuals are
unchanged from L5's, Pacific's move with its factor (median advisory 0.687 to 0.670 in,
warning 2.642 to 2.603 in); for every 7th district in its own zone, over 0 to 24 inches even
and in each single period, no chance falls (0 falls). The replay's reader `snow_bus` equals the
probe's school-by-school value (to its 4-place rounding) on all 1,436 rows, and the served
path's total equals the test's bus arm (largest difference 4e-16) at every `o`.
On the live host with the term on (predict run 41718729677, Nov 4): `forecast adjustment
plausibility: advisory mean 0.311 p99 0.889, advisory and warning mean 0.973, most 5.59; 0
districts at their class levels for the most`, and the anchor's `advisory mean 0.31 p99 0.87,
advisory and warning mean 0.97, most 5.51; pulled 0, capped 0, shrunk 0`, with 0 product
warnings. They equal the snow amount term's term-on figures, since no snow fell in school hours
that night.
Under no timing (`o` 1.0, TIMING-AUTO) every zone holding a solved district has even factor 1 at
both `o` 0.95 and 1.0, and the solve and G6 see the arm only through that factor, so the usual,
the snow-alone usual and G6 (failing clauses, capped count, summary) are bit-equal under both
arms: a no-timing run logs the same G6 figures as a term-on run on the same directory and anchor.
Measured at the TIMING-AUTO head on every district of the committed climate (13,404, in five
lower-48 zones; four mixes of class levels), as serving solves them: with no timing and with the
on arm alike, G6 holds (no check failing), no advisory, snow warning, lake effect or ice storm
usual is unsolved or at the 30-inch end, the usual is bit-equal between the two arms, and over 0
to 24 inches even and in each single period no chance falls (0 falls, every 7th district in its
own zone).

Tests (`tests/predict/test_bus_timing.py`): `snow_bus` is each school's own, never over `s`, grows
with any school's snow in any period, and is unread where a school is; the 7 AM split of each zone's
period in standard and daylight time; off, every term, bound, line and even factor over a grid of
zones, both times, shapes, ice, cold, usuals, classes and floors is L5's bit for bit (a digest taken
at the head before the change), with any `snow_bus` and bus settings; on, over 1 to 7 schools, six
zones, both times, `o` 0 to 1, usuals, both classes, floors and class order caps, more snow at one
or every school, snow moved before the bus hour, more ice or more cold never lowers; even snow has
no timing part and no timing line in each lower-48 zone at 9 PM and every hourly snapshot to 6 AM,
and even snow at the solved usual reads usual (snow and timing parts 0, no snow or timing line)
through the live reader in each; the even factors by zone; `o` or `F` out of range is refused, `o`
1.0 is accepted and gives no timing; each place's days still average its class level in every zone;
the line's side rule per zone; and through `serve._order_cap`, for the owner's table's districts, an
advisory day never over the warning level or any warning's chance for the same forecast, never
falling with more snow, and Atlanta's at its 49% from 4 inches. `tests/predict/test_frozen.py`: the
record keeps `bb` and rows without it still read.

**The owner's table** (each district's usual solved as serving solves it with L5's timing and
with the bus term; 9 PM read on a January school day, no ice, 25 F; "before": all the snow in
the last period to end by 7 AM local, 1 to 7 AM in Eastern time, midnight to 6 AM in Central; "after":
all of it in the next period, 7 AM to 1 PM Eastern, 6 AM to noon Central (five sixths of it
after 7 AM); each advisory day held by the class order through `serve._order_cap`, as serving
holds it: under every winter warning's chance for the same forecast, where a blizzard warning
keeps the district's warning level; typical: the median usual at the national levels):

| place, class | 4 in before | 4 in even | 4 in after | 8 in before | 8 in even | 8 in after |
|---|---|---|---|---|---|---|
| typical warning district, warning (level 46%, usual 3.94 in), L5 | 57% | 47% | 38% | 89% | 85% | 80% |
| typical warning district, warning, bus term | 48% | 47% | 45% | 86% | 85% | 84% |
| typical warning district, warning, no timing (served since TIMING-AUTO) | 47% | 47% | 47% | 85% | 85% | 85% |
| typical advisory district, advisory (level 12%, usual 1.70 in), L5 | 34% | 30% | 26% | 46% | 46% | 46% |
| typical advisory district, advisory, bus term | 30% | 30% | 29% | 46% | 46% | 46% |
| typical advisory district, advisory, no timing | 30% | 30% | 30% | 46% | 46% | 46% |
| low usual (Atlanta), warning (level 49%, usual 2.39 in), L5 | 84% | 78% | 71% | 94% | 94% | 93% |
| low usual (Atlanta), warning, bus term | 79% | 78% | 77% | 94% | 94% | 93% |
| low usual (Atlanta), warning, no timing | 78% | 78% | 78% | 94% | 94% | 94% |
| low usual (Atlanta), advisory (level 16%, usual 0.87 in), L5 | 49% | 49% | 49% | 49% | 49% | 49% |
| low usual (Atlanta), advisory, bus term | 49% | 49% | 49% | 49% | 49% | 49% |
| low usual (Atlanta), advisory, no timing | 49% | 49% | 49% | 49% | 49% | 49% |
| snow belt (Buffalo), warning (level 38%, usual 6.39 in), L5 | 29% | 29% | 29% | 63% | 53% | 44% |
| snow belt (Buffalo), warning, bus term | 29% | 29% | 29% | 55% | 53% | 51% |
| snow belt (Buffalo), warning, no timing | 29% | 29% | 29% | 53% | 53% | 53% |
| snow belt (Buffalo), advisory (level 6%, usual 2.21 in), L5 | 16% | 13% | 9% | 35% | 30% | 23% |
| snow belt (Buffalo), advisory, bus term | 13% | 13% | 12% | 30% | 30% | 29% |
| snow belt (Buffalo), advisory, no timing | 13% | 13% | 13% | 30% | 30% | 30% |

Even snow reads the same under both (each district here is in Eastern or Central time, factor
1). The class order holds an advisory day at the district's warning level: Atlanta's advisory
reads 49%, its warning level, in every cell, and the typical advisory district 46% at 8
inches, under both, so the bus term cannot move those cells. Elsewhere, snow all before 7 AM
now raises a day 0 to 2 points over even snow (L5: 0 to 10), and snow after it (all of it in
Eastern time, five sixths of it in Central) lowers a day 0 to 2 points (L5: 0 to 9): on this
record the timing is a small tilt, not the large swing L5 gave it. The no-timing rows (TIMING-AUTO,
rebuilt through `serve._order_cap` with the committed settings, not assumed) read every cell at
its even column: where the snow falls no longer moves the chance.

**Limits.** One `o` for both classes (15 informative date-classes cannot fit two); the bus hour is 7
AM everywhere; the archive's dates were picked for storms, so the absolute log loss is not a measure
of the term (only the within-date comparison is). The frozen record keeps `bb` on every freeze; with
`sn` and each period's span (`pp`) it is enough to refit `o` and `F` under this shape and bus hour.
Another bus hour, per-district bus times or hourly timing need each school's snow by period or hour,
which the record does not keep (`pp` holds the district's 50% value per period, and 50% values do
not add across schools): such a change needs a replay of the archived runs, as this measurement did.
On the first passes after the switch, a district-day whose read fails keeps the last file's chance
and lines (the same snapshot's, above), which L5's timing made, and the frozen record stamps it with
the new `LIVE_SCORE_SHA256`, as it did on the snow amount term's switch night: never a false or
stale state (it is the same snapshot's chance), but rows kept across the switch carry L5's timing,
which a refit can leave out.

## The why, step by step (WHY-PLAIN: in plain words)

The school panel explains each chance for middle schoolers and parents (WHY-PLAIN, owner Nov 19,
replacing WHY-TRANSPARENT's step folds). It never changes a chance: every number it shows is a
published field. Top to bottom: the chance and its day; one plain reason (the headline); the
late-start line; "Why N%"; at most four rows that add up to the chance; the
total line ("= 22%", "Add these up and you get 22%.") with 2 or more rows; the link to the page
"How Snowlight guesses" (`?how`, web/src/copy-how.ts); then the evening's timeline and the night
chart, so the chart never pushes the why down. The words are web/src/copy-chance.ts
`chanceFormat.plain`; web/src/app/steps.ts builds the view.

* **The test step** (C, stage 2: "The trial on the passes" below) is always the last row, titled
  "This winter’s alert days", after every other row, so the rows still add up to the chance shown;
  A's rows above it are built from the day without it, so a blizzard or cold day with only a step
  keeps its "does not change" line. It is never the headline's pick: where it moved the chance
  most, the headline says the parts add up. Its sentence says what it learns from (the state's
  alert days this winter, past winters, and "a NOAA forecast that blends many other forecasts"),
  true before and after a switch. Every row sentence that denies a forecast names "the National
  Weather Service forecast" (DECISIONS2 S4, 12), in itself or earlier in its row or section, or
  points back to the one forecast the row shows ("this forecast", "its snow", as `row.same` does):
  a second forecast can move a served chance, so "the forecast" alone would be false beside the
  step; a copy guard (`src/app/tests/plain-reading.ts` `unnamedDenials`) holds every panel row,
  build-up sentence and How page section to it, and `unscopedOrders` holds every sentence that
  puts a day under an advisory day to "before the test step" (A's no-alert cap is A's advisory
  chance; a switched advisory day can show C below it).

* **The headline** is the published part that moved the chance most, up or down (largest
  absolute amount; ties in this order): the standing part, the region part, the held parts
  together, snow, ice, cold. Where the district or private school said school is on, the chance
  is 1% and the headline is always that, on every kind of day: "Riverside said school is on, so
  the chance is low." Its sentence follows that part's own sign; "more (or
  fewer) than a typical district" follows the district's days a winter against `ref`.
  **It never says the other way than the moved line right above it** (Dec 24, 2026). That line
  ("Up from 15% yesterday", from the file's `previous`) compares with the forecast before, the
  headline with a usual day here, so on Dec 23 246 of the 574 district chances of 5% or more
  with a moved line read "Up from" over "The forecast has less snow than usual here, so the
  chance goes down.", or the other way round. Where the line shown says the other way, the
  region, snow, ice, cold and no-alert snow or ice headlines say what keeps the chance there:
  "The forecast has less snow than usual here. That keeps the chance down." Where the two agree,
  the line says "Same as" or none shows (a school's page has none: `movedHidden`), the sentence
  is as it was. `chanceView` hands the line's own direction to the why; nothing works it out
  twice, and no number depends on it. A held part that lowers says "Chances this high all winter
  would mean too many days off. So we lower this one."; one that raises (only the pull toward a
  typical district's chance can, and none does on Dec 23) "We raise this chance to bring it
  nearer to a typical district's." and nothing of days off. Every part
  0: "A winter storm warning is out for Thursday. That sets this chance." An alert day served
  from the chain says how often schools close on days like this, by the published base. A day
  with no winter alert (and the day after a day off) says what the chance leaves out instead,
  never how often schools close: "No winter warning or advisory is out, so the chance is low.
  Floods, thunderstorms, wind and fog do not change it." ("so the chance is low" only at 5% or
  under). The day after a day off says "School was off the day before. No winter warning or advisory
  is out now, so the chance is low." (over a weekend or a holiday
  Monday, here and in every line below, "on Friday" for "the day before"). Where its chance is counted over other days than its own
  (`borrowed`), it says so only where no rule of its own gives every state's day after a closing its
  start: now the forecast high does ("The day after a winter closing, by the forecast high"), so the
  few that rule does not reach have no headline. The record counts a closing that names no
  reason on such a day as unknown, so its 1%
  is the floor, not a measured rate (modelfix, Dec 8, 2026). Where the forecast's snow or
  ice raised it (snow follow, above), it says so instead: "No winter warning or advisory is out.
  The forecast has snow or ice, so the chance goes up." It no longer says the chance is never
  more than on an advisory day with the same forecast: that cap is A's advisory chance, and after
  a switch an advisory day can show C below it (the How page says it "before the test step").
  These lines show only when no winter alert is out for the district or private school now and
  none counts for the day: a day whose `why.alert_out` is set (a winter alert sent and not over,
  covering half the district's schools as a class does, or the private school itself, that ends
  before the day's hours or starts too late for them: `serve.alerts_out`, Dec 14, 2026; a
  hurricane or tropical storm warning is not a winter alert here) has no headline, its start
  row is titled "No winter alert for this day", and a raise by the forecast says only "The
  forecast has snow or ice, so the chance goes up." (the day after a day off: "School was off
  the day before."). Where that alert starts on the day itself, too late to count for it, the
  file names it and its start and the headline says so ("An alert that starts too late" below):
  "A winter advisory starts at 10 AM on Tuesday. Most schools decide before then, so it does not
  raise this chance." (from 4 PM on: "Most schools are out by then, so it does not raise this
  chance."), its start row "No winter alert before school".
  A day whose own alert is over though it still counts (`why.alert_over`, Dec 22, 2026, "The
  alert is over" below) never says "is out": "A winter storm warning was out for Thursday. It is
  over now, but it still sets this chance." Where the headline names another part, the start row
  says it: "This alert is over now, but the chance still starts at 57%." in place of "The chance
  starts at 57% on a storm warning day."
  Before, Dec 14's Tuesday read "No winter warning or advisory is out" on 551 Missouri panels
  while Monday's advisories and warning were in force until 6 PM. A day after a winter
  closing says how warm it gets and what that does ("The day after a winter closing, by the forecast
  high"). With that switch off, a Missouri one (its record, below) says what happened and how often: "School was closed or remote
  for winter weather the day before. In Missouri, more than 3 in 10 districts have no school
  the next day too." (the share true to the whole percent), its start row "Right after a day
  with no school" with "This chance comes from Missouri's list of school days lost to weather. We
  look at the day after a day off for winter weather. No winter alert was out on those days.
  School was off again on more than 3 in 10 of them." (where a late alert is named: "No winter
  alert was out before school on those days.")
* **A place's past days are in the why only where they are in the chance.** The why holds only what
  the chance is made of. How often a district had no school in past storms stands right after the
  day's answer, in a block of its own ("How easily a school closes", below); a school page's "Past
  winters" (docs/school-pages.md) shows the plain counts of the standing file's `record` and
  `record_full`. Where the district's own history moves the day, that is a row of the why ("Each
  district's own history", under the steps' two files below).
* **The rows**: the start (`levels.now`, and `prior` where it moved); the place (standing,
  region and held parts summed, with "also" or "But" by the region part's sign against the
  standing part's, and "So the chance goes down/up" by the row's sum); the forecast. At `held`
  "low" or "floor" the ice and cold join the snow row and its amount is their published sum; at
  "low" no joined part is said to add and no part is listed. "Low" says "The National Weather
  Service forecast can lower the chance only this far." (with ice or cold there, "The cold does
  not bring it back up."), "floor" the same of the forecast's snow: how far the forecast goes,
  never that nothing lowers the chance more, since a later step can. A gap to the usual snow
  under 0.75 inch is "About half an inch", from there whole inches; ice under 0.05 inch is "a
  little ice", never "0 inches"; 1 is "1 degree". Otherwise ice joins only when snow,
  ice and cold are all published, and a part under 1% joins with "adds less than 1%". A row that
  joins more than one published amount has the one fold, "See each part", closed every time,
  never stored. Every other line (timing, snow hours, neighbors, the bus hour timing's lines, a
  private school's or an ordinary day's lines, an outlook and what it counted) is its own row in
  plain words (`chanceFormat.plain.line`), degrees said in words, its way up or down said last;
  where the chart or the timeline already gives its numbers, it names itself without them.
* **The fallback**: with no standing file, a stamp or directory mismatch, or rows that would not
  add, the start row is the published base ("For {district}, days like that start at 31%."), the
  forecast rows follow without the usual snow.
  Where neither adds to the chance, the panel shows no why. The standing file is read only where
  today or tomorrow is a storm-class day, or an alert day of a state's own record: no other why uses it.
* **Shares at the ends**: a published 1% base is a record under 1 in 20 with no school
  (`almost_share`), so the row says "Fewer than 1 in 20 of them had no school." (99%: "More than
  19 in 20").

The steps are built from two files:

* `predictions/latest.json`: each district's advisory or warning class day says what its
  forecast step read in its `why`. `fc` where the forecast is not in the chance: 0 not read yet
  (only in files made to Dec 21, 2026, while such a day waited for its 9 PM snapshot; the panel
  then says it is not in the chance yet, and names no hour), 1 every chance left it out to fit
  the file, 2 no forecast came in (and no last one was kept), 3 not for every deciding school
  (an unknown code or no snow value), 4 the district's days would come to more than 6 closings a
  winter, 5 the nation's would break a plausibility clause and the district is one of those held
  back for it (or all are, where nothing else helps: the file then names the clauses in
  `forecast_check`), 6 the bus hour timing served (its lines keep today's words), 7 the
  adjustment is off, 8 no 9 PM forecasts of the class's days, 9 no usual snow balances them; by
  the order 7, 5, 4, 8, 9, 1, 2, 3, 6.
  Read: `snow` (the term's snow, floored to tenths), `feels` (raised to whole degrees, -99 for
  colder, where the cold counts), `ice` (floored to hundredths, where ice counts) and `held`:
  `low` (the class's lower bound raised the total), `cap` (the class order's cap), `high` (the
  bend over the upper bound), `floor` (the snow alone's floor). The file's `standing` names the
  standing file below; with none, every panel keeps today's why.
* `predictions/standing/<stamp>.json` (`snowlight.predict.standing`): per class, the start
  (`levels`: `prior`, `fit`, `now`, `storms`, `q`, `shrunk`, the served `alpha` and `tau`),
  `ref` (the middle of the class's days a winter), `nodes` (20, the start's quadrature); per
  district, its days a winter (`winter`, the exposure the anchor used), `flags` (1 county
  middle, 2 a charter or virtual school left out of the deciding schools, 4 one deciding
  school, 8/16 and 32/64 the advisory and warning usual snow's 10 more days from the region or
  none, 128/256 the snow alone's floor clamped to a third of the usual, 512/1024/2048 capped),
  the usual snow and the floor as shown (`usual`, `alone`, hundredths), its own 9 PM forecasts
  (`own`), and sparse rows: the region step's points, each hold's stages and the record; the
  private schools by row. The stamp is the first 12 hex of SHA-256 over every field but
  `generated_at` and `stamp`, so a process start with nothing changed gives the same stamp; a
  new one comes whenever a start, a delay share, a hold or a usual snow moves. The pass puts the
  file up in the same commit as the latest file that names it, once per stamp per process.

How the steps are made (whole points on the published grid, per unit and class): `v0` is the
level at the unit's offset with no hold, `v1` after the district pull or cap, `v2` after the
national steps, `v3` as served (the base). The holds are `[v1 - v0, v2 - v1, v3 - v2]`;
`v0 - now` splits between the region delta and the exposure term `0.5 x` (`exposure_beta` 0.5,
`x = -ln((f + 0.5) / (f_ref + 0.5))`, tau 1.5) by exact Shapley values on the chance scale,
whole by the largest remainder. The panel shows the standing as what is left: `base.points -
now - region - holds`. The deciding schools are `serve.eligible`: a district's schools other
than private, charter and virtual ones, else all of them.

The forecast step: the usual snow `u` and the snow alone's floor `b = min(max(alone, u/3), u)`
are solved at the published class start. Where `ceil(b) < floor(u)` (hundredths) both show,
each inside the exact range (from `b` to `u` the floor holds the total at 0, so the chance stays
at the start); else `u` alone, to the nearest hundredth, moved one toward the exact `u` where
the chance at the shown one does not round to the start. The snow rule's slope is 3.0 on
warning days and 1.65 on advisory days, with an offset of 0.5 in; each past forecast counts as
one amount for its range (`SNOW_CODE`), cut to the part still to come after 9 PM where the
climate counted the window whole; a snow or ice morning counts as cold as often as the
place's quiet and cold mornings among those days (`cold_mix`).

The record note: the committed model's `y` (no school), `yd` (a late start) and `n` (labeled
days), summed over the class's situations without `advisory_after`, by `labels.outcome_of`'s
rule (no school at half the eligible schools closed or remote for the weather or with no reason
given; else a late start at half delayed; school only when a whole morning list shows at most 1
in 10 lit; any other day left out). The lists were kept mostly on storm mornings, so the note's
fold gives the sums across all districts (`record_sum`) and never calls a count how often a
district closes. What weighs a district's own record in an alert day's chance is "Each district's own
history" (above). It reads the states' own school records and this winter's proven days, never these
sums.

**Each district's own history** (`history`, there while that switch is on): one row for every district
whose part moves a day by a point or more, `[district, advisory, advisory the day after, storm
warning, storm warning the day after, another warning, another warning the day after, advisory start,
warning start]`. The first six are in the points the pass publishes, before the forecast. They are
already in the day's base, so a page takes them out of the "place" step and gives them a row of their
own. The chance on the morning after a day the district itself had no school is never lowered, so
those columns are never under 0. The last two are where the district's class days start without its
own history. A day of a state's own record says which of the six it has, by its alert and its
`after`; a `class` day does not say whether it comes right after a day without school, nor whether
its state's record leaves it out, so there the page takes the start from the base. With no part there
is no `history` at all, and the file is byte for byte what it was. The guard below checks each row
against the starts the pass serves.

What the panel says of it (`pastPoints` and the functions after it in `web/src/app/steps.ts`; the
words are `build.history...` and `headline.history` in `web/src/copy-chance.ts`), all of it only
where the file has a row for the district, so the page follows the data with the switch on or off:

- **Its row** stands right after how often the alerts come here: "What Maple Street Schools did
  before", with the points. What it says under that depends on the block of "How easily a school closes"
  (below) on the same panel, so that no page says one thing and its opposite, nor one thing twice:

  | The panel | The row says |
  |---|---|
  | The block, and its counts bear out the way the chance moved | nothing more: the block said it |
  | The block says "about as much" (tier 3), or the other way | "Storm by storm, that still lowers this chance a bit." |
  | No block | "Next to districts nearby, storm by storm, that lowers this chance." |
  | No block because of the day (a flood next door), and its counts are known and bear it out | "No school on 6 of 8 storm days. Nearby: about 3 of the same 8." |

  The block's counts are totals; the number behind the points is worked out storm by storm, and also
  counts mornings with no alert. So by edition 1 a third of the districts that move are in tier 3, and
  for some of them the totals lean the other way. A storm of this winter can also take a number past
  its tier, which only a new edition changes. "Bear out" is that section's rule for a difference that shows.
- **No row** for a move under a point, on a cold or tropical day, for a private school or for a
  district without a part.
- **The headline** names it only where it moved the chance by 3 points or more, more than every other
  row after the start, and the counts bear it out: "Maple Street Schools had no school more often than
  districts near it. So the chance goes up." Everywhere else the day keeps the headline it has without
  it, or, on a day that starts from the class level or a state's own level, "A winter advisory is out for
  Tuesday. The parts below add up to this chance."
- **On the day after a day off its points can be too many.** Such a day starts no lower than the floor of
  the day after (by its forecast high), with or without the part. Where that floor would have held it
  anyway, the row still shows the part's points and the start is that much lower, so the sum is right
  but the chance would be the same without it. The standing file has one row for all of a district's days
  and the floor goes with each day's forecast, so the file can't say it. By edition 1 that is up to 27
  districts for a kind of day.
- **A class day whose base is none of the row's own starts** has no steps at all: the start is said as
  published ("The fallback", above). A wrong split is never shown.
- **Until the standing file is read**, an alert day of a state's own record says only where it starts.
  How much of it is the district's own is not known then, so the page does not say it as a share of
  the state's days.

**An alert day of another state's own level** (`state_record` with a state other than Missouri: the
days of `own_part.state_level`): "In Ohio, days like this close more schools than in most
states. So the chance starts at 48%.", or "fewer", or "about as many", by its start without the
district's own history against the class's level in the standing file (`levels.<class>.now`). Such a
level leans toward the class level, so it is no share of days, and the page never counts with it:
"about 27 in 100 of them had no school" is Missouri's alone. The page keeps the two apart from the
moment it reads the file (`state_level` in `web/src/data/forecast-detail.ts`). An ice storm or blizzard
warning day held up by the state's advisory days says so: "In Ohio, winter advisory days close more
schools than in most states. They start at 48%, so this day does too."

The guard (`standing.guard`): before a pass names a stamp it recomputes every deployed
district's and private row's start from the file's own `alpha`, `tau`, `nodes`,
`region_delta`, `winter` and `ref`, checks that the holds take it to the points served, that
each `now` is its level at the middle exposure and each `record_sum` its rows' sums, and that
the file is within `serve.standing_budget_raw_bytes` (4,000,000) and
`serve.standing_budget_gzip_bytes` (600,000). Any failure: no stamp, no file, today's why
(`tests/predict/test_why_steps.py` plants a wrong `winter`, `alpha`, `tau`, hold and record sum).
The guard also refuses a file the panel has no words for: a shown usual snow whose zone weighs
even snow off 1.0 (`even_factor`; 1.0 in every US zone today), and a private school whose region
moves a class other than the advisory one (its row holds the advisory part alone). Each held row
ends with a mask of the stages that moved the chance at all (1 the district pull or cap, 2 the
national steps), so a stage that moved it under a point is a "0" row.

The truth test (`check_steps`, run over the synthetic world's district and private class days
and over every `latest.json` the storm drill's host gets, `tests/predict/test_drill.py`) takes
each start from the file's own numbers and asserts `now + standing + region + held` is the base
and the base and the lines the chance, with the region and the standing each within a point of
their exact Shapley parts. OWN-rule's shares (half, half, 1 in 10) and the steps' fixed numbers
(10 more days, 30 inches, 500 feet, 15 F to 0 F, 0.1 inch of ice like 1 inch with snow follow
on, 2.5 inches off, the plausibility clauses) are tested against `config/predict.yaml`, so the words and the code cannot
drift apart.

Size: a read class day grows by at most 51 bytes, one left out by 7 (`,"fc":9`). With the
longest class lines and the widest fields a class day is 540 bytes against the 234 of the
least worst case's own day, so 1.45% of its district-days carry lines before the pass steps to
`Fit.NO_REASONS` (`CLASS_LINES_FIT`, `tests/predict/test_loop.py`); a class day whose forecast
is left out is never longer than that case's own day, so `NO_REASONS` holds every chance.
Where every district without a record is on a class day with `fc` and a previous chance on both
days, the whole file is over by under 7 bytes a day and keeps every chance at `NO_RECORDS`; the
night chart then fits 8,935 districts (`NIGHTS_FIT_CLASSED`). The standing file is about 0.9 MB
raw and 0.2 MB gzip today; its widest is under the raw budget and, with random digits and no
hold, under the gzip budget; with every hold stage on every unit it is over the gzip budget and
refused. The standing file goes up with the first file that names its stamp and never again:
a process start first reads the stamp's path from the host and uploads nothing when it is there
(a host it cannot read gets the file). A file naming a stamp whose bytes were not in hand says
so in the log and the panels keep today's why. The live host keeps every stamp's file: the
host's commit API writes files and never removes them, so old stamps stay until a cleanup (a
follow-up for the lead).

The page reads the stamp's file through the live roots as it reads `latest.json`
(`web/src/data/standing.ts`; the second root's proxy allows `predictions/standing/<stamp>.json`),
starts the read as soon as a predictions file names it with a storm-class day in it, before any
panel opens, and tries a failed read once more a minute on.

## How easily a school closes

`predictions/habits/<k>.json` says how easily each district closes beside the districts around it,
in one of five tiers, for the "How cooked are you" part of a school's page. **It is on**
(`serve.habits: true`). Off (`false`), no file is made, `predictions/latest.json` names none, and every
public file is what it was without it, byte for byte. **No chance reads it**, on or off. The files are
made by `pipeline/snowlight/predict/habit_files.py`, their shape is
`pipeline/snowlight/schemas/habits.py`.

**The rows come ready made.** The tier and the counts of each district stand in the last eight columns
of the pinned file of "Each district's own history" (above), made with the same number the chance
reads, so the page and the chance never tell two stories. A pass counts, fits and remembers nothing: a
tier changes only with a new edition of that file. The switch needs `own_part.sha256`, and works with
the part itself on or off (`own_part.serve`). The way back is to revert the commit that switched it on,
after the newer ones ("Switching it on, and the way back", above).

**Counted inside the same storms**, so more snow never reads as an easier school:

- **Around here**: the ordinary districts within 25 miles, middle of a district's schools to middle;
  with fewer than 8 there, within 35 miles, then 50. A charter district is never compared with.
- **Days**: school days with a snow or ice alert by 9 PM the evening before (extreme cold alone is
  not counted) and a known outcome, on which at least 5 of those districts had the same kind of
  alert and a known outcome. "Had no school" is closed or taught at home; a late start or a short
  day is a day with school.
- **A storm** is a district's days on school days in a row. A day is a toss-up when 20% to 80% of
  the districts around it had no school.
- **The number** (`theta`) also counts mornings without an alert on which a tenth or more of the
  districts around it had no school. Those are not in the counts a row shows.

| Tier | Its days with no school against the average around it | Sure | Also |
|---|---|---|---|
| 1 | fewer by 2 days or 30% of its toss-up days, and at most two thirds of the average | 95% | among the lowest tenth around it; the filing guard |
| 2 | fewer by 1 day or 15% of its toss-up days | 80% | the filing guard |
| 3 | a smaller gap than that, either way | not 95% to one side | |
| 4 | more by 1 day or 15% of its toss-up days | 80% | |
| 5 | more by 2 days or 30% of its toss-up days | 95% | among the highest tenth around it |

Every tier needs 6 storms, 2 of them with a toss-up day. **Anything else has no row**, and with no
row the page says nothing: a gap that luck could explain is never called "like the rest".

- **The two counts in the sentence must bear the tier out** (the lead's ruling, Dec 26, 2026). A
  difference *shows* from 2 days that are 5% of the storm days or 15% of the nearby number. It is
  *big* from 3 days that are 10% or 30%. Tiers 1 and 5 need a big one, else they are 2 and 4; tiers 2
  and 4 need one that shows, and "like the rest" one that does not, else there is no row. **The six
  numbers rule in one place**: `SHOWS` and `BIG` in `pipeline/snowlight/schemas/habits.py`, where
  `borne_out` looks at the two counts of every row again and refuses one they do not bear out. The
  maker of the file of rows and the site's reader hold the same six. `test_habits.py` and the site's
  `habit.test.ts` are held to one list of rows and to the answer for every tier and every two counts
  of up to 80 storm days (`tests/predict/golden/habit_rows.json`).
- **The filing guard**: a closing nobody filed looks exactly like a strict school. So tiers 1 and 2
  need the same guard that lets a chance go down ("Each district's own history", above). One line in
  the file that breaks this and none of it is used.
- **A charter district** (every school of it is a charter school) is never tier 1 or 2. Its row says
  it was judged from all its schools; a regular district's row does not speak of its charter schools.
- **West Virginia and New Mexico have no row**, and neither does any **private school**: the states'
  records don't name them. One district of those two states in the file and none of it is used; the
  schema refuses one as well.

**The files.** `k` is the district's id modulo 127, a private school's id read in base 36 modulo 127,
as for the parts. All 127 are there, the empty ones too. A row is `[id, tier, days, none, home, near,
storms, winters, all]`: the days compared, those with no school, those taught at home among them, the
days the districts around it had no school on average on the same days (rounded), the storms, the
winters, and 1 for a charter district. No place in a list, no own part and no sureness is in it. The
stamp is a hash of every row and the rule's version. The predictions file and its parts name it in
`habits`; the files go up in the same commit, and only when the host's are of another stamp. Any
failure is one warning and no stamp, never a pass that does not publish.

### On the page

After the day's answer, a school's panel and a district's panel can say one of five phrases about
the district, with the count it rests on and a picture to send to a friend. (A private school with a
row of its own would be told about the school itself. No file has such a row today.) The phrases and
every other word are in `web/src/copy-habit.ts` and nowhere else. The tier comes ready-made: the page
works out nothing, and gives no rank and no number for it.
`web/src/data/habit.ts` reads the row; its number of the file is held equal to `data/open-address.ts`
by a test. The six numbers of the two counts are in `web/src/data/past.ts`, which the why reads too.

The page says "had no school", never "closed": a day of school at home counts. A row that is not
of this form, or that the pipeline would refuse (two counts that do not bear its tier out, a charter
district called strict, a district of the two states with no row), is not shown.

**The switch.** `predictions/latest.json` names the files by a `habits` stamp. Without it no panel asks
for one and nothing of the block is on the page. The block's code comes with the first panel that has
a place for it, and the picture's with the press on "Show a friend"; the first script holds neither.

**A late block stands below the why.** The block's place is right under the chance. Where its row is not
in a second after the chance is drawn, it comes in below the why instead, for as long as the panel shows
that place, so it never pushes down what someone is reading (`web/src/ui/habit-place.svelte.ts`). The why
itself takes the counts in when they come: the text of its row, and at times the headline, changes then.

**When it says nothing.** A place without a row gets no block and no word on why. Neither is there one:

* on a past day of the map, and while the panel is loading;
* where a line on the panel (today, tomorrow or a later day) names a flood, a hurricane, severe
  storms, heat, an outage or a cause the page has no words for: only snow, ice, cold and no reason
  at all leave it there;
* where the chances name such weather for the place, or a hurricane or tropical storm watch;
* where a school of the place's own district or of one next to it is listed today or tomorrow for a
  flood, a hurricane or severe storms. No file the page reads carries a flood alert, so this
  is how the page knows of one. Until it is known whose such a school is, the block waits.

`web/src/app/school.ts` `habitFits` is the rule, for both panels.

**The picture** (`web/src/ui/habit-card.ts`) is drawn on the device: a post and a story, with the
place's name, the phrase, the five marks and the count. The link beside it is the place's own,
`?school=<id>` or `?district=<id>`.

## The usual call time (predict-next CALL-TIME: off)

**Closed for good (Dec 24, 2026).** The chance will not fall because a district's usual call time has
passed. What only looks stays: the counts line and the proof of which lists were read ("live reads
(off)") run and log as below. Everything under this note stands as it was written; where it says that
CALL-TIME-2 comes later, it does not. Why:

- It can only lower a chance, and only in the morning.
- It may do that only where every list of the district is proven read, and none has been proven yet.
- The part that would switch it on was never built.

If the idea comes back, it comes as a new part with a new rule, written before it is scored, on live
labels.

The owner asked (Nov 2) for "average call time, with the chance declining once it passes", and
only while the district's lists were read healthily (audit piece 19). CALL-TIME-1 lands the
samples, the estimator, the proof that the lists were read, the decline, its registered test and
two counts lines, with the term **off**: nothing served changes, the golden serve files and the
frozen rows are as before (but the header's `live_score_sha256`, now 6484a3c3...: `call_time`
registered, the term off, no served value changed), and only `predict read-labels` imports
`predict/call_time.py`. The archive cannot time a call (it holds capture times, not map times),
and no storm morning has come since the live read began, so nothing here is fitted yet.

**Samples are map times.** A district's call on school day D is the first local minute of D's
final day timeline at which the map showed it no school for the weather (the labels' share rule:
at least half its eligible schools closed or remote for the weather) on an advisory, warning or
cold day. Before 18:00 the evening before it is *ahead* (no sample); 18:00 to midnight, *evening*
(kept apart, never in u); midnight to 09:30, *morning* (the samples); later, *late*. A day with any
school of the district taken back (relit or not), a likely break or another directory's timeline
gives none. The minute is the wall clock's, also on the days the clocks change.

**The usual call time u.** The median of the district's own morning calls (weight 1 each) and 3
pseudo-samples at its pool's median. The pool is the district's market on D (the registry market
of its tier-A list with the most days of a whole read in the record's 14 days before D; ties: more
captures, then the lowest id, so a dead lowest-id list never picks it) when the market's districts
hold 10 morning calls from 3 districts; else its state on that minimum; else none, and then no
term (never a national u). With 3 own calls the decline starts 15 minutes past u, else 30. u is
worked out again on each run from the final day timelines before D (public, kept for good), with no
store of its own. A call also needs its day's weather class, and that comes from the predict
state's class snapshots, which leave the state after 45 days (the evidence store keeps them, and
the predict job does not read it). So for now u reaches back only about 45 days, not to every
final timeline: a district's own u and its pools forget older storms, and the counts line's u
kinds count only the calls of those days. Keeping each final day's class for good (codes only), so
u grows every storm morning, is left to CALL-TIME-2.

**Proof that the lists were read.** Every tier-A list of the district that the live reader attempts
(it is in the registry) is required. One with no whole read in the record's 45 days is *dark*: it
proves nothing, and by the lead's ruling it is still required, so its districts are never proven
and a reading failure (refused, failed, deferred or never whole) can never lower a chance; the
counts line counts those districts by cause where the host holds the ledger's outcomes (below). A list only the archive knows is not required. Tier B
never proves. At each slot end s, L1's read checks 1 to 3 run on a copy of the rule windowed
[05:00, s) and on D's record cut at s (no read or peer read after s), with condition 4 for the
district; each required list's mark is the end of its latest qualifying slot whose read holds no
unplaced row, and P(s) is the earliest mark (none while any required list has none). P* is P's
running maximum: a failed, refused, deferred, partial, unshown, stale, unhealthy, thin or withheld
read adds no slot, so P* holds. If a required list's mark falls (its latest qualifying slot fails a
peer check of the longer window, `stale_populated` or `voided_empty`, and no later slot
qualifies), D's proof is void: Delta 0, a rise, counted. A row naming the district for D or for
every day (`*`) in D-1's record or in a slot before s ends proof the same way; a row with no
status names its districts `*` `?`, so it does too.

**The decline.** x = 0 before proof; at each slot end s_k from 05:30 to 09:30,
x_k = max(x_{k-1}, min(P*_k - (u + g), x_{k-1} + 30)), held after 09:30; Delta =
ln(m + (1 - m) exp(-x / tau)). (m, tau) come only from the registered domain F: m 0.35 to 0.60 by
0.05, tau 20 to 90 minutes by 5, and Delta(30) at least -0.40, 75 of the 90 points; a point outside F
is refused, never clamped. On F, Delta is never under ln 0.35 = -1.05, and since x grows at most 30
a slot and the curve's steepest 30 minutes are its first, no slot falls more than 0.40. Before any
training date (m, tau) is (0.35, 45), whose first 30 minutes are -0.3802:

| minutes past an own u (grace 15) | 15 | 30 | 45 | 60 | 105 | 165 | floor |
|---|---|---|---|---|---|---|---|
| x | 0 | 15 | 30 | 45 | 90 | 150 | |
| Delta | 0 | -0.20 | -0.38 | -0.53 | -0.83 | -0.99 | -1.05 |
| a 50% chance | 50% | 45% | 41% | 37% | 30% | 27% | 26% |
| an 80% chance | 80% | 77% | 73% | 70% | 64% | 60% | 58% |
| a 20% chance | 20% | 17% | 15% | 13% | 10% | 9% | 8% |

At the corners of F the first 30 minutes are -0.3802 (0.35, 45), -0.1203 (0.60, 90), -0.3721
(0.60, 20) and -0.2037 (0.35, 90). Once on, Delta would be added to the log-odds of the model's own
chance (no reason kinds, or kinds within the forecast adjustment's with the raw chance known: the
cells the frozen record keeps a `pr` for, never `said_open`, a lit status, an override or the
outlook) after L5, `serve._order_cap` and the G6 pull, then the publish floor and ceiling, on D's
morning and unlit districts only, the published delay held at its value without the term. Delta is
0 or below, so the class order and G6 hold.

**What the archive says** (counts only, probes p1 to p6). Own posted stamps: 614 districts with one
day, 123 with two, none with three. The first capture showing a known closing (1,547 days; capture
times, not calls): 172 before 18:00 the evening before, 3 at 00:00 to 04:00, none at 04:00 to 06:00,
281 at 06:00 to 07:30, 1,066 at 07:30 to 09:30, 25 later. A carrying list captured silent before
06:00: 8 of 2,388 known district-days, on one date. **How fast u can qualify** (p6, the morning
first captures of known closings standing in for calls: 1,350 on 31 dates in 909 districts): no
district held 3 in one season (1,062 held one, 144 two), and 115 districts reach 3 over 10 seasons;
of the 18 archive markets with any, 12 held 10 calls from 3 districts on their first such date (26
of 39 date-market pairs lit 10 or more). So a market's pool can qualify on its first storm morning,
while a district's own u takes about three closings: the first season is pool-driven.

**Switching on (CALL-TIME-2).** The switch will be automatic, as the owner asked for the bus hour
timing term: the shared live switch ("The live switch" below), which runs at the end of `predict
read-labels` (not in the learn step: L1's labels it judges by are restored after `predict learn`),
on only when the registered rule below holds on live mornings, with several passing evaluations in
a row, and back off if it later fails, each switch logged with its numbers. CALL-TIME-2 plugs in
its own block (`live_score.switch_call_time`: `arm_block` call_time, `arm_key` serve, the arms
the names `off` and `on`, no `frozen_key`, so it freezes no variant) and its code in
`live_switch.TERMS`: a group builder, its extra checks and its config checks. The group builder
reads D's frozen rows, D's labels, the config and L1's record folder, from which it reads only
D's inputs cut at each time (the folder holds every date's labels too, so the term's own code
keeps it from reading a label there, and its review checks that). It fits (m, tau) only on the
dates before D, from its own likelihood sums over F's 75 points kept once in each earlier
date's entry (in one of its groups, not in every one: in all 30 groups a date the state grows
by about 5.2 MB a winter, once a date by about 0.7 MB, on synthetic dates of its shape), handed
it as the ledger (those dates' frozen rows are released once counted), and their labels
through the switch's reader, which refuses D and every later date. In the switch every date is
judged once, from fits on earlier dates only (earlier seasons and the season's own earlier
dates), and is never judged again: the held-out season of the rule below is the archive test's,
not the switch's. Its extra checks
(its stratum lower bounds, its dropped-closing check, its calibration interval, its own supply of
200 at-risk district-times with Delta < 0, the LIVE-READS-landed gate) see every group it built,
informative or not (a band where every district at risk stayed open is part of the calibration),
and read its registered numbers from `live_score.call_time`, which they are handed with the
rule. Its rule maps onto the switch's: `on_lower` -0.005 with `tolerance` 0.005 (its lower bound
at least -0.005 holds as over -0.005, and its gain at least 0 as over 0: they differ only on an
exact tie, which goes to off), no `new_date_min` (it has no clause on the new date), its 8 dates
and 3 states as the switch's supply, `supply.date_classes` and `supply.rows` 1 and
`max_date_share` 1.0 (its 200 rows are its own check), and `class_min` rows 1 and date_classes
1, so every class with a row binds and its clause (2), no class under -0.005, holds for each
(the bus term's 100 rows over 3 date-classes would let a small class under it pass).
CALL-TIME-2's review measures its state's size and replay time on a winter of its shape. Its arm reaches
its per-pass decline through `live_switch.served_value` (the run's served arms, on each pass),
since its value is read outside the anchor, which alone is built from the served config. The
ledger, evaluation, truth table, replay, state and lines are the switch's, unchanged; a test
plugs in a term of that shape (name arms, strata, sums, a fitted arm, an extra check over every
group with a registered number) and checks the frozen record and serving with it. Until
LIVE-READS lands (the per-pass proof from
the live reader, with a test that it equals `call_time.proof` on the same record cut),
`live_score.call_time.serve` is `off` and config refuses any other value. The rule, registered now
with every number (`live_score.call_time`, under `LIVE_SCORE_SHA256` and its test): rows are each
live date with an advisory, warning or cold class, every 30 minutes from 05:30 to 09:30 and at
10:00 (the held value); at risk are the class's districts in L1's read set with a served frozen row
(`s` 1, `pr` known, no `sa`; `d0_0507` before 06:30, `d0_0630` from 06:30), not lit no school and
not named by then; L1's labels score them (unknown dropped, counted). OFF and ON share the frozen
base; the score is the within-date conditional log-likelihood of which districts closed given how
many, with a 2,000-resample date-block bootstrap and 90% bounds, in bands [05:30, 06:30), [06:30,
07:30), [07:30, 08:30), [08:30, 09:30] and 10:00. (m, tau) maximise the training rows' likelihood
over F: with one live season, the dates before D; from two, each season held out, with no call of
it in a fitted value. It needs 8 dates, 3 states and 200 at-risk district-times with Delta under 0,
and turns on only with: the overall gain at least 0 and its lower bound at least -0.005 a
district-time; no class under -0.005 and no stratum of 100 or more such rows with a lower bound
under -0.005; at least -0.005 with every dropped row a closing; the observed closings on Delta < 0
rows, pooled and per class, within the 90% interval of ON's expected count and no further from it
than OFF's; every safety check; and LIVE-READS landed.

**The counts line.** After each run's summary, `predict read-labels` logs one counts-only line per
day it added, `call time (off) <day>:` calls by kind and lit after a reader gap (the lighting list
had no whole read in the hour before); the read districts of a class day by the kind of their u
(own, market, state, none); the districts named `*` in D's or D-1's record, and of them read; at
07:30, those at risk, named by then and dropped later; the districts proven by 06:30, 07:30, 08:30
and 09:30; voided; and the unproven by cause (no required list, dark lists, a required list with
no qualifying slot, named). At risk at 07:30 counts only districts with a served `d0_0630` row (the
rule's freeze from 06:30), so one with only a `d0_0507` row is not served. A district with dark
lists counts once, under every cause they show joined by `+` (`dark refused+failed`). The cause
is the ledger's last outcome of each dark list, and the predict job reads the live state's export,
whose ledger is schema only (no rows, no outcomes), so there every dark district counts as `dark
(cause not on this host)`, never as one cause guessed; the causes show where the full ledger is
read (the box, a dry run). Counting them by cause in the predict job needs codes-only outcomes in
the export, a privacy decision for the lead. Only the timelines of final days whose class
snapshot the state holds with a district of an advisory, warning or cold class are read from the
host, each once a run. The line stops 80 s after the step began: the workflow sets
`READ_LABELS_STARTED` (`date +%s`) before `uv run`, and every limit of the step (the live switch's
45/55/65 s, this line's) counts from it, the time `uv` takes to start included (else from the
module's import). The clock is checked before each day, each timeline read, the morning record's
parse and each district, so no host read or new day starts past 80 s and a stalled read (20 s a
phase) ends by 100 s, inside the step's 2 minutes; then one `skipped past 80 s` line is printed
instead. Only that limit is a skip (a private signal): any other timeout, a socket's or a
library's, is the one warning any error is: it never changes a label, the audit, `added` or the
exit. F itself is held to the registered block: a settings object whose grids, first-slot bound
or step differ from `config/predict.yaml`'s is refused, however it was made. Beside each counts
line, `call time digests <day>:` gives the live parity population's size (every district of a
term's class at D's snapshot whose R is not empty), a context digest and the proof digests at
06:30, 07:30, 08:30 and 09:30 local (below).

**The live proof (LIVE-READS: shadow).** A serving pass could not tell which lists were read this
morning: the predict job held the live record only as the export, written at the end of each
320-minute live-read run. Now the live reader ships each changed morning day file at every :00
and :30 UTC mark to two private tables of its state database (`docs/live.md`, "The state"), and
after each serving pass (published or dark, so the reads never hold a file back) the view
(`predict/live_reads.py`) reads them with SELECTs only:

- s is the latest :00 or :30 UTC mark at or before now less 15 minutes (the version shipped in
  that mark's idle time holds the slot before s). One request reads D's and D-1's heads; a new
  version brings its parts (16 a request), checked (count, sha256, gzip, the day file), and every
  district's proof is made from scratch by `call_time.proofs_for`, the one implementation the
  counts line uses, so a view and `call_time.proof` on the same record cut agree by construction
  (the parity tests drive SYNTHETIC mornings pass by pass through the live record and its
  shipper and find zero differences at every slot end). Each district takes the proof at its
  latest local slot end at or before s (the 10:00 row held).
- The context, once a run per class morning: read-labels' own proof inputs
  (`read_cli.proof_inputs`: the list stats, the lists read with no second list, the record's
  whole reads, D-1's `*` namings) from the export, L1's coverage, the registry, the directory
  and the run's class snapshots, with day timelines from the live host's Pages copy (no API call).
  Nothing of it is read before it is needed: `make_pass` only wires the view (any failure there
  is one warning and no view, the passes run as before), and the registry, the coverage and the
  export (unpacked into a scratch folder, removed at the run's end) are read once a run, when
  the first class morning's context is built. A day with no district of a term's class at its
  snapshot is asked again at the next mark, and nothing is unpacked or read for it. A class
  morning whose export gives no context (no live state, `none (no live state)`, or an empty
  population, `none (no population)`: its districts have no covered list) is built once and is
  a final no that run, counted among the summary's builds.
- The build is bounded: it runs on a worker thread the view joins after 90 s (past that: no
  context that run, coded `none (TimeoutError)`, and the pass goes on), its own bound (a later
  build never moves it) is asked between its phases and before each Pages read, and each Pages
  read has 10 s (connect 5 s), so a stalled read ends the build by 100 s at the latest. A
  build that fails (a damaged archive, a registry that does not read, any error, a
  `SystemExit` on its thread included) is coded `none (<type>)` and not tried again that run;
  it never raises into a pass. At the run's end a build still running is told to stop (its
  next check raises) and waited for 5 s before the scratch folder goes; one still running
  after that removes the folder itself when it ends, so nothing it writes outlives the run. Measured on a SYNTHETIC 45-day export with a storm day in
  five (this 4-CPU machine, under the heavy lock, timelines not read): 2,000 districts and 500
  lists (16.2 MB raw), p50 12.4 s, p99 14.2 s over 7 builds; 4,000 and 1,000 (28.1 MB), p50
  24.6 s, p99 25.9 s over 5. Each Pages read of a storm day's timeline adds its latency, which
  is not measurable here. The unpack inside it: 2.2 MB gzip p50 0.21 s, p99 0.22 s; 4.1 MB p50
  0.36 s, p99 0.37 s. The build holds the pass after which it runs by that long, once a run.
- No proof is the safe side, coded, one line a run per code: `none` (no class morning or
  context, with the reason or the error's type), `missing` (no head of D, or no D-1 record
  shipped or exported), `stale` (`through` before s, or no slot before s: the reader did not
  run; or `stale (d-1 not final)`, below), `unreadable` (parts missing or failing their checks,
  after the previous version's, which a reader racing the shipper's delete reads; D-1's head
  too, when it is the newer D-1),
  `mismatched` (another day, schema or directory, or `through` more than 2 minutes ahead of
  now), `d1` (no answer; 5 s a request, or no secrets) and `late` (past 10 s a pass, counted
  from after the context). A view never raises. A version read from the head's previous parts
  is kept under its own sha256, never the head's: its line names that version and its
  `through`, and the next pass asks for the head's parts again.
- One line per new (version, s): `live reads (off) <day> <s>Z: version <12 hex> (through
  <HH:MM>Z), <n> districts: proven, unproven, named, void, before first slot, history changed;
  context <12 hex>`, then the proof digest at each of 06:30, 07:30, 08:30 and 09:30 local once s
  has passed it in every zone. `history changed` counts the districts whose proof at a slot end
  the line before had already reached differs in this version (a slot rewritten after shipping).
  The context digest covers every input of a proof but D's record: the population with each R,
  the lists read with no second list, the districts D-1 named for D (with the kinds) and for every
  day, the lists' counted captures, and L1's station stats (each source's populated reads, median
  rows and placed share, which L1's stale rule reads). A digest equal to read-labels' says the
  view saw what the final record shows; a different one with an equal context digest names a slot
  changed after shipping; a different context digest names the inputs (read-labels' station
  stats span the whole folder, days after D included, and its D-1 is the export's). The run ends
  with `live reads (off): <views> views, <lines> lines; no proof <code> <count>, ...; history
  changed <n>; slowest <s> s; context <s, each build> s`.
- D-1's rules (the districts D-1's record named for D, and for every day) are one implementation,
  `live_labels.named_for` and `live_labels.named_every_day`, which the learning step's source,
  read-labels' proof inputs, the counts line and the view all call. D-1's record is chosen by
  its `through`: the shipped head when it is at least as new as the export's D-1, else the
  export's. D-1's evening namings (its `named` rows are kept after 21:00 UTC, its reads are
  not) reach the channel only through the final ship after 00:00 UTC, so a D-1 proves only
  when a record known final stands behind the choice: the head's own version shipped after
  00:00 UTC of D, or an export that records a pass of D (its run went past midnight). Else
  every pass is `stale (d-1 not final)`. A shipped head at least as new as the export's that
  does not read gives its own code (`unreadable`, `d1`, `late`), never the older export. The
  parity tests cover D-1 naming D, D-1 naming every day (both end proof as `named`), a shipped
  D-1 other than the export's (the newer is read), a shipped 21:00Z D-1 against a final export
  that names D (`named`; with an export not final either, no proof), a newer shipped D-1 that
  does not read (`unreadable`), and no D-1 at all (`missing`).
- Shadow only: `serve.live_reads: true` sits outside `live_score` (its sha256 is unchanged); the
  view reaches no served value and no frozen key (a test runs the frozen passes with a view of
  proofs and finds every public and frozen byte equal), and `call_time.serve` stays off only.
- Measured on SYNTHETIC mornings (in-memory D1, this 4-CPU machine, under the heavy lock): a new
  version's view, 2,000 districts and 500 lists, p50 2.10 s, p99 2.48 s over 7; 4,000 and 1,000,
  p50 6.21 s, p99 6.82 s over 5 (almost all of it `call_time.proven`, as in read-labels); the
  same version at a later pass, p50 0.023 s, p99 0.036 s (2,000) and p50 0.072 s, p99 0.103 s
  (4,000). A view past 10 s is `late`, never a lowered chance. Up to 25 versions a day reach a
  run.
- Read-labels' digest line shares the counts line's record cuts and is printed after it, so a
  limit reached in the digest's proofs loses only the digest line. Its added proofs, measured as
  above: p50 0.34 s, p99 0.71 s (2,000 districts) and p50 0.79 s, p99 0.86 s (4,000), against
  p50 2.09 s and 5.56 s with a second set of cuts.
- Rare edge cases. **A shipment dies mid-write**: its parts went first, so the head still names
  the last whole version and the view reads that one (`stale` once s passes its `through`). **A
  reader races the shipper's delete**: it reads the previous version's parts, else one
  `unreadable`. **A restart**: the successor pulls the record of the last push (up to 30 minutes
  behind the head, more once the push is hourly), its shipments are refused until its `through`
  reaches the head's, the view codes the head `stale` once s passes it, and P holds over the gap;
  slots the successor writes again count in `history changed`. The successor's record can lack
  the slots the head held after the last push (up to 30 minutes, an hour once the push is
  hourly), and the proof recomputed on it can hold where a lost slot had ended it; that is
  counted in `history changed`, and read-labels sees the same record. **D-1's age**: a shipped
  D-1 that is not final (its 21:00Z version, the final ship after midnight lost to a D1 outage
  or failed pushes) gives way to a newer export's D-1, and with no final record behind either
  every pass is `stale (d-1 not final)`; a newer shipped D-1 that does not read is `unreadable`,
  never the older export; an export's D-1 cut before D-1's evening ended (its run ended before
  midnight) is not final. **Two passes race**: one loop runs
  at a time (the job's concurrency), and an old epoch's head write is refused. **A clock goes
  back**: a pass writes into a shipped slot, the next version recomputes every proof from scratch
  and the changed districts count in `history changed` (CALL-TIME-2 caps the served x step); a
  clock forward makes `through` ahead, `mismatched`. **A deploy mid-morning**: predict's next run
  rebuilds the context and every proof (the context digest moves); a record schema the running
  reader cannot parse is `mismatched` or `unreadable` until predict deploys. **The required set
  changes mid-morning**: R is fixed per run (its registry and coverage); the next run rebuilds it,
  and a list that joins has no mark until it qualifies, so proof ends early (a rise), never late.
  **A damaged export**: any decoding error (a broken gzip stream raises `zlib.error`, which is no
  `OSError`) is a `StateError` at the unpack and `none` at the view.
- POSTLAND: the first live-read run logs `morning shipped:` at each mark (its real D1 latency:
  p50/p99 from those lines), `read causes:` at its export with counts only, and no `ALERT state
  push failed` on a mark where a ship ran; the first class morning's serving lines show versions,
  no `unreadable` or `mismatched`, `stale` under 5% of passes, digests equal to read-labels' or a
  named cause, and the summary line gives the slowest view and each context build's time.

**Limits.** The term never fixes the standing cold rows (the live lane's; `docs/live.md`, "What
`unknown_start` counts"). Their cost to the samples is a late or missing call, never an early one
(the map cannot show a call before a read of a list holding it): a closing posted on a list read
cold lights only from another list or not at all, and one lit after a reader gap lights late, so
u errs late and the decline starts later, the safe side; the counts line counts calls lit after a
gap. Their districts are never proven (a `*` naming ends proof). The gate needs D's morning
record, which the cache keeps 45 days, while a call needs only the public timeline and its day's
class, so a call is never gated by its day's reads.

**After it lands** (POSTLAND): the first live-read run's export logs the census (the standing
against the re-cold rows), and the first `predict read-labels` after a class day logs the counts
line.

## The live switch (predict-next TIMING-AUTO: the bus term registered, served off)

The owner (Nov 3): serve no timing "until the bus one gets consistantly better in which case it
autoswitches on". The live switch (`pipeline/snowlight/predict/live_switch.py`) turns a registered
live-measured term on by itself only when it is consistently better on live storm mornings, back
off when it falls behind, and logs every evaluation and every switch with its numbers. The bus term
is its first term; CALL-TIME-2 plugs in later with its own block and code ("Switching on
(CALL-TIME-2)" above), not a change to the switch.

- **The registry.** One `live_score` block per term, `switch_<name>`, under `LIVE_SCORE_SHA256`:
  `switch_bus_timing` names its two arms (`arm_off` 1.0, no timing; `arm_on` 0.95, the bus term),
  the value they set (`forecast_adjustment.timing_after_bus`), the default arm (`off`, which the
  committed config must hold), its frozen variant (`bt` at `d0_0507`), its classes (advisory,
  warning) and every number of the rule below. Config refuses a committed value that is not the
  default arm's, `timing_bus` false while the block exists, an unknown arm or term, any number
  out of range, and a default of `on` (the truth table's ties, its evidence and its new-date
  clause all go toward off, so it is written for a term off by default). A term with no clause
  on the new date leaves `new_date_min` out. An arm is a name or a number, compared as stored
  (both arms and the committed value of one kind). `live_switch.TERMS` maps a name to its code:
  its group builder, its extra checks (handed the config, the rule and the ledger), its config
  checks and, for a term like the bus term, its shadow (the forecast
  adjustment's settings under each arm, whose chances each row carries as `v.<frozen_key>`; a
  term with no shadow takes no `frozen_key` and its rows carry no variant). Every frozen header
  names every term's served arm and key.
- **Arms only.** The state names `off` or `on`, never a value. Each run reads it once
  (`make_pass`, so the passes, the outlook and `predict learn` alike) and builds only the serving
  anchor from a copy of the config with the arm's registered value in it; the committed config,
  and so every frozen header's and `predict learn`'s `live_score` sha256, is the registered one
  whichever arm serves. The headers record which arm served (`switch`).
- **The key.** A term's state is made over its term sha256 (its switch block and its scope blocks,
  here `forecast_adjustment`) and the committed model artifact's sha256. A deploy that changes
  either restarts the term: an empty ledger, counting from the newest labeled date, the default
  arm, one line. Rows frozen under another key never count.
- **Rows.** Per L1-labeled date D and class, the served `d0_0507` rows with `v.bt` under the term's
  key that L1 labeled (`no_school` closed; `unnamed` or `delayed` open; tier A or B), where L1's
  class of the day is the row's. `v.bt` is the model's own chance under each arm at the `d0_0507`
  freeze, chosen and valued without any outcome (lit and said-open rows included; a freeze past
  by over 90 minutes is written missed); neither arm is fitted on live data, and the class levels
  both share were fitted on labels through D-1 at most, so nothing a date is judged by saw its
  outcome. A term with a fitted arm fits only on the dates before D: their labels through the
  switch's reader (it refuses D and every later date) and its own sums of them in the ledger
  (their frozen rows are released once counted). A term is also handed L1's record folder, for
  D's inputs cut at a time; that folder holds D's labels too, so this part of the guard is the
  term's own code, which never reads a label there, and its review checks it. The bus term
  reads neither.
- **Score.** Per arm, the exact conditional log-likelihood of which districts closed given how
  many (the snow amount term's within-date test), summed per group; per district-day, the sum over
  the rows. A group is informative with some closed and some open, moved where the arms' frozen
  values differ on a row. Only informative groups are scored and counted as evidence; a term's
  own checks see every group it built. Concordance (closed over open pairs, ties half) is
  reported only.
- **The ledger.** Every labeled date with a group enters once, in date order, with every group
  its term built (one where every district stayed open, or every one closed, included), and is
  frozen once counted (`through` advances over dates with none too). An evaluation is made once
  per ledger date holding a moved informative group, on the ledger through that date and over its
  informative groups: P the overall on less off a district-day; L and U the 5th and 95th
  percentiles of 2,000 date-block resamples (a block per date with an informative group) from
  numpy's `default_rng(23)`, so the same ledger always gives the same numbers; each class's own
  (a class binds once it holds 100 rows over 3 moved date-classes); N the new date's own. A
  date-class is a distinct date and class, however many strata a term splits it into.
- **Evidence** (switching on only): 8 moved dates, 10 moved date-classes, 3 states, 300 rows, no
  date over 40% of the rows.
- **The truth table** (ties go to the default, which is off for every term; N only where the
  term registers `new_date_min`):

  | served | verdict | when | then |
  |---|---|---|---|
  | off | confident | evidence, P > 0, L > 0, L >= -0.005, every binding class >= -0.005, N > 0, no failing extra | ON streak + 1; at 3: on, both streaks 0 |
  | off | not confident | anything else (each failing clause named) | ON streak 0 |
  | on | clear | P < -0.005, L < -0.010, or a binding class < -0.010 | off at once, both streaks 0 |
  | on | holding | not clear, and P > 0, L >= -0.005, every binding class >= -0.005, no failing extra | OFF streak 0 |
  | on | behind | anything else | OFF streak + 1; at 2: off, both streaks 0 |

- **What it means.** On the archive no timing beat the bus term within date, so the switch starts
  off. On synthetic winters drawn from the archive's informative dates (26 a winter): when the two
  are truly equal it turns on in about 1 winter in 14 (6.9%), and then serving it costs nothing on
  average, and it goes back off after a median 8 dates; when no timing is truly better, as on the
  archive, it never turned on in 1,000 winters; when the bus term is better by the archive's
  margin, it turns on in 92.8% of winters, at a median 12 moved dates. The live record supplies
  about 25 informative dates a winter, so the evidence is met between mid December and early
  February, and a quiet November cannot flip it: it adds no informative date.
- **The replay.** The served arm, both streaks and the evaluations are always the replay of the
  ledger with the committed rule (`switches` is the term's history, kept over restarts and
  exclusions; it is never served or said). A date later added to `learn.excluded_days`, or
  one a pair of `learn.excluded_rows` names (the ledger keeps sums per date and no district,
  so one row cannot be taken out of a counted date: the date is dropped whole), is
  dropped and the rest replayed in the next `predict read-labels`, as if it had never been
  counted; its line names the list (`excluded (learn.excluded_rows)`, or both lists for days
  of both kinds), and the switch never counts that date again, even if the pair is later
  removed (for a term with a fitted arm, the later dates keep the fits made with it, so the
  remedy that removes it fully is a restart: a revision bump); serving takes the default while
  the ledger holds it, and, with a warning, whenever the stored arm, a streak or an evaluation is
  not the replay (a hand edit, a bug, a numpy change in the draws), so the serving line never
  says a number the ledger does not give, and whenever `through` is after the run's UTC date
  (it only ever advances to a labeled date). The next step writes the replay, and repairs such a
  `through` to its ledger's last date (the dates after it are counted again, each entering the
  ledger once) or, with an empty ledger, to the newest labeled date; a ledger holding a date
  after the run's date is restarted over. Neither is counted past, and the frozen marker never
  passes the run's date. The step replays the stored ledger once and goes on from it over the
  dates it counts (the same numbers to the bit); serving replays it once a run. A replay costs
  about the square of the moved dates: 0.9 s of CPU at 250 (about 8 bus winters), and a test
  bounds it.
- **Where and when.** At the end of `predict read-labels`, after its audit and summary and before
  the call time counts lines, since the switch decides what that run's passes serve (the next
  read-labels is about 5.5 hours later). The step's process first builds its model (about 20 s;
  it reads no switch state and says no serving line, since it serves nothing) and labels the new
  days (7 s on Nov 2's labeled run), so the switch starts only before 45 s of the step. It starts
  no new date past 55 s, nor one that the longest date of the run so far would take past 55 s (it
  writes the dates it counted, `through` advancing only that far, and the next run counts the
  rest, so a backlog is never retried whole). It writes only before 65 s, unless a date it counted
  ran past 55 s: that write goes through with every date counted, so a slow date never stops a
  backlog. A host write and its read-back take a few seconds, at most about 20 s for the write
  and each read (a read-back that meets a lagging copy, or follows a write that failed, reads
  again after 2, 4 and 8 s: up to 14 s more), so the step's 2-minute limit can cut off only a
  worst-case or late one. That is safe: the write is one
  commit and the frozen marker is rewritten only after a read-back, so the days are kept (the
  lines of a write cut off after its commit are lost, since no counted date is evaluated again;
  a date that ran past 55 s is said at once, before the write, so a step cut off still says
  it).
  A storm date costs about 4 s to count (its frozen day 2.5 s, its groups 1.6 s); a quiet run
  needs under a second. The state is
  `predictions/switch.json` on the live host beside `learn.json`: counts, sums and state FIPS
  codes, no LEAIDs; written by a compare and swap (`guarded_write`: refused unless the host's
  bytes are the ones this run read, in the same commit on GitHub) and read back: at once, then
  again after 2, 4 and 8 s while the host gives other bytes (GitHub's API can answer with the
  file it held before the commit for a second or two). A write whose answer is lost (a timeout
  after the commit) is read back the same way: the lines are said as written where a read gives
  the new bytes, `nothing written` where the last gives the old, and otherwise the outcome is
  unknown, nothing is said as written and the marker stays. The passes read it in a
  new process soon after; one behind the frozen marker (a host replica that has not caught up)
  is read once more, and one still behind is served as read with a warning. After each
  read-back the frozen folder's marker (`frozen/switch.json`, `through`) is rewritten, and the
  folder keeps each finished day until the switch counted it ("The frozen record").
- **Lines** (counts and numbers only). Each run, per term: `predict read-labels: switch
  bus_timing (served off): through 2026-11-05; 0 of 8 moved dates, 0 of 10 date-classes, 0 of 3
  states, 0 of 300 rows; ON streak 0 of 3; 1 new labeled date (0 informative, 0 moved, 0 with no
  frozen rows)`. Each evaluation: `switch bus_timing: 2027-01-12 evaluation 9 (served off): 9 moved
  dates, 12 date-classes, 4 states, 412 rows, largest date 31%; on - off +0.0004 a district-day
  (90% +0.0001 to +0.0008); advisory +0.0006 (130 rows), warning +0.0002 (282 rows); this date
  +0.0011; concordance on 0.671 off 0.668; confident, ON streak 2 of 3` (an unbound class reads
  `(62 rows, not binding)`; a verdict names each clause that failed, `not confident: short of
  evidence (7 of 8 moved dates), this date at or under 0; ON streak 0 of 3`). Each switch:
  `SWITCHED on after 3 confident evaluations (...): timing_after_bus 0.95 serves from this run's
  passes`, `SWITCHED off: behind 2 in a row (...)`, `SWITCHED off at once: clear (lower bound
  -0.0121)` or `SWITCHED off: <date> excluded (learn.excluded_days); the ledger without it ends
  off`. An exclusion that leaves the arm as it was: `switch bus_timing: 2027-01-14 excluded
  (learn.excluded_days): dropped from the ledger; served off, ON streak 2 to 1` (or `ON streak 2
  unchanged`). The counts line ends, where dates were not counted, `; 3 labeled dates waiting
  for the frozen day of 2027-01-11`, `; 4 labeled dates from 2027-01-12 left for the next run
  (past 55 s)` or `; 2 labeled dates held at 2027-01-12, which does not read`. These lines are
  said only once the state they report is written; where it is not, each ends `(not written)`
  and a switch line says `would serve (not written)`. So are the two warnings of what a write
  will do: `::warning::... the stored arm, streaks or evaluations are not the replay of its
  ledger: the replay's (off, 9 evaluations) is written` (where no exclusion explains it),
  `::warning::... through 2030-01-01 is after the run's date: repaired to 2027-01-12 (its
  ledger's last date)` (or `(the newest labeled date)`, or `..., and so is its ledger's
  2030-01-01: restarted over it`) and `::warning::... switch.json does not read (<TypeName>):
  every term restarted over it`, which read `would be written (not written)`, `would repair to
  ... (not written)` and `would restart over it (not written)` when nothing is. Said at once:
  `::warning::... switch bus_timing: through 2027-01-14 is after L1's newest labeled date,
  2027-01-12` and `switch bus_timing: 2027-01-12 ran to 78 s of the step, past 55 s: kept`. Also `switch: skipped past
  45 s of the step`, `switch: skipped past 65 s of the step: nothing written`, `switch: a date
  counted ran to 78 s, past 55 s: written through every date counted`, `switch: wrote
  predictions/switch.json (5,812 B), read back` (or, written but not read back, a warning
  `wrote ... read back failed (<TypeName>)`; written and read back as other bytes on every
  read, `wrote ... but it did not read back as written (4 reads, none the blob 1a2b3c4d5e6f
  sent: HTTP 200 blob 9f8e7d6c5b4a, HTTP 304 blob 9f8e7d6c5b4a, ...)`; a lost answer read
  back as written, `::warning::... the write's answer was lost: predictions/switch.json
  (5,812 B) read back as written`; one not,
  `::warning::... <TypeName>: the write's outcome is unknown (the host holds other bytes):
  nothing is said as written and the frozen days are kept`), `::warning::... switch.json is
  2,104,000 B, over 2,000,000 B`, `switch bus_timing: started (no state; term sha
  1a2b3c4d, model sha 9f8e7d6c)` on the first run, `switch bus_timing: restarted (term sha
  1a2b3c4d to term sha 5e6f7a8b)` and
  `::warning::predict read-labels: switch: <TypeName>: nothing written`. Serving (every pass
  run and `predict learn`): `predict: switch: bus_timing served off (switch.json through
  2026-11-05, 0 evaluations)` or `... served off, the committed default (<why>)`, and for a state
  behind the frozen marker after a second read `::warning::switch: predictions/switch.json is
  behind the step's read-back (through 2027-01-12, the frozen marker 2027-01-14): served as
  read`. The freeze:
  the `d0_0507` `predict frozen:` line ends `, bt on 6,410 rows` or `, bt none (even factors
  differ by arm)`.
- **Edge cases.** A restart mid-step changes nothing on the host before its one-commit write; a
  kill after it leaves a valid state and an unwritten marker, so days are kept, and the next run
  rewrites the marker from the host. Two writers: the second's compare and swap is refused, it
  writes nothing, and the next run re-reads. A counted date whose L1 file changed (L1 never
  relabels) keeps its counted numbers and warns once for each new file; the remedy for a wrong
  day is `learn.excluded_days`. A labeled date whose frozen day the folder neither holds nor lists
  as released waits up to 7 days for the evidence step's restore (with every later date, counted
  in the line), then is passed as absent; the folder keeps a finished day 9 days, so the days
  after it are still there when it passes. A failed or refused host write changes nothing, its
  lines say `(not written)`, and the next run evaluates the same dates to the same numbers; one
  whose answer is lost is read back, as above. A host
  state that does not read serves the default in every run until it is mended, and the next
  `predict read-labels` restarts every term over it (one warning; the old bytes stay in the
  host's history); one of a later schema is never written over. An L1 file of a date that does
  not read stops the count before that date in every run, with a warning, while the dates before
  it are written: the remedy is to add the date to `learn.excluded_days`. A frozen day that does
  not read does the same until the folder releases it (9 days), when it passes as absent. A date
  taken out of `learn.excluded_days` after `through` passed it is never counted, and the counts
  line does not name it: the ledger takes dates once, in order. A group a term builds that is not
  counts and short names (a state that is not a two-digit FIPS code, a stratum or count or sum
  key that is not a short name, a run of five digits) stops the count before its date with a
  warning, and a failing clause that is not short plain text writes nothing, so no LEAID or list
  text reaches the state or a line.
- **Limits.** Every run reads, parses and replays the state, which no run prunes under one key:
  the bus term's is about 0.05 MB a winter with its evaluations (0.18 MB after 4), and a state
  over 2,000,000 B is written with a warning, so a term that keeps more a date says how it
  stays under it (or restarts each winter). The synthetic winters resample only the archive's
  13 informative dates, so the rates are indicative; the supply figure models archive-audience districts read at Nov 2's share. The
  N clause and `on_lower` 0 are stricter than a floor at -0.005 alone: with the floor alone,
  truly equal arms would switch on in 36% of winters, since the bus term moves only about 0.0003 a
  district-day, far inside 0.005.

Tests (`tests/predict/test_switch.py`): the registry and each refusal; the key; the served config
changes one value and the committed sha stays; the exact likelihood equals brute force; every
cell of the truth table (each clause failing alone, ties, an unbound class, 3 confident, holding
with L under 0, each behind and clear clause); a 3-date backlog is 3 evaluations, no new date
writes nothing, the replay is the live sequence; an ON reached on a day later excluded replays off
with a switch line, a robust ON stays on, serving takes the default meanwhile; a sha or model
change restarts; a relabel said once a file; failed, refused and racing writes (their lines `not
written`), a read-back that fails after a write, an unreadable state restarted over and a later
schema left alone; a hand-edited arm, a state that overflows or nests too deep and a replay that
fails all serve the default; the 45 s, 55 s and 65 s limits, a backlog counted over two runs,
slow dates of 14 s counted 3 a run with every run written, a date past both limits (and a run's
first) still written, a late write with no slow date refused, and a date that does not read; a
waiting date in the line; the keep window against the wait; a second term with name arms, no
shadow, strata, sums, a fitted arm that cannot read D's labels through the reader and an extra
check plugs in beside the bus term (served config, `served_value`, serving, the frozen headers
and shadows, and `tests/predict/test_frozen.py` freezes no variant for it); a term's check sees
every group it built and its registered number (a band where none closed turns its verdict) and
a date with only such a band enters the ledger with no evaluation; a stratified ledger counts as
the same unstratified one; an exclusion that moves only a streak, or nothing, says so with no
warning, and a fault warning waits for the write; a group or clause with a LEAID or list text is
refused; a rule with no new-date clause, and a default of on refused; a `through` after the
run's date served as the default and repaired by the step (to the ledger's last date, to the
newest labeled date, or restarted over a ledger date after it), with the marker never past the
run's date and a date L1 labeled after it never counted; hand-cut, dropped or edited
evaluations served as the default and rewritten; a lost write's answer read back as written,
as other bytes and as a failed read; a state behind the frozen marker read once more and,
still behind, served with a warning; the step's replay going on from the stored one (one
evaluation a new date, the same to the bit) and a 250-date ledger replayed under 8 s of CPU; a
slow date said at once and a large state warned of; every line; and read-labels' labels,
audit, `added` and exit are the same with the switch on or off.

**After it lands** (POSTLAND): the first predict run logs `switch: bus_timing served off`, the
plausibility line at `o` 1.0 and the `d0_0507` `bt on` counts; the first read-labels logs the
`started (no state; ...)` line, the counts line (`0 of 8 moved dates`), `wrote
predictions/switch.json (... B), read back`, `frozen/switch.json` written, and its step wall time;
on the first labeled storm day, how long after the step began the switch started (no `skipped
past 45 s` line) and the step's wall time, under 100 s; the first heavy-storm `d0_0507` freeze's
`predict frozen: recorded in ... s`.

## Heights in alerts (addendum e, E1)

A winter alert for a mountain zone often applies only to part of it: on October 22, 2026
the Winter Weather Advisories KHNX WW.Y 0005 (zone CAZ323) and KREV WW.Y 0009 (CAZ073) said
"above 8,000 feet", and the zone polygons reached Yosemite-Wawona's school at 4,068 ft and
Eastern Sierra's at 5,150 to 6,800 ft, which then showed 74% from the nation's advisory
rate. The serving pass now reads those lines and counts a school as reached by such an
alert only within the heights it names.

- What is read (`snowlight/sources/nws/elevation.py`): a band phrase is "above N feet"
  ("elevations above N", "N feet and above", "N feet and higher"), "below N feet" ("N feet
  and below") or "between N and M feet" ("from N to M feet"), `ft` too. Only the numbers are
  kept (on the live event and in the pass's alert memory), never the text. Most band phrases
  in an alert do not say where it applies: they qualify an amount ("3 to 5 feet above 7000
  feet" in a Lake Tahoe warning whose basin lies at 6,200 ft), a wind, or one of several
  areas ("Grand and Summit Counties below 9000 feet, South Park, Byers, and Limon"). So a
  band counts only from a statement of where the alert applies, one band and nothing else:
  the `NWSheadline` when it is the product's own line ("... IN EFFECT UNTIL 5 PM ABOVE 8000
  FEET", "... REMAINS IN EFFECT FOR ELEVATIONS ABOVE 7000 FEET"), with nothing after the
  band but when or the one area it lies in ("... ABOVE 5000 FEET IN JOSEPHINE COUNTY AND FOR
  SOUTH CENTRAL OREGON" is no statement), or a `WHERE` paragraph that is a band, a band over
  the areas it names ("Above 8,000 feet in the Sierra Nevada") or one area and its band
  ("Mono County above 7500 feet"). A `WHAT` paragraph is never one ("Snow above 7000 feet. A
  rain and snow mix around 6000 feet." speaks of the weather), nor a headline that is not
  the product line ("HEAVY SNOW EXPECTED ABOVE 7000 FEET"). A statement may carry no amount,
  wind or hedge ("inches", "gusts", "heaviest", "locally", "mainly", "except", "as well
  as"). There is no limit, and the alert reaches its whole zones as before, when no
  statement names a band; when any part of the alert speaks of the lower ground in words
  ("lower elevations", "all elevations", "all of", "valleys", "valley floor", "foothills",
  "lake level", "snow levels", "down to", "as low as", "lowering to", "thousand feet"); when
  it names any height outside a band phrase that lies outside the stated bands ("as low as
  3500 feet", "a pass at 4489 ft" under "above 4500 feet", any "5 kft"); or when any band
  phrase anywhere in its headlines or description reaches outside the stated bands ("1 to 4
  inches between 3000 and 5000 feet" under "above 5000 feet"). Several stated bands are one
  limit: a school in any of them is reached. So a limit leaves out only ground that a
  statement of where the alert applies leaves out and no other part of the alert names, and
  any other wording counts the whole zone. Amounts named for towns ("4 to 8 inches in
  Truckee") are not judged against the band: the statement already says whether those towns
  lie in it. Checked on 1,655 distinct segments of public winter weather messages from 21
  western offices (IEM AFOS, 2023-2026, full descriptions): 244 get a limit, every one from
  such a statement (216 from the headline); a reviewed sample of 45 is the test fixture
  `tests/weather/fixtures/wsw-elevation-sample.json`.
- The rule (`serve.reached_by`): a school is reached by an "above N" alert when its height
  is at least N minus 500 ft (`serve.elevation_margin_feet` in `config/predict.yaml`), by
  "below N" when at most N plus 500 ft, by "between" likewise. A school whose height is not
  known is reached, and each pass logs the count: `predict: 2 alerts name heights; 6 schools
  of their zones lie outside them, 0 with no known height counted as reached`.
- Serve only, as the cancel and upgrade rule: the season CSVs the model is trained on carry
  no alert text, so training counts each zone whole. The live pass is the stricter of the
  two here. The learning step's snapshots record each district's class with every alert
  reaching its whole zones, as the history labels count them, so the days learned live mean
  what the archive's days mean; only the served chance uses the heights.
- The heights (`snowlight/elevation`): one table of every school of the directory, by NCES
  id and point, in whole feet, read from Terrain Tiles (Mapzen's Terrarium PNG tiles on AWS
  Open Data, `s3://elevation-tiles-prod`, zoom 11, pixels about 60 m across in the states;
  bilinear between the four pixel centers around the school). It is built only by
  `.github/workflows/elevation.yml`, on a push that changes `config/directory.yaml`,
  `config/elevation.yaml` or the workflow: the job builds the directory from the data
  mirror (as Preview does), reads each tile once (about 14,200 tiles for 118,000 schools),
  and puts the table in the data mirror release of the current pins as
  `school-elevations-<first 16 hex of its SHA-256>.json.gz`, so a rebuild never replaces a
  pinned table. The run's summary gives the `table` block to pin in
  `config/elevation.yaml` (URL, SHA-256, schools, unknown, and `directory_sha256`, the content
  digest of the directory it was built from); committing it runs the job again, which checks
  the table it builds is the pinned one. A table built from the pinned table's very directory
  that is not the pinned one (other tile bytes, or tiles that did not read) fails the run
  before anything is uploaded (`snowlight elevation pinned --directory`, exit 3).
- The predict pass reads only the pinned table (`snowlight/predict/heights.py`), from
  `.cache/elevation` when the cached bytes have the pinned SHA-256, else from the pin's URL,
  and uses it only when its bytes and counts are the pin's. A school's height counts only
  when the table has a row for its NCES id at its very point in the deployed directory; a
  school added or moved since is unknown until the table is rebuilt and pinned. With no
  table pinned, or none readable, no height is known and every alert reaches its whole
  zones (the pass warns). A failed download is tried again 15 minutes later (the loop runs
  for hours), and a remembered alert whose stored heights do not read is kept reaching its
  whole zones (the pass warns with the count). Nothing in the deploy or the predict loop
  reads the tiles.
- Checked against USGS (EPQS) at the eight schools those advisories reached: the zoom 11
  heights are within 9 ft of USGS's (Wawona 4,069 against 4,068; Mammoth 7,808 and 7,854
  against 7,805 and 7,852; Lee Vining 6,798 and 6,751 against 6,806 and 6,754).
- Attribution (required by the tiles' sources for the data used; the joerd project's
  attribution page): "Terrain Tiles by Mapzen on AWS Open Data. United States 3DEP
  (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological
  Survey. Global ETOPO1 terrain data courtesy of the U.S. National Oceanic and Atmospheric
  Administration." It is in `config/elevation.yaml`, the README's data section and the
  map's credits (the attribution button, beside the map tiles' credits).
- Bumping: a new directory edition (a pin bump in `config/directory.yaml`) runs the
  workflow; pin the new block it prints. Until then the old table serves every school it
  holds at the same point, and the rest are unknown (reached).

## Places with no record of their own (spec addendum 2026-10-24 e and f)

- **Thin (E3b).** A base that names the nation because the district's region holds fewer than
  `level_min_days` (8) labeled days of the situation published carries `thin: true`
  (`PooledBase.thin`, additive; `pool.thin_cells`), never with `live` (a situation read live
  names the nation's live record). The chance is still the nation's record and the sentence
  is true of it. The flag says only that, on any situation, the plain no-alert one too: a
  calm day in the West is often thin. With the committed model, 4,191 of the 18,227
  districts are thin under an advisory (all of California and Nevada among them) and publish
  the nation's 74%.
- **"Few local records" no longer shows (owner, 2026-11-30: nothing a person sees may say
  we lack data).** The marker of 2026-10-24 (the number in gray and "Not many past days like
  this nearby" under it, in the school panel, the ZIP code's area panel and the share cards)
  is gone: a chance whose base carries `thin` reads as any other, and its start row already
  says whose past days it counts ("districts across the country"). `forecastDetail` still
  reads the flag; nothing shows it.
- **Advisory rates stayed the archive's recorded days** (before L3; with `serve.anchor` on,
  every advisory, warning and cold day is served from its class level, see "The storm-class
  levels"; this is what `serve.anchor: false` serves). Under an advisory alone every district
  is above 50%: the nation's record is 495 of 667 recorded days (74%), and those days come
  mostly from the storm days the archive captured. Two ways to an honest lower rate were
  tried on 2026-10-24 and neither can be shipped:
  - *Calibration on held-out rows (E3a).* Levers fixed before a walk-forward backtest run once
    (the nation's rate counted by storm-day cluster, or earlier seasons' held-out share); it
    failed every gate (advisory Brier 0.297 against B0 0.255 and B1 0.205, pooled G1 failed),
    because the test labels carry the same storm bias as the training labels. The code is
    removed.
  - *Capture-independent rows (addendum f, A1).* The idea: count the rate over the days of
    lists the archive read on a regular schedule, whose reads the weather did not pick. The
    rule, fixed from capture times alone before any row was counted: the capture index (the
    workflow's CDX listings) holds a capture of the list on half or more of the season's
    labeled school days, and the archive read 9 in 10 or more of the mornings (06:30 to 09:30
    local) the index captured, on 10 or more mornings. Of the 158 stations whose lists label
    a district, no station-season qualifies, so there are no such rows (addendum f stops
    under 60 advisory rows on 10 dates). The 77 station-seasons the index captured on half
    their days or more hold 2,296 morning captures, and the archive read 8 of them: the
    downloads were planned storm days first. Looser rules that do find rows fail the proof
    that reads do not rise on storm days: over every station-season with a morning read,
    morning reads fall on 0.28% of plain days (45 of 15,989), 7.4% of advisory days (24 of
    324) and 20.6% of warning days (39 of 189); even the index's own morning captures rise
    from 3.9% to 15.7% and 29.6% (the Wayback Machine is saved more on storm mornings).
  So the advisory chance is what the recorded days say, and the base sentence counts recorded
  days, which is true of them. Real validation comes from the live labels this winter (S8
  reads every covered district every morning, open days included), which the automatic
  retrain re-anchors the storm classes on (The model learns on its own, below).
- **Charter-only districts (E4) are not labeled.** Labeling a district with no regular school
  by all its schools added 192 labeled days (172 districts, mostly storm-day closings) and made
  the walk-forward backtest worse on the rows both label sets share (advisory Brier 0.27495 to
  0.29495); addendum f admits them only if they pass its capture-independent gates, which
  could not run, so `train.eligible_schools` labels every district as before. Yosemite-Wawona,
  Eastern Sierra USD, Mammoth USD and Mono COE have no label rows either way: no archived list
  carries them.

## Private schools and "school is on" (piece 2)

- Every private school of the contiguous states (no district, the private flag in the
  directory: 22,031 in the September 25 directory) gets its own entry in the file's
  `schools` section (contract C3): its directory position, its time zone as its position in
  the file's shared `zones` table, the districts within 10 miles (nearest first, at most 4)
  and, for each day, the position of its outlook in the file's shared `outlooks` table.
  Schools with the same day share one outlook and schools in the same zone one zone name, so
  the section stays small (a real pass: 22,031 schools, 5 distinct outlooks, 5 zones).
  Alaska and Hawaii get none, as their districts get none. A private school of the
  contiguous states whose time zone neither the model nor its point gives is left out (its
  today is unknown); every pass then prints a warning with how many (none today).
- Neighbors: the contract (spec C3) says up to 12 districts within 10 miles; the file keeps
  the nearest 4, because 12 would add about 1.1 MB raw to the worst case (8 more indexes of
  five digits for each of 23,133 schools with growth) and about 1 MB to every pass. With the
  size fit above, 12 would still fit the worst case without record days (about 16.2 MB of
  16.5) but would drop the committed model's record days in a nationwide storm. Signed off
  by the lead on October 21 (it saves about 1 MB on every pass); piece 3's neighbors reason
  for a private school sees only those 4.
- Labels: each private school is its own unit, labeled from the archive by the districts'
  rules and from the same settled days (`predict labels`, `labels-private.parquet`): 1,426
  school-days, 661 known (463 no school, 9 delayed, 189 open). An unread or absent school is
  unknown, never open.
- Rates: a chain over private schools only (the school's own record, private schools nearby,
  in its county, state, region, the nation). A place below the nation is named only with 30
  labeled private school-days (`model.private_level_min_days`); with the districts' 8, a
  state's rate rested on one or two storm days. That one setting was chosen after the
  private backtest, so the backtest is not out of sample for it. A situation private schools
  hold too few recorded days of (the nation's minimum, 30) takes the districts' rates around
  the school where the districts hold that situation's own days, and its sentence then
  counts districts' days ("Districts near ..."): the day's own weather comes before another
  weather's private days (`serve.counted_over_private`). Only where neither chain holds the
  situation does the private chain's fallback stand, when it can be said truly (borrowed:
  "recorded days with a winter storm warning"), else the districts'. With the committed
  model: private schools hold clear days, advisories, winter storm warnings and blizzards;
  an extreme cold warning takes the districts' cold days (for a private school in the Kansas
  City area: 75%, nation, of districts, where the private fallback would have said 97% over
  private winter storm warning days; that is the chain's number, and what is served since the class
  levels is where such a day starts at its county, "Where an extreme cold warning day starts"); ice,
  lake snow and tropical days, and the days after a
  snow day, fall back on both chains alike, so the private chain's fallback stands. Either way the base is
  literally true of what it counts, by the same share rule (`tests/predict/test_truth.py`
  covers private cells). The private backtest scores the private chain alone; the
  situations served from the districts' rates are a handful of its rows (4 cold days). A private base's sentence reads
  "Private schools near St. Ann closed or went remote on 3 in 10 of their recorded days like
  this." (`PooledBase.of`: `private_schools`).
- Private backtest (`out/internal/predict/backtest/private/report.md`, internal, reported
  apart from the districts', per fold like theirs: `labels-private-before-YYYY-07-01.parquet`):
  storm-row Brier 0.0711 against B0's 0.0771 on 169 storm rows (B0 here is the national rate
  per class over the private school-days of earlier seasons), all rows 0.0468 against 0.0508:
  pooled G1 passes (earlier rule: 0.0802 against 0.0820 on 251 storm rows, all rows 0.0594
  against 0.0609). G2 and G3 pass (closings caught at 50% or more 100% against B0's 100%,
  precision 0.923 each). No season holds 300 storm rows, so G1 by season is reported only. The
  report ends with the named days of two private schools in the Kansas City area, each
  predicted walk-forward on its own season's fold labels (the schools and days come from a
  local file outside the repository that `SNOWLIGHT_NAMED_PRIVATE` names, and without it the
  report leaves them out; one of the first school's 13 named days,
  2025-02-18, has a morning read: no school, predicted 94% [95%]; the 2023-24 days that were
  87% [87%] have no chance under the per-fold rule, since that fold's private labels hold no
  day of their situation). On the 169 storm rows both rules score, the earlier rule scored
  0.0731 against its B0's 0.0791.
- Learning: `predict learn` re-anchors the districts' rates on days read live; it does not
  yet label private schools from live reads. Until it does (the first follow-up), the
  private chain's sentences count the archive's recorded days only, never days read live.
  A private school on the districts' rates around it carries their live flag, so its
  sentence says "days we read live" only when those district rates were counted on them.
- Launch gate (addendum d), with `serve.anchor` off only: the private storm levels are the
  archive's selection-biased recorded days (an advisory 91%, nation, 226 of 248; 99% in a state or county holding 73 of
  74 or 57 of 57), worded truly as recorded days. Until the private learn follow-up
  re-anchors them on days read live, as `predict learn` does the districts', they block the
  public launch the same way the districts' unlearned levels would. With `serve.anchor` on
  (L3) a private school's storm-class day takes the class level at its county's exposure, with
  no private offset (advisory 0.127 mean, 0.05 to 0.21; "The storm-class levels").
- Manual statuses the admin sets (the closings file's `manual` rows) light private schools
  as any status does; a posted status for a day hides that day's chance in the panel, and
  the area panel counts it as posted.
- "School is on" (`snowlight/predict/opens.py`, rule 7): once the live ingest publishes
  `live/opens.json` (S8; not published yet, so today the rule never fires), a district every
  one of whose eligible schools said school is on for a day (a statement the district posted
  reaches all of them), or a private school that said so, drops to 1% with no delay chance
  that day, and its "How we got" ends with "Riverside said school is on." taking the rest
  away (`said_open`, points at most 0), so the lines still add up to the chance. A district
  only some of whose schools said so did not say it, and its usual chance stands (the spec's
  50% share would have put words in the district's mouth). A day said open shows no previous
  chance: its line already shows what the chance was and why it fell (the schema refuses
  both on one day, which keeps the worst case below). It never fires for a unit with a posted status that
  day, and only on an opens file and a closings file from the same publish, at most 60
  minutes old (`serve.opens_max_age_minutes`); otherwise the usual chance stands. An opens
  file for another directory that holds statements darkens the pass.
- Size: the file leaves every default out (a null, a false, an empty list) except each
  forecast's `reasons`, so a real pass (October 21, s4 site data, publishing off) is
  8,225,511 bytes raw and 609,384 gzip (12.0 MB before). The budget is 16.5 MB raw
  (`serve.budget_raw_bytes`). A learned file (S7-L) may give any district with 4 live-read
  days of an anchored situation an own base with up to 8 record days, so no fixed count of
  recorded districts bounds the whole file: under a winter storm warning over the whole
  country with every district holding a full record, it is about 24.9 MB (26.1 MB with 5%
  growth). The private schools' shared outlook table has a cap too: once a learned file
  counts a situation over the districts around each private school (each school's nearby
  rates its own), previous chances multiply the (chance, previous) pairs into thousands of
  outlooks. A pass whose file is over the budget, or whose private schools name more
  outlooks than the table holds (counted before any school's entry is made,
  `serve.TableError`), makes it again with the next step of `serve.Fit`: without the record
  days under each own base; then also without the private schools' previous chances; then
  without any previous chance; then the districts alone, as the file was before private
  schools; then the districts alone without record days. It goes dark only when even that
  is over, so the private schools can never darken the districts. The pass prints a
  warning saying why and what it left out. Every chance and every why it holds stay the
  same: the base sentence counts its own days, so it is true without them listed, and the
  web does not show a base's record days today. A file with no schools section shows a
  private school no chance, as before this piece.
- Table: the table holds 9,000 outlooks (`MAX_OUTLOOKS`, every index four digits). With no
  previous chance the outlooks a pass can give the private schools are counted before any
  pass (`serve.possible_outlooks`: each school in every situation, with the scope and
  record its rates name, said open or not, and since Dec 2026 a winter alert out or the day's
  own over, or not, which can double them); `tests/predict/test_learn.py` checks that every
  such pass names only those, and measures (before those two flags): the committed model 72 (s4 site data, the
  two days of a pass); a SYNTHETIC learned file anchoring cold for every district 384 to
  394, and with random live delay counts 2,494 to 3,411; one anchoring every situation
  at once 1,493 to 1,594, and with random delays 13,220 to 17,549 over all ten
  situations together (a pass names only the outlooks of the one situation each
  school-day is in; one naming more than 9,000 publishes the districts alone). The critic's three-pass probe (a learned cold anchor, mixed classes) names
  2,241 outlooks with previous chances and publishes them all, without record days, at
  11,068,283 bytes.
- Worst case: every district and every private school of the committed model and 5% more of
  each, the longest lines on both days (both base flags, the longest alert and zone names,
  twelve districts next door with the highest indexes), asserted in
  `tests/predict/test_loop.py`, which reads the counts from the committed model: with no
  record days and no previous chances (the last step that keeps the private schools), every
  district said open (its longest day) and 9,000 distinct private outlooks each counted as
  long as a day said open: 16,326,296 bytes; with no record days, a previous chance on
  every day and 2,000 outlooks: 15,108,482 bytes (14,414,906 at today's counts); and the
  committed model alone (its 1,452 recorded districts, 5% more) keeps its record days with
  2,000 outlooks: 16,446,182 bytes. A real-data dry run (s4 site data, a learned file
  anchoring winter storm warnings with 8 live days for every district, 11,149 own bases, a
  nationwide warning pass after an advisory pass) makes a whole file of 17,718,603 bytes and
  publishes it without record days at 11,656,607 bytes (685,923 gzip), every chance and
  previous chance kept. The same test checks that no day the pass can make (every
  situation, base, scope, flag, said open or not, previous or not, record or not) is longer
  than the worst case's, so a day said open cannot break it. More than 64 time zones is a
  `serve.TableError` too: the pass publishes the districts alone.
- Rollout: the web reader before this piece (ed5d405) refuses a whole file whose forecast
  has no `reasons` list, so the file always writes it, even empty; that reader still drops
  the "How we got" detail of a compact file (its why and flags left out) for the one load a
  stale page runs, and shows no private school's chance. Land the web build before the
  first compact file is published, and expect a page still on the old script to show the
  chance without its detail until it reloads.

## The reasons (piece 3): built, switched off

**Closed for good (Dec 24, 2026).** Neither `serve.reasons` (the terms on the forecast's amounts and on
the districts next door) nor `serve.announces` (the usual posting time) will be turned on. Everything
under this note stands as it was written. Why:

- **The gate failed**, 6.3% worse on the archive. The later run that was 5.0% better rests on two
  dates, and its gain is raised chances on alert days, which is no evidence.
- **Snow, ice and cold have other parts now**, which serve (`serve.forecast_adjust`).
- **The districts next door** could not be judged: the archive holds 8 usable snapshots of the lists
  for it, and the term fits to 0. So a closing next door goes on changing no chance, as the page How
  Snowlight guesses says.
- **The usual posting time** needs 3 posted days of a district, and none has more than 2.

If one of them comes back, it comes as a new part with a new rule, written before it is scored, on
live labels.

`serve.reasons` and `serve.announces` in `config/predict.yaml` are `false`: every chance is the
base alone, byte for byte as before piece 3. The lead turns them on; nothing else changes then.
The gate fails (below), so they stay off. So no district's closing moves the chance of the
districts next door, and the How Snowlight guesses page says so ("When districts next door post a
closing, that does not change the chance."; until Dec 7, 2026 it said one "can raise the chance",
which no pass ever did). `tests/predict/test_why_steps.py` holds that line to `serve.reasons`:
while it is off the page must carry the line, and no line of it on the districts next door may
say "can raise the chance" (other lines may); turning the terms on fails the test until the page
drops the line. On, a pass reads the districts next door only where the fitted terms hold a fit
(`model.terms.fits`, known only at run time), so the words then are the lead's to write.

- **What they add.** On top of the base, terms on the log-odds scale
  (`snowlight/predict/terms.py`), each a monotone step function of one level, 0 at its
  reference, fit by L2-penalized logistic regression with the base as offset and bounds that
  keep each sign (the penalty picked by leave-one-season-out log loss inside the training
  seasons, each inner fit taking its bands from its own rows): the forecast snow, ice (only
  adds), how cold it feels at 7 AM (only adds), and the share of the districts next door that
  canceled (only adds). The lines' points are the terms' exact Shapley values on the chance,
  rounded by the largest remainder so the base (its own points, never re-rounded) and the lines
  add up to the chance shown (`shapley.py`, `reasons.py`). Private schools keep the base alone.
- **Which terms a day has** follows the day's own weather class, not the class its base counts
  (`TERMS_OF`, `has_term`): a class that is not modeled publishes its fallback's rates
  (`model.fallback`: lake effect snow, ice, tropical and cold days take the winter storm
  warning days'), and such a day never takes the storm's snow term. A snow term also needs the
  base to count days of its own group (advisory days; winter storm and blizzard warning days),
  as its band and its words are of those days. Training and serving use the same rule.
- **The snow term** is counted against the recorded days of the same class group: 0 on every
  bucket that is not above or below more than half of those days' buckets. The band comes from
  the nation's counted days of the group, not from each district's own typical storm (spec c.2,
  addendum g): no district holds 4 or more advisory days of its own with a known forecast, and
  only 4 hold that many storm days, so a district's own band cannot be told. On warning days
  the snow term only adds ("more than most storms"): the forecast window starts at 9 PM the
  evening before, so a storm mostly fallen by then reads light (KC on January 6, 2025 read 1 to
  3 inches at 9 PM; February 19, 2025 0 to 1 inch), and a line saying such a storm is lighter
  than most would mislead. Over advisory days it can take away. A day of freezing drizzle (code
  6) has no snow level (the advisory is for the ice). The storm term that only adds departs from
  addendum g (the snow term "relative to the district's typical recorded storm ... so it can be
  negative"), for the lead to sign off with the alert text departure below.
- **Serving moves the rows training moves.** The terms read the forecast's bucket code alone
  (`terms.levels_of`), in training (`term_rows.py`, the history's code at 21:00 D-1) and in
  serving (`reasons.levels`, the live code at the same snapshot), and the neighbors' share; a
  test runs the same rows through both and checks the levels, the terms and the chance agree.
  Nothing the history does not keep decides whether a term applies, so backtest v2 scores the
  rule a pass serves (unrounded; the pass rounds to whole points and clamps as every chance).
  Round 2 had a serving-only words rule (no line, so no term, when every school read 0 inches
  or the schools' range crossed the band); on three replayed advisory days it left 443 of 719
  under-half-inch advisory districts at the base, which the fit had never done. It is gone.
- **The words follow the code, and state an amount only where it is true of every deciding
  school.** A snow line's range is the code's bucket cut to the deciding schools' lowest and
  highest window totals in whole inches (`reasons.snow_words`), said only where those schools'
  totals as read (`forecast_live` keeps them unrounded) all lie in the bucket; then the range
  holds every deciding school's amount and lies wholly on the side of the band its sign says
  ("0 to 0.5 inches", "2 to 3 inches", "9 to 14 inches"), and a district with no new snow at
  all says "no new snow". Where any deciding school's forecast leaves the bucket, the line
  drops the amount and says only the comparison, which the code alone makes true: "The 8:19 PM
  forecast has less snow by 2 PM than most advisory days.", "The 8:47 PM forecast has more
  snow by 1 PM than most storms." (`snow_total.low` and `high` are then left out). An ice line
  says the 50% value in tenths, rounded down, and a wind chill line its whole degrees, each
  only where every deciding school reads that same amount; otherwise "The 8:50 PM forecast has
  freezing rain." and "The 8:16 PM forecast has a wind chill at the bus stop." Which terms
  apply and their points never depend on the words (a test holds a day's points the same with
  and without its amount). "Overnight" is said only where every deciding school's own
  overnight snow (the periods ending 06 and 12 UTC, which `forecast_live` keeps per district
  as the schools' lowest and highest, unrounded) lies in the stated range
  (`reasons.overnight`), so "9 to 11 inches overnight" is never said where a school gets
  under 9 inches overnight and the rest after 6 AM; otherwise the line says where the window
  ends ("by 12 PM"), which its range makes true, and a line with no amount never says
  overnight. A school's amount at a bucket's end is the next bucket's, as the codes read it,
  so a school at exactly 2.0 inches never sits under "lighter than most advisory days" (whose
  band starts at 2). A wind chill line states degrees only where every deciding school has a
  7 AM feel read. Every other thing a forecast line says is the same at every deciding school:
  the run's time (one run per time zone), the window's end (18:00 UTC on the day) and the bus
  hour. A neighbors line names the districts that canceled.
- **Round 3's words were not always true (corrected).** Round 3 cut the bucket to the schools'
  range rounded outward to whole inches and said that range whatever the schools read, and
  these docs called it always true. It held the district's 50% value but could leave out what
  the district's own deciding schools were forecast: on the three replayed critic days 31 of
  411 snow lines (March 14, 2023), 25 of 483 (February 6, 2025) and 21 of 520 (January 26,
  2026) did, the worst "0 to 0.5 inches ... lighter than most advisory days" for a district
  whose schools read 0 to 6.54 inches; and rounding to whole inches hid every crossing at the
  under-half-inch code (any trace reads 0 to 1). Through the same serving path in round 4:
  on those days 31 of 411, 25 of 483 and 21 of 520 snow lines drop their amount (the same
  districts), and 0 lines state a window range that leaves out a deciding school's amount; 95
  of 712 and 29 of 322 ice lines (February 6, 2025 and January 26, 2026) drop theirs, and no
  wind chill line fires on those days. Points and chances are unchanged.
- **Round 4's "overnight" was not always true (corrected in round 5).** Round 4 checked the
  stated range against every deciding school's window total but said "overnight" from the
  district's 50% value of the overnight snow alone, and these docs and its report said no line
  stated an untrue amount. On January 26, 2026, 26 of the 164 lines that said "overnight" had
  a deciding school whose overnight snow was under the stated low ("9 to 11 inches overnight"
  for 5000418, whose schools get 7.99 to 9.09 inches overnight and the rest by 1 PM), 5 of
  them by more than half an inch. Now "overnight" needs every deciding school's overnight
  snow in the range. Both round 4 critics' probes, copied and rerun unchanged on round 5's
  code: 0 untrue snow ranges, overnights, ice tenths or wind chill degrees, and no ice or
  wind chill amount with a school not read, on March 14, 2023, February 6, 2025 and January
  26, 2026 (9, 120 and 138 lines say "overnight"; the 26 now say "by 1 PM"), and 0 on the
  second critic's other three days (January 6 and February 19, 2025; January 16, 2024).
  Round 5 also counts a school's amount at a bucket's end as the next bucket's (a school at
  exactly 2.0 inches is in advisory days' 2 to 4 band, so never "lighter than"), found by the
  random property test's new check of the comparison's side. What stays true of the
  district's 50% value but not of every school is the comparison-only lines and the ice lines
  with no amount (turn-on item 2). Points and chances are unchanged.
- **The forecast.** The NDFD grids (`forecast_live.py`, with the forecast history's reader and
  rules): for school day D the newest run that counts at 21:00 local the evening before, or
  now if earlier. From 9 PM on that is the class snapshot the base and the terms were counted
  at; before 9 PM it is an earlier run, with a longer lead, than the terms were fit or
  backtested on (same window, school cell and 50% value; see the turn-on list), so these docs'
  earlier "snapshot parity" holds only from 9 PM. Every pass from 9 PM on, the morning's too,
  reads the 9 PM forecast, so from then on the chance never changes at an hour
  for the forecast's sake alone (round 2 dropped the lines from about 10 PM: the chance went
  back to its base with nothing in the weather changed, the panel showed that as a change and
  the chance notifications could count it). A run that does not list or read leaves those
  terms out for the pass (it warns), as a night with no run is unknown in training.
- **The forecast's time.** Each forecast line carries the run it was read from
  (`snow_total.at`, `ice.at`, `wind_chill.at`). Since Nov 1, 2026 the web never says when it
  was issued, neither its time nor its day: every line is "The forecast has ..." (the owner's
  ruling, chart-on: "don't say which forecast time you got it from ... but you don't wanna say
  that it's hella outdated", so the follow-up dropped the "Last night's forecast" and weekday
  words the first pass gave). A run's `at` still picks the line's form (null keeps the shorter
  approved forms) and its window's end ("by 1 PM"). In the panel, the area view and the
  outlook's line alike (the outlook's "the weather service's 9:46 PM forecast has ... between
  then and 12 PM Tuesday" is now "the forecast has ... by 12 PM Tuesday", or "... between 6 PM
  Monday and 12 PM Tuesday" for a run issued before the window opens). The examples elsewhere
  on this page keep the time each round wrote. The fields stay in the file for older clients.
  The night chart's gates (150 min in the pipeline, 195 on the phone) keep a stale cycle off the
  chart; these lines have no age gate at the reader's clock and no word for their run's age: from
  the 9 PM snapshot on the run they read is at most about 15 hours old when the panel shows it,
  before it at most 3 (older only while every read since has failed), and the owner chose not to
  word its age. The
  window ends at 18:00 UTC on the day (`ndfd.WINDOW_END_HOURS`, held to the web's
  `FORECAST_WINDOW_END_UTC_HOUR` by a test), worded in the school's zone ("by 12 PM" Central
  in winter, "by 1 PM" Eastern). A snow line also says the days it is weighed against
  (`snow_total.against`: `storms` or `advisory`), so the web never infers it from the base's
  kind (a day-after base over a storm's days would have read "most advisory days"). These three
  fields are a contract change; the spec's piece 3 named none, so the lead signs it off. The
  file leaves `against: storms` and a missing `at` out, as every default.
- **The neighbors.** From `live/closings.json` on the live host (`nowcast.py`). A neighbor has
  canceled when at least half its eligible schools (the label's no-school share) have a closed
  or remote row with a weather reason or none named; one building closed for a water main break
  is not its district canceling. A district with a row of any status of its own gets no
  neighbors term. A file for another directory, over `neighbors_max_age_minutes` (60) old, or
  unreadable says nothing (no line).
- **Training data.** `predict labels` also writes `posts.parquet` (per unit and day: its first
  status of any kind over its eligible schools, when it first showed no school by the same
  half-of-eligible weather rule, and its list's own posted stamp) and `snapshots.parquet`: the
  6 AM pass on D (`posts.PASS_AT`), the same hour whatever the day turned out to be. A district
  that had shown any status by then has no snapshot; else the snapshot is the last capture of a
  list that carries it from 18:00 the evening before up to 6 AM. (Round 1 took an open day's
  snapshot as late as 9:30 and a closed day's before its first post, so which rows had one, and
  when, followed the outcome.) The archive has 8 such snapshots, so the neighbors term fits to
  0 and cannot be judged; it can fire only once live labels retrain it. Times and ids only. The
  forecast levels come from the forecast history artifact (run 39748984910,
  `codes-*.parquet`, sample 13 = 21:00 D-1, `code_filled`), downloaded to
  `pipeline/.cache/predict/ndfd-districts/` and checked against its manifest's SHA-256s.
- **`predict terms`** (`terms_cli.py`): backtest v2 (`backtest_terms.py`: each row's piece 1
  base fit on the seasons before its own; each test season's terms fit on the seasons before
  it) to `backtest/terms/report.md` in the labels folder, then the terms fit on every season
  and the usual posting times to `data/predict/terms.json.gz`, which names the committed model
  it was fit over. A pass uses the terms only over that model with no learned file serving
  (`cli.terms_refused`): they are offsets on the archive rates, and a learned file (S7-L)
  re-anchors rates they were not fit on. When S7-L serves, the terms must be refit over its
  rates (addendum b.3) before they can be used; until then the pass warns and serves the base.
  The terms file also records the gate as the run judged it (`gate`: passed, the pooled storm
  Brier gain, and the SHA-256 of the report it wrote; the committed file: failed, -6.3%), and a
  pass refuses terms whose gate failed, or that record none, unless
  `serve.reasons_gate_override` names the lead who signed off on serving them anyway (empty in
  the committed config); so turning `serve.reasons` on alone serves the base and warns. Its gates are computed as piece 1's:
  pooled storm Brier with and without the season reported apart (2020-21); "worse in" counts
  only seasons with 300 or more storm rows (others are reported); G2 bins the terms on piece
  1's unclamped base; a penalty at either end of the grid is named.
- **Size.** A snow line with the forecast's time is about 120 bytes; snow, ice and 12 districts
  next door at most about 320 bytes a district-day. A file over the budget steps down
  the `serve.Fit` ladder as before; after the step with no previous chances comes
  `NO_REASONS`, the file before piece 3, which the worst case already holds.
- **The alert text (a departure from addendum g, for the lead to sign off).** `alert_text.py`
  reads snow ranges, ice and wind chill from NWS text and is tested, but is wired into neither
  side: the live alerts reader keeps no description, and the IEM product-text fetch for the
  seasons before the grid history (102 labeled rows) is not made. Training and serving agree
  (no text amount on either). Wiring both together waits for the live reader to keep the
  description.
- **Usual posting time.** `announces_at` is the median of a district's own posted stamps in
  the archive, from 18:00 the evening before to 09:30, with 3 or more days (`announce.py`). The
  archive holds at most 2 such days for any district (614 districts one, 123 two), so no district
  has one, `terms.json.gz` holds none, and it is not shown (`serve.announces` false, riding only
  with `serve.reasons`, off). The usual call time ("The usual call time" above) takes its place
  for the chance: it reads the map's own times from the live day timelines, not posted stamps,
  and pools a district with its market or state until it has 3 calls of its own.

Backtest v2 on the labels of 2026-10-25 (internal report; storm district-days of the test
seasons 2019-20 to 2025-26; 2019-20 has no storm rows), under the per-fold rule (each row's base
and each fold's terms fit on labels built only from the seasons before; `--labels-rule whole`
gives the earlier rule's report):

- The gate passes on the archive: storm Brier 0.06122 with the base alone, 0.05814 with the
  terms (5.0% better; the gate asks 2% better), 0.062 to 0.059 without 2020-21 (5.0% better). G2
  holds and every sign holds. Only 2023-24 has the 300 storm rows piece 1's rule gates (0.03015
  to 0.02427, better); no reported season is worse (2022-23: 225 rows, 0.234 either way). This is
  not evidence for turning the reasons on. The report-only checks find the gain is raised chances
  on alert days (P9: 253 storm rows raised, 9 lowered), which counts as no evidence until live
  labels, and it rests on two training dates (P8, the dates picked from the rows the per-fold
  candidate's own fold fits move: with 2016-02-16 left out of every fit the base and the terms
  both score 0.102, with 2023-03-14 left out both 0.124, against 0.061 and 0.058 with every
  date). The committed terms file is unchanged and still records the gate as the earlier rule
  judged it (failed, -6.3%, `labels_rule` whole), and `serve.reasons` stays off in the config,
  so nothing serves the terms. The served terms fit keeps the earlier rule's bases, so `predict
  terms` writes a terms file only under that rule (`--labels-rule whole`; any other run must be
  `--report-only`, `terms_cli.terms_write_refusal`) and records the rule in the gate: a gate
  judged per fold never stands for the served fit. Whether the served fit and its gate move to
  the per-fold rule is the lead's call.
- Under the earlier rule (the whole archive's labels in every fold) the gate failed: 0.10898 to
  0.11580 (6.3% worse), 0.117 to 0.125 without 2020-21 (6.7% worse); 2023-24 0.08494 to 0.08350;
  2022-23 worse (0.393 to 0.440). What drove it: in 2022-23 the advisory snow term fit on the
  seasons before it (penalty 0.3, from almost only 2018-19's forecast rows) added 2.91 log odds at
  4 to 6 inches; 47 advisory test rows there, 36% of them closed, went from a mean 77% to 94%
  (Brier 0.401 to 0.627), more than the whole pooled loss. Under the per-fold rule the 2022-23
  fold's labels hold none of those rows' forecast levels and its snow term is 0 there.
- The penalty grid: the inner loop picks an end of it in 2 of 6 folds (0.3 in 2022-23 and
  2023-24; under the earlier rule 5 of 7, 0.3 in 2019-20 to 2022-23 and 1000 in 2023-24). A grid
  widened to 0.03 and 10,000 picked its ends again and scored worse under the earlier rule (7.2%),
  so it was not kept: with one or two seasons holding forecast levels the inner loop has too
  little to choose from.

For the owner, the advisory chance by forecast snow (the 9 PM forecast's 50% value), before and
after, computed through the serving path (`reasons.moved`, the published floor and ceiling)
over every deployed district's advisory base (median 74%, all 18,227 above 50%):

| forecast snow | before (median) | after (median) | after, mean | above 50% after | districts moved |
|---|---|---|---|---|---|
| under 0.5 in (no new snow, or a trace) | 74% | 38% | 55.9% | 49.1% | 18,227 |
| 0.5 to 2 in | 74% | 74% | 80.6% | 100% | 0 |
| 2 to 4 in | 74% | 74% | 80.6% | 100% | 0 |
| 4 to 6 in | 74% | 74% | 80.6% | 100% | 0 |
| 6 in or more | 74% | 75% | 81.5% | 100% | 12,589 |

- This is what a pass publishes now, for every district at that code, the ones with no new snow
  at all too (round 2's table was the model's step; its serving rule kept 62% of under-half-inch
  advisory districts at the base). The history keeps bucket codes only (edges 0.5, 2, 4, 6 and
  9 in), so 0 to 1 and 1 to 2 in cannot be told apart, and 1 to 2 inch advisories stay at about
  74% until live labels re-anchor the base (S7-L).
- The snow lever has no held-out evidence. The under-half-inch step (-1.52 log odds, a 74%
  base to 38%) is an in-sample fit on 29 training rows and was never tested on rows the fit had
  not seen: walk-forward, no advisory test row under 0.5 in falls in a fold where that step
  exists. The step at 6 in or more rests on 1 row. Walk-forward, 146 advisory test rows were
  moved by the snow term (Brier 0.031 to 0.008) and none by the ice term; all advisory rows
  0.102 to 0.093 (earlier rule: 43 rows 0.443 to 0.690, worse, 71 by the ice term 0.091 to
  0.079, all advisory rows 0.275 to 0.301).
- The ice term adds 3.43 log odds at 0.10 inch of ice or more: a 74% advisory base becomes 99%
  (80% of districts hit the ceiling). It is fit on storm-picked labels (addendum f) and swings
  across folds (0 in 2020-21 to 2023-24, then 2.31 in 2024-25 and 2025-26 under the per-fold
  rule; 5.27 in 2019-20 to 2022-23, 0.08, 4.34, 3.43 under the earlier rule). The owner should see
  it before turn-on.

Replays through the serving path with the reasons on (real NDFD runs at 9 PM, s4's directory;
phone and desktop shots in the build folder for the lead; rerun in round 5, every row below as
in round 4, so the shots stand; of the replayed lines only 26 on January 26, 2026 changed,
from "overnight" to "by 1 PM", none of them shown, with the same points). On the three
advisory days the
round 2 critic replayed (March 14, 2023; March 22, 2024; February 6, 2025), all 719 advisory
districts at the under-half-inch code by the history take the step a pass serves (round 2:
276):

- A light advisory, Shawnee Mission, February 11, 2019 (NWS: "sleet and snow accumulations of
  less than an inch and ice accumulations of a light glaze", 3 to 9 AM): 97% to 88%, "The 8:46
  PM forecast has no new snow by 12 PM, lighter than most advisory days." -9.
- Kansas on January 6, 2025 (an advisory; the snow fell on January 5, before the 9 PM forecast):
  district 2000001, 97% to 88%, "The 8:47 PM forecast has 0 to 0.5 inches overnight, lighter
  than most advisory days." -9; 239 advisory districts take the step that day.
- Hartford, March 14, 2023 (an NWS 2 to 6 inch advisory whose snow fell mostly after 2 PM, the
  window's end; the district open): 78% to 44%, "The 8:19 PM forecast has 0 to 0.5 inches by
  2 PM, lighter than most advisory days." -34.
- A crossing, the same day: Regional School District 05 (Orange, Connecticut), whose district
  50% value is under 0.5 inch but whose deciding schools read 0.31 to 1.38 inches: 71% to 35%,
  "The 8:19 PM forecast has less snow by 2 PM than most advisory days." -36 (round 3 said "0
  to 0.5 inches", which left out the schools above half an inch).
- A Kansas City storm day, February 17, 2022 (a winter storm warning; North Kansas City area
  districts): 95% to 99%, "The 8:50 PM forecast has freezing rain leaving 0.1 inches of ice."
  +4. No Kansas City storm day in the history reads 9 inches or more at 9 PM, so none has a
  snow line (the storm term adds only from 9 inches); January 6 and February 19, 2025 and
  January 9, 2024 show the base alone.
- Christina, Delaware, February 6, 2025 (an advisory): 56% to 98%, "The 8:46 PM forecast has
  freezing rain leaving 0.1 inches of ice." +42.
- Boquet Valley, New York, January 26, 2026 (a winter storm warning): 89% to 98%, "The 8:47 PM
  forecast has 10 to 11 inches by 1 PM, more than most storms." +9 (8.5 inches of it overnight,
  so not "overnight").
- A heavy advisory, March 22, 2024: 74% to 75%, "The 8:19 PM forecast has 6 to 7 inches
  overnight, more than most advisory days." +1.

Before the reasons are turned on (the lead and the owner):

1. The gate must pass, or the lead must decide otherwise in writing; it fails today (and the
   season gate covers one season; 2022-23, reported only, is worse). This is enforced: the
   committed terms record the failing gate, and a pass refuses them unless
   `serve.reasons_gate_override` names the lead's sign-off.
2. Wording, none of it approved with real data yet; the shots show each. Every forecast line
   names the forecast's time and, for snow, overnight or where the window ends: "The 8:16 PM
   forecast has 6 to 9 inches overnight, more than most storms.", "The 8:19 PM forecast has 0
   to 0.5 inches by 2 PM, lighter than most advisory days.", "The 8:46 PM forecast has no new
   snow by 12 PM, lighter than most advisory days.", "The 8:50 PM forecast has freezing rain
   leaving 0.1 inches of ice.", "The 8:16 PM forecast has a wind chill of -4 F at the bus
   stop." New with round 4, the forms with no amount, for a district whose deciding schools'
   forecasts leave the range: "The 8:19 PM forecast has less snow by 2 PM than most advisory
   days.", "The 8:47 PM forecast has more snow by 1 PM than most storms.", "The 8:50 PM
   forecast has freezing rain.", "The 8:16 PM forecast has a wind chill at the bus stop."
   Addendum g's approved forms ("6 to 9 inches overnight, more than most storms", "Lighter than
   most advisory days, 1 to 2 inches") name neither the forecast's time nor its window, and
   stay only for a line with no forecast time, which the pipeline never sends. The timed forms
   run about twice the approved mockup's length, and where the viewer's clock differs a line
   carries two zone names ("The 8:19 PM ET forecast has ... by 2 PM ET"); "0 to 0.5 inches"
   may read better as "under half an inch". A shorter time form is the owner's call.
   Two cases for the owner's choice, neither decided here (the points stay either way):
   - The comparison-only lines are true of the district's 50% value, which the term reads,
     but in a wide district a deciding school's own forecast can sit inside the band or past
     it. Counted by the round 4 critic's measure, on March 14, 2023, 17 comparison-only lines
     have a deciding school inside or past the band (4 clearly past it: CTECS, 0900002, "The
     8:19 PM forecast has less snow by 2 PM than most advisory days." -34 with one school at
     6.54 inches; 0903520, 3619740 and 5000417 "more" with a school at 1.93, 2.99 and 4.21);
     on February 6, 2025, 0; on January 26, 2026, 15 (storm lines with a school at 7.76 to
     8.98 inches, inside the 6 to 9 inch band); also 4 on January 6, 2025 and 1 on February
     19, 2025 (5680180, "less" with a school at 4.37). The same holds for the ice line with no
     amount, "The 8:50 PM forecast has freezing rain.": 3 on February 6, 2025 and 2 on
     January 26, 2026 (2 on January 6, 2025) have a deciding school under 0.01 inch of ice,
     at 0 in 3900237 and 5100330 (February 6) and 2106001 (January 6). The options: qualify
     the line ("at most of CTECS's schools", "at most of its schools") or state nothing for
     that line (the lines add up to the headline, so the web would need a form for points
     with no words, or the panel leaves the sum out for that day).
   - The wind chill line with no amount, "The 8:16 PM forecast has a wind chill at the bus
     stop.", says little: every forecast has some wind chill. It cannot fire today (the
     committed cold and neighbors steps are all 0, and no wind chill or neighbors line came up
     on any probed day). The options: a form with the code's bound ("a wind chill of 10 F or
     colder at the bus stop", said only where every deciding school reads it) or state
     nothing for that line, as above.
3. The ice term's size (a 74% advisory base to 99%).
4. The window. The forecast counts the snow still to fall from its time (about 9 PM) to 18:00
   UTC on the day (noon to 2 PM in the East and Central zones in winter, earlier in the West).
   Snow that fell before 9 PM or falls after the window is not in it, and the model, fit on the
   same window, moves the chance for that: an advisory whose snow fell the day before (Kansas,
   January 6, 2025) or comes in the afternoon (Hartford, March 14, 2023: an NWS 2 to 6 inch
   advisory whose snow fell mostly after 2 PM) takes the under-half-inch step. The words now say
   what the forecast has and when it ends; whether the step should apply to such days is the
   owner's call.
5. The forecast lines stay all night with the 9 PM forecast's time (above); this replaces
   round 2's hour limit, so it needs the owner's approval of the timed wording.
6. Departures for the lead's sign-off: the alert text (above); the storm term that only adds;
   the snow band taken from the nation's counted days of each class group, not from each
   district's own typical recorded storm (addendum g; no district has enough known-forecast
   days of its own); and the contract fields (`snow_total.against`; `at` on snow, ice and wind
   chill; and, new with round 4, `snow_total.low` and `high`, `ice.inches` and
   `wind_chill.feels_like` left out where the line states no amount).
7. A learned file (S7-L) turns the terms off until they are refit over its rates.
8. Passes before 9 PM. The terms were fit and backtested on the 21:00 D-1 forecast only, but a
   pass before 9 PM reads an earlier run (from about midnight, when D becomes tomorrow). On the
   1,371 labeled advisory district-days the round 3 critic checked, the advisory term at an
   earlier sample differs from the 9 PM term in 9.7% of them at 8 AM the day before, 7.6% at
   1 PM, 6.3% at 4 PM and 0.6 to 1.1% at 6 to 8 PM. Pick one before turn-on: serve the forecast
   terms only from the 21:00 D-1 snapshot on (earlier passes show the base alone), or fit and
   backtest the terms per pass slot from the history's samples 0 to 12, which the artifact
   already holds. (The forecast adjustment of advisory-sane L5 takes the first: it adjusts and
   reads a day only from its class snapshot on. Dec 19, 2026: still so for every day; an earlier
   read for no-alert days passed its test at no lead: "An earlier forecast read". Dec 20, 2026:
   still so for every alert day; a no-alert day reads from 4 PM: "The no-alert read from
   4 PM". Dec 21, 2026: every day reads from its first file on, the owner's decision: "The
   forecast from the day's first pass".)
9. Old web clients. The web on origin before piece 3, and any cached app bundle older than it,
   words every snow line "... than most storms" with no forecast time ("The forecast has 6 to
   7 inches overnight, more than most storms." for an advisory line, which is false: the storm
   term starts at 9 inches), and does not read a line with no amount (it then leaves the sum
   out). The web that reads `against`, `at` and the lines with no amount must be deployed, and
   old service-worker clients updated, before `serve.reasons` is set; or the pipeline sends the
   lines only to clients that say they read them.
10. A headline day that is not tomorrow. A Friday evening pass for Monday reads the newest run,
    2 to 3 days out, and says "overnight" or "by 12 PM" with no day, which reads as tonight;
    the terms were fit only at the D-1 9 PM snapshot. Either give forecast lines only for the
    next school day's snapshot, or name the day ("Sunday night", "by 12 PM Monday"). (The
    forecast adjustment took the first until Dec 21, 2026: no line before the day's class
    snapshot. Since then a line can show from the morning before, for tomorrow alone, never 2 to
    3 days out, and its window's end names the day while today's same hour is still to come: "by
    noon Monday".)
11. The morning panel names last night's run without its day ("The 8:46 PM forecast" at 6
    AM), and the chance stays at the 9 PM forecast while a newer run may differ (by design,
    item 5). The owner may want "Last night's 8:46 PM forecast" when the run's date is before
    the viewer's day. (Done for every forecast line with L5: a run from the evening before is
    "Last night's", one from earlier that day "Yesterday's", an older one by its weekday; an
    ice line also says the window's end, "by 1 PM". Since chart-on, Nov 1, 2026, the owner's
    ruling: neither the time nor the day; every line is "The forecast has ...".)

## What the owner sets up once

The predict workflow (`.github/workflows/predict.yml`) needs a token that can push to the
live host's repository. Nothing is published until it exists; every run ends at its
first step with a notice, and nothing fails.

1. Create the token. On GitHub: your profile picture, **Settings**, **Developer
   settings**, **Personal access tokens**, **Fine-grained tokens**, **Generate new
   token**.
   - Name: `snowlight-live publish`. Expiration: as long as you like (a year is fine).
   - Resource owner: `viaate`.
   - Repository access: **Only select repositories**, and pick `viaate/snowlight-live`
     only.
   - Permissions, Repository permissions: **Contents: Read and write**. Nothing else.
   - Generate it, and copy it.
2. Paste it where the workflow reads it. In `viaate/jsalcards`: **Settings**,
   **Environments**, **live** (create it with **New environment** if it is not listed),
   **Environment secrets**, **Add environment secret**.
   - Name: `SNOWLIGHT_LIVE_TOKEN`. Value: the token.
3. Start the chain: **Actions**, **predict**, **Run workflow** (or wait for the
   20-minute schedule). The owner's Cloudflare Worker also dispatches the workflow on
   `claude/keen-faraday-oy7yqw` every 5 minutes when no run is queued or running; such a
   dispatch starts a new chain like any other, and the `predict` concurrency group holds
   any run that arrives while one is going, so passes never overlap.

4. Serve the live host's whole repository on Pages (done: once, by the owner or the lead, as it is
   the owner's hosting repository, and nothing here changes it). Its one workflow,
   `.github/workflows/probe.yml` in `viaate/snowlight-live` (named `pages`), deploys the whole
   repository on every push to `main`: it checks it out, stamps `probe.json` (the S8-A timing
   probe), uploads the folder as it is and deploys it, trying the deploy up to three times.

   **Everything in that repository is public, the learning files too.** The step's files
   (`predictions/learn.json`, `learn-reading.json`, `morning-reads.json`, `learned.json` once there
   is one, and the outlook's `predictions/outlook/`: its record, cases, learned T and internal
   report) sit beside `latest.json`, and the site serves them, as `read-audit.json` (on Dec 23, 2026
   `https://viaate.github.io/snowlight-live/v1/predictions/learn.json` answers 200, and so do the
   outlook's, though nothing has written or read those since it was closed on Dec 24, 2026). An
   earlier version of this page planned a step that would keep `learn*.json` and `outlook/` off the
   site; the workflow has no such step. The repository is public in any case, so one would hide
   nothing. Their contents are public-safe: model chances, LEAIDs, days, outcomes,
   NOAA-derived states and counts, never list text or a list's name. The passes and the learning
   step read them through the GitHub contents API, not from Pages. `morning-reads.json` must stay on
   the site: the competitor job reads it there ("The districts read each morning" below), which is
   why it is not named `learn*`.

The token is never written to a log, a file or a chat.

## To stop the chances

- **At once, and they stay off:** run `predict blank` (with `LIVE_HOST_TOKEN` set): it
  sets the hold (`v1/predictions/hold.json` and `v1-shadow/...`, written first, in its own
  commit) and uploads a file with no districts. Every later pass's upload is refused while
  the hold is set (it is read in the very commit the upload builds on), so a running loop's
  heartbeat or an alert change never brings the chances back. GitHub Pages may serve the
  old file for up to 10 more minutes. Run it from the code the job runs, or newer: an older
  `predict blank` that knows nothing of the file's 127 parts leaves them as they were, and a link
  to one school would go on showing its chance for up to 90 minutes ("The parts").
- **To stop the runs:** **Actions**, **predict**, **...**, **Disable workflow**. A
  disabled workflow also refuses the owner's Worker's dispatches. Cancelling a run starts
  no successor (the successor step runs only after a run that succeeded or failed), but
  the Worker or the 20-minute schedule starts a new run within minutes unless the
  workflow is disabled.
- **To publish again:** `predict release` clears the hold; enable the workflow.
- **The watch.** `predict blank` keeps the 5-minute watch quiet: it reads the hold and reports
  nothing while it is set. Disabling the workflow alone does not: with no hold the watch
  reports the file stale, with a comment each hour (see "Staying on air").
- Deleting the secret or setting `PREDICT_PUBLISH` to `off` takes effect only at the next
  run (up to 320 minutes later): use the hold to stop now.

## Commands

Run from `pipeline/`. Exit codes: 0 done, 3 dark (the gate refused or the host failed: nothing
is confirmed as uploaded, and the file can be up only after a read-back that did not confirm it,
cause 6 below, or a write whose answer was lost after the commit), 1 an error.

| Command | What it does |
|---|---|
| `uv run snowlight predict labels` | The weather history (IEM season files) and the labels (archived closing lists, matched and read once) to `out/internal/predict/` (internal: never committed), with the wind record beside them (`weather-wind.parquet`, never counted; `--no-wind` leaves it out, see "Wind alerts: recorded, not counted"); `--wind-probe` also writes the wind probe (`labels-wind-probe.parquet`, see "The wind probe"). Heavy: run it under the heavy lock. |
| `uv run snowlight predict wind-screen` | The G-W1 wind screen (SCHOOLS-WIND): reads only the wind probe (`labels-wind-probe.parquet` and its counts) and writes `out/internal/predict/wind-screen.json` (internal), with its lines on stdout; exit 0 whatever the verdict, 1 when the probe cannot be read. Nothing served reads it. See "The G-W1 wind screen". |
| `uv run snowlight predict train` | Fit the strengths on every labeled season and write the committed model, `data/predict/model.json.gz` (derived counts by LEAID only). |
| `uv run snowlight predict backtest` | The walk-forward backtest and its gates to `out/internal/predict/backtest/` (internal). |
| `uv run snowlight predict once` | One serving pass. `--site-data DIR` reads a local `meta.json` and `points.bin` instead of the deployed site; `--write FILE` keeps a copy; `--host dir --host-dir DIR` publishes to a folder. |
| `uv run snowlight predict run --until +320m` | A pass on every :07 and :37 (the loop sleeps to the grid minute, so passes do not drift), and between them, checked every 5 minutes, a pass when the alerts differ from the ones the last good pass used or when the last pass went dark (at most one extra pass per 10 minutes). Uploads when the file differs, and on every grid pass as the heartbeat unless an upload went out under 4 minutes before: the public file is normally under 35 minutes old. The state is saved after every pass; an unexpected error counts as one dark pass and the loop goes on. It says at its start which commit it is on, prints one line for each pass as it ends, and may end early for a newer branch head after 3 dark passes newer code may cure (see "Staying on air"). |
| `uv run snowlight predict blank` | Sets the hold and uploads a valid file with no districts to `v1/` and `v1-shadow/`: every chance disappears and stays off until `predict release`. |
| `uv run snowlight predict release` | Clears the hold. |
| `uv run snowlight predict check --max-age 45m` | The watchdog: exit 3 when the public file is missing, invalid, blank, ahead of the clock or older than the limit. The workflow runs it after every run, a failed pass included, and opens one issue, "Snow-day chances are stale", unless one is already open. The watch every 5 minutes (`chances-watch.yml`) shares that issue and closes it when a fresh file is served (see "Staying on air"). |
| `uv run snowlight predict alert-levels --weather out/internal/predict/weather.parquet [--check]` | Counts Missouri's record of its alert days (`model.alert_levels`: advisory, snow warning and cold, first and later days) from the committed `mo-days-ed1.csv.gz` and the labels run's class history, prints the held-out check by class and school year (ice storm and blizzard warning days too, never served) and the config's lines; exits 1 when first and later days apart are not better held out, and with `--check` when the config differs (see "Missouri's alert days from its own record"). Counts by class and school year only. |
| `uv run snowlight predict day-after-level --weather out/internal/predict/weather.parquet [--check]` | Counts Missouri's record of the day after a winter closing (`model.day_after`) from the committed `mo-days-ed1.csv.gz` and the labels run's class history, prints the held-out check by school year and the config's lines; `--check` exits 1 when the config differs (see "The day after a winter closing in Missouri"). Counts by school year only. |
| `uv run snowlight predict day-after-high --weather out/internal/predict/weather.parquet [--check]` | Counts the two constants of the day after a winter closing by its forecast high (`model.day_after_high`) from the committed `mo-days-ed1.csv.gz` and `mo-highs.csv.gz` and Missouri's class history, prints the scores held out by storm and by school year beside the flat numbers, the chance at each high and the config's lines; exits 1 when the rule is not better held out than every flat number, and with `--check` when the config or a file's digest differs (see "The day after a winter closing, by the forecast high"). Totals only. |
| `uv run snowlight predict state-history --state MO --out DIR [--first-ends] [--site-data DIR] [--weights-cache DIR]` | Makes one state's alert-class history again from public data: the deployed school directory (or `meta.json` and `points.bin` in `--site-data`), the alert archive's rows of the state's own weather offices, the zone outlines and the rules of `predict labels`. Writes `weather.parquet`, `weather-charter.parquet`, `weather-off.parquet` (the days that are no school days), `weather-left.parquet` (the school days an alert left before the 9 PM snapshot) and `history.json` (the counts behind them) into DIR, which must be outside the repository or under `out/internal/`: none is ever committed. `day-after-level` and `alert-levels` read the first without `--check` (see "One state's alert history, rebuilt from public data"). `--first-ends` reads every alert with its first end alone, as before Dec 30, 2026: the signed state test's files are made with it, and `state-test`, `state-highs` and `state-test-levels` refuse a file made without it (see "An alert that was made longer"). Prints counts by class and school year only. |
| `uv run snowlight predict state-highs --state WV --weather DIR/weather.parquet --out DIR [--accept-gaps] [--site-data DIR]` | Reads the forecast highs `state-test` needs from the public forecast archive, before any closing is read: for each district with a winter alert on one school day and none on the next, the next day's high as of 9 PM the evening before. Writes `highs.parquet` and `highs.json` (its SHA-256, and why a day has no high) into DIR, outside the repository or under `out/internal/`. At most one request a second; a run that was stopped goes on where it was. Prints counts by school year only. |
| `uv run snowlight predict state-test --state WV --days FILE --weather DIR/weather.parquet --highs DIR/highs.parquet --state NM --days FILE --weather DIR/weather.parquet --highs DIR/highs.parquet` | Scores Missouri's numbers for a school day with no alert right after a storm, and the rule by the forecast high, once, on other states' files (see "No alert, right after a storm: the test on other states' files"). `--without-highs` in place of the `--highs` leaves that rule unjudged. Refuses a changed rule file, a state or file scored before, Missouri, North Dakota, Illinois and every other state read before the rule, and any day the rule does not allow. Writes its receipt to `~/.snowlight/state-test` before it says a result. Counts by state, question and school year only. |
| `uv run snowlight predict state-test-levels --weather DIR/weather.parquet [--check]` | Counts the four numbers that test asks about from Missouri's committed record and its rebuilt alert history, with the held-out check by school year; `--check` exits 1 when the frozen rule file (`pipeline/data/predict/state-test.json`) says something else. |
| `uv run snowlight predict cold-mornings --codes DIR` | Builds `data/predict/cold-mornings.json.gz` (how many school mornings a winter feel 0, -10 and -20 F or colder at each district) from the forecast history's codes (see "A very cold morning with no warning"). |
| `uv run snowlight predict exposure --work out/internal/predict` | Builds `data/predict/exposure.json.gz` (each district's storm-class days a winter, county medians, national references, the archive's region tallies) from the labels folder (see "The storm-class levels"). Codes and counts only. |
| `uv run snowlight predict learn` | Labels the live-read days not yet labeled and swaps in a refit only when the held-out live days find it no worse (see "The model learns on its own"). Exit 0 swapped, reset (a served file counted an excluded day) or nothing to change, 4 kept the model served because the refit was worse, 1 an error: before or in its write (nothing written that the step knows of), or after it, when a file written did not read back as written or its read failed (the file went up; see "Swap or keep"). The workflow runs it before the passes. |
| `uv run snowlight predict read-labels` | Labels the live school mornings not yet labeled by the outcome-blind read rule into the private record `out/internal/predict/reads/` and publishes `predictions/read-audit.json` (counts only) when a day is added (see "The read labels"). Exit 0, or 1 on an error (nothing more is labeled). The workflow runs it right after `predict learn` (it continues on error, 2-minute limit); it labels nothing while a coverage file is absent. |
| `uv run snowlight predict read-sources` | Builds `data/predict/read-sources.json.gz` (county FIPS to the lists proven for it, every list's populated archive captures, and the row counts of its closing-size days, one value a day) and `data/predict/audiences.json.gz` (each list's districts listed in the current or previous season as of `--as-of`, default today, no dates; it logs the pairs dropped) from `out/internal/stations/coverage.json`, a match of the whole archive and the archive's weather classes (`out/internal/predict/weather.parquet`; heavy lock). Codes and counts only. |
| `uv run snowlight predict evidence` | Keeps every finished weather-class snapshot of the pass state, the district table of the directory predict learn read and the labels it published (`learn.json`, every version) for good in the evidence databases (docs/live.md, "The evidence"); it reads the table and labels learn left in `out/internal/predict/evidence/`, and the deployed directory only when learn left none (and the pass state keeps no table). Exit 0 when both kept them, 1 otherwise. Then it asks both databases which snapshots and tables they hold and notes it in the pass state (`evidence`). The workflow runs it after the passes and before the state's save, never before the first pass (it continues on error: 30 seconds of writes, 45 seconds for the push's requests, 15 for the question, a 2-minute limit). With `--check` it reads only the pass state: one line, and exit 1 with an `::error::` line when a finished snapshot or its district table has waited 2 days for a copy in both databases (the workflow's issue). |
| `uv run snowlight predict drill [--size [--full]] [--json FILE] [--against FILE] [--day DATE]` | The storm drill: one scripted storm through the real loop and pass on a faked clock, publishing to a host in its own memory (serves nothing, reads no secret, writes only its temporary folder and `--json`), and its table of what the panel would show at six moments, its ten risk-row verdicts and its run line. `--size` adds the storm-size night's 37% worst-case world (the CI gate), `--full` the calibration world and every share in both mixes; `--against FILE` lists every cell and verdict that moved (see "The storm drill"). `--day DATE` runs alone: a storm over the days off before that school day, with `model.days_off` off and then on. Exit 0 when the story ran, whatever its verdicts say, 3 when a pass of the 37% worst-case world went dark or is not whole, 1 an error. |

Environment: `PREDICT_PUBLISH` (`on` writes `v1/`, `shadow` writes `v1-shadow/`, `off`
writes nothing and is the default; the workflow sets `on`), `LIVE_HOST_TOKEN` (the
workflow passes `SNOWLIGHT_LIVE_TOKEN`), `GITHUB_TOKEN` (reads the site's deployments for
the directory handshake), `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (the chance and
evening notifications after each pass whose file is the public one, docs/notify.md; without
them no notification is sent, and a notification problem only warns; the workflow gives them
to the `predict run` step only).

## When a pass stays dark

A pass publishes nothing, and the page hides the old file within 90 minutes, when one of these
holds (6 is the exception: see there):

1. the NWS alerts cannot be read, or the feed's `updated` is older than 20 minutes;
2. the deployed directory cannot be known for certain, or its `meta.json` and
   `points.bin` are not the ones its `edition.json` names;
3. fewer than 99% of the deployed districts are in the model;
4. the winter alerts drop by more than 80% from a pass that had more than 50 (published
   once the next pass confirms the count);
5. the file does not validate, or is over budget (16.5 MB raw, 1.5 MB gzip) even as the
   districts alone without record days (see Size under piece 2: the worst case with the
   private schools and without record days or previous chances measures 16.3 MB raw and
   0.3 MB gzip, `tests/predict/test_loop.py`);
6. no read-back after the upload gives the file sent. The host is read at once, then again
   after 2, 4 and 8 s while it gives other bytes, since GitHub's API can answer for the branch
   with the file it held before the commit for a second or two (run 205 met it 9 times, each
   file in fact deployed and served); a copy that answers 304 to the written file's ETag is
   confirmed at once. Unlike every other cause, this one comes after the commit: the file went
   up but was not confirmed, and it may well be live. The pass's state does not record the
   upload, and its chance notifications wait for the next one. The dark line says each read's
   HTTP status and the blob sha of the bytes it gave, and the blob sent: `predict: dark
   (read_back: v1/predictions/latest.json written, not confirmed (4 reads, none the blob
   1a2b3c4d5e6f sent: HTTP 200 blob 9f8e7d6c5b4a, HTTP 304 blob 9f8e7d6c5b4a, ...))`. A
   read-back that fails (a host error) is the same dark, and no read is tried after it:
   `predict: dark (read_back: v1/predictions/latest.json written, not confirmed (read failed:
   read v1/predictions/latest.json: HTTP 502 (server)))`;
7. yesterday's day timeline cannot be read (a host error or a file that does not validate);
8. the alert memory does not reach back to 18:00 the evening before the first day
   published, and cannot be rebuilt: after a lost or stale state (the feed unread for more
   than 20 minutes) the pass reads every class-making alert product issued since 48 hours
   before that from `api.weather.gov/alerts`, as the live feed would have shown them, and
   only then publishes. With `serve.memory_checks` on, a failed history read is a warning,
   not a dark pass, when the 5-minute checks kept the memory whole: each check within 20
   minutes of the last read or check found the feed fresh and holding nothing the memory had
   not taken, every read since the memory was last rebuilt from the history (each check's,
   and each pass's own) held nothing it had not taken or exactly what the pass of that same
   check (for a pass's own read, that pass) took in, and the last check was within 20 minutes
   of the pass (see "The 5-minute checks and the history" below);
9. the hold is set (`predict blank`).

A dark pass leaves the alerts it saw unhandled, so the loop tries again at its next
5-minute check. A warning the weather service cancels or upgrades (a `CAN` or `UPG`
product) leaves the memory for the zones it names when a pass reads that product, which is not
at once: the active feed does not carry a message whose type is `Cancel`, so most take-backs
are read only by a pass that rebuilds the memory from the history, one more than 20 minutes
after the last. Until then the alert stays, ended when a pass last saw it, and still counts for
a day whose hours it reached; its words say it is over ("The alert is over" below).

There is never a "no alerts, so 1%" fallback: a pass with fewer inputs publishes nothing.

## Staying on air (predict-next ON-AIR)

On Monday evening, Nov 9 2026, the chances vanished from the page for about two and a half
hours. One of our own updates made the closings reader write a new key in its files, the
running chance job refused every file with a key it did not know, and nothing told anyone for
more than three hours. This section is what keeps that from happening again. It changes no
chance and no rule about when a pass may publish: the list above stands as it is.

The trial (stage 2) never takes a pass off the air: every trial step runs in a guard that falls
back to A and latches the trial off for the run, its reads never hold a pass past
`serving.hold_seconds` and never at all while the copy it holds says A, and its dry build runs
after publishing and the frozen record. Its health is `state.json`'s `trial_health` and one
`predict: trial (...)` line a pass ("The trial on the passes").

### The files the chance job reads from our other chains

Six files, written by two other chains:

- from the closings reader: `live/closings.json`, `live/opens.json`, the day timelines
  (`live/days/<day>.json`) and their index (`live/days/index.json`);
- from the deployed site: `schools/edition.json` and `schools/meta.json`, with `points.bin`.

**The reader's four files are read tolerantly, in the chance job only**
(`snowlight/predict/host_files.py`). A file is read strictly first, exactly as before, and a
file that reads that way gives the same object and the same published bytes. Only when every
problem is a key this code does not know are those keys dropped and the rest read again, just
as strictly. An unknown status or detail code, another `schema_version`, a missing or
repeated key, or a file that breaks one of its own rules is refused as before, and the pass
goes dark with the same line as before. A reason code is the one exception: every reader takes
any whole code from 0 to 255 ("Stated causes read as dark", below). Each drop is said once per run:

```
predict: v1/live/closings.json: 3 unknown keys dropped (in (top), days[], directory); the rest validates
```

The line gives counts and our own field names. The name of the unknown key is never printed.
The chance notifier reads the closings file the same way, so a new key cannot hide a status
the site already shows; a closings file it still cannot read counts as no file, as before,
and its line now ends `; the closings file did not read (<error type>): no shown status is
known`. Everything else stays strict: the writers, the published models, the web, and the
closings reader's own reads.

**The deployed site's files are read exactly, never tolerantly.** The directory handshake
reads them "exactly or not at all" by design, and the site build and the closings reader
share it.

### A slow host never holds a pass

A timeout of 30 s in an HTTP client is the wait for the next bytes, not for the whole answer. A host
that sends one byte every few seconds never meets it. Until Dec 25, 2026 one such host could hold a
pass for hours, and no chance was published while it did. This was tried with made-up hosts on one
machine. When the headers or a redirect came one byte at a time, the live snow forecast's reader was
still held after 45 s with its time cut to 8 s. The alerts' readers and every plain request were
still held too, and by a body that came so as well. Now each ends in its time against those three,
half a body and then nothing, and no answer at all.

`snowlight/bounded.py` holds the rule: a request gets one time for its whole answer (the lookup, every
connect, the headers, the body and every redirect), and a set of requests can share one. A read that
runs out of time fails as one from a dead host does.

| What a pass reads or sends | One answer | All of it, retries too | When it fails |
|---|---|---|---|
| Snow forecast (`cli._adjust_reader`) | 10 s a step | 60 s | the last file's lines stand, a warning, the pass publishes |
| Forecast high of the day after | 10 s a step | 15 s | the last good high stands |
| Night chart (the blend) | 10 s a step | 15 s | no chart that pass |
| Outlook's forecast; the newest run between passes | 10 s a step | 90 s; 15 s | a skipped sample; no extra pass |
| Active alerts | 30 s | one try | the pass is dark, the next check tries again in 5 minutes |
| Alert history, up to 40 pages | 30 s a page | 120 s | as in item 8 above |
| The deployed directory | 60 s | 300 s of asking, 150 s of it kept for the site itself; the waits for a deploy (4 minutes at most) and for a new copy on the site (2 minutes) apart | GitHub's small artifact, then its whole one, then the site's own files; dark when none reads |
| Zone and county map, at a run's start | 60 s | 120 s | the saved copy |
| The live host (reads, the upload) | 60 s | 3 tries at an upload | as before; the upload is tried at the next pass |
| Notifications, the evidence, the heights | 30 s; 60 s; 60 s | as before | as before |

The limits come from real sizes. The active alerts were 0.3 MB in 0.5 s and a page of 500 alerts 2.1 s
on Dec 25, 2026; the chances' commit is 18 MB at its widest, which 60 s carry at 0.3 MB/s. A whole
pass took 16 to 42 s that day, and 84 s at a run's start. The deployed directory is 92 small
requests one after another, 10 to 12 s of asking on Dec 26, 2026: it still reads when they take ten
times as long. No answer is kept past 64 MB as sent (512 MB for
the site's whole artifact, 140 MB now, which is read only when the small one does not read).

**What is left.** GitHub is asked several times a pass, and each of those may take its own 60 s: a
slow GitHub can still make a pass minutes late, but never without end. Jobs that read years of archives
(`forecast-history`, `state-highs`, the alert archives) have no limit on a whole answer
(`inputs.patient_client`); no loop runs them. The tests are `tests/predict/test_bounded.py` and
`tests/predict/test_slow_hosts.py`.

### Stated causes read as dark (ALL-CLOSINGS lane T)

The closings file, the day timelines and the change log may hold a status whose reason code
is not one `Reason` names (0-7: the weather and a power outage): a stated cause that is not the
weather (ALL-CLOSINGS, a later piece), or a code a newer or a reverted pipeline wrote. No such
code is written today. Every reader takes it (`ReasonCode` in `schemas/live.py`, any whole
number up to 255; the site shows no words for it), and the rule for the prediction is one
sentence: **everything that teaches or serves the prediction reads a status whose reason is not
0-7 exactly as it read the dark that status replaces.** On files whose codes are all 0-7 each
loader gives what the raw read gives, so nothing published or served changes.

The rule lives in one place per input, so a new reader of that input gets it for free:

- `as_dark` (`schemas/live.py`): a day timeline. Each such change becomes a taken-back change,
  and each school's run is collapsed again by the timeline's own rules; a school with no
  change left drops out, and a day with none left is an empty timeline.
- `as_dark_closings` (`schemas/live.py`): the closings file. Each such row is left out, and a
  day left with none.
- `as_dark_changes` (`live/history.py`): the change log, one day at a time. Each such line is
  read as the status taken back and the school-day's lines are derived again (`lit`,
  `changed`, `dark`); a `dark`, `expired` or hold line where nothing was shown is dropped.
- `history.timeline`'s emergency-stop rule stops at such a status: it is read as dark at its
  own minute and what came before stays, so the timeline of a stop read through `as_dark` is
  the base's.

They live in `schemas/` and `live/`, never in `predict/`, so the season counts can share them
without importing the prediction. They wrap the prediction's loaders only
(`snowlight/predict/dark_reads.py`); `host_files.closings` and `host_files.timeline` stay the
raw tolerant readers, and the notifier reads every status raw (a followed school's status
pushes whatever its reason). The call sites (lines at the lane T commit):

| Input | Loader | Call site | What reads it |
|---|---|---|---|
| closings file | `dark_reads.closings` | `predict/cli.py` 2490 `_neighbors` | the neighbors term (`nowcast.neighbors_posted`, its `posted_any` too) |
| closings file | `dark_reads.closings` | `predict/cli.py` 2692 `_said_open` | said open (`opens.said_open`) |
| day timeline | `dark_reads.timeline` | `predict/cli.py` 2653 `_closed_on` | the day after (`serve.closed_districts`, `closed_private`) |
| day timeline | `dark_reads.timeline` | `predict/live_labels.py` 546 `StateSource.timeline` | live labels (`lit_of`, `label_live_day`), the read rule (`live_read`), call times (`read_cli` -> `call_time.called_minutes`) |
| change log | `dark_reads.DarkChanges` | `predict/live_labels.py` 567 `StateSource.morning` | the live audience (`audience_of`) and the stop (`held_on`) |
| change log | `dark_reads.DarkChanges` | `predict/live_read.py` 2345 `StateReadSource._log` | `lit_sources`, `audience_before` |
| closings file | `host_files.closings` (raw) | `predict/cli.py` 3378 `_make_notifier`; `notify/cli.py` | status and chance notifications |

`DarkChanges.days()` leaves out a day all of whose lines were such statuses, as the base holds
no log for it. The readers that turn a code into a weather reason (`lit_of`,
`call_time._runs`, `nowcast._canceled`) do it through `named_reason`, which refuses a code not
read as dark: a loader that skipped `as_dark` fails loudly rather than teach from it. Tests:
`tests/live/test_reason_codes.py` (the base sequences, the stop, and the revert test: codes 13
and 99 in a change log, a day timeline and a closings file read on this code) and
`tests/predict/test_dark_reads.py` (every loader above, each with a mutation check: read raw,
the result differs, except the day after, which counts weather reasons, and no reason named only
on an alert-class day).

### The rule for changing one of these files

Read this before changing the shape of any of the six.

1. **A new key in one of the reader's four files that changes no existing key's meaning: one
   commit.** The key keeps the file's `schema_version` and has a default in its model, and the
   same commit stores the file's new form (see the stored forms below; the test fails until it
   does). Chance code that is still running drops the key; new chance code reads an older file
   as "none". It is safe whichever chain restarts first.
2. **Anything else on the reader's side: two commits, the chance job first.** That is a key
   removed or renamed, a key with no default, a new code in an existing field, a changed type,
   meaning, unit or order, or a new `schema_version`.
   - Commit 1 teaches the file's function in `host_files.py` to read both the old and the new
     form, and stores the coming form as `tests/predict/host_files/next/<file>`. The writer is
     unchanged.
   - Commit 2 is the writer's change. It moves that stored file, byte for byte, to its dated
     folder. If the bytes must change, commit 1 taught the wrong form: begin again.
   - Push commit 2 only after a `predict` run has printed `predict run: on <commit 1 or
     later>`. That is at most 320 minutes after commit 1, or at once after cancelling the run
     (the timer starts the next within 5 minutes).
   - Reverts: commit 2 may be reverted at any time. Commit 1 may be reverted only after the
     reader's chain has restarted on a commit that no longer writes the new form.
3. **What skipping step 2 costs, by which chain restarts first.** Both chains run 320 minutes
   and restart on their own; a push does not restart a running reader.
   - The writer first: chance code that is still running refuses the new files, goes dark,
     and ends its run early for the branch head (below). About 24 minutes with no new file.
   - The chance job first, with code that reads only the new form: it refuses the old writer's
     files until the reader's chain restarts, up to 320 minutes, and **the early end does not
     cure it**, because the run is already on the branch head. The stored forms stop this
     order in CI.
4. **The deployed site's files.** The same two commits: first the model accepts the key, with
   a default, while the build does not write it (for `edition.json`, which the build writes
   from the model itself, commit 1 must also keep the key out of what is written); then, once
   a `predict` run is on that commit, the build writes it.
   - The site's deploy first (a new key in `edition.json` or `meta.json`, a new form of
     `points.bin`): a running chance job refuses it until the early end restarts it, about 24
     minutes after the deploy. The directory is read before the alerts are taken into the
     memory, so no dark pass of that stretch counted the feed as read, and the successor's
     first pass must read the alert history once; each failed read adds 10 minutes, unless
     the 5-minute checks kept the memory whole (the alerts did not change during the stretch).
   - The chance job first, on code that needs what the deployed files do not hold yet: refused
     on every pass and **not cured by a restart**, until the site's deploy lands, or for good
     if that deploy fails. The stored forms stop this order in CI too.
   - The closings reader has its own rules for a changed directory (docs/live.md, "When the
     deployed directory changes").
5. **On a storm night** (from the first watch to the day after): none of steps 2 to 4 in one
   step.

**The stored forms** (`tests/predict/host_files/<form>/`, read by
`tests/predict/test_host_files.py`) hold these files as our chains have written them. A form
is a folder named by the date of the commit that first wrote it (a letter after the date for a
second one on a day), holding only the files whose form changed then; `next/` holds a form no
writer writes yet. Two checks, both kept for good:

- every stored file of every folder still reads through the chance job's own functions, with
  no "unknown keys dropped" warning (a key this code no longer reads is removed by name in the
  file's function, never dropped unseen);
- the newest dated form of each file is, byte for byte, what today's writer writes for the
  content read from it, with every part filled.

So a commit that changes what a writer writes fails until it stores the new form beside the
old ones, and a commit whose chance code can no longer read a stored form fails too. A stored
form is removed only by a commit that says why no file of that form can be read any more: no
writer of it is running and, for a day timeline, no day of that form is left in the index.
Stored at landing: `2026-11-10/` (the reader's four files and the directory's three) and
`2026-11-08/timeline.json`, the day timeline as it was before it carried `details`, which the
final day files of earlier days keep on the host.

### A run ends early for a newer branch head

A `predict` run prints, at its start, which commit it is on:

```
predict run: on 4ddffc0, the branch head
predict run: on 4ddffc0; the branch head is 9a1b2c3
predict run: on 4ddffc0; the branch head did not answer
```

While it runs it keeps a row: the dark passes since the last good pass **whose cause newer
code may cure**. Those causes are:

- one of the reader's four files does not validate (after the tolerant read);
- a deployed directory file does not validate, or `points.bin` does not decode;
- the file this pass made does not validate;
- an error no one foresaw.

A good pass sets the row back to 0. A dark pass of any other cause neither counts nor resets
it. Those causes never end a run, because a restart would not cure them: the alert feed
unreadable, stale or collapsed; the alert memory or its history; a directory that cannot be
known for certain (a deploy in progress, an API or CDN error) or is not the deployed one;
coverage; the file's size; a stale forecast; a host read error; another directory's opens
file; the upload (the hold, a read back that differs, a write error).

After a counted pass, once the row has reached 3 (`serve.restart_after_dark` in
`config/predict.yaml`; 0 never asks) and the state has been saved, the run asks GitHub once
for the head of its branch, with the job's own built-in token (the live host's token is never
sent). When the head answers and is not the commit the run is on, the run says so and ends:

```
predict run: ending early: 3 dark passes since the last good pass that newer code may cure; the branch head 9a1b2c3 is not this run's 4ddffc0
```

The workflow's remaining steps run as after any run, and "Start the successor" starts the next
run on the branch head. The same head, no answer, or a state that did not save change
nothing: the next counted dark pass asks again.

- **How soon.** No sooner than the third counted dark pass: usually 20 minutes after the first
  (two 10-minute gaps), and as little as about 10 when a grid pass comes right after another
  pass.
- **How often.** One question per counted dark pass from the third on: 6 an hour as a rule, 8
  at most. A run ends early at most once per new head.
- **What is lost.** Nothing. The state is saved before the question is asked, and a freeze is
  only ever taken by a pass that published.
- **Measured, first dark pass to the successor's first pass: about 24 minutes** (the bar is
  45): 20.0 to the third dark pass, 0.2 for that pass, 0.45 from the loop's end to the job's
  end, 0.5 for the next runner, 2.0 from the job's start to the run step (setup 10 to 18 s,
  learning 30 to 72 s, the read labels 23 to 46 s), 0.5 to its first pass. With every step at
  its own limit at once: 44.7, and 46.8 if the weather service is also silent at start-up.
- **The page.** The file is at most 34 minutes old at the first dark pass, so about 59 minutes
  old at the successor's first upload as measured, and 84 with every step at its limit: under
  the page's 90. Both figures assume the successor's first pass publishes. After a stretch of
  directory refusals it must first read the alert history once, and each failed read adds 10
  minutes, unless the 5-minute checks kept the memory whole (the alerts did not change during
  the stretch).

### Each pass's line, as it happens

Every Python step of the workflow prints each line as it is written (`PYTHONUNBUFFERED`), so
a line's time in the log is its own. Each pass ends with one line:

```
predict: pass 1 (grid) ok in 41.2 s, the live view 6.0 s more
predict: pass 2 (extra) dark in 9.8 s, the live view 0.0 s more, 1 since the last good pass that newer code may cure
```

The number counts this run's passes. The first time is the serving part: reading the inputs,
building the file, the upload and what follows it. The second is the live view taken after
it, which never holds a file back. The last figure of a dark line is the row above.

### The two watches and the one issue

| Watch | When | What it reads |
|---|---|---|
| `chances-watch.yml`, job `chances` | After each `live-ingest` run, about every 5 minutes: the loop's watch that dispatched the run (`.github/scripts/ingest-start.sh`) dispatches one watch run right after it (`workflow_dispatch`, default branch only), since GitHub does not fire `workflow_run` for the runs dispatched with a job's token (docs/live.md, "The reader"); a run the owner's timer started starts one through `workflow_run`. No cron, no owner step. | The public file, with the runner's own tools: no checkout, no install, no secret. |
| The Watchdog step of `predict.yml` (`predict check --max-age 45m`) | After every `predict` run. | The public file, once. |

The watch judges the file by its own `generated_at`, the time the page's 90-minute rule uses:
`fresh`, or `stale` (over 45 minutes old, less the time the CDN has held its copy, which is 10
minutes at most), `ahead` (over 15 minutes after now), `blank` (no districts), `unreadable`,
`missing` or `unreachable` (no answer in 3 tries, 20 s apart). A healthy file is at most about
38 minutes old at the host. Anything but fresh is a warning in its log and one issue, titled
**Snow-day chances are stale**. The Watchdog step uses the same title, so the two share one
issue: neither opens a second while one is open. While the file stays not fresh the watch
adds `still <verdict> at <time>` at most once an hour. Once a file 45 minutes old or less is
served, it adds `recovered at <time>` and closes the issue, so each new dark stretch opens a
new one. It never cancels, reruns or starts anything; the issue says what to do.

**A run GitHub leaves in "queued".** A `predict` run starts its successor once and does not look
whether it begins. GitHub has twice left runs of other workflows here in "queued" for good (Nov 25
and Dec 7, 2026). If that happens to a successor, no pass runs: the issue opens about 45 minutes
after the last file, and the page shows no chances from 90 minutes on. The owner's timer starts
nothing while a run is queued. The `*/20` schedule does, but GitHub fires it hours late (about 5
hours as a rule in December, up to most of a day). So open **Actions**, **predict**, and if no run
is in progress press **Run workflow**. The stuck run does not hold up a new one: two runs of
`preview.yml`, which has a group of the same kind, have been stuck since Dec 7 and the ones after
them ran. Nothing restarts the chain by itself: a watch that did would add stuck runs whenever
GitHub is not starting any.

A dark stretch is reported at the latest 61 minutes after the public file was made (45, plus
10 for the CDN's copy, 5 for the live-ingest cycle, 1 for the watch run), and about 53 as a
rule. That holds while the reader's watch starts live-ingest about every 5 minutes; while
only the Flights fallback does (the reader down), live-ingest runs come 9-14 minutes apart,
so up to about 70. A dispatch of the watch that fails (one `::notice::` in the loop's log)
skips that one cycle. The `timer` alert (docs/live.md, "Alerts") no longer tells that the
owner's timer died, since the watches keep creating live-ingest runs: predict.yml then runs
only on its own `*/20` schedule, and the chances watch reports the file once it is stale.
While no live-ingest run can be dispatched (both watches down, or every dispatch refused),
no chances watch runs and this alarm is silent; the Watchdog step still checks after every
`predict` run.

The watch bounds itself by its own clock: every request waits 15 s at most, and it ends,
saying so, once 135 s have passed, so it is over within 150 s whatever answers. It always
ends green, and it is a workflow of its own so that nothing that happens to it can change a
`live-ingest` run or hold the next one. It must never be made a job of
`live-ingest.yml`.

Every upload also puts a stamp beside the file in the file's own commit, and so does `predict
blank`: `v1/predictions/stamp.json`, which holds the file's `generated_at` and its count of
districts and nothing else, about 80 bytes. Only the status page's checker reads it
(docs/status.md); neither watch does, and a stamp that cannot be made is one warning, never a
dark pass. Whoever reverts or removes the stamp's writer deletes `v1/predictions/stamp.json` and
`v1-shadow/predictions/stamp.json` from the live host in the same step: a stamp left behind
ages into a false "Not working" on the status page, while with none it reads "Could not check".

**The parts.** The file is also cut into 127 small ones, `v1/predictions/parts/0.json` to
`126.json` (`snowlight/predict/parts.py`), so that a page that opens one school reads about 7 kB
in place of the whole file. The whole file stays as it was, and is what the page reads when a
part is no use to it.

- **Which part.** A public district is in part (its 7-digit id as a number) mod 127. A private
  school with an entry of its own is in part (its 8-character id read in base 36) mod 127. The id
  alone says it, so nothing else has to be read first.
- **What a part holds.** The whole file's own fields, unchanged. Of `districts` and `schools`, only
  the entries of the part. Of `outlooks`, only those its schools name, numbered again. And three
  more: `part`, `parts` (127) and `school_rows`, each school's place in the whole file's
  `schools`. An empty `schools` or `outlooks` is left out, as in the whole file. The shape is
  `PredictionsPart` (`snowlight/schemas/predictions.py`). It is not in the registry of published
  files, as the stamp is not: only the live host holds the parts, never the site's own data folder.
- **When they go up.** All 127, in the commit of the file they are cut from, every time, and with
  `predict blank` too (parts with nothing in them). `v1/` only: the shadow folder has none.
- **When they cannot.** Each part is then `{"schema_version":1,"gone":true}`, which the page
  refuses, and it reads the whole file. That is so when the cut fails (`predict: no parts this
  pass`, an entry whose id is not known among the reasons), and when the host does not take a
  commit this large (any refusal, since GitHub names no limit nor what it answers past one, or a
  connection lost or timed out): the file goes up at once a second time with the parts gone (`the
  host did not take the parts`). Neither makes a pass dark. A rate limit or a refused token (a
  401) is never tried again.
- **What they cost.** Measured on the file of Dec 24, 2026 (4.4 MB, 556 kB gzip): 0.3 to 0.5 s to
  cut, 4.6 MB in all (883 kB gzip, 6 to 8 kB a part) and 5.1 MB more in the commit's one request,
  about 0.5 s at 10 MB/s. On a made-up file near the size budget (15.3 MB): about 1 s, and 18.4 MB
  more in the request. No request more. Each upload also adds the parts to the live repository's
  history, which nothing here trims.
- **To take them away.** To stop only the fast link, put the site back and leave the writer: a page
  that asks for no part is not touched by them. To take the writer out, in this order: put the
  code back; cancel the `predict` run (a run keeps the code it started with, and its next upload
  would write all 127 again); once a run on the older code has started, delete
  `v1/predictions/parts/` from the live host in one commit. Until then a link can show the last
  part first, for as long as a chance may be shown at all (90 minutes from when it was made).

What each setting does to each watch:

| Setting | The watch every 5 minutes | The Watchdog step after a run |
|---|---|---|
| `PREDICT_PUBLISH` `on` (the default) | Watches. | Checks. |
| `PREDICT_PUBLISH` `shadow` or `off` | Quiet: one line, nothing asked. | Checks the public file all the same, and opens the issue once it is stale. |
| `predict blank` (the hold) | Quiet: it reads the hold and reports nothing while it is set. | Reports the blank file: the issue opens, and the watch leaves it alone while the hold is set. |
| The `predict` workflow disabled, no hold | Reports stale, with a comment each hour. | Does not run. |

Three things to know:

- The watch reads the repository variable `PREDICT_PUBLISH` at every tick. The chance job read
  it once, at its start. So after the variable is set back to `on`, a run that started in
  shadow or off is reported stale until it ends (up to 320 minutes, or at once after
  cancelling it).
- `PREDICT_PUBLISH` must stay a repository variable. Set on the `live` environment it would be
  seen by `predict.yml` only, and the watch would go on watching.
- The hold is read through the CDN, which can keep "no such file" well past 10 minutes. If the
  watch asked for the hold shortly before `predict blank` wrote it, the next ticks may still
  read "not held" and open the issue, or add its hourly comment, for a stop made on purpose.
  Once the hold is read the issue is left alone, and it closes at the first fresh file after
  `predict release`.

### Starting without the weather service

Every step that builds a pass needs the weather service's zone and county map: a page that
lists the releases, and the release files. Before, a page that did not answer stopped the
step. Now:

- **The saved copy is used.** When the page does not answer, or answers with something that
  does not read, the copy already in the cache is used, whatever its age. When the release in
  effect cannot be downloaded or does not read, the newest earlier release in the cache is
  used. With no saved copy the step fails with one line, as before.
- **Never silently.** Each fallback is one warning with the copy's date, for example `NWS zone
  boundaries: the release page did not answer (FetchError); using the copy checked
  2026-11-03T02:10:44Z`.
- **A silent service is not asked again for 15 minutes** (a small note in the cache folder),
  so the three steps of one job do not each wait for it. `predict run` asks once for itself
  all the same: the 320-minute run never serves on a saved copy without having asked.
  Each fetch tries twice, so the wait is about a minute at worst.

A saved copy can be out of date: a release the weather service issued since is not in it, and
a district in a changed zone could miss its alert. So a copy that lasts is reported. `predict
run` keeps since when its starts have been on a saved copy and warns `predict run: the NWS
boundaries come from a saved copy since <time> (...): the zones may be out of date`

- once runs have started on a saved copy for 24 hours, or
- at once, when the saved page was last checked over 7 days ago.

The workflow then opens one issue, **The weather service's zone map is not refreshing**. The
run's log names the newest release the copy lists: compare it with the service's page, and
close the issue once a run starts without the warning. The chances keep publishing on the
saved map meanwhile.

### The 5-minute checks and the history (predict-next MEMORY-GAP)

Item 8 above rebuilds the alert memory when the feed went unread for more than 20 minutes.
Grid passes are 30 minutes apart, so every grid pass with no extra pass in the 20 minutes
before it rebuilds the memory from the alert history: 48 history reads on a quiet day. Before
this piece an error from that history darkened a routine pass: two of the 22 dark passes on
record were exactly that (9:37 and 9:47 PM Eastern on Nov 8, when the public file waited 50
minutes for a fresh copy and the 9:30 PM freeze was taken 27 minutes late).

**What a check proves.** Between passes the loop reads the feed every 5 minutes. A check
proves the memory whole at its minute when the memory reached back far enough at its last
rebuild, the feed is at most 20 minutes old, it holds exactly what the memory last took in
(the same class-making alerts and the same `CAN` and `UPG` take-backs), and the last read or
check was at most 20 minutes before. A check never takes the feed into the memory; it only
records its minute (`checked_at` in the state).

**What breaks the chain.** Any read, a check's or a pass's own, fresh or stale, that sees
something the memory has not taken breaks the chain, unless the pass of that same check (for
a pass's own read, that pass) takes exactly that in. A check whose feed answered but could
not be read for its alerts breaks it too. No check proves anything after a break
until a pass rebuilds the memory from the history and that rebuild answers; only such a
rebuild mends a broken chain. A break is saved to the runner's state at the read that found
it, so a run that dies after it hands its successor no chain.

**When a failed read is a warning.** A pass that must rebuild and whose history read fails
goes on from the memory it kept when the memory reached back far enough at the gap, the chain
holds, the last proving check was at most 20 minutes before the pass, and the check of the
pass's own loop round, if any, read exactly what the pass takes in. Every other failure is
dark as before. The run saves its state once more at the end of its window, so the next run
starts from the last check: a run's first pass is covered when it comes within 20 minutes of
that check (the handover takes about 3.5 minutes).

**The lines.** Such a pass prints `predict: alert_memory: alert history: HTTP 500; the memory
was whole at the 03:32Z check: the pass goes on from it` as a warning, and its line ends `ok`.
With the outlook in shadow, the record step then backs off instead of asking the history that
just failed: `outlook shadow: DarkError: nothing recorded this pass (alert_memory: the product
log's history read failed; no new try before 04:07Z)`. A quiet grid pass that instead shows
`dark (alert_memory: alert history: ...)` had a broken chain: look for an alert change between
passes (an extra pass, a cancel), an unread or stale feed at the checks, or a run before it
that failed.

**What such a pass serves.** Exactly what any pass within 20 minutes of a read serves: the
memory as the last pass left it, with this pass's feed taken in. While the history answers,
nothing changes: every uploaded byte and the 48 history reads a quiet day are as before.
While it is down, a pass makes the one history read a dark pass made, and while the chain
holds the history is asked once per 30 minutes instead of three times.

**What stays dark.** A lost or stale state, a memory that did not reach back far enough, a
chain broken by an unread or stale feed or by a read that saw what the memory had not taken
(until a rebuild answers), a check whose own pass read something else, a run that died after
such a read, and any pass with the switch off. A break save the disk refuses only warns, as
every save does, so a run that then dies before a save works hands the old chain on.

**The switch.** `serve.memory_checks` in `config/predict.yaml`, on. Off restores the dark
pass, and the state then holds neither of the checks' keys from the run's first save.

**Found on the way: two answers for an alert that leaves the feed early.** The routine rebuild
stays, because the rebuild and the kept memory do not serve the same numbers. An alert that
leaves the feed before its stated end (an early `EXP`, or a feed that drops it) counts to its
stated end after a rebuild, and only to the last pass that saw it without one. With an advisory
for the Missouri zone, 12:00 to 18:30 CST, expired at 17:45 CST, the next day's chance for one
district at five uploads from 5:37 PM to 7:07 PM CST is 57%, 1%, 1%, 57%, 57% today; stopping
the rebuild would make it 1% from the second upload on, on healthy passes. A `CAN` for an event
already gone from the feed is a second case: it reaches the memory only through a rebuild. The
piece `one-memory` is queued to make the passes agree on one answer, so the routine rebuild can
stop; it moves chances, so it needs a registered test first ("The alert is over" below). Until
then a pass that goes on from its checks serves the kept memory's answer, the one
the page already showed.

### The alert is over (`why.alert_over`, Dec 22, 2026)

**What runs.** A winter alert counts for a school day when it overlaps 6 PM the day before to
9 AM. One that ran out in the night still counts in the morning, as it does in the history. One
the weather service called off or upgraded early counts or not by when the passes ran:

- The memory (`alerts_live.Memory`) keeps an alert that left the feed, ended when a pass last
  saw it (`update`). It drops an alert, for the zones named, only when it reads the `CAN` or
  `UPG` that took it back (`withdraw`).
- A pass reads one in the active feed only where it comes in a message of another type (beside
  a new alert, say). A message whose type is `Cancel` is not in that feed: the season's
  published classes are made again from the alert messages, all but 4 of 87,348 district-days
  of the passes of nine nights, only when it is left out.
- Every other take-back is read from the history, when a pass runs more than
  `serve.memory_gap_minutes` (20) after the last read and rebuilds the memory
  (`cli.remember`, `Memory.rebuild`). Grid passes are 30 minutes apart, so a quiet stretch
  rebuilds and drops the alert; a busy one, with a pass every 10 or 20 minutes, keeps it.

On those nine nights 519 district-days had lost the class of a called-off alert by the morning
pass, and 574 had kept theirs.

**Why it stays.** On Dec 22, 2026 two rules were registered and scored once each, against
dropping every called-off alert: keep every one that had begun, and go halfway between the two
chances. Neither passed. Keeping them is better on Missouri's records and worse on Rhode
Island's. So the code stays as it is, dropping them all is not built either, and neither the
memory nor when the passes run (`memory_gap_minutes`, the grid, the extra passes) may be changed
without a registered test: each moves chances.

**What changed: the words.** On those nine nights' morning files 787 district-days took their
class from an alert that was over (213 ran out, 574 were called off). The app said "A winter
storm warning is out for Tuesday" and "Active" on each of them, and the page said it is out where
its headline named the alert, which it does only where no other part moved the chance more. A day
now says so in the file: `why.alert_over: true` (left out where it is not so), on a district's or
private school's day whose base names its alert or weather. `serve.alerts_over` works the day's
class out again from only the alerts still in the feed and not ended at the pass's time
(`serve.standing_at`), by the pass's own rule (the hours, the heights, half the district's
schools): lower than the class the day is served, the flag is set. So:

- an upgrade to a stronger alert that counts, or a second one of the same class still running,
  is not over; an alert sent and not begun is out;
- where a weaker alert still runs, the flag is set, and the words speak of the class's alert
  alone;
- an alert about to run out is in force until its end. In its last half hour the weather service
  sends a message that it will expire (`EXP`: 84 of this season's 104 came before the end, by 29
  minutes at most). It takes the alert's place in the feed, and is no live event, so the memory
  ends the alert when it was last seen; the flag alone reads the message
  (`alerts_live.running_out`) and waits for the end it gives;
- an alert that stands counts from its first known start. Each update of one that has begun gives
  its own time as the start, so a warning on since the evening would read by the afternoon as one
  that began after 9 AM; the memory's earlier forms of it say when it began. One moved past 9 AM
  before it began no longer counts for that day at all ("An alert moved before it began", below);
- it never comes with `why.alert_out`, which stays a day with no class while an alert is out;
- it is as of the pass: an alert that runs out between two passes is said to be out until the
  next one.

What it can still get wrong, both rare and in none of the passes read so far: an update after 9 AM
that names the same zones takes the place of the earlier form in the memory, so its first start is
lost to this flag, and where another alert of the class ended that day the day reads as over while
this one is in force (the starts the memory keeps beside its events, below, are not read here:
that would move this flag, a change of its own); and an alert that had begun and is then given a
later start, with other zones, is still said to be out for the day it left.

Nothing else reads it: no chance, late start, class, memory, record, push or pass time moves,
and the file differs from one made without it in the flag alone (and in the private schools'
table, where two outlooks part by it). The pass prints `predict: alert over: 659 district-days
and 620 private school days keep the class of an alert that is over`, counted in the file it made;
none, no line.

**The proof (Dec 22, 2026).** The evening and morning passes of those nine nights, made again from
the alert messages with the flag and without it: 18 pairs of files, equal in every chance and
every other field. Of 8,434 district-days and 6,523 private school days whose base names an
alert, 1,812 and 1,480 say it is over. A second reading, from the weather service's own bulletins
with none of the pass's alert code (its own zones, times, heights and halves), agrees on every
one: none is flagged while an alert that gives the class is in force or to come, and none is left
out where there is none. The first try of both took a message that an alert will expire as its end,
so they were wrong together on 95 district-days and 31 private school days, at three passes that ran
3 to 8 minutes before such an end; a review that read each alert's own end found it. It adds about a
tenth of a second to a pass.

**The words** (`copy-chance.ts` `alertSaid`, the app's `ChanceWords.alertSaid`, held to each other
by the golden family `chance-details`): "A winter storm warning was out for Tuesday. It is over
now, but it still sets this chance.", or "... It is over now. The parts below add up to this
chance."; on a day counted from a record, "A winter advisory was out for Tuesday. It is over
now. In Missouri, ...". Where the page's headline names another part, its start row says "This
alert is over now, but the chance still starts at 57%." In the app the alert's row says "Over"
where it said "Active", the words under "Why" say it on every such day, and the Why page has no
card of the alert, which says that one is out. The outlook's own line (off, "The night-before
outlook") says what is out from the product log, which holds a called-off alert as the memory
does: it reads the same feed, and drops the alert only when the product history is read again.
Before the outlook is turned on, its words must be read again for an alert that ran out and for
one that was called off.

**The size.** The flag is 18 bytes a day (`"alert_over":true,`), which the least worst case has no
room for on every district-day ("Size", 16,326,296 bytes against 16,500,000). So it never costs
the file anything: a file over a limit (the budget, or the night charts' own cap) is tried again
with no day saying how cold it feels at 7 AM (`feels_7am`, below), then with no watch named
(`why.watch`, below), then with no late alert named (`why.alert_from`, below), then with no alert
said to be over, before the next step of `serve.Fit` (`cli._sized`, `predictions.without_alert_over`), and the pass warns
`published it with none said to be over`.
Where the flag alone overflows the private schools' table, the table is made again without it: the
districts keep it, no warning is printed, and the pass's line counts no private school day. A day
with the flag left off says "is out", as before.

**Old readers.** A page already open and the app's builds from before this read a file with the
flag as they did before it: they look up the fields they know and pass over the rest, so they go
on saying "is out" until they update. The page and the app refuse a flag that is not a true or
false, or on a day whose base names no alert (the panel then shows the chance with no words). The
pipeline's own reader forbids keys it does not know: a run from before this change that reads a
newer file as its last file takes it as none for that pass, as it did for `alert_out`. The
goldens written with older code are read with both flags, `why.alert_from` and `why.watch` cleared
(`predict/world.py` `before_alert_out`).

### An alert moved before it began (Dec 24, 2026)

A warning for two zones is to start at 3 AM Wednesday. On Tuesday evening the office moves it to
3 PM in one of them. The new message has one zone, the old one had two, so the new one did not
take the old one's place in the memory: each time the memory was read again from the history, the
moved zone counted for Wednesday from the old start, and its schools showed the warning's chance
(57% for the test district, where 1% is right) with no word that the warning starts too late.

Now a zone no longer counts from a start that a newer message moved later before that start came
(`alerts_live.moved_off`). The memory's events, digests and pass times are as they were: the old
message stays in the memory for its other zones, and only what a pass counts is less. Its zones are
taken out only where the alert had not begun. A message sent once an alert is on gives its own
time as the start, and there the old message alone says the alert was on in the morning; an alert
that ran out and is put back in force for the next night keeps the day it ran in. One thing it
gives up: a zone moved from 3 AM to 5 AM, say, loses the day's class once a plain update after 9 AM
takes the place of the message that gave 5 AM, as any alert does that is updated for the same zones.

This is no choice between two readings, so no test was registered for it: the history the chances
are learned from holds the moved start, and an alert moved with all its zones left the day already.
"The alert is over" above is about alerts that end, and stays as it was.

Checked on the week's own alerts, 2,333 messages from Dec 17 to 24, 2026, with a pass every 30
minutes from Dec 18 to 24, once with the memory read again from the history at each pass and once
kept between passes: in 454,560 readings of a zone's day the class changed for one zone on one
day. Eleven zones were moved later this way that week, and it is the one whose new start no longer
counts for the day. The memory's events were the same at all 580 passes.

### An alert that starts too late (`why.alert_from`, Dec 24, 2026)

**What runs.** A winter alert counts for a school day when it starts before 9 AM on it. One that
starts at 10 AM, or in the afternoon, does not: most districts have decided by then. The day
keeps its chance with no alert, and the file says that an alert is out for it all the same
(`why.alert_out`, Dec 14). Before Dec 24 the page could not say which one, or why it does not
count: a low chance stood beside an alert the family had heard of. Now the file names the alert
and the page says it.

**The page's words.** The one line under the chance, on a day the file names an alert for:

| When | The line |
| --- | --- |
| Before the alert's day | A winter advisory starts at 10 AM on Tuesday. Most schools decide before then, so it does not raise this chance. |
| On its day | A winter advisory starts at 10 AM. Most schools decide before then, so it does not raise this chance. |
| On its day, from that hour on | A winter advisory started at 10 AM. Most schools decide before then, so it does not raise this chance. |
| It starts at 4 PM or later | A winter advisory starts at 9 PM on Tuesday. Most schools are out by then, so it does not raise this chance. |
| The forecast's snow or ice raised the day | The same, then: The snow or ice in the forecast does raise it. |
| The day after a day off | School was off the day before (over a weekend or a holiday Monday: on Friday). Then the same. |
| The district or private school said school is on | Riverside said school is on, so the chance is low. |
| The day after a winter closing, by its forecast high | How warm it gets and what that does, as on such a day with no alert out, then the same. |

- **The day and the hour are the school's.** The weekday goes at the school's midnight and
  "starts" turns to "started" at the alert's own minute, with no new file. A reader whose clock
  differs then sees the school's zone ("10 AM CT"), as for every other time there. The line never
  says "today": the school pages write it once and are read later.
- **The panel leaves a day at 7:30 AM** (or at its buses), so on the site "started" does not show;
  the words hold for a reader that keeps the day longer.
- **Which reason.** The second sentence follows the alert's hour on the school's clock: before 4 PM
  schools have decided, from 4 PM on they are out (`SCHOOL_OUT_HOUR`). Most of the week's late
  alerts were of the second kind.
- **The start row** under "Why 1%" is titled "No winter alert before school" in place of "No winter
  alert for this day"; its text and every number are as they were. The day after a day off keeps
  "Right after a day with no school". On a day after a winter closing the row says nothing of alerts
  once the high is read. Where it is not read and the day says Missouri's 32%, the row says of the
  list's days "No winter alert was out before school on those days.", never that they had none.
- **Where it is said**: the panels of a school, a private school and a district, and the reason on
  a school page, and the iPhone app's Why page (`ios/README.md`, "The chance's details and the Why
  page"). The share card, the area panel and the posts do not repeat the headline. The How
  Snowlight guesses page says by when an alert has to start (`tests/predict/test_why_steps.py`
  holds its hour to `weather.window_until`).
- **Beside an outlook** (`PREDICT_OUTLOOK`, off on the site) the line is held back, and the start row
  says "No winter alert for this day". The outlook's own sentence, "Most of {district}'s schools
  have no winter warning, advisory or watch yet.", can then stand on a day with an alert out
  (`why.alert_out`), where it is false. Before the outlook is turned on, that sentence must be made
  true for such a day and the late alert named beside it.
- A field the page cannot read (an alert it does not know, another day, a start before 9 AM) is
  left out and the rest of the chance's reasons stand: the day says what it said before.
- The words are `headline.late` and `build.startLate` in `web/src/copy-chance.ts`. The page's tests
  read this file's own golden day by day through to the words
  (`web/src/data/tests/predictions.contract.test.ts`). The app's are held to the page's code by
  its golden family `late-alert` (`ios/tools/gen-golden.mjs`).
- **A copy of the app made before Dec 25, 2026** differs from the site in two places. Where the
  district or private school said school is on, the site's line always says so; that copy can name
  the alert, the day before or another part. Where a night chart shows and the snow reason has no
  comparison, the site says "The forecast has snow by 1 PM. So the chance goes up."; that copy gives
  no reasons. The app's next release says what the site says (from its rules version 25 on).

**What changed: the file says which alert, and when it starts.** On a day with `why.alert_out`,
`why.alert_from: {alert, at}` (left out where there is none) names the winter alert out that starts
on this very day, at 9 AM or later on the school's own clock and before midnight. `alert` is the
name a base gives its class (`winter_storm_warning`, `ice_storm_warning`, `blizzard_warning`,
`advisory`, `cold`, `lake_snow`); `at` is its start. `serve.alerts_from` works it out from the
alerts the pass counts:

- **Which one, of several.** The strongest class, then the earliest start, by the rule a day's class
  has: the strongest class that, with the stronger ones, reaches half the district's schools, and
  that class's own start by the time half is reached, so `at` is always a time an alert of the class
  named does start in the district. A private school goes by its own alerts. An alert that names
  heights reaches the schools within them.
- **A district split between two alerts** has one why for all its schools. Where fewer than half
  have an alert on before 9 AM and the rest a late one, the panel of each names the late one, also
  at a school whose own alert is on by then. It is rare: 1 of 460 district-days in one of the
  week's passes, 3 of 276 in another.
- **Only one that is out.** Sent, and not over or called off. In its last half hour, once a message
  says it is about to run out, the day says neither this nor `alert_out`. A watch, and a hurricane
  or tropical storm warning, are not winter alerts here, as for `alert_out`.
- **Only on the day it starts.** The file's other day says `alert_out` alone. An alert on before
  9 AM gives the day its class; one from 6 PM on counts for the next school day too.
- **Never with `why.alert_over`** (a day with a class), and always with `why.alert_out`; the schema
  refuses it otherwise, and refuses a start on another day or before 9 AM there.

**When an alert started.** Every update of an alert that is under way gives its own time as the
start (all 859 `CON` and `EXT` messages sent under way from Dec 17 to 24, 2026, did) and takes the
place of the message that gave the true one. Read as it stands, a warning on since the evening and
updated at 10 AM starts at 10 AM: the day has lost its class by then, so the page would have said
so. The memory now keeps, beside its events, when each one starts or started in each of its zones
(`alerts_live.Memory.starts`, in the state's `alert_starts`):

- a message sent before the start gives it, and the newest such message is right (an older one
  the feed still holds is passed over): an alert moved from 10 AM to 2 PM starts at 2 PM, one
  moved to 7 AM counts, and one moved to the next day is named there;
- a message sent once the alert is on never makes the start later; it may make it earlier (an alert
  put in force ahead of time);
- a new alert in force at once, or one that takes in a zone (`EXA`, `EXB`; also one it had left),
  starts there when it is sent, but only where it was not on: such a message may list zones the
  alert has already (one of Dec 22 listed all six of its own), and there it is an update like any
  other;
- the alert is off in a zone once a message calls it off, once its stated end has passed, or once
  the newest message on the zone has left the feed with no newer one in its place (most messages
  that call one off are never in the feed). A message older than the newest one on a zone says
  nothing, be it one that calls the alert off: the feed may hold it a day after the alert is back;
- beside it stands when the first message of that stretch was sent, however often the start was
  moved before it came, so a start the office took back can be told from one that had come ("An
  alert moved before it began", above);
- where no message told the start (the memory began after it, or an update says that an alert goes
  on where it was off), the day names no alert, rather than a wrong hour.

Read beside the alerts' own codes in 2,274 messages, a pass every ten minutes from Dec 17 to 24:
the same start in every zone of every alert whose start a message had told (241,455 readings; in
73,102 of them the newest message alone gives a later hour), and no start in the other 1,786.

A state from before Dec 24 has no `alert_starts`: the kept events tell what they can. Two things
read the starts: `alerts_from`, and the count of an alert moved before it began (above). The
memory's events, their spans, its digest and what makes a pass run are as they were.

**What moves.** The field, and nothing else: no chance, late start, class, record, push or pass
time. (A pass whose only news is an alert's new start now uploads a file, as its words changed.)
The pass prints `predict: late alert: 460 district-days and 229 private school days name an alert
that starts too late to count for them`, counted in the file it made; none, no line.

**Checked on the week's own alerts** (Dec 24, 2026): fifteen passes at set times from Dec 17 to 23,
three of them ten minutes apart, made again from the 2,274 messages by this code and by the code
before it, over the deployed schools, the real zones and heights and the committed model, with no
hourly forecast read (this machine has none of those days).

- The new files with the field taken out (`predictions.without_alert_from`) are the old files byte
  for byte, 15 of 15; the kept state differs in `alert_starts` and the digest of the file; the log
  in the one new line.
- A second reading (the alerts' codes as text, each zone's shape and each school's point, none of
  the pass's alert code) finds the same alert and start on all 4,719 days that name one (3,041 of
  districts, 1,678 of private schools), and none on the other 16,567 days with an alert out. The
  first pass names none: the messages begin only five hours before it, and no start they tell is
  too late for a day of that file.
- The memory, a pass every ten minutes from Dec 17 to 24: the same events, entries and digests in
  all 1,003.
- The page as it was before the field, on seven of the files: the same words from the new file as
  from the old one at every unit.
- The edges (the hours, the zones, the days the clock changes, an alert called off, moved or
  regrouped, a day after a closing, a raise by the forecast, a day posted open, the test version)
  are in `tests/predict/test_alert_from.py`, on made-up alerts.

**The size.** At most 80 bytes a day; in those files at most 34 KB raw and 2 KB gzip. Like the flag
above it never costs the file anything: over a limit, the file is tried again with no day
saying how cold it feels and no watch named (`feels_7am` and `why.watch`, below), then with no late
alert named, and the pass warns `published it with none named`. The day then says only that
an alert is out. The trial's size projection leaves its bytes out, as it does the flag's. Where it
alone overflows the private schools' table (a start can be any minute, so
`serve.possible_outlooks` does not count it), the table is made again without it, then without
`why.alert_over` too; the districts keep both.

**Old readers.** The page and the app look up the fields they know and pass over the rest: one from
before the field says of a file with it what it said before. One that knows it reads a file from
before it as a day with none. So the pipeline, the page and the app may go out in any order, or
together. The pipeline's own reader forbids keys it does not know: a run from before this change
that reads a newer file as its last file takes it as none for that pass, as it did for the two
flags, and drops `alert_starts` from the state (the next pass of this code starts again from what
the kept events tell). The contract file `tests/predict/golden/late_alert_predictions.json` is a SYNTHETIC morning
with two such alerts, for the page's test and the app's (`ios/tools/sync-fixtures.mjs` copies it).

### A watch is out (`why.watch`, Dec 24, 2026)

**What runs.** A watch says that a big storm, or very dangerous cold, can come; a warning says that
it is on its way. On a day with a watch and no alert that counts, the chance is that of a day with
no alert, and it stays so. Before Dec 24 the page then said "No winter warning or advisory is out,
so the chance is low" and no word of the watch the family had heard of. Now the file names it and
the page says it. No chance moves.

**The page's words.** The one line under the chance, on a day the file names a watch for:

| When | The line |
| --- | --- |
| A winter storm watch | A winter storm watch is out for Tuesday. The National Weather Service is watching for a big storm. If the watch turns into a warning, this chance goes up. |
| An extreme cold watch | A cold watch is out for Tuesday. The National Weather Service is watching for very cold air. If the watch turns into a warning, this chance goes up. |
| The forecast's snow or ice raised the day, a storm watch | A winter storm watch is out for Tuesday. The National Weather Service is watching for a big storm. The forecast has snow or ice, so the chance goes up. If the watch turns into a warning, it can go up more. |
| The same, a cold watch | The same for the cold watch, with no last sentence. |
| The day after a day off | What the line said before, then the watch. |
| Missouri's day after a winter closing | What happened and how often, as before, then the watch: "goes up". |
| The same number lent to another state | The same, then a storm watch: "this chance can go up"; a cold watch: no last sentence. |
| The district or private school said that school is on | No word of the watch: no alert moves that day, so the file names none (since Dec 25, 2026). |

- **"Goes up", "can go up" or nothing** is what the served chances say (`steps.ts` `riseOf`).
  Checked on Dec 24 with the committed model on made-up days: every one of the 18,227 districts, each
  kind of warning (winter storm, ice storm, blizzard, cold) against the no-alert day with
  the same forecast, for 14 forecasts (none read; no snow; 0.5 to 20 inches; 0.01 to 0.6 inches of
  ice; bitter cold), on a plain day, after a day off and after a winter closing. A lake effect snow
  warning, on five of the forecasts, raises the districts a winter storm warning does:

  | The day | Districts a storm warning does not raise | Districts a cold warning does not raise | The line |
  | --- | --- | --- | --- |
  | No snow or ice in the forecast, also after a day off | 0 | 0 | goes up |
  | Snow or ice in the forecast raised it | 0 to 11, all in California | 72 at half an inch, 12,331 at 2 inches, 17,661 at 9 (0 to 17,650 for ice) | storm: can go up more; cold: nothing |
  | Missouri's number for the day after a winter closing, lent | 0 to 46 of 17,661 | all 17,661 | storm: can go up; cold: nothing |
  | The same, Missouri's own 566 | 0 | 0 | goes up |

  A cold warning day started near 11% when this was counted, so on a snowy day it often read lower
  than the no-alert day; after a closing it started no lower than the lent 32%, and so no higher. Since
  Dec 29, 2026 it starts at 80% in most states and at 9% where such days are common ("Where an extreme
  cold warning day starts"); the line
  still promises nothing for the cold. The 22,110 private schools
  read higher under every kind of warning, with no forecast read. An advisory is not promised: the
  line speaks of a warning.
- **No "may".** The house's copy lint allows no word for a guess (`web/scripts/check-copy.mjs`), so
  the line says what is so: what the weather service watches for, and what a warning does here.
- **The weekday is the school's**, and the line never says "today": the school pages write it once
  and are read later. It gives no hour ("`at`", below).
- **The start row** under "Why 1%" is titled "No warning or advisory for this day" in place of "No
  winter alert for this day"; its text and every number are as they were. The day after a day off
  keeps "Right after a day with no school", and on a Missouri day after a winter closing the row
  says that the list's days "had no winter warning or advisory", not that they had no alert.
- **Where it is said**: the panels of a school, a private school and a district, and the reason on
  a school page. The share card, the area panel and the posts do not repeat the headline.
- **Beside a late alert** (above) that alert's line stands alone. **Beside an outlook**
  (`PREDICT_OUTLOOK`, off on the site) the line is held back, as the late alert's is.
- The words are `headline.watch` and `build.startWatch` in `web/src/copy-chance.ts`.

**What changed: the file says which watch.** On a school day with no alert class,
`why.watch: {alert, at}` (left out where there is none) names the watch out for the day's own hours,
6 PM the evening before to 9 AM on the school's own clock. `alert` is `winter_storm_watch` (also the
retired blizzard and lake effect snow watches) or `extreme_cold_watch` (also the retired wind chill
watch); `at` is its start. `serve.watches_on` works it out:

- **From the feed of the pass alone** (`alerts_live.heads_ups_out`). No memory and no history are
  read: a watch that has left the feed is gone with the next file. The feed may still hold an older
  message of a watch, so in each zone its newest message there counts, and one that calls it off,
  turns it into a warning or says it ran out ends it there.
- **Over at least half the district's schools**, by the rule a class has, the storm watch before the
  cold one: a storm watch over a fifth and a cold watch over the rest is a cold watch. A private
  school goes by its own zone. A watch that names heights reaches the schools within them. `at` is
  the start of the watch named by which half is reached; one under way gives the time of its last
  update, as every alert's messages do, so the page says no hour.
- **Only what a watch is.** A cold weather advisory is no watch, and a hurricane or tropical storm
  watch is not a winter one: the day says nothing of them, as before.
- **Never on a day its district or private school said is on** (since Dec 25, 2026). The word holds
  the chance at 1% whatever alert comes, and the page says of a watch that a warning would raise it.
  Most such days are at 1% before the word, so the file has no `said_open` line there for the page to
  see. The frozen record keeps the watch (`wa`), as it reads the feed. In the test below such a day
  is no row; it kept its chance under both of the test's numbers.
- **Never on a day with a class.** Once the watch is a warning that counts, the day names that and
  no watch. A watch may stand beside `why.alert_out` and `why.alert_from`. The schema refuses it on
  a base that names an alert or a weather, and refuses a start at 9 AM or later on the day.

**What moves.** The field, and nothing else: no chance, late start, class, record, memory, push or
pass time. A new watch wakes no pass, as `alerts_digest` holds only the alerts that make a class: it
shows with the next pass, half an hour later at most. The pass prints `predict: watch: N
district-days and N private school days name a watch and have no alert that counts for them`,
counted in the file it made; none, no line.

**The size.** At most 67 bytes a day. Like the two fields above it never costs the file anything:
over a limit the file is tried again with no watch named, right after how cold it feels, then with no late alert
named and then with no alert said to be over, and the pass warns `published it with no watch named`.
The day then says what a day with no watch says. The trial's size projection leaves its bytes out.
Where it overflows the private schools' table (a start can be any minute), the table is made again
without it, before the other two give way; the districts keep it.

**Old readers.** As for `why.alert_from`: the page and the app pass over a field they do not know,
and the page reads a file from before it as a day with no watch, so they may go out in any order.
The page as it was before the field says the same words from the contract file below with it and
without it, at every unit of that file. The pipeline's own reader forbids keys it does not know: a
run from before this change that reads a newer file as its last file takes it as none for that pass.
A field the page cannot read (another alert, a start at 9 AM or later) is left out and the rest of
the reasons stand. The iPhone app does not say it yet.

**Tests.** `tests/predict/test_watch.py`, on made-up watches: files made with and without the field
are the same byte for byte once it is taken out, and so are the memory and the digest that wakes a
pass; the hours, the zones, a watch over less than half the schools, one after 9 AM, one that was
turned into a warning, two watches, a private school, the size steps and the table. The contract
file `tests/predict/golden/watch_predictions.json` is a SYNTHETIC morning with a storm watch, a cold
watch and a late alert beside one, read through to the page's words by
`web/src/data/tests/predictions.contract.test.ts`.

**A higher start on such days: the test, written before any number (Dec 24, 2026).** The page may
name the watch out for a day, but the day keeps the chance of a day with no alert. A watch often
turns into an advisory or a warning, so its days may close more than that says. This is how it will
be asked. Nothing was worked out for it yet: no share, no raised chance, no score, and no outcome
was read.

1. **The days.** A school day, from Jan 4, 2027 on, on which a district's day has `why.watch` in the
   file that stood at the issue: the newest one of the public file history made by 7 AM, or by 4 PM,
   on the day before, on the district's own clock. The field is the whole record of it: a day whose
   file does not name a watch (none was out, it had a class, or the file had no room) is no row,
   whatever the alerts say later.
2. **What is tried.** The day would start from the larger of two numbers: the chance as served, and
   the sum, over the classes an advisory or a warning makes, of *the share of past watch days that
   woke to that class* times *our level for it*. So it is never under what is served. Our level is
   the chance the same code gives the same district and day with that class in place of none and all
   else as it was. A day the district has posted as open keeps its chance.
3. **The shares** come from past alerts only, never from a closing. Of the district school days of
   the winters through 2025-26 with this kind of watch out and no class, by what was issued at the
   same moment (7 AM or 4 PM the day before), the share whose class at 5 AM on the day, what the
   district woke up to ("The 05:00 record", below), is each one. One share for the whole country by
   kind of watch, issue and class. They are worked out once and written here before any outcome of
   these days is read.
4. **The rows that decide.** The fair choice's (docs/competitor.md, "The fair board"), with its own
   truth: closed, or not (a delay is not). One row a district and issue, each of weight 1, both
   kinds of watch together. Private schools have no rows, so the answer says nothing of them.
5. **The floors.** 100 district-days, on 5 storms, with 3 or more closed ones among them. A
   district-day counts once, whichever issues it has. A storm is a climate region's days with such
   a row at most one calendar day apart, as on the fair board.
6. **It passes** if both hold: the 90% range of the Brier change (raised less served), over 2,000
   draws of whole storms, is wholly below 0; and the mean raised chance is at most 10 points over
   the share that closed.
7. **One look**: on the first Monday when the floors are met, over whole weeks through the Sunday
   before it, or on Apr 1, 2027 if that comes first. Before it only the counts of point 5 are read.
   With a floor not met on Apr 1 it has not passed, and no score is worked out.
8. **To be read only, deciding nothing**: the same by kind of watch, by issue, and without the days
   the forecast's snow or ice had raised already.

Until it passes, a watch moves no chance.

**Added Dec 24, 2026: seen before the rule.** The rule above says that nothing was worked out for
it. One count had been: at 10 AM on Dec 17, 40 districts had a watch and no alert for Dec 18, and by
1 PM all 40 had an alert for it (23 an advisory, 17 a warning). It is a count of alerts alone, from
a day before the test's first one, and no closing of theirs was read for it.

### How cold it feels at 7 AM (`feels_7am`, Dec 25, 2026)

**What it is.** It is for the iPhone app, whose own part comes with the app (`ios/` has none of it yet).
The app's page of a closed school says the weather of its day. Snow and ice it reads
from the chance's own lines. How cold it is stood nowhere it could read, unless the cold itself had
moved the chance: a day of extreme cold takes no forecast term, so a school closed for the cold
showed no temperature at all. A day in the file may now say `feels_7am`: how cold the weather
service's forecast says it feels at 7 AM that day, in whole degrees F. It is the pass's own read
(`DistrictForecast.feels`: NDFD apparent temperature at 7 AM on the district's clock, the coldest
that at least half its deciding schools reach), the number that the cold term and the start of an
extreme cold warning day ("Where an extreme cold warning day starts") read and the frozen record keeps.
It is a forecast, never a measurement.

**Which days say it** (`predict/feels.py`):

- a **district's** day on which `live/closings.json` shows at least one school of the district as
  closed, matched by the closing's own date. A district with only delayed, remote or early
  schools says nothing. The number is the district's, so where one school is closed and another
  delayed, the app shows it on both pages: it is true of both;
- only where every deciding school was read and each is within 3 degrees of the number
  (`feels.APART`), since each school's page says it. That holds for 94 in 100 district-days. A
  charter or virtual school does not decide where the district has other schools, so it is not
  among those read: a charter far from them may feel another cold than its page says. The day's
  snow and ice have the same limit;
- never a private school with no district (nothing is read at its point, and the schema refuses it on
  their shared outlooks), never a day off, never a day past.

A pass reads the closings once, just before it makes the file. A district that closes after that says
it from the next pass on, up to about 40 minutes later. Until then, and wherever it is missing, the
page shows the snow, the ice or nothing, as before. With `PREDICT_OUTLOOK` on no pass reads this
forecast, so no day says it.

**Why not every district.** Measured on a school-day file made from the real forecasts of Dec 22 and
23, 2026 (8,531,797 bytes, 621,191 gzip), the closed districts made up:

| Who says it | Raw | Gzip |
|---|---|---|
| every district with the read, both days | +6.0% | +7.3% |
| 200 closed districts | +0.03% | +0.1% to 0.4% |
| 1,500 closed districts | +0.3% | +0.4% to 1.0% |
| 4,000 closed districts | +0.7% | +0.8% to 1.8% |

**It moves nothing else.** It is put on a file already made, so no chance, reason, previous chance or
night can read it, and:

- **the size:** a file over a limit is tried again without it before anything else is left out
  (`cli._sized`, `predictions.without_feels`), and the pass warns `published it with none said`;
- **the uploads:** it is not in the file's digest (`publish.content_digest`). A closing is no reason
  of its own to upload a file, so the times "Up from" names stay as they were. The number goes up
  with the next file: the next grid pass, or the one after it where a file went up less than
  `heartbeat_skip_minutes` (4) before;
- **the trial:** its bytes, raw and gzip, are taken off the size the trial's projection reads;
- **a failure:** closings that cannot be read, or any error in this step, cost the number and one
  warning, never the pass.

`tests/predict/test_feels.py` holds each of these. A night and a morning of passes, with the trial
serving A and serving C, are made with it on and off: with the key taken out every file is byte for
byte the other's, and so are the frozen records and the state. No page of the site, no card and no
notice reads it.

**Old readers.** The site and the app pass over keys they do not know. The pipeline's own reader
forbids them: a run from before this change that reads a newer file as its last file takes it as none
for that pass, as it did for `alert_out`.

**To take it back,** set `serve.feels_7am: false` in `config/predict.yaml`: from the next run on no
day says it, and the file is byte for byte the one from before. A run keeps the config it started
with, so the change comes with the next predict run. Take the code out only after a file without the
key is up, or one pass loses its last file, and with it that pass's "Up from".

## The storm drill (predict-next STORM-DRILL)

Before a big storm we play one through the real system, hour by hour, and read the number a
family would have seen at each moment that matters. `snowlight predict drill` does that, on any
commit, in seconds. It serves nothing: it publishes to a host that is a dictionary in its own
memory, opens no network connection, reads no secret, and writes only inside its own temporary
folder (and the `--json` file). Nothing in the live chance job runs it.

**What it runs.** Nine stories of one scripted storm, Tuesday Jan 12 2027 (Monday and Wednesday
around it are school days too), each in its own made-up zone and state, so a fix moves its own
rows and a cell of another story that moves is a change to explain:

| Story | Risk row | State | Districts | The products | The forecast at each school |
|---|---|---|---|---|---|
| `watch` | B1, C3 | NY | 6 | winter storm watch at 4 AM Mon, upgraded to a warning at 5 PM | 3 in (picks 1, 3, 5) or 20 in (2, 4, 6) |
| `cancel` | B3 | MA | 4 | warning at 3 PM Mon, cancelled at 4:30 AM Tue | 8 in |
| `late` | B4 | WA | 4 | warning at 3 PM Mon for 10 AM Tue on | 6 in |
| `daytwo` | B2 | MO | 4 | warning to 5 PM Tue; every school posts closed for the storm at 7:45 AM Tue | 10 in |
| `coldadv` | B5 | MN | 4 | cold weather advisory 3 AM to 10 AM Tue | none |
| `half` | B6 | OH | 4 x 5 schools | warning over 2 of each district's 5 schools | 8 in |
| `blizzard` | C1 | ND | 4 | blizzard warning | 6 in |
| `extcold` | C2 | MT | 4 | extreme cold warning | none, feels -35 F at 7 AM |
| `overnight` | C4 | PA | 4 | freezing rain advisory first issued at 3 AM Tue | none; from the 1 AM run on, 0.15 in of ice |

The districts are real ones of the committed model (their LEAID, county, time zone, record and
exposure: everything a chance is made of), picked by rule: those of the state in its most common
time zone, from the least to the most exposed to winter storm warnings. Their schools sit on
made-up points inside made-up zones, 69 miles apart, so no district has a neighbor. The pass is
the real one (`cli.Pass` and `cli.loop`, publishing on), on a faked clock from 3 AM Eastern
Monday to 6 PM Pacific Tuesday: 96 passes on :07 and :37 and within 10 minutes of each change in
the feed, as live. Only the callables the pass already takes are the drill's: the alerts (the
service's `/alerts/active` body, parsed by the real reader), the history, the directory, the
host, the clock, the forecast and the night. The host gives back at once what was last written,
so every read-back of a pass (the publish, the switch, the stamp) confirms at its first read. The
pass's wait before a second read is the real `time.sleep`, which the drill leaves as it is (it is
served code): a host that did not confirm at once would make the story wait for real, and the
drill's tests fail on any such sleep.

**The seams.** The forecast goes through the real settled reader
(`outlook_live.settled_reader`, which reads each school day of the pass: the newest run until its
9 PM the evening before, the 9 PM one from then on), the
real per-district arithmetic (`forecast_live.forecasts`) and the real run assembly
(`ndfd.assemble_runs`, over scripted listings whose files go up 50 minutes after their stamp);
only the run's values at each school are scripted. The night chart goes through the real night
reader over a scripted blend. So a piece that changes any of these changes code the drill runs,
and its effect shows in the table. **The one copy.** `drill.drill_read` copies the body of
`outlook_live.forecast_reader` with its two network parts scripted, and `drill.adjust_reader`
composes it as `cli._adjust_reader` does. The drill's tests compare both with the live code and
fail until a change there is followed in the drill, in the same commit.

**How to read a cell.** For each district, on its own clock: 4 PM, 8 PM and 9:30 PM Monday and 5
AM and 6:30 AM Tuesday (each the chance for Tuesday), and 4 PM Tuesday (the chance for
Wednesday). A cell is what the panel would show from the last file the host held at that moment,
by the panel's own rules: the file at most 90 minutes old and at most 15 minutes ahead; the day
the panel heads, the first of the district's today and the file's next day that is not decided
and not under way (from 7:30 AM, or once its buses ran where the file says when); the percent
rounded as the panel rounds it (a half up); then `^41` (up from 41%), `v41` (down from) or `=41`
(same as) when the panel would show its move line, then the base's letter (`C` class, `P`
pooled, `A` alert, `D` day after, `S` similar days, `O` a storm over the days off, `E` an extreme
cold warning day's own start, `F` a very cold morning's with no such warning), `b` when the base is borrowed, `f` when a forecast line shows and `a`
when the district closed for weather the
day before (the drill's own reading of the day timeline the host held). `--` is no number (no
file yet, or one over 90 minutes old, as the panel shows nothing then); `n/a` is a day not in the file; `off` is a moment
at which the panel heads another day (today no file says when buses run, so no cell is `off`).
The drill's tests read each of these rules' numbers in the web source (`school-day.ts`,
`chance.ts`, `forecast-detail.ts`, `copy-chance.ts`) and fail when one changes there. The
calm-day number is 1% with no alert's weather.

**How to read a verdict.** One line a risk row, `shows` while the row is still true of the head
and `gone` once a fix took it away, each with its numbers. Each names the mechanism its fix
changes, never a threshold on a percent, so a change of a level does not flip a verdict its fix
did not:

| Row | Shows when |
|---|---|
| B1 | `watch` at 4 PM Mon: every cell the calm-day number |
| C3 | `watch` at 8 PM Mon: no forecast line, each chance its base's points; at 9:30 PM a forecast line everywhere |
| B3 | `cancel` at 5 AM Tue: every cell with no warning (calm, or with snow follow on raised from 1% by its forecast line) |
| B4 | `late` at 6:30 AM Tue: every cell with no warning (calm, or with snow follow on raised from 1% by its forecast line) |
| B2 | `daytwo` at 4 PM Tue (for Wed): every cell after a weather closing under the warning and at the chance of its forecast high (the story is in Missouri and every high in it is 34 F: 40%, never the calm 1%; with that switch off, Missouri's record, 32%), or with snow follow on raised from it by its forecast line; no other district after one at any moment |
| B5 | `coldadv` at 9:30 PM Mon and 5 AM Tue: every cell calm |
| B6 | `half` at 9:30 PM Mon: every cell with no warning (no alert's weather, no class base): calm, or with snow follow on raised from 1% by its forecast line, with at least one school of each district in the warned zone and fewer than the share that makes a class cover it (the line counts them: 2 of 5 each, under the 50%) |
| C1 | `blizzard` at 9:30 PM Mon: no forecast line, each chance the district's plain winter storm warning level |
| C2 | `extcold` at 9:30 PM Mon: the base of an extreme cold warning day, no forecast line, each chance where the district's first such day starts at -35 F |
| C4 | `overnight` at 5 AM Tue: a forecast line, each chance under its base's points |

**Since Dec 21, 2026 B1 and C3 are gone**, and the pinned rows say so: every day follows the
forecast from its first file ("The forecast from the day's first pass", above), so the `watch`
districts read 8% to 11% (3 in) and 29% to 45% (20 in) at 4 PM Monday, each with its forecast
line, and at 8 PM, under the warning, exactly what they read at 9:30 PM (29% to 39%, and 87% to
91%). B2 still shows: Wednesday starts at 40%, a high of 34 F in Missouri (32% before Dec 25), and its 10
inches raise it to 44% to 47%.
Every other row shows as before.

**The drill does not show what other states say right after a closing** ("The day after a winter
closing, by the forecast high" and "... in every state"): no district of the story outside Missouri
closes, so their level and `model.day_after_lent` move nothing in it and a green drill says nothing of
them. `test_after_high.py`, `test_serve.py` and `test_alert_record.py` hold them. Nor does it read a
grid: its highs are scripted (`drill.drill_highs`), and `test_forecast_high.py` holds the reader.

**Since Dec 22, 2026 the story starts from the levels of that day** ("The levels of Dec 22",
above). No verdict changed, and no day with no alert did. The `watch` districts under the warning
read 40% to 51% (3 in) and 90% to 95% (20 in), `cancel` 52% to 78% before its warning goes (then 17%
to 32%, as before), `blizzard` 47% to 54%, `extcold` 6% to 11%, and `overnight` 9% to 11% from its
advisory. The story's 38 districts are picked for their storms, about 1.5 times the nation's
advisory days a winter and twice its warning days, so the plausibility check's three national
clauses are held at 1.5 times their limits there (`drill.story_anchor`); each district's own limit
of 6 stays. Judged as the nation they would fail, and every pass would leave Missouri's record out,
which no live pass does.

**Since Dec 29, 2026 `extcold` reads 9%, 80%, 80% and 79%** ("Where an extreme cold warning day
starts"): the first of the four districts gets
many such days a winter, the others few, and the last is held at 6 closings a winter. That limit also
takes a point off the start of one `watch` district, whose cold days now count for more. Nothing else in
the story moved (`test_the_cold_start_changes_only_extreme_cold_days_and_a_start_held_at_the_limit`).

On the commit it landed on, every row shows, and the run line reads `drill: 96 passes (0
dark), 96 uploads, the largest file 18,149 bytes`. The table then, for Tuesday (the last column
for Wednesday):

| Story | 4 PM Mon | 8 PM | 9:30 PM | 5 AM Tue | 6:30 AM | 4 PM Tue (for Wed) |
|---|---|---|---|---|---|---|
| `watch` | 1% all six | 29-49%, up from 1% | 3 in: 29-39%; 20 in: 87-91% | as 9:30 PM | as 9:30 PM | 1% |
| `cancel` | 37-45%, up from 1% | 37-45% | 38-65% | 1%, down from 38-65% | 1%, down from 38-65% | 1% |
| `late` | 1% | 1% | 1% | 1% | 1% | 31-55% |
| `daytwo` | 44-52%, up from 1% | 44-52% | 87-94% | 87-94% | 87-94% | 1%, borrowed, after the closing |
| `coldadv` | 1% | 1% | 1% | 1% | 1% | 1% |
| `half` | 1% | 1% | 1% | 1% | 1% | 1% |
| `blizzard` | 35-42%, up from 1% | 35-42% | 35-42%, no forecast line | 35-42% | 35-42% | 1% |
| `extcold` | 6-12%, up from 1% | 6-12% | 6-12% | 6-12% | 6-12% | 1% |
| `overnight` | 1% | 1% | 1% | 3-4%, with a forecast line | 3-4% | 1% |

**How a later piece uses it.** Each serving piece that changes a number runs, on its base commit,
`uv run snowlight predict drill --json before.json`, and on its branch `uv run snowlight predict
drill --json after.json --against before.json`, which prints every cell and verdict that moved
(`LEAID story moment: before -> after`) and how many. The landing notes carry both tables and the
list. A cell that moves outside the piece's own rows is explained there or is a blocking finding.
The piece flips its own row in `test_drill.py`'s pinned rows in the same commit. A piece that
adds bytes to the file also runs `--size --full` before and after.

**A storm over the days off** (`--day DATE`, alone). A second, shorter story through the same loop: an
advisory or a storm warning over the days off just before DATE, over by the evening before it, for two
Missouri zones and a Kansas one, served with `model.days_off` off and then on. It prints the
chance for DATE at 8 PM the evening before, 5 AM and 6:30 AM. DATE has to be a school day with a day off
just before it.

**A very cold morning** (`--cold`, alone). Cold and no storm: Tuesday is forecast to feel like -14 F, with
no cold warning, and at 9 PM on Monday a cold weather advisory comes out for four districts each of
Pennsylvania, Ohio and North Dakota, and for none of four in Virginia. The same loop with `cold_morning`
off and then on ("A very cold morning with no warning"). On Dec 30, 2026, at 8 PM, 9:30 PM and 6:30 AM: 1%
everywhere with the switch off; with it on, 10%, 56%, 56% in Pennsylvania, 10%, 10%, 10% in Virginia, 8% to
11% and then 41% to 61% in Ohio, and 1% in North Dakota whatever is out. The nine stories say nothing of the
rule but at the `extcold` districts, as cold on Monday and Wednesday with no warning, and on Tuesday until theirs is out.

**The storm-size night** (`--size`). Every district of the committed model and every private
school it holds, on a 6-mile lattice of made-up points; a winter weather advisory over a share of
the districts since Sunday, upgraded to a winter storm warning at 8 PM Eastern Monday; the
forecast through the same real readers, the blend's night snow over the storm only; nine passes
from 7:37 PM Eastern Monday to 6:30 AM Pacific Tuesday, so every zone's four freezes are taken.
Each pass prints its compute seconds (the serving part only: the live job also reads the
network, uploads and runs the outlook's shadow record, which the drill does not), its file's
sizes against the budget (16,500,000 raw, 1,500,000 gzip, and 16,446,182 raw for a file with
nights; a margin under 3% is said "at the edge"), what it holds, the ladder's own warning when
it took a step, and whether the file is whole: a forecast line, the private schools and their
previous chances, a night on the storm (on every storm district through the evening), the
districts' previous chances through the evening, and a record day wherever an own base shows.
Then the frozen day's size and what storing it costs.

The size night runs with the trial dry (stage 2): every byte is the same as with no trial, and
the dry build checks the C file it would serve against the same budget after publishing; on
the 37% night the C file came to 11.6 to 13.6 MB raw (0.84 to 0.93 MB gzip), within budget
("The trial on the passes").

Two forecast mixes, the two bounds, so a size claim says which storm it is about: **worst**,
every storm school with snow, 0.05 in of ice and a 12 F morning (a snow, an ice and a cold line
on nearly every adjusted district-day), the upper bound; and **typical**, snow only, the lower
bound. A real January storm lies between: of the forecast climate's warning district-days of
2018-19 to 2025-26, 76.6% carry a snow code, 8.7% an ice code and 6.4% a cold code.

Measured on Nov 13 2026 at `210561b` by `--size --full` on a builder's 4-CPU machine (44 minutes,
peak memory 1,700 MB); CPU seconds of the serving part of each pass. A file with nights must stay
under 16,446,182 bytes raw.

| Share, mix | Largest file (raw / gzip, when) | What the ladder left out, and when | CPU a pass |
|---|---|---|---|
| none (calibration) | 8,486,502 / 699,026, its one pass | nothing; the live file of Nov 10 was 8,306,870 / 611,554, so the lattice is 2.2% larger raw | 24.0 s |
| 37%, worst | 13,462,785 / 903,008, 9:30 PM Pacific | nothing, at all nine passes (3,037,215 under the budget) | 22.8 to 33.8 s |
| 37%, typical | 11,631,835 / 859,134, 9:30 PM Pacific | nothing | 20.8 to 31.7 s |
| 70%, worst | 16,433,827 / 1,033,871, 9:30 PM Eastern, 12,355 under the night limit: at the edge | from 9:07 PM Mountain the night chart and every "Up from" (`published it with no record days or previous chances`; at 9:30 PM Pacific `... or night charts`, with no "Up from" left to carry); none in the morning either, the private schools' too; forecast lines kept | 29.4 to 37.6 s with no step; 84.5 and 131.7 s stepped down |
| 70%, typical | 14,373,585 / 992,301, 9:30 PM Pacific | nothing | 27.5 to 35.8 s |
| 100%, worst | 15,583,449 / 954,802, the advisory; the largest published with no step, 16,211,006 / 1,039,470 at 5:07 AM Eastern, has no private previous chance, 235,176 under the night limit: at the edge | from the upgrade the night chart and every "Up from"; from 9:30 PM Eastern to 9:30 PM Pacific every forecast line too (`published it with no record days, previous chances or reasons`): every district at its plain class level, 9,707,884 bytes; in the morning the lines return, 18,175 of them each with a move line from that bare level, the private schools' none, and from 6:07 AM Mountain the night chart goes again | 32.8 to 45.6 s with no step; 82.2 to 169.9 s stepped down |
| 100%, typical | 16,299,635 / 1,082,114, 9:30 PM Eastern, 146,547 under the night limit: at the edge | the night chart at 9:07 PM Mountain and 9:30 PM Pacific (`published it with no record days or night charts`); every "Up from" and forecast line kept all night | 33.9 to 41.9 s with no step; 91.4 and 96.5 s stepped down |

So, today: with snow lines only nothing is lost at 37% or 70%, and over every district only the
night chart; the "Up from" lines go only in the worst case from 70%, and every forecast line only
in the worst case at 100%. Once a pass leaves the previous chances out, the next passes have none
to carry, so they stay gone through the morning. A pass that steps down builds the whole file at
each step before it measures it, so it costs two to five times the CPU of one that does not. No
gzip size comes within 27% of its limit. No world holds an own base or a record day today.

The frozen day, as the real pass wrote it (nine passes that take every zone's four freezes of
Tuesday, each at most 60 minutes late; 72,928 lines), at the store's xz preset 9: 37% 17.9 MB raw
and 220,844 bytes (worst), 17.1 MB and 196,640 (typical); 70% 27.2 MB and 330,972 (worst), 25.6
MB and 289,000 (typical); 100% 29.3 MB and 456,952 (worst, whose evening freezes hold no lines),
33.4 MB and 369,428 in 4.7 s, 492,584 stored, 7 D1 rows a database (typical). The drill's
forecasts repeat every 13 schools, so its rows compress better than a real night's: a check on
this world alone passes a day that is over its budget. The bound is the real-sized day below.

**The real-sized frozen day** (`--frozen-day`). `frozen_day_world` in `drill.py` builds the
non-repeating every-district day of "The frozen record"'s Budgets: every district of the
committed model (its private schools cleared) on a made-up point, its class drawn by `--mix`
(`quiet`, `37`, `70` or `all`, the default: the shares of advisory, warning and cold of the
four Budgets rows), every storm district a forecast of its own (snow gamma(1.5, 2.0) in
tenths, its three shares, ice, feel, commute and bus-hour snow; `default_rng(7)` draws the
points, the classes and the forecasts in that order), two files made at 00:30Z and 06:30Z (the
later read from 05:00Z), and the real recorder at 30-minute passes from 23:07Z to 17:37Z taking
every zone's four freezes, with the live switch's shadows and heads at the committed defaults.
`--runs 2` and `3` make the morning freezes read newer runs (half the storm districts' snow
moved, `default_rng(23)`). It prints the day's sha256 and, for each frozen kind, raw, xz at
preset 9, the margin to that kind's budget ("at the edge" under 5% left), stored (the parts'
base64) and D1 rows, and exits 4 when any kind's xz is over its budget, 0 when every kind
fits, 1 on an error; with `--size` too it runs after the story and the night, and a call that
fails both prints both and exits 4. At `c8b85976` the default day is the Budgets' last row
byte for byte (sha256 `11bcb00d0ac7e0ab9ba8484bced3ef2bad8db625a9e60a941d25e2572e78b472`:
1,086,888 xz, 1,449,228 stored, 18 D1 rows), built in 35 s and judged in 57 s on a builder's
machine. Since Dec 30, 2026 every district of it has a very cold morning too (`cold_mornings_worst`,
`default_rng(31)`), drawn apart for each run. The fake snow-seen read of predict-next FORECAST-ERROR P3 draws each district's pair
at each morning freeze, by `default_rng(11)` indexes, from the committed table
`data/predict/drill-snow-seen.json.gz`: 16,726 joint pairs of the snow seen overnight (the 50%
value and the 90th percentile, in hundredths of an inch, from NOHRSC's public snowfall analysis
on three class nights; 14 null), shuffled with seed 19, numbers only, no id, date or place
(46,646 B; its sha256 is held in `test_drill.py`). No frozen kind holds those pairs until P3.
A piece that adds frozen bytes runs `--frozen-day` at its base and head and reports each
kind's growth; one that makes a freeze record a newer forecast run also runs `--runs 3`.

**The CI job.** `storm-drill` in `ci.yml` runs `uv run snowlight predict drill --size --json
drill.json` on every push and pull request (20-minute limit, no secret, its output in the job's
summary): the story, and the 37% worst-case world, the docs' "Storm, 37% of districts in a
class" at its heaviest. It is red only when the command fails: exit 3 when a pass of that world
went dark or its file is not whole, so a later piece whose lines or bytes would cost such a storm
its chart, its "Up from" lines or its forecast lines fails there. The story's verdicts never
fail it. The 70% and 100% worlds and the typical mix run by hand with `--size --full` (about an
hour on a builder's machine), never in CI: what may be dropped there is a serving decision. Its
next step runs `uv run snowlight predict drill --frozen-day --json frozen-day.json`, also when
the size night failed, so one push shows both: red when a frozen kind's day is over its budget
(exit 4). Both outputs go to the job's summary.

## Retraining

After a new season of archived lists (or a directory change that adds districts):
`predict labels`, `predict backtest` (check the gates in its report), `predict train`,
commit `data/predict/model.json.gz` with the report's numbers in the message.

## The model learns on its own

Every predict workflow run starts with `predict learn` (`pipeline/snowlight/predict/learn.py`,
`live_labels.py`). It needs no API key and no server beyond the live host and the Actions
cache. The owner's Cloudflare Worker needs no change: it dispatches the same workflow.

What it reads is kept long enough: the live state's morning record and the passes' weather-class
snapshots keep 45 days, and `learn.morning_reads_days` is 44, so a day it can still label always
has its record, the record of the day before and its snapshot. Every finished day of both is also
kept for good in the evidence databases (docs/live.md, "The evidence"; `predict evidence` keeps
the snapshots, the district tables and the labels). Neither leaves its state before a database
holds it: after each push, `predict evidence` notes in the pass state (`evidence`) which
snapshots and district tables the databases hold, byte for byte, and a pass lets a snapshot
older than 45 days go only once a database holds it and the table it indexes. The pass state
also keeps the district table of every directory content its snapshots index (`tables`) until a
database holds it, so a content that is no longer deployed still has its table kept. A database
that does not answer changes nothing known of it. `predict evidence --check` (no network) fails
when a finished snapshot or its table has waited 2 days for a copy in both databases, and the
workflow then opens one issue, "The live evidence is not kept"; nothing is lost while it is open,
because the state keeps every such snapshot.

Every run's learning step also prints `predict learn: live_score sha256 <hex>`: the sha256 of
the pre-registered live scoring rules (the `live_score:` block of `config/predict.yaml`, the
`labels:` and `weather:` blocks and `learn.snapshot_slack_minutes`; `config.LIVE_SCORE_SHA256`,
held by a test), so the public run logs date the registration. A change to any of them is a
reviewed commit that changes the sha256 and applies only to rows that arrive after it.

`labels.reason_rule: 2` (Nov 3, 2026) is registered this way: flooding, severe storms and a
hurricane count as a weather closing only on a `tropical` day, and Election Day, Veterans Day,
Columbus Day and Good Friday are break days ("The model as fit"). It decides by reason codes
and dates only, never by outcomes, and applies to every day a label run reads: the archive and
the live record `predict learn` labels. Landed with it, the merge keeps a reason one list
names beside one that names none, and the reader reads a few more causes (docs/live.md, "The
reader").
Run over the archive against the code before it, with the same inputs, all of it changed 0 of
the 5,134 labels (advisory 0 of 667 known, none 0 of 618, blizzard 0 of 211, snow warning 0
of 860, cold 0 of 32) and moved no no-school or delayed share; 4 snow-warning school-days
gained a named winter storm reason. The committed model is not refit for it: the next refit
(a swap here, or a retrain) takes the labels as they are.

1. **Labels.** A school day is labeled once it is over everywhere, its timeline on the live
   host (`live/days/<day>.json`) is final (or the host's day index, written after the day,
   does not list it), and the live state's morning record of that day reads and runs past
   every read window. Every live pass adds itself to that record
   (`pipeline/snowlight/live/morning.py`, `morning/<day>.json` in the live state): whether
   the map showed it, the whole reads it made (rows, rows placed, rows read as no status),
   the states it withheld whole, and the districts its rows named with the status kinds
   named. Counts, ids and codes only. A district gets a label only when a list that carries
   it had a whole read between 06:30 and 09:30 local, in a pass the map showed, with the
   district's state not withheld, and the record of that day holds a pass in the last half
   hour of the window (a record that stops partway through reads nothing).
   A list carries a district when it lit a school of it on 2 or more live days, from the
   first of them. The archive's read gates then apply: an unreadable or barely placed read,
   a list with too few reads, a storm-day list under half its usual rows, an empty list
   while a market peer holds 5 rows or more, and on a storm day an empty list no other list
   of the market backs up (one whose silence says nothing backs up none), are not reads.
   A district a list named that morning is never open: whatever the live guards kept off the map (a conflict, a weak reading, a tripped
   breaker, a refused publish) shows up this way. It is delayed only when every status a
   list named it with is one the map showed on one of its schools: a district the map lit
   delayed is delayed, and one a list also named closed, remote, dismissed early, or with
   words the reader was unsure of, that the map never showed, is unknown.
   The archive's rules then decide what it did: half its schools lit closed or remote is no
   school, half lit delayed is a delay, at most 10% lit is open. Everything else is unknown:
   an unread or partly read district, a district whose status was taken back (dark at the day's
   end with none showing at 09:30: "A line that went dark after the day was called"), a break day, a
   day the emergency stop held the map dark, a dark district on a storm day when half its
   market closed, and a district whose weather class the passes did not record by 21:00 the
   evening before (the training snapshot; the passes keep it in their state). The labels go
   to `predictions/learn.json` on the live host: LEAIDs, days and outcomes, no text. A
   labeled day is labeled again only once for each new rule of what a school did
   (`day_status.READING`, 2 since Dec 22, 2026; "The labeled days read again" below), so a rerun
   changes nothing. A day that is not ready
   waits and is tried again on the next run, and so does the school day after it, since
   which districts follow a closing is told from the day before.
2. **Hold out.** The newest live days holding at least 100 storm district-days, on at least
   3 storm days and in at least 2 states (and at most half the live days), are held out.
   The refit counts only the days before them.
3. **Re-anchor.** A storm situation (a weather class above none) with at least 200 live-read
   district-days nationally, and at least 30 held out to check it on, is counted over the
   live days: they are complete daily reads, unlike the storm-picked archive, so they give
   its level. The archive gives only how much more or less readily each place closes than
   the places around it. Its "How we got N%" sentence then says "days we read live". Every
   other situation, the clear-day ones included, keeps the archive's rates and says "recorded
   days". While no storm situation qualifies, nothing changes.
4. **Check.** The refit and the model served now are scored on the held-out district-days,
   as published. The refit is swapped in only when its storm Brier is no worse pooled and in
   every situation either model re-anchors, for the chance of no school and for the chance
   of a delay (re-anchoring sets both levels), it has no more reliability bins (of 20
   held-out storm rows or more) out of bound, and its ECE is at most 0.01 higher. A score
   that is not a number counts as worse. A misread that runs through every live day, the
   held-out ones too, is beyond any held-out check: the drop below is for that.
5. **Swap or keep.** A swap publishes `predictions/learned.json` (counts by LEAID, the days
   counted, the check it passed). The next serving pass uses it with the committed model it
   was made over. A refit that is worse is kept out: the step exits 4, says why in its log
   line, and the workflow opens one issue, "The snow-day model kept its last version",
   unless one is already open. The same issue opens when the step fails, except in the one
   case below where the new version was written and not confirmed.
   The step writes its files (`learn.json` and `learn-reading.json` when it labeled a new day or
   read one again, `morning-reads.json` when a labeled day had no entry in it, then `learned.json` on
   a swap or a reset) in one commit and reads each back, in that order, the way the passes
   read theirs: at once, then again after 2, 4 and 8 s while the host gives other bytes
   (GitHub's API can answer with the file it held before the commit for a second or two;
   issue #65 was a single read that met it, after a write that had gone up). What is written
   and what is said, in each outcome:
   - **Confirmed** (every file read back as written at once) or **caught up after retries**
     (a file gave the old bytes, or no file, and then the new ones within the 3 waits): the
     files are written and live, and the step goes on as before: its decision line, then
     the outlook's step, and exit 0 (or 4 for a refit kept out).
   - **Never confirmed** (no read of a file gave its bytes): every file of the commit was
     sent and went up as far as the host said; the step stops at the first such file
     (exit 1) with `predict learn: error: wrote v1/predictions/learn.json,
     v1/predictions/learn-reading.json and v1/predictions/learned.json but
     v1/predictions/learned.json did not read back as written
     (4 reads, none the blob 1a2b3c4d5e6f sent: HTTP 200 blob 9f8e7d6c5b4a, HTTP 304 blob
     9f8e7d6c5b4a, ...)` (a single file: `wrote <key> but it did not read back as
     written (...)`). No decision line and no outlook step follow.
   - **Read error** (a read-back read failed: an error from the host, not other bytes): the
     files were written just the same; the step stops there (exit 1, no later file is read)
     with `predict learn: error: wrote v1/predictions/learned.json but reading it back
     failed with an error (<the read's error>), so it is not confirmed` (several files:
     `wrote <every key> but reading <key> back failed with an error (...)`). A read-back
     that raises is a read error, as it was before the read-back retried.
   - **Write failed** (the host answered the write with an error, or its answer did not
     come): `predict learn: error: <the write's error>: the served model is as it was`
     (exit 1). A commit on GitHub moves the branch last, in one request, so a write that
     fails before that request writes nothing; the one exception is an answer to that last request lost
     after GitHub moved the branch, which the line cannot tell from a failure (the next run
     reads the files as they are).
   In the two outcomes after a write, neither line says the model is as it was. When
   `learned.json` was among the files written and not confirmed (never confirmed, or a read
   error), the step writes `learned=unconfirmed` to its step output, and the workflow opens
   "The snow-day model's new version is not confirmed" in place of the kept issue: the new
   version's files were written but could not be read back to confirm them, so the served
   version may be the new one. The labels alone not confirmed (no swap or reset) keep the kept
   issue: the served model did keep its last version.

**The labeled days read again** (`learn.read_again`, `learn.label_days`). When the rule of what a
school did changes, the labeled days still within `morning_reads_days` (44) are labeled again
once, oldest first, in both stores (at most 5 days that need the record a run in each, and no other
day of any kind begun after a minute, `learn.READ_AGAIN_DAYS` and `learn.READ_AGAIN_SECONDS`: a step
cut off at its five minutes writes nothing): `predictions/learn.json` and the outlook's
`predictions/outlook/learn.json`. Each day is labeled twice on what the record holds today, by the
first rule and by the new one, and only the districts the two label differently change in the
store. The record is not the one the day was labeled on (the change log and the morning record
keep 45 days, so an old day's lists look thinner, and the usual sizes come from every day held), so
a row that would change for another reason and not by this rule is counted and stays as it was
labeled (counted only on the days the two rules read differently: the others need no record). The
next school day's day-after marks follow a day whose closings changed. A day whose timeline, record
or weather classes are no longer held, are of another directory or cannot be read keeps its labels,
is tried again on each run while it is in reach, and is counted in the log each time; it never stops
the new days from being labeled. The outlook's record
holds 10 school days of classes, so its store is read again no further back. The step says it in
counts: `predict learn: read 5 labeled days again by rule 2 of what a school did (<days>): N
district-days changed, N more moved only their day-after mark, N would change for another reason
and stay as labeled`, and `predict learn: N labeled days stay as labeled: <why>`.

The rule's number and the days it labeled are in a file beside each store
(`predictions/learn-reading.json`, `predictions/outlook/learn-reading.json`; `learn.Readings`),
never a field of the store: a run still on an earlier commit (the predict job's chain runs for
hours on the commit it started on) refuses a store with a field it does not know, and would label
nothing. It reads and writes the store as before, and a day it adds is not in the file, so the
next run on the new code reads that day again. A store with no such file, or one that does not
read, is all of the first rule. A file of a later rule than the code's own is left alone.

**The districts read each morning** (`predict/morning_reads.py`; `predictions/morning-reads.json`).
The boards that compare A, B and C read a quiet district as open, and could not tell a quiet morning
from one on which nobody read its list (docs/competitor.md, "Open needs a read"). The step knows, so
from **Jan 4, 2027** (`morning_reads.FIRST_DAY`), the first day after the winter break, it lists for
each day it labels the districts that had a whole read that morning, and writes the file in the same
commit as the labels.

- **Who is in it.** A district with a list that carries it and was read whole between 06:30 and
  09:30 local (`live_labels.whole_reads`): in a pass the map showed, with its state not withheld, in
  a record that holds the window's last half hour, by a read that did not fail (not mostly unread or
  unplaced, and not empty while another list of its market held 5 rows or more). That is a label's own
  read but for the gates that ask how much a list named (a list with few full reads, and on a storm
  day one under half its usual rows or empty with no other list of its market read). With those a
  quiet list on an alert morning would count as unread, and the boards, which pick their days by this
  file, would pick them by how they ended. On a day the emergency stop held the map dark nobody is in.
- **Which lists carry it.** Those of past seasons (`audiences.json.gz`, while it is of the season)
  and every list that lit one of its schools on a live day of the same school year **before that
  day**. What a list lit for the day itself counts for nothing. With it, a district whose usual
  lists went unread would be in on the day another list showed it closed and out had it stayed
  quiet, so the boards would take the closings of an outage and leave its quiet days. One day is
  enough here, where a label asks for two: the boards count a district as carried from the first of
  its two showings, and an entry is never made again, so with two here the open days between the two
  would be lost.
- **Who carried whom is kept past the change log.** The live change log says which list lit which
  school, and keeps 45 days. A district last shown in December would leave the entries of February,
  on every quiet day, though its list is read each morning: of the 182 districts the boards carried
  on Dec 23, 105 would be gone by Feb 1 if nothing new were shown. So each run that makes an entry
  also adds what the log says (each list, its districts and the first day of each) to the predict
  pass's private state (`state.json`, `carried`), and entries are made from both. The first run that
  finds no such record starts it from the log, before Jan 4 too. It names lists, so it is never
  published; this winter's showings to Dec 23 make about 20 KB. A pair of an earlier school year is
  dropped. A record that is lost (the state's cache gone, or a run on an earlier commit) starts
  again from the 45 days, which can only leave a district out. The step says `predict learn: N pairs
  of a list and a district it showed are kept`.
- **What it says.** `districts`, a table of LEAIDs that only grows, and `days`, each with a bit for
  each district of the table as hex. It names the districts that **had** a read: one it does not
  name, or a day it does not hold, is not a read, so nothing missing can turn into an open day.
- **What it does not say**: no list, no count of a list and no reason. Districts drop out together
  when a list fails, and 66 of the 71 past lists in this repository hold a district no other of them
  does, so a reader who knows them can often tell which list was not read. Any file of district ids
  shows that much.
- **Size.** The past lists and this winter's showings to Dec 23 carry 2,436 districts: 24 KB of
  table and 0.6 KB a day, about 100 KB by June (7 KB zipped).
- **An earlier commit** reads and writes its own files as before and makes no entry; the next run on
  this code adds one for every labeled day in reach that has none, at most 5 a run. In reach is what
  the live morning record still holds: 45 days at most, 26 on Dec 22 (its 16 MB limit), never fewer
  than 10. A day whose record is gone or cannot be read gets none, and the log counts it.
- **Nothing in it stops the labels.** A failure is a warning and no entry; the boards then wait 72
  hours for the day and call nothing open on it. A file that does not read starts again from the
  days in reach. The step says `predict learn: listed the districts read on <days>`.

Serving never depends on it: the step may fail or time out (5 minutes; it takes under a
minute) and the passes run anyway. A learned file that is missing, does not validate, was
made over another committed model or does not build is ignored, and the committed model
serves alone. Settings are in `config/predict.yaml` under `learn`.

**To drop a misread day, or one district's row of a day.** This is for a morning or a
district we read wrong (a list that named the wrong district, a page read from the wrong
day), never for a true closing that only looks unusual. In `config/predict.yaml` under
`learn`, add the day to `excluded_days` (`excluded_days: [2026-12-02]`) or the pair of the day
and the district's 7-digit id, the id in quotes, to `excluded_rows` (`excluded_rows:
[["2026-12-02", "2502790"]]`), with a dated reason in a comment beside the entry (`# Dec 3: the
list named the wrong district`), and commit it on the default branch. Neither list is part
of the pre-registered rules: a take-back needs no registered change. It acts at the next
process start (a predict run starts about every 5.4 hours), and removing the entry brings
the day or the row back to the class levels.

What each reader does:

- **The class levels** ("The storm-class levels"). An excluded day's files are skipped by
  name, unread. A listed row is dropped from its day as read, with that district's trial
  lines of the day. The record's files are never rewritten, and the fit is the fit of a
  record that never held them. The pass's line says `take-back 1 day listed (1 in the
  record), 0 rows listed (0 in the record)`; `(0 in the record)` means the record does not
  hold it (not labeled yet, never labeled, or a district with no labeled row that day):
  nothing was there to take out.
- **The labeling.** An excluded day is never labeled. A listed row is still written with
  its day and left out by the readers: listing it before or after the day is labeled gives
  the same fit. The live reader's own counts and the public audit keep every labeled day
  and row.
- **The live switch** ("The live switch") drops a day in either list whole and replays the
  rest; it never counts that day again.
- **The learner below** drops a day in either list whole: the next run never fits or holds
  out that day. When the served learned file counted it, that file (the file lists the
  days it counted, so this holds even if `learn.json` was lost) is judged again against the
  committed model: the refit without the day replaces it if it passes the check, and
  otherwise a file that re-anchors nothing does, so the committed model's chances serve
  until newer days pass. The file that replaces it no longer counts the day, so the run
  after says `unchanged`. To return to the committed model at once, also delete
  `predictions/learned.json` on the live host.

**Before pushing, load the config**: `cd pipeline && uv run python -c "from
snowlight.predict.config import PredictConfig as C; c = C.load().learn;
print(c.excluded_days, c.excluded_rows)"`. A list that does not read (the usual slip is a
district id without quotes, which YAML reads as a number) stops every predict command from
the next run on: the chances go stale and no morning is labeled until it is fixed. The live
reader does not stop (it does not load this config), so the mornings are still recorded and
are labeled after the fix, oldest first. The issues that say so are the workflow's own for a
failed learn step and `Snow-day chances are stale` ("Staying on air").

**A take-back can split a storm.** One middle morning taken back does not (a storm allows
one weekday between its mornings). Two weekdays in a row taken back from the middle of a
longer storm make it two storms: the line goes from `by storms 1.00 of 8` to `by storms 2.00
of 8`, and the level moves by the two-storm amount toward what the mornings left say (a
Monday to Thursday warning storm of 3 markets of 100 rows, all closed, with Tuesday and
Wednesday taken back: 49.3% to 61.9%). Read the line's `by storms` before and after, and
tell the lead when it rose.

The live state reaches the workflow through the Actions cache: the live loop keeps it with
the `cache` state store (`config/live.yaml`, folder `out/internal/live/store`), and the
workflow that runs it must save that folder under a key starting `live-state-`
(`CACHE_KEY_PREFIX` in `pipeline/snowlight/live/state.py`; a test holds every workflow to
it). The step restores the newest such key and never saves it. A machine that runs the live
ingest itself reads `out/internal/live/state` directly. No workflow runs the live loop yet
(`config/live.yaml` keeps its state `local`), so until one does the step logs "no live
ingest state reached this run" and then "nothing to learn: no live-read district-days
labeled yet; the model is unchanged".

## The frozen record (predict-next P1: a record, nothing served)

Every later change to the chance, and the nightly scorer (L4), is judged on what was actually
served. A storm night that is not recorded can never be scored, so each pass now keeps what it
served and what it was made from (`pipeline/snowlight/predict/frozen.py`). It only records:
the published files are the same byte for byte with it on or off (a test runs the same passes
both ways), and any error in it is one warning a pass (`predict: frozen record: ...: nothing
frozen this pass`) while the pass publishes as before. It is never a reason for a dark pass.

- **When.** For each school day D and each time zone the districts are in, four freezes on that
  zone's clock: 20:07 the evening before (`d1_2007`, L4's horizon 1), 21:30 the evening before
  (`d1_2130`, when families look), 05:07 on the day (`d0_0507`, L4's horizon 0) and 06:30 on
  the day (`d0_0630`). The first pass that publishes (or finds its file unchanged) at or after
  a freeze's time takes it, once per day, zone and freeze; no later pass rewrites it. The
  passes run every 30 minutes and on alert changes, so a freeze is usually taken up to 30
  minutes after its time, and its header says how late (`late_by_s`); one taken later than its
  time keeps the chance of the pass that took it. A freeze more than 90 minutes late (no pass,
  or only dark passes, in between) is written `missed` with the number of districts it would
  have held, never filled from a later chance. Daylight saving changes are on each zone's
  clock (tests cover Nov 1, 2026 and Mar 14, 2027), for the four zones, Arizona, Alaska and
  Hawaii. A row says its chance was served (`s` 1) only when the public file at the pass was
  that pass's file: uploaded by it, or, on a pass that found its file unchanged, read back from
  the host with the same content. Otherwise `s` is 0 and says why: `not_shown` (the public
  file is another, as after `predict blank`, or after a release until the next upload),
  `unconfirmed` (the read failed) or `not_public` (shadow mode).
- **What.** Codes and numbers only: LEAIDs, days, times, codes and chances; no names, no list
  text, no URLs. Each freeze of a zone is a header line (the freeze, zone, its time, how late,
  the pass's file time, the run id, the code sha and the `live_score` sha256) and one line per
  district of the zone: the chance of no school and of a delay as published and before
  rounding; the situation, the serving class (none, advisory, warning, cold) and the alert
  kind; on a class day its level (as published and before rounding) and the district's
  exposure offset; on an extreme cold warning day (`cd`, since Dec 29, 2026) whether it is a true
  first one, the days of its run with school held, whether it follows a closing, the feel it was
  served with and where it started before that feel; on a morning forecast to feel 5 F or colder, a cold
  warning day too, while `cold_morning` is on (`cm`, since Dec 30, 2026), that feel, how many school
  mornings a winter get that cold there, where it starts as if a cold weather advisory were out, whether
  one is, and the mornings before it with school held; the reasons shown (kind and points); whether it
  said school is on; the
  forecast adjustment's read (`none`, `read`, or `kept` from
  the last file; `before` in rows frozen to Dec 21, 2026, while a class day waited for its 9 PM
  snapshot) with the forecast inputs it read (window snow, commute snow, snow before the
  bus hour (7 AM local, `bb`, on every freeze, the bus hour term on or off) and each period's
  snow to the hundredth of an inch, finer than the forecast's own tenths; ice to the
  thousandth; the 7 AM feel in whole degrees; the code and the run time; each period's bounds
  in minutes from the day's 00:00 UTC) and each term (snow, timing, ice, cold, to 4 decimals
  of log odds) before the class's bounds, the bounds, and, only where the bounds clamped a
  term, the terms after them; the span of the
  class's alerts and whether one names heights; the strongest watch in the active feed
  reaching the district that day; and a `variants` map, where shadow candidates are scored on
  the same row. Since TIMING-AUTO each header also names each live switch term's served arm and
  key (`switch: {bus_timing: {arm, sha256, model_sha256}}`), and each served `d0_0507` row of an
  advisory or warning model chance holds `v.bt = [off, on]`: the model's own chance before
  rounding under each arm of the bus term, through the served path (the class order cap, the
  usual and G6 as served), 6 decimals; lit and said-open rows included, since the row set is
  chosen before any outcome. It is `null` where the pass read no forecast (`fr` before, none or
  kept), and on every row of a model build where the arms' even factors differ in a zone holding
  a solved district (then the shared usual would not be the shadow arm's), or where the model's
  settings are not the served arm's; the freeze's line says which (`bt on 6,410 rows`, `bt none
  (even factors differ by arm)`). Rows frozen before it read as before, with no `switch` and
  empty `variants`. Where a district's own history is in the day ("Each district's own history"),
  `pr` is the chance as served, with it, and `prb` the chance without it; a row it did not move has
  no `prb`. Every fit and score that learns from these rows reads `prb` where it is there. A row
  whose day starts from its state's own level has no shadow variant. A district with no chance in
  the file still has a line (`s` 0 and why), so coverage is measurable. The keys are listed in
  `frozen.ROW_KEYS`. The
  adjustment's read and terms are written only where the file applied the adjustment: not
  under a file cut to no reasons by the size budget, nor with the reasons' terms on. A file
  the outlook made (`PREDICT_OUTLOOK=on`) says so in its headers (`maker`), and its rows hold
  what it published, never the regular model's level, offset, unrounded chance or terms.
- **Where.** One file a school day, `out/internal/predict/frozen/<D>.jsonl`, compact JSON
  lines, in its own Actions cache (key `predict-frozen-`, apart from the pass state). A day is
  finished an hour after the last zone's (Hawaii's) 06:30 freeze; a freeze still not taken
  then is written missed. `predict evidence` then keeps the finished day in both evidence
  databases (kind `frozen`, key D, xz compressed, append-only), and the day leaves the folder
  only once both hold it byte for byte (the snapshots' keep-until-held rule, docs/live.md "The
  evidence") and, since TIMING-AUTO, the live switch counted it (the day is on or before the
  marker `frozen/switch.json`'s `through`, which `predict read-labels` rewrites from the host's
  state after each read-back) or it finished more than 9 days ago (two past the 7 a labeled date
  waits for its frozen day). A day both databases hold is not offered again while it is kept. So
  a day stays about 18 hours longer than before (from the run it finishes in to the run that
  labels it), at most 9 days, and CALL-TIME's counts line
  finds its served `d0_0630` rows. `predict evidence --check` fails, and the workflow opens "The live evidence is
  not kept", when a finished frozen day has waited 2 days for both. If the Actions cache is
  lost, the passes begin a fresh folder (a freeze already past by over 90 minutes is written
  missed; a day first seen after it finished is not taken up), and the next `predict evidence`
  restores the finished days of the last 7 the store holds, so they are kept until both
  databases hold them; the restore has its own 20 seconds, before the push's 45. An index
  that is lost, does not read or is of another schema is made again from the day files (every
  whole freeze in them kept as taken or missed, never cut). A day file longer than its index
  counts (a pass stopped mid-write) is cut back to the count; a shorter one (a cache that came
  back short) is cut back to its last whole freeze, and a freeze lost there is taken again
  while it is due, else written missed.
- **Reading it.** `frozen.rows(first, last, folder, store)` returns each day's rows typed
  (`FrozenRow`), and its missed freezes, from the folder and every version the evidence store
  keeps, merged: each freeze once, a taken copy over a missed one, and of two taken the one
  taken first. A day can be kept in two versions when a run's push went out but its cache was
  not saved: the next run, on the older folder, closes the day without the freezes taken
  since, and writes them missed; the merge reads them taken. The restore merges the same way.
- **Budgets.** Measured by `snowlight predict drill --frozen-day --mix quiet|37|70|all` (see
  "The storm drill") on the non-repeating synthetic day over the committed model's 18,227
  districts (synthetic points, alerts and forecasts, a forecast of its own for every storm
  district; the forecasts at their own precision: snow in tenths of an inch, ice in
  hundredths, whole-degree feel; the bus-hour snow `f.bb` and the live switch's shadow `v.bt`
  as the head writes them), four freezes in every zone, 72,908 rows a day, at `c8b85976`. A
  finished day is kept at xz preset 9 (its 64 MiB window finds each district's earlier
  freezes, which preset 6's 8 MiB misses; any preset reads back the same). Stored is what the
  evidence store counts: each 64 KiB part's base64, summed (87,384 characters a whole part);
  D1 rows are the parts and the item's row:

  | Day (`--mix`) | Rows with terms | Raw | xz | Stored | D1 rows a database |
  | --- | --- | --- | --- | --- | --- |
  | Quiet, no storm class (`quiet`) | 0 | 7,573,428 | 43,564 | 58,088 | 2 |
  | Storm, 37% of districts in a class (`37`) | 19,311 | 16,081,655 | 493,192 | 657,608 | 9 |
  | Heavy storm, 70% in a class (`70`) | 36,459 | 23,733,443 | 824,272 | 1,099,064 | 14 |
  | Every district in a class (`all`) | 52,008 | 30,643,676 | 1,086,888 | 1,449,228 | 18 |

  Every budget is in xz bytes at preset 9 on this day. The district day's is
  `frozen.DAY_BUDGET_XZ`, 1,310,720 (1.25 MiB; lead ruling LR-FE2: the "1 MB check" of the
  earlier rulings is this constant), so the worst day above has 223,832 left (17.1%); the
  weather kind's (`frozen_weather`, not written yet) is `frozen.WEATHER_DAY_BUDGET_XZ`,
  262,144; the shadow arms' (`frozen_es`, each-school P6a, "Each district's own part in
  shadow" below) is `frozen.ES_DAY_BUDGET_XZ`, 524,288, its worst day 409,808. The command and
  its CI step judge them; the recorder never reads them and never
  refuses, cuts, skips or delays a day for its size. The Nov 2 measure (804 KB xz for every
  district in a class) was made before the rows held `f.bb` and `v.bt`, which make most of the
  growth since; the 70% day is now over 1 MB stored. No new key joins the district day while
  its worst day is over 950,000 B xz (predict-next FORECAST-ERROR 5(d)). The very cold mornings' field
  (`cm`, Dec 30, 2026) was ruled in on purpose, so that this rule can be judged after its first winter.
  The day this command builds now has such a morning at every district as well, each run with its own
  feel, count, start, advisory and mornings before, all drawn apart, which no real day has: 1,181,380 xz
  (129,340 left, 9.9%), against 796,248 without the field. With 70% of the districts in a class it is
  953,268, with 37% 698,352, with none 347,352. If the morning freezes read newer
  forecast runs (today every pass from 9 PM on reads the one 9 PM run), the worst day grows:
  `--runs 2` (a 09:00Z run read from 05:00Z, half the storm districts' snow moved) 1,172,592,
  and `--runs 3` (a third run at the 06:30 freezes) 1,342,944, over the budget (exit 4). With `cm`
  `--runs 2` is over it too: 1,339,824.
  Compressing the largest takes about 12 s in the evidence step, as at preset 6. The folder
  holds a day raw until both databases have it, so a few days of it. The recorder takes at
  most 1.60 s on a pass that freezes a whole zone on the day with every district in a class
  (two runs: 1.46 s and 1.60 s; most such passes 0.6 to 0.8 s), 1.25 s at 70%, 0.93 s at
  37% and 0.61 s on a quiet day, under the 2 s; a pass with no freeze due takes 0.006 s. It
  takes each adjusted day's terms from the ones the file applied, never working them out
  twice, and works out the exposure offsets once per model. The live switch's shadow
  (TIMING-AUTO, `v.bt`) adds to a `d0_0507` freeze only. It takes the served arm's chance from
  the row's own terms and works out the other arm's for all the freeze's rows at once over
  arrays (`serve.arm_chances`, each class order cap's warning chances first), the same numbers
  as the served path to the bit (a test holds them equal over every situation, four zones, ice,
  cold, an unknown code and no forecast). Measured on the storm days above (the bus term's snow
  before 7 AM drawn per district), each the least of three runs with and without it (CPU time):
  with every district in a class, the worst day, +0.12 s on the Eastern zone's freeze (7,191
  rows, 6,853 with `v.bt`), +0.14 s Central (6,110), +0.08 s Mountain (1,876) and +0.06 s
  Pacific (2,497); at 70%, +0.14, +0.13, +0.03 and +0.05 s; at 37%, +0.07, +0.03, +0.02 and +0.02
  s: under the +1.0 s allowed, and the worst pass stays under 2 s (1.60 s without it, about
  1.74 s with it). Its own
  time is logged
  (`predict frozen: recorded in ... s`) on every pass that took a freeze. In D1 a finished day
  is one item row and one row per 64 KiB part (2 statements of part writes, 1 read back and
  the item row on the largest day), against the free plan's 100,000 rows written a day. Stored, a winter of
  about 150 quiet and 30 storm school days is about 25 MB a database (28 MB if 10 of the storm
  days are heavy), 250 to 280 MB in 10 winters. With the other kinds' 21 to 46 MB a year
  (docs/live.md "The evidence") a database passes the push's 300 MB warning in about 4 to 6
  winters, and the next pair of databases comes then, before the free plan's 500 MB, by a
  reviewed change (the rule docs/live.md states).

## Each district's own part in shadow (each-school P6a: nothing served)

Whether a district tends to close early or hold out, given the same forecast, is fit every
night and scored beside today's chance. **Nothing serves from it**: every chance and every
byte the pass publishes is the same with it on or off (`tests/predict/test_drill.py`, the
no-change test on the storm drill's world at 2% of the districts: the gate's 37% worst-mix night
through every pass, once with a fit that moves every district, dated by the night's own clock so
no pass refits it (the es lines of 136 distinct districts move by more than 0.01 over 20
freezes; the test asks at least 100), and once with the nightly fit due and run in the night's
first pass from four labeled days a week apart whose frozen days are held, closed and open
districts in one market-morning-class group (544 rows, `s_own` above 0, the es lines of 131
districts moving); and the
drill's district day, byte for byte the Budgets' sha256 above), and the frozen district day is
unchanged. It is in shadow until a later piece passes its gates
(each-school P7y, P7) and the lead says go.

**The part** (`snowlight/predict/lines.py`, arm M5o). One tendency per district, prior
N(0, `s_own`^2) with a half-normal(0.5) hyperprior, `s_own` and every `|own|` at most 1.5,
fit by penalized likelihood (Laplace) on the live labeled rows of advisory and warning days,
with the anchor's own row likelihood: each row sits at the prior-neutral log odds of its frozen
chance at the 20:07 scoring freeze (`prb`, the chance without the district's own history, where
the row has one) plus its part plus its market-day's effect (N(0, `tau`^2),
integrated on the 20-point rule); `no_school` is a closing, `delayed` an open, and `unnamed`
counts only as `1 - s (p + (1 - p) q)`, never as a certain open: `s` is the sensitivity of the
row's best list (each list's Beta posterior from its tier's prior and its own co-listing
trials), `q` the class's delay share, taken only where that list posts delays (a list that
never names a delay says nothing about one, so its unnamed rows take none). Tier B rows enter
only under the anchor's tier B rule of their own class.
Each storm's market-mornings carry the anchor's storm weights, so no storm holds more than its
class's `max_date_share`. A list with no co-listing trials sits at its tier's prior mean, so a
list that names few of its closings would read its districts as holding out: the fit line and
`fit.json` count the rows read on such a list and the districts on no other (open to that bias
until a trial reads their list), and 11(g) runs the part against each district's list
sensitivity and its share of such rows. The archive form (the backtest) is the exact conditional likelihood
within market-morning and class instead, where a storm's level drops out exactly. Left out of
every own fit and gate (honesty rule 4, `each_school.own_excluded`, by id): state-agency LEAs,
units whose public schools span 3 or more counties, and CT Technical (0900002). Rule 4 leaves
out such a unit only where a list also lit it through the 10% open rule; the list leaves out all
137 of them until live lit data exists, which keeps them out of the own part, never wrong. A row enters
the fit's ledger once, the first pass its frozen day is held (at most
`each_school.take_up_days`, 2, labeled days a pass, and one on the pass that makes the fit; a
day the frozen folder lacks waits for the
evidence step's restore); a row of the served day or later never does, nor a day-after row, nor
one whose labeled class is not its served class. The part reaches a chance only through the
prior-neutral base (each-school 3.2): a district whose record says nothing gets today's chance
exactly, and one with evidence moves by what it says, as an average. Each-school 3.2 puts that
base before the class order's cap and the cap after the part; the frozen record keeps only the
chance after the cap, so the shadow arm's base is after it and no cap acts on the arm. The
scoring reader counts, per freeze, the scored rows held at the cap.

**Kentucky's years** (arm M5y) read the record kind only through R-KYY: the shadow holds a
store opener, never a pull of the record, and only its nightly fit opens it
(`read_kyy(store_past(store, _READ), ...)`). The rule holds at run time (lead ruling
LR-P6A-1): every read of the evidence store (`pull`, `pull_all`, `versions`, `held`, and a
database's `items`, `parts`, `read` and `held`) refuses the record kind with
`RecordRefusedError` unless it is called from the record's own modules (the store, `predict
each-school record` and `past`) or from `lines.py` carrying `lines._READ`, a capability made
once at import, checked by identity, never copied or pickled, and refused when passed from
anywhere else; an item never listed is read as the record, a read statement sent past the
store's methods is refused, and `store_past` refuses a caller outside `lines.py`. So a store
the opener yields gives no record row to any other caller, and frozen.py's store reads, which
take no kind (a flag picks the district day's or the shadow arms'), raise if pointed at it.
`tests/predict/test_lines.py` plants the record in both databases and holds that each of 18
routes (a bound or partial pull, the past keys, `pull_all`, `versions`, `held`, `items` and
`read` of a listed or hand-made item, the capability taken out of `lines.py`, a raw read
statement, the shadow's opener and `store_past`) raises from either job's store, and that the
serve passes, the predict job's evidence steps, a learn run and the anchor read no record row
(the nightly fit's R-KYY pull of the past keys is the one read). The static scan stays as a
second check: it counts every way of naming the record in the package, pins each use where it
is, and fails on each of 40 planted extra reads. Each Kentucky
district's weather closing day counts of school years before the served one give its count
tendency (from 2021-22, the years the gate's fold reads), and one slope on dated weather days
of a known class turns it into a part. The
record holds every dated day's class as `unknown` until the class backfill, so **M5y writes
nothing yet** and the pass's line says why. MP (private schools' own part) and M5g (the grown
record) are registered off: their inputs (private live labels; the grown record) are not built,
and the config refuses them on.

**When.** The first pass at or after 19:30 UTC (after the record job), or any pass whose fit is
older than 36 hours, makes the fit and says one line (`predict lines: fit ...`: rows,
market-mornings, `s_own`, districts read, the units rule 4 leaves out, the rows on a list with
no trials, 11(g)'s flags, the days taken up, and M5y's state). The ledger keeps the served
school year and the one before, at most 80,000 rows (about a winter's advisory and warning
district-days nationally); past that its oldest days go whole, and each list's co-listing
trials go with their days, so a list's sensitivity reads the same days as the fit. A run's
first pass loads the kept ledger before it takes up a day. The step runs after the pass's
freezes, and each freeze's shadow lines are computed only once the district day and its index
are written, so no frozen day waits on the arms or the fit; that pass's shadow lines are the
last fit's. A fit that fails says one line and is not tried again before the next 19:30 UTC
(`frozen/es/fit-failed.json` keeps that across runs); a kept fit that does not read is no fit.
None of it can stop a pass or touch the district day: every step is caught and said, and the
shadow arms' kind is asked for apart from the district kind, so it cannot hold back a district
day's release. Measured from start to finish under the heavy lock on the worst case a run
meets (SYNTHETIC: a fresh process reading the kept `fit.json` at the ledger's cap, 10.1 MB after
a fit; two of the drill's full-scale days waiting, the fit's pass taking up one; a fit that reads
`s_own` 0.64 on 29,084 districts of 79,314 rows), over four measured rounds: 7.06 to 9.34 s
(round 5: 8.22, 8.68 and 8.93 s), and the next pass taking up the second day 1.62 to 2.32 s;
two winters stay at the 80,000-row cap, so the same. That is 0.7 to 2.9 s under its 10 s of a
pass (`each_school.fit_budget_seconds`; over it, one warning line, and the pass goes on); a
slower runner can cross it, so a lower ledger cap is a follow-up. R-KYY pulls nothing from the store while rows K are not built. The shadow lines
of a freeze take 0.24 s for 17,336 lines.

**Where.** Each freeze writes the shadow arms' lines (`es`) beside the district day, in the
folder `frozen/es/` (its own `index.json`; the predict-frozen Actions cache keeps it, so
`predict.yml` does not change), kept as its own evidence kind `frozen_es` at xz preset 9 and
released, checked and restored by kind as the district day is. A line holds the LEAID and each
arm's chance (M5o, M5y; `null` where an arm has no part), 4 decimals between 1% and 99% and 6
outside. Only districts served an advisory or warning chance from the model at the freeze, not
said open, have a line. The scoring reader is `backtest_lines.score_es`; each row it scores
carries its district's record length (rule 11's storms before the row, from its labeled days and
any earlier record given), its mornings and its locale, as the archive's folds do, so G1's
record-length group 0 holds only districts with no earlier record.

**Its budget** is `frozen.ES_DAY_BUDGET_XZ`, 524,288 B xz a day, judged by `predict drill
--frozen-day` and its CI step only: the recorder never refuses, cuts, skips or delays a day for
its size. The worst case is the non-repeating every-district day of the Budgets above with every
arm moving at each freeze, every arm on every line and P7y's later `ky` pair on each Kentucky
line: 556,784 B xz at 6 decimals everywhere, over the budget, so the lines take give-up step (a)
of lead ruling LR25, 4 decimals between 1% and 99%: **409,808 B xz** (114,480 under, 21.8%),
2,569,416 raw, 546,428 stored, 8 D1 rows a database. The rounding moved a row's log loss by at
most 0.004662 nats and its Brier by at most 0.000099 on that day, under G1's per-unit no-harm
limits (0.005 and 0.002). Steps (b), the scoring freezes only, and (c), M5y on Kentucky's lines
only, are not needed.

**Registered.** The `each_school:` block of `config/predict.yaml` (arms, priors, bounds, the
shadow arms' kind, the gates) is hashed, all but `each_school.go`, into
`config.EACH_SCHOOL_SHA256`, beside `LIVE_SCORE_SHA256`; neither moves the other.
`each_school.go.p7y_unarmed` (false) is the lead's go value, outside the hash. The live
walk-forward is by the anchor's storms (mornings at most `live_update.ramp_storm_gap`, 1,
weekday apart); honesty rule 11's storms (dates under 5 days apart) count records. G1(d)'s
record-length groups judge each district on its rows in the group alone. The first archive
numbers, the shuffle null, the misattribution report and the groups are in the piece's report;
on the archive's rows the part reads no district yet (15 market-mornings with both outcomes, under
2 rows a district), so it moves no number there.

## The read labels (advisory-sane L1: a private record; the served class levels are fitted on it)

`predict learn`'s labels come only from lists that already lit a district on two live days,
so a district that is read every morning and never closes gives no label. `predict
read-labels` labels each live school morning from **which lists were read**, decided before
any outcome is looked at (`pipeline/snowlight/predict/live_read.py`; the rule is
pre-registered in `config/predict.yaml` `live_score.read` and S7 addendum h). It is a second,
separate record: `learn.json`, the learned file and their tests are unchanged.

A district is **read** on a school day when a list that may read it (tier A: it carries the
district in the archive audiences, or in the live audience built from the change log's days
**before** that day, so the day's own lightings never decide who was read; tier B: it is
proven for the district's county and has 5 **closing-size** captures in the archive and the
live record before the day together; a district's own site is neither) had a whole read in a 30-minute
slot of the district's 06:30-09:30 window, shown on the map, with the reader's healthy share
at least 0.9 in that slot, and either had a **counted day** (below) in the 14 days before or
a second list of the market read too. A whole read passes the archive's and S7-L's station
gates, one rule for all three, and more of its own:

- **closing-size captures, one test for the archive and the live record** (lead rulings C1
  and C2, `closing_size` in `live_read.py`, which both sides call so they cannot drift): a
  capture is closing-size only when the list's **own** rows named at least 3 districts under
  a warning-or-above class (snow, lake snow, ice, blizzard or tropical warning; advisory and
  cold are not). Archive: an archive capture is a Wayback snapshot of any hour of any day
  (an August page, an evening church list, a one-row list), so only a capture whose rows
  named, in the archive's match, 3 districts warned on its local day or the next (an evening
  capture lists the next morning) counts, and only **one value a day**, that day's largest
  capture (review R5-S3: an early snapshot of a list still growing is no second capture and
  never the day's value). Live: a UTC day **counts** for a list only when that day's own
  read passed every check the rule makes of a list (in a slot shown on the map with a
  recorded healthy share of at least 0.9; not judged stale, the record's `stale`, which
  holds the reader's old empties and its lists of old rows; not a read the replay step
  would drop, its placed share judged against the record's days up to and including that
  day (review R6-S5); not a district site; of a list with 5 captures by then; at least half
  its reference as it stood that day, or, for a thin reference, half the longest read that
  day of a market peer that vouches by the **same** peer-vouch rule the read applies,
  `PeerVouch` in `live_read.py`, which both sides call, with the peer's captures and
  reference as they stood that day: see the thin-reference bullet below) and its own rows
  (the record's `by`) named at least 3 districts under a warning-or-above class at that
  day's snapshot that our map lit closed, remote or delayed (a line showing at 09:30 that went dark
  later in the day counts, since Dec 22, 2026; past maps are read again on every run, so this
  reaches back: a past day can now prove a list it did not), in a slot wholly inside each
  such district's 06:30-09:30 window (review R6-S5); its value is that day's largest such
  read. A day whose timeline is in another directory's school indexes gives no lit
  districts (review R6-S2). That our map lit districts the list carries or
  is proven for is never enough (review R5-B1: four days of a stale 1-row list on mornings
  the map lit three of its districts made a list tier B with a 1-row reference). Counted
  days alone are a list's live captures, its live reference values, its tier B captures and
  its recent days (condition 4); a quiet, advisory or cold day, a stale read, a short read
  or a list that named fewer than 3 warned, lit districts itself never counts. The record
  keeps 45 days, so the live part counts at most those;
- never a list with under 5 captures (archive captures of any day and counted days),
  populated **or empty** (`thin_station`: a list too thin to tell a whole read from a
  partial one is never read; the archive and S7-L refuse only its populated reads);
- never, on a storm day (any class above `none`, advisory included), a populated list under
  half its **closing-size reference** (`small_capture`, a partial list): the median of its
  closing-size values (archive days and counted days), never under the median of the
  archive's alone when they number 5. Quiet days, live or archived, therefore never pull the
  reference down (round-4 review R4-B1: with every archive capture counted, 18 of the 63
  lists with 5 archive captures had a reference of 10 rows or fewer, and a 1- or 2-row
  truncated read on a blizzard morning passed the gate);
- a list with under 5 closing-size values has a **thin reference**: on a storm day a
  populated read of it counts only when it holds at least half of the **longest** read in
  the window of a market peer that vouches (review R5-S1: a short peer never vouches while a
  longer one read a storm-size list). One peer-vouch rule (`PeerVouch`, review R6-B1) decides
  this at read time and for counted days alike: a peer's read vouches only when its slot is
  shown and healthy, the read is not stale (the record's `stale`, or, on a morning its market
  named districts, a populated read naming none), the peer is not a district site, its
  captures reach 5, its own reference as it stood that day is **not thin**, and the read
  holds at least half of that reference. So two thin lists never vouch for each other, and a
  peer reading a truncated page vouches for nothing (round-6 review: with any peer counted,
  two thin lists in one market could vouch each other into tier B with a 10-row reference
  against a 200-row archive storm day, after which a 6-row read labeled every district it
  did not name open; tests P1 and P2). A vouching read is never empty and holds at least half
  a reference of populated reads, so an **empty** read of a thin list is never whole on a
  storm day (0 rows is not half of it). Otherwise it is `small_capture` for every district it
  would read: the closed ones too, since dropping only the unnamed districts of such a read
  would tilt the labels toward closings;
- never a populated list the reader judged from old rows, on any morning: its rows give
  dates and none of them is on or after the day before (a row with no date of its own is
  dated by when the list first posted it, so a row left up since an earlier storm counts;
  `stale_populated`; the live record's
  `stale` holds it from 2026-10-31, judged from the rows' own dates, never from what
  closed); and never, on a warning-or-above morning, a populated list that names no district
  for the day while another list of its market names districts for it (`stale_populated`,
  lead ruling B1.3: a list still holding the day before's rows);
- never, on a storm day, an empty list no other list of its market read with
  (`empty_uncorroborated`); only a peer whose read passed every gate in a healthy slot
  counts (a thin or unhealthy peer corroborates nothing);
- never an empty the reader judged from old rows: a list typed by hand not changed for 36
  hours, old posts or undated page text (`stale_empty`; only a page that says it holds
  nothing now is a whole empty read).

The read set is computed from the morning record's reads, prefixes, withheld states, stale
empties and healthy shares, the coverage, the change log before the day, the district's
class at the snapshot, and the earlier days' snapshots and maps only; on a warning-or-above
morning also whether each list named any district for the day (`stale_populated`), never
which. Then what the lists named and what the map lit are joined. A read district is `no_school` or `delayed` (lit at least
half), `unknown` with why (named for the day anywhere in the day's record and not lit, lit
in part, retracted (dark at the day's end with no status showing at 09:30), a likely break, or
dark in a storm while half its market closed), or
`unnamed`: read, named by no list all day, and **dark**: not one of its schools lit with
any status (one lit school with no list naming the district, an override or a closing lit
on an earlier log day, makes it `unknown`, `partly_lit`). **An unnamed district counts as
open** (the owner's O5). Every alerted district (a class above `none`) gets a row, read or
not, with why not (`not_covered`, `withheld_state`, `no_whole_read`, `dropped_read`,
`voided_empty`, `stale_empty`, `stale_populated`, `thin_station`, `small_capture`,
`empty_uncorroborated`,
`health_unrecorded`, `unhealthy`, `not_recent`: the furthest check any of its lists
passed; `withheld_state` is `no_whole_read` with a window slot left out because a pass
withheld the state, counted apart because lists hold rows mostly on closing mornings, so
withholding may fall more on them: the first mornings after landing measure how often, by
class and by whether the state had closings). The row's `after` is whether the map lit the
district no school on its previous school day, read or not (`null` when that day's
timeline is not known), and `unplaced` whether a qualifying read held rows the matcher
placed nowhere (the district's own row may be among them; the hand audit checks those
lists' unmatched rows for an `unnamed` row so marked).

The morning record keeps each slot's lowest healthy share (`health`; from the landing of
standing blocks, the share the live gate read with standing 401/403 blocks left out, with how
many in `left_out`: `docs/live.md`, "Standing blocks"), the lists read whole
as an empty judged from old rows or as a populated list whose rows name only days before
the day before (`stale`) and, per day, the districts each list read whole named for that
day (`by`, one run of changes a list) from the landing on (`snowlight.live.morning`). A slot
recorded before has no share, so its reads never count (`health_unrecorded`). The live
head before landing records no `health`, `by` or `stale` at all, so **every day from Oct 25
to the landing labels nothing** (review E-R6-4): 0 read rows, every alerted row
`not_covered` or `health_unrecorded` (and no counted day either, since a counted day needs a
healthy slot and `by`). The first runs' audit is all not read for those 8 to 10 school days,
as expected; the mornings of Oct 27-29 give `not_covered` (below). Dec 2 2026 up to the
landing of standing blocks stay `unhealthy`: no morning slot reached 900 (the best passes
read 0.84 to 0.88) while one platform's new 401/403 refusals of the runner still counted, and
the record keeps too little to recompute them.

**Real slot health** (the round-4 review's count from the public live-read job logs of Oct
26-30, 10:00-18:00 UTC, the slot's share taken as the lowest of its exit-0 passes, as the
record keeps it): of 78 reconstructed slots, 44 reached 0.905 or more, 8 sat at the log's
rounding edge (0.895 to 0.905; the log rounds to 2 decimals, the record keeps thousandths)
and 26 fell below. The median pass share by UTC hour is 0.97 at 10-12Z and 0.92 to 0.94 at
15-17Z, where the share of passes at 0.90 or more falls from 60 of 60 to 31 of 48. Healthy
window slots of 6, by zone, on those days: Eastern 4 to 6, Central 4 to 6, Mountain 4 to 5,
Pacific 2 to 4, Alaska 1 to 2. With the same UTC pattern under standard time (after Nov
1): Eastern 4 to 6, Central 4 to 5, Mountain 2 to 4, Pacific 1 to 2, Alaska 0 to 1. A
district is read when any one window slot is healthy and its list read whole in it, so on
those days every contiguous zone kept at least one healthy slot every morning and Alaska
had none on 3 of 5; the supply and trial figures below assume every list read whole and
healthy, and the health-adjusted figures scale Alaska's by 2 in 5 (storm mornings may run
lower shares: the per-zone healthy-slot counts after Nov 1 are measured after landing). The
registered `named` estimand asks the naming in a qualifying slot, so fewer healthy slots
also bias the registered s low (`named_in_day` is reported beside it).

**Co-listing trials.** On a school day where the map lit a district **no school** (closed or
remote: the registered trials are of closed districts only; a delayed district gives none),
each list that read it whole in the window and had not lit it by the window's end gives one
trial: did its own rows name the district for the day in a slot it qualified in (`named`,
the registered estimand)? Each trial also keeps whether the list named it anywhere in the
day's record of its whole reads (`named_in_day`). The label rule keeps a district from
`unnamed` when any list named it anywhere in the day, so `named_in_day` is the event an
unnamed row's correction turns on, and L3 uses its sensitivity for that; `named` is never
above it, so the registered s is biased low (toward more closings hidden among unnamed
rows; on the Oct 27-30 logs only 2 to 6 of a zone's 6 window slots were healthy, so a naming
outside a qualifying slot is common). The report gives both. A list "lit it" when the change log
holds its lighting or change of one of the district's schools for that day logged before the
window ended, on any log day (a closing announced days ahead counts its lighter out); a list
that lit it only after the window is a trial. `s_A ~ Beta(9 + hits, 1 + misses)` and `s_B ~
Beta(4 + hits, 2 + misses)`, every trial taken as independent (the registered estimator).
They are not independent: one list on one storm morning gives a trial for every district it
read, all decided by whether it carried that morning's closings. So the report gives, per
tier, the distinct dates and lists the trials come from and a **day-aggregated** 90%
interval beside the Beta one (the same prior, each date one observation weighing its share
of hits): twenty trials from one list on one morning give s_B 0.923 (90% 0.824 to 0.986) but
0.714 by date (0.418 to 0.937). G1's tier B check is s_B at least 0.7 over at least 20
closed trials from at least 5 distinct dates (lead ruling B1.5), always logged with its
dates and lists (`not met (1 dates, 1 lists)`). The check can hold while the by-date mean
is under 0.7 (one storm morning of 16 hits from one list and one miss on each of four other
dates: s_B 0.769, by-date mean 0.455, by date 0.222 to 0.697). Lead ruling C5: the G1 line
always prints tier B's **by-date mean** (each date one observation) against 0.7, with its
interval, the number of lists the season's tier B trials come from and the number of lists
that are tier B as of the run, and says `met by trials, not by date` (`tier_b_not_by_date`
in `summary.json`) when the registered check holds and the by-date mean is under 0.7; the
flag is taken from the mean, no longer from the interval's upper end. It is a diagnostic,
not a gate, until **20 tier B lists exist**: the larger of the lists that are tier B as of
the run (`tier_b_lists_now`: proven, not a district site, with 5 closing-size values,
archive and counted days; review R6-S3, since the lists giving trials are never more and
usually far fewer) and the lists the trials come from (`tier_b_lists`). From then on
(`tier_b_by_date_gates`) G1 tier B also needs the by-date mean to reach 0.7, and the line
says `not met: by date` when it does not. A run that labels no day keeps the last report's
`tier_b_lists_now` (`summary.json` schema 6). The other way into G1 for tier B (the
tier-A-only and tier-B levels within the date-block 90% band) is computed by the nightly
scorer, L4.

**The private report** (`reads/summary.json`, rewritten each run after the public audit is
published, so a run cut off while making it has still published the days it labeled; the
log gives its counts and the step's seconds, the co-listing trial totals over all seasons
and the sensitivities over this season, each so labeled; the first line's label counts are
`all seasons`): it covers the current school season (from Aug 1, the one season start of
this piece, as lead ruling C4 sets it for the audiences; each run reads
that season's days only, so its time does not grow season over season, while the public
audit keeps every day). Per tier the trials, hits, the posterior mean with its 90% interval,
the dates, lists and day-aggregated interval, and the `named_in_day` sensitivity with its
interval; G1's tier B check; the alerted rows by NOAA region, class and label; the read rows
by state; and G1's **hand audit**. When the Actions cache lost days the public audit holds,
the trial totals still come from the audit but their dates, lists and hand-audit rows
cannot, so the report says `record incomplete: k days` and never claims G1 tier B met. Each ISO week's draw of up to 50
unnamed rows (by a fixed hash of day and district) is made once labeling has passed the
week (days are labeled in order) and kept in `reads/hand-audit/<week>.json`, never drawn
again, so later rows never push an audited one out. Results are entered by hand in
`reads/hand-audit/results.jsonl`, one line a row: `{"day": ..., "district": ..., "open":
true or false}` (a line that does not read stops the report, never a silent skip). The
report counts the unnamed rows in the record, the rows drawn and audited, the false opens
with their rate and its Jeffreys 90% interval, the rows still to audit, and G1's check (at
least 50 audited, at most 5% false opens). The route by which results reach the record is
L4's (lead ruling B1.6): the record stays in the private evidence store and the Actions
cache, the weekly draw is frozen, and results enter through a private file L4 defines,
merged into `reads/hand-audit/results.jsonl` before this step reads it.

**Files.** Private, in `out/internal/predict/reads/` (its own Actions cache key,
`predict-reads-`, saved right after the step, before the passes, on a run that labeled a
day: the step sets `added` as it writes each day, so a step its 2-minute limit cut off still
saves the days it wrote; kept for good by `predict evidence`, the newest 21 days offered each
run after the snapshots and tables, with what is left of the push's 45 seconds less a
10-second margin, or not at all with under 15 left: kind `labels` key `read-<day>`,
`trials` and `audit` keyed by the day): `rows/<day>.json` (the alerted districts' rows:
label, why, tier, market, lists, first slot, its healthy share, `after`, `unplaced`; and
every district the map lit no school), `trials/<day>.jsonl`, `audit/<day>.json`,
`hand-audit/` and `summary.json`. A labeled day is frozen. A run labels at most 5 days,
oldest first (the morning record starts on Oct 25, 2026, so a first run at an
early-November landing has about 8 to 10 school days to take in, two runs; the rest wait
for the next runs), and reads the morning record and the change log once however
many days it labels. Public, on the live host: `predictions/read-audit.json` (`ReadAudit` in
`pipeline/snowlight/schemas/stats.py`): per day and class, the districts alerted, covered,
read by tier, named, lit, unnamed (and of them read through a list with unplaced rows),
unknown and not read by why (`thin_list` is `thin_station`), the median healthy share, and
the trials and hits per tier. No chance, no level, no list. A day the published audit holds
is never labeled again and never dropped or rewritten, even when the Actions cache lost the
record (a warning says so; the evidence store keeps the day). A published audit that does
not read (a schema change, a broken write) stops the step with an error and labels nothing,
since the days it published could not be told apart; so does a host with no audit once the
record has published one (`reads/published.json`: a wrong prefix or a listing glitch is
never taken for a first run, which would relabel and drop published days). A day is marked
`added` just before its files are written, so a step cut off between the two still saves
the cache.

**The coverage files** (committed, codes and counts only: county FIPS, NCES LEAIDs, the
station ids already public in `config/sources`, capture counts and the closing-size values'
row counts; no date, no name, no text; lead rulings B1.7 and C3). Schema 3:
`data/predict/read-sources.json.gz` holds each county's proven lists, every list's populated
archive captures of any day (the `thin_station` gate) and the row counts of its closing-size
archive days only, one value a day, that day's largest closing-size capture (the size gate's
reference and tier B's captures); `data/predict/audiences.json.gz` each list's districts by
the archive's audience rule (listed on 2 local days), keeping only the pairs last listed in
the current or previous season, from Aug 1 of the season before the build (lead ruling C4,
`--as-of`), with no dates. A file of another schema is refused, never read as this one.
Both are built by `predict read-sources` from the stations' coverage, a match of the whole
archive and the archive's weather classes (under the heavy lock; the Oct 31 17:22Z build,
`--as-of 2026-10-31`, took 1 min 13 s with 4 workers). That build: read-sources holds 2,864
counties, 374 proven lists and 578 lists with 2,896 populated captures, of which 293 are
closing-size; **5 proven lists have 5 closing-size days** (7 had 5 closing-size snapshots in
schema 2: two of them, gray-koln and nbc-owned-kxas, had two snapshots of one storm day);
18,118 bytes. Audiences holds 71 lists carrying 1,884 districts (2,389 pairs) in 6,490 bytes;
the season bound dropped **3,211 pairs** last listed before 2025-08-01 (the archive's last
listing day is 2026-08-13), and 2,168 districts no kept pair carries. It also holds its build
season, a season code (`"season": 2026`, the year of the season's Aug 1; review R6-S4): its
pairs are those of that season and the one before, so from the next Aug 1 (2027-08-01) the
step reads none of them as tier A, logs a `::warning::` and keeps reading tier B, until the
file is rebuilt with `predict read-sources --as-of <day>` each Aug 1 (the season code was
added to the Oct 31 build's file; its pairs are unchanged).

Of the 18,227 deployed districts (`r6/coverage_by_region.out` and `r7/cond4.out` in the
build notes), 1,884 (10.3%) are tier A (22.2% before the season bound), 448 (2.5%) through
two lists or more; 1,836 (10.1%) have a proven county list with 5 closing-size archive days
(tier B from the first run); 3,212 (17.6%) have one or the other (29.1% before).

**What condition 4 allows** (review E-R6-1; `r7/cond4.out`). Condition 4 counts only counted
days as recent, so **before a list's first counted day no district is read through it
alone**: 0 districts are read peer-free until warning mornings come. Until then a district
is read only through a second candidate of the same market that read whole too: **785
districts (4.3%)** have a same-market pair of tier A or B candidates (Northeast 12.7%, Ohio
Valley 5.7%, South 1.5%, Upper Midwest 2.3%, Southeast 0.9%, Northwest 0.7%), and under the
round-7 rule (each candidate with 5 captures, and a thin one only beside a peer that
vouches) **502 (2.8%)** (Northeast 8.5%, Ohio Valley 4.3%, South 1.3%). The 1,836 districts
(10.1%; Northeast 43.2%, Ohio Valley 4.3%, South 1.3%, no other region) with a list of 5
closing-size values are the **non-thin coverage**: they read with no second list only within
14 days after that list's counted day. The run's log line gives how many lists have a
counted day in the 14 days before (`<n> lists with a counted day in the 14 days before`),
the live peer-free reach (round 5: 12.4% non-thin; with every archive capture counted, round
4, 38.1%). Lead ruling C1 accepts low coverage: it never blocks a chance, since L3 serves the
class level with zero label counts.

**How coverage grows over the season** (reviews E-R5-3 and R6-S1; `r7/cond4.out`, the
archive's seasons 2015-2025 as stand-ins, codes and counts only). A day counts only for a
list that already has 5 captures, and only counted days add captures, so **a list with under
5 archive captures never gains a counted day and is never read** (311 of the 374 proven
lists): that is lead ruling C2 read literally, and it is kept, since counting a live day
for such a list on the other checks alone would need its own label-truth argument. A list
with 5 captures and a thin reference counts a day only beside a market peer that vouches
(`PeerVouch`), so a list alone in its market, or among thin lists only, never grows either.
Upper bound under both barriers (every weekday with 3 or more of a list's districts under a
warning-or-above class a counted day, every peer reading whole): the lists with 5
closing-size values reach **5 to 8 by Dec 15** (median 6) and **5 to 8 by Jan 31** (median 8),
against 5 now (round 6 gave 7 to 39 and 33 to 107 without the barriers). Requiring 3 of its
districts closed or delayed in the archive's own labels gave 5 by Dec 15 in every season
(`r6/growth.out`). **Freshness after a counted day** (upper bound, same seasons): a counted
day keeps a list fresh for the next 14 days, at most 10 school days; Nov 1 to Dec 15, 0 to
10 lists were ever fresh (median 2), for a median of 0 to 11 school days each (at most 15 of
29 to 31), and the advisory district-days a fresh list of 5 closing-size values reads with
no second list number 0 to 996 (median 60; 0 in 5 of 11 seasons). Each run that labels a day
logs `counted live days through <day>: <n> days of <k> lists; <m> lists with 5 closing-size
values, archive and live (lead ruling C2), <t> of them tier B; <f> lists with a counted day
in the 14 days before`, which the first weeks measure.

**The size reference's spread** (review R5-S3; `r6/s3_ratio.out`): the 5 lists' reference
(median) against their largest closing-size value: abc-owned-wabc 32 of 239 (0.13; days of
14, 27, 32, 74 and 239 rows, five different days, so one value a day does not lift it),
nbc-owned-wbts 217 of 588 (0.37), nbc-owned-wvit 480 of 853 (0.56), nexstar-wdaf 168 of 263
(0.64), scripps-kshb 98 of 128 (0.77). On a storm morning a wabc read of 16 rows or more
passes the size gate. Counted live days (each the day's largest read, at least half the
reference as it stood) raise it as storm days come; the first post-landing storm days
measure each list's live values against its archive ones.

While either file is absent `read-labels` labels nothing and freezes nothing (a day labeled
without them would be frozen `not_covered`), and says so.

On Oct 27-29 the five advisory district-days give `not_covered` with the committed files
(5305020 twice, 5308430, 3000654 and 3009510: no list carries them in the archive audiences,
and their counties' proven lists have under 5 closing-size days; `r6/oct27_29.out`). That
rests on the coverage files only, so it holds whatever the lists read those mornings, unless
a list lit one of their schools on 2 live days before (the live audience); the first run
confirms it. The round-4 docs gave Stehekin `health_unrecorded` from a SYNTHETIC window;
that was a prediction, not an outcome.

**Lead rulings (Addendum B1, Oct 30, and Addendum C, Oct 31; decided conservatively: when in
doubt a read does not label a district open).**

1. Closing-size captures set the size gate's reference (B1.1), by one test for the archive
   and the live record (C1, C2; `closing_size`): the list's own rows named at least 3
   districts under a warning-or-above class. C1 confirms the archive rule as built (rule
   (a): warned on the capture's local day or the next) and rejects counting advisory-day
   captures (a') and taking short medians as thin (b): a quiet-day or advisory-day size is
   not a storm-day size, and a weak reference lets a truncated storm read label unnamed
   districts open. Low tier B coverage is accepted; it never blocks a chance, since L3
   serves the class level with zero label counts and coverage grows over the season from
   counted live days. C2: a live day counts (as a closing-size capture, a reference value,
   a `thin_station` capture or a recent day) only when the list's own read that day passed
   every check, was not stale and itself named 3 warned districts our map lit; that our map
   lit 3 warned districts the list carries is not enough. The critic's probe (a list with
   four stale 1-row days) gives `not_covered` or a thin reference, never tier B (tested).
   The archive keeps one value a closing-size day (review R5-S3), as the live side does.
2. A thin reference (under 5 closing-size values) reads on a storm day only beside the
   longest market peer whose read vouches for its length (at least half of it; review
   R5-S1) by the one peer-vouch rule the read and the counted days share (`PeerVouch`,
   review R6-B1: never a thin, short, partial, stale, unhealthy or district-site peer), and
   an empty read of it never; otherwise `small_capture`. The ruling allows named labels from such a read; the rule takes none,
   so the read set stays outcome-blind.
3. `stale_populated` as above; populated lists of old rows, on any morning, are refused
   under the same reason.
4. The capture unit: a live day counts toward a tier B list's 5 captures only when it is a
   counted day (C2). The station gate (`thin_station`) counts the archive's captures of any
   day and counted live days only; a live day with a populated read that was not
   closing-size by the list's own rows no longer counts there (until round 5 it did).
5. G1 tier B also needs 5 distinct dates (B1.5). C5: the G1 output reports tier B's by-date
   mean against 0.7 as a diagnostic, `met by trials, not by date` when it is under, until
   20 tier B lists exist (the larger of the lists tier B as of the run and the lists the
   season's tier B trials come from; review R6-S3); from then on G1 tier B needs it too.
6. The hand-audit route is L4's.
7. The coverage files are committed, codes only; no owner approval is needed (B1.7). C3:
   the closing-size captures' row counts are numbers, not text, and are kept; no dates,
   names or list text. C4: the audiences keep only the pairs listed in the current or
   previous season (seasons begin Aug 1); older pairs are dropped at build time, so the
   file holds no dates. The build logs the number dropped (above).
8. The 16 MB morning-folder valve risk is accepted as documented in `docs/live.md`; the real
   storm-day sizes are measured after landing, and `morning.py` does not change here.
9. Supply: the k about 26 posterior rests on the prior through most of November in about
   half of seasons. Under the C2 and C4 files and condition 4 it does so through November 20
   in **8 to 9 of 11 seasons** (review E-R6-2; the two-list bound below). On the archive's
   seasons 2015-2025 (every list read whole and healthy: upper bounds; `r7/cond4.out`,
   `r6/supply.out`, `r6/trials_expected.out`), before any counted day a district is read
   only through a same-market pair, tier A included (condition 4): its advisory
   district-days of Nov 1-20 reach 26 in 3 of 11 seasons and 300 in 2 of 11 (0, 0, 1, 526,
   324, 1, 0, 251, 12, 0 and 16 district-days), and under the round-7 peer-vouch rule 26 in 3
   of 11 and 300 in 1 of 11 (323, 145 and 196 in 2018, 2019 and 2022, none in the other
   seasons). Two whole lists of 5 closing-size days reach 26 by November 20 in 2 of 11
   seasons and 300 in none. The round-6 figures through any list with 5 closing-size days (26
   in 5 of 11, 300 in 3 of 11) and through any tier A or B list (26 in 8 of 11) left
   condition 4 out and are superseded. Once warning mornings give counted days, a fresh list
   of 5 closing-size values reads with no second list (above: 0 to 996 advisory
   district-days Nov 1 to Dec 15, median 60). Alaska's 2 healthy mornings in 5 change none of
   these. The expected tier B co-listing trials by December 15 reach 20 in 1
   of 11 seasons at the prior's central rates (4 of 11 at the band's high edge) and never
   from 5 dates; 6.3% of the (district, list) pairs in counties with two such lists are tier
   A pairs, whose trials go to s_A and are not counted there. Counted live days add lists as
   warning mornings come (above). The served number stays the class level's prior-based
   value until labels come (Addendum B2), which is correct, never stale.

## Each district's own record (each-school P2a1: a record, nothing served)

The owner's ruling: each district's own record, whether it tends to close early or hold out,
is the spine of the prediction. The record starts here, from every live school morning. **It
changes no number:** no pass, refit or published file reads it (a test holds every serving and
learning module to that), and nothing is published.

**The job.** `.github/workflows/each-school-record.yml` (workflow `each-school record`), once a
day at 18:43 UTC, on its own concurrency group, outside the serving chain (predict.yml is not
touched). It restores the read labels' record (the predict chain's `predict-reads-` cache) read
only and saves no cache of any kind (setup-uv's own cache is off, since the repository's cache
room is shared with the predict chain's); a run whose restore missed writes no live morning
and says so (the past records' step, below, runs either way). It reads the deployed directory as the serving pass does and each day's timeline and the
day index from the live host's public files, then runs `snowlight predict each-school record`
(`snowlight/predict/record.py`): every labeled day the evidence store does not hold yet (the
newest 10 a run; the older ones are counted and wait) whose map is known for good becomes one
record day, kept in the store's `record` kind (only this workflow may write it) and never
written again. A day whose timeline (or the previous school day's) is not final, answers an
error, or is missing while the day index lists it, waits; so does a day of another directory or
whose read day does not read (only the error's kind is logged). A missing timeline means the
map lit nothing only once the index, written after the day was over everywhere, does not list
the day (labels' own rule). A day still left 7 days after the newest labeled day is a
`::warning::`. It then writes `out/internal/predict/record.parquet` from every kept day but the
take-back days and rows (`learn.excluded_days`, `learn.excluded_rows`), in the runner only. One
log line a day says its rows by call, how many came from the read labels and how many from the
map alone, the weather days, those for a stated cause that is not the weather, the days after a
closing, the read calls the 09:30 map does not give, and the fit-usable rows.

**A row** is one district's morning: codes, ids, counts and times only (each day's bytes are
checked before they are offered, and the store checks again). A read row's market is kept as a
code (`m` and 12 hex digits of the sha256 of the registry's market text), never its name.
- **Which districts.** A district whose read row is labeled `no_school` or `delayed`, or
  `unnamed` while the map lit none of its schools at 09:30 or later that day, is a *live read* row:
  `source_complete` true, `closings_only` false, scope whole. Any other district the map lit
  closed, remote or delayed at one of its eligible schools at 09:30 is a *live map* row:
  `source_complete` false, `closings_only` true (the map shows what lists named, so a district
  it did not light is not known open). That takes in every no-alert closing, every closing no
  list read whole, every closing for a stated cause that is not the weather, and a district a
  read called `unnamed` while the map lit it (its label kept in `read`). A district the map lit
  only after 09:30 is a live map row too, its call from the day's last change, `agrees` false,
  and never a weather day.
- **The call.** `closed`, `remote` (every school lit no school was remote), `delayed`, or
  `unnamed` (a read list did not name it; never written `open`, since a list misses closings
  at its sensitivity). It is read from each school's status at the read window's end
  (`labels.read_until`, 09:30 local), not the day's last change: lists clear their rows in the
  afternoon (every one of Nov 4's 27 statuses was taken back after 13:00 local), and a status
  taken back before 09:30 counts as none. An early dismissal is no morning call. A read row
  takes the 09:30 map's call when it is of the label's kind and whole (`agrees` true); else
  (posted after 09:30, or changed later) it keeps the label's kind of call with `lit`, `cause`
  and `reasons` from the day's last change, `agrees` false, and is no weather day. Every row
  carries `map_call`, the 09:30 map's own call for any reason and of any scope (`null` when it
  lit nothing), so a row that does not agree shows both. `taken_back`: a school lit with a
  morning call at any change of the day shows no status at the day's end.
- **Class** at the read day's snapshot: `advisory`, `warning` (warning or above, tropical
  included, as the serving classes name them), `cold`, `none`, or `unknown` (the read day holds
  unclassed districts and this one has no row there); the class number and situation beside.
- **Day after.** `after`, the flag a page filters on, true to the map: on the previous school day
  the map lit no school (closed or remote, any reason or none) at at least the no-school share
  of its eligible schools at 09:30 or at that day's last change (a closing posted after 09:30
  is a closing), or its read row that day was labeled `no_school`, or `after_weather` is true
  (a closing for the weather is a closing; the row model refuses `after_weather` true with
  `after` not true). `after_weather`: labels.py's
  flag, for the weather only, which the situations use; `situation` is made from it. Either is
  `null` when not known (no previous map: the host holds no timeline of a day older than every
  day its index lists; or no previous read day), and `situation` is then `null` for a class with
  an after situation.
- **Cause and weather days** (owner ruling, Nov 13: every real closing is shown with its
  reason, and the snow-day prediction never learns from a closing that is not for the
  weather). A school's reasons are read at every change of the day with a morning call, not
  only at 09:30: a status naming no reason at 07:00 and a power outage at 10:00 was a closing
  for a power outage (Oct 26 2026 held same-status reason changes). `cause` is `named` and
  `weather_day` false when any of the district's eligible schools names a cause that is not the
  weather (heat, a power outage, any code above 7) with a morning call at any change of the
  day. Otherwise `weather_day` is true only when the schools lit for the weather at 09:30 (a
  weather reason named, or none named on an alerted morning: labels.py's rule) reach the call
  on their own by the label rule's shares; `cause` is then `weather` (a reason named) or `any`
  (none named). Else `cause` is `weather` when only weather reasons are named (a tropical
  reason on a day that is not tropical), else `any`, and `weather_day` is false. A read row is
  held to the same rule, whatever its label. `reasons` keeps every code the district's schools
  named with a morning call that day. The row model
  refuses a weather day with a `named` cause, nothing lit, no morning call, or no agreement.
- **Fit use.** `weather_day` is not a fit filter. `fit_usable` is: `source_complete`, scope whole,
  `agrees`, no `named` cause, not tropical, `after` false and `after_weather` not true, nothing
  taken back, and a weather day or `unnamed` (spec rules 6, 6b, 10 and 13, as far as the rows
  can say; held-out checks and the hand audit come on top). The row model refuses any other
  value.
- **Scope**: `whole` when the label rule's shares give the call, else `share` (`lit` of
  `eligible`, the district's deciding schools). Also kept: the read row's tier, market code,
  list ids and first slot, its label and why when it did not decide the call, and `tropical`.

**Gate.** None serves: the record is evidence only. No learned value, served chance or published
byte changes (the live score's sha256, the golden files, the storm drill's lines and the alerts
digest are unchanged). Its weather fields (observed snow, `snow_seen`) come with P2a2; what a
page shows comes with P2e.

## Past records (each-school P2d, R1 Kentucky: a record, nothing served)

Public state records of past school days give a district's record the winters the live map
never saw. They are written into the same record as their own coarse kind, `past_records` (a
page may say a day was seen live by us or comes from past records, never which agency's file:
LR8). **They change no number:** no pass, refit or published file reads them (the same test
holds every serving and learning module to that, `state_records` included).

**The files** (`pipeline/config/state-records.yaml`): each by URL, the page that links it, fetch
date, size, SHA-256 and parser version. Kentucky's Department of Education school calendar page
gives, by plain GET:
- the **Amended Calendar Summary** of 2024-25 and of 2025-26 (one row per district): its
  dated weather days (code `W`: days missed for the weather and made up), dated illness (`I`)
  and district-wide emergency (`D`) days, its count of at-home NTI days used (`N`, not dated),
  and its own calendar (first and last student days, every dated day off);
- the **Five Year Weather Trend**: each district's weather make-up days per school year,
  2020-21 to 2024-25.

**The step.** `snowlight predict each-school past` (`snowlight/predict/state_records.py`), the
last step of the `each-school record` job, whether or not that run had read labels. A state
whose record keys the store holds already is not fetched again. Otherwise each file is fetched,
refused unless its size and SHA-256 are the pinned ones (a changed file needs a reviewed pin),
read (the summaries by column header, never position; the trend by a small reader of the PDF's
text runs, a page's content streams joined in order), checked, and its keys offered once:
`past/<file id>/v<edition>/days` and `past/<file id>/v<edition>/counts` in the `record` kind.
The record is append-only and a key is written once, so each file's rows carry its reviewed
`edition` and the SHA-256 of each key's bytes is pinned in the config (`written`): a build whose
bytes differ from the pins (a parser, model, map or exception drift) is refused and warned of,
never written. A reviewed change to a file's rows bumps its edition and its pins and writes new
keys beside the old; the record job reads only each file's newest edition, and a past key whose
name or rows do not read is warned of and left out, never the whole record. A state that fails
any check writes nothing and is warned of. The record job's `record.parquet` then holds the past
rows beside the live ones (the columns a past row lacks left empty, plus its `code`), and
`record-counts.parquet` the yearly counts, both in the runner only.

**The written map.** `W` (Weather Day) becomes a dated row: call `closed`, cause `weather`,
`weather_day` true, scope `whole` (the district's own calendar), `closings_only` true and
`source_complete` false, since a day not listed is not known open (an NTI day at home is not
dated, and a weather day not made up is removed from the amended calendar), so it is never
fit-usable (spec rule 6; rule 9's statewide slope is a serving piece's own filter). Its class is
`unknown` until a backfill or P2a2 fills it (LR14): counted in the step's lines as unknown, and
never fit-usable. Its day-after flag comes from the district's own calendar in the same file:
`true` when its previous scheduled student day is a listed `W` (`after_weather` true), `I`
(`after_weather` false) or `D` day (`after_weather` not known); otherwise not known (that day
may have been an NTI day). `N`, `I` and `D` are kept as yearly counts only. Every count stays a
count, never spread into dates: `W` for 2020-21 to 2023-24 from the trend and for 2024-25 and
2025-26 from each summary; `N`, `I` and `D` for 2024-25 and 2025-26. COVID years (2020-21 here)
are kept and flagged `covid`; a district-year with a `D` day is flagged `disaster` (spec rule 8).
`D` is counted from its dated days: the file's own `D` total reads 0 in 11 of the 12
district-years that list `D` days (the twelfth, 8 days, agrees).

**What `W` means, and the days it carries that are not the weather.** A `W` count is the
weather days a district *made up*: a weather day not made up is removed from the amended
calendar, so it is not a count of weather closings. And the state's weather code can carry a
closing for another cause. A review on Nov 14 2026 checked three windows of the dated years
against each district's own notice and local news: every `W` day outside December to
mid-March; every `W` date held by three districts or fewer; and every `W` day from 2025-02-03 to
2025-02-14, the week a wave of flu and other illness closed many districts. `W` days held by
four districts or more inside December to mid-March (the big storms) were not checked one by
one. The review writes two lists in the config:

- `not_weather`, a closing for another cause: 5 days (Jefferson County, 2025-11-05, a
  shelter-in-place order after an aircraft crash nearby; Bullitt County, 2025-08-19, a city
  water main break, and 2025-02-05 to 02-07, closed for illness in the flu wave). Such a row
  keeps the state's code `W` but has cause `named` and is never a weather day (LR12), and the
  next school day's day-after flag reads it as a day off for a named cause.
- `unconfirmed`, a checked day the review could not tie to the weather for that district (no
  notice or report found that ties it to the weather): 42 days, 29 of 2024-25 and 13 of 2025-26.
  Such a row keeps the code `W` with cause `any` and is never a weather day either; the next
  school day's day-after flag reads it as a day off of a cause not known (its `after_weather`
  is unset, not false). A later review that ties one to the weather moves it out in a new
  edition. Letcher County's 2026-02-12 and 13 are here, not in `not_weather`: the district
  closed with no water after line breaks drained the town's tanks, and reports tie the breaks
  to the freeze and thaw, so the record does not claim another cause. One of them may be the
  state's own year slip: Jackson County's 2026-01-23 is the only `W` that day, and its 2024-25
  row lists 2025-01-23 and 01-24. The row stays as the state lists it.

The other checked days were tied to the weather (the Helene windstorm and its power cuts of
2024-09-27 to 10-02, the first snow of 2024-11-22, the high water of 2025-02-06 in the
northeast, the snow of 2025-02-11 and 12, the February and April 2025 floods, the snow of
2025-11-10 and 11 and of 2026-03-17). A year's `W` count stays the state's number, and its
`not_weather` and `unconfirmed` say how many of those days each list names, so the weather days
known are `days - not_weather - unconfirmed`. An undated count (the trend's years) cannot be
checked: both read `None` there, never `0`. A listed day the files do not list, or a day in
both lists, refuses the state.

**Internal names.** The past rows' fields `source_kind`, `source_complete` and `sources` follow
the live record rows'. They stay in the evidence store and the runner's `record.parquet`
(neither is published); the published shard (P2e) maps them to its coarse two-value `seen`
field (seen live by us, or from past records) and never carries these names (LR8).

**Ids, never guessed.** The state's three-digit district number is digits 7-9 of the NCES
`ST_LEAID` (`KY-CCCddd000`), written once into the config as a number-to-LEAID table from the
CCD LEA directory 2024-25. 171 of the files' 172 numbers map to a district of the directory; 606
(the Model Laboratory School, whose CCD LEA is an education agency of another type and not a
district of the directory) is listed and not matched. A number in neither list refuses the
state.

**Checks** (each refuses the state): every summary row's `W` and `I` counts equal its dated
days; the trend's 2024-25 counts equal the 2024-25 summary's in every row (172 of 172); every
date reads and lies in its file's school year; no date comes twice in one cell; no district
number comes twice. A `W` day that
is not a student day on the district's own calendar is listed and not written (4 of 1,603
mapped: three of Green County's, in May 2026 after its last student day, and one of Hardin
County's); its yearly count stays the state's.

**What it holds** (fetched Nov 14 2026, edition 1): 817 dated `W` rows over 143 districts in
2024-25 (785 weather days, 3 another cause, 29 unconfirmed) and 782 over 148 in 2025-26 (767
weather days, 2 another cause, 13 unconfirmed), so 1,599 rows, 1,552 of them weather days and
643 the day after a day off school; and 2,052 yearly counts (`W` 817 and 786 days in the
summaries' years, of them 3 and 2 not the weather and 29 and 13 unconfirmed, and 1,072 over
2020-21 to 2023-24 in the trend's; `N` 1,351 and 1,328; `I` 14 and 11; `D` 21 and 9).

**Gate.** None serves. No learned value, served chance or published byte changes (the live
score's sha256, the golden files, the storm drill's whole lines and the alerts digest are
unchanged). What a page shows of them comes with P2e; whether they may move Kentucky's numbers
is a serving piece's own gate (SPEC r5).

### New York's Schedule A-8 (records-ny, edition 1: shadow only, nothing served)

**What it is.** New York's state education department sent, on request, the yearly exports of
its Schedule A-8 state-aid form for claim years 2011-12 to 2026-27 (16 files). By the state's
own directions a district fills in the form only when its schools fell short of the 180 days
the state requires because of an extraordinary condition (bad weather is one), or when an
emergency was declared. It lists those closing days and a reason for each. So its rows are the
**emergency closing days the district reported to the state**. Whether a district that files
lists every closing of that year, or only the days it claims, is not measured.

**What it cannot say.** It never lists an open day, so its rows are closings only and never
complete, and none is fit-usable. It cannot say who holds out: a district that never filed may
have held out, or may have had spare days in its calendar. Read as a tendency it would mark
every filer a closer, so it never enters the district's own fit (closings-only, residual
sources never do), no New York arm is registered, and its yearly counts never feed `tau`. A
page line may give, for a school year, the emergency closing days the district reported to the
state; it never says "closes early".

**The rows.** Each dated slot is a `PastDay` (call `closed`, class `unknown`) with the form's
reason as its code: `WX` (the weather, the only weather day), `SOE` (a declared emergency,
cause `any`: it names no cause), `ELEC`, `WATER`, `HEAT`, `BLDG`, `THREAT` and `CHEM` (named
causes), and `NONE` (no reason given). Its scope is `whole` (the whole district), `share` (named
buildings; the building's text is never kept) or `unknown`, read from the building cell as a
class of generic words, never by a name. A whole-district head (the words before any ` - ` or
`(` note) is a reviewed phrase (`WHOLE DISTRICT`, `DISTRICT`, `DISTRICT WIDE` in any spelling of
the join, `ENTIRE DISTRICT`, `WHOLE SCHOOL DISTRICT`, `ALL`, `ALL SCHOOLS`, `ALL BUILDINGS`;
`DISTRICT` misspelled by one letter reads as `DISTRICT`), a cell led by `WHOLE` or `ENTIRE` and
`DISTRICT`, or a cell ending in a district-kind word (`CSD`, `UFSD`, `SD`, `CCSD`, `SCHOOL
DISTRICT`) with no building word before it (`SCHOOL`, `ELEMENTARY`, `MIDDLE`, `HIGH`,
`BUILDING`, `PS` and the like). It is `whole` when every word after it is a reason (a declared
emergency, an election, the weather, a lost utility; the last word may be cut by the cell's
width), and `unknown` when not: a note such as `EXCEPT`, `ONLY`, `BUT`, `NOT`, `PARTIAL` or a
building may say a part. A blank cell, the form's own label words only (`SCHOOL/BUILDING`), or a
reason written in the cell with no building before a note is `unknown`; any other text is
`share`. A `share` of a district the pinned directory lists with at most one open school (the
config's `one_school`, 102 LEAIDs) is `unknown`: its cell names the district's one school, never
a part, and the directory is one year's, so it never says `whole` either. A date its row lists
twice with another reason or building class refuses the file. Its day-after flag comes from the
same file's written days only (New York sends no calendar). A `YearCount` is written only for a
district, school year and code with a day: not filing is not zero closings. Each file holds the
school year before its claim year. Held and counted, never written: a date outside that school
year (the 21 early entries of the 2011-12 and 2012-13 files and one district's repeated date in
the 2025-26 file, 24 entries), a weekend (5), a day that is not a school day by the default
calendar (13 late-June days, after June 15), the one New York City entry (its code is never
spread over the city's 33 LEAs), and a date its own row already lists (6).

**Ids.** The form's six-digit code is the first six digits of the 12-digit BEDS code NCES
writes as `NY-<BEDS>` in `ST_LEAID` (a district's ends `0000`; digits 7-8 `86` are charter
schools), written once into the config as a code-to-LEAID table from the pinned CCD 2024-25
school directory: 686 of the files' 701 codes map, 203 of the 204 with a date. Codes are never
matched by name.

**What it holds.** 524 dated rows over 194 districts (271 weather days; scope `whole` 439,
`share` 55, `unknown` 30) and 299 yearly counts, over 32 keys (both keys of each file; the
2012-13 and 2013-14 files write none, so their four keys are empty bytes, pinned to the SHA-256
of empty bytes).

**The route.** The files have no URL. The config pins each one's size and SHA-256 (`received`,
the date they came, never a person or a request number) and the SHA-256 of every key it builds;
the files and the built keys stay outside the repository. A received file is read only with
`--files` (a local dry run), never fetched, so the workflow's past step says in one line that
New York's keys are not written, and writes none of them, until a reviewed route into the store
exists (no new secret: lead ruling RN1). `dated_public` is false for New York: a later published
shard shows it only as yearly counts or plain lines, never as dated rows. Lines that may reach
a public log hold counts, codes and file ids only, never a district code next to a date.

**Gate.** None serves, and nothing reads them yet. The shadow's two arms read no New York row
(M5o learns from archive and live rows; M5y reads only Kentucky's `W` rows), so every shadow
line, every public file and the frozen day are the same with them as without
(`test_new_york_past_rows_change_no_shadow_line`,
`test_ny_past_rows_in_the_kept_record_change_no_served_or_published_byte`).

### Missouri's school calendars (records-mo, edition 1: past days only, no chance moves)

**What it is.** Missouri's Department of Elementary and Secondary Education sent, in answer to a
public records request (2026-11-19), one workbook (`mo-dese-calendar-2026-11-18`, received, no
URL, pinned by size and SHA-256 in `state-records.yaml` and read only from `--files`; it is
never committed). For every public district and charter (an LEA) it lists each day lost to the
weather, each day of school at home and each make-up day, dated, for the school years 2016-17,
2017-18, 2018-19, 2024-25 and 2025-26; and yearly hours per building for 2019-20 to 2023-24 (no
dates; `-100` there is a placeholder, read as missing).

**What each kind means** (the file and the department's own rules page): an *Actual Weather Day*
is a scheduled day lost to the weather; 0 hours attended is `closed`, more than 0 is a short
day (`short`: school met, so it is a day with school and never a late start). An *Actual
Weather Make-up Day* is a day added to make up hours: school was held, never a closing. An *AMI
Day* (Alternative Methods of Instruction) is school at home (`remote`, no school in the
building). A *Half Day Indicator* `A` or `P` marks the morning or afternoon session of a half-day
pre-K or kindergarten program, not a short day: those rows are left out. The department's codes
01 (school not in session), 12 (other exceptional or emergency circumstances), 13 (inclement
weather, other) and 14 (make-up, other) are **not in the file**: a weather closing filed under
code 13 would have no row and be read as open. The lead asked the department on 2026-11-21
whether any code 12 or 13 days were left out; until it answers, "school held" on a day with no
row rests on that answer (LR-7).

**The derived files** (lead ruling LR-6; `snowlight/predict/state_records_mo.py`, `snowlight
predict each-school past --state mo --files <folder> --derive pipeline/data/records/mo`), each
committed gzipped and pinned by the SHA-256 and rows of its uncompressed bytes, with the raw
file's own SHA-256 in the config's `provenance`: `mo-days-ed1.csv` (`leaid,date,call,scope,
weather`, 26,265 rows: every mapped LEA's dated district day with a row, `weather` 1 when a
weather row is among its rows) and `mo-counts-ed1.csv` (2,784 rows of yearly hours). LEA ids,
dates and letters only: no name, no building code, no hours by day, no person. The roll-up: a
district-wide row decides; with building rows only, the LEA's deciding schools (its open CCD
2024-25 schools that are not charters, all of them for a charter LEA) decide by the label
rule's shares (half or more with no school: closed or at home; half or more with no school or a
short day: short; at most 1 in 10: no call, `N`; between: some, `P`, left out). Ids by the
written rule only: the file's code is the CCD `ST_LEAID` after `MO-`; 561 of 571 codes map, 10
charters with no CCD 2024-25 school are listed, never matched.

**The open-day rule** (`snowlight/predict/open_days.py`, rule 3: spec RECORDS-MO r2 section 3
with LR-1). A school day with an alert by 9 PM the evening before (the class history's, a
charter LEA's from all its schools: `weather-charter.parquet`, MO-3) that the file does not list
counts as a day with school only when every test passes; each only removes days: a weekday and
school day of the default calendar of a complete year; not Thanksgiving week, Martin Luther
King Jr. Day, Presidents' Day, Good Friday, Easter Monday, Veterans Day or its observed day; the
Monday after Thanksgiving week and the Tuesday after Martin Luther King Jr. Day and Presidents'
Day only with a row that week (LR-1); December 15 to 31 only with a later December row, January
1 to 12 only with an earlier or same January row; March 1 to April 20 only with a row that
week; in a year of 6 or more lost days (closed, at home, short or some; never a make-up day) a
weekday with no lost day all year is a four-day week's day off, and under 6 every Monday and
Friday is left out; a year with no weather row gives none; and the **isolation guard** (LR-1):
a day with no row before a no-school next school day (read past the fixed days off, so a
Friday before Martin Luther King Jr. Day reads the Tuesday after it) is left out when 80% or
more of at least 3 county peers, or of the districts near it, had no school that day, and
**whatever its next day** when 95% or more of at least 10 of either had none. A peer is every
other district of the group with an alert that day: one with a row by its call (closed or at
home, no school; short or a make-up day, school), even when its own record leaves the day out
as an advisory day after a day off, so the second day of a storm reads every district closed
again; one with no row counts as school only when the rule counts its own day as school. The
guard runs until no more days are left out, so a day it leaves out is never another district's
peer with school (with nearly every district near it
closed, a day the file does not list is far likelier a closing it does not hold: the storm
warning of February 12, 2025, when 188 of 193 districts near two KC-metro districts had no
school). A day with a row is decided
by its row, so **a make-up day held on an alert day counts as a day with school**. An advisory
day right after a no-school day is `advisory_after`, left out of the advisory record. On the
real files: 8,373 kept alert days; 91 isolated (19 in KC metro; 51 by the first arm, 40 more by
the second: 26 advisory, 9 storm warning, 5 cold days); left out among others 17,404 days
outside the complete years, 1,314 advisory days after a day off, 787 winter break, 697 days in
years with no weather row, 494 MLK Days,
445 spring break, 378 Good Friday or Easter Monday, 263 Veterans Day, 248 Mondays or Fridays of
few lost days, 220 four-day-week weekdays, 138 break edges, 109 Presidents' Days.

**Which days the record counts**: school days with a winter alert out by 9 PM the evening before,
without an advisory day right after a day off. In the January 2025 storm week most KC no-school
days were days after the storm with no alert the evening before, so they are not in the record; a
"day after a storm" habit is a later piece.

**The complete records** (`snowlight/predict/habit_record.py`, `mo-record-ed1.csv`, built with
`--derive <folder> --record-from <labels folder>` from the day file, the labels run's
`weather.parquet` and `weather-charter.parquet` and the newest zone-county release for each
county's forecast office): per LEA and kind its days, no school (and at home among them), short
days, `same100` and complete winters, counting only days on which at least 5 districts near it
had the same kind of day (`HABIT_NEAR`, so no day rests on one or two districts; 94 days had
fewer, and the 2 Missouri LEAs of the Quad Cities office have no row). 1,522 rows over 556
LEAs: advisory 556 (521 with 5 days or more; verdicts: 5 close easily, 3 hold out, 513 about
like most), storm warning 533 (113 with 5 or more: 112 about like most, 1 with no verdict as a
holds out on 1 day with school), cold 433 (none with 5). KC metro (52
LEAs, all in the EAX area): 51 with 5 or more advisory days (Raymore-Peculiar R-II tends to close
easily: no school on 8 of 11 when the districts near it had none on about 2 in 5; the other 50
about like most) and 46 with 5 or more storm warning days. At `same100` every verdict equals the
verdict at the exact share (0 of 1,522 differ). The standing file carries them as `record_full`
(`[unit, no school, home, short, days, same100, winters]`; about 51 KB raw and 9 KB gzip for
Missouri), read by the school pages' "Past winters" only (docs/school-pages.md), which gives the
counts and no verdict: no pass reads them for a chance and the published chance does not change
(LR-9; the own record's KC gain stays in shadow, MO-6).

### The day after a winter closing, by the forecast high (Dec 25, 2026: served, as ruled that day)

A school day with no alert right after a day with no school under a winter alert says a chance that
follows that morning's weather, in every state. Until Dec 25, 2026 every such day said one number, 32%,
on a thaw and on a freeze alike.

**The rule** (`config/predict.yaml` `model.day_after_high`, `snowlight/predict/after_high.py`). `H` is
the National Weather Service grid's forecast high for the day, in whole degrees F, as read at 9 PM the
evening before.

- `c` is `(45 - H) / 13`, held between 0 and 1: 0 at 45 F or more, 1 at 32 F or less.
- The chance is `1 / (1 + exp(2.436 - 2.397 c + L))`, in whole percent.
- `L` is 0 at the level of Missouri's record, which Missouri and Kentucky have (`full: [mo, ky]`, with
  `mo_ky: 0`), and 1.75 in every other state (`lower`).

| Forecast high | 45+ | 43 | 41 | 40 | 39 | 38 | 37 | 36 | 35 | 34 | 33 | 32 or less | not read |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Missouri and Kentucky | 8% | 11% | 15% | 18% | 21% | 24% | 28% | 32% | 36% | 40% | 44% | 49% | 32% |
| Every other state | 1% | 2% | 3% | 4% | 4% | 5% | 6% | 7% | 9% | 10% | 12% | 14% | 8% |

Drawing whole storms again, 90% of the draws give 5% to 11% at the warm end and 36% to 59% at the cold
end, at Missouri's level.

**Which days.** Exactly the days that took the 32%: "The rule" of the next section. No alert class of
its own, right after a no-school day under a winter alert class, by the record's calendar, at most 4 days
back. So a first day back after a weekend or a day off takes the same formula, the first day back after
the winter break takes none, and the earliest day it can touch is Tue Jan 5, 2027. Charter districts take
it, private schools never do, and a Bureau of Indian Education district (`59...`) has the other states'
level. The late start is the district's own `none_after` rate on the rest. The forecast's snow raises the
day from this number as it did from 32%, under the same cap, the district's own advisory day.

**A day with an alert right after a closing** starts no lower than the larger of 32% and this rule's
number for the day (`serve._high_floor`). In Missouri that is rare: such a day starts at 66% or more, and
the forecast takes an advisory down to about half its odds at most. Where that is under the high's
number, 49% at most, the day says the high's. In Kentucky it is common: it has no record of its alert
days, so an advisory day starts at its class's level (about 25%). Right
after a closing it never starts under the high's number at 32% or more (49% at most), nor under 32%
where the day is warmer or its high was not read. A cold day right after a closing has a higher start of
its own there ("Where an extreme cold warning day starts"), and the floor counts only where that is
lower. In a state that starts lower the rule never passes
14%, so its floor is 32%, as before.

**One line takes it back.** `serve: "off"` in that block. The days with no alert then go by
`day_after` and `day_after_lent` alone: 32% in Missouri and, with `day_after_lent` at `"alert_days"`,
the chain's 1% in other states, Kentucky with them ("The day after a winter closing in every state"
has every pair of settings). To take back Kentucky alone: `full: [mo]`; the page How Snowlight guesses
then stops naming it. "Turning what January decides", below, has the other settings. No such turn
makes an "Up from" line: a new rule is not a change in the weather.

**The reading** (`snowlight/predict/forecast_high.py`).

- *The file.* The grid's daily high (`maxt`, heading YGUZ98) from the public bucket the snow forecast is
  read from, one message a day, by byte ranges. It is no part of a run of snow, ice and feels-like: a
  high that does not read never makes a forecast count as unread.
- *Which one.* The snow forecast's own rule: the newest file until 9 PM the evening before on the
  district's clock, and from then on the one that was newest at 9 PM. A file counts 10 minutes after its
  stamp, once it is written, for 3 hours. The older file is tried where the newest does not read.
  A day's high is read from about 7 PM Eastern two evenings before it. A day enters
  the file at midnight Pacific the day before it, hours after that, so no day is unread for being early.
- *A district's high* is the one half its deciding schools reach or are colder than, as its feels-like
  is.
- *What it costs.* A pass asks only for the days and districts right after a winter closing, so on most
  passes nothing. A first read took 1.0 to 2.5 s and 14 requests, about 4 MB, for every district in the
  country, and the next pass 0.1 s and 2 requests (six days between Nov 3, 2025 and Dec 25, 2026). It has
  15 seconds a pass, and every lookup, connect, read and wait ends by then
  (`nbm.bounded_client`). A host that never answered, one that dripped its headers or its body and one
  whose eight addresses never connected each held it 15.0 s. Any failure is a warning in the log.
- *A high that is not read* is never taken as warm or cold. The day keeps the last good read of that same
  day's high, from this job's memory or the last published file. With none it says 32% at Missouri's
  level and 8% elsewhere, and its base has no `high`. A first high after that makes no "Up from" line.

**What it rests on.** Missouri's record of the days after a winter closing (the next section), 4,862
pairs on 52 dates in 18 storms: its 4,882 less the 20 whose closing the pass would not read as the day
before. A date with `n` pairs weighs `n / (n + 20)`, so one storm morning over half the state is not a
hundred dates; the slope has a prior of 0 with a spread of 3. Scores are held out, lower is better, and
"dates" gives every date the same weight:

| Missouri | Storm out, dates | Storm out, pairs | Year out, dates | Year out, pairs | Log loss, storm out, dates |
|---|---|---|---|---|---|
| Flat 1% | 0.3551 | 0.3170 | | | 1.675 |
| Flat 32% | 0.2328 | 0.2188 | | | 0.659 |
| The best flat number, picked with the answers (36%) | 0.2310 | 0.2203 | | | 0.655 |
| **This rule** | **0.1834** | **0.1860** | **0.1821** | **0.1885** | **0.536** |

Against the best flat number that is 0.048 better (90% range by storm 0.035 to 0.061). It is better than
32% in all five winters. The largest share one storm has in the gain is 19%.

**Two levels, and what the lower one is.** The shape is one everywhere; only the level differs. In other
states it is **a judgement, not a finding**. `L` was set at 1.75 from two things outside this winter's
days: the model's own advisory day after a closing is about 25% there against Missouri's 66%, and the
advisory days of the four other states' records in these docs close 1.5 less on average, on the same
scale (Ohio's 0.2, Illinois's 1.6, Rhode Island's 1.7, North Dakota's 2.5).
On this winter's 262 days outside Missouri whose outcome may be read it scores 0.022 by pairs and 0.032
by dates, where 32% scores 0.107 and 0.114 and a flat 1% scores 0.011 and 0.030. So it is far better than
what was served and not better than 1%. It still said too much: about 26 closings,
far more than happened. A flat 1% would say the same of a freeze and a thaw, and those 262 are 7 dates, most of
them one storm.
All of this was counted with Kentucky at the lower level, before its ruling (below): 30 of the 262 days
are Kentucky's.

**Kentucky takes Missouri's level** (the lead's decision of Dec 25, 2026; `full: [mo, ky]`). It was never
in the fit. Its own public calendar files say what stayed closed on 490 days right after a closing, on 24
dates:

| Forecast high | Closed | Missouri's level says |
|---|---|---|
| 32 F or less | 48% | 49% |
| 33 to 39 F | 36% | 34% |
| A thaw | 24% | 8% |

- *Against the other states' level.* That level would have said about 10% where 39% stayed closed.
- *What its files cannot say.* They are not a full record of open days: they cannot tell an open day from
  one of school at home. That can only hide days with no school, so the true share is no lower than theirs.
- *Not proven: its gain over a flat 32%.* By date it scores 0.210 against 0.226, and the range of the
  difference runs from -0.050 to +0.017.
- *Not proven: thaws.* It says 8% there and 24% stayed closed, so on a warm day it is most likely too low.

**The count.** `uv run snowlight predict day-after-high --weather <the class history>/weather.parquet
[--check]` counts `at_warm` and `cooling` again from the committed record, the committed highs and
Missouri's class history, and prints the scores above and the config's lines. `--check` fails where the
config, or the digest of a file it names, differs. The class history is Missouri's as `state-history
--state MO` makes it ("One state's alert history, rebuilt from public data"), which the config pins here
(`43dd6732...`). The highs are `pipeline/data/predict/mo-highs.csv.gz`: weather only, for every Missouri
district on every one of the 52 dates, so the file says nothing of who closed. On 41 dates they are the
archived grid's, as it stood at 9 PM the evening before (`g`), and on the 11 dates before the archive
the airports' forecast highs (`s`). On the 40 dates with both, the two scored alike (0.1945 and 0.1943,
with a rule tried earlier).

**Limits.**

- The fit took the high at each district's middle point; a pass takes its deciding schools'. On the 17
  dates since January 2025, read again as a pass reads them, 98% of Missouri's districts had the same whole
  degree. The rest were up to 4 degrees apart and their chance up to 13 points, and the two scored alike
  (0.1973 and 0.1971 by dates).
- Only the 9 PM read was tested. A day read earlier says the newest forecast's number.
- The grid covers the 48 joined states and DC. Alaska, Hawaii and the territories have no high in it, so such a
  day says 8% there, always. The words say only that we have no forecast high for that day, and that the
  chance starts at a set number.
- It cannot tell one frozen day from another: on Jan 12, 2018 it said 48% and none closed, and on Jan 28,
  2026 it said 41% and all did. With nearly bare ground it said 49% and 27% closed.
- Not all of it was blind: the range of highs, 45 to 32 F, and the weaker prior were picked after seeing
  scores. Picking the shape again inside every fold costs little (0.1876).
- It is most likely too low on a thaw in Kentucky, and at any high in Ohio and in the other states next
  to Missouri with no record of their own. It is most likely too high in Michigan, Indiana, Illinois,
  New York and the northern plains.

**How January will judge it** (written before any January day). The numbers do not move after one
storm: 130 districts on one morning are one date.

- *Rows.* Every district-day with no alert class of its own that this rule serves from Jan 4 to Mar 31,
  2027, with the number in the frozen record's 9:30 PM freeze (`d1_2130`: `pr`, and `hi`, its high). An
  alert day that the high holds up is not a row.
- *Truth.* The boards' own. A district counts as open only if its list was read that morning. The count
  with silent lists as open is shown beside it and decides nothing.
- *Two groups.* Missouri with Kentucky, both at Missouri's level, as one, and all other states.
  `S` is the average said and `T` the share
  that closed, every date with 10 or more districts weighing the same.
- *When.* Once a group, at its 8th such date, or on Mar 31 with at least 5. Fewer is no verdict.

| Group | If | Then |
|---|---|---|
| Other states | `T` is under half of `S`, and a flat 1% has the better Brier | `L` goes to 3 (1% to 5%) |
| Other states | `T` is over 3 times `S`, with 10% or more closed on 3 dates in 2 states | `L` goes to 0.9 (3% to 28%) |
| Missouri, Kentucky | `T` is under half of `S`, and a flat 1% has the better Brier | `L` goes to 0.9 there |
| Missouri, Kentucky | A flat 32% beats the rule by more than 0.02 in Brier, on 8 or more dates | Back to 32% there |
| Either | None of these | It stays |

Where both lines of Missouri and Kentucky hold, the first one decides: `L` goes to 0.9 there.

Tried on made-up winters with Missouri's spread between dates, at 8 dates: a true level is wrongly lowered
4% of the time and wrongly raised 7%; states really like Missouri are found 82% of the time, and states
that almost never close 88%. A state's own record, counted and checked, also replaces the level, for that
state.

No line of the table raises Missouri and Kentucky, though Kentucky's thaws are most likely too low.

**Turning what January decides.** Every line of the table, and what the test of West Virginia's and New
Mexico's records may allow ("No alert, right after a storm"), is a line under `day_after_high` in
`config/predict.yaml`. No code changes. As shipped: `lower: 1.75`, `full: [mo, ky]`, `mo_ky: 0`.

| Outcome | The line | A day with no alert then says, 45 F or more to 32 F or less (no high read) |
|---|---|---|
| Other states are lower | `lower: 3` | 1% to 5% (2%) in every state not in `full` |
| Other states are higher | `lower: 0.9` | 3% to 28% (16%) in every state not in `full` |
| Missouri and Kentucky are lower | `mo_ky: 0.9` | 3% to 28% (16%) in those two alone |
| Missouri and Kentucky go back | `mo_ky: "flat"` | 32% in those two alone, whatever the high |
| `high_full` passes for both states | `full: [mo, ky, wv, nm]` | 8% to 49% (32%) in those two as well; one alone can be added |

- *They go together.* The three lines are free of each other, but `mo_ky` is never more than `lower`: no
  ruling puts Missouri and Kentucky under the other states. So with `lower: 0.9` it is at most 0.9.
- *`mo_ky` is for the two of them, as they are judged as one.* A Kentucky taken out of `full` goes with the
  other states and `mo_ky` is then Missouri's alone. West Virginia and New Mexico never take it.
- *An alert day* still starts at 32% or more in every state while `day_after_lent` is not `"off"`. At 0.9 the
  high says 28% at most, so it holds no alert day up. At `"flat"` nothing but the 32% does, and Kentucky has
  it on both kinds of day whatever `day_after_lent` says, as before Dec 25.
- *What is refused.* `lower: 0` (put the state in `full`), a number under 0 or in quotes, `mo_ky` over `lower`,
  a word but `flat`, a state that is not `mo`, `ky`, `wv` or `nm`, one twice, and a `full` without `mo`. The
  pass and the site's build both stop. `flat` is the same word to both with its quotes or without.
- *The words follow.* A file says what each day started from, so the panel and the school pages are right with
  any setting, and an open page with a file from before or after the turn. A day back at 32% is a day from
  Missouri's record again and says so ("In Missouri, more than 3 in 10 districts have no school the next day
  too.", and in Kentucky "We use Missouri's number here."). A Missouri or Kentucky that starts lower says "We
  start lower here than that list says.", never that fewer schools stay closed in other states. How Snowlight
  guesses reads the three lines when the site is built (`byHigh` in `web/src/copy-how.ts`). With
  `mo_ky` turned it gives what the table asks for as the reason: that fewer schools there stayed closed this
  winter, or that one number was closer. With `wv` or `nm` in `full` it says that their school lists show the
  same. So turn a line only for its outcome in the table, and take "This winter" out of `byHigh` when the
  winter is over.
- *A page older than this code.* A page open since before Dec 26, 2026 says of a lowered Missouri day that
  fewer schools stay closed in most other states "so we start lower": the number is right, the reason is not.
  Loading the page again ends it.
- *Tests that hold the shipped setting*, to change in the same commit:
  `test_the_shipped_rule_gives_the_chances_of_its_ruling` (`test_after_high.py`: all three lines) and, for a
  turn of `mo_ky` or a Kentucky out of `full`, the rows near the top of this page with `test_closed_parts.py`,
  which reads them. `test_january_s_changes_are_lines_of_the_config` holds the numbers above for every
  setting, and `copy-chance.test.ts` the words, so no other test moves.
- *Rows after a turn.* The frozen record keeps each day's own chance (`pr`), so a day after the turn is scored
  with the number it was told.

**The why.** The base is a kind of its own, `after_high`: `points`, `high` (left out where it was not
read), `lower` (the state starts lower) and, on an alert day it holds up, that day's `alert` or
`weather`. The panel and the school pages say:

| The day | The headline |
|---|---|
| Under 32 F | "School was off the day before, and it stays below freezing. The forecast high is 25 degrees. On cold days like this, more schools stay closed." |
| 32 F | "School was off the day before, and it does not get above freezing. The forecast high is 32 degrees. On cold days like this, more schools stay closed." |
| 33 to 44 F | "School was off the day before. The forecast high is 38 degrees. The colder it stays, the higher the chance." |
| 45 F or more | "School was off the day before, but it warms up to 52 degrees. On days this warm, most schools open again." |
| Not read | "School was off the day before. We have no forecast high for Tuesday. So the chance starts at a set number." |
| An alert day it holds up, under 32 F | "School was off the day before, and it stays below freezing. A winter advisory is out too. On cold days like this, more schools stay closed." At 32 F: "and it does not get above freezing". |
| An alert day it holds up, over 32 F | "School was off the day before. The forecast high is 34 degrees. A winter advisory is out too. The colder it stays, the higher the chance." |
| Snow or ice in the forecast raised it | One of the first five, then "The forecast has snow or ice, so the chance goes up." (under a "Down from" line "The forecast has snow or ice. That keeps the chance up.") At 33 to 44 F without "The colder it stays, the higher the chance.": snow raises the day to a number of its own, whatever the high. A watch's or a late alert's own line says it instead where there is one. |

The chance is at its highest from 32 F down, so only between 32 and 45 F does the line say that colder is
higher. The rule holds up an alert day only where it says more than 32%: up to 35 F at Missouri's
level, and nowhere in a state that starts lower.

"The day before" and never "yesterday": the day shown is most often tomorrow, and a school page is read
later than it is written. **Over days off the line names the day**: "School was off on Friday." on a Monday,
and on the Tuesday after Martin Luther King Jr. Day or Presidents' Day. The day named is the school day the
rule reads (`day_after.closed_day`). No file has to say it: on every day the rule serves it is the day
before, or that Friday, so the site works it out from the day shown (`schoolDayBefore` in
`web/src/data/school-calendar.ts`), and `test_day_after.py` holds the two to each other over forty years.
It is so in every line that says when school was off: the day after a day off, Missouri's records, the
floors, and each of them before a late alert or a watch. There "the next day" is "the next school day".

The start row is "Right after a day with no school" and says that the chance comes from Missouri's list,
that the chance is highest when the day's high is 32 degrees or less and lowest at 45 degrees or more
and, where a state starts lower, that in most other states fewer
schools stay closed a second day (in Missouri or Kentucky: "We start lower here than that list says."). An
alert day it holds up adds "With no alert, this day starts at 49%. With a
winter advisory, the chance starts at least that high." In Kentucky, which has Missouri's level but not its list, it adds "We use
Missouri's list in other states too." How Snowlight guesses tells the same rule
(`byHigh`), and that Kentucky's own school calendars show much the same on cold days, when
the site is built with the switch on (`web/tools/day-after-switch.ts`).

**The frozen record** keeps the chance before rounding as `pr`, the situation as it was (`none_after`, or
the alert day's own) and the high as `hi` (`null` where it was not read; `FrozenRow.high`). The trial
and the competitor job read such a day as they read one from Missouri's record: an alert day it holds up
as an alert day, any other as a day with no alert.

**The iPhone app needs words of its own**, and nothing waits for them: a base it does not know reads as no
sum (`ChanceDetailFile.swift`, `chanceBase`), so it shows the right chance and no reason. It needs the
kind `after_high` with its `high`, `lower`, `alert` and `weather`; the five headlines above; the start
row's title and sentences (`row.ordHigh`, `row.ordHighLower`, `row.ordHighHere`, `row.ordLent`,
`row.ordHighFloor` in `web/src/copy-chance.ts`); "on Friday" for "the day before" over days off (`closedWhen`, same file), which
every line it has already needs too; and the base's sentence (`afterHigh`, same file).

**Old web clients.** The site that reads `after_high` must be live before a pass sends it (the rule in
"Old web clients" above): a client from before reads it as no base and shows the chance with no words,
never a sentence that is not true of it.

**Tests.** `test_after_high.py` (the table, the switch, the count, what a pass serves),
`test_forecast_high.py` (the reader), `test_drill.py` (the story's day after), and in the site
`forecast-detail.test.ts`, `steps.test.ts`, `copy-chance.test.ts` and `day-after-switch.test.ts`.

### Landing it and going back

This is for "The day after a winter closing, by the forecast high", above.

**One ordinary push, live before Mon Jan 4, 2027, is enough.** The site has to know the base `after_high`
before a file holds it, and until then no file can. A file holds today and tomorrow by Pacific time. A
day is right after a closing only by `day_after.closed_day`, at most 4 days back. Jan 1 to 3 are days off,
and Jan 4 has 16 days off before it, so none of them has a day before. The first day that can be right
after a closing is Tue Jan 5. It enters the file at midnight Pacific on Jan 4 (3 AM Eastern) and takes the
rule only if a closing for Jan 4 was read. The storms kept by `days_off` change none of this: that
switch is off, and it serves no first day back from a break.

**What a push does.** It starts the site's deploy (`preview.yml`; a push of docs alone does not). It does
not touch the predict run under way, which keeps its code and its `predict.yaml` for up to 320 minutes.
The run after it takes the new ones. To have them sooner, first start a new predict run by hand: it
takes the place of any run that waits. Then cancel the one under way. A run that waits keeps the commit
of the minute it was made, so a cancel alone can start the older code for another 320 minutes. The new
run's log must say `the branch head`.

**If it lands later than Jan 3:**

1. Push it with `day_after_high.serve: "off"` and `day_after_lent: "on"`, which is what was served before.
2. Wait until the `deploy` job of its Preview run, or of a newer one, has ended well.
3. Push the two lines as they are now, `"on"` and `"alert_days"`.

**Going back.** Every line but the trial's is in `config/predict.yaml` and counts from the next predict
run. The site's own words follow with its deploy, so the two can differ for up to 320 minutes. The table
near the top of this page and the tests that hold a setting have to say the new one in the same commit.

| To take back | Do this | What is said then |
|---|---|---|
| The rule by the high, to the one before it | Both lines: `day_after_high.serve: "off"` and `day_after_lent: "on"` | 32% in every state |
| The rule by the high alone | `day_after_high.serve: "off"` | 32% in Missouri, about 1% in every other state, Kentucky too |
| Kentucky's level alone | `full: [mo]` | Kentucky: 1% to 14% |
| The rule in Missouri and Kentucky alone | `mo_ky: "flat"` | 32% in those two, the high's number in every other state |
| A storm over the days off, once it is on | `days_off.mo.serve: "off"` | as today |
| The trial | `serve: off` in `config/trial.yaml`, read at the branch head on each pass | the chance without it, from the next pass |
| The code | First the lines of the first row, and `feels_7am: false`. Wait until a file with no `after_high` and no `feels_7am` is up. Then the older code | as the first row |
| All chances | "To stop the chances" | none |

The numbers are a day's with no alert, before the forecast's snow. The code goes last because the older code
refuses a file with `after_high`, `feels_7am` or `why.watch` in it. If one is still up, its first pass has
no last file to compare with and shows no "Up from" line; the next pass does. A watch has no switch, so do
not wait for it to go. A `git revert` keeps "[skip ci]" from the old commit's subject, and then no check
and no deploy of the push's own starts: take it out of the last commit's message before the push.

### The day after a winter closing in Missouri (Dec 14, 2026: the lead's ruling; since Dec 25 the high decides)

**Since Dec 25, 2026 such a day follows its forecast high** (the section above). The record counted here
still says which days those are, is what the rule was counted from, is the number a day says while its
high is not read, 32%, and is what is served again if that switch is turned off.

On Dec 14, 2026, 154 Missouri districts closed for a winter storm whose alerts ended at 6 PM, and
every pass said 1% for Tuesday for 149 of them: a day with no alert class after a closing
(`none_after`) takes `none`'s 1% floor, the archive holding 2 such days in the nation. The
lead's ruling of that day overrules LR-9 for this one use: a Missouri district's day after a
winter closing takes Missouri's own record of such days.

**The rule** (`config/predict.yaml` `model.day_after`, `snowlight/predict/serve.py`
`after_records` and `forecast_file`). On a school day with no alert class, a Missouri district
(LEAID 29..., charters included) that had no school the day before under a winter alert class at
that day's snapshot (`closed_districts(..., alerted=True)`: any class but none and the hurricane
and tropical storm warnings') publishes the record's share, closed of days, as the chain
publishes a share (rounded to whole percent, within the floor and ceiling), its late start the
district's `none_after` rate on the rest. "The day before" is the record's own: the weekday before
that is not one of the record's days off (`day_after.closed_day`), at most 4 days back (a weekend
and one day off), so the days served are the days the record counts. It is never served on one of
the record's days off (Martin Luther King Jr. Day, Presidents' Day, Monday to Friday of
Thanksgiving week, December 20 to January 2, Good Friday, Easter Monday), though the site's
calendar has some of them as school days; the Tuesday after a holiday Monday reads the Friday's
closing; and the first school day back from a longer break (Thanksgiving week, the winter break,
Easter) takes none. Its base is a kind of its own (`kind: "state_record"`, `state: "MO"`, its
points), checked true of the record's counts as every pooled sentence is: a web client that does
not know the kind reads no base and shows no words, rather than a calm day's. The forecast's snow
raises it as on any no-alert day (snow follow, from the record's share; a raise is never above the
same forecast's advisory chance at the class's level, the model before Missouri's record of its
alert days, `ServeModel.class_model`, so a record day over that chance is not raised). A day after a
closing with no alert class that day and a day after a private school's closing keep the
`none_after` fallback. Every other state takes Missouri's record on the same rule, by a ruling of
Dec 15, 2026 ("The day after a winter closing in every state"). A day with
an alert class of its own takes its class's chance: since Dec 15, for an advisory, snow warning or cold day,
Missouri's record of that class's later days ("Missouri's alert days from its own record": an
advisory day right after a day with no school 66%, a snow warning day 98%, a cold day 96%); an
ice storm or blizzard warning day keeps its class's level, never under the record's advisory
later days' 66% (the class order). In the record, when the next school day had an alert class
too, 931 of 1,147 (81%) had no school; it takes the later days' level of its class, with no
level of its own (the lead's ruling of Dec 15, item 2; the variants are in "Missouri's alert
days from its own record"). A
no-alert day that moves onto or off the record since the last file, with no alert then either,
makes no new previous chance (the level-moved rule's way).
The frozen record keeps the record's share before rounding as the day's `pr` (0.3249) and its
situation as `none_after`. Nothing national moves:
`model.fallback.none_after` stays `none`, and no window, snow term, class level, trial (C) or
competitor job changes. A replay of Dec 14-15 through `forecast_file` (the 15:07Z inputs and
the Dec 14 day timeline): the day after counts 181 districts closed Monday (149 in Missouri; 2
before the no-reason rule), Tuesday serves 32% to the 149, and no other of the 36,454 chances or
late starts moves.

**One number for two kinds of day (the lead's ruling of Dec 25, 2026: it stays one for now).** One rule,
the 32% then and the forecast high's chance now, is said on the very next day after a closing and on
the first day back after a weekend or a day off.
In Missouri's record they are not alike: by the state test's rows, 1,246 of 3,684 next days had no
school (33.8%) and 140 of 849 first days back (16.5%; "No alert, right after a storm", below:
Missouri's four numbers). The split was seen before any rule was written, so no test on Missouri's
record can pass it, and it rests on 9 dates: with every date alike the forecast high said 32% there and
31% closed, and a term for the first day back made its held-out score worse (0.1876 against 0.1834). It
stays one rule until West Virginia's and New
Mexico's records are scored: that test asks both questions, `next_day` and `after_off`, of each state.

**The day off a source took back (Dec 15, 2026: the lead's ruling, the serving flag only).** The
passes of Dec 15 served 1% for Tuesday to 28 Missouri districts that closed Monday: their source
swapped Monday's line for Tuesday's before Monday's local midnight, the live history recorded a
dark change for Monday, and the flag read each school's last change alone. The flag now reads
each school's status at the morning read's end (09:30 local) as well as at the day's last change,
as the record's own `no_school_units` does (`serve._no_school_schools`, `closed_districts` and
`closed_private` take the minute, `serve.morning_minute`: the labels' `read_until`, the minute
`record.morning_end` reads, taken from the settings since no pass reads the record;
`cli._closed_on`, the day-after line and the drill's `after` pass it). A replay of the 06:07Z Dec 15 inputs and the Dec 14 day timeline through
`forecast_file`: the day after counts 182 districts closed Monday (152 before), 150 Missouri
districts take the record for Tuesday (122 before: the 28 move from 1% to 32%, none leaves it),
5 Missouri districts with no winter class at Monday's snapshot stay at 1%, and no other chance or
late start moves (two Arkansas districts' 1% now reads as a borrowed `none_after`, the same
number). The live history's ingest still records the dark change: the map did go dark. The labels
read the last change alone until Dec 22 (next).

**A line that went dark after the day was called (Dec 22, 2026: the lead's ruling, what happened
only).** The labels and the boards' truth read a school's last change of the day alone, so a school
whose line went dark before midnight was read as taken back: its district was left unknown, or read
as open where a list carries it. On the 28 finished days with a status from Nov 11 to Dec 21, 3,189
school-days showed closed or remote at 09:30, and 651 of them were dark at the day's last change;
2,679 ended the day closed or remote. Delays were lost less: 58 of 1,877. Open days are never lost,
so every rate counted from these labels came out too low. The map goes dark in a day for reasons
that say nothing about school: the next day's line in the same place, a list with no good read for a
while, a new reader run.

The rule, in one place (`snowlight/predict/day_status.py`, `last_statuses`) that both
`live_labels.lit_of` and the boards' `competitor/truth.last_shown` read: **a school whose last
change is dark keeps the last status it showed that day only if a status was showing at 09:30 local**
(its last change before `labels.read_until` is not dark). Otherwise its status was taken back, as
before. So a line gone at 09:29 is taken back and one that goes at 09:30 is kept; a line first lit
after 09:30 that goes dark again is taken back (on Dec 15 the next day's line stood on the wrong day
from 22:01 to 22:06); a delay that became a closing at 10:26 is a closing.

- **Read by**: the learning step's labels, the read labels in all three places (the day's label, who
  closed the day before, and the closing-size days that prove a list), the boards, the trial's
  outcomes and the lead-time file. The read labels' written days stay as they are; the learner's
  stores are read again ("The labeled days read again").
- **Not changed**: the timelines, the school panel's season counts and the school's history (what the
  map showed at the day's end), the each-school record (its code; a day it writes from now on takes
  its read rows from the read labels) and the serving pass's day-after flag (they read 09:30
  already), and the bus timing's call times.
- **What is served.** No served chance reads the two stores today: `predictions/learned.json` does
  not exist, and the outlook, which read them for its report and its own check, is closed. **The
  read labels are different: the served class levels are fitted on them at the start of every
  predict run (`anchor_labels.serving_anchor`).** On Dec 22 they hold no labeled alert row, so no
  chance moves today. From the first alert day labeled after this change, a closing this rule keeps
  counts in those levels, and served chances can move with it. Four stored passes made before and
  after are equal to the byte; they held no read-label rows, so they show only that the serving code
  was not touched.
- **On the 28 stored days**, by the boards' truth: 148 district-days become closed (138 were unknown,
  10 open), none stops being closed, 14 become delayed, 4 go from open to unknown (early dismissals
  that went dark) and 424 more are open, since more districts count as carried (149 from 92;
  docs/competitor.md, "Live truth"). In the labels at most 80 can become closings (79 of the 148, and
  one district-day the boards already had closed): the other 69 had no alert and named no reason, and
  the labels' own rule keeps those unknown.
- **What the rule cannot tell.** 95 school-days shown closed or remote (and 143 with another status)
  went dark for good before 09:30 and stay unknown. A line that was wrong all day is kept. An outside
  check found the district's own word for only 7 of
  the recovered district-days (6 closed, 1 not), 4 of them one water outage, so it is no error rate.

**The count** (`snowlight/predict/day_after.py`; `uv run snowlight predict day-after-level
--weather <labels folder>/weather.parquet [--check]`). From `mo-days-ed1.csv` (the committed,
pinned record above) and the labels run's class history (`weather.parquet`, never committed;
the config pins its SHA-256, `7550449a...`): a pair is an LEA's no-school day (closed or at home)
in a complete school year, October to May, with a winter alert class in the history, and its next
school day with none (the next weekday that is not Thanksgiving week, December 20 to January 2,
Martin Luther King Jr. Day, Presidents' Day, Good Friday or Easter Monday), at most 4 days later.
The pair closed when that day is closed or at home; a day with no row counts as school held, so
the share is a floor. 4,882 pairs, 1,586 closed: **32.49%, served as 32%**. By how far the next
school day is: the next day 4,033 pairs (35.9% closed), after a weekend 559 (15.7%), after a
weekend and a holiday Monday 290 (17.9%); no pair is further apart, and Missouri's history holds
no hurricane or tropical storm warning day. `--check` fails when the config's counts or pin
differ from the count, and the step fails when the level is not better than 1% held out.

**Held out** (leave one school year out: the share learned on the other four, scored on the
fifth, against the 1% the pass served):

| School year | Days | Closed | Learned | Brier 1% | Brier learned | Log loss 1% | Log loss learned |
|---|---|---|---|---|---|---|---|
| 2016-17 | 332 | 49 | 0.3378 | 0.1447 | 0.1620 (worse) | 0.6882 | 0.5115 |
| 2017-18 | 614 | 134 | 0.3402 | 0.2140 | 0.1855 | 1.0129 | 0.5604 |
| 2018-19 | 1,754 | 370 | 0.3887 | 0.2068 | 0.1981 | 0.9794 | 0.5877 |
| 2024-25 | 1,611 | 753 | 0.2547 | 0.4582 | 0.2942 | 2.1579 | 0.7959 |
| 2025-26 | 571 | 280 | 0.3029 | 0.4807 | 0.2850 | 2.2633 | 0.7695 |
| pooled | 4,882 | 1,586 | | 0.3185 | 0.2359 | 1.5029 | 0.6690 |

Better than 1% pooled on both, and in 4 of 5 years on Brier; 2016-17 (15% stayed closed) is
worse on Brier, better on log loss. One pooled level: split by the closing day's class it did
worse held out (Brier 0.2550). The year-to-year share runs from 15% to 49%, as refreezing roads
come and go; the record cannot see them.

**Limits.** One state. A floor: a day with no row is school held, the pair count does not use
the open-day rule (four-day weeks and the isolation guard), and LR-7's question on codes 12 and
13 is still open. Held out, the pooled share is low for the two newest school years, whose
record holds days at home: learned 25.5% against 46.7% closed in 2024-25, and 30.3% against
49.0% in 2025-26. The class history is the districts' (`weather.parquet` holds no class for
charter LEAs, which are in `weather-charter.parquet`), so charters form no pair; the level is
the districts' and is served to charters too. One pooled level for every winter class (the
ruling). Each pass logs how many days it served from the record ("The model as fit").

**The pinned history.** The pin is the class history (`weather.parquet`) of the labels run of
Dec 8, 2026, every state's districts in one file. It was never committed, and no copy of it is
known: it went with the machine it lay on. Missouri's part of it is made again by `predict
state-history --state MO`, and gives every count of this section and of "Missouri's alert days
from its own record" exactly ("One state's alert history, rebuilt from public data" below, with
its SHA-256). `day-after-level` prints the digest of the file it read and `--check` fails on any
other than the pinned one, so it fails on the rebuilt file too, one state's rows never having the
digest of every state's: read that file without `--check` and compare the counts. The history is
never committed; a durable private copy of the rebuilt file is the lead's to place. A history with
more days (a later run) has another digest and may give another count: re-pinning it is a reviewed
change of the level, with its held-out table.

**Old web clients.** The web that reads `state_record` and `why.alert_out` must be live, and old
service-worker clients updated, before the pipeline sends them (the rule in "Old web clients"
above). A client from before it reads a `state_record` base as no base, so the panel shows the
chance with no words; it ignores `alert_out`, so it still says "No winter warning or advisory is
out" on such a day until it updates. A pass started before the deploy keeps its code for up to
320 minutes: the record serves only from its successor on.

### The day after a winter closing in every state (Dec 15, 2026: the lead's ruling; since Dec 25 the floor of a day with an alert)

**What is served.** Right after a winter closing Missouri's number, 32%, is lent to every state with no
record of its own as the floor of a day with an alert. A day with no alert follows its forecast high
("The day after a winter closing, by the forecast high", above) and takes nothing from here. Kentucky is at
Missouri's level there. Two lines of `config/predict.yaml` say it, `model.day_after_high.serve` and
`model.day_after_lent`:

| `day_after_high` | `day_after_lent` | A day with no alert | A day with an alert of its own |
|---|---|---|---|
| `"on"` (now) | `"alert_days"` (now) | the forecast high's: 1% to 14%, in Kentucky 8% to 49% | starts no lower than 32%, in Kentucky than its high's number where that is more |
| `"on"` | `"off"` | the forecast high's, as above | its class's level: about 25% on an advisory day; a cold day by its place ("Where an extreme cold warning day starts") |
| `"off"` | `"on"` (as served from Dec 19 to Dec 25, 2026) | starts at 32% | starts no lower than 32% |
| `"off"` | `"alert_days"` | the chain's (`none_after`, 1%) | starts no lower than 32% |
| `"off"` | `"off"` | the chain's (`none_after`, 1%) | its class's level, as above |

Missouri's own days with an alert are the same whatever `day_after_lent` says. With the forecast high
on, one that the forecast took far down starts no lower than the high's number, 49% at most.

**Decided Dec 25, 2026: lower it there.** This winter 3 of the 264 such days with no
alert outside Missouri had no school (1.1%), where the page said 32%. A day-after chance stays in
every state, but a lower one there, and one that is not the same number whatever the weather. The
forecast high gives both.

*The count.* The loan was a ruling made on the day of a storm, never a tested result, and this winter's
days went the other way. These are the school days up to Dec 17, 2026, outside Missouri, with no alert of
their own, right after a day the district had no school under a winter alert:

| The day | District-days, by state | No school |
|---|---|---|
| Nov 16 | New York 16 | 0 |
| Dec 4 | Colorado 4 | 0 |
| Dec 14 | North Carolina 1, Tennessee 1 | 0 |
| Dec 15 | Arkansas 23, Illinois 9 | 0 |
| Dec 16 | Michigan 130, Indiana 32, Illinois 6, Ohio 6 | 0 |
| Dec 17 | Kentucky and West Virginia, 29 together | 2 |
| All | 257 in 11 states | 2 (0.8%) |

Friday Dec 18 is not in the table: the scoreboards leave it out as a likely break day. It was a
school day by the calendar the number is served on, and it had 7 more such days, 1 of them closed
(Maine 3 and 1 closed, Kentucky 3, Vermont 1). With it, it is 3 of 264 in 13 states (1.1%). No later
day before the break had any.

Said at 32%, the 257 score a Brier of 0.105; at 1%, which the files of those days still said, 0.008
(with Dec 18, 0.107 and 0.011). Without Michigan, which is half of them, it is 2 of 127. Missouri's
own days after a closing went much as its record says: 37 of 146 had no school on Dec 15 (25%),
where 32% scores 0.194 and 1% scores 0.248. So nothing here speaks against it in Missouri.

*The weak point.* Before Jan 4, 2027 the public files do not say which lists were read each morning,
so a second closing in a row could have been missed and counted as school held. **None of the 255
was reported open:** no list named them that day. By the live boards' own truth 32 are known open
and 223 are unknown; the fair choice takes all 257 and counts the silent ones as open. The reader
was healthy at the time (0.93 to 0.95, by the lead's count), and leaving Michigan out changes
nothing. And this is **a count of days already seen, not a test passed**: the days that make the
case cannot also prove it.

*Why the floor would stay.* The same days say next to nothing of a day that has an alert of its own right
after a closing. Outside Missouri there were 17 up to Dec 23, and 1 closed:

| The day's alert | District-days | No school | The day would start at, without the floor |
|---|---|---|---|
| Winter advisory | 14: Kentucky 13, all on Dec 17, and Nevada 1 | 0 | about 25% (12% to 31% by district) |
| Winter storm warning | 3, in California | 1 | its own level, over 32% already |
| Cold | none | | about 10% (5% to 12%) |

The 14 lean toward taking the floor away (a Brier of 0.102 at 32%, 0.062 at 25%), but 13 of them are
one state on one day, and of cold days there is nothing. In Missouri's record a day with an alert
right after a closing closed 81% of the time (931 of 1,147), and a cold one 96% (191 of 198). That
is no ground to say less on such days, so they stay as they were served. **To take the floor away
too is the same one line, `"off"`, and a ruling of its own:** an advisory day would go from 32% to
about 25%, a cold day to about 10%. (Since Dec 29, 2026 a cold day right after a closing starts at 96%
where such days are rare and at 9% where they are common, "Where an extreme cold warning day starts", so
the floor holds up only the second.)

*What the page says.* The panel of a day at the number says how often Missouri's districts stay closed and
that the number is Missouri's (**The why**, below). A few days with no alert after a closing are outside
every rule of this part: a private school's, or a district's after a closing under no winter alert.
Their chance is counted over a wider place's days with no alert (`borrowed`), and the panel shows it with
no headline. With the forecast high off and the line at `"alert_days"` or `"off"` all such days would be
counted so (of the 257 above, 203 in the evening's file and 233 in the morning's), and the panel and
the school pages then say that school was off the day before. The site holds the words of every setting
and takes the ones the two lines say when it is built (`web/tools/day-after-switch.ts`;
`school-pages-writer.ts` hands it to the school pages). A file made under another setting is read as it
was made.

*The iPhone app* follows the file, not the lines. It has no words for a day with no alert right after a
closing whose chance is counted over a wider place's days (a `borrowed` pooled base): with the forecast
high off and the line at `"alert_days"` it would show the number and its rows with no headline there,
until it has the site's rule (`steps.ts`, `other`).

*What would raise a day with no alert there.* A pass of the question `next_day` in the test on other
states' files ("No alert, right after a storm", `state-test`), and then a ruling, or a state's own
record, counted and checked as Missouri's was, for that state alone.

*Proof, from before the forecast high.* On Dec 25, with the line `"on"`, the code of that day before the
forecast high and the code served since Dec 24, 2026 made 82 files each on the same made-up storms: over a midweek day, a weekend, Martin Luther King Jr. Day, the
last school day before the winter break and the first days of the break, with watches, late alerts,
alerts that ended, snow, ice and cold, and with Missouri's alert record in use and not. The passes were
the job's own (`cli.loop`), over 1,155 districts, all of Missouri's among them, and 737 private schools.

- Of 310,288 day entries **no chance, no late start and no reason differs**. What differs is the line of
  a watch (`why.watch`, 4,822 entries) and, on 7,640, whether the day counts as one after a closing
  (`borrowed`): the first school days after a holiday and the days of a break, where one calendar now
  tells the school day before (`serve.closed_before`).
- The site's own code wrote the panel's words for every one of these days in the story with Missouri's
  record, in both versions: 102,359 texts. They differ only on a day with a watch line and on a day
  whose flag moved. The page How Snowlight guesses is the same, word for word.

What the other two settings do was tried on Dec 24. A made-up storm closed 4,196 districts of twelve
states and the Bureau of Indian Education on one Monday, 3,619 of them under an alert (324 in Missouri),
and the real model said the two days after it, on six files: with no alert, with an advisory everywhere
and with every class mixed, with no forecast and with 3 inches of snow.

- With the line `"on"`, each file is byte for byte the one the code before made. The same holds for 108
  files on the tests' small world, over every class and six amounts of snow.
- With it `"off"`, 14,974 of the 218,724 district-days move. Every one is outside Missouri, on the day
  right after a closing under an alert. No Missouri day, no other day, no private school and no other
  field of the file moves.
- With no alert and no snow, 32% is 1% on all 3,295 such days. With 3 inches in the forecast it is 5%
  to 24% (32% to 50% before), so the snow still raises it. An advisory day goes from 32% to its own
  chance, 25% in the middle (12% to 31%), and a cold day to 10% (5% to 12%). A storm warning's day was
  over 32% already and does not move, but for one lake effect snow day (27%).
- With it `"alert_days"`, each district-day is one of the other two, by its own alert: the `"on"` file's
  where the day has an alert class and the `"off"` file's where it has none. That was counted on a
  second made-up storm over a third of the country's districts (2,082 closed under an alert, 61 of them
  in Missouri), in eight files of 12,030 district-days each, with no forecast and with 3 inches of
  snow. Nothing else in the files moves, and `"on"` and `"off"` made there what the code before made.

*Tests.* All three settings are held, with the forecast high off (`world.day_after_lent`):
`test_serve.py` (the record, its calendar, the words that say a chance moved), `test_alert_record.py` (the floor, and each day of the setting between),
`test_private.py` (private schools never take it) and `test_why_steps.py` (the page's words are what
the model does), and in the site `day-after-switch.test.ts`, `copy-chance.test.ts`, `steps.test.ts`
(under `"on"` the panel says of no day more than it did) and `school-pages.test.ts` (the school pages'
own writer, under the committed lines, says what the panel says). `test_closed_parts.py` holds the
table at the head of these docs to the lines.

**The ruling of Dec 15.** On Tuesday Dec 15, 2026, schools across the middle of the country closed the
day after Monday's storm (196 districts under a winter alert class by the 13:32Z pass's day timeline, all
outside Missouri), and every pass outside Missouri said 1% for the next school day of each
district that closed under a winter alert: only Missouri's day after took a record. The lead's
ruling of that day: every state gets the day-after chance on Missouri's rule. Missouri keeps its
own record; every other state takes Missouri's record, the same counts (1,586 of 4,882, served
as 32%), until it has a record of its own.

**The rule** (`serve.after_records`). A district whose state has no `model.day_after` record of
its own, and one whose LEAID names no state (a Bureau of Indian Education LEA, `59...`), takes
Missouri's on exactly the days a Missouri district does: a school day with no alert class right
after a day it had no school under a winter alert class at that day's snapshot, by the record's
own calendar (never on one of the record's days off, over a weekend and one day off at most),
its late start the district's own `none_after` rate on the rest, the forecast's snow still able
to raise it. Private schools follow their own closed flag as before (no record serves them).
Nothing else changes: no class level outside Missouri, no window, no forecast term, no trial
(C) or competitor job.

**The floor** (Dec 19, 2026, the lead's ruling; `serve._after_floor`). Outside Missouri a school
day right after a winter closing that has an alert class of its own kept its class's chance, so
an advisory or cold day there could read below the 32% the same district got with no alert
(every one of the 17,661 districts that borrow the record has a level for an advisory day after
a closing under 32% in the served model). The ruling: a school day right after a winter
closing (the same `day_after.closed_day` test and the same closed-under-a-winter-alert flag the
record uses) never starts below the district's record of the day after, own or borrowed,
whatever alert class it has (advisory, cold, snow warning, lake effect snow, ice storm,
blizzard, tropical). It is done the way an ice storm or blizzard warning day in Missouri starts
no lower than the record's advisory day: where the chance the class (or, in Missouri, the
state's record of the class) and the forecast give the day is under the record in whole
percent, the day takes the record's share (as the chain publishes it) and its own class's
late-start share, and its forecast lines go; else it keeps its own chance and lines. The test
step (C) still applies to the day as to any alert day, and a district's word that school is on,
or the outlook's line, still wins. A day that moves onto the floor from its class's level, or
off it, since the last file makes no new previous chance. In Missouri it moves nothing on the
record's own days: a day after a closing there is a later day on its own record, whose alert
days start at 66% (advisory, which the forecast moves down to about half its odds at most), 98%
(snow warning) and 96% (cold), its ice storm and blizzard warning days no lower than 66%, all
over its 32% (the tests and the replay below show it). Only a school day in June right after a
winter closing in late May, which the day after's calendar reads but the alert record does not
count (`alert_levels.record_day`), would take its class levels there and so the floor, as in any
other state.

**The why.** The base is the same kind (`kind: "state_record"`, `state: "MO"`, its points) with
`borrowed: true`: the level is Missouri's record, lent to a district of another state
(`StateRecordBase.borrowed`, only on the day after; an alert day of a state's record is never
lent). The panel's headline says "School was closed or remote for winter weather the day
before. In Missouri, more than 3 in 10 districts have no school the next day too. We use
Missouri's number here.", and the start row adds "We use Missouri's list in other states too."
after the record's own sentences (true to the whole percent, as Missouri's own day after is).
A day at the floor has the same kind of base with the day's own alert (`alert`, for a snow,
ice storm or blizzard warning) or weather (`weather`: advisory, cold, lake effect snow or
tropical), `floor: "day_after"` and `borrowed` as the record is (`StateRecordBase.floor`; it
names the day's alert as its class base would, so the trial and the competitor job read it as
an alert day). Its panel's headline says "School was closed or remote for winter weather the
day before. A winter advisory is out. In Missouri, more than 3 in 10 districts have no school the
next day too. The chance starts at least that high. We use Missouri's number here.", its start row
is titled by the alert and adds "With a winter advisory, the chance starts at least that high."
right after the record's share. The How page then says every state uses the number,
that in Missouri it starts lower than an advisory day, that a next day with no alert starts at
it, and that a next day with an alert starts at least that high. The deployed first script
is unchanged in size but for the chunk names it holds, whose hashes move its gzip a few bytes
either way (28,816 B gzipped, 28,817 on 33757cb).

**A replay** of the newest published pass (13:32Z Dec 15, its classes and alert-out flags, the
Dec 14 and Dec 15 day timelines, the 03:07Z files' classes as the 9 PM snapshot stand-ins, no
forecast read) through `forecast_file`, before and after: the closed and alerted flags are the
same (182 districts closed under a winter class Monday, 196 Tuesday); 32 districts outside
Missouri move from 1% to 32% for Tuesday (Arkansas 23, Illinois 9) and 196 for Wednesday
(Michigan 153, Indiana 31, Illinois 6, Ohio 6); Missouri's 150 Tuesday cells on its own record,
every other district and private school chance, late start and word are the same (0 other cells
of 36,454 and 0 of 44,220 private cells differ). The floor (Dec 19) moves nothing more there: no
district that closed under a winter alert class had an alert class of its own the next day (0
district and 0 private cells differ from the day-after lane's replay). To exercise it on the real
model and closings, each of the 378 district-days right after such a closing (182 on Tuesday,
150 of them in Missouri, and 196 on Wednesday) was given one alert class in turn, both arms
alike: with an advisory or a cold class, the floor lifts all 228 outside Missouri to 32% (from 8
to 13% on an advisory day, 10 to 12% on a cold day; Tuesday Arkansas 23 and Illinois 9, Wednesday
Michigan 153, Indiana 31, Illinois 6 and Ohio 6); with a snow warning, lake effect snow, ice
storm, blizzard or tropical class it moves none, their chances there being 32% or more; in every
arm 0 Missouri cells and 0 private-school cells move.

**Limits.** Missouri's record is Missouri's: how often a district stays closed the next day turns on
refreezing roads and on how each state's districts decide, which no other state's record shows yet,
and the live board's 6 alert-then-calm days outside Missouri earlier this winter all stayed open.
(With Dec 18 it was 261 of 264: the head of this section.)
A state's own record, counted and checked held out as Missouri's was, replaces the lent one.

**Old web clients.** A client from before this reads a `borrowed` state record as no base, so its
panel shows the chance with no words until it updates (it never says a Kansas district's number
is its own). A client from before the floor reads a `day_after` floor as no base too (it never
says the day's own class level).

### Missouri's alert days from its own record (Dec 15, 2026: served, the lead's ruling)

On Monday Dec 14, 2026, southern Missouri closed under advisories and a winter storm warning:
at least 59% of the advisory-zone districts and 65% of the warning-zone districts had no school,
while A showed a median 16% and 60%. A's alert-class levels were one national number (the
registered prior targets, then advisory 10% and warning 45%, "The storm-class levels"), while
Missouri's own record says its districts close far more often. The lead's ruling of Dec 15
(the owner approved a same-day push of checked model fixes; it overrules LR-9 and the region
delta's clip for Missouri only): a Missouri district's advisory and snow warning days take
Missouri's own record levels in place of the national class levels, in the form that does best
held out by school year; A's snow shift and standing stay on top only where the held-out check
with the full served engine says they help in Missouri; ice storm, blizzard and cold days stay
out unless held out clearly better in most school years.

**The rule** (`config/predict.yaml` `model.alert_levels`, `snowlight/predict/serve.py`
`alert_records`, `build_model` and `forecast_file`). A Missouri district (LEAID 29..., charters
included) on a day of class advisory, snow warning or cold takes the record's share of that
class's days, as the chain publishes a share (rounded to whole percent, within the floor and
ceiling): its **first days'** share (advisory 2,843 of 7,265, 39%; snow warning 759 of 1,006,
75%; cold 439 of 567, 77%), or its **later days'** where the district had no school for weather
on the record's school day before (`day_after.closed_day`, at most a weekend and one day off
back; the closings the pass reads, as for the day after: advisory 824 of 1,251, 66%; snow
warning 318 of 326, 98%; cold 191 of 198, 96%). The late start is the class's delay share on
the rest, as on any class day. The record serves only the days it counts: on one of its days
off (Martin Luther King Jr. Day, Presidents' Day, Thanksgiving week, December 20 to January 2,
Good Friday, Easter Monday) or from June to September (`alert_levels.record_day`), a Missouri
district serves its class levels as before the record (`ServeModel.class_model`), as the day
after does; a later day is never told from a closing on such a day. The first days' levels
(and the advisory's later days', its own situation `advisory_after`) are the district's levels
in the model (`ServeModel.class_model` keeps the class levels beside them), so everything that
reads a district's class level reads the record's (the forecast's solve and its check, the frozen
record, the outlook's shadow); a snow warning's or cold day's later day is served from the
record by `forecast_file`. No standing term (exposure) and no region delta: the record is
Missouri's whole. Its base is the day after's kind (`kind: "state_record"`, `state: "MO"`, its
points) with the class's alert or weather (`alert: "winter_storm_warning"`, or `weather:
"advisory"` or `"cold"`) and `after: true` on a later day, checked true of the record's counts
as every share is; a web client that does not know the fields reads no base and shows the
chance with no words. Ice storm and blizzard warning days keep the class levels, never under the
record's advisory level for the same day (below); lake effect snow and tropical days, every
private school (Missouri's too) and every other state keep the class levels, or on an extreme cold
warning day the start of their place ("Where an extreme cold warning day starts"). A day that
moves onto the record from its class's level, or off it to the class's, makes no new previous
chance (the level-moved rule's way), also where its alert became another one (an advisory an ice
storm warning); a class whose level moved elsewhere is still told from the
districts not on the record, and from a Missouri district's days off the record.

- **The class order inside Missouri** (PHYS-R3-S1: an advisory day is never over a warning day
  with the same forecast; the lead's ruling of Dec 15). An ice storm or blizzard warning day of a
  Missouri district starts no lower than the record's advisory level for the same day, first or
  later (`_record_floor`): where the class's level, after any forecast term, is under it in whole
  percent, the day takes the advisory days' share (39% on a first day, 66% on a later one) with
  its own class's late-start share, no forecast line, and a base that names its own alert with
  `floor: "advisory"` (the days counted are advisory days); the panel says the chance comes from
  Missouri's own list, how often school was off on its advisory days, and then "With an ice storm
  warning, the chance starts at least that high." Missouri's class levels
  for those warnings are 56% to 63% (44% to 52% before Dec 22, 2026), so in practice the floor
  binds on later days. Lake effect snow warnings do not come to Missouri. The snow
  warning (75% and 98%) and cold days are over the advisory's already. In the record, the 136
  ice storm item-2 days (one date, 2018-19, 134 closed) score Brier 0.2831 and log loss 0.7594 at
  A's class level as served and 0.0959 and 0.3691 floored at the advisory later level held out.
- **C (the trial)** applies to Missouri's record days as to class days (the lead's ruling of
  Dec 15, option A: `trial.alert_base`, the one predicate the pass and the job read), with A the
  record's chance (as served until Dec 22, 2026; since then with the forecast's step as it was
  before that day, "The A that C reads"): a day's warning input is 1 on a snow warning, ice storm or
  blizzard warning, so the trial's Missouri rows, closing storms and Brier, and the national switch
  rule's Missouri clauses, read Missouri's alert days as before (docs/competitor.md). The record's
  day after a closing names no alert and stays outside C.

- **The forecast.** An advisory day keeps A's snow shift from the record's share: the forecast
  moves it as on any advisory day, its usual snow solved at the record's level, under the class
  order's cap (never over the same district's warning day with the same forecast, the ice storm
  and blizzard warnings at their class levels). At the served 39% the cap left no usual snow
  that balances the climate for 545 of Missouri's 566 districts (the why's `fc` 9): their
  advisory days kept the record's share, and 21 followed the forecast. Since Dec 22, 2026 those
  warnings' class level is higher, so the same cap sits higher and **all 566 follow the
  forecast** around the same 39% average ("The levels of Dec 22", above). A later advisory day
  (66%) is over the cap and keeps its share. Snow warning and cold days take no forecast term.
- **No day with no alert class moves.** A no-alert day's raise by the forecast (snow follow), and
  the day after a closing's (the record's 32% or the chain's), is capped at the district's
  advisory chance with the same forecast: for a Missouri district, still the class's (the model
  at the class levels, kept beside the record's as `ServeModel.class_model`, solved and checked
  as before the record). The record never turns the forecast's adjustment on or off for the
  nation: where the national check of the adjustment passes with the record and not without it,
  or the other way, no district takes the record (`RecordCheck` fails with "the forecast
  adjustment's check").
- **G6.** The record's levels are checked as the class levels are, before anything serves:
  each Missouri district's chance a winter is each class's record share over all its days
  (advisory 43.1%, cold 82.4%; the warning class at the larger of the snow warning's 80.9% and
  the district's class level), and every clause is held over the deployed districts
  (`RecordCheck`; the pass logs `predict: state record plausibility: 566 districts; advisory
  mean 0.815 p99 2.520, advisory and warning mean 1.672, most 5.99`; 0.349, 1.852, 1.022 and 5.51
  before Dec 22). The class levels leave room for the record under the national limits ("Room under
  the national limits"), so levels that storms raise to a limit do not drop it. Where a clause fails
  all the same, no district takes the record (the class levels serve) and the pass warns. The
  forecast's own check (`AdjustCheck`) now leaves a class's day after a closing out of its class's
  highest situation for the districts the record serves only (their later days are the record's
  check's); every other district counts both situations as before. In the Dec 15 replay it read
  advisory mean 0.310 and p99 0.880 before the record, and 0.344 and 1.677 with it (0.376 and
  2.838 had the 66% of the advisory's later days counted for all its days).

**The count** (`snowlight/predict/alert_levels.py`; `uv run snowlight predict alert-levels
--weather <labels folder>/weather.parquet [--check]`). From `mo-days-ed1.csv` and the same
pinned class history as the day after (`7550449a...`): an alert day is an LEA's school day in a
complete school year, October to May, a weekday that is not one of the record's days off, with
an alert class in the history; it had no school when it is closed or at home (a day with no row
counts as school held, so each share is a floor). 11,427 alert days: advisory 8,516, snow
warning 1,332, cold 765, ice storm warning 446, blizzard warning 368. The step prints the
held-out table below against the class level A serves a typical district, fails when first and
later days apart are not better than one level, or not better than the class level, held out,
for a served class, and with `--check` when the config's counts or pin differ.

**Held out** (leave one school year out). A as served is the served model (the committed model
and exposure, no live label, the deployed directory): each district's own class chance, and on
the school years the forecast history covers (2018-19, 2024-25, 2025-26) the full engine at the
9 PM code (the archive engine, "The archive engine (C2)"). The record's levels are learned on
the other years, first and later days apart, published as served:

| Class, school year | Days | Closed | A Brier | A log loss | Record Brier | Record log loss |
|---|---|---|---|---|---|---|
| Advisory 2016-17 (level) | 399 | 193 | 0.3950 | 1.1585 | 0.2585 | 0.7107 |
| Advisory 2017-18 (level) | 2,085 | 686 | 0.2720 | 0.8224 | 0.2343 | 0.6624 |
| Advisory 2018-19 | 3,710 | 1,460 | 0.3262 | 0.9943 | 0.2362 | 0.6657 |
| Advisory 2024-25 | 1,505 | 1,018 | 0.5348 | 1.5642 | 0.2777 | 0.7514 |
| Advisory 2025-26 | 817 | 310 | 0.3154 | 0.9662 | 0.2313 | 0.6553 |
| Advisory pooled | 8,516 | 3,667 | 0.3520 | 1.0579 | 0.2436 | 0.6811 |
| Snow warning 2017-18 (level) | 43 | 36 | 0.2906 | 0.7747 | 0.1384 | 0.4997 |
| Snow warning 2018-19 | 118 | 93 | 0.2846 | 0.7635 | 0.1718 | 0.5418 |
| Snow warning 2024-25 | 1,171 | 948 | 0.2803 | 0.7537 | 0.1494 | 0.4707 |
| Snow warning pooled | 1,332 | 1,077 | 0.2810 | 0.7552 | 0.1511 | 0.4780 |
| Cold 2017-18 (level) | 25 | 8 | 0.2719 | 0.8440 | 0.4480 | 1.1658 |
| Cold 2018-19 | 181 | 174 | 0.7924 | 2.2959 | 0.1092 | 0.3999 |
| Cold 2024-25 | 155 | 148 | 0.7795 | 2.2370 | 0.0401 | 0.1779 |
| Cold 2025-26 | 404 | 300 | 0.5963 | 1.6984 | 0.2077 | 0.6345 |
| Cold pooled | 765 | 630 | 0.6692 | 1.9210 | 0.1583 | 0.5038 |

- **The form.** First and later days apart beat one level for every served class pooled
  (Brier and log loss: advisory 0.2436 and 0.6811 against 0.2531 and 0.6998, snow warning 0.1511
  and 0.4780 against 0.1549 and 0.4886, cold 0.1583 and 0.5038 against 0.1625 and 0.5371), not
  in every school year. Advisory: apart better in 4 of 5 (2016-17 one level, 0.2526 against
  0.2585). Snow warning: apart better only in 2024-25 (1,171 of its 1,332 days); one level is
  better in 2017-18 (0.1370 and 0.4468 against 0.1384 and 0.4997) and 2018-19 (0.1675 and 0.5179
  against 0.1718 and 0.5418). Cold: apart better in 3 of 4 (2018-19 one level, 0.0701 against
  0.1092).
- **The held-out classes**, set before any score: a class serves only where the record beats A
  on both Brier and log loss in more than half its school years, and pooled. Cold passes (3 of
  4 years, and pooled 0.1583 and 0.5038 against A's 0.6692 and 1.9210) and serves (the lead's
  ruling of Dec 15), though it rests on 7 dates (1 in 2017-18, 2 in 2018-19, 1 in 2024-25, 3 in
  2025-26) and 2017-18 was worse: 25 days, 8 closed, the record 0.4480 and 1.1658 against A's
  0.2719 and 0.8440. Ice storm warnings do not (one
  level: 2 of 4 years; first and later apart: 1 of 4, pooled 0.4460 against A's 0.2794), nor
  blizzard warnings (1 of 2, pooled 0.3005 against 0.2661): both keep the class level.
- **The terms**, on the forecast years with the full engine (6,032 advisory and 1,289 snow
  warning days), set before any score: a term stays only where it lowers the pooled Brier and
  log loss. The snow shift lowers both for advisory (0.24589 and 0.68567 to 0.24504 and
  0.68402; 2024-25 better, 2025-26 better by 0.0001, 2018-19 the same: the class order's cap
  leaves it no room there) and stays; for snow warning it raises both (0.15149 and 0.47725 to
  0.15150 and 0.47735) and is left out. The standing (A's exposure term, its level calibrated
  to the record's share) does not lower both on top of the snow shift for advisory (0.24504
  and 0.68402 to 0.24503 and 0.68403) and raises both for snow warning (0.15149 to 0.15226):
  left out. Cold days take no forecast term in A; their standing was not tried.
- **Item 2** (an alert day right after a winter no-school day: 1,011 days of the served
  classes, 797 closed; 931 of 1,147 with ice storm and blizzard warning days). The lead's ruling
  of Dec 15: no separate level; each class's later days' level serves it. Held out by school
  year, rounded to whole percent as served:

  | Item-2 days, held out | Days | Brier | Log loss | Better than the later days' level, by school year |
  |---|---|---|---|---|
  | Served classes: the later days' level of the class (served) | 1,011 | 0.1521 | 0.4617 | |
  | Served classes: one own level pooled over the classes | 1,011 | 0.1873 | 0.5778 | 0 of 4 |
  | Served classes: an own level per class | 1,011 | 0.1506 | 0.4495 | 1 of 4 (2024-25; 2025-26 the same; 2017-18 and 2018-19 worse) |
  | Ice storm and blizzard: A's class level as served | 136 | 0.2831 | 0.7594 | |
  | Ice storm and blizzard: one own level pooled | 136 | 0.0418 | 0.2208 | 1 of 1 (2018-19, one date) |
  | Ice storm and blizzard: floored at the advisory later level (served) | 136 | 0.0959 | 0.3691 | 1 of 1 |
  | All 1,147: later days' levels, A on ice and blizzard | 1,147 | 0.1677 | 0.4970 | |
  | All 1,147: later days' levels, own pooled level on ice and blizzard | 1,147 | 0.1391 | 0.4331 | 1 of 4 (2018-19) |
  | All 1,147: as served now (later days' levels, the floor on ice and blizzard) | 1,147 | 0.1455 | 0.4507 | 1 of 4 (2018-19) |

  The own level per class is better pooled by 0.0015 Brier, mixed by school year (2017-18
  0.3038 against 0.2977, 2018-19 0.2281 against 0.2276, 2024-25 0.0993 against 0.1033) and by
  class (advisory worse, 0.2521 against 0.2473; cold 0.0168 against 0.0209 and snow warning
  0.0167 against 0.0305 better). All 136 ice storm and blizzard item-2 days are one date in
  2018-19 (no blizzard among them), so there is no held-out year to check a level of their own:
  they keep their class level, floored at the advisory later days' (the class order).

**Dec 14 and 15, replayed** through `forecast_file` (the 02:57Z, 10:57Z and 15:07Z files' inputs
and the Dec 14 day timeline; no live label), against the base (659e7d1) on the same inputs. Every
district's day reads a forecast: the pass's own 9 PM NDFD read at each file's time (the settled
reader over NOAA's bucket, read once and given to both sides), with each class day's forecast as
its published why read it. Missouri's Monday, 527 districts with B beside (150 closed):

| Monday, Missouri | A before | A after | B | C as published |
|---|---|---|---|---|
| Evening file (02:57Z, the class levels) Brier | 0.2049 | 0.1298 | 0.1265 | 0.1611 |
| Evening log loss | 0.6102 | 0.3751 | 0.4096 | 0.4620 |
| Morning file (10:57Z) Brier | 0.1800 | 0.1300 | 0.1497 | 0.1450 |
| Morning log loss | 0.5156 | 0.3772 | 0.5119 | 0.4281 |

A before is the published file (C as published, A where it computed none). The base replayed
reads the same in the evening, and 0.1807 and 0.5184 in the morning: the replay does not repeat
every forecast read of the published file (79 of Missouri's 566 Monday cells differ from it in
the morning). By class, in the morning file (A before as published): the 172 advisory districts
(108 closed) go from Brier 0.4443 and log loss 1.2024 to 0.2901 and 0.7749 (B 0.2818 and 0.8225,
C 0.3169 and 0.8492); the 57 warning districts (37 closed) go from 0.2352 and 0.6624 to 0.2379
and 0.6732 (B 0.3342 and 1.4827, C 0.2965 and 0.9196), a little worse: the morning's forecast had
already moved A there. In the evening file, before any forecast moved them, the warning districts
go from 0.2662 and 0.7256 to 0.2379 and 0.6732.

Missouri's 190 Monday advisory district-days read 39% (37% to 40% where the forecast moved
them; A showed 9% to 11% in the evening file and 7% to 27% in the morning's) and its 57 warning
district-days 75% (A showed 45% to 46%, then 35% to 74%); the 15 southeast districts whose
advisory tail counts for Tuesday read 39% (A showed 11% to 12%). No chance, late start or line
outside Missouri moves in any of the three files, nor any Missouri day with no alert class: its
319 Monday no-alert days (19 of them raised by the forecast in the morning file, as before) and
Tuesday's 149 day-after cells (the day after's 32%) and 402 other cells are the same. No ice
storm or blizzard warning was out in Missouri, so the floor did not bind.

**Limits.** One state, five school years, 53 advisory dates and 10 snow warning dates. A
floor: a day with no row is school held, and LR-7's question on codes 12 and 13 is still open. The advisory first-day share
runs from 31% to 62% between school years, and light-snow advisories will be over-called; the
record cannot see the snow. Cold rests on 7 dates, and 2017-18 was worse. The record's later day reads the closings the
pass reads, so a closing no list names is not a later day. The ice storm and blizzard floor rests
on the advisory record, not on those warnings' own days. The live board's no-worse gates test
nothing here: their frame (Oct 28 to Dec 4, fixed once, "Ours against our competitor on the live
board") holds no Missouri row, and extending it needs a new backfill of the board and a replay of
each of its days, so the Dec 14 replay above is the check.

### One state's alert history, rebuilt from public data (Dec 24, 2026: a tool, no chance moves)

**Why.** Missouri's served counts (the day after, and the alert days above) rest on the class
history of Dec 8, 2026, which was never committed and went with the machine it lay on ("The pinned
history" above). `snowlight predict state-history --state MO --out DIR` makes one state's part of
such a history again: from the deployed school directory, the public alert archive (IEM) for the
state's own weather offices, the zone outlines the repo's zone code uses, and the rules of
`predict labels` unchanged (the zones as they stood, the 9 PM snapshot, half of a district's
schools). It counts nothing served, scores nothing and reads no closing.

**When the rebuilt Missouri file is good** (written and committed before the command was first run
on real data; these limits are never moved). Both steps read the file as they read the pinned one:

| Step | Count | Pinned file | Good when the rebuilt file gives |
|---|---|---|---|
| `day-after-level` | pairs | 4,882 | within 1%: 4,834 to 4,930 |
| `day-after-level` | share closed | 32.49% | within 0.5 points: 31.99% to 32.99% |
| `alert-levels` | advisory days, first and later | 8,516 | within 2%: 8,346 to 8,686 |
| `alert-levels` | their share closed | 43.1% | within 1 point: 42.1% to 44.1% |
| `alert-levels` | snow warning days, first and later | 1,332 | within 5%: 1,266 to 1,398 |
| `alert-levels` | their share closed | 80.9% | within 2 points: 78.9% to 82.9% |

All six must hold. When one is missed, the reason is looked for (zone versions, heights, the
snapshot, a changed school directory) and a real fault is fixed; when it is still missed, this
section says so and nothing served is counted from such a file. The served counts and the pinned
SHA-256 stay as they are whatever comes out. The pinned file held every state's districts, so a
file of one state cannot have its SHA-256, however equal its rows are.

**The result** (Dec 24, 2026, after the limits were committed; the first run, and no rule was
changed after it): all six hold, each count the pinned one exactly.

| Step | Count | Pinned file | Rebuilt file |
|---|---|---|---|
| `day-after-level` | pairs | 4,882 | 4,882 |
| `day-after-level` | share closed | 32.49% (1,586) | 32.49% (1,586) |
| `alert-levels` | advisory days, first and later | 8,516 | 8,516 |
| `alert-levels` | their share closed | 43.1% (3,667) | 43.1% (3,667) |
| `alert-levels` | snow warning days, first and later | 1,332 | 1,332 |
| `alert-levels` | their share closed | 80.9% (1,077) | 80.9% (1,077) |

- The 14 counts of `model.day_after` and `model.alert_levels` in `config/predict.yaml` come out
  the same, cold and each class's first and later days among them, and so do the days and closings
  of every class and school year in the two held-out tables above.
- `mo-record-ed1.csv` (its SHA-256 pinned in `config/state-records.yaml`), which was made from the
  labels run's districts' and charter LEAs' histories, comes out byte for byte from the rebuilt
  pair, each district's county taken from its schools' points. It reads the five complete school
  years. The other six (2015-16 and 2019-20 to 2023-24) have no such check.
- The file: 29,046 district-days with an alert class (2015-16 to 2025-26, 527 districts),
  `weather.parquet` SHA-256
  `43dd6732a73c7649a44c98622913e127564e7de8260cc9986463f6a317fb77d0`; 2,182 days of the 39 charter
  LEAs, `weather-charter.parquet` SHA-256
  `b16b3ab58e34f9c001118742b93a27523636534b3a97d668dc22daf17d655032`. A second run, with the
  directory read from the live site, gave the same bytes.
- From 22,037 alert rows of six offices (DVN, EAX, LSX, MEG, PAH, SGF). Of the 293 zone versions
  they were issued for, 273 have the outline of the release of March 18, 2025 and 20 one from the
  archive (8 requests); none needed today's outline.

**How it differs from the labels run.** The rules are the same functions. It is given less: the
schools of the state's districts alone; the alert rows of the weather offices that have a zone of
the state in any zone-county release (a school near the state line whose nearest outline is of
another office's zone could differ; none did in Missouri, as far as the checks above reach); and
no county for a school, so each takes the county its point is in. For twelve states of the East
Coast, Florida to Massachusetts, the hurricane center's rows are asked for too: the archive holds
their tropical warnings of 2015-16 and 2016-17 under it. A zone version with no outline of its own
time takes today's from api.weather.gov and is named in `history.json`; the labels run stops
instead. An alert above some height counts its whole zone, as in every history here: the archive's
rows do not carry the words ("Heights in alerts"). A school year's file is asked for once and kept
in the weights cache, at most one request a second; Missouri takes about a minute and 500 MB of
memory. Only Missouri has been checked: another state's file has nothing of its own to be held
against.

**Two more files** (Dec 24, 2026, for the test in the next section): `weather-off.parquet`, the
class of the districts' days that are no school days (weekends, holidays, the summer), worked out as a
school day's is; and `weather-left.parquet`, the school days a winter alert over any school of the
district would have counted for by its first message and had left by the 9 PM snapshot (called off,
upgraded or ended early). The first two files are the same bytes as before.

### An alert that was made longer (Dec 30, 2026: the reader of past alerts repaired)

**The fault.** The reader of past alerts (`pipeline/snowlight/predict/alerts_history.py`) gave an alert the
end of its first message for ever, so that nothing sent later could leak into the past. An alert that was
made longer, often days before, then counted as no alert on the days added. On Jan 16, 2024 most of
Illinois had a wind chill warning, and the history said none. The site reads live alerts with their newest
end, so the past and the live day were not read alike.

**The rule now** (`HistoryRow.known_end`). While the first end stands, it is the end. Once it has passed,
the end is the last one the archive has: an alert is made longer before it runs out, so one that is still
out after its first end had been made longer by then. The archive says neither when nor what stood
between, and the 9 PM snapshot needs neither: what counts for a day was in effect after 6 PM the evening
before. An alert that was made longer and then called off or replaced by 9 PM adds no day.

**Checked against the messages themselves**, which carry their time: every message of 566 alerts was read
(166 in Missouri, Illinois, Ohio and North Dakota, and 400 drawn at random from the rest of the country).
Those alerts add 4,151 days to a forecast zone, and all 4,151 were really out at 9 PM the evening before, by
a message sent at least 3 hours earlier (half of them 17 hours or more). 1,546 alerts change a district's
day: 539 of them were read, the other 1,007 rest on the rule.

**How much it moves** (school years 2015-16 to 2025-26, alerts only): 39,154 school days of 10,453 districts
take another class, 38,737 of them from no alert. None goes down.

| Class | Before | Now |
|---|---|---|
| Advisory | 596,972 | 624,231 (+4.6%) |
| Extreme cold or wind chill warning | 51,305 | 56,610 (+10.3%) |
| Winter storm warning | 216,188 | 221,178 (+2.3%) |
| Blizzard warning | 22,561 | 23,203 (+2.8%) |
| Lake effect snow warning | 9,660 | 9,917 (+2.7%) |
| Ice storm warning | 7,433 | 7,717 (+3.8%) |
| Tropical warning | 7,932 | 7,932 |

**Who reads it.** `predict labels` and `predict train` (the class history, and with it `predict exposure`,
`forecast-climate`, `alert-levels`, `day-after-level` and `day-after-high`), the wind record,
`state-history`, the outlook's heads-ups (off), the tuning checks and the stations' wind days: all of them
get the longer end. No pass reads it, so no chance moves until a file is built again.

**What keeps the first ends.** The signed test on West Virginia and New Mexico (`state-history
--first-ends`; its note of Dec 30 below). Missouri's counts in the config, Ohio's and North Dakota's levels
and each district's own part are pinned to the files they were counted from and stand.

**Before `predict exposure` writes its file again**, the start of an extreme cold day needs a ruling ("Where
an extreme cold warning day starts"). Its edges, 0.8 and 2.0 such days a winter, were ruled on days counted
with the first ends: 0.8 was the most any district of Missouri, Illinois and Ohio had, 2.0 the lower quarter
of North Dakota's. Counted with the longer ends the same two are 0.9 and 2.3. New days on the old edges
would lower such a day's start by up to 31 points in a few places, for a change of unit and not for a
closing seen.

**Still open.** An alert called off between 6 and 9 PM still counts for the next day, as before. A later
message can move an alert's start, and the archive then has only the last start.

### No alert, right after a storm: the test on other states' files (registered Dec 24, 2026: nothing scored, no chance moves)

**What it asks.** What should we say on a school day with **no** winter alert that comes right after
a storm? Two things need days from outside Missouri. (a) Every state without a record of its own
takes Missouri's 32% for the day after a winter closing ("The day after a winter closing in every
state"). This winter, up to Dec 24, 2 of 257 such district-days outside Missouri closed. (b) When a
storm falls on a weekend or a day off nobody closes, so the next school day says 1%. In Missouri
such days often closed.

This rule was written and committed before anything of this section was counted. It is never edited:
what comes later is added below it.

**What was seen before the rule.** Missouri's shares by how far off the next school day is ("The
count", above: 35.9% the next day, 15.7% after a weekend, 17.9% after a weekend and a holiday
Monday), and a rough table of Missouri's first school days after days off, made the same day by a
quick script: about 18% closed after an advisory and about half after a warning. So Missouri gives
the numbers and cannot test them. Of West Virginia's and New Mexico's files nothing was seen: they
have not come.

**The files.** West Virginia's (due Jan 11, 2027) and New Mexico's (due Jan 19), and any later state
file that nobody here has opened by then. Never North Dakota's or Illinois', never Missouri's, and
no other file already opened (Ohio, Rhode Island, Kentucky, New York). A file that by the state's
own words lists only some of the days lost to weather is not used; that is said here before any day
of it is counted. Every file in hand on the day of the score goes in. A person or a lane that sees
no chance turns a state's file into the day file the scorer reads (Missouri's columns:
`leaid,date,call,scope,weather`).

**The rows.** One row is one district on one school day:

1. The day is a regular school day of the day after's calendar (`day_after.day_off`, `closed_day`), from
   October to May, in the school years 2015-16 to 2025-26, but not from March 2020 to May 2021 (the
   pandemic months). The regular school day before it is at most 4 days back, so the first day back
   from a longer break is no row.
2. The district's class for the day at the 9 PM snapshot is none, in the state's alert history as
   `state-history` makes it.
3. A day whose own winter alert was called off, upgraded away or ended early before the snapshot is
   left out and counted: any alert that would have counted for the day by its first message, over any
   school of the district, and no longer did at 9 PM. The lead has a test named LATE waiting for the
   same two files, and its words are not in these docs. If it is about called-off alerts, no row can
   be in both. If its words turn up and it reads other days that are rows here, the lead says in a
   new line here which test gets them, before either is run.
4. The file must hold the district's school year: it has a row of any kind for the district in that
   school year on some other day than the one scored. A silent year cannot be told from a missing one.
5. The day closed when its call is `C` or `H` (closed, or school at home). A day with any other call or
   no row counts as school held, as in Missouri's count, so every share is a floor. Days a four-day
   district always has off count as school held too, in Missouri and in the test alike.

A charter LEA has no class in the districts' history, so it gives no row, as in Missouri's count.

**The questions.** "The school day before" is the regular school day before the row's day.

| Name | The row's day is | Against 1% |
|---|---|---|
| `next_day` | the next day after a no-school day (`C` or `H`) whose class was a winter alert | Missouri's share of such days |
| `after_off` | the first school day after such a no-school day, with a weekend or a day off between | Missouri's share of such days, all gaps together |
| `off_advisory` | the first school day after days off whose strongest class was an advisory | Missouri's share of such days |
| `off_warning` | the first school day after days off whose strongest class was a winter storm, ice storm or blizzard warning | Missouri's share of such days |

A day off's class is worked out as a school day's is: at 9 PM the evening before, for 6 PM to 9 AM.
An alert that is out only between 9 AM and 6 PM of a day off counts for no day, as on a school day.
For the last two the district had no `C` or `H` on the school day before or on any of the days off:
school was held or it is not known. Days off whose strongest class is a cold, lake effect snow or
tropical warning are in no question. So a row is in one question only, and each is judged apart.

**Missouri's four numbers** are counted over the same rows by the same code, from the committed record
(`mo-days-ed1.csv`, its five complete school years) and the rebuilt history of the section above,
which met its limits. Each is checked by leaving one school year out, as the day after is, and is
shown a second time without the date that holds the most rows, to be read only. A number is set when
it has at least 100 district-days on 5 dates and beats 1% held out, on Brier and on log loss, all
years together. Else its question is "not set" and is never asked. What is tested is the share as the
page would say it, in whole percent. The numbers and this rule's limits go into one small committed
file whose SHA-256 the scorer checks.

**When a question passes.** The change in Brier score is the number's less that of 1%, averaged over a
state's rows; below 0 is better. Each state in the score has the same weight. All must hold:

1. At least 100 district-days on 5 dates. A state counts only when it has that by itself. With fewer
   everywhere the question is "not judged", which is never a pass, and none of its closings are shown.
2. The whole 90% range of the change is below 0. It comes from 2,000 draws of whole dates, each
   state's dates drawn apart, and runs from the 100th lowest to the 100th highest draw.
3. No state alone is above 0. A state with too few rows adds no weight, and can still stop a pass here.
4. The number is at most 10 points over the share that closed, each state with the same weight.

**When.** Once, when both West Virginia's and New Mexico's files are in. From Jan 26, 2027, the files
that are in are scored, even one state alone, by the same limits. After Mar 31, 2027 the test is
closed, scored or not. A question that was judged, yes or no, is never asked again on any file, and a
state that was in a score is never scored again. A question that was not judged may be asked once more
on a file that comes later, by the same limits.

**What a pass allows.** That the number is served in every state without a record of its own, by the
lead's ruling. A question that fails or is not judged allows nothing. A state's own file allows that
state's own number, counted as Missouri's was, by a ruling of its own; it is no part of this test.

**Dec 25, 2026: the test named LATE is closed unscored.** Its rule was never written into these docs and
its text is lost, so no file is scored by it, and West Virginia's and New Mexico's days belong to this
test alone. This note belongs to point 3 of "The rows" above. It stands here because the rule's words are
kept byte for byte as they were registered.

**Missouri's four numbers, counted** (Dec 24, 2026, after the rule above and the code that counts and
scores were committed; nothing was changed after the first count). All four are set.

| Question | District-days | Dates | Closed | Share | Said as | Brier 1% / held out | Log loss 1% / held out | Without the largest date |
|---|---|---|---|---|---|---|---|---|
| `next_day` | 3,684 | 42 | 1,246 | 33.8% | **34%** | 0.3316 / 0.2469 | 1.5642 / 0.6917 | 1,245 of 3,387 (36.8%) |
| `after_off` | 849 | 9 | 140 | 16.5% | **16%** | 0.1617 / 0.1493 | 0.7678 / 0.4915 | 71 of 419 (16.9%) |
| `off_advisory` | 3,346 | 22 | 699 | 20.9% | **21%** | 0.2048 / 0.2020 | 0.9700 / 0.6227 | 571 of 2,905 (19.7%) |
| `off_warning` | 596 | 7 | 253 | 42.4% | **42%** | 0.4161 / 0.3163 | 1.9607 / 0.8419 | 104 of 344 (30.2%) |

- **They swing from winter to winter.** Closed by school year: `next_day` 35%, 13%, 23%, 57% and 49%
  (2016-17, 2017-18, 2018-19, 2024-25, 2025-26); `after_off` 0%, all 51, 2%, 16% and 55%;
  `off_advisory` 11%, 38%, 9%, 30% and 62%; `off_warning` 0% of 129, 54% of 369, 0 of 4 and 59% of 94,
  with none in 2017-18. Each number beats 1% over all years together, not in each: held out it is worse
  on Brier in 2017-18 (`next_day`), 2016-17 and 2018-19 (`after_off`), 2018-19 (`off_advisory`), and
  2016-17 and 2024-25 (`off_warning`).
- **`off_warning` rests on few storms:** 7 dates, and one of them holds 252 of the 596 days.
- **Against the day after's own count** ("The count", above): the 849 days and 140 closings of
  `after_off` are its 559 and 290 pairs. Of its 4,033 next days 3,684 are here. In 329 the day's own
  alert was called off by 9 PM (186 of them closed), and in 20 the closing itself fell on one of the
  calendar's days off. 143 more days were left out for a silent year. A second count from the rule's
  words, by code that shares nothing with the first, gave the same days, dates and closings.
- **What each needs elsewhere.** By limits 2 to 4 a number can pass only where enough closed:
  `next_day` at least 24%, `after_off` more than 8.5%, `off_advisory` more than 11%, `off_warning` at
  least 32%.
- **The frozen file** is `pipeline/data/predict/state-test.json`: the limits, the numbers and the
  SHA-256 of the files they were counted from. Its own SHA-256, which the scorer checks, is
  `9c45120981cc0f50830b9b86616f615ae6aedbc3b026605312a36d0d85016c40`. The alert history is not
  committed; `state-history --state MO --first-ends` makes it again, and `state-test-levels --check` then
  compares.

**What to run when a file arrives** (from `pipeline/`; `DIR` is outside the repository):

1. `uv run snowlight predict state-history --state WV --first-ends --out DIR/WV`: the state's alerts, about
   a minute. It reads no closing. (`--first-ends` since Dec 30, 2026: the note at the end of this section.)
2. `uv run snowlight predict state-test --state WV --days WV.csv --weather DIR/WV/weather.parquet
   --state NM --days NM.csv --weather DIR/NM/weather.parquet`: the score, once. From Jan 26 one state
   alone is taken.

The second says YES, NO or NOT JUDGED for each question. It says nothing and keeps nothing when a file
is not what it must be, so a broken file can be mended and tried again; the reasons it gives never say
who closed. Once it has scored, its receipt is in `~/.snowlight/state-test` and it refuses the same file
and the same state. The receipt guards against a second run by mistake and goes with its machine, so
**the result is written here the same day**, passed or not.

**Rehearsed** (Dec 24, 2026). Both commands ran on both states: the real alert histories (West Virginia
56 districts, New Mexico 95, every zone outline found) and made-up closings, with a receipt folder of
its own. West Virginia alone was refused, the two together were scored in 6 seconds, and the second run
was refused. No closing of either state was read. `tests/predict/test_after_storm.py` holds the rest on
made-up states: one question that passes, one that fails, one with too few rows, one with rows an
alert left, each limit alone, a changed rule file, a broken file, and the second count by other code.

**Added Dec 24, 2026: other states no longer take the 32% on a day with no alert** ("The day after a
winter closing in every state"). The 2 of 257 above are the days through Dec 17; Dec 18 had 7 more,
1 of them closed, so 3 of 264. The rule, its limits, its numbers and its frozen file stand as they
are, and `next_day` is still asked as written: 34% against 1%. Only what an answer changes is
different. A pass no longer keeps a number that serves, it lets one come back, by the lead's ruling,
which then says whether that is the test's 34% or the 32% of the record the line `day_after_lent`
lends. A fail, or no answer, leaves other states at 1%.

**Corrected Dec 25, 2026: they still take it.** The line named in the paragraph above went to
`"alert_days"` in the code on Dec 24, the site never served it so, and it is back at `"on"` until the
project's owner rules ("The day after a winter closing in every state"). So the words above this pair
of notes hold as they were written. If the owner takes the number away before the test is scored, the
note of Dec 24 holds from that day.

**Answered Dec 25, 2026: other states follow the day's forecast high** ("The day after a winter closing,
by the forecast high"), 1% to 14% (Kentucky, at Missouri's level, 8% to 49%), and neither the 32% nor a
flat 1%. The registered question `next_day`
stands as written, 34% against 1%, and does not judge that rule. A pass would say that the level of
other states is too low, and that level then needs a new ruling. The ruling of that day advises adding
the rule itself as a question, at Missouri's level and at the other states', against 1%, before West
Virginia's file is due on Jan 11, 2027: a state is scored once, so it would have to go in the same run.
Whether the registered test allows it is the lead's to say, and the next note has the answer.

**Added Dec 25, 2026: the rule by the forecast high is asked too.** The lead's decision, before any day of
West Virginia's or New Mexico's files was here. The registered words say that they are never edited and
that what comes later is added below, and nothing in them closes the list of questions. So the rule
above, its four questions, their numbers and limits and `state-test.json` stay as they are, byte for byte,
and their answers come out the same with this or without it (a test holds that). The limits below were
written, and frozen, before any day of either state's file was here.

*The rows* are the registered rows of `next_day` and `after_off` together: a school day with no alert right
after a no-school day under a winter alert, the days this rule serves. Each takes its district's forecast
high as the grid of 9 PM the evening before said it, read as a pass reads it. A row with no high is left
out and counted, by state and school year, and never guessed. `next_day` and `after_off` still count it.

*The questions*, each against 1%, with what is said by the high, 32 F or less to 45 F or more:

| Question | 32 or less | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 or more |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `high_full` | 49% | 44% | 40% | 36% | 32% | 28% | 24% | 21% | 18% | 15% | 13% | 11% | 10% | 8% |
| `high_lower` | 14% | 12% | 10% | 9% | 7% | 6% | 5% | 4% | 4% | 3% | 3% | 2% | 2% | 1% |

`high_full` is the level of Missouri's record, `high_lower` that of every other state. It is the rule's own
number: what the forecast's snow adds to it on a pass is not in the test.

*When one passes.* The registered limits, on a number that differs from day to day. The change is the mean
over a state's rows of the squared miss of what the rule says less that of 1%; below 0 is better.

1. At least 100 district-days with a high on 5 dates, by a state itself. With fewer everywhere it is "not
   judged".
2. The whole 90% range of the change is below 0, from 2,000 draws of whole dates, the 100th lowest to the
   100th highest, with a seed of its own.
3. No state alone is above 0, one with too few rows included.
4. What was said on average is at most 10 points over the share that closed, each state with the same weight.

*What an answer allows.*

| Answer | Then |
|---|---|
| `high_full` passes (also when both do) | Each scored state with rows enough takes the full level (`full: [mo, ky, wv, nm]`, once `config.py` lets that list hold them). The level of the other states needs a new ruling |
| Only `high_lower` passes | The lower level stays |
| Neither passes | 1% may be served there, only by a new ruling |
| Not judged | Nothing. What is served stays |

*What is hidden.* A registered question that is not judged shows none of its closings. These two hold its
rows, so when `next_day` or `after_off` is not judged in the same run and these are, only YES or NO and the
names of the limits missed are said and kept.

*The run.* The same run and the same receipt, in a part of its own (`after_high`) with the SHA-256 of the
frozen file, of the code and of the highs. A state is scored once: one in a run where any question was
judged, these two included, is never scored again. A question judged is not asked again.

*What must close for a pass.* On frozen days alone, 32 F or less, the full level passes from 39% closed (better
than 1% from 25%, but limit 4 asks 39%) and the lower one from about 8%; both need more when the closings
sit on few dates. Over every day that can be a row the full level says 25% on
average in West Virginia and 18% in New Mexico, and the lower one 6% and 4%. There the full level needs about
13% to 20% closed in West Virginia and 10% to 16% in New Mexico, and the lower one 3% to 7% and 2% to 6%: the
smaller number when the cold days close more, as the rule says, the larger when every day closes alike. Limit
4 asks about 12% of the two together at the full level.

*The frozen file* is `pipeline/data/predict/state-test-high.json`: the constants, the table above, how the
high is read and the limits. Its SHA-256, which the scorer checks, is
`beb3326d571a1f671f929e57bb2bf25386009606e56adb95c2fce348f827f54e`. A later change to `config/predict.yaml`
does not change what is asked.

*How far back the highs go* (asked of the archives on Dec 25, 2026). NCEI's archive of the grid begins in
June 2018 and the AWS bucket in April 2020, so the three winters from 2015-16 to 2017-18 have none and their
rows are left out here. The days below are those that can be a row, told by the alerts alone:

| School year | West Virginia: days with a high | New Mexico: days with a high | From |
|---|---|---|---|
| 2015-16 | 0 of 183 | 0 of 317 | none |
| 2016-17 | 0 of 167 | 0 of 241 | none |
| 2017-18 | 0 of 288 | 0 of 92 | none |
| 2018-19 | 283 of 297 | 256 of 375 | NCEI |
| 2019-20, to February | 170 of 170 | 122 of 275 | NCEI |
| 2021-22 | 196 of 196 | 241 of 241 | AWS |
| 2022-23 | 151 of 151 | 256 of 256 | AWS |
| 2023-24 | 144 of 144 | 177 of 177 | AWS |
| 2024-25 | 222 of 222 | 246 of 246 | AWS |
| 2025-26 | 346 of 346 | 80 of 80 | AWS |
| All | 1,512 of 2,164, on 104 of 158 dates | 1,378 of 2,300, on 96 of 158 dates | |

NCEI's folders have holes: on 17 evenings of New Mexico and one of West Virginia no file from the three
hours before 9 PM was kept, on one more the folder is missing, and on one the files did not read. Those days
have no high, as a pass would say of them; an older file never stands in. No airport's forecast stands in for
the grid either, as it did on 11 of Missouri's dates.

**What to run for it** (from `pipeline/`; it goes between the two commands of "What to run when a file
arrives", and adds to the second):

1. `uv run snowlight predict state-highs --state WV --weather DIR/WV/weather.parquet --out DIR/WV`, and the
   same for NM, before the day file is opened. It is given no closing: it asks for every district-day
   that would be a row if the district had closed. It sends at most one request a second and picks up where
   it stopped. If the archive does not answer for some evening it writes nothing and says so; run it again.
   Only where that goes on for days, `--accept-gaps` writes those evenings as having no high.
2. `uv run snowlight predict state-test --state WV --days WV.csv --weather DIR/WV/weather.parquet --highs
   DIR/WV/highs.parquet --state NM --days NM.csv --weather DIR/NM/weather.parquet --highs
   DIR/NM/highs.parquet`: the score, once, with all six questions. Without `--highs` it is refused. If the
   archive cannot be read at all, `--without-highs` scores the registered four alone, and these two are
   then never judged on those states.

It refuses highs that were changed, or read for another state, alert history or frozen file.

**Rehearsed** (Dec 25, 2026), with both states' real alert histories, their real highs and made-up closings,
and a receipt folder of its own. No closing of either state was read. The highs took 36 minutes for West
Virginia, stopped once and picked up, and 30 minutes, 450 requests and 350 MB for New Mexico; NCEI takes
half a minute or more to list one day. The score took 4 seconds. Without `--highs` it was refused, West
Virginia alone was refused, and so was a second run. The new lines read, on closings that a coin made:

```
predict state-test: WV: 351 rows left out of the questions by the forecast high, with no high read (2015-16 105, 2016-17 85, 2017-18 154, 2018-19 7)
  high_full, WV: 817 district-days on 97 dates, 341 closed, 25.2% said on average
predict state-test: high_full: YES: 21.6% on average against 1%, on NM and WV: change -0.0967 (90% range -0.1100 to -0.0845); 41.8% closed
predict state-test: high_lower: YES: 5.1% on average against 1%, on NM and WV: change -0.0286 (90% range -0.0345 to -0.0229); 41.8% closed
predict state-test: NM and WV take the level of Missouri's record; the level of the other states needs a new ruling
```

`tests/predict/test_state_test_high.py` and `test_state_highs.py` hold the rest on made-up states: each
answer, too few rows, highs that are missing, numbers that stay hidden, changed files, a stopped fetch, and
the registered answers alike with this and without.

**Added Dec 30, 2026: its alert history is made with `--first-ends`.** Until that day the reader of past
alerts gave an alert the end of its first message for ever, also when it was made longer days before ("An
alert that was made longer"). The rule above was registered, and its numbers were counted, on that
reading. What was signed stands, so the test keeps it: `state-history --first-ends` reads as before, and
`state-highs`, `state-test` and `state-test-levels` refuse a history made without it. A history made before
Dec 30, 2026 is taken as it is. No word, number, limit or file of the rule moves, and no closing was read.

### A storm over the days off (Dec 24, 2026: the pass keeps them; a Missouri chance from them is built, switched off)

A storm on a Saturday closes nobody, so nothing the pass kept told the Monday after from any other
calm Monday. With a warning on every district of four states for Sunday Jan 3, 2027, over by evening,
the real code said 1% for Monday Jan 4 in all 404 districts tried. The record the labels read
(`snapshots`) holds school days only, and the alert memory is 30 hours.

**What the pass keeps** (`snowlight/predict/days_off.py`, the state's `days_off`). Each pass takes every
district's weather class for the days off it forecasts, as it takes a school day's: the strongest class
of the alerts that reach 6 PM to 9 AM, as at 9 PM the evening before on the district's own clock. A day
off is a Saturday, a Sunday or a day most Missouri districts have off (`day_after.day_off`), from
October to May. Days over 10 days old are let go. It is a part of the state of its own: the labels, the
learning step, the evidence store and the frozen record never read it, and `snapshots` is what it was.

**Not known is never "no alert".** A state that was lost, one made for another directory, a day the
passes missed at 9 PM (`learn.snapshot_slack_minutes`) and an entry that does not read all give no class.
A state from before Dec 24 has no `days_off`, and code from before it drops the part when it writes the
state back: the next days off start again from nothing.

**The line.** `predict: days off: <day>: N under a winter alert of K known; <day>: ... (of D districts)`,
one line on every pass whose state holds a day off. K is under D until 9 PM is close on every district's
clock, and stays under D where the passes missed it.

**One calendar for the day before.** "The school day before" was told two ways: by the record's calendar
where the record of the day after and Missouri's alert days read it, and by the site's calendar, over a
break of any length, for the rest (`none_after`, `advisory_after`, the private schools, the frozen
record's situation, the log line). So on Monday Jan 4 the pass still counted the closings of Dec 23 as the
day before's. Now one function tells it everywhere (`serve.closed_before`, over `day_after.closed_day`):
the weekday before that is not a day off, at most 4 days back, and none on a day most Missouri districts
have off. The Tuesday after a holiday Monday so reads the Friday; it read the Monday.

**Proved on whole files.** The real model over 1,708 districts and 1,842 private schools, half of them
closed the day before, was asked for 65 school days from the code before and the code after: with no
class, an advisory, a storm warning and a cold warning out, each with and without 6 inches of snow. Of
the 520 files 478 are byte for byte the same. In the other 42, days with no alert next to a break or a
holiday, no chance, no late start and no base number moves: the flags `borrowed` and `thin` do, where a
base no longer says that the day followed a closing.

#### A chance that starts from it, in Missouri (built Dec 24, 2026; switched off)

**The rule.** A school day of a Missouri public district starts at Missouri's own share of such days,
`off_advisory` or `off_warning` of "The numbers" above, when all of these hold:

- the days off just before it are a weekend, or a weekend and one more day off: the school day before is at
  most 4 days back, by the one calendar;
- the strongest class over those days off was an advisory (21%), or a winter storm, ice storm or blizzard
  warning (42%). A cold, lake effect snow or tropical warning as the strongest gives nothing, and one day
  off whose class is not known gives nothing for the whole gap;
- the day has no class of its own. A storm still on at 9 AM gives it one, and that class's own rule serves;
- the district did not close on the school day before the days off, nor on one of the days off. Where it
  did, the day after's own rule stands.

The forecast's snow or ice raises the day from there, up to what the day after may reach, and the rounding
is the day after's. A Missouri charter district takes it as it takes the day after's number. No private
school and no other state takes it: the share is not lent. The base is `days_off`, with the state and what
was out (`storm`). It names no alert, so every reader that asks whether a day had one is told no. It is
`snowlight/predict/serve.py` `_days_off_cell`.

**The switch is one line of one file:** `serve` under `model.days_off.mo` in
`pipeline/config/predict.yaml`, `"off"` today. `"on"` turns the rule on from the next pass, and the page
How Snowlight guesses tells of it from the next build of the site, which reads the same line
(`web/tools/days-off-switch.ts`). `"off"` takes both away again. The quotes stay: a bare `off` is false in
YAML and is refused. While it is off nothing reads the days off for a chance, and every file is what it
was. A chance that moves because the line was turned gets no "Up from" words. The counts beside the line are
held to `state-test.json` by a test.

**What it rests on.** Few storms: 3,346 district-days on 22 dates for the advisory's 21%, and 596 on 7
dates for the warning's 42%, one of which holds 252 of them. They swing: 11%, 38%, 9%, 30% and 62% by
winter after an advisory; after a warning 0 of 129, 54% of 369, 0 of 4 and 59% of 94. Each number beats 1%
over all its years, not in each. Missouri's rows were seen before the rule was written, so they prove
nothing about it, and no other state's record has judged it: the state test above asks the same two
questions of West Virginia and New Mexico. **The lead's ruling of Dec 25, 2026: it stays off until those
two records are scored.** Turning it on after that is the lead's ruling too.

**Neither number is proven better than 1% in Missouri itself.** The state test's own limits, read on
the rows the numbers were counted from (Dec 24, 2026, after the switch was built), say NO to both,
as the range is not wholly below 0 when whole dates are drawn again:

| The number | Change in Brier score against 1%, 90% range by date | The share that closed, 90% range by date | Dates on which no district closed | Without the largest date |
|---|---|---|---|---|
| 21%, after an advisory | -0.040, from -0.095 to +0.007 | 9% to 35% | 9 of 22 | 20% (571 of 2,905) |
| 42%, after a warning | -0.172, from -0.289 to +0.057 | 15% to 57% | 4 of 7 | 30% (104 of 344), so 42% is over 10 points too high |

For the day after a closing, the same reading says YES to `next_day` (34%: -0.187 to -0.031) and NO
to `after_off` (16%: -0.082 to +0.011). Both numbers here are still nearer to what happened than 1%,
which is what the page says until the two states' files have judged them (the ruling above). What is
left to rule on then: 21% and 42%, or a lower number after a warning (30% is the share without its
largest date). **The page's words go with it:** "more than 2 in 5 districts" is the 42%, and its range starts
at 15%.

**What it does not do.**

- The first day back from a longer break is not served: Monday Jan 4, 2027 stays at 1% with the switch on.
  By the calendar 16 days off come before it, Dec 19 to Jan 3, and the record counts a weekend and one day
  off at most, so it has no share for such a day.
- A day most Missouri districts have off is not served, such as Martin Luther King Jr. Day. The Tuesday
  after it is.
- A pass that did not read the district's alerts at 9 PM before each day off says 1%, as with the switch
  off, never a guess.

**Before it is turned on:** the site that knows the base has to be live. A page from before it, and the
iPhone app until it learns the base, shows the chance with no words of why. The words: "A winter storm
warning was out over the days off. In Missouri, more than 2 in 5 districts have no school the first day
back." The day's log line then ends `; N from a state's record of a storm over the days off`.

**The proof on made-up alerts** (`predict drill --day DATE`, "The storm drill"). A storm over the days off
before DATE, and none after, through the real loop with the switch off and then on:

| DATE | The storm | Missouri, off | Missouri, on (advisory, warning) | Kansas, off and on |
|---|---|---|---|---|
| Mon Jan 11, 2027 | Sat and Sun | 1% | 21%, 42% | 1% |
| Tue Jan 19, 2027 | Sat to the holiday Monday | 1% | 21%, 42% | 1% |
| Mon Jan 18, 2027 (the holiday) | Sat and Sun | 1% | 1% | 1% |
| Mon Jan 4, 2027 | Fri Jan 1 to Sun | 1% | 1% | 1% |

With the switch off the 520 files of the check above came out byte for byte the same from the code with this
rule as from the code before it, even where every district was said to have had a storm warning over the
days off.

`tests/predict/test_days_off_serve.py` and `test_drill_days_off.py` hold these, with a lost state, a class
not known, a storm still on Monday morning, a closing on the Friday, charters and private schools.

## The forecast history (S7-F, piece F1: data only)

Nothing on the site changes with this piece, and `predict.yml` serves exactly as before. It
gathers what the night-before chance (pieces F2 and F3) will learn from.

**The forecast.** The Weather Service's forecast grids (NDFD, the forecaster-edited 2.5 km
grids behind weather.gov), read by `pipeline/snowlight/predict/ndfd.py` from the public NOAA
bucket on AWS (from April 2020) and NCEI's archive (2018-19 and 2019-20). Three elements:
snow amount and ice accumulation (6-hour periods) and apparent temperature (hourly; the wind
chill when it is cold). A run is the three elements issued in one half hour; it counts 10
minutes after its time (and never before AWS wrote all three), and only while it is at most
3 hours old.

The delay and the archive copies, measured by the history's prepare step over every listing of
2018-08-14 to 2026-06-15 (2,863 days, 391,656 objects, 3.7 GB of listings, 21 minutes, on
2026-10-21): of the 181,524 AWS objects of school days written within 3 hours of their stamp,
0.50% were written over 10 minutes late (98th percentile 7.7 minutes, longest 167 minutes), so
the delay stays 10 minutes. Left out of that measure: 4,429 school-day objects written over a
day late and 11 written 3 to 24 hours late. AWS's first weeks (stamps 2020-04-17 to 2020-05-29)
were uploaded in bulk on 2020-06-01 to 06-03, 1 to 46 days after their stamps (6,139 objects);
a day on which AWS wrote at least 100 objects over a day late is such an archive fill, and its
objects count from their stamp plus the delay, as NCEI's files do (NCEI keeps no publication
time either), and are flagged in the sample table (`archive_copy`). Any other late object keeps
its write time (19 written a day late in 2023 and 2025, 12 written 3 to 24 hours late): its run
is too old by then and never counts. Read as publications, the bulk upload alone made 2.4% of
the school days' objects "late" and would have set the delay to 8 days, every code unknown.
Hours of school days with no run at most 3 hours old: 6.1% in 2018-19 and 8.2% in 2019-20
(NCEI's sparse evenings), under 0.4% in every AWS season. NCEI has no folder for 12 days
(2019-01-06, 06-15, 06-16, 07-28, 09-16, 11-17 to 11-22, 12-20; it answers 404): such a day
lists no files, the other day's runs still count, and a sample with no run says
`day_not_in_archive`. A day that does not list after the retries makes its nights unknown
(`listing_failed`, with the error), and no night stops a job. Prepare also probes the run newest at 03:00 UTC on the first night of every week, or at
12:00 UTC when none counts at 03:00 (its heads only, as a night reads them). On 2026-10-21 it
probed 343 of the 349 nights (6 had no run at either hour): no element failed to read, 12 runs
were stamped at the end (August to October 2018), 4 held their messages twice, and the 6 runs
of 2018-09-24 00:16 to 02:46 were refused. Prepare fails, and the matrix never starts, when the delay
is over 30 minutes, a season's school-day hours are gaps more than half the time, over 1% of
days did not list, or a month's probed runs mostly have an element that does not read.
Collect fails when a month's samples mostly come from runs or listings that did not read (the
share by month is in `manifest.json`). Every decode asserts the grid (a change stops the history), reverses every odd
row (the grids are scanned back and forth), and reads each school's cell. The window is the
periods ending 06, 12 and 18 UTC on the school day (7 PM to 1 PM Eastern, 6 PM to noon
Central, 5 PM to 11 AM Mountain, 4 PM to 10 AM Pacific, an hour later in daylight time),
less what is already over (whole periods, and the elapsed part of the period under way, below);
apparent temperature is read at 7 AM local. A district's value
is the one at least half its deciding schools reach (the class's rule), and its bucket is
one of 0 quiet, 1-5 snow (0.5, 2, 4, 6, 9 inches), 6-8 ice (0.01, 0.10, 0.25 inches), 9-12
feels (10, 0, -10, -20 F or colder), 13 unknown.

Every snow and ice message holds a whole 6-hour period, the period under way included. The
first message of a run is stamped from the run's reference time, but its values are the
whole period's: measured against the same period in the last run before the period began,
cell by cell where it held 1 inch or more (0.1 inch of ice), the median ratio stays 1.00
however late in the period the run comes (8% of the period left on 2025-01-06 snow, 2022-02-03
ice; 42% on 2019-01-19 snow and 2018-10-14 snow). So a message of the period under way holds
snow before the run too, and the window counts that period only for its share still to come at
the time asked (as of: the class snapshot, 9 PM the evening before, or the pass if earlier), at
an even rate through its 6 hours, the forecast giving no finer split: a run read at 03Z counts
half of the 00-06Z period, and nothing of a period already over (SF-R5-1, fixed in
advisory-sane L5: counting the period whole said "overnight" and "by 10 AM" of snow already
down, 71 of 85 Mountain lines on 2023-02-23). The overnight part of the words is counted the
same way. The stored history (2018-19 to 2025-26) was collected before the fix, with the period
under way whole; a rebuild counts it the fixed way. Spec-f section 4 had assumed the part after
the reference time; pieces F2 and F3 name the period's start. NCEI's files stamp the periods
two ways: until 2018-10-30 13:15Z every message at its period's end, after it every message at
its start (the first at the reference time). Both read as the period ending at the message's
end, once every message is checked: 6 hours long, ending 00, 06, 12 or 18 UTC, one reference
time, ends rising, the first the period under way (the sample table's `period_stamp` says
`end` or `start`). Checked on 58 runs of every school year from 2018-08-15 to 2026-01-26
(13 stamped at the end, all before 2018-10-30 13:47Z, 44 at the start, one refused, below;
an end-stamped run of 2018-09-14 decodes and reads its window) and by prepare's probe (below). A run whose file holds another run (its first reference time not
within an hour after the run's time: NCEI's `201906030016` and `0017` files hold the run of
2019-07-03 00:30, and its six runs of 2018-09-24 00:16 to 02:46 hold those of 2018-10-24) is
refused before any value is read, and the run before it is used (`refused_runs` in the sample
table, the runs in each job's summary). Some NCEI files hold every message twice (half the
runs of 2019-08-19 and 2019-09-09): a repeated period is read once, and only when both copies
are the same bytes (`repeated` in the sample table). An element whose file
does not read leaves only its own values unknown (`element_error`; `run_error` when none
read), and the code is 13 only when the unknown value could change the bucket.
Every range read is checked against the file's size the host states (Content-Range, or a 416's
`bytes */N`), kept from the file's first answer that states it (a whole-file 200 is checked
against its own body length, which never sets the size): one that returns fewer bytes than the
file holds there, another range or another size, or a 416 without a size (S3 sends no
Content-Range with it) inside the size an earlier answer gave, is asked again up to 4 times (2,
4, then 8 s apart; `--range-attempts`) and is then an error of its element. A head the file
itself cuts short, or a file that ends inside a frame line (from its first `*`), is an error of
its element too, never a crash, and so is a file that ends inside its last message's body (the
walk checks that message ends in `7777` at the file's end), whether or not the night reads that
message: AWS's ice file `YZUZ98_KWBN_202412172147` ends 27 bytes into its last message
(1,709,991 bytes; its frame declares 150,916 more), which stopped the night of 2024-12-18 in
run 39698719822. Each job logs every run that did not read, whole or in part, and collect's
`manifest.json` totals them by run-night, a run counted once for each night that samples it
(`run_totals`: `run_nights`, `run_error`, `element_error`; collect prints `run-nights N,
unreadable N, with an unreadable element N`).

**The history workflow** (`.github/workflows/predict-forecast-history.yml`) streams the
2018-19 to 2025-26 school nights on GitHub's runners: 80 jobs (school year by months), each
about 30 nights, 25 runs a night, about 140 MB a night read and dropped at once. It keeps a
bucket per district, night and sample hour (every whole local hour from 8 AM the day before
to 4 AM, three per slot), and the tables that say how good the feed was: each sample's run
and its age, each object's lateness, the hours with no usable run, how each run stamped its periods,
and the runs and elements that did not read. It runs once when its workflow file lands and
whenever the owner starts it (Actions, "predict forecast history", Run workflow). It costs
nothing (a public repository's runners, public buckets, no key) and commits nothing: the
results are the artifact `forecast-history` (kept 90 days), with `manifest.json` listing
every file's SHA-256. Piece F2 downloads it to `pipeline/.cache/predict/ndfd-districts/`.

**Kept past 90 days** (each-school P0). The same workflow's `keep` job runs on its own two
monthly schedules (10:41 and 10:47 UTC on the 2nd; `KEEP_CRONS` in `forecast_history.py`), and
the backfill never runs on either. For `forecast-history` and `label-night-forecast-extract` the
first run keeps the newest copy and the second the pinned copy the committed model learned from
(`KEPT_PINS`: manifest SHA-256 77b684fe of run 39748984910, and 4a58d614 of extract run
40262501880), so a newer backfill never lets that copy expire; a run holds one artifact of a
name, hence two runs. A copy is taken only from this repository's own runs on its default branch
that succeeded: a run of the workflow that makes it (on push or by hand), or a keep run whose
keep job for it succeeded. A copy from a fork, another branch, another workflow or a failed run
is passed over, and so is one whose run does not read. Each copy taken has every file checked
against its `manifest.json` SHA-256 (a copy with a missing, extra or changed file is passed over
with a warning, and the next older one tried), is uploaded again under the same name for
another 90 days, and is read back: the run fails unless the kept copy's manifest SHA-256 is the
original's. A staged copy whose manifest differs is refused before anything is uploaded. Each
schedule has its own concurrency group, so a pending keep is never dropped behind a running
backfill. It reads and uploads only: nothing is deleted, committed or published, and the serving
workflow is not touched. Three runs fall within an artifact's 90 days, so one missed month loses
nothing.

**The record kind** (each-school P0). The evidence store (docs/live.md) gains kind `record`, each
school's own record, one day a key. Only the daily record job writes it (each-school P2a1,
workflow `each-school record`; "Each district's own record" above). It holds codes, ids, counts
and times only. The writer refuses, before anything is written, a version whose bytes hold `://` or
`www.` (a backstop: the record job checks its decoded rows too), and a push after which a
database would hold over 2 MiB raw of one day (every version of it together) or over 30,000,000 B
stored in the kind, counting every record version either database holds and the ones offered.
The cap is under a tenth of the 313,840,866 B left under the 300 MiB warning when each database
held 731,934 B (Nov 13 2026, live-read run 43431486056).

Each sample keeps two codes: `code` reads a school whose cell has no value as unknown, and
`code_filled` reads it as nothing forecast of that element; `missing` says which element had
no value (1 snow, 2 ice, 4 apparent temperature). Some offices issue no grid of an element:
on 2025-01-06 no ice grid covered about 18,000 of the 93,116 deciding schools (most of the
West) and no snow grid about 900 around Tampa Bay. Piece F2 picks the reading.

**The heads-up files.** `snowlight predict headsup` downloads the watches and cold
advisories (WS.A, BZ.A, LE.A, WC.A, EC.A, HU.A, TR.A, CW.Y, WC.Y) of every school year from
2015-16 from the same IEM service as the warning files, 12 requests and 28 MB, into
`pipeline/.cache/predict/mesonet.agron.iastate.edu/watchwarn-headsup-csv/` (its own cache;
the weights build's files are untouched), each with its SHA-256 provenance, and writes the
rows per season and code to `out/internal/predict/headsup.json`. Tropical Storm and Hurricane
Watches are issued until further notice, like the warnings, and IEM keeps a placeholder end
days later on a row no product ended: such a row ends when its event's last explicitly ended
row did (30 rows of 2015-16 to 2017-18, cut by 5.5 to 21 days; the count per season is in the
report). That end comes from products issued after the row's own, so such a row keeps IEM's
placeholder in `recorded_end`: piece F2 reads it as open until its end has passed, and as
ended only at a time after that. It exits 1 when a code has
rows in a season it cannot (Blizzard and Lake Effect Snow Watches after 2016-17, the Wind
Chill Watch and Advisory after 2023-24, the Extreme Cold Watch and Cold Weather Advisory
before 2024-25); on 2026-10-21 there were none. No class reads these yet.

## Wind alerts: recorded, not counted (SCHOOLS-WIND W1: data only)

Nothing served changes with this piece: no chance, no why panel word and no how page. A wind
alert makes no class, no heads-up and no label, so a day with only a wind alert stays `none`,
as before. The piece only records wind beside the weather history, for the wind probe (W1c)
and the G-W1 screen to read later.

**The codes.** High Wind Warning (HW.W), Wind Advisory (WI.Y) and Extreme Wind Warning (EW.W)
(`situations.WIND_BY_CODE`). No other part of the pipeline reads them: `CLASS_BY_CODE`,
`HEADS_UP_BY_CODE` and the live feed's codes are unchanged.

**The files.** `predict labels` fetches one wind file per school year from IEM, as the heads-up
files are fetched (`inputs.wind_url`: the weights build's request with
`phenomena=HW,WI,EW&significance=W,Y,W`; free, no key). They are cached in their own folder,
`.cache/predict/mesonet.agron.iastate.edu/watchwarn-wind-csv/`, and are final once fetched 21
days after their window ended. On Nov 28, 2026 the 11 files the run reads (2015-16 to 2025-26)
held 53.1 MB and took 28.3 s to fetch; each file's sorted-line fingerprint and its HW.W and WI.Y
zone-row counts equal the SCHOOLS-WIND spec's own pull (`exposure.out`). The reader keeps zone
rows only, as the class history does. The Extreme Wind Warning is issued by county, so its rows
are dropped and counted: 145 county rows in 2015-26, each under a Hurricane Warning for its own
county, which the `tropical` class already counts.

**The placement.** The wind rows' zone versions are placed in their own zone book
(`train.history_places(..., wind=...)`). The class reach is the one placed without them: a book
with more rows can place a school apart (another version of its zone that year, a closer
archived outline), so a shared book could move a class. Every class, and the eligible
schools' time zones, come from the placement without the wind rows; the second book gives only
the schools each wind row reaches. How far the two placements sit apart is counted in
`weather-wind-stats.json` (`placement`: the eligible schools whose time zone differs, those
some class zone version reaches in one book and not the other, the class versions that differ,
each book's IEM outline requests and the weights-cache bytes the second book added). Each wind
row is read as a class row is: issued by the snapshot (9 PM the evening before), its span as known then overlapping
6 PM to 9 AM, each school in the time zone it is classed in.

**`weather-wind.parquet`** (internal, beside `weather.parquet`; never committed). One row per
district and school day on which an eligible school is under HW.W or WI.Y at the snapshot:

| Column | What it holds |
|---|---|
| `district`, `day` | The district (LEAID) and the school day. |
| `hw_alone_share` | The share of the district's eligible schools under HW.W with no class code. |
| `wi_alone_share` | The same for WI.Y (with or without HW.W beside it). |
| `strict` | No eligible school of the district has a class code that day. |
| `wind_any` | Some eligible school is under HW.W or WI.Y (true on every row). A district-day not in the file had no wind row placed on an eligible school at the snapshot: a row whose zone version has no outline, or a school with no time zone, places none, and both are counted in the stats, so a reader that takes absence as calm reads those counts first. |
| `wind_mark` | The wind mark rule: `hw_alone_share` is at least 0.5 and no class covers half of the schools by the class rule (the district-day is not in `weather.parquet`). |

`weather-wind-stats.json` holds, per season, the wind zone rows read by code, the rows that
reached a school, the rows whose zone version has no outline (`rows_unresolved`, and by UGC in
`rows_unresolved_by_ugc`), the schools a wind row reached that have no time zone
(`schools_without_zone`), and each file's county rows dropped, size, SHA-256 and fetch time.
It also holds the placement counts above, the step's time, the run's peak memory and
`weather_sha256`: the SHA-256 of the `weather.parquet` the record was built from. The run
prints `wind:` lines with the files, the placement counts, the district-days and the marked
ones, and a last line with its peak memory.

**The gate.** `weather.parquet`, `labels.parquet` and every fold label file are byte-equal with
and without the wind files. `predict labels --no-wind` fetches no wind file, for the run
without them. **The order** (`train.labels_sequence`): a run removes the earlier wind record
before it writes any weather file, writes the weather files, the labels and the rest, and only
then builds the wind record. So the wind step can change no class output, and if it fails (a
fetch, a file or an outline: `train.wind_failures`) the run says so, writes no wind record and
keeps its class outputs. No old record is ever left beside new weather. `--reuse-weather`
builds no wind record: it keeps the earlier one only when its `weather_sha256` is the reused
`weather.parquet`'s, and removes it otherwise, saying which. The tests
(`tests/predict/test_wind_history.py`) check the weather and a labels step byte-equal with no
wind step, a wind step, a failed one, and one whose book moves a class version, and
`tests/predict/test_alerts.py` checks that a wind row never changes a school's class. Only the
wind probe and the G-W1 screen read the file.

## The wind probe (SCHOOLS-WIND W1c: data only)

Nothing served changes with this piece, and no fit, backtest or learn step reads its file. It
labels windy school days and calm school days the same way, for the G-W1 screen, which decides
only whether a later spec on wind is written.

**`predict labels --wind-probe`** writes `labels-wind-probe.parquet` and
`labels-wind-probe-stats.json` (internal, beside `labels.parquet`; never committed) after every
other output of the run, from `labels.parquet` and `weather-wind.parquet` as the run left them.
Every run removes an earlier probe first, so no probe is left beside labels it was not made
from; a run without the wind record (`--no-wind`) writes no probe and says so, and a probe that
fails says why, writes no probe file and exits 1, with every other output as written.

**The three sets**, all from the `none` rows of `labels.parquet`, of any outcome (`unknown`
rows included), before the probe relabels them (`train.wind_probe_sets`):

- *wind*: the district-days `weather-wind.parquet` marks (`wind_mark`);
- *matched*: for each wind day, up to two days of the same district, school year and part of
  year (fall August to November, winter December to February, spring March to July, as W1b's
  `storms.part_of_year`) with the same `after`, and no wind row (`wind_any` false), nearest
  first by (distance in days, the earlier date, the district id);
- *placebo*: for each wind day with two matched days, one of them, drawn by a generator seeded 7
  over the sorted list of those wind days. G-W1's noise null is its own draw.

A matched or placebo row names its wind day (`wind_of`; the district is its own) and its rank
among that day's matched days (`pick`, nearest first). A matched day that two wind days share is
in the file once for each.

**How it labels.** Every probe district-day is labeled by `label_day` with the stand-in class
`advisory` (`labels.PROBE_CLASS`; only the probe file holds it), so all three sets get one
positive rule: a lit status with no reason counts, and a power outage and severe storms stay
unknown. Its read gates run as on a `none` day (`label_day(..., none_gates=...)`: no
`small_capture` and no `empty_uncorroborated` for those districts); with no `none_gates`,
`label_day` gives the rows it always has (a test pins them). Probe rows never reach
`storm_absences`. The audiences and station gates are the whole archive's, as for
`labels.parquet`.

**What each row also holds** (numbers, codes and flags only): `strict` and `wind_any` from
`weather-wind.parquet` (`strict` is empty where it has no row), `after` from `labels.parquet`,
`power_outage` (the eligible schools lit closed, remote or delayed for a power outage),
`outcome_power` (the outcome with those counted, under the same read gates), `groups` (the
group of each station that read the row, from its registry counties' codes at the training
snapshot: `hw_strict`, half or more under a High Wind Warning with no class code and no class
code anywhere; `hw_alone`, the same with a class code somewhere; `partly_covered`, some county
but under half; `wind_class`; `other`; `no_counties`), and `thin_empty`: the row has readers and
every one is a thin station (under 5 populated captures in the archive). A thin station's
populated lists do not count and its empty lists still do, so such a row can only be open;
G-W1 leaves those rows out.

**What it prints and keeps** (`labels-wind-probe-stats.json`, and one line each): per set, the
rows, district-days, dates, the dates in each region (`REGION_OF` of the district's state,
`other` when none), the labeled rows, the `thin_empty` ones, why each unknown row is unknown,
the rows in the test seasons, the rows by station group, the strict and `after` rows and the
power-outage counts; of the wind plan's asks (W1b, `config/sources/archive-wanted-wind.json`),
those whose page became an archive read, those read as a populated or empty list, and of those
the ones whose station carried no district that day (the audience start); the `none` rows of `labels.parquet` that
exist only because of those reads, by outcome and as a share of all its `none` rows (it does
not count what their listings add to audiences on other days); and how many rows of
`labels.parquet` would change if the wind-marked district-days were left out of the
`storm_absences` peer counts, with its share of the storm-class rows (rebuilt from the rows the
rule made `absent_in_storm`; `rebuild_mismatched` counts any row the rebuild does not give back
as `labels.parquet` holds it, 0 when exact). It also keeps the `labels.parquet` sha256 it was
made from and its own run time.

**The gate.** `labels.parquet`, `weather.parquet` and the fold label files are byte-equal with
and without `--wind-probe`: the probe runs after them and only reads them. Two runs under
different `PYTHONHASHSEED` write a byte-equal probe file. The `config/predict.yaml` comment on
`station_min_captures` now says what the code does (a thin station's empty lists still count);
the parsed settings and every pinned hash are unchanged. The tests are
`tests/predict/test_wind_probe.py`, `tests/predict/test_labels.py` (no `none_gates` gives
today's rows) and `tests/predict/test_wind_config.py`.

## The G-W1 wind screen (SCHOOLS-WIND: decides only whether a wind spec is written)

Nothing served changes with this screen, and no model, why text, how page or learn file reads
its report. It asks one question of the wind probe: do school days under a High Wind Warning
close more schools than matched calm days of the same district, counted the same way? If it
passes, a later spec (SCHOOLS-WIND-CLASS) is written. If not, wind stays recorded only, and the
screen runs again each June with any new windy days.

**`predict wind-screen`** (`pipeline/snowlight/predict/wind_screen.py`) reads
`labels-wind-probe.parquet` and `labels-wind-probe-stats.json` and writes
`out/internal/predict/wind-screen.json`. It refuses a `--report` path outside an
`out/internal/` folder, a probe with no counts file beside it, and a counts file that is not
the probe's: the probe step writes the probe's sha256 into its counts (`probe_sha256`) and the
screen checks it (a counts file from before that is checked by its rows and district-days per
set), and the `labels_sha256` it names must be the `labels.parquet` beside the probe. Every
rule below was fixed before the probe was read:

- **Rows.** One row per (district, day) across the sources. Today that is the probe alone: the
  live record (W2) is held, so there are no shadow rows. Once it lands, a district-day in both
  is kept as the probe's row and the shadow rows dropped are counted.
- **Wind days in July are left out** and counted, since the probe's rule pools July with
  spring (LR-SW24 c).
- **Matched days** are picked again from the joined rows by the probe's rule: same district,
  school year, part of year and `after`, no wind alert, the two nearest by (distance in days,
  the earlier date, the district id). On the probe alone this gives the probe's own matched
  days (checked on the real run: 0 of 243 wind days differ). A pair whose wind row and matched
  day come from two sources is counted as mixed, under the wind row's source.
- **Counted.** A wind row is a labeled wind district-day (outcome known) that is not
  `thin_empty` and has at least one labeled matched day that is not `thin_empty`. Only those
  matched days count beside it. `thin_empty` rows enter neither the lift, the null, the drift
  check nor the floor.
- **The lift**: the mean over wind rows of (wind no-school less the mean of its counted matched
  days' no-school), with a 90% interval from 2,000 resamples of the wind days' dates (seed 23;
  every row of a drawn date goes with it).
- **The noise null**: on wind rows with two counted matched days, 500 draws (seed 7). Each draw
  resamples the dates, then plays one matched day (drawn) against the other in each row. The
  bar is the 95th percentile of the draws' means. It is its own draw, not the probe's placebo
  set. The bar uses only rows with two matched days, so the report prints the lift on those
  rows beside it.
- **The drift check**: on the same rows, the mean of (the earlier matched day's no-school less
  the later one's), with a 99% interval. An interval that leaves out 0 voids the screen.
- **The floor**: at least 300 wind rows, on at least 30 dates, in at least 3 regions with at
  least 5 dates each. A row's region is `REGION_OF` of its district's state (from the LEAID);
  a state in no region counts toward rows and dates, but is no region.
- **Pass**: the lift's lower 90% bound is above 0 and above the noise bar, and the lift on
  strict rows alone (no class code at any of the district's schools) is at least 0. With no
  strict wind row it does not pass. Below the floor or void, it does not pass. No floor or
  threshold is ever lowered to pass. The rule reads the unrounded numbers; the report rounds
  to 6 places only afterwards. Two numbers within 1e-9 of each other are a tie, and a lower
  bound that ties 0 or the bar is not above it.
- **The verdict** is the first of `below_floor`, `void` and `fail` that holds. The reasons list
  holds every reason, so a screen both below the floor and void names both there, and `void`
  is also its own key.
- **The seasons** are split by `config/predict.yaml` `backtest`: a test season is in
  `test_seasons` and not `apart`; a training-only one is no fold's test season, up to the last
  test season (2015-16 to 2018-19 and 2020-21 today); a later one is past the last test season.
- **Each set's counts** (wind, matched, placebo) give its rows, labeled rows, `thin_empty`
  rows, rows no audience station read (no reader), and every reason a row is unknown, zeros
  included (`dropped_read` and `voided_empty` among them).

The tests are `tests/predict/test_wind_screen.py`.

### The first run (Nov 29, 2026): below the floor

**Verdict: below the floor. The W3 spec is not written, and G-W1 runs again in June 2027.**
Nothing served, no model, no why text and no learn file changed.

What it ran on (the inputs, pinned): the archive pages of snowlight-data `wayback/` (the two
runs below were added in its commit 679ca01; the clone is shallow at 91178d0, where `wayback/`
is tree `c07e8f58`); the directory built with `directory build --zones --no-tiles --mirror`,
without `--previous-edition` (the deployed edition needs a token); `labels.parquet` sha256
`a23b25cc76e65bb2c0dc4b33c5a720e8574aea0e8141dc5fe50da2e8a23a55db`; and
`labels-wind-probe.parquet` sha256
`b9bbe63909b6d2e1c23c7bc05a764d3f9dbcf984f0e812ba2b576948dfbed85d` (the same under
`PYTHONHASHSEED` 0 and 5). The screen's report is byte-equal under both seeds.

- **The archive pages.** The wind plan's archive run (46201281973) asked for 286 snapshots and
  read and saved all 286 (0 not attempted, about 6.6 s a read). Parsed: 49 became a populated
  list (0.171 of saved, against the plan's 0.310), 107 an empty list (0.374, against 0.453),
  88 a page whose list file was not captured near it, 1 a count only (its list file not
  captured near it either), 40 a page with no list that names no list file, and 1 a page shape
  no adapter knows. Of the plan's 265 asks, 263 became a read (2 matched no read by exact
  capture time), 135 a populated or empty list, and on 82 of those the station carried no
  district that day yet (the audience start). The 21 snapshots already waiting were all read
  as lists.
- **The labels.** `predict labels` on every archive page now kept (3,920 reads): 6,794
  district-days. Of its 2,616 calm (`none`) rows, 1,159 (0.443) exist only because of the wind
  plan's pages: 912 open and 247 unknown (170 `dropped_read`, 54 `partly_lit`, 15
  `listed_unread`, 8 `thin_station`). No pass check scores calm rows, so they change no gate
  (Q-L4). If wind-marked district-days were left out of the `storm_absences` peer counts, 0 of
  the 4,178 storm-class rows would change.
- **The wind record.** 111,522 wind-marked district-days over all districts and school days
  2015-16 to 2025-26. Only 243 of them are labeled rows (a station that carries the district
  read it that morning), on 14 dates. None of the wind-marked labeled rows is above `none`,
  so the peer-count rule above leaves out no storm row (LR-SW24 e).
- **The probe's sets.** Wind: 243 rows, 227 labeled (21 no school, 10 delayed, 196 open), 43
  `thin_empty`, 16 unknown (8 `listed_unread`, 6 `thin_station`, 2 `partly_lit`, 0
  `dropped_read`, 0 `voided_empty`), 6 with no reader; by station group 204 `hw_strict`, 22
  `hw_alone`, 11 `partly_covered`, 6 none. Matched: 149 rows on 17 dates, 143 labeled (all open
  or delayed), 96 `thin_empty`, 6 unknown (5 `listed_unread`, 1 `thin_station`, 0
  `dropped_read`, 0 `voided_empty`), 1 with no reader. Placebo: 69 rows on 12 dates, all 69
  labeled, 48 `thin_empty`, 0 unknown (0 `dropped_read`, 0 `voided_empty`), 0 with no reader.
  No wind row is on a day after a closing (`after`).

What it found:

| | Rows | Dates | No-school lift [90%] |
|---|---|---|---|
| All wind rows (the lift) | 27 | 6 | +0.037 [+0.000, +0.167] |
| Strict rows (all 27 are strict) | 27 | 6 | +0.037 [+0.000, +0.167] |
| Rows with two counted matched days (the null's rows) | 20 | 3 | +0.000 [+0.000, +0.000] |
| Delay lift | 27 | 6 | +0.019 [-0.076, +0.273] |
| Northeast | 22 | 3 | +0.045 [+0.000, +0.154] |
| Southwest | 2 | 2 | +0.000 |
| Northwest | 1 | 1 | +0.000 |
| Other (2 Bureau of Indian Education districts: their LEAID names no state) | 2 | 1 | +0.000 |
| Without the northern Rockies (none there) | 27 | 6 | +0.037 [+0.000, +0.167] |
| Fall | 12 | 3 | +0.083 [+0.000, +0.400] |
| Winter | 15 | 3 | +0.000 |
| Training-only seasons (2015-16 to 2018-19, 2020-21) | 13 | 3 | +0.000 |
| Test seasons | 14 | 3 | +0.071 [+0.000, +0.400] |
| Later seasons (past the last test season) | 0 | 0 | none |
| Station group `hw_strict` | 25 | 4 | +0.040 [+0.000, +0.200] |
| Station group `hw_alone` | 1 | 1 | +0.000 |
| Station group `partly_covered` | 1 | 1 | +0.000 |
| Power-outage closings counted as closed (probe) | 27 | 6 | +0.037 [+0.000, +0.167] |

- **The lift rests on 1 closing.** Of the 27 wind rows, 1 is a closing and none of their
  matched days is; 20 of the 21 wind closings that are labeled and not `thin_empty` had no
  counted matched day, so they are not in the lift. +0.037 is that one closing over 27 rows,
  not a measured small effect.
- **The floor**: 27 wind rows on 6 dates, and no region with 5 dates (northeast 3, southwest 2,
  northwest 1, other 1), against 300 rows, 30 dates and 3 regions. Not met.
- **The noise bar**: +0.000 (every counted matched pair agreed). The lift's lower bound,
  +0.000, is not above 0 and not above the bar.
- **The drift check**: +0.000 [+0.000, +0.000] (99%) on 20 rows: not void.
- **What was left out**: of the 243 wind days, 0 in July, 43 `thin_empty` and 16 unknown. Of
  the other 184 (labeled, not `thin_empty`), 157 have no counted matched day: 154 have no
  matched day at all (no calm, `none`, day of the district in `labels.parquet` in the same
  school year, part of year and `after`, of any outcome), and 3 have only matched days that
  are `thin_empty` or unknown.
- **By source**: probe 27 pairs, shadow 0 (W2 is held), 0 shadow rows dropped, 0 mixed pairs.
- 2 wind rows named a power outage; counting those closings as closed does not move the lift.

The spec expected this (its section 2.4): the paired archive rows met the floor in 0 of 4,000
draws, with about 14 dates (7 to 20) at the plan's yields. The real run paired fewer dates (6),
inside the one-run low case's spread (4 to 16 dates), since fewer pages came back with a
populated list than the plan assumed.

## Inputs for the tuning candidates (calc-data lane: data and checks only)

Nothing on the site changes with this lane, and `predict.yml` serves exactly as before. It
gathers, as known at 21:00 the evening before, what the tune lane's candidates read (7 AM
temperature and the rain/snow line, when the snow falls, alert start, end and words), checks
two possible leaks in today's labels and history, and adds report-only checks to backtest v2.
The archive's labels come mostly from big storm days, so a backtest on them can veto an idea
that hurts but cannot show one helps; turning anything on waits for live labels.

**The label audit** (`snowlight predict label-audit`, internal, heavy lock). The labels build
each station's audience (the districts it listed on 2 or more days) and its gates (populated
captures, median rows) and the markets from the whole archive, later seasons included. The
audit rebuilds them, for each test season, from the listings and reads before it, relabels the
seasons before it and counts the training labels that change. On 2026-10-25 every fold changed
far more than 1% of its training labels (11% in 2025-26 to 100% in 2016-17 and 2017-18; mostly
a known label that has no row or is unknown when only earlier seasons are counted), so the
walk-forward backtest's training labels depended on later seasons' lists. The served fit, which
counts every past season, is not affected in kind.

**The per-fold rule** (the lead's decision of 2026-10-25). `predict label-audit` also writes each
test season's fold labels (`folds/labels-before-YYYY-07-01.parquet` and the private schools'
`labels-private-before-YYYY-07-01.parquet` in the labels folder, with `manifest.json`: rows,
known labels and SHA-256 of each; `labels.fold_label_days` builds them, and
`tests/predict/test_labels.py` fails if a fold's labels move when a later season's listings or
reads are added, through each channel: audiences, station captures, median rows and markets;
`test_fold_labels.py` runs `train.run_labels` and `run_private_labels` on a stand-in archive). `predict backtest` and `predict terms` read them by default
(`--labels-rule fold`): piece 1's folds, every row's walk-forward base, the terms' folds and
the private report's named-days table fit only on the labels of their own fold
(`backtest.walk_forward`, `backtest.chances_on`, `backtest_terms.base_by_season` and
`walk_forward` with `training`; `tests/predict/test_fold_labels.py` fails if a fold reads
another fold's or the whole archive's labels), and the test rows stay the whole archive's
labels. A missing fold file stops the run rather than fall back. Known training labels by
fold: 67 for 2019-20, 188, 319, 405, 647, 1,419 and 1,825 for 2025-26 (the whole archive's:
438 to 2,049). The served model, the served terms and every served chance are unchanged: a real
pass on 2026-10-25 wrote the same file with the code before and after, bar its `generated_at`,
and the serving model's every rate hashed the same.

Old and new, for each headline number (the earlier rule re-run with the new code reproduces
every earlier figure):

| figure | whole archive's labels | per-fold labels |
|---|---|---|
| piece 1 storm rows scored | 1,385 | 1,208 (177 of 2020-21 unmodeled) |
| piece 1 storm Brier against B0 (pooled G1) | 0.1090 against 0.1188, pass | 0.0612 against 0.0974, pass |
| the same, on the 1,208 rows both score | 0.1166 against 0.1267 | 0.0612 against 0.0974 |
| piece 1 all rows against B0 | 0.0774 against 0.0844 | 0.0418 against 0.0665 |
| G1, 2023-24 (567 storm rows) | +0.0117, over the tolerance | -0.0107, within |
| G2 | pass | fails the 0.8 to 0.9 bin |
| G3 (caught at 50%, B0) | 91.4%, 98.1% | 98.4%, 100% |
| advisory no-school rate of the training labels, 2019-20 to 2025-26 folds | 0.77, 0.77, 0.77, 0.77, 0.61, 0.74, 0.74 | 0.13, 0.76, 0.74, 0.75, 0.74, 0.70, 0.72 |
| advisory test rows' mean chance, 2022-23 (140 rows, 26% closed) | 77% (Brier 0.450) | 37% (Brier 0.196) |
| advisory test rows' mean chance, 2023-24 (216 rows, 99.5% closed) | 59% (Brier 0.188) | 81% (Brier 0.047) |
| private storm Brier against B0 | 0.0802 against 0.0820 (251 rows) | 0.0711 against 0.0771 (169 rows) |
| backtest v2 storm Brier, base to terms | 0.10898 to 0.11580, 6.3% worse, fail | 0.06122 to 0.05814, 5.0% better, pass |
| backtest v2 checks: vetoes | pooled 6.3% worse; advisory 4 to 6 in, Northeast | none |
| P5, 90% interval of the Brier difference | -0.002 to +0.022 | -0.005 to -0.001 |
| P8, base and terms without 2016-02-16 | 0.118, 0.116 | 0.102, 0.102 |
| P8, the other dates (base, terms without each) | from the served terms: 2020-12-17 0.115, 0.122; 2019-02-06 0.092, 0.103; 2024-01-22 0.109, 0.116 | from the fold fits: 2023-03-14 0.124, 0.124; 2024-01-22 0.062, 0.060; 2023-02-28 0.061, 0.058 (the served terms' dates gave 0.071, 0.068; 0.102, 0.080; 0.062, 0.060) |
| within-day ranking, every market-day (base, terms) | 10 market-days: 0.840, 0.858 | 9 market-days: 0.846, 0.847 |
| within-day ranking, without the 4 split days; the split days alone | 0.856, 0.856 (6); 0.838, 0.859 (4) | 0.901, 0.905 (5); 0.839, 0.839 (4) |
| a Kansas City area private school's 2025-02-18 (no school), named-days table | 95% | 94%, as the named cases give it |

The per-fold labels drop the rows that existed only because a later list named the district,
mostly no-school days, so the earlier folds train on fewer and quieter rows. Both the base and
the terms score better on the archive's storm-picked labels, which can veto an idea but not show
that one helps; the terms' gain is raised chances on alert days and leans on 2016-02-16, so
nothing turns on from it.

**Alerts as known at 21:00** (`snowlight predict alert-streams`, then `alert-classes`;
`pipeline/snowlight/predict/alert_streams.py`). IEM's VTEC event record holds each event's
first product and every follow-up with its issue time. For a zone at the snapshot, only the
products issued by then count; the latest one that names the zone states the start (its VTEC
begin, or its issue time when the event is already in effect, as the live path reads onset or
effective), the end and the words; a CAN or UPG withdraws the zone from its issue time (rule
D2). The type flags (snow, sleet, freezing rain, freezing drizzle, rain, mix, ice) and the
elevation band (`sources/nws/elevation.py`) are kept, never the text. The fetch asks one record
a second with the site's User-Agent, caches under `pipeline/.cache/predict/vtec-events/`
(gitignored), takes the events whose recorded span can meet a label night's window first, and
keeps the cached records of its events within the cap (`--cap`, 100 MB by default): it asks for
no more once the room left is less than the largest record seen, and a record that would still
pass the cap is dropped, not cached. (The first run, before that rule, stopped one record past
the 100 MB cap, at 100,018,036 bytes; the lead's raised cap of 112,000,000 bytes holds every
record.)
`alert-classes` gives every district on the label dates its class by the history's rule and by
the streams, and checks that the history side equals the labels' own class.

On 2026-10-25 the fetch took all 2,606 event records of the 58 label dates (2,606 requests over
three runs, no errors, 111,117,979 bytes cached; the lead raised the cap to 112,000,000 bytes
for the last 252). With every stream read, the history side equals the labels' class on all
2,388 known labels. A later product moved a zone's start across 09:00 on 61 zone-days (later)
and 156 (earlier), none of them a labeled district-day, so that leak changes no label's class.
As of 21:00, 59 of the 2,388 known labels (2.47%) take another class from the streams than from
the history. These training labels carry a class that was no longer current at 21:00 the evening
before, all from products issued before the snapshot (none from a later one):

- 54 (all no school, all in the Kansas City market) on 2018-11-26 the history counts as
  blizzard days: the Kansas City office (EAX) cancelled its blizzard warning for zone groups
  there at 19:27 and 20:55 CST, before the snapshot; read product by product, the streams hold
  no class-making alert in force for these districts at 21:00, while the history's season rows
  still do.
- 4 (all open) on 2023-03-14 the history counts as winter storm warning days: Mount Holly
  (PHI) had replaced the warning for NJZ008 with an advisory (WW.Y NEW) at 20:30 EDT.
- 1 (open) on 2019-02-04 the history counts as a day with no alert: Seattle (SEW) had extended
  the WAZ503 advisory at 15:36 PST to 22:00, past 21:00, where the first product ended it at
  18:00. (Since Dec 30, 2026 the history counts it: "An alert that was made longer".)

Whether these labels are relabeled is rule D2's call (S7-F, lane F2): the training labels keep
the history's class until then.

**The label-night forecast extract** (`.github/workflows/label-night-forecast-extract.yml`,
`snowlight predict night-extract`; `pipeline/snowlight/predict/night_extract.py`). For each
(school day, time zone) of `pipeline/config/label-nights.yaml` (56 nights from 2018-19 on), every
district whose own zone reaches 21:00 the evening before at that instant: snow, ice and liquid
per 6-hour period, the 12-hour chance of precipitation (GRIB template 4.9, now read by
`ndfd.py`), air and apparent temperature at 5 to 8 AM local, the snow and ice window totals as
the forecast history keeps them, and the hourly NDFD weather strings (decoded from the files'
section 2; each district's most common string among its schools, a tie going to the string
first in that hour's message table) from 9 PM to noon. Snow, ice and apparent temperature come from the run the forecast
history's 21:00 sample uses; temperature, the chance of precipitation, liquid and the weather
strings each from that element's own newest file that counts by 21:00. Each file's stamp,
reference time and availability are kept, and the job fails if any counts after 21:00. A run
is made of snow, ice and apparent temperature files alone, so another element's file never
completes one or moves its time. NCEI holds no complete run within three hours of 21:00 on
2018-11-26 (Central; none from 23:47 to 04:17 UTC) and no liquid or weather file then, so that
night keeps air temperature and the chance of precipitation only, with the rest named in the
manifest's errors. A dry
run of two nights (2019-02-06 from NCEI, 2024-01-16 from AWS) matched the forecast history's
21:00 codes for all 7,191 districts of each night. The readers were checked against eccodes
2.49.0 on the first message of each file of the 2024-01-16 01:48 UTC run (chance of
precipitation, liquid, temperature, weather): every head key and every decoded grid agree, and
the weather table holds 315 strings, one more than the largest grid index. Those messages'
sections 0 to 4 are test fixtures (`pipeline/tests/predict/fixtures/ndfd/`, with the eccodes
keys). eccodes gives the first chance of precipitation message's step as 0-12 from its 02 UTC
reference, though the period ends at 12 UTC; the reader takes the period as its end less its
span (00 to 12 UTC). The workflow runs when its own file changes
and keeps NOAA's values only, as the artifact `label-night-forecast-extract` with a SHA-256
manifest (about 18 to 26 MB streamed and 170 KB kept a night).

**5 AM airport reports** (`snowlight predict morning-obs`;
`pipeline/snowlight/predict/morning_obs.py`). For the 05:00 pass only: at each labeled
district's nearest ASOS station within 40 km, the last routine report at or before 05:00 local
and at most 90 minutes old, its temperature and present weather codes and the flags read from
them. One request a second to IEM, cached under `pipeline/.cache/predict/asos/`.

**Snow cover (SNODAS).** Measured only: the label dates need 111 daily analyses; the daily
files hold 3 to 35 MB (2.4 GB in all) and the snow depth member alone about 0.9 GB, over the
100 MB cap, so nothing is fetched until the lead decides. Files from 2019-03 on were posted 7 to
8 hours after their 06 UTC analysis time (the day's analysis is up by 9 PM); older files were
rewritten years later, so their posting time cannot be shown and a night would use the analysis
a day older.

**Report-only checks in backtest v2** (`backtest_terms.run_checks`; `snowlight predict terms`
writes `checks.md` and `checks.json` beside its report, which no gate and no terms file read;
`--drop-training-dates` adds P8). For a candidate against today's model on the storm test rows:
P3 strata (class, 9 PM forecast bucket, Northeast or the rest; a stratum of 30 or more rows on 2
or more dates may be no worse by more than 0.01), P4 (each test date left out), P5 (storm test
dates resampled 2,000 times, the 90% interval of the Brier difference), P8 (2016-02-16 and the 3
training dates with the most rows the candidate moves, each left out of every fit, the base's
too; under the per-fold rule the rows its own fold fits move in their fold labels, each
district-day once, under the earlier rule the rows the served terms move), the raised-vs-lowered split (a gain from raised chances on alert days counts as no
evidence), the level-free check (each model's own best logit shift per class) and the
within-day ranking over every market-day with both outcomes (the pre-registered figure, then
apart from it every market-day but the four split ones, and the split ones alone,
in sample).

## The tuning candidates on the archive (tune-v3: nothing turns on)

Nothing on the site changes with this lane, and `predict.yml` serves exactly as before: no pass
reads a candidate, and every candidate's shadow switch (`candidates.SHADOW`) is off. It runs
the research plan's candidates through the archive test written down before any score
(`docs/research/candidates-preregistration.md`, committed first and never changed):
`snowlight predict candidates` (internal; `pipeline/snowlight/predict/candidates.py`,
`candidates_cli.py`, `candidates_run.py`) writes `report.md` and `metrics.json` to `--out`
only. The archive's lists come mostly from big storm days and its test seasons were studied
when these candidates were designed, so the test can veto a candidate that hurts; it cannot
show that one helps.

**What runs.** Every fit reads its own fold's labels (the per-fold rule) and the P2 support
rule (a fitted step or column needs 20 training rows on 3 dates, else it is 0; a served or
split-off level needs 30 labeled days on 3 dates, no date over half). In order, each against
today's model plus the earlier candidates the archive did not veto:

- the **P2 control**: piece 3's terms with P2;
- **C2a**, the rain/snow line at 7 AM: a term from the 7 AM temperature (32 F and 34 F edges)
  and a mixed type (liquid against snow, or the alert's words as of 21:00);
- **C3**, timing: snow done overnight or ending in the early morning (from the alert's end as
  of 21:00 and the 6-hour snow periods in local bands), mostly afternoon snow, a delay term,
  and a gate that keeps a snow term from taking away once the alert has begun by 21:00;
- the **C4 stage**: the control's terms on that stack, with the snow terms reading the
  district's 9 PM bucket against its own pooled snowy nights (C4) instead of the nation's
  band, judged against the same stack with piece 3's own levels;
- **C1 with C2b**: a state, else a region, serves its own record when it has level support,
  and on snow days the rate moves by the cold or warm record against the level's whole;
- **C2c**, beside them: the C2 columns from the 5 AM airport report, on the 05:00 labels.

Each gets P1 (piece 3's gate), P3 to P6, P8, P9, the level-free check, the within-day ranking,
the T2 sentinels, and the owner table (chance before and after by class, region and 9 PM snow
bucket).

**What it found (2026-10-26, labels SHA-256 38e1c9ca, extract run 40262501880).** Today's model
scores 0.06122 on 1,208 storm rows on 17 dates, as backtest v2 gives it under the per-fold rule.
Every verdict below is **provisional**: two veto checks the plan names did not run (see "Checks
that did not run"), and C3's verdict waits for the lead's ruling on the shifted-input sentinel.

| candidate | its baseline | storm Brier | rows it moves | verdict, sentinel as pre-registered | verdict, sentinel as plan T2 states it | not run (verdict provisional) |
|---|---|---|---|---|---|---|
| P2 control | today's model | 0.06122 to 0.06094 (+0.46%) | 98 raised (all closed), 0 lowered | no archive evidence | no archive evidence | P7 (waits for F3); T2 later-product sentinel on the real data |
| C2a | today's model | unchanged (+0.00%) | none | no archive evidence | no archive evidence | P7 (waits for F3); T2 later-product sentinel on the real data |
| C3 | C2a (equal to today's model's chances) | unchanged; delay Brier on 382 advisory rows 0.0744 either way; shifted inputs +0.023% | none | no archive evidence | harm (veto: T2 sentinel) | P7 (waits for F3); T2 later-product sentinel on the real data |
| C4 stage | the stack with the control's terms | unchanged | none | no archive evidence | no archive evidence | P7 (waits for F3); T2 later-product sentinel on the real data |
| C1 with C2b | the C4 stage (equal to today's model's chances) | 0.06122 to 0.06083 (+0.65%) | 189 raised (99.5% closed), 0 lowered | no archive evidence | no archive evidence | P7 (waits for F3); T2 later-product sentinel on the real data |
| C2c | today's model on the 05:00 labels | 0.07090, unchanged | none | no archive evidence | no archive evidence | P7 (waits for F3); T2 later-product sentinel on the real data; P8 |

Every candidate is also reported against today's model (P1, P5 and harm), as pre-registered.
Here every stack below C1 gives today's chances, so the two comparisons coincide: C1 with C2b
against today's model is +0.65%, its P5 interval -0.00099 to -0.00000, no harm.

- **The shifted-input sentinel (T2 (a)): two readings, and the lead rules.** The
  pre-registration set its bar at a 2% pooled gain (P1's bar). Plan T2 says "an input shifted
  by one day must not help", and plan T3 makes a failed sentinel a veto. The pre-registered bar
  is the weaker one, and the pre-registration did not record it as a departure. Both readings
  are reported, each with its own cumulative stack. C3's own inputs move nothing (+0.000%), but
  shifted by one label night they gain +0.023%: under the plan's rule that is a veto, and the
  stack drops C3 and its gate; the C4 stage and C1 with C2b re-run on that stack give the same
  numbers. The other shifted gains are 0.000% (C2a, C2c) and -0.279% (C1 with C2b), so the two
  readings disagree on C3 alone. C3 stays "no archive evidence (pre-registered) / harm (plan
  T2)" until the lead rules; the pre-registration itself is unchanged.
- **No candidate has archive support.** Under the per-fold rule, the fold labels hold few rows
  with a base before the 2024-25 fold (0, 0, 4, 35 and 270 rows for the 2019-20 to 2023-24
  folds), and the forecast inputs exist only from 2018-19. A candidate's columns reach P2's
  support only in the 2024-25 and 2025-26 folds, and there the inner leave-one-season-out loop
  picks the largest penalty (1,000): fit on one season, the warm and mixed steps do not carry
  to the other. So their weights stay under 0.02 and no published chance moves by a hundredth.
- **Which way the training rows lean** (a diagnostic, never a verdict: the last fold's fit at
  a penalty of 1): 34 F or warmer at 7 AM -0.75, mixed at 32-33 F -1.80, mixed and cold +0.77;
  ending in the early morning -0.53 with the control's terms (-0.81 with C4's levels); at 5 AM
  (C2c) 32 F or warmer -0.36 and mixed and warm -1.50. These are the signs the plan expected,
  from the two 2022-23 rain/snow-line days and 2023-24 alone; only live labels can say if they
  hold.
- **The gains that exist are raises on alert days** (P9): the control's 98 rows and C1 with
  C2b's 189 rows are all raised, on days that closed, so they count as no evidence until live.
  C1a served no state or region record on any scored storm row (in no fold did a state or
  region record of the row's situation have level support); all of C1 with C2b's moves are
  C2b's cold/warm split.
- **C1 with C2b's other checks.** P8 refits without 2016-02-16 and the busiest 3 training dates
  of every level record its scored rows rest on (2024-02-13, 2020-12-17, 2019-02-06, 2024-01-22,
  2024-01-16, 2023-03-14, 2021-02-01): in each refit it stays below today's model, by 0.0000006
  (2020-12-17) to 0.00096. Piece 1's G1 for the new base alone against B0 passes pooled (0.06083 against
  0.09743) and in 2023-24, the one gated season (0.03015 against 0.04087); G2 fails the 0.8-0.9
  bin, as today's base does. On every labeled season C1a would serve 7 cells: the CT and NY
  winter storm warning records (0.97, 0.86), NY's advisory record (0.17 against the nation's
  0.74; 72 days on 3 dates), the Northeast's advisory and winter storm warning records (0.56,
  0.95), and the Ohio Valley's and Upper Midwest's winter storm warning records (0.98, 0.93).
  Another state in those regions takes its region's record; every other place keeps today's
  base. These records are which days each place's lists were captured (T4). None of the 7 is in a region with fewer than 8 labeled days of its
  situation (a served cell needs 30), so C1a turns no "Few local records" flag on or off, and
  C2b's split never changes the level a base names: the flag's count on alert days is today's.
  `test_truth.py` for its cells is deferred to F3, since C1 with C2b builds no model file; its
  sentence ("recorded cold advisory days") waits for the owner.
- **C3's delay term** never reached support (one delay date on the archive), so the delay
  chance is unchanged. **C4** leaves every chance unchanged at the chosen penalty; its
  advisory table by snow bucket is in the report.
- **The owner table** (chance before and after by class, region and 9 PM snow bucket) changes
  in these cells only, all upward: winter storm warnings
  0.92 to 0.93 (P2 control; C1 with C2b); the Ohio Valley 0.84 to 0.85 and the South 0.86 to
  0.88 (C1 with C2b); winter storm warning 2-6 in 0.91 to 0.92, under 2 in 0.94 to 0.96 (on
  rows that closed 0.85) and 9 in or more 0.93 to 0.95 (C1 with C2b) or 0.96 (P2 control).
  The report lists every changed cell.

**Departures from the plan, recorded after the scores** (the pre-registration is unchanged):
- **The shifted-input sentinel's bar** (above).
- **C2's temperature** is the 7 AM value alone (`temp_h07`). Plan sec. 2.2 also names the
  minimum over 5-8 AM; the pre-registration left it out without saying so. It is not added now,
  since that would be a choice made after seeing the scores; the extract keeps `temp_h05` to
  `temp_h08` for a later pre-registered test or the live shadow.
- **C2's date-forward diagnostic** (1,208 storm rows: 0.06122 to 0.06121) fits on each fold's
  labels plus the same season's earlier test dates, and those same-season rows carry the
  whole-archive labels, not per-fold ones (station audiences built from every season). No
  per-fold file is clean for them (the next season's fold builds its audiences from the whole
  test season, its later dates included), so it never gates.
- **C2c's 5 AM reports** were first fetched for the 21:00 labels' 2,388 district-days only. A
  refetch for every district-day of the 05:00 labels and their fold files (2,460: 2,374 with an
  airport within 40 km, 2,253 with a report in the 90 minutes before 05:00; identical on the
  first 2,388) gives C2c's inputs on 919 of its 1,003 scored snow-class rows, and on 635 of 686
  and 656 of 715 snow-class training rows in the 2024-25 and 2025-26 folds. The rest have no
  report and enter as unknown temperature (0).

**Checks that did not run** (every verdict is provisional on them):
- **P7 parity** of the candidates' inputs with the live builders waits for F3, which builds
  them; the Kansas 2025-01-06 replay is not a label night of the extract.
- **T2's later-product sentinel on the real data** (drop every alert product issued after
  21:00 and recompute these candidates' alert inputs: end, begin and type words) did not run:
  the product cache left with the calc-data worktree. What exists is the unit test
  `test_dropping_products_after_the_snapshot_changes_nothing_at_it` and the calc-data lane's
  real-data check of the labels' classes and start moves across 09:00, which does not cover
  these inputs. Every forecast file read was available by 21:00 (387 files, 0 late).

**What happens next.** Nothing turns on. Every candidate goes to S7-L's live shadow when F3
wires its live inputs behind its switch, and live labels decide (T5: 300 or more live storm
rows on 8 or more dates, no harm plus direction, the owner's approval of any new row's words).
A real `predict once` pass on 2026-10-26 (18,227 districts, 22,110 private schools, 4 winter
alerts, publishing off) wrote the same 8,307,105-byte file with the code before this lane and
with it, bar its `generated_at`, and the serving model's every rate hashed the same (checked
again on the lane's final code at 17:22 UTC).

## The night-before outlook (S7-F, piece F2: model and backtest, nothing visible)

**Closed for good (Dec 24, 2026).** It is not coming, and it no longer runs beside the passes either:
`PREDICT_OUTLOOK` is `off`. Everything under this note, and in the next section, stands as it was
written; where another section says that the outlook is in shadow, it was until this day. Why:

- **Turned on, it takes the forecast away.** Every chance follows the forecast's snow and ice now. A
  pass with the outlook does not add to that, it puts its own chance in that one's place. At 8 PM on
  the evenings before Dec 21, 22 and 23, 2026, there were 1,256 district-days with snow or ice in the
  forecast and no alert. The outlook would have lowered 1,230 of them, from about 5 or 6% to about 1%.
- **It can stop every chance.** The day after a winter closing starts from a record of such days, and
  the outlook counts its line from the class's rate. The two do not add up to the chance shown, so the
  file is refused and the pass goes dark.
- **One of its sentences was untrue.** "Most of {district}'s schools have no winter warning, advisory
  or watch yet." would have been wrong 110 times in 16 of the season's real files, on days with a
  winter alert out.
- **The iPhone app gives no reasons at all** for a chance that holds its line.
- **It failed its test on the archive** (below), and its live one is far off: 300 storm rows on 8 dates,
  where this winter has 31 on 4 and the host keeps 10 school days of its record.

What it alone had was the watch. That goes on without it: the page names the watch that is out for a
day, and whether such a day should start higher has its own test ("A watch is out", above). If a
night-before chance comes back, it comes as a new part with a new rule, written before it is scored,
on live labels.

Nothing on the site changes with this piece, and `predict.yml` serves exactly as before: no
pass reads the outlook, the heads-ups or the 05:00 labels yet (piece F3 wires them in behind
`PREDICT_OUTLOOK`, off by default). It builds what the night-before chance will serve and
judges it on the archive. All its outputs are internal (`out/internal/predict-outlook/` or a
folder named with `--out`), except the model file below.

**One withdrawal rule (D2).** An alert counts at a moment when it was issued by then and not
yet taken back, its span is not empty and the span overlaps the day's window (18:00 the day
before to 09:00). History reads a row whose final action is a cancel or an upgrade as taken
back at its final `utc_expire`, and before that as its first product gave it; any other row
ends early once its ending product was out, as before. A row that was made longer has the longer
end from its first end on (since Dec 30, 2026: "An alert that was made longer"). Watches and cold advisories count by
the same rule. The shipped pass is unchanged, and its live memory does not follow this rule: it
drops a cancelled or upgraded alert only when a pass reads the take-back, on some passes and
not on others ("The alert is over" above). Its 21:00 training snapshot keeps the shipped rule
until a refit takes the new one (spec-f s. 3). The one place
the rule is new in code is `situations.issued_counts`; the live pass keeps `counts` until F3.

**Heads-ups.** Winter storm watch (WS.A, and the retired BZ.A, LE.A), extreme cold watch (EC.A,
WC.A), cold weather advisory (CW.Y, WC.Y), hurricane watch and tropical storm watch, in that
order of strength. A school's heads-up is the strongest that counts, a district's the
strongest that covers half its eligible schools or more with itself or a stronger one (the
class's rule). A heads-up never changes a class, a label or a rate. The live feed's heads-ups are
read by `alerts_live.live_heads_ups`: for the frozen record, and since Dec 24, 2026 for the words on
a day with a watch out ("A watch is out" above).

**The 05:00 record (D3).** The outlook's target and its labels use the class at 05:00 local on
the school day: what the district woke up to. `predict outlook states` writes that class
history in the files `predict labels --reuse-weather` reads, so the 05:00 labels come from the
shipped label code unchanged.

**States and cases.** `predict outlook states` sweeps the class and heads-up rows of every
school year once: under rule D2 each row counts on one interval of moments per day, so one
pass gives every moment of every night: the 21 sample hours (08:00 the day before to 04:00,
three per slot), the late-in-slot scoring times (10:15, 13:15, 16:15, 19:15, 22:15, 01:15,
04:15) and the 05:00 record. A case is one district at one sample hour of one school night
(15 August to 15 June): the class issued then, the heads-up, the forecast bucket of the newest
run by then (piece F1's `code_filled`: a school whose cell has no value reads as nothing
forecast of that element, as piece 3 reads it; 13 when no run counted) and the 05:00 class.
A late-in-slot time takes its whole hour's forecast (the hourly history holds no later run)
and its class and heads-up exactly as issued by then.

**The outlook (D5).** For each slot S1-S7 (before 10:30 the day before, 10:30-13:30,
13:30-16:30, 16:30-19:30, 19:30-22:30, 22:30-01:30, 01:30-05:00), class issued (none or
advisory), heads-up and bucket, the share of cases that woke up to each class. A cell the
nation holds on fewer than 20 nights merges with the next bucket of its ladder (snow, ice,
feels), the nearer side first and the larger amounts on a tie, then any bucket, then any
heads-up; the merged cell is the cell counted at every place. Each state shrinks toward its
region and each region toward the nation, the strengths chosen from 8, 32, 128, 512, 2048 by
leave-one-season-out log loss over the training seasons' cases. A sentence may name the most
specific place whose merged cell holds 20 nights or more, else the nation, with that cell's raw
share.

**The chance (D6).** `outlook.chance` is the one function serving, the backtest and S7-L will
use: the class's own rate (today's chance, exactly) when a warning is issued, from 05:00, or
when the outlook is not on; otherwise the mixture of the district's rates under each class,
weighted by the outlook, and the delay chance alike, then the shipped clamp and rounding. A
class the outlook gives no weight adds nothing to the mixture, even where it has no rate. A
row whose outlook is empty (F3 passes none when the forecast is stale, the lead's
`Dark.FORECAST` decision, and an empty row for a district whose forecast is unknown) or that
weighs a class with no rate gets today's chance instead, never a blank or a mixture with a
term missing; `chance` refuses an outlook row that is not a distribution.

**The model file.** `predict outlook fit` writes `data/predict/model-f.json.gz` (v3): the 05:00
rates (a v2 model fit on the 05:00 labels) and the outlook's counts by place, derived counts
only. `data/predict/model.json.gz` (v2) stays beside it and is still the one served.

**Commands** (run from `pipeline/`, internal, under the heavy lock):
`predict outlook states` (the states, the cases and the 05:00 weather history; 4 minutes for
2015-16 to 2025-26), then `predict labels --reuse-weather --out <its labels-0500 folder>` (the
05:00 labels), `predict outlook reasons --labels <that folder>` (the share of each closed or
delayed label's schools lit with a weather reason named), `predict outlook backtest`
(`--fold-labels DIR`: each fold's training labels, `labels-<S>.parquet` and
`shipped-<S>.parquet`) and `predict outlook fit`.

**The backtest (2026-10-25).** Walk-forward over 2019-20 to 2025-26: the outlook fit on the
cases of the seasons before each test season (from 2018-19, the first forecast season), the
rates on the labels before it. The same 05:00-labeled rows for three models: S7-F; B-issued
(the class issued by the moment, rates refit on the 05:00 labels); B-shipped (the class issued
by the moment, today's 21:00 rates). The 05:00 labels hold 2,231 known district-days (1,455
no school, 99 delayed, 677 open; the 21:00 labels 2,388). The archive's lists come mostly
from big storm days, so this backtest can veto an outlook that hurts, not prove one helps.

The research lane's label audit (calc-research plan T1) found that the training labels of
every fold depend on later seasons' lists (station audiences and gates built from the whole
archive: 11% to 100% of a fold's training labels change when they are built from the seasons
before it). So the primary run (`--fold-labels`) fits each fold's rates on labels rebuilt from
the seasons before it (the research lane's code); the whole-archive run is kept beside it.
With fold labels, 2019-20 and 2020-21 have no warning-class rate before them, so S7-F's
mixture has no rate for the classes the outlook weighs there: those rows (52 and 46 at 20:00,
762 E(t) rows over all moments) get today's chance from S7-F, as serving will give it, and
are scored for every model. 159 E(t) rows of 2019-20 have no rate under their own class for
any model (no closing among them) and are left out for all three; the report gives each
model's count by season and moment. 56 E(t) rows whose forecast is unknown also get today's
chance from S7-F (lead decision `Dark.FORECAST`).

- Rows with no warning issued at 8 PM the evening before (E20): 890 rows on 34 dates, 278
  closings; 792 of them where the outlook moved the chance (270 closings). With no alert and
  no heads-up at all: 441 rows and no closing. So the archive holds no "nothing issued yet"
  closing: that case rests entirely on S7-L's live check.
- Fold labels (primary): Brier on E20 S7-F 0.0760, B-issued 0.0755, B-shipped 0.0514 (on the
  792 moved rows 0.0837, 0.0832, 0.0567); log loss 0.247, 0.244, 0.187. GF1 fails against
  both (ratio 1.006 and 1.478, bootstrap bounds +0.016 and +0.053; late slots pooled 0.0678
  against 0.0692 and 0.0538). Its explicit-reason rows hold 1 closing, so that subcheck is not
  informative on the archive, and no season reaches 300 E20 rows (largest 287), so the
  per-season check is untested. GF2 fails (closings at 30%: 97.1%, 97.1%, 96.0%; the bar is
  B-shipped's plus 3 points). GF3 fails (precision at 30%: 0.778 against B-shipped's 0.850).
  GF4 fails (ECE at 20:00 0.041 against 0.034 and 0.029; at 22:15 and 04:15 too). GF5 fails in
  89 of 220 bins as T moves from season to season. GF6 passes with no change at all. GF8
  fails (5 AM rates 0.0709 against today's 0.0635; amended G1 passes).
- GF7 (daytime slots) passes on the numbers (0.138 against 0.175 and 0.155), but its whole gain
  comes from raised chances on alert days: against B-issued, raised rows save 104.5 summed
  squared error (124.5 on advisory and warning days) and lowered rows lose 2.6; against
  B-shipped 63.3 and -17.6. Two dates carry it (2024-02-13 and 2023-03-14, a split day chosen
  by outcome), and on quiet rows S7-F is worse (0.015 against 0.0001). Under the research
  plan's T4 that is no archive evidence, so it cannot support the daytime heads-up option
  until live labels arrive.
- Each gate's rows (E20, late slots pooled, 22:15, 04:15, all rows at 20:00, the daytime slots,
  the 05:00 storm rows) are reported with the strata by 05:00 class and storm size and by the
  class issued, the level-free check, the within-day ranking, the gain by date and the raised
  and lowered split with its T4 verdict. On E20 S7-F is worse than B-shipped on advisory
  nights with under 4 in forecast (0.139 against 0.113 and 0.067) and with 4 in or more
  (0.257 against 0.138), and on quiet-label nights with under 4 in (0.062 against 0.035).
- Named dates (20:00, closings with no warning yet): on 2024-01-16 the median chance falls from
  0.86 to 0.66 (117 closings, all at 30% or more either way); on 2023-03-14 from 0.75 to 0.61
  (31 closings, 90.3% at 30% or more either way).
- The strength m sits at the top of the grid (2048) for the region and the state in every fold
  from 2020-21 on: leave-one-season-out wants more pooling than the grid allows. A wider grid
  (up to 131,072, chosen on the training seasons only) picks 8,192 to 131,072, lowers E20
  Brier to 0.0723 (still above B-shipped's 0.0514, so GF1 still fails) and GF5's failing bins
  to 70 of 214 (still failing); the model file keeps the spec's grid, and the lead decides.
- Whole-archive run (leaky, for comparison only): S7-F 0.1443, B-issued 0.1534, B-shipped
  0.1825; GF1 and GF2 fail there too.
- The research lane's T2 check (a later product moving an alert's start), re-measured at
  20:00 the evening before and at 05:00 against these states: 67 and 0 zone-days moved later,
  161 and 87 earlier, none on a labeled row, so no scored row moves.
- Verdict: nothing turns on. The outlook stays off (F3 builds shadow), and only live labels
  can show whether it helps (300 live storm rows on 8 or more dates, the research plan's T5).
The full report is internal (`report.md`, `metrics.json`).

## The night-before outlook on the passes (S7-F, piece F3: shadow, nothing visible)

**Closed for good (Dec 24, 2026).** The reasons are at the head of the section above. The default in
`.github/workflows/predict.yml` is `off` since this day, for the passes and for the learning step, so
nothing of what follows runs and no log says the outlook's score any more. A repository or `live`
environment variable named `PREDICT_OUTLOOK` wins over that default, so none may be set. The code and
its tests stay, and `off` is still the same file byte for byte. What the shadow left stays unread: its
parts of a pass state, and `predictions/outlook/` on the live host as last written.

`PREDICT_OUTLOOK` (the predict workflow's environment, `vars.PREDICT_OUTLOOK`, default
`shadow` there; unset is `off`) switches it. The owner chose to test it quietly first: it runs
in shadow until it proves itself on real storms (300 or more live storm rows on 8 or more
dates) and the owner approves its words; the lead then sets it `on`. Its words include the How
page's: with the outlook on, a no-alert day's chance follows the forecast, so the line "On these
days, the snow forecast does not change the chance." (`web/src/copy-how.ts`) changes with it (its
test reads the config, not the Actions variable). Since snow follow (Dec 9, 2026) that line is
gone: a no-alert day already rises with the forecast's snow and ice (from the day's first file
since Dec 21, 2026). The How page's "Only the test step below can use a forecast sooner." (stage 2
to Dec 21, 2026) is gone too: every chance follows the forecast from the start.

- **off**: the pass is S7-L's, byte for byte (`tests/predict/test_outlook_serve.py` holds a
  synthetic night of 44 passes to the bytes the pass wrote before this piece,
  `tests/predict/golden/off_night.json`), and it keeps no outlook state.
- **shadow** (landed): the file is exactly off's (the same golden). After a pass has published,
  or found nothing to change, it takes the outlook's private record; any error there is a
  warning, never a dark pass. It reads the newest forecast run itself (the newest at the pass,
  at most 3 hours old) and keeps the alerts it saw as products (`state.products`, beside the
  alert memory: every class and heads-up product with its sent time, cancels and upgrades
  included), so it rebuilds what stood at any moment of the last 30 hours. When the log does not
  reach back far enough (the first shadow pass, a gap in the feed over `memory_gap_minutes`, a
  lost cache), it is rebuilt from the NWS alert history of the classes' products and the
  heads-ups' (`inputs.PRODUCT_EVENTS`: winter storm, extreme cold, hurricane and tropical storm
  watches and cold weather advisories, retired codes too), so a watch whose current product was
  sent after a sample hour still stood at it. That read is the product log's own: the alert
  memory's read keeps its events and its 40-page bound. Its reads have 90 seconds a pass
  (`outlook_live.READ_SECONDS`, started once per pass where the outlook's work begins: the
  record step in shadow, before the product log in the pass with `on`): the forecast reader
  checks it before every request (requests of 10 seconds, 5 to connect, two tries, and a day
  listing that failed is not asked again in the pass) and the history read before every page.
  So an AWS feed or an NWS history that is slow or down holds the loop's next pass back by at
  most 90 seconds and one request under way; what it did not read in time is not read (a
  skipped sample, never imputed). A rebuild that fails in the record step is not tried again
  for 30 minutes (`cli.PRODUCTS_RETRY`), and those passes record nothing (a warning that says
  why). With the outlook on, the file's classes come from the product log, so a log that cannot
  be rebuilt within that time darkens the pass (`alert_memory`, as a failed
  alert-memory rebuild does when the 5-minute checks did not keep the memory whole) and the
  next pass tries again: never a class from a log with a gap. Its inputs (the v3 file, the
  learned files on the host) are read before the first pass: any that fails turns the outlook
  off for the run with a warning, never a dark run.
- **on**: every chance from the v3 rates (`data/predict/model-f.json.gz`, the 05:00 record's),
  the class as issued under rule D2, and the outlook's line where it moves the whole percent:
  the base keeps its points, the line `outlook` takes the rest, and the file names the
  forecast's time (`forecast_at`). Private schools keep their base alone; piece 3's reasons are
  not used (they were fit over the v2 rates). The loop also starts a pass between grid passes
  when a slot boundary or 5 AM passes in a district's zone, a forecast period ends (00, 06, 12,
  18 UTC) or a newer complete forecast run counts.

**What the outlook gives the issued-alerts-only chance instead** (the identity, exactly the
class's own rate, with no outlook line; with the outlook on that is the v3 rates' rate, the
rates every chance of an `on` file comes from, not the v2 rates' of the file with the outlook
off, a test pins it with v3 rates that differ; the lead decision of 2026-10-20 says "exactly
the S7-L output", and the lead confirms before `on` that this means `on`'s own rates): a warning issued, 5 AM on the day or later, no
forecast run under 3 hours old for the district's zone (the lead's decision of 2026-10-20,
`serve.forecast_stale: identity`; `dark` would darken the pass, `Dark.FORECAST`), a bucket that
reads unknown, a forecast range that cannot be stated true of every school, a class with no
rate (the own-class guard: no number is ever published from a NaN), a line no class or place
can say truly, and a district that read another run than the file's `forecast_at`. The pass
counts each in its line (`predict: outlook: issued-alerts-only chance (identity) for ...`) and
in `state.outlook_health`. A file over the size budget drops the outlook's lines at
`Fit.NO_REASONS` (every chance the issued-alerts-only one) before it drops any school.

**The line.** `OutlookReason {kind: "outlook", points, now, f, like, to, share, scope}`
(`pipeline/snowlight/schemas/predictions.py`): what was out (`now`: class issued x 6 +
heads-up), the forecast kind and the district's schools' least and most, rounded outward
(snow in whole inches, ice in hundredths, feels in whole degrees; absent when the forecast is
quiet), the cases counted (`like`), the class whose term moved the chance most the way it
moved (`to`), the raw share of the counted cases at the most specific place with 20 nights or
more that counts `to` at all (`scope` 0 state, 1 region, 2 nation; a share true of the raw
count by `share.says_true`, and exact at its ends: 100 only when every case counted ended in
`to`, said "in every case like this", 99 "in almost every case" when nearly all but not all
did, 1 "in almost no case" when some but nearly none did). The web words it (`web/src/copy-chance.ts`, `outlookReason` and
`outlookHelp`), with the slot and the window derived from `generated_at` and the school day
(the slot table is shared, `tests/predict/golden/outlook_slots.json`). The owner approves the
words before `on`; the three example lines are in the internal shots folder of this piece.
Each word is true of its inputs: the class and the heads-up are each the district's 50% value
(the strongest that, with stronger ones, covers half its eligible schools), so nothing out is
said as "No winter storm warning, winter advisory or winter storm watch covers half of
Olathe's schools yet"; the advisory class (winter weather, freezing rain and lake effect snow
advisories) is "a winter advisory", as the base copy names it; the school day is named by its
weekday ("12 PM Tuesday"), never "tomorrow", since a file stays on screen past midnight; a
quiet forecast is said per kind ("little or no snow at most of Lakota's schools and little or
no ice at most of them": the two halves need not be the same schools). A file made before 5 AM
keeps its line on screen until the next file (at most the 90 minutes every chance may age):
with the outlook on, the loop starts a pass at 5 AM in each zone, which replaces it within
minutes.

**The class issued.** On reads each district's class from the product log under rule D2
(`outlook_serve.district_states`: an event counts from its issue until it is cancelled or
upgraded, and an empty span never counts), the v2 file from the alert memory
(`serve.unit_classes`: an event counts from its issue while the memory holds it). Both apply
the schools' heights. Through the synthetic night of the tests (a watch upgraded to a warning,
an advisory issued then cancelled, a cold watch replaced by a cold advisory) they give the same
class at every pass (`tests/predict/test_outlook_bounds.py`). They can differ when the memory
keeps an event the product log has seen withdrawn, or one whose span is empty; private schools
keep the v2 path's class.

**The private record** (`snowlight/predict/outlook_record.py`). Per school day and district:
at each of the 21 sample hours, the class issued, the heads-up and the forecast bucket as they
stood at that hour exactly (taken by the first pass within 15 minutes after it; a zone whose
forecast did not read is not taken, never imputed; a stale run reads as bucket 13 as in the
history); the 8 PM chances, the published one and S7-F's as `on` would show it; and the 5 AM
record (the label class), taken by the first pass between 5 and 9 AM as of 5 AM exactly. The
passes keep the newest 3 days in their state (the Actions cache); `predict learn` merges them
into `predictions/outlook/record.json` on the live host beside `learn.json` (10 school days),
counts each finished day's cases into `predictions/outlook/cases.json` (counts by state, cell
and 5 AM class, frozen once counted), and writes the internal report
`predictions/outlook/report.json`. Model chances and NOAA-derived states only: no list text.
The site never reads any of them.

**T learns** (`snowlight/predict/outlook_learn.py`). With more than 7 live days counted, a
candidate T counted over the committed one plus the live days before the newest 7 is judged
on those 7 days' cases against every T that has not counted them and is not the candidate
itself (`outlook_learn.judges`): the committed T (the archive alone) always, and the served T
without those 7 days when that differs from both. It needs a log loss no worse than each, every
calibration bin of 2,000 cases or more within its bound (GF5's rule), and with 300 or more
labeled E20 rows of those days an E20 Brier no worse than each. Then T refit over every live
day is swapped in (`predictions/outlook/learned.json`, made over the committed artifact's
SHA-256; the passes read it, a file made over another artifact or that does not validate is
ignored). No judge has seen the held-out days: the served T with them in it would be judged on
days it counted, and once T swaps nightly the served T without them is the candidate itself, a
check that could never reject. So T can take in a new live day every night, while live days
that hurt T on the days after them (a fault in taking the record, a stretch unlike the archive)
keep the served T until a candidate beats the archive's T again (a test replays such a run);
a run with no new live day changes nothing. The report
is written only when it says something new (its time aside), so a run that learned nothing adds
no commit to the live host. A new directory edition carries the record over by LEAID (the
host's record keeps its districts' LEAIDs): a district keeps its days, a new one reads as not
taken, and no day not yet counted is lost. The learning step's own outcome (its exit code, its
v2 swap) never depends on the outlook's: every outlook outcome is a warning at most. An error
before its write (the model, the record, the count) writes nothing and is the warning
`predict learn: outlook: <TypeName>: nothing written`. A write that fails is the warning
`predict learn: outlook: writing <every key> failed (<TypeName>): none of it is confirmed
written` (a host that writes file by file may have written some). Its files are read back as
the step's own are (at once, then after 2, 4 and 8 s): confirmed, at once or after the waits,
its lines are said; a file that never reads back as written is the warning `predict learn:
outlook: wrote <every key> but <key> did not read back as written (4 reads, ...)`, and a read
that fails `... but reading <key> back failed with an error (...), so it is not confirmed`:
the files were written either way, and its lines are not said.
`learn.score` now scores through `outlook.chance` (the identity on a labeled morning, exactly
the published rates, a test holds it).

**Size.** The outlook's longest line is 108 bytes. With every district carrying one on both
days and the private schools' table full (9,000 outlooks, no previous chances), the file is
18.93 MB: over the 16.5 MB budget, which spec-f s. 9 counted before the private schools
(contract C3) took its room. On such a night the pass publishes the issued-alerts-only chances
(`Fit.NO_REASONS`, no line and no `forecast_at`) and keeps every school; the districts alone
with every line come to 15.05 MB. With lines on 15% of the district-days the worst case keeps
them (about 19% fit). `tests/predict/test_loop.py` asserts all three. Real files run about
6.3 MB. The lead picks the policy before `on`: as built, every school keeps a chance and the
lines go first.

**The v3 rates learn too.** The same learning step labels the live days under the 5 AM
record's class (the record's morning part read as the passes' class snapshots, so S7-L's
labeling rules are unchanged) into `predictions/outlook/learn.json` (with
`predictions/outlook/learn-reading.json` beside it, as the served model's store), and swaps a refit of the
v3 rates in under S7-L's own no-worse check (`predictions/outlook/learned-rates.json`, made over
`model-f.json.gz`). The passes use it with the v3 rates (shadow and on); a file made over
another artifact, or that does not build, is ignored. The v2 store and its swap are untouched.

**Before `on`, the lead decides** (none changes a file while the outlook is shadow): the line's "by
12 PM Tuesday" (chart-on, Nov 1: the line no longer names its run's time) counts the snow from the
run's time, up to about 3 h of run age and 90 min of file age before the reader's clock once the
window is under way, so snow that fell in between can read as still to come: count it from the
pass's time, or keep the line off once the window has begun; the size policy (above: the lines go
first on the biggest nights); the tgftp fallback (below); that the identity of the Dark.FORECAST
decision is `on`'s own v3 rates' issued-alerts-only chance (the class's rate under 5 AM labels, not
the v2 rates' 9 PM one); that a file made before 5 AM keeps its line on screen after 5 AM until the
next file (The line, above); that the outlook's own files are public already, shadow or not ("What
the owner sets up once", step 4: the site serves `predictions/outlook/`); and the owner approves the
line's words from the shots of this piece (they changed from the spec's examples: "a winter
advisory", "covers half of", weekdays, the quiet forecast per kind, "in every case").

**Not built here.** The tgftp fallback for a stale AWS listing (a stale run serves the
identity instead; the lead decides before `on`), and the triggers in shadow (shadow keeps off's
pass schedule: grid passes take every sample). The outlook's reader keeps a run's values only
while a read can still use them (4 hours, `outlook_live.RUNS_KEPT`).

## The night chart (option (iv), NOAA's hourly blend: on since Nov 1, 2026)

The owner chose option (iv) of the night snow chart spec (design `chart-data/spec.md`, revision 3,
Oct 26): true hourly bars to 7 AM. `serve.chart` (`config/predict.yaml`) switches it: `shadow`
from the chart-shadow piece (design `chart-shadow/spec.md`, Oct 31), so every gated pass built
the chart in memory and published the file with the chart off, byte for byte, while GC4's
evidence collected itself (below). `on` since Nov 1, 2026, with the owner's OK after the GC5
pictures (design `chart-on/spec.md`), with `chart_fault: none` in the same change, landed after
the web that never names the forecast's time had reached returning visitors (an installed copy
runs its first session on the old code: chart-on critic S1).

The trial (stage 2) reads the same bucket for its own 24-hour window, with the competitor job's
fields and step-back, on its own worker thread under its own budget (`serving.max_read_bytes`,
`serving.hold_seconds`); the chart's read is unchanged ("The trial on the passes").

**What it shows.** "New snow, hour by hour" on the panel's headline day, when that day carries a
`night`: an empty first bar at Start (the first whole hour after the file's time, never before
6 PM the evening before; labelled by its clock time, never "Now"), then one bar an hour to 7 AM on
the day. Each bar is the least new snow at any of the district's deciding (public) schools from
Start to that hour's end, in tenths rounded down: true at every school as "at least this much".
Over the last bar, "6 to 9 in by 7 AM" covers every deciding school's total (tenths under 2 in,
whole inches from 2 in, rounded outward). "Heaviest snow 1 to 4 AM" lights a span of 3 or 4 hours
only when every school gets 0.5 in or more, each school's heaviest 3 hours (the earliest on a tie)
fall inside it, and the bars rise over it at 1.5 times the night's mean rate or more. The times at
the foot are Start, 7 AM, the span's end and every third hour where they keep clear, and never one
under the gray bar where the span starts or under a lit bar but the last, so the key's hours are
never contradicted (the forecast chart's rule since 4300322; critic r2 B1). The key under the
chart sits with its words: the lit bar drawn small at the words' cap height, 7 px before
"Heaviest snow 1 to 4 AM", from the chart's left edge like the hours (the owner's change, Nov 1).
The chart never says the cycle's time (the owner's ruling, Nov 1: "From the 7 PM hourly forecast"
under the chart until then): the gates below keep a stale cycle off the chart instead, the
pipeline's 150 min and the phone's 195. The screen reader's sentence says "From 10 PM to 7 AM,
the forecast has 6 to 9 inches of new snow at the district's public schools." No bus time is
known anywhere, so no chart word names the buses.

**The source.** NOAA's National Blend of Models (an NWS product) on AWS
(`noaa-nbm-grib2-pds`, public, no key, no cost): the deterministic 1-hour snowfall
`ASNOW:surface:N-(N+1) hour acc fcst:` of the CONUS core files, read by range (one `.idx` and one
message of 0.5 to 0.65 MB per hour), on NDFD's own Lambert projection. Each school reads the NBM
cell nearest it, counted from NBM's own first point (`nbm.cells`): NDFD's cell shifted 200 columns
is a neighbour for about 0.4% of schools, since the two first points are 200.003 columns apart
(critic r1 S1). Every number on the chart is a sum of the cycle's own 1-hour amounts
(`predict/nbm.py`, `predict/night_chart.py`). NBM packs them in whole millimetres; the amounts are
converted to inches unrounded and summed, and every rounding step runs after a 1e-5 in snap, so a
school whose night is exactly 127 mm reads 5.0 in ("5 in", a 5.0 bar), never 4.9 or "4 to 5 in":
whole-millimetre totals sit on a tenth step or at least 7.9e-4 in from one (critic r1 B1). The reasons quote the forecaster's grid
(NDFD), which disagrees often on the same hours; so while a night chart shows, the snow reason
states no amount (owner decision O6): "The forecast has more snow by 1 PM than most storms."
Where the reason has no comparison (`against: none`, as on every day with no alert that the
forecast's snow raised), it says "The forecast has snow by 1 PM. So the chance goes up.", or, where
it lowers the chance, "We count how much snow the forecast has by 1 PM. So the chance goes down.";
until Dec 24, 2026 such a day showed no reasons at all beside the chart. One amount for the
night's snow is ever on screen.

**When a district-day carries a night.** Its night is open at the pass (from 7 AM the day before
to before 6 AM on the day, `schemas/predictions.py` `night_day` / `night_open`, one definition
with a TypeScript twin held to `tests/predict/golden/night_day.json`), the day is a school day of
the file, every deciding school is on the grid and read, its 50% value of the night's total is at
least `serve.chart_min_inches` (1 in), and the numbers are inside the contract's bounds. One NBM
cycle serves every night of a file (`night_at`): the newest whose every needed core file and
`.idx` is listed with an S3 `LastModified` at or before the pass, and at most
`serve.chart_nbm_max_age_minutes` old.

**The cap, from the posting lag measured on the right files** (critic 3 B3; measured for this
piece from 1,536 S3 listings of every hourly cycle of January 2025 and January 2026, f001 to
f036, the file and its `.idx`). A cycle's files post over
a median 1.6 min (p90 10.6, at most 32), and f036 is the last in only half the cycles. The age of
the cycle a pass can use, when it waits for every file of every open zone's window: median 97 min
at the :07 and :37 heartbeats, p98 127 (2025) and 157 (2026), over 150 min at 0.27% and 2.76% of
heartbeats (the old f036-only figures were 0.60% and 3.36%; January 2026 holds an outage of 12
cycles posted over 6 h late). Ages fall on steps of 37, 67, 97, 127 and 157 min, so a cap of 150
admits a late or extended cycle (127) and refuses the next step. The pipeline caps at 150 min
(also the contract's `NIGHT_MAX_AGE`); the phone shows the chart while the cycle is at most
195 min old (one missed heartbeat and the file's way), and drops it once its first hour is wholly
past (Start + 60 min). The panel hides the chart on its own ticking clock at that moment
(`data/night.ts` `nightUntil`, the first moment `nightShows` is false), and a phone that wakes
shows the panel by its clock at once, before the read it starts comes back (critic r2 S4). The chart
is gone by 6 AM, before its day is under way (7:30 AM on the school's clock, a770f4c), and a night
only ever sits beside its own day's chance: the next school day's never carries the night just
ending (`app/tests/chance-night.test.ts`).

**The fetch gate.** The pass reads nothing for the chart unless `serve.chart` is not off, some
district that can chart (every deciding school on the blend's grid, so never Alaska, Hawaii or the
territories) has its night day a school day of the file with its window open, and some such
district has a snow-bearing class that day (an advisory, lake effect snow, a winter storm warning,
ice or a blizzard). So an Alaska advisory alone opens nothing (critic r1 S1). A calm night, a
Friday night and July cost no request.

**Cost when open.** Each pass lists afresh the newest cycles until one counts (one page each,
starting at the first hour it needs: about 53 KB for a posted cycle, under 1 KB for one not yet
posted, measured on live S3 on Oct 31; the listing started an hour early until critic r3 S1, so
every posted cycle took a second page), the one it takes included, so a core file NOAA posts anew under the same cycle (a
new LastModified or size) is seen. Each new cycle then costs one `.idx` and one range read per
needed hour, kept by (cycle, hour) with the file's LastModified and size from the listing, so the
:37 pass on the same cycle reads no message again, and a file posted anew is read again, never
served from the old one's values (critic r2 S2): up to 13 to 16 messages, about 9.2 MB (the GC1
replays read 438 requests and 111.7 MB over 20 passes, at most 34 requests a pass; a warm pass
makes two listing requests, the newer cycle's empty page and the taken cycle's one page, about
54 KB, and three, about 0.1 MB, while a newer cycle is part posted). The gate is open from 7 AM Eastern the day before to 6 AM Pacific, about 26
cycles, so a gated day is about 240 MB of messages and about 3 to 5 MB of listings (48 grid
passes at 54 KB to 0.1 MB each, and an event pass adds the same; it was about 13 MB at two pages
a cycle before the listing fix); other days cost nothing. All of it is free public data.

**A chart failure never touches a chance** (`predict/night_serve.py`, `cli.fitted`):
0. every blend read of a pass runs inside one budget through `nbm.NbmHttp`: two tries, 10 s read
   and 5 s connect timeouts, the budget checked before every request, wait, chunk of a body and
   message decode, a wait between tries never past it, a body never past its size, and a range
   read answered with the whole file (a 200) refused before its body is read (a core file is 166
   to 202 MB). The live client (`nbm.bounded_client`) ends every DNS lookup, connect, TLS
   handshake and socket read at the budget's deadline: each socket call's timeout is cut to the
   time left when it starts, and the lookup runs on a helper thread the pass stops waiting for.
   A socket read's timeout holds for each read, not the whole request, so cutting only a
   request's timeout at its start (as until chart-shadow critic B1) let a host that trickles a
   byte now and then and then stalls hold a 15 s budget for 24.5 s; on a real local socket that
   trickle now ends at the budget (`tests/predict/test_nbm_deadline.py`, and at live scale
   15.0 s against 24.5 s before). In `shadow` the budget is `nbm.READ_SECONDS` (60 s), after the
   pass has published. With `on` it is `serve.chart_hold_seconds` (15 s), before the pass
   publishes: a slow, trickling, hanging or failing bucket holds the chance back by at most the
   15 s, plus the decode of a message already read when the time ran out (about 0.1 to 0.6 s of
   CPU), never the 77 s and 1 to 8 s of decode it could before (critic r3 S5). On six replay
   moments, each cold and then warm 30 min later, the reads and decoding of an `on` pass took
   0.8 to 8.8 s (p50 5.6, p95 8.8), nothing withheld. After the reads, `on` builds the larger
   file with nights before it publishes (Pass time, below). A read the budget cut short says
   `nbm_slow`, and what was read before the time ran out is kept for the next pass (critic r1
   B1, G1 and S2; critic r2 S5). These are the only waits the chart can add before the chance is
   published;
1. the whole stage, reading included, runs under one guard before the file is made, and hands
   the file its nights as data;
2. each district's night is built and checked alone with the contract's own check functions: one
   that raises is dropped and counted;
3. a file with nights that fails to make, write or parse back strictly (the parse the pass gives
   its file; any exception but the private schools' `TableError`) is made again at the same fit
   with none, and raises only if that fails too;
4. the chart's own lines and health note, and all of shadow, run under their own guard: a failure
   there says `invalid (<type>)` and the pass goes on.

The pass says `chart: withheld, <code>` and keeps it in `state.chart_health`, with counts
(`invalid (least_falls) x3`). Every chance, why line and base is byte for byte the file with the
chart off (`tests/predict/test_night_guard.py`).

| Code | When |
|---|---|
| `nbm_stale` | no cycle at most `serve.chart_nbm_max_age_minutes` (150) old has every file the pass needs posted |
| `nbm_unreadable` | a listing, `.idx` or range read failed (after its two tries), or an `.idx` holds no one matching line |
| `nbm_slow` | the reads' budget ran out: 60 s in shadow, `serve.chart_hold_seconds` (15 s) with `on`, a read the deadline ended included |
| `grid` | a message is off NBM's grid |
| `size` | the pass published at `NO_NIGHTS` or below |
| `invalid (<check>)` | a night or the file failed a contract check (`least_falls`, `night_at_age`, ...), or the chart code raised (`RuntimeError`, ...) |

On the phone, `data/night.ts` `nightOf` and the
`forecast-detail` call around it are total, and `parsePredictions` never looks at `night` or
`night_at` (a malformed `night_at` reads as no night): a bad night or a bug there is no chart,
never a hidden chance, status or district (`web/src/data/tests/night-isolation.test.ts`). The
section also holds itself without the chart (`app/chance.ts` `ChanceView.bare`): the moment the
chart stops showing, on the panel's ticking clock at its `until` or because it failed to draw,
the timeline says when the district usually announces and the snow reason states its amount at
once, never up to a read later; a chart that failed to draw is hidden until a new reading brings
another, which draws in a new boundary (`ui/tests/chance-section.test.ts`; critic r3 S1, S2). A
day with a night that no longer shows has no chart, never the forecaster's hourly chart in its
place, and the night chart's heaviest-hours key never stands in for a timing reason's own hours
(`app/tests/chance-night.test.ts`; critic r3 S3, S4).

**Pass time.** Measured by critic r2 under the heavy lock on the s4 directory (the 2024-01-08
23:07Z replay): the pass's file with the chart off builds in 12.2 to 12.8 s of CPU; with 2,318
real nights 15.7 to 17.6 s; with a night on all 18,227 districts 19.2 to 20.0 s; each strict
parse of a file with nights 2.6 to 3.4 s. So `shadow` adds about 16 to 20 s of CPU per gated pass,
after the pass has published, plus its reads (cold 6.4 to 7.0 s for 34 requests and about 9 MB on
live S3; warm 0.7 s). `on` builds the file with nights before publishing instead of the
chart-off file: 3 to 5 s more CPU on that replay, and 11 to 18 s more on the GC3 national replay
below (52 to 62 s against 41 to 44 s, a local CPU under load), plus its reads (at most the 15 s
hold). Before `on` (chart-on, Nov 1, local CPU under the heavy lock, the s4 directory, live S3
history): an `on` pass's reads and decode took 4.9 to 7.0 s cold and 0.8 to 4.9 s warm on the
GC1 moments 2024-01-08 23:07Z, 2025-01-05 23:07Z and 2026-01-26 02:07Z (p50 4.9 s, nothing
withheld; at most the 15 s hold), and on the 2024-01-08 23:07Z replay (every district on a
warning) the file with its 2,318 nights built in 16.2 to 16.5 s against 12.4 to 13.3 s with the
chart off: 2.9 to 4.1 s more. So `on` held that pass back 10 to 11 s before it published, and at
most the 15 s hold plus the build's difference (11 to 18 s on the GC3 national replay). The
2-vCPU runners' own numbers come from the `read N ms, built N ms` line on every gated pass. The
loop counts its
next alert check from the pass's start, so this tail never moves an alert check, or the pass an
alert change brings, later (`tests/predict/test_loop.py`; critic r2 S3). GC4 logs `read N ms,
built N ms` on every gated pass, on the 2-vCPU runners, and the summary counts them.

**The job's time with the shadow tail** (chart-shadow W4, Oct 31). The job's limit is 345 min and
`predict run` runs 320 min; a pass that starts just before the end runs to its end, shadow tail
included. Measured: the two latest runs on fa24c4d (41180029926, 41157674791) took 321.1 and
321.4 min in all: 46 and 61 s before `predict run` (the learning step 37 and 46 s, its limit 5 min),
the run step 320.07 and 320.05 min, 18 s after it (the evidence steps' limits 2 and 1 min); a grid
pass starts at :07:00 or :37:00 and its commit lands on the live host 14 to 34 s later. On the
GC3 national replay (the s4 directory with every district on a warning and its record days, the
2024-01-08 23:07Z nights; a local CPU under load from other work), the published chart-off file
takes 41 to 44 s of CPU, the in-memory file with the replay's 2,318 nights 52 to 56 s, with a
night on every district 57 to 62 s, and an injected pass's check 39 to 43 s. So the last pass ends
at most about 1.3 min (publishing: the GC3 day's 44 s chart-off build plus the 34 s the slowest
commit landed after its pass started; a light pass publishes in under 1 min) plus 2.1 min (60 s
of reads, a 62 s build) after the 320 min, and the job at most 5.4 + 320 + 3.4 + 3.3 = 332.1 min
with every step at its limit (12.9 min to spare), about 324 min as measured (21 min to spare).
Nothing needed shortening. These are local CPU times, not a runner's: the first runs after
landing check the run step's real time.
With `on` (chart-on, Nov 1) the tail moves before publishing and the shadow's after-publish
reads and build are gone: the last pass publishes at most 15 s of reads, a 62 s build (GC3, a
night on every district) and the 34 s commit after its start, about 1.9 min after the 320 min,
and the job at most 5.4 + 320 + 1.9 + 3.3 = 330.6 min with every step at its limit (14.4 min
inside the 345), about 322 min with the GC1 replay's 7.0 s of reads and 16.5 s build (1.0 min).

**Size.** The longest night is 124 bytes (13 bars, a 2-digit span; the spec's 99.9 example fails
its own range check, so the longest valid one is 13 bars of 99.0). `Fit.NO_NIGHTS` follows
`NO_RECORDS`, and a file with nights publishes only at or under `serve.night_max_raw_bytes`
(16,446,182, today's measured worst case): the synthetic worst case with a night on every district
steps to `NO_NIGHTS` (today's `NO_RECORDS` file), and up to 10,787 districts fit with the longest
night at that base (`tests/predict/test_loop.py`). With the chart off, the ladder is the one before
it, step for step. With nights and `serve.reasons` on, the whole file without nights comes before
any fit without record days (`cli._fit_steps`, the lead's recorded order; critic r1 and r2 S6): the
`snow_total` and record reason sentences read the record days, so a storm night's charts never
change a reason's text; the nights come back at `NO_RECORDS` only when the whole file is over the
budget even without them. With reasons off (today), record days show nowhere, and the ladder
drops them (`NO_RECORDS`) before the nights.

GC3 (spec 6.3) on the spec's dry-run shape: the s4 directory and committed model with a learned
file anchoring winter storm warnings with 8 live days for every district (own record days on
every district), a nationwide warning pass after an advisory pass, the nights of the 2024-01-08
23:07Z replay (a probe outside the repository, critic r2 S3/S4). Its whole file is 19,101,483 bytes,
over the budget, so it publishes without record days: 9,258,903 bytes with the chart off, 2,397,704
bytes under the spec's dry-run file (the learned file's own bases differ), so the probe pads it with
trailing blanks to exactly the spec's 11,656,607. Then, through the pass's own ladder: a night on
every district (18,227), each the longest real night of its bar count, publishes at 13,596,990 bytes
(659,966 gzip); the longest night the contract allows on every district (124 bytes at 13 bars, on
11,036 of them) at 13,873,643 bytes (630,600 gzip). Every night is carried and nothing withheld: 2.57
MB or more under the night cap (16,446,182) and 0.84 MB or more under the gzip budget (1,500,000).

**The switch.** `off`: the file is byte for byte as before, nothing is read, no state is kept.
`shadow`: the pass publishes the off file first; only then does it read the blend and build the
file with nights in memory through the same guard and ladder, and report its nights, cycle, age,
bytes, withheld codes and the stage's time ("would publish it with no ..." when it steps down), so
shadow never delays a chance. `on`: it publishes the file with nights.

**GC4's faults, in shadow only** (`serve.chart_fault`, refused unless `shadow`;
`predict/chart_evidence.py`). They act on the in-memory build alone; the published file is the
chart-off file whatever they do (`tests/predict/test_night_guard.py`, each fault through the
budgeted blend reader):

| Fault | What it does | The code it must give |
|---|---|---|
| `raise` | the night builder raises | `invalid (RuntimeError)` |
| `stale_night_at` | `night_at` one minute past the cycle cap | `invalid (night_at_age)` |
| `frozen_listing` | the listing hides every file posted within the cap and a minute | `nbm_stale` |
| `bad_host` | every blend request goes to `noaa-nbm-grib2-pds.invalid`, which never resolves | `nbm_unreadable` |
| `nbm_slow` | the reads run on a budget already spent (no request is made) | `nbm_slow` |

A fixed fault injects on every pass. `rotate` (the setting since chart-shadow) injects them in
that order on 1 grid slot in 6, by the pass's scheduled grid slot (the latest :07 or :37 at or
before it, counted from the epoch; slot `k` injects `FAULTS[(k // 6) % 5]` when `k % 6 == 0`),
so a pass run again in its slot picks the same fault, each fault comes back every 15 hours (3
or 4 times in 48 hours, 9 hours later in the day each day, so a calm hour does not hold a fault
for good), and an event pass never injects. A slot injects once: a run's first pass counts as a
grid pass wherever it starts, and one that lands in a slot the run before already injected (the
records in the state say so) injects nothing, so at most 1 grid pass in 6 injects (chart-shadow
critic S1). `nbm_slow` joined the four the spec names so the `on` hold's code is seen on the
runners too (critic S5); it costs no request. A pass that injects one and opens the gate builds
the file with nights in memory whatever its nights, and checks in the pass that it has no
`night` and the published file's bytes ("fault bad_host: no night, the published bytes").
`stale_night_at` moves the nights' `night_at`, so it acts only on a gated pass that built a
night: one with none gives no code and counts apart, as `no_night`.

**The evidence, on the public host** (W3). Each shadow pass adds a record to the state's last 48
hours (`state.chart_shadow`: its time, fault, whether the gate opened, the cycle's age, its codes,
its nights, and its read, build and whole-tail times), and each upload puts their summary beside
the file in the same commit (`v1/predictions/chart-shadow.json`; one tree, so no GitHub request
more; never the predictions file itself, and only in shadow): passes, how many opened the gate
and how many injected; the cycle's age at the clean passes (min, p50, p95, max); the clean
passes' withheld codes (passes per code); the shadow tail's whole, build and read times (p50,
p95, max); and per fault `injected`, the passes it acted on (its slot came with the gate open,
and for `stale_night_at` a night was built), `gate_shut` (its slots with the gate shut, which ran
nothing), `no_night` (`stale_night_at`'s gated passes with no night), how many injected passes
gave its code (`with_expected_code`) and left the with-nights file with no night and the
published bytes (`clean_chances`), `not_clean` (every gated pass of it whose in-pass check
failed: it must stay 0), and the codes it gave. Counts and codes only: no name, district or
text. The summary lags the shadow pass by one upload (the shadow tail runs after its pass
published). One plain GET reads it, with no GitHub API:
`curl -s https://viaate.github.io/snowlight-live/v1/predictions/chart-shadow.json`.

**When GC4 is met.** The lead judges it on `faults`, never on `passes`: for every fault,
`injected` is 1 or more and `with_expected_code` and `clean_chances` both equal it, and
`not_clean` is 0 for every fault. A fault's slot only acts when the gate is open (a snow-bearing
class in a district that can chart, in its night window), so a calm 48 hours (early November, a
Friday and Saturday) can leave a fault at `injected: 0` with only `gate_shut`; then shadow runs
on until every fault has met it, and the 48 h window is read again then (its records keep the
last 48 hours, so the lead reads it while the evidence is in the window, or notes the counts as
they come). The file is written only in shadow: once the chart leaves shadow it keeps its last
counts and `mode: shadow`, dated by its `generated_at`, and the lead removes it from the live
host when turning the chart on.

**GC1, the truth gate.** `snowlight predict night-replay --site-data <directory> --out <dir>
<UTC moments>` makes the file a pass would have made at past moments (the NBM cycles as S3 listed
them then; every chance the calm base), and `snowlight predict night-check <file> --site-data
<directory>` checks it against the blend, freshly listed, read and decoded by a second
implementation (`predict/night_check.py`, grown from the design probe) that imports only NDFD's
`cells` (a first guess it corrects): a test runs it in a fresh interpreter and fails if the rule's
modules are loaded, and a ruff `banned-api` rule forbids the imports there. It finds each
district's deciding schools from the directory's own school kinds, each school's nearest grid
point from the message's own coordinates, and works in whole millimetres with integer rounding. It
holds that `night_at` is the newest cycle its own listing shows counting at the file's time, that
each message is that cycle's 1-hour snowfall of that hour (reference time and steps), that every
bar, range end, mode and heaviest span is the rule's exactly, and, both ways, that every open
district on a night day carries a night exactly when its 50% value reaches 1 in. 100%, or nothing
ships.

**Before `on`** (the lead): the 48 h shadow review and the GC4 faults (both read from the
summary above, in shadow with `rotate`, by the rule in "When GC4 is met"), the whole delay before
an `on` pass publishes measured on the GC3 every-district replay and the runners (Pass time),
the owner's look at real shadow screenshots (GC5),
and O7 (two NOAA forecasts on one panel: the chart is the blend,
the reasons the forecaster's grid). O7 includes the words: the chart says "From the 7 PM hourly
forecast" while the snow reason says "The 7:19 PM forecast ...", two forecasts from two products a
few minutes apart that print the same range in 0.7 to 33% of districts; the copy rules forbid
"model" and naming a source, so the lead and owner either accept that wording or pick a
lint-clean name that tells them apart (critic r1 S4). Turning it on is one change of two lines
in `config/predict.yaml`: `chart: "on"` AND `chart_fault: none`. Config refuses any fault unless
the chart is in shadow, so `on` with `rotate` left in would stop predict loading its config
(`tests/predict/test_night_guard.py` loads the committed file). The area (ZIP) panel carries no night chart
(the spec leaves it out); only a district's own panel does.

## Alert-day candidates against our competitor's board (modelfix)

Dec 8, 2026. **No chance changes.** One candidate was registered and tested before it could
serve; it failed two of its gates. What shipped is words: the panel's step on a no-alert day,
its step on the day after a day off, and three lines on the How page (the panel's headline,
above). The owner asked three things on Dec 7; the answers, with the numbers below:

1. **Ours against our competitor's formula, every ZIP code, live** (the Competitor board, Oct 28
   to Dec 4; every unit in the table below). Ours is better calibrated: its Brier score is lower
   in all 8 of the board's units (every closing by school-day, 0.0641 against 0.1024; winter
   closings by school-day, 0.0156 against 0.0611) and its log loss in 7 of 8. Our competitor's
   ranks closings better: its AUC is higher in 6 of 8 units, three of the winter board's four
   among them (school-days 0.958 against 0.930, district-days 0.974 against 0.823).
2. **Why every school read 1% on Dec 7.** 1% is the floor for a day with no winter warning or
   advisory. The record behind it holds 0 closings in 616 labeled no-alert district-days,
   because a closing that names no reason counts as unknown on such a day
   (`labels.weather_positive`), and almost no list names a reason. 28 of Dec 7's 37 posted
   districts were under flood, thunderstorm, tornado, wind or fog alerts, which make no class
   (`situations.CLASS_BY_CODE`). Both of Dec 7's files put all 18,227 districts on a no-alert
   base, none above 1%.
3. **Is their formula better?** Not on the whole: ours has the lower Brier in all 8 board
   units, and on alert days it also ranks better (school-days AUC 0.862 against 0.753; Brier
   0.0868 against 0.3592). But theirs is better where ours is blind. On no-alert days ours is 1%
   everywhere, so it cannot rank them at all (AUC 0.500), while theirs reads higher on the few
   that closed (the winter board's 9 closed no-alert school-days: AUC 0.983); that alone gives
   it the winter board's AUC (below). And on alert days with the most snow forecast (6 in or
   more, 55% closed) ours reads 0.24 against its 0.99, partly because much of that snow fell
   before our 9 PM read. On the 78 archive days with forecasts the no-alert gap holds too
   (below). No change in this build closes it: a no-alert term needs a labeled record of
   no-alert snow closings that the archive does not hold ("Out", below).

Everything here is aggregates. The plan (registry, gates, predictions) was fixed before any
score and kept with its sha256 in the build's ledger; the forms in it were chosen with live
and archive figures in view (the disclosure, below).

### What the served chance counts (settled in the code)

- **No-alert days** (`none`, `none_after`) come from the pooled chain: the floor of 1%, delay 0.
  No forecast term and no term for the districts next door acts on them. (Since Dec 14, 2026 a
  Missouri day after a winter closing takes Missouri's record instead, and by a ruling of Dec 15 so
  does every other state's: "The day after a winter closing in Missouri", "The day after a winter
  closing in every state".)
- **Advisory and warning days** start from the class level (then priors 10% and 45%, 0 live rows;
  25% and 57% since Dec 22, 2026),
  moved by the forecast adjustment with the snow amount term from 9 PM local the evening
  before (`serve.left_out`, `serve._adjusted`): `cli._pass_file` reads the forecast in its
  `elif adjust:` branch whenever the adjustment is on, while `serve.reasons` (off) gates only
  piece 3's terms and the neighbours. Timing serves 0 since Nov 4. Cold, blizzard and tropical
  days keep their class level.
- **Reproduced exactly.** Through `cli._pass_file` with the served classes, NDFD re-read from
  AWS by the pass's own reader and the live host as it stood, all 14 replayed files (both
  issues of every board alert date, and two Eastern evening files) equal the published file in
  every district-day cell: 455,675 cells, 36,454 in each two-day file and 18,227 in each of the
  three Friday-morning files, which carry one day (max gap 0.00).

### Ours against our competitor on the live board, every unit

The repo's own scorer (`snowlight.competitor.score`) on the board's frame (Oct 28 to Dec 4, 1,906
rows). The winter board keeps a closing or delay only where winter weather could be seen (a
winter alert, or snow or ice in either side's forecast), and every open row. **Bold**: our
competitor's is better.

| Board, unit | Brier, ours / theirs | Log loss, ours / theirs | AUC, ours / theirs |
|---|---|---|---|
| Every closing, school-days | 0.06413 / 0.10237 | 0.2929 / 0.4144 | 0.5625 / 0.5234 |
| Every closing, ZIP-days | 0.08144 / 0.11484 | 0.3692 / 0.4809 | 0.5754 / **0.5786** |
| Every closing, district-days | 0.11195 / 0.12112 | 0.5170 / **0.5125** | 0.5574 / **0.5973** |
| Every closing, closed or delayed | 0.18700 / 0.19774 | 0.8449 / 0.8500 | 0.5729 / **0.5784** |
| Winter, school-days | 0.01556 / 0.06109 | 0.0618 / 0.2204 | 0.9296 / **0.9583** |
| Winter, ZIP-days | 0.02051 / 0.06238 | 0.0780 / 0.2461 | 0.9016 / **0.9545** |
| Winter, district-days | 0.02495 / 0.03687 | 0.1019 / 0.1474 | 0.8230 / **0.9737** |
| Winter, closed or delayed | 0.03098 / 0.04357 | 0.1051 / 0.1667 | 0.9628 / 0.9568 |

Where the AUC gap comes from (school-days unless named):

| Rows | School-days (closed) | Brier, ours / theirs | AUC, ours / theirs |
|---|---|---|---|
| Alert days (both boards) | 724 (88) | 0.08683 / 0.35924 | 0.8621 / 0.7526 |
| No-alert days, every closing | 4,818 (298) | 0.06071 / 0.06377 | 0.5000 / 0.4260 |
| No-alert days, winter | 3,907 (9) | 0.00236 / 0.00584 | 0.5000 / **0.9828** |
| No-alert days, winter, district-days | 515 (7) | 0.01342 / **0.00746** | 0.5000 / **0.9941** |

Ours is one number on every no-alert day, so it ranks none of them. Within alert days ours ranks
better in every unit (district-days 0.905 against 0.545). Ordering only our no-alert days the
way theirs does, with no published value changed (ours plus a millionth of theirs on those rows),
puts ours above theirs in every unit of the winter board: school-days 0.968, ZIP-days 0.968 and
district-days 0.979, against 0.958, 0.955 and 0.974. On the every-closing board their order
would not help ours (school-days 0.5625 to 0.512): 289 of the 298 closed no-alert school-days
there had no snow or ice forecast at all, and theirs ranks those days worse than chance (0.426).

### The registry: one candidate, A1, the evening read

From 6 PM local the evening before, the forecast adjustment moves advisory and warning days
with the newest NDFD run then, counting the same snow as at 9 PM (the window's snow after
9 PM). No fitted number. Today the board's evening file (02:37Z) comes before 9 PM in the
Central, Mountain and Pacific zones, so their alert days show the bare class level there: 354
of the board's 724 alert school-days. A1 would also reverse turn-on items 8 and 10 (no run
older than the 9 PM calibration serves), so it needed the lead's ruling besides every gate.

**Result: A1 fails.** No model code was written and nothing is behind a flag. (Dec 19, 2026:
these gates still stand for alert days, which is why an alert day is not moved before 9 PM: "An
earlier forecast read". Dec 21, 2026: the owner decided that alert days follow the forecast from
their first file too; A1 still fails, and "The forecast from the day's first pass" says what that
costs.)

| Gate (set before any score) | Served | A1 | Verdict |
|---|---|---|---|
| C1 every closing (school-day Brier) | 0.06413 | 0.06344 | pass (gap −0.00069; day-resampled 95% −0.0020 to +0.0004) |
| C1 winter closings (Brier, AUC) | 0.01556, 0.9296 | 0.01474, 0.9313 | pass |
| T1 each storm left out (Nov 13; Nov 18-20; Dec 3-4) | | | pass (without Dec 3-4 the gain is −0.000015) |
| T3 closed or delayed (any-disruption Brier), every / winter | 0.18700 / 0.03098 | 0.18812 / 0.03232 | **fail** |
| C4 alert rows by forecast snow 0.1-2 / 2-6 / 6+ in (observed 0.008 / 0.164 / 0.547) | 0.104 / 0.229 / 0.237 | 0.085 / 0.198 / 0.221 | **fail**: rises, but the 6+ in bin moves away (by 0.016) |
| C2-L against the walk-forward chain (archive) | chain 0.0658 | 0.1956 | **fail** (the capture gap; 3 winters wholly worse) |
| C2-S against the same served engine (archive) | 0.19681, cll −283.02 | 0.19204, cll −281.01 | pass (no winter wholly worse) |
| C3 calm days (no-alert cells with a calm read / no read) | 0.0100 / 0.0100, max 0.01 | identical, cell for cell | pass |
| C5 no-alert cells with snow or ice read (7,629) | 0.01, delay 0 | identical | pass, by construction (below) |

Every prediction written before scoring held: C1 pass, T1 borderline (Dec 3-4), T3 fail, C4
fail on the 6+ in bin, C2-L fail, C2-S pass, C3 and C5 identical.

**Beside the gates (live, not gates).**

- The gain rests on one district: with the 70-school-day Colorado district that was delayed on
  Dec 3 left out, A1 is worse than served on both boards (+0.00008 and +0.00009); with any
  other alert district left out it stays better. The storm-cluster 95% range of the gap is
  −0.0019 to 0.0000.
- Alert rows 0.08683 to 0.08157; no-alert rows unchanged. ZIP-days 0.08144 to 0.08120;
  district-days 0.11195 both.
- The delay chance on alert rows: served 0.2264, A1 0.2247, a constant 26% 0.1922.
- C4's bins are thin: their effective sizes are 5.6, 10.2 and 12.0 district-issues; the 95%
  ranges of the observed rates (resampling dates, then districts) are 0 to 0.41, 0 to 0.50 and
  0.05 to 0.91. One Nevada advisory district fills 82% of the 0.1-2 in bin. C4 fails with every
  alert district left out in turn, and by district-level bins too (NBM district median:
  observed 0.000 / 0.107 / 0.852, served 0.081 / 0.215 / 0.273, A1 0.058 / 0.191 / 0.258).
  No alert row had 0.01 in of ice.
- Eastern 6-9 PM, the only Eastern alert day on the board (Nov 13, New York, every district
  delayed, none closed): in the 6:37 and 7:37 PM files A1 gives 0.06 to 0.10 (mean 0.07)
  where 0.06 served (the 9 PM file's own value). Brier 0.0036 to 0.0050; closed-or-delayed
  0.706 to 0.689.
- The frame is the board's Oct 28 to Dec 4. It was fixed once, at the first score, when Dec 7
  was not yet final, and it is not extended again in this build (D5), so no day after Dec 4 was
  scored. Neither Dec 7 file holds an alert day, so A1 could not change Dec 7.
- Time was not measured: no production code was written (the plan's step 7, which times the
  pass, was skipped), so the predict run is unchanged. In the replay, A1's 23 extra evening
  reads took 5.0 s on average (most 9.4 s).

### The archive engine (C2)

The chance on an archive class day is the calibration's own table: for code `c` of the
district's 9 PM (or 6 PM) forecast, `Σ_s M[i,c,s] · C[i,c,s]`, where `C` is
`forecast_adjust.climate_terms` with exactly the solve's arguments (usual snow, window scale,
even factor, snow-alone floor, and the class order's cap for advisory) and `M` is
`forecast_adjust.cold_mix`; rounded and floored as published. **Proof before any score:**
every one of the 18,227 districts' tables averages its class level over its own climate days
within 3.7e-7 (the solve's tolerance is 1e-6), in every build. The design-time archive figures
(unscaled bucket middles) are superseded.

- **Rows.** 3,569 known labels since 2018-08 under today's rule (advisory 717, warning 1,042,
  blizzard 209, cold 32, no-alert 1,569); 3,163 in the test winters 2020-21 to 2025-26. At the
  evening moment (02:37Z, each district's zone and daylight time), 1,467 class rows are past
  9 PM and 292 between 6 and 9 PM; none earlier.
- **Per-fold labels** (`predict label-audit`, the per-fold rule): 188, 319, 500, 1,122, 2,232
  and 2,723 training labels for the six test winters.
- **Slopes walk forward:** each winter's snow slope per class is picked on its own fold labels
  by within-date conditional log-likelihood on the grid 0.8 to 3.0, and used in both arms:
  (advisory, warning) 2.0/3.0, 2.0/3.0, 2.0/1.65, 0.8/3.0, 0.8/2.5, 1.0/2.5. With the
  registered 1.65/3.0 instead (in-sample), today's evening arm scores 0.19593 and A1's 0.18874
  (cll −280.13 and −277.46).
- **Every winter is thin** (fewer than 3 informative class dates in a class, or under 1,000
  fold labels), so each winter's 95% date interval is close to a sign test. A1 minus today,
  by winter: 0.0000, −0.0006, +0.0001, −0.0232, +0.0088 (95% −0.0008 to +0.0278), −0.0010.
- **Capture.** On these storm-picked mornings advisory days closed 73% and warning days 88%
  while their levels average 0.085 and 0.412, so any served arm loses to the chain on raw
  Brier. Mapped to the archive's scale (odds × 26.4 on class rows): today's evening 0.0850,
  A1 0.0840, the morning 0.0834, against the chain's 0.0658.
- At the 6 PM code the class days average 0.141 (advisory) and 0.470 (warning), against 0.142
  and 0.466 at 9 PM.

### Report-only arms (scored; they could not ship in this build)

**A2, the standing weight per class** (today 0.5 for every class; archive within-date
log-likelihood gain over today on 717 advisory and 1,042 warning rows, 12 informative dates
each; 95% date-resampled range; the smallest gain with one date left out):

| Advisory / warning weight | Advisory gain (95%; one date out) | Warning gain (95%; one date out) | Live every closing | Live winter | Live bins 0.1-2 / 2-6 / 6+ in |
|---|---|---|---|---|---|
| 0.0 / 0.0 | +1.40 (−0.70 to +4.11; +0.28) | +0.94 (−0.20 to +2.23; +0.43) | 0.06351 | 0.01482 | 0.119 / 0.283 / 0.324 |
| 0.0 / 0.25 | +1.40 (−0.68 to +4.19; +0.28) | +0.69 (−0.44 to +2.10; +0.15) | 0.06370 | 0.01506 | 0.114 / 0.257 / 0.284 |
| 0.0 / 0.5 | +1.40 (−0.77 to +4.00; +0.28) | +0.00 (+0.00 to +0.00; +0.00) | 0.06424 | 0.01570 | 0.110 / 0.233 / 0.241 |
| 0.25 / 0.0 | +1.75 (+0.02 to +4.25; +0.64) | +0.94 (−0.18 to +2.21; +0.43) | 0.06320 | 0.01446 | 0.113 / 0.282 / 0.332 |
| 0.25 / 0.25 | +1.75 (−0.10 to +4.25; +0.63) | +0.69 (−0.45 to +2.07; +0.15) | 0.06359 | 0.01492 | 0.108 / 0.254 / 0.281 |
| 0.25 / 0.5 | +1.72 (−0.08 to +4.21; +0.61) | +0.00 (+0.00 to +0.00; +0.00) | 0.06413 | 0.01557 | 0.104 / 0.229 / 0.238 |
| 0.5 / 0.0 | +0.06 (+0.00 to +0.19; +0.00) | +0.94 (−0.14 to +2.16; +0.43) | 0.06320 | 0.01445 | 0.113 / 0.282 / 0.331 |
| 0.5 / 0.25 | +0.06 (+0.00 to +0.19; +0.00) | +0.69 (−0.45 to +2.03; +0.15) | 0.06359 | 0.01492 | 0.108 / 0.253 / 0.280 |
| 0.5 / 0.5 | +0.00 (+0.00 to +0.00; +0.00) | +0.00 (+0.00 to +0.00; +0.00) | 0.06413 | 0.01556 | 0.104 / 0.229 / 0.237 |

Its footprint over the 18,227 districts: at warning weight 0 the snow-warning level moves by
more than 5 points in 5,516 districts (2,311 up, 3,205 down; 2,238 down more than 10), and
lake effect, ice, blizzard and tropical days, which share that level, move with it; at
advisory weight 0.25, 2,153 districts lose more than 5 points. G6 holds in every cell; up to
11 districts stop being adjusted for `district_max`. Live (both issues of every alert date,
delta method): every cell that moves the warning weight lowers the board Brier (best 0.06320
and 0.01445 at 0.5 / 0, against 0.06413 and 0.01556), and every cell fails C4, with T4 or
without: the 2-6 in bin moves away from 0.164 in every cell (0.229 to 0.229-0.283), and the
light-snow bin moves away from 0.008 in all but 0.25 / 0.5. With Nov 18-20 left out, every cell is
worse than served on both boards (by up to +0.0010 and +0.0013), and the folds pick a
different cell almost every winter (advisory 0.5, 0.5, 0.5, 0, 0.25, 0.25; warning 0.5, 0, 0,
0, 0.25, 0).

**A3, the lower bounds** (archive gain as above):

| Advisory / warning bound | Advisory gain (95%) | Warning gain (95%) | Live every closing | Live winter | Live bins 0.1-2 / 2-6 / 6+ in |
|---|---|---|---|---|---|
| −0.7 / −0.4 | +0.00 (+0.00 to +0.00) | +0.00 (+0.00 to +0.00) | 0.06413 | 0.01556 | 0.104 / 0.229 / 0.237 |
| −0.7 / −0.7 | +0.03 (+0.00 to +0.07) | −0.53 (−4.63 to +2.37) | 0.06399 | 0.01540 | 0.106 / 0.235 / 0.262 |
| −0.7 / −1.0 | −0.14 (−0.45 to +0.04) | −2.86 (−12.64 to +3.95) | 0.06419 | 0.01564 | 0.108 / 0.239 / 0.278 |
| −1.0 / −0.4 | +2.77 (+0.28 to +6.19) | +0.00 (+0.00 to +0.00) | 0.06413 | 0.01557 | 0.104 / 0.229 / 0.238 |
| −1.0 / −0.7 | +2.81 (+0.33 to +6.29) | −0.53 (−4.64 to +2.50) | 0.06400 | 0.01541 | 0.105 / 0.235 / 0.263 |
| −1.0 / −1.0 | +2.55 (−0.06 to +6.26) | −2.86 (−13.05 to +3.94) | 0.06420 | 0.01565 | 0.108 / 0.239 / 0.279 |
| −1.4 / −0.4 | +4.84 (+0.11 to +11.76) | +0.00 (+0.00 to +0.00) | 0.06411 | 0.01554 | 0.099 / 0.228 / 0.238 |
| −1.4 / −0.7 | +4.80 (+0.06 to +11.18) | −0.53 (−4.44 to +2.41) | 0.06398 | 0.01538 | 0.101 / 0.234 / 0.263 |
| −1.4 / −1.0 | +4.56 (−0.31 to +11.82) | −2.86 (−13.26 to +3.66) | 0.06417 | 0.01562 | 0.103 / 0.239 / 0.279 |

At an advisory bound of −1.0 or −1.4, 90% of districts' advisory days with no snow still to
come fall under half their level (PHYS-R3-S2, the lead's ruling of Nov 1, holds them at about
half), and at −1.4, 1.5% fall to 1%. Archive advisory days held at the bound closed 30% at
−0.7, 13% at −1.0 and 8% at −1.4; the archive's 9 PM codes count a period under way whole, so
"snow already down, none to come" does not exist there, which favours a deeper bound. Live:
the board moves by at most 0.00015, and the folds pick an advisory bound of −1.4, the grid's
edge, in every winter. With the design's T4 (closer by half a point) every cell fails C4. As the
lead wrote C1 and C4, one cell meets them: −1.4 / −0.4 lowers the every-closing Brier by
0.000016 and the winter Brier by 0.000019 (AUC unchanged), passes T1 and T3, and moves its bins
toward the observed rates by 0.0054, 0.0008 and 0.0008 (0.099 / 0.228 / 0.238). It could not
ship in this build: it is report-only, it reverses PHYS-R3-S2, its pick sits at the grid's edge,
its C2 was not run as a gate, and its live effect is under a published point in two bins.

**Q1, the delay share.** On the archive (today's rule, since 2018-08) not-closed class days
were delayed often enough to put `q` at 0.359 (advisory) and 0.354 (warning), against today's
0.110. In the folds with 10 or more delays, the busiest date holds 57% to 100% of them. The
walk-forward `q` scored better than the prior on advisory days in 2022-23 (147 rows: 0.208
against 0.240) and worse on warning days in every winter it could be scored (2022-23: 0.413
against 0.115). Live, at the archive's `q`: the alert rows' delay Brier 0.2193 (served
0.2264, a constant 0.1922), but the closed-or-delayed boards get worse: 0.18839 against
0.18700, and 0.03264 against 0.03098.

**The night-before outlook** was not replayed: a pass with it needs the outlook's own model,
the NWS product log as it stood and a forecast read at each pass, more than the plan's
30-minute box.

**The served chance against our competitor on the 78 archive days** (12,568 ZIP-issues,
38,674 school-days, 41% closed; raw Brier on these days favours whichever side reads higher):

| Rows | Served, raw | Served, capture-mapped | The chain | Our competitor |
|---|---|---|---|---|
| All (AUC) | 0.1783 (0.961) | 0.0614 | 0.0980 (0.944) | 0.1015 (0.951) |
| Class days, 85% closed (AUC) | 0.3555 (0.808) | 0.1049 | 0.1833 (0.661) | 0.2026 (0.675) |
| No-alert days, 2.4% closed (AUC) | 0.0234 (0.50) | 0.0234 | 0.0234 (0.50) | 0.0132 (0.871) |
| Advisory days, 62% closed (AUC) | 0.4987 (0.579) | 0.2294 | 0.3122 (0.232) | 0.2768 (0.602) |
| Warning days, 93% closed (AUC) | 0.2871 (0.712) | 0.0664 | 0.1578 (0.556) | 0.1944 (0.574) |

The served chance ranks all closings and warning-day closings better than our competitor's, and
its raw Brier is worse (0.178 against 0.102). Most of that gap is class days, where the archive's
storm-picked lists close far more often than the served levels say; mapped to the archive's
scale, the served chance scores 0.061. Not all of it: on no-alert days, which the map leaves
alone, our competitor wins both Brier (0.0132 against 0.0234) and AUC (0.871 against 0.50), and
on advisory days its AUC is higher (0.602 against 0.579).

### Out, with the reason

- **Any term on no-alert days, and any label change.** No source meets G-W1 (300 rows, 30
  dates, 3 regions with 5 dates each). Counting every no-reason closing (rule a) would put every
  calm day at 7.3%. On the board's calm no-alert rows (no winter alert, no snow or ice
  forecast) 6.3% of school-days closed (289 of 4,556); the lists rarely say why, so the winter
  board leaves them all out, and its no-alert rows closed 0.23% (9 of 3,907 school-days, each
  with snow or ice forecast). Across the nation, about 0.02% of districts posted a closing on a
  live calm day (42 in 11 days over 18,227 districts, a count of posts, not a rate). The only
  fair rule (b) is bounded by 247 rows on 20 dates in 2 qualifying regions, so it cannot reach
  the floor whatever it finds.
- **Flood, storm and wind situations:** no record, no label rule (the owner's reason rule 3),
  no count of districts under the same alert that stayed open.
- **The day after a closing** (one storm; Missouri's since takes its own record: "The day after
  a winter closing in Missouri"), **cold** (nothing measurable to fix), **NBM as the
  input** (it would count snow before 9 PM and after school starts), **the bench's guard (b)**
  (fit on live days; on no-alert rows it puts snow days under calm days).

### The disclosure

Every form in the plan was chosen with live and archive figures in view (design-time looks at
05:32 to 06:34 UTC Dec 8, listed in the ledger), and A2 and A3 were moved to report-only after
seeing their design-time scores. The live gates confirm direction and no harm; they are not an
independent test of gain. C1's two boards share their alert rows, so "each board no worse" is
one test counted twice. No model form was chosen after a build score. The first screen run had a
harness bug (it skipped the evening files); it was voided in the ledger and rerun unchanged.

**Every candidate looked at live before the registry was fixed** (design time, approximate:
evening rows given the morning's 9 PM read, Nov 13 and Nov 18 kept as published; each against
the look's own recomputed served chance, every 0.06418, winter 0.01562, AUC 0.929 to 0.930, bins
0.104 / 0.229 / 0.235 against observed 0.008 / 0.164 / 0.547). K1 is A1; K2 the bounds −1.4 /
−1.0 (advisory / warning); K3 the warning's standing weight 0.

| Look (06:06 and 06:11 UTC) | Bins 0.1-2 / 2-6 / 6+ in | Every closing | Winter (AUC) | C1 | C4 as written | With T4 |
|---|---|---|---|---|---|---|
| K1, A1 | 0.084 / 0.201 / 0.218 | 0.06331 | 0.01458 (0.935) | yes | no (6+ in moves away) | no |
| K3 | 0.113 / 0.280 / 0.318 | 0.06342 | 0.01471 (0.934) | yes | no | no |
| K1+K3 | 0.093 / 0.250 / 0.307 | 0.06209 | 0.01313 (0.945) | yes | no (2-6 in moves away) | no |
| K2 | 0.103 / 0.239 / 0.277 | 0.06387 | 0.01525 (0.931) | yes | no | no |
| **K1+K2** | 0.083 / 0.225 / 0.297 | 0.06268 | 0.01384 (0.939) | yes | **yes** | no (2-6 in closer by 0.004) |
| A2 (0.25 / 0) | 0.113 / 0.280 / 0.319 | 0.06342 | 0.01472 (0.935) | yes | no | no |
| **A3 (−1.4 / −0.4)** | 0.099 / 0.228 / 0.236 | 0.06416 | 0.01561 (0.930) | yes | **yes** | no |
| A1+A2 | 0.093 / 0.250 / 0.307 | 0.06209 | 0.01313 (0.946) | yes | no | no |
| A1+A3 | 0.075 / 0.199 / 0.219 | 0.06328 | 0.01455 (0.935) | yes | no | no |
| A2+A3 | 0.108 / 0.279 / 0.320 | 0.06341 | 0.01470 (0.935) | yes | no | no |
| A1+A2+A3 | 0.084 / 0.248 / 0.308 | 0.06206 | 0.01309 (0.946) | yes | no | no |

Two looks met C1 and C4 as the lead wrote them. K1+K2 was set aside because its bounds reverse
PHYS-R3-S2 (the lead's ruling of Nov 1 that a 9 PM read cannot see snow already down) for both
classes, and its warning bound of −1.0 scored worst on the archive's warning grid. A3 was kept
as a report-only arm for the same ruling; its exact screen (above) also meets C1 and C4 as
written. Neither was registered, so neither could ship, and neither passes the design's T4.
These looks were not rerun exactly; their numbers are the design's approximation.

**After the scores (Dec 8, round 2, after an adversarial review):** the How page's line on what a
no-alert day counts said "for the weather"; a closing listed for a flood, a severe storm or a
hurricane does not count on such a day, so it now says "for snow, ice or cold", with a test
that holds it to `labels.weather_positive`. This section's answers 1 and 3 were corrected: they
said ours was better "by any live measure", which is false on AUC. No chance changed.

### Rulings asked of the lead (none given before the scores, so the gates applied as written)

R1, C2's baseline (the literal chain, like for like, or capture-mapped); R2, C4's reading (ZIP
bins or district bins); R3, whether G-W1 governs C5's "shows"; R4, A1's reversal of turn-on
items 8 and 10. None was ruled. The plan read R3 as yes until a ruling (D11), so 1% stays; that
is the plan's reading, not a ruling. C5 passes by construction: under today's label rule the
record holds 0 no-alert closings in 616, so it can never show one above 1%. A1 fails C4 and T3
under any of R1 or R2.

### What would let a change pass

1. **L1's read labels on alert days** (0 all season): with them the registered L3 ramp moves
   the class levels and `q` from live storms with no new term (warning 100 rows and 8 storms;
   advisory 300 rows, 8 storms and 15 market-days).
2. **An input for snow already down** (the Sierra on Nov 18-19: 22.8 in on NBM noon to noon,
   5.4 to 5.6 in on NDFD after 9 PM), with its own fair test on the archive's dates.
3. **New closing lists on no-alert snowy mornings**, labelled by rule (b), or live rows.
4. **For floods and storms:** reason rule 3, a record built like the wind record, and a count
   of the districts that stayed open. A panel line naming a non-winter alert needs a new field
   per district and the owner's OK.
5. **More live storms:** the board's alert record is 19 district-days on 6 dates in 4 states.

## The trial beside the chance without it (C: made by the competitor job, scored beside A)

C, the trial, is round 2's model on A's logit with the blend's snow and ice, learning this winter's
state levels as the days finish (docs/competitor.md, "C, the trial: beside A on the live board").
The competitor job makes it at every issue, keeps it for good, scores it against A (the chance
without the test step) and the competitor's formula on the same finished live rows, refits it and
evaluates the switch rule into `v1/competitor/trial/switch.json`. The predict pass reads that file
on every pass and serves C only where it says C and every check below holds ("The trial on the
passes"). The trial's module is `snowlight/predict/trial.py`, with `data/predict/trial.json` and
`config/trial.yaml`; in the pass only `trial_read.py` and `trial_serve.py` import it (a test holds
that closed list, and another that no module under `snowlight/predict` imports the competitor
package: the shared code, the blend window and the ZIP places, lives in `predict/blendwin.py` and
`predict/zips.py`, which the job imports back under its old names).

**Log: the truth corrected during the trial (Dec 22, 2026).** The trial's outcomes are the boards'
truth, and that truth now keeps a status showing at 09:30 that went dark later in the day ("A line
that went dark after the day was called"). It treats A, B and C alike, and the rule (its numbers and
its sha256), the model and `switch.json` did not change. The next fit reads every day again with the
corrected truth; the kept fits stay. On the live host's files of Dec 22, the job's own code, checked
through Dec 21, **A is served under both readings**, with nothing held and nothing pending:

| The switch rule, A to C | Before | After | Needed |
|---|---|---|---|
| Closing region storms | 4 | 4 | 8 |
| Closed district-days | 341 | 403 | 300 |
| Missouri closing storms | 1 | 1 | 2 |
| Measures C beats A on | 3 | 3 | 8 (one neither has is neutral) |
| Measures that block | AUC, false alarms at A's recall, precision at 50% and at 90% | the same four | none |
| Low end of the Brier gain, over storms and over days | 0.107, 0.059 | 0.148, 0.067 | above 0 |
| Brier on Missouri, A and C | 0.655, 0.450 | 0.658, 0.451 | C no worse |
| Brier over the newest 6 closing storms (4 so far), A and C | 0.600, 0.341 | 0.620, 0.347 | C no worse |
| Trial rows | 889 | 1,006 | |

A fit through Dec 17 on the corrected truth has 1,006 rows (889 before). Two states' numbers move:
Indiana -1.33 to -0.49 and Ohio -0.18 to +0.37, both partly because their closings had gone dark at
mid-morning; no other state's moves by more than 0.14.

## The trial on the passes (C: served only when its live record switches it on)

**The reader** (`predict/trial_read.py`). Each pass starts the trial's reads right after it reads
the directory (S1), on one worker thread the pass never waits past: two futures, one for
`switch.json` and `fits.json` from the live host (with the live host's token, `ETag`s kept, a 304
read as unchanged) and `config/trial.yaml`'s `serve` at this code's branch head (the job's own
token, `contents: read`; read alone, stage 3: only exactly `auto` lets C serve, any other value, a
missing key or a document that is not a mapping is `off`; a copy that is not YAML, a slip anywhere
in it, is read by its top-level `serve:` lines alone, `off` where any says other than `auto`; only a
copy that does not arrive, or is not YAML with every `serve:` line `auto` or none, keeps the run's
own value, so no later setting can blind the kill switch), and one for
the blend's 24-hour window for the open C day (the same
fields, cycles and step-back as the competitor job's own read, under `max_read_bytes`, one message
under `max_message_bytes`, `workers` at once). Every read ends by `hold_seconds` (15) from its
start. The pass waits for the blend only when the copy of `switch.json` it holds says C (S2) and
the fresh copy still does with `serve` not `off` at the branch head; otherwise every collect has a
timeout of 0, so a pass serving A is never slower for the trial (its health then says the blend
"was not ready (the pass did not wait for it)", else "not ready in N s", the wait it had). The
worker checks the budget before it places the ZIP codes, parses one `fits.json` body once (a 304
neither parses it again nor repeats a left-out fit's line), and the run closes it at its end. A
read that is not ready reuses the newest read of the same day and the same directory content at
most `hold_cycles` hours older; a read made for another directory content serves A (S1). The
reader's proof is the job's own: on the same bucket the pass's window equals the job's read to the
byte, with and without ice, stepped back or not (tests/predict/test_trial_read.py); the job keeps
its own read path as the independent check (DECISIONS2 2).

**The phase and the one-day rule.** C applies from the evening phase (30 minutes before 03:00 UTC
on the school day) and the morning phase (30 minutes before 11:00 UTC), on one day only: the open
day, the school day whose phase is open at the pass. Every other day of the file is A. Where it
applies is `trial.active_of`, the one predicate the job uses: a district's own storm-class day
(advisory, cold, lake snow, snow warning, ice storm or blizzard; never tropical), or such a day
from a state's own record (`trial.alert_base`: a `state_record` base that names the alert or the
weather, Missouri's since Dec 15), no said-open or outlook line, an eligible school on the
blend's grid, a state of the 48 or DC.

**The A it reads.** Since Dec 22, 2026 A as published is at higher levels than the ones C was
fitted on, so C reads A at those earlier levels, made beside the file by the file's own steps
("The A that C reads", in "The levels of Dec 22"), and is compared with A as published. C itself
did not change.

**One computation for the dry run and for serving.** The pass makes the file as A, then computes C
for every active district of the open day in one vector call (`trial.c_whole`, the job's own, so
the two agree to the bit: T-N1, tolerance 0), then makes again only the cells C serves, with the
trial's step last. A dry plan (`switch.json` says A, or any check fails) changes no byte of the
file: the published `latest.json`, the frozen record and the pass state are byte-identical to a
pass with no trial code at all, on the goldens and through the storm drill (tests hold all three).

**The beside record.** A file made in an issue's window (30 minutes before 03:00 or 11:00 UTC up to
the moment) whose open day is the issue's own day carries `v1/predictions/trial-pass.json` in the
same commit as `latest.json` (T-N3): the issue, the phase, what it served and why, the model, the
fit (through, made_at, sha256), the blend cycle and how far it stepped back, and for each active
district `k`, A, C, snow (hundredths of an inch) and ice (thousandths). Schema 2 (stage 3) adds the
held set: the gate's settings the pass used (`least`: `days`, `neff`, `key`), the record's rows held
at A (`held`: every row where the plan has no held set), those held inside a state that serves
(`inside`) and each of the record's states' verdict (`states`: `serves`, or why it is held; "not
judged this pass: every district kept at A" where the plan has no held set, and "no district that
can take C" for a state none of whose active districts can). A count under the gate is rounded down
and a key over the bound rounded up, so a held state's verdict never reads as passing (19.97 of 20
says 19.9, +1.0001 says +1.01). It is
public, as every file on the live host is. The competitor job reads it at the paired commit and
recomputes C from the record's own inputs (docs/competitor.md, "Parity"). Schema 3 (Dec 22, 2026)
adds `reads`, the A that C reads for every active district (`[k, a]`; a row's own `a` stays A as
published), and is written for every file the job may pair while a phase is open: one the pass
made no C of its own for holds the reads alone, with `read.ready` false.

**The serving conditions**, in order, each with its own line: the trial loaded; the kill switch is
`auto` (at the run's start and at the branch head this pass); the pass publishes; no trial step
failed this run; `switch.json` this pass (a copy held from an earlier pass only ever gives A, T-N6)
says C, for this rule, this model and this winter, checked through a school day at most
`stale_days` (3) back; the parity gate holds (the newest `parity_window` (10) compared issues, all
within the last `parity_days` (10) school days, number at least `parity_min` (4), with
`parity_faults` (0) faults: DECISIONS2 1); an in-season fit of this winter and model committed
before the file, in the new format with each state's days (`state_days`: serving waits for the
first such fit, DECISIONS2 11); the blend read in time; the serving model of the directory the
read is of (below); the held set leaving some district serving ("Where C serves" below); the C
file projected within the size budget. Any one failing serves A, and the dry run records the
first reason.

**The step.** A served cell keeps A's lines and adds one last `TrialReason` (`kind: "trial"`): its
points are the published C less A (both whole percent), its state, the state's alert days this
winter the fit learned from (`days`; 0 only where the state has none, never claimed where a key
exists), and `delay_before`, A's late-start chance where it was held: the late start under C is
A's, held under 1 - C (DECISIONS2 7). The why still adds up to the chance shown; the step is never
counted as the forecast step.

**A's chain stays A's.** `schemas.predictions.without_trial` gives the day as A: the chance less
the step's points, the late start before it, the lines but the step. Every reader of A reads
through it: the pass's kept lines after a failed read (P-B3), the frozen record's rows (A's `p`,
`pr`, `qr`, kinds and `fr`, with `pc` the published C and `tr` the step's points on rows with a
step, and the header naming the trial's state that pass), the outlook record (T-N7), the drift
note, the storm drill's counts, and the competitor job's boards (`served.ours_on`). In the pass
these reads never fail (`predict/trial_guard.py`). The fault latches the trial off for the run
with one warning, even on a pass that then fails for another reason, and a served plan whose read
of the last file fell back serves A that same pass (its C file is refused).

**No C in A's fields** (stage 3, the residual). On a served day the day as it is carries C's
chance and lines, so stage 3 never falls back to it where a step may be:

- This pass's own file is read from memory: the pass keeps A's own day of every cell that took the
  step, as it made it before the step (`trial_a`, only where the remade day carries the step). The
  frozen rows (and their `pc` and `tr`, worked out from it), the outlook record and the drift note
  of this pass's file take A from there, with no read left to fail.
- The last file (after a restart too) has no A in memory. Its readers take the day less its step
  (`trial_guard.a_day`); where that read fails, the day as it is only where it carries no step
  (`trial_guard.stepped`, read without the schema's helpers, a day that does not read counting as
  stepped), and otherwise nothing: the kept lines keep no such day, the outlook record writes no
  chance for it, the note leaves it out, and a frozen row is written `s: 0, why: "trial_unread"`
  with no A field (`frozen.ROW_KEYS`; the live lines skip it).
- The days the last file stepped (the regime's read): where that read fails, every day of the
  last file that may carry a step counts as stepped (worked out only then, itself guarded; where it
  fails too, every day counts), so no previous chance is ever made from a chance C showed. A served
  plan still serves A on any such fault.
- The frozen header names `C unread` where its own read fails on a pass that stepped a cell.

While switch.json says A no day has a step: nothing is kept, no day is stepped, and every
fallback is the day as it is, so the stage-1 bytes are published and frozen (the goldens hold it;
since Dec 14, 2026 the published files are read with `why.alert_out` cleared, since Dec 22, 2026
with `why.alert_over` too, and since Dec 24, 2026 with `why.alert_from` and `why.watch` too, the
four fields A has added since they were written, and must otherwise match byte for byte).
On every served cell the day less its step has A's chance, late start and lines (what the job
takes, `a = p - points`); its `previous` can differ across a regime change, and no reader of A
takes it.

**The previous chance.** None is made across a regime change: the fit or the phase changing, a
switch or a revert, a pass that falls back to A, the day before going back to A, a restart. One is
made across a new blend cycle within a regime.

**Where C serves** (stage 3, DECISIONS3; `trial_serve.held_of`). Even with every condition
above holding, C serves only where it has evidence and passes the serving model's own clauses on
its own districts. Every plan, served or dry, carries a **held set**: the districts that can take C
(a state from the LEAID with a climate region and an eligible school) but are kept at A. A held
district's C is still computed, recorded and compared with the job's; it carries no trial step,
and its day is A's to the byte. The order, each step only adding to the set, any doubt holding
everything:

1. **One directory.** The worker reads the serving model's own directory (the model is kept by the
   directory's stamp, so a directory republished with the same stamp and other content still makes
   the file on the model's indexes), the plan serves A unless the read is of that content, and
   the held set holds everything unless its arrays are the model's length.
2. **A's own check passes.** Where A's own plausibility check fails (A then serves its class
   levels), or A does not serve its adjusted means this pass (the adjustment off, or the reasons'
   terms on), C is not judged: everything is held.
3. **The evidence.** A state is live only with `min_state_days` (3) alert days this winter in the
   fit (`state_days`) and an effective count of `min_state_neff` (20) labeled district-days
   (`state_neff`, (sum w)^2 / sum w^2 over the state's labeled district-days, w each one's fit
   weight: three days of one large district count about 3, twenty one-school districts on one day
   about 20). A fit with no effective count (every fit before stage 3) holds every state.
4. **The key bound.** A live state whose key is above `max_state_key` (+1.0) is held whole. The
   bound never changes C, so the record's C is still the job's.
5. **Unknown exposure.** A district of a live state with any class's days unknown is held.
6. **Each state on its own C.** The three clauses (advisory mean, its 99th percentile, advisory and
   warning mean), the serving model's own `_adjust_check`, unchanged, on C over the state's own
   districts that can take C (known days), before any district hold: a clause fails only where C
   breaks its bar (1, 3, 2) and comes to more than A's means there. (Since Dec 22, 2026 C's means
   are made from the A it reads, and A's are A's as published: C, unchanged, is judged against a
   higher A.) A state that fails is held
   whole. This reading is monotone in the key: raising a state's key never turns a held district
   of it into a served one (a test holds it from -4 to +4 in five state shapes; on the real serve
   model's arrays every one of the 49 states is monotone). The national backstop (8) is not
   monotone by construction: raising one state's key can take its top districts over
   `district_max`, out of the served mix, and let the backstop pass; on the real arrays the whole
   held set was monotone in each state's key (steps of 0.05).
7. **`district_max` per district** inside a state that passes: a district C would take over 6 days
   off a winter, and over A's own, is held (as A's own cap holds an adjusted day).
8. **The national backstop.** The clauses on the mix actually served (C where it serves, A
   elsewhere): a failure holds everything.

No district left serving makes a served plan dry with the first reason: "no in-season fit", "no
state has 3 alert days and an effective count of 20 this winter", "no state with the evidence
passes (KY: advisory_mean 1.19 > 1 and > A 0.35; ...)", or the backstop's ("C fails plausibility on
the states that would serve, together (...)", the same words on a dry plan). The held set is computed
once per fit, model, the serving model's directory content, the gate's settings, the bars and
whether A adjusts, and holds A's check by reference (a hit needs the same object, so a new
serving model at a reused id is never a hit); the morning phase and the pass's snow values are
not in it (it reads neither). It runs inside the guard: one that raises holds every row and
latches the trial; a served plan turns dry with "the held set failed", and a plan already dry keeps
its own why. Each state's C is the centred
approximation of its winter mean (C at each class's adjusted mean, snow and ice at the model's
centring, warning on the warning class, morning 0.5, the state's key and the fit's globals),
accepted (DECISIONS2 8, DECISIONS3 9): at strongly negative keys an integrated check would hold a
few warning-heavy western districts the centred check serves; to revisit if a live fit puts a
western state under -1.

**Measured on the real serve model** (the arrays the plausibility side check saved, 18,227
districts, 13,828 that can take C, all with known days; A's own check: advisory mean 0.310, p99
0.880, advisory and warning mean 0.972, most 5.58, passing), with the built held set on the
critiques' scenarios (a read-only measurement, Dec 12):

| scenario | served | states that serve | national mix (adv mean / p99 / adv+warn / most) |
|---|---|---|---|
| today's live fit (through Dec 11, NC +0.047, TN +0.218, no `state_days`) | 0 | none: no state has 3 alert days and an effective count of 20 | A's |
| the same with its days written (NC 1, TN 1) | 0 | none | A's |
| mid-winter: MO -0.5, KY +0.3, RI -2.5, 3 days and an effective count of 25 each | 569 | MO 527, RI 42 (KY held) | 0.320 / 0.907 / 0.989 / 5.58 |
| the same with an effective count of 19 | 0 | none | A's |
| mid-winter and the 2025-26 pre-season keys TX -0.32, MA +0.58, OH +0.66 | 1,588 | MO, RI, TX 1,019 (KY, MA, OH held) | 0.325 / 0.907 / 1.005 / 5.58 |
| every state live, key -1.0 | 10,041 | 36 | 0.359 / 1.042 / 1.113 / 5.82 |
| every state live, key -0.5 | 8,242 | 27 | 0.410 / 1.120 / 1.184 / 6.00 |
| every state live, key 0 | 3,482 | 16 | 0.357 / 1.124 / 1.080 / 5.58 |
| every state live, key +0.5 | 3,027 | 13 | 0.365 / 1.199 / 1.090 / 5.58 |
| every state live, key +1.0 (the bound) | 2,372 | 10: AL AR AZ FL GA LA MS SC TN TX | 0.356 / 1.135 / 1.069 / 5.90 |
| every state live, key +2 or +4 | 0 | none (the key bound) | A's |
| every state live, key +4, the bound raised to 4 | 710 | 6: AL FL GA LA MS SC | 0.325 / 0.961 / 1.007 / 5.58 |

In the mid-winter scenario, on each state's own districts that can take C (C against A):

| state | can take C | adv mean | adv p99 | adv+warn mean | advisory-day chance | verdict |
|---|---|---|---|---|---|---|
| MO | 527 of 566 | 0.753 against 0.386 | 0.927 against 0.462 | 1.554 against 0.914 | 19.8% against 10.1% | serves |
| RI | 42 of 64 | 0.108 against 0.276 | 0.145 against 0.360 | 0.744 against 1.408 | 3.0% against 7.6% | serves (C under A) |
| KY | 175 of 175 | 1.188 against 0.348 | 1.729 against 0.446 | 2.406 against 0.999 | 35.6% against 10.4% | held: advisory mean, advisory and warning mean |

The clauses bound closures a winter, not a day's level: a state with few alert days a year cannot
reach their bars. At the key bound the ten states that serve show an advisory-day C of 54% to 58%
against A's 13% to 20% (a warning day 91% against 44% to 48%); with the bound raised to 4, six of
them (AL FL GA LA MS SC) would serve at about 96% against 15% (the truth critique's measure). The
bound and the effective count are the guards there, with the national rule and the revert. At key
0 Ohio no longer serves (its advisory mean on its own C, over the 668 of its 1,007 districts that
can take C, is 1.135 at key 0 and 1.73 at the pre-season +0.66; judged with the districts that
cannot take C at A it would read 0.894 at key 0). In the 2025-26 pre-season keys MO is +1.02:
over the bound.

The beside record holds the held set (schema 2 on, above), the trial line names each state's
verdict, and the pass's health counts the held rows and names the states that serve.

**The size rule.** Before the build, the last published file's sizes plus `row_bytes` (64) raw and
`row_gzip_bytes` (16) gzip for each cell C would serve must leave `trial_margin_raw` (100,000) and
`trial_margin_gzip` (10,000) under the budgets. C is tried only at A's first step of the size
ladder; a C file over the budget there serves A at that step.

**The dry build.** Once a phase a day, after a pass that published and after its frozen record
(S3; a dark pass leaves it due), the pass builds the C file in memory as it would serve it on
every district that can take C, the held set aside (the size's worst case: while every state is
held it would otherwise build no step), checks it against the budgets and logs it
(`predict: trial (dry build, every district that can take C): ... lines, ... bytes (gzip ...),
within budget, ... s`), with its own `noted` and `fits` (S-N2). On the drill's size night it took 22 to 30 s of CPU after publishing,
on 3 of 9 passes; the plan's C itself added at most 1.3 s of CPU to a pass, within the passes' own
noise (tests/predict/test_trial_dry_perf.py holds the vector call under 0.5 s for 13,500
districts, and the held set's first computation, every state live on 18,227 districts, under a
second; measured 0.15 s, once per fit).

**Every fallback.** Each trial step (the start, the plan, the conditions, the held set, a
district's hold in the build, the projection, the record and its held rows, the dry build, the
regime, the C cells, the line and the health's counts) runs inside a guard: a
step that raises logs one warning, latches the trial off for the rest of the run, and the pass
publishes A with its frozen record (S3; one fault-injection test per step, and one per reader
of A above, each publishing and freezing the stage-1 code's bytes; the table also faults the
held set's parts and the step read inside the served build). A dry C that raises inside the
file's making changes nothing; a served one that raises makes that pass A. The line and the
health's counts are said about a file already made: one that raises on a served pass leaves that
pass's C file (as stage 2's line did) and latches the trial, so later passes serve A. The run's
`state.json` carries `trial_health` (when, why, the read's readiness) and, since Dec 22, 2026,
`trial_reads` (the A that C reads on the days the forecast moved, for a pass whose read fails). Each
pass logs one line: `predict: trial (dry|served): <day> <phase>: C on N active districts, M would
move, H held at A (MO serves, or MO would serve on a dry line; KY held: advisory_mean ...; ...); fit
..., cycle ... (stepped s), read ... s, ready at +... s, built at +... s; would serve A (<why>)`.

**The storm drill** runs its story with the trial dry (every upload byte-identical to a story with
no trial) and once more with a synthetic `switch.json` saying C and every check holding (C served,
no pass dark): `drill trial: switch.json says C: ... passes, 0 dark, ... uploads served C ...`.
Stage 3 adds the split story (`drill trial (split): ...`): C served in Missouri (key -2, 3 alert
days), Washington held by its evidence (2 alert days of 3), Massachusetts by its own clauses (+0.5),
New York by the key bound (+1.5), the other story states with no alert day, and one Missouri
district of unknown exposure held inside a state that serves; every district it does not step
publishes the dry story's days, byte for byte. No key under the bound takes a district of the
drill's world over `district_max` while its state passes its own clauses (each story state has at
most six districts that can take C, so its 99th percentile is about its most), so that hold is
held by the unit tests (`tests/predict/test_trial_held.py`).
