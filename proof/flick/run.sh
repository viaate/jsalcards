#!/bin/bash
# A try, on one branch only: run.sh 26 | 27. The app's own tests that draw a saved school's row aside (SchoolsTapTests), as they are, many
# times over on that iOS: on a Mac at rest, with an app that stands still under the finger, on a Mac with too much to do; and once with a
# row that has no Delete, where the test has to fail. What the app heard of each finger is in the log. It judges nothing and ends well.
set -uo pipefail
PART=${1:?26 or 27}
PHONE="iPhone 17 Pro"
HANDS=10
[ "$PART" = 27 ] && PHONE="iPhone 18 Pro" && HANDS=3
mkdir -p out
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; sysctl -n hw.ncpu hw.memsize | tr '\n' ' '; echo
bash ios/tools/get-xcodegen.sh || exit 1
KIT=ios/SnowlightKit/Sources/SnowlightKit
cp proof/flick/FlickTry.swift "$KIT/Tour/FlickTry.swift"
rm -f /tmp/flick-try
python3 - "$KIT" <<'P' || exit 1
import sys
kit = sys.argv[1]
def put(name, old, new):
    text = open(kit + name).read()
    assert text.count(old) == 1, (name, text.count(old))
    open(kit + name, "w").write(text.replace(old, new))
put("/Tour/TourFinger.swift", "with event: UIEvent) {\n        if let touch = touches.first {\n", "with event: UIEvent) {\n        FlickTry.hold(isDown: true)\n        if let touch = touches.first {\n")
put("/Tour/TourFinger.swift", "with event: UIEvent) {\n        if let touch = touches.first, let from", "with event: UIEvent) {\n        FlickTry.hold(isDown: false)\n        if let touch = touches.first, let from")
put("/Settings/SavedSchools.swift", "                    .listRowBackground(onGlass ? Color.clear : Color.token(.page))\n                }\n                .onMove {", "                    .listRowBackground(onGlass ? Color.clear : Color.token(.page))\n                    .deleteDisabled(FlickTry.keeps)\n                }\n                .onMove {")
P
KIND=$(xcrun simctl list devicetypes -j | jq -r --arg d "$PHONE" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
make() {  # make <name>
  local one made
  for one in $(xcrun simctl list runtimes -j | jq -r --arg s "iOS $PART" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
    made=$(xcrun simctl create "$1" "$KIND" "$one" 2>/dev/null) && { echo "$PHONE on $one" >&2; echo "$made"; return 0; }
  done
  return 1
}
UDID=$(make flick) || { xcrun simctl list runtimes; exit 1; }
xcrun simctl boot "$UDID"
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate) || exit 1
if ! xcodebuild build-for-testing -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "id=$UDID" -configuration Debug \
  -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
  CODE_SIGNING_ALLOWED=NO -IDEBuildingContinueBuildingAfterErrors=YES > out/build.log 2>&1; then
  grep -E "error:" out/build.log | sort -u | head -90
  tail -20 out/build.log
  exit 1
fi
echo "[$SECONDS s] built"
xcrun simctl bootstatus "$UDID" -b > /dev/null
prove() {  # prove <name> <what is asked of the app, or nothing> <times> <limit in seconds> <test>...
  local name=$1 asks=$2 times=$3 limit=$4 one only=()
  shift 4
  for one in "$@"; do only+=("-only-testing:SnowlightUITests/SchoolsTapTests/$one"); done
  rm -f /tmp/flick-try
  [ -n "$asks" ] && echo "$asks" > /tmp/flick-try
  NSUnbufferedIO=YES perl -e 'alarm shift; exec @ARGV' "$limit" xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight \
    -destination "id=$UDID" -configuration Debug -derivedDataPath "$RUNNER_TEMP/dd" "${only[@]}" -test-iterations "$times" \
    -resultBundlePath "$RUNNER_TEMP/$name.xcresult" > "out/$name.log" 2>&1
  echo "[$SECONDS s] $name, ended with $?: $(grep -cE "^Test Case .* passed" "out/$name.log") passed, $(grep -cE "^Test Case .* failed" "out/$name.log") failed"
  grep -E "error:|the app heard" "out/$name.log" | sed "s/^/$name | /" | cut -c1-260
  rm -f /tmp/flick-try
}
FLICK=testAFlickUncoversDelete
prove rest "" 8 800 $FLICK
prove must-fail "keeps 0" 2 500 $FLICK
prove slow-finger "" 3 900 testSavedSchoolsInSettings testASchoolThatIsNoLongerListed
prove still-once "once 2000" 8 900 $FLICK
prove still-each "each 400" 8 1100 $FLICK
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
for one in $(seq 1 $HANDS); do
  yes > /dev/null &
  LOAD="$LOAD $!"
done
prove busy "" 20 1700 $FLICK
prove busy-slow-finger "" 4 1000 testSavedSchoolsInSettings testASchoolThatIsNoLongerListed
kill $LOAD
find "$HOME/Library/Logs/DiagnosticReports" -name "Snowlight*" -print -exec cp {} out/ \;
echo "[$SECONDS s] over"
