"""Contract tests for the repository's CI workflow, .github/workflows/ci.yml.

Some workflow mistakes never fail a run. A setup-uv cache glob that matches no
file only logs a warning, and the cache is then never invalidated when the
dependencies change. These tests resolve paths the way each action does and
fail locally instead.
"""

import copy
import itertools
import json
import os
import re
import shlex
import subprocess
import sys
import tomllib
from collections import Counter
from collections.abc import Iterator
from pathlib import Path

import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]

REPO_ROOT = Path(__file__).resolve().parents[2]
WORKFLOW_PATH = REPO_ROOT / ".github" / "workflows" / "ci.yml"

# How every npm job installs: from the npm cache setup-node restores, asking the
# registry nothing it need not (no audit, no fund, no cached package again).
NPM_INSTALL = "npm ci --prefer-offline --no-audit --no-fund"

# owner/repo[/path]@vN (a floating major tag) or @<full commit SHA>.
PINNED_USES = re.compile(r"^[\w.-]+/[\w.-]+(?:/[\w./-]+)?@(?:v\d+|[0-9a-f]{40})$")

# All that a part of the pipeline's tests may add to its pytest command: a path under tests, or one
# left out. An option (a second -k replaces the first), a test's own name after "::" or a piece of
# shell ("|| true") could drop tests or hide their failures where no list of files shows it.
PART_WORD = re.compile(r"(?:--ignore=)?tests(?:/[\w\[\]*.-]+)*")

type Mapping = dict[str, object]


def _mapping(value: object, where: str) -> Mapping:
    assert isinstance(value, dict), f"{where} must be a mapping"
    assert all(isinstance(key, str) for key in value), f"{where} must have string keys"
    return value


def _steps(job: Mapping, job_name: str) -> list[Mapping]:
    steps = job.get("steps")
    assert isinstance(steps, list), f"job {job_name!r} must have a list of steps"
    return [_mapping(step, f"a step of job {job_name!r}") for step in steps]


def _inputs(step: Mapping) -> Mapping:
    return _mapping(step.get("with", {}), f"the inputs of {step.get('uses')!r}")


def _run_directory(job: Mapping) -> str:
    defaults = _mapping(job.get("defaults", {}), "job defaults")
    run = _mapping(defaults.get("run", {}), "job run defaults")
    directory = run.get("working-directory", ".")
    assert isinstance(directory, str)
    return directory


def _commands(job: Mapping, job_name: str) -> list[str]:
    return [run for step in _steps(job, job_name) if isinstance(run := step.get("run"), str)]


@pytest.fixture(scope="module")
def workflow() -> dict[object, object]:
    assert WORKFLOW_PATH.is_file(), f"{WORKFLOW_PATH} is missing"
    loaded = yaml.safe_load(WORKFLOW_PATH.read_text(encoding="utf-8"))
    assert isinstance(loaded, dict), "ci.yml must be a mapping"
    return loaded


@pytest.fixture(scope="module")
def jobs(workflow: dict[object, object]) -> dict[str, Mapping]:
    raw = _mapping(workflow.get("jobs"), "jobs")
    return {name: _mapping(job, f"job {name!r}") for name, job in raw.items()}


def _steps_using(jobs: dict[str, Mapping], action: str) -> Iterator[tuple[str, Mapping, Mapping]]:
    for name, job in jobs.items():
        for step in _steps(job, name):
            uses = step.get("uses")
            if isinstance(uses, str) and uses.split("@", 1)[0] == action:
                yield name, job, step


def test_runs_on_push_and_pull_request(workflow: dict[object, object]) -> None:
    # YAML 1.1 reads a bare `on` key as the boolean true.
    triggers = workflow.get("on", workflow.get(True))
    assert isinstance(triggers, dict)
    assert {"push", "pull_request"} <= set(triggers)


def test_web_jobs_run_every_required_check(jobs: dict[str, Mapping]) -> None:
    ran = [name for name in jobs if name.split("-")[0] == "web"]
    assert ran == ["web-checks", "web-tests", "web"]
    # web/tests/ci-web.test.ts holds that these run every test file once between them.
    assert {name: _commands(jobs[name], name) for name in ran[:2]} == {
        "web-checks": [
            NPM_INSTALL,
            "npm run check",
            "npm run format:check",
            "npm run lint:copy",
            "npm run build",
        ],
        "web-tests": [NPM_INSTALL, "npm run lint", "npm run test:site"],
    }
    for name in ran[:2]:
        assert _run_directory(jobs[name]) == "web"
        _hides_nothing(jobs[name], name)
        assert _node_versions(jobs, name) == ["22"]


def _hides_nothing(job: Mapping, name: str) -> None:
    """Nothing is left out of a green job, and nothing in it may fail unseen."""
    for part in [job, *_steps(job, name)]:
        assert "continue-on-error" not in part
        assert "if" not in part


def _node_versions(jobs: dict[str, Mapping], name: str) -> list[str]:
    steps = _steps_using(jobs, "actions/setup-node")
    return [str(_inputs(step).get("node-version")) for job, _, step in steps if job == name]


def test_social_job_runs_the_posting_tools_tests_without_a_key(
    workflow: dict[object, object], jobs: dict[str, Mapping]
) -> None:
    social = jobs["social"]
    assert _run_directory(social) == "social/zernio"
    assert _commands(social, "social") == [
        NPM_INSTALL,
        # The runner has no ffmpeg, and the tests make small videos.
        "sudo apt-get update && sudo apt-get install -y --no-install-recommends ffmpeg",
        "npm test",
    ]
    _hides_nothing(social, "social")
    assert _node_versions(jobs, "social") == ["22"]
    assert social.get("permissions") == {"contents": "read"}
    assert social.get("timeout-minutes") == 20
    # The tool can post: its tests are given no key, by the job, a step or the whole workflow.
    assert "env" not in workflow
    for part in [social, *_steps(social, "social")]:
        assert "env" not in part
    assert "secrets" not in json.dumps(social)
    scripts = json.loads((REPO_ROOT / "social/zernio/package.json").read_text("utf-8"))["scripts"]
    # Every test file by node's own rule, a new one too.
    assert scripts["test"] == "node --test"


def test_npm_jobs_install_from_the_cache(jobs: dict[str, Mapping]) -> None:
    # A slow registry once took npm ci from 17 s to over five minutes in every job at once.
    npm_jobs = 0
    for name, job in jobs.items():
        installs = [
            c
            for c in _commands(job, name)
            if shlex.split(c)[:2] in (["npm", "ci"], ["npm", "install"])
        ]
        if not installs:
            continue
        npm_jobs += 1
        assert installs == [NPM_INSTALL], f"job {name!r} installs with {installs!r}"
    assert npm_jobs >= 4


def test_e2e_jobs_leave_room_for_a_slow_setup(jobs: dict[str, Mapping]) -> None:
    # A part's tests take 6 to 12 minutes, and the setup has taken 12.
    timeout = jobs["e2e"].get("timeout-minutes")
    assert isinstance(timeout, int)
    assert timeout >= 25


def _parts(jobs: dict[str, Mapping]) -> dict[str, str]:
    """Each part of the pipeline's tests, with the pytest arguments that name its files."""
    strategy = _mapping(jobs["pipeline-tests"].get("strategy"), "the parts' strategy")
    # One part's failure never cancels the others: a run shows every failure.
    assert strategy.get("fail-fast") is False
    matrix = _mapping(strategy.get("matrix"), "the parts' matrix")
    assert set(matrix) == {"include"}
    include = matrix["include"]
    assert isinstance(include, list)
    rows = [_mapping(row, "a part") for row in include]
    parts = {str(row["part"]): str(row["tests"]) for row in rows}
    assert len(parts) == len(rows), "two parts share a name"
    for part, tests in parts.items():
        # Split at single spaces only: a line break would end the command.
        for word in tests.split(" "):
            assert PART_WORD.fullmatch(word), f"the part {part!r} may not hold {word!r}"
    return parts


@pytest.mark.parametrize(
    "extra",
    [
        " --deselect tests/predict/test_drill.py::test_x",
        " --deselect=tests/predict/test_drill.py::test_x",
        " tests/predict/test_drill.py::test_x",
        " -k test_cli",
        ' -m "not slow"',
        " --ignore-glob=*drill*",
        " --maxfail=1",
        " || true",
        " ; true",
        " | cat",
        " &",
        " # tests",
        " $EXTRA",
        "\ntrue",
        "\ntests",
    ],
)
def test_a_part_names_only_files_and_folders(jobs: dict[str, Mapping], extra: str) -> None:
    for index in range(len(_parts(jobs))):
        changed = copy.deepcopy(jobs)
        strategy = _mapping(changed["pipeline-tests"]["strategy"], "the parts' strategy")
        include = _mapping(strategy["matrix"], "the parts' matrix")["include"]
        assert isinstance(include, list)
        include[index]["tests"] += extra
        with pytest.raises(AssertionError, match="may not hold"):
            _parts(changed)


def test_pipeline_jobs_run_every_required_check(jobs: dict[str, Mapping]) -> None:
    ran = [name for name in jobs if name.split("-")[0] == "pipeline"]
    assert ran == ["pipeline-checks", "pipeline-tests", "pipeline-timing", "pipeline"]
    for name in ran:
        assert _run_directory(jobs[name]) == "pipeline"
        assert any(job == name for job, _, _ in _steps_using(jobs, "astral-sh/setup-uv"))
        assert "continue-on-error" not in jobs[name]
        for step in _steps(jobs[name], name):
            assert "continue-on-error" not in step
            # Nothing is left out of a green job.
            assert "if" not in step
    assert _commands(jobs["pipeline-checks"], "pipeline-checks") == [
        "uv sync --locked",
        "uv run ruff check",
        "uv run ruff format --check",
        "uv run mypy --strict snowlight tests",
    ]
    # The two -k expressions are each other's negation, so a test of a file both jobs collect
    # runs in exactly one of them.
    assert _commands(jobs["pipeline-tests"], "pipeline-tests") == [
        "uv sync --locked",
        'uv run pytest -n auto --dist worksteal -k "not _perf and not _speed" --cov-fail-under=0 '
        "${{ matrix.tests }}",
    ]
    assert _commands(jobs["pipeline-timing"], "pipeline-timing") == [
        "uv sync --locked",
        'uv run pytest -k "_perf or _speed" --cov-fail-under=0',
    ]


# A pytest plugin that notes each test file pytest collects and does not import it, so the whole
# suite is listed in seconds and by pytest's own rules (testpaths, --ignore, file names). It notes
# a file when pytest asks for its tests: pytest also makes a node for each file beside a folder
# that an argument names, and never asks those.
LIST_FILES = """
import os
from pathlib import Path

import pytest


class Listed(pytest.File):
    def collect(self):
        with Path(os.environ["LISTED_FILES"]).open("a", encoding="utf-8") as out:
            print(self.path, file=out)
        return []


@pytest.hookimpl(tryfirst=True)
def pytest_pycollect_makemodule(module_path, parent):
    return Listed.from_parent(parent, path=module_path)
"""


LIST_ONLY = shlex.split("--collect-only -q -n 0 --no-cov -p no:cacheprovider -p list_files")


def _shell_words(arguments: str) -> list[str]:
    """What the runner's shell makes of a command's arguments, in the pipeline folder: a part may
    name its files by a pattern."""
    run = subprocess.run(  # noqa: S603 - the workflow's own words
        ["/usr/bin/bash", "-c", f"printf '%s\\n' {arguments}"],
        cwd=REPO_ROOT / "pipeline",
        capture_output=True,
        text=True,
        check=True,
    )
    return run.stdout.splitlines()


def _files_collected(arguments: list[str], temp: Path) -> list[Path]:
    """The test files that pytest collects for a job's arguments, in the pipeline folder."""
    (temp / "list_files.py").write_text(LIST_FILES, encoding="utf-8")
    listed = temp / "listed.txt"
    listed.write_text("", encoding="utf-8")
    run = subprocess.run(  # noqa: S603 - this suite's own pytest, on the workflow's own arguments
        [sys.executable, "-m", "pytest", *arguments, *LIST_ONLY],
        cwd=REPO_ROOT / "pipeline",
        env={**os.environ, "PYTHONPATH": str(temp), "LISTED_FILES": str(listed)},
        capture_output=True,
        text=True,
        check=False,
    )
    assert run.returncode == pytest.ExitCode.NO_TESTS_COLLECTED, run.stdout + run.stderr
    return [Path(line) for line in listed.read_text(encoding="utf-8").splitlines()]


def test_the_pipeline_parts_hold_every_test_file_once(
    jobs: dict[str, Mapping], tmp_path: Path
) -> None:
    """The parts' jobs collect the whole suite between them, and no file twice: a new test folder
    that no part names is in the part that takes the rest; one named by a part and not left out of
    the rest, or left out of the rest and named by no part, fails here."""
    (command,) = [c for c in _commands(jobs["pipeline-tests"], "pipeline-tests") if "pytest" in c]
    collected: Counter[Path] = Counter()
    for part, tests in _parts(jobs).items():
        argv = _shell_words(command.replace("${{ matrix.tests }}", tests))
        assert argv[:3] == ["uv", "run", "pytest"]
        files = _files_collected(argv[3:], tmp_path)
        assert files, f"the part {part!r} has no tests"
        collected.update(files)
    twice = sorted(str(path) for path, times in collected.items() if times > 1)
    assert not twice, f"in more than one part: {twice}"
    # The whole suite as a plain "uv run pytest" collects it, and as the folders hold it.
    whole = set(_files_collected([], tmp_path))
    assert whole == set((REPO_ROOT / "pipeline" / "tests").rglob("test_*.py"))
    missed = sorted(str(path) for path in whole - set(collected))
    assert not missed, f"in no part: {missed}"
    assert set(collected) == whole


@pytest.mark.parametrize(
    ("name", "needed"),
    [
        ("pipeline", ["pipeline-checks", "pipeline-tests", "pipeline-timing"]),
        ("web", ["web-checks", "web-tests"]),
    ],
)
def test_the_last_job_is_green_only_when_every_part_passed(
    jobs: dict[str, Mapping], name: str, needed: list[str]
) -> None:
    last = jobs[name]
    # A branch rule may ask for a check of this name: it means that all of the parts passed.
    assert last.get("name") == name
    assert last.get("needs") == needed
    # It runs whatever became of the others: a skipped check counts as passed.
    assert last.get("if") == "${{ always() }}"
    assert "continue-on-error" not in last
    gate = _steps(last, name)[0]
    assert not {"if", "continue-on-error"} & set(gate)
    # Before the checkout there is no folder of the part's to run in.
    assert gate.get("working-directory", _run_directory(last)) == "."
    read = _mapping(gate.get("env"), "the results the last job reads")
    assert sorted(map(str, read.values())) == sorted(f"${{{{ needs.{n}.result }}}}" for n in needed)
    script = gate.get("run")
    assert isinstance(script, str)
    results = ("success", "failure", "cancelled", "skipped", "")
    for outcome in itertools.product(results, repeat=len(read)):
        run = subprocess.run(  # noqa: S603 - the workflow's own script, as the runner starts it
            ["/usr/bin/bash", "-e", "-c", script],
            env=dict(zip(read, outcome, strict=True)),
            capture_output=True,
            check=False,
        )
        assert (run.returncode == 0) == (set(outcome) == {"success"}), outcome


def test_pipeline_holds_the_coverage_of_every_part_to_the_limit(jobs: dict[str, Mapping]) -> None:
    kept = {}
    for name, job, step in _steps_using(jobs, "actions/upload-artifact"):
        if name.startswith("pipeline"):
            inputs = _inputs(step)
            # A part without its coverage fails, and the file is kept as short as GitHub allows.
            assert inputs.get("if-no-files-found") == "error"
            assert inputs.get("include-hidden-files") is True
            assert inputs.get("retention-days") == 1
            data = _mapping(job.get("env"), f"the environment of {name}").get("COVERAGE_FILE")
            assert inputs.get("path") == f"pipeline/{data}"
            kept[str(inputs.get("name"))] = str(data)
    part = "${{ matrix.part }}"
    assert kept == {
        f"pipeline-coverage-{part}": f".coverage.{part}",
        "pipeline-coverage-timing": ".coverage.timing",
    }
    (download,) = [
        _inputs(step)
        for name, _, step in _steps_using(jobs, "actions/download-artifact")
        if name == "pipeline"
    ]
    assert download == {
        "pattern": "pipeline-coverage-*",
        "path": "pipeline",
        "merge-multiple": True,
    }
    # Every file by its name: coverage stops on one that is missing, where a bare
    # "coverage combine" adds up whatever is there.
    files = [f".coverage.{name}" for name in [*_parts(jobs), "timing"]]
    assert _commands(jobs["pipeline"], "pipeline")[1:] == [
        "uv sync --locked",
        f"uv run coverage combine {' '.join(files)}",
        "uv run coverage report",
    ]
    settings = tomllib.loads((REPO_ROOT / "pipeline" / "pyproject.toml").read_text("utf-8"))
    assert settings["tool"]["coverage"]["report"]["fail_under"] >= 90


def test_every_action_is_pinned(jobs: dict[str, Mapping]) -> None:
    for name, job in jobs.items():
        for step in _steps(job, name):
            uses = step.get("uses")
            if uses is not None:
                assert isinstance(uses, str)
                assert PINNED_USES.fullmatch(uses), f"{uses!r} in job {name!r} is not pinned"


def test_run_directories_exist(jobs: dict[str, Mapping]) -> None:
    for job in jobs.values():
        assert (REPO_ROOT / _run_directory(job)).is_dir()


def test_npm_run_commands_name_existing_scripts(jobs: dict[str, Mapping]) -> None:
    for name, job in jobs.items():
        package_json = REPO_ROOT / _run_directory(job) / "package.json"
        for command in _commands(job, name):
            argv = shlex.split(command)
            if argv[:2] != ["npm", "run"]:
                continue
            scripts = json.loads(package_json.read_text(encoding="utf-8"))["scripts"]
            assert argv[2] in scripts, f"job {name!r} runs a missing npm script: {command!r}"


def test_setup_node_cache_key_uses_the_lockfile(jobs: dict[str, Mapping]) -> None:
    steps = list(_steps_using(jobs, "actions/setup-node"))
    assert steps
    for name, job, step in steps:
        inputs = _inputs(step)
        assert inputs.get("cache") == "npm"
        # setup-node resolves this against the workspace root; run defaults do not apply.
        dependency_path = inputs.get("cache-dependency-path")
        assert isinstance(dependency_path, str)
        assert (REPO_ROOT / dependency_path).is_file(), f"job {name!r}: {dependency_path}"
        assert (REPO_ROOT / dependency_path).parent == REPO_ROOT / _run_directory(job)


def test_setup_uv_cache_key_uses_the_lockfile(jobs: dict[str, Mapping]) -> None:
    steps = list(_steps_using(jobs, "astral-sh/setup-uv"))
    assert steps
    for name, _, step in steps:
        inputs = _inputs(step)
        working_directory = REPO_ROOT / str(inputs.get("working-directory", "."))
        lockfile = working_directory / "uv.lock"
        assert lockfile.is_file(), f"job {name!r}: {lockfile} is missing"
        assert inputs.get("enable-cache") is True

        # setup-uv resolves every glob line against working-directory
        # (getCacheDependencyGlob in src/utils/inputs.ts).
        globs = inputs.get("cache-dependency-glob")
        assert isinstance(globs, str)
        matched: set[Path] = set()
        for line in globs.splitlines():
            pattern = line.strip()
            if not pattern or pattern.startswith("!"):
                continue
            hits = {path.resolve() for path in working_directory.glob(pattern) if path.is_file()}
            assert hits, f"job {name!r}: cache-dependency-glob {pattern!r} matches no file"
            matched |= hits
        assert lockfile.resolve() in matched, f"job {name!r}: the uv cache ignores {lockfile}"


def test_setup_uv_python_matches_the_project(jobs: dict[str, Mapping]) -> None:
    for name, _, step in _steps_using(jobs, "astral-sh/setup-uv"):
        inputs = _inputs(step)
        pinned = REPO_ROOT / str(inputs.get("working-directory", ".")) / ".python-version"
        expected = pinned.read_text(encoding="utf-8").strip()
        assert inputs.get("python-version") == expected, f"job {name!r}"


def test_storm_drill_job_judges_the_frozen_day_after_the_size_night(
    jobs: dict[str, Mapping],
) -> None:
    """predict-next FORECAST-ERROR G-SIZE r4: the every-district frozen day is built and judged
    against each frozen kind's budget on every push, as its own step after ``--size``, and the
    job keeps its 20-minute limit."""
    job = jobs["storm-drill"]
    assert job.get("timeout-minutes") == 20
    assert _run_directory(job) == "pipeline"
    commands = _commands(job, "storm-drill")
    size = [i for i, run in enumerate(commands) if "uv run snowlight predict drill --size" in run]
    day = [
        i for i, run in enumerate(commands) if "uv run snowlight predict drill --frozen-day" in run
    ]
    assert len(size) == 1
    assert len(day) == 1
    assert day[0] > size[0]
    assert "set -o pipefail" in commands[day[0]]
    # It runs even when the size night failed, so one push shows both.
    (step,) = [s for s in _steps(job, "storm-drill") if "--frozen-day" in str(s.get("run", ""))]
    assert step.get("if") == "${{ !cancelled() }}"
