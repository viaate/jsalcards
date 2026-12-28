# Fixtures

Files the core tests read from the test bundle. No test reads the network.

Four folders arrive here with the tools that make them, and none is edited by hand:

- `golden/`: answers made by running the site's own code, one file per family
  (`ios/tools/gen-golden.mjs`).
- `site/`: byte-for-byte copies of the pipeline's synthetic test files
  (`ios/tools/sync-fixtures.mjs`).
- `tour-words/`: byte-for-byte copies of the words files of the tour's pictures that
  TourWordsTests holds to the model (`ios/tools/tour-words/`, by the same tool).
- `friends/`: byte-for-byte copies of the server's examples of a group of friends
  (`api/test/friends-golden.json`) and of its list of made-up names (`api/src/friend-names.json`), by the same
  tool where the server's part for friends is on the branch.

Beside them:

- `phones/`: `phones-golden.json`, a byte-for-byte copy of the server's own examples of the calls about
  alerts (`api/test/phones-golden.json`), which PhoneBookTests holds the app's bodies to.
- `tour/`: the picture tour's fixtures, each a school, its record and its live files, made
  once from the pipeline's synthetic files (M1 5.1; `tour-chance.json`, route step 1b, holds
  the examples predictions file too; those of My School's other states, route step 9 on, are
  copies of `tour-closed` changed; `tour-late.json` is `tour-chance.json` at 6:55 AM of its
  day, with the two days of the pipeline's late-alert file, an advisory from 10 AM; `tour-after.json` is that one with the day right after a
  winter closing, a forecast high of 20 degrees and a storm watch; `tour-map-quiet.json` is `tour-map-lights.json` with one school and no closing) and the source from then on; the school-view, school-chance and
  school-states families read them. `tour-closed-next.json`, `tour-closed-friday.json` and
  `tour-closed-first.json` are the closed page as the renders have it, over a made-up directory of 20
  schools whose places are `tour-map-town.json`, and `tour-delayed-next.json` is the first of them with a
  late start in the closing's place. `tour-closed-cold.json` is `tour-closed-first.json` with no snow in its
  closed day's forecast, a cold warning and `feels_7am`; no family reads them. `tour-now-closed.json`,
  `tour-now-delayed.json`, `tour-now-nothing.json` and `tour-now-chance.json` are the closed-next, delayed-next, nothing
  and night fixtures with a made-up town and the weather outside (`weather_now`, `bus_hour`), and the night's with the
  wind chill's points given to the snow; `tour-map-weather.json` is that weather for the storm of `tour-map-lights.json`. Not edited by hand.
- `weather/`: the two files of the weather outside, made once by the pipeline's own packing (`packed_temps` and `packed_bits`
  of `snowlight/predict/weather_now.py`) for a made-up directory of 20 schools: `now.json`, `now-no-radar.json` with the
  radar not read, and `bus-hour.json`.
- `rules-version.json`: the app's rules version and the sha256 over every family's cases,
  written by `ios/tools/gen-golden.mjs` beside `golden/`, never in it (RulesVersionTests).

Every school and district name in these files is made up.
