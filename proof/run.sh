#!/bin/bash
set -uo pipefail
mkdir -p out/shots
# A Mac has no `timeout` of its own.
timeout() { perl -e 'alarm shift; exec @ARGV or die "no such command: $ARGV[0]\n"' "$@"; }
sudo systemsetup -settimezone America/New_York >/dev/null 2>&1
sudo systemsetup -setusingnetworktime off >/dev/null 2>&1
bash ios/tools/get-xcodegen.sh || exit 1
cd ios
"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml || exit 1
UDID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys
d=json.load(sys.stdin)["devices"]
print([x["udid"] for k in sorted(d) for x in d[k] if x["name"]=="iPhone 17 Pro"][-1])')
echo "phone $UDID"
if ! xcodebuild build-for-testing -project SnowlightProof.xcodeproj -scheme Proof -destination "id=$UDID" \
  -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO -IDEBuildingContinueBuildingAfterErrors=YES > ../out/build.log 2>&1; then
  grep -E "error:|warning: .*(Card|Text)/" ../out/build.log | sort -u | head -90
  tail -20 ../out/build.log
  exit 1
fi
echo "[$SECONDS s] built"
# Beside it and not in its way: the faces at each text size, and ten cards at once.
xcodebuild build -project SnowlightProof.xcodeproj -scheme Gallery -destination "id=$UDID" -derivedDataPath "$RUNNER_TEMP/dd" \
  ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO ENABLE_TESTABILITY=YES > ../out/build-gallery.log 2>&1 || grep -E "error:" ../out/build-gallery.log | sort -u | head -40
echo "[$SECONDS s] built the gallery"
plutil -p "$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app/PlugIns/SnowlightCard.appex/Info.plist" > ../out/card-plist.txt
cd ..
# The Mac's clock is the simulator's: a Monday evening in January, in New York.
if [ "${KEEP_CLOCK:-}" = "" ]; then sudo date 0111170127.00; SECONDS=0; fi
date
APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
ID=$(plutil -extract CFBundleIdentifier raw "$APP/Info.plist")
python3 proof/server.py out/shots "$ID" 2> out/server.log &
SERVER=$!
xcrun simctl list runtimes | tee out/runtimes.txt
try() { # <phone> <name> <test> <seconds at most>
  timeout "$4" xcodebuild test-without-building -project ios/SnowlightProof.xcodeproj -scheme Proof -destination "id=$1" \
    -derivedDataPath "$RUNNER_TEMP/dd" -only-testing:"CardProof/CardProof/$3" > "out/test-$3.log" 2>&1
  echo "[$SECONDS s] $3"
  grep -E "PROOF (not|open|tap|ask)|error:|Test Case" "out/test-$3.log" | cut -c1-200 | head -40
}
gallery() { # <phone>
  local app="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Gallery.app" at
  [ -d "$app" ] || return 0
  xcrun simctl install "$1" "$app"
  timeout 60 xcrun simctl launch "$1" com.snowlightmap.app.gallery || { xcrun simctl uninstall "$1" com.snowlightmap.app.gallery; return 0; }
  at=$(xcrun simctl get_app_container "$1" com.snowlightmap.app.gallery data)/Documents
  for _ in $(seq 1 60); do grep -q DONE "$at/told.txt" 2>/dev/null && break; sleep 2; done
  mkdir -p out/gallery; cp "$at"/* out/gallery/
  cat out/gallery/told.txt
  xcrun simctl uninstall "$1" com.snowlightmap.app.gallery
  echo "[$SECONDS s] gallery"
}
# The core's own tests, of the core as it stands in the app, while the bubble waits for its next change.
core() {
  for ZONE in America/St_Johns Pacific/Kiritimati; do
    TZ=$ZONE SNOWLIGHT_EXPECT_ZONE=$ZONE nice -n 19 swift test --package-path core/SnowlightCore --scratch-path "$RUNNER_TEMP/core" > "out/core-$(basename $ZONE).log" 2>&1
    echo "[$SECONDS s] core $ZONE: $(grep -E "Executed .* tests" "out/core-$(basename $ZONE).log" | tail -1)"
  done
}
look() { # <phone> <name> [short]
  echo "[$SECONDS s] $2"
  xcrun simctl boot "$1" 2>/dev/null; xcrun simctl bootstatus "$1" -b > /dev/null
  xcrun simctl uninstall "$1" "$(plutil -extract CFBundleIdentifier raw "$APP/Info.plist")" 2>/dev/null
  xcrun simctl install "$1" "$APP" || echo "not installed"
  for TRY in 1 2 3; do timeout 60 xcrun simctl launch "$1" com.apple.MobileSMS && break; sleep 8; done
  gallery "$1"
  try "$1" "$2" testATheAppsButton 240
  xcrun simctl io "$1" recordVideo --codec h264 --force out/film.mov > /dev/null 2>&1 &
  FILM=$!
  ( sleep 170; core ) &
  CORE=$!
  try "$1" "$2" testTheSameBubbleChanges 960
  kill -INT $FILM; ( sleep 40; kill -9 $FILM 2>/dev/null ) & wait $FILM
  try "$1" "$2" testYWithoutTheApp 200
  mkdir -p "out/$2"; mv out/shots/*.png "out/$2/" 2>/dev/null
  xcrun simctl spawn "$1" log show --last 24m --info --debug --style compact --predicate 'eventMessage CONTAINS "PROOFTRACE"' > "out/$2/trace.log" 2>/dev/null
  xcrun simctl spawn "$1" log show --last 24m --info --debug --style compact --predicate '(process == "MobileSMS" OR process == "SnowlightCard") AND (subsystem CONTAINS "foundation" OR category CONTAINS[c] "xpc" OR eventMessage CONTAINS[c] "ecodin" OR subsystem CONTAINS[c] "essages" OR subsystem CONTAINS[c] "balloon" OR subsystem CONTAINS[c] "chatkit" OR subsystem CONTAINS[c] "IMShared" OR sender CONTAINS[c] "Balloon" OR sender CONTAINS[c] "Messages" OR sender CONTAINS[c] "ChatKit" OR subsystem CONTAINS "extensionkit") AND NOT eventMessage CONTAINS "PROOFTRACE" AND NOT category IN {"DaemonConnection", "IMHandleOffGridStateManager", "TranscriptItems", "CKChatController", "IMAccountController", "TextEffectCoordinator_entry_view"}' 2>/dev/null | cut -c1-700 | head -14000 > "out/$2/messages.log"
}
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl status_bar "$UDID" override --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
look "$UDID" plain
kill $SERVER
for _ in $(seq 1 20); do kill -0 $CORE 2>/dev/null || break; sleep 10; done
grep -hE "error:|failed" out/core-*.log | head -30
sudo sntp -sS time.apple.com > /dev/null 2>&1; date
echo "[$SECONDS s] done"
