#!/bin/bash
# The one UI test whose tap on the saved schools' grabber did nothing once (iOS app run 51974105922), again and again: on a Mac with
# nothing else to do, and on one kept busy. What the app heard of each tap is in its notes. Told, not judged: the ui job judges the test.
set -uo pipefail
mkdir -p out
bash ios/tools/get-xcodegen.sh || exit 1
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate) || exit 1
UDID=$(xcrun simctl create tap "iPhone 17 Pro" "$(xcrun simctl list runtimes -j | jq -r '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS 26")))]|sort_by(.version)|last|.identifier')")
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b >/dev/null
DD="$RUNNER_TEMP/dd"
xcodebuild build-for-testing -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Debug -destination "id=$UDID" -derivedDataPath "$DD" \
  CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO > out/build.log 2>&1 || { grep error: out/build.log | sort -u | head -40; exit 1; }
again() {
  xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "id=$UDID" -derivedDataPath "$DD" \
    -only-testing:SnowlightUITests/MapTapTests/testTheSavedSchoolsAndOneOfTheirPages -test-iterations "$2" > "out/$1.log" 2>&1
  echo "== $1: $(grep -a -c "OneOfTheirPages\]' passed" "out/$1.log") passed, $(grep -a -c "OneOfTheirPages\]' failed" "out/$1.log") failed"
  grep -a -E 'not so: ' "out/$1.log" | sort | uniq -c | head
}
again calm 25
for i in $(seq 1 6); do yes > /dev/null & done
again busy 25
kill $(jobs -p) 2>/dev/null
cp "$(xcrun simctl get_app_container "$UDID" com.snowlightmap.app data)/Documents/tour-notes.txt" out/notes.txt
grep -a -E "sheet stands|panel's touch|let go" out/notes.txt | tail -400
exit 0
