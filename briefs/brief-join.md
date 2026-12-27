# Lane "join": every part of the new iPhone app in one branch

Never stop to ask. Decide, and write the decision in your report.

## What it is for

The page www.getsnowlight.com shows an app with alerts, a storm card, weather, friends and the pictures' own look. Each part was built on a branch of its own. You make them one app that works, reads calm, and can go to TestFlight. Nothing is turned on by you: every new part stays off by the switches it came with.

## What to join, in this order

Branch `side/real-join`, from `side/app-two` f731f1792c4ed5e33454e28a0f52472d9766f6e8 (the newest app: Call it with few words, and the map behind My School that a finger moves).

1. `eadff9c01bcd9ab8347513215164b04151d1022b` (side/leftovers: the website and data version that goes live on Jan 2).
2. `side/real-back` a71487463b (server, sender, weather files) and `side/real-words` e82d43f316 (site words, /join page).
3. `side/real-page` 9b9594872a, then `side/real-weather-app` 152ecec879.
4. `side/real-friends`, its newest head.
5. `side/real-alerts`, its newest head. Its lane is still repairing one thing (a server test with an old picture gets a 409). Join it as it is, and merge its last commits again before your last full push.

Each lane's report is REPORT-*.md on `side/<lane>-report` (page, weather-app, back, words, alerts; friends' may come while you work). Read each before you merge its branch: they list what no Mac has checked yet.

## Rulings

- **Call it:** the few-word page of side/app-two wins over every older Call it screen. A state shows one question or one result, the numbers, and at most one short line; everything else stands behind the "?". Friends' rows go under the two tiles, with a name, a pick and a streak each and no sentence. Its design is `callit/DESIGN.md` on side/callit-brief.
- **Few words everywhere.** The same rule holds for every new screen: alerts, age question, friends, weather, the own picture, Settings rows. At most one short line under a title; no paragraph that a person must read to go on. What the law or Apple needs stays reachable in one tap, whole and true. Shorten where a lane was wordy, and keep VoiceOver's words complete.
- **No badge.** Nothing stands beside a school's name anywhere but a picture that the person added in Settings. Settings loses its small house beside the home school too.
- **Map:** the name over the home school and the map moved by a finger must work together: the name goes with its school, keeps clear of the round buttons, and never covers the marker.
- **Why page:** where it already says how cold the morning will feel, the bus-hour temperature is not shown as well.
- "No school" in two lines beside the degrees at the largest text is fine.
- Offline with nothing to show: "You're offline" stands alone.
- "Confirmed by our team" and "made by one person" contradict each other: say "Checked by Snowlight" for the first, on the site and in the app.
- Age: commits 94be2dfe and 8b4da45 of side/real-alerts serve friends too. One age question for the whole app, asked once.
- `ios/App/PrivacyInfo.xcprivacy`, `ios/README.md`, the ?privacy and ?app-privacy pages and the App Store answers must describe exactly what the joined app sends and keeps, saved trips in Flights too. Read the code, not the lanes' prose.

## Prove it

- The core tests in both time zones, `check-ios`, `sync-fixtures`, `export-style`, `gen-golden --check`, `map-check`, `server-check`, `store-dry`; the site's, the api's and the pipeline's own checks.
- Then at most three full pushes (without [skip ci]) for GitHub's CI and the Mac jobs. The Macs are very busy, a run can wait for hours: do all you can on Linux first, and repair everything one run shows before the next push.
- After a green run look at every new picture, light and dark. Look at the layers sign, the state lines on the dark map, and the Duo's Settings colors: no Mac has checked those.
- Read every screen once more as a 12-year-old who has 5 seconds.

## Deliver

- `side/real-join`, green.
- An artifact named `app-all`, private: one tall picture with the 14 most telling screens of the joined app at phone size (Closed, Delayed, Open, a chance, Why, the moved map, Call it before, with friends, and after, the alert on the Lock Screen, the storm card, Settings with the picture row, the age question, the wide Lock Screen widget), made-up schools only, one short label each and nothing else.
- `WORDS.md` inside your report: every new or changed public word of the app, the site's privacy and support pages and the store texts, by screen, each once, exactly as it is shown. The owner reads this list once, so it must be complete and final.
- `REPORT-real-join.md` and `WORDS.md` on `side/real-join-report` (one orphan commit, [skip ci]): the shas, the runs, what is proven, what is not, what is off and how each part is turned on in which order, and the way back.
