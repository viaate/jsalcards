# The app as it is on the site's real files (a part of the script proof/dots/run.sh puts together; Tour/TourSights.swift is
# the app's side): the map with no school picked, at one place and zoom after the other, under made-up lights. The places and
# the zooms are those of the website's own pictures they are held against.
set +e
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }  # here too: a Mac has a program of that name
# Made-up lights alone on the map, and marked on every picture: TEST LIGHTS, NOT REAL.
# (Functions and not one long $(...): a Mac's own bash takes the first ")" of a case for that one's end.)
ZOOMS="2.3 3 4 5 6 7 9 11 13"
place_of() {
  case $1 in
    storm|chances|both) echo "40.44,-79.99" ;;
    town) echo "44.95,-93.09" ;;
    lone) echo "44.978,-93.265" ;;
  esac
}
all_sights() {
  local kind z at
  for kind in storm town lone; do
    at=$(place_of $kind)
    for z in $ZOOMS; do
      printf 'empty-%s-z%s:%s,%s:none/' "$kind" "$z" "$at" "$z"
      printf '%s-z%s:%s,%s:%s/' "$kind" "$z" "$at" "$z" "$kind"
      printf '%s-z%s-before:%s,%s:%s+before/' "$kind" "$z" "$at" "$z" "$kind"
    done
  done
  at=$(place_of chances)
  for z in 2.3 3 4 5 6 7 9 11; do printf 'chances-z%s:%s,%s:chances/' "$z" "$at" "$z"; done
  for z in 2.3 4 6 9 11; do printf 'chances-z%s-before:%s,%s:chances+before/' "$z" "$at" "$z"; done
  for z in 2.3 4 6 9; do printf 'both-z%s:%s,%s:both/' "$z" "$at" "$z"; done
  # With all that the app has over its map, as a person sees it.
  printf 'app-storm:39.0,-96.0,2.3:storm+app/app-storm-before:39.0,-96.0,2.3:storm+app+before/app-chances:39.0,-96.0,2.3:chances+app/app-storm-near:40.44,-79.99,5:storm+app/app-lone:39.0,-96.0,2.3:lone+app/'
}
ALL=$(all_sights)
PACE="pace:14:storm/pace:14:storm+before/pace:14:storm/pace:14:storm+before/pace:14:chances/pace:14:chances+before/pace:14:chances/pace:14:chances+before/pace:14:both/pace:14:none/pace:14:none/"
snap() {  # snap <file>: until two in a row are the same
  local again=0
  xcrun simctl io "$UDID" screenshot --type=png "$1" > /dev/null 2>&1
  while [ $again -lt 5 ]; do
    again=$((again + 1))
    sleep 0.4
    xcrun simctl io "$UDID" screenshot --type=png "$1.next" > /dev/null 2>&1
    if cmp -s "$1" "$1.next"; then break; fi
    mv "$1.next" "$1"
  done
  rm -f "$1.next"
}
sights() {  # sights <dark|light> <list>
  local look=$1 list=$2 dir n=0 i limit name entry pid film
  xcrun simctl ui "$UDID" appearance "$look"
  dir="$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)/Documents/sights"
  rm -rf "$dir"
  xcrun simctl launch --terminate-running-process --stdout="$LOGS/real-$look.out" --stderr="$LOGS/real-$look.err" "$UDID" "$BUNDLE" \
    -schools.later YES -tour.sights "$list" || say "the app did not start ($look)"
  local all=() rest="$list"
  while [ -n "$rest" ]; do all+=("${rest%%/*}"); rest=${rest#*/}; done
  for entry in "${all[@]}"; do
    i=0
    limit=360; if [ $n = 0 ]; then limit=1000; fi
    while [ ! -f "$dir/$n.txt" ] && [ $i -lt $limit ]; do sleep 0.25; i=$((i + 1)); done
    if [ ! -f "$dir/$n.txt" ]; then
      say "NEVER READY: $look ${entry%%:*}"
      xcrun simctl io "$UDID" screenshot --type=png "$OUT_DIR/real/$look/never-${entry%%:*}.png" > /dev/null 2>&1
      tail -30 "$LOGS/real-$look.err"
      return 0
    fi
    name=$(head -1 "$dir/$n.txt")
    if [ "$name" = film ]; then
      film=""; if [[ "$entry" == *before* ]]; then film="-before"; fi
      rm -f "$dir/film-done.txt"
      xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$OUT_DIR/film/$look$film.mov" > "$OUT_DIR/film/$look$film.log" 2>&1 &
      pid=$!
      sleep 4
      touch "$dir/$n.go"
      i=0
      while [ ! -f "$dir/film-done.txt" ] && [ $i -lt 480 ]; do sleep 0.25; i=$((i + 1)); done
      sleep 1
      kill -INT $pid; wait $pid
      cp "$dir/film-done.txt" "$OUT_DIR/film/$look$film.txt" 2>/dev/null || say "the film's way was not told ($look$film)"
      say "filmed $look$film: $(ls -l "$OUT_DIR/film/$look$film.mov" 2>/dev/null | awk '{print $5}') bytes"
    else
      snap "$OUT_DIR/real/$look/$name.png"
      without_notice "$OUT_DIR/real/$look/$name.png" "$name" xcrun simctl io "$UDID" screenshot --type=png "$OUT_DIR/real/$look/$name.png"
      cp "$dir/$n.txt" "$OUT_DIR/real/$look/$name.txt"
      # What the app takes of the memory now: it is a program of this Mac like any other.
      pid=$(xcrun simctl spawn "$UDID" launchctl list 2>/dev/null | awk -v b="$BUNDLE" 'index($3, b) { print $1; exit }')
      case "$name" in *z4*|*z9*|*z11*) echo "$look $name $(footprint -p "$pid" 2>/dev/null | awk '/phys_footprint:/ { print $2, $3; exit }') resident $(ps -o rss= -p "$pid" 2>/dev/null) KB" >> "$OUT_DIR/memory.txt" ;; esac
      echo "[$SECONDS s] $look $(tr '\n' ';' < "$dir/$n.txt")"
      touch "$dir/$n.go"
    fi
    n=$((n + 1))
  done
  local one
  for one in "$dir"/pace-*.txt; do cp "$one" "$OUT_DIR/film/$look-$(basename "$one")"; echo "$look $(basename "$one")"; sed -n 1,8p "$one"; done
  say "$look: $n sights"
}
# The first sight of each look is only there to wait for: a phone that has just changed its look is slow with its first picture.
WARM="first:39.0,-96.0,2.3:none/"
if [ -n "${ONLY:-}" ]; then ALL="$ONLY"; fi
sights dark "${WARM}${ALL}film:30:storm/film:30:storm+before/${PACE}"
sights light "${WARM}${ALL}film:30:storm/film:30:storm+before/${PACE}"

# What happens to a map with lights on it: another look, the app put away and back, another size, no pictures left; and a phone
# whose graphics refuse the light.
wait_for() {  # wait_for <number>
  local i=0
  while [ ! -f "$DIR/$1.txt" ] && [ $i -lt 1000 ]; do sleep 0.25; i=$((i + 1)); done
  [ -f "$DIR/$1.txt" ] || { say "NEVER READY: turn $1"; tail -30 "$LOGS/turns.err"; return 1; }
}
turns() {
  local at="40.44,-79.99,4"
  mkdir -p "$OUT_DIR/real/turns"
  xcrun simctl ui "$UDID" appearance dark
  DIR="$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)/Documents/sights"; rm -rf "$DIR"
  xcrun simctl launch --terminate-running-process --stdout="$LOGS/turns.out" --stderr="$LOGS/turns.err" "$UDID" "$BUNDLE" -schools.later YES \
    -tour.sights "one:$at:storm/two:$at:storm+narrow/three:$at:storm/four:$at:storm+rest/five:$at:storm+before/six:$at:storm/"
  wait_for 0 || return 0; snap "$OUT_DIR/real/turns/1-dark.png"
  xcrun simctl ui "$UDID" appearance light; sleep 6; snap "$OUT_DIR/real/turns/2-turned-light.png"
  xcrun simctl ui "$UDID" appearance dark; sleep 6; snap "$OUT_DIR/real/turns/3-dark-again.png"
  xcrun simctl launch "$UDID" com.apple.Preferences > /dev/null 2>&1; sleep 5
  xcrun simctl launch "$UDID" "$BUNDLE" > /dev/null 2>&1; sleep 5; snap "$OUT_DIR/real/turns/4-back-in-front.png"
  touch "$DIR/0.go"
  local n=1 name
  for name in 5-narrow 6-wide-again 7-pictures-given-back 8-circles 9-light-again; do
    wait_for $n || return 0
    snap "$OUT_DIR/real/turns/$name.png"; cp "$DIR/$n.txt" "$OUT_DIR/real/turns/$name.txt"; touch "$DIR/$n.go"; n=$((n + 1))
  done
  rm -rf "$DIR"
  xcrun simctl launch --terminate-running-process --stdout="$LOGS/refused.out" --stderr="$LOGS/refused.err" "$UDID" "$BUNDLE" -schools.later YES \
    -tour.refuse YES -tour.sights "one:$at:storm/"
  wait_for 0 || return 0
  snap "$OUT_DIR/real/turns/10-refused.png"; cp "$DIR/0.txt" "$OUT_DIR/real/turns/10-refused.txt"
  say "the turns are done"
}
turns
grep -h "the graphics\|programs took\|lights are" "$LOGS"/*.err | sort | uniq -c | sort -rn | head -30 | tee -a "$OUT_DIR/said.txt"
