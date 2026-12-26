# Report: the weather beside the school, part one (the two files)

**Done, and off.** `v1/weather/now.json` and `v1/weather/bus-hour.json` can be made by the
forecast pass, in the C6 form. Nothing is read or written until `enabled: true` in
`pipeline/config/weather-now.yaml`. Part two (the app) is not touched.

## Commits and runs

Branch `side/real-weather`, from side/leftovers b04e67a. Take it at **1828245**.

- 0da1bc9: the status proxy lets both weather files and `live/opens.json` through, with its test. Alone, as asked. It needs the status project's own deploy.
- f357736: the reads, the files, the hook, the config, the tests, the docs.
- d7d38dd: repairs after the review.
- 1828245: the docs say how right the files are.

One CI run, 51977180922 on 1828245: all 18 jobs green, first try.
Here: the whole pipeline suite 32,628 passed, 600 skipped, 0 failed (at d7d38dd, without the
timing tests; those ran green in CI). Status project: checks clean, 139 tests passed.

**One file outside the brief's list:** `predict/publish.py`, 6 lines in `upload`. See the review, first point.

## What is proven, and how

**The chances do not change.** The real pass on the real directory (118,211 schools), one frozen
moment, a school day forced on so that the 7 AM file is made too:

- Weather off, on, broken, silent and dripping: `latest.json` and every other file the same to the byte.
- Seconds, off and on in turn, six each, quiet machine: middle 6.2 off, 6.3 on. Off ran 6.1 to 8.0, on 6.1 to 7.0.
- The trial, the frozen record and the live reads were left out of this bench. The host was a folder, not GitHub.
- `live_version()` is the same before and after.

**The machine.** The reads run in a process of their own, 385 to 416 MB at most. 4.2 s with two
days of 7 AM, about 1.5 s without; the limit is 10 s. It gets none of the run's secrets.

**Sizes.** now.json 178 KB (66 KB packed). bus-hour.json 158 KB a day given (66 KB packed), at most
two days. The host's repository grows about 3.4 MB a day at 48 passes, 5% on top of the chances.

**All schools have a square:** 118,211 of 118,211 got a temperature, and a 7 AM in the real pass.

**Temperature against the stations,** five moments, Dec 26, half an hour apart (UTC):

| Moment | Stations | Middle gap | Within 3° | 10° or more |
|---|---|---|---|---|
| 15:37 | 1,581 | 1.4° | 83% | 2 |
| 16:07 | 2,299 | 1.5° | 79% | 6 |
| 16:37 | 1,570 | 1.1° | 91% | 0 |
| 17:07 | 2,293 | 1.4° | 85% | 5 |
| 17:37 | 1,571 | 1.0° | 91% | 2 |

The 15 gaps of 10° or more, read by hand: mostly cold air or fog in a mountain valley, or warm
wind in the west, where the map smooths one spot out. A few are just after sunrise, when the map runs behind
(at 16:07 it was 1.1° too cold on average). Five earlier moments from the archives (Dec 26 at night,
and the storm of Jan 25, 2026) gave 0.8° to 1.3°.

**Snow.** Each station left out and judged by the others:

- Live, the five moments: said at 8 stations, right at 8. Too few to mean much; little snow fell.
- Eleven winter moments from the archive, five of them in the January storm: right at 674 of 768, **88%**. Rain or ice fell at 2.5%; the rest reported nothing falling. Not counted: 29 where the station could not name what fell, and stations that never report weather.
- The rule finds about a third of the stations where snow fell. It never says "no snow".

## The review (three fresh readers, each then checked by another)

Four real faults, all repaired; the first three have new tests:

1. A host that refused the commit because of the weather would have cost the chances their parts, or made the pass dark. Now the second try goes without the weather, and the weather rests an hour.
2. The 7 AM read asked for every message head twice. Now once: 77 requests became 43. On a slow path it could have run out of time each pass.
3. The feed writes rain mixed with snow as "rain, snow", which counted as snow. Not any more.
4. The memory in the log line was the pass's own, not the reader's.

## What is not proven

- No run on a GitHub runner with the switch on. Its speed to NOAA's buckets is not known: on the first day, read the seconds in `predict: weather: ...`, most of all just after midnight Eastern.
- The five live moments cover two hours of one morning, not a whole day.
- NOAA builds the map from many of the same stations, so the gaps are flattered. Schools far from a station, in mountains, are not checked.
- How often snow stops within the 60 minutes the app may still show it.
- Whether the reads can make the trial's or the night chart's own reads late on a slow runner. None seen; not measured.

## Choices to know about

- Extra rule, stricter than asked: snow only where the map says 39°F or colder. Without it, schools at up to 45°F got "snow".
- "At most once an hour" is 59 minutes, and a new run may write the 7 AM file once more.
- The model is not in the schema registry: that would need changes in `web/`, which is not this lane's. docs/live.md says so.

## To switch it on, or take it back

- On: `enabled: true` in `pipeline/config/weather-now.yaml`. A run reads it once, at its start, so it can take up to 320 minutes.
- Off: `enabled: false`, just as slowly. The files up there get too old by themselves.
- Out altogether: revert 1828245, d7d38dd, f357736, and 0da1bc9 for the proxy.

## Question

- May it be switched on before the app reads it? That gives a day of real log lines, for about 3.4 MB on the host.
