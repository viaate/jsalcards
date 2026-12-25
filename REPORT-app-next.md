# Report: side/app-next

Both jobs are done and every GitHub check is green. The branch holds the whole live branch as of 7293ad8.

## Heads

| What | Commit | Checks |
|---|---|---|
| Job 1, the build for the phone | `bf078d0` | all green |
| Job 2.1, `marks` in `live/season.json` | `ddd6b46` | green as part of `3d13329` |
| Job 2.2, `feels_7am` in the chances file | `73e480e` | green as part of `3d13329` |
| Job 2.2, the app's line | `3d13329` | all green |
| Branch head: two notes name a run | `e0dd61f` | none run ([skip ci]; a comment and a docs line; check-ios clean) |

Two pushes without [skip ci] were used, of five.

| Run | `bf078d0` | `3d13329` |
|---|---|---|
| iOS app | 51735815723 | 51740269524 |
| iOS core | 51735815638 | 51740269441 |
| CI | 51735815644 | 51740269464 |

No Mac job was red, the "may fail" ones included. The store upload was not run.

## Job 1

- side/closed-screen, side/land2 (land2b) and side/store are merged in; counts, goldens and the rules version are redone.
- My School's map strip now shows the map credit, clear of the panel, light and dark.
- Two faults found and fixed: the app gave a chance while no closings file had come, which the site no longer does, and the next day's card gave the weather as its reason when the district had said school is on. It now gives the district's word first.
- Pictures: all of the tour, Xcode 26 and 27, map and Duo, compared with both parents. The changed ones were looked at: at full size for Xcode 26, at about half size for Xcode 27. The changes are the map credit, the Support line in Settings, and pictures one parent did not have. Nothing is cut off or overlaps.

## Job 2

**`marks`.** One flat list of whole numbers: the days behind each school's counts. Counts and the site are as before. Days that do not make the counts are left out whole, with a warning. It fills itself from the kept ledger on the first run.

**`feels_7am`.** The forecast of how cold it feels at 7 AM, on a district's day that one of its schools is closed on. The app says "Feels like at 7 AM" beside the day's word at 32 or below, when there is no snow or ice to say.

That it changes nothing else was shown by:

- a night and a morning of passes, trial A and C, on against off: the same bytes but for the key, the same frozen records, sizes and upload times;
- a school-day file rebuilt from real forecasts: the same bytes with the key removed; the last published file (all days off) unchanged;
- the site, today's and cc18bd3's: the same outlook for all 18,227 districts; the app core at cc18bd3 reads both files as before;
- the posted cards' numbers: equal.

Size: about +0.4% gzip with 200 closed districts, +1.7% with 4,000. Over a limit, this key is the first thing dropped.

**Second pair of eyes.** Five reviewers, each finding checked by another. No leaked day, wrong time zone, double count, or delay turned closing. Found and fixed: seven places where docs or comments were wrong. One limit is now written down (decision 3).

**The new picture**, `light-myschool-closed-cold`, was looked at on both Xcodes: it fits. It is the only app or map picture that is new or changed since job 1; the Duo's are the same.

## To decide

1. **Before any app build goes out:** its Settings link to `?support` and `?app-privacy`. The live site must have those pages, and their words still wait for the owner's yes.
2. **The words "Feels like at 7 AM"** wait for the owner's yes. They do not say it is a forecast, or whose clock.
3. **Charter and virtual schools** show the district's number, though their own spot is not read where the district has other schools. The day's snow and ice have the same limit. Fine as is, or leave them out?
4. **A delayed school** shows the number too when another school of its district is closed. It is true of both. Fine as is, or closed schools only?
5. **Map credit elsewhere:** the Map tab and the site keep it behind the "i" from the start. Pick and Search on the open Duo can zoom to streets with no credit. No picture shows a map on the closed Duo.

Good to know: the number can come up to about 40 minutes after a closing, since a closing alone uploads nothing. Private schools never have it. One small difference stays: when the server answers that there is no closings file at all, the site still shows the chance and the app does not.

## Landing and taking back

Both can land before January 3, together or apart, at any hour. Apps and pages already out ignore the new keys.

- **`feels_7am`:** set `serve.feels_7am: false` in `pipeline/config/predict.yaml`; the next chances file is as before. Take the code (`73e480e`) out only after a file without the key is up, or one pass cannot read the last file.
- **The app's line:** revert `e0dd61f`, then `3d13329`. Without the key it says nothing, so it can also stay.
- **`marks`:** revert `ddd6b46`; the old bytes go up again. If git stops on the two fingerprint files, take either side, run `python -m snowlight.schemas` in `pipeline/` and `npm run gen:types` in `web/`, then commit. The app then draws no strip.

`marks` grows with the season. A made-up season of 15,000 schools with 12 days each is 849 KB, 124 KB gzip. Measure it again in February.

## Not checked

- Signing and sending to Apple: only a real upload can show it.
- Neither key has been in a real published file yet.
- Not run on this machine, only in CI: speed tests, station tests, browser tests. After the review's last edits (comments, docs, one test) the full predict suite ran only in CI.
