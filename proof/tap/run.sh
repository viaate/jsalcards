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
# Alone it held 50 times out of 50 (Join proof 51985378922). In the run where it did not, the six tests before it in its class had
# run on the same simulator, so here the whole class runs, in its own order.
n=0
while [ $n -lt 12 ]; do
  n=$((n + 1))
  xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "id=$UDID" -derivedDataPath "$DD" \
    -only-testing:SnowlightUITests/MapTapTests > "out/row-$n.log" 2>&1
  echo "== row $n: $(grep -a -c "\]' passed" "out/row-$n.log") passed, $(grep -a -c "\]' failed" "out/row-$n.log") failed"
  grep -a -E "\]' failed|error: .*not so" "out/row-$n.log" | cut -c1-300 | sort -u
  # What the app heard on the saved schools' launch of a row that failed.
  if grep -a -q "\]' failed" "out/row-$n.log"; then
    grep -a "ui-read" "out/row-$n.log" | grep -a "not so" | head -80
    grep -a "^ui-map-saved" "$(xcrun simctl get_app_container "$UDID" com.snowlightmap.app data)/Documents/tour-notes.txt" | tail -14 | cut -c1-300
  fi
done
cp "$(xcrun simctl get_app_container "$UDID" com.snowlightmap.app data)/Documents/tour-notes.txt" out/notes.txt
grep -a -E "sheet stands|panel's touch|let go" out/notes.txt | cut -f2- | sort | uniq -c
exit 0
