#!/bin/bash
# A try, on one branch only: the lights' pictures of the tour on a second phone. It judges nothing: what a check of the tour's says is
# in the log.
set -uo pipefail
mkdir -p out/logs; OUT_DIR="$PWD/out"
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; echo
bash ios/tools/get-xcodegen.sh && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project.yml || { say "NO PROJECT"; exit 0; }
code=0
BUILD_SET=debug bash ios/tools/build.sh > "$OUT_DIR/logs/build.txt" 2>&1 || code=$?
if [ $code != 0 ]; then say "NOT BUILT: build.sh ended with $code"; grep -E "error:" "$RUNNER_TEMP/xcodebuild.log" | sort -u | head -40; tail -30 "$OUT_DIR/logs/build.txt"; exit 0; fi
say "the app is built"
{
  sed '/^# The map list (TOUR_SET=map/,$d' ios/tools/tour.sh
  cat <<'MORE'
for mode in light dark; do
  shoot "$mode" "$mode-map-lights" map diff -tour.camera national -tour.lights storm -tour.dots shown
  shoot "$mode" "$mode-map-chance" map diff -tour.camera national -tour.lights chance
  shoot "$mode" "$mode-map-quiet" map diff -tour.camera national -tour.lights quiet
done
shoot light light-map-moved map diff -tour.camera state -tour.lights country
WORDS_OF=light-map-moved; shoot dark dark-map-moved map diff -tour.camera state -tour.lights country; WORDS_OF=""
status_bar_at "8:14"
for mode in light dark; do shoot "$mode" "$mode-myschool-map" myschool diff -tour.fixture tour-closed-next -tour.lights town; done
exit $FAILED
MORE
} > ios/tools/tour-water.sh
code=0
TOUR_SET=map bash ios/tools/tour-water.sh > "$OUT_DIR/logs/tour.txt" 2>&1 || code=$?
say "the pictures ended with $code"
grep -E "^::error|^::warning|graphics|programs" "$OUT_DIR/logs/tour.txt" | head -40
cp -R ios/out/full "$OUT_DIR/tour"; cp -R ios/out/words "$OUT_DIR/words"; cp -R ios/out/logs "$OUT_DIR/logs/app"
xcrun swiftc -O ios/tools/pixels.swift -o "$RUNNER_TEMP/pixels" && "$RUNNER_TEMP/pixels" ios/out/full 2>&1 | tee "$OUT_DIR/pixels.txt"
say "the end"
exit 0
