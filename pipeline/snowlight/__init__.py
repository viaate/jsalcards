"""Snowlight data pipeline: builds the static files the website reads."""

# Before any module can load eccodes: its eckitlib bundles SQLite 3.26.0 into the process's
# global symbol scope, and a sqlite3 loaded after it would run on that copy instead of the
# system's (tests/test_sqlite_library.py).
import sqlite3  # noqa: F401 - bind the system's SQLite first
from importlib.metadata import version

__version__ = version("snowlight")

__all__ = ["__version__"]
