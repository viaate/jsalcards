# Plan: one screen for My School and the map

For one builder who has never seen this code, with two Mac rounds at most. Binding above this file: DESIGN.md, pic/one-screen.png and
-light.png, pic/SPECKS.md. This file decides everything they leave open; where it departs from DESIGN.md it says so (2.3, 2.6, 2.8).
Mended once after a cold reader's 25 points, each looked up in the code; section 7 says which were not taken as written. Nothing here was built or run.

Short names: R = `ios/`, K = `ios/SnowlightKit/Sources/SnowlightKit/`, C = `ios/SnowlightCore/Sources/SnowlightCore/`,
T = `ios/SnowlightCore/Tests/SnowlightCoreTests/`, S = `S`.
Line numbers are of base 9fffd5ea7; for MapHost, MapCarried, MapWindow and PanelPlace of 7f641d3f6 (map-mark). The joined head moves them by
some lines: always search by the function's name. All points are of the 402 x 874 window (safe top 62, bar top 791, bottom inset 83).

Rules for you: start on the head the lead gives you (dots + marker joined), in a worktree of your own, branch `side/onescreen`. Push only
that branch and `side/onescreen-try`; never `claude/keen-faraday-oy7yqw`, never `release/`, no pull request, no settings, never start,
rerun or cancel a run. Never take 89ed9e13c, 823da851d or side/app-tonight; leave worktrees cooked-fix and cooked-try and RootView's tab colors alone.
The repo is public: no owner's name, mail, school or town, no model id, no competitor's name, made-up schools only. Before each push read
the whole diff and run `python3 -I S/scan/prepush.py <worktree> 9fffd5ea7` (must end CLEAN). Never --no-verify, never skip or loosen a test.
Heavy builds only under `S/locks/heavy.lock`. Swift 6.4 runs here for SnowlightCore only (S/rebuild/common/APP5.md says how); the kit is
only parsed here (`swiftc -frontend -parse <file>`). Macs have 6.3.3: a `private var` with a default makes the memberwise init private.

## 1. The state of things

**Three screens over two maps.** `RootView` (K Shell/RootView.swift) makes one `MapFeed` (`maps`, 88) and two map hosts, `mapHost` and
`panelHost` (115-117, made in init). A `MapHost` (K Map/MapHost.swift 100) owns one MapLibre view that is handed from page to page;
`MapSlot` (490) is the hole a page leaves for it, `MapHostWatch` (608) does the work: `apply()` 683 sets camera and limits when window,
insets or marker change.
- `Place.tab`: only for the Map tab. Moves freely in the model's limits, opens around the school, tells `WholeCountry`, has VoiceOver's element.
- `Place.panel`: behind My School, Call it, Pick, Search and (open Duo) Settings. Stands so that the school is at the marker's point
  (175,151) at zoom 11; a hand may move it (`letHand` 867, `keep` 892, `MapMoved`), `goBack` 907 returns; the country has no hand there.

**My School** = `MySchoolScreen` (K MySchool/MySchoolScreen.swift; drawn 160-207) -> `PanelStage` (K Panel/PanelStage.swift 44): `MapWindow`
(map, top fade, carried marker and callout) under `RestingPanel` (phone) or `GlassPanel` (open Duo). RestingPanel is one ScrollView over the
whole window: its first row is `MapPad` (a clear view, height = the panel's top, which passes touches to the map: K Map/MapPad.swift), its
second the page. `isLow` and `dragged` are its own state; stops from `PanelHeights.resting(...)` = 260 and 681 (peek 110). `MovesPanel`
(K Panel/PanelDrag.swift 147) is the drag. **Call it** = `CallItPage` 164: the same PanelStage with `endsAtBar: true`, no `tapped`.

**The Map tab** = `MapScreen` (K Map/MapScreen.swift, 357 lines). What each part is made of today and where it goes:

| Part | Today | After |
|---|---|---|
| Day pill | `DayPill` MapControls 40, model `MapLive.pill` | chrome (2.5) |
| Slow note | `MapNote` 133 in the pill's place after 8 s of `live.waits` | chrome |
| Offline / can't reach line | `MapLive.pill` (words `youreOffline` 361, `cantReach` 350) | chrome, same model |
| Round buttons | `MapButtons` 394: layers, locate, "i", country | layers + arrow (or globe), no "i" |
| Layers, chances | `MapLayersMenu` 361, `maps.shown` / `layer` | the same, only while the panel is down |
| Roads | `host.roads`, `hasRoads` @State in MapScreen | `maps.hasRoads`, for the run of the app |
| Key | `MapKey` 223, `live.key`, words `noClosingsNow` 368 | chrome |
| Credit + list | `MapCreditLines` 546 (two lines), "i" -> `MapCreditList` 581 (4 links, the only OpenFreeMap and Terrain links) | one line that is itself the button |
| Card | `MapCardLayer` MapCardView 50, `MapCards` | the same, in the row's place |
| Saved schools' sheet | `MapSheet` (K Schools/), `SavedDaysColumn` SavedDaysList 222, `mapSheetPlace` | middle stop of My School's panel |
| Name over the home school | `MapHomeName`, `HomeSpot`, C Screens/MapNameRoom.swift | gone: the carried marker + callout + the row |
| Whole country, globe | `WholeCountry` 454, `CountryButton` 503 | panel host, only with no school |
| No school picked | the tab itself; My School shows `NoSchoolTab` | `NoSchoolMap` (2.7) |
| Open Duo's saved panel | `MapScreen.floating` 183, `FloatingPanel` | My School's own floating panel |
| iPad | the iPhone app in its iPhone window (device family 1) | the phone's layout; DESIGN point 7 is the open Duo's |
| VoiceOver | element "Map of weather school closings" 153-238 of MapHost | the same element on the panel host |
| Tour | `-tour.screen map`, `.camera`, `.lights`, `.schools`, `.card`, `.thenTab map` | section 3, step 5 |

**Ways into the Map tab today**: the tab; a tap on empty map or on the plain ground behind My School (RootView 630); the nearby card
(`NearbyCard`, same closure); "Not now" on Pick (335-340); a start after "Not now" (`firstScreen` 477-485); the tour. Not one widget, live
card, alert, invitation, saved row or search result leads there, and no "See the map" button exists.

**Two lanes under you.** map-mark: `MapCarried` moves marker and callout in the engine's own frame, `PanelPlace.sees`. map-dots:
`host.know(points)`, `MapFeed.read` hands the points to tab AND panel, `SchoolDots.swift`, `Tour.dots`, `noteMapDots`. Keep all of it; only the
`tab?` halves go.

## 2. The new shape

### 2.1 One host
The panel host stays (`maps.panel`), because the pages that share it must go on unchanged. Go: `MapHost.Place`, `init(place:)`, `mapHost`,
`tab`/`makeTab`/`openTab` in MapFeed, `opensThere`, `open(at:)`, `asked`, `goHome`, `home(of:)`, `fillSchool`, `homeSpot`, the 2 s wait and
`atOnce` of `maps.start`. `MapModel.home(near:)` and all goldens stay. New type in MapHost.swift: `enum MapHandMode { none, school, country }`,
given with `MapStand` (481) as `hand`.
- `.none`: Pick, Search, Settings, the Duo's Settings: as today (tap zooms in, `standAgain` returns, `isZoomed`).
- `.school`: My School and Call it with a known place: as today's `letHand(at: school)`.
- `.country`: My School with no school, or with one whose place is not known yet (2.7): scroll and zoom on, `limit(map, to: model)`; opens at `model.home`. A hand's move
  is kept in a `MapMoved` of its own, `countryMoved`, taken at the middle of the free room (201,426.5); `MapHand` (kept with its tests) says whether there is one. Another
  window, or the return from a page that framed the country anew (Search on the open Duo), sets `constrained(again(countryMoved, middle))`; `showCountry()` = `hand.goesHome { move(home) }`.
`letHand(at:)` takes the mode; `zoomIn` 956 counts as a hand's move in `.school` and `.country`. `tellCountry` works in every mode.

### 2.2 Limits, insets, zoom, home view
| | Panel at rest, page scrolled | Panel down (row or list), open Duo |
|---|---|---|
| Map view | 402 x 336 (rest + 76) until the first touch of the run, then the whole window for good | whole window |
| Layout's insets | all 0 | `mapTabLayout` (62 top, 83 bottom, 0 sides; Duo: beside the panel) |
| School's point | the rest's own: 175,151 (status), 175,140 (details), 175,147 (chance) | the same point, held fast: the map does not jump |
| Zoom there | 11 | 11 |
| Limits | `limitsHand(at:)`: min = the whole country between the insets, max = the model's; none for a school off the continental US | same |
| Home of `.country` | - | middle at y 426.5 as on the Map tab (insets 62/83, NOT the row): every tour camera, light and test point stays |

**The point is held fast.** `panelPlace` gives each rest its own point (also on the closed Duo: marker y 87 and 84 beside, 85 under). A file read while the panel is down can change the
rest (a closing gets its details) and would move the map by 4 to 11 pt under the finger. So `PanelStand.rest` (`MySchoolModel.PanelRest?`) is set as the panel leaves its page stop, and while it is
set the WHOLE `PanelPlace` given to `MapWindow` is reckoned with it and the window's present shape: map and `MapCarried` both, else the marker stands beside its school; a fold still gets its own
place. `raise()` clears it. (The panel's own stops always follow the rest of the page as it is now.) The arrow's flight is then under way to another point, and today's `stand()` 842 would cut it: `flies = (atCountry || (goesBack && flight != nil)) && sameSize && mayFly`.

**The camera is set in the same turn as the size.** MapLibre keeps the MIDDLE of its view when it is resized: grown from 336 to 874 the school would fall by 269 pt. So `apply()` 683, on every change of
the view's SIZE (and of the layout that comes with it), sets limits and then the camera, also under a finger: `again(moved, point)`, with no hand yet `placing(school, point)`. `moved` is always
current, since `regionIsChanging` calls `keep()` at every step; `apply()` never reads the engine's own camera. The drag lives on: each step of the engine's pan is a `moveBy` from whatever camera stands.
Only news of the layout at the SAME size waits for `regionDidChange` while a hand is on the map.

The map view grows as the finger comes DOWN on the pad, before any drag is known (`MapPadView.hitTest`, beside `host?.hear(on:)`): a second closure of the pad, `opens` (it sets `isFree`), is
called only for `event?.type == .touches`, through `Task { @MainActor in }` (nothing may be published while a hit is looked for). `touchesBegan` is too late: the system's scroll view holds content
touches back. Then `isFree = true` with animations off (today's `showAll`, 109). The old `onChange(of: top > highest)` (215) stays as the way in for the grabber.

### 2.3 What lets the panel down, and what brings it back
One closure `letsDown` on the pad (in place of `tapped`), stored by `hitTest` in the host for this finger; Call it passes nil.
**Down to the row, at once and in the same motion** (spring 0.35 / 0.86, `settling(_:)` PanelDrag 214, while the finger goes on dragging):
- any move of the map by hand: pan, pinch, double tap, one-finger zoom: the first `regionIsChanging` with `byHand` (1285);
- a tap that zooms in between several schools; a tap on a school (its card then stands in the row's place); a tap on empty map or on
  the plain ground (the map itself does not move); the nearby card; "Not now"; a start with no school.
**Not**: a touch that only stops a glide, the app's own flights, `keepClear`, a drag that begins on the panel, anything on Call it.
A page that was scrolled goes back to its top (`toTop += 1`) in the same change. The try films one drag on a page scrolled by about 100 pt; if the map leaps there, `toTop += 1` comes only after the finger lifts.
**Up again**: the arrow, a tap on the row, the grabber's tap ("Raise the panel"), a pull that settles at rest. All four end in
`stand.raise()` = stop `.page` AND `host.goBack()`: panel up always means the map is at the school. A pull that settles on the list leaves the
map. If Call it moved the shared map while My School's panel is up, showing My School calls `goBack()`.
**Links** (departure from DESIGN point 10, on purpose): a widget, the live card, an alert, an invitation, a saved row and "Make this my home
school" are no ways into the old Map tab; whoever taps them wants the school. For the home school: panel UP, map back. For another school: its page
in the sheet, as today. Point 10 holds for every way in the list at the end of section 1. RootView has four places that show the home school (`take(row)` 330, `openPage` 714, `openHome` 755 and
780): all four call one function `showHome()` = `days.close(); stand.raise(); selection = .mySchool`.
**The tab itself**: the TabView gets a Binding of its own, whose setter also hears the tab that is shown already: My School tapped again with its panel down -> `raise()`. Coming from another tab changes nothing.

### 2.4 The row
Panel's top at 697 (94 over the bar), grabber 36 x 5 at 704, then at left/right 20, top 717: a box 62 high, its two sides centered. Its touch area begins at 721, under the grabber's button (24 high, 120 wide).
Left: name `.textStrong` (17/22) one line; 2 under it one gray line `.cardNote` (14/18, ink2). Right: the big word `.schoolName` (22/27 bold) in
the status' ink; no word, no space for it. New core file C Screens/SchoolRow.swift: `SchoolRow { name, line, clock: Bool, word, status, spoken }`,
`schoolRow(_ model: MySchoolModel?, kept: PickRow?, offline: ShownText?)`. A page that loads or can't reach has no header, so: name = the header's where there is one, else the kept school's; town = always
the kept school's (`PickLines.kept`, as SavedDays.swift has it; the header has a district and no town).

| Lead of the model | Gray line | Word |
|---|---|---|
| Posted for today (closed, delayed, remote, early) | `fact` ("2-hour delay"), else "Posted 5:42 AM" with the clock glyph, else the day | `CardLines.short(status)`: Closed, Delayed, Remote, Early |
| Posted for tomorrow | "Tomorrow" (`CardLines.when`) and with " · " its `fact`, else its posted line: "Tomorrow · Posted 7:12 PM" | the same |
| Posted, day not known as one of the two | that day's own line ("Tuesday, January 13") | the same |
| Chance | "Chance of no school Tuesday" (the model's `meaning`) | "41%" in ink |
| Nothing, weekend, winter break, day over | `CardLines.nothing(shown.line, off: shown.off)`, as SavedDays calls it: "Open today", "No school today", "No closing or delay on file" | none |
| Loading; `held(.unsaid)` (files are had, the day can't be said) | the school's town, no word about waiting | none |
| No connection, nothing known | the model's own line; if the pill over the map already says that line: the town | none |
| No school | name place says "Pick your school", no gray line, no grabber | none |

The rule goes by the day, not by which of the two leads tells it: from 3:30 PM on the page's own day is tomorrow, and a closing posted at 7 PM is the usual one. New field `which: PostedDay? = nil` on
`Posted` 316 and `OtherDay` 372 (C Screens/MySchoolModel.swift), set where they are made, against `schoolToday`. A page told from the phone's own copies keeps its lead and falls under the lines above.
No new words. VoiceOver: one button "name, line, word", trait button. Largest text: up to XXXL one line each; from the accessibility sizes
on, the word goes under the line and all three may take two lines. Height = max(94, 20 + measured box + 12), but the panel's top is never above half the window.

### 2.5 What stands on the free map ("chrome")
New K Map/MapChrome.swift, laid over the scroll in PanelStage, always in the tree, opacity 0 / no touches / hidden from VoiceOver at rest; opacity 1
with the panel's own spring when it goes down. Only with a live map (`mapBehind`). VoiceOver's order: pill, buttons, map, key, credit, row.
| Thing | Place (panel down) | Moves |
|---|---|---|
| Pill (or slow note) | top 58, height 36 (taller with `DayPill.twoLines`), centered, 16 from both edges | never |
| Layers | 46 x 46, left 340, top = max(110, the pill's foot + 16) | never |
| Arrow "Back to your school" (no school: globe "Show the whole country", only while the country is not whole) | left 340, 54 under the layers' top (164) | never |
| Key | centered, its foot 27 over the panel's top (670): 36 high quiet, 55 with four statuses | with the panel's top, at row and list |
| Credit | one line, right 16, top 21 over the panel's top (676), hit area 28 high; a button "Map attribution" that opens the 4 links | with the panel's top |
At rest: the credit on two lines as today, no chrome, no arrow. No bottom fade; the top fade (96) stays. **Callout and stem fade out while the
panel is down** (the row says the same; the picture shows the marker alone), the marker stays; they fade back in with the page. The fade is an
`.animation(settling, value: isLow)` INSIDE the drawing given to `MapCarried`: a hosting controller does not take over the outer transaction.
On the open Duo the callout stays. Key and credit make way for a card (`UnderMapCard`). Pill and key text stop growing at xxxLarge.
**Marker with nothing known yet**: `MapWindow.marker` is nil while the page loads or can't reach, and `fillSchool`, which drew the Map tab's disc then, is gone. So in these two leads the `.unlit` marker is drawn
(no callout) when there is a live map, the school's place is known, and the panel is down or floats. At rest, and with no live map, as today.
**Card**: today's `mapCardPlace` with `under:` the arrow's measured foot (210 with a one-line pill); foot at 779, over the lowered panel; the row under it is hidden from
VoiceOver and takes no touch; X or a tap on empty map brings the row back; a second tap on empty map does nothing more.
**Layers**: `maps.shown` (chances) is drawn only while My School is the tab shown and its panel is down or floats; at rest, on Call it, Settings, Pick: the closings. One function in MapFeed,
`handOver()`, decides what the host gets; `take(_:)` 687 no longer hands it the closings itself, or every new file would flash them over the chances. The choice comes back with the panel.
`skipsHome` in `MapFeed.tap` (487): true at rest, false when down.

### 2.6 Several saved schools
Stops: 260 page, 461 list (three schools and "Add a school"; 523 with two), 697 row. With one saved school: 260 and 697. A stop nearer than
60 to the next is left out (`PanelHeights.least`). The list is today's `SavedDaysColumn`, unchanged, in its own
ScrollView with its own `KeptScroll`, bottom padding 98; it begins AT the panel's top (its title has 22 of its own above, so the grabber is free and 461 stays true); only the row begins lower (2.4).
A finger on the map goes straight to the row. Tap on a row of the list: that school's page in the sheet; home row: `raise()`; the grabber's tap goes lowest <-> page as today; a tap on the lowered row: page.
A slow pull settles at the nearest place. **A throw** stops at the next one, as today, unless it is hard: new `PanelHeights.hurl = 1200` points a second; an upward throw faster than that passes the middle place to the highest. From 697: at -400 the
list, at -1500 the page; from 461 at -400 the page. (Always to the page would leave the list hard to reach; DESIGN point 5 wants it "when pulled up".)
**A pull inside the list** (`takes` 141): at a middle place an upward drag scrolls the list while rows are left under its foot (`more - scrolled > 0.5`), else it raises the panel; down is the
panel's where the list is at its own top, as today. Raising first would leave the fifth school out of reach, since only four rows fit. Leaving the list takes its scroll back to the top.
Page, list and row lie on one another in the panel; opacity by the panel's top, in core: the lower one comes and the upper one goes in the
last 60 points before the lower stop; what is at 0 takes no touch and is hidden from VoiceOver. Opacity, touches and hiding from VoiceOver are set on the page's CONTENT inside the scroll view, never on the ScrollView, the pad or the grabber: they are one
tree, and the map's finger goes with it. The grabber at list and row is an overlay above the layers, as MapSheet has it (`holdsGrabber: true`), at the page the panel's own; VoiceOver finds one.

### 2.7 No school, open Duo, Call it, motion, state
- **No school**: `NoSchoolMap` (new, K MySchool/): `MapWindow(isFree: true, marker nil)`, a `MapPad` over the window, chrome, and the panel's
  ground 94 high with the row "Pick your school" (opens Pick). No scroll, one height. `NoSchoolTab` stays for Call it. All chosen schools lost: `takenOff` page as today.
- **A school whose place is not known yet** (just picked, or a phone copy with no place; RootView `schoolMap` 364 is nil there today). The phone gets the panel host here too, in mode `.country`, `mapKnowsSchool` false,
  and `isFree` counts as true, so nothing grows later. At rest the map has opacity 0: the plain ground of today, no flash of the country after an ordinary pick. Panel down: country, chrome and
  pill come with the panel's spring, no arrow, the globe as with no school. The place comes: at rest, today's strip at the school; down and untouched, the map flies to the school as the open Duo's does; down and moved by hand, the
  map stays (`moved` is taken anew at the marker's point) and the arrow appears.
- **Open Duo**: panel floats left as today (its own two heights), map always whole; chrome on the free part (`CountryPlace.lineTop` pill,
  `CountryPlace.keyFoot` key), both buttons always there, the arrow only calls `goBack()`. No row; other schools stand at the page's foot. No school: the floating
  panel holds only the row. **Closed Duo**: bar at the side, foot row at 678 - 34 - 94 = 550, everything keeps 84 off the trailing edge.
- **Call it**: own page, own low place (110), lone back button (`MapBackButton`), hand moves the map and no panel: exactly as today.
- **Less motion**: `settling` is nil: panel, chrome, callout change at once; the map jumps (`mayFly` false).
- **State**: stop, rest (2.2), isFree, hasRoads, layer, list's scroll live in `PanelStand` (new K Panel/PanelStand.swift, `ObservableObject`, one, held by
  MapFeed as `stand`). Kept over a change of tab, a fold and a return to the app; a new launch starts at the page. After a fold a stop that does
  not exist there becomes the row. Another home school: page.

### 2.8 The bar
My School gets `endsAtBar: true`. Its strip (`underBar` 287: the panel's ground, 16 fade over it) stays under the bar at every stop, also
under a card. `NoSchoolMap` draws the same strip. That is the whole repair; the tabs get no color.

## 3. Steps (each a commit that builds; one plain sentence + the attribution lines)

**Step 1. Core first.** `The row, its places and the map's place in a grown window, reckoned and tested`
- New C Screens/SchoolRow.swift + `which` in C Screens/MySchoolModel.swift + T SchoolRowTests.swift (11 tests: one per line of the table in 2.4; a closing posted at 7 PM for tomorrow, as the page's
  own day and as the other day; a bare model with a kept school, loading and can't reach; nothing is said twice).
- C State/PanelHeights.swift: `static func onMap(rest:list:row:windowHeight:bottomInset:)` -> up to three tops; `enum PanelStop { page, list, row }`,
  `stop(at:)`, `top(of:)` (missing list -> row), `shown(at top:) -> (page, list, row)`; `hurl` in `settled`, the middle place in `takes` (2.6). PanelHeightsTests + 5: 260/461/697 and also from
  the rests 240 and 288, small phone (667, inset 49) low 524, closed Duo 550 (inset 34) and 563 (inset 21); a missing list; opacities 0/0.5/1 at 401-431-461 and 637-667-697; throws of -400,
  -1200, -1500 from 697 and 461; `takes` at the middle with three schools (up: the panel) and five (up: the list, at its end the panel). Panels with two places: every old test unchanged.
- C State/MapSheetPlace.swift `mapSheetPlace` 55-: new argument `low: Double? = nil`; nil = today's lower stop, so MapScreen and the old tests stay as they are until step 5. One more line in
  the old tests: with `low` the lows are 697 and 550, the uppers and cover 98 the same.
- C State/MapBands.swift: `creditAbovePanel` 21, `keyAbovePanel` 27, `arrowTop` 164 (MapBandsTests 12-27).
- New C State/MapChromePlace.swift: pill, buttons, arrow's foot, key foot, credit top for bottom bar, side bar, floating (7 tests; none touches another,
  on all thirteen windows of MapSheetPlaceTests.phones; one with a pill of two lines at xxxLarge).
- MapMovedTests + 2: `testTheMapStandsTheSameWhenItGrows`: `placing(school, 175, y)` in 402 x 336 with insets 0 and in 402 x 874 with 62/83 puts the same
  place under the same point at the same zoom, within 0.01 pt, for all three rests; the same for `again(moved)`. It compares the two cameras we ask for, NOT what the engine
  shows between them: that the camera comes in the same turn as the size (2.2) only the film and UI test 32 prove.
- CountryPlaceTests 78 renamed `testTheCountryKeepsClearOfThePanel`; FloatingPlaceTests 67-79 renamed likewise; numbers stay.

**Step 2. The bar.** `My School's page ends at the tab bar, as Call it's does, and the tour holds the chosen tab to 3 to 1`
- MySchoolScreen 163-173: `endsAtBar: true`.
- R tools/pixels.swift: a `TabGlyph` check written anew: on `<look>-myschool-cooked-*` and `light-myschool-cooked-back` the chosen tab's darkest
  (dark look: lightest) glyph point against the median of the glass 6 pt beside it, at least 3.0. 823da851d shows the idea (function
  `readable`); write yours for the ground now under the bar, take no commit.
- R tools/tour.sh 516-531: + `WORDS_OF=light-myschool-cooked-1; shoot light light-myschool-cooked-back myschool diff -tour.fixture tour-night -tour.read live
  -tour.habit 1 -tour.thenTab back`. This launch makes no map (`Tour.makesMap` 236), so the parser 349-358 and TourStage get a way of its own for `back` that waits for none: Settings after 0.6 s, My School
  again after 1.2 s, the words written at 1.8 s (today at 0.6 s, which would be Settings').

**Step 3. The host learns what the tab's knew.** `The map behind the pages can show the whole country and be heard by VoiceOver`
- MapHost.swift: `MapHandMode`; `MapStand.hand`; `letHand`, `apply`'s panel branch and `stand()` as in 2.2, `tellCountry`, `showCountry()`; element + `giveVoiceOverLabel` also for `.panel`
  (`view(appearance:)` 153-238), `isAccessibilityElement` only while `isOpen` (panel down or floating). `letsDown` for `emptyTap` (`MapEmptyTap` 416 -> `MapFinger`).
  `byHand` in `regionIsChanging` 1285 -> `letsDown` once per gesture through `Task { @MainActor }`; again allowed after `regionDidChange`.
- MapPad.swift: `letsDown`, `opens` in `hitTest`. SchoolMap.swift 26-70: insets by `isFree`, `.accessibilityHidden(!isOpen)`.
- CountryMap.swift, SettingsScreen, CallItPage: pass `hand: .none` / `.school`. Nothing on the screen changes in this step.

**Step 4. The panel.** `A finger on the map lets My School's panel down to one row, and the map is whole`
- New K Panel/PanelStand.swift, K Panel/SchoolRowView.swift, K Map/MapChrome.swift; `MapFeed` gets `stand`, `hasRoads`.
- PanelStage.swift: new optional `stand:` (nil = today's own `isLow`, for Call it), `row:`, `list:`; RestingPanel reads stop and tops from it; `peek` only
  for Call it; the pad stays ONE view in the same place of the tree in every state (no `if` around it, no `.id`): made anew under a finger it cuts the gesture.
- `MovesPanel(kept:)` gets the list's scroll at the list, the page's at the page. Row and list are layers inside the same ZStack, above `scroll`.
- MapWindow.swift 41-165: `isLow` -> callout/stem opacity, `.unlit` marker (2.5). MapControls: `MapButtons` and `MapCreditLines` get new arguments with today's values as defaults (`locate:` words, `showsCredit:`,
  `onOneLine:`), so MapScreen compiles and looks the same until step 5 takes the defaults and the glyph `credit` out.
- MySchoolScreen: `stand`, row model from its own model and the kept school, saved days for the list (from `maps.days`, as MapScreen 196 does), `openMap` -> `stand.lower()`.
- MapFeed: `tap` 487 lets down before the card opens; `handOver()` (2.5). RootView: `schoolMap` 364 for a place not known (2.7), `showHome()` and the tab's Binding (2.3).
- The Map tab still stands beside it, so the commit builds and can be compared. MySchoolScreen calls `Tour.noteMapWindow` beside `Tour.notePanel`, and NoSchoolMap in step 5 (today only MapScreen 353 does).

**Step 5. The Map tab goes.** `The Map tab is gone: everything it had is on My School's map`
- Delete: K Map/MapScreen.swift, K Map/MapHomeName.swift, K Schools/MapSheet.swift, C Screens/MapNameRoom.swift, T MapNameRoomTests.swift; C State/MapMoved.swift
  `opening(at:)` 71; MapHost and MapFeed parts of 2.1. `MapCards`, `UnderMapCard`, `MapCardLayer`, `MapWindow`, `CountryMap`, TourMap lose `page:` (one host).
- C Screens/ShellModel.swift 14-20 and the tab list: without `.map`; Names.swift 57-98, 158-159: `mapFill`, `mapLine`, `credit` go, with their two asset sets.
- RootView: 88-165 one host; 223-228; 324 `take` -> page; 335-340 `notNow` -> My School; 344-409 (`countryMap`, `schoolMap`, `readsCountry` = no school); 477-485 ->
  `.mySchool` always; 540-550 `maps.start(site: site, school: live)`; 622-697 tabs (My School: school -> screen, `hasNone` -> `NoSchoolMap`, else `EmptyTab`); 645-649,
  851-917 go. K Schools/SchoolDays.swift 176: other schools are read while the list or the Duo's panel shows them, i.e. on My School. `MapFeed.start` 139: without `atOnce`;
  `read()` 352 runs while places are wanted or the list is not had yet.
- `mapSheetPlace`: `low` is no longer optional, `keyAbove` 18 -> 27; MapSheetPlaceTests 67-150: lows 709 -> 697, 596 -> 550, `buttons` 206 -> 152 (two buttons, not three); uppers 461, 523, 410 and cover 98 stay.
- Words: AppWords 18 "Map" stays (nearby card, widgets); `mapShows`/`mySchoolShows` 384-386 and SiteWords `mapLocate` 38 go if nothing else says them; R tools/app-words.txt 15-18, 156, 181-182
  and R tools/sync-fixtures.mjs `TOUR_WORDS` 251-252 follow; `MapControls.standard.locate` becomes "Back to your school".
- Word files (script, section 6): line 2 "Map" out of 242 files; the 28 files with "Map of weather school closings" get the row's words right before that line.
- R tools/check-ios.mjs: comments 77-80; `MAP_FEED_START_FORM` 294-306 without `, atOnce: ...`; `checkMapHost` 3156-3180: one host in the app (`made > 1`), words "one host",
  "a second"; `MAP_FEED_CLEAN` 4487-4489 one host; the samples near 5059 to match. The rule must still fail on its bad samples.
- **Tour** (K Tour/): `-tour.screen map` = My School with the panel down; `myschool` = at rest; so all picture names stay. `TourPlan.makesMap` 236 without `.map`. `isPictured` is always the one host. Facts:
  `tab shown: myschool`, new line `panel: page|list|down`. `Tour.rowLines` writes the row before the map's label. `Tour.noteMapSheet` is called where PanelStage reckons the list's place.
  - *Which school*: a map launch has the home school its LIGHTS have. `storm`, `quiet`, `chance`: new `Tour.stormSchool` = `stormSchools[0].record` over `stormInput`, through a small public helper in C
    Files/SchoolPageFixture.swift around `MapCardInput.told(of:).model` (C Screens/MapCard.swift 135). `country`, `offline`, `updated`, `unreached` and no lights: none, row "Pick your school".
    `-tour.schools` goes before both. Only `RootView.school` asks (`Tour.school ?? Tour.stormSchool`), also for a home school picked in the run (it is from the shard's first fifty).
  - *Which camera*: on a map launch with a school the tour's camera counts as a hand's move: under DEBUG `stand()` does `keep(camera)` (national = `model.home`; `state`, `near` likewise). So `moved` is set, the arrow
    stands, and every light keeps its point. With no school the camera is set as today. `schoolMap` gives the tour's `panelHost` on every map launch; `mapKnowsSchool` = the lights have a school, or `showsTown`.
  - *`-tour.stands list`*: opens at the list; its camera is the home of `mapTabLayout(..., sheetTop: the list's top)`, 165 higher, as today: all `savedPoints` stay true and the key (379-434) is clear of the storm.
- R tools/tour.sh: 312-376 (`tab shown: myschool`, `panel: down`; `panel: list` for the saved ones), 378-415, 423, 485-489, 578, 585-601, 666, 724-733, 785-789; duo.sh 32 pictures stay, facts likewise; R tools/archive.sh 44-57 likewise.
- Counts: R tools/ui-test-count.txt stays 62. R tools/test-count.txt: joined 1151 - 6 + 11 (row) + 5 (heights) + 7 (chrome) + 2 (moved) + 2 (Call it) = **1172**; count `func test` and write the true
  number. Pictures held to words: joined 183 -> **180** (-4, +1), word files -4: map-dots was not committed when this was read, so count both anew on the joined head. Golden files and
  map-windows.json: unchanged; if `gen-golden --check` turns red you changed too much.
- Before the push here: core tests in both zones, `gen-golden.mjs --check`, `check-ios.mjs`, `sync-fixtures.mjs --check`, `map-check.sh`, every Swift file parses.

**Mac round 1** (after step 5). Branch `side/onescreen-try` = the head + one commit of scaffolding: a workflow of its own with its own
concurrency group, made like `.github/workflows/cooked-proof.yml` and proof/cooked/run.sh of side/cooked-try (95f0b286c), and `push` taken out of ios-app.yml,
ios-core.yml, ci.yml IN THAT BRANCH ONLY. The job must END GREEN whatever it finds (a red run mails the owner): write results to files and upload
them. Parts: build + core; all 62 UI tests; tour + pixels; duo; the proof of section 5. Read results with `gh api repos/viaate/jsalcards/actions/...` (REST only).
Look at every changed picture yourself at full size beside pic/one-screen.png. **Round 2**: all repairs at once. Then the lead has the full Mac jobs run on the final head.
Use round 1 well: build with `OTHER_SWIFT_FLAGS="$(inherited) -continue-building-after-errors"` so that one run lists every error, and add three build-only parts for the commits of steps 2, 3 and 4: if the head does
not compile, UI tests 32, 67, 125 of the newest commit that does still tell you something. Parse and read every kit file twice before it.

**Step 6. README.** `The README tells of one screen` (R README.md; search by words, both lanes shift lines): the shell's tabs (225-233), My School (407-459), the Map tab's chapter
(488-608: becomes "The map with the panel down"), panel and drag (738-866), saved schools (878-937), Pick's "Not now" (1135-1216), files' list (1763-1870), VoiceOver (1970, 2495), tour
(3578-3887). The history (4360-4628) stays as written; one new entry at its end.

## 4. Tests and pictures that name the Map tab

### UI tests (62 stay 62)
With the panel down there is no callout to measure by. The new ruler is a light: it must be tappable exactly where the finger took it.
Where a test asked which tab is shown it now asks how the panel stands: "Lower the panel" there = the page is up, "Raise the panel" there = it is down (32, 49, 80, 100, 125, 223, 281).
| Test | Verdict |
|---|---|
| MapMoveTests 32 `testAFingerOnTheMap...` | keep. At rest: callout, no back button. Drag (-20, 60) from 60,190: "Raise the panel" is there, 437 +- 4 under where the grabber stood ("the panel goes down to one row"), callout gone, back button there; light 329.1,79.2 now opens its card at 309,139; Close; back: callout at the start point +- 1, panel at rest, and still so 3 s later |
| 67 `testTheEdge...` | keep. A finger 6 over the panel's edge moves the map: panel down. Back up. Finger on the grabber, 330 down: panel at the row and the map NOT moved (light opens at 329.1,79.2). Then at 201,520 a finger moves the map, the row stays |
| 100 `testAPinch...` | keep. Starts lowered as today; "the panel stays" now means the row; after the arrow both are back. New first step: a double tap at rest lets the panel down |
| 125 -> `testATapOpensTheSchoolOrLetsThePanelDown` | move. Light: card, row gone; Close: row. Arrow. Empty 60,190: panel down, map still: 236.1,173.2 opens "Synthetic Town School 3" |
| 158 `testTheMovedMapStays...` | keep. My School stays down over Settings and back; Call it keeps its own panel under a finger ("the panel stays" remains true there); back on My School the arrow is there |
| MapTapTests 49 | keep. "Show my area" -> "Back to your school" (63). The home school made in the run has its page from `Tour.stormSchool` (step 5), so a panel stands, no `EmptyTab` |
| 80 `testNotNow...` | keep. Selected tab is My School; row "Pick your school" opens Pick; no globe while the country is in view; Call it and Settings offer Pick; the made home school brings the page |
| 136 | keep. "opens on My School", the offline line in the pill |
| 150 `testTheLayersMenu` | keep. "Back to your school" under the layers button (157); "Map attribution" is the credit line (153); tapped, it shows "OpenFreeMap" |
| 184, 198 | keep, points unchanged (camera national, same insets) |
| 223 `testTheSavedSchools...` | keep, `-tour.stands list`, ruler "Settings". Grabber: Lower -> row, Raise -> page; a slow pull to the list again; second row opens its page; home row -> page up |
| 281 -> `testTheGroundAndTheNearbyCardLetThePanelDown` | move. Tap 50,200: row. Tap on the row: page. Nearby card: row |
| MapTextTests 41 | keep, launch unchanged; `engineWords` 58 gains "Map": no tab says it any more, so it could only be the engine's own (its comment at 15) |
| PanelDragTests 34 | keep. Ruler "Map" -> "Settings"; at the low stop the name is the row's button, not a static text (42, throw at 55) |
| 62, 75, 109 | keep; 75 is the Duo's own low place, unchanged |
| IPadTests | keep, same launches. Tabs without "Map" (29); map: "Back to your school" + "Map attribution" (35): its launch has `-tour.lights storm`, so it has the storm's school and a moved camera |
| CallItTapTests 230, 408 | keep; ruler "Map" -> "Settings" |
| SchoolsTapTests, HabitTapTests, MySchoolTextTests, Telling | only word files |

### Core tests
Drop: MapNameRoomTests (5 in the joined head: the name they place is gone), MapMovedTests 118 (no second map to open at the same place). Change: ShellModelTests 13-28, 54-60, 125 (four screens, three tabs);
tab lists in CallItNextTests 326, CallItTests 1045/1198/1244, MySchoolChanceTests 639, MySchoolModelTests 207/415, MySchoolReadsTests 38/414, MySchoolStatesTests 189, PickModelTests 293,
WholePathTests 25; TourWordsTests 94-115 (`dropFirst(4)` -> 3), 183-187; MapLiveTests 267 (button's words), 323-330. All else unchanged. MapHandTests stay (no school).

### Tour pictures
| Picture | Verdict |
|---|---|
| `<look>-map-lights`, `-quiet`, `-chance`, and the two at large text | keep, same launch, new picture: the storm's school on the row, its carried marker, layers and arrow, one-line credit |
| `<look>-map-card`, large text too | keep, same launch (its home school comes with `-tour.schools two`): the card in the row's place |
| `<look>-map`, `-offline`, `-unreached`, `-updated`, `dark-map-state`, `dark-map-national-quiet`, `light-map-moved`, the large ones of these, `light-map-open`, `dark-map-unreached-open` | keep, same launch; lights with no school, or none: row "Pick your school", layers, and the globe where the country is not whole |
| the point at 70%, 45% of `<look>-map-lights` | stays; what it hits is now the carried marker's core: `Wanted.markerLight` / `markerDark` in place of the light's color |
| `<look>-map-saved`, `<look>-map-now-saved`, `light-map-picture`, large text of saved and now-saved | keep, all with `-tour.stands list`; "stands at 461.0, let down at 697.0; 402.0 wide"; pixels.swift `savedPoints` 1637-1672 stay |
| `light-map-saved-open` | drop, with `savedOpenPoints` and its word file: the open Duo has no list; its other schools are in `light-myschool-open-others`, its window facts in `light-map-open` and `dark-map-unreached-open` |
| `<look>-map-dots` | keep, words of `<look>-map-quiet`: the school's unlit marker and its row. `light-map-lights`, `dark-map-lights` carry `-tour.dots shown` in that lane: leave it |
| `<look>-myschool-dots` | keep: page at rest, only the strip under the bar changes |
| `dark-map-archive` (tools/archive.sh, `-tour.camera near`) | keep, words of `dark-map-state`: move both together |
| `light-myschool-moved`, `dark-myschool-away` | keep, same launches: a moved map now means the panel is down, so `moveForThePicture` lets it down too. `movedTownPoints` stay (marker core at 105,187, lit schools); their points on the page go; both word files anew (the row's words). Call it's lone back button is held by UI test 158 |
| `light-myschool`, `dark-myschool` (no school) | drop: the same screen as `<look>-map`; `<look>-map` stays |
| `dark-map-from-myschool` | drop: it proved one map over two tabs; the UI test 158 and the fact "map views made: 1" prove it now |
| `light-myschool-cooked-back` | new (step 2) |
| All other My School pictures | same but for the strip under the bar (`endsAtBar`) |
With `-tour.schools two` `days.isListing` is false: two stops there, the page's and 697.
pixels.swift: tabs 291 three entries (x for My School, Call it, Settings: measure in round 1), 365-383, 542-551, 1175-1213 and 1498-1503 (Duo's column, y measured in round 1), 1584-1587.
A ground point that now hits a speck is moved to free ground; its tolerance is never raised.

## 5. Dangers, worst first
1. **The map jumps or the finger loses it as the panel goes** (view grows, insets change, pad made anew). Off the Mac: step 1's core test, for the cameras only. On the Mac: UI test 32 and, in the
   try only, a film: `simctl io recordVideo` during a slow drag of 120 pt, frames cut by ffmpeg, the marker's x/y per frame printed: steps must be even, no step over 12 pt.
2. **The page's scroll or the panel's own drag takes the map's finger** once the pad is 697 high. UI test 67 (both sides of the edge) and 34; `gestureRecognizerShouldBegin` in MapPad must still refuse outer pans.
3. **The camera set at the wrong moment** (2.2): put off while the size changes, the school falls by 269 pt; set for layout news at the same size, the drag stops and leaps. The film shows either.
4. **The panel goes down by itself**: `byHand` true for a glide's end or a flight. UI test 158 (tabs) and the last line of 32: after the arrow, 3 s later the panel is still up.
5. **Another page inherits the hand, the chances or the country**: Pick, Search, Settings, Call it share the view. Pictures of all four (they exist) must not change; UI test 80 goes through all. On a phone
   Search has no map, so the try makes one launch with `-tour.room open`: move the country, Search, back: the country as it was left.
6. **Hidden layers catch touches or are read out**: page under the row, row under the card, chrome at rest. MySchoolTextTests, MapTextTests and a `Telling` list at each stop in the try's log: every label once.
7. **No school**: hand limits missing at the first frame, map draggable off the country. UI test 80 (drag, globe, back), picture `light-map-moved`.
   **A place that comes late** (2.7): test 80's picked school shows the page with its place unknown. The change to a known one the try films twice (map untouched, map moved by hand), with a launch argument that
   only its scaffolding commit has: `-tour.place late` = the storm's school, its place told after 4 s.
8. **Two flights at once**: arrow = panel up + map back while `keepClear` or a card runs. UI test 125 ends with the arrow right after Close.
9. **Small windows and the largest text**: row over half the window, no list, chrome under the panel. Core tests on thirteen windows; pictures at AX5 (724-733) and tools/phone.sh sizes.
10. **The tour never comes to idle** (map redrawn whole, 118,211 specks): facts "map: idle" in every map picture; `-tour.dots shown`.
11. **The bar's glass under 3 to 1** after a change of tab on iOS 26: `cooked-back` + the new check. If it is still below: tell the lead, color nothing.
12. **Slower at rest** after the first touch (the map is whole under the panel). In the try print the frames per second of a page scroll before and after; if it drops by more than 10: set `isFree` back to false when the page
    has settled at rest and no finger is down.
Real dots can be looked at in the same try on a simulator set to downtown Minneapolis or Buffalo; never at a place that means something to the owner.

## 6. A second builder at the same time
Own worktree on the same head, branch `side/onescreen-two`. **Never touches** MapHost, MapFeed, MapPad, MapWindow, SchoolMap, PanelStage, PanelDrag, MapControls, RootView, MySchoolScreen, ShellModel, Tour*.swift, tour.sh, check-ios.mjs.
- **A. Call it's two faults** (own commit, joins any time). (1) C Screens/CallItModel.swift 561-562: title AND "N of M right" only where rows are (`rows.isEmpty ? nil : ...`); the line "Right this year"
  stays, it is the year's and not this school's. T CallItRecordTests 294: `words(one, other)` for the school with no pick no longer holds "Your picks" nor "1 of 1 right". (2) The limit of three a year (C State/CallIt.swift `asideMost`
  120, `canSetAside` 859-863) STAYS: without it every wrong call could be waved away. But the button does not vanish without a word: new field `usedClosed: ShownText?` beside `saysClosed` (118, 345), set when only the limit is in the way,
  holding the words the button has already (`AppWords.callItWasClosed`): the same pill stands there dimmed and disabled (K CallIt/CallItParts.swift 152 and 223). No new words and no line in app-words.txt:
  the owner approves words first; "You used all 3 this year", in the form of AppWords 96, goes to the lead in your report as a proposal for the next word list.
  Tests: `testThreePicksASchoolYearCanBeSetAside` keeps its three and its nil button and gains the dimmed one on the fourth; + `testAnEmptyListHasNoTitle`, + `testTheButtonIsNotDimmedBeforeTheLimit`. No golden, no picture changes (no fixture is at the limit).
- **B. Word files**: a script (kept in S, not in the repo) that takes line 2 out where it is exactly "Map" and line 1 is "My School" (201 of 217 top files, 17 of 17 in tools/tour-words/ui, 24 of 26 Duo's); 18 files keep a second "Map"
  (nearby card). Hand the diff to the first builder, who commits it in step 5: alone it would turn the tests red.
- **C. pixels.swift**: the 3 to 1 check of step 2, tried on the pictures in S/cooked (good and bad ones exist): bad must fail, good must pass.
- **D. README**: the text of step 6 as a draft file in S; the first builder puts it in and corrects numbers after round 1.
Join order: A first (it meets nobody), then the first builder's steps 1-5 with B and C inside, then D as step 6.

## 7. The cold reader's points that were not taken as written
Of 25, these; all others were right and are mended above.
- **10** (point at 70%, 45% to be dropped): right that a map launch without a school lost it; now the lights bring their school, so the point stays with another color (step 5, Tour).
- **13** (iPadTests need `-tour.schools`): wrong: that launch has `-tour.lights storm`, and with the rule of step 5 the storm's school and a moved camera, so "Back to your school" is there.
- **17** (every throw to the highest place; a pull raises the panel first): right that the list held the panel back; mended by `hurl` and by `takes` at the middle place, since either as written would make the list, or its fifth school, hard to reach.
- **25** (a new line for the limit of three needs the owner's yes): right, so the line is out and the old words stay, dimmed.

## 8. Lead's word on the plan, 20:15Z Dec 27: taken as it stands
- Section 7 is right, all four. The dimmed "My school was closed" stays with its own words; "You used all 3 this year" waits for the next word list.
- 1200 points a second stands until a hand on the owner's phone says otherwise.
- If the owner changes the picture, the change is written here as section 9 and wins over everything above.
- Second builder: worktree /home/user/wt/onescreen-two (branch wip-onescreen-two, base 9fffd5ea7), commits A only; B, C, D as files in S/onemap/two/. Nobody pushes but the first builder.

## 9. Order of joining, 21:25Z Dec 27
- Part A of section 6 is done and good: 09ba6ab4c on wip-onescreen-two. Parts B, C, D are in S/onemap/two/; what is left to do with them: S/onemap/two/FOR-FIRST-BUILDER.md, and the mended pieces of README and pixels.patch.
- Step 1 (core) is built ahead on wip-onescreen (/home/user/wt/onescreen, from 09ba6ab4c). It leaves MapMovedTests, MapNameRoom and MapMoved alone (map-mark changes them): the two tests of step 1 that belong there are written
  into a new file of their own, T/MapGrowsTests.swift, against the functions as they are in 9fffd5ea7, and are looked at again after the join.
- When dots and marker are joined (wip-onemap), that head is merged INTO wip-onescreen (marker and dots win in the files they own), counts are taken anew, and steps 2 to 6 follow there. Branch to push: side/onescreen.
