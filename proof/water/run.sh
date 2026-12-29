#!/bin/bash
# A try, on one branch only: the light's painter on this Mac's own graphics, from the code with the water (this tree) and from the
# code before it (was/). It judges nothing and ends well whatever it finds: what it found is in out/ and in the log.
set -uo pipefail
mkdir -p out/logs; OUT_DIR="$PWD/out"
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; sysctl -n hw.ncpu machdep.cpu.brand_string
LIGHTS="$PWD/proof/water/lights"; GROUND="$PWD/proof/water/ground"
KIT=ios/SnowlightKit/Sources/SnowlightKit

# How far a spot is drawn, for one of the measures alone: without the word it is the app's own.
sed -i '' 's/^    static let dropReach = 4\.3$/    static let dropReach: Double = Double(ProcessInfo.processInfo.environment["DROP_REACH"] ?? "") ?? 4.3/' ios/SnowlightCore/Sources/SnowlightCore/State/GlowWater.swift
grep -c DROP_REACH ios/SnowlightCore/Sources/SnowlightCore/State/GlowWater.swift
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

say "the black map, the light of both codes held against each other"
mkdir -p "$RUNNER_TEMP/night"
"$NOW" night "$LIGHTS" "$KIT/Map/Glow" "$RUNNER_TEMP/night/now" > "$OUT_DIR/night-now.txt" 2>&1
"$WAS" night "$LIGHTS" "was/$KIT/Map/Glow" "$RUNNER_TEMP/night/was" > "$OUT_DIR/night-was.txt" 2>&1
same=0; other=0
for one in "$RUNNER_TEMP"/night/was/*.raw; do
  name=$(basename "$one")
  if cmp -s "$one" "$RUNNER_TEMP/night/now/$name"; then same=$((same + 1)); else other=$((other + 1)); say "NOT THE SAME: $name, $(cmp -l "$one" "$RUNNER_TEMP/night/now/$name" 2>&1 | wc -l) numbers"; fi
done
say "NIGHT: $same pictures the same to the last bit, $other not; $(awk '{ sum += $4 } END { print sum }' "$OUT_DIR/night-now.txt") pixels of light"
rm -rf "$RUNNER_TEMP/night"

for word in 1 2; do
  "$NOW" programs "$KIT/Map/Glow" "now-$word"; "$WAS" programs "was/$KIT/Map/Glow" "was-$word"
done 2>&1 | grep PROGRAMS | tee -a "$OUT_DIR/said.txt"

say "what a frame costs, the codes by turns"
for round in 1 2 3 4; do
  "$WAS" time "$LIGHTS" "was/$KIT/Map/Glow" was
  "$NOW" time "$LIGHTS" "$KIT/Map/Glow" now
  DROP_REACH=3.8 "$NOW" time "$LIGHTS" "$KIT/Map/Glow" now-3.8
  DROP_REACH=3.4 "$NOW" time "$LIGHTS" "$KIT/Map/Glow" now-3.4
done 2>&1 | grep -E "TIME|NOT|REFUSED|SAY" > "$OUT_DIR/times.txt"
grep " storm " "$OUT_DIR/times.txt"
say "the end"
exit 0
