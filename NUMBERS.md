# The live card in the night look: every number

All in points of the 240 x 262 card, origin top left. t = distance / radius.

GLOW, used everywhere: alpha(t) = strength * e^(-k t^2) * (1 - t^2)^2, blend mode screen. Written below as "radius, strength, k".

COLORS: teal #5FE3CC, deep teal #18B29C. Ice #7FD4FF, deep ice #34A0EE. Amber #F6B84A, deep amber #DE7A16. School dot #DEE2EA. Old ring #A8ABB5, old number #BEC1CA. "Deep" below = the deep color of the state.

SHAPE: body 240 x 255.3; the last 6.7 is the tail Messages draws. Corners about 18.5, soft (superellipse, exponent 2.6, reach 23.7). Messages lays its icon at 6.3, 6, size 31.3 x 24: keep that free.

DRAW IN THIS ORDER
1. Ground: radial from (120, 127.7), radius 166.7: #000000 at 0, #020203 at 0.6, #090A0C at 1. Water #0B0D11, outline #2C3038 0.6 wide. Roads, round caps and joins: small #2F3238 0.57, middle #474A52 0.87, main #5C5F68 1.27. Shapes are in data/design/night.json: divide by 3, and 0,0 is the ring's middle.
2. Light on the roads: the same roads stroked again with a glow from my school (120, 52.7): 110, 0.75 * power, k 2.2, in teal / ice / amber. power = 0.35 + 0.65 * chance; posted 1; nothing on file 0.2; not opened 0.75; old: none.
3. Quiet ground, rgb 3,3,4, alpha a*q^2*(3-2q) with q = 1 - t^2: ellipse at (96.7, 24.7), half sizes 113.3 x 30.7, a 0.94; circle at the ring's middle, radius 1.02 R, a 0.95. Foot: rgb 2,2,3, alpha 0 at y 182.7 to 0.90 at y 213.3 (smooth), then even to the bottom. Then three black strokes along the ring, width line + 14 / + 10 / + 6, alpha 0.35 / 0.40 / 0.50, so that roads end before the ring.
4. Wide light at my school, deep color, k 3.2: radius 120, strength 0.20 + 0.26 * chance; Closed and Delayed radius 186.7, 0.36; not opened 120, 0.20. Nothing on file: white 40, 0.30, k 3. Over it a quiet patch for the name: ellipse at (100, 22), half 103.3 x 26, a 0.74.
5. Ring's halo, deep color, ADDED light (plusLighter), both sides of the line and round at the arc's ends: alpha = strength * e^(-3q) * (1-q)^2, q = ((distance from the line's middle - line/2) / reach)^2. Chance: reach 36, strength 0.62 * (0.55 + 0.45 * power), so 0.51 at 41% and 0.60 at 91%. Closed: reach 43.3, 0.52. Delayed: whole ring, reach 36.7, 0.24. Old: none.
6. Other schools, 28 dots, middles (x, y):
(169.9,47.8) (169.3,19.6) (54.2,49.9) (44.6,75.9) (198.2,63.0) (207.6,44.3) (207.3,21.6) (219.1,62.6) (16.6,53.2) (218.3,87.2) (16.4,80.9) (228.4,47.2) (25.1,110.7) (229.1,22.7) (215.4,117.8) (29.5,150.4) (226.3,137.0) (42.8,166.5) (210.8,158.3) (10.5,141.0) (193.8,186.4) (209.3,176.7) (58.1,194.9) (227.5,165.1) (227.4,184.2) (12.7,191.6) (229.3,216.7) (9.5,220.5)
Quiet: radius 1.5, #DEE2EA at 0.86 (old 0.34). With a chance each has a deep teal glow: 16.7, 0.34 * chance^1.7 * (0.72 to 1.0, different per dot), k 2.6.
Lit on Closed and Delayed, counting from 0: 0 2 3 5 6 8 9 10 12 13 15 16 18 19 20 22 23 25 26, coming on in that order. Dot radius 2.3, #F2FAFF (Delayed #FFF6E2); glow 14, 0.92, k 2.8 in ice / amber; glow 36.7, 0.14, k 3 in deep.
7. Ring: middle (120, 121.3) in EVERY state. Radius to the middle of the line 68.7, line 10.3. Closed: radius 71.3, line 11. Empty part white 0.18. Filled part teal, round ends, from 12 o'clock clockwise, min(chance, 0.95): a chance never closes it. Closed: whole ring ice. Delayed: whole ring amber at 0.34, no filled part. Old: filled part #A8ABB5.
8. My school at the ring's top (120, 52.7): white disc radius 7, white glow 30.7, 0.5, k 3.4. Closing: disc grows to 9 and fades between 70% and 100% of the closing. Delayed: white disc 9 with an amber disc 6.7 on it. Old: disc rgb 205,207,214, no glow.

LETTERS (y = middle of the capitals; baseline = y + 0.364 * size; Inter, Inter Display where named)
- "Snowlight": SemiBold 13, tracking -0.004 em, left x 44, y 18.3, white 0.96.
- School: Medium 12, down to 10, then "...", at most 180 wide, left x 44, y 33.3, white 0.70. Not shown on "not opened".
- Number: Display Bold 64.7, tracking -0.045 em, white. % at 0.46 of it (29.8), gap 2.3, tops level. The pair is centered on x 120, y 121.3. ">99" and "<1": 48.7.
- "Chance of no school": SemiBold 15.3, -0.012 em, centered, y 209.3, white 0.96.
- Foot row, centered as one, y 228: Medium 12, white 0.72. Day, then 13 to the middle of the live dot, then the text 6.3 right of that middle. Live dot teal radius 2.5, glow 8.7, 0.55, k 2.6; on a beat radius +3.3, strength +0.4. Old: text 0.58, open circle radius 2.3, line 0.87, #A8ABB5 at 0.8.
- "Closed": Display Bold about 38.5 (fitted to 117 wide), -0.034 em, ice, centered on the ring's middle. "Delayed": about 32 (fitted to 112.3 wide), amber.
- Under them: SemiBold 15, y 210.7, white 0.96; Medium 12.7, -0.006 em, y 229.3, white 0.74.
- Nothing on file, in the ring: three rows Display Bold 19.3, -0.024 em, row height 1.12, white. Date SemiBold 15, y 209.3. Foot row without the day.

NOT OPENED YET: ring as a conic sweep of teal, 0.10 to 1.0 (power 1.4), a teal disc at its head as wide as the line, head glow deep teal 70, 0.7, k 3. Halo reach 40, 0.5. White glow at the ring's middle, radius 75.3, 0.5, k 2.2. White disc radius 54.3. "Tap to / see this." Display Bold 23.3, -0.03 em, row height 1.1, #05080C.

RIM: 1 wide on the edge, half of it cut off by the shape; white 0.26 at the top to 0.12 from the middle down. It fades out near the tail: 0 within 23 of (230, 255), full from 50 away.

MOVEMENT: ring to a new chance 1.2 + 2.4 * |part of the ring| seconds; words change in 0.4 s. Closing: number and lines gone in the first 12%, teal to ice in the first 45%, then "Closed" comes and the ring grows 68.7 to 71.3.
