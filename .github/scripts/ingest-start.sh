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
#
# A closing goes out sooner than the next check: the reader works on the same machine and keeps
# the digest of what it last published in $INGEST_START_PUBLISHED (its publish.json). A watch
# looks at it every 5 s between its checks, without a call to anyone. When the digest changes,
# the next check comes at once and with a shorter QUIET of 60 s, under every other rule above:
# nothing starts while a run is active, and that check is then made again every 30 s for up to
# 4 minutes, so a change that came while a run was active is not left for the next one. The
# interval starts anew after it. With no such file (the Flights loop's fallback) or no digest in
# it, a watch only keeps its interval.
#
# GitHub does not fire workflow_run for a run dispatched with a job's token, so right after a
# live-ingest dispatch answered 204 (and only then) the check dispatches the two workflows that
# workflow_run started for each of the owner's timer's runs (docs/live.md, "live-ingest without
# the timer"): chances-watch.yml once (one watch run for each live-ingest run this watch
# started), and flights-monthly.yml at most once a UTC day per watch (the day is kept in
# RUNNER_TEMP once it answered 204; flights-monthly itself goes on once a day). Then, last,
# preview.yml once (PAGES-REFRESH: the site, its school pages with them, is built again with the
# live files of the moment, about every 5 minutes; docs/school-pages.md, "When the pages are
# built"): its concurrency group keeps one run going and the newest one waiting. Each takes
# `ref` alone and has state files of its own: a 422 is one ::notice:: per watch and no dispatch
# of that workflow for 30 minutes; any other answer is one ::notice:: and the next live-ingest
# dispatch tries again. They never change live-ingest's stamp, its 422 hold, its stranded count,
# each other's state or the exit status. Each waits 10 s at most (its own cap: INGEST_START_ALSO
# for the two, INGEST_START_PAGES for the preview) and never past 36 s from the check's start,
# so they never make a check longer than the 40 s the list and the live-ingest dispatch could
# already take (20 s each), and the first check fits live-read.yml's 40 s cut whenever it did.
# A follow-up with under 1 s left is not sent (one ::notice::). INGEST_START_WAIT,
# INGEST_START_ALSO, INGEST_START_PAGES and INGEST_START_BUDGET (seconds: 20, 10, 10, 36) scale
# these for the tests.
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
workflows="${GITHUB_API_URL:-https://api.github.com}/repos/${GITHUB_REPOSITORY:-}/actions/workflows"
api="$workflows/$name.yml"
branch="${GITHUB_REF_NAME:-}"
stranded=1800 # a run queued this long has never started
overdue=1800  # a run active this long is given a notice
respect=1800  # no dispatch this long after a 422
wait="${INGEST_START_WAIT:-20}"     # the list's and the live-ingest dispatch's time limit
also="${INGEST_START_ALSO:-10}"     # a follow-up dispatch's time limit
pages="${INGEST_START_PAGES:-10}"   # the preview dispatch's time limit
budget="${INGEST_START_BUDGET:-36}" # no follow-up past this long after the check's start
published="${INGEST_START_PUBLISHED:-pipeline/out/internal/live/state/publish.json}"
look=5      # seconds between two looks at it
soon=60     # QUIET of a check a change brings
again=30    # seconds to that check's next try while a run is active or young
patient=240 # and how long it is tried
case "$wait" in '' | *[!0-9]*) wait=20 ;; esac
case "$also" in '' | *[!0-9]*) also=10 ;; esac
case "$pages" in '' | *[!0-9]*) pages=10 ;; esac
case "$budget" in '' | *[!0-9]*) budget=36 ;; esac

since() { # FILE NOW: seconds from the time FILE holds to NOW (all of NOW with no file)
  local when
  when=$(tr -d '[:space:]' 2>/dev/null < "$1" || true)
  case "$when" in '' | *[!0-9]*) when=0 ;; esac
  echo "$(($2 - when))"
}

ms() { date -u +%s%3N; }

follow() { # WORKFLOW NOW BEGUN CAP [daily]: one dispatch of WORKFLOW after live-ingest's 204
  local flow="$1" now="$2" begun="$3" cap="$4" daily="${5:-}"
  local refused="$temp/ingest-start.$flow.refused" # the time of its 422
  local told="$temp/ingest-start.$flow.off"        # its 422 notice was given
  local day="$temp/ingest-start.$flow.day"         # the UTC day it answered 204
  local today="" ago left code body
  if [ -n "$daily" ]; then
    today=$(date -u -d "@$now" +%F)
    if [ "$(tr -d '[:space:]' 2>/dev/null < "$day" || true)" = "$today" ]; then return 0; fi
  fi
  ago=$(since "$refused" "$now")
  if [ "$ago" -lt "$respect" ]; then
    echo "ingest-start: $flow: the dispatch was refused (HTTP 422) $((ago / 60)) min ago, not again before $((respect / 60)) min"
    return 0
  fi
  left=$((budget * 1000 - ($(ms) - begun)))
  if [ "$left" -gt "$((cap * 1000))" ]; then left=$((cap * 1000)); fi
  if [ "$left" -lt 1000 ]; then
    echo "::notice::ingest-start: $flow: the check had under 1 s of its $budget s left: not dispatched"
    return 0
  fi
  body=$(jq -cn --arg ref "$branch" '{ref: $ref}')
  code=$(curl -sS --max-time "$((left / 1000)).$(printf '%03d' "$((left % 1000))")" -o /dev/null \
    -w '%{http_code}' -X POST \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" -H "Accept: application/vnd.github+json" \
    -d "$body" "$workflows/$flow.yml/dispatches" 2>/dev/null) || code=000
  if [ "$code" = 204 ]; then
    if [ -n "$daily" ]; then echo "$today" > "$day"; fi
    echo "ingest-start: $flow: dispatched (HTTP 204)"
  elif [ "$code" = 422 ]; then
    echo "$now" > "$refused"
    if [ -e "$told" ]; then
      echo "ingest-start: $flow: the dispatch was refused (HTTP 422): not again before $((respect / 60)) min"
    else
      : > "$told"
      echo "::notice::ingest-start: $flow: the dispatch was refused (HTTP 422): not again before $((respect / 60)) min"
    fi
  else
    echo "::notice::ingest-start: $flow: the dispatch answered HTTP $code: the next live-ingest dispatch tries again"
  fi
  return 0
}

check() {
  local now code verdict begun
  begun=$(ms)
  now=$(date -u +%s)
  code=$(curl -sS --max-time "$wait" -o "$answer" -w '%{http_code}' -G \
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
  code=$(curl -sS --max-time "$wait" -o /dev/null -w '%{http_code}' -X POST \
    -H "Authorization: Bearer ${GITHUB_TOKEN:-}" -H "Accept: application/vnd.github+json" \
    -d "$body" "$api/dispatches" 2>/dev/null) || code=000
  if [ "$code" = 204 ]; then
    started=true
    echo "ingest-start: $name: $seen: dispatched (HTTP 204)"
    follow chances-watch "$now" "$begun" "$also"
    follow flights-monthly "$now" "$begun" "$also" daily
    follow preview "$now" "$begun" "$pages"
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

digest() { jq -r '.last_content // empty | strings' "$published" 2>/dev/null || true; }

every="$2"
limit="$3"
case "$every$limit" in '' | *[!0-9]*) usage ;; esac
stop="${CROSS_START_STOP:-$temp/cross-start.stop}"
usual="$quiet"
if [ "$soon" -gt "$usual" ]; then soon="$usual"; fi
seen=$(digest)
due=$((SECONDS + every)) # the next check of the interval
try=0                    # the next try for a change (0: none is waiting)
since_change=0
while [ "$SECONDS" -lt "$limit" ]; do
  nap=$((due - SECONDS))
  if [ "$nap" -gt "$look" ]; then nap="$look"; fi
  if [ "$nap" -gt "$((limit - SECONDS))" ]; then nap=$((limit - SECONDS)); fi
  if [ "$nap" -gt 0 ]; then sleep "$nap"; fi
  if [ -e "$stop" ] || [ "$SECONDS" -gt "$limit" ]; then break; fi
  shown=$(digest)
  if [ -n "$shown" ] && [ "$shown" != "$seen" ]; then
    # the first digest a watch meets is no change: it is what the map showed all along
    if [ -n "$seen" ]; then
      try=$SECONDS
      since_change=$SECONDS
    fi
    seen="$shown"
  fi
  if [ "$SECONDS" -ge "$due" ]; then
    quiet="$usual"
  elif [ "$try" -gt 0 ] && [ "$SECONDS" -ge "$try" ]; then
    quiet="$soon"
  else
    continue
  fi
  started=false
  check
  if [ "$started" = true ]; then
    try=0
  elif [ "$try" -gt 0 ]; then
    try=$((SECONDS + again))
    if [ "$((try - since_change))" -gt "$patient" ]; then try=0; fi
  fi
  if [ "$started" = true ] || [ "$SECONDS" -ge "$due" ]; then due=$((SECONDS + every)); fi
done
exit 0
