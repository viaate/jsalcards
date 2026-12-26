# Flights

Flights is Snowlight's second mode: the chance a US departure is cancelled or leaves 45 or more
minutes late, by airport and time of day, for today and the next two days. This page covers the
data and the model (piece FL-1). The code is `pipeline/snowlight/flights/`; the files it
publishes are described in `pipeline/snowlight/schemas/flights.py` and `schemas/flights-*.schema.json`.

## Sources

All public, free, with no key or sign-up. Raw downloads stay in RAM (`/dev/shm/flights`) and are
never committed.

| what | where | used for |
| --- | --- | --- |
| Every scheduled domestic flight of the reporting carriers, 2015 on | BTS On-Time Reporting monthly files | outcomes, usual rates, own records, usual flights |
| Forecast weather by airport, 00Z runs, mid 2020 on, and the two newest 00Z runs live | NBM station text (NBS) in the public NBM bucket on AWS | the model's inputs, history and live alike |
| The same forecast, 00Z runs from 2018-11-07 to 2020-02-25 | IEM's copy of the NBS (`mos.py`, model NBS), read into the bulletin's rows (`nbs_iem`) | read and checked, not fitted: the validation year did not keep them (below) |
| Hourly airport weather reports, 2015 on | IEM ASOS archive | the weather kinds of each airport's own record |
| Airport stations, time zones, NWS offices and zones | IEM station tables | the airports table |
| Airport names and four-letter codes | OurAirports | the airports table |
| Ground stops, ground delays, delays, closures | FAA airport status | live only |
| Active alerts | NWS alerts | live only |
| Latest weather reports and TAFs | aviationweather.gov caches | live, and the archive |

One request at a time per host, a plain User-Agent with no personal details, a few tries with
pauses on errors, and every download skipped when it is already kept.

## The airports

`pipeline/data/flights/airports.json`: every airport with BTS departures in the last 12 posted
months that has a weather station (359 today; Saipan has none in the station tables), with its
station, location, time zone, NWS office, forecast zone and county, and departures per day.
Palm Beach changed its code from PBI to DJT in August 2026: its history under PBI is read as DJT,
and its forecast station is still KPBI.

The forecast zone and county are the ones the NWS alerts name now, read from the NWS itself
(`snowlight.flights.zones`): the public forecast zone the airport's point lies in, else, where no
public zone holds it (Kotzebue's spit), the public zone the NWS gives its weather station, and
the county of the point. The IEM station tables gave 123 airports a zone the NWS has retired or a
fire weather zone (SLC UTZ478, ANC AKZ101, LAX CAZ241), so alerts there never matched: OME and
BET were under winter alerts on Nov 30 2026 that the page did not show. To read them again, from
`pipeline/`: `uv run python -m snowlight.flights.zones --write` (one request at a time, about 5
minutes; it prints each code it changed). The Dec 5 2026 run changed 133 zones and 12 counties,
and every airport now has a public forecast zone.

## Blocks

A day has five local blocks: early 5-9, morning 9-12, afternoon 12-17, evening 17-21, night
21-5. The night block belongs to the day it starts on.

The airport panel lists only the blocks still to come. Its big number is a value one block holds:
the cancel chance every block left shows, or else the top one, compared by the whole percent
shown (so 0.4% and 0% tie as "<1%"), with every block that ties at the top named by its hours
("noon to 5 am"). The delay row takes its top value the same way and names its blocks when they
are not the headline's. On today, a quiet first row says which blocks are already over. When
any number shown is the usual rate in whole or in part, one plain note right under the headline
says which, what the usual rate is, and that it is not a forecast, so it does not count the coming
weather or FAA delays; it shows on an old file too. The rough day chance shows only when it is a
forecast. Backup plans are ranked from forecasts only: a flight whose chance is the usual rate gets
no plans and no verdict, and a plan with a usual leg is left out.

## The model

For each airport and block, five targets: a departure is cancelled; a departure leaves 45+
minutes late; an arrival is cancelled; an arrival is 45+ minutes late; and per airport day, a
rough day (10% or more of departures cancelled, on days with 5 or more departures).

Inputs per block, from the NBS run: snow and ice amounts, the chance of snow, freezing rain and
thunder, wind, gust, visibility, ceiling and temperature, the snow and ice of the two blocks
before, the run's snow and ice from its first hour to the start of the block's day (a storm on
the days between the run and the block), the snow and thunder at ten big hubs, the airport's own
usual rate for that block and month, and the whole day's snow, ice and thunder from the same run.
And the weather that already came, known when the run is issued: the hours of falling snow
observed at the airport in the 24 hours before the run and in the 24 before those, and the hours
of freezing rain or ice pellets in the 48 hours before it (`obs.before_runs`, from the IEM
hourly reports; the live pass reads the same reports over the 49 hours before its runs, so the
history and the live pass count the same hours). So the day after a storm knows the storm.

The chance's inputs are the forecast, the usual rate and the hubs, and of the groups of inputs
(the whole-day ones, `day_*`; the run's snow and ice before the block's day, `pre_*`; the weather
that already came, `obs_*`), only those the validation year keeps (`train.choose_inputs`): a
group stays only when the Brier score on the validation year (the 12 months before the test
year, fitted on the rows before it) is lower with it than without it on every check (departures
cancelled, departures late and the rough day, lead 1). The test year never picks an input. The
model file lists the inputs it uses (`inputs`); the report says which groups stayed. The
groups kept are then scored together on the validation year, against every input and against the
same without the whole-day inputs (`train.validation_chosen`); the model is fitted on them only
when they are no worse than both on every check, else on the set that is (`train.confirm_inputs`). The weather
that already came is read either way: it decides which rows are the days after a storm (below).
D6 also names NWS alerts, the FAA programs of today and the airport's own record as inputs; they
are not in the model (the FAA programs have no history here, and the alerts and the record are
not tested yet), so the site shows the FAA state beside every chance and never a low chance
without it. Each target and lead class
has its own weighted binomial logistic regression (`model.fit`). The lead class counts days by
the airport's own calendar: lead 1 is the 00Z run issued the afternoon or evening before the
block's day, lead 2 and 3 one and two days earlier. A run issued on the block's own day is never
used, and only blocks a run covers whole (from 3 hours after it, ending by 72 hours) count: the
history and the live pass read exactly the same kind of row.

Every row's usual rate comes from the 3 years before its own 12-month period (the periods run
back from the test year, so a January 2025 row reads October 2021 to September 2024): no row's
usual rate holds its own outcome or anything after it. The window length (3 years, 5 years or
every year) is chosen on the validation year, the 12 months before the test year.

Three spans are left out of fitting and testing, because their cancellations were not weather
(`spans.NOT_WEATHER`): March 10 to June 7, 2020 (the COVID-19 collapse in flying: the national
cancelled share was 0.9% on March 10, over 5% from March 17 and above 2% to May 31), July 19-23,
2024 (the airline computer outage) and November 7-15, 2025 (the FAA's ordered flight cuts in the
shutdown). One airline's own days are left out of that airline's flights only, before they are
summed to airports (`spans.CARRIER_NOT_WEATHER`): Southwest from December 24 to 31, 2022 (its
meltdown: 44% to 78% of its flights cancelled from December 24 to 29 while the other airlines
were back to 1% to 16%). The same filter holds everywhere: the fit, the test, the usual rates, the
own records, the replays and the usual flights.

## The two winters before the bucket

IEM keeps the same NBS run by run from 2018-11-07; its 00Z runs end on 2020-02-25 (01Z after).
`nbs_iem.to_rows` reads them into the bulletin's own rows, element by element: the same numbers
for temperature, wind, gust, the chances and the snow and ice amounts; ceiling 888 (none) as the
bulletin's -88; 999 in any element as no value; visibility as tenths of a mile, IEM's whole miles
times 10 for the runs before 2020-02-20 (NBM 3.1: the median of every 00Z run is 9 to 15 through
2020-02-19 and 110 from 2020-02-21; there is no 00Z run on 2020-02-20). On the 00Z runs both
sources hold from 2026-10-01 to 2026-11-21 (359 stations, 18,309 runs, 421,107 rows), every
element is equal on every row. A run IEM lacks stays a hole.

They are not in the model. Fitted with them (`--first-run 2018-11-07`), the validation year's
departure-cancel Brier at lead 1 was 0.012140 against 0.012134 without them, and 629 heavy
departure block-days were said far too low against 616: both worse, so the step is reverted
(the lead's rule H3). In those winters the forecast gave snow in 6 to 7% of its 6-hour cells
against 13% in 2020-21 (an older NBM version); a version input is the next thing to try. The
code stays ready: with a first run before 2020-06-01 the fit reads them (`build.nbs_rows`,
`nbs-iem/` beside `nbs/`), and the monthly job fetches them once into its history cache through
the polite IEM client and publishes no refit until every station-winter is kept.

## The long history pull

`python -m snowlight.flights.pull iem|bts|status` (`flights.pull`) fetches the 20 years before the
bucket into RAM, re-runnable, one file at a time, each reduced and its raw body dropped. One IEM
queue, in order: the NBS overlap above, the two NBS winters, GFS MOS (MAV; AVN until 2003-12-16)
00Z from 2000-06-01, one station-year a request, then the hourly reports 2000 to 2014. IEM
requests are serial, and each waits at least 2 s (3 s from 13:00 to 01:00 UTC) after the last
reply ended. A busy reply (429, 5xx, "Too many requests", a dropped connection) or a body that is
not the table stretches the pause and waits the shared backoff: 60 s, doubled on each busy reply
whichever task got it, to 15 minutes, and halved only after 50 calm replies in a row; its end is
kept with the pace, so a restarted queue waits it out. A request the local agent proxy refused
never reached IEM: it leaves the pace and the backoff alone, and three in a row stop the queue
(exit 3) with that reason in the status. Five tasks failing in a row stop the queue. While the
live pass may be reading IEM (its `latest.json` 14.5 to 27 minutes old) no request goes. A hole (a
header-only reply) is asked once more a day later and noted as confirmed. The status file, written
at least once a minute through every wait, says whether each queue runs (its lock, pid, last
request, pause, backoff and its end) or why it stopped, "no table kept for N min" with the last
error once a running queue kept nothing for 15 minutes, and the hours left at the pace of the last
2 hours up to now ("unknown" when nothing was kept in them). `pull stuck iem` gives the pid of a
running queue that kept nothing for 30 minutes; the restart command replaces such a queue with a
fresh copy from its own shell. The BTS queue runs on its own hosts: PREZIP
2000-01 to 2014-12 and the Data Expo copy (Harvard Dataverse, CC0) for 1997-10 to 1999-12 (old
years keep `dep`, `arr`, `legs` and `places`). The Data Expo copy and PREZIP agree on flights and
cancels on every airport-day of 2000-01 to 2000-03 (17,956 airport-days).

## The held-out test and the gate

The test year is the newest 12 posted BTS months. It is never used to fit or to choose a
setting, and it sets no gate (the lead's ruling LR-H1, `train.fit_and_gate`): every gate below is
set on the validation year (the 12 months before the test year) by a fit on the years before it;
the model is then fitted on every year before the test year with those gates fixed, and the test
year scores the published choice once. An airport, target and lead with no rows in the
validation year is never published. For every airport, target and lead, the validation year
scores the Brier score per departure (or per day) against the airport's own usual rate. A chance
is published only where all of these hold (`model.passes`):

* skill above 0 (a lower Brier score than the usual rate), on the whole year and on each half
  of it (the even and the odd ISO weeks);
* at least 10 events in the validation year (2 rough days for the rough-day chance);
* expected events within 0.67 to 1.5 times what happened;
* where it said 20% or more, what happened was at least half of what it said: pooled, and in
  every reliability bin from 20% up that holds 2 or more block-days (days for the rough-day
  chance; the blocks of one storm day go together, so block-days are the units, not flights);
* heavy block-days said far too low stay rare: of the block-days with 30% or more of their
  flights cancelled (late, for the late chances; a day, for the rough day) and 10 flights or
  more, those whose chance was under a third of what happened are at most a quarter (one is
  always allowed);
* a high bin of a single block-day counts too when it has 30 flights or more: it fails when it
  saw under a quarter of the chance it said;
* no bin says too little: in every reliability bin from 2% up with 5 or more block-days and 5
  or more events, what happened is at most 1.5 times what it said; the same holds for the
  chances shown pooled over the airports that passed (a bin of a few block-days at each of many
  airports is what a reader sees at that chance), and where it does not, the airport with the
  most events over what it said in the failing bins is taken out, one at a time, until it holds
  (`model.drop_under_said`);
* the target and lead holds out of selection: the airports chosen on the even weeks, scored
  together on the odd weeks, and the reverse, have a skill of 1% or more. Under that no
  airport's chance is published for that target and lead.

The test year's own split-week figures (the airports its even weeks would choose, scored on its
odd weeks, and the reverse) stay in the report as a second view only; they set nothing.

The days after an observed storm (6 or more hours of falling snow or freezing rain in the 48
hours before the run) are held to their own test (the lead's ruling LR-F6): those rows at the
airports that passed, pooled, must have at least 50 events, a skill whose lower 90% bound (whole
days drawn again 1,000 times with a fixed seed, `model.skill_lower`) is above 0, be calibrated, have no bin from 2% up that saw over 1.5 times what it
said (5 or more block-days and events), and keep heavy block-days said far too low rare
(`model.after_storm_ok`). The same must hold out of selection: the airports the even ISO weeks
chose, scored on their odd-week rows after a storm, and the reverse, so the rows that chose an
airport never score its after-storm gate. Where either does not hold, every airport shows the
usual rate on such days
(the model file names the targets and leads that passed, `after_storm`). When the live pass
cannot read the reports before its runs, it cannot know whether a storm came, so every value is
the usual rate, except where the last file read them for the same run ("The live pass").

Where an airport's own gate fails, the rough-weather fallback (below) may still show the model's
chance on a block whose own forecast is strong wind, snow, ice or thunder. Everywhere else the
files give the usual rate with its `usual` bit set, and the site shows it as the usual rate,
never as a forecast. The report (`snowlight flights train --out DIR`, then
`DIR/heldout.md`) lists every airport and target, the pooled skill of the model, of what the
files show (as published) and out of selection, the usual rates' own score on the test year, the
same three with the non-weather spans put back, and the validation-year checks behind each input
group. A candidate (a span, an input group, a winter tried) is judged by
`train.gate_on_validation` alone, so choosing never scores the test year.

The usual rates are a dated average: each block's share over the window chosen on the
validation year, ending the day before the test year (non-weather spans left out). The live
files' usual rates come from the same model, so they average over the same days. The track
record says the window (`usual_first`, `usual_last`); the report sets the usual rates' expected
events against what the test year saw (in the test year ending Sep 2026 that year saw about 1.3
times the cancels the usual rates said, and about 1.15 times the late departures).

Chances are published in tenths of a percent (0 to 1000), so a small chance is never shown
as 0.

## Rough-weather fallback

Where an airport's own gate fails for a target and lead, the files may still show the model's
chance on a block whose own forecast names rough weather, in one of four bands gated alone
(`model.BANDS`, the thresholds of the page's reason lines, `live.WHY_RULES`): strong wind (a
gust of 35 kt or more), snow (0.5 in or a 50% chance), ice (0.01 in or a 20% chance of freezing
rain) and thunder (a 30% chance). The band gate (`train.band_gate`) runs inside every refit's
`fit_and_gate`, after the airport gates, on the same validation year and the same gating fit,
for the four block targets (never the rough day):

1. The pool: the band's validation-year rows at the airports whose own gate failed, the days
   after a storm left out unless the target and lead passed after a storm.
2. The guard, airport by airport on its own band rows (`train.band_choice`): at least 50 events
   on 10 distinct days or more (one big day is not a record; under it the airport keeps the
   usual rate in that band), then calibrated (0.67 to 1.5), no bin said too low and no high bin
   over said (`model.guard_ok`); an airport that fails keeps the usual rate in that band. Then,
   pooled over those left, `drop_under_said` takes out the airports with the most events over
   what they said in a bin said too low.
3. The pooled checks on the rows the band would show (`model.band_ok`): the after-storm gate's
   (50 events or more, a skill whose day-bootstrap lower 90% bound is above 0, calibrated, no
   bin said too low, heavy block-days said far too low rare: the heavy check stays absolute) and
   the airport gate's over-said checks (no high bin over said, the high pool not under half of
   what it said).
4. The same out of selection: the guard and the drop chosen on the even ISO weeks, scored on
   the odd-week rows, and the reverse. Both must pass.
5. Leads 2 and 3 are tried only for a band that passed at lead 1. The bands that passed for a
   target and lead, together, must still have no bin said too low and heavy block-days said far
   too low rare on the rows any of them shows; while not, one band is dropped: where a bin
   fails, the band with the most events over what it said in the failing bins; where no bin
   fails but the heavy check does, the band with the most heavy block-days said far too low
   (under a third of what happened).

The model file names the bands kept and the airports each shows at (`fits[].fallback`; empty in
older files). `Model.shows` gives the model's chance where the airport passed, as before, or where
it failed and a band of the block's own forecast (`model.block_bands`) is kept for that target and
lead with the airport on its list (and after a storm only where the target and lead passed then).
The live pass, `train.block_chances` and `snowlight flights wind` read the same bands, so every file
and backtest shows what the live file shows. Such a block is a forecast: its `usual` bit is off, so
the page reads it as one: no Usual mark beside it, the hero says the cancel number is usual in part
where that number counts usual blocks too, a time named alone (the hub line names its riskiest time
left today) carries that block's own flag, so a fallback block there reads as a forecast, Best time
to fly can rank it, and the map's dot takes its level when that level is some or high risk (a low
forecast beside usual blocks keeps the dot hollow, as on any day the usual rate stands in part). An
airport that passes its own gate shows the same values with or without the fallback. No replay shows
a fallback (`replays.py` passes no bands). A trip alert reads the same bits: a leg gets a chance
alert only where the cancel and late values at both ends are forecasts, so a fallback block whose
late chance is still the usual rate gives "no forecast yet", as any usual value does. The track
record lists the airports and leads each target's bands show at (`fallback`) and each target's bands
kept (`tests[].fallback_bands`), so the record panel counts those chances as the record's, and says
under each target, naming only those bands, how the chances the fallback showed did in the test year
and out of selection (`fallback_units`, `fallback_skill`, `fallback_skill_confirmed`): "At other
airports in thunder: beat the usual rate by 3% (2% out of selection), on a year we had already
studied." The last words show only while the record's test year overlaps Oct 2024 to Sep 2026, the
months already read band by band (`data.ts` `testYearReadBefore`); a later refit's test year past
them was not, and its line ends at the brackets. Every refit's held-out report (`heldout.md`) prints
the band lines it chose on the validation year (`report.band_section`), with that year's dates, a
note when it overlaps those months (`report.READ_BEFORE`), and the airports its coverage guard kept
off every band's list, so its choice can be read before it goes live.

Each refit sets its own bands on its own validation year and never carries them over. Its band gate
has the one-off's coverage guard too (`build.thin_airports`): an airport whose weather station's
hourly reports hold a month under 90% of its hours, from the month before the first run to the
newest BTS month, never enters a band's pool, so it keeps the usual rate wherever its own gate
fails. The refit has no flip stop: its own gates are the ones it publishes. The committed model's
bands would be set once by `snowlight flights fallback --raw RAW --model
pipeline/data/flights/model.json.gz --out OUT` (`flights.fallback`), since its own history was lost
(on Nov 29 2026 that run stopped at the flip check and set none; see below): the history fetched
again, the gating fit run again with the committed inputs and the 3-year usual window pinned (a
usual rate that differs by a tenth of a percent stops it), its airport gates set against the
committed ones (flips over 5% of the bits passing in either stop it), and the band gate set on the
validation year with the pool from the committed model's failed gates. Only `fits[].fallback`
changes in the model file. `OUT/fallback.md` gives every band's lines, the flips, the airports left
out and why each gate failed (`model.why_not`, plus the target out of selection and the pooled
drop), the six East Coast hubs first.

The run for the committed model (Nov 29 2026) read BTS 2015-01 to 2026-09 and the NBS runs from
2020-06-01 fetched again. The hourly reports come from two sources, one per station-hour: NOAA's
ISD (FL-1b's reader, `isd.py`, fetched again into a separate copy, since the FL-1b store holds
2000 to 2014 only), and NCEI's LCD (the same METAR text; the wind lane's flags, 319 stations).
The open-data bucket's 2025 ISD files end on different days per station: 262 stations on
2025-08-27 (the last report at 00Z to 09Z, most at 04Z or 05Z) and 96 on Aug 24 to 26 (EWR's at
2025-08-25 12Z). Each station takes ISD up to its own last report and LCD from the next hour
(`fallback.own_ends`, `fallback.Seam`), so a station whose ISD ends early keeps the hours LCD
holds. From Aug 30 to most of Sep 2 2025 neither source holds reports, all but 14 station-hours
(Aug 30 has 14 from 2 stations, Sep 1 none, Sep 2 about a fifth of a day's). The 40 stations LCD
lacks, in Alaska, Hawaii and the territories among them, have no reports after their ISD end.
The model's inputs from the reports are observed snow and freezing rain, which late summer does
not bring to the airports kept. The committed fit read IEM's reports.

The coverage check read every month from 2020-05 to 2026-09 (`coverage.csv`, per station and month).
147 of the 359 airports have a month under 90% of its hours and were left out of the gating fit and
the pool; they keep their committed gates. By their first such month: 48 before the validation year
(BRW STT STX PSE BQN YAK WRG ADK among them), 11 in it to 2025-07, 59 in Aug or Sep 2025, and 29 in
the test year (stations LCD holds, with a month of its own reports under 90%, from 28% to just under
90%). Of the 59, 23 are stations LCD lacks: Alaska, Hawaii and the territories (ANC HNL SJU GUM JNU
among them) plus USA (Concord, NC), MQT and FCA, at 75% to 85% of Aug, losing every hour after their
own ISD end (Aug 25 to 27; DLG KOA LIH FCA MQT and USA from Aug 25). The other 36 hold LCD and lose
the gap (Aug 30 and 31 are 6% of August's hours, Sep 1 and most of Sep 2 about 6% of September's)
plus 32 hours to a whole month of their own: BRO and RIW hold no reports in Sep 2025, and DIK none
from Sep 12 to 23. EWR is kept: 693 of 744 hours in Aug 2025 (93%) and 663 of 720 in Sep (92%), and
so are JFK, LGA, PHL, BOS and DCA. The pinned usual rates equal the committed model's for every
airport, block and month.

On the 212 airports kept, the refit's gates flip at 221 of the 416 bits passing in either fit
(53%), so the run stopped there and the model file is unchanged: no band is published. The band
gate on that validation year alone kept one band, thunder for arrivals late at lead 1 (56
airports, DCA among them; the rows it would show had a skill of +1.9% with a lower bound of
+0.9%, and +2.5% with a lower bound of +1.4% out of selection); at lead 2 it failed out of
selection (a lower bound of -0.3%) and at lead 3 it failed too. Thunder for departures late at
lead 1 came next: the guard kept 39 airports (EWR among them) and the band failed its skill
bound (+0.6% with a lower bound of -0.6%, and one bin said too low out of selection). For the
cancel targets no airport met 50 events on 10 distinct days in strong wind, snow or ice, the six
included, and thunder failed its skill bound (+0.6% with a lower bound of -0.1% for departures,
+0.0% for arrivals). For late departures in strong wind EWR and RNO met that minimum and passed
the guard, and for late arrivals EWR did; both bands failed because out of selection had no
rows. So the files show the usual rate wherever an airport's own gate fails, at EWR, JFK, LGA,
PHL, BOS and DCA too, as before. The test year was not read for the fallback: nothing was
published for it to score. Had the run passed, the test year would score the model file on
every airport it serves, the left-out ones on their committed gates with no fallback, so the
track record's counts are the live file's.

## Each airport's own record

`flights/records/<code>.json` (the code in lower case, as every per-airport file name is): for
each weather kind (freezing rain, snow, thunder, low clouds and fog, strong wind), the airport's
matched days (days with a block of that weather with 3+ departures, and at least one other
airport in the same weather that day), the blocks and how many were bad (10%+ cancelled), the
share of its departures cancelled in those blocks, and its same-day peers' share: the other
airports in the same weather on the same days, each day's share weighted by the airport's own
departures that day, so a line of only storm days is held to its peers' storm days and never to
their mild ones (the lead's ruling LR-F1).

The test counts days, not flights or blocks, since cancels come in clusters (a whole bank goes on
one day, none on the next), and it holds under its own null (the lead's ruling LR-F5). A matched
day counts toward the test only when the airport's departures that day times its peers' share
that day are at least 1 (one cancel expected); on fewer, one cancel or none crosses the lines by
luck, so those days stay in the plain numbers only. On each counted day the airport's share is set
against its peers' that day: WORSE when it is at least 2 points above and at least 1.5 times
theirs, BETTER the other way round, else a tie, dropped. The file gives both day counts. A verdict
needs, all the same way: at least 8 untied counted days; the number of BETTER among them far from
its exact law had the airport cancelled at its peers' share each day (each day's own chance of
BETTER given untied at the peers' share, never 1 in 2), two-sided under 1 time in 20 by luck; its
cancels over all matched days far from what its peers' same-day shares give at its departures,
two-sided under 1 time in 20, with the spread the larger of the line's own day-to-day spread and
the clustered spread at the peers' shares; and the pooled shares over the matched days at
least 1.25 times apart, as computed and as published (per mille). Both day tests read each day
with the day clustering of cancels: a day's share at an airport moves with its own storm far more
than independent departures would (on the 2015 to 2026 lines, about 3 for the beta concentration;
a binomial day test there says LONGER by luck up to 6% of the time). Each weather kind's clustering
is the larger of the median of its lines' own moment estimates against their peers' same-day
shares (so a few big lines never set it low for the many small ones) and the pooled estimate over
all their days (where the hubs, whose banks go together on a storm day, weigh most)
(`records.line_clustering`, `records.day_clustering`; the group's lines pooled when a kind has
under 5). Each day's chances of WORSE and BETTER, and the spread of the pooled cancels, are
the beta-binomial's at that clustering (R6-S1). WORSE: cancels sooner than
most; BETTER: holds out longer than most. Otherwise there is no verdict and the box gives the
numbers alone; a record like the others' gets
no words. An airport that sees a weather kind only on big storm days is held to its peers on those
same storm days, never to the others' mild days. The non-weather spans (see the model) are never
counted. Each carrier is held the same way to the other carriers at the same airport in the same
weather blocks on the same day; a carrier with no verdict in any weather is left out of the file.

## Usual flights

`flights/routes/<code>.json`: every flight number that flew from the airport in the newest posted
month, and in this month and next month a year before, with its route, times, weekdays, days
flown, cancellations and late departures (the days of a non-weather span left out). One-offs
(fewer than 2 days) are left out. They are
what usually flies, never a claim that a flight is on sale.

## The live pass

`snowlight flights live --host github`, run about every 20 minutes by the live loop below
(`.github/workflows/flights-live.yml`). A pass:

1. reads the two newest 00Z NBS runs out (the only runs the test scored), the FAA status, the
   NWS alerts, the weather reports and the hourly reports of the 49 hours before the runs, each
   on its own: any failure of one (a refused request, a body that does not read) leaves that one
   not read and the pass goes on. Each request waits 20 s at most per step, one address with its
   two tries and all of its answer takes 75 s at most (so a slow host leaves time for the
   others), and nothing runs past the pass's end, whatever a host does (`snowlight/bounded.py`).
   The pass asks for nothing more after 6 minutes (what was read by then is written, the rest is
   not read);
2. computes every airport's chances for today and the next two days: each day from the newest
   run that covers it at lead 1 to 3, every block of the day from that one run (`runs` names it
   per day); a newer run never mixes its partial rows into a day; a block that is over, or that
   the run does not cover whole, has no value;
3. writes `v1/flights/live/slot-N.json` (three slots taken in turn) and
   `v1/flights/latest.json` naming it, in one write.

A slot file is rewritten in turn, so a reader takes it as current only when its `stamp` is the
one `latest.json` names; any other stamp is an older pass (a cached copy) and is stale.

Every part carries its time: `run` (and each day's `runs`), `programs_at`, `alerts_at`,
`weather_at`, `observed_at` (the newest hour of the observed reports), or `None` when it could
not be read. An airport whose own observed reports end more than 3 hours before the newest run
shows the usual rate. The hours a run needs were over when it was issued, so when the observed
reports cannot be read the pass reads back the file `latest.json` names and keeps its values,
usual marks and reasons (`live.Pass.earlier`) for each airport day with the same date, the same
run and the same model file (`fit`); `observed_at` is then that file's, while a forecast is left
among them; once every value is the usual rate nothing is kept, reasons included, and it is `None`. A day of a newer run, or
any day after a refit, shows the usual rate until the reports can be read again, and the pass
log counts the days kept. A value outside the file's range (a visibility over 100 miles, a gust over
200 knots, a delay over a day, `nan` or `inf`) is read as no value. Every source time is read
against the pass's clock, from 7 days before it to 10 minutes after it (`inputs.on_clock`): a
weather report off the clock is left out (it never hides the real newest one), an FAA status or
alert list whose update time is off the clock is not read, and an observed hour after the newest
run is left out before the per-airport check, so a lagging station is never marked fresh. An
observed row whose time does not read is that row's alone. Each source's line in the pass log
counts the values read as none and the times left out. An airport whose entry does not fit the
file as written and read back shows its marked usual rate (`live.Pass._entry`) with its FAA
programs, alerts and report as read, each kept on its own guard; a part that does not fit is
`None` (not read for that airport), never an empty list under a set `programs_at` or
`alerts_at`. An airport's `programs` or `alerts` is `None` whenever that source was not read; an
empty list means none in effect when read. A source time that does not fit the file leaves that
source alone as not read, in the file and at every airport; when the run's or the observed
reports' time does not fit, or the file itself does not, every airport shows its usual rate with
every source as not read. An airport whose usual rate cannot be written either is left out of
that pass alone. None of these stops the pass. A source time a few minutes after the pass (a
source clock ahead, within the 10 minutes allowed) is published as the pass's time, so no time
in the file is after `generated_at`.
A pass writes the slot after the one `latest.json` names (read back from the host), so two
passes in a row never share a slot. With neither the forecast nor the FAA status
read, nothing is written (exit 3) and the page grays the old file by its age. FAA programs older
than 30 minutes are not live. An FAA program's reason is published as its kind (weather, volume,
equipment, runway, other); its end time is read from the FAA's own form (`8:00 pm EST`, or a
UTC time), and a form that does not read gives no end time. The FAA's closure list holds notice
text, and a closure is published only when it closes the airport itself to airline flights now
(`inputs.closes_to_airlines`): "AD AP CLSD", closed to every flight, or closed to scheduled, air
carrier or passenger flights by name. "CLSD TO <traffic>" closes it to that traffic alone, the
traffic ending at its exception ("EXC", "EXCEPTING", "WITH THE EXCEPTION OF", "WITH EXCEPTION OF",
"WITH THE FOLLOWING EXCEPTIONS"), what it includes ("TO ALL ACFT INCLUDING HEL" is every flight),
its reason ("DUE", "FOR"), whom to call ("CTC"), its work ("WIP"), a clearance ("WITHOUT PPR",
"WITHOUT PRIOR APPROVAL", "WITHOUT AMGR APPROVAL", "WITHOUT FAA APPROVAL", read as "EXC PPR"), its
hours, its dates or the sentence's end ("TO ALL ACFT SNOW REMOVAL. TRANSIENT ACFT CTC FBO" is every
flight); "WITH NO EXCEPTIONS" is none. What flights come for after "FOR" is their kind, not a
reason, where it ends the traffic: "TO ALL ACFT FOR TNG", "FOR PATTERN WORK", "FOR TNG AND PATTERN
WORK", "FOR PARKING" and "FOR HIRE" are those flights alone ("for hire", which reads either way, is
left open), up to the notice's or a sentence's end, an exception, a clearance, whom to call or its
hours ("FOR TNG EXC SKED ACR", "FOR TNG DLY 0200-1000"); with other words after it, it begins the
reason ("FOR TRAINING EXERCISE", "FOR PRACTICE AIRSHOW", "FOR PARKING LOT CONSTRUCTION" are closed).
Traffic named with no "TO" ("CLSD TRANSIENT ACFT", "CLSD FOR HEL OPS", "CLSD ACFT MORE THAN 12500
LBS") is read as after "TO" where it names aircraft of a narrower kind or a size and ends with them,
or with only a size, how they fly or what they come for after them ("CLSD GA ACFT ARR AND DEP",
"CLSD TRANSIENT ACFT FOR PARKING"), before its first comma (unless the words before it are kinds
alone, a list: "CLSD TRANSIENT, GA AND MIL ACFT"); any other words there are the closure's reason
("CLSD FOR SNOW REMOVAL", "CLSD FOR MIL EXERCISE", "CLSD SNOW REMOVAL, GA ACFT CTC FBO", "CLSD SNOW
REMOVAL. ACFT OVER 12500 LBS PPR", "CLSD HEL CRASH ON RWY", "CLSD MIL ACFT ACTIVITY" and "CLSD
MEDEVAC HEL ONLY" are closed); air carriers are aircraft ("CLSD NON SKED ACR" is left out). Each of
its items ("AND", "&") is closed, so it counts when one item is every flight or airline flights and
names no narrower kind ("TO ALL CIV AND MIL ACFT", "TO SKED AND NON SKED ACFT", "TO ALL CARGO AND
PSGR OPS"). An item is read in full: a later item that is only a word for flights or for how they
fly takes the kind before it ("TO MIL ARR AND DEP", "TO GA ARR AND DEP", "TO TRANSIENT VFR AND IFR
ACFT" are those flights alone; "TO ARR AND DEP" and "TO VFR AND IFR ACFT", with no kind before them,
and "TO HEL AND ALL ACFT", with its own "ALL", are every flight), a class by itself before "AND"
takes the last item's aircraft ("TO CIV AND MIL ACFT" and "TO FIXED WING AND ROTARY WING ACFT" are
every flight, "TO ALL CIV AND MIL HEL" helicopters alone), and a size after the last item is every
item's ("TO ALL CIV AND MIL ACFT OVER 12500LBS", "TO ARR AND DEP ACFT MORE THAN 12500LBS" are
aircraft of that size alone). An item that starts with words for every flight ("TO ALL", "TO ALL
ACFT", "TO ACFT", every civil, non-military, fixed-wing, jet or domestic aircraft, "TO ARR", "TO ARR
AND DEP", "TO ARR/DEP", "TO ALL TKOF AND LDG", "TO ALL INBOUND ACFT" and "TO DEPARTING ACFT" as "TO
ARR" and "TO DEP" are, "TO TKOF" and "TO ALL LDG" as "TO DEP" and "TO ARR" are, "TO IFR OPS", "TO
ALL IFR/VFR OPS", "TO NON PPR ACFT" as "WITHOUT PPR" is, "TO ALL AIR TRAFFIC", "TO ALL CIV AIR
TRAFFIC", "TO ALL TYPES OF ACFT", "TO NON-EMERGENCY ACFT", "TO GA AND ALL OTHER ACFT") is every
flight whatever follows ("TO ALL ACFT AND VEH", "TO ALL ACFT SNOW REMOVAL", "TO ALL ACFT COORD WITH
AMGR", "TO ALL ACFT IN CONJUNCTION WITH VIP MOVEMENT", "TO ALL ACFT WITH PPR REQUIRED", "TO ALL ACFT
OF ANY TYPE", and something out of service, "TO ALL ACFT RWY EDGE LIGHT OTS", "TO ALL ACFT ARFF
INDEX NOT AVBL"), unless what follows narrows it. So "CLSD TO V-22 VTOL", "CLSD TO F-35 VTOL" (HNL,
Nov 26 to Dec 29 2026) and "CLSD TO NON SKED TRANSIENT GA ACFT" are left out, as is any item that
names a narrower kind (non-scheduled however written, "UN-SKED" too, transient, general aviation,
charter, private, business, air taxi, Part 91, cargo, international, military, rotorcraft or rotary
wing, drones, piston, turboprop or single-engine aircraft, VFR alone, training, pattern work, air
tours, flights diverted from elsewhere ("TO ACR DIV") and the like), with "ALL" or not ("CLSD TO ALL
HEL", "CLSD TO ALL PART 91 OPS", "CLSD TO NON SKED ACR OPS"), a kind of aircraft between "ALL" and the word for them ("TO ALL BUSINESS JET ACFT",
as "TO BUSINESS JET ACFT" is), or aircraft of a size, weight, type or condition ("TO ACFT WINGSPAN
MORE THAN 118FT", "TO ACFT 12500LBS AND ABV", "TO ALL HEAVY ACFT", "TO ALL A380 ACFT", "TO ALL F-35
OPS", "TO ACR ACFT WITH WINGSPAN GREATER THAN 171FT", "TO ACFT WITH ..."; never a runway's or a
taxiway's name, "ON RWY09", "ON TWY B12"; a fire index of B or more, "ARFF INDEX B OR HIGHER", and
passenger seats from 31 or fewer up, "WITH MORE THAN 30 PSGR SEATS", are nearly every airline flight
and count, while a larger count, "TO SKED ACR WITH MORE THAN 50 PSGR SEATS", is a size: regional
airline flights still fly). An exception for airline flights ("EXC SKED", "EXC SKED ACR AND MIL",
"EXC SKED NON SKED AND MIL ACFT"), for a whole they belong to and nothing more ("EXC CIV ACFT", "EXC
NON MIL ACFT", "EXC IFR OPS"; never "EXC CIV MEDEVAC", "EXC CIVIL AIR PATROL" or "EXC CIV ACFT WITH
PPR"), for both ways of such a whole ("EXC IFR ARR AND DEP", "EXC LDG AND TKOF", on a runway too,
"EXC LDG AND TKOF ON RWY 09/27"; "EXC IFR ARR" alone leaves departures closed, as "TO DEP" is) or
for a runway ("RWY ALL CLSD EXC RWY 09/27") leaves it out; any other keeps it ("CLSD EXC PPR" is
closed to every flight not cleared in advance, and airline schedules do not fly on such a clearance;
nor on "EXC NON SKED ACR" or "EXC MIL"). Words that read either way are left open, as a wrong
"Airport closed" costs more than a missed one: "TO HEL AND ACFT" takes the helicopters' kind, as "TO
ALL TRANSIENT ACFT AND OPS" does, and "TO ALL TRANSIENT AND BASED ACFT" names no word for every
flight. One runway's closing is not the airport's, every runway's ("RWY ALL CLSD") is. The notice's
own span and its hours each day ("DLY 0500-1300", "0500-1300 DLY", UTC) must hold the pass's time.
Only those are read: hours with no word for each day ("1900-2100" alone may be each day or the
span's first and last day only), several hours, weekday lists and ranges ("SAT SUN 1900-2100",
"MON-FRI"), sunrise and night are not parsed, so such a closure cannot be placed against now and is
left out: a wrong "Airport closed" costs more than a missed one. An airport closed by several
notices is one program.

The model knows only the weather. During a known non-weather event (an airline's computer
outage, flight cuts the FAA orders) its chances say what the weather alone would do; the FAA
programs at each airport are then the only live sign of it. Such spans are left out of fitting
and testing, and the report shows the test with them put back.

Once a day, the first pass that has that day's 00Z run (before 06Z, still the evening before
across the US) keeps the day's snapshot in a write of its own, after the live files, so a failed
archive never stops them: `v1/flights/archive/NNN.json` (plain JSON; NNN is the day's number in
a ring of 30 days, so the published tree keeps the current files and at most 30 days of history
(the lead's ruling LR-F7), and a day's slot is rewritten 30 days later). BTS posts a month about
50 days after it ends, so the monthly job, every day it runs, copies the host's snapshots into
its history cache (`monthly.keep_archive`, kept 200 days) and scores from that copy; a day lost
from both before its month was scored is said with a warning and not scored. It holds the day, the published file, the usual rates behind tomorrow's values
(rounded as the published chances are), the FAA programs with their own reasons, the weather
reports and the TAFs as read, and validates against `schemas/flights-archive.schema.json` when
written and when read. A pass reads the slot back first and keeps no second snapshot of a day.

The host's tree is the site's, uploaded whole by every Schools deploy, so every Flights file has
a budget (`live.HOST_BUDGET`, 200 MB): the archive 150 MB, the live files 1.5 MB, the monthly
build 40 MB (a larger build is not published), each held by a test.

## The waivers file

`v1/flights/waivers.json`, the airlines' free-change waivers the airport, flight and trips views
tell of (`web/src/modes/flights/data.ts`, waivers spec W2, W7, W8), is the waivers checker's: its
schema and its job are the waivers lane's, which has not landed. No job publishes it yet, and the
live pass does not write one: it has no waivers to say, and a file it wrote would be read as the
airlines' pages checked just now, every airline flying from the airport named as one we could
not check. So the page asks for it only in a build that says `VITE_WAIVERS=on`
(`data.ts` `WAIVERS_PUBLISHED`; every e2e build does, and serves one or none), and otherwise asks
for nothing and says nothing of waivers, as for a missing or old file, with no request for a
file that is not there. The commit that publishes the checker's file turns it on for the site.

## The live loop

`snowlight flights loop --until +300m` (`pipeline/snowlight/flights/loop.py`), the `live` job of
`.github/workflows/flights-live.yml`, keeps itself running all day the way the closings reader
does (live-read.yml): it runs a pass about every 20 minutes for 300 minutes, then the job
dispatches its successor (workflow_dispatch with the run's own token, naming the run in `after`).

- A pass starts only when `v1/flights/latest.json`, read from the live host's repository (the
  contents API, not the Pages cache, whose copy can be 10 minutes old; the Pages copy past its
  cache only when that read fails), is 15 minutes old or more, or missing or unreadable (a stamp
  more than a minute ahead of the clock reads as unreadable), and never sooner than 20 minutes
  after the loop's previous pass began. So two loops back to back keep the 20-minute rhythm.
- Each pass is a child process with a hard limit of 9 minutes, so a hang ends that pass and never
  the loop; the trip alerts (`snowlight notify flights`, docs/flights-trips.md) follow each pass
  that wrote, a child with a limit of 4 minutes. The pass's child never sees the Cloudflare
  secrets, the alerts' child never the live host's token.
- A pass that fails (exit 3: nothing written; 1: an error; 124: its time limit) is one warning
  annotation and the loop goes on to its next pass. The loop step fails only when no pass of the
  run wrote; the successor is dispatched either way, but not when the run is cancelled (cancel
  it, or disable the workflow, to stop the chain).
- If the successor cannot be dispatched (3 tries), one warning: the next start below begins the
  next loop.

What starts a run: its predecessor; the `*/20` schedule (GitHub fires it late and seldom on this
repository, so it is a backstop); every run of live-ingest.yml the owner's token started (workflow_run, requested;
GitHub does not fire it for the runs the loops' watches dispatch with a job's token: docs/live.md, "The reader", live-ingest without the timer); the
owner (workflow_dispatch); a push that changes the workflow file; and the closings reader
(below). The `check` job (a few
seconds, no checkout, the Actions API) ends a run quietly when another run's `live` job is not
completed, the predecessor named in `after` excepted; a push, or a check that failed, always
goes on. The `live` job's concurrency group (`flights-live`, never cancelled) keeps one loop at a
time whatever the check saw, so there is never a second writer, and the loop holds no group of
live-ingest or live-read.

The two loops watch each other (docs/live.md, "The reader", has the whole rule). While the
`live` job's loop runs, `.github/scripts/cross-start.sh live-read.yml` checks the closings
reader at once (cut at 40 s, after the background watch has started) and then every 10 minutes
(in the background, from a step before the loop step; a step right after the loop step stops
it, on a cancel too), and the reader job checks this
workflow the same way. The loop step and the successor step are as before, and a loop never
starts its own workflow there.

- The other loop is dead only when none of its newest 100 runs on the default branch is active
  (queued, in progress, waiting, requested or pending; a run queued for more than 30 minutes is
  stranded and not counted) and the run that ended last ended 10 minutes ago or more in
  failure, timed_out, startup_failure or success, or is a stranded run (none while 2 or more
  stranded runs are listed: GitHub is then stranding new runs). 100 runs, not fewer: the
  owner's timer runs live-ingest about every 5 minutes, and each of its runs starts a run here
  (workflow_run, never for the watches' runs, above) that the `check` job ends in seconds, so 20
  runs reach back only about 100 minutes of a 300-minute loop. The run that ended
  last, not the newest created: the `check` job ends a start in seconds while a loop runs, and
  that quick success must not stand for the loop. Then one dispatch with `ref` alone (for this
  workflow: no `after`, so the `check` job runs in full and ends the run quietly if a loop
  runs). None while a dispatched run of that workflow was created less than 30 minutes ago
  (this holds across the watching loop's hand-offs), and none again for 30 minutes within one
  run of the watching loop. A dead loop so starts again at most about 20 minutes after its run
  ended (about 40 after its creation for a dispatched run that lasted under 20 minutes), while
  the other loop runs.
- A cancelled (or skipped) run that ended last starts nothing. A job cut by its
  `timeout-minutes` (345 here) also ends cancelled, so the watch does not restart a loop that
  hung that long; the schedule or live-ingest does. A disabled workflow is never dispatched:
  the check reads its state first (one notice per watch). Disabling the workflow is the way to
  stop the loop for good: after a cancel, the schedule or live-ingest begins the chain again.
- Each check is one log line of codes and counts; a failed list or dispatch is one notice, and
  the watch never fails a step or the job. Two watchers' starts at once can give two runs: the
  `check` job or the concurrency group still keeps one loop, so there is never a second writer.
- The `live` job also starts live-ingest.yml (the closing notifications) when the closings
  reader is not starting it: `.github/scripts/ingest-start.sh 540`, from a step before the
  cross-start step, checks at once and every 5 minutes and dispatches it only when no run of
  it is active and none was created in the last 9 minutes, which happens only while the
  reader's own 5-minute watch is not running: the reader down, or seldom a hand-off between
  a reader run and its successor (docs/live.md, "The reader", live-ingest without the
  timer). The cross-stop step ends it with the closings watch.

## The monthly job

`snowlight flights monthly` (`.github/workflows/flights-monthly.yml`, its own workflow and
concurrency group, so it never holds the live pass; dispatched by the loops' live-ingest
watches at most once a UTC day each, right after a live-ingest dispatch (docs/live.md,
"live-ingest without the timer"), or by a live-ingest run the owner's timer started, and gone
on once a UTC day, a marker in the Actions cache saying the day's run started, with a daily cron
as a backstop), in steps
(`snowlight.flights.monthly.run`):

1. check for a newly posted BTS month;
2. fetch what the cached history lacks, through the newest posted month only, for 200 minutes
   at most (a cold start takes several days; each run goes on from what the last kept). A body
   that does not read (an error text, a page for a zip) is skipped like a failed download. The
   cache is saved only when the run kept a file it did not have (a BTS table, bulletin or
   report, or a copy of a day's archive snapshot), even when the run fails, under a new key each
   time (`flights-history-<date>-<run id>-<attempt>`; restore takes the newest) and never over
   1 GB, so the old and the new entry together stay under 2 GB. Only once that save succeeded
   and is listed does the job delete every older flights-history entry and every day marker but
   today's (`gh cache delete`, the job's only `actions: write` use): a failed save leaves the last
   history in place, and the Flights caches never push the Schools caches out of the shared
   10 GB (LR-F7). The
   months the refit needs come first; a run that ran out of time only in the reports of the
   oldest years (2015 to April 2020, used by the own records only) still goes on to publish. A needed month that
   could not be fetched with time to spare is said with `::warning::` (read from the history
   fetch alone, so a day that kept only an archive copy still says it);
3. once the history is whole, read back from the live host which month the published model's
   test year ends with (`v1/flights/model.json`, else the committed model) and which months its
   track record has scored; with nothing new, and the host holding the airports file, a model
   that validates and a track record of the model the live pass uses (its `fit`, below), stop. A
   host without them (the first run after landing, or a record of another model, such as the
   Nov 22 2026 refit's the host kept beside the committed model) gets the whole build with no
   month to score, so the model and its record are published together;
4. score every month after the published one that the track record lacks, against the day's
   snapshots (a day without one is not scored; a non-weather span's days, and an airline's own
   span days, are left out as in every other count). Each month's score says the month's days
   (`days_in_month`) and the days it was scored on (`days_scored`), so a month scored on part of
   its days never reads as the whole month, and the run says such a month with `::warning::`;
5. refit and test on the newest 12 months, rebuild every file, and publish them with the refit
   model (`v1/flights/model.json`, plain JSON, which the live pass then uses when its test year
   is newer than the committed one's, once it validates against
   `schemas/flights-model.schema.json`: `artifact.choose`), in writes of 6 MB at most, the model
   and the track record last. When the committed model's test year already ends with the newest
   month, it is not refit: the live pass uses the committed model over any refit of the same
   year, so the run tests the committed model on its own test year and publishes it as it is
   with that record (`monthly.kept_model`, `build.train_all(keep=...)`). The model audited for
   going live stays the one on the map, and a model committed again with the same test year is
   used at once, its record following on the next run.

The live file and the track record each name their model (`fit`: the first 16 hex digits of the
SHA-256 of the model file's JSON as published, `Artifact.digest`, which reading and writing again
keeps). The page shows the record's scores only where its `fit` is the live file's, so a record
of another model is never set beside the map's chances; its menu line is left out, and its page,
opened by its address, says only that its scores, dated, are not for the chances on the map now.

A run stopped anywhere before that write is done again the next day: what is published is read
from the host, never from what the cache holds.

## Past storms

`flights/replays/<id>.json` (the id in lower case): the worst rough days of the test year at busy
airports whose lead-1 departure cancel chance passed the test (ties broken by departures, then
code, so every run picks the same days), replayed from the evening-before run with the model as
published, and MCI on Jan 5, 2025, replayed with a separate fit that leaves its whole winter
(Nov 2024 to Mar 2025) out, on usual rates from before that winter's period. Two choices were
made on the validation year, which holds that winter: the usual rates' window length and which
input groups the model uses; neither fits the model's weights, which never see the winter. Every
replay shows
what the files would have shown: where the airport's own gate fails (MCI's does), the usual
rate with its bit set, never the model's number. No replay shows the rough-weather fallback:
MCI's replay fit leaves its winter out, but the validation year that would set a band gate
holds that winter. Each is marked with how it was kept from the
model.

## Windy days

Are the chances low on windy days (asked after the wind storm of November 26, 2026)?
`snowlight flights wind --raw RAW --gusts GUSTS --out OUT` (`flights.wind`) scores the held-out
test year (October 2025 to September 2026) with the published model, on the rows the live pass
reads (the evening-before 00Z run, lead 1), and the values the files would have shown: the
model's chance where the airport's own gate passed (and the after-storm gate on a day after a
storm) or where a rough-weather band kept for the airport covers the block, else the usual
rate. Each block is put in a band twice: by the run's strongest forecast
gust in it (the forecast path: what the page knew) and by the strongest gust or wind the hourly
reports saw in it (the observed path: what came), so a forecast that missed the wind is told
apart from a model that read it and still said too little. Per band and outcome: blocks, days,
the chance said per flight, what happened, their ratio with a 90% interval from whole days drawn
again 1,000 times with a fixed seed (cancels cluster by day, LR-F5), and the log loss and Brier
score per flight of the values shown and of the usual rate. Two groups: the airports whose chance
for that outcome passed its gate, and EWR, JFK, LGA, PHL, BOS and DCA whatever they show. The
verdict says too low only when, at the airports that passed, on the forecast path, the 35 kt
band's interval for departures cancelled or late lies wholly above 1.15, on 30 days or more;
with fewer days on that line it says too few days to tell for that outcome, never not shown too
low. A line on fewer than 5 days prints no interval (-): drawing one or two days again cannot
give one.
A third table, seen against forecast, splits the blocks the reports saw at 35 kt or more by the
band the forecast had put them in (and adds the blocks forecast at 35 kt or more that the reports
saw under 30 kt), so a rerun keeps the answer to whether the forecast or the model said too
little.

Verdict on the test year: not shown too low. Departures cancelled 1.18 (about 0.8 to 1.5) on 32
days; departures late 1.37 (about 1.0 to 1.8) on 107 days. The second decimal of the bounds moves
with the bootstrap's seed, far below 1.15 either way. No model code changed.

That verdict reads the forecast path, as the rule says. The observed path says the chances were
too low when the wind came: where the reports saw 35 kt or more, the airports that passed said
13.98% of departures late and 18.52% were, 1.32 (1.19 to 1.46) on 282 days, wholly above 1.15.

What else the tables say:

* The whole year ran above what was said, wind or not: under 30 kt, 1.32 for cancels and 1.13
  for late departures, the year's own excess over the usual rates (about 1.3 and 1.15, above).
* No airport passed the gate for arrivals late, so its lines are only in the six's tables. Of the
  six, none passed for cancels and only JFK and PHL for departures late. So at the six, cancels
  are the usual rate on every day, marked as usual, and it does not move with the wind: where
  the reports saw 35 kt or more it said 1.81% and 10.74% were cancelled. The site shows it as the
  usual rate, never as a forecast, beside the FAA state.
* The observed path's excess on late departures is not explained by the forecast missing the
  wind alone. Split by
  what the forecast said (seen against forecast, airports that passed), the blocks the reports
  saw at 35 kt or more ran 1.42 (0.96 to 1.89, 380 blocks on 97 days) where the forecast also
  had 35 kt or more, 1.36 (1.11 to 1.61, 499 blocks) where it had 30-34 kt, and 1.29 (1.16 to
  1.44, 895 blocks) where it had under 30 kt. Where the wind came and was forecast, departures
  late still ran about 1.4 times what was said, by no less than elsewhere. That line alone, on
  97 days, reaches down to 0.96, and blocks under 30 kt already ran 1.13 all year, so these lines
  cannot tell how much of it is the model on a gust it was given and how much is the year's own
  excess.
  The forecast does catch fewer windy blocks (485 forecast at 35 kt or more against 1,774
  the reports saw), but the excess is no smaller where it caught them. Blocks forecast at 35 kt
  or more that the reports saw under 30 kt ran 1.13 (0.81 to 1.41, 30 blocks).
* Departures cancelled split the same way: 1.32 (0.80 to 2.05, 57 blocks) seen and forecast at
  35 kt or more against 1.19 (0.69 to 1.90, 220 blocks) seen at 35 kt or more and forecast under
  30 kt. Where the reports saw 45 kt or more they ran 2.86 (1.42 to 4.80) on 32 days.

The hourly reports of this run (the weather before each run, and the observed peaks) are NCEI's
Local Climatological Data, the same METAR text ISD keeps, read by the ISD reader, while the long
pull's IEM queue held IEM. This backtest's LCD pull had no file for 40 airports (Alaska, Hawaii,
the territories and nine small airports), so they are left out: a gap in this backtest's data,
not in the live pass, which reads their METARs. Seven airport-outcomes among them passed their
gate at lead 1 and are missing from the airports that passed: departures cancelled at BQN, HHH
and ITO, and departures late at HHH, JNU, WRG and XWA (each run names them under its verdict).
They are to be scored once FL-1b's IEM tables exist. `--gusts` is a folder of hourly peaks
(`station`, `hour`, `gust`, `wind`, in knots); without it the observed path is empty. The
validation year is not scored yet: it needs the fit on the years before it, from the whole
history. Once FL-1b restores that history it is to be rerun with that fit, labeled apart from the
test year.

**Forecast gust, airports that passed**

| outcome | band | blocks | days | said | happened | ratio (90%) | log loss shown / usual | Brier shown / usual |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| dep_canc | under 30 kt | 22,946 | 355 | 1.24% | 1.64% | 1.32 (1.16-1.48) | 0.0764 / 0.0818 | 0.01525 / 0.01606 |
| dep_canc | 30-34 kt | 244 | 92 | 5.06% | 4.50% | 0.89 (0.54-1.17) | 0.1588 / 0.2044 | 0.03850 / 0.04379 |
| dep_canc | 35 kt or more | 80 | 32 | 7.30% | 8.60% | 1.18 (0.79-1.50) | 0.2662 / 0.3881 | 0.06487 / 0.08392 |
| dep_canc | 45 kt or more | 1 | 1 | 7.59% | 0.00% | 0.00 (-) | 0.0790 / 0.0124 | 0.00577 / 0.00015 |
| dep_late | under 30 kt | 100,366 | 355 | 9.93% | 11.21% | 1.13 (1.09-1.17) | 0.3359 / 0.3375 | 0.09625 / 0.09666 |
| dep_late | 30-34 kt | 1,258 | 211 | 15.19% | 15.21% | 1.00 (0.84-1.17) | 0.4278 / 0.4411 | 0.13030 / 0.13221 |
| dep_late | 35 kt or more | 485 | 107 | 15.66% | 21.42% | 1.37 (0.99-1.77) | 0.5225 / 0.5764 | 0.16956 / 0.18055 |
| dep_late | 45 kt or more | 39 | 19 | 19.61% | 28.41% | 1.45 (0.78-2.26) | 0.6926 / 0.8005 | 0.22681 / 0.24723 |
| arr_canc | under 30 kt | 40,395 | 355 | 1.11% | 1.32% | 1.19 (1.05-1.33) | 0.0642 / 0.0684 | 0.01226 / 0.01296 |
| arr_canc | 30-34 kt | 420 | 142 | 2.26% | 2.59% | 1.15 (0.58-1.72) | 0.1115 / 0.1286 | 0.02445 / 0.02540 |
| arr_canc | 35 kt or more | 126 | 51 | 2.35% | 3.14% | 1.34 (0.43-2.16) | 0.1220 / 0.1482 | 0.02861 / 0.03069 |
| arr_canc | 45 kt or more | 5 | 4 | 5.00% | 7.14% | 1.43 (-) | 0.2395 / 0.3552 | 0.06291 / 0.07042 |

**Forecast gust, EWR JFK LGA PHL BOS DCA**

| outcome | band | blocks | days | said | happened | ratio (90%) | log loss shown / usual | Brier shown / usual |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| dep_canc | under 30 kt | 10,348 | 355 | 2.11% | 3.55% | 1.68 (1.35-2.06) | 0.1498 / 0.1498 | 0.03382 / 0.03382 |
| dep_canc | 30-34 kt | 195 | 35 | 1.27% | 9.14% | 7.22 (3.90-11.25) | 0.3926 / 0.3926 | 0.08848 / 0.08848 |
| dep_canc | 35 kt or more | 95 | 19 | 1.43% | 17.67% | 12.39 (4.71-23.63) | 0.7528 / 0.7528 | 0.17112 / 0.17112 |
| dep_canc | 45 kt or more | 2 | 1 | 2.18% | 100.00% | 45.92 (-) | 3.8294 / 3.8294 | 0.95692 / 0.95692 |
| dep_late | under 30 kt | 10,348 | 355 | 10.51% | 12.44% | 1.18 (1.13-1.23) | 0.3614 / 0.3619 | 0.10580 / 0.10592 |
| dep_late | 30-34 kt | 195 | 35 | 10.84% | 19.64% | 1.81 (1.49-2.11) | 0.5251 / 0.5285 | 0.16444 / 0.16493 |
| dep_late | 35 kt or more | 95 | 19 | 10.60% | 18.41% | 1.74 (1.31-2.39) | 0.4992 / 0.5073 | 0.15444 / 0.15608 |
| dep_late | 45 kt or more | 2 | 1 | 6.90% | 0.00% | 0.00 (-) | 0.0716 / 0.0716 | 0.00497 / 0.00497 |
| arr_canc | under 30 kt | 10,358 | 355 | 2.13% | 3.51% | 1.64 (1.31-2.01) | 0.1494 / 0.1494 | 0.03355 / 0.03355 |
| arr_canc | 30-34 kt | 195 | 35 | 1.20% | 9.05% | 7.53 (4.10-11.83) | 0.3920 / 0.3920 | 0.08770 / 0.08770 |
| arr_canc | 35 kt or more | 95 | 19 | 1.47% | 18.66% | 12.68 (5.59-22.56) | 0.7901 / 0.7901 | 0.18060 / 0.18060 |
| arr_canc | 45 kt or more | 2 | 1 | 2.21% | 100.00% | 45.33 (-) | 3.8208 / 3.8208 | 0.95637 / 0.95637 |
| arr_late | under 30 kt | 10,358 | 355 | 11.70% | 13.71% | 1.17 (1.11-1.23) | 0.3861 / 0.3861 | 0.11501 / 0.11501 |
| arr_late | 30-34 kt | 195 | 35 | 9.48% | 22.76% | 2.40 (1.95-2.88) | 0.6016 / 0.6016 | 0.19005 / 0.19005 |
| arr_late | 35 kt or more | 95 | 19 | 9.27% | 23.25% | 2.51 (1.75-3.64) | 0.6358 / 0.6358 | 0.19722 / 0.19722 |
| arr_late | 45 kt or more | 2 | 1 | 6.32% | 0.00% | 0.00 (-) | 0.0653 / 0.0653 | 0.00399 / 0.00399 |

**Observed gust, airports that passed**

| outcome | band | blocks | days | said | happened | ratio (90%) | log loss shown / usual | Brier shown / usual |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| dep_canc | under 30 kt | 22,266 | 355 | 1.22% | 1.60% | 1.31 (1.14-1.47) | 0.0747 / 0.0800 | 0.01487 / 0.01568 |
| dep_canc | 30-34 kt | 575 | 216 | 2.73% | 3.74% | 1.37 (1.08-1.71) | 0.1530 / 0.1765 | 0.03312 / 0.03645 |
| dep_canc | 35 kt or more | 372 | 145 | 3.52% | 4.22% | 1.20 (0.86-1.59) | 0.1642 / 0.1957 | 0.03871 / 0.04118 |
| dep_canc | 45 kt or more | 40 | 32 | 2.82% | 8.06% | 2.86 (1.42-4.80) | 0.3164 / 0.3728 | 0.07598 / 0.07881 |
| dep_late | under 30 kt | 96,791 | 355 | 9.84% | 11.04% | 1.12 (1.09-1.16) | 0.3329 / 0.3343 | 0.09509 / 0.09546 |
| dep_late | 30-34 kt | 2,749 | 329 | 12.85% | 14.48% | 1.13 (1.00-1.24) | 0.4024 / 0.4093 | 0.12104 / 0.12244 |
| dep_late | 35 kt or more | 1,774 | 282 | 13.98% | 18.52% | 1.32 (1.19-1.46) | 0.4680 / 0.4845 | 0.14787 / 0.15115 |
| dep_late | 45 kt or more | 244 | 107 | 17.02% | 25.52% | 1.50 (1.12-1.93) | 0.5860 / 0.6348 | 0.19649 / 0.20735 |
| arr_canc | under 30 kt | 39,123 | 355 | 1.10% | 1.30% | 1.19 (1.04-1.32) | 0.0636 / 0.0677 | 0.01210 / 0.01280 |
| arr_canc | 30-34 kt | 1,117 | 266 | 1.52% | 1.85% | 1.21 (0.80-1.71) | 0.0864 / 0.0942 | 0.01770 / 0.01814 |
| arr_canc | 35 kt or more | 615 | 200 | 2.16% | 2.90% | 1.34 (0.82-1.96) | 0.1165 / 0.1377 | 0.02682 / 0.02829 |
| arr_canc | 45 kt or more | 82 | 55 | 2.48% | 3.48% | 1.41 (0.84-1.94) | 0.1473 / 0.1653 | 0.03308 / 0.03406 |

**Observed gust, EWR JFK LGA PHL BOS DCA**

| outcome | band | blocks | days | said | happened | ratio (90%) | log loss shown / usual | Brier shown / usual |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| dep_canc | under 30 kt | 9,867 | 355 | 2.12% | 3.37% | 1.59 (1.28-1.94) | 0.1435 / 0.1435 | 0.03212 / 0.03212 |
| dep_canc | 30-34 kt | 462 | 121 | 1.63% | 8.04% | 4.95 (3.13-7.14) | 0.3199 / 0.3199 | 0.07614 / 0.07614 |
| dep_canc | 35 kt or more | 309 | 72 | 1.81% | 10.74% | 5.95 (3.39-9.25) | 0.4430 / 0.4430 | 0.10310 / 0.10310 |
| dep_canc | 45 kt or more | 33 | 19 | 2.38% | 22.07% | 9.29 (2.71-19.18) | 0.8662 / 0.8662 | 0.21109 / 0.21109 |
| dep_late | under 30 kt | 9,867 | 355 | 10.47% | 12.31% | 1.18 (1.12-1.22) | 0.3591 / 0.3595 | 0.10490 / 0.10501 |
| dep_late | 30-34 kt | 462 | 121 | 10.63% | 15.34% | 1.44 (1.25-1.62) | 0.4263 / 0.4283 | 0.12900 / 0.12935 |
| dep_late | 35 kt or more | 309 | 72 | 11.66% | 18.99% | 1.63 (1.41-1.84) | 0.4926 / 0.4966 | 0.15461 / 0.15546 |
| dep_late | 45 kt or more | 33 | 19 | 13.78% | 23.81% | 1.73 (1.37-2.04) | 0.5550 / 0.5601 | 0.18272 / 0.18368 |
| arr_canc | under 30 kt | 9,876 | 355 | 2.15% | 3.31% | 1.54 (1.25-1.86) | 0.1426 / 0.1426 | 0.03177 / 0.03177 |
| arr_canc | 30-34 kt | 463 | 121 | 1.61% | 7.71% | 4.80 (3.08-6.79) | 0.3141 / 0.3141 | 0.07350 / 0.07350 |
| arr_canc | 35 kt or more | 309 | 72 | 1.73% | 11.01% | 6.35 (3.65-9.44) | 0.4555 / 0.4555 | 0.10590 / 0.10590 |
| arr_canc | 45 kt or more | 33 | 19 | 2.46% | 20.32% | 8.28 (3.48-15.70) | 0.8096 / 0.8096 | 0.19486 / 0.19486 |
| arr_late | under 30 kt | 9,876 | 355 | 11.72% | 13.55% | 1.16 (1.10-1.21) | 0.3834 / 0.3834 | 0.11393 / 0.11393 |
| arr_late | 30-34 kt | 463 | 121 | 10.36% | 17.11% | 1.65 (1.40-1.89) | 0.4634 / 0.4634 | 0.14221 / 0.14221 |
| arr_late | 35 kt or more | 309 | 72 | 11.07% | 22.03% | 1.99 (1.66-2.32) | 0.5681 / 0.5681 | 0.17989 / 0.17989 |
| arr_late | 45 kt or more | 33 | 19 | 12.87% | 28.13% | 2.18 (1.81-2.53) | 0.6445 / 0.6445 | 0.21438 / 0.21438 |

**Seen against forecast, airports that passed**

| outcome | band | blocks | days | said | happened | ratio (90%) | log loss shown / usual | Brier shown / usual |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| dep_canc | seen 35 kt or more, forecast under 30 kt | 220 | 129 | 2.40% | 2.85% | 1.19 (0.69-1.90) | 0.1319 / 0.1376 | 0.02885 / 0.02791 |
| dep_canc | seen 35 kt or more, forecast 30-34 kt | 95 | 48 | 4.88% | 5.53% | 1.13 (0.73-1.62) | 0.1901 / 0.2467 | 0.04841 / 0.05363 |
| dep_canc | seen 35 kt or more, forecast 35 kt or more | 57 | 26 | 6.79% | 8.95% | 1.32 (0.80-2.05) | 0.2856 / 0.4047 | 0.07214 / 0.08734 |
| dep_canc | forecast 35 kt or more, seen under 30 kt | 6 | 4 | 8.46% | 2.44% | 0.29 (-) | 0.1204 / 0.1216 | 0.02395 / 0.02401 |
| dep_late | seen 35 kt or more, forecast under 30 kt | 895 | 266 | 13.94% | 18.04% | 1.29 (1.16-1.44) | 0.4550 / 0.4597 | 0.14322 / 0.14402 |
| dep_late | seen 35 kt or more, forecast 30-34 kt | 499 | 141 | 12.90% | 17.54% | 1.36 (1.11-1.61) | 0.4638 / 0.4895 | 0.14447 / 0.14960 |
| dep_late | seen 35 kt or more, forecast 35 kt or more | 380 | 97 | 15.83% | 22.42% | 1.42 (0.96-1.89) | 0.5378 / 0.5980 | 0.17598 / 0.18844 |
| dep_late | forecast 35 kt or more, seen under 30 kt | 30 | 20 | 15.45% | 17.48% | 1.13 (0.81-1.41) | 0.4541 / 0.4811 | 0.14189 / 0.14611 |
| arr_canc | seen 35 kt or more, forecast under 30 kt | 365 | 178 | 1.89% | 2.23% | 1.18 (0.85-1.59) | 0.0971 / 0.1054 | 0.02099 / 0.02173 |
| arr_canc | seen 35 kt or more, forecast 30-34 kt | 159 | 78 | 2.45% | 3.28% | 1.34 (0.50-2.16) | 0.1299 / 0.1630 | 0.03046 / 0.03220 |
| arr_canc | seen 35 kt or more, forecast 35 kt or more | 91 | 37 | 2.95% | 5.28% | 1.79 (0.49-2.91) | 0.1829 / 0.2425 | 0.04725 / 0.05155 |
| arr_canc | forecast 35 kt or more, seen under 30 kt | 11 | 9 | 2.12% | 2.91% | 1.37 (0.25-2.70) | 0.1296 / 0.1409 | 0.02737 / 0.02855 |

**Seen against forecast, EWR JFK LGA PHL BOS DCA**

| outcome | band | blocks | days | said | happened | ratio (90%) | log loss shown / usual | Brier shown / usual |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| dep_canc | seen 35 kt or more, forecast under 30 kt | 153 | 68 | 2.23% | 8.05% | 3.61 (2.27-5.24) | 0.3150 / 0.3150 | 0.07628 / 0.07628 |
| dep_canc | seen 35 kt or more, forecast 30-34 kt | 86 | 23 | 1.38% | 8.46% | 6.14 (3.21-10.36) | 0.3681 / 0.3681 | 0.08182 / 0.08182 |
| dep_canc | seen 35 kt or more, forecast 35 kt or more | 70 | 17 | 1.45% | 19.54% | 13.45 (5.29-25.91) | 0.8170 / 0.8170 | 0.18877 / 0.18877 |
| dep_canc | forecast 35 kt or more, seen under 30 kt | 8 | 5 | 1.32% | 7.04% | 5.32 (0.95-12.35) | 0.3342 / 0.3342 | 0.06906 / 0.06906 |
| dep_late | seen 35 kt or more, forecast under 30 kt | 153 | 68 | 12.17% | 18.91% | 1.55 (1.34-1.76) | 0.4771 / 0.4785 | 0.15041 / 0.15079 |
| dep_late | seen 35 kt or more, forecast 30-34 kt | 86 | 23 | 11.44% | 20.98% | 1.83 (1.48-2.13) | 0.5385 / 0.5454 | 0.17176 / 0.17324 |
| dep_late | seen 35 kt or more, forecast 35 kt or more | 70 | 17 | 10.85% | 16.56% | 1.53 (1.10-2.16) | 0.4657 / 0.4711 | 0.14107 / 0.14212 |
| dep_late | forecast 35 kt or more, seen under 30 kt | 8 | 5 | 10.43% | 22.24% | 2.13 (1.18-2.91) | 0.5633 / 0.5705 | 0.18096 / 0.18237 |
| arr_canc | seen 35 kt or more, forecast under 30 kt | 153 | 68 | 2.10% | 8.16% | 3.89 (2.23-5.99) | 0.3222 / 0.3222 | 0.07766 / 0.07766 |
| arr_canc | seen 35 kt or more, forecast 30-34 kt | 86 | 23 | 1.30% | 8.05% | 6.19 (3.17-10.45) | 0.3535 / 0.3535 | 0.07806 / 0.07806 |
| arr_canc | seen 35 kt or more, forecast 35 kt or more | 70 | 17 | 1.47% | 21.20% | 14.40 (6.46-26.09) | 0.8851 / 0.8851 | 0.20487 / 0.20487 |
| arr_canc | forecast 35 kt or more, seen under 30 kt | 8 | 5 | 1.38% | 6.71% | 4.86 (0.24-12.26) | 0.3173 / 0.3173 | 0.06578 / 0.06578 |
| arr_late | seen 35 kt or more, forecast under 30 kt | 153 | 68 | 12.42% | 21.17% | 1.70 (1.40-2.00) | 0.5252 / 0.5252 | 0.16787 / 0.16787 |
| arr_late | seen 35 kt or more, forecast 30-34 kt | 86 | 23 | 9.93% | 24.30% | 2.45 (1.99-2.89) | 0.6287 / 0.6287 | 0.20129 / 0.20129 |
| arr_late | seen 35 kt or more, forecast 35 kt or more | 70 | 17 | 9.46% | 21.08% | 2.23 (1.54-3.28) | 0.5877 / 0.5877 | 0.17970 / 0.17970 |
| arr_late | forecast 35 kt or more, seen under 30 kt | 8 | 5 | 10.21% | 27.82% | 2.72 (1.31-3.98) | 0.7250 / 0.7250 | 0.23137 / 0.23137 |

## The map off the continent

31 of the airports are off the continental US: Hawaii's five, Alaska's nineteen, Puerto Rico's
three, the two in the Virgin Islands, Guam (past the antimeridian, at 144.8 E) and Pago Pago
(south of the equator). Schools' map is held to the continental US (`web/src/map/basemap/limits.ts`,
`us-reach.ts`, `bounds.ts` `CENTER_BOUNDS`) and draws nothing past it, so Flights gives the map
a reach of its own once it needs one (`web/src/modes/flights/reach.ts`, the basemap's `setReach`):

- **When.** Not at the mode's first view of the whole country: its work is the continental map's
  alone, as before (put on as the mode started, the reach's limits, world copies and outline about
  doubled a phone's blocking time in the perf run's Lighthouse, and its score fell 3 to 7 points).
  It goes on, and stays until Flights goes, at the first of: a view of an airport off the
  continent (its own, a route's or a flight's end, a trip's, a past storm day's) or of any route,
  flight or trip, on the continent or off it, from a link or a step Back or Forward as soon as the
  airports are read (a flight's as soon as its departure is read, before its panel has found where
  it lands, so a flight from the continent to an island has the island's outline in as early as a
  route there does), so an island's outline is in by the time the map gets there, and in any case
  before the map frames it; the search taking the focus; a hand on the map (a press, a touch, the
  wheel, the keyboard coming to the map by Tab, the arrow, plus and minus keys), before its first
  move is worked out, so a hand's first drag or zoom out goes as far as any later one, and a
  keyboard's first key starts its move with none of the reach's work in it (a click or a tap on
  Close, which gives the map the focus too, does not count); or the map off the whole country with
  an airport off the continent on screen, or within half a tag's width of it (San Juan's, where
  Schools left the map off Florida), as the airports are read or as the window changes size (a
  phone turned on its side), so no code is drawn alone on the water. A route on the continent needs
  it too: its fit beside the panel can put the map's middle over the ocean, which the continent's
  own limits hold the map off, and they would leave it framed badly (Seattle to Miami on a phone at
  their widest zoom, Miami under the sheet; Seattle to San Diego on a desktop at the whole country,
  both ends under the panel); under the reach's, every route between the continent's corners and
  busiest airports is framed in the room (`reach.test.ts`). An airport on the continent is not: at
  zoom 6 its fit is in the room under the continent's own limits, as before, and its link takes
  none of the reach's work (with it, Denver's link blocked a phone's main thread about half a
  second longer in Lighthouse, for the same view). Every view the continental limits allow, the
  reach allows as it is (`limits.test.ts`), so the map never moves as it goes on. A phone's first
  touch at the whole country draws a few px of Puerto Rico's outline at the screen's right edge,
  about 23 by 7; a desktop's draws none.
- **Land.** `web/scripts/build-geo.mjs` writes the outline of Alaska, Hawaii, Puerto Rico, the
  Virgin Islands, Guam, the Northern Mariana Islands and American Samoa from the same us-atlas
  file as the continental lines (`web/public/geo/offshore/us-offshore.<hash>.json`, about 26 KB
  gzipped, in a folder of its own so the service worker does not precache it for every visitor),
  and the land map of it band by band (`web/src/modes/flights/us-offshore.ts`), every airport off
  the continental land inside it. The map draws that outline as it draws the country's at the
  national view, its land a step off the ground in themes whose land is.
- **Limits.** That land counts as land, held by the same leash as the continent's; the map zooms
  out until all of it and the continent fit (zoom 1.68 on a 1280 by 800 screen, 0.44 on a phone
  held upright), never so far the screen shows the world twice; and it draws the copies of the
  world either side, so Guam and Honolulu share a view. Over that land it zooms in no closer than
  6.75 (`OFFSHORE_MAX_ZOOM`): the street tiles start at 7, and the US mask that cuts them to the
  US is the continental US's, so there would be none there; the 1:10,000,000 outline reads as a
  coast to about there.
- **The camera.** An airport, a route or a flight is fitted beside the panel (above the sheet on a
  phone) as on the continent; where the limits do not allow the fit's view as it is (its middle over
  open water), it sits a little off the room's middle, or a quarter level further out at a time,
  both ends kept in the room. An airport opens at zoom 6, as on the continent, except where the room
  would show little or no land about it there: `build-geo.mjs` finds, for each airport off the
  continent, the closest zoom at which a phone's room (390 by 844 px) shows 250 px of coast clear of
  the airport's tag, or the whole island it is on, and writes those under 6 to `us-offshore.ts`
  (`OFFSHORE_OPEN_ZOOM`). Alaska's border with Canada is not counted as coast: a straight line down
  the room's side reads as no place. Fairbanks, inland, opens at 3 with Alaska's coasts west and
  south in view (at 3.75 a phone showed the 141st meridian and little else), and Bethel, up its
  river, at 5 with the coast; Nome, the next closest to the line, opens at 6 with about 300 px of
  coast. The map flies there as before when the limits would hold back no frame of MapLibre's flight
  (`limits.ts` `wayAllowed`): the flight is walked a stride at a time from where the map is, each
  stride no longer than the view at its start is inside the limits (`leeway`), less what a change of
  zoom on the way can move their edges, so no frame is held back between evenly spread checks or in
  the last few, which MapLibre draws close by the end (Anchorage to Seattle and Anchorage on a
  phone, whose route is framed on the limits' edge, and Anchorage to Los Angeles on a desktop, which
  crosses the Gulf of Alaska between Alaska's leash and the continent's, both cut). Otherwise it
  cuts to the place 0.7 levels out and settles in over 600 ms, as the map opens a place it shows by
  itself; with reduced motion it cuts. A route is fitted the short way round (Honolulu to Guam
  across the antimeridian), its arc drawn in one line, each tag in the copy of the world nearest the
  view. The wordmark's way home is checked the same way and cuts to the country where a frame of the
  glide would be held back: across the water from Hawaii, and from Anchorage on a phone, early in
  the glide. The wordmark leaves the panel open; picking its airport or route again (in the search,
  or by its code on the map) takes the map back to it.
- **What it leaves.** Two things the camera does not do, by choice. A made-up pair from one end of
  the reach to the other (Guam and Puerto Rico, Pago Pago and Barrow: the search makes any pair,
  though no flight joins them) is wider than the room at the widest zoom, which pans only a few
  percent of the screen either way, so one end can sit under the panel or the phone's sheet; it is
  shown as near the room as the limits allow there, which `reach.test.ts` checks against every view
  they allow at that zoom. And on the smallest islands (Tutuila for Pago Pago, about 44 px across
  even at 6.75, and St. Croix) the open airport's tag, about 40 by 22 px and centered on the
  airport, covers most of the island's outline; opening them at 6.75 instead would show only a few
  more px of either: the outline is the only land drawn in the default theme, whose land is the
  ground's own color as on the continent, and a tint for the offshore land alone would set it apart
  from the country's.
- **The address.** A view outside `CENTER_BOUNDS`, which every view link is held to, is written as
  no `at=` (`web/src/state/url-store.ts`): a reload or a shared copy opens the country, or the
  airport or route the address names, never the nearest coast.
- **Schools.** It never sets a reach: its limits, style, geography and links are exactly as
  before (`limits.test.ts` pins every view of a dense grid), and leaving Flights for Schools takes
  the reach away, cutting first to the country from a view off the continent, and to the nearest
  view the continent's limits allow from any other view they hold the map off. A route across the
  continent framed under the reach can be one: leaving it for Schools cuts the map once (Seattle
  to San Diego on a desktop, about 270 px; Seattle to Miami, about 250 px on a desktop and to the
  country on a phone, whose fit has its middle south of the continent). An airport on the
  continent, framed under the continent's own limits, stays where it is.

Run `npm run build:geo` in `web/` after `public/flights/airports.json` changes: the land map takes
in each airport off the continental land, and the build stops if one is left off it.

## The map's first frames on a phone

CI's perf job measures Flights opened on a phone (`web/perf/lighthouse.mjs --mode=flights`, a
storm map) with the site's gates, Performance 90 or more among them. Its machine has no graphics
card: each frame of the map is drawn in software and read back by the page before the page shows
it, some 10 to 25 ms of the main thread on a fast machine, which Lighthouse's slow phone counts
four times over. So the code tags go on in one frame of the map (`web/src/modes/flights/layer.ts`):

- The tags that frame draws are drawn ahead, each its own small canvas, in turns of a few ms, and
  then go on all at once, the names giving way to them in the same frame. Made in that frame, they
  held a slow phone's main thread about a tenth of a second longer.
- The route's source and line go on only with the first route: an empty source put on with the
  tags was read by the map's worker all the same, and its read came back as a frame of its own.
- A change of the tags shown asks for no new frame: the names give way to the held tags alone,
  which the frame's placing works out before the tags are drawn.
- A frame that leaves the tags as they are (a tile or a name coming in) does not draw them again.
- Every airport's day is reckoned in turns, the first apart from the file's read: the page's first
  time format starts the browser's date and time data, about 15 ms on a fast machine.

Before, the load drew three frames of the map with the tags (the first making every tag), and a
phone's blocking time sat close to what the 90 allows, so the runner's speed decided the gate (on
Dec 6, 2026, CI's three phone runs scored 91, 87 and 89, the run before 97, 94 and 99). What is
drawn is the same.

## Turning Flights on

Flights shows to visitors only once the lead turns it on (Nov 30 2026: off for the launch, as it
launches only once it is ready). One switch turns it on: `FLIGHTS_SWITCH` in
`web/tools/flights-switch.ts`, from `'off'` to `'on'`. The commit that flips it changes one more
line, the expectation in `web/tests/flights-switch.test.ts` that pins the switch where the lead
set it, so a flip is never made by accident. Everything a visitor sees of Flights follows that
one switch:

- The site: the mode switch, the Flights mode and its alert choices in Settings.
  `vite.config.ts` hands the switch to the page as `__FLIGHTS__` (`src/modes/registry.ts`
  `FLIGHTS_ON`); off, no script the page loads holds Flights code. A local or test build may
  still say `VITE_FLIGHTS=on` or `off`, as every e2e build of the map does (on), so the flip
  changes no e2e test. No deploy says it (no workflow and no env file the build reads:
  `status/test/switch.test.ts`), so the site deployed follows the switch alone, as the status
  page does.
- The status page (docs/status.md): its Flights part, as built and as drawn, and Flights in
  `/api/status` (`status/shared/types.ts` `SHOWN`). A change to the switch's file starts the
  status page's own deploy as well as the site's, and `status/test/switch.test.ts` checks the
  page, its answer and that deploy against the switch's own file.

What does not follow it: the live pass, the monthly job and the status checker run and write
either way, so once on, Flights shows its live file, its track record and its status history
from their start.

## Running it locally

From `pipeline/`:

```
uv run snowlight flights train --out OUT --model data/flights/model.json.gz
uv run snowlight flights static --out OUT
uv run snowlight flights live --host dir --host-dir OUT/host
```

`train` and `static` read the history under `/dev/shm/flights` (`--raw` to change it), fetched
by the same functions the monthly job uses (`snowlight.flights.history`). The fit refuses to run
while a month of hourly reports it needs is missing (it would count that month's storms as none).

`uv run snowlight flights seed --out OUT --host github` publishes a checked local build (`OUT`
holding `files/` and `model.json.gz`) once, through the same writes: the integrator's step so
the files are on the host at landing. Nothing is written unless every file validates.
