#!/bin/bash
# A try, on one branch only: the light's painter on this Mac's own graphics, from the code with the water (this tree) and from the
# code before it (was/). It fails where one number of the black map is another than before; of all else it judges nothing. What it found
# is in out/ and in the log.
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

say "the black map: each code's light, and held against the other's"
night() {  # night <a word> <the program> <its shaders>
  "$2" night "$LIGHTS" "$3" "$RUNNER_TEMP/night/$1" > "$OUT_DIR/night-$1.txt" 2>&1
}
held() { "$NOW" same "$RUNNER_TEMP/night/$1" "$RUNNER_TEMP/night/$2" "$1/$2" 2>&1 | grep SAME | tee -a "$OUT_DIR/said.txt"; }
mkdir -p "$RUNNER_TEMP/night"
night was "$WAS" "was/$KIT/Map/Glow"; night now "$NOW" "$KIT/Map/Glow"; held was now
JUDGED=$("$NOW" same "$RUNNER_TEMP/night/was" "$RUNNER_TEMP/night/now" judged | grep -c "SAME judged: 60 pictures the same to the last bit, 0 not")
night was-2 "$WAS" "was/$KIT/Map/Glow"; held was was-2; rm -rf "$RUNNER_TEMP/night/was-2"
night now-2 "$NOW" "$KIT/Map/Glow"; held was now-2; rm -rf "$RUNNER_TEMP/night/now-2"
# Why the water once changed it by 33 numbers: the two functions with one caller (alone), kept apart by a word (apart), and the old code's
# built in by a word (inside), which has to give what the new one's gave alone. And the old shaders whole with the water beside them,
# drawn by the code as it is now (whole): another number there would come from the code and not from the shaders.
for word in alone apart; do cp -R "$KIT/Map/Glow" "$RUNNER_TEMP/$word"; done
for word in inside whole; do cp -R "was/$KIT/Map/Glow" "$RUNNER_TEMP/$word"; done
python3 -I proof/water/texts.py "$RUNNER_TEMP" "$KIT/Map/Glow" | tee -a "$OUT_DIR/said.txt"
night alone "$NOW" "$RUNNER_TEMP/alone"; held was alone
night apart "$NOW" "$RUNNER_TEMP/apart"; held was apart
night inside "$WAS" "$RUNNER_TEMP/inside"; held was inside; held alone inside
night whole "$NOW" "$RUNNER_TEMP/whole"; held was whole; held now whole
rm -rf "$RUNNER_TEMP/night"

say "the programs themselves, as the compiler leaves them"
xcrun metal --version > "$OUT_DIR/logs/metal.txt" 2>&1 || { perl -e 'alarm shift; exec @ARGV' 900 xcodebuild -downloadComponent MetalToolchain >> "$OUT_DIR/logs/metal.txt" 2>&1; xcrun metal --version >> "$OUT_DIR/logs/metal.txt" 2>&1; }
tail -2 "$OUT_DIR/logs/metal.txt"
code() { cat "$2/numbers.msl" "$2/glow.msl" > "$RUNNER_TEMP/$1.metal"; xcrun metal -S -emit-llvm -o "$RUNNER_TEMP/$1.ll" "$RUNNER_TEMP/$1.metal" >> "$OUT_DIR/logs/metal.txt" 2>&1; }
code was "was/$KIT/Map/Glow"; code now "$KIT/Map/Glow"; code alone "$RUNNER_TEMP/alone"
if [ -s "$RUNNER_TEMP/was.ll" ]; then
  for word in now alone; do python3 -I proof/water/programs.py "$RUNNER_TEMP/was.ll" "$RUNNER_TEMP/$word.ll" "$word"; done | tee -a "$OUT_DIR/said.txt"
fi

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
[ "$JUDGED" = 1 ] || { say "THE BLACK MAP IS NOT THE SAME TO THE LAST BIT"; exit 1; }
exit 0
