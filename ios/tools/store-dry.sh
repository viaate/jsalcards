#!/bin/bash
# A dry run of tools/store.sh with stand-ins for Xcode, on any machine: no Mac, no account and nothing
# sent. .github/workflows/ios-core.yml runs it on every push. It holds that a build with a fault stops
# before it is signed; that the key's file is there while Xcode signs, readable by nobody else, and gone
# after, however the upload ends; that no value of a secret and no name reaches the log; and that each
# refusal of Apple's we know ends in one plain sentence. What Apple really answers, only a real upload
# shows. The key in it is made here, for the test, and thrown away; every other value is made up.
set -euo pipefail
cd "$(dirname "$0")/../.."
STORE=ios/tools/store.sh
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
export RUNNER_TEMP="$WORK/temp"
mkdir -p "$RUNNER_TEMP/xcodegen/bin" "$WORK/bin"
. ios/tools/pin.sh

# The stand-in for xcodebuild. An archive makes the app STAND_BREAK asks for; an export notes what it
# was given and answers with STAND_ANSWER.
cat > "$WORK/bin/xcodebuild" <<'X'
#!/bin/bash
set -euo pipefail
value() { local want=$1; shift; while [ $# -gt 0 ]; do if [ "$1" = "$want" ]; then printf '%s' "$2"; return; fi; shift; done; }
if [ "$1" = archive ]; then
  env | grep -E '^(APP_STORE|APPLE_TEAM)' && { echo "a secret is there while the app is built"; exit 9; }
  app="$(value -archivePath "$@")/Products/Applications/Snowlight.app"
  dd=$(value -derivedDataPath "$@")
  mkdir -p "$app" "$dd/SourcePackages/checkouts/maplibre-gl-native-distribution"
  echo "checksum: \"$PIN_CHECKSUM\"" > "$dd/SourcePackages/checkouts/maplibre-gl-native-distribution/Package.swift"
  number=""; signs=yes
  for word in "$@"; do
    case "$word" in CURRENT_PROJECT_VERSION=*) number=${word#*=} ;; CODE_SIGNING_ALLOWED=NO) signs=no ;; esac
  done
  [ "$signs" = no ] || exit 9
  id=com.snowlightmap.app; family='[1]'; sdk=26.6; asks=false
  case "${STAND_BREAK:-}" in
    build) echo "error: it does not compile"; exit 65 ;;
    id) id=com.snowlightmap.phone.unset ;;
    family) family='[1,2]' ;;
    sdk) sdk=18.5 ;;
    asks) asks=true ;;
    number) number=7 ;;
  esac
  printf 'CFBundleIdentifier\t%s\nCFBundleShortVersionString\t%s\nCFBundleVersion\t%s\nITSAppUsesNonExemptEncryption\t%s\nUIDeviceFamily\t%s\nCFBundleIcons.CFBundlePrimaryIcon.CFBundleIconName\tAppIcon\nDTPlatformVersion\t%s\nMinimumOSVersion\t26.0\nNSSupportsLiveActivities\ttrue\nSnowlightGroup\tgroup.com.snowlightmap.app\n' \
    "$id" "$STAND_VERSION" "$number" "$asks" "$family" "$sdk" > "$app/Info.plist"
  printf 'ApplicationProperties.CFBundleIdentifier\t%s\n' "$id" > "$(value -archivePath "$@")/Info.plist"
  [ "${STAND_BREAK:-}" = privacy ] || cp ios/App/PrivacyInfo.xcprivacy "$app/"
  [ "${STAND_BREAK:-}" = license ] || cp ios/App/MapLibre-LICENSE.txt "$app/"
  [ "${STAND_BREAK:-}" != profile ] || touch "$app/embedded.mobileprovision"
  [ "${STAND_BREAK:-}" != tour ] || echo 'tour.name' > "$app/Snowlight"
  # Its parts, as project-alerts.yml and the files under it have them.
  for part in SnowlightWidget:widget:Widget SnowlightCard:card:Card SnowlightAlerts:alerts:Alerts; do
    name=${part%%:*}; end=${part#*:}; folder=${end#*:}; end=${end%%:*}
    if [ "$end" = card ] && ! grep -qx '  - project-card.yml' "$SPEC_MADE.base"; then continue; fi
    if [ "$end" = widget ] && [ "${STAND_BREAK:-}" = part ]; then continue; fi
    mkdir -p "$app/PlugIns/$name.appex"
    [ "${STAND_BREAK:-}" = partid ] && end=other
    [ "${STAND_BREAK:-}" = partnumber ] && number=7
    printf 'CFBundleIdentifier\t%s\nCFBundleShortVersionString\t%s\nCFBundleVersion\t%s\nMinimumOSVersion\t26.0\nSnowlightGroup\tgroup.com.snowlightmap.app\n' \
      "com.snowlightmap.app.$end" "$STAND_VERSION" "$number" > "$app/PlugIns/$name.appex/Info.plist"
    [ "${STAND_BREAK:-}" = partprivacy ] || cp "ios/$folder/PrivacyInfo.xcprivacy" "$app/PlugIns/$name.appex/"
  done
  exit 0
fi
[ "$1" = -exportArchive ]
key=$(value -authenticationKeyPath "$@")
{ printf '%s\n' "$@"; ls -ld "$(dirname "$key")" "$key" | cut -c1-10; cat "$(value -exportOptionsPlist "$@")"; env | grep -E '^(APP_STORE|APPLE_TEAM)' || echo "no secret in the environment"; } > "$STAND_NOTES"
cp "$key" "$STAND_NOTES.key"
if [ "${STAND_ANSWER:-}" = hang ]; then sleep 30; fi
if [ "${STAND_ANSWER:-}" = silent ]; then exit 0; fi
if [ "${STAND_ANSWER:-ok}" = ok ]; then echo '** EXPORT SUCCEEDED **'; exit 0; fi
cat "$STAND_ANSWER"
exit 70
X
cat > "$WORK/bin/plutil" <<'X'
#!/bin/bash
# The Info.plist of the stand-in is a table: a key, a tab, its value.
if [ "$1" = -extract ]; then
  for file in "$@"; do :; done
  awk -F '\t' -v key="$2" '$1 == key { print $2; found = 1 } END { exit !found }' "$file"
else
  for file in "$@"; do :; done
  cat "$file"
fi
X
# The stand-in for the signature of nobody: what a part is allowed is kept beside it, and read back.
cat > "$WORK/bin/codesign" <<'X'
#!/bin/bash
set -euo pipefail
for part in "$@"; do :; done
note="$SIGNED/$(basename "$part")"
if [ "$1" = --display ]; then cat "$note"; exit 0; fi
[ "$1 $2 $3" = "--force --sign -" ] || exit 9
: > "$note"
echo "${part##*/}" >> "$SIGNED/order"
if [ "$4" = --entitlements ] && [ "${STAND_BREAK:-}" != group ]; then cp "$5" "$note"; fi
if [ "${STAND_BREAK:-}" = push ] && [ "${part##*/}" = Snowlight.app ]; then sed 's/production/development/' "$note" > "$note.other"; mv "$note.other" "$note"; fi
X
cat > "$RUNNER_TEMP/xcodegen/bin/xcodegen" <<'X'
#!/bin/bash
case "$*" in
  "generate --spec ios/project-alerts.yml") base=ios/project-widget.yml ;;
  # The copies without the card are the project whole but for that one line, and the line that names the copy.
  "generate --spec ios/project-store.yml")
    base=ios/project-store-widget.yml
    [ "$(diff ios/project-widget.yml "$base" | grep '^[<>]')" = "$(grep -x '  - project-card.yml' ios/project-widget.yml | sed 's/^/< /')" ] || exit 9
    [ "$(diff ios/project-alerts.yml ios/project-store.yml | grep '^[<>]')" = "$(printf '< %s\n> %s' '  - project-widget.yml' '  - project-store-widget.yml')" ] || exit 9 ;;
  *) exit 9 ;;
esac
grep -qx "  - ${base##*/}" "$3" || exit 9
cp "$base" "$SPEC_MADE.base"
cp "$3" "$SPEC_MADE"
X
chmod +x "$RUNNER_TEMP/xcodegen/bin/xcodegen"
mkdir -p "$WORK/signed"
cat > "$WORK/bin/git" <<'X'
#!/bin/bash
echo "$PIN_COMMIT"
X
chmod +x "$WORK/bin/"*
STAND_VERSION=$(sed -n 's/^    MARKETING_VERSION: "\(.*\)"$/\1/p' ios/project.yml)
export PIN_COMMIT PIN_CHECKSUM STAND_VERSION STAND_NOTES="$WORK/notes" SPEC_MADE="$WORK/spec" SIGNED="$WORK/signed" PATH="$WORK/bin:$PATH"
# The pinned commit is read from the checkout's git data.
mkdir -p "$RUNNER_TEMP/dd/SourcePackages/checkouts/maplibre-gl-native-distribution/.git"

FAULTS=0
RUNS=0
# run <what it shows> <how it ends: 0 or 1> <words the log must have> <store.sh's word>
run() {
  local ended=0
  RUNS=$((RUNS + 1))
  bash "$STORE" "$4" > "$WORK/log" 2>&1 || ended=$?
  if [ "$ended" != "$2" ] || ! grep -qF -e "$3" "$WORK/log"; then
    echo "::error::$1: ended with $ended (wanted $2), and the log should say: $3"
    cat "$WORK/log"
    FAULTS=$((FAULTS + 1))
  else
    echo "ok: $1"
  fi
}
# wrong <what>: a fault found beside a run.
wrong() {
  echo "::error::$1"
  FAULTS=$((FAULTS + 1))
}

export STORE_BUILD_NUMBER=12.1
# Two copies of what the script reads, one with the live card and one without, whichever the repository has now.
for form in with without; do
  mkdir -p "$WORK/$form/ios"
  cp -R ios/project.yml ios/project-widget.yml ios/project-alerts.yml ios/App ios/Widget ios/Card ios/Alerts ios/tools "$WORK/$form/ios/"
  ln -s "$PWD/ios/SnowlightKit" "$PWD/ios/SnowlightCore" "$WORK/$form/ios/"
  awk -v form="$form" '$0 != "  - project-card.yml" { print } $0 == "  - project.yml" && form == "with" { print "  - project-card.yml" }' \
    ios/project-widget.yml > "$WORK/$form/ios/project-widget.yml"
done
HERE=$PWD
cd "$WORK/with"
for fault in "build|The build for the App Store failed" "id|identifier" "family|the kinds of device" "sdk|takes 26 or newer" \
  "asks|the answer on encryption" "number|the build number" "privacy|PrivacyInfo.xcprivacy" "license|license" \
  "profile|holds a profile" "tour|launch key tour.name" "part|the number of its parts" "partid|the identifier of SnowlightWidget" \
  "partnumber|CFBundleVersion in SnowlightWidget" "partprivacy|ios/Widget/PrivacyInfo.xcprivacy" "group|does not say that it is allowed the app group" \
  "push|does not say that it may get alerts"; do
  STAND_BREAK=${fault%%|*} run "a build with a wrong ${fault%%|*} stops" 1 "${fault#*|}" archive
done
STORE_BUILD_NUMBER='1.2; x' run "a build number that is none stops" 1 "is not whole numbers" archive
rm -f "$SIGNED/order"
run "a right build passes" 0 "build 12.1." archive
# Each part before the app they are in, whose signature covers them; and the card, which shares no folder, asks for nothing.
[ "$(tr '\n' ' ' < "$SIGNED/order")" = "SnowlightWidget.appex SnowlightCard.appex SnowlightAlerts.appex Snowlight.app " ] || wrong "the parts were signed in another order: $(tr '\n' ' ' < "$SIGNED/order")"
! grep -q 'aps-environment' "$SIGNED/SnowlightWidget.appex" "$SIGNED/SnowlightAlerts.appex" || wrong "a part of the app is allowed to get alerts itself"
grep -q 'declared-age-range' "$SIGNED/Snowlight.app" || wrong "the app is not allowed what App/Push.entitlements has"
[ ! -s "$SIGNED/SnowlightCard.appex" ] || wrong "the live card is allowed something"
# no_card <what>: what holds after a build without the live card.
no_card() {
  [ "$(tr '\n' ' ' < "$SIGNED/order")" = "SnowlightWidget.appex SnowlightAlerts.appex Snowlight.app " ] || wrong "$1: the parts were signed in another order: $(tr '\n' ' ' < "$SIGNED/order")"
  if grep -q SnowlightCard "$WORK/log"; then wrong "$1: it looks for a card"; fi
  grep -qxF "This build has no live card in Messages." "$WORK/log" || wrong "$1: it does not say so"
  [ ! -e ios/project-store.yml ] && [ ! -e ios/project-store-widget.yml ] || wrong "$1: the project's copy is still there"
}
# The switch, on the project as it is: with the card, without it, and a word that is neither.
rm -f "$SIGNED/order"
STORE_CARD=with run "the switch set to with builds the live card" 0 "This build has the live card in Messages." archive
grep -qx SnowlightCard.appex "$SIGNED/order" || wrong "the switch set to with left the card out"
rm -f "$SIGNED/order"
STORE_CARD=without run "the switch set to without leaves the live card out" 0 "build 12.1." archive
no_card "the switch set to without"
STORE_CARD=no run "a switch set to another word stops" 1 "not 'with' or 'without'" archive
# And without the live card, by the one line taken out of the project itself.
cd "$WORK/without"
rm -f "$SIGNED/order"
run "a build without the live card passes" 0 "build 12.1." archive
no_card "a build without the live card"
rm -f "$SIGNED/order"
STORE_CARD=without run "the switch set to without, on a project with no card, passes" 0 "build 12.1." archive
no_card "the switch on a project with no card"
STORE_CARD=with run "the switch set to with, on a project with no card, stops" 1 "does not name the live card" archive
cd "$HERE"

openssl ecparam -name prime256v1 -genkey -noout 2>/dev/null | openssl pkcs8 -topk8 -nocrypt > "$WORK/key.p8" 2>/dev/null
WHOLE=$(cat "$WORK/key.p8")
MIDDLE=$(printf '%s\n' "$WHOLE" | sed '1d;$d')
# Made up, and put together here: no value of the shape of a real one is written in this repository.
MADE_KEY=$(printf 'K%s' 1 2 3 4 5)
MADE_OWNER=$(printf 'W%s' 1 2 3 4 5)
OTHER_OWNER=$(printf 'Z%s' 1 2 3 4 5)
MADE_ISSUER=$(printf '%s' 01234567 -89ab -cdef -0123 -456789abcdef)
export APP_STORE_KEY_ID=$MADE_KEY APP_STORE_ISSUER_ID=$MADE_ISSUER APPLE_TEAM_ID=$MADE_OWNER
export APP_STORE_KEY_P8=$WHOLE

# after: what holds after every upload, however it ended.
after() {
  local value=""
  if [ -e "$RUNNER_TEMP/store-key" ]; then wrong "$1: the key's folder is still there"; fi
  if find "$RUNNER_TEMP" -name '*.p8' | grep -q .; then wrong "$1: a key's file is still there"; fi
  while IFS= read -r value; do
    if [ -n "$value" ] && grep -qF -e "$value" "$WORK/log"; then wrong "$1: the log holds a private value"; fi
  done <<< "$(printf '%s\n' "$MIDDLE" "$APP_STORE_KEY_ID" "$APP_STORE_ISSUER_ID" "$APPLE_TEAM_ID" 'Jane' 'Sample' 'jane' 'sample' "$OTHER_OWNER")"
}

for form in whole flat written middle base64; do
  case "$form" in
    whole) APP_STORE_KEY_P8=$WHOLE ;;
    flat) APP_STORE_KEY_P8=$(printf '%s' "$WHOLE" | tr '\n' ' ') ;;
    written) APP_STORE_KEY_P8=$(printf '%s' "$WHOLE" | awk '{ printf "%s\\n", $0 }') ;;
    middle) APP_STORE_KEY_P8=$MIDDLE ;;
    base64) APP_STORE_KEY_P8=$(openssl base64 -A < "$WORK/key.p8") ;;
  esac
  run "the key pasted $form is sent as it is" 0 "Apple has the app: version $STAND_VERSION, build 12.1." upload
  after "the key pasted $form"
  cmp "$WORK/key.p8" "$WORK/notes.key" || wrong "the key pasted $form came out another"
done
APP_STORE_KEY_P8=$WHOLE
# The flag's name in two parts: tools/check-ios.mjs lets only the scripts that sign write it whole.
for held in "-allowProvisioning""Updates" "drwx------" "-rw-------" "no secret in the environment" "<string>app-store-connect</string>" "<string>$APPLE_TEAM_ID</string>"; do
  grep -qF -e "$held" "$WORK/notes" || wrong "Xcode was not given: $held"
done
if grep -q 'ProvisioningDeviceRegistration' "$WORK/notes"; then wrong "Xcode may add a phone to the account"; fi

APP_STORE_KEY_P8='' run "a missing secret is named" 1 "not set: APP_STORE_KEY_P8" upload
APP_STORE_KEY_ID=short run "a wrong key id is named" 1 "APP_STORE_KEY_ID does not look" upload
APP_STORE_ISSUER_ID=$MADE_KEY run "a wrong issuer is named" 1 "APP_STORE_ISSUER_ID does not look" upload
APPLE_TEAM_ID='Jane Sample' run "a wrong team is named" 1 "APPLE_TEAM_ID does not look" upload
APP_STORE_KEY_P8=${WHOLE%????????????????????????????????????????????????????????????????} run "half a key is named" 1 "is not a whole key" upload
after "half a key"
APPLE_TEAM_ID=" $APPLE_TEAM_ID " run "a space round a value is no fault" 0 "Apple has the app" upload

STAND_ANSWER=silent run "a good end with no word of it is told as that" 0 "did not say that Apple has the app" upload
after "a good end with no word of it"

# answer <what Xcode says> <words of our sentence>
answer() {
  printf '%s\n' "$1" > "$WORK/answer"
  STAND_ANSWER="$WORK/answer" run "Apple says: ${1:0:60}" 1 "$2" upload
  after "Apple says: ${1:0:60}"
}
answer 'error: exportArchive A required agreement is missing or has expired.' 'agreement signed first'
answer 'error: exportArchive Cloud signing permission error' 'role Admin'
answer "error: exportArchive You haven't been given access to cloud-managed distribution certificates." 'role Admin'
answer 'error: Authentication credentials are missing or invalid. (status code: 401)' 'did not take the key'
answer 'error: exportArchive Error Downloading App Information' 'has no app for'
answer 'error: No suitable application records were found.' 'has no app for'
answer 'error: The bundle version must be higher than the previously uploaded version: 12.1' 'a larger one'
answer "error: Invalid Pre-Release Train. The train version '1.0.0' is closed for new build submissions" 'Raise MARKETING_VERSION'
answer "error: Failed Registering Bundle Identifier. The app identifier cannot be registered to your development team." 'is not in this account'
answer "error: exportArchive Provisioning profile doesn't support the group.com.snowlightmap.app App Group." 'The app group is not in this account'
answer "error: exportArchive Provisioning profile doesn't include the aps-environment entitlement." 'turns on Push Notifications'
answer 'error: This request is forbidden: you do not have permission. (status code: 403)' 'may not do this'
answer "error: exportArchive No profiles for 'com.snowlightmap.app' were found" 'could not sign'
answer 'error: The network connection was lost.' 'Run it again'
answer 'error: exportArchive The agreement for paid apps must be accepted.' 'agreement signed first'
# Harmless lines that hold the words of a refusal: only the line of the error counts.
answer "$(printf '%s\n' 'note: using Cloud Managed Apple Distribution' 'Checking the agreement and how to sign' 'No profiles for the old app were kept' 'error: The network connection was lost.')" 'Run it again'
answer "$(printf '%s\n' "error: exportArchive No profiles for 'com.snowlightmap.app' were found" 'error: The network connection was lost.')" 'Run it again'
answer 'The app was not sent: Cloud signing permission error' 'role Admin'

# A refusal nobody knows, with a name in each form we can think of. None may come through.
while IFS= read -r line; do
  answer "$line" 'does not know'
done <<NAMES
error: odd refusal for "Jane Sample", team $OTHER_OWNER, jane@example.com, key $MADE_KEY
error: odd refusal for team 'Jane Sample'
error: odd refusal for team “Jane Sample”
error: odd refusal for team ‘Jane Sample’
error: odd refusal: Jane Sample ($OTHER_OWNER) has no value
error: odd refusal: the account 'Jane Sample' failed
error: odd refusal: your account Jane Sample is invalid
error: odd refusal: provider Jane Sample, user jane, role unknown
error: odd refusal: JaneSample jane.sample Jane-Sample Jane_Sample /Users/jane/Sample
error: odd refusal: $(printf '%s Distribution' Apple): Jane Sample ($OTHER_OWNER)
Error Domain=Odd Code=12 "odd refusal" UserInfo={team=Jane Sample, id=$MADE_ISSUER}
error: $(printf 'x%.0s' $(seq 1 585)) jane.sample@example.com $OTHER_OWNER $MADE_KEY
NAMES
answer "error: ITMS-90999: Invalid value for the key in the bundle of Jane Sample. (status code: 418)" 'does not know'
grep -qxF 'Error ITMS-90999 Invalid value for the key in the bundle of ... status code 418' <(sed 's/^error/Error/' "$WORK/log") || wrong "the code and the common words of an unknown refusal were not shown"

# Stopped from outside while Xcode signs: the key goes at once.
STAND_ANSWER=hang bash "$STORE" upload > "$WORK/log" 2>&1 &
STOPPED=$!
for _ in $(seq 1 50); do [ -s "$STAND_NOTES.key" ] && [ -e "$RUNNER_TEMP/store-key/key.p8" ] && break; sleep 0.1; done
[ -e "$RUNNER_TEMP/store-key/key.p8" ] || wrong "the stopped upload never had the key"
sleep 0.3
kill -TERM "$STOPPED"
if wait "$STOPPED"; then wrong "a stopped upload ended well"; fi
after "a stopped upload"

mkdir -p "$RUNNER_TEMP/store-key"
bash "$STORE" clean || wrong "clean did not end well"
after "clean"
run "another word is refused" 1 "needs one word" sign

# The Xcode and the XcodeGen every push is built with are the ones the App Store's build is made with.
grep -qxE "          STORE_CARD: (with|without)" .github/workflows/ios-store.yml || wrong "ios-store.yml does not say whether the live card goes with the build (STORE_CARD: with or without)"
for pin in DEVELOPER_DIR XCODEGEN_VERSION XCODEGEN_SHA256; do
  pinned=$(grep -hoE "^ +$pin: .*" .github/workflows/ios-app.yml .github/workflows/ios-store.yml | sed 's/^ *//' | sort -u)
  if [ "$(printf '%s\n' "$pinned" | wc -l)" -ne 1 ]; then wrong "ios-app.yml and ios-store.yml do not pin the same $pin: $pinned"; fi
  grep -qE "^ +$pin: " .github/workflows/ios-store.yml || wrong "ios-store.yml has no $pin"
done

if [ "$FAULTS" -ne 0 ]; then
  echo "::error::$FAULTS faults in tools/store.sh's dry run."
  exit 1
fi
echo "tools/store.sh, dry: $RUNS runs, all as they should be."
