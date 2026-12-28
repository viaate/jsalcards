# The app as it is on the site's real files (a part of the script proof/dots/run.sh puts together; Tour/TourSights.swift is
# the app's side): the map with no school picked, so with no panel over it, at one place and zoom after the other.
set +e
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }  # here too: a Mac has a program of that name
NY="40.71,-74.01"; CHICAGO="41.88,-87.63"; BUFFALO="42.89,-78.88"
both() { printf '%s:%s/%s-bare:%s:bare/' "$1" "$2" "$1" "$2"; }  # both <name> <camera>: with the plain dots and without
MAIN=$(
  both country home
  for z in 5 5.25 5.5 6 6.5 7 8 9 9.5 10; do both "new-york-$z" "$NY,$z"; done
  for z in 6 7 9; do both "chicago-$z" "$CHICAGO,$z"; done
  both buffalo-7 "$BUFFALO,7"
)
FINE=$(
  for z in 4.9 5.05 5.1 5.15 5.2 5.3 5.35 5.4 5.45 5.6 5.75 5.9 5.97 6.03 6.1 6.25 6.75 6.97 7.03 7.5 7.97 8.03 8.5 8.97 9.03 9.1 9.15 9.2 9.25 9.3 9.4 9.45 9.55; do
    printf 'fine-%s:%s/' "$z" "$NY,$z"
  done
)
# Last of all, and marked on the picture: made-up lights over the plain dots.
LIT=$(for z in 5.5 6 7 8 9 9.5 10; do printf 'lit-%s:%s:lit/' "$z" "$NY,$z"; done)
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
  local look=$1 list=$2 dir n=0 i limit name entry pid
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
      xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$OUT_DIR/film/$look.mov" > "$OUT_DIR/film/$look.log" 2>&1 &
      pid=$!
      sleep 4
      touch "$dir/$n.go"
      i=0
      while [ ! -f "$dir/film-done.txt" ] && [ $i -lt 480 ]; do sleep 0.25; i=$((i + 1)); done
      sleep 1
      kill -INT $pid; wait $pid
      cp "$dir/film-done.txt" "$OUT_DIR/film/$look.txt" 2>/dev/null || say "the film's way was not told ($look)"
      say "filmed $look: $(ls -l "$OUT_DIR/film/$look.mov" 2>/dev/null | awk '{print $5}') bytes"
    else
      snap "$OUT_DIR/real/$look/$name.png"
      without_notice "$OUT_DIR/real/$look/$name.png" "$name" xcrun simctl io "$UDID" screenshot --type=png "$OUT_DIR/real/$look/$name.png"
      cp "$dir/$n.txt" "$OUT_DIR/real/$look/$name.txt"
      echo "[$SECONDS s] $look $(tr '\n' ';' < "$dir/$n.txt")"
      touch "$dir/$n.go"
    fi
    n=$((n + 1))
  done
  grep -E "every school's dot is on the map|the dots' layer" "$LOGS/real-$look.err" | tee -a "$OUT_DIR/said.txt"
  say "$look: $n sights"
}
sights dark "${MAIN}film:36/${FINE}${LIT}"
sights light "${MAIN}film:36/${FINE}${LIT}"
if command -v ffmpeg > /dev/null 2>&1; then
  ffmpeg -v error -y -i "$OUT_DIR/film/dark.mov" -vf "fps=1/3" "$OUT_DIR/film/dark-%02d.png" && say "the film is cut into $(ls "$OUT_DIR/film" | grep -c png) pictures"
else
  say "no ffmpeg here: the film is uploaded whole"
fi
