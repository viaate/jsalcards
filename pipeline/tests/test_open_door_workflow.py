"""Contract tests for .github/workflows/open-door.yml, the deploy of the Snowlight API's door.

It runs when the door's own files change, on the live branch only, reads the repository and
nothing more, fails dark without the Cloudflare secrets, and deploys to the Pages project
snowlight-open with api.snowlightmap.com attached. Its steps are run here against a made-up
Cloudflare: the first run makes the project, and while the DNS record is missing the last two end
green and name the one record to add.
The door itself is tested in web/tests/open-door.test.ts.
"""

import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import cast

import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]

REPO_ROOT = Path(__file__).resolve().parents[1].parent
WORKFLOW_PATH = REPO_ROOT / ".github" / "workflows" / "open-door.yml"
SECRETS = "Are the Cloudflare secrets set"
PROJECT = "Find or make the Pages project"
ATTACH = "Attach api.snowlightmap.com"
CHECK = "Check the door and say where it is"
needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")

type Step = dict[str, object]

# Stands in for curl: notes its call, and answers from the files a test wrote.
CURL = """#!/bin/bash
echo "$*" >> "$MADE_UP/calls"
for last; do :; done
case "$*" in
  *"-X POST"*) printf 200 ;;
  *"-X PATCH"*) printf 200 ;;
  *)
    case "$last" in
      */domains) cat "$MADE_UP/domains" ;;
      */projects/snowlight-open) cat "$MADE_UP/project" ;;
      */open/v1/keys) printf '{"error":"no_such_path"} 404' ;;
      */open/v1/usage) cat "$MADE_UP/usage" ;;
    esac ;;
esac
"""


@pytest.fixture(scope="module")
def workflow() -> dict[object, object]:
    loaded = yaml.safe_load(WORKFLOW_PATH.read_text(encoding="utf-8"))
    assert isinstance(loaded, dict)
    return cast("dict[object, object]", loaded)


def _job(workflow: dict[object, object]) -> dict[str, object]:
    jobs = workflow["jobs"]
    assert isinstance(jobs, dict)
    assert list(jobs) == ["deploy"]
    return cast("dict[str, object]", jobs["deploy"])


def _steps(workflow: dict[object, object]) -> list[Step]:
    return cast("list[Step]", _job(workflow)["steps"])


def _run(
    workflow: dict[object, object], name: str, cwd: Path, env: dict[str, str]
) -> subprocess.CompletedProcess[str]:
    (step,) = [s for s in _steps(workflow) if s.get("name") == name]
    return subprocess.run(  # noqa: S603 - the workflow's own script, in a temp dir
        ["/bin/bash", "-e", "-c", str(step["run"])],
        cwd=cwd,
        env={"PATH": os.environ["PATH"], **env},
        capture_output=True,
        text=True,
        check=False,
    )


def _cloudflare(tmp_path: Path, status: str | None, usage: str) -> dict[str, str]:
    """A made-up Cloudflare whose name is attached with `status`, or not attached."""
    curl = tmp_path / "bin" / "curl"
    curl.parent.mkdir()
    curl.write_text(CURL, encoding="utf-8")
    curl.chmod(0o755)
    sleep = tmp_path / "bin" / "sleep"
    sleep.write_text("#!/bin/bash\n", encoding="utf-8")
    sleep.chmod(0o755)
    names = [] if status is None else [{"name": "api.snowlightmap.com", "status": status}]
    (tmp_path / "domains").write_text(json.dumps({"result": names}), encoding="utf-8")
    project = {"result": {"subdomain": "snowlight-open-1a2.pages.dev"}}
    (tmp_path / "project").write_text(json.dumps(project), encoding="utf-8")
    (tmp_path / "usage").write_text(usage, encoding="utf-8")
    return {
        "PATH": f"{curl.parent}:{os.environ['PATH']}",
        "MADE_UP": str(tmp_path),
        "CLOUDFLARE_API_TOKEN": "made-up-token",
        "CLOUDFLARE_ACCOUNT_ID": "made-up-account",
        "GITHUB_STEP_SUMMARY": str(tmp_path / "summary"),
    }


ON = '{"error":"no_key"} 401'
OFF = '{"error":"not_found"} 404'


def test_it_runs_when_the_door_changes_on_the_live_branch(workflow: dict[object, object]) -> None:
    # YAML 1.1 reads the key "on" as True.
    on = cast("dict[str, dict[str, list[str]]]", workflow[True])
    assert set(on) == {"push", "workflow_dispatch"}
    assert on["push"]["paths"] == ["open-door/**", ".github/workflows/open-door.yml"]
    # The live branch, as social-post.yml names it too.
    post = yaml.safe_load((WORKFLOW_PATH.parent / "social-post.yml").read_text(encoding="utf-8"))
    assert on["push"]["branches"] == post[True]["push"]["branches"]
    assert _job(workflow)["if"] == "github.ref_name == github.event.repository.default_branch"
    assert workflow["permissions"] == {"contents": "read"}


def test_the_check_has_time_to_say_that_nothing_answers(workflow: dict[object, object]) -> None:
    (step,) = [s for s in _steps(workflow) if s.get("name") == CHECK]
    run = str(step["run"])
    (tries,) = re.findall(r"for _ in ([\d ]+); do", run)
    (asks,) = re.findall(r"--max-time (\d+)", run)
    (rest,) = re.findall(r"sleep (\d+)", run)
    longest = len(tries.split()) * (2 * int(asks) + int(rest))
    assert longest + 180 <= 60 * cast("int", _job(workflow)["timeout-minutes"])


def test_every_step_after_the_secrets_check_waits_for_them(
    workflow: dict[object, object],
) -> None:
    steps = _steps(workflow)
    assert steps[0].get("name") == SECRETS
    for step in steps[1:]:
        assert step.get("if") == "steps.secrets.outputs.enabled == 'true'", step
    text = WORKFLOW_PATH.read_text(encoding="utf-8")
    assert set(re.findall(r"secrets\.([A-Z_]+)", text)) == {
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_ACCOUNT_ID",
    }
    for step in steps:
        assert "secrets." not in str(step.get("run", ""))
    # The Worker's own address is not needed, so it is not written here.
    assert "workers.dev" not in text


@pytest.mark.parametrize(
    ("token", "account", "enabled"),
    [("true", "true", "true"), ("false", "true", "false"), ("true", "false", "false")],
)
def test_it_fails_dark_without_the_secrets(
    workflow: dict[object, object], tmp_path: Path, token: str, account: str, enabled: str
) -> None:
    output = tmp_path / "output"
    env = {"HAVE_TOKEN": token, "HAVE_ACCOUNT": account, "GITHUB_OUTPUT": str(output)}
    result = _run(workflow, SECRETS, tmp_path, env)
    assert result.returncode == 0
    assert output.read_text(encoding="utf-8") == f"enabled={enabled}\n"
    assert ("::notice::" in result.stdout) == (enabled == "false")


def test_it_deploys_to_its_own_project_with_the_status_page_s_wrangler(
    workflow: dict[object, object],
) -> None:
    runs = "\n".join(str(step.get("run", "")) for step in _steps(workflow))
    assert "pages deploy public --project-name snowlight-open --branch main" in runs
    assert set(re.findall(r"pages/projects/([a-z-]+)", runs)) == {"snowlight-open"}
    status = json.loads((REPO_ROOT / "status" / "package.json").read_text(encoding="utf-8"))
    pinned = status["devDependencies"]["wrangler"]
    assert runs.count("wrangler") == runs.count(f"npx --yes wrangler@{pinned} ") == 2
    config = (REPO_ROOT / "open-door" / "wrangler.toml").read_text(encoding="utf-8")
    assert 'name = "snowlight-open"\npages_build_output_dir = "public"\n' in config


@pytest.mark.parametrize(
    ("code", "npx", "ends"),
    [("200", 0, 0), ("404", 0, 0), ("404", 1, 1), ("403", 0, 1)],
)
def test_the_first_run_makes_the_project_and_a_token_that_may_not_is_told_what_to_add(
    workflow: dict[object, object], tmp_path: Path, code: str, npx: int, ends: int
) -> None:
    env = _cloudflare(tmp_path, None, OFF)
    (tmp_path / "project").write_text(code, encoding="utf-8")
    wrangler = tmp_path / "bin" / "npx"
    wrangler.write_text(
        f'#!/bin/bash\necho "$*" >> "$MADE_UP/calls"\nexit {npx}\n', encoding="utf-8"
    )
    wrangler.chmod(0o755)
    result = _run(workflow, PROJECT, tmp_path, env)
    assert result.returncode == ends
    calls = (tmp_path / "calls").read_text(encoding="utf-8")
    assert ("pages project create snowlight-open --production-branch main" in calls) == (
        code == "404"
    )
    assert ("Account / Cloudflare Pages / Edit" in result.stdout) == (ends == 1)


@needs_node
@pytest.mark.parametrize(
    ("status", "asks"),
    [(None, "-X POST"), ("pending", "-X PATCH"), ("active", None)],
)
def test_it_attaches_the_name_once_then_asks_cloudflare_to_look_again(
    workflow: dict[object, object], tmp_path: Path, status: str | None, asks: str | None
) -> None:
    result = _run(workflow, ATTACH, tmp_path, _cloudflare(tmp_path, status, OFF))
    assert (result.returncode, result.stdout) == (0, "")
    calls = (tmp_path / "calls").read_text(encoding="utf-8")
    assert re.findall(r"-X \w+", calls) == ([] if asks is None else [asks])


@needs_node
@pytest.mark.parametrize(("usage", "api"), [(ON, "on"), (OFF, "off")])
@pytest.mark.parametrize("status", [None, "pending", "active"])
def test_it_ends_green_and_names_the_one_record_while_it_is_missing(
    workflow: dict[object, object], tmp_path: Path, status: str | None, usage: str, api: str
) -> None:
    result = _run(workflow, CHECK, tmp_path, _cloudflare(tmp_path, status, usage))
    assert result.returncode == 0, result.stdout + result.stderr
    summary = (tmp_path / "summary").read_text(encoding="utf-8")
    assert result.stdout == f"::notice::{summary}"
    assert f"The API behind it is {api}" in summary or f"the API behind it is {api}" in summary
    record = "type CNAME, name api, value snowlight-open-1a2.pages.dev "
    assert (record in summary) == (status != "active")


@needs_node
@pytest.mark.parametrize("usage", ['{"error":"try_again"} 503', '{"error":"no_such_path"} 404', ""])
def test_it_fails_when_the_door_does_not_reach_the_worker(
    workflow: dict[object, object], tmp_path: Path, usage: str
) -> None:
    result = _run(workflow, CHECK, tmp_path, _cloudflare(tmp_path, "active", usage))
    assert result.returncode == 1
    assert "::error::The door does not work" in result.stdout
