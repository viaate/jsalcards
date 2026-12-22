"""Load the system's SQLite before any test module can load eccodes' own copy.

The eccodes wheels bring eckitlib, which bundles SQLite 3.26.0 and is loaded into the process's
global symbol scope. A process that loads it before Python's ``sqlite3`` binds every later SQLite
call to 3.26.0, which lacks ``ALTER TABLE ... DROP COLUMN`` (3.35) and the rest that came after.
Test modules import eccodes before snowlight (third-party imports sort first), so the package's
own guard in ``snowlight/__init__.py`` cannot help them. This file sits above tests/ so pytest loads
it before any test module, and outside the folders mypy checks, which would take it for a second
module named conftest beside tests/places/conftest.py.

It also has the interpreters the tests start keep a run's own choice to write no bytecode: ``python
-B`` is not handed on to a child, so a run with it still filled the source tree with __pycache__
folders, and the drill's import check, which lists the files a child opens, failed on the run that
wrote them and passed on the next.
"""

import os
import sqlite3  # noqa: F401 - bind the system's SQLite first
import sys

if sys.dont_write_bytecode:
    os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
