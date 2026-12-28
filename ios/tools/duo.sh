#!/bin/bash
# The picture tour on the iPhone Duo. tour.sh runs this on the iOS 27 leg only, after its
# own tour, with the tour's phone shut down, and gives it DUO_BUDGET: the seconds it may
# take before the job's 40 minutes are in danger. Each stage starts only if the budget
# still holds it.
#
# What the measuring runs found (iOS app runs 43129256570 to 43166875190):
#   - The "iPhone Duo" device type (iPhone19,4) is made by the iOS 27.1 runtime and by the
#     27.2 runtime built for it (iOS-27-2-iPhone19-4), not by the ordinary 27.2. It boots
#     on 27.1 in 60 to 210 s; on the other it once did not boot within 280 s, so 27.1 goes
#     first.
#   - It is ONE device with TWO screens, and simctl needs one named for every picture:
#     --display=1 is "LCD", the outer screen, 1398 x 2034 px at 3x; --display=3 is
#     "LCD-1", the inner screen, 2007 x 2853 px at 3x.
#   - The app starts on the outer screen, the phone closed. The app itself reports a
#     window of 466 x 678 pt with the safe area's right inset 84, compact width and
#     regular height, and the system's tab bar moved to a column on the right (x 397,
#     69 wide), its three tabs in a bottom-aligned platter, icons only, and the search
#     button apart below it.
#   - The phone cannot be opened on this image: simctl has no fold, hinge or posture
#     command, neither have CoreSimulator, SimulatorKit or the Duo's profile, the image
#     has no Simulator.app (whose Device menu might), the screens' power switches do not
#     move the app, and the inner screen stays black in every picture.
#
# So this script:
#   1. prints what the Duo's runtimes hold about a hinge (SpringBoardFoundation's
#      hinge-samples.csv), before any boot, and what the iOS SDK's UIKit and SwiftUI say
#      about an outer or cover display, a fold, a posture or a hinge (the app knows the
#      Duo by its model name, Shell/ThisPhone.swift, because no documented call was known);
#   2. boots a Duo, the iOS 27.1 runtime first, and installs the app;
#   3. takes the tour CLOSED: My School, Map, Call it, Settings and the search tab, with
#      the simulator light and then dark, the app on System and the Outside screen setting
#      on its first choice, Beside the map (A), each picture from the outer screen into
#      ios/out/full/duo/duo-closed-<look>-<screen>[-<variant>].png. My School is drawn from
#      the tour fixture tour-closed (M1 5.4: duo-closed-<look>-myschool-closed, S1 in A).
#      The words of each picture are compared with
#      tools/tour-words/duo/<look>-<screen>-<variant>.txt where there is one (My School's
#      pictures: M1's three, the chance's three and the first read's three), else tools/tour-words/duo/<look>-<screen>.txt where there is one
#      (Settings, which has the Outside screen row only on the Duo), else with the iPhone's
#      tools/tour-words/<look>-<screen>.txt. The app must say this phone has an outside
#      screen, and its own last geometry line is read: on the four tab screens the
#      system's tab bar must stand upright on the right;
#   4. then the chance on My School (route step 6, sheet D's D1 and D1b), with the status bar
#      at 6:55, the fixtures' own morning, since the page says "Live · 6:50 AM": D1 (the fixture tour-chance-no-delay) Beside the map
#      (duo-closed-<look>-myschool-chance) and Under the controls
#      (duo-closed-<look>-myschool-chance-under), light and dark, and D1b (tour-chance, its late
#      start's line under the chance) Beside the map, light only
#      (duo-closed-light-myschool-chance-delay), as the route's LR-11 counts them: 5 pictures;
#      and then the Why page over that chance (-tour.why open: duo-closed-light-myschool-why), light
#      only: 1 picture. It covers the tabs, and the system stands its bar's button under the clock (iOS app
#      run 51689163344), so the app's geometry line is printed and not judged;
#   4b. then the first read on My School (route step 8, sheet D's D5), tour-closed at a point
#      of its reads (-tour.read), Beside the map, light only, at 6:55, as the route's LR-11
#      counts them: the first reads on their way (duo-closed-light-myschool-loading) and ended
#      with no file (duo-closed-light-myschool-cant-reach): 2 pictures (LEAD-RULINGS R35). D5
#      in dark and D6 (the update line, -live) in light and dark wait for route step 2's split
#      of the Duo's pictures, which this job's 1000 s could not hold; closed() keeps their
#      launches (loading, cant-reach, live) for it;
#   4c. then Pick your school with a school picked (-tour.pick found), light only
#      (duo-closed-light-myschool-pick): Continue must be the phone's own round button in the
#      column of the system's side controls (the side controls' own pixel line), with no tab bar
#      there (the app's own geometry line: the tabs wait until a school is picked), and no wide
#      button at the sheet's foot; and the same screen as a new user meets it, with nothing typed
#      and that button waiting (-tour.pick first: duo-closed-light-myschool-pick-first), light;
#   4d. then what version 4 added (lead R39), light only, Beside the map: the saved schools' days in
#      My School's panel over the made-up storm (-tour.schools storm, -tour.stands list: duo-closed-light-map-saved),
#      whose facts are printed and not judged; and
#      any school's page in the system's sheet over Settings (-tour.page: duo-closed-light-settings-page);
#   5. then the Outside screen setting, light and dark: Settings with Under the controls
#      (B) chosen (duo-closed-<look>-settings-under), My School with details known in A
#      (duo-closed-<look>-myschool-details, the fixture tour-details: S2 in A) and My
#      School closed in B (duo-closed-<look>-myschool-closed-under, tour-closed with Under
#      the controls: S1 in B). The pixel step holds the column's ground in each: the map's
#      in A, the panel's in B (M1 5.4);
#   6. that a choice made in Settings is kept across a launch: Under the controls chosen in
#      code through the tiles' own call (duo-closed-light-settings-chose-under), then the
#      app stopped and started again without the tour touching the kept layout
#      (duo-closed-light-settings-kept);
#   6b. then, light only, with the status bar at 5:10 as on the iPhone's: Call it with the
#      game, Beside the map (-tour.callit picked: duo-closed-light-callit-picked);
#   6c. and the last, light, with the status bar at 8:14: My School on a closed day with all that can stand under it, Beside the map (the
#      fixture tour-closed-next: duo-closed-light-myschool-closed-next), 32 pictures in all;
#   7. pictures the inner screen once with the app running, to say what it holds, and prints what
#      this Xcode's devicectl says of a fold (Apple documents only Device Hub's buttons for it).
#      The open layout is pictured on the map job's iPhone instead (tour.sh, -tour.room open);
#   8. prints every picture as a grid of colors (tools/grid.swift), because the pictures
#      of this leg stay in its own artifact, and the band of the Settings pictures that
#      holds the Outside screen row (y 200 to 352 pt) at one cell per point.
# After each picture it counts the black pixels where the Dynamic Island is (x 393 to 443,
# y 15 to 72 pt, above the time): run 43204344211 found a black disc there in three light
# pictures taken one after another (a system drawing that came and went: the dark ones of
# the same launches 4 seconds later had none). If one is there, the picture is kept aside
# (ios/out/duo/<name>-island.png, printed as a grid too) and taken again, up to twice, 4
# seconds apart. Not on My School's dark pictures, nor the dark map: there the map's own ground lies under
# the time (the map runs under the column, M1 2.5 D2, and the panel's top is lower, at 114
# to 140), and it is black in the dark look (mapBg #000000, d3t/app.css:102), so the count
# could not tell a disc from it (run 43683309760 counted all 25,650 pixels black there).
# The status bar is set as approved draft 3 and its Duo mock-ups draw it (M1 5.3): 6:55,
# four signal bars, full Wi-Fi and the battery 85% full, discharging
# (myschool-closed-light.html:153; app.js:117-121; duo.js:18, :54), for the chance too, whose
# fixtures are of that morning (its mock-ups draw 8:14, closed-chance-light.html).
# The pixel step (tools/pixels.swift) reads the closed pictures with the others.
#
# It ends with status 1 when a check fails: a screen that never says it is ready or cannot
# be pictured, a picture's words changed, the app not knowing it is on a Duo, or a tab
# screen's tab bar not on the right; and, once this image has the Duo's device type and a
# runtime that makes it, when the Duo does not boot, the app cannot be installed, or fewer
# than all 32 pictures were taken (out of time included). Only an image with no Duo device
# type, or no runtime that makes one, is said and ends with 0.
#
# Bash 3.2 on macOS: no associative arrays, no mapfile.
set -uo pipefail
BUNDLE=com.snowlightmap.app
APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
DUO="iPhone Duo"
OUTER=1
INNER=3
BUDGET=${DUO_BUDGET:-600}
OUT=ios/out
SHOTS="$OUT/full/duo"
mkdir -p "$SHOTS" "$OUT/duo" "$OUT/logs" "$OUT/words"
LOGS="$(cd "$OUT/logs" && pwd)"
GRID="$RUNNER_TEMP/grid"
# The seconds kept back for the grids at the end, after the budget's last stage: run
# 43217555420 printed 11 pictures at 96 columns and 3 bands in 15 s.
GRID_TIME=60

# limit <seconds> <command...>: the command, stopped when the time is up (macOS has no
# timeout command; perl's alarm outlives the exec).
limit() {
  local seconds=$1; shift
  perl -e 'alarm shift; exec @ARGV or die "exec failed: $!\n"' "$seconds" "$@"
}
# room <seconds> <what>: true when the budget still holds that many seconds besides the grids'.
room() {
  if [ $((BUDGET - GRID_TIME - SECONDS)) -ge "$1" ]; then return 0; fi
  echo "::warning::The Duo's tour stopped before $2: $((BUDGET - SECONDS)) of its $BUDGET seconds were left."
  return 1
}
say() { echo "[duo $SECONDS s] $*"; }
FAILED=0
fail() { echo "::error::$*"; FAILED=1; }
# The pictures the tour must take, once the Duo exists.
TOTAL=32
# give_up <why>: a failure that ends the Duo's tour here.
give_up() { fail "$*"; say "the Duo's tour stops: status 1"; exit 1; }

say "budget $BUDGET s"
# The grid tool is built while the simulator boots.
xcrun swiftc -O ios/tools/grid.swift -o "$GRID" >"$LOGS/grid-build.txt" 2>&1 &
GRID_BUILD=$!

DEVTYPE=$(xcrun simctl list devicetypes -j | jq -r --arg d "$DUO" '[.devicetypes[] | select(.name == $d) | .identifier] | first // empty')
if [ -z "$DEVTYPE" ]; then
  echo "::warning::This image has no '$DUO' device type."
  xcrun simctl list devicetypes | grep -i iphone || true
  exit 0
fi
# The runtimes that list the Duo: 27.1 first, then the one built for it (its identifier
# names iPhone19-4), then the others, newest first.
RUNTIMES=$(xcrun simctl list runtimes -j | jq -r --arg d "$DEVTYPE" '[.runtimes[]
  | select(.isAvailable and ((.name // "") | startswith("iOS 27."))
      and (((.supportedDeviceTypes // []) | map(.identifier) | index($d)) != null))]
  | sort_by((if .version == "27.1" then 2 elif (.identifier | test("iPhone19-4")) then 1 else 0 end), (.version | split(".") | map(tonumber)))
  | reverse | .[] | "\(.identifier)"')
echo "runtimes that make an '$DUO', in the order tried: $(echo $RUNTIMES)"
# runtime_root <runtime id>: the runtime's root folder, where its system files are.
runtime_root() {
  xcrun simctl list runtimes -j | jq -r --arg r "$1" '[.runtimes[] | select(.identifier == $r) | .runtimeRoot] | first // empty'
}
echo "=== The hinge samples each Duo runtime holds"
for CANDIDATE in $RUNTIMES; do
  HINGE="$(runtime_root "$CANDIDATE")/System/Library/PrivateFrameworks/SpringBoardFoundation.framework/hinge-samples.csv"
  if [ -f "$HINGE" ]; then
    echo "--- $CANDIDATE: hinge-samples.csv, $(wc -l < "$HINGE" | tr -d ' ') lines, $(wc -c < "$HINGE" | tr -d ' ') bytes; the first 6 lines and the last 2:"
    head -6 "$HINGE" | cut -c1-200
    tail -2 "$HINGE" | cut -c1-200
  else
    echo "--- $CANDIDATE: no hinge-samples.csv"
  fi
done

echo "=== What the iOS SDK says about an outer display, a fold, a posture or a hinge"
SDK=$(xcrun --sdk iphonesimulator --show-sdk-path 2>/dev/null || true)
echo "SDK: ${SDK:-not found}"
for FW in UIKit SwiftUI; do
  D="$SDK/System/Library/Frameworks/$FW.framework"
  if [ -z "$SDK" ] || [ ! -d "$D" ]; then echo "--- $FW: no framework folder"; continue; fi
  echo "--- $FW: the matching lines, each once, with how often it comes (at most 40)"
  ( export LC_ALL=C
    limit 40 grep -r -I -h -o --line-buffered -E \
      '.{0,70}([Oo]uter ?[Dd]isplay|[Oo]uter ?[Ss]creen|[Cc]over ?[Dd]isplay|[Ff]old(ed|able|State|Posture)|[Pp]osture|[Hh]inge|[Dd]uo[A-Z]|[Dd]ual ?[Dd]isplay).{0,70}' \
      "$D" 2>/dev/null | tr -s ' \t' ' ' | cut -c1-200 | sort | uniq -c | sort -rn | head -40 )
done
# Run 43192616125 found UIKit's hinge interaction (UIHinge.h, UIHingeInteraction.h, iOS
# 27.1): their declarations, for whoever decides how the app knows a Duo.
for H in UIHinge.h UIHingeInteraction.h; do
  F="$SDK/System/Library/Frameworks/UIKit.framework/Headers/$H"
  if [ -n "$SDK" ] && [ -f "$F" ]; then
    echo "--- $H: $(wc -l < "$F" | tr -d ' ') lines; its lines that are not blank, comments or imports"
    grep -v -E '^[[:space:]]*($|//|#import|#if|#endif|#else)' "$F" | cut -c1-220 | head -60
  else
    echo "--- $H: not in this SDK"
  fi
done

RUNTIME=""
UDID=""
for CANDIDATE in $RUNTIMES; do
  if UDID=$(xcrun simctl create snowlight-duo "$DEVTYPE" "$CANDIDATE" 2>"$LOGS/duo-create.txt"); then
    RUNTIME=$CANDIDATE
    break
  fi
  UDID=""
  echo "runtime $CANDIDATE did not make an '$DUO': $(tr '\n' ' ' < "$LOGS/duo-create.txt")"
done
if [ -z "$UDID" ]; then
  echo "::warning::No runtime on this image makes an '$DUO'."
  exit 0
fi
trap 'xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true; xcrun simctl delete "$UDID" >/dev/null 2>&1 || true' EXIT
say "an '$DUO' on $RUNTIME: $UDID"
room 300 "the boot" || give_up "The Duo's tour had no time left for the boot."
if ! limit 280 xcrun simctl boot "$UDID" || ! limit 280 xcrun simctl bootstatus "$UDID" -b >/dev/null; then
  give_up "The '$DUO' did not boot within 280 s on $RUNTIME."
fi
say "the Duo is up"
# status_bar_at <time>: the override at that time.
status_bar_at() {
  xcrun simctl status_bar "$UDID" override --time "$1" --batteryState discharging --batteryLevel 85 \
    --wifiBars 3 --cellularBars 4 || echo "::warning::The Duo's status bar override at $1 was refused."
}
status_bar_at "6:55"
# A notice of iOS's own over a picture: seen, waited out, and the picture taken again (tools/notice.sh).
# shellcheck source-path=SCRIPTDIR source=notice.sh
. "$(dirname "$0")/notice.sh"
room 200 "the install" || give_up "The Duo's tour had no time left to install the app."
if ! limit 180 xcrun simctl install "$UDID" "$APP"; then
  give_up "The app could not be installed on the '$DUO' within 180 s."
fi
say "the app is installed"

DATA=""
READY=""
# launch <light|dark> <name> <screen> [tour arguments...]: the app on a tour screen,
# waited for: 150 s for the first launch (a cold app on a fresh simulator), 90 s for the
# others, and then once more with the app started again, as the iPhone's tour does (run
# 43217555420 waited 170 s in vain for one launch some 9 minutes after the boot; run
# 43192616125 saw a launch take 160 s at the same point). 0 when the screen said it was
# ready; 2 when the budget ran out while waiting; 1 otherwise.
LAUNCHES=0
launch() {
  local tries=0 got=1
  while [ $tries -lt 2 ]; do
    tries=$((tries + 1))
    launch_once "$@" && return 0
    got=$?
    [ $got -eq 2 ] && return 2
    if [ $tries -lt 2 ]; then
      room 100 "another try at '$2'" || return 2
      say "'$2' did not come up; the app is started again"
    fi
  done
  return $got
}
# The look the simulator was last set to.
LOOK=none
launch_once() {
  local mode=$1 name=$2 screen=$3 i=0 halves=180
  shift 3
  LAUNCHES=$((LAUNCHES + 1))
  if [ $LAUNCHES -eq 1 ]; then halves=300; fi
  xcrun simctl ui "$UDID" appearance "$mode" || echo "the simulator's look could not be set to $mode"
  # An app started while the look is changing can keep the one before it: in run 51765914996 the first
  # dark picture was drawn light.
  if [ "$mode" != "$LOOK" ]; then LOOK=$mode; sleep 3; fi
  if [ -n "$DATA" ]; then rm -f "$DATA/Documents/tour/$name.txt"; fi
  if ! limit 150 xcrun simctl launch --terminate-running-process \
      --stdout="$LOGS/$name.out" --stderr="$LOGS/$name.err" "$UDID" "$BUNDLE" \
      -tour.screen "$screen" -tour.name "$name" "$@" >/dev/null; then
    say "the app did not start for '$name'"
    return 1
  fi
  if [ -z "$DATA" ]; then DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null || true); fi
  READY="$DATA/Documents/tour/$name.txt"
  while [ ! -f "$READY" ] && [ $i -lt $halves ] && [ $((BUDGET - GRID_TIME - SECONDS)) -gt 20 ]; do sleep 0.5; i=$((i + 1)); done
  if [ ! -f "$READY" ]; then
    if [ $i -lt $halves ]; then say "'$name' was not ready when the time ran out"; return 2; fi
    say "'$name' never said it was ready"
    tail -20 "$LOGS/$name.err" 2>/dev/null || true
    return 1
  fi
  say "'$name' is ready"
  # The words file is written about 0.6 s after the screen appears; two seconds more let
  # a slow simulator finish drawing.
  sleep 2
}
# geometry <name>: the last line the app wrote about its window on this launch.
geometry() {
  grep -o 'geometry: .*' "$LOGS/$1.err" 2>/dev/null | tail -1 | cut -c1-1200
}
# bar_on_right <name> <judged: yes|no>: reads the system's tab bar from the app's last
# geometry line. On the closed Duo it stands upright on the right: its left edge past the
# middle of the window, and taller than it is wide.
bar_on_right() {
  local name=$1 judged=$2 line window bar verdict
  line=$(geometry "$name")
  echo "$name: $line"
  window=$(echo "$line" | grep -o 'window [0-9.]* x [0-9.]* pt' | head -1)
  bar=$(echo "$line" | grep -o '[ ,]UITabBar at x [0-9.]* y [0-9.]* w [0-9.]* h [0-9.]*' | head -1 | sed 's/^[ ,]*//')
  verdict=$(echo "$window|$bar" | awk -F'|' '{
      split($1, a, " "); split($2, b, " ");
      if (a[2] == "" || b[4] == "") { print "unknown"; exit }
      if (b[4] + 0 > a[2] / 2 && b[10] + 0 > b[8] + 0) print "right"; else print "elsewhere" }')
  if [ "$verdict" = right ]; then
    say "$name: the system's tab bar stands upright on the right ($bar; $window): ok"
  elif [ "$judged" = yes ]; then
    fail "$name: the system's tab bar does not stand upright on the right (${bar:-no UITabBar in the last geometry line of the app}; ${window:-no window size in it})."
  else
    say "$name: the system's tab bar does not stand upright on the right (${bar:-no UITabBar in the last geometry line of the app}); not judged on this screen"
  fi
}

# bar_gone <name>: on Pick your school the side column is Continue's alone, so the app's last
# geometry line must name no tab bar in the window.
bar_gone() {
  local name=$1 line
  line=$(geometry "$name")
  echo "$name: $line"
  if [ -z "$line" ]; then
    fail "$name: the app wrote no geometry line."
  elif grep -q '[ ,]UITabBar at ' <<< "$line"; then
    fail "$name: a tab bar stands behind Pick your school, whose Continue has the side column to itself."
  else
    say "$name: no tab bar in the window: ok"
  fi
}

TAKEN=0
MISSES=0
CHANGED=0
ISLANDS=0
GRID_STATE=""
# grid_built: true when the grid tool is built, without waiting for it: while it is still
# being built (run 43217555420 took 425 s to build it beside the boot and the install), a
# picture gets no Dynamic Island count, and says so.
grid_built() {
  if [ -z "$GRID_STATE" ] && kill -0 "$GRID_BUILD" 2>/dev/null; then return 1; fi
  grid_ready
}
# grid_ready: true once the grid tool is built (waited for once, the first time asked).
grid_ready() {
  if [ -z "$GRID_STATE" ]; then
    if wait "$GRID_BUILD"; then
      GRID_STATE=yes; say "grid.swift built"
    else
      GRID_STATE=no; echo "grid.swift did not build:"; tail -20 "$LOGS/grid-build.txt"
    fi
  fi
  [ "$GRID_STATE" = yes ]
}
# island <picture>: the number of black pixels where the Dynamic Island is, above the time
# at the top of the side column (x 393 to 443 pt, y 15 to 72 pt), or 0 when it cannot be
# counted.
island() {
  local n
  n=$("$GRID" black 1180 45 1330 216 "$1" 2>/dev/null | awk '$1 == "black" {print $3}')
  echo "${n:-0}"
}
# shot <name>: the outer screen's picture, with one more, slower try.
shot() {
  limit 30 xcrun simctl io "$UDID" screenshot --type=png --display="$OUTER" "$SHOTS/$1.png" >"$LOGS/duo-shot.txt" 2>&1 && return 0
  say "the picture of '$1' did not come in 30 s; one more try"
  sleep 2
  limit 60 xcrun simctl io "$UDID" screenshot --type=png --display="$OUTER" "$SHOTS/$1.png" >"$LOGS/duo-shot.txt" 2>&1
}
# again <light|dark> <name> <screen> [arguments]: the app started once more and one last picture, after
# both tries of shot gave none. Runs 51187756453 and 51193723981 each lost 2 to 3 minutes to one
# picture (another one each time) before this Xcode's simulator answered again: the first came
# with the second try, the second just after it was given up.
again() {
  room 150 "'$2' once more" || return 1
  say "no picture of '$2' in two tries; the app starts again for a last one"
  launch "$@" || return 1
  shot "$2"
}
# closed <light|dark> <screen> [variant]: one picture of the tour, the phone closed. The
# variant names what the Outside screen setting is for the picture, and on My School the
# tour fixture it is drawn from: none (a fresh install's, Beside the map), under (Under the
# controls), chose-under and kept (Settings: chosen in code, then kept across a launch);
# My School's closed (tour-closed, Beside the map), details (tour-details, Beside the
# map) and closed-under (tour-closed, Under the controls), M1 5.4, and closed-next (tour-closed-next,
# Beside the map: the forecast, the next day's card, the strip and the schools around); the chance's chance
# (tour-chance-no-delay, Beside the map), chance-under (the same, Under the controls) and
# chance-delay (tour-chance, Beside the map), route step 6, each with its files just read
# (-tour.read live: "Not posted yet" is said only then), and why (the Why page over
# chance-delay's day); the first read's loading,
# cant-reach and live (tour-closed at a point of its reads, -tour.read, Beside the map),
# route step 8, of which the tour takes the first two in light only until route step 2 (R35);
# pick (Pick your school, a name typed and the first school picked) and pick-first (the same with
# nothing typed); the map's saved (the storm's lights and three of its schools saved);
# Settings' page (a school's page over it); and Call it's picked (the tour's own game, a side
# picked, Beside the map).
# 1 when the tour must
# stop: no time left (said, not a failure), or two screens in a row that never came up or
# could not be pictured (a failure, as on the iPhone's tour).
closed() {
  local mode=$1 screen=$2 variant=${3:-} need=40 judged=yes started=0 name expected
  name="duo-closed-$mode-$screen${variant:+-$variant}"
  set --
  case "$variant" in
    under) set -- -tour.outside under ;;
    closed) set -- -tour.outside beside -tour.fixture tour-closed ;;
    closed-next) set -- -tour.outside beside -tour.fixture tour-closed-next ;;
    details) set -- -tour.outside beside -tour.fixture tour-details ;;
    closed-under) set -- -tour.outside under -tour.fixture tour-closed ;;
    chance) set -- -tour.outside beside -tour.fixture tour-chance-no-delay -tour.read live ;;
    chance-under) set -- -tour.outside under -tour.fixture tour-chance-no-delay -tour.read live ;;
    chance-delay) set -- -tour.outside beside -tour.fixture tour-chance -tour.read live ;;
    why) set -- -tour.outside beside -tour.fixture tour-chance -tour.read live -tour.why open ;;
    loading) set -- -tour.outside beside -tour.fixture tour-closed -tour.read loading ;;
    cant-reach) set -- -tour.outside beside -tour.fixture tour-closed -tour.read unreached ;;
    live) set -- -tour.outside beside -tour.fixture tour-closed -tour.read live ;;
    pick) set -- -tour.outside beside -tour.pick found ;;
    pick-first) set -- -tour.outside beside -tour.pick first ;;
    saved) set -- -tour.outside beside -tour.camera national -tour.lights storm -tour.schools storm -tour.stands list ;;
    page) set -- -tour.outside beside -tour.page tour-details ;;
    picked) set -- -tour.outside beside -tour.callit picked ;;
    chose-under) set -- -tour.outsideThen under ;;
    kept) set -- -tour.outside kept ;;
  esac
  # With no school picked the map is the whole country's.
  if [ "$screen" = map ] && [ -z "$variant" ]; then
    set -- -tour.outside beside -tour.camera national -tour.lights country
  fi
  if [ $TAKEN -eq 0 ]; then need=150; fi
  room $need "'$name'" || return 1
  launch "$mode" "$name" "$screen" "$@" || started=$?
  if [ $started -eq 2 ]; then
    echo "::warning::The Duo's tour ran out of time on '$name'."
    return 1
  fi
  if [ $started -ne 0 ]; then
    fail "The Duo's screen '$name' never said it was ready."
    MISSES=$((MISSES + 1))
    if [ $MISSES -ge 2 ]; then echo "::error::Two of the Duo's screens in a row never came up. Its tour stops here."; return 1; fi
    return 0
  fi
  # Run 43192616125 once waited past 30 s for a picture that the next screen's took in 3 s:
  # one more try, with longer to answer, before the picture counts as not taken.
  if ! shot "$name" && ! again "$mode" "$name" "$screen" "$@"; then
    fail "No picture of the Duo's outer screen could be taken for '$name': $(tr '\n' ' ' < "$LOGS/duo-shot.txt" | cut -c1-300)"
    rm -f "$SHOTS/$name.png"
    MISSES=$((MISSES + 1))
    if [ $MISSES -ge 2 ]; then echo "::error::Two of the Duo's pictures in a row could not be taken. Its tour stops here."; return 1; fi
    return 0
  fi
  MISSES=0
  # Something black where the Dynamic Island is: kept aside, and the picture taken again.
  # Not where the map's black ground lies under the time (dark My School and the dark map).
  if [ "$mode" = dark ] && { [ "$screen" = myschool ] || [ "$screen" = map ]; }; then
    say "$name: no Dynamic Island count: the map's ground under the time is black in the dark look (mapBg #000000)"
  elif ! grid_built; then
    say "$name: the grid tool is still being built; no Dynamic Island count for this picture"
  else
    local tries=0 black
    black=$(island "$SHOTS/$name.png")
    while [ "$black" -ge 500 ] && [ $tries -lt 2 ]; do
      tries=$((tries + 1))
      ISLANDS=$((ISLANDS + 1))
      if [ $tries -eq 1 ]; then cp "$SHOTS/$name.png" "$OUT/duo/$name-island.png"; fi
      say "$name: $black black pixels where the Dynamic Island is (x 393-443, y 15-72 pt): the system drew there; kept as ios/out/duo/$name-island.png, the picture taken again in 4 s (try $tries)"
      sleep 4
      shot "$name" || break
      black=$(island "$SHOTS/$name.png")
    done
    if [ "$black" -ge 500 ]; then
      echo "::warning::$name: still $black black pixels where the Dynamic Island is; the picture is kept with them."
    elif [ $tries -gt 0 ]; then
      say "$name: taken again, nothing black where the Dynamic Island is ($black)"
    fi
  fi
  without_notice "$SHOTS/$name.png" "$name" shot "$name"
  TAKEN=$((TAKEN + 1))
  say "$name: $(sips -g pixelWidth -g pixelHeight "$SHOTS/$name.png" | tail -2 | tr -s ' \n' ' ')"
  cp "$READY" "$OUT/words/$name.txt"
  expected="ios/tools/tour-words/duo/$mode-$screen${variant:+-$variant}.txt"
  [ -f "$expected" ] || expected="ios/tools/tour-words/duo/$mode-$screen.txt"
  [ -f "$expected" ] || expected="ios/tools/tour-words/$mode-$screen.txt"
  if ! diff -u "$expected" "$OUT/words/$name.txt"; then
    CHANGED=$((CHANGED + 1))
    fail "The model's words for '$name' are not those of $expected."
  fi
  say "$name: $(grep -o 'hinge: .*' "$LOGS/$name.err" 2>/dev/null | head -4 | tr '\n' ';' | cut -c1-300)"
  if [ "$screen" = myschool ]; then
    say "$name: $(grep -o 'my school: .*' "$LOGS/$name.err" 2>/dev/null | tail -1 | cut -c1-400)"
  fi
  if grep -q 'this phone has an outside screen: yes' "$LOGS/$name.err" 2>/dev/null; then
    say "$name: the app knows it is on a phone with an outside screen"
  else
    fail "$name: the app did not say this phone has an outside screen ($(grep -o 'this phone has an outside screen: [a-z]*' "$LOGS/$name.err" 2>/dev/null | head -1))."
  fi
  if [ "$variant" = pick ] || [ "$variant" = pick-first ]; then
    bar_gone "$name"
    return 0
  fi
  if [ "$screen" = map ]; then
    say "$name: $(grep -h -o -E "tour: the map's sheet .*" "$LOGS/$name.err" 2>/dev/null | tail -1)"
    grep -E '^(map: |map views made|network requests|panel: |window: )' "$DATA/Documents/tour/$name.facts.txt" 2>/dev/null | sed "s/^/$name: /" || true
  fi
  # The sheet of a school's page may take the tab bar's place, and the Why page covers the tabs.
  if [ "$screen" = search ] || [ "$variant" = page ] || [ "$variant" = why ]; then judged=no; fi
  bar_on_right "$name" "$judged"
}

echo "=== The tour on the Duo, closed (the outer screen)"
STOPPED=no
for mode in light dark; do
  for pair in "myschool closed" map callit settings search; do
    # shellcheck disable=SC2086
    if ! closed "$mode" $pair; then STOPPED=yes; break; fi
  done
  [ "$STOPPED" = no ] || break
done
say "closed: $TAKEN of 10 pictures"

echo "=== The chance on My School (route step 6): D1 Beside the map and Under the controls, light and dark; D1b and its Why page Beside the map, light"
if [ "$STOPPED" = no ]; then
  for mode in light dark; do
    for pair in "myschool chance" "myschool chance-under"; do
      # shellcheck disable=SC2086
      if ! closed "$mode" $pair; then STOPPED=yes; break; fi
    done
    [ "$STOPPED" = no ] || break
  done
  if [ "$STOPPED" = no ] && ! closed light myschool chance-delay; then STOPPED=yes; fi
  if [ "$STOPPED" = no ] && ! closed light myschool why; then STOPPED=yes; fi
fi
say "the chance: $TAKEN of 16 pictures"

echo "=== The first read on My School (route step 8): D5 loading and can't reach, Beside the map, light"
if [ "$STOPPED" = no ]; then
  for pair in "myschool loading" "myschool cant-reach"; do
    # shellcheck disable=SC2086
    if ! closed light $pair; then STOPPED=yes; break; fi
  done
fi
say "the first read: $TAKEN of 18 pictures"

echo "=== Pick your school (R15, R18): Continue among the system's side controls, light; a school picked, and nothing typed yet"
if [ "$STOPPED" = no ]; then
  for pair in "myschool pick" "myschool pick-first"; do
    # shellcheck disable=SC2086
    if ! closed light $pair; then STOPPED=yes; break; fi
  done
fi
say "Pick your school: $TAKEN of 20 pictures"

echo "=== The saved schools' days over the map, and a school's page (lead R39), Beside the map, light"
if [ "$STOPPED" = no ]; then
  for pair in "map saved" "settings page"; do
    # shellcheck disable=SC2086
    if ! closed light $pair; then STOPPED=yes; break; fi
  done
fi
say "the saved schools and a page: $TAKEN of 22 pictures"

echo "=== The Outside screen setting on the Duo, closed: B chosen, My School with details in A and closed in B"
if [ "$STOPPED" = no ]; then
  for mode in light dark; do
    for pair in "settings under" "myschool details" "myschool closed-under"; do
      # shellcheck disable=SC2086
      if ! closed "$mode" $pair; then STOPPED=yes; break; fi
    done
    [ "$STOPPED" = no ] || break
  done
fi
say "closed with the setting: $TAKEN of 28 pictures"

echo "=== A choice made in Settings, kept across a launch"
if [ "$STOPPED" = no ]; then
  for pair in "settings chose-under" "settings kept"; do
    # shellcheck disable=SC2086
    if ! closed light $pair; then STOPPED=yes; break; fi
  done
fi
say "with the kept choice: $TAKEN of 30 pictures"

echo "=== Call it with the game (R36), a side picked, Beside the map, light"
if [ "$STOPPED" = no ]; then
  status_bar_at "5:10"
  if ! closed light callit picked; then STOPPED=yes; fi
fi
say "Call it: $TAKEN of $TOTAL pictures"

echo "=== My School on a closed day with all that can stand under it, Beside the map, light"
if [ "$STOPPED" = no ]; then
  status_bar_at "8:14"
  if ! closed light myschool closed-next; then STOPPED=yes; fi
fi
say "a closed day whole: $TAKEN of $TOTAL pictures"

echo "=== Open (the inner screen)"
if [ $TAKEN -gt 0 ] && room 30 "the picture of the inner screen"; then
  if limit 30 xcrun simctl io "$UDID" screenshot --type=png --display="$INNER" "$OUT/duo/duo-inner.png" >"$LOGS/duo-shot.txt" 2>&1; then
    say "duo-inner, with the app running on the outer screen: $(sips -g pixelWidth -g pixelHeight "$OUT/duo/duo-inner.png" | tail -2 | tr -s ' \n' ' ')"
  else
    say "no picture of the inner screen: $(tr '\n' ' ' < "$LOGS/duo-shot.txt" | cut -c1-300)"
  fi
fi
echo "The phone cannot be opened on this image (no documented command, no Device Hub window): no open picture."
if [ $TAKEN -gt 0 ] && room 15 "devicectl's words on a fold"; then
  limit 10 xcrun devicectl help device 2>/dev/null | grep -i -E 'fold|hinge|pose|posture|orient' || echo "devicectl's device commands name no fold, hinge, pose or orientation."
fi

if grid_ready; then
  for f in "$SHOTS"/*.png "$OUT"/duo/*-island.png; do
    [ -e "$f" ] || continue
    "$GRID" 96 "$f" || true
  done
  if [ -f "$OUT/duo/duo-inner.png" ]; then "$GRID" 12 "$OUT/duo/duo-inner.png" || true; fi
  # The Outside screen row at the picture's own scale: y 200 to 352 pt, the whole width,
  # one cell a point (3 px).
  for f in "$SHOTS"/duo-closed-light-settings.png "$SHOTS"/duo-closed-dark-settings.png \
           "$SHOTS"/duo-closed-light-settings-under.png "$SHOTS"/duo-closed-dark-settings-under.png; do
    [ -e "$f" ] || continue
    "$GRID" band 0 600 1398 1056 3 "$f" || true
  done
fi
ls -l "$SHOTS" "$OUT/duo" || true
if [ $TAKEN -lt $TOTAL ]; then
  fail "The Duo's tour took $TAKEN of its $TOTAL pictures."
fi
say "the Duo's tour: $TAKEN of $TOTAL closed pictures, $CHANGED with changed words, $ISLANDS taken again for the Dynamic Island; status $FAILED"
exit $FAILED
