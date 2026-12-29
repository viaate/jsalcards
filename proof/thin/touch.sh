#!/bin/bash
# Does the compiling of the light's programs hold up the first finger on the map? (ios/UITests/FirstTouchTests.swift). It ends well
# whatever it finds: what it found is in out/ and in the log.
set -uo pipefail
mkdir -p out/touches; OUT_DIR="$PWD/out"
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }
bash ios/tools/get-xcodegen.sh && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project.yml || { say "NO PROJECT"; exit 0; }
xcodebuild -resolvePackageDependencies -project ios/Snowlight.xcodeproj -scheme Snowlight -clonedSourcePackagesDirPath "$RUNNER_TEMP/spm" > /dev/null 2>&1
# The app's own script, with this one class of tests in it and its simulator left up.
sed -e 's/^  my-school) CLASSES=.*/  my-school) CLASSES="FirstTouchTests" ;;/' -e '/^clean_up() {/,/^}/c\
clean_up() { echo "$UDID" > "$RUNNER_TEMP/touch-udid.txt"; }' ios/tools/ui-test.sh > ios/tools/ui-touch.sh
bash ios/tools/ui-touch.sh my-school > "$OUT_DIR/touch-ui.txt" 2>&1; say "the calm rounds ended with $?"
grep -E "error:|Test Case|ui-read tour" "$OUT_DIR/touch-ui.txt" | tail -30
UDID=$(cat "$RUNNER_TEMP/touch-udid.txt")
get() { local d; d=$(xcrun simctl get_app_container "$UDID" com.snowlightmap.app data) && cp "$d"/Documents/touches/*.txt "$OUT_DIR/touches/"; }
get
# The same with the machine busy, as with four simulators on it.
for n in 1 2 3 4 5 6; do yes > /dev/null & done
TEST_RUNNER_TOUCH_LOAD=busy perl -e 'alarm shift; exec @ARGV or die' 900 xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "id=$UDID" \
  -derivedDataPath "$RUNNER_TEMP/dd-ui" -clonedSourcePackagesDirPath "$RUNNER_TEMP/spm" -only-testing:SnowlightUITests/FirstTouchTests > "$OUT_DIR/touch-busy.txt" 2>&1
say "the busy rounds ended with $?"
kill $(jobs -p) 2>/dev/null
get
# What holds the main thread as the first finger moves the map: some more starts, each looked into by the system's own sampler.
mkdir -p "$OUT_DIR/samples"
(
  last=0; n=0
  while :; do
    pid=$(pgrep -f 'Snowlight.app/Snowlight$' | tail -1)
    if [ -n "$pid" ] && [ "$pid" != "$last" ]; then last=$pid; n=$((n + 1)); sample "$pid" 7 1 -mayDie -file "$OUT_DIR/samples/$n.txt" > /dev/null 2>&1; fi
    sleep 0.1
  done
) &
LOOK=$!
TEST_RUNNER_TOUCH_LOAD=sampled perl -e 'alarm shift; exec @ARGV or die' 600 xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight -destination "id=$UDID" \
  -derivedDataPath "$RUNNER_TEMP/dd-ui" -clonedSourcePackagesDirPath "$RUNNER_TEMP/spm" -only-testing:SnowlightUITests/FirstTouchTests > "$OUT_DIR/touch-sampled.txt" 2>&1
say "the sampled rounds ended with $?"
kill $LOOK 2>/dev/null
get
ls -la "$OUT_DIR/samples"
for f in "$OUT_DIR"/touches/*.txt; do echo "$(basename "$f" .txt): $(sed -n '3s/.*it: //p' "$f") | $(grep -m1 'finger is down' "$f") | $(grep -c 'a frame of the engine' "$f") long frames"; done | tee -a "$OUT_DIR/said.txt"
sysctl -n hw.ncpu machdep.cpu.brand_string
exit 0
