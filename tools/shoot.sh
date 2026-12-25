#!/bin/bash
# Builds the mock-up app and takes the pictures in tools/shots.txt whose line fits $ONLY from a real iPhone simulator.
set -euo pipefail
OUT="$PWD/out"; mkdir -p "$OUT"; date +%s > "$RUNNER_TEMP/start"
# The simulator takes minutes to start the first time, so it starts while the app is built.
TYPE=$(xcrun simctl list devicetypes -j | jq -r --arg d "$SIM_DEVICE" '[.devicetypes[]|select(.name==$d)|.identifier]|first')
RT=$(xcrun simctl list runtimes -j | jq -r '[.runtimes[]|select(.isAvailable and (.name|startswith("iOS 26.")))]|sort_by(.version|split(".")|map(tonumber))|last|.identifier')
U=$(xcrun simctl create mock "$TYPE" "$RT"); echo "$U" > "$RUNNER_TEMP/udid"; echo "$TYPE $RT $U"
xcrun simctl boot "$U"
build() { xcodebuild build-for-testing -project Mock.xcodeproj -scheme Mock -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$RUNNER_TEMP/dd" ONLY_ACTIVE_ARCH=YES ARCHS=arm64 \
  COMPILER_INDEX_STORE_ENABLE=NO "$@" > "$OUT/build.log" 2>&1; }
# Should this Xcode refuse the shared group without an account, build without it: the plain file does.
build || { grep -E 'error:' "$OUT/build.log" | sort -u | head -20; build CODE_SIGN_ENTITLEMENTS=; } || { grep -E 'error:|\*\*' "$OUT/build.log" | sort -u | head -40; exit 1; }
echo "[$SECONDS s] built"
xcrun simctl bootstatus "$U" -b > /dev/null
xcrun simctl install "$U" "$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Mock.app"
echo "[$SECONDS s] installed"
B=com.snowlightmap.mock
while read -r NAME TIME REST; do
  case "$NAME" in ''|\#*) continue ;; esac
  xcrun simctl status_bar "$U" override --time "$TIME" --batteryState discharging --batteryLevel 85 --wifiBars 3 --cellularBars 4
  LOOK=light; case "$REST" in *"-look dark"*) LOOK=dark ;; esac
  xcrun simctl ui "$U" appearance $LOOK
  # shellcheck disable=SC2086
  xcrun simctl launch --terminate-running-process "$U" $B -name "$NAME" $REST < /dev/null > /dev/null
  DATA=$(xcrun simctl get_app_container "$U" $B data)
  i=0; while [ ! -f "$DATA/Documents/$NAME.json" ] && [ $i -lt 120 ]; do sleep 0.5; i=$((i+1)); done
  sleep 0.7
  xcrun simctl io "$U" screenshot --type=png "$OUT/$NAME.png" > /dev/null 2>&1
  cp "$DATA/Documents/$NAME.json" "$OUT/" || echo "no facts for $NAME"
done < <(grep -E "${ONLY:-.}" tools/shots.txt)
echo "[$SECONDS s] $(ls "$OUT"/*.png | wc -l) pictures"
