#!/bin/bash
# A try, on one branch only: run.sh small, usual or next. The pictures are in out/.
set -uo pipefail
PART=${1:?small or usual}
PHONE="iPhone 17 Pro"
SYSTEM="iOS 26"
[ "$PART" = small ] && PHONE="iPhone SE (3rd generation)"
[ "$PART" = next ] && PHONE="iPhone 18 Pro" && SYSTEM="iOS 27"
mkdir -p out
OUT="$PWD/out"
bash ios/tools/get-xcodegen.sh || exit 1
RUNTIME=$(xcrun simctl list runtimes -j | jq -r --arg s "$SYSTEM" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version)|last|.identifier')
echo "$PHONE, $RUNTIME"
UDID=$(xcrun simctl create "cooked-$PART" "$PHONE" "$RUNTIME") || { xcrun simctl list devicetypes; exit 1; }
cp proof/cooked/project-proof.yml ios/
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || exit 1
xcrun simctl boot "$UDID"
if ! xcodebuild build-for-testing -project ios/SnowlightCookedProof.xcodeproj -scheme CookedProof -destination "id=$UDID" -configuration Debug \
  -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
  CODE_SIGNING_ALLOWED=NO -IDEBuildingContinueBuildingAfterErrors=YES > out/build.log 2>&1; then
  grep -E "error:" out/build.log | sort -u | head -90
  tail -20 out/build.log
  exit 1
fi
echo "[$SECONDS s] built"
grep -E "warning: " out/build.log | grep -E "/ios/(App|SnowlightKit|SnowlightCore)/" | sort -u | head -20
xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl status_bar "$UDID" override --time 8:14 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
ENDED=0
WAYS="now,proxy,live,primary,label,style,scheme,shown,look,none"
prove() {
  local mark=$1; shift
  TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$mark" TEST_RUNNER_WAYS="$WAYS" xcodebuild test-without-building -project ios/SnowlightCookedProof.xcodeproj -scheme CookedProof -destination "id=$UDID" -configuration Debug \
    -derivedDataPath "$RUNNER_TEMP/dd" $(printf -- '-only-testing:CookedProof/CookedProof/%s ' "$@") > "out/$mark$1.log" 2>&1 || ENDED=1
  grep -E "error:|Test Case" "out/$mark$1.log" | cut -c1-600
  echo "[$SECONDS s] $mark $*"
}
xcrun simctl ui "$UDID" appearance light
[ "$PART" = next ] || prove light- testTheCounts
prove light- testTheBar testThePages
xcrun simctl ui "$UDID" appearance dark
prove dark- testTheBar
[ "$PART" = small ] || { WAYS=none; prove dark- testThePages; }
if [ "$PART" = next ]; then
  # The closed Duo, whose tabs stand at its side.
  xcrun simctl shutdown "$UDID"
  DUO=$(xcrun simctl list devicetypes -j | jq -r '[.devicetypes[]|select(.name=="iPhone Duo")|.identifier]|first // empty')
  UDID=""
  for one in $(xcrun simctl list runtimes -j | jq -r --arg d "$DUO" '[.runtimes[]|select(.isAvailable and (((.supportedDeviceTypes // [])|map(.identifier)|index($d)) != null))]|sort_by(.version)|reverse|.[].identifier'); do
    UDID=$(xcrun simctl create cooked-duo "$DUO" "$one") && break
    UDID=""
  done
  if [ -n "$UDID" ]; then
    xcrun simctl boot "$UDID"
    xcrun simctl bootstatus "$UDID" -b > /dev/null
    WAYS="now,proxy,live"
    for look in light dark; do
      xcrun simctl ui "$UDID" appearance "$look"
      prove "duo-$look-" testTheBar
    done
  fi
fi
exit "$ENDED"
