# shellcheck shell=bash
# iOS's own notices over a picture, shared by the scripts that take pictures (tools/tour.sh, tools/duo.sh).
# tools/notice.mjs finds one and says how. Sourced, never run by itself; UDID is the simulator's.
#
# No setting that keeps "Ready for Apple Intelligence" away is known to work on a simulator, and simctl has no word
# for a Focus or for one sender's notices, so none is written. A notice goes by itself after some seconds, so the
# picture is taken again until it has; the picture's own checks then judge what was taken last, as ever.
NOTICE_ASKED=0
NOTICE_NODE=yes
NOTICE_TRIES=8
# without_notice <picture> <name> <command...>: where a notice stands over <picture>, says so and runs <command>,
# which takes <picture> again, every 3 s, eight times at most (after one that stayed for all eight, once, so that no
# tour loses its time here); and once more 2 s after it is gone, when nothing of its shadow is left. Never a failure
# of its own: a picture that keeps its notice is said, and its points judge it.
without_notice() {
  local shot=$1 name=$2 tries=0 said found
  shift 2
  if [ "$NOTICE_NODE" = no ]; then return 0; fi
  if ! command -v node >/dev/null 2>&1; then
    NOTICE_NODE=no
    echo "::warning::There is no node on this image, so no picture is looked at for a notice of iOS's own (tools/notice.mjs)."
    return 0
  fi
  while true; do
    said=0
    found=$(node "$(dirname "$0")/notice.mjs" "$shot") || said=$?
    if [ "$said" -eq 0 ]; then break; fi
    if [ "$said" -ne 10 ]; then
      echo "::warning::'$name' was not looked at for a notice of iOS's own: $found"
      return 0
    fi
    echo "$found"
    if [ $tries -ge $NOTICE_TRIES ]; then
      NOTICE_TRIES=1
      echo "::warning::iOS's own notice still stands over '$name' after $tries tries: the last picture is kept with it."
      break
    fi
    tries=$((tries + 1))
    echo "::notice::iOS laid a notice of its own over '$name': the picture is taken again in 3 s (try $tries)."
    sleep 3
    "$@" || echo "'$name' could not be taken again (try $tries)"
  done
  if [ $tries -eq 0 ]; then return 0; fi
  if [ "$said" -eq 0 ]; then
    sleep 2
    "$@" || echo "'$name' could not be taken once more; the one before it is kept"
    echo "[$SECONDS s] iOS's notice has gone from '$name' (after $tries): the picture kept is one without it"
  fi
  # Once a run, what the system says of it: who sent it, for whoever looks for a setting. Printed, never judged.
  if [ $NOTICE_ASKED -eq 0 ]; then
    NOTICE_ASKED=1
    echo "--- what SpringBoard says of the notice (the last 12 lines)"
    perl -e 'alarm shift; exec @ARGV or die "exec failed: $!\n"' 40 \
      xcrun simctl spawn "$UDID" log show --last 2m --style compact \
      --predicate 'process == "SpringBoard" AND (eventMessage CONTAINS[c] "banner" OR eventMessage CONTAINS[c] "notification request")' \
      2>/dev/null | cut -c1-400 | tail -12 || true
  fi
  return 0
}
