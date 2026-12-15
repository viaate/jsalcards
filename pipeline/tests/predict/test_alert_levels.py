"""Missouri's alert days from its own record: the days, the levels and their held-out check
(snowlight.predict.alert_levels). SYNTHETIC: every LEAID, day and call here is made up."""

import argparse
import hashlib
from datetime import date, timedelta
from pathlib import Path

import polars as pl
import pytest
from pydantic import ValidationError

from snowlight.predict import alert_levels, state_records
from snowlight.predict.alert_levels import Day, alert_days, check_class, lines, record_day
from snowlight.predict.config import (
    CONFIG_PATH,
    AlertLevels,
    AlertRecord,
    PredictConfig,
    RecordCount,
)
from snowlight.predict.day_after import read_calls

CALLS = "\n".join(
    [
        "leaid,date,call,scope,weather",
        "2999901,2025-01-06,C,W,1",
        "2999901,2025-01-07,C,W,1",
        "2999902,2025-01-07,H,W,1",
        "2999903,2025-01-03,C,W,1",
        "2999904,2025-01-06,S,W,1",
        "2999905,2025-09-15,C,W,1",
        "2999906,2020-01-06,C,W,1",
        "2999907,2025-01-17,C,W,1",
        "2999907,2025-01-21,C,W,1",
    ]
)
CLASSES = {
    ("2999901", date(2025, 1, 6)): 1,  # a first day, closed
    ("2999901", date(2025, 1, 7)): 5,  # a later day (closed the day before), closed
    ("2999902", date(2025, 1, 7)): 1,  # a first day at home
    ("2999903", date(2025, 1, 6)): 1,  # the Friday before was closed: a later day, open
    ("2999904", date(2025, 1, 6)): 3,  # a short day is school held
    ("2999905", date(2025, 9, 15)): 1,  # September: out
    ("2999906", date(2020, 1, 6)): 1,  # a school year the record does not hold whole
    ("2999907", date(2025, 1, 21)): 1,  # after MLK Day, the Friday before was closed: later
    ("2999908", date(2025, 1, 20)): 1,  # MLK Day: a day off of the record
    ("2999908", date(2025, 1, 11)): 1,  # a Saturday
    ("2999909", date(2025, 1, 6)): 0,  # no alert class
    ("2000001", date(2025, 1, 6)): 1,  # not in the record
}


def test_an_alert_day_is_first_or_later_by_the_record_s_own_calendar() -> None:
    found = alert_days(read_calls(CALLS.encode()), CLASSES, [2016, 2024])
    assert found == [
        Day("2999901", date(2025, 1, 6), 1, closed=True, later=False),
        Day("2999901", date(2025, 1, 7), 5, closed=True, later=True),
        Day("2999902", date(2025, 1, 7), 1, closed=True, later=False),
        Day("2999903", date(2025, 1, 6), 1, closed=False, later=True),
        Day("2999904", date(2025, 1, 6), 3, closed=False, later=False),
        Day("2999907", date(2025, 1, 21), 1, closed=True, later=True),
    ]
    assert record_day(date(2025, 1, 6))
    assert not record_day(date(2025, 1, 20))  # MLK Day
    assert not record_day(date(2025, 1, 11))  # a Saturday
    assert not record_day(date(2025, 9, 15))  # September


def _days(season: int, klass: int, closed: int, n: int, *, later: bool = False) -> list[Day]:
    day = date(season + 1, 1, 6)
    return [Day(f"29{i:05d}", day, klass, i < closed, later) for i in range(n)]


def test_the_levels_are_learned_on_the_other_school_years() -> None:
    found = [
        *_days(2016, 1, 1, 4),
        *_days(2016, 1, 2, 2, later=True),
        *_days(2017, 1, 2, 4),
        *_days(2017, 1, 2, 2, later=True),
    ]
    made = check_class(1, found, 0.10)
    assert (made.first.closed, made.first.days) == (3, 8)
    assert (made.later.closed, made.later.days) == (4, 4)
    first, second = made.folds
    assert (first.season, first.days, first.closed) == (2016, 6, 3)
    # 2016-17 held out: one level 4/6 from 2017-18; first 2/4 and later 2/2 apart.
    assert first.brier[0] == pytest.approx((3 * 0.9**2 + 3 * 0.1**2) / 6)
    assert first.brier[1] == pytest.approx((3 * (1 - 4 / 6) ** 2 + 3 * (4 / 6) ** 2) / 6)
    assert first.brier[2] == pytest.approx((1 * 0.5**2 + 3 * 0.5**2 + 2 * 0) / 6)
    assert second.season == 2017
    assert made.better
    said = lines([made], "a" * 64)
    assert said[-5:] == [
        "  mo:",
        "    advisory:",
        "      first: {closed: 3, days: 8}",
        "      later: {closed: 4, days: 4}",
        "    weather_sha256: " + "a" * 64,
    ]
    assert any("2016-17: 6 days, 3 closed" in line for line in said)
    with pytest.raises(ValueError, match="no day"):
        check_class(1, [], 0.10)
    with pytest.raises(ValueError, match="held out"):
        check_class(1, _days(2016, 1, 1, 2), 0.10)


def test_a_held_out_class_is_printed_never_served() -> None:
    made = check_class(6, [*_days(2016, 6, 3, 4), *_days(2017, 6, 1, 4)], 0.45)
    said = lines([made], "b" * 64)
    assert said[1].startswith("  ice (held out, not served)")
    assert not any(line.startswith("    ice:") for line in said)


_LOADED = PredictConfig.load()


def _pinned(digest: str, first: tuple[int, int], later: tuple[int, int]) -> AlertLevels:
    record = AlertRecord(
        first=RecordCount(closed=first[0], days=first[1]),
        later=RecordCount(closed=later[0], days=later[1]),
    )
    return AlertLevels(advisory=record, snow_warning=record, cold=record, weather_sha256=digest)


def _run(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, *, ok: bool) -> int:
    # Two school years with every served class: an alert day, then a later day after it.
    rows = ["leaid,date,call,scope,weather"]
    classes: dict[str, list[object]] = {"district": [], "day": [], "weather": []}
    for year, closed, first in ((2017, 3, date(2017, 1, 9)), (2025, 6, date(2025, 1, 6))):
        second = first + timedelta(days=1)  # a Monday and the Tuesday after it
        for klass, offset in ((1, 0), (5, 20), (3, 40)):
            for n in range(10):
                leaid = f"2999{n + offset:03d}"
                for day in (first, second):
                    classes["district"].append(leaid)
                    classes["day"].append(day)
                    classes["weather"].append(klass)
                # Every LEA is in the record (a make-up day), so its open alert days count.
                rows.append(f"{leaid},{year}-01-20,M,W,0")
                if n < closed:
                    rows.append(f"{leaid},{first.isoformat()},C,W,1")
                    rows.append(f"{leaid},{second.isoformat()},C,W,1")
    monkeypatch.setattr(
        state_records, "read_derived", lambda _state, _name: "\n".join(rows).encode()
    )
    weather = tmp_path / "weather.parquet"
    pl.DataFrame(classes).write_parquet(weather)
    config = _LOADED
    if ok:
        digest = hashlib.sha256(weather.read_bytes()).hexdigest()
        pinned = _pinned(digest, (9, 31), (9, 9))
        config = config.model_copy(
            update={"model": config.model.model_copy(update={"alert_levels": {"mo": pinned}})}
        )
    monkeypatch.setattr(PredictConfig, "load", classmethod(lambda _cls, _path=None: config))
    args = argparse.Namespace(config=CONFIG_PATH, weather=weather, check=True)
    return alert_levels.run(args)


def test_the_step_counts_the_record_and_checks_the_config(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _run(tmp_path, monkeypatch, ok=True) == 0
    out = capsys.readouterr().out
    assert "advisory: first days 9 of 31, later days 9 of 9" in out
    assert _run(tmp_path, monkeypatch, ok=False) == 1
    assert "differs from the count" in capsys.readouterr().err
    missing = argparse.Namespace(config=CONFIG_PATH, weather=tmp_path / "none", check=False)
    assert alert_levels.run(missing) == 1


def test_the_config_s_missouri_levels_are_shares_of_their_days() -> None:
    record = PredictConfig.load().model.alert_levels["mo"]
    found = record.classes()
    assert sorted(found) == ["advisory", "cold", "snow_warning"]
    # The held-out counts of docs/predict.md: first days, then later days, which close more.
    assert 0.38 < found["advisory"].first.level < 0.40
    assert 0.65 < found["advisory"].later.level < 0.67
    assert 0.75 < found["snow_warning"].first.level < 0.76
    assert all(c.later.level > c.first.level for c in found.values())
    assert record.weather_sha256 == PredictConfig.load().model.day_after["mo"].weather_sha256
    with pytest.raises(ValidationError, match="at most all"):
        RecordCount(closed=5, days=4)
    with pytest.raises(ValidationError, match="only Missouri"):
        _LOADED.model.model_validate(
            {**_LOADED.model.model_dump(), "alert_levels": {"ks": record.model_dump()}}
        )
