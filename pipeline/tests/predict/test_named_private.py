"""The named private cases come from a local file the environment names, never the repository.

Every file here is SYNTHETIC: written to ``tmp_path``, with made-up ids, names and days.
"""

import json
from datetime import date
from pathlib import Path

import pytest

from snowlight.predict.named_private import NAMED_PRIVATE_ENV, NamedPrivate, named_private

MADE_UP = {
    "schools": {"Z0000001": "Made-up School One", "Z0000002": "Made-up School Two"},
    "days": ["2021-12-08", "2023-12-08"],
    "listed": "Z0000001",
}
"""SYNTHETIC: two made-up private schools and two named days."""


def _file(tmp_path: Path, data: object) -> Path:
    path = tmp_path / "named-private.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


def test_the_cases_are_read_from_the_file_the_environment_names(tmp_path: Path) -> None:
    found = named_private({NAMED_PRIVATE_ENV: str(_file(tmp_path, MADE_UP))})
    assert found == NamedPrivate(
        names={"Z0000001": "Made-up School One", "Z0000002": "Made-up School Two"},
        days=(date(2021, 12, 8), date(2023, 12, 8)),
        listed="Z0000001",
    )
    without = {key: value for key, value in MADE_UP.items() if key != "listed"}
    unlisted = named_private({NAMED_PRIVATE_ENV: str(_file(tmp_path, without))})
    assert unlisted is not None
    assert unlisted.listed is None


def test_the_process_environment_is_read_unless_one_is_given(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(NAMED_PRIVATE_ENV, str(_file(tmp_path, MADE_UP)))
    found = named_private()
    assert found is not None
    assert found.listed == "Z0000001"
    assert named_private({}) is None
    monkeypatch.delenv(NAMED_PRIVATE_ENV)
    assert named_private() is None


def test_without_the_variable_or_its_file_there_are_none(tmp_path: Path) -> None:
    assert named_private({}) is None
    assert named_private({NAMED_PRIVATE_ENV: ""}) is None
    assert named_private({NAMED_PRIVATE_ENV: str(tmp_path / "missing.json")}) is None


@pytest.mark.parametrize(
    "data",
    [
        ["Z0000001"],
        {"schools": ["Z0000001"], "days": []},
        {"schools": {"Z0000001": 1}, "days": []},
        {"schools": {"Z0000001": "Made-up School One"}, "days": "2021-12-08"},
        {"schools": {"Z0000001": "Made-up School One"}, "days": ["8 December 2021"]},
        {"schools": {"Z0000001": "Made-up School One"}, "days": [], "listed": "Z0000009"},
    ],
)
def test_a_file_of_another_shape_is_refused(tmp_path: Path, data: object) -> None:
    with pytest.raises(ValueError, match=r"."):
        named_private({NAMED_PRIVATE_ENV: str(_file(tmp_path, data))})
