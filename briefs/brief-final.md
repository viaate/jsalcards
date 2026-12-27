# Lane "final": the last join of the iPhone app before TestFlight

Never stop to ask. Decide, and write the decision in your report. Read `briefs/brief-join.md` on this branch first: all its rulings still hold (few words, no badge, one age question, everything new stays off). You build on that lane's result; its report is REPORT-real-join.md and WORDS.md on `side/real-join-report`.

## Base and what joins

Branch `side/app-final`, from `side/real-join` aaabad8a8e50a15c6a53a1898997b1841fbfdd1a. Then merge, in this order:

1. `side/app-tile` 80ac3e2ad5334aa859811cbb69f7ff6922cac410: the calmer Call it tiles. They were chosen, so their sizes win over every older number (ios/README.md and ios/tools/pixels.swift collide). The friends pictures measure the tiles too: they move up by about 20 pt.
2. `side/near-land`, its newest head (the website that goes live on Jan 2, with the state pages). Collisions in web/scripts/check-copy.mjs, web/src/copy.test.ts, web/tools/html-copy.ts: keep both sides' meaning. Never loosen the copy lint.

Do not touch what the website does. If the joined branch and side/near-land differ in anything a visitor of the site sees while every switch is off, that is a bug in your join; name each difference that has to stay (legal pages, /join) in your report.

## Repairs

1. **What a win is worth.** "Put 100, win 156" counts the 100 put in, so a person thinks they are up 156 when they are up 56. New words: the button "Put 100, get 156"; while the pick is on "Get 156"; the result "+56" beside "−100" and "100 back", so that all three count from before the pick; the line behind the tap and VoiceOver say both, as in "You got 156 back, 56 more than you put in." The same in the pick list, the share words, the live text if it says a number, the store texts, `ios/tools/app-words.txt` and every test. The rules of the game and what is stored do not change.
2. **A double tap** on "Put 100…" lands on "Sell for 100". A sale within one second of the put does nothing, or the sale button stands where the finger is not. Prove it with a UI test. Correct the README line about it (about 2360).
3. On a 320 pt phone above the standard text size the two tiles are not equally high: they are.
4. One tour picture of Call it with the real map behind it (`-tour.lights town`).
5. **Golden files.** `node ios/tools/gen-golden.mjs --check` differs in seven families since the Jan 2 website. Write the files again from the joined tree, then port the words to the app until every core test passes: copy chanceCopy.waitLine, details, school view, chance details, late alert, school states and next chance, rules version, meta title and description. Never edit a golden file by hand.
6. **Settings.** In the picture `light-settings-picture` a hole of about a third of the screen stands between Appearance and the last lines. Find out why; close it.
7. **The clock.** On a scrolled Settings page the rows run through the clock and the battery (`settings-on-light`). Rows fade out under them as in Apple's own apps, on every page that scrolls.
8. **The Why page has too many words.** Under each reason: its title, its number, and at most one short line. The rest of that reason opens with a tap on the row, and VoiceOver can reach it. The words themselves stay those of the website; only what stands open changes. "We use 7 AM for every school. Your bus can come earlier or later." goes behind the row "Bus hour".
9. "Your own picture" and the picture row: with a picture, the school's sheet and its tag may show it; an alert, the storm card, Call it, friends and sharing do not. Check that nothing else shows one.
10. The invite: when a new link ends the old one, say so in one short line before it happens.

## Look once more

Open every picture of the run, light and dark, as a 12-year-old with 5 seconds. Cut words that nobody needs. Look at: the layers sign, the state lines on the dark map, the Duo's Settings colors, alerts screens in the joined app (they have no pictures yet from a joined build: age question, offer, switches, the alert, the storm card in its four states). A picture for the store never shows a second, foreign notification.

## Prove it

- On Linux first: the core tests in both time zones, check-ios, sync-fixtures, export-style, gen-golden --check, map-check, server-check, store-dry; the site's, the api's and the pipeline's own checks. After a merge count the UI tests again (ios/tools/ui-test-count.txt, README).
- Then at most four full pushes without [skip ci]. The Macs have time limits of their own; a cancelled job is no failure of yours, but split it so that it fits. Repair everything one run shows before the next push. Your last commit must not carry [skip ci].

## Deliver

- `side/app-final`, green: CI, iOS core, all five Mac jobs.
- `side/app-final-report` (one orphan commit, [skip ci]): REPORT-app-final.md (shas, runs, what is proven, what is not, what is off, the order of the switches, the way back, what differs from side/near-land on the site) and WORDS.md: every public word of the app, of ?privacy, ?terms, ?app-privacy, ?support and /join, and of the store texts, by screen, exactly as shown. Start from the last lane's WORDS.md. It is read once, so it must be complete and final. On top of it one list, "New for you", of at most 20 lines: what a person reads for the first time and has to agree to.
- An artifact named `app-final`, private: the 16 most telling screens at phone size, made-up schools only, one short label each and nothing else.
