#!/bin/bash
# Alerts and the storm card on a simulator (proof/README.md). The pictures and what was said are in out/.
set -uo pipefail
PHONE="iPhone 17 Pro"
mkdir -p out
OUT="$PWD/out"
bash ios/tools/get-xcodegen.sh || exit 1
UDID=$(xcrun simctl list devices available -j | PHONE="$PHONE" python3 -c 'import json,os,sys
d=json.load(sys.stdin)["devices"]
print([x["udid"] for k in sorted(d) for x in d[k] if x["name"] == os.environ["PHONE"]][-1])')
echo "phone $UDID"
# The one address the app sends to is this Mac's, and so are those it reads made-up schools from (proof/looks/server.py), for the proof alone.
ADDRESS=ios/SnowlightCore/Sources/SnowlightCore/Files/ServerAddress.swift
sed -i '' 's#^private let serverRoot = .*#private let serverRoot = "http://127.0.0.1:8124/v1/"#' "$ADDRESS"
CORE=ios/SnowlightCore/Sources/SnowlightCore/Files
sed -i '' 's#^private let siteDataFolder = .*#private let siteDataFolder = "http://127.0.0.1:8123/data/"#' "$CORE/SiteFiles.swift"
sed -i '' -e 's#^private let firstLiveRoot = .*#private let firstLiveRoot = "http://127.0.0.1:8123/v1/"#' -e 's#^private let secondLiveRoot = .*#private let secondLiveRoot = "http://127.0.0.1:8123/second/v1/"#' "$CORE/LiveAddress.swift"
[ "$(cat "$ADDRESS" "$CORE/SiteFiles.swift" "$CORE/LiveAddress.swift" | grep -c 'http://127.0.0.1:812')" = 4 ] || { echo "::error::the addresses were not changed"; exit 1; }
/usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" ios/Card/Opens.plist || exit 1
# iOS may never answer the question about age. How the app goes on then is proven here before the file, which is shared, is changed.
git apply proof/alerts/age.patch || exit 1
cp proof/alerts/project-proof.yml ios/
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || exit 1
xcrun simctl boot "$UDID"
if ! xcodebuild build-for-testing -project ios/SnowlightAlertsProof.xcodeproj -scheme AlertsProof -destination "id=$UDID" -configuration Debug \
  -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual SNOWLIGHT_APP_ID=com.snowlightmap.app -IDEBuildingContinueBuildingAfterErrors=YES > out/build.log 2>&1; then
  grep -E "error:" out/build.log | sort -u | head -90
  tail -20 out/build.log
  exit 1
fi
echo "[$SECONDS s] built"
grep -E "warning: " out/build.log | grep -E "/ios/(Widget|Card|Alerts|App|SnowlightKit|SnowlightCore)/" | sort -u | head -20
xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl status_bar "$UDID" override --time 7:02 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
python3 proof/alerts/server.py "$UDID" > out/server.txt 2>&1 &
SERVER=$!
python3 proof/looks/server.py out "$UDID" 2> out/files.txt &
FILES=$!
ENDED=0
prove() {
  TEST_RUNNER_OUT="$OUT" xcodebuild test-without-building -project ios/SnowlightAlertsProof.xcodeproj -scheme AlertsProof -destination "id=$UDID" -configuration Debug \
    -derivedDataPath "$RUNNER_TEMP/dd" $(printf -- '-only-testing:AlertsProof/AlertsProof/%s ' "$@") > "out/$1.log" 2>&1 || ENDED=1
  grep -E "PROOF|error:|Test Case" "out/$1.log" | cut -c1-1500
  echo "[$SECONDS s] $*"
}
xcrun simctl ui "$UDID" appearance light
prove testTurningItOn
xcrun simctl spawn "$UDID" log show --last 6m --style compact --predicate 'eventMessage CONTAINS[c] "agerange" OR subsystem CONTAINS[c] "agerange" OR eventMessage CONTAINS[c] "age range"' 2>/dev/null | cut -c1-400 | head -80 > out/age.txt
prove testTheNotice
prove testTheAge testTheSwitch
prove testTheIsland testTheCard
xcrun simctl ui "$UDID" appearance dark
prove testTheCardDark
xcrun simctl ui "$UDID" appearance light
xcrun simctl ui "$UDID" content_size accessibility-extra-extra-extra-large
prove testTheSwitchLarge
xcrun simctl ui "$UDID" content_size large
kill "$SERVER" "$FILES"
cat out/server.txt
xcrun simctl spawn "$UDID" log show --last 60m --style compact --predicate 'process BEGINSWITH "Snowlight" AND (messageType == error OR messageType == fault)' 2>/dev/null | tail -200 > out/errors.txt
xcrun simctl spawn "$UDID" log show --last 60m --style compact --predicate 'process == "SnowlightAlerts" OR (eventMessage CONTAINS "SnowlightAlerts")' 2>/dev/null | head -60 > out/part.txt
find "$HOME/Library/Logs/DiagnosticReports" -name "Snowlight*" -print -exec cp {} out/ \;
DATA=$(xcrun simctl get_app_container "$UDID" com.snowlightmap.app data 2>/dev/null)
cp "$DATA/Documents/tour-notes.txt" out/notes.txt
grep -iE "storm card|notice|picture was" out/notes.txt | sort | uniq -c | head -40
ls out
if [ -n "$(ls out/Snowlight* 2>/dev/null)" ]; then echo "::error::A part of the app crashed."; exit 1; fi
exit "$ENDED"
