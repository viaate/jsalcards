"""The day after a winter closing in Missouri: the record's pairs, the level and its held-out
check (snowlight.predict.day_after). SYNTHETIC: every LEAID, day and call here is made up."""

import argparse
import hashlib
from datetime import date, timedelta
from pathlib import Path

import polars as pl
import pytest

from snowlight.predict import day_after, state_records
from snowlight.predict.config import CONFIG_PATH, DayAfterRecord, PredictConfig
from snowlight.predict.day_after import (
    Pair,
    check,
    closed_day,
    day_off,
    lines,
    next_school_day,
    pairs,
    read_calls,
)


def test_the_next_school_day_skips_weekends_and_the_usual_days_off() -> None:
    assert next_school_day(date(2025, 1, 10)) == date(2025, 1, 13)  # Friday to Monday
    assert next_school_day(date(2025, 1, 17)) == date(2025, 1, 21)  # past MLK Day
    assert next_school_day(date(2024, 11, 22)) == date(2024, 12, 2)  # Thanksgiving week
    assert next_school_day(date(2024, 12, 19)) == date(2025, 1, 3)  # the winter break
    assert next_school_day(date(2025, 4, 17)) == date(2025, 4, 22)  # Good Friday, Easter Monday
    assert next_school_day(date(2026, 2, 13)) == date(2026, 2, 17)  # Presidents' Day
    assert day_off(date(2026, 4, 3))  # Good Friday 2026
    assert not day_off(date(2026, 12, 15))


def test_the_closed_day_a_served_day_reads_is_the_record_s_own() -> None:
    # The pass serves the record on the days its pairs end on, by its own calendar.
    assert closed_day(date(2026, 12, 15)) == date(2026, 12, 14)  # Tuesday: Monday
    assert closed_day(date(2026, 12, 14)) == date(2026, 12, 11)  # Monday: the Friday before
    # MLK Day 2027 is a day off: no pair ends on it, and the Tuesday reads the Friday before.
    assert closed_day(date(2027, 1, 18)) is None
    assert closed_day(date(2027, 1, 19)) == date(2027, 1, 15)
    assert next_school_day(date(2027, 1, 15)) == date(2027, 1, 19)
    # The days off, and the days back from a break longer than a weekend and one day off.
    for day in (date(2026, 12, 21), date(2026, 12, 22), date(2026, 12, 23), date(2027, 3, 29)):
        assert closed_day(day) is None, day
    assert closed_day(date(2027, 1, 4)) is None  # back from the winter break: Dec 18
    assert closed_day(date(2026, 11, 30)) is None  # back from Thanksgiving week
    assert closed_day(date(2027, 3, 30)) is None  # the Tuesday after Easter: Thursday
    assert closed_day(date(2026, 12, 19)) is None  # a Saturday
    assert closed_day(date(2026, 10, 1)) is None  # its weekday before is in September
    # Every day it names is one the record's next school day leads back to.
    day = date(2026, 10, 1)
    while day < date(2027, 6, 1):
        found = closed_day(day)
        if found is not None:
            assert next_school_day(found) == day
            assert (day - found).days <= day_after.MAX_GAP_DAYS
        day = date.fromordinal(day.toordinal() + 1)


CALLS = "\n".join(
    [
        "leaid,date,call,scope,weather",
        "2999901,2025-01-06,C,W,1",
        "2999901,2025-01-07,C,W,1",
        "2999902,2025-01-06,H,W,1",
        "2999903,2025-01-06,C,W,1",
        "2999904,2025-01-06,C,W,1",
        "2999905,2025-01-06,S,W,1",
        "2999906,2025-09-15,C,W,1",
        "2999907,2020-01-06,C,W,1",
        "2999908,2017-01-05,C,W,1",
        "2999908,2017-01-06,M,W,0",
        "2999909,2025-01-06,C,W,1",
        "2999910,2024-12-19,C,W,1",
    ]
)
CLASSES = {
    ("2999901", date(2025, 1, 6)): 1,
    ("2999902", date(2025, 1, 6)): 5,
    ("2999904", date(2025, 1, 6)): 1,
    ("2999904", date(2025, 1, 7)): 1,
    ("2999905", date(2025, 1, 6)): 1,
    ("2999906", date(2025, 9, 15)): 1,
    ("2999907", date(2020, 1, 6)): 1,
    ("2999908", date(2017, 1, 5)): 3,
    ("2999909", date(2025, 1, 6)): 2,
    ("2999910", date(2024, 12, 19)): 1,
}


def test_the_closed_day_is_the_day_before_or_a_friday_as_the_site_says_it() -> None:
    """The site says when school was off from the day alone (web/src/data/school-calendar.ts,
    schoolDayBefore): Friday for a Monday and for the Tuesday after the third Monday of January and
    of February, else the day before. Held here on every day of forty years that has a closed day,
    so a change of the calendar fails here until the site's side follows."""
    day, back = date(2015, 8, 1), set()
    while day < date(2055, 8, 1):
        closed = closed_day(day)
        if closed is not None:
            holiday = day.weekday() == 1 and day.month <= 2 and 16 <= day.day <= 22
            days = 3 if day.weekday() == 0 else 4 if holiday else 1
            assert (day - closed).days == days, day
            back.add(days)
        day += timedelta(days=1)
    assert back == {1, 3, 4}


def test_a_pair_is_a_no_school_alert_day_and_the_next_school_day_with_no_alert() -> None:
    found = pairs(read_calls(CALLS.encode()), CLASSES, [2016, 2024])
    assert found == [
        # Closed under an advisory, closed again the next day.
        Pair("2999901", date(2025, 1, 6), date(2025, 1, 7), 1, closed=True),
        # At home under a warning; no row the next day counts as school held.
        Pair("2999902", date(2025, 1, 6), date(2025, 1, 7), 5, closed=False),
        # A make-up day is school held.
        Pair("2999908", date(2017, 1, 5), date(2017, 1, 6), 3, closed=False),
    ]
    # Left out: no alert class (2999903), an alert the next day too (2999904), a short day
    # (2999905), September (2999906), a school year the record does not hold whole
    # (2999907), a hurricane or tropical storm warning's class (2999909, not a winter one) and
    # a next school day over the winter break (2999910).
    with pytest.raises(ValueError, match="day file"):
        read_calls(b"leaid,date\n")


def _pair(season: int, closed: bool, n: int) -> list[Pair]:
    day = date(season + 1, 1, 6)
    return [Pair(f"29{i:05d}", day, day, 1, closed) for i in range(n)]


def test_the_level_is_learned_on_the_other_school_years() -> None:
    found = [
        *_pair(2016, True, 1),
        *_pair(2016, False, 3),
        *_pair(2017, True, 2),
        *_pair(2017, False, 2),
    ]
    made = check(found)
    assert (made.closed, made.days) == (3, 8)
    assert made.level == pytest.approx(3 / 8)
    first, second = made.folds
    assert (first.season, first.days, first.closed) == (2016, 4, 1)
    assert first.learned == pytest.approx(0.5)  # 2017-18 alone
    assert second.learned == pytest.approx(0.25)  # 2016-17 alone
    assert first.brier_learned == pytest.approx((0.5**2 * 4) / 4)
    assert first.brier_floor == pytest.approx((0.99**2 + 3 * 0.01**2) / 4)
    assert made.better
    said = lines(made, "a" * 64)
    assert said[-4:] == ["  mo:", "    closed: 3", "    days: 8", "    weather_sha256: " + "a" * 64]
    assert any("2016-17: 4 days, 1 closed" in line for line in said)
    with pytest.raises(ValueError, match="no pairs"):
        check([])
    with pytest.raises(ValueError, match="held out"):
        check(_pair(2016, True, 2))


def test_a_year_where_the_floor_scores_better_is_said() -> None:
    found = [*_pair(2016, False, 9), *_pair(2017, True, 5), *_pair(2017, False, 5)]
    said = lines(check(found), "b" * 64)
    assert any(line.startswith("  2016-17") and line.endswith("(worse than 1%)") for line in said)


_LOADED = PredictConfig.load()


def _run(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, *, ok: bool) -> int:
    days = "\n".join(
        ["leaid,date,call,scope,weather"]
        + [f"29999{n:02d},2017-01-05,C,W,1" for n in range(10)]
        + [f"29999{n:02d},2017-01-06,C,W,1" for n in range(4)]
        + [f"29999{n:02d},2025-01-06,C,W,1" for n in range(10)]
        + [f"29999{n:02d},2025-01-07,C,W,1" for n in range(3)]
    )
    monkeypatch.setattr(state_records, "read_derived", lambda _state, _name: days.encode())
    weather = tmp_path / "weather.parquet"
    pl.DataFrame(
        {
            "district": [f"29999{n:02d}" for n in range(10)] * 2 + ["2000001"],
            "day": [date(2017, 1, 5)] * 10 + [date(2025, 1, 6)] * 10 + [date(2025, 1, 6)],
            "weather": [1] * 21,
        }
    ).write_parquet(weather)
    config = _LOADED
    if ok:
        digest = hashlib.sha256(weather.read_bytes()).hexdigest()
        pinned = DayAfterRecord(closed=7, days=20, weather_sha256=digest)
        config = config.model_copy(
            update={"model": config.model.model_copy(update={"day_after": {"mo": pinned}})}
        )
    monkeypatch.setattr(PredictConfig, "load", classmethod(lambda _cls, _path=None: config))
    args = argparse.Namespace(config=CONFIG_PATH, weather=weather, check=True)
    return day_after.run(args)


def test_the_step_counts_the_record_and_checks_the_config(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _run(tmp_path, monkeypatch, ok=True) == 0
    out = capsys.readouterr().out
    assert "level 0.3500 (7 of 20)" in out
    assert _run(tmp_path, monkeypatch, ok=False) == 1
    assert "differs from the count" in capsys.readouterr().err
    missing = argparse.Namespace(config=CONFIG_PATH, weather=tmp_path / "none", check=False)
    assert day_after.run(missing) == 1


def test_the_config_s_missouri_record_is_a_share_of_its_days() -> None:
    record = PredictConfig.load().model.day_after["mo"]
    assert record.level == pytest.approx(record.closed / record.days)
    assert 0.3 < record.level < 0.35  # the held-out count of docs/predict.md
    with pytest.raises(ValueError, match="at most all"):
        DayAfterRecord(closed=5, days=4, weather_sha256="c" * 64)
