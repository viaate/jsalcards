"""A date in figures written with hyphens: "Closed until 1-5-27".

Every text here is a phrasing pattern written for these tests, not a claim about
a real school. Unless a row says otherwise it is posted at 5:30 a.m. on a Tuesday
in Chicago, and its date is the Wednesday after it.

The first number of such a date is its month, never a clock time: "Closed until
1-5-27" closes the days before January 5, exactly as "Closed until 1/5/27" does,
and is no delay until 1 o'clock. The date reads the same with spaces around its
hyphens ("1 - 5 - 27"), with dashes, padded ("01-05-27"), with a full stop or a
word after it, and, after "until" alone, with spaces in place of the hyphens
("until 1 5 27").

A month and day with no year ("until 1-5") may also be grades or hours, so it is
an unreadable date and lights nothing; "until 1 - 5" now is too, where the pair
ends the phrase and its month is January or its day is past 12. A clock time
("until 10", "until 10:30"), a range of hours ("until 10 - 2", "until 1 - 5 pm")
and a delay after a time ("until 10 - 2 hour delay") read as they always did.
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest

from snowlight.classify import ParsedStatus, parse_status
from snowlight.classify.parse import _read_stretches
from snowlight.classify.text import normalize

TZ = "America/Chicago"
ZONE = ZoneInfo(TZ)

WEDNESDAYS = [
    date(2027, 1, 6),
    date(2027, 2, 3),
    date(2027, 3, 3),
    date(2027, 4, 7),
    date(2027, 5, 5),
    date(2027, 6, 2),
    date(2026, 7, 8),
    date(2026, 8, 19),
    date(2026, 9, 16),
    date(2026, 10, 14),
    date(2026, 11, 18),
    date(2026, 12, 9),
]
"""One Wednesday of each month (a school week of its own: no weekend between)."""

DASHED = [
    "{m}-{d}-{y}",
    "{m:02d}-{d:02d}-{y}",
    "{m}-{d}-20{y}",
    "{m:02d}-{d:02d}-20{y}",
    "{m} - {d} - {y}",
    "{m} - {d} - 20{y}",
    "{m}- {d}- {y}",
    "{m} -{d} -{y}",
    "{m}\N{EN DASH}{d}\N{EN DASH}{y}",
    "{m} \N{EN DASH} {d} \N{EN DASH} {y}",
]
SPACED = "{m} {d} {y}"

UNTIL = [
    "Closed until {}",
    "Closed till {}",
    "Closed 'til {}",
    "School closed until {}",
    "Closed until Wed {}",
    "Closed until Wednesday, {}",
    "Closed until {}.",
    "Closed until {} due to weather",
    "Closed until {}, due to snow",
    "Closed until {}-snow",
    "Closed until {} - snow",
    "Closed until {} at 8 am",
    "Closed (until {})",
]


def _parse(text: str, posted_at: datetime) -> ParsedStatus:
    return parse_status(text, posted_at=posted_at, tz=TZ)


def _said(parsed: ParsedStatus) -> object:
    """Everything a listing's words were read as."""
    return parsed.kind, parsed.confidence, parsed.schedule, parsed.notes, parsed.says_open


def _form(form: str, day: date) -> str:
    return form.format(m=day.month, d=day.day, y=day.year % 100)


def _tuesday(day: date) -> datetime:
    return datetime.combine(day - timedelta(days=1), time(5, 30), tzinfo=ZONE)


@pytest.mark.parametrize("template", UNTIL)
@pytest.mark.parametrize("day", WEDNESDAYS, ids=str)
def test_closed_until_a_dashed_date_closes_the_days_before_it(day: date, template: str) -> None:
    posted_at = _tuesday(day)
    for form in [*DASHED, SPACED]:
        text = template.format(_form(form, day))
        parsed = _parse(text, posted_at)
        assert parsed.kind == "closed", text
        (entry,) = parsed.schedule
        assert entry.dates == (posted_at.date(),), text
        assert entry.opens_at is None, text
        slashed = template.format(_form("{m}/{d}/{y}", day))
        assert _said(parsed) == _said(_parse(slashed, posted_at)), text


@pytest.mark.parametrize("day", WEDNESDAYS, ids=str)
def test_a_remote_day_beside_a_dashed_end_day_is_that_day_with_no_opening_time(day: date) -> None:
    for form in [*DASHED, SPACED]:
        text = f"Closed until {_form(form, day)}. Remote learning"
        (entry,) = _parse(text, _tuesday(day)).schedule
        assert (entry.kind, entry.dates, entry.opens_at) == (
            "remote",
            (day - timedelta(days=1),),
            None,
        ), text


@pytest.mark.parametrize("day", WEDNESDAYS, ids=str)
def test_the_month_of_a_dashed_date_is_no_clock_time_of_any_other_rule(day: date) -> None:
    for form in DASHED:
        written = _form(form, day)
        for text in (f"Closed {written}", f"Closed {written}.", f"Closed from {written}"):
            (entry,) = _parse(text, _tuesday(day)).schedule
            assert (entry.kind, entry.dates) == ("closed", (day,)), text
        (entry,) = _parse(f"Early dismissal {written}", _tuesday(day)).schedule
        assert (entry.kind, entry.dates) == ("early_dismissal", (day,)), written
        assert entry.dismissal_time is None, written
        for text in (
            f"Opening at {written}",
            f"Classes begin at {written}",
            f"Dismissing at {written}",
            f"Not opening until {written}",
        ):
            assert not _parse(text, _tuesday(day)).schedule, text


SUNDAY = datetime(2027, 1, 3, 18, 30, tzinfo=ZONE)


@pytest.mark.parametrize(
    "text",
    [
        "Closed until 1-4-27",
        "Closed until 01-04-2027.",
        "Closed until 1 - 4 - 27",
        "Closed until 1 4 27",
        "Closed until Monday 1 4 27",
        "Closed until Mon. 1-4-27",
    ],
)
def test_closed_until_monday_says_nothing_of_that_monday(text: str) -> None:
    days = {day for entry in _parse(text, SUNDAY).schedule for day in entry.dates}
    assert all(day < date(2027, 1, 4) for day in days)


@pytest.mark.parametrize(
    "text",
    [
        "Closed until 1 - 4",
        "Closed until 1 - 4.",
        "Closed until 1- 4",
        "Closed until 01 - 04",
        "Closed until Monday 1 - 4",
        "Closed until 1 - 4 due to snow",
        "Closed until 1 - 4 - snow",
        "Closed until 1 - 20",
        "Closed until 12 - 31",
        "Closed until 1-4",
        "Closed until 1-4-27/1-5-27",
        "Closed until 1-4-27-1-5-27",
        "Closed until 1-32-27",
        "Closed until 13-5-27",
        "Closed until 11-31-27",
    ],
)
def test_figures_that_state_no_day_for_sure_light_nothing(text: str) -> None:
    parsed = _parse(text, SUNDAY)
    assert parsed.kind == "other"
    assert not parsed.schedule
    assert set(parsed.notes) & {"unreadable_date", "invalid_date"}


@dataclass(frozen=True)
class Row:
    text: str
    kind: str
    opens_at: time | None = None
    dismissal: time | None = None
    confidence: float = 0.9


MONDAY = date(2027, 1, 4)
CLOCKS = [
    Row("Closed until 1", "delayed", time(13)),
    Row("Closed until 10", "delayed", time(10)),
    Row("Closed until 11", "delayed", time(11)),
    Row("Closed until 12", "delayed", time(12)),
    Row("Closed until 10:30", "delayed", time(10, 30)),
    Row("Closed until 10.30", "delayed", time(10, 30)),
    Row("Closed until 10am", "delayed", time(10)),
    Row("Closed until 1 pm", "delayed", time(13)),
    Row("Closed until 11:15 a.m.", "delayed", time(11, 15)),
    Row("Closed until noon", "delayed", time(12)),
    Row("Closed until 12 noon", "delayed", time(12)),
    Row("Closed till 10 due to ice", "delayed", time(10)),
    Row("Closed until 10 - 2 hour delay", "delayed", time(10)),
    Row("Closed until 10-2 hour delay", "delayed", time(10)),
    Row("Closed until 1 - 2 hour delay", "delayed", time(13)),
    Row("Closed until 10 - 30 minute delay", "delayed", time(10)),
    Row("Closed until 10 - 2", "delayed", time(10)),
    Row("Closed until 1 - 5 pm", "delayed", time(13)),
    Row("Closed until 10 - 11 am", "delayed"),
    Row("Closed until 10 - snow", "delayed", time(10)),
    Row("Closed until 10 on 1-4-27", "delayed", time(10), confidence=0.95),
    Row("Closed until 10 am 1-4-27", "delayed", time(10), confidence=0.95),
    Row("Not opening until 10", "delayed", time(10)),
    Row("Opening at 10", "delayed", time(10)),
    Row("Early dismissal at 1", "early_dismissal", dismissal=time(13)),
    Row("Early dismissal at 11-30", "early_dismissal", dismissal=time(11)),
    Row("Early dismissal at 11:30", "early_dismissal", dismissal=time(11, 30)),
    Row("Dismissing at 12:30", "early_dismissal", dismissal=time(12, 30), confidence=0.8),
]


@pytest.mark.parametrize("row", CLOCKS, ids=lambda row: row.text)
def test_a_clock_time_beside_figures_reads_as_before(row: Row) -> None:
    parsed = _parse(row.text, SUNDAY)
    (entry,) = parsed.schedule
    assert (parsed.kind, parsed.confidence) == (row.kind, row.confidence)
    assert entry.dates == (MONDAY,)
    assert (entry.opens_at, entry.dismissal_time) == (row.opens_at, row.dismissal)


@pytest.mark.parametrize("text", ["Closed until 10-2", "Closed until 1-5", "Early dismissal 11-30"])
def test_two_figures_with_a_tight_hyphen_are_still_an_unreadable_date(text: str) -> None:
    parsed = _parse(text, SUNDAY)
    assert (parsed.kind, parsed.notes) == ("other", ("unreadable_date",))


@pytest.mark.parametrize(
    ("text", "written"),
    [
        ("Closed 1 - 5 - 27", "closed 1-5-27"),
        ("Closed until 1 5 27", "closed until 1-5-27"),
        ("Closed until 1 - 5", "closed until 1-5"),
        ("Closed until Tuesday, 1 - 5", "closed until tuesday, 1-5"),
        ("Closed 1 5 27", "closed 1 5 27"),
        ("Closed 1 - 5", "closed 1 - 5"),
        ("Closed until 10 - 2 hour delay", "closed until 10 - 2 hour delay"),
        ("Closed until 1 - 2-hour delay", "closed until 1 - 2-hour delay"),
        ("Closed until 10 - 2 - 30 minute delay", "closed until 10 - 2 - 30 minute delay"),
        ("Grades 9 - 12 - 20 minute delay", "grades 9 - 12 - 20 minute delay"),
        ("Call 555 - 1 - 5 - 27", "call 555 - 1 - 5 - 27"),
    ],
)
def test_only_a_date_that_is_spaced_out_is_joined(text: str, written: str) -> None:
    assert normalize(text) == written


@pytest.mark.parametrize(
    "text", ["Closed 1 - 5 - 27", "Closed until 1 5 27", "Closed until 1 - 5", "Closed until 10"]
)
def test_the_quick_reading_by_stretches_never_reads_a_spaced_date_apart(text: str) -> None:
    read = _read_stretches(text)
    assert read is None or read[0] == normalize(text)
    assert (read is None) == (text != "Closed until 10")
