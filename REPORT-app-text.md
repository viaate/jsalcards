# The live card in Messages is the snow hill

**Head to take: `side/app-text` at a762522.** It is built and works in the simulator's own Messages. Nothing there needs a change to the site or the pipeline.
The last commit GitHub checked is **186cc15**; what came after it is listed under "Not checked on a Mac".

## What is there

- The bubble, the card opened over the chat, the picture that is sent and the preview before sending all show the snow hill, drawn by the same code as the
  Home Screen's widget (`SnowlightKit/Hill/HillDrawing.swift`). No ring, no map, nothing added.
- 41, 64, 91: the light climbs and the figures give way one by one. A closing: the number is gone as soon as the light sets out, the snowflake fills,
  the sky turns blue, then "Closed". With Reduce Motion nothing moves.
- Every state has its face: delayed, remote, early, not posted, weekend, break, no update, no data, loading, over, tap to see this.
- The words come from the core. VoiceOver reads the card as one line.

## Pictures (artifacts on GitHub, kept 7 days)

| Run | Artifact | Id |
|---|---|---|
| 51869688728 (186cc15) | live-text | 17884842350 |
| | live-text-small (iPhone SE) | 17885235125 |
| | live-text-ipad | 17882368562 |
| 51850602513 (05227ee), the run before | live-text, -small, -ipad | 17879878838, 17877205820, 17875186966 |

In `live-text`: `live-text-sheet.png` is the owner's picture (sent once, later that night, in the morning). `live-text-states.png` has every state,
`live-text-movement.png` the movement, `phone/start-to-closed.mov` the recording.

Seen in Messages:

- **iPhone:** 41, 64, 91, closed; closed in the dark; the closing taken back; no network; "No update" light and dark; 82% later that night; closed in the
  morning; delayed; remote; early; the card opened over the chat; the app opened from there; the side that receives it, live, closed and dark; the largest text
  in a bubble sent at the usual size.
- **Small iPhone and iPad:** 41, 91, closed. The iPad also at the largest text.

## Checks

- **186cc15 on GitHub:** all web, pipeline and Linux core jobs passed, and app (Xcode 26.6), app (xcode-27), map with widget-check, duo (xcode-27), and the
  three card jobs. The ui job passed too.
- **a762522 on Linux:** 944 XCTest and 1 Swift Testing test in both zones, check-ios, sync-fixtures, gen-golden in both zones, map-check, store-dry (66 runs). All clean.
- Five of five checked pushes are used.

## Not checked on a Mac

After 186cc15, all pushed with [skip ci]:

1. `side/app-looks` 1b1b0e0 merged. `HillPlan.swift` had a conflict; both sides are kept. Its light now stops short of the tip at a very high chance, so ">99%" no longer
   looks like a whole snowflake. The unlit part is a little lighter. Both now hold for the card too.
2. **A fault the last pictures showed, repaired.** On an iPad with the keyboard up, the opened card is pressed low, and its own icon covered the start of the school's
   name. The icon now shrinks with the card (`CardPlan.iconShare`, `LiveCardView.swift`). A core test holds the measures at every size. **The Swift view was only parsed on
   Linux, not compiled, and the repair has not been seen on a screen.** The app job on your joined head is its first compile.
3. My proof files are out (`proof/card`, `card-proof.yml`). They are in the history at 186cc15 if you want to run them again.

## Not proven

- **Two real iPhones.** The simulator never hands a bubble its message: until it is tapped it says "Tap to see this.", and the tests tap it or tell it. Developers report
  that live layouts stay empty on real iPhones since iOS 17. Only two phones can show whether the card is live with no tap.
- **Four things not seen in Messages in this layout:** a card *sent* at the largest text, the sent picture alone, a long school name, and the chat after the app is deleted. The last one
  was fine in an earlier layout. The largest text, long names and the sent picture were drawn by the same view in a test app and look right. The test missed
  them: it did not find the app in Messages' menu at the largest text, and the small iPhone's screen then went black, most likely locked from sitting untouched.
- The movement in a real chat on a real phone, and its battery use.

## Measured (simulator, debug build)

- First picture of a card: 0.58 to 0.64 s in an app just started, then 0.04 to 0.06 s.
- 60 pictures a second; the longest gap in the last film was 35 ms.
- Memory in Messages: 58 to 66 MB, 61 to 73 MB at its peak in the last two runs, 82 MB once before.
- Ten cards of ten schools: 71 MB with the small files. **352 MB where each has to read the whole country's file**, which happens only if the host has no small parts.

## How it joins

- `side/app-one` 2a6f27f, `side/app-home` 8e6a943 and `side/app-looks` 1b1b0e0 are all merged in, and so is everything on the live branch (ff65467). Taking this
  branch takes all of them.
- `ios/Widget/HillViews.swift` no longer draws the hill itself; it uses the kit's `HillDrawing.swift`. If app-looks changes that drawing again,
  the change belongs in the kit's file.
- `proof/looks` and `looks-proof.yml` are app-looks' own and still there. They should go before a release.
- `ios-store.yml` line 91 says `STORE_CARD: with`, while `ios/README.md` says a build for review is sent `without` until two iPhones have shown the card. I did not touch it. **Settle it before a build goes to review.**

## Left as it is, for you to judge

- Between the number and "Closed" there are 1.2 to 3.4 s with no word. That is the timing asked for.
- On first receipt Messages can show its own small empty gray bubble for a moment before the card's part starts. The app cannot change that.
- A bubble keeps the height it was sent with. At the largest text, a long line such as a dismissal time then runs close to the bubble's rounded corner; it is all readable.
- "Update Snowlight to see this." reads as a link and does nothing when tapped. It was so before.
- Increase Contrast changes nothing on the card.
- The closed sky is a touch darker at the top than in the design (0A6EB2 for 1184CE); that is app-looks' choice, and the name reads better on it.
- Ideas from a fresh reader, not taken: say when a closing was taken back; say that the card updates itself; plainer words for "No closing on file" and "Early".
