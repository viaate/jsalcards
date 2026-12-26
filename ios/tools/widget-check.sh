#!/bin/bash
# The app with its three parts in it, the live card in Messages, the widgets and the one for alerts (project-alerts.yml, which is
# project-widget.yml and the last of them), built as the App Store's is but unsigned: Release, for a generic iPhone, with no
# certificate, no team, no profile and no phone. Nothing runs it. The map job runs this after tools/build.sh, whose resolved
# packages it uses, so CI builds both forms of the app on every push: project.yml's everywhere, and this one here. The form
# between them, project-widget.yml's, which tools/phone.sh puts on a phone, is all of it in this one; its project is made here.
#
# What it looks for in what was built: the app's own identifier, each extension inside it with an
# identifier that begins with the app's, and the point of iOS it is for; that the live card was built with
# its icon for Messages, and the app with the address a tap on a card opens; that neither asks for a permission; that all three have
# their privacy file, and the app and the widgets the name of the folder they share; that the widgets hold nothing of
# the map's engine, and that iOS can read what the Home Screen's editor asks for. That nothing else of
# the app differs is held without a build, by tools/check-ios.mjs (rules widget.lock, card.extension and alerts.part):
# project-widget.yml may add to the app's own target the two extensions, the widgets' app group and that address alone, and
# project-alerts.yml the third, its rights and the storm card.
set -euo pipefail
LOG="$RUNNER_TEMP/xcodebuild-widget.log"
PRETTY=cat
if command -v xcbeautify >/dev/null 2>&1; then PRETTY=xcbeautify; fi
# shellcheck source-path=SCRIPTDIR source=pin.sh
. "$(dirname "$0")/pin.sh"

"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project-widget.yml
"$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec ios/project-alerts.yml
if ! xcodebuild build \
  -project ios/SnowlightWithAlerts.xcodeproj -scheme Snowlight -configuration Release \
  -destination 'generic/platform=iOS' \
  -derivedDataPath "$RUNNER_TEMP/dd-widget" -clonedSourcePackagesDirPath "$RUNNER_TEMP/dd/SourcePackages" \
  CODE_SIGNING_ALLOWED=NO \
  ONLY_ACTIVE_ARCH=YES ARCHS=arm64 COMPILER_INDEX_STORE_ENABLE=NO \
  2>&1 | tee "$LOG" | "$PRETTY"; then
  echo "::error::The unsigned build of the app with its extensions failed. The last 80 lines of its raw log follow."
  tail -80 "$LOG"
  exit 1
fi
echo "[$SECONDS s] the build with the extensions is done"
pin_check "$RUNNER_TEMP/dd/SourcePackages"

APP="$RUNNER_TEMP/dd-widget/Build/Products/Release-iphoneos/Snowlight.app"
WIDGET="$APP/PlugIns/SnowlightWidget.appex"
CARD="$APP/PlugIns/SnowlightCard.appex"
# The live card can be left out by one line of the project's file: then it must not be there.
ALERTS="$APP/PlugIns/SnowlightAlerts.appex"
PARTS=("$WIDGET" "$ALERTS")
HAS_CARD=no
if grep -qxE '  - project-card\.yml' ios/project-widget.yml; then
  PARTS+=("$CARD")
  HAS_CARD=yes
fi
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
holds "the app's own address" "$APP/Info.plist" CFBundleURLTypes.0.CFBundleURLSchemes.0 snowlight
holds "the widget's identifier" "$WIDGET/Info.plist" CFBundleIdentifier com.snowlightmap.app.widget
holds "the alerts' part's identifier" "$ALERTS/Info.plist" CFBundleIdentifier com.snowlightmap.app.alerts
holds "what the alerts' part is" "$ALERTS/Info.plist" NSExtension.NSExtensionPointIdentifier com.apple.usernotifications.service
holds "what the alerts' part starts with" "$ALERTS/Info.plist" NSExtension.NSExtensionPrincipalClass AlertPart
holds "that the app may have a card on the Lock Screen" "$APP/Info.plist" NSSupportsLiveActivities true
holds "what the widget is" "$WIDGET/Info.plist" NSExtension.NSExtensionPointIdentifier com.apple.widgetkit-extension
if [ "$HAS_CARD" = yes ]; then
  holds "the live card's identifier" "$CARD/Info.plist" CFBundleIdentifier com.snowlightmap.app.card
  holds "what the live card is" "$CARD/Info.plist" NSExtension.NSExtensionPointIdentifier com.apple.message-payload-provider
  holds "what the live card starts with" "$CARD/Info.plist" NSExtension.NSExtensionPrincipalClass CardViewController
  holds "the live card's icon for Messages" "$CARD/Info.plist" MSMessagesExtensionStoreIconName "iMessage App Icon"
elif [ -e "$CARD" ]; then
  echo "::error::The live card is in the app, and project-widget.yml does not name it."
  FAILED=1
fi
for APPEX in "${PARTS[@]}"; do
  holds "${APPEX##*/}, its name" "$APPEX/Info.plist" CFBundleDisplayName Snowlight
  for KEY in CFBundleShortVersionString CFBundleVersion MinimumOSVersion; do
    holds "${APPEX##*/}, its $KEY as the app's" "$APPEX/Info.plist" "$KEY" "$(plutil -extract "$KEY" raw -o - "$APP/Info.plist" 2>/dev/null || true)"
  done
done
for APPEX in "${PARTS[@]}"; do
  if plutil -p "$APPEX/Info.plist" | grep UsageDescription; then
    echo "::error::${APPEX##*/} asks for a permission."
    FAILED=1
  fi
done
holds "the shared folder's name in the app" "$APP/Info.plist" SnowlightGroup group.com.snowlightmap.app
holds "the shared folder's name in the widgets" "$WIDGET/Info.plist" SnowlightGroup group.com.snowlightmap.app
holds "the shared folder's name in the alerts' part" "$ALERTS/Info.plist" SnowlightGroup group.com.snowlightmap.app
if find "$APP" -name '*.entitlements' | grep .; then
  echo "::error::A file of rights was copied into the app."
  FAILED=1
fi
for PART in "$APP" "${PARTS[@]}"; do
  if [ ! -f "$PART/PrivacyInfo.xcprivacy" ]; then
    echo "::error::${PART##*/} has no privacy file."
    FAILED=1
  fi
done
# Without this file iOS shows no school and no look to choose in the editor of the Home Screen's three.
for ASKED in NightChoice HillChoice BeamChoice '"School"' '"Look"'; do
  if grep -q "$ASKED" "$WIDGET/Metadata.appintents/extract.actionsdata" 2>/dev/null; then
    echo "the widget's editor, $ASKED: there"
  else
    echo "::error::iOS is not told what the Home Screen widget's editor asks for ($ASKED)."
    FAILED=1
  fi
done
# The map's engine and the kit's drawings are not the widgets' to load: iOS gives them about 30 MB of memory.
if [ -d "$WIDGET/Frameworks" ] || otool -L "$WIDGET/SnowlightWidget" | grep -i maplibre; then
  echo "::error::The widgets hold the map's engine."
  FAILED=1
fi
du -sh "$APP" "${PARTS[@]}" || true
if [ "$FAILED" -ne 0 ]; then
  ls -R "$APP/PlugIns" | head -40 || true
  exit 1
fi
bash "$(dirname "$0")/picture-check.sh"
echo "The app was built, unsigned, with ${#PARTS[@]} of its three extensions."
