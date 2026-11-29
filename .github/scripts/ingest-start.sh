#!/usr/bin/env bash
# Start live-ingest.yml (the closing notifications, the served-file watch, the reader
# restarter and the admin's statuses) without the owner's timer (docs/live.md, "live-ingest
# without the timer"). live-read.yml's reader job runs it with QUIET 240, flights-live.yml's
# `live` job with QUIET 540 (a fallback for when the reader's watch is not starting it).
#
#   ingest-start.sh QUIET              one check
#   ingest-start.sh QUIET EVERY LIMIT  a check every EVERY seconds (the first one EVERY seconds
#                                      on) until LIMIT seconds have passed or the file
#                                      $CROSS_START_STOP exists (the stop file of
#                                      cross-start.sh's watch: one stop step ends both)
#
# A check lists live-ingest's newest 50 runs on this branch (GITHUB_REF_NAME: both jobs run on
# the default branch only), one call. A run queued, in_progress, waiting, requested or pending
# is active, except one queued for more than 30 minutes (GitHub can strand a run in "queued",
# as 45651601694 since Nov 25: stranded). Nothing starts while a run is active (one ::notice::
# per watch when one has been active for more than 30 minutes: a run that never ends, or one
# pending behind a run GitHub stranded in the group, which no dispatch can free), while any
# run was created less than QUIET seconds ago (whoever started it: the other watch, the
# owner's timer), within QUIET seconds of this watch's own dispatch (the time is kept in
# RUNNER_TEMP, written before the dispatch), or while 2 or more runs are stranded in a row
# (created after the newest run that is not stranded: GitHub is then stranding new runs, and
# one more dispatch would only queue one more, so a lasting fault adds at most one stuck run
# beside the Nov 25 one and at most two after it; one ::notice:: per watch; a run that starts
# or ends after them resets the count, and so does deleting them). Otherwise one dispatch with
# `ref` alone (live-ingest has no input). A dispatch answered 422 (the workflow disabled) is
# respected: one ::notice:: per watch, and no dispatch for 30 minutes. Every outcome is one
# line of codes and counts; an HTTP error or an unreadable answer is one ::notice:: line. It
# always exits 0. GITHUB_TOKEN is the job's token (actions: write).
set -u

usage() {
  echo "usage: ingest-start.sh QUIET [EVERY LIMIT]" >&2
  exit 2
}
if [ "$#" -ne 1 ] && [ "$#" -ne 3 ]; then usage; fi
quiet="$1"
case "$quiet" in '' | *[!0-9]*) usage ;; esac
name=live-ingest
temp="${RUNNER_TEMP:-/tmp}"
stamp="$temp/ingest-start.dispatched"
held="$temp/ingest-start.refused"  # the time of a 422
off="$temp/ingest-start.off"       # the 422 notice was given
pile="$temp/ingest-start.pile"     # the stranded-runs notice was given
long="$temp/ingest-start.long"     # the long-active notice was given
answer="$temp/ingest-start.json"
api="${GITHUB_API_URL:-https://api.github.com}/repos/${GITHUB_REPOSITORY:-}/actions/workflows/$name.yml"
branch="${GITHUB_REF_NAME:-}"
stranded=1800 # a run queued this long has never started
overdue=1800  # a run active this long is given a notice
respect=1800  # no dispatch this long after a 422

since() { # FILE NOW: seconds from the time FILE holds to NOW (all of NOW with no file)
  local when
  when=$(tr -d '[:space:]' 2>/dev/null < "$1" || true)
  case "$when" in '' | *[!0-9]*) when=0 ;; esac
  echo "$(($2 - when))"
}

check() {
  local now code verdict
  now=$(date -u +%s)
  code=$(curl -sS --max-time 20 -o "$answer" -w '%{http_code}' -G \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" -H "Accept: application/vnd.github+json" \
    --data-urlencode "branch=$branch" --data-urlencode "per_page=50" \
    "$api/runs" 2>/dev/null) || code=000
  if [ "$code" != 200 ]; then
    rm -f "$answer"
    echo "::notice::ingest-start: $name: the runs could not be listed (HTTP $code): nothing starts"
    return 0
  fi
  # one line: "active <seconds since the oldest active run was created> <counts>", or "idle
  # <seconds since the newest run was created, or none with no run listed> <runs stranded in a
  # row>"; an age is never below 0 (a runner clock behind GitHub's)
  verdict=$(jq -r --argjson now "$now" --argjson stranded "$stranded" '
    def at: sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601;
    def age: [$now - ., 0] | max;
    [.workflow_runs[] | {status, created: (.created_at | at)}]
    | map(. + {stranded: (.status == "queued" and ($now - .created) > $stranded)})
    | map(. + {active: ((.status | IN("queued", "in_progress", "waiting", "requested", "pending")) and (.stranded | not))})
    | (map(select(.stranded | not) | .created) | max // 0) as $started
    | (map(select(.stranded and .created > $started)) | length) as $piled
    | map(select(.active)) as $active
    | if ($active | length) > 0
      then "active \($active | map(.created) | min | age) \($active | group_by(.status) | map("\(length) \(.[0].status)") | join(", "))"
      elif length == 0 then "idle none \($piled)"
      else "idle \(map(.created) | max | age) \($piled)"
      end' "$answer" 2>/dev/null) || verdict=""
  rm -f "$answer"
  local kind="" newest="" piled=""
  read -r kind newest piled <<< "$verdict"
  case "$kind" in
    active)
      # here newest is the oldest active run's age and piled the counts
      case "$newest" in '' | *[!0-9]*) newest=0 ;; esac
      if [ "$newest" -gt "$overdue" ]; then
        local seen="active (${piled}), the oldest created $((newest / 60)) min ago: nothing starts"
        if [ -e "$long" ]; then
          echo "ingest-start: $name: $seen"
        else
          : > "$long"
          echo "::notice::ingest-start: $name: $seen"
        fi
      else
        echo "ingest-start: $name: active (${piled})"
      fi
      return 0
      ;;
    idle) ;;
    *)
      echo "::notice::ingest-start: $name: the runs list was unreadable: nothing starts"
      return 0
      ;;
  esac
  case "$newest" in none) ;; '' | *[!0-9]*) newest=0 ;; esac
  case "$piled" in '' | *[!0-9]*) piled=0 ;; esac
  local seen
  if [ "$newest" = none ]; then
    seen="no run listed"
  else
    seen="no active run, newest created $((newest / 60)) min ago"
  fi
  if [ "$newest" != none ] && [ "$newest" -lt "$quiet" ]; then
    echo "ingest-start: $name: $seen: nothing starts before $((quiet / 60)) min"
    return 0
  fi
  if [ "$piled" -ge 2 ]; then
    seen="$seen, $piled runs stranded in a row"
    if [ -e "$pile" ]; then
      echo "ingest-start: $name: $seen: nothing starts"
    else
      : > "$pile"
      echo "::notice::ingest-start: $name: $seen: nothing starts"
    fi
    return 0
  fi
  local ago
  ago=$(since "$stamp" "$now")
  if [ "$ago" -lt "$quiet" ]; then
    echo "ingest-start: $name: $seen: dispatched $((ago / 60)) min ago, not again before $((quiet / 60)) min"
    return 0
  fi
  ago=$(since "$held" "$now")
  if [ "$ago" -lt "$respect" ]; then
    echo "ingest-start: $name: $seen: the dispatch was refused (HTTP 422) $((ago / 60)) min ago, not again before $((respect / 60)) min"
    return 0
  fi
  echo "$now" > "$stamp"
  local body
  body=$(jq -cn --arg ref "$branch" '{ref: $ref}')
  code=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X POST \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" -H "Accept: application/vnd.github+json" \
    -d "$body" "$api/dispatches" 2>/dev/null) || code=000
  if [ "$code" = 204 ]; then
    echo "ingest-start: $name: $seen: dispatched (HTTP 204)"
  elif [ "$code" = 422 ]; then
    echo "$now" > "$held"
    if [ -e "$off" ]; then
      echo "ingest-start: $name: $seen: the dispatch was refused (HTTP 422): not again before $((respect / 60)) min"
    else
      : > "$off"
      echo "::notice::ingest-start: $name: $seen: the dispatch was refused (HTTP 422): not again before $((respect / 60)) min"
    fi
  else
    echo "::notice::ingest-start: $name: $seen: the dispatch answered HTTP $code: not again before $((quiet / 60)) min"
  fi
  return 0
}

if [ "$#" -eq 1 ]; then
  check
  exit 0
fi

every="$2"
limit="$3"
case "$every$limit" in '' | *[!0-9]*) usage ;; esac
stop="${CROSS_START_STOP:-$temp/cross-start.stop}"
while [ "$((SECONDS + every))" -le "$limit" ]; do
  sleep "$every"
  if [ -e "$stop" ]; then break; fi
  check
done
exit 0
