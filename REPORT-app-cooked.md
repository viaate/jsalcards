# app-cooked: "How cooked are you" and "what the district did before" in the iPhone app

**Do not land this before Jan 5, and never before the website's own switches are on.** The app follows the site's files; the site has to stand first.

**Your steps**

1. Check that side/app-final is still at `5dfad207` or merge what is newer (this branch holds that head).
2. After Jan 5 and after the site has gone live with side/hist-s2 (`d401827d`): merge `side/app-cooked`.
3. Nothing to switch in the app. The block comes when `predictions/latest.json` has the `habits` stamp; the row in "Why" when the standing file has a `history` row.
4. The merge changes two sentences on the app's privacy page, which the website serves. They are true of the app that has this block, so put the site live with them when that app goes out.

## Where it is

| | |
|---|---|
| Branch | `side/app-cooked`, head `6a36d13a6c2f46a4130a706413cb18d8d36d0baf` |
| Holds | side/app-final `5dfad207`, side/hist-s2 `d401827d` |
| CI on that head | green, run 52144014019 |
| iOS core on `3614c194` | green, run 52134356697 |
| iOS app on `3614c194` | green, run 52134356651, all five Mac jobs: app, map, ui, app on Xcode 27, duo |
| Why another commit | the head only takes my own Mac photo job out again (four files); `ios/` is the same tree, byte for byte, so no Mac job starts for it |
| Full pushes used | 3 of 3 |

## What the app does now

- **The block** on My School and on a school's page, right under the day's answer and its weather, above the reasons: a phrase, two counts, the snow hill with five marks, "Show a friend". The same 25 phrases, counts and refusals as the site's.
- **Show a friend** turns into "Story" and "Group chat", then iOS's share sheet with the picture and the message. 1080x1920 and 1080x1350. Drawn off the main thread.
- **Why** has the row "What {district} did before", and the other rows of the site's new why where the district's own past moved the start.
- Not on the map's small card, and in no widget, alert, storm card, live text or Call it.

Words, by screen: `WORDS.md`.

## With the data off, and on

**Off** (no `habits` stamp, no `history` row): no block, no request, no row. I compared the Mac tour's pictures with side/app-final's own run (52116744012), pixel by pixel. 357 iPhone and iPad pictures were taken in both runs. What differs:

- 1 to 5 of 255 in color in the glass of the tab bar and in the dither of the dark ground. side/app-final's own two runs differ in the glass in the same way; the dither shows only against my runs, in other pictures each time.
- Up to 8 of 255 in the open Duo's map; side/app-final's two runs differ there by as much.
- `dark-search-open-found`: the country stands 19 higher. The tour's log names it: laid out before the bar at the foot had its height, "the tour's own turn, not the app's".
- In my first run one picture had a banner of the simulator's own over it; in the second it was gone.
- The two `now-why-rows` pictures: the sentence below.
- Five Call it pictures were not taken on Xcode 27 in my run: that job's time was used up. The Xcode 26 job took them, and they match.

One difference is meant and does not depend on the data: in an opened alert row of "Why" the sentence "That number counts how often these alerts come here, too." is gone. The site took it out; the app takes its words from the same goldens.

**On:** the block and the row, on every school with a row.

## Proven

- The whole core suite on Linux: 1,143 XCTest tests and one more, no failure, with the clock in America/Chicago and in Pacific/Kiritimati.
- The goldens hold the app's words, refusals and rows to the site's, string for string.
- UI tests on the Mac: the button, its two choices and the share sheet; a school without a row says nothing.
- A new count of the same school replaces the old one: held by a core test, not by a UI test.
- Seen by eye next to the site's own block and pictures on made-up rows: My School and a school's page, light and dark, places 1 to 5, a closed day, the smallest phone and a usual one, at the largest standard text size and at the largest of all, iPad, the open Duo, Story, Group chat, "Why" shut and open. Nothing cut, nothing said twice. The phrase is the first thing read after the number.
- Time to draw, on GitHub's simulator, two runs: Story 0.11 s and 0.35 s, Group chat 0.09 s and 0.06 s.
- My photo job failed once in the last full run: the simulator's screenshot service timed out on one picture. The rest of that job went through, and the same pictures had come out in the run before.
- The web side: site tests, lint, copy lint, format and type checks on this machine; everything else in CI.

## Not proven

- On no real phone. The time to draw is from a simulator. Half a second on the oldest phone is not shown: the slower of the two runs took 0.35 s for a Story.
- VoiceOver was read by the UI test (one element for the block, then the button), not listened to.
- The share sheet was opened; no picture was sent anywhere.
- With the live files: they do not hold the stamp yet. The app was run on made-up files of the site's own shape.

## What I decided

- **"7 of 14" stays whole on its line.** On a usual phone it broke as "7 of / 14". The site's block may break the same way; I did not change the site.
- **A late row.** A row that is in within a second of the day stands in its place. A later one stands under the page's cards, so nothing jumps under a finger.
- **What is kept on the phone.** Only the file with the school's own group of districts. The standing file (about 0.9 MB) is read on a storm day alone and never kept.
- **Proof pictures of my own** came from a small Mac job on this branch alone. It is gone from the head; commit `3614c194` has it.
- **The snowflake stands still.** The site's rise when the page opens is left out.
- **The why's rows.** The site's full set stands only where the district's own past moved the start; everywhere else the app's rows are as they were. A private school has no such row.
- **Another state's alert day** while the standing file has not come in says the same line as the site.
- The app has no page for a district, so the site's district page has no twin here.
- The block stands before "Text a live update".

## New for you

- The app's privacy page said "If you share a school, the text goes only where you send it." With a picture that is no longer the whole of it. Now: "If you share a school, the text and the picture go only where you send them."
- New there: "How easily a school closes comes in a file for a small group of districts."
- The website's privacy page needed nothing. The repo holds no App Store description that needed a change. I did not read the store's own page.
- A test hole closed on the way: three core tests took the new made-up file for a school's; they now skip it by name and one reads it for itself.

Pictures: a private page named `app-cooked`, ten screens, made-up schools only.

## The way back

- **At once, without a build:** take the `habits` stamp out of `latest.json`: the block is gone at the app's next read. Take the `history` rows out of the standing file: the row in "Why" is gone.
- **In the code:** revert the merge of this branch. Nothing on the phone has to be cleaned up; the kept file is read by nothing else.
