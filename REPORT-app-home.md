# The Home Screen widget, "the night map"

**State:** built, small, medium and large, and seen on a simulator's own Home Screen. Two things are not proven: choosing a
school in the widget's editor, and how six repaired or added states look after the last repairs (both below).

- Branch: `side/app-home`, head `8e6a943`. The widget's code was last built and pictured at `031b798`; only the proof files went out after that.
- It stands on `side/app-one` `2a6f27f`, merged in, nothing newer there when this was written. No open conflict.
- All five runs with checks are used.

## Look at this first

1. **Pull request 307 is open from this branch straight into the live branch** (opened Dec 25, 22:36 UTC). This lane did not
   open it. Merging it would change the live site. It was left alone.
2. **"Closed" tomorrow is easily taken for today** on medium and large: the day stands only in the gray line. The build matches the
   design here, so it was not changed. Proposal: the day in the white line, the count in the gray one.
3. **A sixth run is needed to see the last six states** (list below). To get the proof files back: `git revert 8e6a943`, then push with a changed file under `ios/`.

## Runs and pictures

| Run | Head | What came of it |
|---|---|---|
| 51817339648 | f7b96d8 | iPhone, looks and iPad passed. Every state but four, before the reviewers' repairs |
| 51830650894 | 1a360c8 | No pictures. My mistake: a made-up team in the proof's signature, which macOS refuses to start |
| 51849156215 | 031b798 | Looks and iPad passed. iPhone stopped after "Early": Xcode could not end the app for the next state |

- Newest sheet: artifact 17878972939 "home-screen", file `home-screen-sheet.png` (run 51849156215), 10 states.
- Fuller sheet, older drawing: artifact 17865019987 "home-screen" (run 51817339648), 15 states. In it "14-waiting" shows a chance, a mistake of the test.
- Dark, tinted, clear, gallery, tap: artifact 17878724711. iPad: artifact 17879265946.

## Proven on the last code (031b798), on a real simulator Home Screen

- iPhone 17 Pro, all three sizes: no school picked, no data, no map yet, 41%, 82%, no update, closed today, delayed, remote, let out early.
- Dark, tinted and clear, with a chance and with a closing. The gallery in all three sizes. A tap opens the app.
- iPad mini: gallery, all three sizes, a chance and a closing.
- Memory of the widgets' process: at most 24 MB on the iPhone, 22 MB on the iPad (it was 25 before the maps were kept in grays).
  The limit asked for is under 25, so there is little to spare. This is a simulator's count, not a phone's.
- Pictures: small 510x510, medium 1092x510, large 1092x1146 pixels at 3x, one byte a pixel in memory. The gallery's own three are 26, 50 and 102 KB.

## Not proven

- **The editor.** On the simulator it opens and only shows a spinner. iOS's own log says why: "Unable to get teamId from
  com.snowlightmap.app.widget". It keeps an app's list only where the signature names a team, and GitHub's builds have none. A signed
  build should have it, but nobody has seen that. **Check it by hand on a signed build before release.** Where no choice is had, the widget shows the home school.
  A widget of another school than home, and its tap, are unproven for the same reason.
- **Not seen since the last repairs:** 2%, closed tomorrow, Saturday, the long name in a city, the largest text setting (with a chance, with a delay).
  They were seen before, and what was wrong was changed: a dark fade behind a long name, thinner city roads, the third line never larger than the second.
- **Never seen in a picture:** "Not posted", a closing that has grown old, a break, the line with the amount of snow. Core tests hold their words.
- StandBy, a Mac, other sizes of iPhone, a real phone, and VoiceOver by ear.

## Checks

- Core tests: 909, all pass in America/St_Johns and Pacific/Kiritimati (on 1a360c8; no core file changed since).
- On the final head: check-ios, sync-fixtures, gen-golden in both zones, map-check and store-dry pass. The site's copy lint did not start here (its packages are not installed); CI passed on 031b798.
- iOS core passed on 031b798. iOS app, run 51849156237 on 031b798: app, UI tests and both Xcode 27 jobs passed. **The map job failed**, though its build with the widgets went through:
  the tour's picture "light-map-lights" was not done drawing within 20 s.
- iOS app, run 51830650914 on 1a360c8 (the same app code): the map job passed, with widget-check. **The UI job failed**: "testDarkMapNationalQuiet" timed out while starting the app.
- So each job has passed on this code, but never all in one run. Neither failure is explained to the end:
  - Both apps are built without the widgets, and there the widget's picture maker does nothing.
  - Both errors came before this work too: the UI one in run 51765914996, the map one on Nov 29.
  - The UI one: the test script's warm start opens the app without Xcode, so Xcode's first slow start on a new simulator still falls in the first test. Proposal: start once through Xcode there, or run the tests without the debugger. Not changed: other lanes share the script.
- Run 51858496983, from pull request 307, was still waiting when this was written.

## What fresh eyes found

Four looked who did not build it: a phone offline all night, Apple's reviewer, a picky designer, a 12-year-old with one second.
Repaired: old numbers and kept copies, a white tile in tinted looks, a light shining through a letter, letters that touched, a ring that looked fuller than its number, dots inside
the ring, the iPad's last line at the edge.

Left for the lead, since the words and the design are approved:
- "No update" was read as "nothing new, go to school". Perhaps "Can't update".
- "Early" alone was unclear. Perhaps "Out early".
- In tinted and clear, closed and delayed neighbors look the same.
- In the morning a chance for tomorrow stands before "Not posted" today. That is My School's rule, and the Lock Screen's.

## Good to know when joining

- One read serves the Lock Screen's and the Home Screen's widgets of one school. There is no second reader.
- The app draws the maps while it is in front and online, home first. Until then the widget is black with faint rings and says the same words.
- A neighbor is lit only by a closings file at most 90 minutes old, of the same edition of the directory. Remote and early neighbors stay unlit.
- "Nearby" is 15 miles here; a card in the app uses 10.
- A school taken out of the app stays its widget's school; its map stays a week after a widget last asked.
- `check-ios.mjs` has new exact forms for the new files. A change in one of those lines needs its form changed too.
- Six words are PENDING OWNER in `ios/tools/app-words.txt`: Winter break, Summer break, Thanksgiving, Tap to pick, School, Home school.
- The credit: the gallery names OpenStreetMap, as designed. OpenMapTiles is named, with a link, only on the app's own map, and no line was added in Settings. Their terms ask for credit near the picture: please decide.
