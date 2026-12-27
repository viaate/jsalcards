#!/bin/bash
# A try, on one branch only: run.sh light, dark or next: several ways to color the chosen tab. The pictures are in out/.
set -uo pipefail
PART=${1:?light, dark or next}
PHONE="iPhone 17 Pro"
SYSTEM="iOS 26"
[ "$PART" = next ] && PHONE="iPhone 18 Pro" && SYSTEM="iOS 27"
mkdir -p out
OUT="$PWD/out"
bash ios/tools/get-xcodegen.sh || exit 1
KIND=$(xcrun simctl list devicetypes -j | jq -r --arg d "$PHONE" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
# make <kind> <system>: a simulator of it on the newest such system that makes one.
make() {
  local one made
  for one in $(xcrun simctl list runtimes -j | jq -r --arg s "$2" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
    # A refusal is printed on the way out too, so only what a success printed is handed on.
    made=$(xcrun simctl create "cooked-try" "$1" "$one" 2>/dev/null) && { echo "$1 on $one" >&2; echo "$made"; return 0; }
  done
  return 1
}
UDID=$(make "$KIND" "$SYSTEM") || { xcrun simctl list runtimes; exit 1; }
cp proof/cooked/project-proof.yml ios/
xcrun simctl boot "$UDID"
# The app's own test of the tabs, told which way to start.
sed -i '' 's/app.launchArguments = \[/app.launchArguments = ["-tour.bar", ProcessInfo.processInfo.environment["WAY"] ?? "end"] + [/' ios/UITests/HabitTapTests.swift
grep -n "tour.bar" ios/UITests/HabitTapTests.swift || exit 1
own() {  # own <way> ...: that test in each way; only "hold" and the like may pass
  local way
  for way in "$@"; do
    TEST_RUNNER_WAY="$way" xcodebuild test-without-building -project ios/SnowlightCookedProof.xcodeproj -scheme CookedProof -destination "id=$UDID" -configuration Debug \
      -derivedDataPath "$RUNNER_TEMP/dd" -only-testing:CookedProof/HabitTapTests/testEveryTabIsReadOverTheNightAlsoAfterTheMap > "out/own-$way.log" 2>&1
    echo "[$SECONDS s] the app's own test, $way: $?"
    grep -E "ui-read|error:" "out/own-$way.log" | cut -c1-400
  done
}
build() {
  (cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || exit 1
  if ! xcodebuild build-for-testing -project ios/SnowlightCookedProof.xcodeproj -scheme CookedProof -destination "id=$UDID" -configuration Debug \
    -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
    CODE_SIGNING_ALLOWED=NO -IDEBuildingContinueBuildingAfterErrors=YES > "out/build$1.log" 2>&1; then
    grep -E "error:" "out/build$1.log" | sort -u | head -90
    tail -20 "out/build$1.log"
    exit 1
  fi
  echo "[$SECONDS s] built$1"
  grep -E "warning: " "out/build$1.log" | grep -E "/ios/(App|SnowlightKit|SnowlightCore)/" | sort -u | head -20
}
build ""
dress() {
  xcrun simctl bootstatus "$UDID" -b > /dev/null
  xcrun simctl status_bar "$UDID" override --time 8:14 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
}
dress
ENDED=0
prove() {
  local mark=$1; shift
  TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$mark" TEST_RUNNER_WAYS="$WAYS" xcodebuild test-without-building -project ios/SnowlightCookedProof.xcodeproj -scheme CookedProof -destination "id=$UDID" -configuration Debug \
    -derivedDataPath "$RUNNER_TEMP/dd" $(printf -- '-only-testing:CookedProof/CookedProof/%s ' "$@") > "out/$mark$1.log" 2>&1 || ENDED=1
  grep -E "error:|Test Case" "out/$mark$1.log" | cut -c1-600
  echo "[$SECONDS s] $mark $*"
}
looks() {  # looks <mark> <test> ...: in both looks
  local mark=$1 look; shift
  for look in light dark; do
    xcrun simctl ui "$UDID" appearance "$look"
    prove "$mark$look-" "$@"
  done
}
duo() {  # the closed Duo, whose tabs stand at its side
  local one
  one=$(make com.apple.CoreSimulator.SimDeviceType.iPhone-Duo "$SYSTEM") || return 0
  xcrun simctl shutdown "$UDID"
  UDID=$one
  xcrun simctl boot "$UDID"
  dress
}
shade() {  # shade <light or dark> <mark> <test> ...
  xcrun simctl ui "$UDID" appearance "$1"
  prove "$2$1-" "${@:3}"
}
case $PART in
  light) xcrun simctl ui "$UDID" appearance light; own hold clear now end ;;
  next) xcrun simctl ui "$UDID" appearance light; own hold now ;;
esac
case $PART in
  light|dark)
    WAYS="now,hold,kvo,clear,std,clearstd,item,end"; shade "$PART" "" testTheWays
    WAYS="hold,kvo,clear,std,item"; shade "$PART" "" testTheRest
    WAYS="now,hold,clear"; shade "$PART" "" testTheSearch
    ;;
  next)
    WAYS="now,hold,clear"; looks "" testTheWays testTheRest
    ;;
esac
if [ "$PART" = dark ]; then  # and the small phone
  small=$(make com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation "$SYSTEM") || exit 1
  xcrun simctl shutdown "$UDID"
  UDID=$small
  xcrun simctl boot "$UDID"
  dress
  WAYS="now,hold,clear,std"; looks "small-" testTheWays
fi
exit "$ENDED"
