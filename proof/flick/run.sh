#!/bin/bash
# A try, on one branch only: run.sh 26 | 27. A finger that draws a saved school's row aside, in many ways, on that iOS (FlickProof.swift).
# What the app heard and what became of the row is in out/, and what each way came to is in the log. It judges nothing and ends well.
set -uo pipefail
PART=${1:?26 or 27}
PHONE="iPhone 17 Pro"
[ "$PART" = 27 ] && PHONE="iPhone 18 Pro"
mkdir -p out
OUT="$PWD/out"
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; sysctl -n hw.ncpu hw.memsize | tr '\n' ' '; echo
bash ios/tools/get-xcodegen.sh || exit 1
KIT=ios/SnowlightKit/Sources/SnowlightKit
cp proof/flick/FlickTry.swift "$KIT/Tour/FlickTry.swift"
python3 - "$KIT" <<'P' || exit 1
import sys
kit = sys.argv[1]
def put(name, old, new):
    text = open(kit + name).read()
    assert text.count(old) == 1, (name, text.count(old))
    open(kit + name, "w").write(text.replace(old, new))
put("/Shell/RootView.swift", "stand: maps.stand)).modifier(ReadsWindowDots())", "stand: maps.stand)).modifier(ReadsWindowDots()).modifier(FlickStage())")
put("/Settings/SavedSchools.swift", "        VStack(alignment: .leading, spacing: 0) {\n            heading\n", "        let _ = FlickTry.drawn(\"the list is drawn anew\")\n        VStack(alignment: .leading, spacing: 0) {\n            heading\n")
P
KIND=$(xcrun simctl list devicetypes -j | jq -r --arg d "$PHONE" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
SYSTEM=""
make() {  # make <name>
  local one made
  for one in $(xcrun simctl list runtimes -j | jq -r --arg s "iOS $PART" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
    made=$(xcrun simctl create "$1" "$KIND" "$one" 2>/dev/null) && { echo "$PHONE on $one" >&2; echo "$made"; return 0; }
  done
  return 1
}
UDID=$(make flick) || { xcrun simctl list runtimes; exit 1; }
xcrun simctl boot "$UDID"
cp proof/flick/project-proof.yml ios/
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || exit 1
if ! xcodebuild build-for-testing -project ios/SnowlightFlickProof.xcodeproj -scheme FlickProof -destination "id=$UDID" -configuration Debug \
  -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
  CODE_SIGNING_ALLOWED=NO -IDEBuildingContinueBuildingAfterErrors=YES > out/build.log 2>&1; then
  grep -E "error:" out/build.log | sort -u | head -90
  tail -20 out/build.log
  exit 1
fi
echo "[$SECONDS s] built"
xcrun simctl bootstatus "$UDID" -b > /dev/null
prove() {  # prove <mark> <test> <turns> <limit in seconds>
  TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$1" TEST_RUNNER_TURNS="$3" perl -e 'alarm shift; exec @ARGV' "$4" xcodebuild test-without-building \
    -project ios/SnowlightFlickProof.xcodeproj -scheme FlickProof -destination "id=$UDID" -configuration Debug \
    -derivedDataPath "$RUNNER_TEMP/dd" "-only-testing:FlickProof/FlickProof/$2" > "out/$1$2.log" 2>&1
  echo "[$SECONDS s] $1 $2: $?"
  grep -E "error:|Test Case|PROOF .*told" "out/$1$2.log" | cut -c1-300
}
prove idle- testTheSpeeds 0 1800
prove still- testTheStandstills 0 1500
# The Mac with too much to do: a second phone that starts the app's map over and over, and as many idle hands as make every turn late.
OTHER=$(make flick-other)
APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
xcrun simctl boot "$OTHER"
perl -e 'alarm shift; exec @ARGV' 240 xcrun simctl bootstatus "$OTHER" -b > /dev/null
xcrun simctl install "$OTHER" "$APP"
ID=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$APP/Info.plist")
(while true; do
  xcrun simctl launch --terminate-running-process "$OTHER" "$ID" -tour.name ui-load -tour.screen map -tour.camera national -tour.lights storm -tour.dots shown > /dev/null 2>&1
  sleep 4
done) &
LOAD=$!
for one in 1 2 3 4 5 6 7 8 9 10; do
  yes > /dev/null &
  LOAD="$LOAD $!"
done
prove busy- testMany 48 2100
kill $LOAD
python3 proof/flick/read.py out > out/read.txt 2>&1
tail -120 out/read.txt
