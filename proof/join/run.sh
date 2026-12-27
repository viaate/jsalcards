#!/bin/bash
# A try, on one branch only: run.sh "<device>" "<system>": the dots and the marker together, on the site as it is. All that comes of it is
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
country() {  # country <mark> <light|dark> [words for the app]: My School, then the Map tab, the whole country moved
  local mark=$1 look=$2 i=0; shift 2
  xcrun simctl ui "$UDID" appearance "$look"
  SIMCTL_CHILD_JOIN_OUT="$OUT/$mark.txt" xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE" -schools "(\"$SCHOOL\")" -join.tab YES "$@" > /dev/null
  sleep 11
  xcrun simctl io "$UDID" screenshot --type=png "$OUT/$mark-school.png" > /dev/null 2>&1
  while [ ! -f "$OUT/$mark.txt.still" ] && [ $i -lt 120 ]; do sleep 0.5; i=$((i + 1)); done
  xcrun simctl io "$UDID" screenshot --type=png "$OUT/$mark-country.png" > /dev/null 2>&1
  i=0
  while [ ! -f "$OUT/$mark.txt.moved" ] && [ $i -lt 120 ]; do sleep 0.5; i=$((i + 1)); done
  say "$mark: $([ -f "$OUT/$mark.txt.moved" ] && echo moved || echo 'never moved')"
}
film() {  # film <mark> <light|dark> <test>
  xcrun simctl ui "$UDID" appearance "$2"
  xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$OUT/film-$1.mov" > "$OUT/film-$1.log" 2>&1 &
  local pid=$!
  sleep 2
  prove "film-$1" "" "$3"
  sleep 1
  kill -INT $pid
  wait $pid
  say "filmed $1"
}
xcrun simctl install "$UDID" "$APP"
# The first start on a new simulator is slow, and the engine builds its programs then.
country warm dark
for look in dark light; do country "$look" $look; done
for round in 1 2; do
  country "both-$round" dark
  country "loose-$round" dark -join.loose YES
  country "bare-$round" dark -join.bare YES
done
xcrun simctl ui "$UDID" appearance dark
prove with-1 "" testMove
prove bare-1 "-join.bare YES" testMove
prove bare-2 "-join.bare YES" testMove
prove with-2 "" testMove
prove with "" testPinch
film real dark testFilmOfTheRealSite
film town light testFilmOfTheTown
python3 proof/join/numbers.py "$OUT"/*-[12].txt "$OUT"/dark.txt "$OUT"/light.txt "$OUT"/*-move.txt "$OUT"/*-pinch.txt "$OUT"/*-film.txt "$OUT"/*-town.txt 2>&1 | tee "$OUT/numbers.txt"
say "the end"
