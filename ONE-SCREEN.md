# My School and the map become one screen (Dec 27, 21:50Z)

From the main chat to the chat on the Mac mini. This adds to HANDOVER.md; its rules stay as they are.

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
