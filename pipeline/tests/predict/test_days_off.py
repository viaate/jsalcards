"""The winter alerts over the days off (:mod:`snowlight.predict.days_off`): what the pass keeps of
them and for how long, that a lost or old state is never read as "no alert", and the one calendar
that tells the day before. SYNTHETIC world: districts 1 to 3 are in Missouri (LEAIDs 29...),
district 0 in Kansas, district 4 in Utah."""

from collections.abc import Sequence
from datetime import date, datetime, timedelta

import numpy as np
import pytest

from predict import world
from predict.test_publish import MemoryHost, feed, make_pass
from predict.test_serve import model
from snowlight.predict import cli, day_after, days_off, learn
from snowlight.predict.publish import State
from snowlight.predict.serve import closed_before, forecast_file
from snowlight.predict.situations import WeatherClass, Window
from snowlight.schemas.predictions import Forecast, NoThreat
from snowlight.sources.nws.alerts import parse_active

WEATHER = world.CONFIG.weather
WINDOW = Window(WEATHER.window_from, WEATHER.window_until, WEATHER.snapshot_hour)
SLACK = timedelta(minutes=world.CONFIG.learn.snapshot_slack_minutes)
ZONES = tuple(world.ZONES[d] for d in world.DISTRICTS)
CONTENT = "one"
FRIDAY = date(2027, 1, 8)
SATURDAY, SUNDAY, MONDAY = (FRIDAY + timedelta(days=n) for n in (1, 2, 3))
KING = date(2027, 1, 18)
"""Martin Luther King Jr. Day: a day off, though the site gives it a chance."""


def classes(*days: WeatherClass) -> np.ndarray:
    """Every district's class on each of the pass's days."""
    return np.array([[int(day) for day in days]] * len(ZONES), dtype=np.int64)


def take(
    kept: dict[str, object],
    at: str,
    days: Sequence[date],
    *found: WeatherClass,
    content: str = CONTENT,
) -> dict[str, object]:
    return days_off.record_days_off(
        kept,
        content=content,
        zones=ZONES,
        classes=classes(*found),
        days=days,
        now=world.utc(at),
        window=WINDOW,
    )


def strongest(
    kept: dict[str, object], day: date, content: str = CONTENT
) -> list[WeatherClass | None]:
    return days_off.strongest_before(
        kept, day, content=content, zones=ZONES, window=WINDOW, slack=SLACK
    )


def weekend() -> dict[str, object]:
    """A weekend taken in time: an advisory on Saturday, a winter storm warning on Sunday."""
    kept = take({}, "2027-01-09T02:50:00", (FRIDAY, SATURDAY), WeatherClass.ICE, WeatherClass.ICE)
    kept = take(
        kept, "2027-01-09T03:50:00", (FRIDAY, SATURDAY), WeatherClass.ICE, WeatherClass.ADVISORY
    )
    for at in ("2027-01-10T02:50:00", "2027-01-10T03:50:00"):
        kept = take(kept, at, (SATURDAY, SUNDAY), WeatherClass.NONE, WeatherClass.SNOW_WARNING)
    return kept


def test_a_day_off_is_a_weekend_or_a_day_the_record_has_off() -> None:
    assert [days_off.is_day_off(FRIDAY + timedelta(days=n)) for n in range(4)] == [
        False, True, True, False,
    ]  # fmt: skip
    assert days_off.is_day_off(KING)
    assert days_off.is_day_off(date(2026, 12, 21))  # the record's break starts on Dec 20
    assert days_off.is_day_off(date(2026, 11, 25))
    assert not days_off.is_day_off(date(2027, 7, 10))  # a Saturday in July: out of season


def test_the_days_off_before_a_school_day_are_at_most_a_weekend_and_one_day() -> None:
    assert day_after.days_off_before(MONDAY) == (SATURDAY, SUNDAY)
    assert day_after.days_off_before(date(2027, 1, 12)) == ()  # a Tuesday right after a school day
    assert day_after.days_off_before(date(2027, 1, 19)) == (
        date(2027, 1, 16),
        date(2027, 1, 17),
        KING,
    )
    assert day_after.days_off_before(KING) == ()  # a day off itself
    assert (
        day_after.days_off_before(date(2027, 1, 4)) == ()
    )  # the first day back from the winter break
    assert day_after.days_off_before(date(2026, 11, 30)) == ()  # and from Thanksgiving week


def test_the_days_off_are_taken_as_a_school_day_s_class_is_and_apart_from_the_snapshots() -> None:
    kept = weekend()
    assert sorted(kept) == ["2027-01-09", "2027-01-10"]  # never the Friday
    # Four districts are on Central time, whose 9 PM of Friday is 03:00Z: their class is the one
    # taken at 02:50Z; Utah's 9 PM is 04:00Z, so its is the one taken at 03:50Z.
    assert days_off.classes_on(
        kept, SATURDAY, content=CONTENT, zones=ZONES, window=WINDOW, slack=SLACK
    ) == [WeatherClass.ICE] * 4 + [WeatherClass.ADVISORY]
    # The strongest of the two days, district by district.
    assert strongest(kept, MONDAY) == [WeatherClass.ICE] * 4 + [WeatherClass.SNOW_WARNING]
    assert days_off.line(kept, content=CONTENT, zones=ZONES, window=WINDOW, slack=SLACK) == (
        "predict: days off: 2027-01-09: 5 under a winter alert of 5 known; 2027-01-10: 5 under a"
        " winter alert of 5 known (of 5 districts)"
    )
    assert days_off.line({}, content=CONTENT, zones=ZONES, window=WINDOW, slack=SLACK) is None


def test_what_is_not_known_never_reads_as_no_alert() -> None:
    nothing: list[WeatherClass | None] = [None] * len(ZONES)
    kept = weekend()
    assert strongest({}, MONDAY) == nothing  # a lost state
    assert strongest(kept, MONDAY, content="another") == nothing  # another directory
    without = {key: value for key, value in kept.items() if key != "2027-01-10"}
    assert strongest(without, MONDAY) == nothing  # one of the two days lost
    # Last taken hours before its 9 PM (the passes stopped): not known.
    early = take(kept, "2027-01-08T20:00:00", (FRIDAY, SATURDAY), WeatherClass.NONE,
                 WeatherClass.NONE, content="new")  # fmt: skip
    early = take(early, "2027-01-10T02:50:00", (SATURDAY, SUNDAY), WeatherClass.NONE,
                 WeatherClass.NONE, content="new")  # fmt: skip
    assert strongest(early, MONDAY, content="new") == nothing
    # A state found again after a day's 9 PM takes nothing for it.
    late = take({}, "2027-01-10T18:00:00", (SUNDAY, MONDAY), WeatherClass.NONE, WeatherClass.NONE)
    assert strongest(late, MONDAY) == nothing
    # An entry that does not read.
    for damaged in ("words", {"content": CONTENT, "classes": "xxxxx", "taken": {}}):
        assert strongest({**kept, "2027-01-10": damaged}, MONDAY) == nothing
    broken = {"content": CONTENT, "classes": "xxxxx", "taken": dict.fromkeys(ZONES, "soon")}
    assert strongest({**kept, "2027-01-10": broken}, MONDAY) == nothing


def test_a_day_off_is_let_go_after_ten_days() -> None:
    kept = {**weekend(), "2027-01-08": {"content": CONTENT}, "no day": {}, "2027-01-03": "?"}
    ten = take(kept, "2027-01-19T12:00:00", (), content=CONTENT)
    assert sorted(ten) == ["2027-01-09", "2027-01-10"]
    eleven = take(kept, "2027-01-20T12:00:00", (), content=CONTENT)
    assert sorted(eleven) == ["2027-01-10"]


def test_the_state_carries_the_days_off_and_an_older_state_has_none() -> None:
    kept = weekend()
    state = State(days_off=kept)
    assert State.from_json(state.as_json()).days_off == kept
    assert "days_off" not in State().as_json()
    assert State.from_json({"snapshots": {}}).days_off == {}
    assert State.from_json({"days_off": "damaged"}).days_off == {}


def test_a_pass_keeps_the_days_off_apart_and_says_so(capsys: pytest.CaptureFixture[str]) -> None:
    """SYNTHETIC: a storm warning for Saturday, taken by a pass on Friday evening. Friday's class
    goes to the snapshots the labels read, Saturday's to the days off, and one line counts it."""
    storm = world.feed_bytes(
        [
            world.feature(
                "/O.NEW.KEAX.WS.W.0004.270109T0600Z-270110T0000Z/",
                ("MOZ028",),
                sent="2027-01-08T20:00:00+00:00",
                onset="2027-01-09T06:00:00+00:00",
                ends="2027-01-10T00:00:00+00:00",
            )
        ],
        "2027-01-09T02:25:00+00:00",
    )
    run = make_pass(
        MemoryHost(),
        directory=world.directory(),
        alerts=parse_active(storm),
        now=world.utc("2027-01-09T02:30:00"),
    )
    assert cli.one_pass(run) == 0
    assert list(run.state.snapshots) == ["2027-01-08"]
    assert list(run.state.days_off) == ["2027-01-09"]
    snow = str(int(WeatherClass.SNOW_WARNING))
    entry = run.state.days_off["2027-01-09"]
    assert isinstance(entry, dict)
    assert entry["classes"] == f"0{snow}{snow}{snow}0"
    assert entry["content"] == learn.content_key(world.directory())
    said = [line for line in capsys.readouterr().out.splitlines() if "days off:" in line]
    # Utah's 9 PM is over an hour away: its class is not known yet.
    assert said == [
        "predict: days off: 2027-01-09: 3 under a winter alert of 4 known (of 5 districts)"
    ]
    # A midweek pass holds no day off, so it says nothing of them.
    calm = make_pass(MemoryHost(), directory=world.directory(), alerts=feed())
    assert cli.one_pass(calm) == 0
    assert calm.state.days_off == {}
    assert "days off:" not in capsys.readouterr().out


# --- one calendar for the day before -------------------------------------------------------------


@pytest.mark.parametrize(
    ("day", "read"),
    [
        (date(2027, 1, 13), date(2027, 1, 12)),  # midweek
        (MONDAY, FRIDAY),
        (date(2027, 1, 19), date(2027, 1, 15)),  # the Tuesday after a holiday Monday
        (KING, None),  # a day the record has off
        (date(2027, 1, 4), None),  # the first day back from the winter break
        (date(2026, 11, 30), None),
        (SATURDAY, None),
    ],
)
def test_one_calendar_tells_the_day_before(day: date, read: date | None) -> None:
    asked: list[date] = []

    def closed(one: date) -> frozenset[int]:
        asked.append(one)
        return frozenset({1})

    assert closed_before(closed, day) == (frozenset() if read is None else {1})
    assert asked == ([] if read is None else [read])
    assert closed_before(None, day) == frozenset()


def test_a_closing_before_the_winter_break_is_not_the_day_before_the_first_day_back() -> None:
    """SYNTHETIC: every district and private school closed on Dec 23. The pass of Sunday Jan 3
    never asks for it, and Monday Jan 4 is the file with no closing at all."""
    built = model()
    now = datetime.fromisoformat("2027-01-03T20:00:00+00:00")
    days = (date(2027, 1, 3), date(2027, 1, 4))
    calm = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)
    assert built.private is not None
    schools = np.zeros((len(built.private), 2), dtype=np.int64)
    asked: list[date] = []

    def closed(day: date) -> frozenset[int]:
        asked.append(day)
        return frozenset(range(5)) if day == date(2026, 12, 23) else frozenset()

    def everyone(day: date) -> frozenset[int]:
        asked.append(day)
        return frozenset(range(20)) if day == date(2026, 12, 23) else frozenset()

    made = forecast_file(
        built, calm, days, now, closed_on=closed, last=None, closed_alerted=closed,
        private_classes=schools, closed_schools=everyone,
    )  # fmt: skip
    plain = forecast_file(
        built, calm, days, now, closed_on=lambda _d: None, last=None,
        private_classes=schools, closed_schools=lambda _d: None,
    )  # fmt: skip
    assert asked == []
    assert made == plain
    sunday, monday = made.districts[1].days
    assert isinstance(sunday, NoThreat)
    assert isinstance(monday, Forecast)
