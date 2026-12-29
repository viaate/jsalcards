#!/bin/bash
# The two forms of the app that no job of its own builds by themselves: the app with the widgets and the live card (project-widget.yml), and
# with the widgets alone (that file without its line for project-card.yml). Release, for an iPhone, unsigned. Nothing runs them.
set -uo pipefail
mkdir -p out
bash ios/tools/get-xcodegen.sh || exit 1
xcodebuild -version | tr '\n' ' '; echo
ENDED=0
form() {
  local name=$1 app
  "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec "ios/$2" > /dev/null || { echo "FORM $name: NO project"; ENDED=1; return; }
  if ! xcodebuild build -project "ios/$3.xcodeproj" -scheme Snowlight -configuration Release -destination 'generic/platform=iOS' \
    -derivedDataPath "$RUNNER_TEMP/dd-$name" -clonedSourcePackagesDirPath "$RUNNER_TEMP/packages" CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES ARCHS=arm64 \
    COMPILER_INDEX_STORE_ENABLE=NO > "out/$name.log" 2>&1; then
    echo "FORM $name: NOT BUILT"; grep -E "error:" "out/$name.log" | sort -u | head -40; tail -20 "out/$name.log"; ENDED=1; return
  fi
  app="$RUNNER_TEMP/dd-$name/Build/Products/Release-iphoneos/Snowlight.app"
  echo "[$SECONDS s] FORM $name: built, $(du -sh "$app" | cut -f1), with $(ls "$app/PlugIns" 2>/dev/null | tr '\n' ' ')"
  grep -E "warning: " "out/$name.log" | grep -E "/ios/(Widget|Card|Alerts|App|SnowlightKit|SnowlightCore)/" | sed 's#.*/ios/##' | sort -u | head -20
}
form widget-and-card project-widget.yml SnowlightWithWidget
grep -vxE '  - project-card\.yml' ios/project-widget.yml | sed 's/^name: SnowlightWithWidget$/name: SnowlightWidgetAlone/' > ios/project-widget-alone.yml
form widget-alone project-widget-alone.yml SnowlightWidgetAlone
exit $ENDED
