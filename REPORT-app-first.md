# side/app-first: the map needs no school

Base: side/app-polish `c281d03`. Head: `1066f99`. Commits, in order:

- `594b77d` a random failure of `ChanceDetailsTests.testACalmDay` root-caused (a dictionary's order; about one run in six)
- `18b3d60` the five changes
- `ae8f75c` a name and that test taken from side/app-one, so the two join with less [skip ci]
- `1066f99` repairs after the fresh eyes

## What is true now

1. The Map tab shows the whole country with no school: lights, day, key with counts, a tap opens a school's card. "Make this my home school" picks it and opens My School. No second map was built.
2. "Not now" is at the top right of Pick, in Pick's title line. Continue did not move. It is remembered (`schools.later`) until there is a school. It is also there when every saved school is gone from the directory. A list of schools still downloading is stopped.
3. Back online, back in front with old files, and on "Try again", every live file the page needs is asked for at once, one read each. A host that said "too many" is left alone. After an outage of the server alone, the chance is asked for as soon as the closings are had again.
4. The map says why it is empty: "You’re offline", "Offline · Updated 6:50 AM", or "Snowlight can’t reach its data right now." It goes by itself.
5. Settings on an iPad says "Follows your iPad".

Location is never asked for on the Map tab: its arrow only goes back to the whole country.
VoiceOver, from UI tests that look for the labels: "Not now" is a button, the map has "Map of weather school closings", the arrow says "Show the whole country". Nobody listened to VoiceOver on a phone.

## Bytes of a first start (measured Dec 25, 2026, 13:08 UTC, a day with no closings; bodies only)

| Start | Before | After |
|---|---|---|
| Pick, ordinary iPhone | 2,464,710 | 2,464,710 (2 requests; the list of schools is 2,464,398 of it) |
| Pick, then "Not now" | not possible | 3,895,385 at the most; less where the list was still on its way |
| A later start with no school | 2,464,710 (Pick again) | 1,430,987 (the map) |

The map alone adds 1,430,675: closings 145, predictions 584,304, places 842,345, two tile files 3,881. On a storm day the closings file is larger. Counted by asking the public hosts for the same files, not on a phone.

## Proof

GitHub, on the final head `1066f99`:

- iOS app, run 51802510338: all five jobs passed (app on iOS 26, app on iOS 27, map, duo, ui)
- iOS core, run 51802510365: passed
- CI does not run for a push that changes only `ios/`. It passed on `18b3d60` (run 51793775599), as did iOS app (51793775622) and iOS core (51793775593). Nothing outside `ios/` changed after that.
- Pushes that started GitHub's checks: 2 of the 3 allowed.

Here, on the final head: core tests, 797 (796 and 1), in America/St_Johns and Pacific/Kiritimati; check-ios; sync-fixtures --check; gen-golden --check in both zones; map-check. `store-dry.sh` was run on `18b3d60` only.

Pictures of run 51802510338 (artifact ids):

| Artifact | Id |
|---|---|
| ios-screens-full-map | 17855864584 |
| ios-screens-full | 17856013673 |
| ios-screens-full-27 | 17857102716 |
| ios-shots-duo | 17855853776 |
| ios-shots-ipad (both ways up; the sideways files are saved turned) | 17856791870 |
| ios-shots, ios-shots-map, ios-shots-27 | 17856841684, 17855794639, 17856994816 |

Look first at: `light-pick-first`, `light-pick-first-ax5`, `light-map-unreached`, `dark-map-offline`, `light-map-updated`, `light-map-open`, `ipad-light-settings-saved`, `ipad-sideways-country`, `duo-closed-light-myschool-pick-first`.
I looked at each new or changed picture in the first run, and compared the two runs by pixel: only the clock strip differs, so they hold for the final head too.


## Settled by me, please look

- **Search's title on iOS 27 is still small and centered** (`light-search`, `dark-search` in `ios-screens-full-27`). On iOS 26 it is large. So `ccb4908` does not do on iOS 27 what it says. side/app-one has since taken that back (`ed7de24`); take that lane's version.
- `4885e56` (the first start made again) ran on the Mac; the `ui` job passed.
- At the largest text the title needs the whole line, so "Not now" stands over it.
- With a light on the map, the day stays as it is offline too; the new line is only for a map with nothing on it.

## Words

- Approved by the lead: "Not now", "Follows your iPad".
- PENDING OWNER: "You’re offline" (the first words of a line the app has, alone, on the map); "Show the whole country" (VoiceOver only).

## For you to decide

1. **iPad words.** side/app-one now says "Follows your device" on every phone. Your ruling here was "Follows your iPad". Both can stand (that is how I tried the merge); or keep theirs and drop `followsYourIPad`, `PhoneModel.isPad` and `onPad`.
2. **The arrow on the map with no school** looks like "where am I" but goes to the whole country; right after "Not now" a tap moves nothing. All readers who met it noticed. A different symbol would fix it. I left it, as the map's look was to stay.
3. **The location question on an iPad** says "on your phone" (`ios/project.yml:50`, held by `check-ios.mjs`). "on your device" would be true on both. Left, as it does not say iPhone.
4. On the open Duo the first map cuts "San Francisco" at the left edge (`light-map-open`). It did so before; the page is just easier to reach now.
5. Settings with no school has no way to add one. My School, Call it and the map do.
6. Pages of the site that say iPhone, not touched: `web/src/copy-app-privacy.ts` lines 40, 41, 42, 45, 46, 50, 56, 60; `web/src/copy-support.ts` lines 50, 51, 52 (line numbers at my base).

On a quiet day this branch alone shows the day, "Live" and a key without numbers. side/app-one's "No closings on the map now." and "Still loading…" fill that and join cleanly with my lines, so I took my own "Loading" line out again.

## Fresh eyes

Three readers who did not build it, each checked by another, on the pictures of the first run:

- A 12-year-old: never stuck, no hard word; the arrow (2 above), San Francisco (4), Settings (5).
- Apple's reviewer on a quiet day: would not reject; the silent quiet map (answered by side/app-one), the arrow, the word "phone" on an iPad (3).
- A phone on a train: five gaps. Four are repaired in `1066f99`: the places were cut off at 60 s on a slow line (now 180 s), the map could stay dark up to 4 minutes after an outage, a hanging read of the chance could delay it by minutes, an open card waited up to 30 s after the network was back. The fifth, silence while loading, is side/app-one's line.

Before that, five readers of the code found 15 things; all were repaired in `18b3d60`.

## Merge with side/app-one (tried against `75ea234`, in a scratch tree, not pushed)

Settled as below, the joined tree passes check-ios, sync-fixtures and all 908 core tests in both zones. It was not built on a Mac.

| File | How to settle |
|---|---|
| `.github/workflows/ios-app.yml` | theirs, with "seven screens" for "five screens" |
| `README.md` (6 places) | mine for the tries' text, then put back their words on the two extensions, on the page a live update opens, and on Call it's dark panel (`#24262c`); count the pictures again |
| `State/LiveRun.swift` | theirs in `kept`, with `if school != nil || opensPage` |
| `Screens/MapLive.swift` (2) | both: my `linePill(...)` and `nextChange`, their `waits:`, `isOffline:` and `key.none` |
| `Words/AppWords.swift`, `app-words.txt` | decision 1 above |
| `Tour/Tour.swift` | both |
| `Tour/TourMap.swift` | my `switch`, with `case "storm", "quiet":` |
| `tour.sh` | both loops, theirs first; close it with its own `done` |
| `Net/LiveSchool.swift` (2) | my comment and `openFiles()`, their `private let phone: KeptFiles`; in `openFiles()` write `open(run.copies)` for `open(KeptItem.files)` |
| `Shell/RootView.swift` (2) | one `readsCountry`: `seesCountry || (schools.chosen.hasNone && (opensLink || !showsPick))`; my `showCountry()`; keep both `chosenAmount` and my `firstScreen(_:)` |
| `check-ios.mjs` (7) | my forms (`page: opensPage`, `atOnce: isOpen || readsCountry`), their `FORM_READS_COUNTRY` rule and sample, both with the new `readsCountry` above; `ROOT_VIEW_CLEAN` needs it too |
| `test-count.txt` | 908 (their 890 and my 18) |
| `ui-test-count.txt` | 48 (their 46 and my 2) |

Pictures: the words files do not conflict, but the picture counts in the README do and must be counted again. The joined tree has had no picture tour.

## Not proven

- Nothing was tried on a real iPhone, iPad or iPhone Duo. The open Duo's pictures are its room drawn on another iPhone.
- The growing waits and the coming back are proven by core tests with a made-up clock. The kit's own part (the places, an open card, the stopped download, the 180 s) was compiled on the Macs and read, but no test loses a real connection.
- A picture of "Not now" with every saved school lost was not taken; the core tests hold the rule.
