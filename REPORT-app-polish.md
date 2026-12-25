# App polish: report to the lead

Branch `side/app-polish`, head `c281d03`, base `side/app-next` e0dd61f. It holds the live branch as of 12:35 UTC (ff65467), merged with no conflict.

## Result

All seven points are done but for two gaps: three hand-kept schools could not be checked from here, and offline and slow were not tried against a real server. Every Mac job is green on push 3 (2200105), and the web and pipeline checks are all green on the head.

**Two small ios/ changes after push 3 have not run on a Mac**, and that is my mistake: I had saved them with [skip ci], so push 4 held no ios/ file and GitHub started no Mac job, and it was my fourth. Your next push that touches ios/ will prove them.
- ccb4908: Search asks for its large title by name. In push 3 iOS 27 draws the title small and centred over the field; iOS 26 is right already. Please look at `light-search` in `ios-screens-full-27` of that run.
- 4885e56: the repeated first start in `ios/tools/ui-test.sh` (below).

To have only what is proven, revert those two; the rest does not need them.

## Runs

| push | head | iOS app | iOS core | web and pipeline (CI) |
|---|---|---|---|---|
| 1 | 2809a9e | 51757924222 | 51757924220: red (one doubled name in a test file; repaired) | 51757924212: all green but one, see "The one web test" |
| 2 | fd62f9d | 51765914996: map and both app jobs green; duo and ui red, both explained below | 51765914980: green, 778 tests | not started by GitHub: that push changed only ios/ |
| 3 | 2200105 | 51776357983: all five jobs green | 51776357897: green | not started, same reason |
| 4 | c281d03 | not started: no ios/ file in that push | not started | 51787163622: all green, browser and speed tests too |

All four pushes with checks are used.

What was red, and why:
- **Push 1, core tests**: two local values with one name in a test. Repaired.
- **Push 1, map job**: two measured points of mine stood in the wrong place. Measured again on the pictures; green in push 2.
- **Push 2, duo**: the first dark picture was drawn light, because the app started while the simulator's look was still changing. The tour now waits 3 s after a change of look. That wait is in push 3, where the job is green.
- **Push 2, ui, map group**: `testDarkMapNationalQuiet`, "Timed out while launching application via Xcode". The Mac was slow: the first start of the app took 118 s (80 s in push 1, where the test passed), and XCTest gives 60 s. `ui-test.sh` now starts the app until a start takes 20 s or less, four times at most. The loop was tried here with a stand-in for `xcrun`, not yet on a Mac. In push 3 the test passed with the old single start.

**The one web test** (push 1, `e2e/app.spec.ts:3452`, "the menu counts today's schools"): one layout shift of 0.000009 by something gone a moment later. It passed in push 4, and I could not make it happen again in 109 runs here, 48 of them slowed. This branch changes nothing that page uses. **The cause is not found.** The test is as strict as before, and its message now says when and where the thing was.

## Screens, before and after

Pictures are in run 51776357983 (push 3) unless another run is named. Artifacts: `ios-screens-full` (iOS 26), `ios-screens-full-27`, `ios-screens-full-map`, `ios-shots-duo`, `ios-shots-ipad`.

| screen | before | after | picture |
|---|---|---|---|
| Search, nothing typed | an empty page | title, saved schools, recently searched with Clear, "Schools near you" | `light-search`, `dark-search`, `light-search-saved`, `dark-search-saved` |
| Search on iOS 27 | the title stood under the field | the title stands over the field, which always shows; the title is small in this run, see ccb4908 | `light-search`, `dark-search` in `ios-screens-full-27` |
| My School, no school | the title on an empty page | icon, one line, button "Pick your school" | `light-myschool`, `dark-myschool` |
| Map, no school | the same | the same form | `light-map`, `dark-map` |
| Call it, no school | the same | the same form (the game itself is untouched) | `light-callit`, `dark-callit` |
| My School and a school's page, no data | "can't reach" and nothing more | what happens next, and "Try again" | `light-myschool-cant-reach`, `dark-myschool-cant-reach`, `light-myschool-cant-reach-named` (offline) |
| Slow | grey shapes for ever | after 8 s: "Still loading…" | `light-myschool-slow` |
| Last answer kept while offline | (as before) | the answer stays, with "Offline · Updated 6:50 AM" | `light-myschool-kept` |
| School year's line | three forms | one: "2 closed · 1 delayed · 1 remote since Oct 27" | `light-myschool-season`, `dark-myschool-season` |
| Remote, Early | the last letter was cut at the right | whole letters | `light-myschool-remote`, `light-myschool-early`, `light-myschool-early-posted`, and dark |
| Pick and Search on the open foldable | no map credit | "© OpenMapTiles © OpenStreetMap contributors" | `light-myschool-open-pick`, `light-search-open-saved` |
| Largest text size | not pictured | 13 pictures, repaired where cut | `*-ax5` in `ios-screens-full-map` |
| iPad | not pictured | 17 pictures upright; a UI test in both directions | `ipad-*` in `ios-screens-full-map`; `ipad-sideways-*`, `ipad-upright-*` in `ios-shots-ipad` |

The brief says no picture of "Pick by town" exists. Two did, in run 51740269524: `light-pick-town` and `light-myschool-open-town`. I looked at both again; they are fine.

Two search fields show in `*-search-open-*`: an ordinary iPhone stands in for the open foldable there. The real one has one field.

Most to look at: `light-search` in `ios-screens-full-27`, `light-search-saved`, `light-myschool`, `light-myschool-cant-reach-named`, `ipad-light-myschool-chance`.

## New words a visitor reads (the owner has to see them)

In the app, marked "PENDING OWNER" in `ios/tools/app-words.txt`:
- Search (the page's title)
- Recently searched
- Clear
- Schools near you
- It tries again by itself.
- You’re offline. This page comes back by itself.
- Try again
- Still loading. This is taking longer than usual.
- See if your school is closed, and the chance of no school.
- See schools closing across the country, live.
- Guess if your school will close, and see if you’re right.

Words we had, in new places: "Pick your school" on the new button; "remote" and "dismissed early" in the school year's card; the credit line on Pick and Search; "Offline · Updated 6:50 AM"; "Never sent to us" beside Schools near you.

Only VoiceOver says these: "Clear Recently searched", "Clear Schools near you", "62% chance of no school Tuesday", "6 to 9 inches", "4 hours 46 minutes".

On the site:
- App privacy page: "Your schools, your recent searches, your picks and your settings are kept on your iPhone. The app never sends them to us."
- Support page: "Your schools, your recent searches, your picks and your settings stay on your iPhone."

## The loose ends

- **README, "To the App Store"**: covers both ways, the owner holding the Apple account and another adult holding it. Apple's pages differ from the brief on one thing: in an organization's team an Admin may register identifiers too; only for an individual's membership is it the holder alone. The holder must also ask Apple for API access once before an Admin can make the key.
- **The eight hand-kept schools**: five were renewed before (c1f1bbc). Three are **not** renewed: SN000098 and SN000099 (run out 2027-01-27) and SN000042 (2027-01-28). Their own sites answered 403 here.
- **Website search**: a name with "school" after it now also finds the schools written without that word. The app's and the site's golden files are equal. Texts with the whole word "school" are about 2 ms slower (4.6 to 5.1 ms at p95; the bar is 8).
- **Share card test**: 2.4 s before, 0.3 to 0.5 s now, and it proves the same.
- **The two tests of ee34a80**: added in `open-first.test.ts`.

## What you must decide

1. The new words above.
2. Someone has to open the three schools' sites in a normal browser before 2027-01-27, and add `evidence_url` and `checked_on` for each one plainly open this year.
3. The Map tab says nothing when it has no data. I left it, since the map's look is not to be touched. One line in the day's place would fit.
4. After a long outage closings return within a minute, but the chance can take up to five. Should it be read at once too?
5. The waits: 8 s before "Still loading", 2 s as the shortest for "Try again" (`slowAfter`, `againWait` in `LiveRun.swift`).
6. Settings says "Follows your iPhone" on an iPad too.
7. Pick has no "Not now" button. I did not add one.

Seen in approved drawings and left alone: "Not posted yet · Live · 6:50 AM" reads oddly; "Confirmed by our team" beside "Made by one person"; tomorrow is shown in two forms; the bottom of the "y" is cut a little in "Wednesday" and "2 hours early"; two round buttons lie over New England on the map.

## Not checked

- The two commits named at the top, on a Mac.
- **No Swift was compiled here.** There is no compiler on this machine; only GitHub's Macs and its Linux job compiled it.
- **Offline and slow were not tried with a real server off, slow and back.** The pictures and the core tests drive the app's states; `TryAgainTests` plays the timelines. Doing it for real needs a debug-only tour against a local server, which I did not build.
- Nothing was tried on a real iPhone, iPad or foldable, nor with VoiceOver speaking. A doubt I did not settle: with a school's page open over My School, VoiceOver may say "Try again" twice.
- No App Store step was tried in an Apple account.
