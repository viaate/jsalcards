# Report: every finished piece of the iPhone app in one app (lane app-join)

## In one look

- **Take `side/app-join`, head `5d99aaf79156d220aab1b9a2d6e9e4de8198d5ea`.** All five Mac jobs and iOS core are green on it.
- It holds app-looks (`cfc2aff`), app-first (`1066f99`), leftovers (`b04e67a`) and all your decisions. It also holds the whole live branch as of `d9de8c6`, so it merges without a conflict.
- Take the whole branch, not `ios/` alone: `check-ios` reads pages and golden files outside it.
- The switch `STORE_CARD` in `.github/workflows/ios-store.yml` stands at `with`, right for TestFlight. The build for Apple's review is sent `without`; the workflow's comment says so.
- **The picture sheet:** artifact `app-join`, file `app-join-sheet.png`, run 52005591213 (kept 90 days): pictures of the phone, iPad, Duo, widgets and Messages, light and dark. Every picture was looked at. The phone, iPad and Duo ones come from run 51985378941; the head's own 223 pictures of those were compared with that run's: 219 are the same, and in the other 4 only the wallpaper, the status bar or tiny shades differ. The caption "A chance evening" is wrong: those screens show 6:55 AM.
- The proof files are out again: `proof/`, `looks-proof.yml`, `join-proof.yml`. `5e7e439` is the last commit with `proof/` and `join-proof.yml`; `looks-proof.yml` went in `5e0427f3`.

## What the app has now

- My School, the map, Call it with flakes, Settings and Search, from the site's own files.
- The map before a school is picked, with the globe once it is moved; Pick can be left with "Not now"; Settings has a row that opens Pick.
- Every page comes back by itself after being offline.
- Home Screen widgets in three looks (Night map, Snow hill, Light beams) and three sizes, and the two on the Lock Screen.
- The live text in Messages, drawn as the snow hill. A card that was told nothing yet still shows words.
- On Low Data Mode it reads half as often.

## What was repaired on the way

- UI job: Xcode's slow first start gets one small unjudged start before the tests. No limit was loosened.
- The "Ready for Apple Intelligence" banner: the tour sees it on a picture and takes that picture again. Not yet met: in the dark look, on an iPad, on iOS 27, on the Duo.
- `light-map-lights` over 20 s in run 51849156237: the Mac stood still for about 38 s; the app was not slow. If it happens again, one idea is to start that picture anew when the limit's own word comes late.
- An iPad window held sideways had its dots over the map's day pill.
- The light beams' "+" was gone on clear and tinted Home Screens.
- With no school the "i" stood under the globe and jumped as it came. It now stands first.

## Open: twice a finger did nothing in a UI test

The cause is **not found**, and no test was loosened for it.

1. Run 51974105922: a tap on the saved schools' grabber did nothing. The same test then passed 50 times of 50 alone.
2. Run 51995454863: a drag of the map did nothing, on the first of 12 simulators, new and about twice as slow as the rest. That was one failed test of 84.

Since then the debug app notes each finger it hears, how late, and where the map came to rest. With that, 10 more new simulators ran the seven tests: 70 of 70 passed (run 52005591213). A second job, with the Mac kept busy on purpose, was to give nine more rounds. It gave one, then hung before its second round's tests began and was stopped by its time limit, so a busy Mac is hardly tested.

What points to a slow simulator: one finger was heard 1.9 s late in those runs, and the map's engine moves only while it hears a finger move. A drag heard all at once would leave the map still. This was not seen happening, so it is a guess. It is also not ruled out that the app is at fault.

If a UI test falls this way again, its log now tells whether the app heard the finger. On a real phone, watch for a tap or drag that does nothing.

## Every Mac run

| Commit | iOS app (app, map, ui, duo, xcode-27) | iOS core | CI |
|---|---|---|---|
| `0d867cd` | 51969121017: all five passed | passed | not started |
| `3c13612` | 51974105922: four passed, **ui failed** (the grabber, above) | passed | passed |
| `6ba8867` | 51985378941: all five passed | passed | passed |
| `c49d83b` | not started (no app file changed) | not started | passed |
| `5e7e439` | 52005591143: all five passed | passed | passed |
| **`5d99aaf`, the head** | 52032496667: passed: all five jobs | 52032496718: passed | not started: only a docs file under `ios/` changed |

CI did not run on the head itself. After `5e7e439` only `proof/`, `join-proof.yml` and lines in `ios/README.md` changed. The tests that read the workflow files were run here on the head and passed.

The proof runs of this lane (workflow "Join proof", now removed): 51974106000 (live text), 51985378922 (widgets, 50 taps), 51995454863 and 52005591213 (above). Six of six checked pushes are used.

On this lane's own machine, on the head's own tree: 972 core tests in both time zones, `check-ios`, `sync-fixtures`, `gen-golden` in both zones, `map-check`, `store-dry` and a parse of every view file. None failed. The site's checks, browser tests and pipeline tests ran in GitHub's CI, not here.

Measured on simulators:

| What | Measured |
|---|---|
| Widgets' memory | 26 MB, peak 28 MB in one run and 29 MB in the last; iOS stops one at about 30, so there is little room left |
| The live text in Messages | 61 MB, peak 69 MB |
| The slowest read of the site's files | 0.43 s (Xcode 26.6), 0.56 s (Xcode 27) |

## Fresh eyes: left for you

Two that may be faults:

1. **The map, opened offline with nothing to show,** says "Offline · Updated 6:55 AM" over an empty map. That can read as "nothing was closed at 6:55". It is your decision of Dec 25, so it stays. The repair is small: `MapLive.swift` line 331 would say "You're offline" alone.
2. **"Confirmed by our team"** (site and app) and "Snowlight is made by one person" (the Support page) do not fit together. This is the owner's to settle.

Matters of taste:

- A closing for tomorrow says a big "Closed" from the afternoon on; the day stands under it.
- "Win 156" counts the 100 put in (your decision; the docs explain it).
- "2 closed" in the season card does not count today.
- The dot beside "Open wins" marks the picked side, not the winner.
- "No closing or delay on file" is long for a 12-year-old.
- At the largest text the small marks do not grow, Pick shows only the top of "Use my location", and in an old bubble "PM" comes near the corner of the live text (not cut).
- On the open Duo the "i" lies near Maine and "San Francisco" is cut at the edge.
- On the closed Duo, "Under the controls" lets the sheet's edge pass behind the Wi-Fi ring.
- Search's margin differs from Settings'. On iOS 27 its title is small and centered.
- The space over "Map data" in Settings.

Known limits:

- At a weekend, with no chances file, a widget can say "No data / Tap to open".
- "Back Monday" is also said before a Monday holiday. The live text of a break says "Back Mon, Jan 4".
- Large light beams drop "Posted Mon 10:42 PM" and keep "Tomorrow" where both do not fit.
- Messages draws its own gray bubble until iOS starts the live text; the list of apps may flash as the card opens.
- `web/tests/fixtures/video/big-districts.json`, from the leftovers lane, holds real district names (no outcomes).
- The pages `?support` and `?app-privacy` must be live before Apple's review. They say iPhone.
- Three schools' hand-kept calendars run out on January 27 and 28, 2027. After an outage a chance can take 5 minutes to come back. Deleting the app starts Call it anew.
- Pull request 307 was open by app-home's report. It was not touched.

## Not proven: what a real signed build must still show

- The live text between two real iPhones, both sides, also on a phone that never had the app. On simulators it does not change by itself; the test told it the news.
- How long a cold start takes, and whether iOS stops a widget or the live text for memory.
- A real slow or dead network, and the app killed and opened again offline.
- The Duo's inner screen: no simulator here opens it, so its room was drawn on another iPhone.
- VoiceOver listened to by a person; only its labels were read.
- Signing, the upload, TestFlight and Apple's review.

## Every word a visitor sees that is new since side/app-next

"/" separates words of one place; the app fills in days and numbers. The state of each is in `ios/tools/app-words.txt`.

**Approved by the lead (60)**

"Follows your device" / "flake" / "Then you can put flakes on it." / "The chance of no school went from" / "Sold for" / "Your pick still counts." / "Flakes are paused until the next update comes in." / "A closing was up for" / ", so flakes are locked." / "You already put flakes on another school for" / "You’ve used your 12 evenings with flakes this school year. Picks stay free." / "The closings we find decide it." / "Got back" / "Wrong" / "Doesn’t count" / "doesn’t count." / "Your" / "are back." / "when we checked." / "Was your school closed or remote?" / "Yes" / "No" / "You said" / "was closed or remote, so Closed wins." / "Send to a friend" / "I called" / "for" / "Snowlight says" / "What do you call?" / "and got it right." / "It was open." / "There was no school." / "The evening before a school day, call Closed or Open. It’s free." / "When the chance of no school is 20% to 80%, you can put flakes on your pick: 50 to 500, up to a quarter of what you have. That’s once an evening, on up to 12 evenings a school year." / "A right pick wins them back and more. A wrong one loses them. Until picks close you can sell them. When your side’s chance goes up, so does the price. When it goes down, the price drops too." / "Closed wins if we find your school closed or remote that day. If not, Open wins, even with a late start or an early dismissal. But if we find nothing and there are flakes on your pick, we ask you." / "Flakes are points for this game only. You can’t buy them, and they have no cash value. If you run low, you’re back at 200." / "Not now" / "Not made by a school or government. It can be late or wrong, so check with your school." / "Map data" / "OpenMapTiles" / "OpenStreetMap" / "today" / "tomorrow" / "Nothing posted" / "No school" / "Your pick at another school is waiting for your answer." / "No closings on the map now." / "of snow" / "nearby schools" / "Not posted" / "No closing on file" / "Back" / "The chance of no school, and the closing when it is posted." / "Night map" / "Snow hill" / "Light beams" / "Look" / "A snowflake that fills up with the chance of no school. It is full when school is closed." / "A light over your school, as high as the chance of no school. It has no end when school is closed."

**Approved by the owner (11)**

"Your pick is free." / "Put flakes on" / "Put" / "A wrong pick loses them." / "You can sell until" / "The chance went from" / "to" / "Sell for" / "Sell to switch" / "If we find none, we’ll ask you." / "Right"

**Waiting for the owner's yes (37)**

"It tries again by itself." / "You’re offline. This page comes back by itself." / "Show the whole country" / "You’re offline" / "Try again" / "Still loading. This is taking longer than usual." / "See if your school is closed, and the chance of no school." / "See schools closing across the country, live." / "Guess if your school will close, and see if you’re right." / "Search" / "Recently searched" / "Clear" / "Schools near you" / "Text a live update" / "That day is over." / "Update Snowlight to see this." / "Tap to see this." / "Latest at snowlightmap.com" / "Open a school in Snowlight, then tap “Text a live update”." / "Most schools off" / "Next chance" / "No update" / "No data" / "Tap to open" / "Pick a school" / "in Snowlight" / "Pick" / "percent" / "Less than" / "More than" / "Snow day" / "The chance of no school, and the closing once it is posted." / "Winter break" / "Summer break" / "Thanksgiving" / "Tap to pick" / "School"

**Gone since side/app-next:** "Follows your iPhone" / "Each pick is 100 flakes." / "Payouts follow the" / "forecast." / "forecast, up to" / "Settled by the closings we find." / "You picked at" / "back" / "doesn’t count. Your 100 flakes are back." / "The evening before a school day, call Closed or Open." / "A pick costs 100 flakes. A right one wins them back and more, up to 1,000." / "Closed wins if we find your school closed or remote that day. If not, Open wins, even with a late start or an early dismissal." / "Made by one person, not by a school or government. It can be late or wrong, so check with your school."


**Changed places.** "Follows your device" stands everywhere for "Follows your iPhone", and iOS's location question says "on your device".

**The Why page's site words, now also in the app** (from the next version of the site; letter for letter in `web/src/copy-chance.ts`)

- "The chance of no school shows up here the day before each school day."
- "For students and staff." / "Staff go in, students stay home." / "Staff start late too."
- "First day back after a storm" / "No warning or advisory for this day"
- "School was off the day before." / "School was off on Tuesday."
- "School was closed or remote for winter weather the day before."
- "In Missouri, 1 in 2 districts have no school the next day too."
- "On cold days like this, more schools stay closed." / "The colder it stays, the higher the chance." / "and it stays below freezing" / "and it does not get above freezing"
- "The chance is highest when the day's high is ... degrees or less. It is lowest at ... degrees or more."
- "A winter storm watch is out for Tuesday. The National Weather Service is watching for a big storm." / "A cold watch ... very cold air." / "If the watch turns into a warning, this chance can go up."
- "No winter warning or advisory is out."
- "The forecast has more snow than usual here, so the chance goes up." and the same for less snow, ice, snow or ice, and the cold at 7 AM; or with "That keeps the chance up." / "That keeps the chance down."
- "This chance comes from Missouri's list of school days lost to weather. We look at the school day after a day off for winter weather."
- "In most other states, fewer schools stay closed a second day, so we start lower."
- "The National Weather Service forecast can lower the chance only this far."
- "We start lower here than that list says." (Missouri and Kentucky)

**Whole pages on the site:** `?support` (`web/src/copy-support.ts`) and `?app-privacy` (`web/src/copy-app-privacy.ts`). They wait for the owner's yes.
