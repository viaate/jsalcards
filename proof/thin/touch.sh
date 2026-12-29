#!/bin/bash
# What holds the main thread as the first finger moves the map (ios/UITests/FirstTouchTests.swift, looked into by the system's own sampler),
# and how often the app's own test of a finger on the map holds with the machine busy. It ends well whatever it finds: what it found is in
# out/ and in the log.
set -uo pipefail
mkdir -p out/touches out/samples; OUT_DIR="$PWD/out"
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }
bash ios/tools/get-xcodegen.sh && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project.yml || { say "NO PROJECT"; exit 0; }
xcodebuild -resolvePackageDependencies -project ios/Snowlight.xcodeproj -scheme Snowlight -clonedSourcePackagesDirPath "$RUNNER_TEMP/spm" > /dev/null 2>&1
# From here on: three seconds after a start its first work is done, and the finger comes some two seconds later.
(
  last=0; n=0
  while :; do
    pid=$(pgrep -x Snowlight | tail -1)
    if [ -n "$pid" ] && [ "$pid" != "$last" ]; then
      last=$pid; n=$((n + 1)); sleep 3
      sample "$pid" 5 1 -mayDie -file "$OUT_DIR/samples/$n.txt" >> "$OUT_DIR/samples/said.txt" 2>&1
    fi
    sleep 0.1
  done
) &
LOOK=$!
# The app's own script, with this one class of tests in it and its simulator left up.
sed -e 's/^  my-school) CLASSES=.*/  my-school) CLASSES="FirstTouchTests" ;;/' -e '/^clean_up() {/,/^}/c\
clean_up() { echo "$UDID" > "$RUNNER_TEMP/touch-udid.txt"; }' ios/tools/ui-test.sh > ios/tools/ui-touch.sh
bash ios/tools/ui-touch.sh my-school > "$OUT_DIR/touch-ui.txt" 2>&1; say "the sampled rounds ended with $?"
kill $LOOK 2>/dev/null
grep -E "error:|Test Case" "$OUT_DIR/touch-ui.txt" | tail -10
UDID=$(cat "$RUNNER_TEMP/touch-udid.txt")
get() { local d; d=$(xcrun simctl get_app_container "$UDID" com.snowlightmap.app data) && cp "$d"/Documents/touches/*.txt "$OUT_DIR/touches/"; }
get
ls -la "$OUT_DIR/samples" | tee -a "$OUT_DIR/said.txt"
# The app's own test, again and again: calm, and with six other programs that keep every core busy, as with four simulators on it.
again() {  # again <calm|busy> <times>
  perl -e 'alarm shift; exec @ARGV or die' 1100 xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "id=$UDID" \
    -derivedDataPath "$RUNNER_TEMP/dd-ui" -clonedSourcePackagesDirPath "$RUNNER_TEMP/spm" -test-iterations "$2" \
    -only-testing:SnowlightUITests/MapMoveTests/testAFingerOnTheMapMovesTheMapAndTheButtonTakesItBack > "$OUT_DIR/finger-$1.txt" 2>&1
  say "a finger on the map, $1: ended with $?; held $(grep -c "^Test Case.*passed" "$OUT_DIR/finger-$1.txt"), failed $(grep -c "^Test Case.*failed" "$OUT_DIR/finger-$1.txt")"
  grep "error:" "$OUT_DIR/finger-$1.txt" | sort | uniq -c | head -8 | tee -a "$OUT_DIR/said.txt"
}
again calm 4
for n in 1 2 3 4 5 6; do yes > /dev/null & done
again busy 12
kill $(jobs -p) 2>/dev/null
for f in "$OUT_DIR"/touches/*.txt; do echo "$(basename "$f" .txt): $(sed -n '3s/.*it: //p' "$f") | $(grep -m1 'finger is down' "$f") | $(grep -c 'a frame of the engine' "$f") long frames"; done | tee -a "$OUT_DIR/said.txt"
sysctl -n hw.ncpu machdep.cpu.brand_string
exit 0
