#!/bin/bash
# Two tests with a finger, three times each on a phone of their own, and why each failed, with the pictures Xcode kept.
# After "ui-test.sh my-school", which built them. It judges nothing: it ends well whatever it finds.
set -uo pipefail
DD="$RUNNER_TEMP/dd-ui"; SPM="$RUNNER_TEMP/spm"; OUT="$PWD/out"; mkdir -p "$OUT"
APP="$DD/Build/Products/Debug-iphonesimulator/Snowlight.app"
TYPE=$(xcrun simctl list devicetypes -j | jq -r --arg d "$SIM_DEVICE" '[.devicetypes[]|select(.name==$d)|.identifier]|first')
RT=$(xcrun simctl list runtimes -j | jq -r --arg p "$SIM_OS_PREFIX" '[.runtimes[]|select(.isAvailable and (.name|startswith($p)))]|sort_by(.version|split(".")|map(tonumber))|last|.identifier')
U=$(xcrun simctl create light-again "$TYPE" "$RT") || exit 0
xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b >/dev/null
xcrun simctl install "$U" "$APP"
for n in 1 2 3; do
  xcrun simctl launch "$U" com.snowlightmap.app -tour.screen map -tour.name again-warm -tour.camera national; sleep 25
  xcrun simctl terminate "$U" com.snowlightmap.app
done
run() { # run <name> <tests...>
  local name=$1; shift; local only=()
  for t in "$@"; do only+=("-only-testing:SnowlightUITests/$t"); done
  NSUnbufferedIO=YES perl -e 'alarm shift; exec @ARGV' 900 xcodebuild test-without-building -project ios/Snowlight.xcodeproj -scheme Snowlight \
    -destination "id=$U" -derivedDataPath "$DD" -clonedSourcePackagesDirPath "$SPM" "${only[@]}" -test-iterations 3 \
    -resultBundlePath "$RUNNER_TEMP/$name.xcresult" > "$OUT/$name.log" 2>&1 || echo "status $?"
  echo "=== $name"
  grep -aE "^Test Case .*(passed|failed)|error: |ui-read" "$OUT/$name.log" | cut -c1-600
  mkdir -p "$OUT/$name"
  xcrun xcresulttool export attachments --path "$RUNNER_TEMP/$name.xcresult" --output-path "$OUT/$name" >/dev/null 2>&1 || true
}
xcrun simctl launch "$U" com.snowlightmap.app >/dev/null; xcrun simctl terminate "$U" com.snowlightmap.app
run warm MySchoolTextTests/testLightMySchoolLoading
run again MapMoveTests/testATapOpensTheSchoolOrLetsThePanelDown SchoolsTapTests/testAFlickUncoversDelete
D=$(xcrun simctl get_app_container "$U" com.snowlightmap.app data) && cp "$D/Documents/tour-notes.txt" "$OUT/tour-notes.txt" && tail -n 120 "$OUT/tour-notes.txt" | cut -c1-300
xcrun simctl shutdown "$U"; xcrun simctl delete "$U"
find "$OUT" -name "*.mp4" -size +60M -delete
exit 0
