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
- `t` the forecast temperature at 7 AM on the day. Public for a district, private for a private
  school; snow days used 0 (the calculator asks its user).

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

**Live truth**: the live host's day timelines (`live/days/<day>.json`), final days only. A
district had no school when at least half its eligible schools were shown closed or remote for
winter weather (a winter storm, ice, extreme cold, or no reason named), was delayed when at least
half were delayed, and was open when at most a tenth showed any status and a list is known to
carry it: shown on two or more live days, from the first of them (the archive's audience rule;
the private record of which lists were read each morning never leaves the live job). Closings named
for flooding, storms, a power outage or fog count neither way.

**Two live boards.** The lists name no reason for almost every status (Oct 27 to Dec 4, only a
handful name one: a power outage), so a closing after a flood or a squall line reads like a snow
day. The live board counts every closing; the winter-weather board (`score.winter_only`) keeps a
closing or delay only where either side could see winter weather that day: a winter alert class on
our side, or a storm hour bringing 0.1 in of snow or 0.01 in of ice in the blend's forecast at the
ZIP code. Elsewhere such a closing is unknown, as the archive's labels make a closing that names no
reason on a day with no winter alert.

**The archive backtest** (`snowlight competitor backtest`, internal): the labeled days of the
archive from 2020-21 on (the blend's archive starts May 2020), our walk-forward chance (each test
season fit on the seasons before it, the labels' whole-archive rule: `predict backtest`'s pooled
chance per weather situation, before the class levels and the forecast adjustment that serve
since Oct 27) against the formula on the archived blend at both issues. The archive's lists were
picked from storm mornings, so its closing share is far above a normal winter's. Only aggregate
scores are committed (`pipeline/data/competitor/backtest.json`): no ZIP-day row and no count of
the days any ZIP code closed.

## Scoring

`snowlight/competitor/score.py`. A row is one district's eligible schools in one ZIP code on one
day at one issue. Three units score the same rows: school-days (each row weighted by its
schools), ZIP-days (one row per ZIP code: closed when at least half its labeled schools' districts
closed, our chance the school-weighted mean) and district-days (the competitor's chance the
school-weighted mean over the district's ZIP codes). Each unit gets the Brier score, the log loss
(chances held to 1% to 99%), reliability in tenths, the share of closings caught at 50%, the share
of 50% calls that closed, the AUC and the counts; the Brier gap's 95% range resamples whole days.
The breakdowns split by issue, region, state, month, winter alert or not, and storm hours forecast
or not; per ZIP code the side with the lower Brier score over its days; and the worst misses and
the competitor's largest wins.

## Live, from now on

`.github/workflows/competitor.yml` runs after each predict run and on its own schedule (4:41,
12:41 and 20:41 UTC; GitHub's schedule here can be hours late, and it does not matter: every issue
is taken as it stood at its own moment). Each run:

1. `snowlight competitor run --backfill-from 2026-10-27 --host github`: every weekday issue up to
   now without a pair yet (24 at most a run), each the formula at every ZIP code beside our
   chances then, written in one commit to the live host:
   `v1/competitor/days/<day>-<issue>.json` (the formula's value in tenths per ZIP code, its storm
   inputs where it had a storm hour, the 7 AM temperature, our chance per district in whole
   percent, about 330 KB) and `v1/competitor/index.json`.
2. `snowlight competitor score --host github`: every pair whose day is over, scored, with the
   committed backtest, into `v1/competitor/scoreboard.json`.

It needs `SNOWLIGHT_LIVE_TOKEN` in the `live` environment (the predict job's) and publishes
nothing without it. It costs nothing: a public repository's runners, public buckets, public
files. Run by hand (no token, nothing published):
`snowlight competitor run --day 2026-12-08 --issue morning --host dir --host-dir <folder>`.

## The admin view

The Competitor tab reads `v1/competitor/scoreboard.json` beside the chances on the live root (the
admin code loads only for the admin, outside the page's first script): who is ahead and by how
much (the Brier scores, their gap and its 95% range, the days and schools), each side's scores per
unit, the breakdowns, calibration, the competitor's bands, how many ZIP codes each side wins and
where the competitor gains most, the day-by-day table, and the worst misses. "Since launch" is the
live board, "Since launch, winter weather" the winter-weather board, "Past winters" the archive's.
"School-days, a closing or a delay" scores our chance of either against the competitor's one
number, whose bands mix delays and closings.
