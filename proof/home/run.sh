#!/bin/bash
# The real widgets on a simulator's own Home Screen (proof/README.md). The pictures and what was measured are in out/.
set -uo pipefail
PHONE="iPhone 17 Pro"; TEST=testTheHomeScreen; ROUNDS=36
[ "${1:-}" = looks ] && TEST=testTheLooks
[ "${1:-}" = ipad ] && { PHONE="iPad mini"; TEST=testTheIPad; ROUNDS=60; }
mkdir -p out
OUT="$PWD/out"
timeout() { perl -e 'alarm shift; exec @ARGV or die "no such command: $ARGV[0]\n"' "$@"; }
# A simulator just started, on a Mac whose clock just jumped, is busy for minutes: a question about its screen then gets no
# answer in time. So the test begins once the Mac has been calm twice in a row, after six minutes at the latest.
calm() {
  local at now quiet=0
  for at in $(seq 1 "$ROUNDS"); do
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
CORE=ios/SnowlightCore/Sources/SnowlightCore/Files
sed -i '' 's#^private let siteDataFolder = .*#private let siteDataFolder = "http://127.0.0.1:8123/data/"#' $CORE/SiteFiles.swift
sed -i '' -e 's#^private let firstLiveRoot = .*#private let firstLiveRoot = "http://127.0.0.1:8123/v1/"#' -e 's#^private let secondLiveRoot = .*#private let secondLiveRoot = "http://127.0.0.1:8123/second/v1/"#' $CORE/LiveAddress.swift
[ "$(grep -h 8123 $CORE/SiteFiles.swift $CORE/LiveAddress.swift | wc -l | tr -d ' ')" = 3 ] || { echo "::error::the addresses were not changed"; exit 1; }
for PLIST in ios/Card/Opens.plist ios/Widget/Info.plist; do
  /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" "$PLIST" || exit 1
done
cp proof/home/project-home.yml ios/
cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-home.yml && cd .. || exit 1
UDID=$(xcrun simctl list devices available -j | PHONE="$PHONE" python3 -c 'import json,os,sys
d=json.load(sys.stdin)["devices"]
print([x["udid"] for k in sorted(d) for x in d[k] if x["name"].startswith(os.environ["PHONE"]) and "Max" not in x["name"]][-1])')
echo "phone $UDID"
# Signed by nobody ("-"), so the app and the widgets have the app group on the simulator.
if ! xcodebuild build-for-testing -project ios/SnowlightHome.xcodeproj -scheme HomeProof -destination "id=$UDID" -configuration Release \
  -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO ENABLE_TESTABILITY=YES \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual SNOWLIGHT_APP_ID=com.snowlightmap.app -IDEBuildingContinueBuildingAfterErrors=YES > out/build.log 2>&1; then
  grep -E "error:" out/build.log | sort -u | head -90
  tail -20 out/build.log
  exit 1
fi
echo "[$SECONDS s] built"
# A widget's editor asks iOS for the kinds of thing an app has, and iOS keeps those only of an app whose signature names a
# team, as every signed one's does. Nobody signs this one, so it is given a made-up team's name.
APP="$RUNNER_TEMP/dd/Build/Products/Release-iphonesimulator/Snowlight.app"
for PART in "$APP"/PlugIns/*.appex "$APP"; do
  codesign --force --sign - --team-identifier SNOWPROOF1 --preserve-metadata=identifier,entitlements,flags "$PART" || echo "PROOF not signed with a team: $PART"
  codesign -dvv "$PART" 2>&1 | grep -E "^(Identifier|TeamIdentifier|Signature)"
done
grep -E "warning: " out/build.log | grep -E "/ios/(Widget|Card|SnowlightKit|SnowlightCore)/" | sort -u | head -20
sudo date 011120272027.00; SECONDS=0
date
python3 proof/home/server.py out "$UDID" 2> out/server.log &
SERVER=$!
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl ui "$UDID" appearance light
xcrun simctl status_bar "$UDID" override --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
calm
TEST_RUNNER_OUT="$OUT" timeout 2100 xcodebuild test-without-building -project ios/SnowlightHome.xcodeproj -scheme HomeProof -destination "id=$UDID" -configuration Release \
  -derivedDataPath "$RUNNER_TEMP/dd" -only-testing:HomeProof/HomeProof/$TEST > out/test.log 2>&1
ENDED=$?
grep -E "PROOF|error:|Test Case" out/test.log | cut -c1-400
timeout 60 xcrun simctl spawn "$UDID" log show --last 2h --style compact --predicate 'process == "SnowlightWidget" AND (messageType == error OR messageType == fault)' 2>/dev/null | head -200 > out/widget-errors.txt
timeout 90 xcrun simctl spawn "$UDID" log show --last 2h --style compact --predicate 'process == "linkd" AND (eventMessage CONTAINS[c] "team" OR eventMessage CONTAINS[c] "snowlight")' 2>/dev/null | head -150 | cut -c1-400 > out/list-errors.txt
find "$HOME/Library/Logs/DiagnosticReports" -name "Snowlight*" -print -exec cp {} out/ \;
kill $SERVER
python3 -m venv "$RUNNER_TEMP/py" && "$RUNNER_TEMP/py/bin/pip" -q install pillow && "$RUNNER_TEMP/py/bin/python" proof/home/sheet.py out
sort -t';' -k1 out/memory.txt | tail -3; echo "most: $(grep -oE 'resident [0-9]+' out/memory.txt | sort -k2 -n | tail -1)"
ls -la out | head -60
sudo sntp -sS time.apple.com > /dev/null 2>&1; date
if [ -n "$(ls out/Snowlight* 2>/dev/null)" ]; then echo "::error::A part of the app crashed."; exit 1; fi
exit "$ENDED"
