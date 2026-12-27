# One screen for My School and the map (lead's design, Dec 27)

The way of Apple's Maps and Find My: ONE map fills the window, the school's page is a panel over it. S/onemap/today.jpg shows the two
screens of today (My School dark, Map dark, both light).

Tabs: My School, Call it, Settings, and the round search button. The Map tab is gone; everything it had is on My School's map.

1. **It opens** as My School does today: the map in the upper part, the school's marker with its name and chip, the panel at its rest
   with the same page as today. New: around the school every other school is a small quiet dot (white, soft, on the night map; gray on
   the pale one), today's closings are lit as before.
2. **A finger moves the map** and the panel goes down by itself to its lowest place, in one smooth motion: there it is one row over the
   tab bar: the school's name, one line, and what counts at the right (Closed / 41% / nothing). The map is then the whole window. With
   the panel down the map has what the Map tab had: the day's pill at the top, the round buttons at the right (the arrow = back to my
   school, and the layers), the small key with the counts over the row, the credit lines.
   The arrow, a tap on the row, or a pull up brings the school and the panel back.
3. **Zoomed out** to the whole country: every school in the country is a faint speck, so the country is drawn by its schools, like
   lights seen from a plane; no names, no states' names needed; today's closings glow far brighter over them. A day with no closings is
   then a calm map full of schools and never an empty one.
4. **A tap on a school** opens its card in the place of the row, as on the Map tab today, with its X.
5. Several saved schools: the row has them as today's sheet does when pulled up (no new picture needed; decide in the build).
6. No school picked yet: the country, and the row says "Pick your school".
7. The open Duo and the iPad: the panel floats at the left, the map is always whole; the buttons, pill and key stand on the free part.

Look: exactly the app's own: the night map (black, thin gray roads), the same panel, chips, glass, type (SF Pro stand-in Inter), the
tab bar with THREE tabs. Colors: closed #7fd4ff, delayed #ffc46b, remote #b79cff, early white; open schools never colored. No new
words but "Pick your school" (exists) and the pill's own "No closings now" (use the app's existing line; look it up).

## Lead's additions, 19:20Z Dec 27
8. **My School's page ends at the tab bar's top edge**, as Call it's does (`endsAtBar`, Panel/PanelStage.swift): the ground under the bar
   is always the panel's own. That is also the whole repair of the bottom bar (#184): on iOS 26 the bar's glass turns dark over the black
   "how cooked" card and its tabs can't be read, sometimes also after a change of tab, whatever color the tabs are given (10 of 31 turns,
   S/cooked/try4); with a steady ground it has nothing to turn over. So 89ed9e13c (tab color) is NOT taken. Its check in the picture tour
   (823da851d: the chosen tab at least 3 to 1 against its own ground) is taken over in a form that fits, and one picture is added after a
   change of tab and back. On iOS 27, which the owner's phone has, the bar was readable all along.
9. Call it keeps its own page over the same map, as today.
10. Every way into the old Map tab (a widget's or an alert's link, "See the map", a tap on empty map, the saved schools' sheet, the launch
    with no school, the tour's screens) leads to this screen with the panel down.
11. Two faults of Call it are repaired in the same build: "Your picks" stands over an empty list (Screens/CallItModel.swift:561), and the
    "My school was closed" button is gone after the third time (CallItModel.swift:345, State/CallIt.swift:859-862).

## Lead's rulings on the picture, 19:40Z Dec 27 (sent to the owner; build from it unless they change it)
12. S/onemap/pic/one-screen.png and -light.png are the look to build. Colors of delayed and early = the app's own, not point "Look" above.
    Layers button on top, arrow under it. Quieter country lines while the specks draw the country (numbers in pic/SPECKS.md).
    The glow of many schools on one spot (school-light 0.3) stays as the website has it. The credit on one line when the panel is down.
    The row: name, one gray line under it (the day's word or "Posted …"), and the big word at the right only where there is one.
