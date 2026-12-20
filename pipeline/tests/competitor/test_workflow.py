"""The competitor workflow: it makes the missing pairs (with their C files), scores them (with the
trial's switch state and its parity verdicts, which the predict pass reads), and touches nothing
else."""

import re
from pathlib import Path

import yaml  # type: ignore[import-untyped, unused-ignore]

from snowlight.competitor import cli

WORKFLOW = Path(__file__).resolve().parents[3] / ".github" / "workflows" / "competitor.yml"


def test_the_workflow_runs_the_two_steps_on_the_default_branch_only() -> None:
    loaded = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    job = loaded["jobs"]["competitor"]
    assert job["environment"] == "live"
    assert "default_branch" in job["if"]
    assert loaded["permissions"] == {"contents": "read", "actions": "read", "deployments": "read"}
    # Every step gets the run's own token, which reads our file's versions through GitHub's API
    # (docs/competitor.md, "How early (live)"); no step sets another.
    assert job["env"]["GITHUB_TOKEN"] == "${{ github.token }}"  # noqa: S105 - an expression
    assert all("GITHUB_TOKEN" not in step.get("env", {}) for step in job["steps"])
    runs = [str(step.get("run", "")) for step in job["steps"]]
    made = f"--backfill-from {cli.LAUNCH.isoformat()} --max-issues {cli.MAX_ISSUES} --host github"
    assert any(run == f"uv run snowlight competitor run {made}" for run in runs)
    assert "uv run snowlight competitor score --host github" in runs
    # It reads and publishes its own files only: no predict pass, no dispatch, no rerun.
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "snowlight predict" not in text
    assert "gh workflow" not in text
    assert "gh run" not in text


ROOT = WORKFLOW.parents[2]
STAGE_ONE_WORDS = re.compile(
    r"until the pass path ships|nothing serves (?:c\b|the trial)|stage 2's predict pass will"
    r"|until that ships nothing reads it|the pass path \(next, not built\)"
    r"|stage 1 serves a whatever|stage 2, not built"
    r"|nothing here (?:moves|changes) a (?:chance we publish|published chance)(?! by itself)",
    re.IGNORECASE,
)
"""The stage-1 sentences that said stage 2 was not built (S-N5), or that nothing the job writes
moves a published chance (switch.json and fits.json do): none may come back."""


def test_no_trial_file_still_says_the_pass_path_is_not_built() -> None:
    files = [
        ROOT / "docs" / "competitor.md",
        ROOT / "docs" / "predict.md",
        WORKFLOW,
        ROOT / "pipeline" / "config" / "trial.yaml",
        *sorted((ROOT / "pipeline" / "snowlight" / "competitor").glob("*.py")),
        *sorted((ROOT / "pipeline" / "snowlight" / "predict").glob("trial*.py")),
        ROOT / "web" / "src" / "copy-account.ts",
        *sorted((ROOT / "web" / "src" / "admin").glob("*.ts")),
        *sorted((ROOT / "web" / "src" / "admin").glob("*.svelte")),
    ]
    found = [
        f"{path.relative_to(ROOT)}: {match.group(0)}"
        for path in files
        for match in STAGE_ONE_WORDS.finditer(
            # A sentence may break over lines: read each file as one line.
            " ".join(path.read_text(encoding="utf-8").split())
        )
    ]
    assert len(files) > 10
    assert found == []
