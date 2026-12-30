READY: side/web-water at a4be1699bea49dcf9642a08676e1cd57fe86df0d

# The website's white map draws closed schools as water

Branch `side/web-water`, two commits: the water (ac3fed4d) and one line that fixes an older jump of the front page (a4be1699). Pictures: `before-after.png` (before above, after below) and `zoom.png` (one zoom in twelve steps). Every closing in them is made up.

## What a visitor sees
- On the white map closed schools are one body of clear water, as in the app: neighbours run together, a storm's heart is deep blue, one school alone is a small round bead. Closed, delayed, remote and early stay apart, each with a pale line round it.
- 60 closings over the country showed next to nothing before. Now each is a bead.
- The key's four marks have the water's colors. Words, counts, the panels' marks and the close-in round marks are as they were.
- The black map, Flights, share cards and /post pictures are as they were.

## Numbers (made-up closings; a software renderer, no real graphics card here)
- **True.** 12 sets (1, 2, 60, 400, 2,000 and 20,000 over the country; a storm of 6,000; towns; a line; a coast; 60 and 500 beside a big town) at 11 zooms from 2.3 to 10.3: about 100,000 places looked at. A school inland is never dry. About 270 stand on a pixel the map draws as sea, lake or river; all but 8 have water within 5 px. Those 8 are crowds standing in open sea far out, on islands the map does not draw there; the app does the same, and one alone there keeps its bead. By the same test the old look left 186 of 20,296 dry in the storm and 2,142 of 4,924 with 2,000 closings (it counts very pale blue as dry).
- **Calm.** Most change of the same ground in 0.05 zoom, of 255: storm 124 (the app: 121; the old look 101), towns 115, 60 closings 80. Two harder tests go higher: a doubled storm 160, 500 schools in one town 180, on under 1 pixel in 1,000. The app's own shader gives 161 and 175 there. So the wish for 100 is not met by the look itself. Dragging: 0.3 to 2.5 pixels in 1,000 change by more than 20; the old look 0.2 to 4.2.
- **Fast.** One frame, 20,000 closings, new against old:

  | zoom | 393x852 at 3x | 1440x900 at 1x |
  | --- | --- | --- |
  | 3 | 140 / 274 ms (0.51) | 89 / 152 ms (0.59) |
  | 4.4 | 231 / 239 ms (0.97) | 128 / 172 ms (0.74) |
  | 5.5 | 301 / 269 ms (1.12) | 192 / 148 ms (1.29) |
  | 6.2 | 262 / 242 ms (1.08) | 184 / 139 ms (1.33) |
  | 7.8 | 179 / 264 ms (0.68) | 154 / 148 ms (1.04) |

  The desktop at zoom 6.2 is right at the limit of a third. These times move by a tenth from run to run.
- **Passes.** New: the points, then 6 (halve, blur twice, smooth twice, lay) and one copy on the graphics card. Old: the points, then 13 and the copy. Largest textures on the phone: 611x1185 and 557x1080 where it was 978x1896. A drop fills about 170 pixels at every zoom; at the app's scale a big one filled up to ten times that.
- **Black map.** 72 views (Midnight on phone and desktop, Aurora) before and after: equal to the last bit. The water's code is not even downloaded there.
- **Flights by day.** The picture is equal to the last bit.
- **Size.** First script: nothing added, 28,758 bytes of 28,820 by the gate's own count. The map's later script +2.5 kB. The water is its own file of 4.4 kB, loaded for the white map alone.
- **Colors for people who see them differently.** The two nearest of the four are 11.5 apart at worst; the old map's two usual tones were 3.4 and 6.9. The old full tone, which only a storm's very heart had, was 10.5.

## One source of the numbers
The site has the app's numbers again (`web/src/map/glow/water.ts`). `water-app.test.ts` reads the app's own file, compares every number and color, and holds the app's shader to the sha256 the site's was written from. No build needs the other's. This branch has no app water yet, so there it only checks that; tried with the app's two files put in, all 15 checks passed, and one changed number failed it. A push that changes only `ios/` may not start the web tests: worth a look when you merge.

## Where it differs from the app, and why
1. The drops are gathered coarser and smoothed once (the app draws them near screen scale). At the app's scale a frame took 2.4 to 3.2 times the old one. Against the app's own shader run on the same schools, at most 0.75 pixels in 100 differ by more than 10 of 255.
2. The white light over the top of the screen is now a soft light on the schools' map. As it was, it made a storm look shallower the farther north it lay. The app has no such light.
3. Along a coast the average of four pixels is exact, where the app takes it from the graphics card's own slopes.

## Decided
- The handover to round marks stays at zoom 10.5 to 11: it is the app's, and a bead there has the mark's size.
- Tomorrow's chances are ready in the water's code but the site draws no map of them, so no visitor sees them; the fifth picture is made by hand.
- While the water's code is on its way no light is drawn, for 2 seconds at most; then, or if it fails, the old flat steps. The same on a weak graphics card.
- The theme shop's small picture of the white map keeps its marks.

## For the merge
`ios/tools/export-glow.mjs` watches ranges of the site's light. One of its 13 changes: GlowLayer.ts from `prerender(` is now `11f8f0b84aee0fff8f5364a51379afc377be274e30c0c54d5e0fe83a77ed5f87`. The night's lines in it are the same.

## Tests
- New: `water.test.ts`, `water-app.test.ts`, one in `theme/tests/map.test.ts`, two browser tests in `themes.spec.ts` (Daylight draws water and Midnight and Aurora load none; with the file blocked the flat steps are drawn). They test code the old site does not have, so they cannot pass there.
- Here, on ac3fed4d, all green: the unit suite (5,774), types, lint, format, copy lint, every browser set in CI's five parts (251 + 189 + 132 + 91 desktop, 234 phone), `npm run perf` for the site and again with the white theme (100 in every score).
- One browser test (the link's picture) first failed here because its script looked for a browser this machine keeps elsewhere. Pointed at it, 0 pixels differ.
- `bench:glow` is red on this machine, before and after alike: its type check, and all 11 tests at the very same lines (log lines about reading the screen, a 404, slow drawing). In its 30,000-point test the budgets passed and only the log check failed. CI does not run it. I left it alone.
- Not run: `perf --theme=snowball`, `perf --mode=flights` and `perf:waitlist` here; CI's perf job runs them.
- GitHub, run on ac3fed4d: all green but one browser test, "the menu opens from its button". Cause found, and not the water: when the front page's HTML arrives in two pieces, a heading's margin moves the page 20 px until the script after it runs. Proven with no script file loaded at all, to the last digit of CI's number (0.0138238). Fixed by `display: flow-root` on the body in `web/index.html`, its own commit; the new test in `shell.spec.ts` fails without that line.
- GitHub, run on a4be1699: every check green, the browser parts and perf too.

## Also looked at
The opened school sheet by day on phone and desktop, print (the water prints as on screen), the theme changed while the map is open, reduced motion, a lost graphics context.

## Not checked
A real phone or graphics card, Safari and Firefox.

## How to go back
Revert ac3fed4d (a4be1699 can stay). Or, to keep the code: make `takeWater` in `web/src/map/glow-mount.ts` call `layer.setWater(null)`, and the old flat steps are back.
