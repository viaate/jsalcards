Mock-ups of an iPhone widget, drawn by SwiftUI on a Mac. Every school name and number in them is made up.
Lock Screen: the ring and the three lines (`Shared/LockViews.swift`). They are settled.
Home Screen, three designs, small and medium, each to the widget's edges:
1. `night`, the night map (`NightMap.swift`, also large): roads and water are a picture, every light, ring and word is drawn on it.
2. `hill`, the snow hill (`SnowHill.swift`): the icon's snowflake on the icon's hill fills with light as far as the chance. No picture, no map.
3. `beams`, lights over the town (`Beams.swift`): the same map from low over the ground, a light on the school as high as the chance.
"Nearby" is one fixed area, 15 miles around the school, for every size. On a chance night the other schools are plain dots.
The roads and the water are real map data, © OpenStreetMap contributors, without names; the widget gallery's line says so.
`App/` shows them at true size, `Widget/` makes them real WidgetKit widgets. The app told `-put night:s41` makes the real ones show that.
`tools/shots.txt` (made by `tools/gen-shots.py`) lists the app's pictures, `tools/shoot.sh` takes them; `UITests/Probe.swift` and `tools/probe.sh`
put the real widgets on the simulator's own Home Screen and take `out/real/*.png`; `tools/sheets.py` cuts the delivered pictures from those.
Sizes the system gives (iPhone 17 Pro, iOS 26.5): 164.33 square, 349.67 x 164.33, circle 58, wide 148 x 58.
