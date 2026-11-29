#!/usr/bin/env bash
# Start the other live loop when it is dead (docs/live.md "The reader", docs/flights.md "The
# live loop"). live-read.yml's reader job watches flights-live.yml and flights-live.yml's
# `live` job watches live-read.yml; a loop never starts its own workflow here.
#
#   cross-start.sh OTHER_WORKFLOW_FILE              one check
#   cross-start.sh OTHER_WORKFLOW_FILE EVERY LIMIT  a check every EVERY seconds (the first one
#                                                   EVERY seconds on) until LIMIT seconds have
#                                                   passed or the file $CROSS_START_STOP exists
#
# A check lists the other workflow's newest 100 runs on this branch (GITHUB_REF_NAME: both jobs
# run on the default branch only), one call: 100, not fewer, because the owner's timer starts a
# flights-live run every 5 minutes that its `check` job ends in seconds, so 20 runs reach back
# only about 100 minutes and the running loop falls out of the list (100 reach back about 8 hours
# while the timer runs, past either loop job's 345-minute timeout; flights-live's own `check` job
# lists 100 for the same reason). Rare case: a flights-live push run (its `check` job never ends a
# push) can wait hours in the concurrency group before its loop starts, so its run can leave the
# list while it still loops; a check then reads no active run and may start one extra flights-live
# run, which that run's `check` job ends in seconds. A run queued, in_progress, waiting, requested
# or pending is active, except one queued for more than 30 minutes (GitHub can strand a run in
# "queued"). With no run active, the run that ended last decides (a stranded run counts as ended
# at its creation): not the newest created, because flights-live's `check` job ends a start in
# seconds while a loop runs, and that quick success must not stand for the loop. The other loop is
# dead only when that run ended 10 minutes ago or more with failure, timed_out, startup_failure or
# success, or is a stranded run. A cancel (or skipped) is a person's stop and starts nothing; a
# run cut by its job's timeout-minutes also ends cancelled, so it starts nothing here either (the
# schedule or the timer restarts it). Any other conclusion, or a run not completed, starts
# nothing. A stranded run that ended last starts nothing either when 2 or more stranded runs are
# listed: GitHub is then stranding new runs, and one more dispatch would only queue one more (one
# ::notice:: per watch), so a queue fault adds at most one stuck run while an earlier stranded run
# is still listed.
#
# On dead, one dispatch with `ref` alone (no input: live-read's mode comes from LIVE_PUBLISH,
# flights-live's check job runs in full), unless that workflow is not active (read from the
# workflow itself just before: disabled starts nothing, one ::notice:: per watch), a run of it
# was dispatched (by anyone: a successor, a watch, the owner) less than 30 minutes ago, or this
# watch dispatched it less than 30 minutes ago (the time is kept in RUNNER_TEMP, written before
# the dispatch, so a dispatch that failed is not tried again sooner either). The first two
# hold across the watching loop's own hand-offs; the last only within one run of it. Every
# outcome is one line of codes and counts; an HTTP error or an unreadable answer is one
# ::notice:: line. It always exits 0. GITHUB_TOKEN is the job's token (actions: write).
set -u

if [ "$#" -ne 1 ] && [ "$#" -ne 3 ]; then
  echo "usage: cross-start.sh OTHER_WORKFLOW_FILE [EVERY LIMIT]" >&2
  exit 2
fi
other="$1"
name="${other%.yml}"
temp="${RUNNER_TEMP:-/tmp}"
stamp="$temp/cross-start-$name.dispatched"
api="${GITHUB_API_URL:-https://api.github.com}/repos/${GITHUB_REPOSITORY:-}/actions/workflows/$other"
branch="${GITHUB_REF_NAME:-}"
quiet=600   # a dead loop's last run ended this long ago at least
stranded=1800 # a run queued this long has never started
again=1800  # no second dispatch of the same workflow sooner than this
answer="$temp/cross-start-$name.json"
off="$temp/cross-start-$name.off" # the not-active notice was given
pile="$temp/cross-start-$name.pile" # the stranded-runs notice was given

check() {
  local now code verdict when
  now=$(date -u +%s)
  code=$(curl -sS --max-time 20 -o "$answer" -w '%{http_code}' -G \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" -H "Accept: application/vnd.github+json" \
    --data-urlencode "branch=$branch" --data-urlencode "per_page=100" \
    "$api/runs" 2>/dev/null) || code=000
  if [ "$code" != 200 ]; then
    rm -f "$answer"
    echo "::notice::cross-start: $name: the runs could not be listed (HTTP $code): nothing starts"
    return 0
  fi
  # one line: "active <counts>", "none", "open <status>", "stranded <count> <minutes since it
  # was created> <sent>" or "ended <conclusion> <minutes since it ended> <sent>", where <sent>
  # is the minutes since the newest workflow_dispatch run was created, or "-", and <count> is
  # the number of stranded runs listed
  verdict=$(jq -r --argjson now "$now" --argjson stranded "$stranded" '
    def at: sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601;
    def ago: (($now - .) / 60) | floor;
    [.workflow_runs[] | {status, conclusion, event,
      created: (.created_at | at), updated: (.updated_at | at)}]
    | map(. + {stranded: (.status == "queued" and ($now - .created) > $stranded)})
    | map(. + {active: ((.status | IN("queued", "in_progress", "waiting", "requested", "pending")) and (.stranded | not))})
    | (map(select(.event == "workflow_dispatch") | .created) | max) as $sent
    | (if $sent == null then "-" else ($sent | ago | tostring) end) as $sent
    | (map(select(.stranded)) | length) as $piled
    | (map(select(.active)) | group_by(.status) | map("\(length) \(.[0].status)") | join(", ")) as $active
    | if $active != "" then "active \($active)"
      else (map(select(.active | not) | . + {ended: (if .stranded then .created else .updated end)})
        | sort_by([.ended, .created]) | last) as $last
      | if $last == null then "none"
        elif $last.stranded then "stranded \($piled) \($last.created | ago) \($sent)"
        elif $last.status != "completed" then "open \($last.status)"
        else "ended \($last.conclusion // "unknown") \($last.updated | ago) \($sent)"
        end
      end' "$answer" 2>/dev/null) || verdict=""
  rm -f "$answer"
  local kind="" word="" minutes="" sent=""
  read -r kind word minutes sent <<< "$verdict"
  case "$kind" in
    active)
      echo "cross-start: $name: active (${verdict#active })"
      return 0
      ;;
    none)
      echo "cross-start: $name: no run listed: nothing starts"
      return 0
      ;;
    open)
      echo "cross-start: $name: no active run, newest $word, not completed: nothing starts"
      return 0
      ;;
    stranded | ended) ;;
    *)
      echo "::notice::cross-start: $name: the runs list was unreadable: nothing starts"
      return 0
      ;;
  esac
  case "$minutes" in '' | *[!0-9]*) minutes=0 ;; esac
  local seen
  if [ "$kind" = stranded ]; then
    local piled="$word"
    word=stranded
    seen="no active run, newest queued $minutes min ago and never started"
    case "$piled" in '' | *[!0-9]*) piled=0 ;; esac
    if [ "$piled" -ge 2 ]; then
      seen="$seen, $piled runs stranded"
      if [ -e "$pile" ]; then
        echo "cross-start: $name: $seen: nothing starts"
      else
        : > "$pile"
        echo "::notice::cross-start: $name: $seen: nothing starts"
      fi
      return 0
    fi
  else
    seen="no active run, newest $word ended $minutes min ago"
  fi
  case "$word" in
    cancelled | skipped)
      echo "cross-start: $name: $seen: a cancel is respected, nothing starts"
      return 0
      ;;
    failure | timed_out | startup_failure | success | stranded) ;;
    *)
      echo "cross-start: $name: $seen: nothing starts"
      return 0
      ;;
  esac
  if [ "$((minutes * 60))" -lt "$quiet" ]; then
    echo "cross-start: $name: $seen: nothing starts before $((quiet / 60)) min"
    return 0
  fi
  case "$sent" in '' | *[!0-9]*) ;; *)
    if [ "$((sent * 60))" -lt "$again" ]; then
      echo "cross-start: $name: $seen: a run was dispatched $sent min ago, not again before $((again / 60)) min"
      return 0
    fi
    ;;
  esac
  when=$(tr -d '[:space:]' 2>/dev/null < "$stamp" || true)
  case "$when" in '' | *[!0-9]*) when=0 ;; esac
  if [ "$((now - when))" -lt "$again" ]; then
    echo "cross-start: $name: $seen: dispatched $(((now - when) / 60)) min ago, not again before $((again / 60)) min"
    return 0
  fi
  # a disabled workflow is never dispatched (an answer that cannot be read goes on: the
  # dispatch itself is refused then)
  local state
  code=$(curl -sS --max-time 20 -o "$answer" -w '%{http_code}' \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" -H "Accept: application/vnd.github+json" \
    "$api" 2>/dev/null) || code=000
  state=""
  if [ "$code" = 200 ]; then
    state=$(jq -r '.state // empty | select(test("^[a-z_]{1,40}$"))' "$answer" 2>/dev/null) || state=""
  fi
  rm -f "$answer"
  if [ -n "$state" ] && [ "$state" != active ]; then
    if [ -e "$off" ]; then
      echo "cross-start: $name: $seen: the workflow is $state: nothing starts"
    else
      : > "$off"
      echo "::notice::cross-start: $name: $seen: the workflow is $state: nothing starts"
    fi
    return 0
  fi
  echo "$now" > "$stamp"
  local body
  body=$(jq -cn --arg ref "$branch" '{ref: $ref}')
  code=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X POST \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" -H "Accept: application/vnd.github+json" \
    -d "$body" "$api/dispatches" 2>/dev/null) || code=000
  if [ "$code" = 204 ]; then
    echo "cross-start: $name: $seen: dispatched (HTTP 204)"
  else
    echo "::notice::cross-start: $name: $seen: the dispatch answered HTTP $code: not tried again before $((again / 60)) min"
  fi
  return 0
}

if [ "$#" -eq 1 ]; then
  check
  exit 0
fi

every="$2"
limit="$3"
case "$every$limit" in '' | *[!0-9]*)
  echo "usage: cross-start.sh OTHER_WORKFLOW_FILE [EVERY LIMIT]" >&2
  exit 2
  ;;
esac
stop="${CROSS_START_STOP:-$temp/cross-start.stop}"
while [ "$((SECONDS + every))" -le "$limit" ]; do
  sleep "$every"
  if [ -e "$stop" ]; then break; fi
  check
done
exit 0
