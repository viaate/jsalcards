# The specks: every open school as a faint dot, below zoom 9

Taken by eye on the real map with all 118,211 schools (src/shots.mjs holds the same numbers).
Straight lines between the zooms. Size = circle radius in points. Strength = circle opacity.

| zoom | radius | strength, dark | strength, light |
|---|---|---|---|
| 2 | 0.48 | 0.27 | 0.34 |
| 3 | 0.52 | 0.30 | 0.36 |
| 4 | 0.56 | 0.34 | 0.39 |
| 5 | 0.62 | 0.38 | 0.42 |
| 6 | 0.75 | 0.42 | 0.45 |
| 7 | 0.95 | 0.47 | 0.49 |
| 8 | 1.25 | 0.56 | 0.57 |
| 9 | 1.70 | 0.72 | 0.72 |

| zoom | color, dark | color, light |
|---|---|---|
| 2 | #c8c8c8 | #7d858f |
| 5 | #dcdcdc | #646c76 |
| 7 and up | #f5f5f5 | #4a515a |

- One plain circle layer, no blur, no stroke, `maxzoom` 9, directly under `lights-halo`.
- From zoom 9 the app's own `school-dots` layer draws the schools; it starts at radius 1.7 and strength 0.72, so nothing jumps.
- Where schools stack, circles add up. The color is held at gray far out, so a crowded city ends at gray, never at white.
- A school with a closing or a delay is left out of the specks: its light stands alone. Lights and the chosen school's marker are the app's own, unchanged.
- The country's own lines (`us-states-simple`, `us-outline-simple`) are quieter while the specks draw the country: line-opacity 0.6 up to zoom 3, 1 at 5.5, 0 at 6 (today: 1 up to 5.5, 0 at 6).
- The whole country fits a 402-point phone at zoom 2.27, middle [-95.85, 36.2]. At 2.6 and above the coasts are cut off.

Looked at: zooms 2.27, 3, 4, 5, 6, 7 and 8 in both looks with these numbers; 8.9 and 9.1 (the handover) with numbers a touch fainter between 3 and 8.
Drawn in a browser at 2x (the country also at 3x), not on a phone: look once more on the real one, where a speck this small may come out lighter or heavier.
How fast 118,211 circles draw on a phone was not measured.
