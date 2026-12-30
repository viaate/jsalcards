"""The parts closed for good on Dec 24, 2026 (docs/predict.md, "What is built, and what the rest
waits for") stay off, each section says why at its head, and the table names every part that
waits, with what it needs, who decides and when."""

import re
from pathlib import Path
from typing import Final

import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]

from snowlight.predict.config import PredictConfig

REPO: Final = Path(__file__).resolve().parents[3]
DOCS: Final = (REPO / "docs" / "predict.md").read_text(encoding="utf-8")
TABLE: Final = "## What is built, and what the rest waits for"
COLUMNS: Final = ["Part", "Now", "What it needs, and where that stands", "Who or what decides",
                  "Next date"]  # fmt: skip

# What the first two cells of each row say, in the table's order.
ROWS: Final = {
    "The trial, C": "off",
    "The bus hour timing": "off",
    "The class levels' own learning": "on",
    "The check of the levels of Dec 22": "on",
    "Where an extreme cold warning day starts": "on",
    "A very cold morning with no cold warning out": "off",
    "Each district's own part": "shadow",
    "Each district's own history": "on",
    "A state's own level, for the first alert day of a storm": "on",
    "The older learner": "on",
    "Wind alerts": "off",
    "Closings with no alert": "on",
    "Alerts that were called off": "off",
    "The test named LATE": "closed",
    "A higher start on a watch day": "off",
    "No alert, right after a storm, in other states": "off",
    "The day after a closing by its forecast high, in every state": "on",
    "Kentucky's days at Missouri's level by the forecast high": "on",
    "Missouri's number for the day after a closing, in other states, on a day with no alert": "off",
    "The same number as the floor of a day with an alert, in other states": "on",
    "Missouri's own number on the first day back after a weekend or a day off": "on",
    "A storm over the days off, in Missouri": "off",
    "The night-before outlook": "closed",
    "The reasons' terms, the districts next door and the usual posting time": "closed",
    "The usual call time in the chance": "closed",
}

# The heads of the sections about the three closed parts.
CLOSED: Final = (
    "## The usual call time (",
    "## The reasons (piece 3)",
    "## The night-before outlook (S7-F, piece F2",
    "## The night-before outlook on the passes (S7-F, piece F3",
)


def table() -> list[list[str]]:
    """The table's rows, its head first, each as its cells."""
    after = DOCS.split(TABLE, 1)[1].split("\n## ", 1)[0]
    lines = [line for line in after.splitlines() if line.startswith("|")]
    return [[cell.strip() for cell in line.strip("|").split("|")] for line in lines]


def test_one_table_near_the_top_names_every_part_and_who_decides_it() -> None:
    assert DOCS.count(TABLE) == 1
    assert DOCS.index(TABLE) < DOCS.index("## The model as fit")
    head, _rule, *rows = table()
    assert head == COLUMNS
    said = {row[0].split("(")[0].strip(" *"): row for row in rows}
    assert list(said) == list(ROWS)
    for name, row in said.items():
        assert len(row) == len(COLUMNS), name
        assert all(row), name
        assert re.match(rf"{ROWS[name]}\b", row[1]), (name, row[1])


def test_the_rows_on_the_day_after_a_closing_say_what_the_config_serves() -> None:
    model = PredictConfig.load().model
    lent, days_off = model.day_after_lent, model.days_off["mo"].serve
    by_high = model.day_after_high
    assert by_high is not None
    assert ROWS["The day after a closing by its forecast high, in every state"] == by_high.serve
    kentucky = "Kentucky's days at Missouri's level by the forecast high"
    assert ROWS[kentucky] == ("on" if by_high.less("ky") == 0 else "off")
    number = (
        "Missouri's number for the day after a closing, in other states, on a day with no alert"
    )
    assert ROWS[number] == ("on" if lent == "on" else "off")
    floor = "The same number as the floor of a day with an alert, in other states"
    assert ROWS[floor] == ("off" if lent == "off" else "on")
    assert ROWS["A storm over the days off, in Missouri"] == days_off


def test_the_row_on_the_cold_start_says_what_the_config_serves() -> None:
    cold = PredictConfig.load().cold_start
    assert cold is not None
    assert ROWS["Where an extreme cold warning day starts"] == cold.serve


def test_the_row_on_a_very_cold_morning_says_what_the_config_serves() -> None:
    morning = PredictConfig.load().cold_morning
    assert morning is not None
    assert ROWS["A very cold morning with no cold warning out"] == morning.serve


def test_the_rows_on_the_districts_history_say_what_the_config_serves() -> None:
    own = PredictConfig.load().own_part
    assert ROWS["Each district's own history"] == ("on" if own.on else "off")
    level = "A state's own level, for the first alert day of a storm"
    assert ROWS[level] == ("on" if own.state_level else "off")


def test_the_closed_parts_are_off() -> None:
    config = PredictConfig.load()
    assert config.serve.reasons is False
    assert config.serve.announces is False
    assert config.live_score["call_time"]["serve"] == "off"
    workflow = yaml.safe_load((REPO / ".github" / "workflows" / "predict.yml").read_text())
    assert "'off'" in workflow["jobs"]["predict"]["env"]["PREDICT_OUTLOOK"]


@pytest.mark.parametrize("head", CLOSED)
def test_each_closed_part_s_section_opens_with_the_day_and_the_reason(head: str) -> None:
    assert DOCS.count(f"\n{head}") == 1
    section = DOCS.split(f"\n{head}", 1)[1].split("\n", 2)[2]
    assert section.startswith("**Closed for good (Dec 24, 2026).**"), section[:80]
