#!/bin/bash
# A try, on one branch only: the pictures of tomorrow's few chances and of a storm by the app's last join, near by, on a usual and on a small iPhone, in both looks (LastProof.swift).
# Every school is made up. The pictures are in out/. It judges nothing and ends well.
set -uo pipefail
mkdir -p out/logs
OUT="$PWD/out"
bash ios/tools/get-xcodegen.sh || exit 1
# How few of tomorrow's chances there are: one school in so many of the made-up ones has one (-tour.few).
FIXTURE=ios/SnowlightCore/Sources/SnowlightCore/Files/MapLiveFixture.swift
sed -i '' 's/^            guard let place = held.place(of: index) else {$/            guard index % max(1, UserDefaults.standard.integer(forKey: "tour.few")) == 0, let place = held.place(of: index) else {/' "$FIXTURE"
[ "$(grep -c 'tour.few' "$FIXTURE")" = 1 ] || { echo "the chances could not be made few"; exit 1; }
# The closer look: over the made-up storm, and not over Kansas, and from a little farther off.
TOUR=ios/SnowlightKit/Sources/SnowlightKit/Tour/Tour.swift
sed -i '' -e 's/static let kansasLon = -98.322/static let kansasLon = -84.2/' -e 's/static let kansasLat = 38.181/static let kansasLat = 41.7/' -e 's/^            return 6$/            return 5.4/' "$TOUR"
[ "$(grep -c -e 'kansasLon = -84.2' -e 'kansasLat = 41.7' -e 'return 5.4' "$TOUR")" = 3 ] || { echo "the closer look could not be set"; exit 1; }
make() {  # make <name> <device type>
  local kind one made
  kind=$(xcrun simctl list devicetypes -j | jq -r --arg d "$2" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
  for one in $(xcrun simctl list runtimes -j | jq -r '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS 26")))]|sort_by(.version|split(".")|map(tonumber))|reverse|.[].identifier'); do
    made=$(xcrun simctl create "last-$1" "$kind" "$one" 2>/dev/null) && { echo "$2 on $one" >&2; echo "$made"; return 0; }
  done
  return 1
}
cp proof/last/project-proof.yml ios/
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || exit 1
for phone in "usual:iPhone 17 Pro" "small:iPhone SE (3rd generation)"; do
  mark=${phone%%:*}
  id=$(make "$mark" "${phone#*:}") || { echo "NO $phone"; continue; }
  xcrun simctl boot "$id"
  if [ ! -d "$RUNNER_TEMP/dd/Build/Products" ]; then
    if ! xcodebuild build-for-testing -project ios/SnowlightLastProof.xcodeproj -scheme LastProof -destination "id=$id" -configuration Debug \
      -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
      CODE_SIGNING_ALLOWED=NO -IDEBuildingContinueBuildingAfterErrors=YES > out/logs/build.log 2>&1; then
      grep -E "error:" out/logs/build.log | sort -u | head -90
      tail -20 out/logs/build.log
      exit 1
    fi
    echo "[$SECONDS s] built"
  fi
  xcrun simctl bootstatus "$id" -b > /dev/null
  xcrun simctl status_bar "$id" override --time 8:14 --batteryState discharging --batteryLevel 85 --wifiBars 3 --cellularBars 4
  for look in light dark; do
    xcrun simctl ui "$id" appearance "$look"
    sleep 2
    for test in testTheMaps; do
      TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$mark" TEST_RUNNER_LOOK="$look" perl -e 'alarm shift; exec @ARGV' 900 xcodebuild test-without-building \
        -project ios/SnowlightLastProof.xcodeproj -scheme LastProof -destination "id=$id" -configuration Debug \
        -derivedDataPath "$RUNNER_TEMP/dd" "-only-testing:LastProof/LastProof/$test" > "out/logs/$mark-$look-$test.log" 2>&1
      echo "[$SECONDS s] $mark $look $test: $?"
      grep -E "PROOF|error:|Test Case" "out/logs/$mark-$look-$test.log" | cut -c1-2500
    done
  done
  xcrun simctl shutdown "$id"
done
find "$HOME/Library/Logs/DiagnosticReports" -name "Snowlight*" -print -exec cp {} out/logs/ \;
ls out | wc -l
