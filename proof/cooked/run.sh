#!/bin/bash
# "How cooked are you" on a simulator: run.sh small or usual. The pictures are in out/.
set -uo pipefail
PART=${1:?small or usual}
PHONE="iPhone 17 Pro"
[ "$PART" = small ] && PHONE="iPhone SE (3rd generation)"
mkdir -p out
OUT="$PWD/out"
bash ios/tools/get-xcodegen.sh || exit 1
RUNTIME=$(xcrun simctl list runtimes -j | jq -r '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS 26")))]|sort_by(.version)|last|.identifier')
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
prove() {
  local mark=$1; shift
  TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$mark" xcodebuild test-without-building -project ios/SnowlightCookedProof.xcodeproj -scheme CookedProof -destination "id=$UDID" -configuration Debug \
    -derivedDataPath "$RUNNER_TEMP/dd" $(printf -- '-only-testing:CookedProof/CookedProof/%s ' "$@") > "out/$mark$1.log" 2>&1 || ENDED=1
  grep -E "error:|Test Case" "out/$mark$1.log" | cut -c1-600
  echo "[$SECONDS s] $mark $*"
}
xcrun simctl ui "$UDID" appearance light
prove light- testTheBlock testTheRest testTheSheet
xcrun simctl ui "$UDID" appearance dark
prove dark- testTheBlock
xcrun simctl ui "$UDID" appearance light
# The largest of the standard text sizes, then the largest of all.
xcrun simctl ui "$UDID" content_size extra-extra-extra-large
prove xxxl- testTheBlock testTheRest
xcrun simctl ui "$UDID" content_size accessibility-extra-extra-extra-large
prove ax5- testLargest
exit "$ENDED"
