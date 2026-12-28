#!/bin/bash
# A try, on one branch only: does the app build with a typed name in a group of friends, and what does it look like. All that
# comes of it is in out/ and in the log. It judges nothing and ends well whatever it finds.
set -uo pipefail
PART=${1:?iphone or duo}
if [ -n "${WANTED_XCODE:-}" ] && [ -d "$WANTED_XCODE" ]; then export DEVELOPER_DIR="$WANTED_XCODE"; fi
mkdir -p out/logs
OUT_DIR="$PWD/out"; export OUT_DIR
say() { echo "[$SECONDS s] $*" | tee -a "$OUT_DIR/said.txt"; }
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; echo

# phone <name> <kind> <iOS prefix, the first that makes one>...: a new simulator, its id in UDID.
phone() {
  local name=$1 kind one prefix
  kind=$(xcrun simctl list devicetypes -j | jq -r --arg d "$2" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
  shift 2
  UDID=""
  [ -n "$kind" ] || return 1
  for prefix in "$@"; do
    for one in $(xcrun simctl list runtimes -j | jq -r --arg s "$prefix" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
      if UDID=$(xcrun simctl create "$name" "$kind" "$one" 2>/dev/null); then say "$name: $kind on $one, $UDID"; return 0; fi
      UDID=""
    done
  done
  return 1
}
# up <time>: boots it, with the keyboard of the screen and none of the Mac's, and none of iOS's first pages about typing.
up() {
  xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
  xcrun simctl spawn "$UDID" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
  xcrun simctl spawn "$UDID" defaults write com.apple.keyboard.preferences DidShowGestureKeyboardIntroduction -bool true
  xcrun simctl spawn "$UDID" defaults write com.apple.Preferences KeyboardShowPredictionBar -bool true
  xcrun simctl status_bar "$UDID" override --time "$1" --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
  xcrun simctl install "$UDID" "$APP"
  say "up"
}
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool NO

bash ios/tools/get-xcodegen.sh || { say "NO XcodeGen"; exit 0; }
cp proof/names/project-names.yml ios/
"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project-names.yml || { say "NO PROJECT"; exit 0; }
DD="$RUNNER_TEMP/dd"
APP="$DD/Build/Products/Debug-iphonesimulator/Snowlight.app"
if ! xcodebuild build-for-testing -project ios/SnowlightNames.xcodeproj -scheme NamesProof -destination "generic/platform=iOS Simulator" -configuration Debug \
  -derivedDataPath "$DD" CODE_SIGNING_ALLOWED=NO ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO -IDEBuildingContinueBuildingAfterErrors=YES > "$OUT_DIR/logs/build.log" 2>&1; then
  say "NOT BUILT"
  grep -E "error:" "$OUT_DIR/logs/build.log" | sort -u | head -90 | tee -a "$OUT_DIR/said.txt"
  tail -30 "$OUT_DIR/logs/build.log"
  gzip "$OUT_DIR/logs/build.log"
  exit 0
fi
say "THE APP AND THE TESTS BUILD"
grep -E "warning: " "$OUT_DIR/logs/build.log" | grep -E "/ios/(App|SnowlightKit|SnowlightCore|UITests)/" | sort -u | head -30
gzip "$OUT_DIR/logs/build.log"

# prove <folder> <test>...: runs them on the simulator, their pictures in out/<folder>.
prove() {
  local to=$1 only=() one
  shift
  for one in "$@"; do only+=("-only-testing:$one"); done
  mkdir -p "$OUT_DIR/$to"
  TEST_RUNNER_OUT="$OUT_DIR/$to" NSUnbufferedIO=YES perl -e 'alarm shift; exec @ARGV or die' 1500 \
    xcodebuild test-without-building -project ios/SnowlightNames.xcodeproj -scheme NamesProof -destination "id=$UDID" -configuration Debug \
    -derivedDataPath "$DD" "${only[@]}" > "$OUT_DIR/logs/$to.log" 2>&1
  say "$to ended with $?"
  grep -a -E "PROOF|error:|^Test Case .*(passed|failed)|ui-read" "$OUT_DIR/logs/$to.log" | cut -c1-900
}
notes() {
  local data
  data=$(xcrun simctl get_app_container "$UDID" com.snowlightmap.app data 2>/dev/null)
  cat "$data/Documents/tour-notes.txt" >> "$OUT_DIR/notes.txt" 2>/dev/null
}
# film <folder> <test>: the same, filmed.
film() {
  mkdir -p "$OUT_DIR/$1"
  xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$OUT_DIR/$1/film.mov" > /dev/null 2>&1 &
  local camera=$!
  sleep 3
  prove "$1" "$2"
  kill -INT $camera; wait $camera
}

if [ "$PART" = duo ]; then
  xcrun simctl list devicetypes | grep -i duo
  phone names-duo "iPhone Duo" "iOS 27." || { say "NO DUO"; exit 0; }
  up 5:10
  prove duo-first NamesProof/NamesProof/testWarm
  prove duo NamesProof/NamesProof
  film duo-film NamesProof/NamesProof/testFilm
  notes
  xcrun simctl shutdown "$UDID"
  if phone names-27 "iPhone 18 Pro" "iOS 27."; then
    up 5:10
    prove iphone27-first NamesProof/NamesProof/testWarm
    prove iphone27 NamesProof/NamesProof/testTheField NamesProof/NamesProof/testTurnedDown NamesProof/NamesProof/testSettings NamesProof/NamesProof/testPaste
    notes
    xcrun simctl shutdown "$UDID"
  fi
  if xcodebuild build -project ios/SnowlightNames.xcodeproj -scheme Snowlight -destination "generic/platform=iOS Simulator" -configuration Release \
    -derivedDataPath "$DD" CODE_SIGNING_ALLOWED=NO ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO > "$OUT_DIR/logs/release.log" 2>&1; then
    say "THE RELEASE BUILD BUILDS"
  else
    say "NO RELEASE BUILD"; grep -E "error:" "$OUT_DIR/logs/release.log" | sort -u | head -30
  fi
  gzip "$OUT_DIR/logs/release.log"
  say "the end"
  exit 0
fi

phone names-iphone "iPhone 17 Pro" "iOS 26." || { say "NO PHONE"; exit 0; }
up 5:10
prove iphone-first NamesProof/NamesProof/testWarm
prove iphone NamesProof/NamesProof
film iphone-film NamesProof/NamesProof/testFilm
prove uitests SnowlightUITests/CallItTapTests/testAGroupIsMadeAndLeft SnowlightUITests/CallItTapTests/testTheNameIsChangedInSettings \
  SnowlightUITests/CallItTapTests/testTheirPicksAreSeenAndYoursStays SnowlightUITests/CallItTapTests/testAFriendsRowIsHeld \
  SnowlightUITests/CallItTapTests/testTheQuestionMarkOpensHowItWorks
notes
xcrun simctl shutdown "$UDID"

# The tour's own pictures of the friends, its words and its points, with its own beginning (its phone and its functions).
if xcrun swiftc -O ios/tools/pixels.swift -o "$RUNNER_TEMP/pixels" 2>&1 | tail -20; then say "pixels.swift builds"; fi
{
  sed '/^# The map list (TOUR_SET=map/,$d' ios/tools/tour.sh
  echo 'status_bar_at "5:10"'
  sed -n '/^shoot light light-callit-friends-unpicked /,/-UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL$/p' ios/tools/tour.sh
  echo 'for mode in light dark; do shoot "$mode" "$mode-callit-rules" callit diff -tour.callit rules; done'
  echo 'status_bar_at "10:05"'
  echo 'shoot light light-callit-friends-told callit diff -tour.callit closed -tour.friends told'
  echo 'status_bar_at "6:55"'
  grep '^shoot light light-settings-rename ' ios/tools/tour.sh
  echo 'exit $FAILED'
} > ios/tools/tour-names.sh
code=0
SIM_DEVICE="iPhone 17 Pro" SIM_OS_PREFIX="iOS 26." TOUR_SET=map bash ios/tools/tour-names.sh > "$OUT_DIR/logs/tour.txt" 2>&1 || code=$?
say "the tour's pictures ended with $code (0: every word held)"
grep -E "^::(error|warning)" "$OUT_DIR/logs/tour.txt" | tee -a "$OUT_DIR/said.txt"
cp -R ios/out/full "$OUT_DIR/tour"; cp -R ios/out/words "$OUT_DIR/words"
code=0
"$RUNNER_TEMP/pixels" ios/out/full > "$OUT_DIR/pixels.txt" 2>&1 || code=$?
say "its points ended with $code (0: all hold)"
cat "$OUT_DIR/pixels.txt"

if phone names-se "iPhone SE (3rd generation)" "iOS 26."; then
  up 5:10
  prove se-first NamesProof/NamesProof/testWarm
  prove se NamesProof/NamesProof/testTheField NamesProof/NamesProof/testTurnedDown NamesProof/NamesProof/testWide NamesProof/NamesProof/testSettings NamesProof/NamesProof/testLargest
  notes
fi
say "the end"
exit 0
