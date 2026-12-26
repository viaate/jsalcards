#!/bin/bash
# The Home Screen widget's three looks on a simulator's own Home Screen (proof/README.md). The pictures and what was measured are in out/.
set -uo pipefail
PHONE="iPhone 17 Pro"; TEST=testTheLooks
[ "${1:-}" = ipad ] && { PHONE="iPad Pro 11-inch"; TEST=testTheIPad; }
[ "${1:-}" = picking ] && TEST=testThePicking
[ "${1:-}" = dress ] && TEST=testTheDress
[ "${1:-}" = entity ] && TEST=testThePicking
[ "${1:-}" = late ] && TEST=testTheRest
mkdir -p out
OUT="$PWD/out"
timeout() { perl -e 'alarm shift; exec @ARGV or die "no such command: $ARGV[0]\n"' "$@"; }
# A simulator just started, on a Mac whose clock just jumped, is busy for minutes: a question about its screen then gets no
# answer in time. So the test begins once the Mac has been calm twice in a row, after six minutes at the latest.
calm() {
  local at now quiet=0
  for at in $(seq 1 36); do
    now=$(sysctl -n vm.loadavg | awk '{print int($2)}')
    if [ "$now" -lt 6 ]; then quiet=$((quiet + 1)); else quiet=0; fi
    [ "$quiet" -ge 2 ] && break
    sleep 10
  done
  echo "[$SECONDS s] calm: $(sysctl -n vm.loadavg)"
}
sudo systemsetup -settimezone America/New_York >/dev/null 2>&1
sudo systemsetup -setusingnetworktime off >/dev/null 2>&1
bash ios/tools/get-xcodegen.sh || exit 1
# The app before there were looks, as side/app-home had it: a widget added to it must stay what it is under the new app.
BEFORE_SHA=698704b5c690c090403678dc383df0706e61b419
if [ "${1:-}" = ipad ]; then
  git fetch -q --depth 1 https://github.com/viaate/jsalcards.git "$BEFORE_SHA" && git worktree add -q "$RUNNER_TEMP/before" FETCH_HEAD || exit 1
fi
# The looks while the editor's school was still an entity of App Intents: the same test on it says what became of the choices.
ENTITY_SHA=ebc586991e4cd3b22202ca31fdcab5f5f1b1b525
if [ "${1:-}" = entity ]; then
  git fetch -q --depth 1 https://github.com/viaate/jsalcards.git "$ENTITY_SHA" && git worktree add -q "$RUNNER_TEMP/entity" FETCH_HEAD || exit 1
fi
UDID=$(xcrun simctl list devices available -j | PHONE="$PHONE" python3 -c 'import json,os,sys
d=json.load(sys.stdin)["devices"]
print([x["udid"] for k in sorted(d) for x in d[k] if x["name"] == os.environ["PHONE"] or "iPad" in x["name"] and x["name"].startswith(os.environ["PHONE"])][-1])')
echo "phone $UDID"
# build <the tree> <where to>: the app with its widgets, reading from this Mac, and signed by nobody ("-"), so that both have the
# app group on the simulator. Each look has a mark the test finds it by.
build() {
  local tree=$1 to=$2 core=$1/ios/SnowlightCore/Sources/SnowlightCore/Files plist
  sed -i '' 's#^private let siteDataFolder = .*#private let siteDataFolder = "http://127.0.0.1:8123/data/"#' "$core/SiteFiles.swift"
  sed -i '' -e 's#^private let firstLiveRoot = .*#private let firstLiveRoot = "http://127.0.0.1:8123/v1/"#' -e 's#^private let secondLiveRoot = .*#private let secondLiveRoot = "http://127.0.0.1:8123/second/v1/"#' "$core/LiveAddress.swift"
  [ "$(cat "$core/SiteFiles.swift" "$core/LiveAddress.swift" | grep -c 8123)" = 3 ] || { echo "::error::the addresses were not changed"; return 1; }
  for plist in "$tree/ios/Card/Opens.plist" "$tree/ios/Widget/Info.plist"; do
    /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" "$plist" || return 1
  done
  if [ -f "$tree/ios/Widget/HomeLooks.swift" ]; then
    sed -i '' -E 's/^            (Home|Hill|Beam)Face\(entry: entry, .*\)$/&.accessibilityIdentifier("look-\1")/' "$tree/ios/Widget/HomeLooks.swift"
    sed -i '' -e 's/"look-Home"/"look-night"/' -e 's/"look-Hill"/"look-hill"/' -e 's/"look-Beam"/"look-beams"/' "$tree/ios/Widget/HomeLooks.swift"
    [ "$(grep -c '"look-[nhb]' "$tree/ios/Widget/HomeLooks.swift")" = 3 ] || { echo "::error::the looks have no marks"; return 1; }
  fi
  # A widget writes down what iOS told it its owner chose, for asked.txt.
  if grep -q 'func timeline(for choice: Choice,' "$tree/ios/Widget/HomeWidget.swift"; then
    sed -i '' 's/^    func timeline(for choice.*{$/&\
        ProofLog.say("\\(Choice.self) \\(size(context)) look \\(choice.look) school \\(String(describing: choice.school))")/' "$tree/ios/Widget/HomeWidget.swift"
    cat proof/looks/ProofLog.txt >> "$tree/ios/Widget/HomeWidget.swift"
    grep -A1 'func timeline(for choice' "$tree/ios/Widget/HomeWidget.swift"
  fi
  mkdir -p "$tree/proof/looks" && cp -f proof/looks/LooksProof.swift proof/looks/Test.plist "$tree/proof/looks/" 2> /dev/null
  cp proof/looks/project-looks.yml "$tree/ios/"
  (cd "$tree/ios" && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-looks.yml) || return 1
  if ! xcodebuild build-for-testing -project "$tree/ios/SnowlightLooks.xcodeproj" -scheme LooksProof -destination "id=$UDID" -configuration Release \
    -derivedDataPath "$to" -clonedSourcePackagesDirPath "$RUNNER_TEMP/packages" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO ENABLE_TESTABILITY=YES \
    CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual SNOWLIGHT_APP_ID=com.snowlightmap.app -IDEBuildingContinueBuildingAfterErrors=YES > "$OUT/build-${to##*/}.log" 2>&1; then
    grep -E "error:" "$OUT/build-${to##*/}.log" | sort -u | head -90
    tail -20 "$OUT/build-${to##*/}.log"
    return 1
  fi
  echo "[$SECONDS s] built ${to##*/}"
  grep -E "warning: " "$OUT/build-${to##*/}.log" | grep -E "/ios/(Widget|Card|SnowlightKit|SnowlightCore)/" | sort -u | head -20
}
# prove <where the build is> <its tree> <the test> <seconds>
prove() {
  TEST_RUNNER_OUT="$OUT" TEST_RUNNER_PART="${TEST}" timeout "$4" xcodebuild test-without-building -project "$2/ios/SnowlightLooks.xcodeproj" -scheme LooksProof -destination "id=$UDID" -configuration Release \
    -derivedDataPath "$1" "-only-testing:LooksProof/LooksProof/$3" > "$OUT/$3.log" 2>&1
  local ended=$?
  grep -E "PROOF|error:|Test Case" "$OUT/$3.log" | cut -c1-900
  return "$ended"
}
NEW=$PWD
[ "${1:-}" = entity ] && NEW="$RUNNER_TEMP/entity"
build "$NEW" "$RUNNER_TEMP/new" || exit 1
if [ "${1:-}" = ipad ]; then build "$RUNNER_TEMP/before" "$RUNNER_TEMP/old" || exit 1; fi
sudo date 011120272027.00; SECONDS=0
date
python3 proof/looks/server.py out "$UDID" 2> out/server.log &
SERVER=$!
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl ui "$UDID" appearance light
xcrun simctl status_bar "$UDID" override --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
calm
if [ "${1:-}" = ipad ]; then prove "$RUNNER_TEMP/old" "$RUNNER_TEMP/before" testBefore 500; fi
prove "$RUNNER_TEMP/new" "$NEW" "$TEST" 3900
ENDED=$?
timeout 60 xcrun simctl spawn "$UDID" log show --last 2h --style compact --predicate 'process == "SnowlightWidget" AND (messageType == error OR messageType == fault)' 2>/dev/null | head -200 > out/widget-errors.txt
find "$HOME/Library/Logs/DiagnosticReports" -name "Snowlight*" -print -exec cp {} out/ \;
kill $SERVER
# What the app and its widgets keep in their shared folder: the pictures, how large each is, and which look is in use.
for at in $(xcrun simctl get_app_container "$UDID" com.snowlightmap.app groups | awk '{print $2}'); do (cd "$at" && find . -type f -not -path "./Library/*" -exec ls -l {} + | awk '{print $5, $9}'; cat beams picked asked.txt 2> /dev/null; echo); done > out/shared-folder.txt 2>&1
grep "Choice" out/shared-folder.txt | tail -40
sort -t';' -k1 out/memory.txt | tail -3; echo "most: $(grep -oE 'resident [0-9]+' out/memory.txt | sort -k2 -n | tail -1)"
ls -la out | head -60
sudo sntp -sS time.apple.com > /dev/null 2>&1; date
if [ -n "$(ls out/Snowlight* 2>/dev/null)" ]; then echo "::error::A part of the app crashed."; exit 1; fi
exit "$ENDED"
