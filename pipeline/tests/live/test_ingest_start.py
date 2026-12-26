"""LIVE-INGEST-FREE: live-ingest runs without the owner's timer.

``.github/scripts/ingest-start.sh`` against a loopback stub of the Actions API (SYNTHETIC runs
and ids), the start steps of live-read.yml's reader job and flights-live.yml's ``live`` job and
their shared stop step, and live-ingest.yml's new concurrency group (docs/live.md, "live-ingest
without the timer"). CHANCES-WATCH-START: the chances-watch and flights-monthly dispatches that
follow each live-ingest dispatch answered 204. PAGES-REFRESH: the preview.yml dispatch that follows
them, so the site and its school pages are built again about every 5 minutes.
"""

import hashlib
import itertools
import json
import os
import re
import subprocess
import threading
import time
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import pytest

from live.test_live_workflows import (  # noqa: F401 - the stub fixture
    FAST_SLEEP,
    REPO_ROOT,
    Stub,
    load,
    needs_tools,
    step,
    steps,
    stub,
)
from snowlight.live.cli import DEFAULT_STATE
from snowlight.live.publish import Memory, Mode, memory_name

SCRIPT = REPO_ROOT / ".github" / "scripts" / "ingest-start.sh"
BRANCH = "synthetic-main"
RUNS = "/api/repos/viaate/synthetic/actions/workflows/live-ingest.yml/runs"
DISPATCHES = "/api/repos/viaate/synthetic/actions/workflows/live-ingest.yml/dispatches"
WORKFLOWS = "/api/repos/viaate/synthetic/actions/workflows/"
CHANCES = WORKFLOWS + "chances-watch.yml/dispatches"
MONTHLY = WORKFLOWS + "flights-monthly.yml/dispatches"
PAGES = WORKFLOWS + "preview.yml/dispatches"
NAME = "ingest-start: live-ingest"
WATCH = "ingest-start: chances-watch"
MONTH = "ingest-start: flights-monthly"
PREVIEW = "ingest-start: preview"
# the lines after a live-ingest 204: the chances watch, flights-monthly the first time a day, and
# the preview, last
THEN = (
    f"\n{WATCH}: dispatched (HTTP 204)\n{MONTH}: dispatched (HTTP 204)"
    f"\n{PREVIEW}: dispatched (HTTP 204)"
)
THEN_WATCH = f"\n{WATCH}: dispatched (HTTP 204)\n{PREVIEW}: dispatched (HTTP 204)"
# sha256 of live-read.yml as the closings-posts-only change left it (a comment of its storm
# watch alone; its steps are STORM-REPORT's) and flights-live.yml as CHANCES-WATCH-START found
# it (822410b): the script change is enough, both already run it. A lane that changes either on
# purpose puts the new digest here.
LOOP_FILES = {
    "live-read.yml": "ab21c8345d11498b4da3148a919eb2c2086dc1ae833a92cc4ecc067dc30428ba",
    "flights-live.yml": "931294a8a7539c35b73ec02c09adb8ac0193062d737e369a6d3dc8e5d22cad48",
}
LOOPS = {"live-read.yml": "read", "flights-live.yml": "live"}
QUIET = {"live-read.yml": 240, "flights-live.yml": 540}
# sha256 of live-ingest.yml's canonical JSON before LIVE-INGEST-FREE (e91c726): its jobs, and
# the whole workflow but its concurrency group; since then only the notify job changed: its `if`
# (it runs after a check that failed too: WF-1) and its first step (it asks for one browser
# instead of counting them all, test_live_workflows.py)
INGEST_JOBS = "133751ce098e2328006fede5ff8239fd362ef0e29d9c0a6d03a1df857a654e6e"
INGEST_REST = "5757c8eebf16bef953795e16a05a4a9f87e2744250fdf06767b241b1420792a5"


@pytest.fixture
def api(stub: Stub) -> Stub:  # noqa: F811 - the loopback stub of test_live_workflows
    return stub


def _run(id_: int, *, status: str = "completed", created_ago: float = 60) -> dict[str, object]:
    """A SYNTHETIC live-ingest run, created this many minutes before now."""
    created = datetime.now(UTC) - timedelta(minutes=created_ago)
    stamp = created.strftime("%Y-%m-%dT%H:%M:%SZ")
    return {
        "id": id_,
        "event": "workflow_dispatch",
        "status": status,
        "conclusion": "success" if status == "completed" else None,
        "created_at": stamp,
        "updated_at": stamp,
    }


def _runs(
    api: Stub,
    *runs: dict[str, object],
    dispatch: int = 204,
    chances: int = 204,
    monthly: int = 204,
    pages: int = 204,
) -> None:
    api.answer("GET", RUNS, 200, {"total_count": len(runs), "workflow_runs": list(runs)})
    api.answer("POST", DISPATCHES, dispatch)
    api.answer("POST", CHANCES, chances)
    api.answer("POST", MONTHLY, monthly)
    api.answer("POST", PAGES, pages)


DAY = datetime(2026, 11, 17, 12, tzinfo=UTC)


def _dated(days: int = 0) -> dict[str, str]:
    """The script's ``date``, as an exported bash function: the UTC day it works out from a
    check's time is :data:`DAY`'s, ``days`` on (always noon, so no test meets midnight); its
    ``+%s`` counts what :data:`FAST_SLEEP` slept; every other call is the real one."""
    return {
        "BASH_FUNC_date%%": """() {
  case "$*" in
    "-u +%s") echo "$(($(command date -u +%s) + ${SLEPT:-0}))" ;;
    "-u -d @"*" +%F") command date -u -d "@$((${3#@} + DAY_SHIFT))" +%F ;;
    *) command date "$@" ;;
  esac
}""",
        "DAY_SHIFT": str(int((DAY + timedelta(days=days)).timestamp() - time.time())),
    }


def _env(tmp_path: Path, api: Stub, **knobs: str) -> dict[str, str]:
    temp = tmp_path / "runner-temp"
    temp.mkdir(exist_ok=True)
    return (
        _dated()
        | knobs
        | {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "HOME": str(tmp_path),
            "NO_PROXY": "*",
            "GITHUB_API_URL": f"{api.url}/api",
            "GITHUB_REPOSITORY": "viaate/synthetic",
            "GITHUB_REF_NAME": BRANCH,
            "GITHUB_TOKEN": "synthetic-token",
            "RUNNER_TEMP": str(temp),
        }
    )


def _check(tmp_path: Path, api: Stub, *args: str, **knobs: str) -> tuple[int, str]:
    done = subprocess.run(  # noqa: S603 - our own script
        ["bash", str(SCRIPT), *(args or ("240",))],  # noqa: S607 - bash from PATH, as on the runner
        cwd=tmp_path,
        env=_env(tmp_path, api, **knobs),
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    return done.returncode, done.stdout + done.stderr


def _dispatches(api: Stub) -> list[dict[str, Any]]:
    return [json.loads(body) for path, body in api.calls("POST") if path == DISPATCHES]


def _posts(api: Stub) -> list[str]:
    """The workflows dispatched, in order."""
    return [path.removeprefix(WORKFLOWS).split(".yml")[0] for path, _ in api.calls("POST")]


def _age(tmp_path: Path, name: str, minutes: float) -> None:
    """Set a time the watch keeps in RUNNER_TEMP this many minutes back."""
    when = int(time.time() - minutes * 60)
    (tmp_path / "runner-temp" / name).write_text(str(when), encoding="utf-8")


# --- the script ------------------------------------------------------------------------------


@needs_tools
def test_no_recent_run_is_one_dispatch_with_ref_alone(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(3, created_ago=6), _run(2, created_ago=11))
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"{NAME}: no active run, newest created 6 min ago: dispatched (HTTP 204){THEN}",
    )
    assert _dispatches(api) == [{"ref": BRANCH}]
    # the newest 50 runs on this branch, with the job's token, in one call
    (path, _), *_ = api.calls("GET")
    assert path.startswith(RUNS + "?")
    assert f"branch={BRANCH}" in path
    assert "per_page=50" in path
    assert len(api.calls("GET")) == 1


@needs_tools
def test_no_run_listed_is_one_dispatch(tmp_path: Path, api: Stub) -> None:
    _runs(api)
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (0, f"{NAME}: no run listed: dispatched (HTTP 204){THEN}")
    assert _dispatches(api) == [{"ref": BRANCH}]


@needs_tools
def test_a_run_created_3_minutes_ago_starts_none(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(3, created_ago=3), _run(2, created_ago=8))
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"{NAME}: no active run, newest created 3 min ago: nothing starts before 4 min",
    )
    assert _dispatches(api) == []


@needs_tools
@pytest.mark.parametrize(("created", "starts"), [(3.9, False), (4.1, True)])
def test_no_two_dispatches_within_4_minutes(
    tmp_path: Path, api: Stub, created: float, starts: bool
) -> None:
    # the hold is on the run's created time (whole seconds in the API), so the watches'
    # dispatches are never closer than 4 minutes as listed: at most 15 an hour, about 12 at
    # a check every 5 minutes
    _runs(api, _run(3, created_ago=created), _run(2, created_ago=created + 5))
    code, out = _check(tmp_path, api)
    assert code == 0
    if starts:
        assert out.strip().endswith(": dispatched (HTTP 204)")
        assert _dispatches(api) == [{"ref": BRANCH}]
    else:
        assert out.strip().endswith(": nothing starts before 4 min")
        assert _dispatches(api) == []


@needs_tools
def test_only_the_stranded_run_is_one_dispatch(tmp_path: Path, api: Stub) -> None:
    # 45651601694's case: queued since Nov 25, never started, never cancellable
    _runs(api, _run(1, status="queued", created_ago=4 * 24 * 60))
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"{NAME}: no active run, newest created 5760 min ago: dispatched (HTTP 204){THEN}",
    )
    assert _dispatches(api) == [{"ref": BRANCH}]


@needs_tools
@pytest.mark.parametrize("status", ["queued", "in_progress", "waiting", "requested", "pending"])
def test_an_active_run_starts_none(tmp_path: Path, api: Stub, status: str) -> None:
    # created 8 minutes ago (past the quiet): active alone holds the dispatch
    _runs(api, _run(4, status=status, created_ago=8), _run(1, status="queued", created_ago=5760))
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (0, f"{NAME}: active (1 {status})")
    assert _dispatches(api) == []


@needs_tools
def test_a_run_queued_for_31_minutes_is_not_active(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(4, status="queued", created_ago=31), _run(3, created_ago=40))
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"{NAME}: no active run, newest created 31 min ago: dispatched (HTTP 204){THEN}",
    )
    assert len(_dispatches(api)) == 1


@needs_tools
def test_a_disabled_workflow_is_one_notice_and_no_retry_for_30_minutes(
    tmp_path: Path, api: Stub
) -> None:
    _runs(api, _run(3, created_ago=10), dispatch=422)
    seen = f"{NAME}: no active run, newest created 10 min ago: "
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"::notice::{seen}the dispatch was refused (HTTP 422): not again before 30 min",
    )
    assert len(_dispatches(api)) == 1
    # the next interval (past this watch's own quiet): no second try inside 30 minutes
    _age(tmp_path, "ingest-start.dispatched", 5)
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"{seen}the dispatch was refused (HTTP 422) 0 min ago, not again before 30 min",
    )
    assert len(_dispatches(api)) == 1
    # 31 minutes on: tried again, and a second refusal is a plain line (one notice per watch)
    _age(tmp_path, "ingest-start.dispatched", 31)
    _age(tmp_path, "ingest-start.refused", 31)
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"{seen}the dispatch was refused (HTTP 422): not again before 30 min",
    )
    assert len(_dispatches(api)) == 2
    # enabled again: the next try goes through
    _age(tmp_path, "ingest-start.dispatched", 31)
    _age(tmp_path, "ingest-start.refused", 31)
    api.answer("POST", DISPATCHES, 204)
    assert _check(tmp_path, api)[1].strip() == f"{seen}dispatched (HTTP 204){THEN}"
    assert len(_dispatches(api)) == 3


@needs_tools
@pytest.mark.parametrize(
    ("code", "body", "said"),
    [
        (500, b'{"message": "Server Error"}', "the runs could not be listed (HTTP 500)"),
        (403, b'{"message": "rate limited"}', "the runs could not be listed (HTTP 403)"),
        (200, b"<html>not json</html>", "the runs list was unreadable"),
        (200, b'{"message": "no runs key"}', "the runs list was unreadable"),
    ],
)
def test_a_list_that_fails_is_one_notice_and_no_dispatch(
    tmp_path: Path, api: Stub, code: int, body: bytes, said: str
) -> None:
    api.answer("GET", RUNS, code, body)
    api.answer("POST", DISPATCHES, 204)
    exit_code, out = _check(tmp_path, api)
    assert exit_code == 0
    assert out.strip().splitlines() == [f"::notice::{NAME}: {said}: nothing starts"]
    assert _dispatches(api) == []


@needs_tools
def test_an_api_that_cannot_be_reached_is_one_notice(tmp_path: Path, api: Stub) -> None:
    api.url = "http://127.0.0.1:9"  # the discard port: refused
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"::notice::{NAME}: the runs could not be listed (HTTP 000): nothing starts",
    )


@needs_tools
def test_a_dispatch_that_fails_is_one_notice_and_tried_at_the_next_interval(
    tmp_path: Path, api: Stub
) -> None:
    _runs(api, _run(3, created_ago=10), dispatch=500)
    seen = f"{NAME}: no active run, newest created 10 min ago: "
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"::notice::{seen}the dispatch answered HTTP 500: not again before 4 min",
    )
    code, out = _check(tmp_path, api)  # at once: no tight retry
    assert out.strip() == f"{seen}dispatched 0 min ago, not again before 4 min"
    assert len(_dispatches(api)) == 1
    _age(tmp_path, "ingest-start.dispatched", 5)  # the next interval
    api.answer("POST", DISPATCHES, 204)
    assert _check(tmp_path, api)[1].strip() == f"{seen}dispatched (HTTP 204){THEN}"
    assert len(_dispatches(api)) == 2


@needs_tools
def test_its_own_dispatch_holds_the_next_while_the_list_lags(tmp_path: Path, api: Stub) -> None:
    # the run just dispatched is not listed yet
    _runs(api, _run(3, created_ago=10))
    assert "dispatched (HTTP 204)" in _check(tmp_path, api)[1]
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"{NAME}: no active run, newest created 10 min ago:"
        " dispatched 0 min ago, not again before 4 min",
    )
    assert len(_dispatches(api)) == 1


@needs_tools
def test_two_runs_stranded_in_a_row_start_nothing_more(tmp_path: Path, api: Stub) -> None:
    # GitHub strands every new run: one more dispatch would only queue one more
    _runs(
        api,
        _run(9, status="queued", created_ago=40),
        _run(8, status="queued", created_ago=75),
        _run(7, created_ago=80),
        _run(1, status="queued", created_ago=5760),
    )
    seen = (
        f"{NAME}: no active run, newest created 40 min ago, 2 runs stranded in a row:"
        " nothing starts"
    )
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (0, f"::notice::{seen}")
    code, out = _check(tmp_path, api)  # one notice per watch
    assert (code, out.strip()) == (0, seen)
    assert _dispatches(api) == []


@needs_tools
def test_one_new_stranded_run_after_the_old_one_starts_nothing_more(
    tmp_path: Path, api: Stub
) -> None:
    # a lasting fault adds at most one stuck run beside the Nov 25 one
    _runs(
        api,
        _run(9, status="queued", created_ago=40),
        _run(1, status="queued", created_ago=5760),
        _run(0, created_ago=5765),
    )
    out = _check(tmp_path, api)[1].strip()
    assert out == (
        f"::notice::{NAME}: no active run, newest created 40 min ago, 2 runs stranded in a row:"
        " nothing starts"
    )
    assert _dispatches(api) == []


@needs_tools
@pytest.mark.parametrize("hours", [4, 10, 24 * 6])
def test_stranded_runs_in_a_row_hold_however_old(tmp_path: Path, api: Stub, hours: int) -> None:
    # no time window: under a lasting fault the hold lasts until a person deletes a run, so
    # the stuck runs never grow past two
    _runs(
        api,
        _run(9, status="queued", created_ago=40),
        _run(8, status="queued", created_ago=hours * 60),
        _run(7, created_ago=hours * 60 + 5),
    )
    assert "2 runs stranded in a row: nothing starts" in _check(tmp_path, api)[1]
    assert _dispatches(api) == []


@needs_tools
@pytest.mark.parametrize("status", ["completed", "in_progress"])
def test_a_run_that_started_after_a_stranded_one_resets_the_count(
    tmp_path: Path, api: Stub, status: str
) -> None:
    # one stranded run GitHub got past is no fault in a row: live-ingest goes on
    _runs(
        api,
        _run(10, status=status, created_ago=20),
        _run(9, status="queued", created_ago=40),
        _run(1, status="queued", created_ago=5760),
    )
    code, out = _check(tmp_path, api)
    assert code == 0
    if status == "completed":
        assert (
            out.strip()
            == f"{NAME}: no active run, newest created 20 min ago: dispatched (HTTP 204){THEN}"
        )
        assert len(_dispatches(api)) == 1
    else:
        assert out.strip() == f"{NAME}: active (1 in_progress)"
        assert _dispatches(api) == []


@needs_tools
@pytest.mark.parametrize("status", ["pending", "in_progress", "waiting"])
def test_a_run_active_for_over_30_minutes_is_one_notice_and_no_dispatch(
    tmp_path: Path, api: Stub, status: str
) -> None:
    # a run pending behind one GitHub stranded in the group never starts, and a dispatch
    # cannot free it: say so once
    _runs(
        api,
        _run(10, status=status, created_ago=45),
        _run(9, status="queued", created_ago=50),
        _run(1, status="queued", created_ago=5760),
    )
    seen = f"{NAME}: active (1 {status}), the oldest created 45 min ago: nothing starts"
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (0, f"::notice::{seen}")
    code, out = _check(tmp_path, api)  # one notice per watch
    assert (code, out.strip()) == (0, seen)
    assert _dispatches(api) == []


@needs_tools
def test_a_run_created_after_the_runners_clock_reads_0_minutes(tmp_path: Path, api: Stub) -> None:
    # a runner clock behind GitHub's: the age is 0, never "no run listed"
    _runs(api, _run(3, created_ago=-1))
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"{NAME}: no active run, newest created 0 min ago: nothing starts before 4 min",
    )
    assert _dispatches(api) == []


@needs_tools
@pytest.mark.parametrize(("created", "starts"), [(6, False), (8, False), (10, True)])
def test_the_flights_fallback_starts_one_only_after_9_quiet_minutes(
    tmp_path: Path, api: Stub, created: int, starts: bool
) -> None:
    # while the reader's watch dispatches about every 5 minutes the newest run is never 9
    # minutes old, so the fallback never doubles it
    _runs(api, _run(3, created_ago=created))
    code, out = _check(tmp_path, api, "540")
    assert code == 0
    seen = f"{NAME}: no active run, newest created {created} min ago: "
    if starts:
        assert out.strip() == seen + "dispatched (HTTP 204)" + THEN
        assert _dispatches(api) == [{"ref": BRANCH}]
    else:
        assert out.strip() == seen + "nothing starts before 9 min"
        assert _dispatches(api) == []


@needs_tools
@pytest.mark.parametrize("args", [(), ("4m",), ("240", "300"), ("240", "x", "60")])
def test_bad_arguments_are_a_usage_error(tmp_path: Path, api: Stub, args: tuple[str, ...]) -> None:
    done = subprocess.run(  # noqa: S603 - our own script
        ["bash", str(SCRIPT), *args],  # noqa: S607 - bash from PATH
        env=_env(tmp_path, api),
        capture_output=True,
        text=True,
        timeout=20,
        check=False,
    )
    assert done.returncode == 2
    assert "usage: ingest-start.sh QUIET [EVERY LIMIT]" in done.stderr
    assert api.seen == []


@needs_tools
def test_a_watch_checks_every_interval_and_ends_at_its_limit(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(2, status="in_progress", created_ago=1))
    # 300-second intervals and an 1100-second limit on the script's own clock, which its sleeps
    # move on at once: three checks at 300, 600 and 900 s (the third runs while the checks take
    # under 200 s in all), and a fourth can never run (900 + 300 is past 1100 at any speed)
    code, out = _check(tmp_path, api, "240", "300", "1100", **FAST_SLEEP)
    assert code == 0
    assert out.count(f"{NAME}: active (1 in_progress)") == 3
    assert len(api.calls("GET")) == 3


@needs_tools
def test_a_watch_dispatches_at_most_once_an_interval(tmp_path: Path, api: Stub) -> None:
    # the reader's quiet of 240 s and 300-second intervals: a dispatch at every check, never
    # two in one
    _runs(api, _run(2, created_ago=10))
    code, out = _check(tmp_path, api, "240", "300", "1100", **FAST_SLEEP)
    assert code == 0
    assert out.count("dispatched (HTTP 204)") == 3 + 3 + 1 + 3
    assert len(_dispatches(api)) == 3
    # each followed by one chances watch and one preview, and flights-monthly the first time in
    # the day
    assert (
        _posts(api)
        == ["live-ingest", "chances-watch", "flights-monthly", "preview"]
        + [
            "live-ingest",
            "chances-watch",
            "preview",
        ]
        * 2
    )


@needs_tools
def test_a_watchs_quiet_holds_its_own_next_dispatch(tmp_path: Path, api: Stub) -> None:
    # the fallback's quiet of 540 s and 300-second intervals: the check 300 s after a dispatch
    # sends none, though the runs list does not show the new run yet; the one after it does
    _runs(api, _run(2, created_ago=10))
    code, out = _check(tmp_path, api, "540", "300", "1100", **FAST_SLEEP)
    assert code == 0
    assert out.count(f"{NAME}: ") == 3
    assert "dispatched 5 min ago, not again before 9 min" in out
    assert _posts(api) == [
        "live-ingest",
        "chances-watch",
        "flights-monthly",
        "preview",
        "live-ingest",
        "chances-watch",
        "preview",
    ]


@needs_tools
def test_a_watch_ends_at_the_shared_stop_file(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(2, status="in_progress", created_ago=1))
    (tmp_path / "runner-temp").mkdir()
    (tmp_path / "runner-temp" / "cross-start.stop").touch()
    code, out = _check(tmp_path, api, "240", "300", "19800", **FAST_SLEEP)
    assert (code, out) == (0, "")
    assert api.seen == []  # it ends before its first check


# --- a change of the map (NOTIFY-SOONER) -----------------------------------------------------


def _changing(tmp_path: Path, *at: int) -> dict[str, str]:
    """The reader's publish.json, whose digest is another one from each second ``at`` on of the
    script's own clock (which its sleeps move), and the sleep that writes it."""
    kept = tmp_path / "publish.json"
    kept.write_text('{"last_content": "0", "last_published": "x"}', encoding="utf-8")
    marks = " ".join(str(second) for second in at)
    return {
        "INGEST_START_PUBLISHED": str(kept),
        "BASH_FUNC_sleep%%": f"""() {{
  SECONDS=$((SECONDS + $1))
  export SLEPT=$((${{SLEPT:-0}} + $1))
  local n=0 mark
  for mark in {marks}; do if [ "$SECONDS" -ge "$mark" ]; then n=$((n + 1)); fi; done
  echo "{{\\"last_content\\": \\"$n\\", \\"last_published\\": \\"$SECONDS\\"}}" > "{kept}"
}}""",
    }


@needs_tools
def test_a_change_of_the_map_starts_a_run_at_once(tmp_path: Path, api: Stub) -> None:
    # the newest run is 2 minutes old: the interval's check at 300 s would wait for 4
    _runs(api, _run(2, created_ago=2))
    code, out = _check(tmp_path, api, "240", "300", "290", **_changing(tmp_path, 100))
    assert code == 0
    assert re.search(r"newest created [345] min ago: dispatched", out), "not at 300 s"
    assert len(_dispatches(api)) == 1
    assert len(api.calls("GET")) == 1, "one list, long before the interval's own check"


@needs_tools
def test_the_same_map_published_again_starts_nothing_sooner(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(2, status="in_progress", created_ago=1))
    code, out = _check(tmp_path, api, "240", "300", "1100", **_changing(tmp_path))
    assert code == 0
    assert out.count(f"{NAME}: active (1 in_progress)") == 3
    assert len(api.calls("GET")) == 3


@needs_tools
def test_a_change_during_a_run_is_tried_again_for_four_minutes(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(2, status="in_progress", created_ago=1))
    code, out = _check(tmp_path, api, "240", "900", "910", **_changing(tmp_path, 100))
    assert code == 0
    tries = out.count(f"{NAME}: active (1 in_progress)")
    assert 6 <= tries <= 10, "every 30 s for 4 minutes, and the interval's own"
    assert _dispatches(api) == []


@needs_tools
def test_two_changes_start_two_runs_a_minute_apart_at_least(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(2, created_ago=10))
    code, out = _check(tmp_path, api, "240", "900", "910", **_changing(tmp_path, 100, 120))
    assert code == 0
    assert len(_dispatches(api)) == 2
    assert "not again before 1 min" in out


@needs_tools
@pytest.mark.parametrize("text", ["", "{", '{"last_content": null}', '{"last_content": 7}', "[]"])
def test_an_unreadable_digest_keeps_the_interval(tmp_path: Path, api: Stub, text: str) -> None:
    kept = tmp_path / "publish.json"
    kept.write_text(text, encoding="utf-8")
    _runs(api, _run(2, created_ago=10))
    code, _out = _check(
        tmp_path, api, "240", "300", "1100", INGEST_START_PUBLISHED=str(kept), **FAST_SLEEP
    )
    assert code == 0
    assert len(_dispatches(api)) == 3


def test_the_digest_is_where_the_reader_keeps_it() -> None:
    """The script's default is the publisher's own memory of the served prefix."""
    assert "pipeline/out/internal/live/state/publish.json" in SCRIPT.read_text(encoding="utf-8")
    assert DEFAULT_STATE.relative_to(DEFAULT_STATE.parents[3]).as_posix() == (
        "out/internal/live/state"
    )
    assert memory_name(Mode("on")) == "publish.json"
    assert "last_content" in Memory().to_json()


# --- the chances watch and flights-monthly after a live-ingest 204 (CHANCES-WATCH-START) ---

SEEN = f"{NAME}: no active run, newest created 10 min ago: "


def _temp(tmp_path: Path) -> list[str]:
    return sorted(path.name for path in (tmp_path / "runner-temp").iterdir())


def _lines(out: str) -> list[str]:
    return out.strip().splitlines()


@needs_tools
def test_a_live_ingest_204_is_one_chances_watch_dispatch_after_it(
    tmp_path: Path, api: Stub
) -> None:
    _runs(api, _run(3, created_ago=10))
    code, out = _check(tmp_path, api)
    assert (code, _lines(out)) == (
        0,
        [
            f"{SEEN}dispatched (HTTP 204)",
            f"{WATCH}: dispatched (HTTP 204)",
            f"{MONTH}: dispatched (HTTP 204)",
            f"{PREVIEW}: dispatched (HTTP 204)",
        ],
    )
    # in this order, each with `ref` alone
    assert _posts(api) == ["live-ingest", "chances-watch", "flights-monthly", "preview"]
    assert [json.loads(body) for _, body in api.calls("POST")] == [{"ref": BRANCH}] * 4
    assert len(api.calls("GET")) == 1


def _no_dispatch(case: str, tmp_path: Path, api: Stub) -> dict[str, str]:
    """Set up one path on which live-ingest is not dispatched; the knobs it needs."""
    (tmp_path / "runner-temp").mkdir(exist_ok=True)
    api.answer("POST", CHANCES, 204)
    api.answer("POST", MONTHLY, 204)
    api.answer("POST", PAGES, 204)
    if case == "active":
        _runs(api, _run(4, status="in_progress", created_ago=8))
    elif case == "long active":
        _runs(api, _run(4, status="pending", created_ago=45))
    elif case == "quiet":
        _runs(api, _run(3, created_ago=2))
    elif case == "stranded in a row":
        _runs(
            api,
            _run(9, status="queued", created_ago=40),
            _run(8, status="queued", created_ago=75),
            _run(7, created_ago=80),
        )
    elif case == "own dispatch":
        _runs(api, _run(3, created_ago=10))
        _age(tmp_path, "ingest-start.dispatched", 1)
    elif case == "422 hold":
        _runs(api, _run(3, created_ago=10))
        _age(tmp_path, "ingest-start.refused", 5)
    elif case == "refused":
        _runs(api, _run(3, created_ago=10), dispatch=422)
    elif case == "dispatch error":
        _runs(api, _run(3, created_ago=10), dispatch=500)
    elif case == "dispatch hung":
        _runs(api, _run(3, created_ago=10))
        api.delays[("POST", DISPATCHES)] = 8
        return {"INGEST_START_WAIT": "3"}  # the list has the same 3 s, and answers at once
    elif case == "list error":
        api.answer("GET", RUNS, 500, b'{"message": "Server Error"}')
    else:
        assert case == "list unreadable"
        api.answer("GET", RUNS, 200, b"<html>not json</html>")
    return {}


@needs_tools
@pytest.mark.parametrize(
    "case",
    [
        "active",
        "long active",
        "quiet",
        "stranded in a row",
        "own dispatch",
        "422 hold",
        "refused",
        "dispatch error",
        "dispatch hung",
        "list error",
        "list unreadable",
    ],
)
def test_no_live_ingest_dispatch_is_no_chances_watch_flights_monthly_or_preview(
    tmp_path: Path, api: Stub, case: str
) -> None:
    knobs = _no_dispatch(case, tmp_path, api)
    code, out = _check(tmp_path, api, **knobs)
    assert code == 0
    assert [name for name in _posts(api) if name != "live-ingest"] == []
    assert len(_lines(out)) == 1
    assert "chances-watch" not in out
    assert "flights-monthly" not in out
    assert "preview" not in out
    assert not [
        name
        for name in _temp(tmp_path)
        if "chances" in name or "monthly" in name or "preview" in name
    ]


@needs_tools
def test_a_refused_chances_watch_is_one_notice_and_held_30_minutes(
    tmp_path: Path, api: Stub
) -> None:
    _runs(api, _run(3, created_ago=10), chances=422)
    code, out = _check(tmp_path, api)
    refused = f"{WATCH}: the dispatch was refused (HTTP 422): not again before 30 min"
    assert (code, _lines(out)) == (
        0,
        [
            f"{SEEN}dispatched (HTTP 204)",
            f"::notice::{refused}",
            f"{MONTH}: dispatched (HTTP 204)",
            f"{PREVIEW}: dispatched (HTTP 204)",
        ],
    )
    # live-ingest's state is its stamp alone: no 422 hold, no notice kept, nothing stranded
    assert _temp(tmp_path) == [
        "ingest-start.chances-watch.off",
        "ingest-start.chances-watch.refused",
        "ingest-start.dispatched",
        "ingest-start.flights-monthly.day",
    ]
    # the next live-ingest 204 inside the hold dispatches live-ingest alone
    _age(tmp_path, "ingest-start.dispatched", 5)
    code, out = _check(tmp_path, api)
    assert (code, _lines(out)) == (
        0,
        [
            f"{SEEN}dispatched (HTTP 204)",
            f"{WATCH}: the dispatch was refused (HTTP 422) 0 min ago, not again before 30 min",
            f"{PREVIEW}: dispatched (HTTP 204)",
        ],
    )
    assert _posts(api) == [
        "live-ingest",
        "chances-watch",
        "flights-monthly",
        "preview",
        "live-ingest",
        "preview",
    ]
    # 31 minutes on: tried again, and a second refusal is a plain line (one notice per watch)
    _age(tmp_path, "ingest-start.dispatched", 31)
    _age(tmp_path, "ingest-start.chances-watch.refused", 31)
    code, out = _check(tmp_path, api)
    assert (code, _lines(out)) == (
        0,
        [f"{SEEN}dispatched (HTTP 204)", refused, f"{PREVIEW}: dispatched (HTTP 204)"],
    )
    assert _posts(api)[6:] == ["live-ingest", "chances-watch", "preview"]
    # enabled again: the next one goes through
    _age(tmp_path, "ingest-start.dispatched", 31)
    _age(tmp_path, "ingest-start.chances-watch.refused", 31)
    api.answer("POST", CHANCES, 204)
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (0, f"{SEEN}dispatched (HTTP 204){THEN_WATCH}")
    assert _posts(api)[9:] == ["live-ingest", "chances-watch", "preview"]
    assert "ingest-start.refused" not in _temp(tmp_path)


@needs_tools
@pytest.mark.parametrize("fault", ["500", "000"])
def test_a_failed_chances_watch_is_one_notice_and_the_next_cycle_tries_again(
    tmp_path: Path, api: Stub, fault: str
) -> None:
    _runs(api, _run(3, created_ago=10), chances=500)
    knobs = {}
    if fault == "000":  # nothing answers within its time limit
        api.delays[("POST", CHANCES)] = 8
        knobs = {"INGEST_START_ALSO": "3"}  # flights-monthly's too, which answers at once
    code, out = _check(tmp_path, api, **knobs)
    assert (code, _lines(out)) == (
        0,
        [
            f"{SEEN}dispatched (HTTP 204)",
            f"::notice::{WATCH}: the dispatch answered HTTP {fault}:"
            " the next live-ingest dispatch tries again",
            f"{MONTH}: dispatched (HTTP 204)",
            f"{PREVIEW}: dispatched (HTTP 204)",
        ],
    )
    assert _temp(tmp_path) == ["ingest-start.dispatched", "ingest-start.flights-monthly.day"]
    # live-ingest's own quiet holds as ever: no tight retry of either
    code, out = _check(tmp_path, api)
    assert out.strip() == f"{SEEN}dispatched 0 min ago, not again before 4 min"
    # the next cycle
    _age(tmp_path, "ingest-start.dispatched", 5)
    api.delays.clear()
    api.answer("POST", CHANCES, 204)
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (0, f"{SEEN}dispatched (HTTP 204){THEN_WATCH}")
    assert _posts(api) == [
        "live-ingest",
        "chances-watch",
        "flights-monthly",
        "preview",
        "live-ingest",
        "chances-watch",
        "preview",
    ]


@needs_tools
def test_flights_monthly_is_dispatched_once_a_utc_day_per_watch(tmp_path: Path, api: Stub) -> None:
    kept = tmp_path / "runner-temp" / "ingest-start.flights-monthly.day"
    _runs(api, _run(3, created_ago=10))
    outs = [_check(tmp_path, api)[1]]
    assert kept.read_text("utf-8") == "2026-11-17\n"
    _age(tmp_path, "ingest-start.dispatched", 5)
    outs.append(_check(tmp_path, api)[1])
    # the UTC date rolls over
    _age(tmp_path, "ingest-start.dispatched", 5)
    outs.append(_check(tmp_path, api, **_dated(days=1))[1])
    assert kept.read_text("utf-8") == "2026-11-18\n"
    assert [out.strip() for out in outs] == [
        f"{SEEN}dispatched (HTTP 204){THEN}",
        f"{SEEN}dispatched (HTTP 204){THEN_WATCH}",
        f"{SEEN}dispatched (HTTP 204){THEN}",
    ]
    assert _posts(api).count("flights-monthly") == 2
    assert _posts(api).count("chances-watch") == 3
    assert _posts(api).count("preview") == 3


@needs_tools
def test_a_refused_flights_monthly_is_one_notice_and_held_30_minutes(
    tmp_path: Path, api: Stub
) -> None:
    _runs(api, _run(3, created_ago=10), monthly=422)
    refused = f"{MONTH}: the dispatch was refused (HTTP 422): not again before 30 min"
    first = f"{SEEN}dispatched (HTTP 204)\n{WATCH}: dispatched (HTTP 204)"
    then = f"\n{PREVIEW}: dispatched (HTTP 204)"
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (0, f"{first}\n::notice::{refused}{then}")
    assert _temp(tmp_path) == [
        "ingest-start.dispatched",
        "ingest-start.flights-monthly.off",
        "ingest-start.flights-monthly.refused",
    ]
    _age(tmp_path, "ingest-start.dispatched", 5)
    code, out = _check(tmp_path, api)
    assert out.strip() == (
        f"{first}\n{MONTH}: the dispatch was refused (HTTP 422) 0 min ago,"
        f" not again before 30 min{then}"
    )
    _age(tmp_path, "ingest-start.dispatched", 31)
    _age(tmp_path, "ingest-start.flights-monthly.refused", 31)
    code, out = _check(tmp_path, api)
    assert out.strip() == f"{first}\n{refused}{then}"  # one notice per watch
    _age(tmp_path, "ingest-start.dispatched", 31)
    _age(tmp_path, "ingest-start.flights-monthly.refused", 31)
    api.answer("POST", MONTHLY, 204)
    assert _check(tmp_path, api)[1].strip() == f"{first}\n{MONTH}: dispatched (HTTP 204){then}"
    assert _posts(api).count("flights-monthly") == 3
    assert _posts(api).count("chances-watch") == 4


@needs_tools
def test_a_failed_flights_monthly_is_tried_at_the_next_live_ingest_dispatch(
    tmp_path: Path, api: Stub
) -> None:
    _runs(api, _run(3, created_ago=10), monthly=500)
    code, out = _check(tmp_path, api)
    assert code == 0
    assert _lines(out)[-2:] == [
        f"::notice::{MONTH}: the dispatch answered HTTP 500:"
        " the next live-ingest dispatch tries again",
        f"{PREVIEW}: dispatched (HTTP 204)",
    ]
    assert "ingest-start.flights-monthly.day" not in _temp(tmp_path)
    _age(tmp_path, "ingest-start.dispatched", 5)
    api.answer("POST", MONTHLY, 204)
    assert _check(tmp_path, api)[1].strip() == f"{SEEN}dispatched (HTTP 204){THEN}"
    assert _posts(api).count("flights-monthly") == 2


@needs_tools
def test_a_refused_preview_is_one_notice_and_held_30_minutes(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(3, created_ago=10), pages=422)
    refused = f"{PREVIEW}: the dispatch was refused (HTTP 422): not again before 30 min"
    first = f"{SEEN}dispatched (HTTP 204)\n{WATCH}: dispatched (HTTP 204)"
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (
        0,
        f"{first}\n{MONTH}: dispatched (HTTP 204)\n::notice::{refused}",
    )
    # its own state files; live-ingest's is its stamp alone, and the others' as ever
    assert _temp(tmp_path) == [
        "ingest-start.dispatched",
        "ingest-start.flights-monthly.day",
        "ingest-start.preview.off",
        "ingest-start.preview.refused",
    ]
    # the next live-ingest 204 inside the hold: live-ingest and the chances watch go on
    _age(tmp_path, "ingest-start.dispatched", 5)
    code, out = _check(tmp_path, api)
    assert out.strip() == (
        f"{first}\n{PREVIEW}: the dispatch was refused (HTTP 422) 0 min ago,"
        " not again before 30 min"
    )
    assert _posts(api)[4:] == ["live-ingest", "chances-watch"]
    # 31 minutes on: tried again, a second refusal a plain line (one notice per watch)
    _age(tmp_path, "ingest-start.dispatched", 31)
    _age(tmp_path, "ingest-start.preview.refused", 31)
    code, out = _check(tmp_path, api)
    assert out.strip() == f"{first}\n{refused}"
    _age(tmp_path, "ingest-start.dispatched", 31)
    _age(tmp_path, "ingest-start.preview.refused", 31)
    api.answer("POST", PAGES, 204)
    assert _check(tmp_path, api)[1].strip() == f"{first}\n{PREVIEW}: dispatched (HTTP 204)"
    assert _posts(api).count("preview") == 3
    assert _posts(api).count("chances-watch") == 4
    assert "ingest-start.refused" not in _temp(tmp_path)


@needs_tools
@pytest.mark.parametrize("fault", ["500", "000"])
def test_a_failed_preview_is_one_notice_and_the_next_cycle_tries_again(
    tmp_path: Path, api: Stub, fault: str
) -> None:
    _runs(api, _run(3, created_ago=10), pages=500)
    knobs = {}
    if fault == "000":
        # its own cap: the preview has 1 s, the chances watch its usual 10 and needs 1.5
        api.delays[("POST", PAGES)] = 3
        api.delays[("POST", CHANCES)] = 1.5
        knobs = {"INGEST_START_PAGES": "1"}
    code, out = _check(tmp_path, api, **knobs)
    assert (code, _lines(out)) == (
        0,
        [
            f"{SEEN}dispatched (HTTP 204)",
            f"{WATCH}: dispatched (HTTP 204)",
            f"{MONTH}: dispatched (HTTP 204)",
            f"::notice::{PREVIEW}: the dispatch answered HTTP {fault}:"
            " the next live-ingest dispatch tries again",
        ],
    )
    assert _temp(tmp_path) == ["ingest-start.dispatched", "ingest-start.flights-monthly.day"]
    # live-ingest's own quiet holds as ever: no tight retry
    code, out = _check(tmp_path, api)
    assert out.strip() == f"{SEEN}dispatched 0 min ago, not again before 4 min"
    _age(tmp_path, "ingest-start.dispatched", 5)
    api.delays.clear()
    api.answer("POST", PAGES, 204)
    code, out = _check(tmp_path, api)
    assert (code, out.strip()) == (0, f"{SEEN}dispatched (HTTP 204){THEN_WATCH}")
    assert _posts(api).count("preview") == 2


def _first_check() -> str:
    """live-read.yml's first check, cut at 40 s, as the step runs it."""
    run = str(step(load("live-read.yml"), "read", "ingest-start")["run"])
    return run[run.index("timeout 40 bash") :]


CUT = (
    "::notice::ingest-start: live-ingest: the first check took over 40 s and was cut:"
    " the background watch goes on"
)


@needs_tools
def test_the_first_check_fits_the_40_s_cut_with_slow_calls(tmp_path: Path, api: Stub) -> None:
    # scaled from the runner's 36 s budget and 40 s cut to 8 s and 11.5 s: the list and the
    # dispatch take 2 s each, the chances watch does not answer, so it is cut at the budget
    # (under 4 s left), and flights-monthly and the preview find no time left. A follow-up held
    # only by its own 10 s, or by a budget counted from the dispatch, would meet the cut (at 14
    # and 12 s) and print its line instead. The script's own work has 3 s to spare on each side.
    # The time that dispatch is given is noted: never past what the two slow calls leave of the 8 s.
    _runs(api, _run(3, created_ago=10))
    api.delays.update({("GET", RUNS): 2, ("POST", DISPATCHES): 2, ("POST", CHANCES): 13})
    knobs = {"INGEST_START_WAIT": "8", "INGEST_START_ALSO": "10", "INGEST_START_BUDGET": "8"}
    given = tmp_path / "given"
    knobs["GIVEN"] = str(given)
    knobs["BASH_FUNC_curl%%"] = '() { echo "$3 ${*: -1}" >> "$GIVEN"; command curl "$@"; }'
    first = _first_check().replace("timeout 40", "timeout 11.5")
    code, out = _shell(first, tmp_path, api, **knobs)
    assert (code, _lines(out)) == (
        0,
        [
            f"{SEEN}dispatched (HTTP 204)",
            f"::notice::{WATCH}: the dispatch answered HTTP 000:"
            " the next live-ingest dispatch tries again",
            f"::notice::{MONTH}: the check had under 1 s of its 8 s left: not dispatched",
            f"::notice::{PREVIEW}: the check had under 1 s of its 8 s left: not dispatched",
        ],
    )
    assert _posts(api) == ["live-ingest", "chances-watch"]
    seconds, url = given.read_text(encoding="utf-8").splitlines()[-1].split()
    assert url.endswith(CHANCES)
    assert float(seconds) <= 8 - 2 - 2


@needs_tools
def test_a_first_check_cut_at_40_s_leaves_the_watch_going_on(tmp_path: Path, api: Stub) -> None:
    # only the list and the live-ingest dispatch can take past the cut (scaled to 9 s), as
    # before: the cut message is then true, no follow-up is sent, and the next check goes on
    _runs(api, _run(3, created_ago=10))
    api.delays.update({("GET", RUNS): 1.5, ("POST", DISPATCHES): 12})
    knobs = {"INGEST_START_WAIT": "15", "INGEST_START_ALSO": "2", "INGEST_START_BUDGET": "5"}
    code, out = _shell(_first_check().replace("timeout 40", "timeout 9"), tmp_path, api, **knobs)
    assert (code, out.strip()) == (0, CUT)
    assert _posts(api) == ["live-ingest"]
    # the background watch's next check, past this watch's quiet
    api.delays.clear()
    _age(tmp_path, "ingest-start.dispatched", 5)
    assert _check(tmp_path, api)[1].strip() == f"{SEEN}dispatched (HTTP 204){THEN}"


# --- both watches against one API ------------------------------------------------------------


class _Actions:
    """A SYNTHETIC live-ingest whose runs list grows with every dispatch: each run is in
    progress for half a second after its creation, then completed. Every dispatch is recorded
    with its time, the token that sent it and the newest run that token was last told of."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.created: list[float] = [time.time() - 1]  # one run before the watches start
        self.dispatched: list[tuple[float, str, float]] = []
        self.listed: dict[str, float] = {}
        self.followed: list[str] = []
        self.url = ""

    def runs(self, token: str) -> bytes:
        now = time.time()
        with self.lock:
            created = sorted(self.created, reverse=True)
            self.listed[token] = created[0]
        listed = [
            {
                "id": index,
                "status": "in_progress" if now - when < 0.5 else "completed",
                "created_at": datetime.fromtimestamp(when, UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            }
            for index, when in enumerate(created)
        ]
        return json.dumps({"total_count": len(listed), "workflow_runs": listed}).encode()

    def dispatch(self, token: str) -> None:
        when = time.time()
        with self.lock:
            self.created.append(when)
            self.dispatched.append((when, token, self.listed[token]))


@pytest.fixture
def actions() -> Iterator[_Actions]:
    found = _Actions()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:  # noqa: A002, ARG002
            return

        def _send(self, code: int, data: bytes) -> None:
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            self._send(200, found.runs(self.headers.get("Authorization", "")))

        def do_POST(self) -> None:
            length = int(self.headers.get("content-length") or 0)
            if length:
                self.rfile.read(length)
            if "/live-ingest.yml/" in self.path:
                found.dispatch(self.headers.get("Authorization", ""))
            else:
                found.followed.append(self.path.split("/workflows/")[1].split(".yml")[0])
            self._send(204, b"")

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    found.url = f"http://127.0.0.1:{httpd.server_address[1]}"
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield found
    httpd.shutdown()
    httpd.server_close()


@needs_tools
def test_the_two_watches_never_tight_loop_and_the_fallback_waits_for_the_reader(
    tmp_path: Path, actions: _Actions
) -> None:
    # the two watches scaled to seconds, each on its own runner: the reader's (quiet 2, a
    # check every 2 s, for 7 s) and the Flights fallback (quiet 6, a check every second, until
    # its second dispatch), both on one API
    quiet = {"reader-token": 2, "flights-token": 6}
    watches = []
    for name, token, args in (
        ("reader", "reader-token", ("2", "2", "7")),
        ("flights", "flights-token", ("6", "1", "50")),
    ):
        temp = tmp_path / name
        temp.mkdir()
        env = _dated() | {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "HOME": str(tmp_path),
            "NO_PROXY": "*",
            "GITHUB_API_URL": f"{actions.url}/api",
            "GITHUB_REPOSITORY": "viaate/synthetic",
            "GITHUB_REF_NAME": BRANCH,
            "GITHUB_TOKEN": token,
            "RUNNER_TEMP": str(temp),
        }
        watches.append(
            subprocess.Popen(  # noqa: S603 - our own script
                ["bash", str(SCRIPT), *args],  # noqa: S607 - bash from PATH, as on the runner
                cwd=tmp_path,
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
            )
        )
    deadline = time.monotonic() + 50
    while sum("flights" in sent for _, sent, _ in list(actions.dispatched)) < 2:
        if time.monotonic() > deadline:
            break
        time.sleep(0.1)
    (tmp_path / "flights" / "cross-start.stop").touch()
    outs = [watch.communicate(timeout=60)[0] for watch in watches]
    assert [watch.returncode for watch in watches] == [0, 0], outs
    assert sum("flights" in sent for _, sent, _ in actions.dispatched) >= 2, outs
    assert "::notice::" not in "".join(outs)
    # every dispatch came at least its own watch's quiet (less 1 s: the API's times are whole
    # seconds) after the newest run its check was told of, whoever started that run: the
    # fallback never starts one while the reader's watch keeps starting them
    for when, sent, newest in actions.dispatched:
        assert when - newest >= quiet[sent.removeprefix("Bearer ")] - 1, (sent, outs)
    for token, least in quiet.items():
        own = [when for when, sent, _ in actions.dispatched if sent == f"Bearer {token}"]
        assert own, outs  # the fallback's first once the reader's watch has ended
        # and its own never closer than its quiet: no tight loop
        assert all(later - earlier >= least - 1 for earlier, later in itertools.pairwise(own))
    # one chances watch and one preview for each live-ingest run, flights-monthly once for each
    # watch
    assert actions.followed.count("chances-watch") == len(actions.dispatched)
    assert actions.followed.count("preview") == len(actions.dispatched)
    assert actions.followed.count("flights-monthly") == 2


# --- the workflows ---------------------------------------------------------------------------


def _names(workflow: dict[Any, Any], job: str) -> list[str]:
    return [
        str(item.get("id") or item.get("name") or item.get("uses")) for item in steps(workflow, job)
    ]


@pytest.mark.parametrize("name", sorted(LOOPS))
def test_each_loop_job_starts_live_ingest_before_its_loop_step(name: str) -> None:
    workflow = load(name)
    job = LOOPS[name]
    names = _names(workflow, job)
    # before the cross-start step, which stays right before the loop step
    assert names.index("ingest-start") + 1 == names.index("cross-start")
    assert names.index("cross-start") + 1 == names.index("loop")
    start = step(workflow, job, "ingest-start")
    loop = step(workflow, job, "loop")
    assert start["if"] == loop["if"]
    assert start["continue-on-error"] is True
    assert start["timeout-minutes"] == 1
    assert start["working-directory"] == "."
    assert start["env"] == {"GITHUB_TOKEN": "${{ github.token }}"}
    run = str(start["run"])
    quiet = QUIET[name]
    assert f"setsid bash .github/scripts/ingest-start.sh {quiet} 300 19800 \\\n" in run
    assert f"timeout 40 bash .github/scripts/ingest-start.sh {quiet} \\\n" in run
    assert run.index("setsid bash") < run.index("timeout 40 bash")
    # the watch ends before the job's own timeout
    assert 60 * int(workflow["jobs"][job]["timeout-minutes"]) > 19800
    text = json.dumps(steps(workflow, job))
    assert text.count("ingest-start.sh") == 2


@pytest.mark.parametrize("name", sorted(LOOPS))
def test_the_stop_step_runs_on_always_and_ends_every_watch(name: str) -> None:
    stop = step(load(name), LOOPS[name], "cross-stop")
    assert "always()" in str(stop["if"])
    run = str(stop["run"])
    assert 'touch "$temp/cross-start.stop"' in run
    # the closings reader's loop also runs the storm watch (STORM-REPORT)
    watches = {"live-read.yml": "cross-start ingest-start storm-start"}
    assert f"for watch in {watches.get(name, 'cross-start ingest-start')}; do" in run
    assert "env" not in stop


def test_only_the_two_loops_run_the_script() -> None:
    users = sorted(
        path.name
        for path in (REPO_ROOT / ".github" / "workflows").glob("*.yml")
        if "ingest-start.sh" in json.dumps(load(path.name)["jobs"])  # its steps, not comments
    )
    assert users == ["flights-live.yml", "live-read.yml"]


def test_no_new_secret_variable_or_environment() -> None:
    def names(workflow: str, kind: str) -> set[str]:
        text = (REPO_ROOT / ".github" / "workflows" / workflow).read_text(encoding="utf-8")
        return set(re.findall(rf"{kind}\.([A-Z_]+)", text))

    secrets = {"CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "SNOWLIGHT_LIVE_TOKEN"}
    assert names("live-read.yml", "secrets") == secrets
    assert names("flights-live.yml", "secrets") == secrets
    assert names("live-read.yml", "vars") == {"LIVE_PUBLISH", "SNOWLIGHT_API_ROOT"}
    assert names("flights-live.yml", "vars") == {"SNOWLIGHT_API_ROOT"}
    assert load("live-read.yml")["jobs"]["read"]["environment"] == "live"
    assert load("flights-live.yml")["jobs"]["live"]["environment"] == "live"


def test_live_ingest_changes_only_its_group() -> None:
    workflow = load("live-ingest.yml")
    assert workflow["concurrency"] == {"group": "live-ingest-2", "cancel-in-progress": False}
    # The iPhones' job stands beside the others (test_notify_workflow.py): they are as they were.
    assert workflow["jobs"].pop("phones")["needs"] == ["check", "publish"]
    jobs = json.dumps(workflow["jobs"], sort_keys=True).encode()
    assert hashlib.sha256(jobs).hexdigest() == INGEST_JOBS
    rest = {str(key): value for key, value in workflow.items() if key != "concurrency"}
    whole = json.dumps(rest, sort_keys=True).encode()
    assert hashlib.sha256(whole).hexdigest() == INGEST_REST


def _shell(script: str, tmp_path: Path, api: Stub, **knobs: str) -> tuple[int, str]:
    done = subprocess.run(  # noqa: S603 - the workflow's own step, from the repository's root
        ["bash", "-e", "-c", script],  # noqa: S607 - bash from PATH, as on the runner
        cwd=REPO_ROOT,
        env=_env(tmp_path, api, **knobs),
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    return done.returncode, done.stdout + done.stderr


def _leads(pid: int) -> None:
    """Wait until ``setsid`` has given the process a group of its own."""
    deadline = time.monotonic() + 20
    while os.getpgid(pid) != pid:
        assert time.monotonic() < deadline, "setsid never ran"
        time.sleep(0.02)


def _alive(pgid: int) -> bool:
    found = subprocess.run(
        ["ps", "-eo", "pgid=,stat="],  # noqa: S607 - ps from PATH
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    return any(
        line.split()[0] == str(pgid) and not line.split()[1].startswith("Z")
        for line in found.splitlines()
        if line.strip()
    )


@needs_tools
@pytest.mark.parametrize("name", sorted(LOOPS))
def test_the_start_step_dispatches_at_once_and_the_stop_step_ends_the_watch(
    tmp_path: Path, api: Stub, name: str
) -> None:
    _runs(api, _run(3, created_ago=10))
    workflow = load(name)
    quiet = QUIET[name]
    start = str(step(workflow, LOOPS[name], "ingest-start")["run"])
    stop = str(step(workflow, LOOPS[name], "cross-stop")["run"])
    begin = time.monotonic()
    code, out = _shell(start.replace(f" {quiet} 300 19800", " 2 1 60"), tmp_path, api)
    assert code == 0
    assert time.monotonic() - begin < 50  # the step does not wait for the watch's 60 s
    assert out.strip() == (
        f"{NAME}: no active run, newest created 10 min ago: dispatched (HTTP 204){THEN}"
    )
    temp = tmp_path / "runner-temp"
    pgid = int((temp / "ingest-start.pgid").read_text(encoding="utf-8"))
    deadline = time.monotonic() + 40
    while len(api.calls("GET")) < 3 and time.monotonic() < deadline:
        time.sleep(0.1)
    assert len(api.calls("GET")) >= 3  # the background checks every interval
    assert _alive(pgid)
    code, out = _shell(stop, tmp_path, api)
    assert code == 0
    assert f"{NAME}: no active run" in out  # the background checks' lines
    deadline = time.monotonic() + 5
    while _alive(pgid) and time.monotonic() < deadline:
        time.sleep(0.1)
    assert not _alive(pgid)


@needs_tools
@pytest.mark.parametrize("name", sorted(LOOPS))
def test_the_stop_step_never_ends_a_group_that_is_not_the_ingest_watch(
    tmp_path: Path, api: Stub, name: str
) -> None:
    other = subprocess.Popen(["setsid", "sleep", "30"])  # noqa: S607 - from PATH
    try:
        _leads(other.pid)
        temp = tmp_path / "runner-temp"
        temp.mkdir(exist_ok=True)
        (temp / "ingest-start.pgid").write_text(str(other.pid), encoding="utf-8")
        code, out = _shell(str(step(load(name), LOOPS[name], "cross-stop")["run"]), tmp_path, api)
        assert (code, out) == (0, "")
        assert _alive(other.pid)
    finally:
        other.kill()
        other.wait()


def test_the_chances_watch_takes_a_dispatch_on_the_default_branch_only() -> None:
    workflow = load("chances-watch.yml")
    assert workflow[True]["workflow_dispatch"] is None  # no input
    assert workflow[True]["workflow_run"] == {"workflows": ["live-ingest"], "types": ["requested"]}
    rule = str(workflow["jobs"]["chances"]["if"])
    assert (
        "(github.event_name == 'workflow_dispatch'"
        " && github.ref_name == github.event.repository.default_branch)"
    ) in rule
    assert rule.count("default_branch") == 2  # each event on the default branch alone
    assert "inputs" not in json.dumps(workflow)


def test_the_script_dispatches_four_workflows_with_time_limits() -> None:
    text = SCRIPT.read_text(encoding="utf-8")
    assert sorted(set(re.findall(r"follow ([a-z-]+) ", text))) == [
        "chances-watch",
        "flights-monthly",
        "preview",
    ]
    # each follow-up with its own cap: the preview's is its own knob
    assert 'follow chances-watch "$now" "$begun" "$also"\n' in text
    assert 'follow flights-monthly "$now" "$begun" "$also" daily\n' in text
    assert 'follow preview "$now" "$begun" "$pages"\n' in text
    assert text.count("/dispatches") == 2  # live-ingest's, and the follow-ups'
    calls = [line for line in text.splitlines() if "curl " in line]
    assert len(calls) == 3
    assert all("--max-time" in line for line in calls)
    for banned in ("/rerun", "/cancel", "gh workflow", "gh run"):
        assert banned not in text


@pytest.mark.parametrize("name", sorted(LOOP_FILES))
def test_the_loop_workflows_are_unchanged(name: str) -> None:
    data = (REPO_ROOT / ".github" / "workflows" / name).read_bytes()
    assert hashlib.sha256(data).hexdigest() == LOOP_FILES[name]
