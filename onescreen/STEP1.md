# Step 1, built and tested (part of side/onescreen)

STEP 1 IS BUILT AND COMMITTED (not pushed; no GitHub run started; nothing sent)

**Head:** 171cc1a4d6c746018da618954793964a3a2fe632 on wip-onescreen, in /home/user/wt/onescreen. It is one commit on 09ba6ab4c, "The row, its places and the map's place in a grown window, reckoned and tested". The worktree is clean. No kit file was changed, so nothing on the screen changes.

## Checks
- **Core tests**, under heavy.lock: 1171 in America/St_Johns and 1171 in Pacific/Kiritimati (1170 XCTest + 1 Swift Testing each), 0 failures. After those runs I added one comment line at the top of SchoolRow.swift; it was only parsed again, not rerun.
- **check-ios:** clean.
- **sync-fixtures --check:** ok.
- **gen-golden --check:** 40 families match, in both zones.
- **Scan against 09ba6ab4c:** CLEAN.
- **Count:** ios/tools/test-count.txt went from 1146 to 1171, and the README line with that number was changed too (about line 233; the second builder's README draft replaces the same line).
- **Not checked:** the kit was not compiled, because there is no SwiftUI here. By grep, no kit type has any of the new names. map-check.sh was not run, because no map file changed.

## Public functions (all in ios/SnowlightCore/Sources/SnowlightCore)

**Screens/SchoolRow.swift (new)**
- `struct SchoolRow { name: ShownText; line: ShownText?; clock: Bool; word: ShownText?; status: StatusKey?; var spoken: ShownText }`
  - `clock` means the clock glyph stands before the line. `status` nil means the word is in plain ink (a chance).
  - `spoken` is computed, so `shownTexts(in: row)` gives name, line, word.
- `func schoolRow(_ model: MySchoolModel?, kept: PickRow?, offline: ShownText?) -> SchoolRow`
  - `kept` is `ChosenSchools.row(of:)` of the home school. `offline` is what the pill over the map says.
  - With model and kept both nil it says "Pick your school".

**State/ChosenSchools.swift**
- `func row(of school: HomeSchool) -> PickRow?` was internal and is public now.

**State/PanelHeights.swift**
- `enum PanelStop { page, list, row }` (CaseIterable)
- `enum PanelRow { above 20; box 62; below 12; gap 2; tap 24; static func height(box measured: Double) -> Double }`
  - The height is at least 94, in whole points. `tap` is counted from the panel's top edge (697 + 24 = 721).
- `static func PanelHeights.lowered(row: Double, windowHeight: Double, bottomInset: Double) -> Double` never goes above half the window.
- `static func PanelHeights.onMap(rest: Double, list: Double?, row: Double, windowHeight: Double, bottomInset: Double) -> PanelHeights`
  - `row` is `PanelRow.height(box:)`. `list` is `mapSheetPlace(...).heights.highest`, or nil with fewer than two schools.
- `func stop(at top: Double) -> PanelStop`
- `func top(of stop: PanelStop) -> Double` (a missing list gives the row)
- `func shown(at top: Double) -> (page: Double, list: Double, row: Double)`
- `settled(_:speed:)`: an upward throw faster than 1200 goes to the highest place; exactly 1200 still stops at the next one.
- `takes(...)`: at the middle place an upward pull scrolls the list while `more - scrolled > 0.5`, then lifts the panel. `more` is the whole overflow, not what is left.

**State/MapSheetPlace.swift**
- `mapSheetPlace(shape:windowWidth:windowHeight:bottom:trailing:head:rows:buttonsFoot:low: Double? = nil)`. Pass `PanelHeights.lowered(...)` as `low`; nil is today's behavior.

**State/MapBands.swift**
- New cases `MapBand.keyAbovePanel` (27) and `.creditAbovePanel` (21).
- `static func MapBands.arrowTop(under layers: Double) -> Double`

**State/MapChromePlace.swift (new)**
- `func mapChromePlace(windowWidth: Double, windowHeight: Double, top: Double, leading: Double, bottom: Double, trailing: Double, pill: Double, panelEnd: Double?) -> MapChromePlace`
  - `top`, `leading`, `bottom` and `trailing` are the safe area. `pill` is the pill's measured height, 0 for none. `panelEnd` is `FloatingPlace.end`, or nil on phones.
- `MapChromePlace { leading, room, trailing, pillTop, buttonLeading, layersTop, arrowTop, arrowFoot, creditTap; func keyFoot(over panel: Double) -> Double; func creditTop(over panel: Double) -> Double }`
  - `arrowFoot` is both `mapCardPlace`'s `under:` and `mapSheetPlace`'s `buttonsFoot:`.
  - The credit's trailing edge is `trailing`. Its touch area runs from `keyFoot` down by `creditTap`.

| Window | Pill top | Buttons' left | Layers top | Arrow top | Arrow foot | Key foot | Credit top |
|---|---|---|---|---|---|---|---|
| 402x874 | 58 | 340 | 110 | 164 | 210 | 670 | 676 |
| Closed Duo (457 wide, bottom inset 21) | 8 | 311 | 60 | 114 | 160 | 536 | 542 |
| Open Duo (bottom inset 21) | 14 | 805 | 66 | 120 | 166 | 624 | 626 |

- On the open Duo the free part is 424 to 851, and the key and credit stay put wherever the panel is.

**Internal only:** `which: PostedDay?` on `Posted` and `OtherDay`, and `CardLines.when(_ which:)`.

## Tests: 25 new
- **SchoolRowTests:** 11
- **PanelHeightsTests:** +5
- **MapChromePlaceTests:** 7
- **MapGrowsTests:** 2, in a file of their own. MapMovedTests, MapNameRoom and MapMoved are untouched.
- **More assertions in old tests:** MapBandsTests and MapSheetPlaceTests. The latter's `Phone` and `phones` are no longer private, so other tests can use them.
- **Renamed, same numbers:** `testTheCountryKeepsClearOfThePanel` and `testTheMapOpensBesideThePanel`.
- The second builder's RowWordsTests.swift was not run against the real `schoolRow`; by reading, its expected rows match.

## What in the plan turned out wrong or needs a decision
1. **Closed Duo's low stop:** 550 holds only with a bottom inset of 34. With 21 (`phones[9]`, the one whose old low is 596) it is 563. Both are tested.
2. **`fact` of a late start has two parts:** "2-hour delay · Starts at 10:00 AM". Today's row shows all of it. Tomorrow's shows "Tomorrow · 2-hour delay", because by my estimate the whole line needs about 286 pt and has about 265. Look at the first picture.
3. **The credit's touch area is 27 high, not 28.** 28 would overlap the key or the panel by a point.
4. **`arrowTop` is a function.** 164 holds only for a one-line pill at a safe top of 62.
5. **"Posted, day not known as one of the two" can't happen today, as I read the model:** closings for later days are dated lines and never lead. It is kept as a guard and tested by setting `which` to nil. On a Friday evening with Monday closed, the row says "No school tomorrow", as the page does.
6. **Offline:** the row falls back to the town only when the pill's text equals the model's own line exactly. If the pill says "You're offline" and the model says it can't reach its data, both are shown. That is the plan to the letter; say if the town is wanted there too.
7. **Accessibility text sizes, by arithmetic, not tested:** the list may begin 66 under the arrow's foot, so a 55-high key would reach 16 pt up level with the arrow. At normal row heights nothing touches on all thirteen windows. Step 5 should look at the largest-text picture with the list open.
8. **Count:** the plan's 1172 assumed the joined head. Here it is 1171; count again after the join.

MapGrowsTests also shows that keeping the strip's old camera while the map grows drops the school by half the growth (269 pt at the 260 rest). So the new camera must be set in the same turn as the new size.


## Notes of a second reader

Verdict: step 1 is sound and follows plan section 2 and step 1. Nothing must be fixed before the join. I changed nothing: /home/user/wt/onescreen is at 171cc1a4d with a clean worktree. My probes and logs are in S/onemap/review1.

CHECKS I RAN
- Core tests under heavy.lock: 1170 XCTest + 1 Swift Testing, 0 failures, in America/St_Johns and again in Pacific/Kiritimati. There are 1171 test functions by grep, and test-count.txt says 1171.
- The scan against 09ba6ab4c ends CLEAN. check-ios is clean, sync-fixtures --check is ok, and gen-golden --check matches 40 families in both zones. The attribution lines are the same as in the commit before.
- Use from outside the package: a small file without @testable calls everything new (schoolRow, ChosenSchools.row(of:), PanelRow, PanelStop, onMap, lowered, stop, top, shown, settled, mapChromePlace and all its places, mapSheetPlace(low:), the new MapBands). It type-checks against the built module in language modes 5 and 6.
- No public init is missing: the kit only receives SchoolRow, MapChromePlace and PanelHeights and never makes one.
- Swift 6.3: by reading, there is no private var with a default and nothing that needs a newer rule. The compiler here is 6.4, so only a Mac proves it. No changed source file and no test expression came up as slow to type-check (limit 150 ms).
- Names: no kit file on this branch uses the new names, nor does wip-map-mark. wip-onemap and wip-map-dots still stood at the base. A trial merge with wip-map-mark conflicts only in ios/README.md and ios/tools/test-count.txt (the count). I could not see side/mac-app.

RECKONED BY HAND, THEN COMPARED WITH THE CODE
| Window | Rests | List | Row | Pill / layers / arrow / arrow's foot | Key foot / credit top |
|---|---|---|---|---|---|
| 402x874 | 260, 240, 288 | 461 (523 with two schools) | 697 | 58 / 110 / 164 / 210 | 670 / 676 |
| 375x667, inset 49 | 205, 196, 237 | 350 | 524 | 28 / 80 / 134 / 180 | 497 / 503 |
| Closed Duo, inset 21 | 140, 114 (under the controls 134) | 410 with two schools, 348 with three | 563 (550 with inset 34) | 8 / 60 / 114 / 160 | 536 / 542 |
- Opacities are 1, 0.5 and 0 over the last 60 points before each lower stop. They always add up to 1.
- Throws from 697: -400 and -1200 go to the list, -1500 to the page. From 461 all three go to the page.
- The kit's `kept.more` is the whole overflow, so `more - scrolled` in `takes` is right. Panels with two places behave as before.
- The picture, measured, agrees: panel 697, key 634 to 670, credit 676, buttons 110 and 164, name and line centered in the 62 box.

ROW'S WORDS WITH REAL MODELS: every line of table 2.4 came out as planned, including:
- closed today seen at 6 AM, 3:29 PM and 5 PM
- both days posted, at 1 PM and 7 PM
- tomorrow's closing on both sides of midnight
- Monday closed, seen on Friday, Saturday and Sunday
- "Open today", a chance, loading, unsaid, out of reach, no school
The second builder's two storm rows also come out of the real schoolRow as RowWordsTests expects.

SMALL THINGS FOR THE LEAD OR STEP 4 (none blocks)
1. PanelHeights.onMap: its comment says the row is never left out, but the row is dropped where it is less than 60 under the page's rest. I found this only on a zoomed iPhone SE (320x568, not among the thirteen test windows), with a chance leading (rest 237) and a row box of about 203 or more, which only the largest text sizes could reach. The panel then can't be let down. One line cures it: `let low = max(lowered(...), rest + least)`.
2. Width, measured with Inter as the stand-in: a closing for tomorrow that was posted on an earlier day reads "Tomorrow · Posted Fri, Jan 15, 7:12 PM". That is about 255 pt, against 252 of room on a 375 wide phone and 250 on the closed Duo beside "Remote". It may be cut there. The builder's reason for shortening the late start holds: the whole line is 297 against 268.
3. Offline with no file: the pill says "You're offline" and the row says "Snowlight can't reach its data right now." This is the plan to the letter; the town would be quieter. Lead's choice.
4. After 3:30 PM with only today's closing on file, the row says "Posted 5:40 AM / Closed" with no day, while the page itself says "Closed today". Also to the letter of the table, but it could be read as tomorrow.
5. SchoolRowTests.testNothingPosted compares with CardLines.nothing, the function the row itself calls, and silently skips tour-calm, which is a chance. Only "No school today" is held as typed words. Typed checks for "Open today" (tour-open) and "No closing or delay on file" would be stronger. Both are right in my probe.
6. Step 4 must hand schoolRow the loading model, never nil, for a chosen school nothing was kept of. Nil for both says "Pick your school". MySchoolScreen's model is not optional today, so this holds.
7. I agree with the builder's points 1, 3, 4 and 7.
