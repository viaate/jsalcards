"""Tests for the command-line entry point."""

import ast
import json
import runpy
import subprocess
import sys
import tomllib
from pathlib import Path

import pytest

import snowlight
from snowlight import cli
from snowlight.cli import main
from snowlight.competitor import cli as competitor_cli

PIPELINE = Path(__file__).resolve().parents[1]

# Run in a fresh interpreter in which the competitor package does not import at all.
NO_COMPETITOR = """
import contextlib, io, json, sys
from importlib.abc import MetaPathFinder


class Broken(MetaPathFinder):
    def find_spec(self, name, path=None, target=None):
        if name == "snowlight.competitor" or name.startswith("snowlight.competitor."):
            raise ImportError(name + " does not import")
        return None


sys.meta_path.insert(0, Broken())
from snowlight import cli

shown = io.StringIO()
with contextlib.redirect_stdout(shown):
    assert cli.main([]) == 0
    try:
        cli.main(["predict", "--help"])
    except SystemExit as done:
        assert done.code == 0
handler = cli.build_parser().parse_args(["predict", "check"]).handler
# Stage 2's trial code in the pass: the blend window, the ZIP places, the model, the reader and
# the serving step import nothing of the competitor package either.
import snowlight.predict.blendwin, snowlight.predict.zips, snowlight.predict.trial
import snowlight.predict.trial_read, snowlight.predict.trial_serve
from datetime import datetime, timedelta, timezone
assert snowlight.predict.trial_serve.issue_of(
    datetime(2026, 12, 11, 2, 37, tzinfo=timezone.utc), timedelta(minutes=30)
)[1] == "evening"
loaded = sorted(m for m in sys.modules if m.split(".")[:2] == ["snowlight", "competitor"])
try:
    cli.main(["competitor", "score"])
    competitor = "ran"
except ImportError as error:
    competitor = str(error)
print(json.dumps({
    "help": shown.getvalue(),
    "handler": handler.__module__,
    "loaded": loaded,
    "competitor": competitor,
}))
"""


def test_version_flag_prints_package_version(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as excinfo:
        main(["--version"])
    assert excinfo.value.code == 0
    assert capsys.readouterr().out.strip() == f"snowlight {snowlight.__version__}"


def test_version_matches_pyproject() -> None:
    pyproject = tomllib.loads((Path(__file__).parent.parent / "pyproject.toml").read_text())
    assert snowlight.__version__ == pyproject["project"]["version"]


def test_no_arguments_prints_help(capsys: pytest.CaptureFixture[str]) -> None:
    assert main([]) == 0
    assert capsys.readouterr().out.startswith("usage: snowlight")


def test_unknown_argument_is_a_usage_error(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as excinfo:
        main(["--nope"])
    assert excinfo.value.code == 2
    assert "unrecognized arguments: --nope" in capsys.readouterr().err


def test_python_dash_m_runs_the_cli(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(sys, "argv", ["snowlight"])
    with pytest.raises(SystemExit) as excinfo:
        runpy.run_module("snowlight", run_name="__main__")
    assert excinfo.value.code == 0
    assert capsys.readouterr().out.startswith("usage: snowlight")


def test_no_other_command_imports_the_competitor_package() -> None:
    # With the competitor package unable to import, the help (which still lists the command),
    # predict's help and a predict command's parse all work and load nothing of it; only a
    # competitor command imports it, so a failure or a slow import there reaches no other.
    found = subprocess.run(  # noqa: S603 - this interpreter, a fixed script
        [sys.executable, "-c", NO_COMPETITOR],
        cwd=PIPELINE,
        capture_output=True,
        text=True,
        check=True,
    )
    result = json.loads(found.stdout)
    assert result["loaded"] == []
    assert result["handler"] == "snowlight.predict.cli"
    assert f"    {cli.COMPETITOR}\n" in result["help"]
    assert cli.COMPETITOR_HELP in result["help"]
    assert "usage: snowlight predict" in result["help"]
    assert result["competitor"] == "snowlight.competitor does not import"


def test_no_predict_module_imports_the_competitor_package() -> None:
    # Stage 2 (docs/predict.md, "The trial on the passes"): the pass's C read runs the code the
    # competitor job runs because that code moved into snowlight.predict, never by an import of
    # the competitor package from the pass.
    found: list[str] = []
    for path in sorted((PIPELINE / "snowlight" / "predict").glob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            names = (
                [alias.name for alias in node.names]
                if isinstance(node, ast.Import)
                else [node.module or ""]
                if isinstance(node, ast.ImportFrom)
                else []
            )
            found += [f"{path.name}: {n}" for n in names if n.startswith("snowlight.competitor")]
    assert found == []


def test_a_competitor_command_loads_the_competitor_s_own_parser(
    capsys: pytest.CaptureFixture[str],
) -> None:
    args = cli.build_parser(competitor=True).parse_args(["competitor", "score"])
    assert args.handler is competitor_cli.run_score
    assert args.backtest == competitor_cli.BACKTEST_PATH
    with pytest.raises(SystemExit) as excinfo:
        main(["competitor"])
    assert excinfo.value.code == 2
    assert "usage: snowlight competitor" in capsys.readouterr().err
