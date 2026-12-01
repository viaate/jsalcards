"""The named private cases (spec piece 2), read from a local file kept out of the repository.

Which private schools the owner checks by hand, and on which days, are the owner's own: the
repository holds neither their ids nor their names. A JSON file outside it holds them, and
the environment variable :data:`NAMED_PRIVATE_ENV` names its path::

    {
      "schools": {"<NCES id>": "<name the report shows>", ...},
      "days": ["YYYY-MM-DD", ...],
      "listed": "<NCES id>"
    }

``schools`` and ``days`` give the private backtest report its named cases and its table of
every named school on every named day (``predict backtest``); ``listed``, optional, is the
school of the listed-coverage named case (``tests/listed``). Without the variable, or with
no file at its path, there are no named private cases.
"""

import json
import os
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Final

NAMED_PRIVATE_ENV: Final = "SNOWLIGHT_NAMED_PRIVATE"
"""The environment variable naming the local file of the named private cases."""


@dataclass(frozen=True, slots=True)
class NamedPrivate:
    """The named private cases: each school's shown name by NCES id, and the named days."""

    names: Mapping[str, str]
    days: tuple[date, ...]
    listed: str | None = None
    """The school of the listed-coverage named case, when the file names one."""


def named_private(environ: Mapping[str, str] | None = None) -> NamedPrivate | None:
    """The named private cases from the file :data:`NAMED_PRIVATE_ENV` names, or ``None`` when
    the variable is unset or empty or no file is at its path.

    Raises:
        ValueError: the file is not shaped as the module says.
    """
    found = (os.environ if environ is None else environ).get(NAMED_PRIVATE_ENV, "")
    if not found:
        return None
    path = Path(found)
    if not path.is_file():
        return None
    data: object = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"{path}: not a JSON object")
    schools = data.get("schools")
    days = data.get("days")
    listed = data.get("listed")
    if not isinstance(schools, dict) or not all(
        isinstance(key, str) and isinstance(value, str) for key, value in schools.items()
    ):
        raise ValueError(f"{path}: schools must map NCES ids to names")
    if not isinstance(days, list) or not all(isinstance(day, str) for day in days):
        raise ValueError(f"{path}: days must be a list of YYYY-MM-DD dates")
    if listed is not None and listed not in schools:
        raise ValueError(f"{path}: listed must be one of the schools")
    return NamedPrivate(
        names=dict(schools), days=tuple(date.fromisoformat(day) for day in days), listed=listed
    )
