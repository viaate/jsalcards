# The app as it is on the site's real files (a part of the script proof/thin/run.sh puts together; Tour/TourSights.swift is
# the app's side): the map with no school picked, at one place and zoom after the other, under made-up lights. The places and
# the zooms are those of the website's own pictures they are held against.
set +e
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }  # here too: a Mac has a program of that name
# Made-up lights alone on the map, and marked on every picture: TEST LIGHTS, NOT REAL.
# (Functions and not one long $(...): a Mac's own bash takes the first ")" of a case for that one's end.)
all_sights() {
  local kind at z as
  for at in 37.7,-95.8,2.3 40.6,-84,2.6 41,-83,3 41.5,-82,4 41.5,-82,5 41.5,-82,6 41.5,-82,7; do
    z=${at##*,}
    printf 'empty-z%s:%s:none/' "$z" "$at"
    for kind in t12 t60 t291 t1000 storm s1000 s2000 lone; do
      case "$kind $z" in s1000*7|s2000*7|t12*[567]|t60*[567]|lone*2.6|lone*5) continue ;; esac
      printf '%s-z%s:%s:%s/' "$kind" "$z" "$at" "$kind"
      case "$kind" in t60|t291|storm) printf '%s-was-z%s:%s:%s+site/' "$kind" "$z" "$at" "$kind" ;; esac
    done
  done
  # From dot to the light's own point, a group far from a storm, and a town alone.
  for z in 6.5 7 7.5 8 8.3 8.6; do printf 't291-z%s:41.5,-82,%s:t291/lone-z%s:44.978,-93.265,%s:lone/pair-z%s:41.35,-81.55,%s:t291/empty-pair%s:41.35,-81.55,%s:none/' "$z" "$z" "$z" "$z" "$z" "$z" "$z" "$z"; done
  for z in 2.3 3; do printf 'beside-z%s:41,-95.8,%s:t6351/town-z%s:42,-90,%s:town/' "$z" "$z" "$z" "$z"; done
  for kind in t12 t60 t291 t1000 storm; do printf 'app-%s:39.0,-96.0,2.3:%s+app/' "$kind" "$kind"; done
  printf 'app-t291-was:39.0,-96.0,2.3:t291+app+site/'
}
ALL=$(all_sights)
PACE="pace:14:t291/pace:14:t291+site/pace:14:storm/pace:14:storm+site/pace:14:none/"
lights_in() { local d; d="$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)/Documents/lights"; mkdir -p "$d"; cp proof/thin/lights/*.txt "$d/"; }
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
  lights_in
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
sights dark "${WARM}${ALL}${PACE}"
sights light "${WARM}${ALL}${PACE}"
grep -h "the graphics\|programs took\|lights are" "$LOGS"/*.err | sort | uniq -c | sort -rn | head -30 | tee -a "$OUT_DIR/said.txt"
