# Our competitor's formula, beside our chances

The owner asked for our competitor's snow-day formula to run beside ours at every ZIP code and be
scored the same way, with the result in the admin view (Dec 7, 2026; the Sep 27 rule that kept
the formula to a private yardstick is lifted). Nothing here moves a chance we publish: the
comparison reads our published file and the closings, and writes only its own files. It is
called "our competitor" or "Competitor" everywhere; its site is never named and never queried.

- `pipeline/snowlight/competitor/`: the formula, the mapping, the blend reader, the scoring.
- `.github/workflows/competitor.yml`: the live pairs and the scoreboard.
- `web/src/admin/Competitor.svelte`: the admin view's Competitor tab.

## The formula

`snowlight/competitor/formula.py`, exactly as reconstructed from the competitor's manual
calculator (its accuracy is claimed to about 1e-9 on the manual version):

    x = c/100
    2.297367926091
    + st*((10/3)*x*(f-s) + (f/6)*ln(1+c/5)/ln(21))
    - |0.004317757055*exp(0.730337772443*s) - 2/215|
    - 0.1089*max(0, 2.5-s)^2
    + (f if f < -2 else 0)
    + 0.5*|day-3|
    - (5/6)*snow_days
    - 5*school
    + TEMP_TABLE[t]

`s` and `f` are the storm's first hour and the hour after its last, from midnight of the school
day (8 PM the evening before is -4); `st` the storm type (none 0, flurries 0.7, showers 1.2, mix
1.5, snow 2, freezing rain 2.4, heavy 3); `c` the chance of precipitation; `t` the 7 AM
temperature (F); `day` Monday 1 to Friday 5; `school` public 0, urban 0.4, rural -0.4, private
-0.4, boarding 1. It has no term for where the school is.

**The temperature table** is exact at whole degrees from -10 to 45 and at its anchors (-40, -30,
-20, -15; 50, 60, 70, 80). The calculator takes whole degrees, so a forecast temperature is
rounded to the nearest whole degree first (halves away from zero); a whole degree between two
anchors outside -10 to 45 takes the straight line between them; below -40 it is -40's value and
above 80 it is 80's. A fraction of a degree is never interpolated inside -10 to 45: the table
zigzags with a period of about four degrees (28 F is +1.62, 29 F +2.41, 30 F +1.11).
`tests/competitor/test_formula.py` pins hand-worked values to 1e-9.

**What it shows**: "Limited" under 0, else the value rounded and capped at 99. For scoring its
chance of no school is `min(max(v, 0), 99) / 100`, and its bands are scored on the number shown:
87 and up no school, 75 to 86 possible no school, 55 to 74 a delay, under 55 little or none.

## The automatic mapping (a guess, written down before any score)

`snowlight/competitor/mapping.py`. The competitor's automatic calculator reads the Weather
Service's grid; how it fills the manual inputs is not published, so this is our guess, the same
everywhere and on every day:

- **The window** is noon the day before to noon on the school day, local time, hour by hour.
- **A storm hour** has a chance of precipitation of 20% or more and wintry weather: 30% or more
  of the precipitation forecast as snow, freezing rain or sleet, or any snow or ice forecast in
  the hour.
- `s` the first storm hour, `f` the last + 1, `c` the highest chance over the storm hours.
- `st` from the window's snow: 6 in or more heavy (3), 2 or more snow (2), 0.5 or more showers
  (1.2), else flurries (0.7); 0.05 in of ice or more makes it at least freezing rain (2.4); a
  storm hour with 30% or more of its precipitation liquid makes a lighter storm a mix (1.5).
- No storm hour: `st` 0, `c` 0, `s` = `f` = 0 (the formula's calm-day base: its day and
  temperature terms, 0 to about 6).
- `t` the forecast temperature at 7 AM on the day. The school type is public (0) everywhere: only
  public schools are scored, so each ZIP code takes one value, the public one. Snow days used 0
  (the calculator asks its user).

## The forecast at every ZIP code

**The ZIP codes**: the Census Bureau's 2024 Gazetteer, the internal point of each of the 33,791
ZCTAs (`pipeline/data/competitor/zcta.csv.gz`, public domain). 33,300 are on the blend's CONUS
grid; the other 491 (Alaska, Hawaii, Puerto Rico and the islands) get no value. A school's ZIP
code is the ZCTA whose point is nearest it; each ZIP code takes the time zone and state of the
school nearest its point.

**The forecast**: NOAA's National Blend of Models on AWS (`noaa-nbm-grib2-pds`: public, no key,
no cost, every hourly cycle since May 18, 2020), the CONUS core files read by range
(`snowlight/competitor/blend.py`): per hour the 1-hour chance of 0.01 in or more, the chances
that it is snow, freezing rain or sleet, the 1-hour snow and ice (cycles before 2023 carry no
1-hour ice: the hour's precipitation times its freezing-rain chance stands in), and the
temperature at each 7 AM. Snow is in metres, ice and precipitation in kg/m² (mm). One issue is
about 190 requests and 115 MB of range reads, about 6 s, for all 33,300 ZIP codes at once.

**Which cycle**: an issue at moment `T` reads the newest cycle at least 2 hours older than `T`
for every hour after it, and the window's hours before it from the cycles 12 and 24 hours older
(a grid keeps the hours already gone from its earlier forecasts).

**The issues**: the evening before (03:00 UTC on the day: 10 PM Eastern, 7 PM Pacific; the
01Z cycle) and the morning of (11:00 UTC: 6 AM Eastern, 3 AM Pacific; the 09Z cycle), the same
moments our side is read at.

## Our side, and the truth

**Live**: the chance our published `predictions/latest.json` gave each district at the issue's
moment, from the live host's own commit history of that file (the last commit at or before it;
every file since Oct 27, 2026 is kept there). Whether its day counted an alert class
(`why.base.kind` is `class`) splits alert from no-alert days.

**Live truth**: the live host's day timelines (`live/days/<day>.json`) of the days that are over.
A district had no school when at least half its eligible schools were shown closed or remote for
winter weather (a winter storm, ice, extreme cold, or no reason named), was delayed when at least
half were delayed, and was open when at most a tenth showed any status and a list is known to
carry it: shown on two or more days that are over, from the first of them (the archive's audience
rule; the private record of which lists were read each morning never leaves the live job). The
audience is read from the days that are over only, so a day still in progress never changes an
earlier day's rows. Closings named for flooding, storms, a power outage or fog count neither way.

**Two live boards.** The lists name no reason for almost every status (Oct 27 to Dec 4, only a
handful name one: a power outage), so a closing after a flood or a squall line reads like a snow
day. The live board counts every closing; the winter-weather board (`score.winter_only`) keeps a
closing or delay only where either side could see winter weather that day: a winter alert class on
our side, or a storm hour bringing 0.1 in of snow or 0.01 in of ice in the blend's forecast at the
ZIP code. Elsewhere such a closing is unknown.

**Directory editions.** Every file read by index is read only in the directory edition it was
written in: our published file (its `directory` stamp), a pair (the stamp of the directory it was
made with, and its content digest when known) and a day timeline (its stamp and `content_sha256`)
must match the directory in use (`Directory.edition_of`: date, school and district counts, and the
content digest where both sides know one). A pair or timeline of another edition is left out and
logged; a day whose timeline is of another edition is not over (never read as a day nothing was
shown). A run whose current file is of another edition (a few minutes after a directory deploy)
does nothing; an issue whose file then was of another edition is recorded as skipped. So that a
directory deploy does not empty the live board, every issue's scored rows are kept as they were
last scored, with the edition they were scored in (`v1/competitor/rows/<YYYY-MM>.json`, see
below): an issue that no longer reads by index is scored from its kept rows (`cli.kept_rows`).

**The archive backtest** (`snowlight competitor backtest`, internal): the labeled days of the
archive from 2020-21 on (the blend's archive starts May 2020), our walk-forward chance against the
formula on the archived blend at both issues. The archive's lists were picked from storm mornings,
so its closing share is far above a normal winter's. Only aggregate scores are committed
(`pipeline/data/competitor/backtest.json`): no ZIP-day row and no count of the days any ZIP code
closed.

**The archive does not score the chance we serve.** Its "ours" is the walk-forward chain alone:
it lacks the served forecast adjustment and the snow amount term (`docs/predict.md`, "The
forecast adjustment" and "The snow amount term"), so it says how the chain's chance compares, not
how the served chance does. The live boards are the only measure of the chance we serve; the
admin view's past winters' rule line says the same.

- **Ours** is `predict backtest`'s walk-forward chance: each test season fit on the seasons before
  it only, on the labels' whole-archive rule. It is the chain's chance per district and weather
  situation (alert class and day after): no snow amount and no forecast, unlike the chances served
  since Oct 27, which add the class levels, the forecast adjustment and, from Nov 4, the snow
  amount term (only the live boards score those). Its weather class is taken at 21:00 the
  evening before, local, which is 1 to 2 hours after the evening issue in Mountain and Pacific
  time, a small edge to ours; the labels' settings and the model's were tuned on the whole
  archive, a mild in-sample edge to ours too.
- **The truth is the live winter-weather rule** (`--truth-labels`). The labels' own rule counts a
  status that names no reason only on a day with an alert class, so every no-alert row it labels
  is open and a no-alert closing is unknown. `snowlight competitor truth-labels -- <predict labels
  options>` runs `predict labels` with the live truth's rule instead (`backtest.live_positive`: a
  closing, remote day or delay naming a winter reason or none counts on any day; one named for a
  flood, a storm or a hurricane does not). On the Nov 29 archive it changed only no-alert rows:
  200 unknown district-days became known (141 no school, 59 delayed), 128 of them since the blend's
  archive began (89 and 39, on 11 days). Of the 326 no-alert district-days since May 2020 with half
  or more of their schools shown, the rest stay unknown: their statuses were mixed (neither half
  closed nor half delayed) or named another cause. Then, as on the live winter board, a closing or
  delay counts only where either side saw winter weather (`score.winter_only`; a tropical alert
  class is not winter weather). A row our rule left unknown has no chance in the walk-forward
  frame; it takes its fold's chance for its district and situation (`backtest.fold_chances`).
- **Folds.** Each scored season is listed with what its fit was trained on (`folds`: labeled
  district-days and closings of the seasons before it). A fold of fewer than 1,000 labeled
  district-days is flagged thin: 2020-21 (507; its last training season, 2019-20, has no labeled
  closing), 2021-22 (757) and 2022-23 (923). The served model is fit on every season.

## Scoring

`snowlight/competitor/score.py`. A row is one district's eligible schools in one ZIP code on one
day at one issue. Three units score the same rows: school-days (each row weighted by its
schools), ZIP-days (one row per ZIP code: closed when at least half its labeled schools' districts
closed, our chance the school-weighted mean) and district-days (the competitor's chance the
school-weighted mean over the district's ZIP codes). A school's ZIP code is the ZCTA whose
internal point is nearest it, not the ZCTA polygon that holds it. Each unit gets the Brier score,
the log loss (chances held to 1% to 99%), reliability in tenths (each tenth's weight, mean chance
and share closed), the share of closings caught at 50%, the share of 50% calls that closed, the
AUC and the counts; the Brier gap's 95% range resamples whole days. The breakdowns split by school
year, issue, region, state, month, winter alert or not, and storm hours forecast or not; per ZIP
code the side with the lower Brier score over its days; and the worst misses and the competitor's
largest wins.

**Who is ahead.** The side with the lower Brier score, or even when the gap is 0.0001 or less
(our published floor of 1% against the competitor's 0 on a row that stayed open is 0.0001). Rows
where nothing closed name no winner ("No closings"): they cannot say which side calls a closing
better, and there our floor alone would hand the competitor the lower score. The admin view's
headline names a side only when the gap's 95% range over days leaves out 0; when it holds 0 the
headline reads "Not clear" and says which side's score is lower. The day-by-day table marks the
lower score of a day only when something closed that day and the gap is more than 0.0001.

### Calibration

`snowlight/competitor/calibration.py`, `snowlight competitor calibrate --frame <parquet>
[--models A=ours,B=theirs,C=<column>] --out <json> [--html <file>] [--reps 1000] [--seed N]
[--winter-only]`. It reads a scored frame (`competitor backtest --frame` or `competitor score
--frame`; `--winter-only` keeps the rows the archive board scores under the live rule) and scores
every named model, each a column of chances on the frame: A is ours, B the competitor's, and a
further model is one more column. The units are the board's own (district-day, school-day,
school-day on any disruption, ZIP-day) with the board's rows and weights; a further model's chance
on a district-day or ZIP-day is its value where all the group's rows share it, else the
school-weighted mean, and on the any-disruption unit its `<column>_any` column where there is one
(ours: `ours_any`; the competitor's one number otherwise). Within a unit every model is scored on
the same rows: a row any model has no chance for is left out for all, and the report counts it.

Per unit and model: a calibration table in bins of 5%, finer at the top (90-95%, 95-97%,
97-98%, 98-99%, 99-99.5%, 99.5-100%), each bin's rows, weight, weighted mean chance, share that
closed and their gap; the expected calibration error (the weight-share-weighted mean gap) and the
maximum (the largest gap over non-empty bins, and over bins of weight 30 or more); the
calibration slope and intercept (a weighted logistic fit of the outcome on the logit of the
chance, held to 1e-6 to 1 - 1e-6) and calibration-in-the-large (the intercept with the slope held
at 1); the calls at or above 50%, 60%, 70%, 80%, 85%, 90%, 95%, 97%, 98%, 99% and 99.5%
(precision, recall, false alarms, rows and weight); and, for 95%, 99% and 99.5% precision, the
lowest threshold whose calls closed at that rate (searched over every chance of 50% or more), and
the lowest from which every higher threshold's calls also did. The 95% intervals resample whole
dates (1000 times by default): the frame holds no storm id, and one date's closings are mostly one
storm's. Every model is scored on the same resampled rows, so the report also gives the
differences from the first model (ECE and slope). A threshold interval's upper end is empty when
more than 2.5% of resamples never reach the target, and its lower end too when more than 97.5%
never do. Each interval's `nan_draws` counts the resamples with nothing to measure (no closing, no
calls) or a fit that failed, which the interval leaves out. Our published chances and the
competitor's both stop at 99%, so for A and B the 99.5-100% bin and the 99.5% threshold hold no
rows. `--html` writes the reliability diagrams (the whole range and 90% up, per unit, with a table
view).

## Live, from now on

`.github/workflows/competitor.yml` runs after each predict run and on its own schedule (4:41,
12:41 and 20:41 UTC; GitHub's schedule here can be hours late, and it does not matter: every issue
is taken as it stood at its own moment). A predict run started by another workflow's own token
starts no run here (GitHub does not chain those); the schedule covers it. Each run:

1. `snowlight competitor run --backfill-from 2026-10-27 --host github`: every weekday issue up to
   now without a pair yet (24 at most a run), each the formula at every ZIP code beside our
   chances then, written in one commit to the live host:
   `v1/competitor/days/<day>-<issue>.json` (the formula's value in tenths per ZIP code, its storm
   inputs where it had a storm hour, the 7 AM temperature, our chance per district in whole
   percent, about 350 KB) and `v1/competitor/index.json`. An issue our file can never pair (it
   did not hold the day, or was of another directory edition) is recorded in the index's
   `skipped` list and not asked for again; one the blend or the network failed is asked for
   again next run. A blend file the bucket answers it does not hold (every cycle tried) or a
   predictions file whose body did not read is asked for again until the issue is two days old
   (`cli.GIVE_UP_AFTER`), then recorded as skipped with why; a network failure is always asked
   for again. Nothing new, nothing written.
2. `snowlight competitor score --host github`: every pair whose day is over, scored, with the
   committed backtest, into `v1/competitor/scoreboard.json`, and each issue's scored rows into
   its month's `v1/competitor/rows/<YYYY-MM>.json` (a few KB a day: the rows only, with the
   directory edition they were scored in). An issue whose pair or timeline no longer reads by
   index (a later directory edition) is scored from those kept rows; a month file that does not
   read is neither used nor written. The index and the month files are read through the
   publisher, as both steps write them, never through the public site, whose copy can lag a
   deploy by minutes: a month file read stale would lose the rows the run before kept. Each
   file is written only when it says something the published one does not (the scoreboard's
   time aside), all in one commit, so a run with nothing new makes no commit and no deploy.

**Rounding.** A pair keeps the formula's value in tenths, so the number shown, and with it the
band, can differ from the unrounded value's at a band's edge (by at most 0.05: a stored 86.5
shows 87, an unrounded 86.46 would show 86). Our chances are kept in whole percent, as
published.

**Size.** Two pairs a school day, about 350 KB each: about 125 MB a school year on the live
host, whose site limit is 1 GB. The kept rows hold everything the board scores, so the pairs of
a finished school year can be pruned once the publisher can delete a file (it writes text files
only and deletes none today); until then the pairs stay, and the next school year's start is the
time to prune.

It needs `SNOWLIGHT_LIVE_TOKEN` in the `live` environment (the predict job's) and publishes
nothing without it. It costs nothing: a public repository's runners, public buckets, public
files. Run by hand (no token, nothing published):
`snowlight competitor run --day 2026-12-08 --issue morning --host dir --host-dir <folder>`. With
`--issued-at` (a day still ahead, taken early) the pair is a preview: it is written to `--out`
only, never to the host, so the issue itself is still made at its moment.

## The admin view

The Competitor tab reads `v1/competitor/scoreboard.json` beside the chances on the live root (the
admin code loads only for the admin, outside the page's first script): who is ahead and by how
much (the Brier scores, their gap and its 95% range, the days and schools), each side's scores per
unit, the breakdowns, calibration, the competitor's bands, how many ZIP codes each side wins and
where the competitor gains most, the day-by-day table, and the worst misses. "Since launch" is the
live board, "Since launch, winter weather" the winter-weather board, "Past winters" the archive's
(with its rule in a line under the buttons, which also says that our side there is the
walk-forward chain without the served forecast terms; split by winter, each past winter shows
what its fit was trained on, and a thin fit is flagged). "School-days, a closing or a delay"
scores our chance of either against the competitor's one number, whose bands mix delays and
closings. The calibration table is of the unit picked.
