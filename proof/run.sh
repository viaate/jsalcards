#!/bin/bash
set -uo pipefail
mkdir -p out/shots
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
plutil -p "$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app/PlugIns/SnowlightCard.appex/Info.plist" > ../out/card-plist.txt
cd ..
# The Mac's clock is the simulator's: a Monday evening in January, in New York.
if [ "${KEEP_CLOCK:-}" = "" ]; then sudo date 0111170127.00; SECONDS=0; fi
date
python3 proof/server.py out/shots 2> out/server.log &
SERVER=$!
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl status_bar "$UDID" override --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
xcrun simctl io "$UDID" recordVideo --codec h264 --force out/film.mov > /dev/null 2>&1 &
FILM=$!
xcrun simctl install "$UDID" "$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
# A fresh simulator is slow at first: its Messages is opened once before the test.
for TRY in 1 2 3 4; do timeout 60 xcrun simctl launch "$UDID" com.apple.MobileSMS && break; sleep 10; done
sleep 30
: > out/test.log
for TRY in 1 2; do
  echo "[$SECONDS s] the test"
  xcodebuild test-without-building -project ios/SnowlightProof.xcodeproj -scheme Proof -destination "id=$UDID" \
    -derivedDataPath "$RUNNER_TEMP/dd" -only-testing:${ONLY:-CardProof/CardProof/testTheSameBubbleChanges} >> out/test.log 2>&1
  CODE=$?
  if [ -f out/shots/text-1-sent-41.png ] || [ "$SECONDS" -gt 420 ]; then break; fi
done
kill -INT $FILM; sleep 6
grep -E "PROOF (not|tapped|ask)|error:|Test Case|\*\* TEST" out/test.log | cut -c1-300 | head -80
xcrun simctl spawn "$UDID" log show --last 20m --predicate 'process == "SnowlightCard" OR eventMessage CONTAINS "SnowlightCard"' --style compact 2>/dev/null | tail -400 > out/card.log
xcrun simctl spawn "$UDID" log show --last 25m --predicate 'eventMessage CONTAINS "PROOFTRACE"' --style compact 2>/dev/null > out/trace.log
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | head; cp ~/Library/Logs/DiagnosticReports/*Snowlight* out/ 2>/dev/null
kill $SERVER
sudo sntp -sS time.apple.com > /dev/null 2>&1; date
echo "[$SECONDS s] the picture part is done"
echo "[$SECONDS s] done"
exit $CODE
