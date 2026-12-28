#!/usr/bin/env python3
"""Collects official winter road reports and keeps their history. See README.md."""

from __future__ import annotations

import sys

if sys.version_info < (3, 9):  # noqa: UP036 - the one check an older Python can still read
    sys.exit("This needs Python 3.9 or newer.")

from road_reports.cli import main

if __name__ == "__main__":
    sys.exit(main())
