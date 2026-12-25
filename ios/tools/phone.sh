#!/bin/bash
# Put the app on the owner's own iPhone (M6), from the Mac it is plugged into. For the owner:
# ios/ON-YOUR-IPHONE.md. For the lead: ios/README.md, "On your iPhone (M6)".
#
#   bash ios/tools/phone.sh                  build Release, install it on the phone, start it
#   bash ios/tools/phone.sh --debug          the same with Debug
#   bash ios/tools/phone.sh --check          the checks alone: no build, no settings file written
#   bash ios/tools/phone.sh --open           make the project and open it in Xcode (no phone needed)
#   bash ios/tools/phone.sh --geometry       Debug, started as the tour starts it: its measures
#   bash ios/tools/phone.sh --prove-include  CI: the path of the settings file, unsigned, no phone
#   add --no-widget to an install            leave both extensions out from the start
#   add --dry-run to any of the first five   say every command it would run, and run none
#
# It asks nothing and waits for no one, so it can run in a Remote Control session on the Mac.
# Where something only the owner can do is missing (Xcode, an Apple Account in Xcode, the
# phone plugged in, trusted and paired, Developer Mode), it stops with one plain sentence that
# says what to tap or click. No password, key or token passes through it: the owner signs in
# to Xcode (Xcode > Settings > Apple Accounts), and this script reads only the team id Xcode
# keeps in its own settings, writes it to ios/Local.xcconfig (git ignores that file) and lets
# Xcode do the signing with that free personal team (-allowProvisioningUpdates). The app is
# built under a separate identifier, com.snowlightmap.phone.<ten hex characters of the team's
# sha256>, so the real one (com.snowlightmap.app) is never signed by a free Apple Account; it
# checks that twice before anything reaches the phone. A free Apple Account's install stops
# opening when its profile ends, 7 days after Xcode made it; the script says the day. Xcode keeps
# the profile on the Mac and would sign with it again, and the day would stay where it was: so an
# install first moves this app's own cached profile and its two extensions', and no other, into a dated folder
# beside Xcode's (it deletes nothing, and puts them back where the app does not reach the phone).
#
# The app goes on the phone in one of two forms: with its two extensions in it, the live card in Messages (Card/)
# and the Lock Screen's widgets, which share an app group with the app (Widget/; both project-widget.yml), or
# alone (project.yml), and then it has no button that texts a live card. The one
# with them is tried first. Where it does not build, does not sign or does not install, the app alone is
# built and installed as if the other had never been. One the phone takes and then does not start is for the
# owner to judge, since iOS gives a developer not trusted yet and an app group it refuses the same words: the
# last line then says to run this again with --no-widget. Once the app is on the phone, whatever happens
# after, a line says which of the two is on it and until when.
#
# Exit status: 0 the app is on the phone and started (or, with --check, --open, --dry-run and
# --prove-include, all went as said); 1 stopped, with the sentence that says what to do; 2 an
# option it does not know; 3 the app is on the phone but did not start (or, with --geometry, was not
# heard), with what the owner taps or what to run next.
#
# It prints no team id, phone id, phone name, person's name or email, nor the separate
# identifier (it confirms a team id): the commands it shows carry <team>, <phone> and <phone
# app id> in their place, the Mac's home folder is shown as ~, and the raw logs stay in
# ios/out/phone/ (git ignores ios/out/), from which only the lines with an error are shown,
# with those values and any other device's id, name, ECID or serial number hidden. Xcode's
# settings, the device list and the profile it reads are kept in a folder of the Mac's own
# temporary space, outside the repository, and deleted when it ends, however it ends.
# Written for the Mac's own /bin/bash (3.2): no arrays, no bash 4 forms.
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
WIDGET_PROJECT=ios/SnowlightWithWidget.xcodeproj
TEAM_FORM='^[A-Z0-9]{10}$'
ID_FORM='^com\.snowlightmap\.phone\.[a-z0-9]+$'

CONFIG=Release
MODE=install
DRY=0
WIDGET=1
for arg in ${1+"$@"}; do
  case "$arg" in
    --debug) CONFIG=Debug ;;
    --release) CONFIG=Release ;;
    --dry-run) DRY=1 ;;
    --no-widget) WIDGET=0 ;;
    --check) MODE=check ;;
    --open) MODE=open ;;
    --geometry) MODE=geometry ;;
    --prove-include) MODE=prove ;;
    -h|--help) sed -n '2,12p' "$ROOT/ios/tools/phone.sh" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "phone: no such option: $arg (--help lists them)" >&2; exit 2 ;;
  esac
done
if [ "$MODE" = prove ] && [ "$DRY" = 1 ]; then
  echo "phone: --prove-include has no dry run: it reads Xcode's own answer" >&2
  exit 2
fi
if [ "$MODE" = geometry ]; then CONFIG=Debug; fi

# The map engine's pin (M3 2.1), the same check CI makes on its builds.
# shellcheck source-path=SCRIPTDIR source=pin.sh
. ios/tools/pin.sh

# Filled in as the script learns them; never printed.
TEAM=""
PHONE_ID=""
UDID=""
DEVICE_ID=""
DEVICE_NAME=""
# This app's own profiles moved out of Xcode's folder by this run, "from<tab>to" a line; and
# whether the app has reached the phone since, after which they stay where they were moved.
MOVED=""
# Whether one of them is the app's own, not only its widget's: only that one can be of use where
# Xcode gets no new one for the app.
MOVED_APP=0
INSTALLED=0
TAB=$(printf '\t')
# The derived data: CI's own folder when there is one (the app job's packages are resolved there).
DD=${RUNNER_TEMP:+$RUNNER_TEMP/dd}
DD=${DD:-$WORK/dd}
# The packages, one copy for both forms of the app: Xcode's own place for them beside the app's build.
PACKAGES="$DD/SourcePackages"

# The private folder (Xcode's settings, the device list, the profile), made on first use in
# the Mac's own temporary space; the throwaway settings file of the proof; the app's console
# while --geometry listens. The end of the script removes and stops all three, however it ends.
PRIVATE=""
PRIVATE_MADE=0
PROVE_LOCAL=0
CONSOLE_PID=""
cleanup() {
  if [ -n "$CONSOLE_PID" ]; then kill "$CONSOLE_PID" 2>/dev/null || true; fi
  if [ "$INSTALLED" = 0 ]; then put_back; fi
  if [ "$PRIVATE_MADE" = 1 ]; then rm -rf "$PRIVATE"; fi
  if [ "$PROVE_LOCAL" = 1 ]; then rm -f "$LOCAL"; fi
  if [ "$DRY" = 0 ]; then rm -f "$WORK/Local.xcconfig.new"; fi
}
# put_back: this app's own profiles, moved aside by this run, back where Xcode had them. One whose
# place is taken again stays where it is: nothing is written over.
put_back() {
  local from="" to=""
  if [ -z "$MOVED" ]; then return 0; fi
  while IFS=$TAB read -r from to; do
    if [ -n "$to" ] && [ -f "$to" ] && [ ! -e "$from" ]; then mv "$to" "$from" || true; fi
  done <<EOF
$MOVED
EOF
  MOVED=""
  MOVED_APP=0
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

say() { printf 'phone: %s\n' "$*"; }

# How a stop ends: 1, or 3 once the app is on the phone; and what is said after its sentence, where the form
# with the widget is on the phone and did not start (on_phone).
STOPS=1
AFTER=""
# stop <one plain sentence>: what the owner (or the lead) does next. Nothing after it runs.
stop() {
  printf '\nphone: stopped. %s%s\n' "$1" "$AFTER"
  exit "$STOPS"
}

# What the owner taps or clicks, said the same wherever the cause shows.
SIGN_IN="Open Xcode, choose Xcode > Settings > Apple Accounts, click + and sign in with your own Apple Account (or sign in again if it asks), wait until it shows Personal Team, then run this again."
PLUG_IN="Plug the iPhone into this Mac with its cable, unlock it, tap Trust if it asks whether to trust this computer and enter its passcode, then run this again."
PAIR="Unlock the iPhone and tap Trust if it asks; then on the Mac, in Xcode, choose Xcode > Open Developer Tool > Device Hub (or Manage Devices... in the list of devices at the top of the window), select the iPhone and click Pair if it shows, then run this again."
DEVELOPER_MODE="On the iPhone, open Settings > Privacy & Security > Developer Mode (if it is not there, pair the iPhone in Xcode's Device Hub first), turn it on and tap Restart; after it restarts, unlock it, swipe up, tap Enable and enter the passcode, then run this again."
UNLOCK="Unlock the iPhone and keep it unlocked while this runs, then run this again."
BUSY="Keep the iPhone plugged in and unlocked and wait about 5 minutes while the Mac gets it ready, then run this again."
TRUST_DEVELOPER="On the iPhone, open Settings > General > VPN & Device Management, tap your Apple Account under Developer App, tap Trust and Trust again"
UPDATE_XCODE="open the App Store on the Mac, click Updates and update Xcode, open it once, then run this again."
# The words of a log that say Xcode cannot use the Apple Account in it: only the owner can help.
ACCOUNT_WORDS='No Accounts|No account for team|session has expired|account.*expired|login details for account|sign in with your Apple'
# The words of a log that say the Mac did not get through to Apple.
NETWORK_WORDS='communication with Apple|network connection|Internet connection|request timed out|could not connect to the server|server with the specified hostname'
# The words of a build's log that say no profile could be had for the app, so an older one may do.
PROFILE_WORDS="$ACCOUNT_WORDS|$NETWORK_WORDS|provisioning profile|No profiles for"
# The words of a log that say this Mac's key could not be used, whatever is signed with it.
KEYCHAIN_WORDS='errSecInternalComponent|User interaction is not allowed|keychain is locked|unable to access the keychain'
# The words of a log that say the phone was locked, or that its developer is not trusted yet.
LOCKED_WORDS='device is locked|device was locked|passcode protected|unlock the device|could not be, unlocked|= Locked'
UNTRUSTED_WORDS='explicitly trusted|Untrusted Developer|profile has not been'

# hide <text>: the text with the private values the script has learned put out of sight.
hide() {
  local text=$1 tilde='~'
  if [ -n "$TEAM" ]; then text=${text//"$TEAM"/<team>}; fi
  if [ "$DRY" = 0 ] && [ -n "$PHONE_ID" ] && [ "$PHONE_ID" != "$PROOF_ID" ]; then text=${text//"$PHONE_ID"/<phone app id>}; fi
  if [ -n "$UDID" ]; then text=${text//"$UDID"/<phone>}; fi
  if [ -n "$DEVICE_ID" ]; then text=${text//"$DEVICE_ID"/<phone>}; fi
  if [ -n "${HOME:-}" ] && [ "$HOME" != / ]; then text=${text//"$HOME"/$tilde}; fi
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
  printf '+ %s > %s\n' "$(shown "$@")" "$(hide "$log")" >&3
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
note() { printf '+ (%s)\n' "$(hide "$*")" >&3; }

# private: PRIVATE, the private folder, made on first use (a dry run only names it).
private() {
  local tmp=${TMPDIR:-/tmp}
  if [ -n "$PRIVATE" ]; then return 0; fi
  tmp=${tmp%/}
  if ! PRIVATE=$(ask "$tmp/snowlight-phone.<random>" mktemp -d "$tmp/snowlight-phone.XXXXXX") || [ -z "$PRIVATE" ]; then
    stop "A private folder could not be made in this Mac's temporary space ($tmp): ask the lead."
  fi
  if [ "$DRY" = 0 ]; then PRIVATE_MADE=1; fi
}

# redact: stdin to stdout with the private values hidden: the team, the separate identifier,
# the phone's ids and name, the Mac's home folder and user name; any device's UDID,
# CoreDevice id, name, ECID or serial number; emails; and the person's name in a signing
# identity or a personal team's name, which Xcode also writes as: teams, including "<name>". The
# hex forms are spelled out, not counted, so every awk reads them (no {n} interval).
redact() {
  # The right single quote of a device's name (<Name>’s iPhone) is meant (SC1112).
  # shellcheck disable=SC1112
  PHONE_HIDE_1=$TEAM PHONE_HIDE_2=$UDID PHONE_HIDE_3=$DEVICE_ID PHONE_HIDE_4=$DEVICE_NAME \
  PHONE_HIDE_5=$PHONE_ID PHONE_HIDE_6=${HOME:-} awk '
    function swap(text, value, put,   at, out) {
      if (value == "") return text
      out = ""
      while ((at = index(text, value)) > 0) {
        out = out substr(text, 1, at - 1) put
        text = substr(text, at + length(value))
      }
      return out text
    }
    BEGIN {
      h = "[0-9A-Fa-f]"
      h4 = h h h h
      h8 = h4 h4
      h16 = h8 h8
      udid = h8 "-" h16
      uuid = h8 "-" h4 "-" h4 "-" h4 "-" h8 h4
      older = h16 h16 h8
      home = ENVIRON["PHONE_HIDE_6"]
      if (home == "/") home = ""
    }
    {
      line = swap($0, ENVIRON["PHONE_HIDE_1"], "<team>")
      if (ENVIRON["PHONE_HIDE_5"] != "com.snowlightmap.phone.proof") line = swap(line, ENVIRON["PHONE_HIDE_5"], "<phone app id>")
      line = swap(line, ENVIRON["PHONE_HIDE_2"], "<phone>")
      line = swap(line, ENVIRON["PHONE_HIDE_3"], "<phone>")
      line = swap(line, ENVIRON["PHONE_HIDE_4"], "<the phone'"'"'s name>")
      line = swap(line, home, "~")
      gsub(/\/Users\/[^\/ :"'"'"']+/, "/Users/<name>", line)
      gsub(udid, "<a device id>", line)
      gsub(uuid, "<an id>", line)
      gsub(older, "<an id>", line)
      gsub(/name:[^,}]*/, "name:<a name>", line)
      gsub(/[^ ,:{}"'"'"'()]+('"'"'|’)s (iPhone|iPad|iPod|Mac|MacBook|Apple Watch)/, "<a device'"'"'s name>", line)
      gsub(/[Ee][Cc][Ii][Dd]"?[ \t]*[:=][ \t]*"?[0-9A-Fa-fx]+/, "ECID: <hidden>", line)
      gsub(/[Ss]erial[ _]?[Nn]umber"?[ \t]*[:=][ \t]*"?[0-9A-Za-z]+/, "serial number: <hidden>", line)
      gsub(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z][A-Za-z]+/, "<email>", line)
      gsub(/(Apple Development|iPhone Developer|Apple Distribution|Mac Developer): [^")]*/, "<signing identity>", line)
      gsub(/[^"]*\(Personal Team\)/, "<name> (Personal Team)", line)
      gsub(/[Tt]eams?,? (including )?"[^"]*"/, "team \"<name>\"", line)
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
  # A team missing for the app itself; one missing for another target (a package's bundle)
  # is not the owner's to fix, and falls through to the lines for the lead.
  if grep -qiE "$ACCOUNT_WORDS|Signing for \"Snowlight\" requires a development team" "$log"; then
    stop "$SIGN_IN"
  fi
  if grep -qiE "$KEYCHAIN_WORDS" "$log"; then
    stop "Log in to the Mac's own desktop (its screen, or Screen Sharing) and run this from Terminal there, not over SSH; if a box asks to let codesign use a key, type the Mac's password and click Always Allow."
  fi
  if grep -qiE 'maximum App ID limit|App ID limit' "$log"; then
    stop "A free Apple Account can make only 10 app identifiers in 7 days: wait a few days, then run this again."
  fi
  if grep -qiE 'cannot be registered to your development team|identifier .* is not available' "$log"; then
    stop "Apple says this identifier is taken: on the Mac, change SNOWLIGHT_APP_ID in ios/Local.xcconfig to com.snowlightmap.phone. followed by other lowercase letters or digits, then run this again."
  fi
  if grep -qiE 'maximum number of (installed )?apps|free developer profile' "$log"; then
    stop "The iPhone already holds three apps put on it with a free Apple Account: remove one you no longer need (press and hold its icon, Remove App), then run this again."
  fi
  if grep -qiE "$UNTRUSTED_WORDS" "$log"; then
    stop "$TRUST_DEVELOPER, then run this again (or just tap the Snowlight icon)."
  fi
  if grep -qiE 'Developer Mode' "$log"; then
    stop "$DEVELOPER_MODE"
  fi
  if grep -qiE "$LOCKED_WORDS" "$log"; then
    stop "$UNLOCK"
  fi
  # The first time a phone is connected, Xcode copies what it needs from it, and the phone
  # is busy until then (Preparing ...).
  if grep -qiE 'Device is busy|is busy \(' "$log"; then
    stop "$BUSY"
  fi
  if grep -qiE 'not paired|pairing' "$log"; then
    stop "$PAIR"
  fi
  if grep -qiE 'newer version of iOS|not supported by this version of Xcode|DeviceSupport' "$log"; then
    stop "Update Xcode on this Mac: $UPDATE_XCODE"
  fi
  if grep -qiE 'Unable to find a destination matching' "$log"; then
    stop "$BUSY"
  fi
  echo "phone: the step failed for a reason this script does not know. The lines that say error:"
  grep -iE 'error|failed' "$log" | tail -25 | redact || true
  stop "Read the whole log on the Mac, $(hide "$log"), then fix the cause or ask the lead."
}

# --- Xcode -----------------------------------------------------------------------------------

# Finds the whole Xcode to use and checks it can build for an iPhone: DEVELOPER_DIR when it
# is set (CI pins one), else the one xcode-select names when it is a whole Xcode, else the
# App Store's /Applications/Xcode.app. No system setting is changed. Sets SDK. A dry run
# walks the same steps, saying each command.
SDK=""
xcode() {
  local dir=${DEVELOPER_DIR:-} from="DEVELOPER_DIR" least=""
  note "this must be a Mac: uname -s must say Darwin"
  if [ "$DRY" = 0 ] && [ "$(uname -s)" != Darwin ]; then
    stop "Run this on the Mac the iPhone is plugged into: it needs Xcode, which only a Mac has."
  fi
  run mkdir -p "$WORK"
  if [ -z "$dir" ]; then
    dir=$(ask '' xcode-select -p || true)
    from="xcode-select -p"
    case "$dir" in *.app/Contents/Developer) ;; *) dir="" ;; esac
  fi
  if [ -z "$dir" ]; then
    dir=/Applications/Xcode.app/Contents/Developer
    from="the App Store's place for it"
  fi
  if [ "$DRY" = 0 ] && [ ! -x "$dir/usr/bin/xcodebuild" ]; then
    stop "Install Xcode on this Mac from the App Store (search for Xcode, click Get), open it once, then run this again."
  fi
  note "export DEVELOPER_DIR=$dir ($from), for every command after this"
  export DEVELOPER_DIR=$dir
  if ! logged "$WORK/xcode.txt" xcodebuild -version; then explain "$WORK/xcode.txt"; fi
  if [ "$DRY" = 0 ]; then say "Xcode: $(head -1 "$WORK/xcode.txt") ($dir)"; fi
  if ! logged "$WORK/first-launch.txt" xcodebuild -checkFirstLaunchStatus; then
    if [ "$MODE" != prove ]; then
      stop "Open Xcode once on this Mac and let it install what it asks for (keep iOS ticked), then run this again."
    fi
    say "note: xcodebuild -checkFirstLaunchStatus says first-launch tasks are pending (the proof goes on: it builds nothing)"
  fi
  if ! SDK=$(ask '<iOS SDK version>' xcrun --sdk iphoneos --show-sdk-version); then
    stop "In Xcode, choose Xcode > Settings > Components and click Get next to iOS, wait until it is done, then run this again."
  fi
  least=$(setting ios/project.yml '    iOS')
  note "the iOS SDK must be at least the app's deployment target, iOS $least (project.yml)"
  if [ "$DRY" = 1 ]; then return 0; fi
  if [ "$(major "$SDK")" -lt "$(major "$least")" ]; then
    stop "This Mac's Xcode (iOS $SDK) is too old for the app (iOS $least): $UPDATE_XCODE"
  fi
  say "Xcode builds for iOS $SDK."
  # Apple gives an app both whole screens of an iPhone Duo only from this SDK on (README, "The
  # open Duo"): with an older one the app stands in a part of the open display.
  if [ "$(major "$SDK")" -lt 27 ] || { [ "$(major "$SDK")" -eq 27 ] && [ "$(minor "$SDK")" -lt 1 ]; }; then
    say "note: on an iPhone Duo the app fills both screens only when Xcode builds for iOS 27.1 or later: $UPDATE_XCODE"
  fi
}

# --- The phone -------------------------------------------------------------------------------

# pair: asks devicectl to pair with the phone, where this Xcode's devicectl can (the owner
# still taps Trust on the phone), giving it at most 60 seconds. 1 when it cannot or did not.
pair() {
  logged "$WORK/manage.txt" xcrun devicectl manage --help || true
  if ! grep -qE '^[[:space:]]+pair([[:space:]]|$)' "$WORK/manage.txt" 2>/dev/null; then return 1; fi
  say "the iPhone is not paired: asking devicectl to pair (tap Trust on the iPhone if it asks)"
  logged "$WORK/pair.txt" xcrun devicectl manage pair --device "$DEVICE_ID" --timeout 60
}

# Finds the one iPhone plugged in (or reachable) and checks it is trusted, paired, in
# Developer Mode and on an iOS this Xcode can build for. Reads Xcode's own list of devices
# (devicectl), as JSON in the private folder, deleted once read; the fields are read with
# plutil. Sets UDID (for xcodebuild), DEVICE_ID (for devicectl) and DEVICE_NAME (only to hide
# it). PAIRED_ONCE keeps it from asking devicectl to pair more than once.
PAIRED_ONCE=0
phone() {
  private
  local json="$PRIVATE/devices.json"
  if [ "$DRY" = 0 ]; then rm -f "$json"; fi
  if ! logged "$WORK/devices.txt" xcrun devicectl list devices --json-output "$json" || { [ "$DRY" = 0 ] && [ ! -s "$json" ]; }; then
    if grep -qi 'unable to find utility' "$WORK/devices.txt"; then
      stop "This Mac's Xcode is too old to talk to the iPhone: $UPDATE_XCODE"
    fi
    explain "$WORK/devices.txt"
  fi
  note "read the iPhone's pairing, Developer Mode, iOS version and ids from $json with plutil, then delete it"
  note "if the iPhone is not paired and this Xcode's devicectl can pair (xcrun devicectl manage --help): xcrun devicectl manage pair --device <phone> --timeout 60"
  if [ "$DRY" = 1 ]; then
    UDID='<phone udid>'
    DEVICE_ID='<phone identifier>'
    return 0
  fi
  field() { plutil -extract "$1" raw -o - "$json" 2>/dev/null || true; }
  # Whether a device is there is asked as json: Xcode 27.2's list holds nulls, which a property
  # list cannot, so plutil refuses to write such a device as xml.
  local i=0 found=0 wired=0 away=0 at="" chosen="" cabled="" platform="" reality="" kind="" tunnel=""
  while plutil -extract "result.devices.$i" json -o - "$json" >/dev/null 2>&1; do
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
    if [ "$(field "$at.connectionProperties.transportType")" = wired ]; then
      wired=$((wired + 1))
      cabled=$at
    fi
  done
  if [ "$i" -eq 0 ] && ! plutil -extract result.devices json -o - "$json" >/dev/null 2>&1; then
    stop "Xcode's list of devices could not be read: ask the lead (xcrun devicectl list devices on the Mac shows it)."
  fi
  if [ "$found" -eq 0 ]; then
    stop "$PLUG_IN"
  fi
  # The phone on the cable is the one meant; another that this Mac knows may answer over Wi-Fi.
  if [ "$wired" -gt 1 ]; then
    stop "More than one iPhone is plugged into this Mac: unplug the others so only the one to install on is left, then run this again."
  fi
  if [ "$wired" -eq 1 ]; then
    chosen=$cabled
  elif [ "$found" -gt 1 ]; then
    stop "This Mac reaches more than one iPhone over Wi-Fi and none by cable: plug the one to install on into the Mac, unlock it, then run this again."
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
  rm -f "$json"
  local others=""
  if [ "$away" -gt 0 ]; then others="; $away more iPhone(s) known to this Mac but not connected now"; fi
  say "the phone: ${model:-an iPhone} (${product:-model not read}), iOS ${ios:-not read}, pairing ${pairing:-not read}, Developer Mode ${mode:-not read}, connected by ${transport:-not read}$others"
  if [ -n "$pairing" ] && [ "$pairing" != paired ]; then
    if [ "$PAIRED_ONCE" = 0 ] && [ -n "$DEVICE_ID" ]; then
      PAIRED_ONCE=1
      if pair; then
        say "devicectl paired the iPhone; reading the list again"
        phone
        return 0
      fi
    fi
    stop "$PAIR"
  fi
  if [ -n "$mode" ] && [ "$mode" != enabled ]; then
    stop "$DEVELOPER_MODE"
  fi
  if [ -z "$UDID" ] || [ -z "$DEVICE_ID" ]; then
    stop "Unlock the iPhone and keep it plugged in, then run this again; if this stays, ask the lead (the phone's ids could not be read from Xcode's list of devices)."
  fi
  if [ -n "$ios" ]; then
    local least
    least=$(setting ios/project.yml '    iOS')
    if [ "$(major "$ios")" -lt "$(major "$least")" ]; then
      stop "The app needs iOS $least or newer and the iPhone has iOS $ios: on the iPhone, open Settings > General > Software Update and update it, then run this again."
    fi
    if [ "$(major "$ios")" -gt "$(major "$SDK")" ]; then
      stop "This Mac's Xcode (iOS $SDK) is older than the iPhone's iOS $ios: $UPDATE_XCODE"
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
# Xcode's own settings, which keep each signed-in Apple Account's teams with their id and
# whether they are free. Only those ids are taken; the accounts, names and every other value
# stay unread. The copy of the settings is made in the private folder and deleted at once.
TEAMS=""
free_teams() {
  private
  local settings="$PRIVATE/xcode-settings.plist"
  TEAMS=""
  if ! logged "$WORK/defaults.txt" defaults export com.apple.dt.Xcode "$settings" || { [ "$DRY" = 0 ] && [ ! -s "$settings" ]; }; then
    if [ "$DRY" = 0 ]; then rm -f "$settings"; fi
    return 0
  fi
  logged "$WORK/plutil.txt" plutil -convert xml1 "$settings" || true
  note "take the teamID of each team marked isFreeProvisioningTeam in $settings, then delete it"
  if [ "$DRY" = 1 ]; then
    TEAMS='<team>'
    return 0
  fi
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

# write_local <team> <identifier>: writes ios/Local.xcconfig, which App.xcconfig takes. It is
# written first under ios/out/phone/ (ignored, on the same disk), then moved into place, so
# an interrupted write never leaves a copy git would add.
write_local() {
  local temp="$WORK/Local.xcconfig.new"
  note "write $LOCAL by way of $temp: the team as SNOWLIGHT_TEAM, DEVELOPMENT_TEAM as a reference to it, SNOWLIGHT_APP_ID $2, automatic signing"
  if [ "$DRY" = 1 ]; then return 0; fi
  if ! { mkdir -p "$WORK" && cat > "$temp" <<EOF
// Written by ios/tools/phone.sh on the Mac that puts the app on the owner's iPhone (M6).
// Git ignores this file: never commit it. ios/App.xcconfig takes it. Delete it to start over.
SNOWLIGHT_TEAM = $1
DEVELOPMENT_TEAM = \$(SNOWLIGHT_TEAM)
SNOWLIGHT_APP_ID = $2
CODE_SIGN_STYLE = Automatic
EOF
  } || ! mv "$temp" "$LOCAL"; then
    stop "ios/Local.xcconfig could not be written on the Mac (is its disk full?): ask the lead."
  fi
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
    say "the team and the separate identifier: from $LOCAL"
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
    stop "$SIGN_IN"
  fi
  if [ "$count" -gt 1 ]; then
    stop "Xcode holds more than one free personal team: in Xcode > Settings > Apple Accounts, keep only your own Apple Account (select any other and click the minus button), then run this again."
  fi
  TEAM=$TEAMS
  PHONE_ID=$(phone_id "$TEAM")
  if [ "$1" = write ]; then
    write_local "$TEAM" "$PHONE_ID"
    say "found one free personal team in Xcode; wrote it to $LOCAL, with the separate identifier"
  else
    say "found one free personal team in Xcode (--check writes no settings file)"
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

# settings <file> [build settings...]: read_settings, stopping where Xcode does not answer.
settings() {
  read_settings "$@" || explain "$1"
}

# read_settings <file> [build settings...]: the identifier, the team and the signing style Xcode
# itself will build the app with for a phone, read back from -showBuildSettings into ID_SEEN,
# TEAM_SEEN and STYLE_SEEN. The build settings given (the proof's CODE_SIGNING_ALLOWED=NO)
# go on its command line, as a build's would.
ID_SEEN=""
TEAM_SEEN=""
STYLE_SEEN=""
read_settings() {
  local out=$1 line="" key="" value="" target=""
  shift
  ID_SEEN=""
  TEAM_SEEN=""
  STYLE_SEEN=""
  if ! logged "$out" xcodebuild -showBuildSettings -project "$PROJECT" -scheme Snowlight \
      -configuration "$CONFIG" -sdk iphoneos -derivedDataPath "$DD" -clonedSourcePackagesDirPath "$PACKAGES" ${1+"$@"}; then
    return 1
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

# check_settings <what is not done>: Xcode must say it will build the phone identifier with
# the owner's team before anything is built or opened; the real identifier, never.
check_settings() {
  settings "$WORK/settings.txt"
  if [ "$DRY" = 1 ]; then return 0; fi
  if [ "$ID_SEEN" != "$PHONE_ID" ] || [ "$ID_SEEN" = "$REAL_ID" ] || [ "$TEAM_SEEN" != "$TEAM" ]; then
    stop "The project does not take ios/Local.xcconfig (Xcode would build '$(hide "$ID_SEEN")' with team '$(hide "$TEAM_SEEN")'), so $1: ask the lead."
  fi
  say "Xcode will sign $(hide "$ID_SEEN") with the free personal team, never $REAL_ID."
}

# set_or_empty <value>: whether a team was given, never the team itself.
set_or_empty() { if [ -n "$1" ]; then printf 'set'; else printf 'empty'; fi; }

# --- The cached profile ----------------------------------------------------------------------

# profile_app <profile>: the identifier of the app a profile is for, with the team before it, as the
# profile's own entitlements say it; empty where it does not read. Read in the private folder and
# deleted at once.
profile_app() {
  local plist="$PRIVATE/cached.plist"
  rm -f "$plist"
  if security cms -D -i "$1" -o "$plist" </dev/null >/dev/null 2>&1; then
    plutil -extract Entitlements.application-identifier raw -o - "$plist" 2>/dev/null || true
  fi
  rm -f "$plist"
}

# fresh_profile: moves this app's own cached profiles into a dated folder beside Xcode's, so that
# Xcode makes a new one, good for a whole 7 days; and, where the form with the extensions is tried, theirs,
# which would else end days before the app's. This app's own are those whose identifier is the
# team and the separate identifier, letter for letter, the widget's the same with .widget after it and the
# live card's with .card; every other profile stays where it is, one for any app (*) too. The two places are Xcode 16's and
# later, and the one before it.
fresh_profile() {
  local place="" file="" app="" stamp="" aside="" to="" count=0 of_widget=0 also="" widget="" card="" what=""
  if [ "$WIDGET" = 1 ]; then widget="$PHONE_ID.widget"; card="$PHONE_ID.card"; also=", <team>.$widget or <team>.$card"; fi
  stamp=$(date '+%Y-%m-%d %H.%M.%S')
  private
  for place in "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles" "$HOME/Library/MobileDevice/Provisioning Profiles"; do
    aside="$place moved by Snowlight/$stamp"
    note "in '$place', move each profile that is for <team>.$PHONE_ID$also (security cms -D, then plutil, say so), and no other, into '$aside'"
    if [ "$DRY" = 1 ] || [ ! -d "$place" ]; then continue; fi
    count=0
    of_widget=0
    for file in "$place"/*.mobileprovision; do
      if [ ! -f "$file" ] || [ -L "$file" ]; then continue; fi
      app=$(profile_app "$file")
      if [ "$app" = "$TEAM.$PHONE_ID" ]; then what="this app's"
      elif [ -n "$widget" ] && [ "$app" = "$TEAM.$widget" ]; then what="the widget's"
      elif [ -n "$card" ] && [ "$app" = "$TEAM.$card" ]; then what="the live card's"
      else continue; fi
      to="$aside/${file##*/}"
      if ! mkdir -p "$aside" || [ -e "$to" ] || ! mv "$file" "$to"; then
        if [ "$what" = "this app's" ]; then
          say "note: this app's cached profile could not be moved aside, so the day this install stops opening may stay as it was."
        else
          say "note: $what cached profile could not be moved aside, so it may stop before the app."
        fi
        continue
      fi
      MOVED="$MOVED$file$TAB$to
"
      if [ "$what" = "this app's" ]; then MOVED_APP=1; count=$((count + 1)); else of_widget=$((of_widget + 1)); fi
    done
    if [ "$count" -gt 0 ]; then
      say "moved this app's own cached profile ($count) aside, so Xcode makes a new one for 7 days: $(hide "$aside")"
    fi
    if [ "$of_widget" -gt 0 ]; then
      say "moved the widget's and the live card's own cached profiles ($of_widget) aside, so neither stops before the app: $(hide "$aside")"
    fi
  done
  if [ "$DRY" = 0 ] && [ "$MOVED_APP" = 0 ]; then say "Xcode holds no cached profile of this app: it makes one."; fi
}

# --- Build, install, start -------------------------------------------------------------------

# profile_end <app or extension>: the end of the profile Xcode put in it, in seconds, into END_AT;
# empty where it cannot be read, and in a dry run.
END_AT=""
profile_end() {
  local profile="" end=""
  END_AT=""
  private
  profile="$PRIVATE/profile.plist"
  if logged "$WORK/profile.txt" security cms -D -i "$1/embedded.mobileprovision" -o "$profile"; then
    end=$(ask '<the day its profile ends>' plutil -extract ExpirationDate raw -o - "$profile" || true)
  fi
  if [ "$DRY" = 1 ]; then return 0; fi
  rm -f "$profile"
  END_AT=$(TZ=UTC date -j -f '%Y-%m-%dT%H:%M:%SZ' "$end" '+%s' 2>/dev/null || true)
}

# day_said <seconds>: that moment in the Mac's own time, as the owner reads it.
day_said() { date -r "$1" '+%A %B %e at %H:%M' 2>/dev/null | tr -s ' ' || true; }

# The day the install stops opening: the end of the profile Xcode put in the app, in the
# Mac's own time, or empty when it cannot be read; and whether that is a new profile's, 6 days off
# or more (a new one has 7). Each extension has a profile of its own, which Xcode may have had
# before where it could not be moved aside: WIDGET_EXPIRES is the widget's end where that is over an hour before the
# app's, else empty, and CARD_EXPIRES the live card's.
EXPIRES=""
FRESH=1
WIDGET_EXPIRES=""
CARD_EXPIRES=""
expiry() {
  local app_end="" parts="$1/PlugIns"
  EXPIRES=""
  FRESH=1
  WIDGET_EXPIRES=""
  CARD_EXPIRES=""
  profile_end "$1"
  app_end=$END_AT
  if [ -n "$app_end" ]; then
    EXPIRES=$(day_said "$app_end")
    if [ $((app_end - $(date '+%s'))) -lt $((6 * 86400)) ]; then FRESH=0; fi
  fi
  case "$1" in */dd-widget/*) ;; *) return 0 ;; esac
  profile_end "$parts/SnowlightWidget.appex"
  if [ -n "$app_end" ] && [ -n "$END_AT" ] && [ $((app_end - END_AT)) -gt 3600 ]; then
    WIDGET_EXPIRES=$(day_said "$END_AT")
  fi
  profile_end "$parts/SnowlightCard.appex"
  if [ -n "$app_end" ] && [ -n "$END_AT" ] && [ $((app_end - END_AT)) -gt 3600 ]; then
    CARD_EXPIRES=$(day_said "$END_AT")
  fi
}

# build_app <log>: the build for the phone, signed by Xcode with the free team.
build_app() {
  logged "$1" xcodebuild build -project "$PROJECT" -scheme Snowlight \
    -configuration "$CONFIG" -destination "platform=iOS,id=$UDID" -derivedDataPath "$DD" -clonedSourcePackagesDirPath "$PACKAGES" \
    -allowProvisioningUpdates -allowProvisioningDeviceRegistration
}

# has_card: whether the live card is in that form; the one line that names it may have been taken out of the project.
has_card() {
  grep -qxE '  - project-card\.yml' ios/project-widget.yml
}

# with_widget: the app with its two extensions in it, built, looked at and installed. 0 where it is on
# the phone. 1 where it is not, for whatever reason, said in WHY; it stops for nothing but a key this
# Mac does not let codesign use and a phone that is locked, which the app alone would meet too. Its
# project, its build folder and its logs are its own (PROJECT and DD below reach what it calls), so
# what it leaves behind is no part of the app built alone.
WHY=""
with_widget() {
  local PROJECT=$WIDGET_PROJECT DD="$WORK/dd-widget" log="$WORK/build-widget.log" appex="" built="" private_text=""
  WHY=""
  if ! logged "$WORK/generate-widget.txt" "$WORK/xcodegen/xcodegen/bin/xcodegen" generate --spec ios/project-widget.yml; then
    WHY="its project could not be made ($WORK/generate-widget.txt)"
    return 1
  fi
  if ! read_settings "$WORK/settings-widget.txt"; then
    WHY="Xcode does not read its project ($WORK/settings-widget.txt)"
    return 1
  fi
  if [ "$DRY" = 0 ] && { [ "$ID_SEEN" != "$PHONE_ID" ] || [ "$TEAM_SEEN" != "$TEAM" ]; }; then
    WHY="its project does not take $LOCAL"
    return 1
  fi
  if ! build_app "$log"; then
    if grep -qiE "$KEYCHAIN_WORDS" "$log"; then explain "$log"; fi
    # An account or a line that is not there says nothing of what Apple would answer.
    if grep -qiE "$ACCOUNT_WORDS" "$log"; then
      WHY="Apple was not asked, because Xcode could not use the Apple Account in it, so whether Apple signs it is still not known ($log)"
    elif grep -qiE "$NETWORK_WORDS" "$log"; then
      WHY="Apple was not asked, because the Mac did not get through to Apple, so whether Apple signs it is still not known ($log)"
    else
      WHY="Xcode did not build or sign it ($log)"
    fi
    grep -iE 'error:' "$log" | sort -u | head -4 | redact || true
    return 1
  fi
  if ! logged "$WORK/pin-widget.txt" pin_check "$PACKAGES"; then
    WHY="the map engine's package beside it is not the pinned one ($WORK/pin-widget.txt)"
    return 1
  fi
  APP="$DD/Build/Products/$CONFIG-iphoneos/Snowlight.app"
  appex="$APP/PlugIns/SnowlightWidget.appex"
  built=$(ask "$PHONE_ID" plutil -extract CFBundleIdentifier raw -o - "$APP/Info.plist" || true)
  if [ "$DRY" = 0 ] && [ "$built" != "$PHONE_ID" ]; then
    WHY="the app built with it has another identifier"
    return 1
  fi
  built=$(ask "$PHONE_ID.widget" plutil -extract CFBundleIdentifier raw -o - "$appex/Info.plist" || true)
  if [ "$DRY" = 0 ] && [ "$built" != "$PHONE_ID.widget" ]; then
    WHY="the widget is not in the app that was built, or has another identifier"
    return 1
  fi
  if has_card; then
    built=$(ask "$PHONE_ID.card" plutil -extract CFBundleIdentifier raw -o - "$APP/PlugIns/SnowlightCard.appex/Info.plist" || true)
    if [ "$DRY" = 0 ] && [ "$built" != "$PHONE_ID.card" ]; then
      WHY="the live card is not in the app that was built, or has another identifier"
      return 1
    fi
  fi
  # Without the app group the widgets never learn which school is picked: it is read back from what was signed.
  private
  private_text="$PRIVATE/signed.plist"
  for built in "$APP" "$appex"; do
    if ! logged "$WORK/signed.txt" codesign -d --entitlements "$private_text" --xml "$built" \
        || { [ "$DRY" = 0 ] && ! grep -qF "<string>group.$PHONE_ID</string>" "$private_text"; }; then
      if [ "$DRY" = 0 ]; then rm -f "$private_text"; fi
      WHY="it was signed without its app group"
      return 1
    fi
    if [ "$DRY" = 0 ]; then rm -f "$private_text"; fi
  done
  expiry "$APP"
  if ! logged "$WORK/install-widget.txt" xcrun devicectl device install app --device "$DEVICE_ID" "$APP"; then
    if grep -qiE "$LOCKED_WORDS" "$WORK/install-widget.txt"; then explain "$WORK/install-widget.txt"; fi
    WHY="the iPhone did not take it ($WORK/install-widget.txt)"
    grep -iE 'error|reason' "$WORK/install-widget.txt" | sort -u | head -4 | redact || true
    return 1
  fi
}

# FORM: which of the two forms is on the phone, the one plain line that says so; WITH: 1 where it is the one
# with the extensions.
FORM=""
WITH=0
# OLD_PROFILE: empty, or, where Xcode got no new profile and the app was built with the one it had, why
# and what to do about it, which the ending says last.
OLD_PROFILE=""

# why_old <log>: OLD_PROFILE from the log of the build that got no new profile.
why_old() {
  if grep -qiE "$ACCOUNT_WORDS" "$1"; then
    OLD_PROFILE="Xcode could not use the Apple Account in it. Until that is put right, no run can move the day. $SIGN_IN"
  elif grep -qiE "$NETWORK_WORDS" "$1"; then
    OLD_PROFILE="the Mac did not get through to Apple. When the Mac is online, run this again."
  else
    OLD_PROFILE="the reason is in $(hide "$1") on the Mac: its lines that say error are above. Ask the lead before that day."
  fi
}

# build_install: this app's cached profile moved aside, and its extensions'; the app with them tried; and
# where that did not come to the phone, the app alone: the build for the phone, the pin, the
# identifier and the profile's end read from the built app, then the install.
APP=""
build_install() {
  xcode
  phone
  team write
  generate
  check_settings "nothing was built"
  if [ "$DRY" = 0 ]; then
    say "building $CONFIG for the phone: about 10 minutes the first time (the map engine is fetched), a few after; as long again where the widget and the live card have to be left out. The raw logs: $WORK/build-widget.log and $WORK/build.log."
    say "if the Mac's screen asks to let codesign use a key, the owner types the Mac's password there and clicks Always Allow."
  fi
  fresh_profile
  if [ "$WIDGET" = 1 ]; then
    if with_widget; then
      INSTALLED=1
      WITH=1
      FORM="the app is on the iPhone WITH the Lock Screen's widgets: Apple signed them and the app group. Pick your school in the app, then hold the Lock Screen, tap Customize, tap under the clock and choose Snowlight."
      if has_card; then FORM="$FORM It has the live card too: open your school, tap Text a live update and pick who gets it."; fi
      if [ "$DRY" = 0 ]; then return 0; fi
      note "had that form not been built, signed or installed, the app alone would be, as follows"
      INSTALLED=0
      WITH=0
    else
      say "the live card and the widget are left out: $(hide "$WHY"). Building the app alone."
      FORM="the app is on the iPhone WITHOUT the live card and the widget: $(hide "$WHY"). The app itself is the same, but for the button Text a live update and the Lock Screen's widgets, which are not there."
    fi
  else
    FORM="the app is on the iPhone without the live card and the widget, as --no-widget asks."
  fi
  if ! build_app "$WORK/build.log"; then
    # No new profile could be had (Apple not reached, the account's session over). The one that was
    # moved aside may have days left: the new version of the app goes on the phone with it. The log of
    # the first build says why, so the second has a log of its own. (A log of codesign names the profile
    # it signs with: a key it could not use is no missing profile.)
    if [ "$MOVED_APP" = 0 ] || grep -qiE "$KEYCHAIN_WORDS" "$WORK/build.log" || ! grep -qiE "$PROFILE_WORDS" "$WORK/build.log"; then explain "$WORK/build.log"; fi
    why_old "$WORK/build.log"
    case "$WHY" in "Xcode did not build"*) FORM="$FORM The app alone got no new profile either, so this is no answer on the live card or the widget." ;; esac
    grep -iE 'error:' "$WORK/build.log" | sort -u | head -4 | redact || true
    put_back
    say "Xcode got no new profile: the one moved aside is back in its place, and the app is built with it."
    if ! build_app "$WORK/build-old-profile.log"; then explain "$WORK/build-old-profile.log"; fi
  fi
  if ! logged "$WORK/pin.txt" pin_check "$PACKAGES"; then
    sed 's/^::error:://' "$WORK/pin.txt" | while IFS= read -r line; do printf '%s\n' "$(hide "$line")"; done
    stop "The map engine's package is not the pinned one (tools/pin.sh), so nothing was installed: ask the lead."
  fi
  APP="$DD/Build/Products/$CONFIG-iphoneos/Snowlight.app"
  local built=""
  built=$(ask "$PHONE_ID" plutil -extract CFBundleIdentifier raw -o - "$APP/Info.plist" || true)
  if [ "$DRY" = 0 ] && { [ "$built" != "$PHONE_ID" ] || [ "$built" = "$REAL_ID" ]; }; then
    stop "The built app is '$(hide "$built")', not the phone identifier, so it was not installed: ask the lead."
  fi
  expiry "$APP"
  if ! logged "$WORK/install.txt" xcrun devicectl device install app --device "$DEVICE_ID" "$APP"; then
    explain "$WORK/install.txt"
  fi
  INSTALLED=1
}

# ending: which form is on the phone, the day the install stops opening, and how it is renewed; or,
# last, why this run could not renew it and what to do.
ending() {
  say "$FORM"
  if [ -n "$EXPIRES" ]; then
    say "a free Apple Account's install stops opening when its profile ends: $EXPIRES (this Mac's time)."
  else
    say "a free Apple Account's install stops opening 7 days after Xcode made its profile (its end could not be read from the app)."
  fi
  if [ -n "$WIDGET_EXPIRES" ]; then
    say "the widget has a profile of its own, which ends before the app's: $WIDGET_EXPIRES. The widget may stop then."
  fi
  if [ -n "$CARD_EXPIRES" ]; then
    say "the live card has a profile of its own, which ends before the app's: $CARD_EXPIRES. It may stop then."
  fi
  if [ -n "$OLD_PROFILE" ]; then
    if [ "$FRESH" = 0 ]; then say "this run did NOT move that day: the app is signed with the profile Xcode already had."; fi
    say "Xcode got no new profile when it asked: $OLD_PROFILE"
    return 0
  fi
  if [ "$FRESH" = 0 ]; then
    say "that is less than 7 days off: Xcode signed with a profile it already had. Run this again before that day."
  fi
  say "each run asks Xcode for a new profile, for 7 days from then: before that day, plug the phone in, unlock it and run this again."
}

# on_phone: the app is on the phone and was not seen to run: which form of it and until when is said now, and
# from here every end is 3. Where that form has the extensions, they may be why: no phone has tried them yet.
on_phone() {
  STOPS=3
  if [ "$WITH" = 1 ]; then
    AFTER=" If the app still does not open, run this again with --no-widget: that puts the app alone on the phone."
  fi
  ending
}

# not_started <log>: the app is on the phone and did not start. Where the cause is the
# owner's to fix on the phone (it was locked, or its developer is not trusted yet), says what
# to tap; any other cause is explained as a failure is. Both end with 3.
not_started() {
  local sentence=""
  if grep -qiE "$LOCKED_WORDS" "$1"; then
    sentence="Unlock the iPhone and tap the Snowlight icon."
  elif grep -qiE "$UNTRUSTED_WORDS" "$1"; then
    sentence="$TRUST_DEVELOPER, then tap the Snowlight icon."
  fi
  on_phone
  if [ -z "$sentence" ]; then explain "$1"; fi
  printf '\nphone: installed, not started. %s Opening it once also moves the reminder to the day of this install, if you set one in Settings.%s\n' "$sentence" "$AFTER"
  exit "$STOPS"
}

# --- The modes ---------------------------------------------------------------------------------

install_mode() {
  build_install
  if ! logged "$WORK/launch.txt" xcrun devicectl device process launch --device "$DEVICE_ID" \
      --terminate-existing "$PHONE_ID"; then
    not_started "$WORK/launch.txt"
  fi
  if [ "$DRY" = 1 ]; then
    say "dry run: every command above was said and none was run."
    return 0
  fi
  say "done: Snowlight ($CONFIG) is on the iPhone and started."
  ending
}

# --geometry: the Debug app, installed and started as the picture tour starts it, with its
# console read for 30 seconds: the lines the app writes about its window (the closed Duo's
# real width, Tour/TourGeometry.swift) and its hinge. The tour keeps the Outside screen layout
# the owner chose (tour.outside kept) and sets the look back to System, as a fresh install has
# it.
geometry_mode() {
  local log="$WORK/geometry.txt" waited=0
  build_install
  printf '+ %s > %s (stopped after 30 s)\n' "$(shown xcrun devicectl device process launch --console --device "$DEVICE_ID" --terminate-existing "$PHONE_ID" -tour.name phone -tour.screen myschool -tour.outside kept)" "$log" >&3
  if [ "$DRY" = 1 ]; then
    note "print the lines of $log that start tour: geometry: or tour: hinge:"
    say "dry run: every command above was said and none was run."
    return 0
  fi
  xcrun devicectl device process launch --console --device "$DEVICE_ID" --terminate-existing "$PHONE_ID" \
    -tour.name phone -tour.screen myschool -tour.outside kept </dev/null >"$log" 2>&1 &
  CONSOLE_PID=$!
  while [ "$waited" -lt 30 ] && kill -0 "$CONSOLE_PID" 2>/dev/null; do
    sleep 1
    waited=$((waited + 1))
  done
  kill "$CONSOLE_PID" 2>/dev/null || true
  wait "$CONSOLE_PID" 2>/dev/null || true
  CONSOLE_PID=""
  if ! grep -q 'tour: geometry:' "$log"; then
    if grep -qiE "$LOCKED_WORDS|$UNTRUSTED_WORDS" "$log"; then not_started "$log"; fi
    on_phone
    echo "phone: the app wrote no geometry line in 30 seconds. The lines that say error:"
    grep -iE 'error|failed' "$log" | tail -25 | redact || true
    stop "Read the whole log on the Mac, $log, then ask the lead."
  fi
  say "what the app measured on the phone (window and safe area in points, size classes, the system's bars; the hinge):"
  grep -E 'tour: (geometry|hinge):' "$log" | redact
  ending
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
  check_settings "Xcode was not opened"
  run open -a "${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}/../.." "$PROJECT"
  say "in Xcode: choose the iPhone at the top of the window, then press Run (the triangle). Leave Signing & Capabilities as they are: the team and the identifier come from $LOCAL."
  if [ "$DRY" = 1 ]; then say "dry run: every command above was said and none was run."; fi
}

# CI (the macos-26 app job, after its build): proves the path of the settings file on real
# Xcode, unsigned, with no account and no phone. Without ios/Local.xcconfig the app is
# com.snowlightmap.app with no team where signing is off, as every CI build has it, and never
# that where Xcode may sign; with a throwaway one whose team is empty, the app takes its
# identifier and signing style and still has no team. The throwaway file is removed.
prove_mode() {
  xcode
  if [ -e "$LOCAL" ]; then
    stop "$LOCAL is here, and this proof would overwrite it: run the proof only where there is none (CI)."
  fi
  if [ ! -d "$PROJECT" ]; then
    stop "Make the project first (XcodeGen), as the workflow does, then run this again."
  fi
  settings "$WORK/settings-ci.txt" CODE_SIGNING_ALLOWED=NO
  say "without $LOCAL, signing off as in every CI build: identifier '$ID_SEEN', team $(set_or_empty "$TEAM_SEEN"), signing style '$STYLE_SEEN'"
  if [ "$ID_SEEN" != "$REAL_ID" ] || [ -n "$TEAM_SEEN" ]; then
    stop "Without $LOCAL, signing off, the app must be $REAL_ID with no team: the settings file changed what CI builds."
  fi
  settings "$WORK/settings-signing.txt"
  say "without $LOCAL, where Xcode may sign: identifier '$ID_SEEN', team $(set_or_empty "$TEAM_SEEN")"
  if [ "$ID_SEEN" = "$REAL_ID" ] || [ -n "$TEAM_SEEN" ]; then
    stop "Without $LOCAL, where Xcode may sign, the app must not be $REAL_ID and must have no team: App.xcconfig gives the real identifier where it may be signed."
  fi
  PROVE_LOCAL=1
  write_local "" "$PROOF_ID"
  settings "$WORK/settings-with.txt"
  rm -f "$LOCAL"
  PROVE_LOCAL=0
  say "with a throwaway $LOCAL (team empty): identifier '$ID_SEEN', team $(set_or_empty "$TEAM_SEEN"), signing style '$STYLE_SEEN'"
  if [ "$ID_SEEN" != "$PROOF_ID" ] || [ -n "$TEAM_SEEN" ] || [ "$STYLE_SEEN" != Automatic ]; then
    stop "With $LOCAL the app must be $PROOF_ID, with no team and automatic signing: the include does not reach the app."
  fi
  if [ -e "$LOCAL" ]; then stop "The throwaway $LOCAL was not removed."; fi
  say "proved: App.xcconfig takes $LOCAL where it exists, changes nothing CI builds where it does not, and gives the real identifier only where signing is off."
}

case "$MODE" in
  install) install_mode ;;
  check) check_mode ;;
  open) open_mode ;;
  geometry) geometry_mode ;;
  prove) prove_mode ;;
esac
