#!/bin/bash
# Our widgets on the simulator's own Home Screen, and the sizes the system gives. All ends in time for the upload.
set -uo pipefail
OUT="$PWD/out/real"; mkdir -p "$OUT"; U=$(cat "$RUNNER_TEMP/udid"); END=$(( $(cat "$RUNNER_TEMP/start") + ${LIMIT_MINUTES:-23} * 60 ))
xcrun simctl ui "$U" appearance light
# What a test asks for while it runs.
( while :; do
    if [ -f "$OUT/ask" ]; then
      read -r A B < "$OUT/ask" || true
      case "$A" in
        time) xcrun simctl status_bar "$U" override --time "$B" --batteryState discharging --batteryLevel 85 --wifiBars 3 --cellularBars 4 ;;
        look) xcrun simctl ui "$U" appearance "$B" ;;
      esac
      rm -f "$OUT/ask"
    fi; sleep 0.2
  done ) & HELP=$!
PICK=(); for t in ${TESTS:-test1 test2 test3 test4}; do PICK+=("-only-testing:Probe/Probe/$t"); done
TEST_RUNNER_OUT="$OUT" TEST_RUNNER_STATES="${STATES:-}" xcodebuild test-without-building -project Mock.xcodeproj -scheme Mock -destination "id=$U" "${PICK[@]}" \
  -derivedDataPath "$RUNNER_TEMP/dd" -test-timeouts-enabled YES -maximum-test-execution-time-allowance 600 > "$OUT/test.log" 2>&1 & T=$!
while kill -0 $T 2>/dev/null; do
  [ "$(date +%s)" -gt $END ] && { echo "out of time"; kill -INT $T; sleep 5; kill -9 $T 2>/dev/null; break; }
  sleep 2
done
kill $HELP
echo "[$SECONDS s]"; grep -E 'PROBE|error:|passed \(|failed \(' "$OUT/test.log" | uniq | head -60
xcrun simctl spawn "$U" log show --last 20m --style compact --predicate 'eventMessage CONTAINS "WIDGETSIZE" OR (process == "MockWidget" AND messageType == error)' > "$OUT/sizes.txt" & L=$!
( sleep 40; kill $L 2>/dev/null ) & wait $L; grep -oE 'WIDGETSIZE [a-z]+ [A-Za-z]+ [0-9.x]+' "$OUT/sizes.txt" | sort | uniq -c
ls "$OUT"/*.png | wc -l
