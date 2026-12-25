Mock-ups of an iPhone widget, drawn by SwiftUI on a Mac. Every school name and number in them is made up.
`Shared/` holds the widgets, `App/` the phone screens around them, `Widget/` the same views as real WidgetKit widgets.
`tools/shots.txt` (made by `tools/gen-shots.py`) lists the pictures, `tools/shoot.sh` takes them.
`tools/measure.py <folder>` finds the ink in the `measure-*` pictures and says how far it stands from every edge and ring.
`tools/sheet.py <folder> <out.png>` puts every state of every way on one sheet. `tools/probe.sh` puts the real widgets on the simulator's own screens.
Ways: 1 ring, 2 three lines (Lock Screen); 4 ring, small and wide, 5 color, small only, 6 map, wide only (Home Screen).
The app told `-put ring:s41` makes the real widgets show that; `UITests/Probe.swift` places them and takes the pictures `out/real/*.png`.
Sizes the system gives (iPhone 17 Pro, iOS 26.5): 164.33 square, 349.67 x 164.33, circle 58, wide 148 x 58.
