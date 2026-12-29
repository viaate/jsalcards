#!/bin/bash
# A try, on one branch only: does the app build, and what do its lights look like on the site's real places, one place and zoom
# after the other. All that comes of it is in out/ and in the log. It judges nothing and ends well whatever it finds.
set -uo pipefail
mkdir -p out/logs out/real/dark out/real/light out/film
OUT_DIR="$PWD/out"; export OUT_DIR
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; echo
xcrun simctl list runtimes | grep -i ios

# The phone: the one the tour's points were measured on, on the newest iOS that is here.
SIM_DEVICE=""
for pair in "iPhone 17 Pro|iOS 27." "iPhone 18 Pro|iOS 27." "iPhone 17 Pro|iOS 26."; do
  kind=$(xcrun simctl list devicetypes -j | jq -r --arg d "${pair%|*}" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
  [ -n "$kind" ] || continue
  for one in $(xcrun simctl list runtimes -j | jq -r --arg s "${pair#*|}" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
    if made=$(xcrun simctl create dots-look "$kind" "$one" 2>/dev/null); then
      xcrun simctl delete "$made"
      SIM_DEVICE=${pair%|*}; SIM_OS_PREFIX=${pair#*|}
      say "the phone: $SIM_DEVICE on $one"
      break 2
    fi
  done
done
[ -n "$SIM_DEVICE" ] || { say "NO PHONE could be made here"; exit 0; }
export SIM_DEVICE SIM_OS_PREFIX

bash ios/tools/get-xcodegen.sh || { say "NO XcodeGen"; exit 0; }
"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project.yml || { say "NO PROJECT"; exit 0; }
code=0
BUILD_SET=debug bash ios/tools/build.sh > "$OUT_DIR/logs/build.txt" 2>&1 || code=$?
gzip -c "$RUNNER_TEMP/xcodebuild.log" > "$OUT_DIR/logs/xcodebuild.log.gz"
if [ $code = 0 ]; then say "THE APP BUILDS (Debug, for the simulator)"; else say "NOT BUILT: build.sh ended with $code"; fi
grep -E "error:" "$RUNNER_TEMP/xcodebuild.log" | sort -u | head -60 | tee -a "$OUT_DIR/said.txt"
grep -E "warning: " "$RUNNER_TEMP/xcodebuild.log" | grep -E "/ios/(App|SnowlightKit|SnowlightCore)/" | sort -u | head -30
if [ $code != 0 ]; then tail -30 "$OUT_DIR/logs/build.txt"; exit 0; fi
if xcrun swiftc -O ios/tools/pixels.swift -o "$RUNNER_TEMP/pixels" 2>&1 | tail -20; then say "pixels.swift builds"; else say "NOT BUILT: pixels.swift"; fi

# One simulator for all: the tour's own beginning (its phone and its functions), then the real map, then the tour's
# pictures that belong to the lights, word for word as tour.sh has them.
{
  sed '/^# The map list (TOUR_SET=map/,$d' ios/tools/tour.sh
  cat proof/thin/real.sh
  echo 'if [ "$TOUR_SET" = map ]; then'
  sed -n '/^  # The live map (R36), in both looks/,/^  # What a school.s page says that is open/p' ios/tools/tour.sh
  echo 'fi'
  echo 'exit $FAILED'
} > ios/tools/tour-dots.sh
code=0
TOUR_SET=map bash ios/tools/tour-dots.sh 2>&1 | tee "$OUT_DIR/logs/tour.txt" || code=$?
say "the pictures ended with $code (0: every check of the tour's lights pictures held)"
grep -E "^::error" "$OUT_DIR/logs/tour.txt" | tee -a "$OUT_DIR/said.txt"
cp -R ios/out/full "$OUT_DIR/tour"; cp -R ios/out/words "$OUT_DIR/words"; cp -R ios/out/logs "$OUT_DIR/logs/app"
code=0
"$RUNNER_TEMP/pixels" ios/out/full > "$OUT_DIR/pixels.txt" 2>&1 || code=$?
say "the points of the tour's lights pictures ended with $code (0: all hold)"
cat "$OUT_DIR/pixels.txt"

say "the app's painter on the Mac's own graphics"
bash proof/thin/native.sh
cat "$OUT_DIR/native/programs.txt" >> "$OUT_DIR/said.txt"
grep -E "graphics:|REFUSED|NOT|ms, 95|the pictures|SAY" "$OUT_DIR/native/said.txt" >> "$OUT_DIR/said.txt"

code=0
perl -e 'alarm shift; exec @ARGV or die' 1200 swift test --package-path ios/SnowlightCore --filter 'Glow|MapLiveTests|MapTapTests' > "$OUT_DIR/logs/core.txt" 2>&1 || code=$?
say "the core tests of the lights, the dots and the taps ended with $code"
grep -E "error:|Executed|Test run with|failed" "$OUT_DIR/logs/core.txt" | head -20
say "the end"
exit 0
