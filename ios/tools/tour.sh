#!/bin/bash
# The picture tour: one picture per screen, taken from the real simulator screen, in light
# and in dark.
#
# For each picture the app is started with launch arguments that name the screen and the
# picture. The app (debug builds only) shows that screen and then writes the words of the
# screen's model to a file in its own Documents folder. This script waits for that file,
# takes the picture, prints the words and compares them with ios/tools/tour-words/.
#
# What the words file is: every string the screen's model offers the view. It is not a
# reading of the screen.
#
# The last picture is the machine probe. It has no words: its file holds two facts about
# the machine it ran on, so it is printed and never compared.
#
# TOUR_SET=map (the map job, M3): the map's pictures alone, on the iPhone, with no Duo leg.
# TOUR_SET=ipad (the map job, after that list): every screen once on an iPad, where an iPhone app runs
# in a window of a phone's size (tools/ipad.sh says which iPad), with no Duo leg.
# Unset: M0a's and M1's pictures, as below.
#
# DUO=0 (the xcode-27 job, M3 cut (3)): no Duo leg; the iPhone Duo's tour runs in the duo
# job of its own (tools/duo.sh), and the iPhone's tour here keeps its own deadline of 1450 s.
# Unset: the Duo's leg first on the iOS 27 leg, as below.
#
# A map picture (M3 2.4 item 1) also has a facts file, Documents/tour/<picture>.facts.txt,
# which the app writes before its words file: it is copied to ios/out/words/, printed,
# uploaded with the small pictures and checked (check_facts below), and never compared with
# a committed file.
#
# Bash 3.2 on macOS: no associative arrays, no mapfile.
set -euo pipefail
TOUR_SET=${TOUR_SET:-}
case "$TOUR_SET" in
  ''|map|ipad) ;;
  *) echo "::error::TOUR_SET must be unset, map or ipad, not '$TOUR_SET'."; exit 1 ;;
esac
DUO=${DUO:-}
case "$DUO" in
  ''|0) ;;
  *) echo "::error::DUO must be unset or 0, not '$DUO'."; exit 1 ;;
esac
BUNDLE=com.snowlightmap.app
APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
OUT=ios/out
mkdir -p "$OUT/full/light" "$OUT/full/dark" "$OUT/words" "$OUT/logs"
LOGS="$(cd "$OUT/logs" && pwd)"

if [ ! -d "$APP" ]; then
  echo "::error::There is no built app at $APP."
  exit 1
fi

# On the iOS 27 leg only, FIRST: the same tour on the iPhone Duo, closed (tools/duo.sh),
# given 1100 seconds of its own. The job has 30 minutes: the steps before this one take
# about 2 to 3 and those after it under 1, and both phones' boots and installs are slow on
# this image (run 43226985119: the iPhone's tour took 713 s, then the Duo's create, boot and
# install 518 s, and the Duo ran out of time after 9 of its 18 pictures). The Duo is what
# this leg is for, so it goes first, and the iPhone's tour here has what is left of 1450 s
# of this script's clock: a picture it has no time for is said and skipped (the iPhone's
# own tour that counts is the macos-26 job's, which has no such limit). The Duo's phone is
# shut down and deleted before the iPhone's is made, so two simulators never run side by
# side on the runner's 7 GB. An image with no Duo device type, or no runtime that makes
# one, is said and changes nothing; otherwise a Duo that does not boot, an app that cannot
# be installed, fewer than all of the Duo's pictures (out of time included) or a check of
# the Duo's that fails (a screen that never comes up, its words, its tab bar on the right)
# fails the tour.
# With DUO=0 (the xcode-27 job from M3's cut (3)) this leg is skipped: the duo job runs
# tools/duo.sh alone with 1600 s, and the iPhone's tour here stops at the job's TOUR_SECONDS, 1900.
# Both had less (1100 and 1450) until run 51789551537, whose slow Macs took 25 of 32 pictures and all but 11.
DUO_FAILED=0
DEADLINE=""
if [ "$SIM_OS_PREFIX" = "iOS 27." ] && [ -z "$TOUR_SET" ]; then
  if [ "$DUO" = 0 ]; then
    echo "[$SECONDS s] DUO=0: no Duo leg here (the duo job takes it); the iPhone's tour has what is left of ${TOUR_SECONDS:-1450} s"
  else
    echo "[$SECONDS s] the iPhone Duo's tour (tools/duo.sh)"
    if ! DUO_BUDGET=1100 bash ios/tools/duo.sh; then
      echo "::error::A check of the iPhone Duo's tour failed (above)."
      DUO_FAILED=1
    fi
    echo "[$SECONDS s] the iPhone Duo's tour is done; the iPhone's tour has what is left of 1450 s"
  fi
  DEADLINE=${TOUR_SECONDS:-1450}
fi
if [ -n "$DEADLINE" ] && [ $((DEADLINE - SECONDS)) -lt 400 ]; then
  echo "::warning::No time left on this leg for the iPhone's tour ($SECONDS s of $DEADLINE): skipped."
  exit $DUO_FAILED
fi

if [ "$TOUR_SET" = ipad ]; then
  # shellcheck source-path=SCRIPTDIR source=ipad.sh
  . "$(dirname "$0")/ipad.sh"
  if ! SIM_DEVICE=$(ipad_name); then
    echo "::error::None of the iPads of ios/tools/ipad.sh is on this image."
    xcrun simctl list devicetypes; exit 1
  fi
fi

# Our own device, from what this image has, addressed by id (a name can be missing or doubled).
DEVTYPE=$(xcrun simctl list devicetypes -j | jq -r --arg d "$SIM_DEVICE" \
  '[.devicetypes[] | select(.name == $d) | .identifier] | first // empty')
if [ -z "$DEVTYPE" ]; then
  echo "::error::No '$SIM_DEVICE' on this image."
  xcrun simctl list devicetypes; exit 1
fi
echo "device type: $DEVTYPE"
# The runtimes whose name starts with the prefix, newest first. Two can share a version
# (the xcode-27 image has an iOS 27.2 made for one new phone only, beside the ordinary
# iOS 27.2), and a runtime refuses a device it was not made for ("Incompatible device").
# So the device is made on each in turn, and the first runtime that accepts it is used.
RUNTIMES=$(xcrun simctl list runtimes -j | jq -r --arg p "$SIM_OS_PREFIX" \
  '[.runtimes[] | select(.isAvailable and ((.name // "") | startswith($p)))]
   | sort_by(.version | split(".") | map(tonumber)) | reverse | .[].identifier')
RUNTIME=""
UDID=""
for CANDIDATE in $RUNTIMES; do
  if UDID=$(xcrun simctl create snowlight-ci "$DEVTYPE" "$CANDIDATE" 2>"$LOGS/simctl-create.txt"); then
    RUNTIME=$CANDIDATE
    break
  fi
  UDID=""
  echo "runtime $CANDIDATE did not make a '$SIM_DEVICE': $(tr '\n' ' ' < "$LOGS/simctl-create.txt")"
done
if [ -z "$RUNTIME" ] || [ -z "$UDID" ]; then
  echo "::error::No '$SIM_OS_PREFIX' runtime on this image makes a '$SIM_DEVICE'."
  xcrun simctl list runtimes; exit 1
fi
echo "runtime: $RUNTIME"
trap 'xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true; xcrun simctl delete "$UDID" >/dev/null 2>&1 || true' EXIT
echo "device: $UDID"
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b
echo "[$SECONDS s] the simulator is up"
xcrun simctl install "$UDID" "$APP"
echo "[$SECONDS s] the app is installed"
# The status bar as approved draft 3 draws it on My School (M1 5.3): 6:55, four signal
# bars, full Wi-Fi and the battery 85% full (myschool-closed-light.html:153; app.js:117-121,
# :127-130; duo.js:18). The flags this simctl takes are printed first, to check them by.
# status_bar_at <time>: the same override at another time (tour-tomorrow's own 4:15, M1 5.3).
xcrun simctl help status_bar 2>&1 | head -40 || true
status_bar_at() {
  xcrun simctl status_bar "$UDID" override --time "$1" --batteryState discharging --batteryLevel 85 \
    --wifiBars 3 --cellularBars 4 || echo "::warning::The status bar override at $1 was refused."
}
status_bar_at "6:55"

# A notice of iOS's own over a picture: seen, waited out, and the picture taken again (tools/notice.sh).
# shellcheck source-path=SCRIPTDIR source=notice.sh
. "$(dirname "$0")/notice.sh"

FAILED=0
FIRST=1
# The picture whose words file the next one is held to; empty: its own. Set where a screen is pictured
# once more, at the largest text size or on an iPad: its model says the same words there.
WORDS_OF=""
MISSES=0
DATA=""
app_data() {  # the app's data container, read once: it stays the same for every launch of this install
  if [ -z "$DATA" ]; then
    DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null || true)
    if [ -n "$DATA" ]; then echo "[$SECONDS s] the app's data container: $DATA"; fi
  fi
}
say_why() {  # everything the machine knows about a screen that never came up
  local name=$1 ips
  echo "--- the app's own output for '$name'"
  tail -40 "$LOGS/$name.err" 2>/dev/null || echo "(no stderr file)"
  tail -20 "$LOGS/$name.out" 2>/dev/null || echo "(no stdout file)"
  for ips in "$HOME"/Library/Logs/DiagnosticReports/Snowlight*.ips; do
    [ -e "$ips" ] || continue
    echo "--- crash report $ips"; head -80 "$ips"
  done
  xcrun simctl spawn "$UDID" log show --last 2m --style compact \
    --predicate 'process == "Snowlight"' | tail -40 || true
}
start_app() {  # start_app <picture name> <screen> [more launch arguments]; 0 when the app was started
  local name=$1 screen=$2; shift 2
  # The app's output goes to two files. If this simctl refuses the two flags, the app is
  # started without them, and the system log and the crash reports are what is left.
  if xcrun simctl launch --terminate-running-process \
      --stdout="$LOGS/$name.out" --stderr="$LOGS/$name.err" "$UDID" "$BUNDLE" \
      -tour.screen "$screen" -tour.name "$name" ${1+"$@"}; then
    return 0
  fi
  echo "::warning::simctl launch with --stdout and --stderr failed for '$name'. Trying without them."
  sleep 3
  xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE" \
    -tour.screen "$screen" -tour.name "$name" ${1+"$@"}
}
# settle <picture> <picture name>: takes it again until two in a row are the same, five times at most. A map says it is
# idle once its last frame is made, and that frame can reach a slow hosted simulator's screen seconds later: on December
# 25, 2026 the first map of a run was taken 2 s after it was idle with half of its streets not there yet. A map that
# stays half drawn comes out the same twice, and its pixel line fails as before. A look switched in code (-tour.then) is
# taken the same way: iOS turns its tab bar over some time later, and on December 27, 2026 a slow Mac's picture had it
# half way, #7f7f7f on a white page.
settle() {
  local shot=$1 name=$2 again=0
  while [ $again -lt 5 ]; do
    again=$((again + 1))
    sleep 1
    if ! xcrun simctl io "$UDID" screenshot --type=png "$shot.next"; then rm -f "$shot.next"; return 0; fi
    if cmp -s "$shot" "$shot.next"; then rm -f "$shot.next"; return 0; fi
    mv "$shot.next" "$shot"
    echo "'$name' was still being drawn: taken again ($again)."
  done
  echo "::warning::The picture '$name' was not the same twice in $again tries: the last one is kept."
}

shoot() {  # shoot <light|dark> <picture name> <screen> <diff|nodiff> [more launch arguments]
  local mode=$1 name=$2 screen=$3 check=$4; shift 4
  local limit=120 tries=0 i ready="" words=${WORDS_OF:-$name}
  # On the iOS 27 leg, after the Duo's tour: no picture that could run past the deadline.
  if [ -n "$DEADLINE" ] && [ $((DEADLINE - SECONDS)) -lt 150 ]; then
    echo "::warning::No time left on this leg for the iPhone's picture '$name' ($SECONDS s of $DEADLINE): skipped."
    return 0
  fi
  # The first launch on a cold hosted simulator is slow: up to 120 seconds. Later ones: 60.
  if [ "$FIRST" = 1 ]; then limit=240; FIRST=0; fi
  # If the look cannot be set, the picture is still taken: its pixel line is the judge.
  xcrun simctl ui "$UDID" appearance "$mode" \
    || echo "::warning::The simulator's look could not be set to $mode for '$name'."
  while [ $tries -lt 2 ]; do
    tries=$((tries + 1))
    # A words or facts file left by an earlier try must not be taken for this try's.
    app_data
    if [ -n "$DATA" ]; then rm -f "$DATA/Documents/tour/$name.txt" "$DATA/Documents/tour/$name.facts.txt"; fi
    if ! start_app "$name" "$screen" ${1+"$@"}; then
      echo "::warning::simctl launch failed for '$name' (try $tries)."
      sleep 5
      continue
    fi
    app_data
    ready="$DATA/Documents/tour/$name.txt"
    i=0
    while [ ! -f "$ready" ] && [ $i -lt $limit ]; do sleep 0.5; i=$((i + 1)); done
    if [ -f "$ready" ]; then break; fi
    echo "::warning::'$name' was not ready after try $tries."
  done
  if [ -z "$ready" ] || [ ! -f "$ready" ]; then
    echo "::error::The screen '$name' never said it was ready."
    say_why "$name"
    FAILED=1; MISSES=$((MISSES + 1))
    # Two in a row: the app is not coming up at all. Stop before the job's time runs out.
    if [ $MISSES -ge 2 ]; then echo "::error::Two screens in a row never came up. Stopping the tour."; exit 1; fi
    return 0
  fi
  MISSES=0
  # The words file is written about 0.6 seconds after the screen appears. Two seconds
  # more let a slow hosted simulator finish drawing before the picture is taken.
  sleep 2
  if ! xcrun simctl io "$UDID" screenshot --type=png "$OUT/full/$mode/$name.png"; then
    sleep 2
    xcrun simctl io "$UDID" screenshot --type=png "$OUT/full/$mode/$name.png" \
      || { echo "::error::No picture of '$name' could be taken."; FAILED=1; }
  fi
  if { [ -f "$DATA/Documents/tour/$name.facts.txt" ] || [[ " $* " == *" -tour.then "* ]]; } && [ -f "$OUT/full/$mode/$name.png" ]; then
    settle "$OUT/full/$mode/$name.png" "$name"
  fi
  if [ -f "$OUT/full/$mode/$name.png" ]; then
    without_notice "$OUT/full/$mode/$name.png" "$name" \
      xcrun simctl io "$UDID" screenshot --type=png "$OUT/full/$mode/$name.png"
  fi
  cp "$ready" "$OUT/words/$name.txt"
  echo "[$SECONDS s] --- $name"; cat "$OUT/words/$name.txt"
  # A map picture's facts, written before its words file (M3 2.4 item 1).
  if [ -f "$DATA/Documents/tour/$name.facts.txt" ]; then
    cp "$DATA/Documents/tour/$name.facts.txt" "$OUT/words/$name.facts.txt"
  fi
  if [ "$check" = diff ]; then
    diff -u "ios/tools/tour-words/$words.txt" "$OUT/words/$name.txt" \
      || { echo "::error::The model's words for '$name' changed."; FAILED=1; }
  fi
  # Where the app's own output landed, and what it said.
  ls -l "$LOGS/$name.out" "$LOGS/$name.err" 2>&1 || true
  if [ ! -e "$LOGS/$name.err" ]; then
    find "$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data" -name "$name.err" 2>/dev/null | head -3 || true
  fi
  head -20 "$LOGS/$name.err" 2>/dev/null || true
}

# measure <name>: the read of a predictions file of today's size (route step 3, LR-3). The app
# (-tour.measure parse) builds one in memory, reads it as it will read the live file, off the
# main thread, three times, and writes the seconds and the memory each read took to
# Documents/tour/<name>.txt in place of words; it is printed here and kept with the words
# (ios/out/words/, uploaded with the small pictures). No picture is taken, and it is never
# judged: a launch that writes nothing is a warning, never a failure. LR-3 moves server
# piece S2 up when the simulator's read takes over 0.5 s or 100 MB.
measure() {
  local name=$1 i=0 ready=""
  if [ -n "$DEADLINE" ] && [ $((DEADLINE - SECONDS)) -lt 150 ]; then
    echo "::warning::No time left on this leg for the measure '$name' ($SECONDS s of $DEADLINE): skipped."
    return 0
  fi
  app_data
  if [ -n "$DATA" ]; then rm -f "$DATA/Documents/tour/$name.txt"; fi
  if ! start_app "$name" myschool -tour.measure parse; then
    echo "::warning::The measure '$name' could not be started."
    return 0
  fi
  app_data
  if [ -n "$DATA" ]; then ready="$DATA/Documents/tour/$name.txt"; fi
  while [ -n "$ready" ] && [ ! -f "$ready" ] && [ $i -lt 240 ]; do sleep 0.5; i=$((i + 1)); done
  if [ -z "$ready" ] || [ ! -f "$ready" ]; then
    echo "::warning::The measure '$name' wrote nothing within 120 s (printed, never judged)."
    tail -20 "$LOGS/$name.err" 2>/dev/null || true
    return 0
  fi
  cp "$ready" "$OUT/words/$name.txt"
  echo "[$SECONDS s] --- $name (printed, never judged)"; cat "$OUT/words/$name.txt"
}

# check_facts <picture>: a map picture's facts file (M3 2.4 item 1), printed and checked.
# It fails the tour when it is missing, or when:
#   - the number of map views made is not 1;
#   - the number of network requests is not 0;
#   - the map did not go idle after a full render within the app's limit (Tour.mapLimit);
#   - the tab shown is not map;
#   - the map view's own content inset is not 0 on all four sides;
#   - its accessibility line is not: element true, the label the last line of the picture's
#     committed words file (the Map model's mapLabel, M3 5.3), value empty, 0 elements,
#     and the one trait allowsDirectInteraction (MC-B18);
#   - on the iPhone 17 Pro (SIM_DEVICE), the Map tab's window and insets are not the iPhone
#     17 Pro row of ios/tools/map-windows.json within 0.5 pt (on any other device they are
#     printed and not judged, MC-B14).
# Its other lines (the seconds to idle, the camera, the framework's version, the engine's
# messages) are printed only.
check_facts() {
  local name=$1 facts="$OUT/words/$1.facts.txt" label want line row seen
  if [ ! -f "$facts" ]; then
    echo "::error::The map picture '$name' has no facts file."
    FAILED=1
    return 0
  fi
  echo "--- $name.facts.txt"; cat "$facts"
  if ! grep -qxF "map views made: 1" "$facts"; then
    echo "::error::'$name': the facts do not say one map view was made."
    FAILED=1
  fi
  if ! grep -qxF "network requests: 0" "$facts"; then
    echo "::error::'$name': the facts do not say no network request was made."
    FAILED=1
  fi
  if ! grep -qxF "map: idle" "$facts"; then
    echo "::error::'$name': the map did not go idle after a full render."
    FAILED=1
  fi
  if ! grep -qxF "tab shown: map" "$facts"; then
    echo "::error::'$name': the facts do not say the Map tab was shown."
    FAILED=1
  fi
  line=$(grep '^content inset: ' "$facts" | head -1 || true)
  if ! echo "$line" | awk '{ if ($0 !~ /^content inset: top [-0-9.e]+ leading [-0-9.e]+ bottom [-0-9.e]+ trailing [-0-9.e]+$/) exit 1; if ($4 != 0 || $6 != 0 || $8 != 0 || $10 != 0) exit 1 }'; then
    echo "::error::'$name': the map view's content inset is not 0 on all four sides ('$line')."
    FAILED=1
  fi
  label=$(grep -v '^[[:space:]]*$' "ios/tools/tour-words/${WORDS_OF:-$name}.txt" | tail -1 || true)
  want="accessibility: element true; label \"$label\"; value \"\"; elements 0; traits allowsDirectInteraction"
  if ! grep -qxF "$want" "$facts"; then
    echo "::error::'$name': the map view's accessibility is not one element with the map's label, no value, no children and direct interaction alone; expected: $want"
    FAILED=1
  fi
  line=$(grep '^window: ' "$facts" | head -1 || true)
  seen=$(echo "$line" | sed -nE 's/^window: ([-0-9.e]+) x ([-0-9.e]+) pt; insets top ([-0-9.e]+) leading ([-0-9.e]+) bottom ([-0-9.e]+) trailing ([-0-9.e]+)$/\1 \2 \3 \4 \5 \6/p')
  row=$(jq -r --arg d "$SIM_DEVICE" '[.[] | select(.name == $d)] | first // empty | "\(.width) \(.height) \(.top) \(.leading) \(.bottom) \(.trailing)"' ios/tools/map-windows.json)
  if [ "$SIM_DEVICE" != "iPhone 17 Pro" ]; then
    echo "'$name': the window and insets on $SIM_DEVICE are printed, not judged ($line)"
  elif [ -z "$row" ] || [ -z "$seen" ]; then
    echo "::error::'$name': no window line to hold to the $SIM_DEVICE row of ios/tools/map-windows.json (seen '$line', row '$row')."
    FAILED=1
  elif ! awk -v a="$seen" -v b="$row" 'BEGIN { n = split(a, x, " "); m = split(b, y, " "); if (n != 6 || m != 6) exit 1; for (i = 1; i <= 6; i++) { d = x[i] - y[i]; if (d < 0) d = -d; if (d > 0.5) exit 1 } }'; then
    echo "::error::'$name': the Map tab's window and insets ($seen) are not the $SIM_DEVICE row of ios/tools/map-windows.json ($row) within 0.5 pt."
    FAILED=1
  else
    echo "'$name': the Map tab's window and insets ($seen) are the $SIM_DEVICE row of ios/tools/map-windows.json ($row) within 0.5 pt"
  fi
}

# check_country <picture> <x> <foot> [<early foot>]: the facts of a picture with the whole country behind
# a panel: it fails the tour when they are missing, or say anything but one map view, no request and a map
# that went idle after a full render; and when the app did not say that the country stands in its room,
# which starts at <x> (424 beside the panel, 24 under a short one) and whose map key ends at <foot>, 24 over
# the bar at the room's foot, or over the foot itself where there is none.
# <early foot>, on Search: the iPhone's own tab bar is 83 high there until the tour has made its room and 64
# in it, and the key is down to 562 over the one and 581 over the other. The country is laid out once over
# each; but where the map view is made late it is laid out once in all, over the 83, and iOS then lowers the
# bar without laying the page out again, so the country stands 19 higher (dark-search-open-found, iOS app run
# 51689163344: 1 of 9 runs read). That is the tour's own turn: on an open Duo no bar stands at the foot. It is
# said, and any third place fails.
check_country() {
  local name=$1 from=$2 foot=$3 early=${4:-} facts="$OUT/words/$1.facts.txt" want last
  if [ ! -f "$facts" ]; then
    echo "::error::The picture '$name' has no facts file for the map behind its panel."
    FAILED=1
    return 0
  fi
  echo "--- $name.facts.txt"; cat "$facts"
  grep -h -o -E 'tour: (room|the country stands|geometry): .*' "$LOGS/$name.err" 2>/dev/null | tail -4 | cut -c1-400 || true
  for want in "map views made: 1" "network requests: 0" "map: idle"; do
    if ! grep -qxF "$want" "$facts"; then
      echo "::error::'$name': the facts do not say '$want'."
      FAILED=1
    fi
  done
  # The last place it was given, which is the one in the picture.
  last=$(grep -h 'tour: the country stands: ' "$LOGS/$name.err" 2>/dev/null | tail -1 || true)
  want="the country stands: window 951.0 x 669.0 pt; across $from.0 to 851.0; lines from 14.0, key down to"
  if [[ "$last" == *"$want $foot.0;"* ]]; then
    echo "'$name': the country stands in its room, its key down to $foot"
  elif [ -n "$early" ] && [[ "$last" == *"$want $early.0;"* ]]; then
    echo "::notice::'$name': the country was laid out before the bar at the foot had its height, so its key is down to $early, not $foot: the tour's own turn, not the app's."
  else
    echo "::error::'$name': the app did not say the country stands in its room of 951 x 669 pt, across $from to 851 with its key down to $foot${early:+ or $early}; it said last: ${last:-nothing}"
    FAILED=1
  fi
}

# The map list (TOUR_SET=map, the map job): M3 part 1's map pictures (M3 2.4, 2.5, 5.3),
# all dark, on the iPhone 17 Pro, each with its facts checked as above:
#   - dark-map-national-quiet: the Map tab as it opens, at the site's home view, the whole
#     country (-tour.camera national);
#   - dark-map-from-myschool: My School first, its page over the map, then the Map tab
#     selected in code after the first frame (-tour.thenTab map): the same one map view,
#     moved with the tab (its facts: one view made, the tab shown map);
#   - dark-map-state: the Map tab at zoom 6 with Kansas's own state-name point at the middle
#     of the area between the insets (-tour.camera state, M3 2.3): the bundled city names
#     drawn in the map's own fonts (Wichita's ink line, pixels.swift).
# Their words are the tab bar's names and the map's VoiceOver label, the Map model's.
# And the open iPhone Duo's layout, which no simulator here can be opened to show: My School in the
# open Duo's room, 951 x 669 pt with its regular size classes, drawn small on this iPhone
# (-tour.room open, Tour/TourOpen.swift): a closed day in both looks, and the chance. The app's own
# line must say its panel floats over the map; it is taken here because this list is the shortest.
# Four more of that room have the whole country behind the panel, the app's second map view with the
# made-up storm's lights (Pick/CountryMap.swift, R36f): Pick your school as the app first opens, with a
# name typed and the first school picked, and with a town typed, whose list is longer than the panel,
# light; and Search with the schools of that name found, dark.
# Each must make one map view and no request.
if [ "$TOUR_SET" = map ]; then
  # My School over its own map, both looks: the made-up town round the school, its streets, its lake, its
  # names and the schools lit around the school's marker, from the fixtures alone (-tour.lights town,
  # Tour/TourMap.swift), with the status bar at that fixture's 8:14. The app's second map view, once made,
  # and no request.
  status_bar_at "8:14"
  for mode in light dark; do
    shoot "$mode" "$mode-myschool-map" myschool diff -tour.fixture tour-closed-next -tour.lights town
    echo "--- $mode-myschool-map.facts.txt"; cat "$OUT/words/$mode-myschool-map.facts.txt" 2>/dev/null || true
    for want in "map views made: 1" "network requests: 0" "map: idle"; do
      if ! grep -qxF "$want" "$OUT/words/$mode-myschool-map.facts.txt" 2>/dev/null; then
        echo "::error::'$mode-myschool-map': the facts do not say '$want'."
        FAILED=1
      fi
    done
    if ! grep -qE '^camera: .* zoom 11\.0000000$' "$OUT/words/$mode-myschool-map.facts.txt" 2>/dev/null; then
      echo "::error::'$mode-myschool-map': the map behind My School does not stand at zoom 11, its town around the school."
      FAILED=1
    fi
  done
  # Call it over that same map, both looks (-tour.callit town): the same view, the same town, no request, nine
  # hours later.
  status_bar_at "5:14"
  for mode in light dark; do
    shoot "$mode" "$mode-callit-town" callit diff -tour.fixture tour-callit-town -tour.lights town -tour.callit town
    echo "--- $mode-callit-town.facts.txt"; cat "$OUT/words/$mode-callit-town.facts.txt" 2>/dev/null || true
    for want in "map views made: 1" "network requests: 0" "map: idle"; do
      if ! grep -qxF "$want" "$OUT/words/$mode-callit-town.facts.txt" 2>/dev/null; then
        echo "::error::'$mode-callit-town': the facts do not say '$want'."
        FAILED=1
      fi
    done
  done
  status_bar_at "8:14"
  # The same map moved by a finger (-tour.moved, down and to the left), with the round button that takes it back: by
  # day a little, the school's marker and callout gone with it; at night so far that the school is out of sight.
  shoot light light-myschool-moved myschool diff -tour.fixture tour-closed-next -tour.lights town -tour.moved 36,70
  shoot dark dark-myschool-away myschool diff -tour.fixture tour-closed-next -tour.lights town -tour.moved 43,249
  for name in light-myschool-moved dark-myschool-away; do
    echo "--- $name.facts.txt"; cat "$OUT/words/$name.facts.txt" 2>/dev/null || true
    for want in "map views made: 1" "network requests: 0" "map: idle"; do
      if ! grep -qxF "$want" "$OUT/words/$name.facts.txt" 2>/dev/null; then
        echo "::error::'$name': the facts do not say '$want'."
        FAILED=1
      fi
    done
  done
  status_bar_at "6:55"
  shoot dark dark-map-national-quiet map diff -tour.camera national
  check_facts dark-map-national-quiet
  shoot dark dark-map-from-myschool myschool diff -tour.thenTab map
  check_facts dark-map-from-myschool
  shoot dark dark-map-state map diff -tour.camera state
  check_facts dark-map-state
  # The live map (R36), in both looks: the lights of a made-up storm of 291 schools, the key with
  # its counts, the day pill, the two buttons and the chosen school's marker, from the fixture
  # tour-map-lights (Tour/TourMap.swift), with no request; over the dots of every other school (-tour.dots).
  shoot light light-map-lights map diff -tour.camera national -tour.lights storm -tour.dots shown
  check_facts light-map-lights
  shoot dark dark-map-lights map diff -tour.camera national -tour.lights storm -tour.dots shown
  check_facts dark-map-lights
  # The map of tomorrow's chances (the layers button's second choice), round the same storm the evening before it.
  for mode in light dark; do
    shoot "$mode" "$mode-map-chance" map diff -tour.camera national -tour.lights chance
    check_facts "$mode-map-chance"
  done
  # What a school's page says that is open by its own word, and counts none of its days; and the same with tomorrow's
  # chance leading.
  shoot light light-myschool-opens myschool diff -tour.fixture tour-open
  shoot dark dark-myschool-opens myschool diff -tour.fixture tour-open
  shoot light light-myschool-opens-chance myschool diff -tour.fixture tour-open-chance -tour.read live
  # A person's own picture of a school, everywhere one stands: the page's header, the saved rows, the map's name and
  # Call it. The words are those of the same screen with none.
  WORDS_OF=light-myschool-closed-next; shoot light light-myschool-picture myschool diff -tour.fixture tour-closed-next -tour.picture made
  WORDS_OF=dark-myschool-closed-next; shoot dark dark-myschool-picture myschool diff -tour.fixture tour-closed-next -tour.picture made
  WORDS_OF=light-settings-saved; shoot light light-settings-picture settings diff -tour.schools two -tour.picture made
  WORDS_OF=light-map-saved; shoot light light-map-picture map diff -tour.camera national -tour.lights storm -tour.schools storm -tour.picture made
  check_facts light-map-picture
  WORDS_OF=""
  # "How cooked are you" (-tour.habit, Tour/TourHabit.swift), at both ends of the scale and in the middle, on a storm night; on
  # a closed day; on another school's page; its button turned into the two shapes, and the two pictures alone; and the row the
  # same past has in the why, with the block on the page and without.
  status_bar_at "8:14"
  for mode in light dark; do
    for place in 1 5; do
      shoot "$mode" "$mode-myschool-cooked-$place" myschool diff -tour.fixture tour-night -tour.read live -tour.habit "$place"
    done
    shoot "$mode" "$mode-myschool-cooked-closed" myschool diff -tour.fixture tour-closed-next -tour.read live -tour.habit 1
    shoot "$mode" "$mode-school-page-cooked" settings diff -tour.page tour-night -tour.habit 2
  done
  shoot light light-myschool-cooked-3 myschool diff -tour.fixture tour-night -tour.read live -tour.habit 3
  WORDS_OF=light-myschool-cooked-1; shoot light light-myschool-cooked-show myschool diff -tour.fixture tour-night -tour.read live -tour.habit 1 -tour.habitShow open
  # The same once more after a look at Settings: the chosen tab is to be read on the way back too.
  shoot light light-myschool-cooked-back myschool diff -tour.fixture tour-night -tour.read live -tour.habit 1 -tour.thenTab back
  # At the largest of the standard text sizes the block reaches the bar and beyond: the page ends there.
  shoot light light-myschool-cooked-1-xxxl myschool diff -tour.fixture tour-night -tour.read live -tour.habit 1 \
    -UIPreferredContentSizeCategoryName UICTContentSizeCategoryXXXL
  shoot light light-myschool-cooked-1-ax5 myschool diff -tour.fixture tour-night -tour.read live -tour.habit 1 \
    -UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL
  WORDS_OF=dark-myschool-cooked-5; shoot dark dark-myschool-open-cooked myschool diff -tour.fixture tour-night -tour.read live -tour.habit 5 -tour.room open
  WORDS_OF=""
  for shape in story chat; do
    shoot light "light-cooked-$shape" myschool diff -tour.fixture tour-night -tour.habit 1 -tour.habitShow "$shape"
    grep -h -o 'tour: the picture took .*' "$LOGS/light-cooked-$shape.err" 2>/dev/null || echo "(the app said no time)"
  done
  shoot light light-myschool-cooked-why myschool diff -tour.fixture tour-before -tour.read live -tour.habit 5 -tour.why open
  shoot light light-myschool-cooked-why-rows myschool diff -tour.fixture tour-before -tour.read live -tour.habit 5 -tour.why rows
  shoot light light-myschool-before-why-rows myschool diff -tour.fixture tour-before -tour.read live -tour.why rows
  status_bar_at "6:55"
  # The share card as the button makes it (Share/CardPicture.swift), in both shapes.
  for card in closed delayed night; do
    for shape in story post; do
      shoot light "light-card-$card-$shape" myschool diff -tour.fixture "tour-$card" -tour.shared "$shape"
    done
  done
  # The same on a day with no school lit (tour-map-quiet): the key is one line that says so.
  for mode in light dark; do
    shoot "$mode" "$mode-map-quiet" map diff -tour.camera national -tour.lights quiet
    check_facts "$mode-map-quiet"
  done
  # Every school is a dot at every zoom (Map/SchoolDots.swift): a quiet day, the country drawn by its schools alone, and
  # the town round the school, both from a made-up country's 30,000 (-tour.dots). Each held to the words of the same
  # screen with none.
  for mode in light dark; do
    WORDS_OF=$mode-map-quiet
    shoot "$mode" "$mode-map-dots" map diff -tour.camera national -tour.lights quiet -tour.dots shown
    check_facts "$mode-map-dots"
  done
  status_bar_at "10:12"
  for mode in light dark; do
    WORDS_OF=$mode-myschool-nothing
    shoot "$mode" "$mode-myschool-dots" myschool diff -tour.fixture tour-nothing-town -tour.lights town -tour.dots shown
    echo "--- $mode-myschool-dots.facts.txt"; cat "$OUT/words/$mode-myschool-dots.facts.txt" 2>/dev/null || true
    for want in "map views made: 1" "network requests: 0" "map: idle"; do
      if ! grep -qxF "$want" "$OUT/words/$mode-myschool-dots.facts.txt" 2>/dev/null; then
        echo "::error::'$mode-myschool-dots': the facts do not say '$want'."
        FAILED=1
      fi
    done
  done
  WORDS_OF=""
  status_bar_at "6:55"
  # The map with nothing on it, and the one line that says why (lead, Dec 25, 2026): no network and nothing ever
  # read, no network with a file from before, and the data out of reach. In both looks, and two in the open
  # Duo's room, where the map with no school picked is too.
  for mode in light dark; do
    for why in offline updated unreached; do
      shoot "$mode" "$mode-map-$why" map diff -tour.camera national -tour.lights "$why"
      check_facts "$mode-map-$why"
    done
  done
  # The same map moved to one state: the corner has the globe that goes back to the whole country.
  shoot light light-map-moved map diff -tour.camera state -tour.lights country
  check_facts light-map-moved
  # Settings with no school, after "Not now": its first row opens Pick.
  shoot light light-settings-first settings diff -tour.schools later
  shoot light light-map-open map diff -tour.camera national -tour.lights country -tour.room open
  shoot dark dark-map-unreached-open map diff -tour.camera national -tour.lights unreached -tour.room open
  for name in light-map-open dark-map-unreached-open; do
    for want in "map views made: 1" "network requests: 0" "map: idle"; do
      if ! grep -qxF "$want" "$OUT/words/$name.facts.txt" 2>/dev/null; then
        echo "::error::'$name': the facts do not say '$want'."
        FAILED=1
      fi
    done
  done
  # A tapped school's card (lead R37), over the same map: the storm's fiftieth school, delayed, with a
  # ring round its light, and the two things the card offers, with two made-up schools saved.
  shoot light light-map-card map diff -tour.camera national -tour.lights storm -tour.schools two -tour.card 41.743650,-88.014706
  check_facts light-map-card
  # Every saved school's day at a glance (lead R39), on the same map: three of the storm's own schools in the
  # sheet over the tab bar, both looks, and in the open Duo's room in the panel (-tour.schools storm,
  # Tour/TourDays.swift). The app must say that the sheet stands where all of it is over the tab bar: the
  # title, the three schools and Add a school (SnowlightCore's MapSheetPlace).
  for mode in light dark; do
    shoot "$mode" "$mode-map-saved" map diff -tour.camera national -tour.lights storm -tour.schools storm
    check_facts "$mode-map-saved"
    if ! grep -q "the map's sheet stands at 461.0, let down at 709.0; 402.0 wide; its map down to 461.0" "$LOGS/$mode-map-saved.err" 2>/dev/null; then
      grep -h -o -E "tour: the map's sheet .*" "$LOGS/$mode-map-saved.err" 2>/dev/null | tail -2 || true
      echo "::error::'$mode-map-saved': the app did not say its sheet of saved schools stands at 461 of 874."
      FAILED=1
    fi
  done
  # The open room's own window and safe area, too, as My School measures them there: the panel's place counts
  # from the window, and a layer that told the screen its own height would move what is measured (as the
  # card's did in version 3's first Mac run).
  shoot light light-map-saved-open map diff -tour.camera national -tour.lights storm -tour.schools storm -tour.room open
  grep '^window: ' "$OUT/words/light-map-saved-open.facts.txt" 2>/dev/null || true
  for want in "map views made: 1" "network requests: 0" "map: idle" \
    "window: 951.0 x 669.0 pt; insets top 0.0 leading 0.0 bottom 0.0 trailing 84.0"; do
    if ! grep -qxF "$want" "$OUT/words/light-map-saved-open.facts.txt" 2>/dev/null; then
      echo "::error::'light-map-saved-open': the facts do not say '$want'."
      FAILED=1
    fi
  done
  # The whole page of any school (lead R39), in the system's sheet over Settings: a closed day with its
  # details, light, and a storm night's chance, dark, with the status bar at that night's 8:14 (-tour.page,
  # Tour/TourDays.swift). Not a map; here because this list is the shortest.
  shoot light light-school-page settings diff -tour.page tour-details
  status_bar_at "8:14"
  shoot dark dark-school-page-chance settings diff -tour.page tour-night
  status_bar_at "6:55"
  # Pick your school with a town typed (-tour.pick town): the schools found go on past it, so the list has no
  # count beside its heading and is longer than the sheet, and the first of them, the one picked, has a name
  # of two lines. Not a map; here for the time this job has left.
  shoot light light-pick-town myschool diff -tour.pick town
  # When this copy of the app stops opening, and the button under it (lead R39): Settings with two
  # made-up schools saved and a made-up end (-tour.install ends, Tour/TourInstall.swift). The simulator's
  # own app holds no profile, so no other picture has them. No map is in it: it is here for the time this
  # job has left.
  shoot light light-settings-install settings diff -tour.schools two -tour.install ends
  shoot light light-myschool-open-closed myschool diff -tour.fixture tour-closed -tour.room open
  shoot dark dark-myschool-open-closed myschool diff -tour.fixture tour-closed -tour.room open
  shoot light light-myschool-open-chance myschool diff -tour.fixture tour-chance-no-delay -tour.read live -tour.room open
  # A closed day with all that can stand under it, there too, with the status bar at its own 8:14.
  status_bar_at "8:14"
  shoot light light-myschool-open-closed-next myschool diff -tour.fixture tour-closed-next -tour.room open
  status_bar_at "6:55"
  # And the other saved schools' days at its foot, there too (-tour.schools storm, as below).
  shoot light light-myschool-open-others myschool diff -tour.fixture tour-closed -tour.schools storm -tour.room open
  for name in light-myschool-open-closed dark-myschool-open-closed light-myschool-open-chance light-myschool-open-closed-next light-myschool-open-others; do
    grep -h -o -E 'tour: (room|my school floats|geometry): .*' "$LOGS/$name.err" 2>/dev/null | tail -4 | cut -c1-400 || true
    if ! grep -q 'my school floats: the panel at 8.0, 8.0, 400.0 wide, at most 653.0 high' "$LOGS/$name.err" 2>/dev/null; then
      echo "::error::'$name': the app did not say its panel floats where the open Duo's drawing has it."
      FAILED=1
    fi
  done
  # The school's phone and address at the foot of its page (lead R39), on tour-closed with both, its files
  # just read, so the update line stands under them. Taken here because this list is the shortest.
  shoot light light-myschool-facts myschool diff -tour.fixture tour-facts -tour.read live
  # The other saved schools' days at the foot of My School (lead R39): the storm's second and third (-tour.schools
  # storm), under tour-closed, in both looks.
  for mode in light dark; do
    shoot "$mode" "$mode-myschool-others" myschool diff -tour.fixture tour-closed -tour.schools storm
  done
  # What is outside the school now (the weather lane): a closed day with snow falling there, a late start whose wide
  # word leaves room for the short title alone, a day with nothing posted, a chance with the bus hour's temperature and
  # its Why page, and the saved schools' rows with theirs, in the Map tab's sheet, at My School's foot and in
  # Search (-tour.weather shown, Tour/TourDays.swift), each in both looks. Here for the time this job has left.
  status_bar_at "8:14"
  for mode in light dark; do
    shoot "$mode" "$mode-myschool-now-closed" myschool diff -tour.fixture tour-now-closed
    shoot "$mode" "$mode-myschool-now-delayed" myschool diff -tour.fixture tour-now-delayed
  done
  status_bar_at "10:12"
  for mode in light dark; do
    shoot "$mode" "$mode-myschool-now-nothing" myschool diff -tour.fixture tour-now-nothing
  done
  status_bar_at "8:14"
  for mode in light dark; do
    shoot "$mode" "$mode-myschool-now-chance" myschool diff -tour.fixture tour-now-chance -tour.read live
    shoot "$mode" "$mode-myschool-now-why" myschool diff -tour.fixture tour-now-chance -tour.read live -tour.why open
    shoot "$mode" "$mode-myschool-now-why-rows" myschool diff -tour.fixture tour-now-chance -tour.read live -tour.why rows
  done
  status_bar_at "6:55"
  for mode in light dark; do
    shoot "$mode" "$mode-map-now-saved" map diff -tour.camera national -tour.lights storm -tour.schools storm -tour.weather shown
    check_facts "$mode-map-now-saved"
    shoot "$mode" "$mode-myschool-now-others" myschool diff -tour.fixture tour-closed -tour.schools storm -tour.weather shown
    shoot "$mode" "$mode-search-now-saved" search diff -tour.schools storm -tour.recent shown -tour.weather shown
  done
  # What the phone keeps (lead ruling R39), taken here because this list has the time for it: the first reads
  # on their way with the school's name had (-tour.read named), and no network with the page told from the
  # phone's copies, by its age (-tour.read kept).
  shoot light light-myschool-named myschool diff -tour.fixture tour-closed -tour.read named
  shoot light light-myschool-kept myschool diff -tour.fixture tour-closed -tour.read kept
  # A slow network, and none: the first reads on their way for longer than 8 seconds (-tour.read slow), and no
  # network with copies that say nothing of the day (-tour.read cut), the name over the line, and at the foot when
  # Snowlight last got through.
  shoot light light-myschool-slow myschool diff -tour.fixture tour-closed -tour.read slow
  shoot light light-myschool-cant-reach-named myschool diff -tour.fixture tour-closed -tour.read cut
  # -tour.row shown: the app then takes this iPhone for a phone with an outside screen, whose Pick has
  # Continue in the system's own bar, as the Duo's.
  shoot light light-myschool-open-first myschool diff -tour.pick first -tour.room open -tour.row shown -tour.lights storm
  check_country light-myschool-open-first 24 645
  shoot light light-myschool-open-pick myschool diff -tour.pick found -tour.room open -tour.row shown -tour.lights storm
  check_country light-myschool-open-pick 424 645
  shoot light light-myschool-open-town myschool diff -tour.pick town -tour.room open -tour.row shown -tour.lights storm
  check_country light-myschool-open-town 424 645
  shoot dark dark-search-open-found search diff -tour.find found -tour.room open -tour.lights storm
  check_country dark-search-open-found 424 581 562
  # Search with nothing typed: the storm's three schools saved, and three of the made-up list opened from it
  # before (-tour.recent shown, Tour/TourSchools.swift), in both looks and in the open Duo's panel.
  for mode in light dark; do
    shoot "$mode" "$mode-search-saved" search diff -tour.schools storm -tour.recent shown
  done
  shoot light light-search-open-saved search diff -tour.schools storm -tour.recent shown -tour.room open -tour.lights storm
  check_country light-search-open-saved 424 581 562
  # Every other screen at the largest text size, light, with the system's own key for it (as
  # light-myschool-closed-ax5, on the app jobs), each held to the words of its picture at the standard size
  # and judged by eye for nothing cut and nothing overlapping. Here for the time this job has left.
  # large <picture> <screen> [more launch arguments]: <picture>-ax5.
  large() {
    local name=$1 screen=$2; shift 2
    WORDS_OF=$name
    shoot light "$name-ax5" "$screen" diff ${1+"$@"} \
      -UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL
    if [ "$screen" = map ]; then check_facts "$name-ax5"; fi
    WORDS_OF=""
  }
  status_bar_at "8:02"
  large light-pick-first myschool -tour.pick first
  large light-pick myschool -tour.pick found
  status_bar_at "6:55"
  large light-search-saved search -tour.schools storm -tour.recent shown
  large light-settings-saved settings -tour.schools two
  large light-myschool-chance myschool -tour.fixture tour-chance-no-delay -tour.read live
  large light-myschool-cant-reach myschool -tour.fixture tour-closed -tour.read unreached
  large light-myschool-delayed myschool -tour.fixture tour-delayed
  status_bar_at "10:12"
  large light-myschool-nothing myschool -tour.fixture tour-nothing
  status_bar_at "8:14"
  large light-myschool-why myschool -tour.fixture tour-night -tour.read live -tour.why open
  status_bar_at "6:55"
  large light-map-lights map -tour.camera national -tour.lights storm
  large light-map-chance map -tour.camera national -tour.lights chance
  large light-myschool-opens myschool -tour.fixture tour-open
  large light-map map -tour.camera national -tour.lights country
  large light-map-unreached map -tour.camera national -tour.lights unreached
  large light-map-card map -tour.camera national -tour.lights storm -tour.schools two -tour.card 41.743650,-88.014706
  large light-map-saved map -tour.camera national -tour.lights storm -tour.schools storm
  large light-school-page settings -tour.page tour-details
  # What is outside now, at that size.
  large light-map-now-saved map -tour.camera national -tour.lights storm -tour.schools storm -tour.weather shown
  status_bar_at "8:14"
  large light-myschool-now-closed myschool -tour.fixture tour-now-closed
  large light-myschool-now-chance myschool -tour.fixture tour-now-chance -tour.read live
  large light-myschool-now-why myschool -tour.fixture tour-now-chance -tour.read live -tour.why open
  # There the weather lies under the bar, so it is pictured at the first of the accessibility sizes too, where the page
  # is laid out in the same way: <picture>-ax1.
  larger() {
    local name=$1; shift
    WORDS_OF=$name
    shoot light "$name-ax1" myschool diff "$@" -UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityM
    WORDS_OF=""
  }
  larger light-myschool-now-closed -tour.fixture tour-now-closed
  larger light-myschool-now-delayed -tour.fixture tour-now-delayed
  larger light-myschool-now-chance -tour.fixture tour-now-chance -tour.read live
  status_bar_at "10:12"
  larger light-myschool-now-nothing -tour.fixture tour-now-nothing
  # Last, since it needs a copy of the app of its own: the archive's dots over the network.
  # shellcheck source-path=SCRIPTDIR source=archive.sh
  . "$(dirname "$0")/archive.sh"
  archive_picture
  exit $FAILED
fi

# The iPad list (TOUR_SET=ipad, the map job): every screen once, light, and six of them dark, each with the
# launch arguments and the words file of its iPhone picture. The app's own line says the window it was given
# and its insets, printed for each and judged nowhere: no drawing says them.
if [ "$TOUR_SET" = ipad ]; then
  # on_ipad <light|dark> <the iPhone picture's name after its look> <screen> [more launch arguments]
  on_ipad() {
    local mode=$1 of=$2 screen=$3 name="ipad-$1-$2"; shift 3
    WORDS_OF=$mode-$of
    shoot "$mode" "$name" "$screen" diff ${1+"$@"}
    if [ "$screen" = map ]; then check_facts "$name"; fi
    WORDS_OF=""
    echo "--- $name on $SIM_DEVICE"
    grep -h -o 'tour: geometry: .*' "$LOGS/$name.err" 2>/dev/null | tail -1 | cut -c1-600 \
      || echo "(the app said no window)"
  }
  status_bar_at "8:02"
  on_ipad light pick-first myschool -tour.pick first
  on_ipad light pick myschool -tour.pick found
  status_bar_at "8:14"
  for mode in light dark; do
    on_ipad "$mode" myschool-closed-next myschool -tour.fixture tour-closed-next
  done
  on_ipad light myschool-cooked-1 myschool -tour.fixture tour-night -tour.read live -tour.habit 1
  on_ipad light myschool-why myschool -tour.fixture tour-night -tour.read live -tour.why open
  status_bar_at "6:55"
  for mode in light dark; do
    on_ipad "$mode" myschool-chance myschool -tour.fixture tour-chance-no-delay -tour.read live
  done
  on_ipad light myschool-cant-reach myschool -tour.fixture tour-closed -tour.read unreached
  on_ipad light myschool-loading myschool -tour.fixture tour-closed -tour.read loading
  for mode in light dark; do
    on_ipad "$mode" map-lights map -tour.camera national -tour.lights storm
    on_ipad "$mode" map map -tour.camera national -tour.lights country
    on_ipad "$mode" map-unreached map -tour.camera national -tour.lights unreached
  done
  on_ipad light map-card map -tour.camera national -tour.lights storm -tour.schools two -tour.card 41.743650,-88.014706
  on_ipad light search search
  on_ipad light settings-saved settings -tour.schools two
  on_ipad dark settings settings
  on_ipad light school-page settings -tour.page tour-details
  status_bar_at "8:20"
  on_ipad light callit-first callit -tour.callit first
  exit $FAILED
fi

# Ten pictures: each of the five screens with the simulator in its light look and in its
# dark look, and the app on System.
for mode in light dark; do
  for screen in myschool map callit settings search; do
    if [ "$screen" = map ]; then
      # With no school picked the map is the whole country's, with its lights (Tour/TourMap.swift).
      shoot "$mode" "$mode-map" map diff -tour.camera national -tour.lights country
      # Not where there was no time for the picture.
      if [ -f "$OUT/words/$mode-map.txt" ]; then check_facts "$mode-map"; fi
    else
      shoot "$mode" "$mode-$screen" "$screen" diff
    fi
  done
done
# My School drawn from the tour's fixtures (M1 5.4), light and dark, each at the fixture's
# own time and in its own zone: closed, status only (approved draft 3's "My School,
# closed"); closed with details known (its "closed with details"); and closed for tomorrow
# after 3:30 PM (S3: the closed screen's drawing with tomorrow's words, M1 2.4), with the
# status bar at that fixture's 4:15, then back at 6:55 for the pictures after it.
for mode in light dark; do
  shoot "$mode" "$mode-myschool-closed" myschool diff -tour.fixture tour-closed
done
for mode in light dark; do
  shoot "$mode" "$mode-myschool-details" myschool diff -tour.fixture tour-details
done
status_bar_at "4:15"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-tomorrow" myschool diff -tour.fixture tour-tomorrow
done
# What stands under a closed day, each fixture's own morning, the lights of a made-up town around the
# school (tour-map-town): the day's forecast beside the big word, the next day's chance with its reason, its
# night and its Why, the school year's strip and the schools around (tour-closed-next, at 8:14); a Friday,
# whose next chance is not out yet and whose forecast was of ice (tour-closed-friday); a closing the first
# of the year, so no strip, and a chance of 1% with no alert (tour-closed-first), light; and that closing with no snow and no ice forecast,
# only how cold it feels at 7 AM (tour-closed-cold), light. Then the first
# at the largest text size, light: judged by eye for nothing cut and nothing overlapping. And the first with
# a delay in the closing's place (tour-delayed-next), light: a word with no room beside it for the forecast,
# which goes under the day.
status_bar_at "8:14"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-closed-next" myschool diff -tour.fixture tour-closed-next
done
shoot light light-myschool-closed-next-ax5 myschool diff -tour.fixture tour-closed-next \
  -UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL
shoot light light-myschool-delayed-next myschool diff -tour.fixture tour-delayed-next
status_bar_at "6:55"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-closed-friday" myschool diff -tour.fixture tour-closed-friday
done
shoot light light-myschool-closed-first myschool diff -tour.fixture tour-closed-first
shoot light light-myschool-closed-cold myschool diff -tour.fixture tour-closed-cold
# The chance on My School (route step 6), light and dark, sheet D's D1 and D1b, from the approved
# chance page (myschool-chance-light.html): D1, the chance with no late start
# (tour-chance-no-delay), and D1b, the chance with its late start's line under it (tour-chance).
# The drafts draw 8:14; the status bar is at the fixtures' own 6:55 in the morning, since the page
# says how new its file is: "Live · 6:50 AM". Each with its files just read
# (-tour.read live), as the pictures of the chance's details below: only then is it said under the
# chance, and on the Why page, that nothing is posted yet (lead R39).
status_bar_at "6:55"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-chance" myschool diff -tour.fixture tour-chance-no-delay -tour.read live
done
for mode in light dark; do
  shoot "$mode" "$mode-myschool-chance-delay" myschool diff -tour.fixture tour-chance -tour.read live
done
# A school day whose winter alert starts too late to count (tour-late: 6:55 in the school's own zone, an
# advisory from 10 AM), light and dark, and its Why page, which says so, light. No picture showed the late
# alert's words before these.
for mode in light dark; do
  shoot "$mode" "$mode-myschool-late" myschool diff -tour.fixture tour-late -tour.read live
done
shoot light light-myschool-why-late myschool diff -tour.fixture tour-late -tour.read live -tour.why open
# The Why page of a day right after a winter closing, by its forecast high, with a storm watch out for it
# (tour-after): the longest reason the page can give.
for mode in light dark; do
  shoot "$mode" "$mode-myschool-why-after" myschool diff -tour.fixture tour-after -tour.read live -tour.why open
done
# The chance's details (R36, lane CHANCE), at the drafts' 8:14: a storm night (tour-night: the
# badge, the cold, the countdown, the night's bars and the rows) and its Why page (-tour.why
# open), light and dark; and a calm day (tour-calm: a small chance, no alert, no snow) and its
# Why page, light.
status_bar_at "8:14"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-night" myschool diff -tour.fixture tour-night -tour.read live
  shoot "$mode" "$mode-myschool-why" myschool diff -tour.fixture tour-night -tour.read live -tour.why open
done
shoot light light-myschool-calm myschool diff -tour.fixture tour-calm -tour.read live
shoot light light-myschool-why-calm myschool diff -tour.fixture tour-calm -tour.read live -tour.why open
status_bar_at "6:55"
# The first read and the update line (route step 8, sheet D's D5 and D6), light and dark, at
# the drafts' 6:55, each tour-closed at a point of its reads (-tour.read): the first reads on
# their way (D5 loading: the bones, no words); ended with no file (D5 can't reach: the
# owner's line, what happens next and the button Try again); and the files just read (D6: the closed page and the update line of
# its closings file at the panel's foot).
for mode in light dark; do
  shoot "$mode" "$mode-myschool-loading" myschool diff -tour.fixture tour-closed -tour.read loading
done
for mode in light dark; do
  shoot "$mode" "$mode-myschool-cant-reach" myschool diff -tour.fixture tour-closed -tour.read unreached
done
for mode in light dark; do
  shoot "$mode" "$mode-myschool-live" myschool diff -tour.fixture tour-closed -tour.read live
done
# The other statuses and nothing posted (route step 9, sheet D's D2 and D3), light and dark,
# each at its fixture's own time: a delay and remote learning at the drafts' 6:55, an early
# dismissal at 10:02, and a Saturday with nothing posted at 10:12, with the site's line on when
# the next chance shows under the day; then back at 6:55.
for mode in light dark; do
  shoot "$mode" "$mode-myschool-delayed" myschool diff -tour.fixture tour-delayed
done
for mode in light dark; do
  shoot "$mode" "$mode-myschool-remote" myschool diff -tour.fixture tour-remote
done
status_bar_at "10:02"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-early" myschool diff -tour.fixture tour-early
done
status_bar_at "10:12"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-nothing" myschool diff -tour.fixture tour-nothing
done
status_bar_at "6:55"
# The other days (route step 12, sheet D's D1c and D4), light and dark, each at its fixture's own
# time: tomorrow's chance in its card under today's closing, and a closing today with cards for
# tomorrow and the day after, at 6:55; the evening after a closed day, today's line under the name
# over tomorrow's chance, at 8:14, its files just read, so that both days say when they were told; and tomorrow's closing posted early, at 1:05; then back at 6:55.
for mode in light dark; do
  shoot "$mode" "$mode-myschool-beside" myschool diff -tour.fixture tour-beside
done
for mode in light dark; do
  shoot "$mode" "$mode-myschool-days" myschool diff -tour.fixture tour-days
done
status_bar_at "8:14"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-evening" myschool diff -tour.fixture tour-evening -tour.read live
done
status_bar_at "1:05"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-early-posted" myschool diff -tour.fixture tour-early-posted
done
status_bar_at "6:55"
# The whole of the site's note, and a campus (route step 13, sheet D's D8 in its details form),
# light and dark, at the draft's 8:02; then back at 6:55.
status_bar_at "8:02"
for mode in light dark; do
  shoot "$mode" "$mode-myschool-note" myschool diff -tour.fixture tour-note
done
status_bar_at "6:55"
# The season card with a remote day, its line on two (route step 14), light and dark.
for mode in light dark; do
  shoot "$mode" "$mode-myschool-season" myschool diff -tour.fixture tour-season
done
# Pick your school (lane PICK, R36), light and dark: a name typed, the made-up schools found for
# it and the first one picked, over the tabs (-tour.pick found), at the draft's 8:02; and the same screen
# as a new user meets it, with nothing typed and Continue waiting (-tour.pick first).
status_bar_at "8:02"
for mode in light dark; do
  shoot "$mode" "$mode-pick" myschool diff -tour.pick found
done
for mode in light dark; do
  shoot "$mode" "$mode-pick-first" myschool diff -tour.pick first
done
# Call it (R36): the game on a made-up book (Tour/TourCallIt.swift), every state in both looks. First one story: an
# ordinary evening at 3%; the next day at 5:10, the chance at 64%: what the "?" opens and all its rules, Closed picked with the
# amounts of flakes to choose from, 100 chosen, and the same day for a person whose twelve evenings are used up; at 8:20
# the 100 put on and the chance up, and the same after they were sold; and the morning after, won. Then what else the page
# can be: a school closed today with no chance on file, so no pick can be made; the winter break; Monday's wrong
# Closed told, its card opened, and Monday given back; the question to the person where nothing was found; a person's first
# evening; and a pick at 9:05 PM at the school, once picks have closed (10:05 on the reader's clock). Four of them once more at
# the largest text size (the system's own key, as for light-myschool-closed-ax5 below), light.
callit() {  # callit <state>...: each in both looks
  local state mode
  for state in "$@"; do
    for mode in light dark; do
      shoot "$mode" "$mode-callit-$state" callit diff -tour.callit "$state"
    done
  done
}
callit_largest() {  # callit_largest <state>
  shoot light "light-callit-$1-ax5" callit diff -tour.callit "$1" \
    -UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL
}
status_bar_at "5:10"
callit picked chosen how rules used
callit_largest chosen
callit_largest how
# The friends of a made-up group on it (Tour/TourFriends.swift), the chance at 88%, when no flakes can go on: before a pick,
# before the others' picks are looked at, looked at in both looks and at the largest text, a group of ten, and the three
# sheets: a group is made, its link, and an invitation. The same after 9 PM stands with the closed picks below.
shoot light light-callit-friends-unpicked callit diff -tour.callit unpicked -tour.friends before
for state in before looked ten make ready join; do
  shoot light "light-callit-friends-$state" callit diff -tour.callit sure -tour.friends "$state"
done
shoot dark dark-callit-friends-looked callit diff -tour.callit sure -tour.friends looked
shoot light light-callit-friends-looked-ax5 callit diff -tour.callit sure -tour.friends looked \
  -UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL
status_bar_at "8:20"
callit free on sold waits told detail back asks first break
callit_largest on
callit_largest first
status_bar_at "7:05"
callit won
status_bar_at "10:05"
callit closed
shoot light light-callit-friends-told callit diff -tour.callit closed -tour.friends told
status_bar_at "6:55"
# The largest text size (M1 6.4): the closed screen of tour-closed, light, with the reader's
# text at Accessibility XXXL, the largest. Judged by eye for one thing: nothing cut, nothing
# overlapping, the panel scrolls; its words are the closed screen's. The launch argument is
# the system's own key for the text size, not one of the tour's, and lasts for this launch.
shoot light light-myschool-closed-ax5 myschool diff -tour.fixture tour-closed \
  -UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL
# The stored choice beats the phone: forced Dark on a light simulator, forced Light on a
# dark one. Only keys that begin with tour. are passed, never the app's own key: a launch
# argument would shadow the stored value for the whole run.
shoot light light-settings-forced-dark settings diff -tour.appearance dark
shoot dark dark-settings-forced-light settings diff -tour.appearance light
# Started on a stored Dark with the simulator light, then switched back to System in code
# after the first frame. The picture must be light.
shoot light light-settings-dark-then-system settings diff -tour.appearance dark -tour.then system
# Settings with schools saved (R36d): the first two schools of a made-up name, kept in a store of
# the tour's own (-tour.schools two, Tour/TourSchools.swift), the first the home school.
shoot light light-settings-saved settings diff -tour.schools two
# The negative sample of the pixel step's "no Outside screen row" run on an iPhone: the row
# forced on for this one picture (tour.row shown, debug only). That run must find the row
# here, so a picture known to be wrong is shown to fail it; its words are those of the
# Duo's Settings.
shoot light light-settings-forced-row settings diff -tour.row shown
# The simulator's language set to Spanish and a 24-hour region: do the words iOS itself
# draws change when the app ships English only? Judged by eye.
shoot light light-search-es search diff -AppleLanguages "(es)" -AppleLocale es_ES
# The read of a predictions file of today's size, its seconds and memory printed (route step
# 3, LR-3; measure above).
measure measure-parse
# The machine probe: the top half of the screen is a Metal view cleared to one teal and
# presented once, with two glass controls over it. Its file holds facts about this machine
# (the Metal device's name, whether a drawable was presented), not words: it is printed
# and uploaded, never compared with a committed file. Whether the teal shows in the
# picture is read by ios/tools/pixels.swift and printed as yes or no.
shoot dark dark-probe probe nodiff
if [ "$DUO_FAILED" = 1 ]; then FAILED=1; fi
exit $FAILED
