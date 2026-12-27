#!/bin/bash
# A try, on one branch only: run.sh measure, look, tests or next. Before = this tree with proof/mark/before.patch on it. All that
# comes of it is in out/. It judges nothing: every line says what it found.
set -uo pipefail
PART=${1:?measure, look, tests or next}
PHONE="iPhone 17 Pro"
SYSTEM="iOS 26"
[ "$PART" = next ] && PHONE="iPhone 18 Pro" && SYSTEM="iOS 27"
mkdir -p out
OUT="$PWD/out"
BUNDLE=com.snowlightmap.app
TREE="$RUNNER_TEMP/tree"
say() { echo "[$SECONDS s] $*"; }
bash ios/tools/get-xcodegen.sh || exit 1
for v in before after; do
  mkdir -p "$TREE/$v"
  cp -R ios proof "$TREE/$v/"
done
(cd "$TREE/before" && patch -s -E -p1 < proof/mark/before.patch) || { say "the patch does not fit"; exit 1; }
find "$TREE/before/ios" -type f \( -empty -name "*.plist" -o -empty -name "*.swift" -o -name "*.orig" \) -print -delete
for v in before after; do
  python3 proof/mark/dress.py "$TREE/$v" || exit 1
done

make() {  # make <device name> <system>: its id
  local kind one made
  kind=$(xcrun simctl list devicetypes -j | jq -r --arg d "$1" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
  [ -n "$kind" ] || { echo "no $1 here" >&2; return 1; }
  for one in $(xcrun simctl list runtimes -j | jq -r --arg s "$2" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
    made=$(xcrun simctl create "mark-try" "$kind" "$one" 2>/dev/null) && { echo "$1 on $one" >&2; echo "$made"; return 0; }
  done
  return 1
}
up() {  # up <device name>: made, booted, dressed; UDID
  UDID=$(make "$1" "$SYSTEM") || { xcrun simctl list devicetypes | grep -i duo; return 1; }
  xcrun simctl boot "$UDID"
  xcrun simctl bootstatus "$UDID" -b > /dev/null
  xcrun simctl status_bar "$UDID" override --time 6:55 --batteryState discharging --batteryLevel 85 --wifiBars 3 --cellularBars 4
  say "$1 is up"
}
down() {
  xcrun simctl shutdown "$UDID"
  xcrun simctl delete "$UDID"
}
build() {  # build <before|after> <Debug|Release>
  local v=$1 how=$2 DEFINE=""
  # The tour, whose made-up town this needs, is debug code: here it is built as fast as a release.
  [ "$how" = Release ] && DEFINE='SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) DEBUG'
  (cd "$TREE/$v/ios" && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-mark.yml) || return 1
  if ! xcodebuild build-for-testing -project "$TREE/$v/ios/SnowlightMarkProof.xcodeproj" -scheme MarkProof -destination "id=$UDID" -configuration "$how" \
    -derivedDataPath "$RUNNER_TEMP/dd-$v" -clonedSourcePackagesDirPath "$RUNNER_TEMP/dd/SourcePackages" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
    COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO ${DEFINE:+"$DEFINE"} -IDEBuildingContinueBuildingAfterErrors=YES > "$OUT/build-$v.log" 2>&1; then
    grep -E "error:" "$OUT/build-$v.log" | sort -u | head -60
    tail -15 "$OUT/build-$v.log"
    return 1
  fi
  say "built $v, $how"
  grep -E "warning: " "$OUT/build-$v.log" | grep -E "/ios/(App|SnowlightKit|SnowlightCore)/" | sort -u | head -20
  APP="$RUNNER_TEMP/dd-$v/Build/Products/$how-iphonesimulator/Snowlight.app"
  say "$v: CADisableMinimumFrameDurationOnPhone is '$(plutil -extract CADisableMinimumFrameDurationOnPhone raw "$APP/Info.plist" 2>&1 | head -1)'"
}
prove() {  # prove <before|after> <Debug|Release> <mark> <test> ...
  local v=$1 how=$2 mark=$3; shift 3
  TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$mark" xcodebuild test-without-building -project "$TREE/$v/ios/SnowlightMarkProof.xcodeproj" -scheme MarkProof -destination "id=$UDID" \
    -configuration "$how" -derivedDataPath "$RUNNER_TEMP/dd-$v" $(printf -- '-only-testing:MarkProof/%s ' "$@") > "$OUT/test-$mark.log" 2>&1
  say "$mark $*: ended $?"
  grep -E "error:|Test Case.*(passed|failed)" "$OUT/test-$mark.log" | cut -c1-500
}
numbers() {
  for one in "$OUT"/*-drag.txt "$OUT"/*-throw.txt "$OUT"/*-pinch.txt "$OUT"/*-tab.txt "$OUT"/*-film.txt; do
    [ -f "$one" ] && python3 proof/mark/numbers.py "$one"
  done | tee "$OUT/numbers$1.txt"
}
put() {  # put <before|after> <Debug|Release>: the app alone
  xcrun simctl uninstall "$UDID" "$BUNDLE" 2>/dev/null
  xcrun simctl install "$UDID" "$RUNNER_TEMP/dd-$1/Build/Products/$2-iphonesimulator/Snowlight.app"
  DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)
}
snap() {  # snap <file>: until two are the same
  local again=0
  xcrun simctl io "$UDID" screenshot ${SCREEN:-} --type=png "$1" > /dev/null 2>&1
  while [ $again -lt 6 ]; do
    again=$((again + 1))
    sleep 1
    xcrun simctl io "$UDID" screenshot ${SCREEN:-} --type=png "$1.next" > /dev/null 2>&1
    if cmp -s "$1" "$1.next"; then break; fi
    mv "$1.next" "$1"
  done
  rm -f "$1.next"
}
shot() {  # shot <before|after> <name> <light|dark> <screen> [words of the tour ...]
  local v=$1 name=$2 look=$3 screen=$4 i=0; shift 4
  xcrun simctl ui "$UDID" appearance "$look"
  rm -f "$DATA/Documents/tour/$name.txt"
  xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE" -tour.screen "$screen" -tour.name "$name" "$@" > /dev/null 2>&1
  while [ ! -f "$DATA/Documents/tour/$name.txt" ] && [ $i -lt 180 ]; do sleep 0.5; i=$((i + 1)); done
  [ $i -lt 180 ] || say "$name ($v) was never ready"
  sleep 2
  snap "$OUT/$SET-$name-$v.png"
}
TOWN="-tour.fixture tour-closed-next -tour.lights town"
LARGE="-UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL"
few() {  # few <before|after>
  shot "$1" map light myschool $TOWN
  shot "$1" map-dark dark myschool $TOWN
  shot "$1" moved light myschool $TOWN -tour.moved 36,70
  xcrun simctl ui "$UDID" appearance dark; sleep 3
  snap "$OUT/$SET-moved-turned-$1.png"
  shot "$1" callit light callit -tour.fixture tour-callit-town -tour.lights town -tour.callit town
  shot "$1" ax5 light myschool $TOWN $LARGE
  shot "$1" tab light map -tour.camera national -tour.lights storm
}
more() {
  shot "$1" away dark myschool $TOWN -tour.moved 43,249
  shot "$1" edge light myschool $TOWN -tour.moved 20,-130
  shot "$1" callit-dark dark callit -tour.fixture tour-callit-town -tour.lights town -tour.callit town
  shot "$1" callit-moved light callit -tour.fixture tour-callit-town -tour.lights town -tour.callit town -tour.moved 30,60
  shot "$1" callit-friends light callit -tour.fixture tour-callit-town -tour.lights town -tour.callit town -tour.friends looked
  shot "$1" friends-moved light callit -tour.fixture tour-callit-town -tour.lights town -tour.callit town -tour.friends looked -tour.moved 30,60
  shot "$1" chance light myschool -tour.fixture tour-chance-no-delay -tour.read live -tour.lights town
  shot "$1" ax5-moved light myschool $TOWN -tour.moved 36,70 $LARGE
  xcrun simctl ui "$UDID" content_size accessibility-extra-extra-extra-large
  shot "$1" size-set light myschool $TOWN
  xcrun simctl ui "$UDID" content_size large; sleep 3
  snap "$OUT/$SET-size-back-$1.png"
  shot "$1" ax5-tab light map -tour.camera national -tour.lights storm $LARGE
  shot "$1" tab-dark dark map -tour.camera national -tour.lights storm
  shot "$1" open light myschool $TOWN -tour.room open
  shot "$1" open-moved dark myschool $TOWN -tour.room open -tour.moved 60,80
  shot "$1" plain light myschool -tour.fixture tour-closed-next
}
film() {  # film <before|after> <Debug|Release>
  xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$OUT/film-$1.mov" > "$OUT/film-$1.log" 2>&1 &
  local pid=$!
  sleep 2
  prove "$1" "$2" "$1" MarkProof/testFilm
  sleep 1
  kill -INT $pid
  wait $pid
  say "filmed $1"
}
warm() {  # the first start on a new simulator is slow
  xcrun simctl launch "$UDID" "$BUNDLE" -tour.screen myschool -tour.name warm -tour.fixture tour-closed > /dev/null 2>&1
  local i=0
  while [ ! -f "$DATA/Documents/tour/warm.txt" ] && [ $i -lt 400 ]; do sleep 0.5; i=$((i + 1)); done
  say "warm after $((i / 2)) s"
}
MINE="MarkProof/testDrag MarkProof/testThrow MarkProof/testPinch MarkProof/testTab"
case $PART in
  measure)
    up "$PHONE" || exit 0
    build after Release || exit 0
    BOTH="after"
    build before Release && BOTH="before after"
    put after Release; warm
    xcrun simctl ui "$UDID" appearance light
    for v in $BOTH; do prove $v Release $v $MINE; done
    numbers ""
    for v in $BOTH; do film $v Release; done
    numbers "-film"
    ;;
  look)
    up "$PHONE" || exit 0
    build after Debug || exit 0
    BOTH="after"
    build before Debug && BOTH="before after"
    put after Debug; warm
    SET=phone
    for v in $BOTH; do put $v Debug; few $v; more $v; say "pictures $v"; done
    down
    . ios/tools/ipad.sh
    up "$(ipad_name)" || exit 0
    put after Debug; warm
    SET=ipad
    for v in $BOTH; do put $v Debug; few $v; shot $v edge light myschool $TOWN -tour.moved 20,-130; say "pictures of the iPad $v"; done
    ;;
  tests)
    up "$PHONE" || exit 0
    build after Debug || exit 0
    put after Debug; warm
    prove after Debug tests MapMoveTests MapTapTests MapTextTests PanelDragTests CallItTapTests
    grep -E "ui-read.*not so" "$OUT/test-tests.log" | head -80
    cp -R ios "$RUNNER_TEMP/forms"
    bash ios/tools/widget-check.sh > "$OUT/forms.log" 2>&1
    say "the form with alerts, Release, for a phone: ended $?"
    grep -E "120|error" "$OUT/forms.log" | head
    for form in project project-widget; do
      "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/$form.yml > /dev/null
    done
    for form in Snowlight SnowlightWithWidget SnowlightWithAlerts; do
      say "$form: $(xcodebuild -project ios/$form.xcodeproj -target Snowlight -showBuildSettings 2>/dev/null | grep -E " INFOPLIST_FILE ")"
    done
    ;;
  next)
    up "$PHONE" || exit 0
    build after Release || exit 0
    build before Release || exit 0
    put after Release; warm
    xcrun simctl ui "$UDID" appearance light
    for one in before1 after1 after2 before2 before3 after3; do prove "${one%?}" Release $one MarkProof/testDrag MarkProof/testThrow; done
    numbers ""
    for v in before after; do film $v Release; done
    numbers "-film"
    for v in before after; do
      prove $v Release pinch-$v MapMoveTests/testAPinchAndADoubleTapZoomTheMap
      grep -E "ui-read" "$OUT/test-pinch-$v.log" | cut -c1-200 | head -30
    done
    down
    up "iPhone Duo" || exit 0
    put after Release; warm
    SET=duo
    SCREEN=--display=1
    for v in before after; do put $v Release; few $v; say "pictures of the Duo $v"; done
    ;;
esac
say "the end"
