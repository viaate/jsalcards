#!/bin/bash
# A try, on one branch only: run.sh "<device>" "<system>": the pace the map asks for while a finger moves it, by the rule as it was and by the new one. All that comes of it is
# in out/. It judges nothing: every line says what it found.
set -uo pipefail
PHONE=${1:?a device}
SYSTEM=${2:?a system}
mkdir -p out
OUT="$PWD/out"
BUNDLE=com.snowlightmap.app
TREE="$RUNNER_TEMP/tree"
DD="$RUNNER_TEMP/dd-join"
APP="$DD/Build/Products/Release-iphonesimulator/Snowlight.app"
say() { echo "[$SECONDS s] $*" | tee -a "$OUT/said.txt"; }
bash ios/tools/get-xcodegen.sh || exit 1
mkdir -p "$TREE"; cp -R ios proof "$TREE/"
python3 proof/join/dress.py "$TREE" || { say "the probe does not fit"; exit 1; }
KIND=$(xcrun simctl list devicetypes -j | jq -r --arg d "$PHONE" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
UDID=""
for one in $(xcrun simctl list runtimes -j | jq -r --arg s "$SYSTEM" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
  UDID=$(xcrun simctl create join-try "$KIND" "$one" 2>/dev/null) && { say "$PHONE on $one, $(sysctl -n machdep.cpu.brand_string), $(xcodebuild -version | head -1)"; break; }
done
[ -n "$UDID" ] || { say "no simulator"; exit 1; }
xcrun simctl boot "$UDID"
(cd "$TREE/ios" && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-join.yml) || exit 1
# The tour, whose made-up town one film needs, is debug code: here it is built as fast as a release.
if ! xcodebuild build-for-testing -project "$TREE/ios/SnowlightJoin.xcodeproj" -scheme JoinTests -destination "id=$UDID" -configuration Release \
  -derivedDataPath "$DD" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO \
  'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) DEBUG' -IDEBuildingContinueBuildingAfterErrors=YES > "$OUT/build.log" 2>&1; then
  say "NOT BUILT"; grep -E "error:" "$OUT/build.log" | sort -u | head -60 | tee -a "$OUT/said.txt"; tail -15 "$OUT/build.log"; exit 1
fi
say "built"
grep -E "warning: " "$OUT/build.log" | grep -E "/ios/(App|SnowlightKit|SnowlightCore)/" | sort -u | head -20
xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
SCHOOL=$(node proof/join/near.mjs 44.9778 -93.2650); [ -n "$SCHOOL" ] || say "no school found"
prove() {  # prove <mark> <words for the app, or ""> <test> ...
  local mark=$1 more=$2; shift 2
  TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$mark" TEST_RUNNER_SCHOOL="$SCHOOL" TEST_RUNNER_MORE="$more" xcodebuild test-without-building -project "$TREE/ios/SnowlightJoin.xcodeproj" \
    -scheme JoinTests -destination "id=$UDID" -configuration Release -derivedDataPath "$DD" $(printf -- '-only-testing:JoinTests/JoinTests/%s ' "$@") > "$OUT/test-$mark.log" 2>&1
  say "$mark ($more) $*: ended $?"
  grep -E "error:|Test Case.*(passed|failed)" "$OUT/test-$mark.log" | cut -c1-400
}
xcrun simctl install "$UDID" "$APP"
# The first start on a new simulator is slow, and the engine builds its programs then.
xcrun simctl launch "$UDID" "$BUNDLE" -schools "(\"$SCHOOL\")" > /dev/null; sleep 20; xcrun simctl terminate "$UDID" "$BUNDLE"
xcrun simctl ui "$UDID" appearance dark
for rule in old new; do
  prove "$rule" "-join.rule $rule" testMySchool
  prove "$rule" "-join.rule $rule" testCountry
done
for torn in tab off; do
  for rule in new net; do prove "$rule-$torn" "-join.rule $rule -join.torn $torn" testTorn; done
done
for round in old-1 new-1 new-2 old-2 loose-1 old-3 new-3 loose-2; do
  case $round in
    loose-*) prove "$round" "-join.rule new -join.loose YES" testPinch ;;
    *) prove "$round" "-join.rule ${round%-*}" testPinch ;;
  esac
done
echo "--- the engine's words and the pace, move by move"
python3 proof/join/paces.py "$OUT"/*.said 2>&1 | tee "$OUT/paces.txt"
echo "--- the frames"
python3 proof/join/numbers.py "$OUT"/*-myschool.txt "$OUT"/*-pinch.txt 2>&1 | tee "$OUT/numbers.txt"
echo "--- the tour's own notes of the two country runs, the old rule's first: what tools/ui-test.sh reads"
grep -a "the drag was" "$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)/Documents/tour-notes.txt" | tee "$OUT/drags.txt"
if [ "$SYSTEM" = "iOS 26." ]; then
  (cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project.yml) > /dev/null
  if xcodebuild build -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "generic/platform=iOS Simulator" -configuration Release -derivedDataPath "$RUNNER_TEMP/dd-plain" \
    ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO > "$OUT/plain.log" 2>&1; then say "the app as it is builds as a release"; else say "THE RELEASE IS NOT BUILT"; grep "error:" "$OUT/plain.log" | sort -u | head; fi
fi
say "the end"
