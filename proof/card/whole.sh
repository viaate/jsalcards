#!/bin/bash
# The whole app as it is, with its card and its widgets, built for the simulator, unsigned: ios/project.yml, nothing of the proof in it.
set -uo pipefail
mkdir -p out
xcodebuild -version | tr '\n' ' '; swift --version 2>/dev/null | head -1
grep -n "project-card.yml" ios/project-widget.yml ios/project.yml
bash ios/tools/get-xcodegen.sh && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project.yml || { echo "WHOLE: NO PROJECT"; exit 0; }
code=0
xcodebuild build -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$RUNNER_TEMP/dd" CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO > out/build.log 2>&1 || code=$?
grep -E "error:|warning: .*(Card|Text)/" out/build.log | sort -u | head -60
APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
ls "$APP/PlugIns"
echo "WHOLE: ended with $code, $(grep -c 'BUILD SUCCEEDED' out/build.log) succeeded, $(find "$APP/PlugIns" -name 'SnowlightCard.appex' | wc -l | tr -d ' ') card in it" | tee out/said.txt
exit 0
