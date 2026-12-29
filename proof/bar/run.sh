#!/bin/bash
# A try, on one branch only: run.sh 26. The tab bar over the page as the app has it, and two steps of the UI tests over and over, idle and with the machine
# at work. The pictures and notes are in out/.
set -uo pipefail
PART=${1:?26 or 27}
PHONE="iPhone 17 Pro"
[ "$PART" = 27 ] && PHONE="iPhone 18 Pro"
mkdir -p out
OUT="$PWD/out"
bash ios/tools/get-xcodegen.sh || exit 1
# make <device type's identifier>: a simulator of it on the newest such system that makes one.
make() {
  local one made
  for one in $(xcrun simctl list runtimes -j | jq -r --arg s "iOS $PART" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
    made=$(xcrun simctl create "bar-try" "$1" "$one" 2>/dev/null) && { echo "$1 on $one" >&2; echo "$made"; return 0; }
  done
  return 1
}
KIND=$(xcrun simctl list devicetypes -j | jq -r --arg d "$PHONE" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
UDID=$(make "$KIND") || { xcrun simctl list runtimes; exit 1; }
xcrun simctl boot "$UDID"
cp proof/bar/project-proof.yml ios/
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || exit 1
if ! xcodebuild build-for-testing -project ios/SnowlightBarProof.xcodeproj -scheme BarProof -destination "id=$UDID" -configuration Debug \
  -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
  CODE_SIGNING_ALLOWED=NO -IDEBuildingContinueBuildingAfterErrors=YES > out/build.log 2>&1; then
  grep -E "error:" out/build.log | sort -u | head -90
  tail -20 out/build.log
  exit 1
fi
echo "[$SECONDS s] built"
dress() {
  xcrun simctl bootstatus "$UDID" -b > /dev/null
  xcrun simctl status_bar "$UDID" override --time 6:55 --batteryState discharging --batteryLevel 85 --wifiBars 3 --cellularBars 4
}
dress
prove() {  # prove <mark> <look> <test> [turns]
  xcrun simctl ui "$UDID" appearance "$2"
  TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$1" TEST_RUNNER_LOOK="$2" TEST_RUNNER_TURNS="${4:-10}" xcodebuild test-without-building -project ios/SnowlightBarProof.xcodeproj -scheme BarProof -destination "id=$UDID" -configuration Debug \
    -derivedDataPath "$RUNNER_TEMP/dd" "-only-testing:BarProof/BarProof/$3" > "out/$1$2-$3.log" 2>&1
  echo "[$SECONDS s] $1 $2 $3: $?"
  grep -E "error:|Test Case" "out/$1$2-$3.log" | cut -c1-400
  [ -f "out/$1notes.txt" ] && grep -E "^(turn|flick)|finger on" "out/$1notes.txt"
}
prove "" light testTheBar
prove "" dark testTheBar
prove idle- light testTheCardAround 24
prove idleflick- light testTheFlick 14
LOAD=""
for one in 1 2 3 4 5 6; do
  yes > /dev/null &
  LOAD="$LOAD $!"
done
prove busy- light testTheCardAround 14
prove busyflick- light testTheFlick 14
kill $LOAD
small=$(make com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation) || exit 0
xcrun simctl shutdown "$UDID"
UDID=$small
xcrun simctl boot "$UDID"
dress
prove "small-" light testTheBar
prove "small-" dark testTheBar
