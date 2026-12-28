# The app as it is on the site's real files (a part of the script proof/dots/run.sh puts together; Tour/TourSights.swift is
# the app's side): the map with no school picked, so with no panel over it, at one place and zoom after the other, under
# made-up lights.
set +e
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }  # here too: a Mac has a program of that name
HOME_VIEW="36.794105,-95.858,2.291106"
# Made-up lights alone on the map, and marked on every picture: TEST LIGHTS, NOT REAL.
# (Functions and not one long $(...): a Mac's own bash takes the first ")" of a case for that one's end.)
lone_sights() {
  local z at
  for z in 2.29 3 4 5 5.5 6 7; do
    at="39.5,-98.5,$z"
    if [ "$z" = 2.29 ]; then at="39.0,-98.0,2.291106"; fi
    printf 'lone-%s:%s:lone+bare/' "$z" "$at"
    if [ "$z" != 6 ] && [ "$z" != 7 ]; then printf 'lone-%s-before:%s:lone+bare+before/' "$z" "$at"; fi
    printf 'empty-%s:%s:none+bare/' "$z" "$at"
  done
}
storm_sights() {
  local one name at
  for one in "z2.29 $HOME_VIEW both none chances before" "z2.7 38,-90,2.7" "z3 40.3,-81,3 both none chances" "z3.5 40.3,-81,3.5" "z4 40.3,-81,4 both none chances before" \
    "z4.5 40.3,-80,4.5" "z5 40.4,-79,5 both none chances" "z5.5 40.4,-78.6,5.5 both none chances" "z6 40.3,-78.4,6 chances" "z7 40.4,-79.9,7"; do
    name=${one%% *}; one=${one#* }; at=${one%% *}
    printf 'storm-%s:%s:storm/' "$name" "$at"
    if [[ "$one" == *both* ]]; then printf 'storm-%s-before:%s:storm+before/' "$name" "$at"; fi
    if [[ "$one" == *none* ]]; then printf 'none-%s:%s:none/' "$name" "$at"; fi
    if [[ "$one" == *chances* ]]; then printf 'chances-%s:%s:chances/' "$name" "$at"; fi
    if [[ "$one" == *before* ]]; then printf 'chances-%s-before:%s:chances+before/' "$name" "$at"; fi
  done
}
LONE=$(lone_sights)
STORM=$(storm_sights)
# Hair by hair round the zooms where one setting goes over to the next.
FINE=$(for z in 2.97 3.03 3.97 4.03 4.75 4.97 5.03 5.15 5.25 5.4 5.6 5.75 5.9 5.97 6.03; do printf 'fine-%s:40.4,-79,%s:storm/' "$z" "$z"; done)
PACE="pace:12:storm/pace:12:storm+before/pace:12:storm/pace:12:storm+before/pace:12:chances/pace:12:chances+before/pace:12:none/"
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
      echo "[$SECONDS s] $look $(tr '\n' ';' < "$dir/$n.txt")"
      touch "$dir/$n.go"
    fi
    n=$((n + 1))
  done
  cp "$dir"/pace-*.txt "$OUT_DIR/film/" 2>/dev/null
  say "$look: $n sights"
}
# The first sight of each look is only there to wait for: a phone that has just changed its look is slow with its first picture.
WARM="first:39.0,-98.0,2.291106:none+bare/"
sights dark "${WARM}${LONE}${STORM}${FINE}film:40:storm/film:40:storm+before/${PACE}"
sights light "${WARM}${LONE}${STORM}${FINE}"
