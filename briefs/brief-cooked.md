# Lane "cooked": how easily a school closes, and what its district did before, in the iPhone app

Never stop to ask. Decide, and write the decision in your report. The website has both already (branch `side/hist-s2`); the app gets the same, from the same files, in the same words. Read first: `briefs/brief-final.md` on this branch (few words, no badge beside a school's name, everything as a 12-year-old with 5 seconds), then in the repo docs/predict.md "Each district's own history" and "How easily a school closes", web/src/copy-habit.ts, web/src/data/habit.ts, web/src/ui/{HabitCard.svelte,habit-card.ts,habit-art.ts,habit-place.svelte.ts,WhyBuild.svelte}, web/src/app/{school,steps,chance}.ts, web/e2e/habit.spec.ts.

## Base

Branch `side/app-cooked`, from the newest head of `side/app-final` (096f705da or later). Merge `side/hist-s2` d401827d4ab324714e1d1fc43ab8972f418951eb: that is the website as it will be from Jan 3 on, with all its switches on. Keep both sides' meaning in every collision; the copy lint is never loosened. When `side/app-final` moves on, merge its last head before your last push. Your branch lands after Jan 5, never before the website's own switches: say so at the top of your report.

Everything follows the DATA, as on the site: no `habits` stamp in latest.json, no block and no request; no `history` row in the standing file, no row. With both missing the app's screens are, pixel for pixel, those of side/app-final: prove it with the pictures you have.

## 1. The block

Where: on a school's page and on My School, right under the day's answer (the number, or "Closed today") and its weather, above the reasons. A district's page if the app has one. Never on the map's small sheet if it would push the number out of sight; there it comes when the sheet is pulled up. Nowhere else: no widget, no alert, no storm card, no Call it, no live text.

What it is: the website's block, in the app's own drawing. The phrase large, the two counts in one or two short lines with the numbers bold, the snow hill with the five marks and the snowflake on this school's mark, "Closes less" and "Closes more", the button "Show a friend". Draw the hill with what the app has (SnowlightKit/Hill): it must look like the app's snow hill widget and live text, one family. Light and dark. Open the site from your tree with a made-up row (web/e2e/habit.spec.ts shows how) and lay both side by side.

Rules, all from the site and all held by tests:
- The 25 phrases, the two for a closed day, the sentences and the message are final. They stand in one Swift file and come from the site's file through the golden files; no phrase twice in the code, none new, none changed. The file part picks the ladder (part % 5).
- Nothing at all is said about a school we do not know: no block, no gap, no "not yet".
- The row is refused by the same checks as `habitOf` (adds up, borne out by its counts, charter schools, ids that start with 54 or 35 never). Golden rows, good and bad, made by the site's own code.
- Hidden on a day whose reason is flood, hurricane, severe storm, power or heat, under a flood or hurricane alert, on a past day, and while the page loads. It comes in with the page, never pushes what a finger is about to touch.
- "Had no school", never "closed", in every count.
- The file is one of 127 (`predictions/habits/<k>.json`); read it only when a page with a place opens, keep it on the phone, use the kept one offline, and try once more after a minute as the site does. Both addresses the app knows for data (the second one when the first is blocked).

## 2. Show a friend

The button opens the same choice as the site: "Story" and "Group chat", then the iPhone's own share sheet with the picture and the message; the link is the school's own. The picture is drawn on the phone at 1080 x 1920 and 1080 x 1350, by the numbers in web/src/ui/habit-card.ts: no word under 42 pixels, nothing in a story's top 250 and bottom 260 pixels, no date, the phrase as large as it goes, the two counts, "How cooked are you?" and snowlightmap.com. No own picture of the person on it, no own name. A person can cancel without a message. The picture must be ready in under half a second on the oldest phone the app runs on; make it off the main thread.

## 3. The reasons ("Why")

- What the district did before is a row of its own: title "What {district} did before", its points as the other rows, and behind the tap the site's sentence ("No school on 6 of 8 storm days. Nearby: about 3 of the same 8." or the one without counts). Under 1 point: no row. Where the block above already says the same counts, the short form, as on the site.
- The headline names it only when the site's does (from 3 points on).
- A base from a state's own record outside Missouri (`state_record`, Ohio and North Dakota first) gets the site's words for it. Today's app gives no reason on such a day: repair that, and prove it with a file of that kind.
- Missouri: the share the page says and the chance must agree once the district's part has a row of its own (the older app is off by up to about 6 points; the new one is exact).
- "How it guesses": the site's new paragraphs, short, behind the rows they belong to.
- Golden files are written new from your tree by `node ios/tools/gen-golden.mjs`, never by hand. The app says the same rules version as the site.

## 4. Look, and prove it

- Pictures of the tour: My School and a school's page, light and dark, with tier 1, 3 and 5; a closed day; the smallest phone at the largest standard text size; the iPad and the Duo open; the Story and the Group chat picture; Why with the new row, shut and open. Look at each one yourself. Is the phrase the first thing you read after the number? Is anything cut, crowded, or said twice?
- VoiceOver reads the block as one thing: the phrase, the counts, the place on the scale ("Closes a bit less than districts nearby."), then the button.
- One UI test for the button and its choice, one for a school without a row. Count the UI tests again (ios/tools/ui-test-count.txt, README).
- On Linux first: core tests in both time zones, check-ios, sync-fixtures, export-style, gen-golden --check, map-check, server-check, store-dry; the site's own unit tests, lint, format and copy lint. Then at most three full pushes without [skip ci]. `side/app-final` may still be on the Macs: do your work on Linux first and push the first full run only once its run has ended.
- ?app-privacy, ?privacy and the store texts: read what they say about files the app reads and about sharing; if a sentence is no longer true, change it and list it under "New for you".

## Deliver

- `side/app-cooked`, green: CI, iOS core, all five Mac jobs.
- `side/app-cooked-report` (one orphan commit, [skip ci]): REPORT-app-cooked.md (shas, runs, what is proven, what is not, what differs from side/app-final with the data off and on, way back) and WORDS.md with only the words that are new in the app, by screen, exactly as shown.
- An artifact named `app-cooked`, private: at most 10 screens at phone size, made-up schools only, one short label each and nothing else.
