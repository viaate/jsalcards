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
  xcrun simctl spawn "$1" log show --last 6m --info --debug --style compact --predicate '(process == "MobileSMS" OR process == "SnowlightCard") AND (subsystem CONTAINS[c] "essages" OR subsystem CONTAINS[c] "balloon" OR subsystem CONTAINS[c] "chatkit" OR subsystem CONTAINS[c] "IMShared" OR sender CONTAINS[c] "Balloon" OR sender CONTAINS[c] "Messages" OR sender CONTAINS[c] "ChatKit" OR subsystem CONTAINS "extensionkit") AND NOT eventMessage CONTAINS "PROOFTRACE"' 2>/dev/null | cut -c1-700 | head -9000 > "out/$2/messages.log"
}
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
look "$UDID" plain
# What the framework and Messages have between them, by name, and the code of the call that hands over the chat.
xcrun --sdk iphonesimulator clang -arch arm64 -mios-simulator-version-min=26.0 -framework Foundation -o "$RUNNER_TEMP/classes" proof/classes.m && codesign -s - "$RUNNER_TEMP/classes"
ROOT=$(xcrun simctl getenv "$UDID" SIMULATOR_ROOT)
ls "$ROOT/System/Library/Messages/iMessageBalloons" > out/balloons.txt 2>&1
timeout 60 xcrun simctl spawn "$UDID" "$RUNNER_TEMP/classes" /System/Library/PrivateFrameworks/ChatKit.framework/ChatKit /System/Library/Frameworks/Messages.framework/Messages $(cd "$ROOT" && ls -d System/Library/Messages/iMessageBalloons/*.bundle | sed 's|^|/|; s|$|&|' | while read -r B; do N=$(basename "$B" .bundle); echo "$B/$N"; done) > out/classes.txt 2>&1
CHAT=$(pgrep -x MobileSMS | head -1)
timeout 100 sudo lldb --batch -p "$CHAT" -o "image lookup -r -s becomeActiveWithConversation" -o "image lookup -r -s BecomeReadyForDisplay" \
  -o "image lookup -r -s [Cc]onversationState" -o "image lookup -r -s MSMessage.*Live" -o "image lookup -r -s Live.*[Pp]lugin" > out/lldb-names.txt 2>&1
grep -oE '[-+]\[[A-Za-z_]+(\([A-Za-z_ ]*\))? [A-Za-z_:]+\]' out/lldb-names.txt | sort -u | head -160 > out/names.txt
grep -vE 'dealloc|cxx_destruct|debugDescription|encodeWithCoder|initWithCoder' out/names.txt | sed 's/.*/disassemble -n "&"/' > "$RUNNER_TEMP/look.lldb"
timeout 120 sudo lldb --batch -p "$CHAT" -s "$RUNNER_TEMP/look.lldb" > out/lldb-code.txt 2>&1
wc -c out/lldb*.txt out/names.txt out/classes.txt
# The same app with a storyboard for its way in, as Apple's own template has it.
xcrun ibtool --compile "$CARD/Main.storyboardc" proof/Main.storyboard --target-device iphone --minimum-deployment-target 26.0 --module SnowlightCard || echo "no storyboard"
plutil -remove NSExtension.NSExtensionPrincipalClass "$CARD/Info.plist"
plutil -insert NSExtension.NSExtensionMainStoryboard -string Main "$CARD/Info.plist"
plutil -p "$CARD/Info.plist" | grep -A5 NSExtension
codesign -f -s - --preserve-metadata=entitlements,identifier "$CARD" && codesign -f -s - --preserve-metadata=entitlements,identifier "$APP"
look "$UDID" storyboard
xcrun simctl shutdown "$UDID"
OTHER=$(xcrun simctl list devices available -j | python3 -c 'import json,sys
d=json.load(sys.stdin)["devices"]
last=[k for k in sorted(d) if any(x["name"]=="iPhone 17 Pro" for x in d[k])]
print(([x["udid"] for x in d[last[0]] if x["name"]=="iPhone 17 Pro"] if len(last)>1 else [""])[0])')
if [ "$OTHER" != "" ] && [ "$SECONDS" -lt 780 ]; then look "$OTHER" older; fi
kill $SERVER
sudo sntp -sS time.apple.com > /dev/null 2>&1; date
echo "[$SECONDS s] done"
