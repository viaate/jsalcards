# Report: the weather at a school, in the iPhone app (part two)

Branch `side/real-weather-app`, head `152ecec`, on `side/real-shared` d5eeb16 with `side/app-join` 5e7e439 merged.
`side/app-join` has two newer commits (df3a0cd, 5d99aaf), not merged here since no Mac run was left; a trial merge has no conflict.

## State

The app reads `v1/weather/now.json` and `v1/weather/bus-hour.json` and shows the temperature and the snow in every place
the brief names. Pictures, light and dark, made-up schools only (private page):
https://claude.ai/artifact/SekPcm3gTbyiZk2GPAa73g

**One thing to know first:** the last full Mac run was on `442b12d`. The head, `152ecec`, is one small commit later and has
had no Mac run, because both allowed runs were used. It changes a check's reading point and a README line, no app code.

## Runs

| Commit | Run | Result |
|---|---|---|
| `291e194` | iOS app 52003496403 | app-27, duo, ui passed. map failed: two word files lacked the "Nearby" card, the new pictures had no color points, two Settings pictures' points had moved. app failed: the same Settings points. |
| `442b12d` | CI, iOS core (52014293894) | passed |
| `442b12d` | iOS app 52014293841 | app, app-27, map passed. **duo failed**, see below. ui: passed, `MapTapTests` included |
| `152ecec` | none ([skip ci]) | see above |

**The duo failure.** Only the step "Colors at named points" failed; the tour before it and the core tests after it passed.
The check reads the page color at 40%, 60%. The Settings foot moved, so on six Settings pictures a gray letter now lies there.
The pages themselves look right. `152ecec` reads those pictures at 40%, 53%, an empty band over the last row, still within
8 of the page color. I read that point in this run's small pictures: it is the page color in all of them, light and dark.
The changed tool was parsed here, not run on a Mac. Your next Mac run is its first real test.

`MapTapTests` passed in both runs. I changed nothing there.

## Proven, and how

- Swift tests over files made by side/real-back's code with made-up schools: snowing, dry, too old, missing, another
  directory, 255, a long town, tomorrow's status. The core tests that run on Linux passed here in America/St_Johns
  (at `d6f93ab`'s code) and in Pacific/Kiritimati (at `442b12d`'s code).
- check-ios is clean at the head. No test or gate was skipped or loosened; some picture points moved with what they read.
- I looked at the picture of each place in light and dark, and compared the layouts with the page's pictures.
- Large text: the first accessibility size is pictured for closed, delayed, chance and nothing posted. Nothing is cut.

## Not proven

- The app against the live files. It was only run on fixtures.
- `152ecec` on a Mac.
- At the very largest text the weather on My School lies under the tab bar until you scroll, so no picture shows it there.
- VoiceOver's words are tested as text. Nobody has listened to them on a phone.

## Choices to know about

- The rule "never two numbers" is kept on the Why page too: where the cold is part of the chance, only the wind chill shows.
- A status for a day with ice says "of ice forecast today." in the same way as snow. The brief did not name ice.
- Where the town does not fit beside the big word, the short words "Outside now" or "Snow outside" stand there. VoiceOver
  still says the town.
- The weather never decides which server address the app uses, and it is not kept on the phone between starts.
- In Low Data Mode the app reads it half as often.
- `ios/README.md` points to "The weather files" in `docs/live.md`. That heading exists on side/real-back only, so merge that first.

## Questions

1. When the cold adds less than 1%, the Why page says both how cold it will feel and "19° at the bus stop". The brief hides the
   bus hour only where the cold is part of the chance, so I left it. Should the bus hour go there too?
2. At large text "No school" takes two lines beside the degrees. It is readable. The other way is to put the degrees under it, as
   on Closed. I left it, since I had no Mac run left to check a layout change.

## How to take it back

Before the merge: leave the branch out. After it: revert the merge commit. Nothing on the server, in the database or in
settings was touched. Without the two files the app shows what it showed before.
