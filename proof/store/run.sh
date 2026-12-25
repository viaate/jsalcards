#!/bin/bash
# What Xcode says to an export of store.sh's archive, with a made-up team, no key and no account: nothing is sent, and
# it cannot end well. What counts is how far it comes: a missing account is asked for only once the archive itself is
# accepted. The same is asked of the archive before its parts are signed by nobody.
set -uo pipefail
mkdir -p out
bash ios/tools/get-xcodegen.sh || exit 1
bash ios/tools/store.sh archive > out/archive.txt 2>&1; ENDED=$?
tail -45 out/archive.txt
[ "$ENDED" = 0 ] || exit 1
ARCHIVE="$RUNNER_TEMP/Snowlight.xcarchive"
TEAM=$(printf 'A%s' 1 2 3 4 5)
cat > "$RUNNER_TEMP/options.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>method</key><string>app-store-connect</string><key>destination</key><string>export</string>
<key>signingStyle</key><string>automatic</string><key>teamID</key><string>$TEAM</string></dict></plist>
PLIST
asks() {
  xcodebuild -exportArchive -archivePath "$2" -exportOptionsPlist "$RUNNER_TEMP/options.plist" -exportPath "$RUNNER_TEMP/export-$1" > "out/export-$1.txt" 2>&1
  echo "== $1: ended with $?"
  grep -iE "error|reason" "out/export-$1.txt" | head -12
}
plutil -p "$ARCHIVE/Info.plist"
for PART in "$ARCHIVE"/Products/Applications/Snowlight.app "$ARCHIVE"/Products/Applications/Snowlight.app/PlugIns/*; do
  echo "== ${PART##*/}"; codesign -d --entitlements - "$PART" 2>&1 | grep -v Executable
done
codesign --verify --deep --strict --verbose=2 "$ARCHIVE/Products/Applications/Snowlight.app" 2>&1 | tail -3
asks signed-by-nobody "$ARCHIVE"
cp -R "$ARCHIVE" "$RUNNER_TEMP/bare.xcarchive"
find "$RUNNER_TEMP/bare.xcarchive/Products" \( -name "*.appex" -o -name "*.app" -o -name "*.framework" -o -name "*.dylib" \) -print0 | while IFS= read -r -d '' ONE; do codesign --remove-signature "$ONE"; done
asks unsigned "$RUNNER_TEMP/bare.xcarchive"
exit 0
