"""Every pipeline process runs on the system's SQLite, never the copy eccodes brings.

eckitlib (an eccodes dependency) bundles SQLite 3.26.0 and loads it into the process's global
symbol scope; a ``sqlite3`` loaded after it runs on that copy. Each check starts a fresh process,
since this one has already chosen its library.
"""

import sqlite3
import subprocess
import sys


def _version_in_a_fresh_process(code: str) -> str:
    done = subprocess.run(  # noqa: S603 - this interpreter, fixed code
        [sys.executable, "-c", code],
        capture_output=True,
        text=True,
        check=True,
        timeout=120,
    )
    return done.stdout.strip()


SYSTEM = _version_in_a_fresh_process("import sqlite3; print(sqlite3.sqlite_version)")


def test_snowlight_first_then_eccodes_keeps_the_systems_sqlite() -> None:
    got = _version_in_a_fresh_process(
        "import snowlight, eccodes, sqlite3; "
        "db = sqlite3.connect(':memory:'); "
        "db.execute('create table t (a, b)'); "
        "db.execute('alter table t drop column b'); "
        "print(db.execute('select sqlite_version()').fetchone()[0])"
    )
    assert got == SYSTEM


def test_the_test_process_runs_on_the_systems_sqlite() -> None:
    db = sqlite3.connect(":memory:")
    try:
        assert db.execute("select sqlite_version()").fetchone()[0] == SYSTEM
    finally:
        db.close()
