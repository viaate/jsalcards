#!/bin/bash
# The app with the proof of a widget in it (project-widget.yml), built as tools/phone.sh builds it but
# unsigned: Release, for a generic iPhone, with no certificate, no team, no profile and no phone. Nothing
# runs it. The map job runs this after tools/build.sh, whose resolved packages it uses, so CI builds both
# forms of the app on every push: project.yml's everywhere, and this one here.
#
# What it looks for in what was built: the app's own identifier, the extension inside it with an
# identifier that begins with the app's, and the point of iOS the extension is for. That nothing else of
# the app differs is held without a build, by tools/check-ios.mjs (rule widget.proof): project-widget.yml
# may add to the app's own target the extension and its app group alone.
set -euo pipefail
LOG="$RUNNER_TEMP/xcodebuild-widget.log"
PRETTY=cat
if command -v xcbeautify >/dev/null 2>&1; then PRETTY=xcbeautify; fi
# shellcheck source-path=SCRIPTDIR source=pin.sh
. "$(dirname "$0")/pin.sh"

"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project-widget.yml
if ! xcodebuild build \
  -project ios/SnowlightWithWidget.xcodeproj -scheme Snowlight -configuration Release \
  -destination 'generic/platform=iOS' \
  -derivedDataPath "$RUNNER_TEMP/dd-widget" -clonedSourcePackagesDirPath "$RUNNER_TEMP/dd/SourcePackages" \
  CODE_SIGNING_ALLOWED=NO \
  ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO \
  2>&1 | tee "$LOG" | "$PRETTY"; then
  echo "::error::The unsigned build of the app with the widget's proof failed. The last 80 lines of its raw log follow."
  tail -80 "$LOG"
  exit 1
fi
echo "[$SECONDS s] the build with the widget's proof is done"
pin_check "$RUNNER_TEMP/dd/SourcePackages"

APP="$RUNNER_TEMP/dd-widget/Build/Products/Release-iphoneos/Snowlight.app"
APPEX="$APP/PlugIns/SnowlightWidget.appex"
FAILED=0
# holds <what> <file> <key> <value>: the value of a key of a built settings file.
holds() {
  local found
  found=$(plutil -extract "$3" raw -o - "$2" 2>/dev/null || true)
  if [ "$found" = "$4" ]; then
    echo "$1: $found"
  else
    echo "::error::$1 is '$found', not '$4' ($2, $3)."
    FAILED=1
  fi
}
holds "the app's identifier" "$APP/Info.plist" CFBundleIdentifier com.snowlightmap.app
holds "the extension's identifier" "$APPEX/Info.plist" CFBundleIdentifier com.snowlightmap.app.widget
holds "the extension's name" "$APPEX/Info.plist" CFBundleDisplayName Snowlight
holds "what the extension is" "$APPEX/Info.plist" NSExtension.NSExtensionPointIdentifier com.apple.widgetkit-extension
for KEY in CFBundleShortVersionString CFBundleVersion MinimumOSVersion; do
  holds "the extension's $KEY, as the app's" "$APPEX/Info.plist" "$KEY" "$(plutil -extract "$KEY" raw -o - "$APP/Info.plist" 2>/dev/null || true)"
done
du -sh "$APP" "$APPEX" || true
if [ "$FAILED" -ne 0 ]; then
  ls -R "$APP/PlugIns" | head -40 || true
  exit 1
fi
echo "The app with the widget's proof was built, unsigned."
