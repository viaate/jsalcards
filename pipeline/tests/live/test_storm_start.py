"""STORM-REPORT: the storm watch (``.github/scripts/storm-start.sh``) against a loopback stub
of the Actions API and the live host (SYNTHETIC runs, pages and closings), and its start and
stop steps in live-read.yml's reader job (docs/social.md "Storm reports (after the unlock)")."""

import json
import os
import subprocess
import sys
from datetime import UTC, datetime, timedelta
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
from snowlight.social import chance
from snowlight.social.storm import watch_window

SCRIPT = REPO_ROOT / ".github" / "scripts" / "storm-start.sh"
BRANCH = "synthetic-main"
FLOW = "/api/repos/viaate/synthetic/actions/workflows/social-post.yml"
PAGE = "/api/repos/viaate/synthetic/contents/web/index.html"
CLOSINGS = "/host/live/closings.json"
CHANCES = "/host/predictions/latest.json"
MORNING = datetime(2026, 12, 2, 14, 0, tzinfo=UTC)
"""09:00 Eastern: the morning window, no queue slot."""
AFTERNOON = datetime(2027, 1, 13, 22, 10, tzinfo=UTC)
"""17:10 Eastern: a chance window alone, no window of the closings and no queue slot."""
MARKER = b'<script type="application/json" id="sl-themes">{}</script>'
"""The Snowlight page's own marker (web/index.html's theme list)."""
SECRET_PAGE = b"<html><head>" + MARKER + b"</head><body>SYNTHETIC-PAGE-WORDS</body></html>"


@pytest.fixture
def api(stub: Stub) -> Stub:  # noqa: F811 - the loopback stub of test_live_workflows
    return stub


def _stamp(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def _run(
    now: datetime,
    *,
    status: str = "completed",
    ago: float = 300,
    event: str = "schedule",
    title: str = "social-post",
) -> dict[str, object]:
    return {
        "id": int(ago * 10),
        "event": event,
        "display_title": title,
        "status": status,
        "conclusion": "success" if status == "completed" else None,
        "created_at": _stamp(now - timedelta(minutes=ago)),
        "updated_at": _stamp(now - timedelta(minutes=ago)),
    }


def _closings(days: dict[str, int]) -> dict[str, object]:
    """SYNTHETIC: ``count`` closed rows a day, and one early dismissal a day (never counted)."""
    return {
        "generated_at": "x",
        "days": [
            {"day": day, "gaps": [0] * (count + 1), "statuses": [0] * count + [3]}
            for day, count in days.items()
        ],
    }


def _world(  # noqa: PLR0913 - the stub's answers
    api: Stub,
    *,
    page: bytes = SECRET_PAGE,
    page_code: int = 200,
    rows: dict[str, int] | None = None,
    runs: tuple[dict[str, object], ...] = (),
    state: str = "active",
    state_code: int = 200,
    runs_code: int = 200,
) -> None:
    api.answer("GET", PAGE, page_code, page)
    api.answer("GET", CLOSINGS, 200, _closings(rows if rows is not None else {"2026-12-02": 12}))
    api.answer("GET", f"{FLOW}/runs", runs_code, {"workflow_runs": list(runs)})
    api.answer("GET", FLOW, state_code, {"state": state})
    api.answer("POST", f"{FLOW}/dispatches", 204)


def _env(tmp_path: Path, api: Stub, now: datetime) -> dict[str, str]:
    temp = tmp_path / "runner-temp"
    temp.mkdir(exist_ok=True)
    facts = tmp_path / "facts.md"
    if not facts.exists():  # as shipped before a test says otherwise
        facts.write_text("CHANCE_POSTS = off\n")
    return {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": str(tmp_path),
        "NO_PROXY": "*",
        "GITHUB_API_URL": f"{api.url}/api",
        "GITHUB_REPOSITORY": "viaate/synthetic",
        "GITHUB_REF_NAME": BRANCH,
        "GITHUB_TOKEN": "synthetic-token",
        "RUNNER_TEMP": str(temp),
        "STORM_LIVE_ROOT": f"{api.url}/host/",
        "STORM_START_NOW": str(int(now.timestamp())),
        "STORM_START_SLOTS": "787 1057 41",
        "STORM_START_FACTS": str(facts),
    }


def _check(tmp_path: Path, api: Stub, now: datetime = MORNING, *extra: str) -> tuple[int, str]:
    done = subprocess.run(  # noqa: S603 - our own script
        ["bash", str(SCRIPT), *extra],  # noqa: S607 - bash from PATH, as on the runner
        cwd=tmp_path,
        env=_env(tmp_path, api, now),
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    return done.returncode, done.stdout + done.stderr


def _dispatches(api: Stub) -> list[dict[str, Any]]:
    return [json.loads(body) for path, body in api.calls("POST") if path == f"{FLOW}/dispatches"]


@needs_tools
def test_the_window_equals_the_python_twin_in_both_seasons(tmp_path: Path, api: Stub) -> None:
    instants = [
        start + timedelta(minutes=10 * n)
        for start in (datetime(2026, 12, 1, tzinfo=UTC), datetime(2027, 3, 15, tzinfo=UTC))
        for n in range(2 * 144)
    ]
    epochs = [str(int(moment.timestamp())) for moment in instants]
    code, out = _check(tmp_path, api, MORNING, "window", *epochs)
    assert code == 0
    expected = [watch_window(moment) or "none" for moment in instants]
    assert out.split() == expected
    assert api.seen == []


@needs_tools
def test_outside_every_window_no_call_is_made(tmp_path: Path, api: Stub) -> None:
    _world(api)
    quiet = datetime(2026, 12, 2, 8, 0, tzinfo=UTC)  # 03:00 Eastern, 22:00 in Honolulu
    code, out = _check(tmp_path, api, quiet)
    assert code == 0
    assert out.strip() == "storm-start: outside the windows: nothing to check"
    assert api.seen == []


@needs_tools
@pytest.mark.parametrize(
    ("page", "code", "line"),
    [
        (b"<form class='lock-form'></form>" * 3, 200, "locked: nothing starts"),
        (SECRET_PAGE, 500, "could not be read: counted as locked"),
        (b"", 200, "locked: nothing starts"),
    ],
)
def test_a_locked_or_unreadable_page_starts_nothing_and_is_never_printed(
    tmp_path: Path, api: Stub, page: bytes, code: int, line: str
) -> None:
    _world(api, page=page, page_code=code)
    status, out = _check(tmp_path, api)
    assert status == 0
    assert line in out
    assert "SYNTHETIC-PAGE-WORDS" not in out
    assert "lock-form" not in out
    assert _dispatches(api) == []
    assert not list((tmp_path / "runner-temp").iterdir())


@needs_tools
def test_ten_rows_dispatch_a_storm_run_and_nine_do_not(tmp_path: Path, api: Stub) -> None:
    _world(api, rows={"2026-12-02": 9, "2026-12-01": 50})
    code, out = _check(tmp_path, api)
    assert code == 0
    assert out.strip() == "storm-start: morning: lock 0, rows 9: nothing starts"
    assert _dispatches(api) == []
    _world(api, rows={"2026-12-02": 10})
    code, out = _check(tmp_path, api)
    assert out.strip() == "storm-start: morning: lock 0, rows 10: dispatched storm (HTTP 204)"
    assert _dispatches(api) == [{"ref": BRANCH, "inputs": {"kind": "storm"}}]
    assert len(out.strip().splitlines()) == 1


@needs_tools
def test_the_evening_counts_tomorrows_rows_only(tmp_path: Path, api: Stub) -> None:
    evening = datetime(2026, 12, 3, 1, 30, tzinfo=UTC)  # 20:30 Eastern on Dec 2
    _world(api, rows={"2026-12-02": 40, "2026-12-03": 11})
    code, out = _check(tmp_path, api, evening)
    assert code == 0
    assert "evening: lock 0, rows 11: dispatched storm" in out


@needs_tools
@pytest.mark.parametrize(
    ("run", "starts"),
    [
        ({"status": "queued", "ago": 29}, False),
        ({"status": "queued", "ago": 31}, True),
        ({"status": "in_progress", "ago": 5}, False),
        ({"status": "completed", "ago": 39, "event": "workflow_dispatch"}, False),
        ({"status": "completed", "ago": 41, "event": "workflow_dispatch"}, True),
        ({"status": "completed", "ago": 5, "event": "schedule"}, True),
    ],
)
def test_active_runs_and_recent_dispatches_hold_a_storm_run(
    tmp_path: Path, api: Stub, run: dict[str, Any], starts: bool
) -> None:
    _world(api, runs=(_run(MORNING, **run),))
    code, out = _check(tmp_path, api)
    assert code == 0
    assert bool(_dispatches(api)) is starts, out


@needs_tools
def test_the_watchs_own_stamp_holds_40_minutes(tmp_path: Path, api: Stub) -> None:
    _world(api)
    assert "dispatched storm" in _check(tmp_path, api)[1]
    _, out = _check(tmp_path, api, MORNING + timedelta(minutes=39))
    assert "this watch dispatched 39 min ago" in out
    _, out = _check(tmp_path, api, MORNING + timedelta(minutes=41))
    assert "dispatched storm" in out
    assert len(_dispatches(api)) == 2


@needs_tools
def test_a_failing_list_or_a_disabled_workflow_is_one_notice(tmp_path: Path, api: Stub) -> None:
    _world(api, runs_code=500)
    code, out = _check(tmp_path, api)
    assert code == 0
    assert out.strip().startswith(
        "::notice::storm-start: morning: lock 0, rows 12: the social-post"
    )
    _world(api, state="disabled_manually")
    code, out = _check(tmp_path, api)
    assert "::notice::" in out
    assert "social-post is disabled_manually" in out
    code, out = _check(tmp_path, api)
    assert "::notice::" not in out
    assert _dispatches(api) == []


@needs_tools
def test_the_queue_slot_starts_a_queue_run_unless_one_started_in_the_hour_before(
    tmp_path: Path, api: Stub
) -> None:
    slot = datetime(2026, 12, 2, 13, 9, tzinfo=UTC)  # 13:07 + 2 minutes
    _world(api, rows={"2026-12-02": 0}, runs=(_run(slot, ago=63),))
    code, out = _check(tmp_path, api, slot)
    assert code == 0
    assert "queue slot +2 min" in out
    assert _dispatches(api) == [{"ref": BRANCH, "inputs": {"kind": "queue"}}]
    # the next check sees the run it started (created 10 minutes ago)
    _world(api, rows={"2026-12-02": 0}, runs=(_run(slot, ago=-10),))
    _, out = _check(tmp_path, api, slot + timedelta(minutes=10))
    assert len(_dispatches(api)) == 1
    other = tmp_path / "b"
    other.mkdir()
    _world(api, rows={"2026-12-02": 0}, runs=(_run(slot, ago=55, event="push"),))
    _, out = _check(other, api, slot)
    assert "a run was created 55 min ago" in out
    assert len(_dispatches(api)) == 1
    locked = tmp_path / "c"
    locked.mkdir()
    _world(api, page=b"lock-form", rows={"2026-12-02": 0})
    _, out = _check(locked, api, slot)
    assert "locked" in out
    assert len(_dispatches(api)) == 1


@needs_tools
@pytest.mark.parametrize(("code", "state"), [(500, "active"), (200, ""), (200, "ACTIVE; rm")])
def test_a_workflow_state_that_cannot_be_read_starts_nothing(
    tmp_path: Path, api: Stub, code: int, state: str
) -> None:
    _world(api, state=state, state_code=code)
    _, out = _check(tmp_path, api)
    assert "::notice::storm-start: morning: lock 0, rows 12: social-post is unreadable" in out
    assert "nothing starts" in out
    assert _dispatches(api) == []


@needs_tools
@pytest.mark.parametrize(
    "page",
    [
        json.dumps({"content": "PGZvcm0gY2xhc3M9J2xvY2stZm9ybSc+", "encoding": "base64"}).encode(),
        b"SYNTHETIC: not the page at all",
    ],
)
def test_an_answer_that_is_not_the_raw_page_counts_as_locked(
    tmp_path: Path, api: Stub, page: bytes
) -> None:
    _world(api, page=page)
    _, out = _check(tmp_path, api)
    assert "morning: locked: nothing starts" in out
    assert "PGZvcm0" not in out
    assert "SYNTHETIC" not in out
    assert _dispatches(api) == []
    # S-i: any other HTML page (an error page, a proxy's) is locked; only the real page opens
    _world(api, page=b"<!DOCTYPE html>\n<html><body>SYNTHETIC</body></html>")
    _, out = _check(tmp_path, api)
    assert "morning: locked: nothing starts" in out
    assert _dispatches(api) == []
    _world(api, page=b"<!DOCTYPE html>\n<html>" + MARKER + b"<body>SYNTHETIC</body></html>")
    _, out = _check(tmp_path, api)
    assert "dispatched storm" in out


def test_the_real_page_holds_the_marker_the_watch_reads() -> None:
    """S-i: web/index.html holds the theme list's id once, so the open page reads as open."""
    page = (REPO_ROOT / "web" / "index.html").read_text(encoding="utf-8")
    assert page.count('id="sl-themes"') == 1


@needs_tools
@pytest.mark.parametrize("minute", [787, 1057, 41])
def test_with_no_slots_given_the_queue_never_starts(
    tmp_path: Path, api: Stub, monkeypatch: pytest.MonkeyPatch, minute: int
) -> None:
    """Closings and chances only (docs/social.md): the watch as live-read.yml starts it, with no
    slots, dispatches a storm run in a window and never a queue run at the old times."""
    bare = _env(tmp_path, api, MORNING)
    del bare["STORM_START_SLOTS"]
    slot = datetime(2026, 12, 2, tzinfo=UTC) + timedelta(minutes=minute + 2)
    bare["STORM_START_NOW"] = str(int(slot.timestamp()))
    monkeypatch.setattr(sys.modules[__name__], "_env", lambda *_: bare)
    _world(api, rows={"2026-12-01": 12, "2026-12-02": 12})
    code, out = _check(tmp_path, api, slot)
    assert code == 0
    assert "queue" not in out
    assert all(sent["inputs"] == {"kind": "storm"} for sent in _dispatches(api))
    assert "STORM_START_SLOTS" not in (
        REPO_ROOT / ".github" / "workflows" / "live-read.yml"
    ).read_text(encoding="utf-8")


@needs_tools
def test_a_storm_run_in_the_hour_before_does_not_hold_the_queue_slot(
    tmp_path: Path, api: Stub
) -> None:
    slot = datetime(2026, 12, 2, 13, 9, tzinfo=UTC)
    storm_run = _run(slot, ago=20, event="workflow_dispatch", title="social-post storm")
    _world(api, rows={"2026-12-02": 0}, runs=(storm_run,))
    _, out = _check(tmp_path, api, slot)
    assert _dispatches(api) == [{"ref": BRANCH, "inputs": {"kind": "queue"}}]
    other = tmp_path / "b"
    other.mkdir()
    queue_run = _run(slot, ago=20, event="workflow_dispatch", title="social-post")
    _world(api, rows={"2026-12-02": 0}, runs=(queue_run,))
    _, out = _check(other, api, slot)
    assert "a run was created 20 min ago" in out
    assert len(_dispatches(api)) == 1


@needs_tools
def test_another_slots_late_scheduled_run_never_holds_the_queue_slot(
    tmp_path: Path, api: Stub
) -> None:
    """S3: 13:07's scheduled run arriving at 17:20 (17 minutes before the 17:37 slot) holds
    nothing: the 17:37 queue run starts on time. This slot's own scheduled run (created at
    or after the slot) holds it, as does a push run in the hour before."""
    slot = datetime(2026, 12, 2, 17, 39, 30, tzinfo=UTC)  # 17:37 + 2.5 minutes
    late = _run(slot, ago=19.5, event="schedule")
    _world(api, rows={"2026-12-02": 0}, runs=(late,))
    _, out = _check(tmp_path, api, slot)
    assert _dispatches(api) == [{"ref": BRANCH, "inputs": {"kind": "queue"}}]
    for name, ago in (("b", 2.5), ("c", 0.5)):
        other = tmp_path / name
        other.mkdir()
        _world(api, rows={"2026-12-02": 0}, runs=(_run(slot, ago=ago, event="schedule"),))
        _, out = _check(other, api, slot)
        assert "the slot's scheduled run came" in out
        assert len(_dispatches(api)) == 1
    other = tmp_path / "d"
    other.mkdir()
    _world(api, rows={"2026-12-02": 0}, runs=(late, _run(slot, ago=40, event="push")))
    _, out = _check(other, api, slot)
    assert "a run was created 40 min ago" in out
    assert len(_dispatches(api)) == 1


@needs_tools
def test_the_first_check_comes_first_seconds_on(tmp_path: Path, api: Stub) -> None:
    _world(api)
    env = _env(tmp_path, api, MORNING)
    started = datetime.now(UTC)
    done = subprocess.run(  # noqa: S603 - our own script
        ["bash", str(SCRIPT), "600", "3", "1"],  # noqa: S607 - bash from PATH, as on the runner
        cwd=tmp_path,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert done.returncode == 0
    assert done.stdout.count("storm-start: morning") == 1
    assert datetime.now(UTC) - started < timedelta(seconds=30)


@needs_tools
def test_the_loop_stops_on_the_stop_file(tmp_path: Path, api: Stub) -> None:
    (tmp_path / "runner-temp").mkdir()
    (tmp_path / "runner-temp" / "storm-start.stop").touch()
    code, out = _check(tmp_path, api, MORNING, "1", "60")
    assert code == 0
    assert out == ""


def test_the_reader_job_starts_the_watch_and_its_one_stop_step_ends_it() -> None:
    workflow = load("live-read.yml")
    names = [str(item.get("id") or item.get("name")) for item in steps(workflow, "read")]
    # before live-ingest's start step, which stays right before the Flights watch's
    assert names.index("storm-start") + 1 == names.index("ingest-start")
    assert names.index("ingest-start") + 1 == names.index("cross-start")
    assert "storm-stop" not in names  # the watches share one stop step
    start, stop = step(workflow, "read", "storm-start"), step(workflow, "read", "cross-stop")
    assert start["if"] == step(workflow, "read", "loop")["if"]
    assert str(stop["if"]).startswith("always()")
    for item in (start, stop):
        assert item["continue-on-error"] is True
        assert item["timeout-minutes"] == 1
        assert item["working-directory"] == "."
    run = str(start["run"])
    assert "setsid bash .github/scripts/storm-start.sh 600 19800 60" in run
    assert "timeout" not in run  # nothing in the reader's step waits on a check
    assert start["env"] == {"GITHUB_TOKEN": "${{ github.token }}"}
    stop_run = str(stop["run"])
    assert '"$temp/storm-start.stop"' in stop_run
    assert "for watch in cross-start ingest-start storm-start; do" in stop_run
    assert 'cat "$temp/$watch.log"' in stop_run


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
def test_the_shared_stop_step_ends_the_storm_watch_and_prints_its_lines(
    tmp_path: Path, api: Stub
) -> None:
    _world(api)
    quiet = datetime(2026, 12, 2, 8, 0, tzinfo=UTC)  # outside every window: no call is made
    workflow = load("live-read.yml")
    start = str(step(workflow, "read", "storm-start")["run"]).replace(" 600 19800 60", " 1 60 0")
    stop = str(step(workflow, "read", "cross-stop")["run"])
    env = _env(tmp_path, api, quiet)

    def shell(script: str) -> tuple[int, str]:
        done = subprocess.run(  # noqa: S603 - the workflow's own step, from the repository's root
            ["bash", "-e", "-c", script],  # noqa: S607 - bash from PATH, as on the runner
            cwd=REPO_ROOT,
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        return done.returncode, done.stdout + done.stderr

    assert shell(start) == (0, "")  # the step does not wait for a check
    temp = tmp_path / "runner-temp"
    pgid = int((temp / "storm-start.pgid").read_text(encoding="utf-8"))
    log = temp / "storm-start.log"  # made by the background watch as it starts
    deadline = datetime.now(UTC) + timedelta(seconds=40)
    while not log.exists() or "outside the windows" not in log.read_text(encoding="utf-8"):
        assert datetime.now(UTC) < deadline
        subprocess.run(["sleep", "0.2"], check=True)  # noqa: S607 - sleep from PATH
    assert _alive(pgid)
    code, out = shell(stop)
    assert code == 0
    assert (temp / "storm-start.stop").exists()
    assert "storm-start: outside the windows: nothing to check" in out
    deadline = datetime.now(UTC) + timedelta(seconds=5)
    while _alive(pgid) and datetime.now(UTC) < deadline:
        subprocess.run(["sleep", "0.1"], check=True)  # noqa: S607 - sleep from PATH
    assert not _alive(pgid)
    assert api.seen == []


# -- the chance runs (docs/social.md "Chance posts") ---------------------------------------


def _on(tmp_path: Path, text: str = "CHANCE_POSTS = on\n") -> None:
    (tmp_path / "facts.md").write_text(text)


def _chances(*tomorrow: float, today: float = 0.02, day: str = "2027-01-14") -> dict[str, object]:
    """SYNTHETIC: a district for each chance of no school on ``day``, and one with no threat."""
    before = (datetime.fromisoformat(day) - timedelta(days=1)).date().isoformat()

    def entry(chance: float) -> dict[str, object]:
        return {"state": "forecast", "p_no_school": chance, "p_delay": 0.1}

    calm = {"state": "no_threat"}
    return {
        "days": [before, day],
        "districts": [
            *(
                {"district": n, "days": [entry(today), entry(chance)]}
                for n, chance in enumerate(tomorrow)
            ),
            {"district": len(tomorrow), "days": [calm, calm]},
        ],
    }


def _hopes(api: Stub, *tomorrow: float, code: int = 200, **options: Any) -> None:
    _world(api, rows={"2027-01-14": 0}, **options)
    api.answer("GET", CHANCES, code, _chances(*tomorrow))


def _chance_run(now: datetime, ago: float, status: str = "completed") -> dict[str, object]:
    return _run(now, ago=ago, status=status, event="workflow_dispatch", title="social-post chance")


@needs_tools
def test_the_chance_window_equals_the_python_twin_in_both_seasons(
    tmp_path: Path, api: Stub
) -> None:
    instants = [
        start + timedelta(minutes=10 * n)
        for start in (datetime(2026, 12, 1, tzinfo=UTC), datetime(2027, 3, 15, tzinfo=UTC))
        for n in range(2 * 144)
    ]
    epochs = [str(int(moment.timestamp())) for moment in instants]
    code, out = _check(tmp_path, api, MORNING, "chance-window", *epochs)
    assert code == 0
    assert out.split() == ["chance" if chance.watch_window(at) else "none" for at in instants]
    assert api.seen == []


@needs_tools
@pytest.mark.parametrize(
    ("facts", "is_on"),
    [
        ("CHANCE_POSTS = on\n", True),
        ("words\nCHANCE_POSTS\t=  On \t\nmore\n", True),
        ("CHANCE_POSTS=ON", True),
        ("CHANCE_POSTS = off\n", False),
        ("CHANCE_POSTS = on\nCHANCE_POSTS = on\n", False),
        ("CHANCE_POSTS = on\n\nCHANCE_POSTS = off\n", False),
        ("CHANCE_POSTS = on please\n", False),
        (" CHANCE_POSTS = on\n", False),
        ("STORM_POSTS = on\n", False),
        ("", False),
    ],
)
def test_only_one_chance_posts_on_line_starts_chance_runs(
    tmp_path: Path, api: Stub, facts: str, is_on: bool
) -> None:
    _on(tmp_path, facts)
    _hopes(api, 0.64)
    code, out = _check(tmp_path, api, AFTERNOON)
    assert code == 0
    if is_on:
        assert _dispatches(api) == [{"ref": BRANCH, "inputs": {"kind": "chance"}}]
        assert out.strip() == (
            "storm-start: none, chance window: lock 0, rows 0, districts at 50% or more 1:"
            " dispatched chance (HTTP 204)"
        )
    else:  # not one call is made for them
        assert out.strip() == "storm-start: outside the windows: nothing to check"
        assert api.seen == []


@needs_tools
def test_no_facts_file_starts_no_chance_run(tmp_path: Path, api: Stub) -> None:
    _hopes(api, 0.64)
    env = {**_env(tmp_path, api, AFTERNOON), "STORM_START_FACTS": str(tmp_path / "none.md")}
    done = subprocess.run(  # noqa: S603 - our own script
        ["bash", str(SCRIPT)],  # noqa: S607 - bash from PATH, as on the runner
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert done.returncode == 0
    assert (done.stdout + done.stderr).strip().endswith("nothing to check")
    assert api.seen == []


def test_the_watch_reads_the_switch_of_its_own_checkout() -> None:
    script = SCRIPT.read_text(encoding="utf-8")
    assert 'facts="${STORM_START_FACTS:-$(dirname "$0")/../../social/facts.md}"' in script
    assert (SCRIPT.parent / ".." / ".." / "social" / "facts.md").is_file()
    assert "STORM_START_FACTS" not in (
        REPO_ROOT / ".github" / "workflows" / "live-read.yml"
    ).read_text(encoding="utf-8")


@needs_tools
@pytest.mark.parametrize(
    ("chances", "starts"),
    [((0.5,), True), ((0.49,), False), ((0.02, 0.31, 0.99), True), ((), False)],
)
def test_a_chance_run_needs_a_district_at_50_percent_tomorrow(
    tmp_path: Path, api: Stub, chances: tuple[float, ...], starts: bool
) -> None:
    assert chance.MIN_CHANCE == 50
    _on(tmp_path)
    _hopes(api, *chances)
    # Today's chances never count.
    api.answer("GET", CHANCES, 200, _chances(*chances, today=0.9))
    code, out = _check(tmp_path, api, AFTERNOON)
    assert code == 0
    assert bool(_dispatches(api)) is starts, out
    if not starts:
        assert out.strip().endswith("districts at 50% or more 0: nothing starts")
        assert not any("/runs" in path for path, _ in api.calls("GET"))


@needs_tools
def test_tomorrow_is_los_angeles_tomorrow(tmp_path: Path, api: Stub) -> None:
    """At 6:20 PM Pacific it is already the next day in Eastern time and in UTC."""
    _on(tmp_path)
    late = datetime(2027, 1, 14, 2, 20, tzinfo=UTC)
    for name, day, starts in (("a", "2027-01-14", True), ("b", "2027-01-15", False)):
        place = tmp_path / name
        place.mkdir()
        _on(place)
        _hopes(api, 0.64)
        api.answer("GET", CHANCES, 200, _chances(0.64, day=day))
        before = len(_dispatches(api))
        _check(place, api, late)
        assert len(_dispatches(api)) - before == int(starts), day


@needs_tools
@pytest.mark.parametrize(
    ("code", "body"),
    [(500, _chances(0.9)), (404, b""), (200, b"<html>"), (200, {"days": ["2027-01-14"]})],
)
def test_chances_that_cannot_be_read_are_one_notice(
    tmp_path: Path, api: Stub, code: int, body: object
) -> None:
    _on(tmp_path)
    _hopes(api)
    api.answer("GET", CHANCES, code, body)
    status, out = _check(tmp_path, api, AFTERNOON)
    assert status == 0
    assert out.count("::notice::") == 1
    assert f"the chances could not be read (HTTP {code})" in out
    assert _dispatches(api) == []
    assert not list((tmp_path / "runner-temp").iterdir())


@needs_tools
@pytest.mark.parametrize(
    ("run", "starts"),
    [
        ({"ago": 79, "event": "workflow_dispatch", "title": "social-post chance"}, False),
        ({"ago": 81, "event": "workflow_dispatch", "title": "social-post chance"}, True),
        ({"ago": 5, "event": "workflow_dispatch", "title": "social-post storm"}, True),
        # Any run that is active holds it, its own kind or not.
        ({"ago": 5, "status": "in_progress", "title": "social-post storm"}, False),
        ({"ago": 5, "status": "in_progress"}, False),
        ({"ago": 90, "status": "in_progress", "title": "social-post chance"}, False),
        ({"ago": 29, "status": "queued"}, False),
        ({"ago": 90, "status": "queued", "title": "social-post chance"}, True),  # stranded
    ],
)
def test_active_runs_and_a_recent_chance_run_hold_a_chance_run(
    tmp_path: Path, api: Stub, run: dict[str, Any], starts: bool
) -> None:
    _on(tmp_path)
    _hopes(api, 0.64, runs=(_run(AFTERNOON, **run),))
    code, out = _check(tmp_path, api, AFTERNOON)
    assert code == 0
    assert bool(_dispatches(api)) is starts, out


@needs_tools
def test_the_watchs_own_chance_stamp_holds_80_minutes(tmp_path: Path, api: Stub) -> None:
    _on(tmp_path)
    _hopes(api, 0.64)
    assert "dispatched chance" in _check(tmp_path, api, AFTERNOON)[1]
    _, out = _check(tmp_path, api, AFTERNOON + timedelta(minutes=79))
    assert "this watch dispatched a chance run 79 min ago" in out
    _, out = _check(tmp_path, api, AFTERNOON + timedelta(minutes=80))
    assert "dispatched chance" in out
    assert len(_dispatches(api)) == 2


@needs_tools
def test_a_storm_run_goes_first_and_a_chance_run_never_holds_one(tmp_path: Path, api: Stub) -> None:
    both = datetime(2027, 1, 14, 0, 30, tzinfo=UTC)  # 19:30 Eastern, 18:30 Central, 16:30 Pacific
    _on(tmp_path)
    _hopes(api, 0.64)
    api.answer("GET", CLOSINGS, 200, _closings({"2027-01-14": 12}))
    # A chance run of a moment ago, active or not, holds no storm run.
    api.answer("GET", f"{FLOW}/runs", 200, {"workflow_runs": [_chance_run(both, 3, "in_progress")]})
    _, out = _check(tmp_path, api, both)
    assert "evening, chance window: lock 0, rows 12" in out
    assert _dispatches(api) == [{"ref": BRANCH, "inputs": {"kind": "storm"}}]
    # The next check: the storm run is done and holds the next one, and no chance run was
    # created in the last 80 minutes, so the chance run follows.
    storm = _run(both, ago=0, event="workflow_dispatch", title="social-post storm")
    api.answer("GET", f"{FLOW}/runs", 200, {"workflow_runs": [storm]})
    _, out = _check(tmp_path, api, both + timedelta(minutes=10))
    assert "a run was dispatched 10 min ago, no storm run before 40 min" in out
    assert "dispatched chance (HTTP 204)" in out
    assert [sent["inputs"]["kind"] for sent in _dispatches(api)] == ["storm", "chance"]
    # And the chance stamp never holds the next storm run.
    chance_run = _chance_run(both, -10)
    api.answer("GET", f"{FLOW}/runs", 200, {"workflow_runs": [chance_run, storm]})
    _check(tmp_path, api, both + timedelta(minutes=41))
    assert [sent["inputs"]["kind"] for sent in _dispatches(api)] == ["storm", "chance", "storm"]


@needs_tools
def test_a_chance_run_never_holds_the_queue_slot_and_goes_after_it(
    tmp_path: Path, api: Stub
) -> None:
    slot = datetime(2027, 1, 14, 0, 43, tzinfo=UTC)  # 00:41 + 2 minutes
    _on(tmp_path)
    _hopes(api, 0.64, runs=(_chance_run(slot, 5, "in_progress"),))
    _check(tmp_path, api, slot)
    assert _dispatches(api) == [{"ref": BRANCH, "inputs": {"kind": "queue"}}]
    _hopes(api, 0.64, runs=(_run(slot, ago=0, event="workflow_dispatch"),))
    _, out = _check(tmp_path, api, slot + timedelta(minutes=10))
    assert "dispatched chance" in out


@needs_tools
def test_a_locked_page_starts_no_chance_run(tmp_path: Path, api: Stub) -> None:
    _on(tmp_path)
    _hopes(api, 0.64, page=b"lock-form")
    _, out = _check(tmp_path, api, AFTERNOON)
    assert "none, chance window: locked: nothing starts" in out
    assert not any(CHANCES in path for path, _ in api.calls("GET"))
    assert _dispatches(api) == []


@needs_tools
def test_with_the_switch_off_a_closings_check_reads_no_chances(tmp_path: Path, api: Stub) -> None:
    """In an evening window of the closings, off is as it was: the same line, no more calls."""
    both = datetime(2027, 1, 14, 0, 30, tzinfo=UTC)
    _hopes(api, 0.64)
    _, out = _check(tmp_path, api, both)
    assert out.strip() == "storm-start: evening: lock 0, rows 0: nothing starts"
    assert not any(CHANCES in path for path, _ in api.calls("GET"))
