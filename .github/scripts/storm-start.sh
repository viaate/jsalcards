#!/usr/bin/env bash
# The storm watch (docs/social.md "Storm reports (after the unlock)", docs/live.md "The
# reader"): live-read.yml's reader job runs it in the background beside cross-start.sh and
# starts social-post.yml by workflow_dispatch, the only way a storm report can post on time
# (the schedule's runs come hours late).
#
#   storm-start.sh               one check
#   storm-start.sh EVERY LIMIT [FIRST]  a check every EVERY seconds (the first one FIRST
#                                seconds on, EVERY when not given) until LIMIT seconds have
#                                passed or $STORM_START_STOP exists
#   storm-start.sh window EPOCH...  prints morning, evening or none for each instant (tests)
#   storm-start.sh chance-window EPOCH...  prints chance or none for each instant (tests)
#
# A check:
# 1. Window. Morning while any of the seven US clocks (America/New_York, America/Chicago,
#    America/Denver, America/Phoenix, America/Los_Angeles, America/Anchorage,
#    Pacific/Honolulu) reads 05:30 up to 09:30, evening while any reads 19:00 up to 21:30
#    (TZ=<zone> date: the zone database decides daylight time). A queue slot
#    ($STORM_START_SLOTS, none given now: the queued posts are off) is due for 30 minutes from
#    its minute. Neither: no call at all.
# 2. Lock. web/index.html on the default branch, read raw through the contents API into a
#    count of "lock-form" and of the Snowlight page's own marker, its theme list
#    (id="sl-themes", an element only web/index.html has), in a pipe (never printed or
#    kept). A lock count above 0, no marker (any other HTML, an answer that is not the raw
#    page), an HTTP error or an empty page counts as locked: nothing starts, neither a storm
#    run nor a queue run.
# 3. Rows (a window only). live/closings.json from the live host (20 seconds): rows with
#    status closed, delayed or remote on days on or after Honolulu's date (morning) or after
#    it (evening). A storm run is wanted at 10 rows or more.
# 4. Runs. social-post.yml's newest 30 runs on this branch, one call. A run queued (30 minutes
#    or less: older is stranded, as in cross-start.sh), in progress, waiting, requested or
#    pending blocks every start. A queue run starts only when no push or dispatched
#    social-post run that may post the queue (any but one named "social-post storm", the
#    workflow's run-name for a storm dispatch) was created since 60 minutes before the slot,
#    and no scheduled run since the slot itself (a scheduled run created before the slot is
#    another slot's late run: it never holds this slot's start); a storm run only when no
#    workflow_dispatch run was
#    created in the last 40 minutes and this watch dispatched none in the last 40 (its stamp
#    in RUNNER_TEMP, written before the dispatch). The queue's slot goes first.
#    A chance run (named "social-post chance") never counts for a storm or queue run: not as
#    active, not as the last dispatch.
# 5. The workflow must read as active (disabled, or a state that cannot be read: one
#    ::notice:: per watch, nothing starts), then one dispatch with `kind` storm, chance or queue.
# Chance runs (docs/social.md "Chance posts"). Only while social/facts.md of this checkout holds
# one CHANCE_POSTS line and it says on; else their window counts as closed and no call is made
# for them. Their window: any of the five lower-48 clocks reads 16:00 up to 18:30. Past the lock,
# predictions/latest.json from the live host: a run is wanted when a district has a chance of
# 50% or more, as the page rounds, for Los Angeles' tomorrow. A queue run and a storm run that may
# start go first; then it starts when no social-post run is active, no chance run was created in
# the last 80 minutes, and this watch dispatched none in the last 80.
# One plain line a check; an HTTP error is one ::notice::; it always exits 0. GITHUB_TOKEN is
# the reader job's token (actions: write, contents: read).
set -u

temp="${RUNNER_TEMP:-/tmp}"
api="${GITHUB_API_URL:-https://api.github.com}/repos/${GITHUB_REPOSITORY:-}"
flow="$api/actions/workflows/social-post.yml"
branch="${GITHUB_REF_NAME:-}"
live="${STORM_LIVE_ROOT:-https://viaate.github.io/snowlight-live/v1/}"
zones="America/New_York America/Chicago America/Denver America/Phoenix America/Los_Angeles America/Anchorage Pacific/Honolulu"
# The queue slots, in minutes of the UTC day; none while the queue is off (QUEUE_POSTS = off in
# social/facts.md; storm and chance runs need none). 13:07, 17:37 and 00:41 UTC are "787 1057 41".
slots="${STORM_START_SLOTS:-}"
stamp="$temp/storm-start.dispatched"
again=2400    # no second storm dispatch sooner than 40 minutes
stranded=1800 # a run queued this long has never started
before=3600   # a queue run only when no run was created since an hour before the slot
off="$temp/storm-start.off"
min_rows=10
lower48="America/New_York America/Chicago America/Denver America/Phoenix America/Los_Angeles"
facts="${STORM_START_FACTS:-$(dirname "$0")/../../social/facts.md}"
chance_stamp="$temp/storm-start.chance"
chance_again=4800 # no second chance dispatch sooner than 80 minutes

window() {
  local at="$1" zone clock kind=none
  for zone in $zones; do
    clock=$(TZ="$zone" date -d "@$at" +%H%M) || continue
    clock=$((10#$clock))
    if [ "$clock" -ge 530 ] && [ "$clock" -lt 930 ]; then
      echo morning
      return 0
    fi
    if [ "$clock" -ge 1900 ] && [ "$clock" -lt 2130 ]; then kind=evening; fi
  done
  echo "$kind"
}

chance_window() {
  local at="$1" zone clock
  for zone in $lower48; do
    clock=$(TZ="$zone" date -d "@$at" +%H%M) || continue
    clock=$((10#$clock))
    if [ "$clock" -ge 1600 ] && [ "$clock" -lt 1830 ]; then
      echo chance
      return 0
    fi
  done
  echo none
}

# Whether the facts file switches chance posts on: one CHANCE_POSTS line, saying on.
chance_on() {
  local said
  said=$(sed -nE 's/^CHANCE_POSTS[ \t]*=[ \t]*([^[:space:]]+)[ \t]*$/\1/p' "$facts" 2>/dev/null) || return 1
  [ "${said,,}" = on ]
}

# The seconds since the instant a stamp file holds; since 1970 when it holds none.
since_stamp() {
  local when
  when=$(tr -d '[:space:]' 2>/dev/null < "$1" || true)
  case "$when" in '' | *[!0-9]*) when=0 ;; esac
  echo "$((now - when))"
}

# The minutes since the queue slot now falls in (0 to 29), or nothing.
slot_since() {
  local at="$1" minute slot since
  minute=$(((at % 86400) / 60))
  for slot in $slots; do
    since=$(((minute - slot + 1440) % 1440))
    if [ "$since" -lt 30 ]; then
      echo "$since"
      return 0
    fi
  done
}

auth=(-H "Authorization: Bearer ${GITHUB_TOKEN:-}" -H "Accept: application/vnd.github+json")

dispatch() {
  local kind="$1" seen="$2" code state answer="$temp/storm-start.json"
  code=$(curl -sS --max-time 20 -o "$answer" -w '%{http_code}' "${auth[@]}" "$flow" 2>/dev/null) || code=000
  state=""
  if [ "$code" = 200 ]; then
    state=$(jq -r '.state // empty | select(test("^[a-z_]{1,40}$"))' "$answer" 2>/dev/null) || state=""
  fi
  rm -f "$answer"
  if [ -z "$state" ]; then state="unreadable (HTTP $code)"; fi
  if [ "$state" != active ]; then
    if [ -e "$off" ]; then
      echo "storm-start: $seen: social-post is $state: nothing starts"
    else
      : > "$off"
      echo "::notice::storm-start: $seen: social-post is $state: nothing starts"
    fi
    return 0
  fi
  if [ "$kind" = storm ]; then echo "$now" > "$stamp"; fi
  if [ "$kind" = chance ]; then echo "$now" > "$chance_stamp"; fi
  if [ "$kind" = queue ]; then echo "$now" > "$temp/storm-start.queue-$queue_key"; fi
  local body
  body=$(jq -cn --arg ref "$branch" --arg kind "$kind" '{ref: $ref, inputs: {kind: $kind}}')
  code=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X POST "${auth[@]}" \
    -d "$body" "$flow/dispatches" 2>/dev/null) || code=000
  if [ "$code" = 204 ]; then
    echo "storm-start: $seen: dispatched $kind (HTTP 204)"
  else
    echo "::notice::storm-start: $seen: the $kind dispatch answered HTTP $code"
  fi
}

check() {
  now="${STORM_START_NOW:-$(date -u +%s)}"
  local part since hopes=none
  part=$(window "$now")
  if chance_on; then hopes=$(chance_window "$now"); fi
  since=$(slot_since "$now")
  queue_key=$(((now - ${since:-0} * 60) / 60))
  if [ "$part" = none ] && [ -z "$since" ] && [ "$hopes" = none ]; then
    echo "storm-start: outside the windows: nothing to check"
    return 0
  fi
  local seen="$part"
  if [ -n "$since" ]; then seen="$seen, queue slot +${since} min"; fi
  if [ "$hopes" = chance ]; then seen="$seen, chance window"; fi
  # 2. The lock, counted in a pipe: the page is never printed or kept.
  local counted locks bytes marks
  counted=$(set -o pipefail; curl -sS -f --max-time 20 \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" -H "Accept: application/vnd.github.raw" \
    "$api/contents/web/index.html?ref=$branch" 2>/dev/null \
    | awk '{ n += gsub(/lock-form/, ""); b += length($0) + 1
        m += gsub(/id="sl-themes"/, "") } END { print n + 0, b + 0, m + 0 }') || counted=""
  read -r locks bytes marks <<< "$counted"
  case "$locks$bytes$marks" in '' | *[!0-9]*) locks="" ;; esac
  if [ -z "$locks" ]; then
    echo "::notice::storm-start: $seen: the page could not be read: counted as locked, nothing starts"
    return 0
  fi
  if [ "$bytes" -eq 0 ] || [ "$marks" -eq 0 ] || [ "$locks" -gt 0 ]; then
    echo "storm-start: $seen: locked: nothing starts"
    return 0
  fi
  # 3. The rows on the live host.
  local rows=0 wanted=false code answer="$temp/storm-start-closings.json"
  if [ "$part" != none ]; then
    local today
    today=$(TZ=Pacific/Honolulu date -d "@$now" +%F)
    code=$(curl -sS --max-time 20 -o "$answer" -w '%{http_code}' "${live}live/closings.json" 2>/dev/null) || code=000
    if [ "$code" = 200 ]; then
      rows=$(jq -r --arg day "$today" --arg part "$part" '
        [.days[] | select(if $part == "morning" then .day >= $day else .day > $day end)
          | .statuses[] | select(. >= 0 and . <= 2)] | length' "$answer" 2>/dev/null) || rows=""
    else
      rows=""
    fi
    rm -f "$answer"
    case "$rows" in '' | *[!0-9]*)
      echo "::notice::storm-start: $seen: lock 0: the closings could not be read (HTTP $code)"
      rows=0
      ;;
    esac
    if [ "$rows" -ge "$min_rows" ]; then wanted=true; fi
  fi
  # 3b. The chances on the live host.
  local high="" hoped=false
  if [ "$hopes" = chance ]; then
    local next
    next=$(TZ=America/Los_Angeles date -d "$(TZ=America/Los_Angeles date -d "@$now" +%F) +1 day" +%F)
    answer="$temp/storm-start-chances.json"
    code=$(curl -sS --compressed --max-time 20 -o "$answer" -w '%{http_code}' \
      "${live}predictions/latest.json" 2>/dev/null) || code=000
    if [ "$code" = 200 ]; then
      high=$(jq -r --arg day "$next" '(.days | index($day)) as $n
        | if $n == null then 0 else [.districts[].days[$n]
          | select(.state == "forecast" and ((.p_no_school * 100 + 0.5) | floor) >= 50)]
          | length end' "$answer" 2>/dev/null) || high=""
    fi
    rm -f "$answer"
    case "$high" in '' | *[!0-9]*)
      echo "::notice::storm-start: $seen: lock 0: the chances could not be read (HTTP $code)"
      high=0
      ;;
    esac
    if [ "$high" -gt 0 ]; then hoped=true; fi
  fi
  seen="$seen: lock 0, rows $rows"
  if [ "$hopes" = chance ]; then seen="$seen, districts at 50% or more $high"; fi
  if [ "$wanted" = false ] && [ "$hoped" = false ] && [ -z "$since" ]; then
    echo "storm-start: $seen: nothing starts"
    return 0
  fi
  # 4. The runs.
  answer="$temp/storm-start-runs.json"
  code=$(curl -sS --max-time 20 -o "$answer" -w '%{http_code}' -G "${auth[@]}" \
    --data-urlencode "branch=$branch" --data-urlencode "per_page=30" "$flow/runs" 2>/dev/null) || code=000
  local verdict=""
  if [ "$code" = 200 ]; then
    verdict=$(jq -r --argjson now "$now" --argjson stranded "$stranded" '
      def at: sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601;
      [.workflow_runs[] | {status, event, title: (.display_title // ""), created: (.created_at | at)}]
      | map(. + {active: ((.status | IN("queued", "in_progress", "waiting", "requested", "pending"))
          and ((.status != "queued") or (($now - .created) <= $stranded)))})
      | map(select(.title == "social-post chance")) as $chances
      | map(select(.title != "social-post chance"))
      | (map(select(.active)) | length) as $active
      | ((map(select(.title != "social-post storm" and .event != "schedule") | .created) | max) // 0) as $newest
      | ((map(select(.event == "schedule") | .created) | max) // 0) as $scheduled
      | ((map(select(.event == "workflow_dispatch") | .created) | max) // 0) as $sent
      | ($chances | map(select(.active)) | length) as $hoping
      | (($chances | map(.created) | max) // 0) as $told
      | "\($active) \($now - $newest) \($now - $sent) \($now - $scheduled) \($hoping) \($now - $told)"' "$answer" 2>/dev/null) || verdict=""
  fi
  rm -f "$answer"
  local active newest sent scheduled hoping told
  read -r active newest sent scheduled hoping told <<< "$verdict"
  case "$active$newest$sent$scheduled$hoping$told" in '' | *[!0-9-]*)
    echo "::notice::storm-start: $seen: the social-post runs could not be listed (HTTP $code): nothing starts"
    return 0
    ;;
  esac
  if [ "$active" -gt 0 ]; then
    echo "storm-start: $seen: a social-post run is active: nothing starts"
    return 0
  fi
  if [ -n "$since" ]; then
    if [ "$newest" -le $((since * 60 + before)) ]; then
      seen="$seen, a run was created $((newest / 60)) min ago"
    elif [ "$scheduled" -le $((since * 60 + now % 60 + 60)) ]; then
      seen="$seen, the slot's scheduled run came $((scheduled / 60)) min ago"
    elif [ -e "$temp/storm-start.queue-$queue_key" ]; then
      seen="$seen, this slot was dispatched"
    else
      dispatch queue "$seen"
      return 0
    fi
  fi
  local held="" ago
  if [ "$wanted" = true ]; then
    ago=$(since_stamp "$stamp")
    if [ "$sent" -lt "$again" ]; then
      held="a run was dispatched $((sent / 60)) min ago, no storm run before 40 min"
    elif [ "$ago" -lt "$again" ]; then
      held="this watch dispatched $((ago / 60)) min ago, no storm run before 40 min"
    else
      dispatch storm "$seen"
      return 0
    fi
  fi
  if [ "$hoped" = false ]; then
    echo "storm-start: $seen: ${held:-nothing starts}"
    return 0
  fi
  if [ -n "$held" ]; then seen="$seen: $held"; fi
  ago=$(since_stamp "$chance_stamp")
  if [ "$hoping" -gt 0 ]; then
    echo "storm-start: $seen: a chance run is active: nothing starts"
  elif [ "$told" -lt "$chance_again" ]; then
    echo "storm-start: $seen: a chance run was created $((told / 60)) min ago, none before 80 min"
  elif [ "$ago" -lt "$chance_again" ]; then
    echo "storm-start: $seen: this watch dispatched a chance run $((ago / 60)) min ago, none before 80 min"
  else
    dispatch chance "$seen"
  fi
  return 0
}

if [ "$#" -ge 2 ] && { [ "$1" = window ] || [ "$1" = chance-window ]; }; then
  asked="${1/-/_}"
  shift
  for at in "$@"; do
    case "$at" in '' | *[!0-9]*) echo "usage: storm-start.sh window EPOCH..." >&2; exit 2 ;; esac
    "$asked" "$at"
  done
  exit 0
fi
if [ "$#" -eq 0 ]; then
  check
  exit 0
fi
if [ "$#" -ne 2 ] && [ "$#" -ne 3 ]; then
  echo "usage: storm-start.sh [EVERY LIMIT [FIRST] | window EPOCH]" >&2
  exit 2
fi
every="$1"
limit="$2"
first="${3:-$1}"
case "$every$limit$first" in '' | *[!0-9]*)
  echo "usage: storm-start.sh [EVERY LIMIT [FIRST] | window EPOCH]" >&2
  exit 2
  ;;
esac
stop="${STORM_START_STOP:-$temp/storm-start.stop}"
wait_for="$first"
while [ "$((SECONDS + wait_for))" -le "$limit" ]; do
  sleep "$wait_for"
  wait_for="$every"
  if [ -e "$stop" ]; then break; fi
  check
done
exit 0
