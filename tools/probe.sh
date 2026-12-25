#!/bin/bash
# Our widgets on the simulator's own Home Screen and Lock Screen, and the sizes the system gives.
set -uo pipefail
OUT="$PWD/out/real"; mkdir -p "$OUT"; U=$(cat "$RUNNER_TEMP/udid")
xcrun simctl ui "$U" appearance light
step() { # number, the phone's own day and time
  xcrun simctl status_bar "$U" override --time "$2" --batteryState discharging --batteryLevel 85 --wifiBars 3 --cellularBars 4
  TEST_RUNNER_OUT="$OUT" xcodebuild test-without-building -project Mock.xcodeproj -scheme Mock -destination "id=$U" -only-testing:"Probe/Probe/test$1" \
    -derivedDataPath "$RUNNER_TEMP/dd" -test-timeouts-enabled YES -maximum-test-execution-time-allowance 240 > "$OUT/test$1.log" 2>&1
  echo "[$SECONDS s] step $1"; grep -E 'PROBE|error:|passed \(|failed \(' "$OUT/test$1.log" | sort -u | head -12
}
EVE=2027-01-11T20:41:00.000Z MORN=2027-01-12T06:12:00.000Z
step 1 $EVE; step 2 $MORN; step 3 $EVE; step 4 $MORN; step 5 $EVE; step 6 $EVE
xcrun simctl spawn "$U" log show --last 25m --style compact --predicate 'eventMessage CONTAINS "WIDGETSIZE"' | tail -60 | tee "$OUT/sizes.txt" | tail -8
