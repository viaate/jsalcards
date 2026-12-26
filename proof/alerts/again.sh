#!/bin/bash
# The one UI test that found "Not now" on Pick but could not tap it (iOS app run on d5eeb16), again and again: on a calm Mac, and on one
# kept busy. The copy here says, where the button cannot be tapped at the first look, for how long that is so and what the screen shows.
# Told, not judged: the ui job judges the test.
set -uo pipefail
mkdir -p out
export TEST_RUNNER_OUT="$PWD/out"
bash ios/tools/get-xcodegen.sh || exit 1
python3 - <<'PY'
p = "ios/UITests/MapTapTests.swift"
s = open(p).read()
a = '        XCTAssertTrue(leave.isHittable, "Not now can be tapped")\n'
assert s.count(a) == 1
s = s.replace(a, '''        let began = Date()
        var looks = 0
        while !leave.isHittable, Date().timeIntervalSince(began) < 20 {
            if looks == 0 {
                let name = "covered-\\(Int(began.timeIntervalSince1970)).png"
                try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: (ProcessInfo.processInfo.environment["OUT"] ?? "/tmp") + "/" + name))
                print("PROOF covered: \\(name) button \\(leave.frame) window \\(app.windows.firstMatch.frame) state \\(app.state.rawValue)")
                print("PROOF tree " + app.debugDescription.replacingOccurrences(of: "\\n", with: " / ").prefix(6000))
            }
            looks += 1
            usleep(50_000)
        }
        print("PROOF first look \\(looks == 0 ? "tappable" : "not tappable"), tappable after \\(looks) looks, \\(Date().timeIntervalSince(began)) s: \\(leave.isHittable)")
''' + a)
open(p, "w").write(s)
PY
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate) || exit 1
UDID=$(xcrun simctl create again "iPhone 17 Pro" "$(xcrun simctl list runtimes -j | jq -r '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS 26")))]|sort_by(.version)|last|.identifier')")
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
DD="$RUNNER_TEMP/dd"
xcodebuild build-for-testing -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Debug -destination "id=$UDID" -derivedDataPath "$DD" \
  CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO > out/build-again.log 2>&1 || { grep error: out/build-again.log | sort -u | head -40; exit 1; }
again() {
  xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "id=$UDID" -derivedDataPath "$DD" \
    -only-testing:SnowlightUITests/MapTapTests/testAStartOfflineAfterNotNow -test-iterations "$2" > "out/$1.log" 2>&1
  echo "== $1: $(grep -a -c "NotNow\]' passed" "out/$1.log") passed, $(grep -a -c "NotNow\]' failed" "out/$1.log") failed"
  grep -a -E "PROOF|error:|NotNow\]' (passed|failed)" "out/$1.log" | cut -c1-6500
}
again calm 10
for _ in $(seq 1 8); do yes > /dev/null & done
again busy 20
kill $(jobs -p) 2> /dev/null
exit 0
