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


@pytest.mark.parametrize("status", ["Remote learning today", "eLearning day", "Virtual"])
@pytest.mark.parametrize("joint", [", ", ". ", "; "])
@pytest.mark.parametrize("audience", ["for all schools", "for all students", "district wide"])
def test_a_remote_day_beside_the_cancelled_activities_stands(
    status: str, joint: str, audience: str
) -> None:
    text = f"{status}{joint}After school activities cancelled {audience}"
    assert said(text) == ({5: "remote"}, set())


def test_a_remote_option_beside_the_cancelled_activities_is_in_doubt() -> None:
    text = "Virtual option available, after school activities cancelled for all students"
    assert "hedged" in said(text)[1]


def test_activities_cancelled_for_all_schools_on_another_day_close_nothing() -> None:
    text = "Closed Tuesday. Activities Wednesday cancelled for all schools"
    assert said(text)[0] == {5: "closed"}


# A day off that is already over ----------------------------------------------------------


@pytest.mark.parametrize(
    "off", ["snow day", "a snow day", "yesterday's snow day", "Monday's snow day", "virtual day"]
)
@pytest.mark.parametrize(
    "back",
    [
        "Reopening after {}", "School reopens after {}", "Schools back in session after {}",
        "Classes resume after {}", "Students return following {}", "Regular day after {}",
        "First day back after {}", "Reopening Tuesday after {}", "Open after {}",
        "Return to in-person after {}", "Open following {}", "Back on time from {}",
    ],
)  # fmt: skip
def test_the_day_after_a_snow_day_is_no_day_off(back: str, off: str) -> None:
    assert said(back.format(off))[0] == {}


@pytest.mark.parametrize(
    ("text", "kind"),
    [
        ("Snow day", "closed"),
        ("Today is a snow day", "closed"),
        ("After review, snow day", "closed"),
        ("School called a snow day after review", "closed"),
        ("We are following a snow day schedule", "closed"),
        ("Closed again after snow day", "closed"),
        ("After snow day, school closed again Tuesday", "closed"),
        ("After careful consideration, virtual day today", "remote"),
        ("Virtual day", "remote"),
        # The day's own status stands beside the day off that is over.
        ("2 hour delay after snow day", "delayed"),
        ("2 hour delay Tuesday after snow day", "delayed"),
    ],
)
def test_a_day_off_that_is_not_over_is_read_as_before(text: str, kind: str) -> None:
    assert said(text)[0] == {5: kind}


@pytest.mark.parametrize(
    "text",
    [
        "Tuesday - 2 hour delay / Wednesday - reopening after snow day",
        "Wednesday - reopening after snow day and Tuesday - 2 hour delay",
    ],
)
def test_the_day_school_reopens_in_a_table_is_not_closed(text: str) -> None:
    assert 6 not in said(text)[0]
