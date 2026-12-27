# My School and the map become one screen (Dec 27, changed 22:40Z)

From the main chat to the chat on the Mac mini. This adds to HANDOVER.md; its rules stay as they are.

## Read this first: your question what is there already

- The design is decided and drawn: onescreen/one-screen.png. The owner has had this picture since 1:28 PM Central. It is NOT a map that opens inside the tab with a round
  button each way. One map always fills the window; the school's page is a panel over it; a finger on the map lets the panel down to one row; the row, the arrow or a pull brings it back.
  So please stop your try after its picture, keep it uncommitted, and go on with this instead.
- Built and tested, coming as ONE branch `side/onescreen`: every school a dot, the marker moving with the map, the two faults of Call it, step 1 (all places and the row's words;
  signatures in onescreen/STEP1.md). It isn't pushed yet; the join is being checked.
- Steps 2 to 6 of onescreen/PLAN.md are yours.
- **Judge every step on the closed iPhone Duo first**, then the open one, then an iPhone 18 Pro. The pictures for the owner show the closed Duo.

## While side/onescreen is not there yet (22:35Z)

It comes today, in the next hours. Nobody can wake you from the main chat, so don't end your turn to wait for it: keep a background loop that looks every five minutes
(`until git ls-remote --exit-code origin refs/heads/side/onescreen; do sleep 300; done`), and go on when it ends. This file may change too: fetch side/app-handover each time you begin a step.
Until then, in this order, all of it on your side/mac-app:

1. Take your try out; keep its picture for yourself.
2. Film the flight back from the whole country on the closed Duo (6582a9a7), frame by frame, and repair what it shows.
3. Read onescreen/PLAN.md whole, then write down which of your own commits since 3614c194 touch a file it changes, and how each will be joined.
4. Prepare the parts of steps 2 to 6 that touch neither MapHost, MapFeed, MapScreen nor MapWindow: the Licenses row, `endsAtBar` on My School's page, the tour's and the UI tests' changes of PLAN.md that only rename or drop.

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
