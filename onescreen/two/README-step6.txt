PLAN step 6, "The README tells of one screen": every change to ios/README.md, in the order of the file.
Put in with: python3 -I readme.py <ios/README.md> [--write]   (it finds words, not lines)
Made for the joined head: map-dots, map-mark (63651e48f) and wip-onescreen-two (09ba6ab4c) in one. On a README without map-mark five pieces have
no place, since their words are map-mark's, and nothing is written: the two on MapCarried, the way back, the school's name, and "by hand".
"@@ name", the words as they stand, "==>", the words that take their place, "@@end". Words in [[ ]] wait for the Mac's round 1.

By hand, since the numbers are the joined head's own (search by the words; the numbers are PLAN's, count them anew):
- rule 6: "`tests.count`, ... today: ... of XCTest's and one of Swift Testing's": the plan has 1172, so 1171 and one; two more if RowWordsTests.swift goes in.
  The plan reckons with five new tests in map-dots; it had eight at 21:00Z, not yet committed.
- The workflows: "the words of ... pictures equal": 180, of them 90 on the app jobs (91 with the probe; `light-myschool` and `dark-myschool` go) and 90 on the
  `map` job (`dark-map-from-myschool` and `light-map-saved-open` go, `light-myschool-cooked-back` comes).
- The table of the pixel lines, "the tab points printed only (a card may lie behind the bar's glass)" (`-closed-next` and its like) and "its tab points printed only"
  (`-delayed-next`): no card lies there any more, so judge those points as on `-closed` and take the words out.
  The map's own ("but the map, whose three are printed only") lie over the panel's ground now too, so they can be held to `sheet` in the same way.
- The port, "sixteen tour pictures" was old before this.
The history (from "What the first runs proved" on) stays as it is, with one entry more at its end.

@@ rule 5: one map
The maps are made and the engine started only with a school chosen, behind Pick on
   the open iPhone Duo, or after its "Not now", and never on a launch of the picture tour, whose own maps read files of the
   app alone (`map.host`).
==>
The one map is made and the engine started only with a school chosen, behind Pick on
   the open iPhone Duo, or after its "Not now", and never on a launch of the picture tour, whose own map reads files of the
   app alone (`map.host`).
@@end

@@ the Duo's tour: the saved schools
the saved schools' sheet on the
Map tab, over the map's own engine (`duo-closed-light-map-saved`)
==>
the saved schools in
My School's panel, over the live map (`duo-closed-light-map-saved`)
@@end

@@ the Duo's tour: the tab screens
the four tab screens, and none on Pick;
==>
the screens of the three tabs, and none on Pick;
@@end

@@ pixels: the ground
(50%, 75% on `<look>-myschool` and `-callit`)
==>
(50%, 75% on `<look>-callit`)
@@end

@@ pixels: the map's tabs
| the tab screens but the map, whose four are printed only |
==>
| the tab screens but the map, whose three are printed only |
@@end

@@ pixels: the tabs' places
94% from the top, at x 10%, 28%, 45%, 61% (My School, Map, Call it, Settings), inside each tab's capsule
==>
94% from the top, at x [[three x: My School, Call it, Settings]]% (My School, Call it, Settings), inside each tab's capsule
@@end

@@ pixels: the other tabs
(the system's capsule); the other three within 10 of it
==>
(the system's capsule); the other two within 10 of it
@@end

@@ pixels: no school picked
| `<look>-myschool`, `-callit` (no school picked) | the boxes
==>
| `<look>-callit` (no school picked) | the boxes
@@end

@@ pixels: closed
50%, 75%; the four tab points at 94% | `sheet` (`#ffffff` / `#1b1c21`) within 8, the panel's ground below the season card; the tab points as above, held to `sheet` (the bar floats over the panel) |
==>
50%, 75%; the tab points at 94% | `sheet` (`#ffffff` / `#1b1c21`) within 8, the panel's ground below the season card; the tab points as above, held to `sheet` (the page ends at the bar, and under it lies the panel's own ground) |
@@end

@@ pixels: the moved town
| `light-myschool-moved`, `dark-myschool-away` (the `map` job: that town moved by a hand) | `-closed-next`'s points but 5%, 23% and 43%, 17%; on `-moved` 26%, 21% and 41%, 24%; on `-away` 20%, 14% | as there; the closed marker's core
==>
| `light-myschool-moved`, `dark-myschool-away` (the `map` job: that town moved by a hand, and so the panel down) | on `-moved` 26%, 21% and 41%, 24%; on `-away` 20%, 14% | the closed marker's core
@@end

@@ pixels: the Duo's saved schools
(the Map tab's sheet of saved schools)
==>
(the saved schools in My School's panel)
@@end

@@ pixels: the chosen tab, a row of its own before the tapped school's card
| `light-map-card` (the `map` job: a tapped school's card) |
==>
| `<look>-myschool-cooked-*` but `-why`, and `light-myschool-cooked-back` (the same after a change of tab and back) | the chosen tab's icon, x [[57 to 77]] pt, y 806 to 824 pt, and the 6 pt of glass on each side of it | a quarter of the icon's box at least 3 to 1 against the glass, as WCAG counts it, on the worse side: the tab can be read whatever the page has at its foot |
| `light-map-card` (the `map` job: a tapped school's card) |
@@end

@@ pixels: the open Duo's saved schools go
| `light-map-saved-open` (the same in the open Duo's room) | 47%, 60% and 21%, 62%; down x 44% and 90% from y 42% to 62%; the boxes from x 3% to 25% at y 38%, 41% and 44%, 1% high | the map beside the panel and under its foot, `mapBg` within 8; the bare map all the way, within 16, so the country keeps clear of the panel and of the side controls; each row's words at least 60 from it |

==>
@@end

@@ pixels: the chance
(the panel's margin: the rows run under the chance); the four tab points at 94%
==>
(the panel's margin: the rows run under the chance); the tab points at 94%
@@end

@@ pixels: the first read
| `<look>-myschool-{loading,cant-reach}` (route step 8, D5) | 50%, 75%; the four tab points at 94%
==>
| `<look>-myschool-{loading,cant-reach}` (route step 8, D5) | 50%, 75%; the tab points at 94%
@@end

@@ pixels: the other states
(3% where a card lies there); the four tab points at 94%
==>
(3% where a card lies there); the tab points at 94%
@@end

@@ pixels: Call it
5%, 23%; 43%, 17%; 50%, 34%; the four tab points at 94%; and what the state draws
==>
5%, 23%; 43%, 17%; 50%, 34%; the tab points at 94%; and what the state draws
@@end

@@ the Duo's sizes: the column of the tabs
the four tabs sit in a bottom-aligned column 48 pt wide (x 394, y 392 to 654)
==>
the three tabs sit in a bottom-aligned column 48 pt wide (x 394, y [[top]] to 654)
@@end

@@ the open Duo: the tabs
**The tabs there.** My School and Call it: their panels. Settings: its page in the panel, over My
School's map and marker. Map: the live map with the saved schools and their days in a short panel at the
left ("Every saved school's day" below), and the map's home view, its pill and
its key in what is left beside it. "Why 64%"
==>
**The tabs there.** My School and Call it: their panels. Settings: its page in the panel, over My
School's map and marker. The map is whole behind each, and beside My School's panel stand the day's pill, the
round buttons and the key ("The map with the panel down" below). "Why 64%"
@@end

@@ the open Duo: one map view
The two map
views stay two: on the open Duo Settings, Pick and Search only borrow the one behind My School, by
the rule that gives it to Call it (`MapSlotView`).
==>
There is
one map view: on the open Duo Settings, Pick and Search borrow it from My School, by
the rule that gives it to Call it (`MapSlotView`).
@@end

@@ the country behind Pick: which view
So the map there is the whole country, with today's lights: the app's second
map view, the one that later stands behind My School, over the whole display.
==>
So the map there is the whole country, with today's lights: the app's one
map view, which later stands behind My School, over the whole display.
@@end

@@ the country behind Pick: its room
so does the Map tab's country of its own
  panel and the side controls (`mapTabLayout`).
==>
so does My School's country, with
  no school picked, of its own panel and the side controls (`mapTabLayout`).
@@end

@@ the country behind Pick: made at once
Both maps are made at once there, with no school archive
==>
The map is made at once there, with no school archive
@@end

@@ the country behind Pick: the credit
stands at every distance, as the Map tab's credit button does, and never comes late.
==>
stands at every distance, as My School's does, and never comes late.
@@end

@@ panels: their heights
| My School and Call it, at the window's foot (every iPhone, the closed Duo) | as drawn; let down until its first two rows, 110 pt, stand over the tab bar, with the map free above; and, where the page is longer than its room, up to the top of the screen | drawn |
| The Map tab's saved schools, at the window's foot (every iPhone, the closed Duo) | as high as shows its rows whole, up to half of the window; let down until the title alone stands over the tab bar | drawn |
| My School, Call it, Settings and Map's saved schools, floating (the open Duo) |
==>
| My School, at the window's foot (every iPhone, the closed Duo) | as drawn; let down to one row, 94 pt over the tab bar, with the whole map free above; with two or more schools saved also between the two, as high as shows their rows whole, up to half of the window; and, where the page is longer than its room, up to the top of the screen | drawn; none with no school picked, where the row is all there is |
| Call it, at the window's foot (every iPhone, the closed Duo) | the same, but let down until its first two rows, 110 pt, stand over the tab bar, and with nothing between | drawn |
| My School, Call it and Settings, floating (the open Duo) |
@@end

@@ panels: a throw
second, to the next one the way it was thrown. A finger that has stood still
==>
second, to the next one the way it was thrown, and thrown up faster than 1200 past the saved schools to the page. A finger that has stood still
@@end

@@ panels: a finger on the map
is the map's to the end, and moves no panel and no page
  (`Map/MapPad.swift`, "The map behind My School" below); one that starts
==>
is the map's to the end, and drags no panel and no page
  (`Map/MapPad.swift`, "The map behind My School" below); My School's panel goes down by itself as that map moves. One that starts
@@end

@@ panels: what is let down
- What is let down shows its first rows: the 110 pt grow with the reader's text size, and a page
==>
- What is let down shows its first rows, My School's its one row: both grow with the reader's text size, and a page
@@end

@@ My School with no school picked
**With no school picked** My School and Call it each say what they will show, with their own glyph and one
button that opens Pick (`Shell/NoSchoolTab.swift`, the words in `ShellModel`; Settings has a row for it, "Pick your school",
where the saved schools will stand), centred in the free room as
Apple's ContentUnavailableView is. A person meets them after "Not now" on Pick,
==>
**With no school picked** My School is the map of the whole country with the row "Pick your school" at its foot, which opens Pick
(`MySchool/NoSchoolMap.swift`; "The map with the panel down" below). Call it says what it will show, with its own glyph and one
button that opens Pick (`Shell/NoSchoolTab.swift`, the words in `ShellModel`), centred in the free room as
Apple's ContentUnavailableView is, and Settings has a row for it, "Pick your school",
where the saved schools will stand. A person meets them after "Not now" on Pick,
@@end

@@ My School with no school picked: the map's part
(`RootView.showsPick`). The Map tab has its map then too, of the
whole country ("The live map" below); only a debug launch that makes no map shows such a page there. With a
school picked, a window with no room for the panel shows the tab's name alone (`Shell/EmptyTab.swift`), and the
Map tab its plain ground until its map is made.
==>
(`RootView.showsPick`). With a
school picked, a window with no room for the panel shows the tab's name alone (`Shell/EmptyTab.swift`).
@@end

@@ My School: the bar
the cards: the other posted days, the next day's chance, the season, and the schools around ("What the
renders add to a status's page" below). Three states are built,
==>
the cards: the other posted days, the next day's chance, the season, and the schools around ("What the
renders add to a status's page" below). The page ends at the tab bar's top edge, and under the bar lies
the panel's own ground, as on Call it (`endsAtBar`, `Panel/PanelStage.swift`): over a dark card iOS 26 turned the bar's glass dark and its
tabs could not be read, whatever color they were given. Three states are built,
@@end

@@ the glyphs: three tabs
The draft's own glyphs, never system symbols, for the four tabs (filled when chosen, line
when not) and the clock beside Posted: 9 files in
==>
The draft's own glyphs, never system symbols, for the three tabs (filled when chosen, line
when not) and the clock beside Posted: 7 files in
@@end

@@ the glyphs: the map's go
| `glyph.map.fill`, `glyph.map.line` | `mapFill.svg`, `mapLine.svg` | 0 0 24 24 | `c25af3e6a90231d1`, `f7530d9f9b1f4fcf` |

==>
@@end

@@ the largest text on My School
Posted's line lies under its glass, where the panel scrolls.
==>
Posted's line comes as the page scrolls.
@@end

@@ the count of Duo pictures
(two of them Pick's, one the saved schools' sheet, one Call it's)
==>
(two of them Pick's, one the saved schools', one Call it's)
@@end

@@ what is outside now: a picture's name
Closed's, the chance's, the Why page's and the Map tab's, light.
==>
Closed's, the chance's, the Why page's and the saved schools', light.
@@end

@@ the schools around: the table
whose lights are the day's own. A tap on the card opens the Map tab |
==>
whose lights are the day's own. A tap on the card lets the panel down |
@@end

@@ the schools around: the order
around are My School's alone: the card opens the Map tab, which stands at the home school, so the page of
another school has none.
==>
around are My School's alone: the card shows the map around the home school, so the page of
another school has none.
@@end

@@ Pick: "Not now"
closes Pick with none and opens the Map tab: the map of the whole country, with everything
it has with a home school but what is that school's own.
==>
closes Pick with none and opens My School's map, of the whole country, with everything
it has with a home school but what is that school's own.
@@end

@@ Pick: the next start
and opens on the Map tab from then on, with no Pick,
until a school is picked; the button on My School and Call it and the row in Settings open Pick again.
==>
and opens on that map from then on, with no Pick,
until a school is picked; the row on My School, the button on Call it and the row in Settings open Pick again.
@@end

@@ Search with nothing typed
each with its day in the rows of the
  Map tab's sheet;
==>
each with its day in the rows of
  My School's list;
@@end

@@ Call it: seen whole
(`endsAtBar`, `Panel/PanelStage.swift`; My School's runs on behind the glass): under
==>
(`endsAtBar`, `Panel/PanelStage.swift`), as My School's does: under
@@end

@@ the live map: what it is
The Map tab shows the site's own map with a light at every school that is closed, delayed, remote
or leaves early today, in both looks, and the school's own part of it stands behind My School's panel and
Call it's. It draws approved draft 3's map (`d3t/map-full-light.html`).
==>
My School stands on the site's own map, with a light at every school that is closed, delayed, remote
or leaves early today, in both looks: a strip of it over the school's page, and all of it once the panel is let down
("The map with the panel down" below). Call it has the same strip. It draws approved draft 3's map (`d3t/map-full-light.html`).
@@end

@@ the live map: MapFeed
changes or a clock turns, makes the two maps, and counts the schools around the home school |
==>
changes or a clock turns, makes the one map, says what it shows, and counts the schools around the home school |
@@end

@@ the live map: what the map carries
| `Map/MapCarried.swift`, `Map/MapHomeName.swift` | what a page draws at the school, carried by the map: My School's and Call it's marker with its stem, its callout and the friends round it; and the Map tab's name over its marker |
==>
| `Map/MapCarried.swift` | what a page draws at the school, carried by the map: My School's and Call it's marker with its stem, its callout and the friends round it |
@@end

@@ the live map: the files of the page
| `Map/MapScreen.swift`, `Map/MapControls.swift`, `Map/SchoolMap.swift` | the Map tab's page, its fades, pill, buttons and key; the map behind My School and Call it |
==>
| `Map/SchoolMap.swift`, `MySchool/MapWindow.swift` | the map behind My School and Call it, with the school's marker and callout |
| `State/MapChromePlace.swift`, `Map/MapChrome.swift`, `Map/MapControls.swift` | where the pill, the round buttons, the key and the credit stand on the free map, and each of them drawn |
| `Panel/PanelStand.swift`, `Screens/SchoolRow.swift`, `Panel/SchoolRowView.swift`, `MySchool/NoSchoolMap.swift` | where My School's panel stands; what its one row says, and the row drawn; the screen with no school picked |
@@end

@@ the live map: no school picked
- **With no school picked** the map opens on the whole country, the second round button, under the credit's, is a globe that goes back there and says so
  to VoiceOver ("Show the whole country"), and there is no marker. While the whole country is in view there is nothing to go
  back to and no globe, so none at the start; the credit's button is the first there and never moves. In view is:
==>
- **With no school picked** the map opens on the whole country, the round button under the layers' is a globe that goes back there and says so
  to VoiceOver ("Show the whole country"), and there is no marker. While the whole country is in view there is nothing to go
  back to and no globe, so none at the start. In view is:
@@end

@@ the live map: where it stands
- The map opens around the chosen school as the site opens around a visitor who gave their place
  (`viewLimits`' `near`), and the first round button goes back there. The app asks for no
  location for it. A place found later moves the map unless a person has moved it by then, and
  another school chosen moves it wherever it is; the same school's place, read again with a new
  edition of the directory, moves nothing. A fold or an unfold of the Duo opens it anew for the
  new window, unless a person has moved it.
==>
- The map stands at the chosen school, and the round button goes back there. The app asks for no
  location for it. A place found later moves the map unless a person has moved it by then, and
  another school chosen moves it wherever it is; the same school's place, read again with a new
  edition of the directory, moves nothing. A fold or an unfold of the Duo sets it anew for the
  new window, unless a person has moved it.
@@end

@@ the live map: no second view
 The Map tab has its own view, which is made when that
  tab is opened and not before.
==>
@@end

@@ the live map: whose map it is
("© OpenMapTiles", "© OpenStreetMap contributors": the Map tab's own words, `MapCreditLines`), with no tap needed:
==>
("© OpenMapTiles", "© OpenStreetMap contributors", `MapCreditLines`), with no tap needed:
@@end

@@ the live map: the links
VoiceOver; the links stay behind the Map tab's "i". On the open Duo
==>
VoiceOver; the links open from it once the panel is down. On the open Duo
@@end

@@ the live map: a hand
- **A hand moves that map** as it does the Map tab's, on every phone and behind Call it too: one finger moves it, two
  fingers and a double tap zoom it, with the engine's own recognizers and so the same speed, glide and limits; it turns and tilts
  no more than the Map tab's. The page's scroll
==>
- **A hand moves that map** on every phone, behind Call it too: one finger moves it, two
  fingers and a double tap zoom it, with the engine's own recognizers and so its own speed and glide, within the site's limits; it neither
  turns nor tilts. The page's scroll
@@end

@@ the live map: what the map carries, the Map tab's name
  At rest the way is nothing, so the drawing is to the pixel where the page has it, also before the map has drawn. The Map tab's
  name goes the same way.
==>
  At rest the way is nothing, so the drawing is to the pixel where the page has it, also before the map has drawn.
@@end

@@ the live map: the way back
- *The way back* is one round button, with the locate mark, over the credit at the right ("Back to your school" for
  VoiceOver). It is there only while a hand has moved the map, stands over the callout where that has come to rest at its place
  (`MapBack`), and flies the map back, or cuts for a person who asked for less motion. A moved place
==>
- *The way back* is one round button, with the locate mark ("Back to your school" for VoiceOver). On My School it stands under the
  layers button, while the panel is down and on the open Duo always; on Call it over the credit at the right, only while a hand
  has moved the map, and over the callout where that has come to rest at its place (`MapBack`). It flies the map back, or cuts for a
  person who asked for less motion. A moved place
@@end

@@ the live map: a tap behind My School
- *A tap on the map behind My School* that means a school opens its card, or comes closer to several, as on the
  Map tab. One where no school is opens the Map tab, as the card of the schools around does, and that map then opens at
  the place this one shows (not on the open Duo). Over the plain ground, with no live map, a drag is the page's.
==>
- *A tap on the map behind My School* that means a school opens its card, or comes closer to several ("A tap on a school"
  below). One where no school is lets the panel down, as the card of the schools around does, and the map stays where it
  is. Over the plain ground, with no live map, a drag is the page's.
@@end

@@ the live map: how far down the view goes
The map ends just below the panel's top edge until the panel is first let down, and
  from then on reaches the window's foot
==>
The map ends just below the panel's top edge until a finger first comes to it or the panel is first let down, and
  from then on reaches the window's foot
@@end

@@ the live map: how it differs, the buttons
Under the layers button and the locate button stands the site's own credit button (with no school the
credit is the second, and the globe under it, above), which the map's data asks for. The pill and the key
==>
The credit, which the map's data asks for, is one line over the row, and that line is the button that opens its four links. The pill and the key
@@end

@@ the live map: how it differs, the school's name
On the Map tab the chosen school has its marker and,
over it, its name with the same chip My School's map has (`Map/MapHomeName.swift`), which the map carries with the marker (above) and which takes no touch;
it is hidden while it would run under the pill, the key or the sheet, and beside the round buttons it slides aside and ends before
them (`MapNameRoom`).
==>
With the panel down the chosen school has its marker alone, since the row says its name and its day.
@@end

@@ the live map: the chances
The pill says tomorrow's date and when the chances were
  made, and the chip beside the home school's name is of that day too: its chance, or what it has posted for tomorrow.
  A tap opens a school as ever, and only this map changes: the one behind My School, the schools around and the saved
  schools' days stay on what is posted.
==>
The pill says tomorrow's date and when the chances were
  made. A tap opens a school as ever. The chances are on the map while My School's panel is down or, on the open Duo, floats: under a phone's page, and
  behind every other page, it shows what is posted, as the schools around and the saved schools' days always do, and the choice comes back with the map.
@@end

@@ the live map: the credit under the layers
- *Roads* hides the street tiles' roads, bridges, tunnels and their names (`MapNames.roadLayers`), and shows again just those the
  style itself had in sight.
- The credit button stays where it is under all of it.
==>
- *Roads* hides the street tiles' roads, bridges, tunnels and their names (`MapNames.roadLayers`), and shows again just those the
  style itself had in sight.

### The map with the panel down

My School is one screen on one map. At rest it is the school's page with a strip of the map over it; with the panel down it is the
whole map, with one row for the school at its foot.

- **What lets the panel down**: the first move of the map by a hand, in one motion and with the finger still on the map; a tap that opens a
  school or comes closer to several; a tap where no school is, or on the plain ground; the card of the schools around; "Not now" on Pick, and a start with no school.
  Not a touch that only stops a glide, not a flight of the app's own, and nothing on Call it, whose panel stays.
- **What brings it back**: the round button, a tap on the row or the grabber, a pull up, and My School's tab tapped once more. Each takes the
  map back to the school as well, so with the page up the map is always there. A widget, an alert, the live card, an invitation and "Make
  this my home school" open the page. Where the panel stands is kept while the app runs, over the tabs and a fold; a new start has the page.
- **The map does not jump.** Its view grows from the strip to the whole window under the finger, and an engine that is handed another size keeps
  the middle of its view: so the camera is set in the same turn as the size, and the school stays under the same point, at the same zoom
  (`MapMovedTests`). That point is held also when a file read meanwhile gives the page another rest.
- **The row** (`Screens/SchoolRow.swift`, `SchoolRowTests`) has the school's name, one gray line under it and, where there is one, the big word at
  the right: Closed, Delayed, Remote or Early, or the chance, "41%". The line is what the district said ("2-hour delay"), else
  when it posted, with "Tomorrow" before it where that is the day; under a chance, its day; with nothing posted, what the school's card says
  of that; and while nothing is known, the school's town. VoiceOver reads it as one button. At the accessibility text sizes the word goes under the line.
- **On the free map** stand the day's pill, the layers button and the one that goes back, and over the row the key and the credit, which go with the
  panel (`State/MapChromePlace.swift`). At rest there is none of it but the credit on two lines. The callout fades with the page, and the marker stays. A tapped
  school's card takes the place of the row and the key.
- **With two or more schools saved** the panel can also stand between the two, with each school's day ("Every saved school's day" next). A finger
  on the map takes it past that, down to the row.
- **With no school picked** the row says "Pick your school" and opens Pick. A school just picked, whose place is not known yet, has the
  country behind its row, and the map flies to it when the place comes, unless a hand has moved it by then.
- **On the open Duo** the map is whole at all times: the pill, the buttons and the key stand on the free part of it, the callout stays, and the panel
  keeps its two heights. Its one row is "Pick your school", which is all the panel holds with no school picked.
@@end

@@ a tapped school: what it offers
"Make this my home school", which goes on to
My School, or "Save this school",
==>
"Make this my home school", which brings up
its page, or "Save this school",
@@end

@@ a tapped school: with none picked
With no school picked or every saved one no longer
listed, over Pick or on the Map tab, it offers the home school alone:
==>
With no school picked or every saved one no longer
listed it offers the home school alone:
@@end

@@ a tapped school: the flight
On the Map tab that is the person's own move: no later file takes it back, and the
  first round button does.
==>
Behind My School that is the person's own move and lets the panel down: no later file takes it back, and the
  round button does.
@@end

@@ a tapped school: where the card stands
- *Where it stands*: over the tab bar, in the key's place, never higher
==>
- *Where it stands*: over the tab bar, in the place of the row and the key, never higher
@@end

@@ a tapped school: behind Call it
On every other phone the card of a
  school tapped behind My School or Call it stands over the panel's foot, and a tap where no school is opens the Map tab
  behind My School, and does nothing behind Call it.
==>
On every other phone the card of a
  school tapped behind Call it stands over the panel's foot, and a tap where no school is does nothing there.
@@end

@@ what proves the map: the first pictures
**What proves it.** The core tests and golden files on every machine; the two styles, which
`export-style.mjs --check` holds to the site's; and two pictures of the `map` job,
`<look>-map-lights`: the lights of a made-up storm of 291 schools with the key, the pill, the buttons
and the marker, from the fixture
==>
**What proves it.** The core tests and golden files on every machine; the two styles, which
`export-style.mjs --check` holds to the site's; and the pictures `<look>-map-*`: the tour's screen `map` is My School with the panel
down, and `myschool` the page at rest. `<look>-map-lights`, of the `map` job, has the lights of a made-up storm of 291 schools with the
key, the pill, the buttons, the marker and the row of one of its schools, from the fixture
@@end

@@ what proves the map: a start with no network
and a start with no network after "Not now" opens on the Map tab and
says so.
==>
and a start with no network after "Not now" opens on that map and
says so.
@@end

@@ what proves the map: the moved town
`light-myschool-moved`, the marker and callout gone with the map, and
`dark-myschool-away`, the school out of sight, each with the button back.
==>
`light-myschool-moved`, the marker gone with the map, and
`dark-myschool-away`, the school out of sight, each with the panel down and the button back.
@@end

@@ what proves the map: by hand
button, a tap on a school and on empty map, the other tabs and Call it, each time asking where the
callout and the panel then are; and after the drag it taps a light where it is only if it has gone as far as the callout.
==>
button, a tap on a school and on empty map, the other tabs and Call it, each time asking where the
panel stands, and where the map does: by the callout at rest, and with the panel down by a light, which opens its card only where the finger took it.
@@end

@@ what proves the map: the ground and the card
then the card of the schools around: each
opens the Map tab.
==>
then the card of the schools around: each
lets the panel down.
@@end

@@ the saved schools: where the rows are
**The days.** Where two or more schools are saved, the Map tab has approved draft 3's sheet "Saved
schools" over the tab bar (`d3t/map-light.html`): a row for each, with its name and its day under it,
"Closed today · Posted 5:42 AM", so a parent of three sees three answers with no tap. With one, the map
stays full, as `d3t/map-full-light.html` has it. The open Duo's panel has the same rows
(`duo/html/land-map-light.html`), from one school on. Search has the same rows while nothing is typed.
==>
**The days.** Where two or more schools are saved, My School's panel can stand between its page and its row, with approved draft 3's
list "Saved schools" (`d3t/map-light.html`): a row for each, with its name and its day under it,
"Closed today · Posted 5:42 AM", so a parent of three sees three answers with no tap. With one there is no such height, nor on
the open Duo. Search has the same rows while nothing is typed.
@@end

@@ the saved schools: a tap
opens that school's whole page: both days, the note, the chance with its night and
its Why, the season and how fresh it is. The home school does not change; for the home school each of those
taps opens My School.
==>
opens that school's whole page: both days, the note, the chance with its night and
its Why, the season and how fresh it is. The home school does not change; for the home school each of those
taps brings up My School's page.
@@end

@@ the saved schools: the files
| Where the sheet stands | `State/MapSheetPlace.swift` (`MapSheetPlaceTests`) |
==>
| Where the list stands | `State/MapSheetPlace.swift` (`MapSheetPlaceTests`) |
@@end

@@ the saved schools: the files drawn
| The rows, the sheet and the page drawn | `Schools/SavedDaysList.swift`, `MapSheet.swift`, `SchoolPageSheet.swift`;
==>
| The rows and the page drawn | `Schools/SavedDaysList.swift`, `SchoolPageSheet.swift`;
@@end

@@ the saved schools: when they are read
Only while My School,
  the Map tab, Search or a page is shown,
==>
Only while My School,
  Search or a page is shown,
@@end

@@ the saved schools: how high the list stands
- The sheet has two heights by the panels' rules ("Panels that move" above): with its rows in view, and its
  title alone. At either, whatever is in view is whole and ends 15 pt over the tab bar, and from there down
  lies the sheet's own color, so that nothing of it shows through the bar's glass. As many rows are in view as
  leave the map half of the window: two or three schools and "Add a school" on every iPhone from 844 pt high
  and on the closed Duo; with more, the rest scroll. The rows' real heights count, which the kit measures: a
  long name or a long day makes its row taller. The map's own room ends at the higher place whichever it is at, so
  letting the sheet down uncovers map and moves none. The key stands on its edge and goes with it. A card
  takes its place while it is open.
==>
- The list stands as high as shows its rows whole, and they end 15 pt over the tab bar. As many are in view as
  leave the map half of the window: two or three schools and "Add a school" on every iPhone from 844 pt high
  and on the closed Duo; with more, the rest scroll, and a pull up brings the page only at their end. The rows' real heights count, which the
  kit measures: a long name or a long day makes its row taller. A height less than 60 pt from the page's or the row's is left out. The key stands on
  the list's edge and goes with it. A card takes its place while it is open.
@@end

@@ the saved schools: one page at a time
One page at a time. Leaving the tab closes it; so does making its school the home school, which opens My
  School.
==>
One page at a time. Leaving the tab closes it; so does making its school the home school, which brings up My
  School's page.
@@end

@@ the saved schools: what proves it
**What proves it.** The core tests; eight pictures of the `map` job:
==>
**What proves it.** The core tests; seven pictures of the `map` job:
@@end

@@ the saved schools: its pictures
`dark-map-saved`, three of the storm's own schools in the sheet (`-tour.schools storm`), and
`light-map-saved-open`, the same in the open Duo's room, each held to its window's own safe area; and `light-school-page` and
`dark-school-page-chance`, the page over Settings (`-tour.page <fixture>`, `Tour/TourDays.swift`); and the sheet
and the page once each on the closed Duo (`tools/duo.sh`). By hand,
in the simulator: `UITests/MapTapTests.swift` reads the three rows clear of the tab bar, lets the sheet down
and up, opens a page
==>
`dark-map-saved`, three of the storm's own schools in the list (`-tour.schools storm`, `-tour.stands list`); and `light-school-page` and
`dark-school-page-chance`, the page over Settings (`-tour.page <fixture>`, `Tour/TourDays.swift`); and the list
and the page once each on the closed Duo (`tools/duo.sh`). By hand,
in the simulator: `UITests/MapTapTests.swift` reads the three rows clear of the tab bar, lets the panel down to its row
and up, opens a page
@@end

@@ the history: one new entry, at the file's end
- **The simulator's own banner** ("Ready for Apple Intelligence") can lie over the top of
  a picture; it is the system's, not the app's (the state picture of run 46245995093).
==>
- **The simulator's own banner** ("Ready for Apple Intelligence") can lie over the top of
  a picture; it is the system's, not the app's (the state picture of run 46245995093).

### What the one screen's runs proved

Until the end of December 2026 the map had a tab of its own, with a second map view. Then it became My School's ("The map with the panel
down" above). Two runs on the Macs came before it: [[run of round 1]] and [[run of round 2]].

- **The map under a finger as its view grows**, filmed on a slow drag of 120 pt: no step of the marker over [[n]] pt.
- **The tab bar on iOS 26.** With the page running on behind the bar, its tabs could not be read after 10 of 31 changes of tab, in every
  color tried. With the panel's own ground under it the chosen tab stands at least [[n]] to 1 from the glass on every picture.
- **The map whole under the page** after the first touch: a scroll of the page draws [[n]] frames a second, [[n]] before it.
@@end
