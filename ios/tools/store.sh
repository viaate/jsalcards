#!/bin/bash
# The app for the App Store and TestFlight, built and sent on a Mac GitHub runs (.github/workflows/ios-store.yml; who does
# what first is in ios/README.md, "To the App Store").
#
#   store.sh archive   builds the app for iPhones with its parts for other places in it, the Lock Screen's widgets,
#                      the live card in Messages and what alerts need (project-alerts.yml), unsigned, looks at what came out, and
#                      writes in it what each part is allowed. It needs no account and no secret, so
#                      tools/build.sh runs it on every push too.
#   store.sh upload    signs that archive for the App Store and sends it to Apple.
#   store.sh clean     removes the key's folder. The upload removes it itself, however it ends; the
#                      workflow asks once more.
#
# The build and the signing are two steps so that no key is on the machine while the app and its map
# package are built. Automatic signing would also want a phone on the account before it signs a build
# for one, and a new account has none; a signature for the App Store wants no phone.
#
# An unsigned app does not say what it is allowed, and the export goes by what it says: so the archive is given a
# signature of nobody ("-"), which needs no account and holds the app group and what alerts need. The upload puts the real one in its place.
#
# STORE_CARD says whether the live card in Messages goes with it: "with" or "without". ios-store.yml gives it in one
# line, and that line is the switch. Without the card the project is made from copies of the two files that lack
# the line "- project-card.yml" of project-widget.yml; the widgets, the alerts, the version, the build number and all else are as before, and this script
# looks for no card. Not given, it goes by what project-widget.yml has.
#
# The upload reads four values from its environment, which the workflow fills from GitHub's secrets:
# APP_STORE_KEY_ID, APP_STORE_ISSUER_ID, APP_STORE_KEY_P8 and APPLE_TEAM_ID. The log of a run is public,
# so nothing here prints one, and what Xcode says is kept in a file on the machine: the log gets one
# plain sentence of ours for a refusal we know, and of Xcode's errors only words from a fixed list, with
# their codes. An account's team can bear its owner's own name, so no other word of Xcode's is shown.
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
SPEC=ios/project-alerts.yml
# What that file adds its own part to, and what says whether the live card is there.
BASE=ios/project-widget.yml
# The copies without the card, beside them since their paths begin there. They are made for the build and removed.
CARDLESS=ios/project-store.yml
CARDLESS_BASE=ios/project-store-widget.yml
GROUP="group.$APP_ID"

stop() {
  echo "::error::$1"
  exit 1
}

# held <key> [part]: the value the Info.plist of the built app, or of a part in it, gives, or nothing.
held() {
  plutil -extract "$1" raw -o - "${2:-$APP}/Info.plist" 2>/dev/null || true
}

# must <what it is> <what the app has> <what it must have>
must() {
  if [ "$2" != "$3" ]; then stop "The built app has $1 '$2', not '$3'."; fi
  echo "  $1: $2"
}

# parts: the extensions the store's build has, a name and the end of its identifier a line.
parts() {
  echo "SnowlightWidget widget"
  if grep -qxE '  - project-card\.yml' "$BASE"; then echo "SnowlightCard card"; fi
  echo "SnowlightAlerts alerts"
}

# private_as <part> <file>: that a part holds its privacy file as it is written.
private_as() {
  if [ ! -f "$1/PrivacyInfo.xcprivacy" ] || ! cmp -s \
    <(plutil -convert xml1 -o - "$1/PrivacyInfo.xcprivacy" | LC_ALL=C sort) \
    <(plutil -convert xml1 -o - "$2" | LC_ALL=C sort); then
    stop "The app does not hold $2 as it is written, at the top of ${1##*/}."
  fi
}

# A grep -q ends at its first find, and what still writes to it then fails, which pipefail takes for "not found":
# so what is looked through here is handed over whole (<<<), never by a pipe.
# allow <what it is> <rights file or nothing>: a signature of nobody, with what it is allowed written in it.
allow() {
  if [ -n "${2:-}" ]; then
    codesign --force --sign - --entitlements "$2" --generate-entitlement-der "$1"
    if ! grep -qF "<string>$GROUP</string>" <<< "$(codesign --display --entitlements - --xml "$1" 2>/dev/null)"; then
      stop "${1##*/} does not say that it is allowed the app group $GROUP: the export would leave it out."
    fi
    echo "  ${1##*/} asks for the app group $GROUP"
  else
    codesign --force --sign - "$1"
  fi
}

# choose_card: whether the build has the live card, by STORE_CARD.
choose_card() {
  case "${STORE_CARD:-}" in
    '') ;;
    with)
      if ! grep -q '^SnowlightCard ' <<< "$(parts)"; then stop "STORE_CARD is 'with', and $BASE does not name the live card (- project-card.yml)."; fi
      ;;
    without)
      trap 'rm -f "$CARDLESS" "$CARDLESS_BASE"' EXIT
      grep -vxE '  - project-card\.yml' "$BASE" > "$CARDLESS_BASE"
      sed "s/^  - ${BASE##*/}\$/  - ${CARDLESS_BASE##*/}/" "$SPEC" > "$CARDLESS"
      if ! grep -qx "  - ${CARDLESS_BASE##*/}" "$CARDLESS"; then stop "$SPEC does not begin with ${BASE##*/}."; fi
      SPEC=$CARDLESS
      BASE=$CARDLESS_BASE
      ;;
    *) stop "STORE_CARD is '$STORE_CARD', not 'with' or 'without'." ;;
  esac
  if grep -q '^SnowlightCard ' <<< "$(parts)"; then echo "This build has the live card in Messages."; else echo "This build has no live card in Messages."; fi
}

archive() {
  local version="" number=${STORE_BUILD_NUMBER:-1} log="$RUNNER_TEMP/xcodebuild-archive.log" pretty=cat
  local sdk="" icon="" part="" end="" key="" rights="$RUNNER_TEMP/rights.plist" app_rights="$RUNNER_TEMP/app-rights.plist" one=""
  version=$(sed -n 's/^    MARKETING_VERSION: "\([0-9][0-9.]*\)"$/\1/p' ios/project.yml)
  case "$version" in
    ''|*[!0-9.]*) stop "The app's version could not be read from ios/project.yml (MARKETING_VERSION)." ;;
  esac
  case "$number" in
    ''|*[!0-9.]*|.*|*.|*..*) stop "The build number '$number' is not whole numbers with dots between them." ;;
  esac
  choose_card
  # What is allowed is written in below, from these two files: the parts get the group and nothing else, and the app what
  # alerts need too, with everybody's service of Apple's to send them.
  sed -e "s/\$(SNOWLIGHT_APP_ID)/$APP_ID/" -e 's/$(SNOWLIGHT_PUSH)/production/' ios/App/Push.entitlements > "$app_rights"
  if grep -qF '$(' "$app_rights"; then stop "ios/App/Push.entitlements holds a setting that is not filled in."; fi
  sed "s/\$(SNOWLIGHT_APP_ID)/$APP_ID/" ios/Widget/AppGroup.entitlements > "$rights"
  if [ "$(grep -c '<string>' "$rights")" -ne 1 ] || ! grep -qF "<string>$GROUP</string>" "$rights"; then
    stop "ios/Widget/AppGroup.entitlements asks for something else than the one app group $GROUP."
  fi
  "$RUNNER_TEMP/xcodegen/bin/xcodegen" generate --spec "$SPEC"
  if command -v xcbeautify >/dev/null 2>&1; then pretty=xcbeautify; fi
  rm -rf "$ARCHIVE"
  if ! xcodebuild archive \
    -project ios/SnowlightWithAlerts.xcodeproj -scheme Snowlight -configuration Release \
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
  private_as "$APP" ios/App/PrivacyInfo.xcprivacy
  echo "  the privacy file is in it"
  if [ ! -f "$APP/MapLibre-LICENSE.txt" ]; then stop "The app does not hold the map engine's license (ios/App/MapLibre-LICENSE.txt)."; fi
  echo "  the map engine's license is in it"
  if [ -n "$(find "$APP" -name '*.mobileprovision' -print)" ]; then stop "The unsigned app holds a profile."; fi
  no_tour "$APP"
  must "the number of its parts" "$(find "$APP/PlugIns" -mindepth 1 -maxdepth 1 -name '*.appex' 2>/dev/null | wc -l | tr -d ' ')" "$(parts | wc -l | tr -d ' ')"
  while read -r part end; do
    one="$APP/PlugIns/$part.appex"
    must "the identifier of $part" "$(held CFBundleIdentifier "$one")" "$APP_ID.$end"
    for key in CFBundleShortVersionString CFBundleVersion MinimumOSVersion; do
      must "$key in $part, as in the app," "$(held "$key" "$one")" "$(held "$key")"
    done
    case "$end" in widget) private_as "$one" ios/Widget/PrivacyInfo.xcprivacy ;; card) private_as "$one" ios/Card/PrivacyInfo.xcprivacy ;; alerts) private_as "$one" ios/Alerts/PrivacyInfo.xcprivacy ;; esac
    echo "  the privacy file of $part is in it"
  done < <(parts)
  must "the name of the shared folder" "$(held SnowlightGroup)" "$GROUP"
  for part in SnowlightWidget SnowlightAlerts; do
    must "the name of the shared folder in $part" "$(held SnowlightGroup "$APP/PlugIns/$part.appex")" "$GROUP"
  done
  must "whether it may show the storm card" "$(held NSSupportsLiveActivities)" true
  # From the inside out: a signature covers what is in it.
  for one in "$APP"/Frameworks/*; do
    if [ -e "$one" ]; then allow "$one"; fi
  done
  while read -r part end; do
    case "$end" in widget|alerts) allow "$APP/PlugIns/$part.appex" "$rights" ;; *) allow "$APP/PlugIns/$part.appex" ;; esac
  done < <(parts)
  allow "$APP" "$app_rights"
  if ! grep -qE '<key>aps-environment</key>[[:space:]]*<string>production</string>' <<< "$(codesign --display --entitlements - --xml "$APP" 2>/dev/null | tr -d '\n')"; then
    stop "The app does not say that it may get alerts: the export would leave it out."
  fi
  echo "The app is built for the App Store, with no signature of anybody's: version $version, build $number."
}

# without_space <value>: the value with every space and line end taken out.
without_space() {
  printf '%s' "$1" | tr -d ' \t\r\n'
}

# write_key <file>: the .p8 file from APP_STORE_KEY_P8, however it was pasted: whole, with its line
# ends lost or written as \n, only its middle, or the whole file in base64.
write_key() {
  local body="" inner=""
  body=$(without_space "${APP_STORE_KEY_P8//\\n/}")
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

# What of an unknown refusal may be shown: these words and no other, in small letters as they stand here,
# and with a capital only the second list's. No word of it is a person's name, and none may become one.
SHOWN_WORDS="a an the this that these it its is are was were be been being not no for from of to in on at by with without
and or but if as has have had do does did can cannot could must should need needs needed was your you found find match
matching matches error errors failed failure fails invalid missing expired revoked denied rejected refused unable unknown
unsupported unexpected required requires contain contains include includes includes using use used value values key keys
file files path bundle identifier version build number archive export upload uploaded uploading package app apps
application applications record records store account team provider profile profiles provisioning certificate
certificates distribution signing signed sign signature entitlement entitlements capability capabilities icon icons
image images privacy manifest reason description purpose string symbol symbols framework frameworks library binary
architecture device devices minimum system operating higher lower than previously already exists exist another again later
try request response server service status code access permission permissions role allowed forbidden authentication
authorization credentials token network connection timed out agreement membership program developer validation processing
operation completed complete information available format size large small empty present default asset catalog launch
screen orientation nested code object resource resources platform released closed submission submissions"
SHOWN_CAPITALS="App Apple Asset Authentication Bundle Cannot Code Connect Could Error Failed Forbidden HTTP Info Invalid
ITMS Missing No Provisioning SDK Store The This TestFlight Unable Unknown Unsupported Upload Validation Xcode You Your"

# errors <Xcode's log>: its lines of errors; all of it only where it has none.
errors() {
  LC_ALL=C grep -iE 'error:|error domain=|ITMS-[0-9]' "$1" || cat "$1"
}

# known_words: stdin to stdout with nothing kept but the words of the two lists, an ITMS code, and the
# number of an error or of an HTTP answer. A person's name, a team, an address or an id is not cleaned
# out by its shape: it is not on a list, so it never comes through, however Apple writes it.
known_words() {
  SHOW_1=$SHOWN_WORDS SHOW_2=$SHOWN_CAPITALS LC_ALL=C awk '
    BEGIN {
      count = split(ENVIRON["SHOW_1"] " " ENVIRON["SHOW_2"], list, /[ \n]+/)
      for (k = 1; k <= count; k++) shown[list[k]] = 1
    }
    {
      rest = $0; out = ""; before = ""; two = ""; gap = 0; kept = 0
      while (match(rest, /[A-Za-z0-9]+/)) {
        between = substr(rest, 1, RSTART - 1)
        word = substr(rest, RSTART, RLENGTH)
        rest = substr(rest, RSTART + RLENGTH)
        show = ""
        if (word in shown) show = word
        else if (word ~ /^[0-9]+$/ && length(word) <= 5) {
          if (before == "ITMS" && between == "-") { sub(/ITMS$/, "", out); show = "ITMS-" word }
          else if (before == "Code" && between == "=") show = word
          else if (two == "status" && before == "code" && between ~ /^:? *$/ && length(word) == 3) show = word
        }
        if (show != "") { out = out (out == "" || out ~ / $/ ? "" : " ") show; kept++; gap = 0 }
        else if (!gap) { out = out (out == "" ? "" : " ") "..."; gap = 1 }
        two = before; before = word
      }
      if (kept) print out
    }'
}

# why <Xcode's log>: what to do, in one sentence, for the refusals we know; nothing for another. It reads
# the lines of errors alone: the rest of the log names certificates and agreements where nothing is wrong.
why() {
  local lines=""
  lines=$(errors "$1")
  said() { grep -qiE -e "$1" <<< "$lines"; }
  if said 'agreement.*(is missing|has expired|been updated|be (accepted|signed))|(accept|agree to|sign) the.*agreement|REQUIRED_AGREEMENTS|PLA Update'; then
    echo "Apple wants an agreement signed first. The Account Holder signs in at appstoreconnect.apple.com, opens Business, and at developer.apple.com/account, and agrees to what is asked there."
  elif said 'cloud signing permission|access to cloud.managed|cloud.managed.*(permission|denied|not allowed)'; then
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
    echo "An identifier of the app is not in this account. The Account Holder registers $APP_ID, $APP_ID.widget, $APP_ID.card and $APP_ID.alerts at developer.apple.com/account (Identifiers), then push again; if Apple says one is taken, another account has it."
  elif said 'aps-environment|push notifications|time.sensitive|declared.age'; then
    echo "A capability that alerts need is not ticked for the app. The Account Holder opens $APP_ID at developer.apple.com/account (Identifiers), turns on Push Notifications, Time Sensitive Notifications and Declared Age Range, then push again."
  elif said 'app.?group|application-groups'; then
    echo "The app group is not in this account, or not ticked for each identifier. The Account Holder registers $GROUP (Identifiers, App Groups) and turns App Groups on, with that group, for $APP_ID, $APP_ID.widget and $APP_ID.alerts, then push again."
  elif said 'maximum number of.*certificates|certificate limit'; then
    echo "The account has as many distribution certificates as Apple allows. Remove one that is not used at developer.apple.com/account (Certificates), then push again."
  elif said 'network connection was lost|timed out|could not connect|internet connection|status code:? 5[0-9][0-9]|service unavailable|try again later'; then
    echo "Apple's side did not answer. Run it again in a while."
  elif said 'insufficient permission|FORBIDDEN|does not have (the )?(access|permission)|status code:? 403|not have permission'; then
    echo "The key may not do this. It must be a Team Key with the role Admin (App Store Connect, Users and Access, Integrations)."
  elif said "no profiles? for|no signing certificate|requires a provisioning profile|no team|unknown team|couldn.t find.*team"; then
    echo "Xcode could not sign the app. Check that APPLE_TEAM_ID is the account's Team ID (developer.apple.com/account, Membership details) and that the key's role is Admin."
  elif said 'SDK version issue|built with the iOS .* SDK'; then
    echo "Apple wants a newer Xcode. Raise DEVELOPER_DIR in .github/workflows/ios-store.yml (ios/README.md says how)."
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
  if ! grep -q prime256v1 <<< "$(openssl pkey -in "$key" -noout -text_pub 2>/dev/null)"; then
    stop "APP_STORE_KEY_P8 is not a whole key. Open the .p8 file and paste all of its text, from the line with BEGIN to the line with END."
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
  echo "What Xcode's errors said. Only common words and the codes of errors are shown; '...' stands for the rest:"
  errors "$log" | known_words | awk '!seen[$0]++ && ++shown <= 25 { print substr($0, 1, 600) }'
  exit 1
}

case "${1:-}" in
  archive) archive ;;
  upload) upload ;;
  clean) clean ;;
  *) stop "store.sh needs one word: archive, upload or clean." ;;
esac
