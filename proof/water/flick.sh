#!/bin/bash
# A try, on one branch only: the app's UI tests of My School and then of the map, by the job's own script and in its order, for the one
# test that failed in a whole job and never in a job of its own: a quick finger right after a start that draws a saved school's row aside
# (SchoolsTapTests, testAFlickUncoversDelete). First as in the job, then that test alone behind the one before it, on a new phone each time,
# as often as there is time for. The app tells how late it heard each finger and whether iOS let go of it (Tour/TourFinger.swift), and the
# test what came of it. It judges nothing and ends well.
set -uo pipefail
mkdir -p out
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; sysctl -n hw.ncpu hw.memsize | tr '\n' ' '; echo
bash ios/tools/get-xcodegen.sh || exit 0
"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project.yml || exit 0
xcodebuild -resolvePackageDependencies -project ios/Snowlight.xcodeproj -scheme Snowlight -clonedSourcePackagesDirPath "$RUNNER_TEMP/spm" > out/resolve.log 2>&1
bash ios/tools/ui-test.sh my-school > out/my-school.log 2>&1
echo "[$SECONDS s] My School: $?"
ROUND=0
while [ $SECONDS -lt 3900 ]; do
  ROUND=$((ROUND + 1))
  rm -f "$RUNNER_TEMP/ui-udid.txt"
  echo 1 > "$RUNNER_TEMP/ui-ran.txt"
  perl -e 'alarm shift; exec @ARGV' 1500 bash ios/tools/ui-test.sh map > "out/round-$ROUND.log" 2>&1
  echo "[$SECONDS s] round $ROUND: $?"
  grep -aE "testAFlickUncoversDelete\]' (passed|failed)|drawn, in|through Xcode|opened the app once" "out/round-$ROUND.log" | sort -u
  UDID=$(cat "$RUNNER_TEMP/ui-udid.txt" 2>/dev/null)
  if [ -n "$UDID" ]; then
    DATA=$(xcrun simctl get_app_container "$UDID" com.snowlightmap.app data 2>/dev/null)
    grep -aE "schools-flick.*(finger [0-9]|own gate)" "$DATA/Documents/tour-notes.txt"
    xcrun simctl shutdown "$UDID"; xcrun simctl delete "$UDID"
  else
    grep -aE "ui-read.*(schools-flick|finger)" "out/round-$ROUND.log"
  fi
  grep -aE "ui-read.*iOS: " "out/round-$ROUND.log"
  sed -i '' 's/map) CLASSES="MapTextTests SchoolsTapTests"/map) CLASSES="MapTextTests SchoolsTapTests\/testAFlickUncoversDelete"/' ios/tools/ui-test.sh
done
exit 0
