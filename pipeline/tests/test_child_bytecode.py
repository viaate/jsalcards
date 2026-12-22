"""A test run that writes no bytecode (``python -B``) starts no child interpreter that does.

``-B`` is this process's alone; pipeline/conftest.py hands it on through the environment. Each check
starts a fresh process, since this one has already read its conftest.
"""

import os
import subprocess
import sys
from pathlib import Path

import pytest

CONFTEST = Path(__file__).parents[1] / "conftest.py"
CHILD = "import sys; print(sys.dont_write_bytecode)"
RUN = f"""
import runpy, subprocess, sys
runpy.run_path(sys.argv[1])
subprocess.run([sys.executable, "-c", {CHILD!r}], check=True)
"""


@pytest.mark.parametrize(("flags", "none_written"), [(["-B"], "True"), ([], "False")])
def test_a_child_writes_bytecode_only_where_the_run_does(
    flags: list[str], none_written: str
) -> None:
    env = {name: v for name, v in os.environ.items() if name != "PYTHONDONTWRITEBYTECODE"}
    done = subprocess.run(  # noqa: S603 - this interpreter, fixed code
        [sys.executable, *flags, "-c", RUN, str(CONFTEST)],
        capture_output=True,
        text=True,
        check=True,
        timeout=120,
        env=env,
    )
    assert done.stdout.strip() == none_written
