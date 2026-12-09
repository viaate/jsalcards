"""The competitor workflow: it makes the missing pairs (with their C files), scores them (with the
trial's switch state, which only stage 2's predict pass will read), and touches nothing else."""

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
    runs = [str(step.get("run", "")) for step in job["steps"]]
    made = f"--backfill-from {cli.LAUNCH.isoformat()} --max-issues {cli.MAX_ISSUES} --host github"
    assert any(run == f"uv run snowlight competitor run {made}" for run in runs)
    assert "uv run snowlight competitor score --host github" in runs
    # It reads and publishes its own files only: no predict pass, no dispatch, no rerun.
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "snowlight predict" not in text
    assert "gh workflow" not in text
    assert "gh run" not in text
