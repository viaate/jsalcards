"""Contract tests for the Pages preview's directory edition, .github/workflows/preview.yml.

The preview dates the directory from the edition the site serves now. These
tests pin what keeps that safe: the edition is read only by ``snowlight
directory deployed-edition`` (which reads the live deploy exactly or fails), a
failed read stops the job, the build is given the edition the reader wrote and
nothing else, and the built site must carry its own edition. The two shell
steps are run with a stand-in ``uv`` to check what they do.
"""

import hashlib
import io
import os
import re
import shutil
import stat
import subprocess
import tarfile
import zipfile
from pathlib import Path
from typing import cast

import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]

from snowlight.directory.cli import REFUSED
from snowlight.directory.deployed import directory_in_artifact

REPO_ROOT = Path(__file__).resolve().parents[2]
WORKFLOW_PATH = REPO_ROOT / ".github" / "workflows" / "preview.yml"
READER = "uv run snowlight directory deployed-edition"
ON_DEFAULT = (
    "github.ref_name == github.event.repository.default_branch "
    "&& (github.event_name != 'workflow_run' "
    "|| github.event.workflow_run.head_branch == github.event.repository.default_branch)"
)
"""When the preview builds: a run on the default branch, not one started by another branch's."""

type Step = dict[str, object]


def load_workflow(name: str) -> dict[str, object]:
    loaded = yaml.safe_load((WORKFLOW_PATH.parent / name).read_text(encoding="utf-8"))
    assert isinstance(loaded, dict)
    return loaded


@pytest.fixture(scope="module")
def workflow() -> dict[str, object]:
    return load_workflow(WORKFLOW_PATH.name)


@pytest.fixture(scope="module")
def build_steps(workflow: dict[str, object]) -> list[Step]:
    jobs = workflow["jobs"]
    assert isinstance(jobs, dict)
    steps = jobs["build"]["steps"]
    assert isinstance(steps, list)
    return steps


def _run(step: Step) -> str:
    run = step.get("run")
    return run if isinstance(run, str) else ""


def _index(steps: list[Step], text: str) -> int:
    (index,) = [i for i, step in enumerate(steps) if text in _run(step)]
    return index


def test_the_token_can_read_deploys_and_artifacts_only(workflow: dict[str, object]) -> None:
    assert workflow["permissions"] == {
        "contents": "read",
        "pages": "write",
        "id-token": "write",
        "actions": "read",
        "deployments": "read",
    }


def test_the_edition_is_read_by_the_reader_before_the_directory_build(
    build_steps: list[Step],
) -> None:
    reader = _index(build_steps, READER)
    builder = _index(build_steps, 'build directory "${previous[@]}"')
    assert reader < builder
    step = build_steps[reader]
    # A failed read fails the job: nothing swallows it.
    assert "continue-on-error" not in step
    assert "||" not in _run(step)
    assert "--out .cache/edition.json" in _run(step)
    env = step["env"]
    assert isinstance(env, dict)
    assert env["GITHUB_TOKEN"] == "${{ github.token }}"  # noqa: S105 - the job's own token
    # The token goes to the reader's step alone.
    others = [s for i, s in enumerate(build_steps) if i != reader]
    assert not any("GITHUB_TOKEN" in str(s.get("env", "")) for s in others)


def test_the_steps_run_reader_then_directory_then_replays_then_staging(
    build_steps: list[Step],
) -> None:
    """Replays publish against the directory just built, dated from the deployed edition,
    and staging reads both."""
    reader = _index(build_steps, READER)
    builder = _index(build_steps, 'build directory "${previous[@]}"')
    replays = _index(build_steps, "snowlight replays publish")
    stage = _index(build_steps, "npm run stage")
    assert reader < builder < replays < stage
    assert build_steps[replays].get("working-directory") == "pipeline"


def test_no_plain_read_of_the_deployed_edition() -> None:
    """Pages' CDN ignores queries and no-cache headers: a GET can be an older deploy's file."""
    text = WORKFLOW_PATH.read_text(encoding="utf-8")
    assert "edition.json?" not in text
    for line in text.splitlines():
        assert not ("curl" in line and "edition" in line), line


def test_the_published_site_carries_its_edition(build_steps: list[Step]) -> None:
    check = build_steps[_index(build_steps, "test -f dist/data/schools/edition.json")]
    assert check.get("working-directory") == "web"
    upload = _index_uses(build_steps, "actions/upload-pages-artifact")
    assert build_steps.index(check) < upload


def _index_uses(steps: list[Step], action: str) -> int:
    (index,) = [
        i for i, step in enumerate(steps) if str(step.get("uses", "")).startswith(action + "@")
    ]
    return index


def _index_restore(steps: list[Step], path: str) -> int:
    """The step that takes the folder ``path`` out of the cache."""
    (index,) = [
        i
        for i, step in enumerate(steps)
        if str(step.get("uses", "")).startswith("actions/cache/restore@")
        and cast("dict[str, str]", step["with"])["path"] == path
    ]
    return index


@pytest.fixture
def fake_uv(tmp_path: Path) -> Path:
    """A ``uv`` that logs its arguments and fails when told to."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    script = bin_dir / "uv"
    script.write_text(
        '#!/bin/sh\necho "$*" >> "$UV_LOG"\n'
        'case "$*" in *"$UV_FAIL"*) [ -n "$UV_FAIL" ] && exit "$UV_EXIT";; esac\nexit 0\n',
        encoding="utf-8",
    )
    # sleep, curl and jq log instead: the retry pauses, the network probe and the
    # supplement warnings read from the build report.
    for name in ("sleep", "curl", "jq"):
        stand_in = bin_dir / name
        stand_in.write_text(f'#!/bin/sh\necho "{name} $*" >> "$UV_LOG"\n', encoding="utf-8")
        stand_in.chmod(stand_in.stat().st_mode | stat.S_IXUSR)
    for path in bin_dir.iterdir():
        path.chmod(path.stat().st_mode | stat.S_IXUSR)
    return bin_dir


def _shell(
    script: str, cwd: Path, bin_dir: Path, fail: str = "", code: int = 1
) -> subprocess.CompletedProcess[str]:
    bash = shutil.which("bash")
    assert bash is not None
    env = {
        **os.environ,
        "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
        "UV_LOG": str(cwd / "uv.log"),
        "UV_FAIL": fail,
        "UV_EXIT": str(code),
        "SITE_URL": "https://snowlight.example",
    }
    # How Actions runs a step's script.
    return subprocess.run(  # noqa: S603 - the workflow's own script, in a temp dir
        [bash, "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
        cwd=cwd,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def test_a_failed_read_stops_the_step(
    build_steps: list[Step], tmp_path: Path, fake_uv: Path
) -> None:
    script = _run(build_steps[_index(build_steps, READER)])
    assert _shell(script, tmp_path, fake_uv).returncode == 0
    failed = _shell(script, tmp_path, fake_uv, fail="deployed-edition")
    assert failed.returncode != 0


def test_the_build_gets_the_edition_the_reader_wrote(
    build_steps: list[Step], tmp_path: Path, fake_uv: Path
) -> None:
    script = _run(build_steps[_index(build_steps, 'build directory "${previous[@]}"')])
    (tmp_path / ".cache").mkdir()
    result = _shell(script, tmp_path, fake_uv)
    assert result.returncode == 0, result.stderr
    assert "no schools/edition.json is deployed" in result.stdout
    log = _commands(tmp_path)
    assert log == ["run snowlight directory build", "run snowlight places build"]
    (tmp_path / "uv.log").unlink()
    (tmp_path / ".cache" / "edition.json").write_text("{}", encoding="utf-8")
    result = _shell(script, tmp_path, fake_uv)
    assert result.returncode == 0, result.stderr
    log = _commands(tmp_path)
    assert log == [
        "run snowlight directory build --previous-edition .cache/edition.json",
        "run snowlight places build",
    ]


def _commands(cwd: Path) -> list[str]:
    """What the step ran, but its zero-second pauses and its read of the build report."""
    log = (cwd / "uv.log").read_text(encoding="utf-8").splitlines()
    return [line for line in log if line != "sleep 0" and not line.startswith("jq ")]


def test_a_refused_build_is_not_retried(
    build_steps: list[Step], tmp_path: Path, fake_uv: Path
) -> None:
    """A refusal the inputs decide (REFUSED): one try, and no blame on nces.ed.gov."""
    script = _run(build_steps[_index(build_steps, 'build directory "${previous[@]}"')])
    assert f'"$status" -eq {REFUSED} ]' in script
    (tmp_path / ".cache").mkdir()
    (tmp_path / ".cache" / "edition.json").write_text("{}", encoding="utf-8")
    result = _shell(script, tmp_path, fake_uv, fail="directory build", code=REFUSED)
    assert result.returncode == REFUSED
    assert _commands(tmp_path) == [
        "run snowlight directory build --previous-edition .cache/edition.json"
    ]
    assert "::error::snowlight directory build refused its inputs" in result.stdout
    assert "probing" not in result.stdout


def test_a_usage_error_or_a_uv_failure_is_not_retried(
    build_steps: list[Step], tmp_path: Path, fake_uv: Path
) -> None:
    """argparse exits 2 on a flag the command does not take, and uv on its own errors: the
    step or its tools are wrong, and the message says it may be either."""
    assert REFUSED != 2
    script = _run(build_steps[_index(build_steps, 'build directory "${previous[@]}"')])
    (tmp_path / ".cache").mkdir()
    result = _shell(script, tmp_path, fake_uv, fail="directory build", code=2)
    assert result.returncode == 2
    assert _commands(tmp_path) == ["run snowlight directory build"]
    assert (
        "::error::snowlight directory build exited 2: a usage error or a uv failure "
        "(see the log above)" in result.stdout
    )
    assert "refused its inputs" not in result.stdout
    assert "probing" not in result.stdout


def test_runs_wait_their_turn_and_are_never_cancelled(workflow: dict[str, object]) -> None:
    """One run at a time, at the run's level, and no run cancels another.

    A cancelled run can be cut off mid-deploy and still go live after the next run
    read the deployed edition; waiting instead means each reader reads a deploy that
    has ended. The default branch keeps the group "pages" the preview has always
    used, so at landing the first run waits for one of the older file still in
    flight. A push to another branch builds nothing and has a group of its own, so
    it never holds up the default branch's run. So does a run that another branch's
    live-ingest run starts: GitHub gives it the default branch's ref, and in "pages" it
    would take the place of a push's run that waits, and build nothing.
    """
    concurrency = workflow["concurrency"]
    assert concurrency == {
        "group": (
            f"${{{{ {ON_DEFAULT} && 'pages' "
            "|| format('pages-{0}', github.event.workflow_run.head_branch || github.ref) }}"
        ),
        "cancel-in-progress": False,
    }
    jobs = workflow["jobs"]
    assert isinstance(jobs, dict)
    assert all("concurrency" not in job for job in jobs.values())


def test_the_recovery_input_reaches_the_reader_on_a_run_by_hand_only(
    workflow: dict[str, object],
    build_steps: list[Step],
    tmp_path: Path,
    fake_uv: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """docs/deployed-edition.md's recovery: --date-past-mismatch, only when asked for."""
    # YAML 1.1 reads the key "on" as True.
    triggers = cast("dict[object, object]", workflow)[True]
    assert isinstance(triggers, dict)
    inputs = triggers["workflow_dispatch"]["inputs"]
    assert inputs["date_past_mismatch"]["type"] == "boolean"
    assert inputs["date_past_mismatch"]["default"] is False
    step = build_steps[_index(build_steps, READER)]
    env = step["env"]
    assert isinstance(env, dict)
    assert env["DATE_PAST_MISMATCH"] == (
        "${{ github.event_name == 'workflow_dispatch' && inputs.date_past_mismatch == true }}"
    )
    script = _run(step)
    for value, flag in (("false", False), ("", False), ("true", True)):
        log = tmp_path / "uv.log"
        log.unlink(missing_ok=True)
        monkeypatch.setenv("DATE_PAST_MISMATCH", value)
        result = _shell(script, tmp_path, fake_uv)
        assert result.returncode == 0, result.stderr
        (read,) = [line for line in _commands(tmp_path) if "deployed-edition" in line]
        assert read.endswith("--out .cache/edition.json --date-past-mismatch") is flag
        assert read.startswith("run snowlight directory deployed-edition --site ")
        assert ("::warning::recovery run" in result.stdout) is flag


def test_a_failed_build_is_tried_three_times(
    build_steps: list[Step], tmp_path: Path, fake_uv: Path
) -> None:
    """Exit 1 may be a passing network fault: two more tries, each after a pause and a probe."""
    script = _run(build_steps[_index(build_steps, 'build directory "${previous[@]}"')])
    (tmp_path / ".cache").mkdir()
    result = _shell(script, tmp_path, fake_uv, fail="directory build", code=1)
    assert result.returncode == 1
    log = _commands(tmp_path)
    assert log.count("run snowlight directory build") == 3
    assert [line for line in log if line.startswith("sleep")] == ["sleep 60", "sleep 180"]
    # No probe of the origins: the build reads the cache and the data mirror only.
    assert not [line for line in log if line.startswith("curl")]
    assert result.stdout.count("::warning::snowlight directory build failed") == 3
    assert result.stdout.count("the data mirror release") == 3
    assert "run snowlight places build" not in log


ORIGIN_HOSTS = ("nces.ed.gov", "census.gov")
# The jobs that contact the origins: seeding the mirror, and the weekly release check.
ORIGIN_READERS = frozenset({"data-mirror.yml", "nces-check.yml"})


def test_no_deploy_contacts_nces_or_census() -> None:
    """Deploys read the cache and the data mirror only; a step that names an origin fails this."""
    workflows = sorted((REPO_ROOT / ".github" / "workflows").glob("*.yml"))
    assert WORKFLOW_PATH in workflows
    for path in workflows:
        if path.name in ORIGIN_READERS:
            continue
        text = path.read_text(encoding="utf-8").lower()
        for host in ORIGIN_HOSTS:
            assert host not in text, (path.name, host)


MIRROR_ROOT = "https://github.com/${{ github.repository }}/releases/download"
# Any directory or places build, however it is spelled: `snowlight directory build`,
# or the Preview's `snowlight "$name" build` through its build() helper.
SNOWLIGHT_BUILD = re.compile(r"\bsnowlight\s+(?:directory|places|\"?\$\{?\w+\}?\"?)\s+build\b")


def _deploy_builds() -> list[tuple[str, Step, dict[str, object]]]:
    """Every step outside the origin readers that runs a directory or places build."""
    found: list[tuple[str, Step, dict[str, object]]] = []
    for path in sorted((REPO_ROOT / ".github" / "workflows").glob("*.yml")):
        if path.name in ORIGIN_READERS:
            continue
        loaded = yaml.safe_load(path.read_text(encoding="utf-8"))
        for job in loaded["jobs"].values():
            for step in job.get("steps", []):
                if SNOWLIGHT_BUILD.search(_run(step)):
                    env = {**loaded.get("env", {}), **job.get("env", {}), **step.get("env", {})}
                    found.append((path.name, step, env))
    return found


def test_the_build_pattern_matches_every_spelling() -> None:
    for script in (
        "uv run snowlight directory build --no-tiles",
        "uv run snowlight places build",
        'if uv run snowlight "$name" build "$@"; then',
        "uv run snowlight ${name} build",
    ):
        assert SNOWLIGHT_BUILD.search(script), script
    assert not SNOWLIGHT_BUILD.search("uv run snowlight replays publish")


def test_every_build_in_a_deploy_reads_the_mirror_and_requires_it() -> None:
    """A deploy's directory and places builds read the mirror, and fail closed without it."""
    builds = _deploy_builds()
    assert "preview.yml" in {name for name, _step, _env in builds}
    for name, step, env in builds:
        assert env.get("SNOWLIGHT_MIRROR") == MIRROR_ROOT, name
        assert env.get("SNOWLIGHT_REQUIRE_MIRROR") == "1", name
        assert "--mirror" not in _run(step), name


def test_the_preview_build_step_reads_the_mirror(build_steps: list[Step]) -> None:
    step = build_steps[_index(build_steps, 'build directory "${previous[@]}"')]
    script = _run(step)
    assert "build places" in script
    assert SNOWLIGHT_BUILD.search(script)
    env = step["env"]
    assert isinstance(env, dict)
    assert env["SNOWLIGHT_MIRROR"] == MIRROR_ROOT
    assert env["SNOWLIGHT_REQUIRE_MIRROR"] == "1"


def test_the_preview_waits_for_a_mirror_being_seeded_within_its_timeout(
    workflow: dict[str, object], build_steps: list[Step]
) -> None:
    """Three tries of the mirror wait, with their pauses, leave 15 minutes of the job."""
    step = build_steps[_index(build_steps, 'build directory "${previous[@]}"')]
    env = step["env"]
    assert isinstance(env, dict)
    wait = int(env["SNOWLIGHT_MIRROR_WAIT"])
    assert wait >= 300
    pauses = re.search(r"for pause in ([\d ]+); do", _run(step))
    assert pauses is not None
    tries = [int(p) for p in pauses.group(1).split()]
    jobs = workflow["jobs"]
    assert isinstance(jobs, dict)
    timeout = int(jobs["build"]["timeout-minutes"]) * 60
    assert len(tries) * wait + sum(tries) + 15 * 60 <= timeout


def test_the_download_cache_follows_both_pin_files(build_steps: list[Step]) -> None:
    (cache,) = [s for s in build_steps if str(s.get("uses", "")).startswith("actions/cache@")]
    settings = cache["with"]
    assert isinstance(settings, dict)
    assert "pipeline/config/directory.yaml" in settings["key"]
    assert "pipeline/config/places.yaml" in settings["key"]


# The school pages (web/tools/school-pages.ts, docs/school-pages.md).

FETCH_LIVE = "node scripts/fetch-live.mjs"
SITE_BUILD = 'npx vite build --base="${BASE_PATH}/"'
POST_BUILD = 'npx vite build --config vite.post.config.ts --base="${BASE_PATH}/"'
PAGES_CHECK = "the build wrote $got school pages"


def test_the_live_files_are_fetched_from_the_page_s_root_just_before_the_build(
    build_steps: list[Step],
) -> None:
    step = build_steps[_index(build_steps, SITE_BUILD)]
    assert step.get("working-directory") == "web"
    lines = [line.strip() for line in _run(step).splitlines() if line.strip()]
    assert lines == [
        f'{FETCH_LIVE} --root "$VITE_SNOWLIGHT_LIVE_ROOT" --out .live',
        SITE_BUILD,
        # The owner's post page, into the same dist/ after the site's build.
        POST_BUILD,
    ]
    env = step["env"]
    assert isinstance(env, dict)
    assert "VITE_SNOWLIGHT_LIVE_ROOT" in env
    # The fetch is in no other step.
    assert len([s for s in build_steps if FETCH_LIVE in _run(s)]) == 1


def test_what_the_last_build_saw_is_read_before_the_build_and_kept_after_the_checks(
    build_steps: list[Step],
) -> None:
    """A page's lastmod (web/src/pages/changes.ts) needs the last build's record: restored just
    before the site is built, saved once the built site has passed its checks, and never a reason
    for the deploy to stop or to wait long."""
    restore = _index_restore(build_steps, "web/.pages")
    save = _index_uses(build_steps, "actions/cache/save")
    build = _index(build_steps, SITE_BUILD)
    assert restore == build - 2
    assert _index(build_steps, "test -f dist/data/files.json") < save
    assert save < _index_uses(build_steps, "actions/upload-pages-artifact")
    for step in (build_steps[restore], build_steps[save]):
        assert step["continue-on-error"] is True
        assert step["timeout-minutes"] == 2
    kept = "page-changes-"
    assert build_steps[restore]["with"] == {
        "path": "web/.pages",
        "key": f"{kept}newest",
        "restore-keys": kept,
    }
    assert build_steps[save]["with"] == {
        "path": "web/.pages",
        "key": f"{kept}${{{{ hashFiles('web/.pages/**') }}}}",
    }


def test_the_build_knows_until_when_indexnow_is_told_nothing(
    workflow: dict[str, object], build_steps: list[Step]
) -> None:
    """After an answer of too many (429) the builds pick no address: each reads until when from the
    cache the deploy job keeps it in, just before the site is built, and never fails for it."""
    step = build_steps[_index_restore(build_steps, "web/.hold")]
    assert build_steps.index(step) == _index(build_steps, SITE_BUILD) - 1
    assert step["continue-on-error"] is True
    assert step["timeout-minutes"] == 1
    jobs = workflow["jobs"]
    assert isinstance(jobs, dict)
    deploy_steps = jobs["deploy"]["steps"]
    assert step["with"] == deploy_steps[_index_restore(deploy_steps, "web/.hold")]["with"]


@pytest.mark.parametrize(
    ("settings", "sends"), [('{"on": true, "rounds": true}', True), ('{"on": false}', False)]
)
def test_the_deploy_sends_only_while_the_switch_is_on(
    build_steps: list[Step], tmp_path: Path, settings: str, sends: bool
) -> None:
    """The build keeps its record of the day while the switch of web/indexnow.json is off, so a
    record alone does not say that there is a pick to send."""
    keep = build_steps[_index(build_steps, 'echo "key=$KEY" >> "$GITHUB_OUTPUT"')]
    (tmp_path / "web").mkdir()
    (tmp_path / "web" / "indexnow.json").write_text(settings)
    output = tmp_path / "output"
    output.touch()
    bash = shutil.which("bash")
    assert bash is not None
    done = subprocess.run(  # noqa: S603 - the workflow's own script, in a temp dir
        [bash, "--noprofile", "--norc", "-eo", "pipefail", "-c", _run(keep)],
        cwd=tmp_path,
        env={**os.environ, "KEY": "page-changes-1", "GITHUB_OUTPUT": str(output)},
        check=False,
    )
    assert done.returncode == 0
    assert output.read_text() == ("key=page-changes-1\n" if sends else "")


def test_indexnow_is_told_only_after_the_deploy_and_never_fails_it(
    workflow: dict[str, object], build_steps: list[Step]
) -> None:
    """The addresses go out once they are live, from the default branch's deploy alone (the only
    one there is), only where the build kept its record of the day and the switch of
    web/indexnow.json is on, and with a time limit of its own on every step."""
    jobs = workflow["jobs"]
    assert isinstance(jobs, dict)
    assert jobs["build"]["outputs"]["indexnow"] == "${{ steps.indexnow.outputs.key }}"
    keep = build_steps[_index(build_steps, 'echo "key=$KEY" >> "$GITHUB_OUTPUT"')]
    assert "hashFiles('web/.pages/indexnow.json') != ''" in str(keep["if"])
    save = build_steps[_index_uses(build_steps, "actions/cache/save")]
    assert keep["continue-on-error"] is True
    assert isinstance(save["with"], dict)
    assert keep["env"] == {"KEY": save["with"]["key"]}

    deploy, *after = jobs["deploy"]["steps"]
    assert str(deploy["uses"]).startswith("actions/deploy-pages@")
    assert [str(step.get("uses", step.get("run"))) for step in after] == [
        "actions/checkout@v4",
        "actions/cache/restore@v4",
        "actions/cache/restore@v4",
        "node web/scripts/indexnow.mjs web/.pages --hold web/.hold",
        "actions/cache/save@v4",
    ]
    for step in after:
        assert step["continue-on-error"] is True
        assert step["timeout-minutes"] == 1
    for step in after[:4]:
        assert step["if"] == "needs.build.outputs.indexnow != ''"
    assert after[1]["with"] == {"path": "web/.pages", "key": "${{ needs.build.outputs.indexnow }}"}
    # An answer of 429 holds the next deploys back: kept in a cache of its own when there is one.
    hold = "indexnow-hold-"
    assert after[2]["with"] == {
        "path": "web/.hold",
        "key": f"{hold}newest",
        "restore-keys": hold,
    }
    assert after[3]["id"] == "tell"
    assert after[4]["if"] == "steps.tell.outputs.held != ''"
    assert after[4]["with"] == {
        "path": "web/.hold",
        "key": f"{hold}${{{{ steps.tell.outputs.held }}}}",
    }
    for name in ("web/indexnow.json", "web/scripts/indexnow.mjs"):
        assert name in after[0]["with"]["sparse-checkout"]
        assert (REPO_ROOT / name).is_file()


def test_the_pages_check_keys_on_the_lock_and_runs_before_the_upload(
    build_steps: list[Step],
) -> None:
    check = build_steps[_index(build_steps, PAGES_CHECK)]
    script = _run(check)
    assert "$WAITLIST_KIT_FORM" in script
    assert "grep -q 'lock-form' index.html" in script
    assert "$BASE_PATH" in script
    env = check["env"]
    assert isinstance(env, dict)
    assert env["WAITLIST_KIT_FORM"] == "${{ vars.WAITLIST_KIT_FORM }}"
    assert env["BASE_PATH"] == "${{ steps.pages.outputs.base_path }}"
    assert build_steps.index(check) < _index_uses(build_steps, "actions/upload-pages-artifact")


def test_what_starts_the_preview(workflow: dict[str, object]) -> None:
    """No schedule (GitHub's fires hours late on this repository): PAGES-REFRESH's deploys come
    from the live loops' watch, which dispatches the workflow with `ref` alone
    (test_ingest_start.py), so the recovery input keeps its default and the run is a plain one.
    While the owner's timer starts live-ingest the watch finds a run just made and dispatches
    nothing, for hours at a time: each of the timer's runs then starts one here, as it starts the
    chances watch."""
    keys = cast("dict[object, object]", workflow)
    triggers = keys.get("on", keys.get(True))  # YAML 1.1 reads a bare `on` as True
    assert isinstance(triggers, dict)
    assert set(triggers) == {"push", "workflow_dispatch", "workflow_run"}
    assert triggers["workflow_run"] == {"workflows": ["live-ingest"], "types": ["requested"]}
    assert load_workflow("live-ingest.yml")["name"] == "live-ingest"
    watch = cast("dict[object, object]", load_workflow("chances-watch.yml"))[True]
    assert isinstance(watch, dict)
    assert watch["workflow_run"] == triggers["workflow_run"]
    dispatch = triggers["workflow_dispatch"]
    assert isinstance(dispatch, dict)
    assert {name: spec["default"] for name, spec in dispatch["inputs"].items()} == {
        "date_past_mismatch": False
    }


def test_a_dispatch_builds_and_deploys_on_the_default_branch_only(
    workflow: dict[str, object],
) -> None:
    """A dispatch on another branch builds nothing: the build job runs on the default branch
    alone, whatever the event, and the deploy only after it. A run that a live-ingest run starts
    has the default branch's ref whatever that run's branch, so that is read too."""
    jobs = workflow["jobs"]
    assert isinstance(jobs, dict)
    assert " ".join(jobs["build"]["if"].split()) == ON_DEFAULT
    assert jobs["deploy"]["needs"] == "build"
    assert jobs["deploy"]["if"] == "needs.build.outputs.enabled == 'true'"
    assert set(jobs) == {"build", "deploy"}


DIRECTORY_STEP = 'out="$RUNNER_TEMP/pages-directory"'


def test_the_directory_artifact_follows_the_upload_and_never_fails_the_deploy(
    build_steps: list[Step],
) -> None:
    """PAGES-REFRESH: the deployed-edition readers' small artifact, made from the very tar the
    Pages upload sent, right after it; neither step can fail the job."""
    upload = _index_uses(build_steps, "actions/upload-pages-artifact")
    take = _index(build_steps, DIRECTORY_STEP)
    send = _index_uses(build_steps, "actions/upload-artifact")
    assert (take, send) == (upload + 1, upload + 2)
    assert send == len(build_steps) - 1
    step = build_steps[take]
    assert step["id"] == "directory-files"
    assert step["if"] == "steps.pages.outcome == 'success'"
    assert step["continue-on-error"] is True
    assert '"$RUNNER_TEMP/artifact.tar"' in _run(step)
    sent = build_steps[send]
    assert sent["if"] == "steps.directory-files.outcome == 'success'"
    assert sent["continue-on-error"] is True
    assert sent["with"] == {
        "name": "pages-directory",
        "path": "${{ runner.temp }}/pages-directory/artifact.tar",
        "retention-days": 1,
        "if-no-files-found": "error",
    }


def _pages_tar(dist: Path, temp: Path) -> None:
    """artifact.tar in `temp`, as actions/upload-pages-artifact@v3 makes it from `dist`."""
    subprocess.run(  # noqa: S603 - the action's own command, in a temp dir
        [  # noqa: S607 - tar from PATH, as on the runner
            "tar",
            "--dereference",
            "--hard-dereference",
            "--directory",
            str(dist),
            "-cf",
            str(temp / "artifact.tar"),
            "--exclude=.git",
            "--exclude=.github",
            ".",
        ],
        check=True,
    )


def _zipped(tar: Path) -> bytes:
    """The artifact actions/upload-artifact makes of one file: a zip holding it."""
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as outer:
        outer.write(tar, "artifact.tar")
    return archive.getvalue()


@pytest.mark.skipif(shutil.which("tar") is None, reason="the step runs GNU tar")
def test_the_directory_artifact_holds_the_uploaded_sites_directory_files(
    build_steps: list[Step], tmp_path: Path
) -> None:
    """Read as the readers read it, the small artifact gives the very files the whole one does;
    a site without an edition.json gives none, so it is read whole."""
    bash = shutil.which("bash")
    assert bash is not None
    script = _run(build_steps[_index(build_steps, DIRECTORY_STEP)])
    meta, points = b'{"count": 1}', b"\x00\x01"
    meta_name = f"meta.{hashlib.sha256(meta).hexdigest()[:10]}.json"
    points_name = f"points.{hashlib.sha256(points).hexdigest()[:10]}.bin"
    for edition in (True, False):
        temp = tmp_path / f"temp-{edition}"
        dist = temp / "dist"
        files = {
            "index.html": b"<!doctype html>",
            f"data/schools/{meta_name}": meta,
            f"data/schools/{points_name}": points,
            "data/schools/details/0.0123456789.json": b"[]",
            "schools/ks/school-1/index.html": b"<h1></h1>",
            "assets/index-Ab12Cd3.js": b"",
        }
        if edition:
            files["data/schools/edition.json"] = b'{"schema_version": 1}'
        for name, data in files.items():
            (dist / name).parent.mkdir(parents=True, exist_ok=True)
            (dist / name).write_bytes(data)
        _pages_tar(dist, temp)
        done = subprocess.run(  # noqa: S603 - the workflow's own script, in a temp dir
            [bash, "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
            cwd=temp,
            env={**os.environ, "RUNNER_TEMP": str(temp)},
            capture_output=True,
            text=True,
            check=False,
        )
        small = temp / "pages-directory" / "artifact.tar"
        if not edition:
            assert done.returncode != 0
            assert not small.exists()
            continue
        assert done.returncode == 0, done.stderr
        whole = directory_in_artifact(_zipped(temp / "artifact.tar"))
        assert directory_in_artifact(_zipped(small)) == whole
        assert whole.edition == files["data/schools/edition.json"]
        with tarfile.open(small) as tar:
            names = sorted(member.name for member in tar if member.isfile())
        assert names == [
            "./data/schools/edition.json",
            f"./data/schools/{meta_name}",
            f"./data/schools/{points_name}",
            "./index.html",
        ]


def _site(tmp_path: Path, *, lock: bool, schools: int, pages: int, private: bool) -> Path:
    """A built site in `tmp_path/web` with `pages` school pages for a directory of `schools`.

    With the pages come the sitemap, llms.txt, the site's 404.html and /about/.
    """
    web = tmp_path / "web"
    (web / "dist" / "data" / "schools").mkdir(parents=True)
    for name in ("meta.0123456789.json", "points.0123456789.bin", "schools.0123456789.pmtiles"):
        (web / "dist" / "data" / "schools" / name).write_text("x", encoding="utf-8")
    (web / "dist" / "data" / "search-index.0123456789.bin").write_text("x", encoding="utf-8")
    (web / "dist" / "data" / "schools" / "edition.json").write_text(
        f'{{"schools": {schools}}}', encoding="utf-8"
    )
    (web / "index.html").write_text(
        '<form id="lock-form"></form>' if lock else "<main></main>", encoding="utf-8"
    )
    for i in range(pages):
        page = web / "dist" / "schools" / "ks" / f"school-{i}" / "index.html"
        page.parent.mkdir(parents=True)
        page.write_text("<h1></h1>", encoding="utf-8")
    if private:
        page = web / "dist" / "schools" / "ks" / "private" / "index.html"
        page.parent.mkdir(parents=True)
        page.write_text("<ul></ul>", encoding="utf-8")
    if pages:
        (web / "dist" / "schools" / "ks" / "index.html").write_text("<ul></ul>", encoding="utf-8")
        (web / "dist" / "sitemap.xml").write_text("<sitemapindex/>", encoding="utf-8")
        (web / "dist" / "llms.txt").write_text("# Snowlight", encoding="utf-8")
        (web / "dist" / "404.html").write_text("<h1></h1>", encoding="utf-8")
        (web / "dist" / "about").mkdir()
        (web / "dist" / "about" / "index.html").write_text("<h1></h1>", encoding="utf-8")
    return web


def _check(build_steps: list[Step], web: Path, waitlist: str = "", base: str = "") -> int:
    bash = shutil.which("bash")
    assert bash is not None
    script = _run(build_steps[_index(build_steps, PAGES_CHECK)])
    env = {**os.environ, "WAITLIST_KIT_FORM": waitlist, "BASE_PATH": base}
    return subprocess.run(  # noqa: S603 - the workflow's own script, in a temp dir
        [bash, "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
        cwd=web,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    ).returncode


@pytest.mark.skipif(shutil.which("jq") is None, reason="the check reads the edition with jq")
def test_the_pages_check_passes_only_the_right_pages(
    build_steps: list[Step], tmp_path: Path
) -> None:
    def site(name: str, *, lock: bool, schools: int, pages: int, private: bool) -> Path:
        folder = tmp_path / name
        folder.mkdir()
        return _site(folder, lock=lock, schools=schools, pages=pages, private=private)

    # The open site: one page for each school, the private list not counted.
    assert _check(build_steps, site("open", lock=False, schools=3, pages=3, private=True)) == 0
    assert _check(build_steps, site("short", lock=False, schools=4, pages=3, private=True)) == 1
    assert _check(build_steps, site("none", lock=False, schools=3, pages=0, private=False)) == 1
    # The open site's 404.html, which says how to find a school's page.
    no_404 = site("no-404", lock=False, schools=3, pages=3, private=True)
    (no_404 / "dist" / "404.html").unlink()
    assert _check(build_steps, no_404) == 1
    # Locked: no page at all, by the code screen, the waitlist or a base path.
    assert _check(build_steps, site("locked", lock=True, schools=3, pages=0, private=False)) == 0
    assert _check(build_steps, site("leak", lock=True, schools=3, pages=3, private=False)) == 1
    leak_404 = site("leak-404", lock=True, schools=3, pages=0, private=False)
    (leak_404 / "dist" / "404.html").write_text("<h1></h1>", encoding="utf-8")
    assert _check(build_steps, leak_404) == 1
    waitlist = site("waitlist", lock=False, schools=3, pages=3, private=False)
    assert _check(build_steps, waitlist, waitlist="10065423") == 1
    based = site("based", lock=False, schools=3, pages=0, private=False)
    assert _check(build_steps, based, base="/snowlight") == 0
