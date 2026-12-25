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
plutil -p "$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app/PlugIns/SnowlightCard.appex/Info.plist" > ../out/card-plist.txt
cd ..
# The Mac's clock is the simulator's: a Monday evening in January, in New York.
if [ "${KEEP_CLOCK:-}" = "" ]; then sudo date 0111170127.00; SECONDS=0; fi
date
python3 proof/server.py out/shots 2> out/server.log &
SERVER=$!
APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
CARD="$APP/PlugIns/SnowlightCard.appex"
xcrun simctl list runtimes | tee out/runtimes.txt
look() { # <phone> <name>
  echo "[$SECONDS s] $2"
  xcrun simctl boot "$1" 2>/dev/null; xcrun simctl bootstatus "$1" -b > /dev/null
  xcrun simctl uninstall "$1" "$(plutil -extract CFBundleIdentifier raw "$APP/Info.plist")" 2>/dev/null
  xcrun simctl install "$1" "$APP" || echo "not installed"
  for TRY in 1 2 3; do timeout 60 xcrun simctl launch "$1" com.apple.MobileSMS && break; sleep 8; done
  sleep 15
  timeout 330 xcodebuild test-without-building -project ios/SnowlightProof.xcodeproj -scheme Proof -destination "id=$1" \
    -derivedDataPath "$RUNNER_TEMP/dd" -only-testing:CardProof/CardProof/testWhy > "out/test-$2.log" 2>&1
  grep -E "PROOF (not|tapped|ask)|error:|Test Case" "out/test-$2.log" | cut -c1-200 | head -30
  mkdir -p "out/$2"; mv out/shots/*.png "out/$2/" 2>/dev/null
  xcrun simctl spawn "$1" log show --last 6m --info --debug --style compact --predicate 'eventMessage CONTAINS "PROOFTRACE"' > "out/$2/trace.log" 2>/dev/null
  xcrun simctl spawn "$1" log show --last 6m --info --debug --style compact --predicate '(process == "MobileSMS" OR process == "SnowlightCard") AND (subsystem CONTAINS "foundation" OR category CONTAINS[c] "xpc" OR eventMessage CONTAINS[c] "ecodin" OR subsystem CONTAINS[c] "essages" OR subsystem CONTAINS[c] "balloon" OR subsystem CONTAINS[c] "chatkit" OR subsystem CONTAINS[c] "IMShared" OR sender CONTAINS[c] "Balloon" OR sender CONTAINS[c] "Messages" OR sender CONTAINS[c] "ChatKit" OR subsystem CONTAINS "extensionkit") AND NOT eventMessage CONTAINS "PROOFTRACE" AND NOT category IN {"DaemonConnection", "IMHandleOffGridStateManager", "TranscriptItems", "CKChatController", "IMAccountController", "TextEffectCoordinator_entry_view"}' 2>/dev/null | cut -c1-700 | head -14000 > "out/$2/messages.log"
}
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
look "$UDID" plain
# The code by which Messages decides to hand the chat over.
CHAT=$(pgrep -x MobileSMS | head -1)
: > "$RUNNER_TEMP/look.lldb"
for NAME in sendDidBecomeActiveMessage remoteBalloonViewControllerDidLoad: viewDidAppear: viewWillAppear: conversationState refreshConversationState _remoteViewDidBecomeReadyForDisplay reloadRemoteViewIsResuming: _handleApplicationStateResumeFromInActive: _applicationStateIsBackground _isInShelf configureLiveViewForDisplay: requestSizeThatFits:presentationStyle:completionHandler: setNeedsResize:; do
  echo "disassemble -n \"-[MSMessageExtensionBalloonLiveViewController $NAME]\"" >> "$RUNNER_TEMP/look.lldb"
done
echo 'image lookup -r -s "LiveViewController.*(sendDidBecomeActive|DidLoad)"' >> "$RUNNER_TEMP/look.lldb"
timeout 120 sudo lldb --batch -p "$CHAT" -s "$RUNNER_TEMP/look.lldb" > out/lldb-code.txt 2>&1
wc -c out/lldb-code.txt
grep -aE "willBecomeActive .*style 2" out/plain/trace.log | cut -c1-600 | head -5
HOW=""
if grep -aE "willBecomeActive .*style 2" out/plain/trace.log | grep -q "summary Maple"; then HOW=insert-live
elif grep -aE "willBecomeActive .*style 2" out/plain/trace.log | grep -q "summary NOPICTURE"; then HOW=insert-nopicture
elif grep -qaE "willBecomeActive .*style 2" out/plain/trace.log; then HOW=insert-bare; fi
TEST=testTheSameBubbleChanges; if [ "$HOW" = "" ]; then TEST=testTheOpenedCardChanges; fi
echo "[$SECONDS s] how: ${HOW:-none}, $TEST"
xcrun simctl status_bar "$UDID" override --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
TEST_RUNNER_HOW="$HOW" timeout 760 xcodebuild test-without-building -project ios/SnowlightProof.xcodeproj -scheme Proof -destination "id=$UDID" \
  -derivedDataPath "$RUNNER_TEMP/dd" -only-testing:CardProof/CardProof/$TEST > out/test.log 2>&1
grep -E "PROOF (not|tapped|ask)|error:|Test Case" out/test.log | cut -c1-200 | head -60
xcrun simctl spawn "$UDID" log show --last 13m --info --debug --style compact --predicate 'eventMessage CONTAINS "PROOFTRACE"' > out/trace.log 2>/dev/null
kill $SERVER
sudo sntp -sS time.apple.com > /dev/null 2>&1; date
echo "[$SECONDS s] done"
