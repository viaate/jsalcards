# Our competitor's formula, beside our chances

The owner asked for our competitor's snow-day formula to run beside ours at every ZIP code and be
scored the same way, with the result in the admin view (Dec 7, 2026; the Sep 27 rule that kept
the formula to a private yardstick is lifted). Nothing here moves a chance we publish by itself:
the comparison reads our published file and the closings, and writes only its own files. Two of
them can move one: the trial's switch state (`v1/competitor/trial/switch.json`, "C, the trial"
below) and its fits (`v1/competitor/trial/fits.json`, which set C's value). The predict pass reads
both on every pass and serves C, by the newest fit, only where the switch state says C and every
check on the pass holds, among them the parity this job writes (docs/predict.md, "The trial on the
passes"). It is called "our competitor" or "Competitor" everywhere; its site is never named and
never queried.

- `pipeline/snowlight/competitor/`: the formula, the mapping, the blend reader, the scoring, and
  the trial's files, scoring and switch (`trial_issue.py`, `trial_score.py`, `trial_switch.py`,
  `trial_board.py`; its model is `pipeline/snowlight/predict/trial.py`).
- `.github/workflows/competitor.yml`: the live pairs and the scoreboard.
- `web/src/admin/Competitor.svelte`: the admin view's Competitor tab; `Leaderboard.svelte` its
  Who's winning tab and `LeadTime.svelte` its How early tab.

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
(`why.base.kind` is `class`) splits alert from no-alert days. So does a start of its own that names a
snow alert or stands for a cold warning (`competitor/served.py`); a very cold morning with neither
(`cold_morning`; docs/predict.md, "A very cold morning with no warning") is a no-alert day, a cold
weather advisory out or not.

**Live truth**: the live host's day timelines (`live/days/<day>.json`) of the days that are over.
A district had no school when at least half its eligible schools were shown closed or remote for
winter weather (a winter storm, ice, extreme cold, or no reason named), was delayed when at least
half were delayed, and was open when at most a tenth showed any status and three more things hold:

- **A list is known to carry it**: shown on two or more days that are over, from the first of them
  (the archive's audience rule). The audience is read from the days that are over only, so a day
  still in progress never changes an earlier day's rows.
- **None of its eligible schools had its status taken back that day** ("Taken back is unknown",
  below).
- **From Jan 4, 2027: a list that carries it was read whole that morning** ("Open needs a read",
  below).

Anything else is unknown, and an unknown district has no row. Closings named for flooding, storms, a
power outage or fog count neither way.

What a school did is its last status of the day. One that went dark before the day ended keeps the
last status it showed if a status was showing at 09:30 local, and was taken back otherwise: the
labels' own rule, from the one place both read it (`predict/day_status.py`; docs/predict.md, "A line
that went dark after the day was called"). A status taken back does not count as shown, for the
outcome or for who is carried.

**The change of Dec 22, 2026.** Before it, every school dark at the day's last change was left out.
That is two changes on the boards, shown apart because they pull opposite ways. On the live host's
files of Dec 22 (82 pairs, the 28 finished days with a status from Nov 11 to Dec 21, district-days,
the job's own code; A is ours, B the competitor's):

| Winter board | Rows | Closed | Brier, A | Brier, B |
|---|---|---|---|---|
| Before | 2,603 | 822 | 0.244 | 0.136 |
| The recovered closings alone, the carried list as it was | 2,823 | 1,050 | 0.288 | 0.150 |
| With the wider list of carried districts too, as it runs | 3,645 | 1,050 | 0.223 | 0.117 |

| Every closing | Rows | Closed | Brier, A | Brier, B |
|---|---|---|---|---|
| Before | 2,896 | 890 | 0.242 | 0.145 |
| The recovered closings alone, the carried list as it was | 3,192 | 1,186 | 0.296 | 0.174 |
| With the wider list of carried districts too, as it runs | 4,014 | 1,186 | 0.236 | 0.139 |

The recovered closings make both look worse: they are days that closed on a low chance. The wider
list adds 822 rows, all of them open days of districts that count as carried because a day their
lines went dark now counts as shown (149 districts from 92), and that makes both look better.
**Neither chance changed, and a lower number here does not mean a better one.** B has the lower
Brier in every row. A and B are scored on the same rows, as before. About 70 of the recovered
closings had no alert and named no reason, and count as winter closings here, as any closing with
no reason does; a few of them are one day's water outage. Rows kept from a day no longer on the live
host's index stay as they were scored.

**Taken back is unknown (Dec 23, 2026).** A district with an eligible school whose status was taken
back that day (dark at the day's end, with none showing at 09:30) is never read as open: a line was
there and went, so nobody can say what the school did. The labels already read it so
(docs/predict.md). A closing or a delay that at least half its schools still show stands. On the
live host's files of Dec 23 (the job's own code, district-days at both issues) it moves 8
district-days from open to unknown, 2 of the trial's rows among their 16, and no closing:

| | Rows | Closed | Brier, A | Brier, B | Brier, C |
|---|---|---|---|---|---|
| Winter board, before | 3,645 | 1,050 | 0.223 | 0.117 | |
| Winter board, now | 3,629 | 1,050 | 0.224 | 0.117 | |
| Every closing, before | 4,014 | 1,186 | 0.236 | 0.139 | |
| Every closing, now | 3,998 | 1,186 | 0.237 | 0.140 | |
| The trial's rows (by schools), before | 1,006 | 403 days | 0.613 | | 0.344 |
| The trial's rows (by schools), now | 1,004 | 403 days | 0.613 | | 0.344 |

The fair board's rows and scores do not move: it left all 8 out already, or never picked them.

**Open needs a read (from Jan 4, 2027).** A quiet list says a district is open only if somebody read
it. Until now nothing here asked: on Dec 18 to 22 an outage left 46 lists unread, and only the
planned break kept those days off the boards. The learning step (`predict learn`) knows which
districts a list was read for each morning and now publishes it, a day at a time, with no list named
(`v1/predictions/morning-reads.json`; docs/predict.md, "The districts read each morning"). The
boards read it from the public copy (`cli.live_days`, `truth.outcomes`):

- **It holds from Jan 4, 2027**, the first day after the winter break (`morning_reads.FIRST_DAY`). A
  day before that keeps the reading it had, so an open day of Nov 11 to Dec 17 still does not prove
  that a list was read: two lists went unread from Dec 10, and 44 more from the afternoon of Dec 17.
- The file names the districts that **had** a read. A district it does not name is unknown, never
  open. It says whether a list known to carry the district before that day was read: not how much
  the list named, and nothing of what any list showed for the day itself, so it does not pick the
  days by how they ended.
- A closing or a delay needs no read: a list said it.
- **A day with no entry waits.** It is not over for the boards, the trial or the fits, as a day
  whose timeline is not final yet, for 72 hours after it ended (`morning_reads.WAIT`, the trial's
  own time to give a day up). Then it is over and no district of it is open. An entry that comes
  later still counts, as every day the host lists is read again on each run.
- With no file at all (a 404) every such day waits, and then has no open district. A file that does
  not read stops the run before it writes anything; the learning step starts it again on its next
  run.
- **An entry that was there and is not** (the file gone for a run, or started again with fewer days)
  changes nothing: a day whose kept rows hold an open district was scored with its entry, so it
  keeps those rows, as a day the host lets go of does (below). This holds only while no earlier code
  scores a day from Jan 4 on: that code reads open without asking.

**A day the host lets go of keeps its rows (Dec 23, 2026).** The host lists its newest 30 days with
a status and empties the older files, about six weeks after each day. The boards used to read such a
day as one with nothing shown, and scored it again over the rows they had kept. Now a day before the
first one listed, or whose file is emptied or not there (`LiveDays.gone`), is scored only from its
kept rows (`v1/competitor/rows/<YYYY-MM>.json`), on every board, in the trial's rows and in C's
fits.

So is a finished day missing **between** two the index lists, when its kept rows hold a closing or a
delay (`cli.with_kept`). The host makes its index from the live change log, so a log brought back
without a day leaves one out; with Dec 15 taken out of the index the boards read its 762 closed rows
as none. A day with no closing and no delay kept is still read as quiet: the index lists only days
with a status.

- **Who is carried is kept too** (`cli.with_kept`). It is read from the days shown, so with each day
  let go of a district could stop being carried, and its open days would leave the boards while its
  closings stayed. A kept open row now says the district is carried from that day on, and a kept
  closing or delay of a day let go of counts as a day it was shown. Without this, letting go of the
  days up to Dec 1 took 3,080 of the 5,792 open rows of the live board; with it, letting go of every
  day changes no row, no fit and no day of the lead-time file (all tried on the files of Dec 23).
- A day let go of that was never scored has no rows. The trial's rule waits for it and gives it up.
- A month of kept rows that does not read, with such a day of the trial's in it, leaves the trial
  unscored that run (the scoreboard's `trial` key says so): no fit, no switch.
- **The rows of the days let go of before this are lost**: on Dec 23, 2026 those of Oct 27 to Nov
  10, 28 district-days with 13 closings, 9 of them on Nov 2. They were scored again over their kept
  rows with nothing shown. They are not restored. The leaderboard still holds those days as they
  were first scored. Until this code runs, each new day the host lists pushes its oldest out, whose
  rows are then lost too: the next are Nov 12 to 20, with 317 district-days and 31 closings.
- After a directory deploy the kept rows of the edition before still score their own days, but no
  longer say who is carried: that starts over.

**Planned days off count neither way.** On a day the labels' own rule reads no district
(`calendar.likely_break`: the general Election Day, Veterans Day as observed, Columbus Day, the
Monday to Wednesday of Thanksgiving week, December 18 to January 3, Martin Luther King Jr. Day,
Presidents' Day and Good Friday), every district is unknown (`truth.scored`, `truth.outcomes`): a
closing listed then is mostly a planned day off, and a quiet list says nothing about the weather. It
is the labels' rule itself, not a copy (`predict/labels.py`, `break`; a test holds the two to the
same days over a whole school year). Before Dec 21, 2026 the board counted those days: on the score
of Dec 21 (the live host's files, the job's own code), the Monday to Wednesday of Thanksgiving week
and December 18 held 213 district-days an issue, 41 of them closed, of which 18 had snow or ice in
the competitor's forecast and none a winter alert on our side. Every consumer of the truth drops
them: both live boards and the trial's outcomes give them no row, so a storm on such a day adds no
in-season fit for C and no evidence either way to the switch rule, whose `switch.json` the predict
pass reads to choose between A and C (on Dec 21's files `switch.json` stayed byte for byte the same,
and the scoreboard's trial board lost 2 of its 2,785 rows); rows kept from an earlier run on such a
day are not read again (`cli.kept_rows`, `cli.board_issues`, `trial_board.kept_by_issue`); and the
leaderboard and the lead-time file, which keep what they scored before, drop a held issue or day on
such a day (`leaderboard.merged`, `leadtime.update`).

**Which days that lets in.** A closing or delay counts on a district's first showing, an open day
only once the district is known to be carried, so these boards hold nearly every closing and few
quiet days. For who is better, read "The fair board" below.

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

**The archive does not score the chance we serve.** Its "ours" is the walk-forward chain alone, the
class levels off: on an alert day it gives the archive's own closing rate for that kind of day (the
archive was read on storm mornings, so mostly 74% to 95% on an alert day), where the served chance
starts from its class level (`docs/predict.md`, "The storm-class levels") and then follows the
forecast (the forecast adjustment, the snow amount term and snow follow). So it says how the chain's
chance compares, not how the served chance does: on the 25 alert district-days of the live board to
Dec 11 the chain gave 0.82 on average and the served chance 0.18 at the evening issue (a replay of
both on the same inputs). The live boards are the only measure of the chance we serve; the admin
view's past winters' button and lines say the same ("Past winters, the archive's chance").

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

## The fair board (Dec 23, 2026)

**The finding.** The live boards' truth ("Our side, and the truth", above) counts a district as
closed or delayed whenever a list shows it, on its first showing too, but as open only when some
list is known to carry it: shown on two or more days that are over. So a day enters by how it ended.
On the trial's rows of Dec 11 to 17 every closing (668 rows) and every delay (207) is in, and 14 of
3,653 quiet rows are; on Dec 14 all 296 rows are closings. Schools closed on 79% of those rows,
where on the same alerts it was about 20% with every quiet district counted. Three things follow:

- **A side gains by saying higher chances.** The same 80% said for every one of those rows scores a
  Brier of 0.168, better than A, B or C (0.592, 0.227, 0.338). The log loss, the calibration error
  and the precision of the calls lean the same way. The ranking (AUC) does not gain from it by
  itself.
- **C's lead and B's cannot be read from the boards.** C's gain over A there is 0.254. By any choice
  made before the day it is between about -0.1 and +0.07, and nearly every range holds 0. That is
  "no lead shown", not "C is worse": the sign turns on how a line that went dark in the day is read.
- **B's lead over A mostly turns round** when the quiet days are in, as B's chances are the highest.

**The fair choice** (`snowlight/competitor/fair.py`). A district is in on a day, at both issues,
when one of these was already true before that day:

1. A station's list carried it in past seasons (`pipeline/data/predict/audiences.json.gz`, built on
   Oct 31 from the archive, 71 lists).
2. The map showed one of its eligible schools on a finished day before it, in the same school year.
   The host tells of its newest 30 days with a status, so this looks back about six weeks from the
   day it is first scored.

**And a list that carries it was read that day**, whichever of the two let it in. From Jan 4, 2027
the file of the districts read each morning says so ("Open needs a read", above). A day whose entry
never came has no district here, closed or not, and is scored when the entry comes. Before Jan 4
only the lists known to have gone unread are out, typed in by hand (`fair.UNREAD_LISTS`: the TEGNA
stations' from Dec 17, when their pages stopped reading that afternoon, to Dec 22), with every
district only they carried, shown before or not. Nothing is added to that list any more.

Nothing shown on the day itself or later brings a district in, and the same test holds for a
closing, a delay and a quiet day alike. What the district did is the boards' own truth, with two
differences: any district picked can be open, and it is open only when at most a tenth of its
schools showed any status at any time that day, so one whose lines went dark is unknown, never open.
A delay counts as not closed, and the delayed rows are counted beside it. An unknown one is no row.
A line up at 9:30 that went dark later keeps its last status, so few rows are out this way: on Dec
14 to 17, 6 picked rows because the line was taken back before 9:30, and 3 because it covered only
some of the schools. The key counts these rows (`left_out`), and the page says so.

The past lists must not be built again from this winter's lists: that would let this winter's
closings pick the districts. A test holds the file to its digest, and a day is chosen only by lists
built for its own school year.

**What it scores**: one row a district and issue, weighted by its eligible schools, B the
school-weighted mean over its ZIP codes. Two sets of rows: `trial`, the districts a C file holds (A,
B and C on the same rows), and `winter`, every district with a winter alert on our side or 0.1 in of
snow or 0.01 in of ice in the forecast at one of its ZIP codes, whatever it did (A and B, on more
days; the present winter board asks for winter weather of a closing or delay only). Each has the
Brier score, the log loss, the mean chance, the share of a day's closings ranked over its other
districts (within an issue), the calls at 25% and 50%, and each two sides' Brier gap with its 90%
range over 2,000 resamples of whole region storms (days with an alert in a region at most one day
apart; a day with only snow or ice in the forecast is a storm of its own). **No side is named better
before 8 storms with 3 or more closed district-days, the count the trial's rule asks, or while the
range holds 0.** Beside it stand the same rows by three other choices: past lists alone, every
district with a quiet one read as open, and the present boards' own.

**Where it is.** The scoreboard's `fair` key, written by `competitor score` from the pairs, day
timelines and C files the boards read; every other key is as it was, and a reader that does not know
it reads the rest as before. The key also holds each finished day's sums by region (`days`: no
district, school or ZIP code), from which every number is made. The scoreboard is read through the
publisher for this, as the index is. A failure leaves the key as it was held, with a warning in the
log. The admin view reads it, and since Dec 23, 2026 the trial's switch, as its second key: it can
hold a switch to C back or undo one, and nothing else ("The fair key" below).

**A day's sums stay once it is scored in full** (`fair.merged`). The host lists its newest 30 days
with a status and empties the files of older ones, about six weeks after each. A later run knows
less of who was shown before a day, and in the end nothing of the day itself. So:

- A day before the first one listed, or whose file is emptied or not there (`LiveDays.gone`), is
  never scored and never read as open. It keeps its sums, and with none held it is left out.
- A day already held is scored again only when it now has more issues, or more with C; when its list
  of districts read has come since; or when `fair.READING` was raised because the timelines are read
  another way (3 since a status taken back is unknown). A raise reaches the days still listed; older
  ones keep the reading they had.
- The line "As the boards below pick them" follows the present boards for as long as the day is
  listed, as those count a district shown a second time later on.
- After a directory deploy the days of the edition before keep their sums too. They no longer say who
  was shown earlier, so part 2 starts over; part 1 goes by LEAID and does not.

**What it says so far** (the live host's files of Dec 22, the job's own code; Dec 11 to 17 for the
trial's rows, and Nov 10, the first day the host still listed, to Dec 17 for the others):

| The trial's rows, by the choice | Rows | Closed | Brier, A | Brier, B | Brier, C |
|---|---|---|---|---|---|
| **Fair** | 542 | 39% | 0.288 | 0.303 | 0.243 |
| Past lists alone | 444 | 38% | 0.278 | 0.323 | 0.240 |
| Every district, a quiet one read as open | 4,505 | 22% | 0.178 | 0.204 | 0.179 |
| As the present boards pick them (a status taken back is unknown) | 1,004 | 81% | 0.613 | 0.226 | 0.344 |

By the fair choice A less B is -0.015 (-0.118 to +0.057), A less C +0.044 (-0.220 to +0.091) and B
less C +0.059 (-0.104 to +0.187). **No side is shown to be better**: the rows rest on 4 storms with
a closing, 2 of them with 3 or more closed district-days, all in one week. Without the trial (3,614
rows, 7% closed) A scores 0.056 and B 0.104, a gap of -0.048 (-0.092 to -0.019); by the present
choice of the same kind of rows it is A 0.423 and B 0.226.

**A here is the chance as it was shown then.** Its starting levels on alert days rose on Dec 22
("The levels of Dec 22", docs/predict.md) and no day has been scored since; the board counts the
days after that change apart (`since_change`). A replay of today's levels on the same past days,
made once outside the job, puts A level with C or a little ahead by the fair choice (C 0.02 worse,
-0.21 to +0.05).

**What it cannot say.**

- A district picked here that no list showed is read as open, and it may have closed unlisted. If
  about one quiet row in five of these really closed, C and the replay of today's A would tie.
- Before Jan 4, 2027 an outage nobody has written down reads as open days, which favours lower
  chances. From then on the districts read each morning are published, and one not read is out.
- It is not the country: the past lists carry about 1,640 of the districts scored, and most of the
  rows so far are in Missouri, Michigan and Kentucky.
- The first showing of a district on no past list never counts.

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
   for again. Nothing new, nothing written. Each pair's C file goes in the same commit, and
   issues from `trial.start` with a pair and no C file are backfilled ("C, the trial" below).
2. `snowlight competitor score --host github`: every pair whose day is over, scored, with the
   committed backtest, into `v1/competitor/scoreboard.json`, and each issue's scored rows into its
   month's `v1/competitor/rows/<YYYY-MM>.json` (a few KB a day: the rows only, with the directory
   edition they were scored in). An issue whose pair or timeline no longer reads by index (a later
   directory edition), or whose day the host has let go of, is scored from those kept rows; a month
   file that does not read is neither used nor written. The index and the month files are read
   through the publisher, as both steps write them, never through the public site, whose copy can
   lag a deploy by minutes: a month file read stale would lose the rows the run before kept. Each
   file is written only when it says something the published one does not (the scoreboard's time
   aside), all in one commit, so a run with nothing new makes no commit and no deploy. The same
   commit carries the trial's new fits and switch state, the scoreboard its `trial` key and its
   `fair` key ("The fair board" above), `v1/competitor/leaderboard.json` when it changed ("Who's
   winning (live)" below), and `v1/competitor/leadtime.json` when it changed (a day counted, or one
   more run that counted none: "How early (live)" below).

   **The scoreboard's `levels` key** (`levels_check.py`, since Dec 24, 2026) is the weekly check of
   the levels of Dec 22: whether they stay or go back (docs/predict.md, "Going back: how it is
   counted"). It is not there before the week of Jan 4, 2027 is over, moves once a week and ends by
   Apr 1. It holds the verdict (`wait`, `stay` or `back`) with its reasons, read on the fair choice of
   districts (the lead's ruling of Dec 25, 2026: `decides` says so), and under `beside` the verdict of
   the boards' own rows, which decides nothing. For each of the two (`fair`, `board`) it holds the
   counts, the floors still `missing`, both Brier scores with the change and its range, and the days
   said at 50% or more. Rows of cold warning days are left out of it (the lead's ruling of Dec 29,
   2026). A choice short of a floor says counts alone. Where the two verdicts differ the
   log has a warning line. The fair choice's sums by day and region stay in it (`days`: no district,
   school or ZIP code), as the host lets go of its days. From those sums a score could be worked out
   by hand before the floors are met; nothing does, and nobody should. Nothing served, no switch and
   no other key reads it, a reader that does not know it reads the rest as before, and a failure
   leaves it as it was held, with a warning in the log.

**Rounding.** A pair keeps the formula's value in tenths, so the number shown, and with it the
band, can differ from the unrounded value's at a band's edge (by at most 0.05: a stored 86.5
shows 87, an unrounded 86.46 would show 86). Our chances are kept in whole percent, as
published.

**Size.** Two pairs a school day, about 350 KB each: about 125 MB a school year on the live
host, whose site limit is 1 GB. The kept rows hold everything the board scores, so the pairs of
a finished school year can be pruned once the publisher can delete a file (it writes text files
only and deletes none today); until then the pairs stay, and the next school year's start is the
time to prune. Only the pair files may ever be pruned (`pairs.PRUNABLE`): the kept rows, every
file under `v1/competitor/trial/`, the leaderboard and the lead-time file are kept for good
(`pairs.KEPT_FOR_GOOD`; a test holds the two apart), as the trial's files are the only record of
C's inputs and chances and the leaderboard's issues and the lead-time file's days are appended,
never dropped, but for an issue or day on a planned day off, which the truth no longer scores
("Planned days off count neither way" above).

It needs `SNOWLIGHT_LIVE_TOKEN` in the `live` environment (the predict job's) and publishes
nothing without it. It costs nothing: a public repository's runners, public buckets, public
files. Run by hand (no token, nothing published):
`snowlight competitor run --day 2026-12-08 --issue morning --host dir --host-dir <folder>`. With
`--issued-at` (a day still ahead, taken early) the pair is a preview: it is written to `--out`
only, never to the host, so the issue itself is still made at its moment.

## The admin view

**The names on the page.** The admin view compares three chances. This page, the data and the code
call them A, B and C; the admin view never does. There a person reads:

| here and in the data | on the page | in a sentence there |
|---|---|---|
| A, `ours` | Snowlight | "the site's usual chance" |
| B, `theirs` | Competitor | "the competitor" |
| C, the trial | Snowlight test | "the test version" |

A sentence says "the site's usual chance" for Snowlight, as C can be on the site too, in single
states, so "the chance the site shows" could be either. The names are constants in
`web/src/copy-account.ts` with one legend for every tab: "Snowlight: the site's usual chance.
Competitor: the competitor's formula. Snowlight test: the test version of our chance." The lines the
pass and the score job write with the letters or codes of their own (`serving_why`, a held state's
verdict, a parity cause) are put in words by `web/src/admin/trial-words.ts`: "switch.json says A"
reads "The switch was off", and a line it does not know "A reason this page has no words for", never
the line itself. A test reads `predict/trial_serve.py` and fails when a line there has no words. The
tests hold that no letter, trial number, "ours" or "theirs" is left as a name on the page, and that
on a phone (390 px) no table, tile or button cuts or covers a name: a wide table scrolls sideways,
and shows each of its names whole before it does.

The Who's winning tab is the live leaderboard ("Who's winning (live)" below), and the How early tab
how far ahead each chance rose before the live closings ("How early (live)" below). The Competitor
tab reads `v1/competitor/scoreboard.json` beside the chances on the live root (the admin code loads
only for the admin, outside the page's first script): who is ahead and by how much (the Brier
scores, their gap and its 95% range, the days and schools), each side's scores per unit, the
breakdowns, calibration, the competitor's bands, how many ZIP codes each side wins and where the
competitor gains most, the day-by-day table, and the worst misses. The buttons are "Since launch,
winter weather" (the winter-weather board), "Since launch, every closing" (the live board) and "Past
winters, the archive's chance" (the archive's), each with a line under them saying what it counts.
The tab opens on the winter-weather board when it has rows, as winter weather is the question our
chance answers, with the board of every closing one click away: that board counts a closing on any
school day the boards score (the planned days off are left out of both), so also on days with no
winter weather (after a flood, a storm or fog), which no weather forecast can see
(`competitor.openingBoard`; with no winter rows it opens on every closing, or on the past winters
when neither live board has rows, as before; a board the admin picked stays picked across a refresh
while it has rows). The past winters' lines say that our side there is the archive's chance, the
walk-forward chain alone, not the chance we serve today: on an alert day the archive's closing rate
for that kind of day, where the served chance starts from its class level and then follows the
forecast; split by winter, each past winter shows what its fit was trained on, and a thin fit is
flagged. "School-days, a closing or a delay" scores our chance of either against the competitor's
one number, whose bands mix delays and closings. The calibration table is of the unit picked.

A line under the scores table says what its rows count, as `score.py` does: each day is scored once
per issue: the evening before (03:00 UTC: 10 PM Eastern, or 11 PM while Eastern clocks are on
daylight time, as from mid-March and in launch week) and the morning of (11:00 UTC: 6 AM Eastern, or
7 AM on daylight time), with each side's chance as it stood then (ours the last published file at or
before it), so a closing can count at both (an issue recorded as skipped is not scored, and that day
is scored at the other alone); **closings caught at 50%** is the
share of the closings (by the unit's weight) whose chance was 50% or more (`score.calls`,
`score.THRESHOLD`); **calls at 50% that closed** the share of the chances of 50% or more whose
district closed; **calls at 50% that stayed open** the weight of those that did not (open or
delayed: schools, ZIP codes or districts, by the unit); **ranking** the AUC (each closing against
each day that stayed open, ties half); the Brier score the mean squared gap between chance and
outcome, and log loss the same gap read on a log scale, so a confident miss costs far more (chances
held to 1% to 99%).

Above the boards, "Who is better: the fair board" (`FairBoard.svelte`, `fair.ts`) reads the
scoreboard's `fair` key: which board to trust for who is better and why the boards differ, how many
storms it rests on, each two sides' gap with its range and verdict ("Too few storms to say" before 8
storms, "No clear winner" while the range holds 0), the scores, and the Brier scores by each way of
picking the districts. An older scoreboard shows none. A line in the Who's winning tab, whose rows
are picked as the boards' are, points to it.

Below the boards, "The test version beside the site's usual chance" (`CompetitorTrial.svelte`) reads
the scoreboard's `trial` key, under the same legend: whether the test version is on the public site
(below), when the switch last went on or off (before it ever has, when the test began or started
fresh), the day it is checked through, the kill switch, why the newest issue showed the usual chance
only, the parity verdicts (newest first, their counts and causes: "Parity" below), the 8 measures
for A and C on the rule's rows with the calls at 50%, 90% and 99% and each measure's verdict, the
rows, closing storms and closed district-days, the Brier gain with its 90% ranges over storms and
over days, Missouri and the newest 6 closing storms (Brier for A and C), A, B and C on the board's
own rows, the rule's checklist (each condition met or not, now and what it needs) and the switches.
A condition with nothing counted yet (a count of 0, or no score, gain or measure compared) says
"Nothing counted yet", never "Not met". A gain's 90% range needs two storms (or two days): with rows
scored in one storm alone it says "One storm counted: a range needs two" (on one day alone, "One day
counted: a range needs two"), as one is counted, not none. The first tile says whether C is on the
public site ("On", "Off" or "Can’t tell"), and says on or off only where the switch file and the
newest issue agree (`competitor.ts` `testOn`): on where `switch.json` says C and the newest issue
served C (`serving`), off where it says A and that issue served A with its reason. Where they
disagree, or one is missing (no switch file that reads, no pass record of the newest issue, an older
scoreboard), it says "Can’t tell", and a line under the tiles says what each of them says ("The
switch is on. The newest issue showed the site’s usual chance only."). What an issue showed is what
its pass's record says, except on a parity fault of a file that carried the step with no record of
it, or one that says A: it showed the test version. With the kill switch off it never says "On",
whatever the last issue showed. A run that did not score the trial (`error`) says so and nothing of
the switch, its history or the days. On, its label ends "in the states that pass its checks". "Off"
says "The test version on the public site, until the rule is met over the whole country" while the
kill switch is not off, some line of the rule is not met (not so for a rule met at its first look,
waiting on its second), and the switch's newest entry is not a switch back to A (a fresh start for a
new rule, model or winter makes A the default again); otherwise the label ends at "site". A run that
held (a C file did not read) writes the checked-through day and no numbers: the section then says it
held, and not "No finished storm day yet.", which it says only of a run that checked a day and
scored no row. The rule is earned on the whole country's rows. Stage 3's "where" block, between that
tile and the rule, states where the trial serves state by state and shows the rule's measures on the
states that would serve, and neither decides the switch: so the label names the whole country, not
"the rule below". Before its first scored row, the trial once read as losing, with every line "Not
met" under a big A (Dec 11). While `switch.json` says C it adds "The rule was met when the switch
went on. The switch goes off on a new checked-through day where the test version’s score over the
newest 6 closing storms is worse than the score of the site’s usual chance, on the rule’s rows or on
the fair board’s. It also goes off when the rule, the test version or the winter changes." That is
the revert and the fresh starts of "The rule" and "The fair key" below, and nothing else moves the
switch back. It says "was met": after a switch the rule's lines are worked out again on every run,
each row on what its file showed, so a line can read "Not met" while the switch says C (the job's
own scoring over the rule's reference season, seed 1, served in one state: 15 of its 65 runs serving
C after the switch). Under the rule's checklist, "The second key: the fair board" shows its closing
storms against the 5 it needs and the low end of the gain's range, or that it could not be scored
("The fair key" below); while it holds a switch back a line under the tiles says so and since which
day. A scoreboard from before stage 2 (no `parity`, no `serving`) or from before that key (no
`fair_key`) reads as it did, without those parts.

## Who's winning (live)

The owner's ask: an admin tab that says which is winning on the live data, never the training data,
at all times, sortable by time period. It is the admin view's **Who's winning** tab
(`Leaderboard.svelte`, `LeaderboardView.svelte`, `leaderboard.ts`), read from
`v1/competitor/leaderboard.json`, which `competitor score` writes
(`pipeline/snowlight/competitor/leaderboard.py`). It says the page's three names only, under their
legend ("The names on the page", above; A is read through the trial's step on every board), and one
line says it is live only.

**Live only.** Finished live school days, those of the live board (its first is Oct 28, 2026; the
leaderboard takes the board's days as they are, with no date floor of its own), each scored by
`competitor score`'s own truth (`competitor/truth.py`): never the backtest, the archive board or
any training rows. It updates on every score run, so it is current at all times.

**Three comparisons, each on identical rows.**

- **A and B** on the live board's own rows (the "Since launch, every closing" board): each labeled
  district's eligible schools in each ZIP code.
- **A and C** on the trial's rows from `trial.start`: every active district-issue of a C file with
  a known outcome ("A and C on the same rows" below), of a weekday final for the rule (each issue's
  C file made or skipped, the day over). A weekday still open waits, and one given up never enters:
  scored while open, its rows would be kept for good after it was given up.
- **A, B and C** on the live board's rows of the districts a C file holds at that issue (the file
  of the same directory edition as the rows, of a weekday final for the rule, as A and C): A and B
  the board's, C the file's.

Each comes in two units: **school-days** (each row weighted by its schools; the headline's) and
**district days** (one row per district and issue, weight 1; B there is the school-weighted mean
over the district's ZIP codes, as the board's district-day unit has it).

**The file: per-day sufficient statistics.** For each finished day, issue, comparison, unit and
chance, the weight of the rows that closed and of the rows that stayed open (open or delayed) at
each chance, sparse: `[bin, closed, open]` for each bin with weight. The bins are tenths of a
percent (`scale` 1000), not whole percents: A and C are whole percents as the pairs and C files hold
them (every tenth bin), but B is the competitor's value in tenths, as a pair holds it, so whole
percents would move B's numbers. Every school-day chance, and A's and C's at district days, is on
its bin exactly, so from these sums every measure below is exact for any set of days, except B's at
district days. A district-day's B, a mean, is held to its nearest tenth of a percent (at most 0.0005
from the board's district-day chance), so B's district-day measures are close to the Competitor
tab's but not exact: a mean just under 50%, 90% or 99% rounds up into the calls there, and close
means can tie for AUC. On made-up periods of 60 issues the precisions moved by up to about 0.006,
AUC and ECE by under 0.001 and the false alarms by a few district-days; within one issue a
precision moved by up to 0.1. Each block also holds its row count. The tests hold the sums'
measures to `score.py`, `calibration.py` and the rule's own measures (`trial_score.measures`) on
random rows, all 8 to 1e-12.

The file holds aggregates only: no district, school or ZIP code. It is read through the publisher
(as the kept rows are) and written only when it changes, in the score run's one commit. An issue's
comparison scored this run replaces the one held, so the file follows the board's truth as it
stands (a later day can widen the audience of an earlier one); an issue or a comparison not scored
this run (a pair gone, the trial's part or its settings failed) is kept as held; A and B are scored
whatever the trial does. So days are appended and never pruned (`pairs.KEPT_FOR_GOOD`, a test holds
it out of `pairs.PRUNABLE`), but for an issue on a planned day off, which the truth gives no outcome:
it is dropped (`leaderboard.merged`; on Dec 21, 2026 that took 12 held issues, Nov 3, Nov 11,
Nov 23 to 25 and Dec 18, both issues each). A held file that does not read is never written over,
and nothing in it can stop the scoreboard: a failure is logged.

| key | content |
|---|---|
| `schema_version`, `updated_at`, `scale` | 1, when it last changed, 1000 |
| `comparisons`, `units`, `reference` | `ab` A and B, `ac` A and C, `abc` A, B and C; `school_day`, `district_day`; A, whose recall the false-alarm measure meets |
| `days` | each issue, oldest first: `day`, `issue`, and per comparison and unit `rows` and `models` (each chance's `[bin, closed, open]` list) |

**The 8 measures**, each chance on the comparison's rows, as the rule has them: AUC (ties count
half), Brier, ECE (the calibration module's bins), precision at 50%, false alarms at A's recall (A's
own false alarms at 50%; another chance's open weight at its highest threshold reaching A's recall
at 50%: DECISIONS Addendum 2.2; none when nothing closed or A's recall is 0), precision at 90% and
at 99% or more (none with no calls), and log loss held to 1% to 99%. With the rows, the weight, the
closed weight and the calls' weight at 50%, 90% and 99%.

**The page** computes everything from the sums, for the period picked:

- **Period:** last 7 days, last 30 days, this month, last month, this winter (July 1 on), all live,
  or a custom from and to; the presets count back from the viewer's date today and end on it. Today
  is never a finished day yet, so the last 7 days hold at most 6 finished days and the last 30 at
  most 29. **Issue:** evening before, morning of, or both. **Unit:** school-days or district days.
- **Headline**, per comparison: the chance with the lowest Brier score is ahead (the primary
  measure); "Wins N of 8 measures" (strictly the best; a measure any of them has no value for
  counts for none); the Brier gap, the next lowest less the lowest, with its 90% range over 1,000
  resamples of whole school days (both issues of a day together, a fixed seed: the same range on
  every load). "Too close to call" when the range does not lie wholly above 0, or with one day only
  (no range). "No closings" when nothing closed (open rows alone cannot say which calls a closing
  better), "Even" on a tie, and "No finished live days in this period." when the period holds none.
- **The 8-measure table** of the comparison picked: one column per chance, the strictly best value
  in bold, then the measures won, the calls' weight, the rows, the weight, the closed weight and the
  days.
- **The breakdown** by day, week (Monday to Sunday) or month: each period's Brier score per chance,
  who is ahead, the leader's wins of 8, the rows and the closed weight. Every column sorts on a
  click (again to turn it), newest first by default; a period with no leader has no wins, and sorts
  last by them. Weeks and months come from the school day's own date string, with no time-zone
  arithmetic.

On a made-up full winter (266 issues, Oct 28 to Apr 30, every comparison with 100 to 400 bins a
chance) the page computes the three headlines with their ranges, the day breakdown and its sort in
about 13 ms (a speed test holds it under 50 ms). The page's measures are held to a golden fixture
the pipeline makes (`web/src/admin/tests/fixtures/leaderboard-golden.json`: made-up rows, each
case's measures computed on the rows by the rule's own code), to 1e-12; the pipeline's tests check
that the fixture is the one it makes (`SNOWLIGHT_WRITE_FIXTURES=1` writes it).

## How early (live)

The owner asked whether we measure how far ahead our chance rises before a closing, beside the
competitor, whose site shows a number at any time while ours, as the owner saw it in December 2026,
sat at 1% until the evening before. Nothing measured it; this does. It is the admin view's **How
early** tab (`LeadTime.svelte`, `LeadTimeView.svelte`, `leadtime.ts`), read from
`v1/competitor/leadtime.json`, which `competitor score` writes
(`pipeline/snowlight/competitor/leadtime.py`) in the same commit as the leaderboard, read through
the publisher and kept for good (`pairs.KEPT_FOR_GOOD`) as the leaderboard is: aggregates only, on
the live host, shown in the admin view only. It says the page's three names only, under the same
legend, and it is live only. It counts each chance as it was published, whatever rule made it: it
assumes no serving rule, so a change to one shows in the days after it.

**What history there is, and what there is not.**

- **A, every pass.** The live host's own commit history of `v1/predictions/latest.json` keeps every
  version a pass published, since Oct 20, 2026: 3,483 versions to 11:47 UTC Dec 20, about 57 a day
  (44 to 91 a UTC day). A version is about 8.3 MB when the file holds two weekdays, 6.3 MB when it
  holds one and 4.4 MB when it holds none, and about 0.65 MB gzipped. Nothing new is recorded for
  it: the job reads those versions. At a moment, A is the version at or before it (a pass that found
  its file unchanged made no commit, and the version standing is what was shown), read as every
  board reads A (`served.ours_on`: the published chance with the trial's step taken off). The file
  holds today and tomorrow by the Los Angeles clock: it takes on a school day a few minutes after
  midnight PT the day before (the first pass after midnight), so A has a number for it from about 28
  hours before 7 AM in ET, 29 in CT, 30 in MT and Arizona and just under 31 in PT (and in Arizona on
  daylight time, which it does not keep). So 31 hours ahead
  A has a number nowhere (the directory has no Alaska or Hawaii district), but in PT on the Monday
  after the clocks go back, whose midnight PT the day before is 32 hours ahead: that row says so
  rather than counting the day's 1%. The frozen record (docs/predict.md) keeps four freezes a day, but in
  D1 and an Actions cache, so it is not read here.
- **B and C, at their two issues only.** The pairs (`v1/competitor/days/`, listed in `index.json`
  and backfilled by `competitor run --backfill-from 2026-10-27`) and the trial's C files (from
  `trial.start`, Dec 10, 2026) are made at 03:00 and 11:00 UTC: 10 PM and 6 AM in ET, 9 PM and 5 AM
  in CT, 7 PM and 3 AM in PT, each an hour later on daylight time (from Mar 14, 2027). No file keeps
  B or C at any other moment, and the competitor's site is never read. So B and C have no number 15
  hours ahead or more anywhere, and 10 hours ahead only outside ET (03:00 UTC is 9 hours before 7 AM
  ET), and on daylight time only outside ET and CT (8 and 9 hours before their 7 AM). At a moment, each is its value at the newest of
  the day's two issues at or before it, and none where that issue's file is missing or does not hold
  the district (never an older issue's in its place). B could be made at more moments from the
  blend's archive by the same code (`competitor run --issued-at`, about 120 MB of range reads an
  issue); this does not do that.

**Rows.** The leaderboard's own rows on the live board (`ab`), one per district and finished live
school day, whatever issue they were scored at: each labeled district with a known outcome by the
board's truth (`competitor/truth.py`: closings for winter weather or with no reason named; since Dec
22, 2026 a line showing at 09:30 that went dark later in the day counts, so the days still on the
live host's index are counted again), closed
(no school) or open (open or delayed). Each issue is read in its own edition, as the trial's part
reads them (`cli.board_issues`); a day is counted in its morning issue's edition, and an issue of
another edition that day is left out. B per district is the school-weighted mean over its ZIP codes
(the board's district-day unit); C is the C file's own, where the file is of the day's edition. Each
district's 7 AM is on its own clock (its time zone in the version of our file); a district no
version names a zone for, or one our file gives a zone no district can have (outside
`leadtime.ZONES`, below), is left out and counted (`no_zone`).

**Leads.** 31, 24, 15, 10 and 1 hours before 7 AM: midnight at the start of the day before, 7 AM the
day before, 4 PM, 9 PM and 6 AM. They are hours gone by, so on the Monday after the clocks change 31
is 11 PM on Saturday in March and 1 AM on Sunday in November (midnight in Arizona, whose clocks do
not change); the other four fall after the change and stay as they are. The page says so. A pass publishes a few minutes after its hour, so each row is A as
it stood just before the pass of that hour. On the count of Dec 20, all 25 closings whose A first
stood at 50% or more did so 9.8 hours ahead, at the pass just after 9 PM: an observation of that
count, not a rule, which a change to when a pass reads its forecast would move. Two have come
since: A took a day's forecast from 9 PM the evening before until Dec 20, 2026, then from 4 PM on
days with no alert, and since the change of Dec 21 from the first file that holds the day
(docs/predict.md, "The forecast from the day's first pass"), so days on either side of those dates
are not alike. **Comparisons**, as
the leaderboard's: `a` (A alone, every row it has a number for at that lead), `ab`, `ac` and `abc`
(the rows every chance in it has a number for at that lead), so each number beside another is on
identical rows. **First reached**: for each closing, the first moment within the 31 hours before 7
AM at which each chance stood at 10%, 25% and 50% or more (from the version standing 31 hours
before), as hours ahead of 7 AM, rounded down to the tenth; on the closings every chance in the
comparison has a number for at some moment of those 31 hours. B and C can first reach a threshold
only at their two issue times (9 to 12 hours ahead, or 1 to 4, and on daylight time 8 to 11, or 0
to 3), so their hours ahead can only take those values: the page says so.

**The file: per-day sufficient statistics**, as the leaderboard's. For each day:

| key | content |
|---|---|
| `day`, `closed`, `open`, `no_zone` | the school day; its closings, open days and districts left out with no known zone |
| `rows_sha256` | what it was counted from: its edition, each district's outcome, which issues had B and C, and the method (`leadtime.METHOD`) |
| `leads` | per lead (`"31"` to `"1"`) and comparison, `rows` and each chance's `[bin, closed, open]` in tenths of a percent (the leaderboard's histograms, every row weight 1) |
| `first` | per comparison, `rows` (the closings) and per chance and threshold (`"10"`, `"25"`, `"50"`) `ahead` (`[tenths of an hour, closings]`) and `never` |

with `schema_version` 1, `updated_at` (when a day was last counted), `stalled_runs` (below), `scale`
1000, `leads`, `thresholds`, `tenth_of_hour` 360 and the `comparisons` beside them. From those sums
the page works out, for any stretch of days, each chance's median chance among the closings, the
share of closings and of open days at or above 10%, 25% and 50%, the Brier score (all rows), the
median hours ahead of each first reach and the closings that never reached it, each with its rows,
days and dates. A's and C's are exact (whole percents on their bins); B's district-day mean is held
to its nearest tenth of a percent, as on the leaderboard.

**Counted once.** Reading every version again on every run would take minutes, so a day is counted
when it first finishes and again only when its digest changes (a later day widened the audience, a C
file came, the method changed); a day the board no longer holds is kept as held, and days are
appended and never pruned, but for a planned day off, which the truth gives no outcome: a held one
is dropped and none is counted (`leadtime.update`; on Dec 21, 2026 that took Dec 18, the one such
day held, and Nov 23 to 25 are never counted). A run that only drops a day keeps `updated_at`
as held. A run counts at most 4 days (`leadtime.MAX_DAYS`): the days never counted
first, newest first, then the days whose digest changed, newest first, at most 2 of them
(`leadtime.MAX_RECOUNTS`). So a day that has just finished never waits behind the board's truth
changing older days, which it does often (in 8 of the leaderboard's 11 updates from Dec 10 to 19,
the truth changed 4 to 27 earlier days). A day reads the versions from 31 hours before the earliest
7 AM of any zone a district can have to the latest 7 AM, with the one standing at the start
(`leadtime.window_of`; `leadtime.ZONES` is the directory's own list, the NWS codes' zones in
`weather.timezones.IANA_ZONES` with the places in `directory.zones.ZONE_OVERRIDES`): 05:00 UTC the
day before to 15:00 UTC in winter, an hour earlier each in summer. Days whose windows overlap are
read together, each version once for every day whose window holds it, in the order above. On the
history to Dec 20 that is about 85 versions for one day (74 to 127), about 60 more for each next
school day (51 to 92). A run stops reading after 4 minutes (`leadtime.BUDGET`; the score step's
limit is 8), at the first version it could not read, or when a listing fails (the network, a
refusal): a day whose versions were not all read waits for the next run, and the days read before
are kept. A version that comes back but does not read gives no number.

The versions are listed through GitHub's API (the path's commits, 100 a page: `cli.History.commits`)
and, in the job, read through it too: the file's contents at each commit with the raw media type
(`contents/v1/predictions/latest.json?ref=<commit>`, `cli.History.read`). Both are authenticated by
the run's own token (`GITHUB_TOKEN`, which the workflow already gives every step; the job's
permissions stay read-only). Measured on Dec 20, such a read of a 6.4 MB version took 0.4 to 0.6 s
and gave the same bytes as the raw copy (its git blob). The token allows 5,000 API calls an hour,
shared by every workflow of the repository, and each read is one, so the reads stop while 200 or
fewer are left (`cli.API_RESERVE`), keeping those for the pairs' own listings and the other jobs.
Without a token (a run on a laptop) the listing is unauthenticated and the versions come from
raw.githubusercontent.com.

A run that had days to count and counted none writes the held file again with one more
`stalled_runs` (the time a day was last counted stays as it was; a run that counts a day sets it
back to 0, and so does a run with no day left to count, since the days that waited can leave the
board or read again as they were counted). From 3 in a row (`leadtime.STALLED`) the job prints a warning naming the count; the
lines before it say why (the budget, a version not read, a listing that failed). A run whose trial
part failed counts nothing (its C files were not read, and a day counted without them would be
counted again); any other failure is logged and writes nothing, and nothing in it can stop the
scoreboard. A held file that does not read is never written over. So the first runs after this lands
fill the days since launch about 4 a run, newest first (on Dec 20 the newest 4, Dec 15 to 18, were
353 version reads). Counted locally from a copy of the live host's history on Dec 20, the 27 board
days took 1,875 version reads (2,131 with the earlier window, 00:00 UTC the day before to 00:00 UTC
the day after).

**The page** (the **How early** tab): the leaderboard's periods; the days, closings and open days
the period covers; the comparison (A · B by default); then, per lead, the closings' median and
shares at 10%, 25% and 50% with the closings counted and the days and dates they come from; the open
days' shares; the Brier score per chance with the closings, open days and dates; and the first
reaches with the closings counted and their dates. A lead with no row in the comparison says "No
number this far ahead". One line says that Who's winning can hold days this tab does not: it keeps
days it counted under an earlier truth, which the board's current truth gives no rows (on Dec 20 it
held 8 such days, Oct 29 and 30, Nov 2 to 5 and Nov 10 and 11: 28 district-days with 12 closings,
none of them here; since Dec 21 it drops the two of them that are planned days off, Nov 3 and Nov
11). The page's numbers are held to a golden fixture the pipeline makes
(`web/src/admin/tests/fixtures/leadtime-golden.json`: made-up district-days, each case's numbers
worked out on the rows themselves by a plain walk of the versions), to 1e-12; the pipeline's tests
check that the fixture is the one it makes (`SNOWLIGHT_WRITE_FIXTURES=1` writes it; run prettier on
it after).

## C, the trial: beside A on the live board

The owner's decision: keep A public, run the trial C beside it this winter, and turn C on by itself
only once its live record shows it is better on every measure. Labels here, in the data and in the
code: **A** the chance without the test step (the public chance while C is not served), **B** the
competitor's formula, **C** the trial; the admin view has names for them ("The names on the page",
above). It is built in two stages, each reviewed and pushed on its own:

- **Stage 1, the shadow.** The competitor job makes C at every issue, keeps it for good, scores it
  against A (and B) on the same finished live rows, refits it once per finished day, evaluates
  the switch rule and writes `switch.json`.
- **Stage 2, the pass path.** The predict pass reads `switch.json`, `fits.json` and the kill
  switch on every pass, reads the blend under a hard time limit, computes C with this same module
  in one vector call, runs it dry while A is served (with a beside record of each issue's file),
  and serves C, with its own step line, only where every check holds (docs/predict.md, "The
  trial on the passes"). The job checks every record against its own C ("Parity" below).

### What C is

`pipeline/snowlight/predict/trial.py` (only the competitor job imports it: a test holds that no
module of the predict pass does). C is a logistic on A's logit:

    logit C = beta0 + a[state|winter] + beta_o * logit(A) + beta_snow * (log1p(snow) - m_s)
              + beta_ice * (log1p(10 * ice) - m_i) + beta_warn * warning + beta_morn * morning

with A held to [0.0001, 0.9999] before its logit and C to the same range after, then held to the
published range (1% to 99%) in whole percent, as A is. It was fitted once on the round-2 frame:
every main row of its five sources (the board and the four state records), winters 2020-21 to
2025-26, no row on or after 2026-07-01, the TX and KY records' negatives censored as round 2
fitted them. Its spreads were pre-declared, not searched again: round 2's newest forward search
(tau_hi 0, tau_sw 0.3, the others 0), so the model is the 6 globals plus one intercept per state
and winter, and the file says so. `pipeline/data/predict/trial.json` holds aggregates only (the
globals, the centring, the Gaussian below, the spreads, the frame's counts and sha256): no
district, no day, no outcome. Its sha256 is pinned in `pipeline/config/trial.yaml` (`model.sha256`,
a test holds it), and a file of another sha256 makes no C (one line). A parity fixture
(`tests/predict/fixtures/trial_parity.json`: 400 frame rows' inputs, stratified by source and
active, with round 2's own predictions under the committed globals, with and without the fit's
state keys; no district, day or outcome) is reproduced by `trial.chance` to 1e-12.

**Where it applies** (`trial.active`, one predicate the job and the pass use): a
district's own storm-class day at the issue (advisory, cold, lake snow, snow warning, ice storm or
blizzard; never tropical), with no said-open or outlook line, an eligible school on the blend's
grid, and a state of the 48 or DC by its LEAID. Every other district-day keeps A, as do private
schools.

**Its inputs at an issue**, as the pass that made the paired file would have had them:

- A: the A that C reads (docs/predict.md, "The A that C reads"). A file made since
  `serving.reads_from` (Dec 22, 2026, 18:00 UTC) shows A at higher levels than the ones C was
  fitted on, so its pass keeps the A at the earlier levels in the beside record (`reads`), and C
  is made from that. A file from before shows that A itself: its own chance read through
  `without_trial` (less the trial step's points, its late start before the step), so A is that
  file's A whether or not C was served. Whatever C read, it is compared with A as published;
- the snow and ice: the competitor mapping's 24-hour window totals from the newest blend cycle
  posted (2 hours old, the pair's own rule) when the paired file was made, the C file's `cycle`
  (DECISIONS 4, L-B1), as the school-weighted means over the district's eligible schools' ZIP
  codes on the blend's grid (the round-2 frame's convention, without its label filter). The pair
  itself reads at the issue moment: one cycle newer than C's on a file made at :37 before it, and
  up to 8 hours newer on a stale file (an 11:00 issue pairing a 03:07 file when the passes between
  failed). C never takes that newer read; it takes the pair's own read only where the pair's cycle
  is the older one (the pair stepped back past a file missing from the bucket). Otherwise C makes
  one read of its own: the 1-hour snow and ice (with what stands in for the ice in a cycle without
  it) and the 7 AM temperature that says which ZIP codes are on the grid, stepping back an hour
  where a file is missing, as the pair's read does (about half the pair's messages: three fields
  an hour against six). A C file never holds a cycle newer than the newest posted when its paired
  file was made (`trial_issue.c_file` refuses one);
- warning: 1 on a snow warning, blizzard, ice storm or lake snow class day;
- morning: the paired file's phase. The evening phase opens `model.lead_minutes` (30) before 03:00
  UTC on the day and the morning phase 30 minutes before 11:00 UTC, so the 02:37 and 10:37 passes
  the issues pair carry the phase of their issue (DECISIONS 12). A file made before the evening
  phase would show A, so its C is A, as published.
- The pass reads the blend at its own moment, the newest cycle posted then, which is the cycle
  `c_job` takes for the file that pass makes; "Parity" below compares the two.

### In-season learning: the Laplace route

The frame holds district outcomes, so it can never be committed, and CI can never refit on it.
The pre-season frame is therefore replaced by a Gaussian on the 6 globals, centred at the
committed fit, with that fit's observed information as its precision (every other coefficient,
the earlier winters' state keys and the TX and KY censoring rates, marginalised out by the Schur
complement; analytic, checked against central differences). Each in-season fit (`trial.refit`)
jointly maximises that Gaussian, this winter's state keys under N(0, 0.3^2) and the in-season
rows' plain likelihood at half their schools (each district-day is a row at both issues, the
frame's convention). Each row enters with the inputs its C was made with: its C file's `a_read`
(the A that C read), snow and ice, and the paired file's phase as morning (not the issue's, which
differs on a stale file); a row whose C was A (a file made before the evening phase) enters no fit.
Live rows of every state use the plain likelihood: the live truth calls a district open only when
its schools are carried and shown with nothing, so a live TX or KY negative is as good as any other.
A state with no labeled row keeps no key (0, its parent). A fit that is not finite, does not
converge, or puts a key outside +-4 (`model.refit_key_bound`, 13 prior spreads) is not added; the
last good fit stays.

`competitor score` adds one fit per new labeled day through the checked-through day (below), in
day order, each made at the run's own clock, never backdated, to `v1/competitor/trial/fits.json`
(append-only, each fit sealed by its sha256). The fit an issue uses is the newest, by (made_at,
through), of the issue's own winter and model, made at least `model.fit_commit_minutes` (8, the
score step's time limit, so it was committed on the live host by then) before the paired
predictions file was made (DECISIONS 4). A new winter (from July 1) starts with the committed
globals and no key. The pass reads `fits.json` on every pass by the same rule, so the job's C is
never fresher than the pass could be. Each fit also keeps each state's alert days it learned from
(`state_days`, in its sealed body only when there are any, so older fits still verify); the step
line names that count, and the pass serves only from a fit that has it (DECISIONS2 11). Stage 3
adds each state's effective count of the labeled district-days it learned from (`state_neff`,
(sum w)^2 / sum w^2 with w each district-day's fit weight, to 3 decimals; in the sealed body only
when there are any): the pass serves C only in a state with 3 alert days and an effective count of
20 (docs/predict.md, "Where C serves"), and holds every state on a fit without it.

- **The deviation from round 2** (DECISIONS 4): because the fit is the newest one made by the
  paired file, a storm's second day learns from its first; round 2 refit only at a storm's first
  day. This is more learning and still causal (a day is over only once its timeline is final), and
  the live rule is what tests it.
- **The offset mismatch** (DECISIONS 15): the frame's A (its C before tuning) used walk-forward
  slopes; production A uses the fixed snow-follow slopes. The small mismatch is accepted.
- **Its measured gap to round 2's chosen model** (DECISIONS Addendum 2). The Laplace route was
  checked once against round 2's own full joint refits, on round 2's (b) 2025-26 replay (the same
  4,702 test rows and its 30 in-season refits), against a bar declared before the run: mean |dp| 0.0024 (0.0027
  on active rows; bar 0.005) and max |dp| 0.0334 (bar 0.05) passed; the 8 measures within 0.002
  did not. On MO, RI and the board: ECE 0.0537 against 0.0492 (gap 0.0045) and the false-alarm
  ratio at B's recall 0.0032 against 0 (precision at 50% 0.0008 apart, Brier 0.00003, AUC 0.00004,
  log loss 0.0002); with KY and TX too: ECE gap 0.0081 (0.0729 against 0.0648), precision at 50%
  0.0028, at 90% 0.0022. The cause is the
  curvature of the pre-season objective in the KY censoring rate and the offset slope: round 2's
  in-season learning leaned on the censored KY and TX state records, which live data never has.
  No production route can reproduce round 2's model exactly; the bar was not relaxed or run
  again, and the live rule below is the gate.

### Its files (kept for good)

| key on the live host | written by | content |
|---|---|---|
| `v1/competitor/trial/days/<day>-<issue>.json` | `competitor run`, in the same publish as the pair | the issue, `issued_at`, the pair's `predictions_at`, C's blend `cycle` and the pair's (`pair_cycle`), the directory stamp, the model, the phase, the fit used, `served`, and a row per active district: index, LEAID, the LEAID's state, eligible schools, A as published, C and the job's C in whole percent, snow in hundredths of an inch, ice in thousandths, warning, `a_read`, the A that C read (files from before Dec 22, 2026 have no `a_read`: C read their A), and `class`, the class of the day's alert, `advisory`, `warning` or `cold` (none in files from before Dec 29, 2026); an empty list on a calm issue, which reads no blend of C's own (its `cycle` the newest C would read) |
| `v1/competitor/trial/index.json` | `competitor run` | every C file made (with its active districts) and every issue that never gets one, with why |
| `v1/competitor/trial/fits.json` | `competitor score` | every in-season fit, append-only |
| `v1/competitor/trial/switch.json` | `competitor score` | the switch state and its history, and the newest parity verdicts (`parity`, never part of the rule) |
| `v1/competitor/scoreboard.json` | `competitor score` | gains the `trial` key (aggregates only), with `parity`, `serving`, `serving_why`, `note`, and since Dec 23, 2026 `fair_key` ("The fair key" below; null when the fair board could not be scored) and `held_back` |
| `v1/predictions/trial-pass.json` | the predict pass, in the same commit as `latest.json` | the beside record of a file made in an issue's window for the issue's own day, schema 2 with its held set since stage 3, schema 3 with `reads`, the A that C reads, since Dec 22, 2026 (docs/predict.md, "The trial on the passes"); from then on also for a file the job may pair that the pass made no C of its own for, with the reads alone |

- The index, the fits and the switch state are read through the publisher, as the pair index is;
  the per-issue files never change and are read from the public copy.
- **Backfill** (DECISIONS 14): every issue from `trial.start` (`rule.start`: the first issue whose
  paired file was made by code with snow follow on) that has a pair and no C file is made by the
  same code path (our file as it stood then, which must be the pair's, the newest blend cycle
  posted when that file was made, the fit made by then), within the run's `--max-issues`. It
  writes only C files and their index, never a pair or the pairs' index. An issue whose pair was
  skipped for good, whose pair is of another directory edition, or whose blend, file or C still
  fails two days after its moment is recorded as skipped, so a C that never computes is not read
  again every run. Rows from `trial.start` count toward the rule: it was locked before any C was
  scored.
- Nothing in C can stop a pair: any failure is caught per issue and logged, and the pair is still
  written; the backfill asks again next run. A missing or other `trial.json` makes no C at all,
  one line. An index or fits file that does not read is never written over. A read of either
  that fails (the host answering with an error) makes no C that run, rather than a C made with
  the wrong fit; the backfill makes it the next run.

### Parity: the pass's C against the job's (stage 2, the held set: stage 3)

At each paired commit the job reads the pass's beside record from that commit
(`raw.githubusercontent.com/<live>/<sha>/v1/predictions/trial-pass.json`, the sha cached): a 404 is
"no record"; any other failure raises, so the C file is made next run (DECISIONS2 1). It reads
records of schema 1 (stage 2), 2 (stage 3, with the held set) and 3 (with the A that C reads); a
record of schema 2 or 3 whose held or inside list is not a list of its own rows, or that has no
gate, does not read. A file made since `serving.reads_from` with no `reads` for it, or with an
active district missing from them, makes no C: it is asked for again and given up two days after
the issue, as any C that does not compute. The C file gains a `pass` block with one verdict:

- `none`: no record of this file (a 404, or a record of another file, its `generated_at` compared
  as a time), or one that holds the reads alone (its `cause` says the pass made no C of its own);
- `not_ready`: the pass's read was not ready;
- `explained`: the record is of another model (its `cause`);
- `unchecked`: the record's blend cycle cannot be read here now, and every leg that needs no blend
  read passed (the steps against what the record served and held, the evidence, the key bound and
  the gate's settings run before the cycle is read: a failure there is a `fault`);
- `compared`: C recomputed here from the record's own inputs (its fit by sha256, the A it read,
  its blend cycle read by this job's own reader, its phase, day and directory) equals the record's,
  with tolerance 0, as do A and the districts; snow and ice agree to the stored rounding (input
  parity);
- `fault`, with its rows (`k`, `a`, `c`, `c_job`): another day, phase or directory (its stamp,
  and its content digest, which the record names `content`, where both sides know one); a fit
  unknown or newer than the file could have had; a newer cycle; a district in one set only;
  another A or C; snow or ice beyond the rounding; a served cell whose C is not A with no step,
  or a step that is not the record's C (T-N2); a file that served C with no record. Stage 3 adds:
  a schema-1 record that says C was served (only stage-2 code writes one, and it served C on the
  whole country); a step on a row the record holds at A; a row the record does not hold in a state
  under the evidence gate by the record's own fit (its `state_days` under 3, or its `state_neff`
  missing or under 20; every row with no in-season fit), or over the key bound; and a gate under
  the job's own settings (`least`'s days or effective count lower, or its key bound higher; each leg
is the pass's own predicate, so a count, key or bound that is not a number fails it). A held
  row's C is still compared with `c_job`; with no step it is no fault. A day that starts at the cold
  start (docs/predict.md, "Where an extreme cold warning day starts") is read the same way: no step
  is expected there, and one is a fault. A very cold morning with no such warning (`cold_morning`) is no
  day of C at all, even where it names a snow alert: neither side has a row of it. The pass's other verdicts
  (each state's own clauses, `district_max`) need its serving model, so the job carries them for
  the board and never trusts them for scoring.

The C file's `c` is what the public saw wherever the record of that file says C was served,
whatever the verdict (the step's C on a cell with a step, else A, which C rounded to), else
`c_job`. Stage 3 (DECISIONS3): a file made while the job's own switch state said C (the newest
entry of `switch.json`'s history at or before the file's `generated_at` is a switch of the file's
winter, by its `through`: the pass refuses a switch of another winter) scores what it
showed on every row, whatever its record says or if it is missing (a 404, a record that does not
read, a record of another file, one that says A): the step's C where it has one, else A, held rows
included. Before a switch nothing changes: `c_job`, so the rule is still earned on the whole
country's C, as locked. One kind of day scores A on both sides, before a switch as after one: a day
that starts at the cold start, where no pass shows C. Its `c_job` and `a_read` are kept, so the fits
learn from it as before. A switch state that does not read makes no C file that run (the backfill
makes it next run). The `pass` block of a schema-2 record also counts its `held` rows and gives
each state's `[active, held at A, held inside a serving state, the pass's verdict]` (`states`). The score run puts the newest verdicts (day, issue, verdict, faults) in `switch.json`'s
`parity` and in the scoreboard's `parity` with their counts, causes and the newest faults' rows,
and warns on a fault. The pass serves C only while the newest 10 compared issues number at least 4, all within
the last 10 school days, with no fault (the parity gate). The scoreboard's `serving` is what the
newest issue's file served by its record, with `serving_why`, and its `note` says so when
`switch.json` says C and that issue served A.

Stage 3 adds to the scoreboard, display only: `where` (named apart from the evaluation's `hold`),
where the newest issue's pass would serve C (or serves it, once that issue served C): its rows kept
at A (`at_a`), and each state's active rows, rows at A, rows at A inside a serving state, the pass's
verdict, and the alert days, effective count and key of the file's own fit; `served_share`, the
rule's 8 measures of A and C on the scored rows of the states that would serve with their share of
the rows and of the schools, on every finished day (final for the rule; the rule itself counts only
through its checked-through day, so a final day past an open one is in the share first); and
`moved_last6`, the rows of the newest 6 closing storms (the revert's window) split by what each file
was made under (the switch history at its `generated_at`, as scored above): `under_a`, files made
with the switch off, scored on `c_job`, which no one saw, with the rows where it is not A
(`differ`), and `under_c`, files made with it on, scored on what each showed, with the rows whose
published chance carried the step (`moved`), each with its storms. The admin's section on the test
version shows them under "Where the test version would have been shown", which says "Where the test
version was shown" once that issue served C, with the issue's day under it (it is the newest that
lists its states, so it can be older than the newest issue). Until then the words that change at
that point say "would": the title, the count kept on the site's usual chance and its column, the
column kept inside a state that would have shown it, a serving state's verdict, the measures'
heading and the line saying no such state has a scored row yet. They are the newest record's, so
they never say what the site shows now: the first tile does. The measures' heading ends "on every
finished day", so its rows and shares are not read as the rule's, which stop at the checked-through
day (the section's intro says it is scored "up to the checked-through day"). The where block's intro
states the rule itself ("can be shown only in a state with ..."), a held state's verdict is the
pass's own reason, in words, either way, and the other headings, the share tiles and the revert
window's lines say neither. It says "moved" only of the `under_c` rows. The switch proves C on the
whole country and serves it on a part: with every state live at one key, the states that would serve
hold 10.8% of the alert days of the districts that can take C at key 0 and 36.8% at -0.5 (14.9% and
41.6% of A's expected closed days there; the truth critique's looser reading, which served more
states, gave 18.2% and 44.0%), and Missouri, whose two closing storms the rule needs, serves up to a
key of -0.15 and is held from -0.10 on (its advisory mean 1.02 over 1; scanned in steps of 0.05).
The switch proves no single state. After a switch the revert scores what was published (above): on
every held row C equals A, so the revert's margin comes from the served states' rows alone, and
storms from before the switch in its window still score the whole country's `c_job` (the board's
`under_a`).

On every board A stays A's chain: `served.ours_on` takes a trial step off (its points and its
late start) before scoring "ours", so the pairs' A, the live board, the leaderboard's A and the C
files' `a` are the chance without the test step whatever was served. (`a_read`, the A that C reads,
is on no board and in no rule: it is C's input alone.)

### A and C on the same rows

**Warning (Dec 23, 2026): the locked rule reads the old choice of days.** Its rows take every
closing and almost no quiet day ("The fair board" above), so C's lead on its Brier score, log loss,
calibration error and both ranges of the gain is no evidence that C is better, and a revert would be
slow for the same reason. The rule and its state are not changed. If it ever reads "met" while the
fair board does not show C better, nothing switches ("The fair key" below), and the kill switch
(`serve: off`) stays the owner's to use.

**It no longer forgets.** Until Dec 23, 2026 the trial lost a day's closings about six weeks after
it, so the rule, which asks for 8 closing storms over the season, counted about the last six weeks
only. A day the host lets go of now keeps its rows ("A day the host lets go of keeps its rows",
above).

The rows (DECISIONS 1): every active district-issue of a C file of a finished day whose district has
a known outcome by the board's own truth rule: all districts on the blend's grid with a C value, not
only the competitor's ZIP code rows. `y` is 1 for no school and 0 for open or delayed, weighted by
the district's eligible schools (school-days). On a day of the directory edition in use the outcome
comes from the day's timeline, each district found by its LEAID (so a C file of an earlier edition
still reads); on a day over in an earlier edition, or one the host has let go of, from the board's
kept rows of that issue, where the C file is of their edition too. State, region, Missouri rows and
keys come only from the C file's LEAID (L-B4, L-N5), so a directory deploy moves no storm, key or
rule.

**Storms** (DECISIONS 5): the storm dates of a NOAA climate region are the days a C file holds an
active district of a state in it, at either issue, with or without an outcome (Addendum 1.4),
given-up days included (Addendum 2.3). Dates at most one calendar day apart make one region storm,
`region:first-date`; a weekday with no C file at an issue is unknown, not calm, so a storm bridges
it, and a weekend still splits. A **closing** storm has at least 3 closed district-days, unique by
(LEAID, day); a **Missouri closing storm** at least 3 closed Missouri district-days (Addendum 1.3).

**The 8 measures**, for A and C on those rows: AUC, Brier, ECE (the calibration module's own bins
and ECE, `calibration.py`), precision at 50%, false alarms at A's recall (C's open-school weight at
the highest threshold reaching A's recall at 50%, against A's false alarms at 50%: Addendum 2.2),
precision at 90% and at 99% (a chance within 1e-9 under a threshold counts on it), and log loss
(held to 1% to 99%), each with its calls' weight. "Beats" is strict. A measure neither has is
neutral; one C alone lacks blocks; one A alone lacks passes only at the owner's ship bar
(precision at 50% 0.90, at 90% 0.96, at 99% 0.98; false alarms with A's recall 0 are neutral).
B is scored in its own block, on the board's own rows (the winter board's school-day rows of
issues with a C file, on storm dates), with C there the file's C on its active districts and A
elsewhere.

**The Brier gain**, Brier(A) less Brier(C), with its 90% ranges from 1,000 resamples (seed
20261209) of whole region storms and of whole days (`score.margin_interval`'s form). **Missouri**:
its rows, closed district-days, closing storms and Brier for A and C. Since Dec 15 a Missouri
district's advisory, snow warning and cold days start from Missouri's own record, and its ice
storm and blizzard warning days no lower than the record's advisory days (docs/predict.md,
"Missouri's alert days from its own record"); their base is a `state_record` that names the alert
or the weather, which `trial.active_of` reads as a class day (`trial.alert_base`, the lead's
ruling of Dec 15, option A), with A the record's chance as served. So Missouri's rows and closing
storms, and the rule's Missouri clauses, read the same days as before; only A on them moved. **The last 6**: the newest 6
closing region storms by first day, and the Brier of A and C on their rows.

### The rule (locked 2026-12-09, pre-registered)

The numbers are `rule:` in `pipeline/config/trial.yaml`, hashed alone into `TRIAL_RULE_SHA256`
(a test holds it). Its reference implementation is the second stage-1 review's `rule2.py`; its 39
judged scenarios and two settled forks are the tests (`tests/competitor/test_trial_switch.py`).

- **Checked through** (L-B5, Addendum 1.5): the newest weekday from `trial.start` such that every
  weekday up to it is final (its timeline final, each issue's C file made and read, or skipped) or
  given up (still not final 72 hours after it ended: never scored, its rows still give storm
  dates). A weekday not yet final holds the evaluation there; a listed C file that did not read,
  on a weekday before the first one still open, means no decision that run (Addendum 2.4, as the
  reference reads it: an unread file past that weekday is past the checked-through day, so it
  changes no row of a decision, and the run still decides through that day). The rule is
  evaluated once per new checked-through day, on that day's winter.
- **A to C** when all of these hold: 8 or more closing region storms, 300 or more closed
  district-days and 2 or more Missouri closing storms; C beats A on all 8 measures; the low end of
  both 90% ranges of the Brier gain is above 0; C's Brier on Missouri is no worse than A's (1e-12
  slack); C's Brier is no worse than A's over the newest 6 closing storms. They must hold at two
  evaluations, the second with a closing region storm whose first date is after the first's
  checked-through day; a failing evaluation between them clears the first (Addendum 1.2).
- **C to A** when C's Brier is above A's over the newest 6 closing region storms (either side of
  the switch). No switch again after a revert this winter; a new winter starts fresh.
- **A changed rule** (its sha256) **or a changed C** (`model:` or `trial.json`) starts a fresh
  state: served A, the history kept, with one entry saying so.
- **The kill switch** is `serve:` in `config/trial.yaml`, outside every hash: `off` never serves
  C whatever `switch.json` says. The pass reads it at its run's start and on every pass at its
  branch head (the job's own token, `contents: read`), so a config commit saying `off` serves A
  from the next pass; it needs no pin change. A YAML `off` written bare (read as false) is read as
  `off`.

### The fair key (amendment of Dec 23, 2026)

Made on Dec 23, 2026, before any day after Dec 17 was scored, so before any day the key reads. **It
can only hold C back or send it back: C is served only where the locked rule alone would serve it.**
The rule, its numbers and its sha256 are as they were locked, and it is evaluated as before. The key
stands beside it, outside its hash (`fair.fair_key`, `trial_switch.advance`).

Why: the rule's rows take every closing and few quiet days, so C can meet it by saying higher
chances (the warning under "A and C on the same rows"). The fair board picks its districts before
the day.

**The days it reads.** The fair board's `trial` rows by the fair choice, of the days after Dec 22,
2026 (`fair.A_CHANGED`: from then on A has today's levels), and of those after `own_part.a_changed` in
`config/predict.yaml` where that is later: Jan 3, 2027, the day before each district's own history was
first served, or the last day that had it or a state's own level once one is taken back
(docs/predict.md); up to the rule's checked-through day and in its winter.

- **A to C** happens only at an evaluation where the rule's own two looks have decided it, the rule
  holds in full, and the fair board agrees: those rows rest on 5 storms or more with 3 or more
  closed district-days, and the low end of the 90% range over storms of A's Brier less C's is above
  0.
- **When the rule decides and the fair board does not agree**, nothing switches. The rule's two
  looks are done and not asked again: the decision stands, and `switch.json` says since which day
  (`held_back`). It is carried out at the first evaluation where the fair board agrees and the rule
  still holds. The run's log and the admin's section on it say "the rule is met, the fair board does
  not agree yet", with what it has and what it needs, or that the rule was met and is not now.
- **A decision held back ends where C would have gone back.** If C's Brier rises above A's over the
  rule's newest 6 closing storms meanwhile, the locked rule alone would have reverted and not
  switched again that winter, so the decision is dropped for the winter (the history says
  `dropped`).
- **C to A** happens when the locked revert fires, or when C's Brier is above A's over the newest 6
  closing storms of those fair rows (fewer while there are fewer). Then no switch again that winter,
  as after any revert.
- **Missing, unreadable or too few never agrees**, and never sends C back: a run in which the fair
  board could not be scored holds a switch, and leaves C to the locked revert.

`switch.json` holds the rule's and C's sha256, the winter, what it serves, the checked-through day,
the first hold's day, whether it reverted, the day a switch has been held back since (`held_back`,
only while one is), and the history (each switch, revert or dropped decision with the rule's numbers
and the fair key's, each fresh start). A reader that does not know `held_back` reads the rest as
before, so a predict run on an earlier commit serves what `served` says; an earlier commit's score
run would ask the locked rule alone, but the job always runs the branch's head. **Before any
rollback of this amendment set the kill switch to `off`**: the older code would carry out a switch
held back here by the locked rule alone, and C would then stay until a revert. `switch.json` is the
job's alone (the workflow runs one at a time), idempotent (the same rows and state give the same
decision; a run with nothing new writes nothing), and a recorded decision is never undone by
rescoring: only a revert, the rule's or the fair key's, moves it back. One that does not read is
left as it is, with no decision. A switch, a revert or a dropped decision prints one `::warning::`
line in the run's log; no issue and no permission change (DECISIONS 9): the lead's heartbeat reads
`switch.json` from the live host and posts the notice.

**Counts out of reach this winter.** On Dec 9 the live winter board held about 10 closed
district-days on 25 days and no Missouri row. The counts stand as written (DECISIONS 1): if they are
still out of reach late in the winter, that is reported to the owner, not changed.

**Runtime.** On a synthetic end of winter (204 C files, 302,632 active district-issues, 60 storm
days of 4,000 districts) the trial's part of `competitor score` took 5.3 s a run with nothing new
and 38 s with a backlog of 60 fits at once (the run's line `competitor: trial: scored in ...`),
reading the files from disk; the C files' reads from the public copy add about 17 MB. Since Dec 23,
2026 the trial's part works out the fair board too, once a run: 2.0 s in place of 0.7 s on the live
host's files of that day (the whole score run 8.7 s from disk; in the job it took 31 s to 2 minutes
that day, most of it reads). The step's limit is 8 minutes.
