"""Closings of something besides the school, and a day off that is already over.

Every text here is a phrasing pattern written for these tests, not a claim about a real
school. Each is posted at 5:30 a.m. on Tuesday 5 January 2027 in Chicago.
"""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from snowlight.classify import parse_status

TZ = "America/Chicago"
TUESDAY = datetime(2027, 1, 5, 5, 30, tzinfo=ZoneInfo(TZ))
SURE = 0.8  # (a reading below it is a doubt)


def said(text: str) -> tuple[dict[int, str], set[str]]:
    """The kind each day of January 2027 is given when the reading is no doubt, and the notes."""
    parsed = parse_status(text, posted_at=TUESDAY, tz=TZ)
    notes = {str(note) for note in parsed.notes}
    if parsed.confidence < SURE:
        return {}, notes
    return {day.day: str(entry.kind) for entry in parsed.schedule for day in entry.dates}, notes


# What is cancelled stands before the word, and whom that is for stands after it ----------

AUDIENCES = [
    "for all schools", "for all students", "district wide", "for students and staff",
    "for all schools today",
]  # fmt: skip


@pytest.mark.parametrize("audience", AUDIENCES)
@pytest.mark.parametrize("verb", ["cancelled", "are cancelled", "canceled"])
@pytest.mark.parametrize(
    "called_off",
    [
        "After school activities", "All activities", "Bus service", "Night classes", "Practice",
        "Field trips", "Evening activities", "Due to snow, after school activities", "Athletics",
    ],
)  # fmt: skip
def test_something_besides_school_cancelled_for_all_schools_closes_none(
    called_off: str, verb: str, audience: str
) -> None:
    assert said(f"{called_off} {verb} {audience}")[0] == {}


@pytest.mark.parametrize("audience", AUDIENCES)
@pytest.mark.parametrize("verb", ["cancelled", "are cancelled", "canceled"])
@pytest.mark.parametrize(
    "called_off",
    [
        "Classes", "School", "All classes", "School and all activities",
        "Classes and bus service", "Activities and classes", "Due to icy roads, classes",
    ],
)  # fmt: skip
def test_school_cancelled_for_all_schools_is_closed(
    called_off: str, verb: str, audience: str
) -> None:
    assert said(f"{called_off} {verb} {audience}")[0] == {5: "closed"}


@pytest.mark.parametrize(
    "text",
    [
        "Cancelled for all students",
        "School closed, activities cancelled for all students",
        "School is closed and activities are cancelled for all students",
        "Closed. Bus service cancelled for all schools",
    ],
)
def test_a_closure_beside_the_cancelled_activities_stands(text: str) -> None:
    assert said(text) == ({5: "closed"}, set())


def test_activities_cancelled_for_all_schools_on_another_day_close_nothing() -> None:
    text = "Closed Tuesday. Activities Wednesday cancelled for all schools"
    assert said(text)[0] == {5: "closed"}
