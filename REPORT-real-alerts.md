# Final report: alerts and the storm card (lane real-alerts)

**December 27, 2026. Done as far as a simulator can show it. Take `side/real-alerts` at `ae35953`.** Earlier reports are in this file's history.

side/real-join holds my work up to `be326a0`. After that come:

- `62823f8`: the made-up morning of the storm card ends half a minute later (debug launches and the proof only).
- `67a70d3`: two faults on screen repaired, see below. **Please take this one.** It changes `Age/AgeSheet.swift` and `Alerts/AlertsOffer.swift`.
- `ae35953`: the proof is out: `proof/alerts/`, `.github/workflows/alerts-proof.yml` and its part of `proof/README.md`. **Please take this one too**, or remove them yourself. To get the proof back, take those files from `67a70d3`.

`side/real-shared` did not move (`d5eeb16`, all of it is in). side/app-join was not merged, as you asked.

## The checks

On `67a70d3` these are green: CI, iOS core, ui, map, app (Xcode 26.6), duo and all four proof jobs. **app (xcode-27) was still running when I wrote this**; it was green on `be326a0`. `ae35953` only takes the proof away and changes nothing under `ios/`, so no checks ran on it. All six pushes with checks are used.

## What is true now, and how it was shown

| What | How |
|---|---|
| Turning on works from Settings and from My School. Old enough: alerts are on, and the server has the address, the school and the choices. Too young, or "no" to iOS: they stay off and nothing is sent | A new simulator against a server on the same Mac. The phone's address was made up, as simulators on GitHub get none from Apple |
| Turning off tells the server to delete the phone | The same run |
| An alert shows as the server writes it, and a tap opens the school | Sent with Apple's tool for simulators |
| An alert with the school's own picture shows it large when held open | A notice of the phone's own, made by the same code as the part iOS hands an alert to |
| The storm card starts, changes from the chance to "Closed today" and goes. It has the snow hill | Started, changed and ended by the app, not by push |
| Every state of the card: Lock Screen, island, light, dark, largest text | Pictures |
| The question of age with a stand-in for iOS: never answers; answers after 10 seconds; answers while iOS's question is up; is closed | Core tests for all four; on the simulator never, closed, and late with "too young" and "old enough" |

**The age commits, which friends need too:** `94be2df`, `8b4da45`, and now `67a70d3`. `3333687` changes the look of "Next".

## Repaired since the last report

- On a small iPhone "Not now" under the question of age was cut by the edge. The sheet now is as high as its content. The proof measured it.
- At the largest text "Turn on alerts" on My School broke inside the word. The two buttons now stand under each other there.

## Two runs that failed on be326a0

- **map:** the dark picture behind My School had half its streets. It passed on `67a70d3` with nothing changed for it. `tour.sh` describes this fault: a slow simulator shows a map half drawn, and `settle` keeps it where it is the same twice. That this was the cause is my reading. It can come again; taking the picture from a new start of the app when that point is wrong may help. The file is not mine.
- **card:** the change to "Closed today" was not seen. The proof ended the card eight seconds after the change. With half a minute it passed. I did not prove that the time was the cause.

## The test `testAStartOfflineAfterNotNow`

One look at the screen by the test's tool took 11 to 19 seconds of the test's 20 in the first start on a new simulator. Two such starts were sampled: the app's main thread was in the tool's own search, not in Snowlight's work. The one start that failed was not sampled, so for that one it is a conclusion. The limit is unchanged. The ui job starts the app once before its tests, and passed on every run since.

## What a real iPhone must still show

1. Apple gives the phone an address, and an alert from the real server arrives.
2. iOS runs our part for alerts (the notification extension) and the school's own picture is beside the alert. The simulator does not run it. The small picture beside the closed alert was missing there: iOS's log says its own thumbnail maker failed, for test pictures handed over without my code too.
3. The storm card by push: start, change, end. Apple's tool for simulators starts none and refuses the other two.
4. The card turning old when no news comes. The simulator did not do it in 75 seconds; the words for it have core tests.
5. iOS's own question about age. On the simulator it ended by itself with nothing seen.

For the App ID at Apple: Push Notifications with Broadcast Capability, Time Sensitive Notifications, App Groups, Declared Age Range. I changed no setting.

## Every new word on screen

- **The switch:** Alerts · Turn on alerts · We keep your schools, not your name. · Turn off alerts
- **Behind its "?":** We keep an address for your iPhone and your schools on our server to send these. No name, no account.
- **When it is not on:** Alerts can't be turned on right now. Try again later. · Alerts are for people 13 and older. · Off in iPhone Settings. (with Open Settings)
- **The choices:** Closings and delays · Chance alerts · When it reaches · Evening check · Send at · Quiet hours · From · To · Storm mornings · On your Lock Screen from 5 AM
- **Behind their "?":** No chance alerts in your quiet hours. Closings still come. · Storm mornings are for your home school, when its chance is 30% or more.
- **No line to the server:** Not saved yet. We'll try again. · Still turning off. We'll try again. · behind the "?": Alerts are off. Our server still has your iPhone's address. Snowlight tries again when you open it.
- **An alert on a Lock Screen that hides words:** School alert
- **The storm card:** Storm morning · Nearby districts are posting closings. · Evening · Midnight · Now · School's call
- **The question of age:** its line is now only "This stays on your iPhone." The rest, "We don't keep the date or send it anywhere", should stand in the privacy page.
- **VoiceOver only:** More about alerts · Alert when the chance reaches · Quiet hours start · Quiet hours end

All of them are listed as "pending" in `ios/tools/app-words.txt`.

## Open, and what I decided

- No pictures of alerts stay in the picture tour: the app and map jobs are close to their time limits.
- "Alerts can't be turned on right now. Try again later." is two sentences. It is the contract's text, so I left it.
- The storm card does not show the school's own picture. The contract's page brief names it, mine does not.
- On the small iPhone at the largest text the "?" needs a small scroll for its last word.
- In the last two runs the simulator drew the two storm cards for the largest text at normal size. The run on `824ac7a` drew them large, and the card's code is the same since. Likely the new text size had not reached it yet; not proven. The sheet shows those from `824ac7a`.
- Other parts of the app read the phone's time zone by name and may also not know names such as "GMT". I repaired only the question of age.
- The house sign beside the home school in Settings is in my pictures. side/real-join says it is gone there.

**The pictures:** one sheet at double size, 59 pictures, in the private artifact "app-alerts". Made-up schools only.
