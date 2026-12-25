#!/bin/bash
# The app for the App Store and TestFlight, built and sent on a Mac GitHub runs (.github/workflows/ios-store.yml; what the
# owner does first is in ios/README.md, "To the App Store").
#
#   store.sh archive   builds the app for iPhones, unsigned, and looks at what came out. It needs no
#                      account and no secret, so tools/build.sh runs it on every push too.
#   store.sh upload    signs that archive for the App Store and sends it to Apple.
#   store.sh clean     removes the key's folder. The upload removes it itself, however it ends; the
#                      workflow asks once more.
#
# The build and the signing are two steps so that no key is on the machine while the app and its map
# package are built. Automatic signing would also want a phone on the account before it signs a build
# for one, and a new account has none; a signature for the App Store wants no phone.
#
# The upload reads four values from its environment, which the workflow fills from GitHub's secrets:
# APP_STORE_KEY_ID, APP_STORE_ISSUER_ID, APP_STORE_KEY_P8 and APPLE_TEAM_ID. The log of a run is public,
# so nothing here prints one, and what Xcode says is kept in a file on the machine: the log gets one
# plain sentence of ours, or Xcode's lines of errors with every name and number of the account hidden.
# There is no certificate and no keychain to clear away: Apple holds the certificate and signs with it.
set -euo pipefail

HERE=$(dirname "$0")
# shellcheck source-path=SCRIPTDIR source=pin.sh
. "$HERE/pin.sh"
# shellcheck source-path=SCRIPTDIR source=release-check.sh
. "$HERE/release-check.sh"

APP_ID=com.snowlightmap.app
DD="$RUNNER_TEMP/dd"
ARCHIVE="$RUNNER_TEMP/Snowlight.xcarchive"
APP="$ARCHIVE/Products/Applications/Snowlight.app"
KEY_FOLDER="$RUNNER_TEMP/store-key"

stop() {
  echo "::error::$1"
  exit 1
}

# held <key>: the value the built app's Info.plist gives, or nothing.
held() {
  plutil -extract "$1" raw -o - "$APP/Info.plist" 2>/dev/null || true
}

# must <what it is> <what the app has> <what it must have>
must() {
  if [ "$2" != "$3" ]; then stop "The built app has $1 '$2', not '$3'."; fi
  echo "  $1: $2"
}

archive() {
  local version="" number=${STORE_BUILD_NUMBER:-1} log="$RUNNER_TEMP/xcodebuild-archive.log" pretty=cat
  local sdk="" icon=""
  version=$(sed -n 's/^    MARKETING_VERSION: "\([0-9][0-9.]*\)"$/\1/p' ios/project.yml)
  case "$version" in
    ''|*[!0-9.]*) stop "The app's version could not be read from ios/project.yml (MARKETING_VERSION)." ;;
  esac
  case "$number" in
    ''|*[!0-9.]*|.*|*.|*..*) stop "The build number '$number' is not whole numbers with dots between them." ;;
  esac
  # An unsigned archive says nothing of what an app is allowed (its entitlements), so the export would
  # sign without them: an app group would be missing with no word said.
  if grep -qE '^[^#]*(CODE_SIGN_ENTITLEMENTS|entitlements:)' ios/project.yml; then
    stop "ios/project.yml gives the app entitlements, which this way of signing would leave out (ios/README.md, \"To the App Store\")."
  fi
  if command -v xcbeautify >/dev/null 2>&1; then pretty=xcbeautify; fi
  rm -rf "$ARCHIVE"
  if ! xcodebuild archive \
    -project ios/Snowlight.xcodeproj -scheme Snowlight -configuration Release \
    -destination 'generic/platform=iOS' \
    -derivedDataPath "$DD" -archivePath "$ARCHIVE" \
    CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO CURRENT_PROJECT_VERSION="$number" \
    2>&1 | tee "$log" | "$pretty"; then
    echo "::error::The build for the App Store failed. The last 80 lines of its raw log follow."
    tail -80 "$log"
    exit 1
  fi
  echo "[$SECONDS s] the build for the App Store is done"
  pin_check "$DD/SourcePackages"
  if [ ! -d "$APP" ]; then
    echo "::error::The build passed but left no app at $APP."
    ls -R "$ARCHIVE" 2>/dev/null | head -60 || true
    exit 1
  fi
  du -sh "$APP" || true
  echo "What the App Store looks at first:"
  must "the identifier in the archive's own list" "$(plutil -extract ApplicationProperties.CFBundleIdentifier raw -o - "$ARCHIVE/Info.plist" 2>/dev/null || true)" "$APP_ID"
  must "the identifier" "$(held CFBundleIdentifier)" "$APP_ID"
  must "the version" "$(held CFBundleShortVersionString)" "$version"
  must "the build number" "$(held CFBundleVersion)" "$number"
  must "the answer on encryption" "$(held ITSAppUsesNonExemptEncryption)" false
  must "the kinds of device (1 is iPhone)" "$(plutil -extract UIDeviceFamily json -o - "$APP/Info.plist" 2>/dev/null || true)" '[1]'
  icon=$(held CFBundleIcons.CFBundlePrimaryIcon.CFBundleIconName)
  must "the icon" "${icon:-$(held CFBundleIconName)}" AppIcon
  sdk=$(held DTPlatformVersion)
  case "${sdk%%.*}" in
    ''|*[!0-9]*) stop "The app's iOS SDK could not be read (DTPlatformVersion '$sdk')." ;;
  esac
  if [ "${sdk%%.*}" -lt 26 ]; then stop "The app was built with the iOS $sdk SDK; the App Store takes 26 or newer."; fi
  echo "  the iOS SDK: $sdk"
  if [ ! -f "$APP/PrivacyInfo.xcprivacy" ] || ! cmp -s \
    <(plutil -convert xml1 -o - "$APP/PrivacyInfo.xcprivacy" | LC_ALL=C sort) \
    <(plutil -convert xml1 -o - ios/App/PrivacyInfo.xcprivacy | LC_ALL=C sort); then
    stop "The app does not hold ios/App/PrivacyInfo.xcprivacy as it is written, at its top."
  fi
  echo "  the privacy file is in it"
  if [ ! -f "$APP/MapLibre-LICENSE.txt" ]; then stop "The app does not hold the map engine's license (ios/App/MapLibre-LICENSE.txt)."; fi
  echo "  the map engine's license is in it"
  if [ -n "$(find "$APP" -name '*.mobileprovision' -print)" ]; then stop "The unsigned app holds a profile."; fi
  no_tour "$APP"
  echo "The app is built for the App Store, unsigned: version $version, build $number."
}

# without_space <value>: the value with every space and line end taken out.
without_space() {
  printf '%s' "$1" | tr -d ' \t\r\n'
}

# write_key <file>: the .p8 file from APP_STORE_KEY_P8, however it was pasted: whole, with its line
# ends lost or written as \n, only its middle, or the whole file in base64.
write_key() {
  local text=${APP_STORE_KEY_P8//\\n/$'\n'} body="" inner=""
  body=$(without_space "$text")
  case "$body" in
    *BEGINPRIVATEKEY*) ;;
    *)
      inner=$(printf '%s' "$body" | openssl base64 -d -A 2>/dev/null | tr -d ' \t\r\n\000' || true)
      case "$inner" in *BEGINPRIVATEKEY*) body=$inner ;; esac
      ;;
  esac
  body=${body#*-----BEGINPRIVATEKEY-----}
  body=${body%%-----ENDPRIVATEKEY-----*}
  {
    echo '-----BEGIN PRIVATE KEY-----'
    printf '%s' "$body" | fold -w 64
    echo
    echo '-----END PRIVATE KEY-----'
  } > "$1"
}

# hide: stdin to stdout without what names the account: its four values, any person's or team's name in
# the forms Xcode writes one, mail addresses, and every long run of letters and digits an id could be.
hide() {
  STORE_HIDE_1=$KEY_ID STORE_HIDE_2=$ISSUER STORE_HIDE_3=$TEAM awk '
    function swap(text, value,   at, out) {
      if (value == "") return text
      out = ""
      while ((at = index(text, value)) > 0) {
        out = out substr(text, 1, at - 1) "<hidden>"
        text = substr(text, at + length(value))
      }
      return out text
    }
    BEGIN {
      h = "[0-9A-Fa-f]"; h4 = h h h h
      uuid = h4 h4 "-" h4 "-" h4 "-" h4 "-" h4 h4 h4
      c = "[0-9A-Z]"; ten = c c c c c c c c c c
    }
    {
      line = swap($0, ENVIRON["STORE_HIDE_1"])
      line = swap(line, ENVIRON["STORE_HIDE_2"])
      line = swap(line, ENVIRON["STORE_HIDE_3"])
      gsub(/\/Users\/[^\/ :"]+/, "/Users/<hidden>", line)
      gsub(uuid, "<an id>", line)
      gsub(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z][A-Za-z]+/, "<email>", line)
      gsub(/(Apple Development|Apple Distribution|iPhone Developer|iPhone Distribution|Mac Developer): [^")]*/, "<signing identity>", line)
      gsub(/[Tt]eams?:? *(ID)?:? *["“][^"”]*["”]/, "team <hidden>", line)
      gsub(/[Tt]eam (name|named|ID)?:? *[A-Z][^.,;:)]*/, "team <hidden>", line)
      gsub(/[Pp]rovider:? *["“]?[^".,;:”)]*["”]?/, "provider <hidden>", line)
      gsub(/[Aa]ccount:? *["“][^"”]*["”]/, "account <hidden>", line)
      gsub(/["“][A-Z][^ "“”]*( [A-Z][^ "“”]*)+["”]/, "\"<a name>\"", line)
      # An id is ten capital letters and digits; ten letters alone are a word of an error code.
      done = ""
      while (match(line, ten)) {
        run = substr(line, RSTART, RLENGTH)
        done = done substr(line, 1, RSTART - 1) (run ~ /[0-9]/ ? "<an id>" : run)
        line = substr(line, RSTART + RLENGTH)
      }
      print done line
    }'
}

# why <Xcode's log>: what to do, in one sentence, for the refusals we know; nothing for another.
why() {
  local log=$1
  said() { grep -qiE -e "$1" "$log"; }
  if said 'agreement.*(missing|expired|updated|accept|sign)|REQUIRED_AGREEMENTS|PLA Update|Program License Agreement'; then
    echo "Apple wants an agreement signed first. The Account Holder signs in at appstoreconnect.apple.com, opens Business, and at developer.apple.com/account, and agrees to what is asked there."
  elif said 'cloud.managed|cloud signing permission'; then
    echo "The key may not sign for the App Store. It must be a Team Key with the role Admin: make a new one in App Store Connect (Users and Access, Integrations) and put its values in GitHub's secrets."
  elif said 'credentials are missing or invalid|NOT_AUTHORIZED|unable to authenticate|authentication failed|status code:? 401|invalid.*(JWT|token)|failed to use.*key'; then
    echo "Apple did not take the key. APP_STORE_KEY_ID, APP_STORE_ISSUER_ID and APP_STORE_KEY_P8 must be from one Team Key that has not been revoked, and APPLE_TEAM_ID from the same account."
  elif said 'no suitable application records|error downloading app information|determine the Apple ID from Bundle ID|could not find.*app.*record|app record'; then
    echo "App Store Connect has no app for $APP_ID yet. Make it there first (Apps, the plus sign, New App), then push again."
  elif said 'train version.*closed|must contain a higher version than|version.*already been (approved|released)|closed for new build submissions'; then
    echo "This version is finished in the App Store. Raise MARKETING_VERSION in ios/project.yml, then push again."
  elif said 'redundant binary|bundle version.*(already been used|must be higher|higher than)|already been uploaded'; then
    echo "Apple has a build with this number or a larger one. Run it again for a larger number; if .github/workflows/ios-store.yml was renamed, its numbers began again at 1 (ios/README.md, \"To the App Store\")."
  elif said 'app identifier.*(not available|cannot be registered)|failed registering bundle identifier|bundle identifier.*not available'; then
    echo "The identifier $APP_ID is not in this account. The Account Holder registers it at developer.apple.com/account (Identifiers), then push again; if Apple says it is taken, another account has it."
  elif said 'maximum number of.*certificates|certificate limit'; then
    echo "The account has as many distribution certificates as Apple allows. Remove one that is not used at developer.apple.com/account (Certificates), then push again."
  elif said 'insufficient permission|FORBIDDEN|does not have (the )?(access|permission)|status code:? 403|not have permission'; then
    echo "The key may not do this. It must be a Team Key with the role Admin (App Store Connect, Users and Access, Integrations)."
  elif said "no profiles? for|no signing certificate|requires a provisioning profile|no team|unknown team|couldn.t find.*team"; then
    echo "Xcode could not sign the app. Check that APPLE_TEAM_ID is the account's Team ID (developer.apple.com/account, Membership details) and that the key's role is Admin."
  elif said 'SDK version issue|built with the iOS .* SDK'; then
    echo "Apple wants a newer Xcode. Raise DEVELOPER_DIR in .github/workflows/ios-store.yml (ios/README.md says how)."
  elif said 'network connection was lost|timed out|could not connect|internet connection|status code:? 5[0-9][0-9]|service unavailable|try again later'; then
    echo "Apple's side did not answer. Run it again in a while."
  fi
}

clean() {
  rm -rf "$KEY_FOLDER"
}

upload() {
  local missing="" name="" options="$RUNNER_TEMP/ExportOptions.plist" log="$RUNNER_TEMP/xcodebuild-upload.log"
  local key="" sentence="" ended=0
  for name in APP_STORE_KEY_ID APP_STORE_ISSUER_ID APP_STORE_KEY_P8 APPLE_TEAM_ID; do
    if [ -z "${!name:-}" ]; then missing="$missing $name"; fi
  done
  if [ -n "$missing" ]; then stop "These secrets are not set:$missing."; fi
  if [ ! -d "$APP" ]; then stop "There is no archive to send: store.sh archive makes it."; fi
  KEY_ID=$(without_space "$APP_STORE_KEY_ID")
  ISSUER=$(without_space "$APP_STORE_ISSUER_ID")
  TEAM=$(without_space "$APPLE_TEAM_ID")
  if ! printf '%s' "$KEY_ID" | grep -qxE '[0-9A-Z]{10}'; then
    stop "APP_STORE_KEY_ID does not look like a key's id: 10 capital letters and digits (App Store Connect, Users and Access, Integrations)."
  fi
  if ! printf '%s' "$ISSUER" | grep -qxE '[0-9A-Fa-f]{8}(-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}'; then
    stop "APP_STORE_ISSUER_ID does not look like an issuer id: 36 letters, digits and dashes, written above the list of Team Keys. An Individual Key has none and cannot sign."
  fi
  if ! printf '%s' "$TEAM" | grep -qxE '[0-9A-Z]{10}'; then
    stop "APPLE_TEAM_ID does not look like a Team ID: 10 capital letters and digits (developer.apple.com/account, Membership details)."
  fi

  trap clean EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  clean
  key="$KEY_FOLDER/key.p8"
  # For this account of the machine alone. Not for what Xcode writes: the app's own files stay readable.
  ( umask 077; mkdir "$KEY_FOLDER"; write_key "$key" )
  # From here on no program that starts gets the key but by its file.
  unset APP_STORE_KEY_P8 APP_STORE_KEY_ID APP_STORE_ISSUER_ID APPLE_TEAM_ID
  if ! openssl pkey -in "$key" -noout -text_pub 2>/dev/null | grep -q prime256v1; then
    stop "APP_STORE_KEY_P8 is not a whole key. Open the .p8 file in a text editor and paste all of it, from the line with BEGIN to the line with END."
  fi

  cat > "$options" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>destination</key>
	<string>upload</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>teamID</key>
	<string>$TEAM</string>
	<key>uploadSymbols</key>
	<true/>
	<key>manageAppVersionAndBuildNumber</key>
	<false/>
	<key>testFlightInternalTestingOnly</key>
	<false/>
</dict>
</plist>
PLIST
  echo "Signing the app and sending it to Apple. This can take some minutes, and Xcode's own words are not shown here."
  xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportOptionsPlist "$options" \
    -exportPath "$RUNNER_TEMP/export" -allowProvisioningUpdates \
    -authenticationKeyPath "$key" -authenticationKeyID "$KEY_ID" -authenticationKeyIssuerID "$ISSUER" \
    > "$log" 2>&1 &
  XCODE=$!
  # Waited for, so that a stop from outside is heard at once and the key's file goes.
  trap 'kill "$XCODE" 2>/dev/null || true; exit 143' TERM
  trap 'kill "$XCODE" 2>/dev/null || true; exit 130' INT
  wait "$XCODE" || ended=$?
  clean
  if [ "$ended" -eq 0 ]; then
    if ! grep -qiE 'EXPORT SUCCEEDED|upload succeeded' "$log"; then
      echo "::warning::Xcode ended well but did not say that Apple has the app. Look in App Store Connect, under TestFlight."
      return 0
    fi
    echo "[$SECONDS s] Apple has the app: version $(held CFBundleShortVersionString), build $(held CFBundleVersion)."
    echo "It takes Apple some minutes to get it ready. Then it is in TestFlight in App Store Connect; Apple writes a mail if something is wrong with it."
    return 0
  fi
  sentence=$(why "$log")
  if [ -n "$sentence" ]; then
    echo "::error::The app was not sent. $sentence"
  else
    echo "::error::The app was not sent, for a reason this script does not know (xcodebuild ended with $ended)."
  fi
  echo "What Xcode said, with the account's names and numbers hidden:"
  { grep -iE 'error|failed|invalid|denied' "$log" || tail -n 20 "$log"; } | awk '!seen[$0]++' | cut -c1-600 | head -n 25 | hide
  exit 1
}

case "${1:-}" in
  archive) archive ;;
  upload) upload ;;
  clean) clean ;;
  *) stop "store.sh needs one word: archive, upload or clean." ;;
esac
