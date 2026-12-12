#!/bin/bash
# Put the app on the owner's own iPhone (M6), from the Mac it is plugged into. For the owner:
# ios/ON-YOUR-IPHONE.md. For the lead: ios/README.md, "On your iPhone (M6)".
#
#   bash ios/tools/phone.sh                  build Release, install it on the phone, start it
#   bash ios/tools/phone.sh --debug          the same with Debug
#   bash ios/tools/phone.sh --check          the checks alone: no build, no settings file written
#   bash ios/tools/phone.sh --open           make the project and open it in Xcode (no phone needed)
#   bash ios/tools/phone.sh --prove-include  CI: the path of the settings file, unsigned, no phone
#   add --dry-run to any of the first four   say every command it would run, and run none
#
# It asks nothing and waits for no one, so it can run in a Remote Control session on the Mac.
# Where something only the owner can do is missing (Xcode, an Apple ID in Xcode, the phone
# plugged in and trusted, Developer Mode), it stops with one plain sentence that says what to
# tap or click. No password, key or token passes through it: the owner signs in to Xcode
# (Xcode > Settings > Accounts), and this script reads only the team id Xcode keeps in its own
# settings, writes it to ios/Local.xcconfig (git ignores that file) and lets Xcode do the
# signing with that free personal team (-allowProvisioningUpdates). The app is built under a
# separate identifier, com.snowlightmap.phone.<ten hex characters of the team's sha256>, so the
# real one (com.snowlightmap.app) is never signed by a free Apple ID; it checks that twice
# before anything reaches the phone. A free Apple ID's install stops opening after 7 days.
#
# It prints no team id, phone id, phone name, person's name or email: the commands it shows
# carry <team> and <phone> in their place, and the raw logs stay in ios/out/phone/ (git
# ignores ios/out/), from which only the lines with an error are shown, with those values
# hidden. Written for the Mac's own /bin/bash (3.2): no arrays, no bash 4 forms.
set -euo pipefail
# The commands it says go to the terminal's own error stream, even from a step whose output
# goes to a log.
exec 3>&2

ROOT=${0%/*}
[ "$ROOT" = "$0" ] && ROOT=.
cd "$ROOT/../.."
ROOT=$(pwd)

LOCAL=ios/Local.xcconfig
WORK=ios/out/phone
PROJECT=ios/Snowlight.xcodeproj
REAL_ID=com.snowlightmap.app
PHONE_PREFIX=com.snowlightmap.phone
PROOF_ID=$PHONE_PREFIX.proof
TEAM_FORM='^[A-Z0-9]{10}$'
ID_FORM='^com\.snowlightmap\.phone\.[a-z0-9]+$'

CONFIG=Release
MODE=install
DRY=0
for arg in ${1+"$@"}; do
  case "$arg" in
    --debug) CONFIG=Debug ;;
    --release) CONFIG=Release ;;
    --dry-run) DRY=1 ;;
    --check) MODE=check ;;
    --open) MODE=open ;;
    --prove-include) MODE=prove ;;
    -h|--help) sed -n '2,10p' "$ROOT/ios/tools/phone.sh" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "phone: no such option: $arg (--help lists them)" >&2; exit 2 ;;
  esac
done
if [ "$MODE" = prove ] && [ "$DRY" = 1 ]; then
  echo "phone: --prove-include has no dry run: it reads Xcode's own answer" >&2
  exit 2
fi

# Filled in as the script learns them; never printed.
TEAM=""
PHONE_ID=""
UDID=""
DEVICE_ID=""
DEVICE_NAME=""
# The derived data: CI's own folder when there is one (the app job's packages are resolved there).
DD=${RUNNER_TEMP:+$RUNNER_TEMP/dd}
DD=${DD:-$WORK/dd}

say() { printf 'phone: %s\n' "$*"; }

# stop <one plain sentence>: what the owner (or the lead) does next. Nothing after it runs.
stop() {
  printf '\nphone: stopped. %s\n' "$1"
  exit 1
}

# hide <text>: the text with the private values the script has learned put out of sight.
hide() {
  local text=$1
  if [ -n "$TEAM" ]; then text=${text//"$TEAM"/<team>}; fi
  if [ -n "$UDID" ]; then text=${text//"$UDID"/<phone>}; fi
  if [ -n "$DEVICE_ID" ]; then text=${text//"$DEVICE_ID"/<phone>}; fi
  printf '%s' "$text"
}

# shown <command...>: the command on one line, a word quoted where it needs it.
shown() {
  local out="" word=""
  for word in "$@"; do
    case "$word" in
      ''|*[!A-Za-z0-9_./:=,@%+-]*) word="'$word'" ;;
    esac
    out="$out $word"
  done
  hide "${out# }"
}

# run <command...>: says the command, then runs it with no input; a dry run says it only.
run() {
  printf '+ %s\n' "$(shown "$@")" >&3
  if [ "$DRY" = 1 ]; then return 0; fi
  "$@" </dev/null
}

# logged <log> <command...>: like run, with everything the command prints kept in the log.
logged() {
  local log=$1
  shift
  printf '+ %s > %s\n' "$(shown "$@")" "$log" >&3
  if [ "$DRY" = 1 ]; then return 0; fi
  "$@" </dev/null >"$log" 2>&1
}

# ask <placeholder> <command...>: like run, and prints what the command printed (its errors
# go to $WORK/ask.txt); a dry run prints the placeholder instead, so the steps after it can
# be said too.
ask() {
  local placeholder=$1
  shift
  printf '+ %s\n' "$(shown "$@")" >&3
  if [ "$DRY" = 1 ]; then printf '%s\n' "$placeholder"; return 0; fi
  "$@" </dev/null 2>"$WORK/ask.txt"
}

# note <what the script does that is not a command>: said in a dry run too.
note() { printf '+ (%s)\n' "$*" >&3; }

# redact: stdin to stdout with the private values hidden: the team, the phone's ids and
# name, emails, and the person's name in a signing identity or a personal team's name.
redact() {
  PHONE_HIDE_1=$TEAM PHONE_HIDE_2=$UDID PHONE_HIDE_3=$DEVICE_ID PHONE_HIDE_4=$DEVICE_NAME awk '
    function swap(text, value, put,   at, out) {
      if (value == "") return text
      out = ""
      while ((at = index(text, value)) > 0) {
        out = out substr(text, 1, at - 1) put
        text = substr(text, at + length(value))
      }
      return out text
    }
    {
      line = swap($0, ENVIRON["PHONE_HIDE_1"], "<team>")
      line = swap(line, ENVIRON["PHONE_HIDE_2"], "<phone>")
      line = swap(line, ENVIRON["PHONE_HIDE_3"], "<phone>")
      line = swap(line, ENVIRON["PHONE_HIDE_4"], "<the phone'"'"'s name>")
      gsub(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z][A-Za-z]+/, "<email>", line)
      gsub(/(Apple Development|iPhone Developer|Apple Distribution): [^")]*/, "<signing identity>", line)
      gsub(/[^"]*\(Personal Team\)/, "<name> (Personal Team)", line)
      print line
    }'
}

# A value the project's settings give, read with the shell alone (no command runs).
# setting <file> <indented key>: the value after the key, its quotes taken off.
setting() {
  local line="" value=""
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      "$2: "*) value=${line#"$2: "}; value=${value#\"}; value=${value%\"} ;;
    esac
  done < "$1"
  printf '%s' "$value"
}

# major <version>, minor <version>: "27.1.2" gives 27 and 1; a missing part is 0.
major() { local v=${1%%.*}; case "$v" in ''|*[!0-9]*) v=0 ;; esac; printf '%s' "$v"; }
minor() {
  local v=0
  case "$1" in *.*) v=${1#*.}; v=${v%%.*} ;; esac
  case "$v" in ''|*[!0-9]*) v=0 ;; esac
  printf '%s' "$v"
}

# explain <log>: a failed step's log turned into one plain sentence where the cause is known.
# The known causes first; otherwise the lines that say error, with the private values hidden.
explain() {
  local log=$1
  if grep -qi 'not agreed to the Xcode license' "$log"; then
    stop "Open Xcode once on this Mac and click Agree, then run this again."
  fi
  if grep -qiE 'runFirstLaunch|required plugin failed to load' "$log"; then
    stop "Open Xcode once on this Mac and let it install what it asks for (keep iOS ticked), then run this again."
  fi
  if grep -qiE 'first download and install the platform|platform is not installed' "$log"; then
    stop "In Xcode, choose Xcode > Settings > Components and click Get next to iOS, wait until it is done, then run this again."
  fi
  if grep -qiE 'No Accounts|No account for team|requires a development team|sign in with your Apple ID|session has expired|account.*expired' "$log"; then
    stop "Open Xcode, choose Xcode > Settings > Accounts, sign in with your own Apple ID (or sign in again if it asks), wait until it shows Personal Team, then run this again."
  fi
  if grep -qiE 'errSecInternalComponent|User interaction is not allowed|keychain is locked|unable to access the keychain' "$log"; then
    stop "Log in to the Mac at its own screen, and if a box asks to let codesign use a key, type the Mac's password and click Always Allow, then run this again."
  fi
  if grep -qiE 'maximum App ID limit|App ID limit' "$log"; then
    stop "A free Apple ID can make only 10 app identifiers in 7 days: wait a few days, then run this again."
  fi
  if grep -qiE 'cannot be registered to your development team|identifier .* is not available' "$log"; then
    stop "Apple says this identifier is taken: on the Mac, change SNOWLIGHT_APP_ID in ios/Local.xcconfig to com.snowlightmap.phone. followed by other lowercase letters or digits, then run this again."
  fi
  if grep -qiE 'maximum number of (installed )?apps|free developer profile' "$log"; then
    stop "The iPhone already holds three apps put on it with a free Apple ID: remove one you no longer need (press and hold its icon, Remove App), then run this again."
  fi
  if grep -qiE 'explicitly trusted|Untrusted Developer|profile has not been' "$log"; then
    stop "On the iPhone, open Settings > General > VPN & Device Management, tap your Apple ID under Developer App, tap Trust and Trust again, then run this again (or just tap the Snowlight icon)."
  fi
  if grep -qiE 'Developer Mode' "$log"; then
    stop "On the iPhone, open Settings > Privacy & Security > Developer Mode, turn it on and tap Restart; after it restarts, unlock it and tap Turn On, then run this again."
  fi
  if grep -qiE 'device is locked|device was locked|passcode protected|unlock the device' "$log"; then
    stop "Unlock the iPhone and keep it unlocked while this runs, then run this again."
  fi
  if grep -qiE 'not paired|pairing' "$log"; then
    stop "Unlock the iPhone, tap Trust when it asks whether to trust this computer and enter its passcode, then run this again."
  fi
  if grep -qiE 'newer version of iOS|not supported by this version of Xcode|DeviceSupport' "$log"; then
    stop "Update Xcode on this Mac (open the App Store, click Updates, update Xcode), open it once, then run this again."
  fi
  echo "phone: the step failed for a reason this script does not know. The lines that say error:"
  grep -iE 'error|failed' "$log" | tail -25 | redact || true
  stop "Read the whole log on the Mac, $log, then fix the cause or ask the lead."
}

# --- Xcode -----------------------------------------------------------------------------------

# Finds the whole Xcode to use and checks it can build for an iPhone: DEVELOPER_DIR when it
# is set (CI pins one), else the one xcode-select names when it is a whole Xcode, else the
# App Store's /Applications/Xcode.app. No system setting is changed. Sets SDK.
SDK=""
xcode() {
  if [ "$DRY" = 1 ]; then
    run xcode-select -p
    run xcodebuild -version
    run xcodebuild -checkFirstLaunchStatus
    SDK=$(ask '<iOS SDK version>' xcrun --sdk iphoneos --show-sdk-version)
    return 0
  fi
  if [ "$(uname -s)" != Darwin ]; then
    stop "Run this on the Mac the iPhone is plugged into: it needs Xcode, which only a Mac has."
  fi
  local dir=${DEVELOPER_DIR:-}
  if [ -z "$dir" ]; then
    dir=$(xcode-select -p 2>/dev/null || true)
    case "$dir" in *.app/Contents/Developer) ;; *) dir="" ;; esac
  fi
  if [ -z "$dir" ] && [ -d /Applications/Xcode.app/Contents/Developer ]; then
    dir=/Applications/Xcode.app/Contents/Developer
  fi
  if [ -z "$dir" ] || [ ! -x "$dir/usr/bin/xcodebuild" ]; then
    stop "Install Xcode on this Mac from the App Store (search for Xcode, click Get), open it once, then run this again."
  fi
  export DEVELOPER_DIR=$dir
  mkdir -p "$WORK"
  if ! logged "$WORK/xcode.txt" xcodebuild -version; then explain "$WORK/xcode.txt"; fi
  say "Xcode: $(head -1 "$WORK/xcode.txt") ($dir)"
  if ! logged "$WORK/first-launch.txt" xcodebuild -checkFirstLaunchStatus; then
    if [ "$MODE" != prove ]; then
      stop "Open Xcode once on this Mac and let it install what it asks for (keep iOS ticked), then run this again."
    fi
    say "note: xcodebuild -checkFirstLaunchStatus says first-launch tasks are pending (the proof goes on: it builds nothing)"
  fi
  if ! SDK=$(ask '' xcrun --sdk iphoneos --show-sdk-version); then
    stop "In Xcode, choose Xcode > Settings > Components and click Get next to iOS, wait until it is done, then run this again."
  fi
  local least
  least=$(setting ios/project.yml '    iOS')
  if [ "$(major "$SDK")" -lt "$(major "$least")" ]; then
    stop "This Mac's Xcode (iOS $SDK) is too old for the app (iOS $least): open the App Store, click Updates and update Xcode, open it once, then run this again."
  fi
  say "Xcode builds for iOS $SDK."
}

# --- The phone -------------------------------------------------------------------------------

# Finds the one iPhone plugged in (or reachable) and checks it is trusted, in Developer Mode
# and on an iOS this Xcode can build for. Reads Xcode's own list of devices (devicectl), as
# JSON; the fields are read with plutil. Sets UDID (for xcodebuild), DEVICE_ID (for devicectl)
# and DEVICE_NAME (only to hide it).
phone() {
  local json="$WORK/devices.json"
  if [ "$DRY" = 1 ]; then
    run xcrun devicectl list devices --json-output "$json"
    note "read the iPhone's pairing, Developer Mode, iOS version and ids from $json with plutil"
    UDID='<phone udid>'
    DEVICE_ID='<phone identifier>'
    return 0
  fi
  rm -f "$json"
  if ! logged "$WORK/devices.txt" xcrun devicectl list devices --json-output "$json" || [ ! -s "$json" ]; then
    if grep -qi 'unable to find utility' "$WORK/devices.txt"; then
      stop "This Mac's Xcode is too old to talk to the iPhone: open the App Store, click Updates and update Xcode, open it once, then run this again."
    fi
    explain "$WORK/devices.txt"
  fi
  field() { plutil -extract "$1" raw -o - "$json" 2>/dev/null || true; }
  local i=0 found=0 away=0 at="" chosen="" platform="" reality="" kind="" tunnel=""
  while plutil -extract "result.devices.$i" xml1 -o /dev/null "$json" >/dev/null 2>&1; do
    at="result.devices.$i"
    i=$((i + 1))
    platform=$(field "$at.hardwareProperties.platform")
    reality=$(field "$at.hardwareProperties.reality")
    kind=$(field "$at.hardwareProperties.deviceType")
    [ "$platform" = iOS ] || continue
    [ -z "$reality" ] || [ "$reality" = physical ] || continue
    [ -z "$kind" ] || [ "$kind" = iPhone ] || continue
    tunnel=$(field "$at.connectionProperties.tunnelState")
    if [ "$tunnel" = unavailable ]; then away=$((away + 1)); continue; fi
    found=$((found + 1))
    chosen=$at
  done
  if [ "$i" -eq 0 ] && ! plutil -extract result.devices xml1 -o /dev/null "$json" >/dev/null 2>&1; then
    stop "Xcode's list of devices could not be read ($json on the Mac): ask the lead."
  fi
  if [ "$found" -eq 0 ]; then
    stop "Plug the iPhone into this Mac with its cable, unlock it, tap Trust if it asks whether to trust this computer, then run this again."
  fi
  if [ "$found" -gt 1 ]; then
    stop "More than one iPhone is connected to this Mac: unplug the others (or turn off their Wi-Fi) so only the one to install on is left, then run this again."
  fi
  UDID=$(field "$chosen.hardwareProperties.udid")
  DEVICE_ID=$(field "$chosen.identifier")
  DEVICE_NAME=$(field "$chosen.deviceProperties.name")
  local pairing="" mode="" ios="" model="" product="" transport=""
  pairing=$(field "$chosen.connectionProperties.pairingState")
  mode=$(field "$chosen.deviceProperties.developerModeStatus")
  ios=$(field "$chosen.deviceProperties.osVersionNumber")
  model=$(field "$chosen.hardwareProperties.marketingName")
  product=$(field "$chosen.hardwareProperties.productType")
  transport=$(field "$chosen.connectionProperties.transportType")
  local others=""
  if [ "$away" -gt 0 ]; then others="; $away more iPhone(s) known to this Mac but not connected now"; fi
  say "the phone: ${model:-an iPhone} (${product:-model not read}), iOS ${ios:-not read}, pairing ${pairing:-not read}, Developer Mode ${mode:-not read}, connected by ${transport:-not read}$others"
  if [ -n "$pairing" ] && [ "$pairing" != paired ]; then
    stop "Unlock the iPhone, tap Trust when it asks whether to trust this computer and enter its passcode, then run this again."
  fi
  if [ -n "$mode" ] && [ "$mode" != enabled ]; then
    stop "On the iPhone, open Settings > Privacy & Security > Developer Mode, turn it on and tap Restart; after it restarts, unlock it and tap Turn On, then run this again."
  fi
  if [ -z "$UDID" ] || [ -z "$DEVICE_ID" ]; then
    stop "Unlock the iPhone and keep it plugged in, then run this again; if this stays, ask the lead (the phone's ids could not be read from $json)."
  fi
  if [ -n "$ios" ]; then
    local least
    least=$(setting ios/project.yml '    iOS')
    if [ "$(major "$ios")" -lt "$(major "$least")" ]; then
      stop "The app needs iOS $least or newer and the iPhone has iOS $ios: on the iPhone, open Settings > General > Software Update and update it, then run this again."
    fi
    if [ "$(major "$ios")" -gt "$(major "$SDK")" ]; then
      stop "This Mac's Xcode (iOS $SDK) is older than the iPhone's iOS $ios: open the App Store on the Mac, click Updates and update Xcode, open it once, then run this again."
    fi
    if [ "$(major "$ios")" -eq "$(major "$SDK")" ] && [ "$(minor "$ios")" -gt "$(minor "$SDK")" ]; then
      say "note: Xcode's iOS $SDK is a little older than the phone's iOS $ios; that usually still works. If the build or the install stops, update Xcode in the App Store."
    fi
  fi
}

# --- The team and the settings file --------------------------------------------------------

# read_local: TEAM and PHONE_ID from ios/Local.xcconfig, read with the shell alone. Stops
# when the file is not as this script writes it.
read_local() {
  local line="" key="" value=""
  TEAM=""
  PHONE_ID=""
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      //*|'') continue ;;
      *=*) key=${line%%=*}; value=${line#*=} ;;
      *) continue ;;
    esac
    key=${key//[[:space:]]/}
    value=${value//[[:space:]]/}
    case "$key" in
      SNOWLIGHT_TEAM) TEAM=$value ;;
      SNOWLIGHT_APP_ID) PHONE_ID=$value ;;
    esac
  done < "$LOCAL"
  if ! [[ $TEAM =~ $TEAM_FORM ]] || ! [[ $PHONE_ID =~ $ID_FORM ]]; then
    TEAM=""
    stop "ios/Local.xcconfig on the Mac is not as this script writes it: delete it (rm ios/Local.xcconfig) and run this again."
  fi
}

# free_teams: the ids of the free personal teams Xcode holds (TEAMS, one per line), read from
# Xcode's own settings, which keep each signed-in Apple ID's teams with their id and whether
# they are free. Only those ids are taken; the Apple IDs, names and every other value stay
# unread, and the copy of the settings is deleted at once.
TEAMS=""
free_teams() {
  local settings="$WORK/xcode-settings.plist"
  TEAMS=""
  if [ "$DRY" = 1 ]; then
    run defaults export com.apple.dt.Xcode "$settings"
    run plutil -convert xml1 "$settings"
    note "take the teamID of each team marked isFreeProvisioningTeam in $settings, then delete it"
    TEAMS='<team>'
    return 0
  fi
  rm -f "$settings"
  if ! logged "$WORK/defaults.txt" defaults export com.apple.dt.Xcode "$settings" || [ ! -s "$settings" ]; then
    rm -f "$settings"
    return 0
  fi
  logged "$WORK/plutil.txt" plutil -convert xml1 "$settings" || true
  TEAMS=$(awk '
    /<dict>/ { depth++; key[depth] = ""; id[depth] = ""; free[depth] = 0; next }
    /<\/dict>/ { if (depth > 0 && id[depth] != "" && free[depth]) print id[depth]; if (depth > 0) depth--; next }
    depth > 0 && /<key>/ { k = $0; sub(/.*<key>/, "", k); sub(/<\/key>.*/, "", k); key[depth] = k; next }
    depth > 0 && key[depth] == "isFreeProvisioningTeam" && (/<true\/>/ || /<integer>1<\/integer>/) { free[depth] = 1; next }
    depth > 0 && key[depth] == "teamID" && /<string>/ { v = $0; sub(/.*<string>/, "", v); sub(/<\/string>.*/, "", v); id[depth] = v; next }
  ' "$settings" | LC_ALL=C sort -u | grep -E "$TEAM_FORM" || true)
  rm -f "$settings"
}

# phone_id <team>: the separate identifier, the same for the same team every time.
phone_id() {
  printf '%s.%s' "$PHONE_PREFIX" "$(printf '%s' "$1" | shasum -a 256 | cut -c1-10)"
}

# write_local <team> <identifier>: writes ios/Local.xcconfig, which App.xcconfig takes.
write_local() {
  if [ "$DRY" = 1 ]; then
    note "write $LOCAL: the team as SNOWLIGHT_TEAM, DEVELOPMENT_TEAM as a reference to it, SNOWLIGHT_APP_ID $2, automatic signing"
    return 0
  fi
  mkdir -p "$WORK"
  cat > "$LOCAL.new" <<EOF
// Written by ios/tools/phone.sh on the Mac that puts the app on the owner's iPhone (M6).
// Git ignores this file: never commit it. ios/App.xcconfig takes it. Delete it to start over.
SNOWLIGHT_TEAM = $1
DEVELOPMENT_TEAM = \$(SNOWLIGHT_TEAM)
SNOWLIGHT_APP_ID = $2
CODE_SIGN_STYLE = Automatic
EOF
  mv "$LOCAL.new" "$LOCAL"
}

# team <write|read>: TEAM and PHONE_ID, from ios/Local.xcconfig when it is there, else the
# one free personal team Xcode holds (and, with write, saved to ios/Local.xcconfig so a fresh
# generate keeps it). A Local.xcconfig whose team Xcode plainly no longer holds is refused.
team() {
  local count=0
  if [ -f "$LOCAL" ]; then
    note "read $LOCAL"
    if [ "$DRY" = 1 ]; then
      TEAM='<team>'
      PHONE_ID="$PHONE_PREFIX.<ten hex characters>"
    else
      read_local
    fi
    free_teams
    if [ "$DRY" = 1 ]; then return 0; fi
    if [ -n "$TEAMS" ] && ! printf '%s\n' "$TEAMS" | grep -qxF "$TEAM"; then
      stop "ios/Local.xcconfig on the Mac names a team that is not the free personal team Xcode now holds: delete it (rm ios/Local.xcconfig) and run this again."
    fi
    say "the team and the separate identifier ($PHONE_ID): from $LOCAL"
    return 0
  fi
  free_teams
  if [ "$DRY" = 1 ]; then
    TEAM=$TEAMS
    PHONE_ID="$PHONE_PREFIX.<ten hex characters>"
    if [ "$1" = write ]; then write_local "$TEAM" "$PHONE_ID"; fi
    return 0
  fi
  count=$(printf '%s' "$TEAMS" | grep -c . || true)
  if [ "$count" -eq 0 ]; then
    stop "Open Xcode, choose Xcode > Settings > Accounts, click + and sign in with your own Apple ID, wait until it shows Personal Team, then run this again."
  fi
  if [ "$count" -gt 1 ]; then
    stop "Xcode holds more than one free personal team: in Xcode > Settings > Accounts, keep only your own Apple ID (select any other and click the minus button), then run this again."
  fi
  TEAM=$TEAMS
  PHONE_ID=$(phone_id "$TEAM")
  if [ "$1" = write ]; then
    write_local "$TEAM" "$PHONE_ID"
    say "found one free personal team in Xcode; wrote it to $LOCAL, with the separate identifier $PHONE_ID"
  else
    say "found one free personal team in Xcode; the separate identifier would be $PHONE_ID (--check writes no settings file)"
  fi
}

# --- The project ------------------------------------------------------------------------------

# XcodeGen, fetched and checked as CI does (tools/get-xcodegen.sh, with the version and the
# checksum ios-app.yml pins), then the project made from project.yml.
generate() {
  local workflow=.github/workflows/ios-app.yml version="" sum="" tools="$WORK/xcodegen"
  version=$(setting "$workflow" '  XCODEGEN_VERSION')
  sum=$(setting "$workflow" '  XCODEGEN_SHA256')
  if [ -z "$version" ] || [ -z "$sum" ]; then
    stop "XcodeGen's pinned version and checksum could not be read from $workflow: ask the lead."
  fi
  run mkdir -p "$tools"
  run env XCODEGEN_VERSION="$version" XCODEGEN_SHA256="$sum" RUNNER_TEMP="$tools" bash ios/tools/get-xcodegen.sh
  run "$tools/xcodegen/bin/xcodegen" generate --spec ios/project.yml
}

# settings <file>: the identifier, the team and the signing style Xcode itself will build the
# app with, read back from -showBuildSettings into ID_SEEN, TEAM_SEEN and STYLE_SEEN.
ID_SEEN=""
TEAM_SEEN=""
STYLE_SEEN=""
settings() {
  local out=$1 line="" key="" value="" target=""
  ID_SEEN=""
  TEAM_SEEN=""
  STYLE_SEEN=""
  if ! logged "$out" xcodebuild -showBuildSettings -project "$PROJECT" -scheme Snowlight \
      -configuration "$CONFIG" -sdk iphoneos -derivedDataPath "$DD"; then
    explain "$out"
  fi
  if [ "$DRY" = 1 ]; then return 0; fi
  while IFS= read -r line || [ -n "$line" ]; do
    if [[ $line == "Build settings for action "*" and target "*":" ]]; then
      target=${line##* and target }
      target=${target%:}
      continue
    fi
    [ "$target" = Snowlight ] || continue
    case "$line" in
      *" = "*) key=${line%% = *}; value=${line#* = } ;;
      *) continue ;;
    esac
    key=${key//[[:space:]]/}
    case "$key" in
      PRODUCT_BUNDLE_IDENTIFIER) ID_SEEN=$value ;;
      DEVELOPMENT_TEAM) TEAM_SEEN=$value ;;
      CODE_SIGN_STYLE) STYLE_SEEN=$value ;;
    esac
  done < "$out"
}

# --- The modes ---------------------------------------------------------------------------------

install_mode() {
  xcode
  phone
  team write
  generate
  settings "$WORK/settings.txt"
  if [ "$DRY" = 0 ]; then
    if [ "$ID_SEEN" != "$PHONE_ID" ] || [ "$ID_SEEN" = "$REAL_ID" ] || [ "$TEAM_SEEN" != "$TEAM" ]; then
      stop "The project does not take ios/Local.xcconfig (Xcode would build '$(hide "$ID_SEEN")' with team '$(hide "$TEAM_SEEN")'), so nothing was built: ask the lead."
    fi
    say "Xcode will sign $ID_SEEN with the free personal team, never $REAL_ID."
    say "building $CONFIG for the phone: about 10 minutes the first time (the map engine is fetched), a few after. The raw log: $WORK/build.log."
    say "if the Mac's screen asks to let codesign use a key, the owner types the Mac's password there and clicks Always Allow."
  fi
  if ! logged "$WORK/build.log" xcodebuild build -project "$PROJECT" -scheme Snowlight \
      -configuration "$CONFIG" -destination "platform=iOS,id=$UDID" -derivedDataPath "$DD" \
      -allowProvisioningUpdates -allowProvisioningDeviceRegistration; then
    explain "$WORK/build.log"
  fi
  local app="$DD/Build/Products/$CONFIG-iphoneos/Snowlight.app" built=""
  built=$(ask "$PHONE_ID" plutil -extract CFBundleIdentifier raw -o - "$app/Info.plist" || true)
  if [ "$DRY" = 0 ] && { [ "$built" != "$PHONE_ID" ] || [ "$built" = "$REAL_ID" ]; }; then
    stop "The built app is '$built', not $PHONE_ID, so it was not installed: ask the lead."
  fi
  if ! logged "$WORK/install.txt" xcrun devicectl device install app --device "$DEVICE_ID" "$app"; then
    explain "$WORK/install.txt"
  fi
  if ! logged "$WORK/launch.txt" xcrun devicectl device process launch --device "$DEVICE_ID" \
      --terminate-existing "$PHONE_ID"; then
    explain "$WORK/launch.txt"
  fi
  if [ "$DRY" = 1 ]; then
    say "dry run: every command above was said and none was run."
    return 0
  fi
  local until=""
  until=$(date -v+7d '+%A %B %e' 2>/dev/null || true)
  until=${until//  / }
  say "done: Snowlight ($CONFIG, $PHONE_ID) is on the iPhone and started."
  say "a free Apple ID's install stops opening after 7 days${until:+ (about $until)}: run this again before then."
}

check_mode() {
  xcode
  phone
  team read
  if [ "$DRY" = 1 ]; then say "dry run: every command above was said and none was run."; return 0; fi
  say "every check passed; nothing was built and no settings file was written (the logs are in $WORK/)."
}

open_mode() {
  xcode
  team write
  generate
  run open -a "${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}/../.." "$PROJECT"
  say "in Xcode: choose the iPhone at the top of the window, then press Run (the triangle). Leave Signing & Capabilities as they are: the team and the identifier come from $LOCAL."
  if [ "$DRY" = 1 ]; then say "dry run: every command above was said and none was run."; fi
}

# CI (the macos-26 app job, after its build): proves the path of the settings file on real
# Xcode, unsigned, with no account and no phone. Without ios/Local.xcconfig the app is
# com.snowlightmap.app with no team; with a throwaway one whose team is empty, the app takes
# its identifier and signing style and still has no team. The throwaway file is removed.
prove_mode() {
  xcode
  if [ -e "$LOCAL" ]; then
    stop "$LOCAL is here, and this proof would overwrite it: run the proof only where there is none (CI)."
  fi
  if [ ! -d "$PROJECT" ]; then
    stop "Make the project first (XcodeGen), as the workflow does, then run this again."
  fi
  settings "$WORK/settings-without.txt"
  say "without $LOCAL: identifier '$ID_SEEN', team '$TEAM_SEEN', signing style '$STYLE_SEEN'"
  if [ "$ID_SEEN" != "$REAL_ID" ] || [ -n "$TEAM_SEEN" ]; then
    stop "Without $LOCAL the app must be $REAL_ID with no team: the settings file changed what CI builds."
  fi
  trap 'rm -f "$LOCAL" "$LOCAL.new"' EXIT
  write_local "" "$PROOF_ID"
  settings "$WORK/settings-with.txt"
  rm -f "$LOCAL"
  trap - EXIT
  say "with a throwaway $LOCAL (team empty): identifier '$ID_SEEN', team '$TEAM_SEEN', signing style '$STYLE_SEEN'"
  if [ "$ID_SEEN" != "$PROOF_ID" ] || [ -n "$TEAM_SEEN" ] || [ "$STYLE_SEEN" != Automatic ]; then
    stop "With $LOCAL the app must be $PROOF_ID, with no team and automatic signing: the include does not reach the app."
  fi
  if [ -e "$LOCAL" ]; then stop "The throwaway $LOCAL was not removed."; fi
  say "proved: App.xcconfig takes $LOCAL where it exists, and changes nothing where it does not."
}

case "$MODE" in
  install) install_mode ;;
  check) check_mode ;;
  open) open_mode ;;
  prove) prove_mode ;;
esac
