# Report: the map on My School is a map you can move

Branch `side/app-mapmove`, head `b3574a7`. It holds side/app-join at `5d99aaf`; when the last run was read, side/app-join had nothing newer, so no second merge was needed.

**All nine points are built. The Mac run of the head: all five jobs green.**
What a simulator cannot show (feel, smoothness, heat) still needs a real phone: see "Only a real phone shows".
One word needs the owner's OK: **"Back to your school"** (VoiceOver's name for the new button; it is not drawn on screen).

## The nine points

| # | State | How it was checked |
| --- | --- | --- |
| 1 Drag, pinch, double tap | Done. The map engine's own recognizers, the same as the Map tab's, so the same speed, glide and limits. No tilt, no turning, as there. | UI tests: drag, pinch, double tap |
| 2 Panel's finger and map's finger | Done. The finger belongs to where it starts, to the end. | UI test: a drag right over the panel's edge, one by the grabber, and who moved |
| 3 Marker and callout go with the map | Done. Placed from the camera of each frame the map draws. At an edge the callout slides along its stem, stays in the window until the marker leaves, then goes out with it. | Unit tests of the place; UI test; two pictures with pixel points |
| 4 The round button | Done. Above the credit at the right, steps over the callout where that comes by, only there while the map is moved. | UI test taps it; unit tests; pictures. **The flight itself is not machine-tested**: test launches cut instead of flying |
| 5 Taps | Done. A light or dot opens its school; empty map opens the Map tab at the same place. | UI test |
| 6 The place is kept | Done, over tabs and folds. Another home school or a new start begins at the school. | UI test for the tabs; a unit test for a fold. **Not tested by machine:** going back to the school after another home school is chosen |
| 7 Behind Call it | Done, by the same code. `CallIt/*` is untouched. An empty tap there does nothing, as before. | UI test |
| 8 Lights, dots, credit | Done. The credit stays. The archive of school dots is now read on every phone for this map, a piece at a time. | Pictures over the made-up town only; no real tiles or archive in any test |
| 9 Duo, iPad, large text, Reduce Motion, VoiceOver, rest | Built. Nothing is told or drawn while the map rests. | Existing Duo, iPad and large-text pictures and VoiceOver word lists still pass. **Not tested by machine:** moving the map on an open Duo or an iPad, the cut under Reduce Motion as a setting, the button at the largest text size, battery |

## Shared files touched (all under `ios/`)

- **side/real-friends also changes:** `SnowlightKit/.../MySchool/MapWindow.swift`
- **side/real-weather-app also changes:** `SnowlightKit/.../Map/MapHost.swift` (the biggest change of this branch). `MapTaps.swift` and `PanelDrag.swift` are untouched.
- Other app files: `Map/` MapCardView, MapCards, MapControls, MapFeed, SchoolMap; `Panel/PanelStage.swift`; `Shell/RootView.swift`; `Tour/` TourCallIt, TourMap; in the core `Screens/` MapLive, MapZoomed (its header comment only) and `Words/AppWords.swift`.
- New: `Map/MapPad.swift`, core `State/MapMoved.swift`, `MapMovedTests.swift`, `UITests/MapMoveTests.swift`, two word lists in `tools/tour-words/`.
- Tools and docs that merges often meet: `README.md`, `tools/app-words.txt`, `pixels.swift`, `tour.sh`, `ui-test.sh`, `test-count.txt` (981), `ui-test-count.txt` (53). **After a merge the two counts must be counted again.**

## Tests

- New: 9 unit tests, 5 UI tests, 2 pictures (`light-myschool-moved`, `dark-myschool-away`).
- Changed truth: `testTheMapBehindMySchoolOpensTheMapTab` in `MapTapTests` keeps every step and check. Only its comments and one message changed: it runs over the plain ground, with no live map, and now says so.
- No test was skipped or loosened.
- The first full run (52027275688, `080e284`) failed two of the five new UI tests. Both were faults of the tests, not the app:
  - The drag let go too fast, so the map rightly glided on past the finger. The test now drags slower; its check is as strict as before.
  - The made-up town's schools had no names on their cards, and the test looked for a name. They have names now.

## Runs of the head `b3574a7`

- iOS core 52047048589: green.
- iOS app 52047048579: all five jobs green (ui, map, duo, app on Xcode 26.6, app on Xcode 27).
- On Linux, on `080e284`: core tests in two time zones, golden files, fixtures, check-ios, the store dry run and the map check, all clean. On `b3574a7` check-ios, the store dry run and the map check again; the core tests ran on GitHub only, since no core file changed after.
- Two of the six allowed check-running pushes were used.
- Not run: the web app's tests (nothing under `web/` changed).
- Both new pictures of the head's run were looked at. The other map, iPad and Duo pictures were looked at from the first run, not again.

## Only a real phone shows

1. Whether marker and callout stay locked to the map with no shake on a fast flick.
2. Whether drag and glide feel like the Map tab, and the flight back.
3. Heat and battery after a few minutes of moving, and at rest.
4. Real lights, dots and streets away from the school.
5. An open Duo moved by hand (GitHub's image cannot unfold one; its layout is pictured on an iPhone).

## Worth knowing

- The panel map's style is loaded once more at launch, when the address of the dots' archive arrives.
- On phones a tapped school's card stands over the panel's foot. No picture shows it; the UI test checks its place.
- On the open Duo a tap on empty map does nothing to a moved map.
