# Report: one iPhone app out of the three branches (lane app-one)

## In one look

- **Branch:** `side/app-one`, head `2a6f27fc1ffb96931f39be134e1d904ac308b460`. It holds side/app-polish (c281d03e), side/app-widgets (c4eba94a) and side/landing4 (d6cd94c4).
- **For release/ios:** exactly that commit, `2a6f27fc1ffb96931f39be134e1d904ac308b460`. The switch is `STORE_CARD` in `.github/workflows/ios-store.yml`: it stands at `with`, which is right for TestFlight. Set it to `without` for the build that goes to Apple's review, until the live card was seen working between two real iPhones.
- **Do not push `ios/` alone to the live branch: it turns checks red.** Merge the whole branch. See "Going live".
- **Before Apple's review** the pages `?support` and `?app-privacy` must be live on the site.

## What the app can do now

- My School: closed, delayed, remote or early, or the chance of no school, with the reasons behind it (the Why page), from the same files as the site. Up to five schools.
- The Why page says the site's new words: the day after a closing by its forecast high, a storm watch, the first day back after a storm, and "That keeps the chance up" where the reason goes the other way than the line above it.
- The map with today's schools, the key, a school's card on a tap, and all saved schools at a glance.
- Call it: a free pick each evening, flakes on it, selling, the outcome, and "Send to a friend".
- Search: saved schools, schools near you, recently searched.
- "Text a live update": a card in Messages that shows the school's number and goes on changing by itself while the chat is open, until the closing is posted.
- Two Lock Screen widgets, a round one and a wide one.
- Offline or on a slow network each page says so, keeps what it knew with its time, and comes back by itself.
- iPhone, iPad (as an iPhone app in a window) and the iPhone Duo, light and dark, up to the largest text.

## What this lane repaired after the join

- Text at the largest size was cut off in the live card, because Messages keeps the bubble's old height. The card now takes the largest text that fits.
- The Why page could say "Down from 41%" right over "so the chance goes up". It now follows the site's rule.
- The tour had no picture of the map with no closings, nor of the day after a closing. Both are in it now.
- When the phone's text is made larger after a card was sent, that card keeps small text, since its bubble cannot grow. A card sent later should ask for more room; that was not tried in Messages.
- The rest is in the commit messages between c06d488 and the head.

## Proof

The last commit only takes proof files out, so its `ios/` is byte for byte the one of `75ea234` (tree `788bb8b5`), and GitHub started no Mac for it. The Mac runs of `75ea234` are the proof of the release commit.

| Run | On | Jobs | Result |
|---|---|---|---|
| iOS app [51805601489](https://github.com/viaate/jsalcards/actions/runs/51805601489) | 75ea234 | app, ui, map with iPad, app on Xcode 27, duo | all green |
| Widgets proof [51805601504](https://github.com/viaate/jsalcards/actions/runs/51805601504) | 75ea234 | store, unsigned, with and without the card; card; lock | all green |
| iOS core [51805601617](https://github.com/viaate/jsalcards/actions/runs/51805601617) | 75ea234 | core tests on Linux | green |
| CI [51816569282](https://github.com/viaate/jsalcards/actions/runs/51816569282) | the head | site, pipeline, browser tests | all green |
| CI [51805021161](https://github.com/viaate/jsalcards/actions/runs/51805021161) | 045bd36 | the same | all green |

Pictures, as artifacts of those runs:

| What | Artifact |
|---|---|
| iPhone, light and dark | 17858051146 |
| iPhone on iOS 27 | 17858498496 |
| Map, largest text, the open Duo's layout, iPad | 17857538822 |
| iPad taken from the UI tests | 17859259320 |
| Duo, as far as the simulator shows it | 17859022502 |
| The live card, with a film | 17859548259 |
| Both widgets on a real Lock Screen | 17858736743 |

One picture looks wrong and is not: `text-9b-tapped-over-the-chat` is white. It was taken while the app was still starting on a busy simulator; the film shows the app a few seconds later. In the run before it shows the school. How fast the app starts is worth a look on a real phone.

Every picture was looked at, those of the last run by comparing each with the run before and looking at what differed.

Run on this lane's own machine, on the last tree: the core tests in two time zones (889 + 1, none failed), golden files against the site's code (rules version 30), fixtures, `check-ios`, the map check, a parse of all view files, 66 dry runs of the store script. On the merge: the site's type checks, its tests (5229 passed, 13 skipped by their own rules) and the copy lint.

Not run here: the full pipeline tests and the site's browser tests; GitHub's CI ran them (above). Swift for the views can only be parsed on this machine, so the Macs are what builds them.

The proof files (`proof/`, `widgets-proof.yml`) are out again. The last commit that has them is `75ea234`.

## Memory and size

| What | Measured |
|---|---|
| The app, unsigned, on disk | 20 MB |
| The live card in Messages | 62 to 64 MB, peak 74 MB (simulator) |
| The card in an app of its own | 25 MB with one card, 25 MB with ten |
| The same reading the whole country's predictions file | 63 MB. In Messages this would be about 110 MB: **an estimate, not measured** |
| The Lock Screen widgets | peak 21 MB; iOS stops one at about 30 |

## Going live

- The whole branch merges cleanly with side/landing4, and has to go live with it or after it. landing4 itself stands on side/land3.
- `ios/` alone fails `check-ios`: it needs the pages in `web/src/app/legal.ts`, `web/src/copy-app-privacy.ts`, `web/src/copy-support.ts`, two golden files under `pipeline/tests/`, and `.github/workflows/ios-store.yml`. This was simulated on landing4's head.
- Outside `ios/` this branch changes 22 files of landing4: four iOS workflows (the fourth, `widgets-proof.yml`, is gone again), `docs/live.md`, `docs/predict.md`, two pipeline test files, and the site's legal and support pages with their tests. `check-copy.mjs` only has two files added to what it reads. No pipeline code is changed.
- If the site's switch for the day after a closing is ever turned back, the app's golden check goes red and the app needs a change with it.

## For the lead or the owner to decide

1. **The words marked pending** (the list below).
2. Who stands behind it: the site says "Confirmed by our team", the app's Settings say "Made by one person, not by a school or government." A line that fits both: "Not made by a school or government. It can be late or wrong, so check with your school."
3. The live card in the review build or not. This lane's advice: not until two real iPhones have shown it.
4. "Win 156 flakes" counts the flakes put in.
5. The season card does not count today, though the strip marks it.
6. Pick your school has no "Not now".
7. The streak counts picks at any school, and a free pick can be made offline on an old file.
8. On a Saturday the app says "No closing or delay on file", the widget "No school".
9. Low Data Mode and Low Power Mode are not honored. An open app reads at worst about 9 MB an hour.

Small things left as they are: the places and index files load again at each cold start; the map's arrow does nothing you can see when the map is already home; at the largest text size Pick's results start under "Use my location"; on iOS 27 the Search title is small; the "Live" time under a chance is the closings file's.

## Only real phones or Apple can show

- Whether the live card gets its message on real iPhones, on both sides, and how it looks on a phone that never had the app.
- How long a cold start takes.
- iOS stopping the card or a widget for memory.
- A real slow or dead network, and the app killed and opened again offline.
- The iPhone Duo's inner screen: no simulator here opens it. Its layout is drawn small on another iPhone.
- Signing, the upload, TestFlight and review. The store runs stop where the signing identity is needed, as they should.

Known limits: three schools whose calendar is kept by hand run out on January 27 and 28, 2027; after an outage a chance can take 5 minutes to come back; deleting the app starts Call it anew.

## Every word a visitor sees that is new since side/app-next

"/" separates words of one place. The state of each is in `ios/tools/app-words.txt`.

### Waiting for the lead's yes

- "Your pick at another school is waiting for your answer."
- "No closings on the map now."
- "The closings we find decide it."
- "Got back 100"
- "Until picks close you can sell them. When your side's chance goes up, so does the price. When it goes down, the price drops too."
- "A closing was up for Tuesday, so flakes are locked."
- "Nothing posted today", an old line in a new place.

### Waiting for the owner's yes

- Follows your device
- Loading and offline: "It tries again by itself." / "You're offline. This page comes back by itself." / "Try again" / "Still loading. This is taking longer than usual."
- With no school picked: "See if your school is closed, and the chance of no school." / "See schools closing across the country, live." / "Guess if your school will close, and see if you're right."
- Search: "Search" / "Recently searched" / "Clear" / "Schools near you"
- Live card: "Text a live update" / "That day is over." / "Update Snowlight to see this." / "Tap to see this." / "Latest at snowlightmap.com" / "Open a school in Snowlight, then tap "Text a live update"."
- Widgets: "today" / "tomorrow" / "Nothing posted" / "No school" / "Most schools off" / "Next chance" / "No update" / "No data" / "Tap to open" / "Pick a school" / "in Snowlight" / "Pick" / "Snow day" / "The chance of no school, and the closing once it is posted." VoiceOver: "percent" / "Less than" / "More than"
- The whole pages `?support` and `?app-privacy` (`web/src/copy-support.ts`, `web/src/copy-app-privacy.ts`)

### Already approved, new in the app

Call it: "Your pick is free." / "Then you can put flakes on it." / "Put flakes on Closed?" / "Put 100 on Closed" / "A wrong pick loses them." / "You can sell until 9:00 PM." / "The chance went from 41% to 64%." / "The chance of no school went from 41% to 64%." / "Sell for 123" / "Sell to switch" / "Sold for 123 flakes." / "Your pick still counts." / "Flakes are paused until the next update comes in." / "You already put flakes on another school for Tuesday." / "You've used your 12 evenings with flakes this school year. Picks stay free." / "If we find none, we'll ask you." / "Right" / "Wrong" / "Doesn't count" / "Tuesday doesn't count." / "Your 100 flakes are back." / "No closing was up for Monday when we checked." / "Was your school closed or remote?" / "Yes" / "No" / "You said your school was closed or remote, so Closed wins."

How it works: "The evening before a school day, call Closed or Open. It's free." / "When the chance of no school is 20% to 80%, you can put flakes on your pick: 50 to 500, up to a quarter of what you have. That's once an evening, on up to 12 evenings a school year." / "A right pick wins them back and more. A wrong one loses them." / "Closed wins if we find your school closed or remote that day. If not, Open wins, even with a late start or an early dismissal. But if we find nothing and there are flakes on your pick, we ask you." / "Flakes are points for this game only. You can't buy them, and they have no cash value. If you run low, you're back at 200."

To a friend: "Send to a friend" / "I called Closed for Tuesday" / "Snowlight says 64%." / "What do you call?" / "and got it right." / "It was open." / "There was no school."

Numbers and days in these lines are examples; the app puts in its own.

### The site's words, now also in the app (from side/landing4)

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

All of them, letter for letter: `web/src/copy-chance.ts` and the golden family `chance-details`.
