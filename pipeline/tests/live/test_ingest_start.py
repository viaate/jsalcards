"""LIVE-INGEST-FREE: live-ingest runs without the owner's timer.

``.github/scripts/ingest-start.sh`` against a loopback stub of the Actions API (SYNTHETIC runs
and ids), the start steps of live-read.yml's reader job and flights-live.yml's ``live`` job and
their shared stop step, and live-ingest.yml's new concurrency group (docs/live.md, "live-ingest
without the timer").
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
    REPO_ROOT,
    Stub,
    load,
    needs_tools,
    step,
    steps,
    stub,
)

SCRIPT = REPO_ROOT / ".github" / "scripts" / "ingest-start.sh"
BRANCH = "synthetic-main"
RUNS = "/api/repos/viaate/synthetic/actions/workflows/live-ingest.yml/runs"
DISPATCHES = "/api/repos/viaate/synthetic/actions/workflows/live-ingest.yml/dispatches"
NAME = "ingest-start: live-ingest"
LOOPS = {"live-read.yml": "read", "flights-live.yml": "live"}
QUIET = {"live-read.yml": 240, "flights-live.yml": 540}
# sha256 of live-ingest.yml's canonical JSON before LIVE-INGEST-FREE (e91c726): its jobs, and
# the whole workflow but its concurrency group
INGEST_JOBS = "2b775e922c9a5ab36af69b45eea7d9038cf2d63b674e3ee8d9cafef6f8d4fd9d"
INGEST_REST = "828263ff8114497db4c6892a2863e5bde84f6cb2e3274d23d315124313d250ea"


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


def _runs(api: Stub, *runs: dict[str, object], dispatch: int = 204) -> None:
    api.answer("GET", RUNS, 200, {"total_count": len(runs), "workflow_runs": list(runs)})
    api.answer("POST", DISPATCHES, dispatch)


def _env(tmp_path: Path, api: Stub) -> dict[str, str]:
    temp = tmp_path / "runner-temp"
    temp.mkdir(exist_ok=True)
    return {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": str(tmp_path),
        "NO_PROXY": "*",
        "GITHUB_API_URL": f"{api.url}/api",
        "GITHUB_REPOSITORY": "viaate/synthetic",
        "GITHUB_REF_NAME": BRANCH,
        "GITHUB_TOKEN": "synthetic-token",
        "RUNNER_TEMP": str(temp),
    }


def _check(tmp_path: Path, api: Stub, *args: str) -> tuple[int, str]:
    done = subprocess.run(  # noqa: S603 - our own script
        ["bash", str(SCRIPT), *(args or ("240",))],  # noqa: S607 - bash from PATH, as on the runner
        cwd=tmp_path,
        env=_env(tmp_path, api),
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    return done.returncode, done.stdout + done.stderr


def _dispatches(api: Stub) -> list[dict[str, Any]]:
    return [json.loads(body) for path, body in api.calls("POST") if path == DISPATCHES]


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
        f"{NAME}: no active run, newest created 6 min ago: dispatched (HTTP 204)",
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
    assert (code, out.strip()) == (0, f"{NAME}: no run listed: dispatched (HTTP 204)")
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
        f"{NAME}: no active run, newest created 5760 min ago: dispatched (HTTP 204)",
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
        f"{NAME}: no active run, newest created 31 min ago: dispatched (HTTP 204)",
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
    assert _check(tmp_path, api)[1].strip() == f"{seen}dispatched (HTTP 204)"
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
    assert _check(tmp_path, api)[1].strip() == f"{seen}dispatched (HTTP 204)"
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
            == f"{NAME}: no active run, newest created 20 min ago: dispatched (HTTP 204)"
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
        assert out.strip() == seen + "dispatched (HTTP 204)"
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
    begin = time.monotonic()
    # 3-second intervals and an 11-second limit: three checks at about 3, 6 and 9 s (bash's
    # SECONDS counts whole seconds from the shell's start second, so it can read one second
    # ahead; the third still runs while each check takes under a second, and a fourth never
    # can: 9 + 3 is past 11 at any speed)
    code, out = _check(tmp_path, api, "240", "3", "11")
    took = time.monotonic() - begin
    assert code == 0
    assert out.count(f"{NAME}: active (1 in_progress)") == 3
    assert took < 18


@needs_tools
def test_a_watch_dispatches_at_most_once_an_interval(tmp_path: Path, api: Stub) -> None:
    # a quiet of 2 s and 3-second intervals: a dispatch at every check, never two in one
    _runs(api, _run(2, created_ago=10))
    code, out = _check(tmp_path, api, "2", "3", "11")
    assert code == 0
    assert out.count("dispatched (HTTP 204)") == 3
    assert len(_dispatches(api)) == 3


@needs_tools
def test_a_watch_ends_at_the_shared_stop_file(tmp_path: Path, api: Stub) -> None:
    _runs(api, _run(2, status="in_progress", created_ago=1))
    (tmp_path / "runner-temp").mkdir()
    (tmp_path / "runner-temp" / "cross-start.stop").touch()
    begin = time.monotonic()
    code, out = _check(tmp_path, api, "240", "1", "60")
    assert code == 0
    assert time.monotonic() - begin < 10
    assert "ingest-start" not in out


# --- both watches against one API ------------------------------------------------------------


class _Actions:
    """A SYNTHETIC live-ingest whose runs list grows with every dispatch: each run is in
    progress for half a second after its creation, then completed. Every dispatch is recorded
    with its time and the token that sent it."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.created: list[float] = [time.time() - 1]  # one run before the watches start
        self.dispatched: list[tuple[float, str]] = []
        self.url = ""

    def runs(self) -> bytes:
        now = time.time()
        with self.lock:
            created = sorted(self.created, reverse=True)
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
            self.dispatched.append((when, token))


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
            self._send(200, found.runs())

        def do_POST(self) -> None:
            length = int(self.headers.get("content-length") or 0)
            if length:
                self.rfile.read(length)
            found.dispatch(self.headers.get("Authorization", ""))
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
    # check every 2 s, for 7 s) and the Flights fallback (quiet 6, a check every second, for
    # 20 s), both on one API
    watches = []
    for name, token, args in (
        ("reader", "reader-token", ("2", "2", "7")),
        ("flights", "flights-token", ("6", "1", "20")),
    ):
        temp = tmp_path / name
        temp.mkdir()
        env = {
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
    outs = [watch.communicate(timeout=60)[0] for watch in watches]
    assert [watch.returncode for watch in watches] == [0, 0], outs
    assert "::notice::" not in "".join(outs)
    by = {"Bearer reader-token": "reader", "Bearer flights-token": "flights"}
    reader = [when for when, sent in actions.dispatched if by.get(sent) == "reader"]
    flights = [when for when, sent in actions.dispatched if by.get(sent) == "flights"]
    assert reader, outs
    assert flights, outs  # the fallback starts one once the reader's watch has ended
    # no two runs closer than the smaller quiet (less 1 s: the API's times are whole seconds)
    created = sorted(actions.created)
    assert all(later - earlier >= 1 for earlier, later in itertools.pairwise(created))
    # the fallback never starts one while the reader's watch keeps starting them, and its own
    # come at least its quiet (less 1 s) after the run before
    assert min(flights) > max(reader)
    assert min(flights) - max(reader) >= 5
    assert all(later - earlier >= 5 for earlier, later in itertools.pairwise(flights))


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
def test_the_stop_step_runs_on_always_and_ends_both_watches(name: str) -> None:
    stop = step(load(name), LOOPS[name], "cross-stop")
    assert "always()" in str(stop["if"])
    run = str(stop["run"])
    assert 'touch "$temp/cross-start.stop"' in run
    assert "for watch in cross-start ingest-start; do" in run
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
    jobs = json.dumps(workflow["jobs"], sort_keys=True).encode()
    assert hashlib.sha256(jobs).hexdigest() == INGEST_JOBS
    rest = {str(key): value for key, value in workflow.items() if key != "concurrency"}
    whole = json.dumps(rest, sort_keys=True).encode()
    assert hashlib.sha256(whole).hexdigest() == INGEST_REST


def _shell(script: str, tmp_path: Path, api: Stub) -> tuple[int, str]:
    done = subprocess.run(  # noqa: S603 - the workflow's own step, from the repository's root
        ["bash", "-e", "-c", script],  # noqa: S607 - bash from PATH, as on the runner
        cwd=REPO_ROOT,
        env=_env(tmp_path, api),
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    return done.returncode, done.stdout + done.stderr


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
    assert time.monotonic() - begin < 15  # the step does not wait for the watch
    assert out.strip() == f"{NAME}: no active run, newest created 10 min ago: dispatched (HTTP 204)"
    temp = tmp_path / "runner-temp"
    pgid = int((temp / "ingest-start.pgid").read_text(encoding="utf-8"))
    assert _alive(pgid)
    deadline = time.monotonic() + 15
    while len(api.calls("GET")) < 3 and time.monotonic() < deadline:
        time.sleep(0.2)
    assert len(api.calls("GET")) >= 3  # the background checks every interval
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
        time.sleep(0.3)
        temp = tmp_path / "runner-temp"
        temp.mkdir(exist_ok=True)
        (temp / "ingest-start.pgid").write_text(str(other.pid), encoding="utf-8")
        code, out = _shell(str(step(load(name), LOOPS[name], "cross-stop")["run"]), tmp_path, api)
        assert (code, out) == (0, "")
        assert _alive(other.pid)
    finally:
        other.kill()
        other.wait()
