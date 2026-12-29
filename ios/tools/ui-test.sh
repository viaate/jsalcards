#!/bin/bash
# The on-screen words, read by UI tests (M1 6.3; M3 6.2): the ui job's four steps
# (ios-app.yml), one group each, after the job has resolved the packages into
# $RUNNER_TEMP/spm. ios/UITests/MySchoolTextTests.swift starts the app once for each of My
# School's ten iPhone pictures and reads the label and value of every element on the
# screen; ios/UITests/MapTextTests.swift (M3 step 3a2) does the same on the map, and
# ios/UITests/CallItTapTests.swift (R36) plays the Call it game with a finger, and
# ios/UITests/SchoolsTapTests.swift (R36d) picks, saves, crowds out and removes made-up schools on Pick,
# Search and Settings, says that the location is refused, and folds the phone with Search open and with a
# school's page open, one of them over the home school's Why;
# ios/UITests/MapTapTests.swift (lead R37 to R39) taps lights on the map and the saved schools over it, and
# ios/UITests/MapMoveTests.swift moves the map behind My School and Call it, and
# ios/UITests/PanelDragTests.swift (R37) drags the panels, and folds the phone under a finger;
# ios/UITests/HabitTapTests.swift reads "How cooked are you" and taps its button; and
# ios/UITests/IPadTests.swift starts seven screens on an iPad held each way.
# This script makes a simulator for a group (the last one goes on with the map's), builds the tests
# (the first group only), runs the group's tests and checks how many ran.
#
#   ui-test.sh my-school   its own simulator; builds for testing; runs MySchoolTextTests
#                          and writes the number run to $RUNNER_TEMP/ui-ran.txt.
#   ui-test.sh map         its own simulator, without building (it runs what my-school
#                          built); runs MapTextTests and SchoolsTapTests when
#                          ios/UITests/MapTextTests.swift
#                          exists, and otherwise says there are no map reads yet. It adds
#                          its number to ui-ran.txt's. When all went well it leaves its
#                          simulator up for taps.
#   ui-test.sh taps        on the map group's simulator, or one of its own when that
#                          group failed (it runs then too, so that one run of the job
#                          tells of every fault); runs MapTapTests, MapMoveTests,
#                          PanelDragTests, CallItTapTests and HabitTapTests and adds their number.
#                          A group of its own since run 51193723981,
#                          where the map group with these seven more was stopped at its 15
#                          minutes; on the same simulator, because a new one takes 2
#                          minutes to boot and up to 5 more to start its first test.
#   ui-test.sh ipad        on an iPad of its own (tools/ipad.sh says which), without
#                          building; runs IPadTests, takes the pictures those tests keep out
#                          of the result bundle into ios/out/ui/ipad, and adds their number:
#                          the sum of all four groups must equal ui-test-count.txt. Last, and
#                          after a group that failed too.
#
# What each took of its 15 minutes in run 51215714686: my-school 11:23 (6 of them the simulator's
# boot and the build), map 7:31, taps 4:10; in run 51257986225, on a slower machine, my-school 13:17, whose
# limit is 18 since, and map 10:49. So a test of version 4 (lead R39) that types or folds
# is one of SchoolsTapTests, in map, one that taps the map one of MapTapTests, in taps, and none is
# in my-school. Call it's were there while they were three; with flakes they are seven, one of which starts the app
# five times, so they are in taps, which has the time.
#
# - The my-school group first checks the map engine's pin on the job's resolve (M3 2.1).
# - Each simulator is made and booted as tools/tour.sh makes the tour's, and deleted on exit, but for
#   the map group's, which taps deletes.
# - On a simulator just made the app is started before the tests, and waited for, until a start is quick: its first
#   start there, with the system still busy from its own, can take longer than the 60 seconds XCTest gives
#   one. In run 51257986225 the map group's first test, begun 156 s after the boot, ended there, "Timed out while
#   launching application via Xcode", and the nine after it started at once; in run 51765914996 it did
#   so again after one start that had taken 118 s. The tour's scripts give that start 120 and 150 s.
# - Then the app is started once THROUGH XCODE: one small test (WARM_TEST) in a run of its own, which nobody judges.
#   The start above goes past Xcode, and Xcode's own first start on a new simulator is slow too: in run 51830650914
#   the app had drawn in 11 s, and the first test after it, testDarkMapNationalQuiet, still ended at the 60 s. That
#   run has a log, a result bundle and a line in this log of its own; its test counts for nothing, not in
#   ui-ran.txt either, and is run again in full, with every other, in the run that is judged, once.
# - Built for testing, unsigned, exactly as tools/build.sh builds the app: no certificate,
#   no account, no secret. The project's scheme builds the UI test target for testing only.
# - Each test's start and end is printed as it happens, so that a group that is stopped at its
#   limit still says how far it came (the pretty printer holds its lines back to the end).
# - Every label a test reads is printed (lines that start "ui-read"), from the raw log; and where a test
#   failed, what the debug tour said of itself on the tests' launches (Tour/TourNotes.swift): the app's
#   half of the story, which no test can read.
# - The number of tests run is read from each group's result bundle.
#
# Bash 3.2 on macOS: no associative arrays, no mapfile.
set -euo pipefail
GROUP=${1:-}
case "$GROUP" in
  my-school) CLASSES="MySchoolTextTests" ;;
  map) CLASSES="MapTextTests SchoolsTapTests" ;;
  taps) CLASSES="MapTapTests MapMoveTests PanelDragTests CallItTapTests HabitTapTests" ;;
  ipad) CLASSES="IPadTests" ;;
  *) echo "::error::ui-test.sh takes one group, my-school, map, taps or ipad, not '$GROUP'."; exit 1 ;;
esac
OUT=ios/out/ui
mkdir -p "$OUT"
LOGS="$(cd "$OUT" && pwd)"
BUNDLE=com.snowlightmap.app
SPM="$RUNNER_TEMP/spm"
DD="$RUNNER_TEMP/dd-ui"
RAN_FILE="$RUNNER_TEMP/ui-ran.txt"
UDID_FILE="$RUNNER_TEMP/ui-udid.txt"
BUILD_LOG="$RUNNER_TEMP/xcodebuild-ui-build.log"
TEST_LOG="$RUNNER_TEMP/xcodebuild-ui-test-$GROUP.log"
WARM_LOG="$RUNNER_TEMP/xcodebuild-ui-warm-$GROUP.log"
WARM_RESULT="$RUNNER_TEMP/ui-warm-$GROUP.xcresult"
# The smallest test there is, 6 to 10 seconds in runs 51830650914 to 51870381920: My School while its first reads
# are on their way. The first group built it, for every group.
WARM_TEST="SnowlightUITests/MySchoolTextTests/testLightMySchoolLoading"
RESULT="$RUNNER_TEMP/ui-$GROUP.xcresult"
PRETTY=cat
if command -v xcbeautify >/dev/null 2>&1; then PRETTY=xcbeautify; fi

# The map engine's pin (M3 2.1): pin_check, PIN_COMMIT and PIN_CHECKSUM, shared with the
# other scripts that resolve the packages (tools/pin.sh says why).
# shellcheck source-path=SCRIPTDIR source=pin.sh
. "$(dirname "$0")/pin.sh"

# The committed count: one whole number; lines that start with # are notes.
WANTED=$(grep -v '^#' ios/tools/ui-test-count.txt | grep -v '^[[:space:]]*$' || true)
case "$WANTED" in
  ''|*[!0-9]*) echo "::error::ios/tools/ui-test-count.txt must hold one whole number."; exit 1 ;;
esac

# The groups after it run what the my-school group counted and built.
BEFORE=0
if [ "$GROUP" != my-school ]; then
  if [ ! -f "$RAN_FILE" ]; then
    echo "::error::$RAN_FILE is missing: the my-school group runs first, and each group writes how many tests ran."
    exit 1
  fi
  BEFORE=$(tr -d '[:space:]' < "$RAN_FILE")
  case "$BEFORE" in
    ''|*[!0-9]*) echo "::error::$RAN_FILE must hold one whole number, not '$BEFORE'."; exit 1 ;;
  esac
  echo "UI tests run before this group: $BEFORE"
  if [ ! -f ios/UITests/MapTextTests.swift ]; then
    echo "no map reads yet: ios/UITests/MapTextTests.swift does not exist, so no map test runs and no simulator is made."
    echo "UI tests run: $BEFORE in all; ios/tools/ui-test-count.txt: $WANTED"
    if [ "$BEFORE" -ne "$WANTED" ]; then
      echo "::error::$BEFORE UI tests ran and ios/tools/ui-test-count.txt says $WANTED."
      exit 1
    fi
    exit 0
  fi
  if [ ! -d "$DD/Build/Products" ]; then
    echo "::error::There are no tests built for testing at $DD: the my-school group builds them first."
    exit 1
  fi
fi

# warm_start: the built app installed, then started on the map as the first tests of the map group have it and
# waited for until it has written that it is drawn; then ended. Again until a start took 20 s or less, four times
# at most: one start alone does not show that the simulator has settled. It judges nothing: what it saw is said,
# and the tests tell.
warm_start() {
  local app="$DD/Build/Products/Debug-iphonesimulator/Snowlight.app" name=ui-first-start data="" i tries=0 from took
  if ! xcrun simctl install "$UDID" "$app"; then
    echo "::warning::The app could not be installed before the tests."
    return 0
  fi
  while [ $tries -lt 4 ]; do
    tries=$((tries + 1))
    from=$SECONDS
    i=0
    if [ -n "$data" ]; then rm -f "$data/Documents/tour/$name.txt"; fi
    if ! xcrun simctl launch "$UDID" "$BUNDLE" -tour.screen map -tour.name "$name" -tour.camera national; then
      echo "::warning::The app could not be started before the tests."
      return 0
    fi
    data=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null || true)
    while [ -n "$data" ] && [ ! -f "$data/Documents/tour/$name.txt" ] && [ $i -lt 180 ]; do
      sleep 1
      i=$((i + 1))
    done
    took=$((SECONDS - from))
    xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
    if [ -z "$data" ] || [ ! -f "$data/Documents/tour/$name.txt" ]; then
      echo "::warning::The app's start $tries on this simulator drew nothing in $i s."
      return 0
    fi
    echo "[$SECONDS s] the app has started on this simulator, and drawn, in $took s (start $tries)"
    if [ $took -le 20 ]; then return 0; fi
  done
  echo "::warning::The app still takes more than 20 s to start on this simulator; the tests begin all the same."
}

# warm_start_xcode: the app opened once by Xcode, as every test opens it, on a simulator just made. Not a test
# of the suite: what came of it is said and never judged, whatever it was, and the real run below runs and judges
# every test. Ended after 240 s (macOS has no timeout command; perl's alarm outlives the exec), so that the group
# keeps its time. Xcode's gathering of the machine's state after a failure takes minutes, and is left out here
# where this Xcode knows the word for it.
warm_start_xcode() {
  local from=$SECONDS said=0
  local more=()
  if xcodebuild -help 2>&1 | grep -e '-collect-test-diagnostics' >/dev/null; then
    more=(-collect-test-diagnostics never)
  fi
  rm -rf "$WARM_RESULT"
  NSUnbufferedIO=YES perl -e 'alarm shift; exec @ARGV or die "exec failed: $!\n"' 240 \
    xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight \
    -destination "id=$UDID" -derivedDataPath "$DD" -clonedSourcePackagesDirPath "$SPM" \
    "-only-testing:$WARM_TEST" ${more[@]+"${more[@]}"} \
    -resultBundlePath "$WARM_RESULT" >"$WARM_LOG" 2>&1 || said=$?
  grep -a -E "^Test Case .* (started|passed|failed)|Timed out|Failed to launch" "$WARM_LOG" | head -n 8 | cut -c1-300 \
    | sed 's/^/warm-up, not judged: /' || true
  # The app, and the tests' own app too: where the 240 s ended Xcode, that one is still up and would meet the real run.
  xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
  xcrun simctl terminate "$UDID" "$BUNDLE.uitests.xctrunner" >/dev/null 2>&1 || true
  rm -rf "$WARM_RESULT"
  if [ "$said" -eq 0 ]; then
    echo "[$SECONDS s] Xcode has opened the app once on this simulator, in $((SECONDS - from)) s; the tests that count begin now"
  else
    echo "::notice::Xcode's first opening of the app on this simulator did not go well (status $said after $((SECONDS - from)) s). It was the warm-up, not a test that counts; the tests that count begin now."
    tail -n 12 "$WARM_LOG" | cut -c1-300 | sed 's/^/warm-up, not judged: /' || true
  fi
}

NEW_PHONE=1
DONE=0
# clean_up: the simulator goes with the group, but for the map group's when all went well.
clean_up() {
  if [ "$GROUP" = map ] && [ "$DONE" -eq 1 ]; then return 0; fi
  xcrun simctl shutdown "$UDID" >/dev/null 2>&1 || true
  xcrun simctl delete "$UDID" >/dev/null 2>&1 || true
}
if [ "$GROUP" = taps ] && [ -s "$UDID_FILE" ]; then
  # The map group's simulator, already up; bootstatus -b below boots it again if it went down.
  UDID=$(tr -d '[:space:]' < "$UDID_FILE")
  NEW_PHONE=0
  trap clean_up EXIT
  echo "device: $UDID, the map group's"
else
  if [ "$GROUP" = ipad ]; then
    # shellcheck source-path=SCRIPTDIR source=ipad.sh
    . "$(dirname "$0")/ipad.sh"
    if ! SIM_DEVICE=$(ipad_name); then
      echo "::error::None of the iPads of ios/tools/ipad.sh is on this image."
      xcrun simctl list devicetypes; exit 1
    fi
  fi
  # Our own device, from what this image has, addressed by id (as tools/tour.sh does).
  DEVTYPE=$(xcrun simctl list devicetypes -j | jq -r --arg d "$SIM_DEVICE" \
    '[.devicetypes[] | select(.name == $d) | .identifier] | first // empty')
  if [ -z "$DEVTYPE" ]; then
    echo "::error::No '$SIM_DEVICE' on this image."
    xcrun simctl list devicetypes; exit 1
  fi
  echo "device type: $DEVTYPE"
  RUNTIMES=$(xcrun simctl list runtimes -j | jq -r --arg p "$SIM_OS_PREFIX" \
    '[.runtimes[] | select(.isAvailable and ((.name // "") | startswith($p)))]
     | sort_by(.version | split(".") | map(tonumber)) | reverse | .[].identifier')
  RUNTIME=""
  UDID=""
  for CANDIDATE in $RUNTIMES; do
    if UDID=$(xcrun simctl create snowlight-ui "$DEVTYPE" "$CANDIDATE" 2>"$LOGS/simctl-create.txt"); then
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
  trap clean_up EXIT
  echo "device: $UDID"
  xcrun simctl boot "$UDID"
fi
xcrun simctl bootstatus "$UDID" -b
echo "[$SECONDS s] the simulator is up"

if [ "$GROUP" = map ]; then
  # A new phone shows a page on typing by sliding over its first keyboard, with a Continue of its
  # own; SchoolsTapTests types, so the page is marked as seen.
  xcrun simctl spawn "$UDID" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true \
    || echo "::warning::The keyboard's first page could not be marked as seen."
fi

if [ "$GROUP" = my-school ]; then
  # The job's one resolve was its own step, into $SPM.
  pin_check "$SPM"
  if ! xcodebuild build-for-testing -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Debug \
    -destination "id=$UDID" -derivedDataPath "$DD" -clonedSourcePackagesDirPath "$SPM" \
    CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO \
    2>&1 | tee "$BUILD_LOG" | "$PRETTY"; then
    echo "::error::The build for testing failed. The last 80 lines of the raw log follow."
    tail -80 "$BUILD_LOG"
    exit 1
  fi
  echo "[$SECONDS s] built for testing (unsigned: CODE_SIGNING_ALLOWED=NO)"
fi

if [ "$NEW_PHONE" -eq 1 ]; then
  warm_start
  warm_start_xcode
fi

ONLY=()
for CLASS in $CLASSES; do
  ONLY+=("-only-testing:SnowlightUITests/$CLASS")
done
rm -rf "$RESULT"
FAILED=0
if ! NSUnbufferedIO=YES xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight \
  -destination "id=$UDID" -derivedDataPath "$DD" -clonedSourcePackagesDirPath "$SPM" \
  "${ONLY[@]}" \
  -resultBundlePath "$RESULT" \
  2>&1 | tee "$TEST_LOG" >(grep --line-buffered -a "^Test Case .* \(started\|passed\|failed\)" >&2) | "$PRETTY"; then
  echo "::error::The UI test failed (its failures are above and in the summary below)."
  FAILED=1
fi
echo "[$SECONDS s] the UI tests of $CLASSES ran"

# Every label read, from the raw log (the pretty printer may leave the test's own lines out).
echo "--- what the UI test read"
grep -a 'ui-read' "$TEST_LOG" || echo "::warning::The raw log holds no line that starts ui-read."
if [ "$FAILED" -ne 0 ]; then
  echo "--- what the tour said, by launch (the last 200 lines)"
  DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null || true)
  if [ -n "$DATA" ] && [ -f "$DATA/Documents/tour-notes.txt" ]; then
    # Every finger on a saved school's row, of every launch (Tour/TourFinger.swift).
    grep -a "finger [0-9]" "$DATA/Documents/tour-notes.txt" | sed 's/^/ui-read finger: /' || true
    tail -n 200 "$DATA/Documents/tour-notes.txt" | sed 's/^/ui-read tour: /'
  else
    echo "::warning::The app left no notes on this simulator."
  fi
fi

# The map's pace in the drags of these tests, from the same notes: it goes up as a drag begins and down as it ends, and down
# once more before that where the finger caught a map still on its way. More says that it changes all through the drag, which
# a phone of 120 frames a second shows and no simulator does (Map/MapHost.swift, `pace`).
if [ "$GROUP" = taps ]; then
  DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data 2>/dev/null || true)
  PACES=$(sed -n "s/.*the drag was let go .* the map's pace changed \([0-9]*\) times\$/\1/p" "$DATA/Documents/tour-notes.txt" | sort -n | uniq -c || true)
  echo "--- how often the map's pace changed in a drag (drags, times)"
  echo "$PACES"
  MOST=$(echo "$PACES" | tail -n 1 | awk '{ print $2 }')
  if [ -z "$MOST" ]; then
    echo "::error::No drag of the map told how often its pace changed."
    FAILED=1
  elif [ "$MOST" -gt 3 ]; then
    echo "::error::The map's pace changed $MOST times in one drag."
    FAILED=1
  fi
fi

# take_pictures: the pictures the iPad's tests kept, out of the result bundle, each under the name its test
# gave it (the bundle's list, manifest.json, has both that name and the file's own). They are for a person's
# eyes: where they cannot be taken out that is said, and what the tests found stands.
take_pictures() {
  local to="$LOGS/ipad" file name
  rm -rf "$to"
  # A second try with the folder made first, should this xcresulttool want it there.
  if ! xcrun xcresulttool export attachments --path "$RESULT" --output-path "$to" \
    && ! { mkdir -p "$to" && xcrun xcresulttool export attachments --path "$RESULT" --output-path "$to"; }; then
    echo "::warning::The iPad's pictures could not be taken out of the result bundle."
    return 0
  fi
  while IFS="$(printf '\t')" read -r file name; do
    # "ipad-upright-map_0_<id>.png": the name, a number and an id.
    name=${name%%_*}
    if [ -f "$to/$file" ] && [ -n "$name" ] && [ ! -e "$to/$name.png" ]; then
      mv "$to/$file" "$to/$name.png"
    fi
  done < <(jq -r '.[].attachments[]? | select((.suggestedHumanReadableName // "") | startswith("ipad-"))
    | [.exportedFileName, .suggestedHumanReadableName] | @tsv' "$to/manifest.json" || true)
  ls -l "$to"
  # A notice of iOS's own over one of them is said, for whoever looks: the test is long past, so none is taken again.
  local shot
  for shot in "$to"/ipad-*.png; do
    if [ -f "$shot" ]; then node "$(dirname "$0")/notice.mjs" "$shot" || true; fi
  done
}
if [ "$GROUP" = ipad ] && [ -d "$RESULT" ]; then
  take_pictures
fi

# How many tests ran, from the result bundle. Its field names are printed with it.
if [ ! -d "$RESULT" ]; then
  echo "::error::The UI test left no result bundle at $RESULT."
  tail -80 "$TEST_LOG"
  exit 1
fi
SUMMARY="$LOGS/summary-$GROUP.json"
if ! xcrun xcresulttool get test-results summary --path "$RESULT" > "$SUMMARY"; then
  echo "::error::xcresulttool could not read the result bundle's summary."
  exit 1
fi
echo "--- the result bundle's summary"
cat "$SUMMARY"
echo
RAN=$(jq -r '.totalTestCount // empty' "$SUMMARY")
case "$RAN" in
  ''|*[!0-9]*) echo "::error::The summary has no whole totalTestCount (its fields are above)."; exit 1 ;;
esac
TOTAL=$((BEFORE + RAN))
echo "$TOTAL" > "$RAN_FILE"
echo "UI tests run by $CLASSES: $RAN; $TOTAL in all so far"
if [ "$GROUP" = ipad ]; then
  echo "UI tests run: $TOTAL in all; ios/tools/ui-test-count.txt: $WANTED"
  if [ "$TOTAL" -ne "$WANTED" ]; then
    echo "::error::$TOTAL UI tests ran and ios/tools/ui-test-count.txt says $WANTED."
    FAILED=1
  fi
fi
if [ "$GROUP" = map ] && [ "$FAILED" -eq 0 ]; then
  echo "$UDID" > "$UDID_FILE"
  DONE=1
fi
exit $FAILED
