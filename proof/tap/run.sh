#!/bin/bash
# run.sh <calm|busy>: the UI tests that tap the map, each time on a simulator just made and not warmed up. Twice a finger did
# nothing: a tap on the saved schools' grabber (iOS app run 51974105922) and, on a new simulator, a drag of the map (Join proof
# 51995454863, the first row of twelve). What the app heard of each finger, and how late, is in its notes. Told, not judged: the ui
# job judges the tests.
set -uo pipefail
mkdir -p out
bash ios/tools/get-xcodegen.sh || exit 1
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate) || exit 1
RUNTIME="$(xcrun simctl list runtimes -j | jq -r '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS 26")))]|sort_by(.version)|last|.identifier')"
DD="$RUNNER_TEMP/dd"
xcodebuild build-for-testing -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Debug -destination "generic/platform=iOS Simulator" -derivedDataPath "$DD" \
  CODE_SIGNING_ALLOWED=NO ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO > out/build.log 2>&1 || { grep error: out/build.log | sort -u | head -40; exit 1; }
n=0
while [ $n -lt 9 ] && [ $SECONDS -lt 5000 ]; do
  n=$((n + 1))
  UDID=$(xcrun simctl create "tap$n" "iPhone 17 Pro" "$RUNTIME")
  xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b >/dev/null
  busy=()
  if [ "$1" = busy ]; then
    for _ in 1 2 3; do yes >/dev/null & busy+=($!); done
  fi
  xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "id=$UDID" -derivedDataPath "$DD" \
    -only-testing:SnowlightUITests/MapTapTests -resultBundlePath "out/row-$n.xcresult" > "out/row-$n.log" 2>&1
  [ ${#busy[@]} -gt 0 ] && kill "${busy[@]}"
  echo "== $1 $n: $(grep -a -c "\]' passed" "out/row-$n.log") passed, $(grep -a -c "\]' failed" "out/row-$n.log") failed, at $SECONDS s"
  cp "$(xcrun simctl get_app_container "$UDID" com.snowlightmap.app data)/Documents/tour-notes.txt" "out/notes-$n.txt"
  if grep -a -q "\]' failed" "out/row-$n.log"; then
    grep -a -E "\]' failed|error: " "out/row-$n.log" | cut -c1-300 | sort -u
    grep -a -E "touch:|rests|the tab shown|set the map" "out/notes-$n.txt" | cut -c1-260
  else
    rm -rf "out/row-$n.xcresult"
  fi
  xcrun simctl shutdown "$UDID"; xcrun simctl delete "$UDID"
done
echo "the latest a finger was heard, in ms:"
grep -a -o -h "heard [0-9]* ms late" out/notes-*.txt | sort -k2 -n -r | head -20
exit 0
