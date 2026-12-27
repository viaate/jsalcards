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
