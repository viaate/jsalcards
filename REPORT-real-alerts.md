# Report: alerts, the storm card and the shared pieces (lane real-alerts)

**First short report, Dec 26, 2026. The shared piece is built and can be read; one UI test on it is red and its cause is not found yet.**

- Pushed head of `side/real-shared`: `d5eeb161efb50fdf7de12b1faaaf4d40c9303d1c`, from `side/app-join` at `6ba8867`. It holds what contract C9 lists. A lane that starts now should start from this commit.
- iOS app run 51991485968 on it: app, map, app (xcode-27) and duo passed. **ui failed**: one test, `MapTapTests.testAStartOfflineAfterNotNow`. "Not now" on Pick was there, but could not be tapped at the one moment the test looked. This is not the test the app-join lane works on.
- The ui job passed on `6ba8867`. My change touches neither Pick nor that test, but it does change the root view, so I do not rule it out. That Mac was slow: the test took 42 s before it failed in its first start of the app, and 33 s whole with two starts on `6ba8867`. That the test looked too early is a guess, not proven.
- What decides it: the same test runs now on `side/real-alerts`, and a job is ready there that repeats it 30 times and keeps a picture and the screen's tree each time the button cannot be tapped.
- iOS core passed on `d5eeb16`. It had failed on `2d1f9da`: `tools/server-check.sh` looked for a file the newer Swift puts elsewhere, which `d5eeb16` repairs.

**Piece two** (`side/real-alerts`, not ready to take): the switch, the settings, the alert's own part and the storm card are written, and `edc6b04` builds with Xcode 26.6 and 27. No picture of it has been looked at yet.

## Added on December 26, 22:30 UTC: a question for the lead, and what is known since

**Question: may I change `ios/SnowlightKit/Sources/SnowlightKit/Age/AgeSheet.swift`, which is shared?** On the simulator "Turn on alerts" does nothing after the tap: neither iOS's own question about age nor the app's comes, for at least 60 seconds. My reading, not proven yet: iOS never answers the app's request (Declared Age Range), and the shared code waits for it without an end. Friends would stand still at the same place. Whether a real iPhone does this too is not known. I have not changed the file on either branch. The change I propose is `proof/alerts/age.patch` on side/real-alerts: after six seconds with no answer and nothing of iOS's on the screen, the app asks itself. The proof run on 16cfc31 applies it on the Mac alone. If you agree, `tools/check-ios.mjs` needs its held text for that file changed too, and a place where the new file may read `UIApplication`; I can do both.

**The test `testAStartOfflineAfterNotNow`:** the ui job passed on edc6b04 and on 8decb9c. In 30 more starts on 8decb9c it failed once, the first start on a new simulator, with another line: "Not now closes Pick". Pick had closed, but one look at the screen took 19 seconds of the test's 20. So the first start on a new simulator seems to stand still for a while; whether that is the app or the test's tool is not known. The job "alerts, again" on 8decb9c is green although that start failed: its script ended with exit 0. That is repaired in 16cfc31, which makes six such first starts and writes down what the app's main thread does.

**side/real-alerts** is at 16cfc31, its checks are running. It is not ready to merge: turning on, an alert with a school's own picture and the offer on My School are not proven yet. The job "alerts, run" failed on edc6b04 and 8decb9c.

## Added on December 27, 00:20 UTC: the age commit

**The age question is changed as you allowed: commit `94be2df` on side/real-alerts.** It stands alone and holds the whole change: `State/AgeTalk.swift` and its tests in the core, `Age/AgeWait.swift`, `Age/AgeSheet.swift`, the stand-ins for pictures (`Tour/TourAge.swift`), the held texts in `tools/check-ios.mjs`, and the README row. It also touches `Alerts/AlertsDesk.swift`, which only side/real-alerts has: at the join, leave that part here.

- With no answer in six seconds and nothing of iOS's on the screen, the app asks itself. Time under iOS's own question does not count.
- iOS's late "too young" wins: the question closes, and what was turned on goes off again. A late "old enough" changes nothing.
- Tests with a stand-in tool: never answers; answers after 10 seconds (both ways); answers while iOS's question is up; is closed without an answer. All core tests pass on Linux with Swift 6.3.3, in both time zones. **The screen part is not built on a Mac yet**: GitHub's Macs have been busy since 22:16 UTC.

## Added on December 27, 01:45 UTC: a correction, and one more age commit

**My reading above was wrong in part: the question did not come because of a fault in the app. Repaired in `8b4da45`; please take it to the friends branch together with `94be2df`.** The app's own question knew only the time zones on the site's list. A phone set to "GMT" (as GitHub's simulators are), "US/Eastern" or "Asia/Kolkata" got no question, and the tap did nothing. A US phone set by iOS to its usual zone name was not hit. Now such a phone goes by UTC's date.

- How it was found: on 16cfc31 the six-second change was in, and still no question came; it did not come in the picture launches either, where iOS is not asked at all. The core confirms it: no question for "GMT", one for "America/New_York". A test holds it now.
- What iOS does on the simulator: it starts its own age screen and ends it again after three seconds, with nothing seen. `94be2df` is still right for a phone where iOS gives no answer.

**`testAStartOfflineAfterNotNow`:** six first starts, each on a new simulator, all passed on 16cfc31. One look at the screen again took 11.5 seconds. The app's main thread, sampled in two of those starts while the test looked, was in XCTest's own search and in writing its log lines, not in Snowlight's work. So the slowness is the test tool's on a new simulator. The one failed start itself was not sampled, so for that one it is a conclusion and not a proof. The 20 seconds stay as they are; CI's own ui job starts the app before its tests, so its tests never meet a first start.

**Now running:** all checks and the four proof jobs on `824ac7a`, the first Mac build of the new screens.

## Added on December 27, 07:20 UTC: what be326a0 has shown so far

side/real-join already holds `be326a0`. That commit is green on ui, app, duo and core. Not green, or still open:

- **`map` failed on one picture, `dark-myschool-map`: the lower part of the dark map had no streets.** The light one is whole. `ios/tools/tour.sh` tells of this fault itself: a slow simulator can show a map half drawn, and a map that stays half drawn is the same twice, so `settle` keeps it. This branch changes neither the map nor `tour.sh`, so I left both alone. What may help: take the picture again from a new start of the app when that one point is wrong. That it is only the slow simulator is my reading, not proven.
- **The proof job "card" failed on one step**, the change from the chance to "Closed today" in the made-up morning. The app sent the change, and the same step passed on `824ac7a`. The proof ended the card only eight seconds later; `62823f8` leaves it up for half a minute (a debug launch and the proof only). It has not run on a Mac yet.
- "states", "small" and the Xcode 27 build are still running.

**Turning on is proven on the simulator**, from Settings and from My School: old enough, too young, and "no" to iOS's question. The phone's address in it is made up, as GitHub's simulators get none from Apple.

**The picture beside an alert:** held open, the alert shows the school's own picture large. The small one beside the closed alert is missing on the simulator: iOS's log says its own thumbnail maker failed, for test pictures handed over without my code too. A real iPhone must show it.

**Do not ship the proof:** `.github/workflows/alerts-proof.yml`, `proof/alerts/` and its part of `proof/README.md` go out in my last commit. If you do not merge that one, please take them out yourself.
