#!/bin/bash
# The UI test testAStartOfflineAfterNotNow, six times, each on a simulator just made: it failed once as "Not now can be tapped" (iOS app run on
# d5eeb16) and once as "Not now closes Pick", in the first start on a new simulator, where one look at the screen took 19 seconds. What the app's
# main thread does meanwhile is in out/cold*.txt. The job is red where one of the six fails.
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
RUNTIME=$(xcrun simctl list runtimes -j | jq -r '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS 26")))]|sort_by(.version)|last|.identifier')
DD="$RUNNER_TEMP/dd"
xcodebuild build-for-testing -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Debug -destination "generic/platform=iOS Simulator" -derivedDataPath "$DD" \
  CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO > out/build-again.log 2>&1 || { grep error: out/build-again.log | sort -u | head -40; exit 1; }
# Each start is the first on a simulator just made. Meanwhile it is written down every few seconds what the app's main thread does.
watch() {
  while true; do
    PID=$(pgrep -f 'Snowlight\.app/Snowlight( |$)' | head -1)
    [ -n "$PID" ] && sample "$PID" 1 10 -mayDie -file "out/$1-$(date +%H%M%S).txt" > /dev/null 2>&1
    sleep 1
  done
}
FAILED=0
for n in 1 2 3 4 5 6; do
  UDID=$(xcrun simctl create "cold$n" "iPhone 17 Pro" "$RUNTIME")
  xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
  watch "cold$n" & WATCH=$!
  xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "id=$UDID" -derivedDataPath "$DD" \
    -only-testing:SnowlightUITests/MapTapTests/testAStartOfflineAfterNotNow > "out/cold$n.log" 2>&1 || FAILED=$((FAILED + 1))
  kill "$WATCH"
  echo "== cold start $n: $(grep -a -E "NotNow\]' (passed|failed)" "out/cold$n.log" || echo "neither passed nor failed")"
  grep -a -E "PROOF|error:" "out/cold$n.log" | cut -c1-3000
  xcrun simctl shutdown "$UDID"; xcrun simctl delete "$UDID"
done
echo "$FAILED of 6 cold starts failed"
[ "$FAILED" = 0 ]
