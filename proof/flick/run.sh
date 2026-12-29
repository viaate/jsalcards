#!/bin/bash
# A try, on one branch only: run.sh 26|27 [idle hands]. XCTest's quick swipe on a saved school's row. First what the app's ear says iOS did
# with a finger, on a row and at the screen's edges (FlickProof.swift); then the app's own test of the flick, by the job's own script, on a
# new phone each time, as often as there is time for, every other time on a Mac kept busy. The app writes down what it hears (FlickTry.swift):
# what became of the flicks that were lost is in the log, and all of it in out/. It judges nothing and ends well.
set -uo pipefail
PART=${1:?26 or 27}
HANDS=${2:-0}
PHONE="iPhone 17 Pro"
[ "$PART" = 27 ] && PHONE="iPhone 18 Pro"
mkdir -p out
OUT="$PWD/out"
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; sysctl -n hw.ncpu hw.memsize | tr '\n' ' '; echo
bash ios/tools/get-xcodegen.sh || exit 1
KIT=ios/SnowlightKit/Sources/SnowlightKit
cp proof/flick/FlickTry.swift "$KIT/Tour/FlickTry.swift"
put() {  # put <file> <old> <new>: once, or it stops
  python3 - "$KIT/$1" "$2" "$3" <<'P' || exit 1
import sys
name, old, new = sys.argv[1:4]
text = open(name).read()
assert text.count(old) == 1, (name, text.count(old))
open(name, "w").write(text.replace(old, new))
P
}
put Shell/RootView.swift "stand: maps.stand)).modifier(ReadsWindowDots())" "stand: maps.stand)).modifier(ReadsWindowDots()).modifier(FlickStage())"
put Settings/SavedSchools.swift "        VStack(alignment: .leading, spacing: 0) {
            heading
" "        let _ = FlickTry.drawn(\"the list is drawn anew\")
        VStack(alignment: .leading, spacing: 0) {
            heading
"
KIND=$(xcrun simctl list devicetypes -j | jq -r --arg d "$PHONE" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
UDID=""
for one in $(xcrun simctl list runtimes -j | jq -r --arg s "iOS $PART" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
  UDID=$(xcrun simctl create flick "$KIND" "$one" 2>/dev/null) && { echo "$PHONE on $one"; break; }
done
[ -n "$UDID" ] || { xcrun simctl list runtimes; exit 1; }
xcrun simctl boot "$UDID"
cp proof/flick/project-proof.yml ios/
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || exit 1
prove() {  # prove <mark> <test> <turns> <limit in seconds>
  TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$1" TEST_RUNNER_TURNS="$3" perl -e 'alarm shift; exec @ARGV' "$4" xcodebuild test-without-building \
    -project ios/SnowlightFlickProof.xcodeproj -scheme FlickProof -destination "id=$UDID" -configuration Debug \
    -derivedDataPath "$RUNNER_TEMP/dd" "-only-testing:FlickProof/FlickProof/$2" > "out/$1$2.log" 2>&1
  echo "[$SECONDS s] $1 $2: $?"
  grep -E "error:|Test Case|PROOF .*(told|ear	the ear)" "out/$1$2.log" | cut -c1-300
  python3 proof/flick/read.py out "$1" > "out/$1read.txt" 2>&1
  head -c 60000 "out/$1read.txt"
}
if xcodebuild build-for-testing -project ios/SnowlightFlickProof.xcodeproj -scheme FlickProof -destination "id=$UDID" -configuration Debug \
  -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
  CODE_SIGNING_ALLOWED=NO -IDEBuildingContinueBuildingAfterErrors=YES > out/build.log 2>&1; then
  echo "[$SECONDS s] built"
  xcrun simctl bootstatus "$UDID" -b > /dev/null
  prove gate- testTheGate 4 600
else
  grep -E "error:" out/build.log | sort -u | head -90
  tail -20 out/build.log
fi
xcrun simctl shutdown "$UDID"
xcrun simctl delete "$UDID"
rm -rf "$RUNNER_TEMP/dd" ios/SnowlightFlickProof.xcodeproj ios/project-proof.yml

# The app's own test, on the app as it is.
export SIM_OS_PREFIX="iOS $PART." SIM_DEVICE="$PHONE"
sed -i '' -e 's/my-school) CLASSES="MySchoolTextTests"/my-school) CLASSES="MySchoolTextTests\/testLightMySchoolLoading"/' \
  -e 's/map) CLASSES="MapTextTests SchoolsTapTests"/map) CLASSES="MapTextTests SchoolsTapTests\/testAFlickUncoversDelete"/' \
  -e 's/^  "${ONLY\[@\]}" /  "${ONLY[@]}" -test-iterations 3 /' ios/tools/ui-test.sh
grep -nE "testLight|testAFlick|-test-iterations" ios/tools/ui-test.sh
"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project.yml || exit 1
xcodebuild -resolvePackageDependencies -project ios/Snowlight.xcodeproj -scheme Snowlight -clonedSourcePackagesDirPath "$RUNNER_TEMP/spm" > out/resolve.log 2>&1
bash ios/tools/ui-test.sh my-school > out/build2.log 2>&1
echo "[$SECONDS s] built: $?"
grep -E "error:|the UI tests of" out/build2.log | sort -u | head -40
ROUND=0
while [ $SECONDS -lt 5200 ]; do
  ROUND=$((ROUND + 1))
  LOAD=""
  for ((one = 0; one < HANDS * (ROUND % 2); one++)); do
    yes > /dev/null &
    LOAD="$LOAD $!"
  done
  rm -f /tmp/flick-heard.txt "$RUNNER_TEMP/ui-udid.txt" "$RUNNER_TEMP/xcodebuild-ui-test-map.log"
  echo 1 > "$RUNNER_TEMP/ui-ran.txt"
  perl -e 'alarm shift; exec @ARGV' 1200 bash ios/tools/ui-test.sh map > "out/round-$ROUND-job.log" 2>&1
  echo "[$SECONDS s] round $ROUND$([ -n "$LOAD" ] && echo ", kept busy"): $?"
  [ -n "$LOAD" ] && kill $LOAD
  cp "$RUNNER_TEMP/xcodebuild-ui-test-map.log" "out/round-$ROUND.log" 2>/dev/null
  cp /tmp/flick-heard.txt "out/round-$ROUND-heard.txt" 2>/dev/null
  python3 proof/flick/round.py out "$ROUND" | head -c 30000
  if [ -s "$RUNNER_TEMP/ui-udid.txt" ]; then
    xcrun simctl shutdown "$(cat "$RUNNER_TEMP/ui-udid.txt")"
    xcrun simctl delete "$(cat "$RUNNER_TEMP/ui-udid.txt")"
  fi
done
echo "[$SECONDS s] over"
