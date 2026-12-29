#!/bin/bash
# A try, on one branch only: the light's painter on this Mac's own graphics, from the code with the water (this tree) and from the
# code before it (was/). It judges nothing and ends well whatever it finds: what it found is in out/ and in the log.
set -uo pipefail
mkdir -p out/logs; OUT_DIR="$PWD/out"
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; sysctl -n hw.ncpu machdep.cpu.brand_string
LIGHTS="$PWD/proof/water/lights"; GROUND="$PWD/proof/water/ground"
KIT=ios/SnowlightKit/Sources/SnowlightKit

cp -R proof/water/native was/native-tree
mkdir -p was/proof/water && mv was/native-tree was/proof/water/native
build() {  # build <the tree> <a word> [more words for the compiler]
  local tree=$1 word=$2; shift 2
  cp "$tree/$KIT/Map/GlowPainter.swift" "$tree/$KIT/Map/MapNames.swift" "$tree/$KIT/Net/DeviceClock.swift" "$tree/proof/water/native/Sources/native/"
  perl -e 'alarm shift; exec @ARGV or die' 1200 swift build -c release --package-path "$tree/proof/water/native" --scratch-path "$RUNNER_TEMP/native-$word" -Xswiftc -enable-testing ${1+"$@"} \
    > "$OUT_DIR/logs/build-$word.txt" 2>&1 || { say "NOT BUILT: $word"; grep error: "$OUT_DIR/logs/build-$word.txt" | sort -u | head -20; tail -5 "$OUT_DIR/logs/build-$word.txt"; return 1; }
  say "built: $word"
}
build . now -Xswiftc -DWATER; build was was
NOW="$RUNNER_TEMP/native-now/release/native"; WAS="$RUNNER_TEMP/native-was/release/native"

say "the water on pictures of the empty white map"
"$NOW" day "$LIGHTS" "$GROUND" "$KIT/Map/Glow" "$OUT_DIR/day" 2>&1 | tee -a "$OUT_DIR/said.txt"

say "the black map: each code's light twice, and held against the other's"
# The code before the water with one line of its shader as it is now: a light's strength without the day's factor, which is 1 by night.
cp -R "was/$KIT/Map/Glow" "$RUNNER_TEMP/one-line"
sed -i '' 's/ \* laid_flat(own\[id\], few);$/;/' "$RUNNER_TEMP/one-line/glow.msl"
diff "was/$KIT/Map/Glow/glow.msl" "$RUNNER_TEMP/one-line/glow.msl" | tee -a "$OUT_DIR/said.txt"
night() {  # night <a word> <the program> <its shaders>
  "$2" night "$LIGHTS" "$3" "$RUNNER_TEMP/night/$1" > "$OUT_DIR/night-$1.txt" 2>&1
}
held() { "$NOW" same "$RUNNER_TEMP/night/$1" "$RUNNER_TEMP/night/$2" "$1/$2" 2>&1 | grep SAME | tee -a "$OUT_DIR/said.txt"; }
mkdir -p "$RUNNER_TEMP/night"
night was "$WAS" "was/$KIT/Map/Glow"; night now "$NOW" "$KIT/Map/Glow"; held was now
for round in 2 3; do
  night "was-$round" "$WAS" "was/$KIT/Map/Glow"; held was "was-$round"; rm -rf "$RUNNER_TEMP/night/was-$round"
  night "now-$round" "$NOW" "$KIT/Map/Glow"; held now "now-$round"; held was "now-$round"; rm -rf "$RUNNER_TEMP/night/now-$round"
done
night line "$WAS" "$RUNNER_TEMP/one-line"; held was line; held now line
rm -rf "$RUNNER_TEMP/night"

for word in 1 2; do
  "$NOW" programs "$KIT/Map/Glow" "now-$word"; "$WAS" programs "was/$KIT/Map/Glow" "was-$word"
done 2>&1 | grep PROGRAMS | tee -a "$OUT_DIR/said.txt"

say "what a frame costs, the codes by turns"
for round in 1 2 3 4; do
  "$WAS" time "$LIGHTS" "was/$KIT/Map/Glow" was
  "$NOW" time "$LIGHTS" "$KIT/Map/Glow" now
done 2>&1 | grep -E "TIME|NOT|REFUSED|SAY" > "$OUT_DIR/times.txt"
grep " storm " "$OUT_DIR/times.txt"
say "the end"
exit 0
