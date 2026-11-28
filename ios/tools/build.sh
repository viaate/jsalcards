#!/bin/bash
# Build the app for the simulator, unsigned: no certificate, no account, no secret.
# The raw log is kept, and its tail is printed when the build fails. There is no -sdk
# next to the destination: with -sdk, package plug-ins added later build for the wrong
# platform.
#
# Two builds of the same scheme: Debug, which the picture tour runs, then Release, which
# nothing runs. The Release build is there so that what a release holds is compiled on
# every push: the tour (Tour/) is wholly inside #if DEBUG, so a view that named a tour
# symbol outside it would build in Debug and first fail on the day of a signed build. And
# the release app must hold no trace of the tour: its launch keys are looked for in it.
#
# The Debug build resolves the packages, the map engine's binary package among them (M3
# 2.1), once for the job into the derived data that every build here shares; the pin check
# below then holds the resolved commit and the checksum.
#
# BUILD_SET=debug (the map job, M3): the Debug build alone, which the map's pictures run; no
# Release build, no Release check and no iPhone build, which the app job makes on the same
# push. Unset: every build, as above.
set -euo pipefail
BUILD_SET=${BUILD_SET:-}
case "$BUILD_SET" in
  ''|debug) ;;
  *) echo "::error::BUILD_SET must be unset or debug, not '$BUILD_SET'."; exit 1 ;;
esac
# The map engine's pin (M3 2.1): Xcode checks the downloaded framework against the checksum
# in the package's own Package.swift at the resolved tag, and no Package.resolved is
# committed, so a tag moved upstream would move the manifest and its checksum together. So
# after the resolve, the resolved checkout of maplibre-gl-native-distribution must be the
# commit tag 7.1.0 names (never the tag object), and its Package.swift must name the pinned
# checksum: then the commit and the checksum pin the bytes together. The commit is read from
# the checkout's git data, or, on an image whose checkout holds none, from the revision
# SwiftPM records for the package in workspace-state.json; the log says which.
PIN_COMMIT=51a47dd173ffa4218826e1631b560bb1143f528a
PIN_CHECKSUM=a1b648c78f3a226fbf3c615da67a1abcafa793f7f66cf9835c51808499647e6b
pin_check() {  # pin_check <the SourcePackages folder of the resolve>
  local packages=$1 checkout="$1/checkouts/maplibre-gl-native-distribution" commit="" source=""
  if [ ! -f "$checkout/Package.swift" ]; then
    echo "::error::The map package was not resolved: there is no $checkout/Package.swift."
    ls -la "$packages" "$packages/checkouts" 2>&1 | head -20 || true
    return 1
  fi
  if [ -e "$checkout/.git" ]; then
    commit=$(git -C "$checkout" rev-parse HEAD 2>/dev/null || true)
    source="the checkout's git data (git rev-parse HEAD)"
  fi
  if [ -z "$commit" ]; then
    commit=$(jq -r '[.object.dependencies[]? | select(.packageRef.identity == "maplibre-gl-native-distribution") | .state.checkoutState.revision // empty] | first // empty' "$packages/workspace-state.json" 2>/dev/null || true)
    source="the revision in $packages/workspace-state.json"
  fi
  echo "The map package's resolved commit, read from $source: ${commit:-none}"
  if [ "$commit" != "$PIN_COMMIT" ]; then
    echo "::error::The map package resolved to the commit '${commit:-none}', not $PIN_COMMIT (tag 7.1.0)."
    return 1
  fi
  if ! grep -qF "$PIN_CHECKSUM" "$checkout/Package.swift"; then
    echo "::error::The map package's Package.swift does not name the pinned checksum $PIN_CHECKSUM."
    grep -n 'checksum' "$checkout/Package.swift" || true
    return 1
  fi
  echo "The map package is pinned: commit $PIN_COMMIT, checksum $PIN_CHECKSUM."
}

LOG="$RUNNER_TEMP/xcodebuild.log"
PRETTY=cat
if command -v xcbeautify >/dev/null 2>&1; then PRETTY=xcbeautify; fi
if ! xcodebuild build \
  -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Debug \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$RUNNER_TEMP/dd" \
  CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO \
  2>&1 | tee "$LOG" | "$PRETTY"; then
  echo "::error::The build failed. The last 80 lines of the raw log follow."
  tail -80 "$LOG"
  exit 1
fi
echo "[$SECONDS s] the Debug build is done (with this job's one resolve of the packages)"
pin_check "$RUNNER_TEMP/dd/SourcePackages"
APP="$RUNNER_TEMP/dd/Build/Products/Debug-iphonesimulator/Snowlight.app"
if [ ! -d "$APP" ]; then
  echo "::error::The build passed but left no app at $APP."
  ls -R "$RUNNER_TEMP/dd/Build/Products" | head -60 || true
  exit 1
fi
# What was built, for whoever reads the log: its size and the settings file Xcode made.
du -sh "$APP" || true
plutil -p "$APP/Info.plist" || true
# On the iOS 27 leg the app must be built with the iOS 27.1 SDK or newer: only an app built
# with it is given the whole of the iPhone Duo's screens.
if [ "${SIM_OS_PREFIX:-}" = "iOS 27." ]; then
  SDK=$(plutil -extract DTPlatformVersion raw "$APP/Info.plist" 2>/dev/null || true)
  MAJOR=${SDK%%.*}
  MINOR=0
  case "$SDK" in *.*) MINOR=${SDK#*.}; MINOR=${MINOR%%.*} ;; esac
  case "$MAJOR:$MINOR" in
    :*|*:|*[!0-9:]*) echo "::error::The app's SDK could not be read (DTPlatformVersion '$SDK')."; exit 1 ;;
  esac
  if [ "$MAJOR" -lt 27 ] || { [ "$MAJOR" -eq 27 ] && [ "$MINOR" -lt 1 ]; }; then
    echo "::error::The app was built with the iOS $SDK SDK; the iPhone Duo needs 27.1 or newer."
    exit 1
  fi
  echo "The app was built with the iOS $SDK SDK ($(plutil -extract DTSDKName raw "$APP/Info.plist" 2>/dev/null || true))."
fi
if [ "$BUILD_SET" = debug ]; then
  echo "BUILD_SET=debug: the Debug build alone; no Release build, no Release check, no iPhone build."
  exit 0
fi

RLOG="$RUNNER_TEMP/xcodebuild-release.log"
if ! xcodebuild build \
  -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Release \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$RUNNER_TEMP/dd" \
  CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO \
  2>&1 | tee "$RLOG" | "$PRETTY"; then
  echo "::error::The Release build failed. The last 80 lines of its raw log follow."
  tail -80 "$RLOG"
  exit 1
fi
echo "[$SECONDS s] the Release build is done"
RAPP="$RUNNER_TEMP/dd/Build/Products/Release-iphonesimulator/Snowlight.app"
if [ ! -d "$RAPP" ]; then
  echo "::error::The Release build passed but left no app at $RAPP."
  ls -R "$RUNNER_TEMP/dd/Build/Products" | head -60 || true
  exit 1
fi
du -sh "$RAPP" || true
if grep -r -a -l -F -e tour.screen -e tour.name -e tour.fixture -e tour.zone "$RAPP"; then
  echo "::error::The Release app holds the picture tour's launch keys (the files above): debug code reached a release build."
  exit 1
fi
# Nor any of the tour's fixtures. The app holds them only in the debug tour, each as the
# base64 text of its source file on one line (Tour/TourFixtures.swift, which
# sync-fixtures.mjs writes from Fixtures/tour/), never as a resource. Each fixture's whole
# text is looked for, and its name. The Debug app is searched too, and only reported, so the
# log shows the search finds a fixture where one is.
FIXTURES=ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/tour
COUNT=0
HELD=0
for FIXTURE in "$FIXTURES"/*.json; do
  [ -f "$FIXTURE" ] || continue
  COUNT=$((COUNT + 1))
  NAME=$(basename "$FIXTURE" .json)
  TEXT=$(base64 < "$FIXTURE" | tr -d '\n')
  if grep -rqaF -e "$TEXT" "$RAPP"; then
    echo "::error::The Release app holds the tour fixture $NAME (its whole base64 text): debug code reached a release build."
    HELD=1
  fi
  if grep -rqaF -e "$NAME" "$RAPP"; then
    echo "::error::The Release app holds the name of the tour fixture $NAME: debug code reached a release build."
    HELD=1
  fi
  if grep -rqaF -e "$TEXT" "$APP"; then
    echo "The Debug app holds the tour fixture $NAME (${#TEXT} base64 characters)."
  else
    echo "The Debug app does not hold the tour fixture $NAME's base64 text."
  fi
done
if [ "$COUNT" -eq 0 ]; then
  echo "::error::No tour fixture was found in $FIXTURES, so the Release app could not be looked at for one."
  exit 1
fi
if [ "$HELD" -ne 0 ]; then
  exit 1
fi
echo "The Release app holds no trace of the picture tour: no launch key and none of its $COUNT fixtures."

# On the macos-26 job: the Release app once more, for a generic iPhone rather than the
# simulator, unsigned (no certificate, no team, no profile): so the code only a real phone
# runs is compiled on every push. Shell/ThisPhone.swift reads the phone's model with
# sysctlbyname on a phone and the simulator's environment on the simulator; without this
# build the phone's branch would never be compiled. Nothing runs it.
if [ "${SIM_OS_PREFIX:-}" = "iOS 26." ]; then
  PLOG="$RUNNER_TEMP/xcodebuild-iphoneos.log"
  if ! xcodebuild build \
    -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Release \
    -destination 'generic/platform=iOS' \
    -derivedDataPath "$RUNNER_TEMP/dd" \
    CODE_SIGNING_ALLOWED=NO \
    ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO \
    2>&1 | tee "$PLOG" | "$PRETTY"; then
    echo "::error::The unsigned Release build for a generic iPhone failed. The last 80 lines of its raw log follow."
    tail -80 "$PLOG"
    exit 1
  fi
  echo "[$SECONDS s] the iPhone build is done"
  PAPP="$RUNNER_TEMP/dd/Build/Products/Release-iphoneos/Snowlight.app"
  if [ ! -d "$PAPP" ]; then
    echo "::error::The iPhone build passed but left no app at $PAPP."
    ls -R "$RUNNER_TEMP/dd/Build/Products" | head -60 || true
    exit 1
  fi
  du -sh "$PAPP" || true
  echo "The Release app for a generic iPhone was built, unsigned ($(plutil -extract DTPlatformName raw "$PAPP/Info.plist" 2>/dev/null || true) $(plutil -extract DTPlatformVersion raw "$PAPP/Info.plist" 2>/dev/null || true))."
fi
