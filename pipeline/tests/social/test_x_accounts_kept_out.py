"""The districts' X accounts (config/x-accounts.json) are for posts sent by hand from the post page
alone. X's developer rules say "No unsolicited @mentions", so nothing that posts by itself may read
them (docs/social.md, "Accounts of districts")."""

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SOCIAL = ROOT / "pipeline" / "snowlight" / "social"
NAMES = re.compile(r"x[-_ ]?accounts", re.IGNORECASE)


def test_no_file_of_the_automatic_posts_names_the_accounts() -> None:
    files = [
        each for each in SOCIAL.rglob("*") if each.is_file() and "__pycache__" not in each.parts
    ]
    assert len(files) > 15
    assert [each.name for each in files if NAMES.search(each.read_text("utf-8", "replace"))] == []
    workflows = [*(ROOT / ".github" / "workflows").glob("*.yml")]
    assert workflows
    assert [each.name for each in workflows if NAMES.search(each.read_text("utf-8"))] == []


def test_nothing_the_automatic_posts_load_is_the_accounts_reader() -> None:
    """By import, whatever way round: every module of snowlight.social, then what is loaded."""
    modules = sorted(f"snowlight.social.{each.stem}" for each in SOCIAL.glob("*.py"))
    code = (
        "import importlib, sys\n"
        f"for name in {modules!r}: importlib.import_module(name)\n"
        "sys.exit(any('accounts' in name for name in sys.modules if name.startswith('snowlight')))"
    )
    assert subprocess.run([sys.executable, "-c", code], check=False).returncode == 0  # noqa: S603
