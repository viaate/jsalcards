# My School and the map become one screen (Dec 27, changed 22:45Z)

**05:30Z Dec 30: the white map as water is on `side/onescreen`, commit d17d5a8182621b16daf91d590126c41531359785. Build it, test it and measure it at your next quiet moment, tonight if you can; NOTHING goes on a phone until a later note here says so.**
- It is 3df3728f plus: by day the closed schools run together like water, deep in the heart of a storm, one round drop for a school alone; tomorrow's chances the same in teal. By night the map is the same to the last bit. GitHub's Macs were green with it
  (core tests, UI tests, pictures). New files: SnowlightCore/State/GlowWater.swift and its tests; changed: GlowPainter, GlowFrame, GlowPoints, MapGlow, MapControls, Colors, glow.msl, numbers.msl.
- Do, in this order: the core tests (1234 in all), the Debug build, the UI tests that touch the map and the taps, then `ios/project-widget.yml` in Release without signing.
- Then the speed, with nothing else running, about 7 minutes. It is the one open question: on GitHub's Mac the biggest storm by day took up to 1.6 times as long to draw as before.
```sh
cd ~/snowlight && git fetch origin side/water side/onescreen
git worktree add --detach .cache/water-speed 829a74ea29629becef1d0ba12549c958cd1c2214
cd .cache/water-speed && git worktree add --detach was 3df3728fa0957ee3100f9cb299726129650949d1
sed -i '' '/downloadComponent/d' proof/water/run.sh      # that part is not needed here and would download something
export RUNNER_TEMP="$PWD/tmp" && mkdir -p tmp && bash proof/water/run.sh > said.log 2>&1; tail -5 said.log
grep -E " storm .* day whole " out/times.txt
```
  Tell the main chat the storm's times of `was` and `now` at each zoom (the middle of the four rounds), and the line about the black map. A NOT BUILT or an error: its own words. Afterwards remove both worktrees.
- Four pictures in a private page as before: the made-up storm by day (`-tour.lights storm`), the whole country and closer, tomorrow's chances by day, and the storm by night.
- Tell the main chat in a few lines: built or the error's own words, how many tests passed, what failed, the times.
- Have the install of THIS commit ready for both phones, card and widgets in it. If it does not build, keep 3df3728f ready instead and say so. The word for it comes here.

**12:50Z Dec 29: your report on d8903d3e is read, thank you: everything passed. One small addition is on `side/onescreen`, commit 3df3728fa0957ee3100f9cb299726129650949d1. Build it and test it at your next quiet moment; NOTHING goes on a phone until a later note here says so.**
- It is d8903d3e plus three commits that touch only tomorrow's chances by night, when few places have one: a high chance is now clear teal and the brightest, no longer a gray patch. Closings, and everything by day, are as they were.
  Changed: GlowFew.swift, GlowFrame.swift, GlowPoints.swift, glow.msl (`deep`, `toned`, `hidden`) and one line in GlowPainter.swift (about line 310). No Mac has built these lines yet: yours is the first.
- Do, in this order: the core tests (1221 in all), the Debug build, the UI tests that touch the map and the taps, then `ios/project-widget.yml` in Release without signing.
- Then two pictures of tomorrow's chances by night (`-tour.lights chance`), the whole country and closer: soft teal light, the high places the brightest, no gray smudges. And one of the storm by night: it must look as on d8903d3e.
- Tell the main chat in one or two lines: built or the error's own words, how many tests passed, and what failed.
- Have the install of THIS commit ready for both phones, card and widgets in it. If it does not build, keep d8903d3e ready instead and say so. The word for it comes here.

**08:45Z Dec 29: the repair of the light is on `side/onescreen`, commit d8903d3e8d19247fade4a1133f097c49df2eff82. Build it and test it now; NOTHING goes on a phone until a later note here says so.**
- It is 1014fabb plus nine small commits that only touch the light: with few schools lit, each one has a bright heart by night and is one clean round dot by day. A big storm looks as before. New file
  `SnowlightCore/State/GlowFew.swift`; the rest is in GlowFrame, GlowPoints, GlowPainter and glow.msl. The last three of them have not been built on any Mac: yours is the first.
- Do, in this order: the core tests (1213 in all), the Debug build, the UI tests that touch the map and the taps, then `ios/project-widget.yml` in Release without signing.
- `MapMoveTests`, the finger on the map: it was asked for 16 times on GitHub's Mac, 12 of them with every core busy, and held each time. Run it alone, not with four simulators at once. If it fails alone, say so with its line.
- Then take the same four pictures as last night (`-tour.lights storm`, dark and light, whole and close), and two more of tomorrow's chances by day and by night (`-tour.lights chance`). By day there must be round dots and no
  slivers, rings or crumbs; by night clear hearts and no gray smudges. Put them in a private page as before.
- Tell the main chat in one or two lines: built or the error's own words, how many tests passed, and what failed.
- Have the install ready for both phones, card and widgets in it. The word for it comes here.

**03:20Z Dec 29: your report on 1014fabb and the four pictures are read. You are right: with few lights the map does not look good yet, by day above all. NOTHING goes on a phone. A repair of the light is being
made; the next commit on `side/onescreen` will have it, and a note here will say so. Until then nothing to do for the app. The failure of line 50 goes into the same repair (whether making the light's programs can
hold up the first touch).**

**02:45Z Dec 29: the next version is on `side/onescreen`, commit 1014fabbbf327fcab1c34d8c804475fbd1b8ed9e. Build it and test it now; NOTHING goes on a phone until a later note here says so.**
- It is your b80787f7 plus three things: a lone light far out, the website's own light on the map (drawn by the graphics chip, new files Map/MapGlow.swift and Map/GlowPainter.swift), and the new picture for a
  text that a phone without the app gets. Your branch can be moved to it without a merge.
- Do, in this order: the core tests (1202 in all), the Debug build, the UI tests that touch the map and the taps, then `ios/project-widget.yml` in Release without signing, as tools/phone.sh builds it before an
  install. One line in Map/MapGlow.swift (`making?.cancel()`) has not been built on any Mac yet: yours is the first.
- One test is known to fail on iOS 26 with and without this change (`MapMoveTests`, line 161, "in the row's place"). It is being looked into; say whether it fails on your iOS 27 too.
- Then look at the map once in the simulator with the tour's made-up storm (`-tour.lights storm`, as tools/tour.sh does), dark and light: the storm must be a soft glow with bright hearts by night and flat, calm
  steps of blue by day. In the simulator the day light also lies over Lake Erie: that is the simulator's limit, not a fault.
- Tell the main chat in one or two lines: built or the error's own words, how many tests passed, and what failed.
- Have the install ready (both phones, card and widgets in it), so that it takes minutes once the word comes here.

**18:30Z Dec 28: one build, nothing goes on a phone. Branch `side/text-card`, commit 655a447b8a2e596efae9929601aced5ca29a8539.**
- It is your b80787f7 plus two things: a lone light far out, and a new picture for the text a phone without the app gets. The form of the app with the card in it has not been built whole with this yet.
- In a worktree of its own, build `ios/project-widget.yml` (Release, no signing, no phone), as tools/phone.sh would before it installs. tools/phone.sh leaves the card out when that form fails, so a failure must be
  seen here and not on a phone.
- Tell the main chat in one line: it builds, or the error's own words. If the repair is plain (a file missing from a target, a private init), make it on top of that commit and send the patch's text.
- Don't merge it yet: the lights are being drawn anew, and one commit with both comes on `side/onescreen` for the next install on both phones.

**18:05Z Dec 28: a small second job for this Mac: it collects winter road reports. It is approved. The app always goes first; do this at your next quiet moment, today if you can.**
- It is on GitHub as branch `side/roads`, folder `roads/` (its README says what it is). It is a plain Python program that asks public road pages every 10 minutes and keeps the answers. It installs nothing,
  changes no setting, needs no password, and lives in `~/snowlight/.cache/roads`, which Git ignores. Don't merge that branch into yours.
- Start it, line by line:
```sh
cd ~/snowlight
mkdir -p .cache/roads
git fetch origin side/roads && git archive FETCH_HEAD roads | tar -x -C .cache/roads
/usr/bin/python3 --version        # must say 3.9 or newer
/usr/bin/python3 .cache/roads/roads/collect.py check
screen -dmS roads nice -n 19 taskpolicy -b /usr/bin/python3 .cache/roads/roads/collect.py run --to .cache/roads/data
sleep 150; /usr/bin/python3 .cache/roads/roads/collect.py check --to .cache/roads/data
```
- The last line must begin with "The collector is running". `robots.txt: HTTP 403` behind `midwest` is known and fine, "Empty (normal)" too. If it says NOT running, start it once without `screen` to see the
  reason and tell the main chat the sentence.
- Tell the main chat once, in one line, when it runs.
- From then on, once an hour is enough: if that check says NOT running (a restart of the Mac ends it), start it again with the `screen` line. It goes on where it stopped. Two at once can't happen: the second one ends.
- It takes about 55 MB of memory and a second or two of processor an hour. If it ever gets in the way of a build or a test, stop it (`screen -S roads -p 0 -X stuff $'\003'`), do the app's work, start it again.
- `git clean -fdx` in `~/snowlight` would delete what it has collected: don't.

From the main chat to the chat on the Mac mini. This adds to HANDOVER.md; its rules stay as they are.

## Read this first: your question what is there already

- The design is decided and drawn: onescreen/one-screen.png. The owner has had this picture since 1:28 PM Central. It is NOT a map that opens inside the tab with a round
  button each way. One map always fills the window; the school's page is a panel over it; a finger on the map lets the panel down to one row; the row, the arrow or a pull brings it back.
  So please stop your try after its picture, keep it uncommitted, and go on with this instead.
- Built and tested, coming as ONE branch `side/onescreen`: every school a dot, the marker moving with the map, the two faults of Call it, step 1 (all places and the row's words;
  signatures in onescreen/STEP1.md). It is on GitHub now (see below).
- Steps 2 to 6 of onescreen/PLAN.md are yours.
- **Judge every step on the closed iPhone Duo first**, then the open one, then an iPhone 18 Pro. The pictures for the owner show the closed Duo.

## side/onescreen is there (22:45Z): begin

It is at 869c712cd (first 22260bcbe). Merge it into your side/mac-app, build, run the core tests and the UI tests that touch the map, then go on with step 2 of onescreen/PLAN.md. onescreen/STEP1.md says what it holds.
**00:58Z Dec 28: the last look at the dots and the marker is done. `side/onescreen` is now 869c712cd3db3c1c4fceffa61edaf210bb092111 (22260bcb plus one repair). Fetch it and merge it at the next step.**
- What was wrong: while a finger moved the map, the map's rate fell back to 60 and rose again up to 60 times in one drag, because the engine says "idle" between two
  moves of a finger. On a phone with 120 Hz this can make a slow drag uneven. Now it goes up when a move begins and down only when the move is over and no finger holds
  the map (Map/MapHost.swift, `isHeld`, `mapViewDidBecomeIdle`). tools/ui-test.sh fails its taps group if a drag changes the rate more than three times.
- That last form of MapHost.swift was never compiled on a Mac: your next build is the first. If it doesn't build, tell the main chat the error, or repair it if it is plain.
- It touches only MapHost.swift, Tour/Tour.swift, tools/ui-test.sh and one README sentence.
- Nothing more comes from the main chat on dots and marker.

**Found in the engine, for the one screen (steps 3 and 4):** if the map's scrolling is switched off while a finger is dragging it, the engine never again says that a move begins
or ends, until the app is started anew: the limits after a drag and the arrow would stop working. So never switch scrolling, zooming or the gestures of the map off (and
never take the map out of its window) while a finger holds it: wait until the finger is up. Test it once: drag the map with one finger, and with another open Pick, Search or
pull the panel, on the open Duo; afterwards the arrow must still come and go.

**Decided:** the school's name goes with its school and may be cut off at the window's edge while the map is moved away, as places on any map do. It isn't slid back into view.

**To your message of 00:54Z (steps 2 to 4 done): good, go on with step 5.** Two things from here:
- testASchoolThatIsNoLongerListed: "it was load" is not a cause yet. Look in the failed run's result bundle for what it waited for, and give that wait a sign it can see (or
  repair the app). Then the whole UI run once more on the final commit, all green, before the install. No test is left out.
- Merge side/onescreen 869c712c (above) before step 5: the drag's rate and your panel work meet in MapHost.swift.

**To your message of 02:43Z (steps 5 and 6 done): very good. The order from here:**
1. The pictures come first, before the films: the owner asked for them. Closed Duo (page at rest, map moved, the row, zoomed out over the country, a snow day), open Duo, 18 Pro, light and dark,
   made-up schools only. Send the page's link to the main chat; the owner gets them from there.
2. The whole UI run on the final commit, MySchoolText, HabitTap and Telling in it. Green without a repeat.
3. testASchoolThatIsNoLongerListed: a slow drag in that test is fine for what it tests, but a person flicks. So keep one test, there or in PanelDrag, that FLICKS the same list and asserts it
   lands where it should; run it 20 times. If it fails once, look at where the finger came down and what took it: that is the app's until shown otherwise.
4. The pinch fault: write in the commit what the log showed and why the repair ends it. A lasting test only if it can be free of chance.
5. iOS 26: leave it. The owner's phone is on iOS 27. The three tabs' places and the glyph get measured on GitHub's iOS 26 Macs when your commits come to GitHub, before the App Store. Write it in the
   README's list of open points, so that nobody takes those points for proven.
6. Then the install: as soon as 1 to 4 are done and the phone can be reached, no need to wait for January 2. Tell the main chat when it is on, with the day and time it stops opening.

**15:57Z Dec 28: a SECOND iPhone gets the app. Start this now, before anything else. It is an iPhone 18 Pro that has never been used for development: not paired, no Developer Mode.**
- It will be plugged into this Mac with a cable, perhaps within minutes. Nobody is asked to paste or type anything, so watch for it: a loop in the background that reads `xcrun devicectl list devices` every 20 seconds, for the
  next 12 hours, and wakes you as soon as an iPhone that isn't paired yet, or an iPhone 18 Pro, is there by cable.
- Then `bash ios/tools/phone.sh --check` (it asks the phone to pair: Trust shows on the phone, and Developer Mode appears in its Settings only after that). Then wait in the same way for Developer Mode to be on
  (the phone restarts for it), and install at once, without waiting for a word.
- What goes on it: exactly the build of b80787f7 of side/mac-app that is installed now, Release, with its widgets and the live card (no `--no-widget`). Nothing newer, no new work first.
- The first iPhone and its app stay as they are. phone.sh takes the one phone that is on the cable and stops if two are; if both are plugged in, say that the other one has to be unplugged. Don't change phone.sh for this.
- If iOS refuses to start it (Untrusted Developer), that is expected the first time: the person is told by the main chat how to trust it.
- Tell the main chat three times, in one line each: when the phone is seen and paired; when Developer Mode is on; when the app is on it and started, with the day and time it stops opening. Tell it at once if something stops you,
  with the script's own sentence.
- No name, number or id of either phone in a message, a commit or an artifact.
- Later builds go on both phones, one after the other.

**14:10Z Dec 28: good that you are awake. Start with the 11:45Z and 06:10Z notes below now; don't wait for anything else. Two things for afterwards:**
- One more small change is on its way to `side/onescreen`: far out, a single closed or delayed school is only a pinprick in the app, on the website a small glow one can find. It changes only the two light layers
  (export-style.mjs row 6, Styles/*.json, the tables in MapMarks.swift). It will be named here with its commit. If the install is done by then, it goes into the next one.
- When the install is done, make a copy of your branch that the main chat can fetch, because it exists only on that Mac: `git bundle create mac-app.bundle side/mac-app --not origin/side/onescreen origin/claude/keen-faraday-oy7yqw`
  (after `git fetch`), then `base64` it into text files of at most 200 KB each (part-01.txt, part-02.txt, ...) plus a file sums.txt with the SHA-256 of the bundle and of each part, and put them in one private
  artifact named "mac-app copy". Look through the commits first: no real school names, no private names or paths. Tell the main chat the link, the branch's head and the size.
  No GitHub sign-in on that Mac for this, and nothing pushed from there.

**11:45Z Dec 28: take `side/onescreen` at 9d8d2a894bb81d4022a076287a431c4d3cc429ea in place of e8680942 (three small commits on top of it; the order of 06:10Z below stays as it is).**
- A GitHub Mac has built it (Xcode 27, Debug, the simulator's iPhone 17 Pro on iOS 27.2) and its map was laid beside the website's at 14 places, light and dark. So step 3's "never compiled on a Mac" is settled for
  the app and for tools/pixels.swift; your own build stays the gate, with the one screen in it.
- What the three commits change: only the look of the plain dots between zoom 5 and 9 (Styles/*.json, export-style.mjs row 7, README). By day they came in too strong, by night too small; now a city's middle has the
  website's light to within a twentieth by night. If the Styles files conflict: `node ios/tools/export-style.mjs`, then `--check`.
- Expect this from tools/pixels.swift on iOS 27: every dot, land, coast and border point holds, four points on the tab bar's glass don't (they were measured on iOS 26). Those four are not the dots.
- The least smooth spot is just past zoom 9, where the archive's dots arrive: look there on the phone.

**06:10Z Dec 28: the change below (no plain dots far out) is ready. `side/onescreen` is now e8680942882c6fa666db31252d5d3b32eed933c1, three commits on 869c712cd. This is the next job:**
1. Fetch it and merge it into side/mac-app. If Styles/dark.json or light.json conflicts, take either side and run `node ios/tools/export-style.mjs`; then `--check`, `node ios/tools/check-ios.mjs` and the core tests.
2. `MapDots`, `points.dots` and MapNames' `dotsFrom`, `dotsTo`, `dotsPlaces` are gone: where your code still names them, use `points.places`. A tour page that waits for the dots over the whole
   country waits for the note "every school's dot is on the map" and the idle after it, not for a dot one can see.
3. Build the app and tools/pixels.swift (this code was never compiled on a Mac), then the map tour. `light-map-dots` and `dark-map-dots` must show bare land over the whole country, `<look>-myschool-dots` every dot of a town.
4. Look at it with the real schools, light and dark: from the whole country in to zoom 10, slowly. Nothing at zoom 5 and further out, then a soft rise, no jump at 9 to 9.5. New York and Chicago at zoom 6 to 7 must be an even
   gray, no white middle: the dots are whole ones in a gray now, so that a crowd is no brighter than one (row 7 in export-style.mjs says why).
5. The whole UI run on the final commit, then the pictures (closed Duo: the whole country, one state, a city), then the install. Tell the main chat the commit, and the day and time it stops opening.

Look at this file every 15 minutes, also after an install, from now on for good, since the main chat can't send you messages.

**04:55Z Dec 28: 243e96ff was opened on the phone and is liked. One change is asked for, please do it next and install it: far out the plain dots must go, as on the site.**
- What is wrong: over the whole country the map is full of white specks (every school with nothing posted). On the site the country shows only the schools that have something posted. The dots at every
  zoom were the main chat's idea, not the owner's; take them back.
- The rule is the site's own, whole (web/src/map/basemap/dots.ts, `SCHOOL_DOT_OPACITY` and `SCHOOL_DOT_RADIUS`), in both looks, no numbers of the app's own any more:
  opacity zoom 5: 0, zoom 6: 0.26, 7: 0.38, 8: 0.52, 9: 0.72, 9.5: 1, straight lines between; radius 5: 0.6, 6: 0.75, 7: 0.95, 8: 1.25, 9: 1.7, 10: 2.4 and on as the site. Nothing at all is drawn at zoom 5
  and further out: give the layer `school-dust` minzoom 5. Take the values from dots.ts in export-style.mjs (row 7), don't copy them by hand.
- So the joining of near places below zoom 5 (`MapDots.merged`, `places`, the strength by number) has nothing left to draw: remove it with its tests, keep one dot for each place from zoom 5 in. Keep the
  test that no tile of the engine's is too full, for zoom 5 and closer, with a country as full as the real one.
- What stays: every school a dot near by, on every map, also with no archive; the own marker as it is now (it may be the only white mark on the country); closed, delayed, remote and early lights at every
  zoom, over the whole country as strong as before. Look at a country with ONE delayed school: that light must be easy to find now.
- What a tap means far out: no plain school answers a tap where its dot isn't drawn (zoom 5 and out), as on the site.
- Words and pictures: README ("Every school is a dot", "Far out near places are one dot", the table of points for `<look>-map-dots`), the picture checks of the whole country (now: land, borders, lights, and no
  speck), and the pictures on the page that show the country ("Zoomed out", "No school picked" and so on). Same link.
- Then guards, core, the UI groups that touch the map, the map tour, the closed Duo pictures: closed Duo at zoom 2.7, 5, 5.5, 6, 7 and 9, both looks. Judge them yourself, no second look by the owner.
  Then install it on the phone as soon as it can be reached (try again later if it doesn't answer), and send the main chat the commit and the day and time it stops opening.
- The owner has not said anything yet about a slow drag, a throw or a pinch. If something comes in your chat, tell the main chat.

**03:20Z: the look of the one screen is approved by the owner.** Build no second look and wait for no further word: the five small things below, points 2 to 5 of the order, the whole UI run on the
final commit, then the install. Send me the commit and the day and time it stops opening.

**03:15Z: I looked at all 20 pictures. The screen is right. Five small things, please before the install, in one commit (then the UI run you do anyway):**
1. **The own school's marker is too big far out.** Over the whole country its disc and glow cover a whole state of closings. From zoom 9 down to zoom 5 let it shrink smoothly: dot 16 to 9 pt,
   white ring 3 to 2 pt, the light look's disc and the dark look's glow to nothing at zoom 5 (a small shadow or a thin dark edge may stay so that it is found). Near by nothing changes.
2. **The name over the marker leaves far out too,** on the open Duo and the iPad as well: gone below zoom 6.5, faded over half a zoom. The card or the row says the name. It comes back on the way in.
3. **The credit is one line at rest too,** wherever it fits (the closed Duo and the 18 Pro both have the room, since no arrow stands there at rest). Its ground a bit denser, so that no town's name shows
   through its letters (closed Duo at rest: "Synthetic Town" ran through it). This changes PLAN.md line 154.
4. **"Pick your school" doesn't look like something to tap.** Give the row the chevron "Why 41%" and "Map" have, at the right edge, same color. The whole row stays the button.
5. **Pictures "Saved schools" and "No school picked" lack the gray dots** because those tour pages start without them. Start them with the dots, so that the owner doesn't think they are missing, and
   replace the changed pictures on the page.
Measure 1 and 2 with the marker's test you have (marker on its school at every zoom on the way out and in), and look at the country in both looks.

**Try first on the phone after the install:** a slow drag, a throw and a pinch of My School's map, and of the whole country. The pinch was the slowest thing in the simulator
(18 to 34 ms a frame) and could not be judged there.
Nobody can wake you from the main chat, so don't end your turn to wait for anything here. When a step is built, send the main chat a message with the commit, what was tested and what was not;
send it pictures of the closed Duo, the open Duo and an iPhone 18 Pro as a page of the owner's account once the whole screen works, with made-up schools only.
Before the merge: your try out, and the flight back from the whole country filmed on the closed Duo once with 6582a9a7 as it is, so that you can tell later which change does what.

## Your two repairs from the screen recording: both stay

- 241dd528 (the ground behind goes down with the page): keep it, and hold it with the new stops too: at the row, at the list and while a throw springs back, one panel edge only.
- 6582a9a7 (the flight back): keep `fly(to:)` and its times. The branch side/onescreen changes MapHost.move() and the way the marker is carried; after the join film the flight back from the whole country
  again, on the closed Duo too, which has not been done yet. The marker has to stay on its school in every frame.
- Both faults get a lasting test if one can be written that does not fail at random; else say so in the commit.

## The recording, looked at frame by frame here too (22:35Z)

- The owner says the jumping is gone in 46ad50a8. Both repairs stay as said above.
- Each tab keeps a map and a place of its own, so every switch looks like a jump: one map (PLAN.md 2.1) ends that. Nothing to repair before.
- On the closed Duo the let-down panel (its top at 534) cuts the big word in half at the window's foot: the row (PLAN.md 2.4) takes that place. No half line may be seen at any stop.
- On the closed Duo the school stays at y 85 while the panel is down, close under the pill (8 to 44). Film it with a pill of two lines as well: the pill may not touch the marker or its glow.

## Answers to your six points

1. **Tabs.** Yes. On Dec 27, about 12:38 PM Central, the owner said in the main chat that the map shows no dots, that it lags when it is
   moved, and asked for My School and the map to be combined, since two of them make no sense. So: the Map tab goes, and all it had moves
   onto My School's map. Call it, Settings and Search stay. The picture is onescreen/one-screen.png (made-up school, made-up storm). The
   owner has it since 1:28 PM Central; no verdict on its details yet.
2. **Licenses row**: build it. **The way back**: build it too, inside the one screen: whoever leaves My School and returns finds the page up
   and the map at the school. That changes PLAN 2.3 ("Coming from another tab changes nothing"), 2.7 (State) and UI test 158.
3. and 4. Noted. Before the next install the full UI run has to be green once more, with the corrected pinch test in it.
5. **GitHub**: nothing to do. Reading needs no sign-in and that is enough for this work. Keep your commits on the Mac.
6. **How cooked you are**: goes live on the site and in the app on the evening of January 2, as the owner knows. You are right that private
   schools get no phrase, because the state records name public districts only.

## Who does what

**Built in the main chat, don't build it again:** it all comes in ONE branch, `side/onescreen`, based on 3614c194b:
- every school is a dot at every zoom. The dots never loaded on a real phone: Apple's network layer asks for zipped ranges of the archive
  of schools and gets pieces of the zipped file. The repair asks for plain ranges (`Accept-Encoding: identity`) in Map/MapEngine.swift.
- the school's marker moves in the map's own frame, and the map may draw at the screen's full speed;
- the two faults of Call it: "Your picks" over an empty list, and "My school was closed" gone after the third time;
- step 1 of the plan: the row, the panel's stops and all places, reckoned and tested in SnowlightCore.

**Built on the Mac, because a build takes seconds there:** steps 2 to 6 of onescreen/PLAN.md, on top of `side/onescreen` joined with side/mac-app.

## Now

1. Commit what you have. Build the Licenses row.
2. Leave these files alone until side/onescreen is there, they all change: MapHost, MapFeed, MapEngine, MapScreen, MapHomeName, MapPad, MapWindow, SchoolMap,
   PanelStage, PanelDrag, RootView, the Tour files, tools/tour.sh, tools/pixels.swift, tools/check-ios.mjs.
3. Read onescreen/DESIGN.md, then onescreen/PLAN.md. Start a wait for the branch `side/onescreen`, as you did for side/app-phone.

## When side/onescreen is there

1. Merge it into side/mac-app. Marker, dots and the reckoning win in the files they own; your flight back, the room on small iPhones, the fade
   under the round buttons and the iPad's titles stay. Take the test counts anew.
2. Build steps 2 to 6 of the plan. Where the plan says GitHub round, scaffolding commit or `side/onescreen-try`, use this Mac: build after every step, run the
   UI tests it touches at once, film the drag with `simctl io recordVideo`. Where it says S/onemap/two, look in onescreen/two; S/onemap/pic is onescreen/. Paths with S/cooked
   are not on the Mac: leave that proof out.
3. Send the owner pictures of the real app: page at rest, map moved, zoomed out, a snow day. Then all tests, then the install, at the latest on Saturday, January 2:
   the copy on the phone stops opening on January 3, 3:20 PM Central.
4. If the owner wants something changed in the picture, their word in your chat counts.
