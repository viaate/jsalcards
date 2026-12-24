"""Contract tests for .github/workflows/predict.yml and the live root the preview names."""

import json
import os
import shutil
import subprocess
import threading
from collections.abc import Iterator
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]

from snowlight.predict import cli, frozen

REPO_ROOT = Path(__file__).resolve().parents[3]
WORKFLOW = REPO_ROOT / ".github" / "workflows" / "predict.yml"
PREVIEW = REPO_ROOT / ".github" / "workflows" / "preview.yml"
LIVE_ROOT = "https://viaate.github.io/snowlight-live/v1/"


def load() -> dict[object, object]:
    found = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    assert isinstance(found, dict)
    return found


def job() -> dict[str, object]:
    jobs = load()["jobs"]
    assert isinstance(jobs, dict)
    found = jobs["predict"]
    assert isinstance(found, dict)
    return found


def steps() -> list[dict[str, object]]:
    found = job()["steps"]
    assert isinstance(found, list)
    return found


def test_one_chain_at_a_time_on_the_default_branch_in_the_live_environment() -> None:
    workflow = load()
    assert workflow["concurrency"] == {"group": "predict", "cancel-in-progress": False}
    triggers = workflow[True]  # YAML reads the key "on" as true
    assert isinstance(triggers, dict)
    assert triggers["schedule"] == [{"cron": "*/20 * * * *"}]
    assert "workflow_dispatch" in triggers
    found = job()
    assert found["environment"] == "live"
    # A scheduled run's payload names no repository: it is let through on its own (schedules
    # run on the default branch); a dispatch must name the default branch.
    condition = str(found["if"])
    assert "github.event_name == 'schedule'" in condition
    assert (
        "github.ref == format('refs/heads/{0}', github.event.repository.default_branch)"
        in condition
    )
    env = found["env"]
    assert isinstance(env, dict)
    secret = "${{ secrets.SNOWLIGHT_LIVE_TOKEN }}"  # noqa: S105 - the secret's name, not a value
    assert env["LIVE_HOST_TOKEN"] == secret


def test_without_the_token_nothing_runs_and_nothing_fails() -> None:
    first, *rest = steps()
    assert first["id"] == "token"
    script = str(first["run"])
    assert "::notice::" in script
    assert "exit 1" not in script
    for step in rest:
        assert "steps.token.outputs.ready == 'true'" in str(step.get("if", "")) or (
            "steps.check.outcome" in str(step.get("if", ""))
        )


def test_the_loop_runs_then_starts_its_successor_and_the_watchdog_checks() -> None:
    commands = [str(step.get("run", "")) for step in steps()]
    assert "uv run snowlight predict run --until +320m" in commands
    successor = next(step for step in steps() if step.get("name") == "Start the successor")
    assert "actions/workflows/predict.yml/dispatches" in str(successor["run"])
    # It starts the next run also when the checkout failed, so there is no pipeline folder.
    assert successor["working-directory"] == "."
    # A cancelled run starts no successor: cancelling stops the chain.
    assert str(successor["if"]).startswith("(success() || failure())")
    assert "always()" not in str(successor["if"])
    assert "uv run snowlight predict check --max-age 45m" in commands
    permissions = load()["permissions"]
    assert isinstance(permissions, dict)
    assert permissions["actions"] == "write"
    assert permissions["contents"] == "read"


class Dispatches:
    """A loopback GitHub that answers each dispatch with the next of ``codes`` (SYNTHETIC)."""

    def __init__(self) -> None:
        self.codes: list[int] = []
        self.seen: list[tuple[str, str | None, object]] = []
        self.url = ""


@pytest.fixture
def github() -> Iterator[Dispatches]:
    found = Dispatches()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:  # noqa: A002, ARG002
            return

        def do_POST(self) -> None:
            body = self.rfile.read(int(self.headers["content-length"]))
            found.seen.append((self.path, self.headers["authorization"], json.loads(body)))
            self.send_response(found.codes.pop(0))
            self.send_header("Content-Length", "0")
            self.end_headers()

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    found.url = f"http://127.0.0.1:{httpd.server_address[1]}"
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield found
    httpd.shutdown()
    httpd.server_close()


@pytest.mark.skipif(
    not all(shutil.which(tool) for tool in ("bash", "curl", "jq")), reason="needs bash, curl, jq"
)
@pytest.mark.parametrize(
    ("codes", "passes", "slept"),
    [
        ([204], "success", []),
        ([502, 204], "failure", ["10"]),
        ([502, 503, 502], "success", ["10", "20"]),
        # The run failed before its passes (the checkout, the setup): the next one starts after
        # a pause, so an outage makes no tight chain of runs.
        ([204], "skipped", ["120"]),
    ],
)
def test_one_failed_call_does_not_end_the_chain(
    tmp_path: Path, github: Dispatches, codes: list[int], passes: str, slept: list[str]
) -> None:
    successor = next(step for step in steps() if step.get("name") == "Start the successor")
    env = successor["env"]
    assert env == {"GH_TOKEN": "${{ github.token }}", "PASSES": "${{ steps.run.outcome }}"}
    pause = tmp_path / "sleep"
    pause.write_text(f'#!/bin/sh\necho "$1" >> "{tmp_path}/slept"\n', encoding="utf-8")
    pause.chmod(0o755)
    github.codes = [*codes]
    done = subprocess.run(  # noqa: S603 - the workflow's own step
        ["bash", "-e", "-c", str(successor["run"])],  # noqa: S607 - bash from PATH, as there
        cwd=tmp_path,
        env={
            "PATH": f"{tmp_path}:{os.environ['PATH']}",
            "NO_PROXY": "*",
            "GITHUB_API_URL": github.url,
            "GITHUB_REPOSITORY": "viaate/synthetic",
            "GITHUB_REF_NAME": "synthetic-main",
            "GH_TOKEN": "synthetic-token",
            "PASSES": passes,
        },
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    started = codes[-1] == 204
    assert done.returncode == (0 if started else 1), done.stdout + done.stderr
    assert ("::error::The successor could not be started (HTTP 502)" in done.stdout) != started
    path = "/repos/viaate/synthetic/actions/workflows/predict.yml/dispatches"
    call = (path, "Bearer synthetic-token", {"ref": "synthetic-main"})
    assert github.seen == [call] * len(codes)
    log = tmp_path / "slept"
    assert (log.read_text(encoding="utf-8").split() if log.exists() else []) == slept


def test_the_preview_defaults_the_live_root_to_the_owners_pages_host() -> None:
    text = PREVIEW.read_text(encoding="utf-8")
    assert f"VITE_SNOWLIGHT_LIVE_ROOT: ${{{{ vars.SNOWLIGHT_LIVE_ROOT || '{LIVE_ROOT}' }}}}" in text


def test_the_watchdog_runs_after_a_failed_pass_and_keeps_one_issue_open() -> None:
    check = next(step for step in steps() if step.get("id") == "check")
    assert str(check["if"]).startswith("always()")
    issue = next(step for step in steps() if "gh issue create" in str(step.get("run")))
    assert issue["if"] == "always() && steps.check.outcome == 'failure'"
    script = str(issue["run"])
    assert script.index("gh issue list") < script.index("gh issue create")
    assert '[ "$open" = "0" ]' in script


def test_the_boundaries_cache_has_one_key_and_the_state_is_kept_apart() -> None:
    caches = [step for step in steps() if str(step.get("uses", "")).startswith("actions/cache")]
    keys = {str(step["with"]["key"]) for step in caches}  # type: ignore[index]
    assert "predict-boundaries-v1" in keys
    assert "predict-state-${{ github.run_id }}" in keys
    for step in caches:
        paths = str(step["with"]["path"])  # type: ignore[index]
        # Never the boundaries under a per-run key (that fills the repository's cache).
        assert not ("weather" in paths and "run_id" in str(step["with"]["key"]))  # type: ignore[index]
    saves = [step for step in caches if "save" in str(step["uses"])]
    boundary_save = next(step for step in saves if "weather" in str(step["with"]["path"]))  # type: ignore[index]
    assert "cache-hit != 'true'" in str(boundary_save["if"])


def test_the_model_learns_before_the_passes_and_a_failed_step_never_stops_them() -> None:
    found = steps()
    ids = [step.get("id") for step in found]
    learn = found[ids.index("learn")]
    assert ids.index("learn") < ids.index("run")
    assert learn["run"] == "uv run snowlight predict learn"
    assert learn["continue-on-error"] is True
    # S6: the step runs before the chain's first pass, so it is capped at a few minutes.
    assert int(str(learn["timeout-minutes"])) <= 5
    # The live state is restored for reading, never saved from here.
    live = [step for step in found if "live-state" in str(step.get("with", {}))]
    assert [str(step["uses"]) for step in live] == ["actions/cache/restore@v4"]
    assert found.index(live[0]) < ids.index("learn")
    issues = [step for step in found if "steps.learn.outcome" in str(step.get("if", ""))]
    failed = "always() && steps.token.outputs.ready == 'true' && steps.learn.outcome == 'failure'"
    titles = {str(step["env"]["TITLE"]): step for step in issues}  # type: ignore[index]
    assert list(titles) == [
        "The snow-day model's new version is not confirmed",
        "The snow-day model kept its last version",
    ]
    # S2: a new version written and not confirmed by its read-back is never titled kept.
    unconfirmed = titles["The snow-day model's new version is not confirmed"]
    assert unconfirmed["if"] == f"{failed} && steps.learn.outputs.learned == 'unconfirmed'"
    kept = titles["The snow-day model kept its last version"]
    assert kept["if"] == f"{failed} && steps.learn.outputs.learned != 'unconfirmed'"
    assert "kept the served model" in str(kept["run"])
    body = str(unconfirmed["run"])
    assert "could not read its files back to confirm them" in body
    assert "the served version may be the new one" in body
    assert "kept" not in body.replace("kept serving", "")
    for issue in issues:
        script = str(issue["run"])
        assert script.index("gh issue list") < script.index("gh issue create")
        assert '[ "$open" = "0" ]' in script
        assert "$GITHUB_RUN_ID" in script
    # What the step writes is what the workflow reads.
    assert cli.LEARNED_UNCONFIRMED == "learned=unconfirmed"
    assert load()["permissions"]["issues"] == "write"  # type: ignore[index]


def test_the_learning_step_restores_the_live_loops_cache_key_and_folder() -> None:
    # S4: the handoff is pinned: the restore names the cache store's folder in config/live.yaml
    # and the key prefix a live loop with the cache store saves under (CACHE_KEY_PREFIX), and
    # any workflow that saves that folder saves it under that prefix.
    from snowlight.live.cli import EXPORT_DIR, PIPELINE_ROOT  # noqa: PLC0415
    from snowlight.live.state import ARCHIVE, CACHE_KEY_PREFIX  # noqa: PLC0415

    # S8-E: live-read.yml saves only the state export there (snowlight live state export)
    folder = f"pipeline/{EXPORT_DIR.relative_to(PIPELINE_ROOT).as_posix()}"
    restore = next(step for step in steps() if CACHE_KEY_PREFIX in str(step.get("with", {})))
    found = restore["with"]
    assert isinstance(found, dict)
    assert found["path"] == folder
    assert found["key"] == CACHE_KEY_PREFIX + "${{ github.run_id }}"
    assert found["restore-keys"] == CACHE_KEY_PREFIX
    assert ARCHIVE == "live-state.tar.gz"
    for path in (REPO_ROOT / ".github" / "workflows").glob("*.yml"):
        for item in yaml.safe_load(path.read_text(encoding="utf-8"))["jobs"].values():
            for step in item.get("steps", []):
                uses, given = str(step.get("uses", "")), step.get("with", {})
                saves = "actions/cache" in uses and "restore" not in uses
                if saves and given.get("path") == folder:
                    assert str(given["key"]).startswith(CACHE_KEY_PREFIX), path.name


def test_the_evidence_is_kept_after_the_passes_and_never_holds_the_first_one() -> None:
    found = steps()
    ids = [step.get("id") for step in found]
    kept = found[ids.index("evidence")]
    check = found[ids.index("evidence_check")]
    # after the passes, so the chain's first pass never waits for it; before the state's
    # save, so what it notes the databases hold (the pass state's `evidence`) is kept
    assert ids.index("learn") < ids.index("run") < ids.index("evidence")
    save = next(
        i
        for i, step in enumerate(found)
        if "cache/save" in str(step.get("uses")) and "predict-state" in str(step.get("with"))
    )
    assert ids.index("evidence") < ids.index("evidence_check") < save
    assert str(kept["if"]).startswith("always()")
    assert kept["run"] == "uv run snowlight predict evidence"
    assert kept["continue-on-error"] is True
    assert int(str(kept["timeout-minutes"])) <= 2
    assert timedelta(minutes=int(str(kept["timeout-minutes"]))) > timedelta(
        seconds=cli.EVIDENCE_FOR + cli.EVIDENCE_ASK_FOR + 30
    )
    # the check needs no network or secret, and its failure opens one issue
    assert str(check["if"]).startswith("always()")
    assert check["run"] == "uv run snowlight predict evidence --check"
    assert check["continue-on-error"] is True
    assert "env" not in check
    issue = next(step for step in found if "evidence_check.outcome" in str(step.get("if")))
    assert str(issue["if"]).endswith("steps.evidence_check.outcome == 'failure'")
    assert "gh issue create" in str(issue["run"])
    # the save still runs whatever the evidence steps did
    assert str(found[save]["if"]).startswith("always()")


def test_the_read_labels_run_after_learning_in_their_own_cache_and_never_stop_the_passes() -> None:
    found = steps()
    ids = [step.get("id") for step in found]
    read = found[ids.index("read_labels")]
    assert ids.index("learn") < ids.index("read_labels") < ids.index("run")
    assert read["run"] == 'READ_LABELS_STARTED="$(date +%s)" uv run snowlight predict read-labels'
    assert read["continue-on-error"] is True
    # The chain's first pass waits for it: 2 minutes at most.
    assert int(str(read["timeout-minutes"])) <= 2
    caches = [
        (i, step)
        for i, step in enumerate(found)
        if "predict-reads" in str(step.get("with", {}).get("key", ""))  # type: ignore[attr-defined]
    ]
    assert [str(step["uses"]) for _i, step in caches] == [
        "actions/cache/restore@v4",
        "actions/cache/save@v4",
    ]
    (first, restore), (save, saved) = caches
    # Saved right after the step, before the 320-minute passes: the public audit takes a
    # day's counts in the step, so a runner lost later must not lose the record of them.
    assert first < ids.index("read_labels") == save - 1 < ids.index("run")
    assert str(saved["if"]).startswith("always()")
    # Saved only on a run that labeled a day (the record changes nowhere else).
    assert "steps.read_labels.outputs.added == 'true'" in str(saved["if"])
    # The cache steps before the passes: a restore or save that fails or hangs never stops
    # them (review R5-LS-2).
    for step in (restore, saved):
        assert step["continue-on-error"] is True
        assert int(str(step["timeout-minutes"])) <= 1
    for _i, step in caches:
        assert step["with"]["path"] == "pipeline/out/internal/predict/reads"  # type: ignore[index]


def test_the_job_s_limit_holds_every_step_s_worst_case() -> None:
    # The passes' 320 minutes, the timed steps' limits, and about 15 minutes for the untimed
    # ones (setup, caches, the last pass, the successor, the watchdog and the issue steps):
    # a job cut off by its limit is cancelled, and a cancelled run starts no successor.
    found = steps()
    timed = sum(int(str(step["timeout-minutes"])) for step in found if "timeout-minutes" in step)
    run = next(step for step in found if step.get("id") == "run")
    assert str(run["run"]).endswith("--until +320m")
    assert int(str(job()["timeout-minutes"])) >= 320 + timed + 15
    assert int(str(job()["timeout-minutes"])) <= 360  # a hosted runner's ceiling


def test_the_frozen_record_has_its_own_cache_restored_before_the_passes_saved_after_evidence() -> (
    None
):
    found = steps()
    ids = [step.get("id") for step in found]
    caches = [
        (i, step)
        for i, step in enumerate(found)
        if "predict-frozen" in str(step.get("with", {}).get("key", ""))  # type: ignore[attr-defined]
    ]
    assert [str(step["uses"]) for _i, step in caches] == [
        "actions/cache/restore@v4",
        "actions/cache/save@v4",
    ]
    (first, restore), (save, saved) = caches
    # restored before the passes; saved after the evidence steps release what both databases
    # hold, whatever the passes and the evidence steps did
    assert first < ids.index("run") < ids.index("evidence") < ids.index("evidence_check") < save
    assert str(saved["if"]).startswith("always()")
    assert restore["with"]["restore-keys"] == "predict-frozen-"  # type: ignore[index]
    for step in (restore, saved):
        assert step["continue-on-error"] is True
        assert int(str(step["timeout-minutes"])) <= 1
        assert step["with"]["path"] == "pipeline/out/internal/predict/frozen"  # type: ignore[index]
    assert str(frozen.FOLDER).endswith("pipeline/out/internal/predict/frozen")


def test_the_python_steps_print_as_they_go() -> None:
    """Predict-next ON-AIR: every line is stamped when it is written, not when the run ends."""
    env = job()["env"]
    assert isinstance(env, dict)
    assert env["PYTHONUNBUFFERED"] == "1"
    commands = [str(step.get("run", "")) for step in steps()]
    for command in (
        "uv run snowlight predict learn",
        'READ_LABELS_STARTED="$(date +%s)" uv run snowlight predict read-labels',
        "uv run snowlight predict run --until +320m",
        "uv run snowlight predict evidence",
        "uv run snowlight predict check --max-age 45m",
    ):
        assert commands.count(command) == 1, command
    # The head question uses the job's own token, which may read the repository and no more.
    assert env["GITHUB_TOKEN"] == "${{ github.token }}"  # noqa: S105 - an expression, no token
    permissions = load()["permissions"]
    assert isinstance(permissions, dict)
    assert permissions["contents"] == "read"
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "chances-watch.yml" in text
    assert "may end early" in text


def test_the_zone_map_issue_step() -> None:
    title = "The weather service's zone map is not refreshing"
    found = [step for step in steps() if f"TITLE: {title}" in yaml.safe_dump(step.get("env"))]
    assert len(found) == 1
    issue = found[0]
    assert issue["if"] == (
        "always() && steps.token.outputs.ready == 'true' && steps.run.outputs.boundaries == 'held'"
    )
    run = next(step for step in steps() if step.get("id") == "run")
    assert run["run"] == "uv run snowlight predict run --until +320m"
    script = str(issue["run"])
    assert script.index("gh issue list") < script.index("gh issue create")
    assert '[ "$open" = "0" ]' in script
    assert "See docs/predict.md, Staying on air." in script
    assert "$GITHUB_RUN_ID" in script
    # After the learning step's issue step, and no existing step moved.
    names = [str(step.get("name", "")) for step in steps()]
    assert names.index("Open an issue when the zone map is not refreshing") == (
        names.index("Open an issue when the model did not learn") + 1
    )
    assert names[-1] == "Open an issue when the zone map is not refreshing"
    # What the run writes is what the step reads.
    assert 'handle.write("boundaries=held\\n")' in Path(cli.__file__).read_text(encoding="utf-8")
