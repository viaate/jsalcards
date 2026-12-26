# App looks: Snow hill, Light beams, and the way to pick

**Result.** Both looks are built in small, medium and large, with every state, and a person can pick a look in the gallery
or in Edit Widget. Changing the look keeps the school. This is shown on a real simulator Home Screen.
**Needs a Mac check before it ships:** the head has one small repair (below, 1) that no Mac has built or pictured.

- Branch: `side/app-looks`, head **cfc2aff**. Last head all the Mac checks ran on: **1b1b0e0**.
- All five full pushes are used, so I could not run anything again. Everything after 1b1b0e0 is saved with [skip ci].
- Since 1b1b0e0: d7df691 (proof script only), 5e0427f (proof files taken out, as side/app-home did), cfc2aff (the repair).

## Do these first

1. **Run the Mac checks on cfc2aff or on your merge.** In 1b1b0e0 the Light beams' school name had a glow of wallpaper behind it
   on tinted and clear Home Screens. My own last repair (dimming the roads behind the name) had cut a hole in the black.
   cfc2aff turns that dimming off there. It is one expression in `BeamViews.swift`. Here it was parsed, not compiled:
   Linux has no SwiftUI. It should look as in run 51844597965 (looks-dress), which had no such glow.
2. **Put these questions to the owner:**
   - Two new gallery lines (PENDING OWNER in `ios/tools/app-words.txt`):
     "A snowflake that fills up with the chance of no school. It is full when school is closed." and
     "A light over your school, as high as the chance of no school. It has no end when school is closed."
   - The first line of the School list says "Home school". In the US that also means being taught at home.
     A reviewer suggests "My School", the name of the app's tab. (It is side/app-home's line, already PENDING OWNER.)
   - After a look is changed, the editor's big title still names the look it was added as ("Light beams" above, "Night map" in the
     Look row). iOS takes the title from the gallery entry; it cannot follow the choice. Ways out: keep it, or give all three
     entries one neutral name. I kept the approved names. Both fresh reviewers who looked at it found it the most confusing thing left.
   - In color a delay's light runs off the top edge, as in the approved design, though the gallery line says "no end when school
     is closed". On tinted and clear a delay's light is short. A reviewer wants it short everywhere.

## Runs

| Head | Run | Outcome |
|---|---|---|
| 1b1b0e0 | CI 51870381947 | passed |
| 1b1b0e0 | iOS core 51870381906 | passed |
| 1b1b0e0 | iOS app 51870381920 | map, ui, duo and Xcode 27 passed; **app failed** on one color point |
| 1b1b0e0 | Looks proof 51870381943 | picking, iphone, dress, ipad passed; **late failed** |
| e2cf7eb | CI, iOS core 51844598007, iOS app 51844597963 | passed |

- **The app job's failure:** iOS laid its own "Ready for Apple Intelligence" banner over the app while `light-myschool-closed` was
  taken. The banner's shadow darkened one marker (#2093d8, wanted #1d9be6). The picture shows it, and the same picture on e2cf7eb
  has no banner. This branch changes nothing on that screen. It can happen to any lane.
- **The late job's failure:** the proof script typed in the gallery's search before a slow Mac had brought the keyboard. Repaired in
  d7df691, not run.
- **Earlier:** `testAPageOverTheHomeSchoolsWhy` failed once on ebc5869 (run 51828771342) in a 20 s wait, and passed on e2cf7eb and
  1b1b0e0. It fits a slow Mac; that is not proven.

Here, on cfc2aff: core tests 925 + 1 in America/St_Johns and Pacific/Kiritimati, check-ios, gen-golden --check, sync-fixtures --check
and store-dry pass. map-check passed on 1b1b0e0's tree. widget-check ran only on the Mac (passed on 1b1b0e0).

## Pictures

- **looks-screen, artifact 17888877978** (run 51870381943):
  - `looks-screen-sheet.png`: for the owner. All three looks on a chance evening and a closed morning, and the editor's three looks.
    Medium size only.
  - `looks-states.png`: the states of the two looks. Two warnings: its tinted and clear rows still show the glow that cfc2aff repairs,
    and it lacks the late job's states and one dark medium beam (that one is in looks-picking).
- Late states, from the older run 51828771202: looks-screen 17869613850, looks-iphone 17869539262.
- Others of the last run: looks-picking 17888471070, looks-iphone 17885964771, looks-dress 17888211635, looks-ipad 17888652192.
- Tinted and clear without the glow: looks-dress 17876016323 (run 51844597965).

## What is proven, and where

| What | Proof |
|---|---|
| Gallery: nine pages, Night map first, then Snow hill, Light beams | last run |
| A Night map changed to Snow hill and to another school, then to Light beams: school kept both times | last run, pictures and iOS's own requests |
| Light beams changed to Night map | last run |
| The editor, opened again, shows what was chosen | last run |
| A tap on a hill and on a beam opens the app | last run; that it lands on that very school was not checked by the script |
| A night map added with the app from before the looks stays a night map (iPad) | last run, with the default school |
| Pick a school, no data, no map yet, 41%, 82%, no update, closed today, delayed | last run, all three sizes |
| Dark, tinted, clear, largest text, long name | last run (tinted and clear with the glow) |
| iPad: chance and closed today | last run |
| Remote, let out early, nothing posted yet, 2%, closed tomorrow in color, Saturday | only the older run on ebc5869, before the later spacing and color repairs |

## Not proven

- cfc2aff on a Mac.
- The late states with the last repairs, and a day of a break in a picture (core tests cover its words).
- A signed build. In the simulator iOS gave the widget back only plain-text choices (see below).
- An older widget with **another school chosen** under an older build: it may fall back to the home school. The look stays Night map.
- StandBy: the simulator cannot show it. iOS 18 does not apply: the app needs iOS 26. iOS 27 was built and checked in the app's own
  jobs, but no Home Screen was pictured there.
- "No update" on a tinted or clear Home Screen was never pictured; the map is drawn at 70% there, so some wallpaper may show through.

## Memory and sizes

- **Over the goal.** The widget process peaks at **28 MB on the iPhone** (picking and dress; 27 in the main states) and 25 MB on the iPad.
  The goal was under 25. That is one process drawing seven or more widgets of all three looks. I did not measure one widget alone.
  Cropping the hill's tinted snow did not bring the peak under the goal. No crash or memory stop was seen.
- Beams' map pictures: about 9 to 121 KB each at 3x. The night map's: 14 to 192 KB. Drawn only for looks in use, thrown away after.
- The pictures for gallery and placeholder (all looks): 528 KB in the app.

## How it is built

- Two looks: `HillPlan`, `HillInk`, `BeamGround` in the core, `HillViews`, `BeamViews` in the widget. Words come from the same place
  as the night map's. No second reader and no more reads.
- **Picking is plain text.** With App Intents' own kinds the editor kept "Snow hill" but the widget was handed the default. So School
  and Look are both text with a list of choices (`SharedPicked`, `HomeLook.chosen`). An unknown or empty look falls back to the entry
  the widget was added from.
- VoiceOver: iOS's element list has the right look and school on a changed widget. The proof log's own list is wrong in steps 31, 32 and 04,
  because the script mixed up icons that share one name.
- **Settings row (4c) left out:** three pictures and steps would make Settings busy. The gallery shows the looks already.

## Joining

- side/app-home is merged in up to 8e6a943, side/app-one up to 2a6f27f. Nothing newer on either when I ended.
- **Best merged before the night map ships.** `HomeWidget.swift` changes how the night map keeps its chosen school. That repairs the same
  lost choice there, and saves people from choosing again after an update.
- Beside side/app-home: 41 files. Shared ones touched: HomeWidget, HomeViews, NightGround, NightPictures, NightFiles, SharedPlace,
  check-ios.mjs (its pins moved, equally strict), widget-check.sh, the test count (926).

## Known and left

- Small Snow hill, tomorrow's closing: two lines where the design had one tiny one, so it can be read.
- Small widgets show no school name, as designed. Two of them for two schools look alike. Both reviewers would add a name.
- Largest text makes the medium beams' lines only a little larger; school names do not grow in the two looks.
- A Snow hill changed to a map look has no map credit in its edit sheet, for the title's reason above.
- After changing to Light beams the map appears once the app has been opened again; until then rings stand in for it.
- Two saved schools with the same name and place cannot be told apart in the list.
- Night map (not mine, not touched): on the iPad's medium the last line stands close to the lower edge.
