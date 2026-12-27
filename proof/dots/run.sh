#!/bin/bash
# A try, on one branch only: run.sh tour (the tour's own pictures with the dots, and the archive over the network, also
# with the engine as it was) or run.sh real (the app on the real site, and what the dots cost). All of it is in out/.
# It ends well whatever it finds: what it found is in the log and in out/.
set -uo pipefail
PART=${1:?tour or real}
BASE=9fffd5ea7558fd9c49c3ac84e40868a19bdc841d
mkdir -p out; OUT="$PWD/out"
export SIM_DEVICE="iPhone 17 Pro" SIM_OS_PREFIX="iOS 26."
say() { echo "[$SECONDS s] $*" | tee -a "$OUT/said.txt"; }
bash ios/tools/get-xcodegen.sh || { say "no XcodeGen"; exit 0; }
"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project.yml || { say "no project"; exit 0; }
build() {  # build <Debug|Release> <mark>
  if xcodebuild build -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration "$1" -sdk iphonesimulator \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
    COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO -IDEBuildingContinueBuildingAfterErrors=YES > "$OUT/build-$2.log" 2>&1; then
    say "built $2"
    grep -E "warning: " "$OUT/build-$2.log" | grep -E "/ios/(App|SnowlightKit|SnowlightCore)/" | sort -u | head -20
    return 0
  fi
  say "NOT BUILT: $2"
  grep -E "error:" "$OUT/build-$2.log" | sort -u | head -60 | tee -a "$OUT/said.txt"
  tail -5 "$OUT/build-$2.log"
  return 1
}
engine_as_it_was() { git show "$BASE:ios/SnowlightKit/Sources/SnowlightKit/Map/MapEngine.swift" > ios/SnowlightKit/Sources/SnowlightKit/Map/MapEngine.swift; }
engine_of_now() { git checkout -q -- ios/SnowlightKit/Sources/SnowlightKit/Map/MapEngine.swift; }

if [ "$PART" = tour ]; then
  build Debug debug || exit 0
  # The tour's map list, but for the pictures this is about.
  node proof/dots/few.mjs
  xcrun swiftc -O ios/tools/pixels.swift -o "$RUNNER_TEMP/pixels" || true
  TOUR_SET=map bash ios/tools/tour.sh > "$OUT/tour.log" 2>&1; say "the tour ended with $?"
  grep -E "::error|::warning|dots from the archive|every school's dot|seconds to idle|identity|gzip" "$OUT/tour.log" | head -60
  cp -R ios/out/full "$OUT/full"; cp -R ios/out/words "$OUT/words"; cp -R ios/out/logs "$OUT/logs"
  "$RUNNER_TEMP/pixels" ios/out/full > "$OUT/pixels.txt" 2>&1; say "the points ended with $?"
  grep -E "dots|archive|lights|WRONG" "$OUT/pixels.txt" | head -60
  # The same check with the engine as it was: it must find it out.
  rm -rf ios/out
  engine_as_it_was
  build Debug debug-as-it-was || exit 0
  ONLY=map-archive TOUR_SET=map bash ios/tools/tour.sh > "$OUT/tour-as-it-was.log" 2>&1; say "with the engine as it was, the tour ended with $?"
  grep -E "map-archive|dots from the archive|gzip" "$OUT/tour-as-it-was.log" | head -30
  mkdir -p "$OUT/was"; cp -R ios/out/full/dark "$OUT/was/" 2>/dev/null
  exit 0
fi

# The real site ------------------------------------------------------------------------------
KIND=$(xcrun simctl list devicetypes -j | jq -r --arg d "$SIM_DEVICE" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
RUNTIME=$(xcrun simctl list runtimes -j | jq -r '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS 26.")))]|sort_by(.version|split(".")|map(tonumber))|last.identifier')
UDID=$(xcrun simctl create dots-try "$KIND" "$RUNTIME") || { say "no simulator"; exit 0; }
say "$SIM_DEVICE on $RUNTIME, $(sysctl -n machdep.cpu.brand_string)"
xcrun simctl boot "$UDID"
SCHOOL=$(node proof/dots/near.mjs 44.9778 -93.2650); [ -n "$SCHOOL" ] || say "no school found"
APP="$RUNNER_TEMP/dd/Build/Products/Release-iphonesimulator/Snowlight.app"
node proof/dots/hook.mjs || { say "the hooks do not fit"; exit 0; }
ID=com.snowlightmap.app
look() {  # look <light|dark> <name> <seconds at most> [arguments]
  local mode=$1 name=$2 limit=$3 i=0 data; shift 3
  xcrun simctl ui "$UDID" appearance "$mode"
  data=$(xcrun simctl get_app_container "$UDID" "$ID" data)
  rm -f "$data/Documents/proof/$name.txt"
  xcrun simctl launch --terminate-running-process --stdout="$OUT/$name.out" --stderr="$OUT/$name.err" "$UDID" "$ID" -proof.name "$name" "$@" > /dev/null
  while [ ! -f "$data/Documents/proof/$name.txt" ] && [ $i -lt $((limit * 2)) ]; do sleep 0.5; i=$((i + 1)); done
  sleep 1
  xcrun simctl io "$UDID" screenshot --type=png "$OUT/$name.png" 2> /dev/null
  say "--- $name"; cat "$data/Documents/proof/$name.txt" 2>/dev/null | tee "$OUT/$name.txt" || say "nothing said"
}
HOME_SCHOOL=(-schools "(\"$SCHOOL\")")
COUNTRY=(-schools.later YES)
# The app as people have it, with the engine as it was, and then this one put over it.
engine_as_it_was
build Release release-as-it-was || exit 0
xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
xcrun simctl install "$UDID" "$APP"
look dark was-myschool 90 "${HOME_SCHOOL[@]}" -proof.bare YES
engine_of_now
build Release release || exit 0
xcrun simctl install "$UDID" "$APP"
look dark over-myschool 90 "${HOME_SCHOOL[@]}" -proof.bare YES
for mode in dark light; do
  look $mode $mode-myschool 90 "${HOME_SCHOOL[@]}"
  look $mode $mode-country 90 "${COUNTRY[@]}"
  for z in 3 4 5 6 7 8 8.9 9.2 9.6 11; do look $mode $mode-z$z 90 "${COUNTRY[@]}" -proof.zoom $z; done
done
for round in 1 2 3; do
  look dark cost-with-$round 90 "${COUNTRY[@]}" -proof.move YES
  look dark cost-bare-$round 90 "${COUNTRY[@]}" -proof.move YES -proof.bare YES
done
# From nothing kept on the phone: the app put on anew.
xcrun simctl uninstall "$UDID" "$ID"; xcrun simctl install "$UDID" "$APP"
look dark first-myschool 90 "${HOME_SCHOOL[@]}"
exit 0
