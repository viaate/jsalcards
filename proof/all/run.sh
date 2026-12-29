#!/bin/bash
# A try, on one branch only: run.sh phones | duo. Every tab and the friends' and alerts' screens of the joined app in both looks, on a small
# iPhone and in the open iPhone Duo's room (phones, iOS 26), or on the closed iPhone Duo (duo, iOS 27). Pictures and notes are in out/. It
# judges little and ends well whatever it finds.
set -uo pipefail
PART=${1:?phones or duo}
mkdir -p out/want out/logs
OUT="$PWD/out"
sw_vers | tr '\n' ' '; xcodebuild -version | tr '\n' ' '; echo
bash ios/tools/get-xcodegen.sh || exit 1
# How few of tomorrow's chances there are: one school in so many of the made-up ones has one (-tour.few).
FIXTURE=ios/SnowlightCore/Sources/SnowlightCore/Files/MapLiveFixture.swift
sed -i '' 's/^            guard let place = held.place(of: index) else {$/            guard index % max(1, UserDefaults.standard.integer(forKey: "tour.few")) == 0, let place = held.place(of: index) else {/' "$FIXTURE"
[ "$(grep -c 'tour.few' "$FIXTURE")" = 1 ] || { echo "the chances could not be made few"; exit 1; }
# make <name> <device type> <iOS begins with>: a simulator of it on a system that makes one, the iPhone Duo's on 27.1 first.
make() {
  local kind one made
  kind=$(xcrun simctl list devicetypes -j | jq -r --arg d "$2" '[.devicetypes[]|select(.name==$d)|.identifier]|first // empty')
  [ -n "$kind" ] || { echo "no device type $2" >&2; return 1; }
  for one in $(xcrun simctl list runtimes -j | jq -r --arg s "iOS $3" '[.runtimes[]|select(.isAvailable and (.name|startswith($s)))]|sort_by((if .version == "27.1" then 1 else 0 end), (.version|split(".")|map(tonumber)))|reverse|.[].identifier'); do
    made=$(xcrun simctl create "all-$1" "$kind" "$one" 2>/dev/null) && { echo "$2 on $one" >&2; echo "$made"; return 0; }
  done
  return 1
}
cp proof/all/project-proof.yml ios/
(cd ios && "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec project-proof.yml) || exit 1
build() {  # build <udid>
  if ! xcodebuild build-for-testing -project ios/SnowlightAllProof.xcodeproj -scheme AllProof -destination "id=$1" -configuration Debug \
    -derivedDataPath "$RUNNER_TEMP/dd" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
    CODE_SIGNING_ALLOWED=NO -IDEBuildingContinueBuildingAfterErrors=YES > out/logs/build.log 2>&1; then
    grep -E "error:" out/logs/build.log | sort -u | head -90
    tail -20 out/logs/build.log
    exit 1
  fi
  echo "[$SECONDS s] built"
}
# eye <udid> <display>: takes each picture the test asks for, by its name, until its folder has the word to stop.
eye() {
  local one name
  while [ ! -f out/want.stop ]; do
    for one in out/want/*; do
      [ -e "$one" ] || continue
      name=$(basename "$one")
      perl -e 'alarm shift; exec @ARGV' 40 xcrun simctl io "$1" screenshot --type=png "--display=$2" "out/$name.png" > /dev/null 2>> out/logs/eye.txt \
        || perl -e 'alarm shift; exec @ARGV' 40 xcrun simctl io "$1" screenshot --type=png "out/$name.png" > /dev/null 2>> out/logs/eye.txt
      rm -f "$one"
    done
    sleep 0.2
  done
}
# prove <udid> <mark> <look> <tests...>
prove() {
  local id=$1 mark=$2 look=$3 test
  shift 3
  xcrun simctl ui "$id" appearance "$look"
  sleep 3
  for test in "$@"; do
    TEST_RUNNER_OUT="$OUT" TEST_RUNNER_MARK="$mark" TEST_RUNNER_LOOK="$look" perl -e 'alarm shift; exec @ARGV' 1500 xcodebuild test-without-building \
      -project ios/SnowlightAllProof.xcodeproj -scheme AllProof -destination "id=$id" -configuration Debug \
      -derivedDataPath "$RUNNER_TEMP/dd" "-only-testing:AllProof/AllProof/$test" > "out/logs/$mark-$look-$test.log" 2>&1
    echo "[$SECONDS s] $mark $look $test: $?"
    grep -E "PROOF|error:|Test Case" "out/logs/$mark-$look-$test.log" | cut -c1-500
  done
}
# phone <mark> <device type> <iOS> <display>
phone() {
  local id eyes
  id=$(make "$1" "$2" "$3") || { echo "NO $2"; return 0; }
  xcrun simctl boot "$id"
  [ -d "$RUNNER_TEMP/dd/Build/Products" ] || build "$id"
  xcrun simctl bootstatus "$id" -b > /dev/null
  xcrun simctl status_bar "$id" override --time 6:55 --batteryState discharging --batteryLevel 85 --wifiBars 3 --cellularBars 4
  rm -f out/want.stop
  eye "$id" "$4" &
  eyes=$!
  for look in light dark; do
    prove "$id" "$1" "$look" testMySchool testCallIt testSettings testSearch
  done
  touch out/want.stop
  wait $eyes
  xcrun simctl shutdown "$id"
}
if [ "$PART" = duo ]; then
  phone duo "iPhone Duo" 27 1
else
  phone small "iPhone SE (3rd generation)" 26 internal
  phone open "iPhone 17 Pro" 26 internal
fi
find "$HOME/Library/Logs/DiagnosticReports" -name "Snowlight*" -print -exec cp {} out/logs/ \;
rm -rf out/want out/want.stop
ls out | wc -l
