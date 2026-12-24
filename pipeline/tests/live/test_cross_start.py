"""LIVE-CROSS-START: the closings reader and the Flights loop restart each other.

``.github/scripts/cross-start.sh`` against a loopback stub of the Actions API (SYNTHETIC runs
and ids), and the start and stop steps of live-read.yml's reader job and flights-live.yml's
``live`` job (docs/live.md "The reader", docs/flights.md "The live loop").
"""

import hashlib
import json
import os
import socket
import subprocess
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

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

SCRIPT = REPO_ROOT / ".github" / "scripts" / "cross-start.sh"
BRANCH = "synthetic-main"
LOOPS = {"live-read.yml": "read", "flights-live.yml": "live"}
OTHER = {"live-read.yml": "flights-live.yml", "flights-live.yml": "live-read.yml"}
UNCHANGED = {
    # sha256 of each step's canonical JSON before LIVE-CROSS-START (a4bbc53): the loop steps,
    # their successors and the reader's reap are not changed in any way
    ("live-read.yml", "loop"): "85330b5f67154adcb69f33737339c1aca4ba89564c925abd9f7947f64c834136",
    ("live-read.yml", "successor"): (
        "2aca58b145661e13718a20a49047fe16422f41bcd7595e742d49f3630f924fe5"
    ),
    ("live-read.yml", "reap"): "9510a93449881a73d2cd89529e69bc6d281b1e76a656aa014e35e9647d07181b",
    ("flights-live.yml", "loop"): (
        "e47c10d9aaf30f0c26c0ec3bcb4b19120b49d429048a9c104c18f9f460363234"
    ),
    ("flights-live.yml", "successor"): (
        "271a8078d926fad1f2bc533b1c5acaff5b90f55389bc9f326f7402cc68ce05f7"
    ),
}


@pytest.fixture
def api(stub: Stub) -> Stub:  # noqa: F811 - the loopback stub of test_live_workflows
    return stub


def _path(workflow: str, what: str) -> str:
    return f"/api/repos/viaate/synthetic/actions/workflows/{workflow}/{what}"


def _stamp(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def _run(  # noqa: PLR0913 - a run's own fields
    id_: int,
    *,
    status: str = "completed",
    conclusion: str | None = None,
    created_ago: float = 60,
    ended_ago: float | None = None,
    event: str = "schedule",
) -> dict[str, object]:
    """A SYNTHETIC run, its times in minutes before now."""
    now = datetime.now(UTC)
    created = now - timedelta(minutes=created_ago)
    updated = now - timedelta(minutes=created_ago if ended_ago is None else ended_ago)
    return {
        "id": id_,
        "event": event,
        "status": status,
        "conclusion": conclusion,
        "created_at": _stamp(created),
        "updated_at": _stamp(updated),
    }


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


def _check(tmp_path: Path, api: Stub, workflow: str, *extra: str, **env: str) -> tuple[int, str]:
    done = subprocess.run(  # noqa: S603 - our own script
        ["bash", str(SCRIPT), workflow, *extra],  # noqa: S607 - bash from PATH, as on the runner
        cwd=tmp_path,
        env=_env(tmp_path, api) | env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    return done.returncode, done.stdout + done.stderr


def _runs(api: Stub, workflow: str, *runs: dict[str, object]) -> None:
    api.answer(
        "GET", _path(workflow, "runs"), 200, {"total_count": len(runs), "workflow_runs": list(runs)}
    )
    api.answer("POST", _path(workflow, "dispatches"), 204)
    api.answer("GET", _path(workflow, "").removesuffix("/"), 200, {"state": "active"})


def _dispatches(api: Stub, workflow: str) -> list[dict[str, Any]]:
    return [
        json.loads(body)
        for path, body in api.calls("POST")
        if path == _path(workflow, "dispatches")
    ]


# --- the script ------------------------------------------------------------------------------


@needs_tools
def test_an_active_run_starts_nothing(tmp_path: Path, api: Stub) -> None:
    _runs(
        api,
        "flights-live.yml",
        _run(2, status="in_progress", created_ago=90),
        _run(1, conclusion="failure", created_ago=400, ended_ago=95),
    )
    code, out = _check(tmp_path, api, "flights-live.yml")
    assert code == 0
    assert out.strip() == "cross-start: flights-live: active (1 in_progress)"
    assert _dispatches(api, "flights-live.yml") == []
    # the newest 100 runs on this branch, with the job's token, in one call
    (path, _), *_ = api.calls("GET")
    assert path.startswith(_path("flights-live.yml", "runs") + "?")
    assert f"branch={BRANCH}" in path
    assert "per_page=100" in path
    assert len(api.calls("GET")) == 1


@needs_tools
@pytest.mark.parametrize("workflow", ["live-read.yml", "flights-live.yml"])
@pytest.mark.parametrize("conclusion", ["failure", "timed_out", "startup_failure", "success"])
def test_a_run_ended_14_minutes_ago_starts_one_with_ref_alone(
    tmp_path: Path, api: Stub, workflow: str, conclusion: str
) -> None:
    _runs(api, workflow, _run(7, conclusion=conclusion, created_ago=300, ended_ago=14))
    code, out = _check(tmp_path, api, workflow)
    assert code == 0
    name = workflow.removesuffix(".yml")
    assert out.strip() == (
        f"cross-start: {name}: no active run, newest {conclusion} ended 14 min ago:"
        " dispatched (HTTP 204)"
    )
    # live-read: no mode (LIVE_PUBLISH decides); flights-live: no after (its check runs in full)
    assert _dispatches(api, workflow) == [{"ref": BRANCH}]


@needs_tools
def test_a_failure_ended_5_minutes_ago_starts_nothing(tmp_path: Path, api: Stub) -> None:
    _runs(api, "live-read.yml", _run(7, conclusion="failure", created_ago=300, ended_ago=5))
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    assert "newest failure ended 5 min ago: nothing starts before 10 min" in out
    assert _dispatches(api, "live-read.yml") == []


@needs_tools
@pytest.mark.parametrize("conclusion", ["cancelled", "skipped"])
def test_a_cancelled_newest_run_is_respected(tmp_path: Path, api: Stub, conclusion: str) -> None:
    _runs(
        api,
        "live-read.yml",
        _run(8, conclusion=conclusion, created_ago=200, ended_ago=60),
        _run(7, conclusion="failure", created_ago=500, ended_ago=190),
    )
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    assert f"newest {conclusion} ended 60 min ago: a cancel is respected, nothing starts" in out
    assert _dispatches(api, "live-read.yml") == []


@needs_tools
def test_a_success_with_no_successor_ended_12_minutes_ago_starts_one(
    tmp_path: Path, api: Stub
) -> None:
    _runs(api, "live-read.yml", _run(9, conclusion="success", created_ago=330, ended_ago=12))
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    assert "newest success ended 12 min ago: dispatched (HTTP 204)" in out
    assert _dispatches(api, "live-read.yml") == [{"ref": BRANCH}]


@needs_tools
def test_a_run_stranded_in_queued_for_40_minutes_counts_as_dead(tmp_path: Path, api: Stub) -> None:
    _runs(
        api,
        "flights-live.yml",
        _run(11, status="queued", created_ago=40),
        _run(10, conclusion="failure", created_ago=400, ended_ago=70),
    )
    code, out = _check(tmp_path, api, "flights-live.yml")
    assert code == 0
    assert "newest queued 40 min ago and never started: dispatched (HTTP 204)" in out
    assert _dispatches(api, "flights-live.yml") == [{"ref": BRANCH}]


@needs_tools
def test_a_run_queued_for_5_minutes_counts_as_active(tmp_path: Path, api: Stub) -> None:
    _runs(
        api,
        "live-read.yml",
        _run(12, status="queued", created_ago=5),
        _run(11, status="queued", created_ago=45),  # stranded: not counted
        _run(10, conclusion="failure", created_ago=400, ended_ago=70),
    )
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    assert out.strip() == "cross-start: live-read: active (1 queued)"
    assert _dispatches(api, "live-read.yml") == []


@needs_tools
def test_every_active_status_counts(tmp_path: Path, api: Stub) -> None:
    statuses = ("pending", "waiting", "requested", "in_progress")
    _runs(
        api, "live-read.yml", *(_run(i, status=s, created_ago=50) for i, s in enumerate(statuses))
    )
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    assert out.strip() == (
        "cross-start: live-read: active (1 in_progress, 1 pending, 1 requested, 1 waiting)"
    )
    assert _dispatches(api, "live-read.yml") == []


@needs_tools
@pytest.mark.parametrize(
    ("code", "body", "said"),
    [
        (500, b'{"message": "Server Error"}', "the runs could not be listed (HTTP 500)"),
        (200, b"<html>not json</html>", "the runs list was unreadable"),
        (200, b'{"message": "no runs key"}', "the runs list was unreadable"),
    ],
)
def test_a_list_that_fails_is_one_notice_and_no_dispatch(
    tmp_path: Path, api: Stub, code: int, body: bytes, said: str
) -> None:
    api.answer("GET", _path("flights-live.yml", "runs"), code, body)
    api.answer("POST", _path("flights-live.yml", "dispatches"), 204)
    exit_code, out = _check(tmp_path, api, "flights-live.yml")
    assert exit_code == 0
    lines = out.strip().splitlines()
    assert lines == [f"::notice::cross-start: flights-live: {said}: nothing starts"]
    assert _dispatches(api, "flights-live.yml") == []


@needs_tools
def test_a_disabled_workflow_is_one_notice_and_no_retry(tmp_path: Path, api: Stub) -> None:
    _runs(api, "live-read.yml", _run(7, conclusion="failure", created_ago=300, ended_ago=14))
    api.answer("POST", _path("live-read.yml", "dispatches"), 422, {"message": "disabled"})
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    lines = out.strip().splitlines()
    assert len(lines) == 1
    assert lines[0].startswith("::notice::cross-start: live-read: no active run, newest failure")
    assert "the dispatch answered HTTP 422: not tried again before 30 min" in lines[0]
    assert len(_dispatches(api, "live-read.yml")) == 1
    # the next check inside 30 minutes does not try again
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    assert "not again before 30 min" in out
    assert len(_dispatches(api, "live-read.yml")) == 1


@needs_tools
def test_a_second_dispatch_inside_30_minutes_is_refused(tmp_path: Path, api: Stub) -> None:
    _runs(api, "flights-live.yml", _run(7, conclusion="failure", created_ago=300, ended_ago=14))
    assert "dispatched (HTTP 204)" in _check(tmp_path, api, "flights-live.yml")[1]
    code, out = _check(tmp_path, api, "flights-live.yml")
    assert code == 0
    assert "dispatched 0 min ago, not again before 30 min" in out
    assert len(_dispatches(api, "flights-live.yml")) == 1
    # 31 minutes on, the loop still dead: one more
    stamp = tmp_path / "runner-temp" / "cross-start-flights-live.dispatched"
    stamp.write_text(str(int(time.time()) - 31 * 60), encoding="utf-8")
    assert "dispatched (HTTP 204)" in _check(tmp_path, api, "flights-live.yml")[1]
    assert len(_dispatches(api, "flights-live.yml")) == 2
    # the refusal is per workflow
    _runs(api, "live-read.yml", _run(7, conclusion="failure", created_ago=300, ended_ago=14))
    assert "dispatched (HTTP 204)" in _check(tmp_path, api, "live-read.yml")[1]


@needs_tools
def test_no_run_listed_starts_nothing(tmp_path: Path, api: Stub) -> None:
    _runs(api, "live-read.yml")
    code, out = _check(tmp_path, api, "live-read.yml")
    assert (code, out.strip()) == (0, "cross-start: live-read: no run listed: nothing starts")
    assert _dispatches(api, "live-read.yml") == []


@needs_tools
def test_the_run_that_ended_last_decides_whatever_the_order(tmp_path: Path, api: Stub) -> None:
    # listed out of order: the cancel ended last, though created first
    _runs(
        api,
        "live-read.yml",
        _run(8, conclusion="failure", created_ago=100, ended_ago=40),
        _run(7, conclusion="cancelled", created_ago=500, ended_ago=30),
    )
    assert (
        "newest cancelled ended 30 min ago: a cancel is respected"
        in (_check(tmp_path, api, "live-read.yml")[1])
    )
    assert _dispatches(api, "live-read.yml") == []


# flights-live's `check` job ends a start in about 8 s while a loop runs (46222550102 inside
# loop 46207235549, Nov 29): a run created after the loop that ended long before it
def _check_ended(id_: int) -> dict[str, object]:
    return _run(id_, conclusion="success", created_ago=180, ended_ago=180)


@needs_tools
def test_a_cancelled_loop_is_respected_past_a_newer_quick_check(tmp_path: Path, api: Stub) -> None:
    _runs(
        api,
        "flights-live.yml",
        _check_ended(9),
        _run(8, conclusion="cancelled", created_ago=300, ended_ago=15, event="workflow_dispatch"),
    )
    code, out = _check(tmp_path, api, "flights-live.yml")
    assert code == 0
    assert out.strip() == (
        "cross-start: flights-live: no active run, newest cancelled ended 15 min ago:"
        " a cancel is respected, nothing starts"
    )
    assert _dispatches(api, "flights-live.yml") == []


def _timer_checks(count: int, newest_ago: float) -> list[dict[str, object]]:
    """SYNTHETIC timer starts the `check` job ended in seconds, newest first, 5 minutes apart."""
    return [
        _run(
            500 + count - index,
            conclusion="success",
            created_ago=newest_ago + 5 * index,
            ended_ago=newest_ago + 5 * index - 0.15,
            event="workflow_run",
        )
        for index in range(count)
    ]


def _paged(tmp_path: Path, api: Stub, workflow: str, runs: list[dict[str, object]]) -> str:
    """Check once to learn the page size asked for, then answer as GitHub does: that many of the
    newest runs, and check again."""
    _runs(api, workflow, *runs)
    _check(tmp_path, api, workflow)
    (path, _), *_ = api.calls("GET")
    asked = int(parse_qs(urlsplit(path).query)["per_page"][0])
    api.seen.clear()
    for name in ("cross-start-flights-live.dispatched", "cross-start-live-read.dispatched"):
        (tmp_path / "runner-temp" / name).unlink(missing_ok=True)
    _runs(api, workflow, *runs[:asked])
    code, out = _check(tmp_path, api, workflow)
    assert code == 0
    return out.strip()


@needs_tools
def test_the_loop_stays_listed_past_25_timer_checks(tmp_path: Path, api: Stub) -> None:
    # the owner's timer ran through a 200-minute-old loop and then left a 70-minute gap: with
    # only the newest 20 runs listed the loop is gone and the last quick check reads as dead
    loop = _run(400, status="in_progress", created_ago=200, event="workflow_dispatch")
    older = _run(399, conclusion="success", created_ago=500, ended_ago=199)
    out = _paged(tmp_path, api, "flights-live.yml", [*_timer_checks(25, 70), loop, older])
    assert out == "cross-start: flights-live: active (1 in_progress)"
    assert _dispatches(api, "flights-live.yml") == []


@needs_tools
def test_a_cancelled_loop_is_respected_past_25_timer_checks(tmp_path: Path, api: Stub) -> None:
    # the timer stopped while the loop ran (as on Nov 25 at 16:10Z), then a person cancelled it
    loop = _run(400, conclusion="cancelled", created_ago=200, ended_ago=15, event="schedule")
    older = _run(399, conclusion="success", created_ago=500, ended_ago=199)
    out = _paged(tmp_path, api, "flights-live.yml", [*_timer_checks(25, 70), loop, older])
    assert out == (
        "cross-start: flights-live: no active run, newest cancelled ended 15 min ago:"
        " a cancel is respected, nothing starts"
    )
    assert _dispatches(api, "flights-live.yml") == []


@needs_tools
def test_a_second_stranded_run_starts_nothing_more(tmp_path: Path, api: Stub) -> None:
    # GitHub strands every new run: the watch's own dispatch is stranded too, so no third
    _runs(
        api,
        "live-read.yml",
        _run(12, status="queued", created_ago=40, event="workflow_dispatch"),
        _run(11, status="queued", created_ago=75, event="workflow_dispatch"),
        _run(10, conclusion="failure", created_ago=400, ended_ago=90),
    )
    seen = (
        "cross-start: live-read: no active run, newest queued 40 min ago and never started,"
        " 2 runs stranded: nothing starts"
    )
    code, out = _check(tmp_path, api, "live-read.yml")
    assert (code, out.strip()) == (0, f"::notice::{seen}")
    code, out = _check(tmp_path, api, "live-read.yml")  # one notice per watch
    assert (code, out.strip()) == (0, seen)
    assert _dispatches(api, "live-read.yml") == []


@needs_tools
def test_old_stranded_runs_never_hold_a_loop_that_ended_later(tmp_path: Path, api: Stub) -> None:
    _runs(
        api,
        "flights-live.yml",
        _run(12, conclusion="failure", created_ago=280, ended_ago=14),
        _run(11, status="queued", created_ago=290),
        _run(10, status="queued", created_ago=300),
    )
    code, out = _check(tmp_path, api, "flights-live.yml")
    assert code == 0
    assert "newest failure ended 14 min ago: dispatched (HTTP 204)" in out
    assert _dispatches(api, "flights-live.yml") == [{"ref": BRANCH}]


@needs_tools
@pytest.mark.parametrize(("ended", "starts"), [(2, False), (14, True)])
def test_the_quiet_is_measured_on_the_loop_past_a_newer_quick_check(
    tmp_path: Path, api: Stub, ended: int, starts: bool
) -> None:
    _runs(
        api,
        "flights-live.yml",
        _check_ended(9),
        _run(8, conclusion="failure", created_ago=300, ended_ago=ended, event="workflow_dispatch"),
    )
    code, out = _check(tmp_path, api, "flights-live.yml")
    assert code == 0
    seen = f"cross-start: flights-live: no active run, newest failure ended {ended} min ago: "
    if starts:
        assert out.strip() == seen + "dispatched (HTTP 204)"
        assert _dispatches(api, "flights-live.yml") == [{"ref": BRANCH}]
    else:
        assert out.strip() == seen + "nothing starts before 10 min"
        assert _dispatches(api, "flights-live.yml") == []


@needs_tools
@pytest.mark.parametrize("conclusion", [None, "neutral", "action_required", "stale"])
def test_any_other_conclusion_starts_nothing(
    tmp_path: Path, api: Stub, conclusion: str | None
) -> None:
    _runs(api, "live-read.yml", _run(7, conclusion=conclusion, created_ago=300, ended_ago=40))
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    word = conclusion or "unknown"
    assert out.strip() == (
        f"cross-start: live-read: no active run, newest {word} ended 40 min ago: nothing starts"
    )
    assert _dispatches(api, "live-read.yml") == []


@needs_tools
def test_a_run_not_completed_is_not_said_to_have_ended(tmp_path: Path, api: Stub) -> None:
    _runs(
        api,
        "live-read.yml",
        _run(8, status="action_required", created_ago=20),
        _run(7, conclusion="failure", created_ago=300, ended_ago=40),
    )
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    assert out.strip() == (
        "cross-start: live-read: no active run, newest action_required, not completed:"
        " nothing starts"
    )
    assert _dispatches(api, "live-read.yml") == []


@needs_tools
@pytest.mark.parametrize(("created", "starts"), [(20, False), (31, True)])
def test_a_run_dispatched_inside_30_minutes_holds_across_watches(
    tmp_path: Path, api: Stub, created: int, starts: bool
) -> None:
    # a fresh watch (a new run of the watching loop: no stamp) after a dispatched run that died
    _runs(
        api,
        "live-read.yml",
        _run(
            8,
            conclusion="startup_failure",
            created_ago=created,
            ended_ago=14,
            event="workflow_dispatch",
        ),
        _run(7, conclusion="failure", created_ago=400, ended_ago=60, event="workflow_dispatch"),
    )
    code, out = _check(tmp_path, api, "live-read.yml")
    assert code == 0
    seen = "cross-start: live-read: no active run, newest startup_failure ended 14 min ago: "
    if starts:
        assert out.strip() == seen + "dispatched (HTTP 204)"
        assert len(_dispatches(api, "live-read.yml")) == 1
    else:
        assert (
            out.strip() == seen + f"a run was dispatched {created} min ago, not again before 30 min"
        )
        assert _dispatches(api, "live-read.yml") == []


@needs_tools
def test_only_a_dispatched_run_holds_the_next_dispatch(tmp_path: Path, api: Stub) -> None:
    _runs(
        api,
        "flights-live.yml",
        _run(9, conclusion="success", created_ago=20, ended_ago=20),  # a quick check
        _run(8, conclusion="failure", created_ago=300, ended_ago=14, event="workflow_dispatch"),
    )
    assert "dispatched (HTTP 204)" in _check(tmp_path, api, "flights-live.yml")[1]
    assert len(_dispatches(api, "flights-live.yml")) == 1


@needs_tools
@pytest.mark.parametrize("state", ["disabled_manually", "disabled_inactivity"])
def test_a_disabled_workflow_is_never_dispatched(tmp_path: Path, api: Stub, state: str) -> None:
    _runs(api, "flights-live.yml", _run(7, conclusion="failure", created_ago=300, ended_ago=14))
    api.answer("GET", _path("flights-live.yml", "").removesuffix("/"), 200, {"state": state})
    seen = "cross-start: flights-live: no active run, newest failure ended 14 min ago: "
    code, out = _check(tmp_path, api, "flights-live.yml")
    assert (code, out.strip()) == (0, f"::notice::{seen}the workflow is {state}: nothing starts")
    # later checks of the same watch: a plain line, never a dispatch
    for _ in range(2):
        code, out = _check(tmp_path, api, "flights-live.yml")
        assert (code, out.strip()) == (0, f"{seen}the workflow is {state}: nothing starts")
    assert _dispatches(api, "flights-live.yml") == []
    # enabled again: the next check starts it
    api.answer("GET", _path("flights-live.yml", "").removesuffix("/"), 200, {"state": "active"})
    assert _check(tmp_path, api, "flights-live.yml")[1].strip() == seen + "dispatched (HTTP 204)"
    assert _dispatches(api, "flights-live.yml") == [{"ref": BRANCH}]


@needs_tools
@pytest.mark.parametrize(("code", "body"), [(404, b'{"message": "Not Found"}'), (200, b"<html>")])
def test_a_workflow_state_that_cannot_be_read_goes_on_to_the_dispatch(
    tmp_path: Path, api: Stub, code: int, body: bytes
) -> None:
    _runs(api, "live-read.yml", _run(7, conclusion="failure", created_ago=300, ended_ago=14))
    api.answer("GET", _path("live-read.yml", "").removesuffix("/"), code, body)
    assert "dispatched (HTTP 204)" in _check(tmp_path, api, "live-read.yml")[1]
    assert _dispatches(api, "live-read.yml") == [{"ref": BRANCH}]


@needs_tools
def test_a_watch_checks_every_interval_and_ends_at_its_limit(tmp_path: Path, api: Stub) -> None:
    _runs(api, "live-read.yml", _run(2, status="in_progress", created_ago=30))
    # 300-second intervals and an 1100-second limit on the script's own clock, which its sleeps
    # move on at once: three checks at 300, 600 and 900 s (the third runs while the checks take
    # under 200 s in all), and a fourth can never run (900 + 300 is past 1100 at any speed)
    code, out = _check(tmp_path, api, "live-read.yml", "300", "1100", **FAST_SLEEP)
    assert code == 0
    assert out.count("cross-start: live-read: active (1 in_progress)") == 3
    assert len(api.calls("GET")) == 3


@needs_tools
def test_a_watch_ends_at_the_stop_file(tmp_path: Path, api: Stub) -> None:
    _runs(api, "live-read.yml", _run(2, status="in_progress", created_ago=30))
    (tmp_path / "runner-temp").mkdir()
    (tmp_path / "runner-temp" / "cross-start.stop").touch()
    code, out = _check(tmp_path, api, "live-read.yml", "300", "19800", **FAST_SLEEP)
    assert (code, out) == (0, "")
    assert api.seen == []  # it ends before its first check


# --- the workflows ---------------------------------------------------------------------------


def _names(workflow: dict[Any, Any], job: str) -> list[str]:
    return [
        str(item.get("id") or item.get("name") or item.get("uses")) for item in steps(workflow, job)
    ]


@pytest.mark.parametrize("name", sorted(LOOPS))
def test_each_loop_job_watches_the_other_around_its_loop_step(name: str) -> None:
    workflow = load(name)
    job = LOOPS[name]
    names = _names(workflow, job)
    assert names.index("cross-start") + 1 == names.index("loop")
    assert names.index("cross-stop") == names.index("loop") + 1
    start = step(workflow, job, "cross-start")
    stop = step(workflow, job, "cross-stop")
    loop = step(workflow, job, "loop")
    # started only when the loop step runs, never failing the job, bounded
    assert start["if"] == loop["if"]
    for item in (start, stop):
        assert item["continue-on-error"] is True
        assert item["timeout-minutes"] == 1
        assert item["working-directory"] == "."
    # on a cancel or a failed loop too (the token check alone gates it, as every step here)
    assert (
        stop["if"]
        == {
            "live-read.yml": "always() && steps.token.outputs.ready == 'true'",
            "flights-live.yml": "steps.token.outputs.ready == 'true' && always()",
        }[name]
    )
    run = str(start["run"])
    other = OTHER[name]
    assert f"timeout 40 bash .github/scripts/cross-start.sh {other} \\\n" in run
    assert f"setsid bash .github/scripts/cross-start.sh {other} 600 19800" in run
    # the background watch starts first, and the first check is cut at 40 s: a slow API (up to
    # three 20 s calls) never meets the step's 1-minute timeout or leaves the loop unwatched
    assert run.index("setsid bash") < run.index("timeout 40 bash")
    assert name not in run
    assert name not in str(stop["run"])
    assert start["env"] == {"GITHUB_TOKEN": "${{ github.token }}"}
    assert "env" not in stop
    # the watch's limit is under the job's own timeout
    assert 60 * int(workflow["jobs"][job]["timeout-minutes"]) > 19800
    # a loop never starts its own workflow here: the successor stays its only self-start
    text = json.dumps(steps(workflow, job))
    assert text.count("cross-start.sh") == 2
    assert f"cross-start.sh {name}" not in text


@pytest.mark.parametrize(("name", "id_"), sorted(UNCHANGED))
def test_the_loop_steps_are_byte_equal_to_before(name: str, id_: str) -> None:
    canonical = json.dumps(step(load(name), LOOPS[name], id_), sort_keys=True).encode()
    assert hashlib.sha256(canonical).hexdigest() == UNCHANGED[(name, id_)]


def test_no_new_job_and_the_permissions_are_unchanged() -> None:
    read = load("live-read.yml")
    flights = load("flights-live.yml")
    assert set(read["jobs"]) == {"read", "evidence"}
    assert set(flights["jobs"]) == {"check", "live"}
    assert read["permissions"] == {
        "contents": "read",
        "actions": "write",
        "deployments": "read",
        "issues": "write",
    }
    assert "permissions" not in read["jobs"]["read"]
    assert flights["permissions"] == {"contents": "read"}
    assert flights["jobs"]["live"]["permissions"] == {"contents": "read", "actions": "write"}
    assert flights["jobs"]["check"]["permissions"] == {"actions": "read"}
    # no new input
    assert set(read[True]["workflow_dispatch"]["inputs"]) == {"mode"}
    assert set(flights[True]["workflow_dispatch"]["inputs"]) == {"after"}


def test_no_other_workflow_runs_the_script() -> None:
    users = sorted(
        path.name
        for path in (REPO_ROOT / ".github" / "workflows").glob("*.yml")
        if "cross-start" in path.read_text(encoding="utf-8")
    )
    assert users == ["flights-live.yml", "live-read.yml"]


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
def test_the_start_step_checks_at_once_and_the_stop_step_ends_the_watch(
    tmp_path: Path, api: Stub, name: str
) -> None:
    other = OTHER[name]
    _runs(api, other, _run(2, status="in_progress", created_ago=30))
    workflow = load(name)
    start = str(step(workflow, LOOPS[name], "cross-start")["run"])
    stop = str(step(workflow, LOOPS[name], "cross-stop")["run"])
    begin = time.monotonic()
    code, out = _shell(start.replace(" 600 19800", " 1 60"), tmp_path, api)
    assert code == 0
    assert time.monotonic() - begin < 50  # the step does not wait for the watch's 60 s
    assert out.strip() == f"cross-start: {other.removesuffix('.yml')}: active (1 in_progress)"
    temp = tmp_path / "runner-temp"
    pgid = int((temp / "cross-start.pgid").read_text(encoding="utf-8"))
    deadline = time.monotonic() + 40
    while len(api.calls("GET")) < 3 and time.monotonic() < deadline:
        time.sleep(0.1)
    assert len(api.calls("GET")) >= 3  # the background checks every interval
    assert _alive(pgid)
    code, out = _shell(stop, tmp_path, api)
    assert code == 0
    assert "active (1 in_progress)" in out  # the background checks' lines
    deadline = time.monotonic() + 5
    while _alive(pgid) and time.monotonic() < deadline:
        time.sleep(0.1)
    assert not _alive(pgid)


@needs_tools
@pytest.mark.parametrize("name", sorted(LOOPS))
def test_a_first_check_that_hangs_is_cut_and_the_watch_still_runs(
    tmp_path: Path, api: Stub, name: str
) -> None:
    # an API that takes the connection and never answers (each call would wait its 20 s)
    silent = socket.socket()
    silent.bind(("127.0.0.1", 0))
    silent.listen(8)
    try:
        env_api = Stub(url=f"http://127.0.0.1:{silent.getsockname()[1]}")
        start = str(step(load(name), LOOPS[name], "cross-start")["run"])
        start = start.replace(" 600 19800", " 600 1200").replace("timeout 40 ", "timeout 2 ")
        code, out = _shell(start, tmp_path, env_api)
        assert code == 0
        short = OTHER[name].removesuffix(".yml")
        assert out.strip() == (
            f"::notice::cross-start: {short}: the first check took over 40 s and was cut: "
            "the background watch goes on"
        )
        pgid = int((tmp_path / "runner-temp" / "cross-start.pgid").read_text(encoding="utf-8"))
        assert _alive(pgid)  # the background watch was started first and goes on
        code, out = _shell(str(step(load(name), LOOPS[name], "cross-stop")["run"]), tmp_path, api)
        assert code == 0
        deadline = time.monotonic() + 5
        while _alive(pgid) and time.monotonic() < deadline:
            time.sleep(0.1)
        assert not _alive(pgid)
    finally:
        silent.close()


@needs_tools
@pytest.mark.parametrize("name", sorted(LOOPS))
def test_the_stop_step_never_ends_a_group_that_is_not_the_watch(
    tmp_path: Path, api: Stub, name: str
) -> None:
    # a saved number now names another group (the watch died early, the number reused)
    other = subprocess.Popen(
        ["setsid", "sleep", "30"],  # noqa: S607 - from PATH
    )
    try:
        _leads(other.pid)
        temp = tmp_path / "runner-temp"
        temp.mkdir(exist_ok=True)
        (temp / "cross-start.pgid").write_text(str(other.pid), encoding="utf-8")
        code, out = _shell(str(step(load(name), LOOPS[name], "cross-stop")["run"]), tmp_path, api)
        assert (code, out) == (0, "")
        assert _alive(other.pid)
    finally:
        other.kill()
        other.wait()


@needs_tools
def test_the_stop_step_with_no_watch_is_quiet(tmp_path: Path, api: Stub) -> None:
    for name, job in LOOPS.items():
        code, out = _shell(str(step(load(name), job, "cross-stop")["run"]), tmp_path, api)
        assert (code, out) == (0, "")
