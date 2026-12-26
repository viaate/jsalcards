#!/bin/bash
# proof/friends/run.sh server: friends in Call it on two simulators, against the server's own code on this Mac (proof/README.md).
# proof/friends/run.sh pictures: the pictures the tour does not take. What both show is in out/. No part of it speaks to Snowlight's own server, and nothing is sent to anybody.
set -uo pipefail
PART="${1:-}"
case "$PART" in server | pictures) ;; *) echo "::error::run.sh takes server or pictures"; exit 1 ;; esac
mkdir -p out/shots
export OUT="$PWD/out/shots"
export WRANGLER_SEND_METRICS=false CI=1
ENDED=0
# A Mac has no `timeout` of its own.
timeout() { perl -e 'alarm shift; exec @ARGV or die "no such command: $ARGV[0]\n"' "$@"; }
BACK="$RUNNER_TEMP/back"
# A simulator just started, on a Mac whose clock just jumped, is busy for minutes: an app then opens too late or not at all. So
# a test begins once the Mac has been calm twice in a row, after ten minutes at the latest.
calm() {
  local at now quiet=0
  for at in $(seq 1 60); do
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

if [ "$PART" = server ]; then
# The server, from the branch it is on, into a folder of this job's own.
git fetch --depth 1 origin side/real-back || exit 1
echo "server: $(git rev-parse FETCH_HEAD)"
mkdir -p "$BACK"
git archive FETCH_HEAD api web/src | tar -x -C "$BACK" || exit 1
(cd "$BACK/api" && npm ci --no-audit --no-fund > ../npm.log 2>&1 && npx wrangler d1 migrations apply snowlight-accounts --local > ../migrate.log 2>&1) || { tail -20 "$BACK"/*.log; exit 1; }
fi
rows() { # what the server has of friends
  python3 - "$BACK" <<'ROWS'
import glob, sqlite3, sys
for path in glob.glob(sys.argv[1] + "/api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/*.sqlite"):
    if "metadata" not in path:
        base = sqlite3.connect(path)
        print(*(base.execute("select count(*) from " + table).fetchone()[0] for table in ("friend_groups", "friend_members", "friend_bars")))
ROWS
}
SERVER=0
serve() {
  (cd "$BACK/api" && exec npx wrangler dev --ip 127.0.0.1 --port 8787 --var FRIENDS:on >> "$OUT/../server.log" 2>&1) &
  SERVER=$!
  for _ in $(seq 60); do curl -s -o /dev/null http://127.0.0.1:8787/v1/friends && return 0; sleep 1; done
  echo "::error::the server did not start"; tail -20 out/server.log; return 1
}
stop() { pkill -f "wrangler dev --ip 127.0.0.1 --port 8787"; pkill -f workerd; kill "$SERVER" 2>/dev/null; wait "$SERVER" 2>/dev/null; true; }

python3 proof/friends/change.py || exit 1
/usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" ios/Card/Opens.plist || exit 1
cp proof/friends/project-proof.yml ios/
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || exit 1
RUNTIME=$(xcrun simctl list runtimes -j | python3 -c 'import json, sys
print([one["identifier"] for one in json.load(sys.stdin)["runtimes"] if one["isAvailable"] and one["name"].startswith("iOS 26")][-1])')
TYPE=$(xcrun simctl list devicetypes -j | python3 -c 'import json, sys
print([one["identifier"] for one in json.load(sys.stdin)["devicetypes"] if one["name"] == "iPhone 17 Pro"][0])')
ONE=$(xcrun simctl create friends-one "$TYPE" "$RUNTIME") || exit 1
TWO=""
if [ "$PART" = server ]; then TWO=$(xcrun simctl create friends-two "$TYPE" "$RUNTIME") || exit 1; fi
echo "phones $ONE $TWO, $RUNTIME"
if ! xcodebuild build-for-testing -project ios/SnowlightProof.xcodeproj -scheme Proof -destination "id=$ONE" \
  -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO -IDEBuildingContinueBuildingAfterErrors=YES > out/build.log 2>&1; then
  grep -E "error:" out/build.log | sort -u | cut -c1-400 | head -60
  tail -20 out/build.log
  exit 1
fi
echo "[$SECONDS s] built"
grep -E "warning: .*|Friends/.*warning" out/build.log | grep Friends | sort -u | cut -c1-300 | head -20
APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
ID=$(plutil -extract CFBundleIdentifier raw "$APP/Info.plist")

# The Mac's clock is the simulators' and the server's: the Monday evening of the made-up game.
sudo date 0104171027.00; SECONDS=0; date
# One phone is on at a time: this Mac is too small for two.
ON=""
on() {
  [ "$ON" = "$1" ] && return 0
  if [ -n "$ON" ]; then xcrun simctl shutdown "$ON"; fi
  ON=$1
  xcrun simctl boot "$1"; xcrun simctl bootstatus "$1" -b > /dev/null
  calm
  xcrun simctl status_bar "$1" override --time "5:10" --batteryState discharging --batteryLevel 85 --wifiBars 3 --cellularBars 4
}
try() { # <phone> <test> <seconds at most>
  on "$1"
  TEST_RUNNER_OUT="$OUT" timeout "$3" xcodebuild test-without-building -project ios/SnowlightProof.xcodeproj -scheme Proof -destination "id=$1" \
    -derivedDataPath "$RUNNER_TEMP/dd" -only-testing:"FriendsProof/FriendsProof/$2" > "out/$2.log" 2>&1
  local said=$?
  if [ "$said" != 0 ]; then ENDED=1; echo "::error::$2 did not pass"; xcrun simctl io "$1" screenshot "$OUT/failed-$2.png" >/dev/null 2>&1; fi
  echo "[$SECONDS s] $2: $said"
  grep -E "PROOF|error:|Test Case.*(passed|failed)" "out/$2.log" | cut -c1-240 | head -20
  return "$said"
}
invitation() { # what the first phone kept of its group: the link it sends
  python3 - "$(xcrun simctl get_app_container "$ONE" "$ID" data)" <<'LINK'
import json, plistlib, sys, time
path = sys.argv[1] + "/Library/Preferences/tour.friends.kept.plist"
for _ in range(60):
    try:
        kept = json.loads(plistlib.load(open(path, "rb"))["friends"])
        print("snowlight://join/" + kept["code"] + "." + kept["school"])
        break
    except Exception as error:
        said = error
        time.sleep(1)
else:
    raise SystemExit(f"no link: {said}")
LINK
}
if [ "$PART" = server ]; then
serve || exit 1
echo "rows before: $(rows)"
if try "$ONE" testMake 900; then
  echo "rows with a group: $(rows)"
  LINK=$(invitation) || ENDED=1
  echo "the link is of ${#LINK} letters"
  (for _ in $(seq 1800); do [ -f "$OUT/waiting" ] && break; sleep 1; done; sleep 2; xcrun simctl openurl "$TWO" "$LINK"; echo "opened: $?") &
  if try "$TWO" testJoin 900; then
    echo "rows with two: $(rows)"
    try "$ONE" testLook 900
    stop
    try "$ONE" testOffline 900
    serve || ENDED=1
    try "$TWO" testLeaveInSettings 900
    echo "rows once one left: $(rows)"
  fi
  try "$ONE" testLeave 900
  LEFT=$(rows)
  echo "rows once both left: $LEFT"
  [ "$LEFT" = "0 0 0" ] || { ENDED=1; echo "::error::the server still has rows: $LEFT"; }
fi
rm -f "$OUT/waiting"
stop
else
try "$ONE" testPictures 2700
fi
for PHONE in $ONE $TWO; do xcrun simctl shutdown "$PHONE" 2>/dev/null; xcrun simctl delete "$PHONE"; done
# Small copies of the pictures, for a look at all of them at once.
mkdir -p out/small; for AT in "$OUT"/*.png; do sips -Z 1000 "$AT" --out "out/small/$(basename "$AT")" >/dev/null 2>&1; done
sudo sntp -sS time.apple.com > /dev/null 2>&1; date
echo "[$SECONDS s] done"
exit "$ENDED"
