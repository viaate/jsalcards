#!/bin/bash
# Our widgets on the simulator's own Home Screen, its own Lock Screen, and the sizes the system gives.
set -uo pipefail
OUT="$PWD/out/real"; mkdir -p "$OUT"; U=$(cat "$RUNNER_TEMP/udid")
TEST_RUNNER_OUT="$OUT" xcodebuild test-without-building -project Mock.xcodeproj -scheme Mock -destination "id=$U" \
  -derivedDataPath "$RUNNER_TEMP/dd" -test-timeouts-enabled YES -maximum-test-execution-time-allowance 390 > "$OUT/test.log" 2>&1
tail -30 "$OUT/test.log"
xcrun simctl spawn "$U" log show --last 20m --style compact --predicate 'eventMessage CONTAINS "WIDGETSIZE"' | tail -40 | tee "$OUT/sizes.txt"
xcrun simctl spawn "$U" log show --last 8m --style compact --predicate '(process == "chronod" OR process CONTAINS "Widget") AND eventMessage CONTAINS "mock"' | cut -c1-400 | tail -150 > "$OUT/chrono.txt"
R=$(xcrun simctl list runtimes -j | jq -r '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS 26.")))]|sort_by(.version|split(".")|map(tonumber))|last|.runtimeRoot')
find "$R/System/Library" -name '*.tt[cf]' -o -name '*.otf' 2>/dev/null | grep -iE 'adt|soft|time|clock|SF' | head -40 | tee "$OUT/fonts.txt"
