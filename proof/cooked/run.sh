#!/bin/bash
# A try, on one branch only: run.sh small, usual or next: the app as it is to be. The pictures are in out/.
set -uo pipefail
PART=${1:?small or usual}
PHONE="iPhone 17 Pro"
SYSTEM="iOS 26"
[ "$PART" = small ] && PHONE="iPhone SE (3rd generation)"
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
case $PART in
  small) WAYS="now,end"; looks "" testTheSearch ;;
  usual) WAYS="now,end,look"; looks "" testTheSearch testTheSwitch ;;
  next) WAYS="now,end,look"; looks "" testTheBar testTheSearch testTheSwitch ;;
esac
if [ "$PART" = usual ]; then
  # The tour's own pictures of the block, launched and judged as the map job does.
  APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
  xcrun simctl install "$UDID" "$APP"
  mkdir -p out/full/light out/full/dark
  shoot() {
    local mode=$1 name=$2; shift 2
    xcrun simctl ui "$UDID" appearance "$mode"
    xcrun simctl launch --terminate-running-process "$UDID" com.snowlightmap.app -tour.screen myschool -tour.name "$name" "$@" > /dev/null
    sleep 5
    xcrun simctl io "$UDID" screenshot --type=png "out/full/$mode/$name.png" 2> /dev/null
  }
  NIGHT="-tour.fixture tour-night -tour.read live"
  for mode in light dark; do
    for place in 1 5; do shoot $mode $mode-myschool-cooked-$place $NIGHT -tour.habit $place; done
    shoot $mode $mode-myschool-cooked-closed -tour.fixture tour-closed-next -tour.read live -tour.habit 1
    shoot $mode $mode-myschool-cooked-1-xxxl $NIGHT -tour.habit 1 -UIPreferredContentSizeCategoryName UICTContentSizeCategoryXXXL
  done
  shoot light light-myschool-cooked-3 $NIGHT -tour.habit 3
  shoot light light-myschool-cooked-show $NIGHT -tour.habit 1 -tour.habitShow open
  shoot light light-myschool-cooked-1-ax5 $NIGHT -tour.habit 1 -UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL
  xcrun swiftc -O ios/tools/pixels.swift -o "$RUNNER_TEMP/pixels" || exit 1
  SIM_DEVICE="iPhone 17 Pro" "$RUNNER_TEMP/pixels" out/full > out/pixels.txt; echo "pixels ended with $?"
  grep -E "chosen tab|WRONG" out/pixels.txt
fi
if [ "$PART" = next ]; then
  WAYS="now,end,look"
  duo
  looks "duo-" testTheBar
fi
exit "$ENDED"
