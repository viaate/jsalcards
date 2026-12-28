#!/bin/bash
# A try, on one branch only: what a phone without the app shows of the app's text, in the simulator's own Messages. All that comes of
# it is in out/ and in the log. It judges nothing and ends well whatever it finds.
set -uo pipefail
mkdir -p out/shots out/sent
say() { echo "[$SECONDS s] $*" | tee -a out/said.txt; }
# A Mac has no `timeout` of its own.
timeout() { perl -e 'alarm shift; exec @ARGV or die "no such command: $ARGV[0]\n"' "$@"; }
# A simulator just started, on a Mac whose clock just jumped, is busy for minutes: the test begins once the Mac has been calm twice
# in a row, after five minutes at the latest.
calm() {
  local at now quiet=0
  for at in $(seq 1 30); do
    now=$(sysctl -n vm.loadavg | awk '{print int($2)}')
    if [ "$now" -lt 6 ]; then quiet=$((quiet + 1)); else quiet=0; fi
    [ "$quiet" -ge 2 ] && break
    sleep 10
  done
  say "calm: $(sysctl -n vm.loadavg)"
}
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; echo
xcrun simctl list runtimes | grep -i ios | tee out/runtimes.txt
sudo systemsetup -settimezone America/New_York >/dev/null 2>&1
sudo systemsetup -setusingnetworktime off >/dev/null 2>&1

UDID=""
IFS='|' read -r -a KINDS <<< "$PHONES"
for kind in "${KINDS[@]}"; do
  type=$(xcrun simctl list devicetypes -j | jq -r --arg d "$kind" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
  [ -n "$type" ] || continue
  for one in $(xcrun simctl list runtimes -j | jq -r --arg s "$SYSTEM" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
    if made=$(xcrun simctl create card-try "$type" "$one" 2>/dev/null); then UDID=$made; say "the phone: $kind on $one"; break 2; fi
  done
done
[ -n "$UDID" ] || { say "NO PHONE could be made here"; exit 0; }

bash ios/tools/get-xcodegen.sh || { say "NO XcodeGen"; exit 0; }
python3 proof/card/change.py || { say "NOT CHANGED"; exit 0; }
cp proof/card/project-proof.yml ios/
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || { say "NO PROJECT"; exit 0; }
code=0
xcodebuild build-for-testing -project ios/SnowlightProof.xcodeproj -scheme Proof -destination "id=$UDID" -derivedDataPath "$RUNNER_TEMP/dd" \
  ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO -IDEBuildingContinueBuildingAfterErrors=YES > out/build.log 2>&1 || code=$?
grep -E "error:|warning: .*(Card|Text)/" out/build.log | sort -u | head -90
if [ $code != 0 ]; then say "NOT BUILT: $code"; tail -20 out/build.log; exit 0; fi
say "built"

# The Mac's clock is the simulator's: a Monday evening in January, in New York.
sudo date 0111211827.00; SECONDS=0; date
APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
ID=$(plutil -extract CFBundleIdentifier raw "$APP/Info.plist")
python3 proof/card/server.py out/shots "$ID" "$UDID" 2> out/server.log &
SERVER=$!
xcrun simctl boot "$UDID"; timeout 400 xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl status_bar "$UDID" override --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
xcrun simctl ui "$UDID" appearance light
xcrun simctl install "$UDID" "$APP" || say "not installed"
xcrun simctl privacy "$UDID" grant contacts "$ID" || say "no contacts"

# The pictures the app would send, each as it leaves the app, and its words.
timeout 90 xcrun simctl launch "$UDID" "$ID" || say "not launched"
AT=$(xcrun simctl get_app_container "$UDID" "$ID" data)/Documents
for _ in $(seq 1 45); do grep -q DONE "$AT/told.txt" 2>/dev/null && break; sleep 2; done
cp "$AT"/* out/sent/; cat out/sent/told.txt; echo
xcrun simctl terminate "$UDID" "$ID"
for TRY in 1 2 3; do timeout 60 xcrun simctl launch "$UDID" com.apple.MobileSMS && break; sleep 8; done
calm

try() { # <test> <seconds at most>
  timeout "$2" xcodebuild test-without-building -project ios/SnowlightProof.xcodeproj -scheme Proof -destination "id=$UDID" \
    -derivedDataPath "$RUNNER_TEMP/dd" -only-testing:"CardProof/CardProof/$1" > "out/test-$1.log" 2>&1
  say "$1 ended with $?"
  grep -E "PROOF (not|after|balloons)|error:|Test Case" "out/test-$1.log" | cut -c1-200 | head -40
}
for one in $TESTS; do
  xcrun simctl install "$UDID" "$APP"
  try "$one" 900
done
xcrun simctl spawn "$UDID" log show --last 1h --info --debug --style compact --predicate 'eventMessage CONTAINS "PROOFTRACE"' > out/trace.log 2>/dev/null
kill $SERVER
sudo sntp -sS time.apple.com > /dev/null 2>&1; date
say "the end"
exit 0
