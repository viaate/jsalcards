"""The school day right after a winter closing, by its forecast high (config
model.day_after_high): the rule, its count from Missouri's record, and what a pass serves with
it. SYNTHETIC world: districts 1 to 3 are in Missouri (LEAIDs 29...), district 0 in Kansas,
district 4 in Utah."""

import argparse
import gzip
import hashlib
import math
import re
from collections.abc import Callable, Mapping
from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Literal

import numpy as np
import polars as pl
import pytest
from pydantic import ValidationError

from predict import world
from predict.test_forecast_adjust import NATION, SETTINGS, forecast
from snowlight.predict import after_high, drill, frozen, serve
from snowlight.predict import anchor as an
from snowlight.predict.config import CONFIG_PATH, DayAfterHigh, PredictConfig
from snowlight.predict.day_after import Pair
from snowlight.predict.exposure import Exposure
from snowlight.predict.forecast_values import Forecasts, Highs
from snowlight.predict.serve import (
    SITUATION_POSITION,
    ServeModel,
    build_model,
    forecast_file,
)
from snowlight.predict.situations import Situation, WeatherClass
from snowlight.predict.why import after_high_base, percent
from snowlight.schemas.predictions import (
    AfterHighBase,
    ClassBase,
    Forecast,
    PredictionsFile,
    StateRecordBase,
)

SHIPPED = PredictConfig.load()
RULE = SHIPPED.model.day_after_high
ON = world.day_after_high(world.CONFIG)
OFF = world.day_after_lent(world.CONFIG, "alert_days")
TUESDAY, WEDNESDAY, THURSDAY = date(2026, 1, 6), date(2026, 1, 7), date(2026, 1, 8)
DAYS = (WEDNESDAY, THURSDAY)
AT = world.utc("2026-01-07T02:00:00")
LATER = world.utc("2026-01-07T02:30:00")
EVERYBODY = range(len(world.DISTRICTS))
DISTRICTS = world.DISTRICTS


def settings() -> DayAfterHigh:
    assert RULE is not None
    return RULE


def model(config: PredictConfig = ON) -> ServeModel:
    return build_model(world.directory(), world.model(), config, lambda _lon, _lat: None)


def closed(*units: int, on: date = TUESDAY) -> Callable[[date], frozenset[int]]:
    return lambda day: frozenset(units) if day == on else frozenset()


def classes(*rows: tuple[int, WeatherClass]) -> np.ndarray:
    found = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)
    for index, weather in rows:
        found[index, 0] = int(weather)
    return found


def highs(by_district: Mapping[int, int], day: date = WEDNESDAY) -> Highs:
    return Highs({day: dict(by_district)})


def file(built: ServeModel, read: Highs, **given: Any) -> PredictionsFile:
    """Everybody had no school under a winter alert class on Tuesday Jan 6; no alert since."""
    arguments: dict[str, Any] = {
        "closed_on": closed(*EVERYBODY), "closed_alerted": closed(*EVERYBODY), "last": None,
        **given,
    }  # fmt: skip
    now = arguments.pop("now", AT)
    of = arguments.pop("classes", classes())
    return forecast_file(built, of, DAYS, now, highs=read, **arguments)


def day_of(made: PredictionsFile, index: int, d: int = 0) -> Forecast:
    item = made.districts[index].days[d]
    assert isinstance(item, Forecast)
    return item


# --- the rule -----------------------------------------------------------------------------------


def test_the_shipped_rule_gives_the_chances_of_its_ruling() -> None:
    """The ruling of Dec 25, 2026: 8% at 45 F or more to 49% at 32 F or less at the level of
    Missouri's record, which Kentucky takes too, and 1% to 14% in every other state; a high not
    read is 32% and 8%."""
    rule = settings()
    assert rule.serve == "on"
    assert rule.full == ("mo", "ky")
    assert (rule.lower, rule.mo_ky) == (1.75, 0)

    def said(full: bool) -> list[int]:
        return [round(100 * after_high.level(rule, h, full=full)) for h in after_high.SHOWN]

    assert after_high.SHOWN == (45, 43, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32)
    assert said(full=True) == [8, 11, 15, 18, 21, 24, 28, 32, 36, 40, 44, 49]
    assert said(full=False) == [1, 2, 3, 4, 4, 5, 6, 7, 9, 10, 12, 14]
    for full in (True, False):
        # No colder than the cold end, no warmer than the warm one, and never up as it warms.
        assert after_high.level(rule, -20, full=full) == after_high.level(rule, 32, full=full)
        assert after_high.level(rule, 70, full=full) == after_high.level(rule, 45, full=full)
        chances = [after_high.level(rule, h, full=full) for h in range(20, 60)]
        assert chances == sorted(chances, reverse=True)
    share = SHIPPED.model.day_after["mo"].level
    assert after_high.unread_level(rule, share, full=True) == share
    assert round(100 * share) == 32
    assert round(100 * after_high.unread_level(rule, share, full=False)) == 8


def test_the_switch_is_one_line_and_its_words_are_checked(tmp_path: Path) -> None:
    text = CONFIG_PATH.read_text()
    line = re.compile(r'^    serve: "on"  # on \| off\. Keep the quotes\n', re.MULTILINE)
    assert len(line.findall(text)) == 1
    path = tmp_path / "predict.yaml"

    def with_line(put: str) -> PredictConfig:
        path.write_text(line.sub(put, text))
        return PredictConfig.load(path)

    off = with_line('    serve: "off"\n')
    assert off.model.day_after_high == settings().model_copy(update={"serve": "off"})
    assert model(off).after_high is None
    for put in ("    serve: off\n", "    serve: on\n", '    serve: "maybe"\n', ""):
        with pytest.raises(ValidationError, match="day_after_high"):
            with_line(put)
    # Kentucky at the other states' level is one word less on one line.
    full = re.compile(r"^    full: \[.*\]\n", re.MULTILINE)
    assert len(full.findall(text)) == 1
    path.write_text(full.sub("    full: [mo]\n", text))
    found = PredictConfig.load(path).model.day_after_high
    assert found == settings().model_copy(update={"full": ("mo",)})
    # The word flat is the same with its quotes or without, as the site's build reads it
    # (web/tests/day-after-switch.test.ts): it is no word of YAML's own, as off is.
    own = re.compile(r"^    mo_ky: \S+", re.MULTILINE)
    assert len(own.findall(text)) == 1
    for flat in ("flat", '"flat"', "'flat'"):
        path.write_text(own.sub(f"    mo_ky: {flat}", text))
        found = PredictConfig.load(path).model.day_after_high
        assert found == settings().model_copy(update={"mo_ky": "flat"})


def test_a_rule_that_cannot_be_is_refused() -> None:
    good = settings().model_dump()
    for wrong, says in (
        ({"cold": 40, "warm": 40}, "cold is under warm"),
        ({"full": ("ky",)}, "full names Missouri"),
        ({"full": ("mo", "mo")}, "each state once"),
        ({"full": ("mo", "oh")}, "full"),
        ({"full": ("mo", "wv", "wv")}, "each state once"),
        ({"full": ("ky", "wv", "nm")}, "full names Missouri"),
        ({"full": ("MO",)}, "full"),
        ({"lower": 0}, "lower"),  # every state at the record's level is full's to say
        ({"lower": -0.9}, "lower"),
        ({"lower": True}, "lower"),
        ({"mo_ky": -0.1}, "mo_ky"),
        ({"mo_ky": 1.76, "lower": 1.75}, "mo_ky is at most lower"),
        ({"mo_ky": 0.91, "lower": 0.9}, "mo_ky is at most lower"),
        ({"mo_ky": True}, "mo_ky"),
        ({"mo_ky": "0.9"}, "mo_ky"),
        ({"mo_ky": "off"}, "mo_ky"),
        ({"mo_ky": None}, "mo_ky"),
    ):
        with pytest.raises(ValidationError, match=says):
            DayAfterHigh.model_validate({**good, **wrong})
    with pytest.raises(ValidationError, match="mo_ky"):  # a file that does not say it
        DayAfterHigh.model_validate({key: v for key, v in good.items() if key != "mo_ky"})
    bare = SHIPPED.model.model_dump() | {"day_after": {}}
    with pytest.raises(ValidationError, match="a high not read needs"):
        type(SHIPPED.model).model_validate(bare)


def test_the_states_at_the_record_s_level_are_the_config_s() -> None:
    """SYNTHETIC LEAIDs: Missouri, Kentucky, Ohio, and a Bureau of Indian Education district
    (59..., no state of its own), which is never at the record's level."""
    deployed = ("2900001", "2100002", "3900007", "5900008")
    q_rate = np.array([0.1, 0.2, 0.3, 0.4])
    of = world.model().settings
    for config, full in (
        (ON, (True, False, False, False)),
        (world.day_after_high(world.CONFIG, "mo", "ky"), (True, True, False, False)),
    ):
        rule = serve.high_rule(deployed, q_rate, config, of)
        assert rule is not None
        assert rule.less == tuple(0 if at_level else 1.75 for at_level in full)
        starts = [rule.start(i, 30) for i in range(4)]
        assert [(s.p, s.lower) for s in starts if s is not None] == [
            (0.49, False) if at_level else (0.14, True) for at_level in full
        ]
        assert [s.q_rate for s in starts if s is not None] == q_rate.tolist()
    assert serve.high_rule(deployed, q_rate, OFF, of) is None


# --- the count ----------------------------------------------------------------------------------


def test_the_committed_highs_are_the_pinned_file_and_hold_no_outcome() -> None:
    """Every Missouri district on every date, so the file never says which of them had a pair;
    52 dates, 41 from the grid (``g``) and the 11 before it from the airports (``s``)."""
    data = gzip.decompress(after_high.HIGHS_PATH.read_bytes())
    found = after_high.read_highs(data, settings().highs_sha256)
    head, *rows = data.decode().splitlines()
    names = head.split(",")[1:]
    assert (len(names), len(rows)) == (52, 566)
    assert len(found) == 52 * 566
    assert [name[-1] for name in names] == ["s"] * 11 + ["g"] * 41
    assert names == sorted(names)
    assert all(row.startswith("29") for row in rows)
    assert all(-20 < value < 90 for value in found.values())
    with pytest.raises(after_high.HighsError, match="pins"):
        after_high.read_highs(data + b"\n", settings().highs_sha256)
    for wrong in (b"district,2026-01-07g\n", b"leaid,2026-01-07\n", b""):
        with pytest.raises(after_high.HighsError, match="not a file"):
            after_high.read_highs(wrong, hashlib.sha256(wrong).hexdigest())


def test_storms_that_touch_are_one() -> None:
    day = date(2026, 1, 5)

    def on(n: int) -> date:
        return day + timedelta(days=n)

    # Closed 0, next day 1; closed 5 (4 days on) belongs to it, closed 11 (5 days on) does not.
    found = after_high.storms([(on(0), on(1)), (on(5), on(6)), (on(11), on(14)), (on(0), on(1))])
    assert found == {on(1): 0, on(6): 0, on(14): 1}


def _rows(seed: int = 7) -> after_high.Rows:
    """SYNTHETIC pairs whose closings follow the rule at made-up numbers."""
    rng = np.random.default_rng(seed)
    dates = tuple(date(2020 + n // 12, 1, 6 + n % 12) for n in range(60))
    at = np.repeat(np.arange(60), 40)
    high = np.repeat(rng.uniform(25, 55, 60), 40) + rng.normal(0, 2, at.size)
    cool = np.clip((45 - high) / 13, 0, 1)
    p = 1 / (1 + np.exp(2.0 - 3.0 * cool))
    return after_high.Rows(
        closed=rng.random(at.size) < p,
        high=high,
        on=at,
        dates=dates,
        season=2020 + at // 12,
        storm=at // 3,
    )


def test_the_fit_finds_the_rule_it_was_drawn_from_and_beats_a_flat_number() -> None:
    found = after_high.count(_rows(), 45, 32, 0.32)
    assert found.fit.at_warm == pytest.approx(-2.0, abs=0.35)
    assert found.fit.cooling == pytest.approx(3.0, abs=0.45)
    assert found.better
    one, flat, best, storm, year = found.scores
    assert flat.name == "32% on every day"
    assert max(storm.dates, year.dates) < best.dates <= min(one.dates, flat.dates)


def test_where_the_high_says_nothing_the_count_says_so() -> None:
    rows = _rows()
    shuffled = np.random.default_rng(3).permutation(rows.closed.size)
    found = after_high.count(replace(rows, closed=rows.closed[shuffled]), 45, 32, 0.32)
    assert abs(found.fit.cooling) < 0.5
    assert not found.better


def test_a_date_counts_by_its_storm_not_by_its_districts() -> None:
    """One date of 400 pairs weighs 400/420, one of 4 pairs 4/24: not a hundred times."""
    cool = np.zeros(404)
    closed_ = np.r_[np.ones(400, bool), np.zeros(4, bool)]
    dates = np.r_[np.zeros(400, int), np.ones(4, int)]
    share = 1 / (1 + math.exp(-after_high.fit(cool, closed_, dates).at_warm))
    assert share == pytest.approx((400 / 420) / (400 / 420 + 4 / 24))


def _pair(leaid: str, day: date, after: date, *, shut: bool) -> Pair:
    return Pair(leaid=leaid, day=day, after=after, klass=3, closed=shut)


def test_a_pair_the_pass_would_not_serve_is_left_out() -> None:
    """Friday Jan 16, 2026 to Tuesday Jan 20: Martin Luther King Jr. Day lies between, so the
    Tuesday reads the Friday. A closing on the holiday itself is not one the pass reads."""
    friday, holiday, tuesday = date(2026, 1, 16), date(2026, 1, 19), date(2026, 1, 20)
    known = {("2900001", tuesday): 30.0, ("2900002", tuesday): 41.0}
    rows = after_high.rows_of(
        [
            _pair("2900002", friday, tuesday, shut=False),
            _pair("2900001", friday, tuesday, shut=True),
            _pair("2900001", holiday, tuesday, shut=True),
        ],
        known,
    )
    assert rows.high.tolist() == [30.0, 41.0]
    assert rows.closed.tolist() == [True, False]
    assert rows.dates == (tuesday,)
    with pytest.raises(after_high.HighsError, match="no forecast high"):
        after_high.rows_of([_pair("2900003", friday, tuesday, shut=True)], known)
    with pytest.raises(after_high.HighsError, match="no pairs"):
        after_high.rows_of([], known)


def test_the_command_counts_and_checks_the_config(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """SYNTHETIC pairs and highs: the command prints what it counted; ``--check`` holds the config
    to it; a file that is not the pinned one, or a flat number that does as well, fails."""
    rows = _rows()
    days = [day for day in rows.dates if day.weekday() < 4]  # the day before is a school day
    by_day = [rows.dates.index(day) for day in days]
    pairs, lines = [], ["leaid," + ",".join(f"{day}g" for day in days)]
    for n in range(40):
        lines.append(f"29000{n:02d}," + ",".join(f"{rows.high[40 * d + n]:.2f}" for d in by_day))
        pairs += [
            _pair(f"29000{n:02d}", day - timedelta(days=1), day, shut=bool(rows.closed[40 * d + n]))
            for d, day in zip(by_day, days, strict=True)
            if (day - timedelta(days=1)).weekday() < 5
        ]
    data = ("\n".join(lines) + "\n").encode()
    path = tmp_path / "highs.csv.gz"
    path.write_bytes(gzip.compress(data))
    weather = tmp_path / "weather.parquet"
    pl.DataFrame({"x": [1]}).write_parquet(weather)
    monkeypatch.setattr(after_high, "HIGHS_PATH", path)
    found = after_high.count(
        after_high.rows_of(
            pairs, after_high.read_highs(data, hashlib.sha256(data).hexdigest())
        ), 45, 32, 0.325,
    )  # fmt: skip
    counted = settings().model_copy(
        update={
            "at_warm": round(found.fit.at_warm, 3),
            "cooling": round(found.fit.cooling, 3),
            "highs_sha256": hashlib.sha256(data).hexdigest(),
            "weather_sha256": hashlib.sha256(weather.read_bytes()).hexdigest(),
        }
    )

    def run(rule: DayAfterHigh | None, given: list[Pair]) -> tuple[int, str, str]:
        config = SHIPPED.model_copy(
            update={"model": SHIPPED.model.model_copy(update={"day_after_high": rule})}
        )
        monkeypatch.setattr(PredictConfig, "load", classmethod(lambda _cls, _path=None: config))
        args = argparse.Namespace(config=CONFIG_PATH, weather=weather, check=True)
        code = after_high.run(args, lambda _weather: given)
        said = capsys.readouterr()
        return code, said.out, said.err

    code, out, err = run(counted, pairs)
    assert (code, err) == (0, "")
    assert f"    at_warm: {counted.at_warm}\n    cooling: {counted.cooling}\n" in out
    assert "better than every flat number held out" in out
    code, _, err = run(counted.model_copy(update={"cooling": 9.0}), pairs)
    assert code == 1
    assert "differs from the count" in err
    code, _, err = run(settings(), pairs)
    assert code == 1
    assert "not the ones config/predict.yaml pins" in err
    code, _, err = run(None, pairs)
    assert code == 1
    assert "no such block" in err
    flat = [replace(pair, closed=n % 3 == 0) for n, pair in enumerate(pairs)]
    code, _, err = run(counted, flat)
    assert code == 1
    assert "a flat number does as well" in err


# --- what a pass serves -------------------------------------------------------------------------


def test_every_state_s_day_after_a_winter_closing_follows_its_forecast_high() -> None:
    """A freeze and a thaw: 49% and 8% in Missouri, 14% and 1% elsewhere, with a base that says
    the high and where a state starts lower. The day after that (open the day before) is not
    touched, and the file reads back as it was made."""
    built = model()
    read = highs({0: 28, 1: 28, 2: 38, 3: 52, 4: 52})
    made = file(built, read)
    for index, points, high in ((0, 14, 28), (1, 49, 28), (2, 24, 38), (3, 8, 52), (4, 1, 52)):
        item = day_of(made, index)
        assert item.p_no_school == points / 100
        assert item.why.base == AfterHighBase(
            kind="after_high", points=points, high=high, lower=index in {0, 4}
        )
        assert item.why.total() == points
        assert item.previous is None
    untold = file(built, read, closed_alerted=None)
    for index in EVERYBODY:
        assert made.districts[index].days[1] == untold.districts[index].days[1]
    # Private schools never take it.
    assert (made.schools, made.outlooks) == (untold.schools, untold.outlooks)
    assert PredictionsFile.from_json_bytes(made.to_json_bytes()) == made


def test_only_the_day_right_after_a_winter_closing_is_touched() -> None:
    """Open the day before, or closed under no winter alert class: the chain's day, to the field,
    whatever high was read."""
    built, plain = model(), model(OFF)
    read = highs(dict.fromkeys(EVERYBODY, 28))
    for shut, alerted in ((closed(), closed()), (closed(*EVERYBODY), closed())):
        made = file(built, read, closed_on=shut, closed_alerted=alerted)
        assert made == file(plain, read, closed_on=shut, closed_alerted=alerted)


def test_the_calendar_is_the_record_s_own() -> None:
    """Closed on Friday Jan 15, 2027: Monday is Martin Luther King Jr. Day, a day off in the
    record's calendar and never touched; the Tuesday after reads the Friday and its own high."""
    built = model()
    monday, tuesday = date(2027, 1, 18), date(2027, 1, 19)
    shut = closed(*EVERYBODY, on=date(2027, 1, 15))
    read = Highs({day: dict.fromkeys(EVERYBODY, 28) for day in (monday, tuesday)})
    made = forecast_file(
        built, classes(), (monday, tuesday), world.utc("2027-01-18T02:00:00"), closed_on=shut,
        last=None, closed_alerted=shut, highs=read,
    )  # fmt: skip
    for index in EVERYBODY:
        assert not isinstance(day_of(made, index).why.base, AfterHighBase)
        assert day_of(made, index, 1).p_no_school == (0.14 if index in {0, 4} else 0.49)


def test_a_high_not_read_is_never_warm_or_cold() -> None:
    """With no read and no last file the day starts at Missouri's flat 32%, and 8% in another
    state, and the base says no high; the last file's high stands for a pass that reads none."""
    built = model()
    made = file(built, Highs())
    for index in EVERYBODY:
        lower = index in {0, 4}
        item = day_of(made, index)
        assert item.p_no_school == (0.08 if lower else 0.32)
        assert item.why.base == AfterHighBase(
            kind="after_high", points=8 if lower else 32, lower=lower
        )
        assert b'"high"' not in item.why.base.to_json_bytes()
    cold = file(built, highs(dict.fromkeys(EVERYBODY, 30)), last=made, now=LATER)
    assert day_of(cold, 1).p_no_school == 0.49
    # The high read for the first time is not a change in the weather: no "Up from 32%".
    assert day_of(cold, 1).previous is None
    held = file(built, Highs(), last=cold, now=world.utc("2026-01-07T03:00:00"))
    assert [e.days for e in held.districts] == [e.days for e in cold.districts]


def test_a_new_high_is_a_change_in_the_weather_and_a_new_rule_is_not() -> None:
    built = model()
    first = file(built, highs(dict.fromkeys(EVERYBODY, 30)))
    warmer = file(built, highs(dict.fromkeys(EVERYBODY, 44)), last=first, now=LATER)
    moved = day_of(warmer, 1)
    assert (moved.p_no_school, moved.previous and moved.previous.p_no_school) == (0.1, 0.49)
    # The same high under other numbers.
    other = model(world.day_after_high(world.CONFIG))
    assert other.after_high is not None
    other.after_high = replace(
        other.after_high,
        settings=other.after_high.settings.model_copy(update={"cooling": 1.0}),
    )
    again = file(other, highs(dict.fromkeys(EVERYBODY, 30)), last=first, now=LATER)
    assert day_of(again, 1).p_no_school == 0.19
    assert day_of(again, 1).previous is None


def test_the_switch_turning_either_way_makes_no_previous_chance() -> None:
    """The first file after the switch is turned on: Missouri's 32% and the other states' 1%
    become the high's numbers, with no "Up from", and back again."""
    on, off = model(), model(OFF)
    read = highs(dict.fromkeys(EVERYBODY, 30))
    for before, after in ((off, on), (on, off)):
        first = file(before, read)
        then = file(after, read, last=first, now=LATER)
        for index in EVERYBODY:
            was, now = day_of(first, index), day_of(then, index)
            assert was.p_no_school != now.p_no_school
            assert now.previous is None
    assert day_of(file(off, read), 1).why.base == StateRecordBase(
        kind="state_record", points=32, state="MO"
    )


def adjusting(config: PredictConfig) -> ServeModel:
    anchor = an.fit(
        an.AnchorSettings.of(config), Exposure((), {}, {}, {}, {}, {}), an.NO_LABELS, {}
    )
    anchor = replace(anchor, climate=NATION, adjust=replace(SETTINGS, no_alert_slope=1.0))
    return build_model(world.directory(), world.model(), config, lambda _x, _y: None, anchor=anchor)


def test_the_forecast_s_snow_still_raises_the_day_from_the_high_s_number() -> None:
    """The snow-follow switch starts from the rule's number under the same cap, the district's own
    advisory day; a pass whose snow read fails keeps the last file's raise and the high it was made
    on, whatever high it read itself."""
    built, bare = adjusting(ON), adjusting(world.day_after_lent(world.CONFIG, "off"))
    warm = highs(dict.fromkeys(EVERYBODY, 45))
    snowy = Forecasts({WEDNESDAY: {i: forecast(8.0) for i in EVERYBODY}})
    calm = file(built, warm, adjust=True, forecasts=Forecasts({WEDNESDAY: {}}))
    made = file(built, warm, adjust=True, forecasts=snowy)
    raised = [i for i in EVERYBODY if day_of(made, i).p_no_school > day_of(calm, i).p_no_school]
    # The two states with no floor under their advisory days show what that day would be.
    advisory = classes(*((i, WeatherClass.ADVISORY) for i in EVERYBODY))
    cap = file(bare, Highs(), adjust=True, forecasts=snowy, classes=advisory)
    assert {0, 4} <= set(raised)
    for index in (0, 4):
        assert day_of(made, index).p_no_school <= day_of(cap, index).p_no_school
    for index in raised:
        item = day_of(made, index)
        assert isinstance(item.why.base, AfterHighBase)
        assert item.why.base.points == day_of(calm, index).why.base.points
        assert [reason.kind for reason in item.why.reasons] == ["snow_total"]
        assert item.why.total() == round(100 * item.p_no_school)
    kept = file(
        built, highs(dict.fromkeys(EVERYBODY, 41)), adjust=True, forecasts=Forecasts(), last=made,
        now=LATER,
    )  # fmt: skip
    for index in raised:
        assert day_of(kept, index).p_no_school == day_of(made, index).p_no_school
        assert day_of(kept, index).why.base == day_of(made, index).why.base


def classed(config: PredictConfig) -> ServeModel:
    anchor = an.fit(
        an.AnchorSettings.of(config), Exposure((), {}, {}, {}, {}, {}), an.NO_LABELS, {}
    )
    return build_model(world.directory(), world.model(), config, lambda _x, _y: None, anchor=anchor)


def test_an_alert_day_starts_no_lower_than_the_larger_of_the_two_numbers() -> None:
    """Under an advisory right after a winter closing. A state that starts lower is held at
    Missouri's flat 32%, as before: its own number never passes 14%. One at the record's level (here
    the world's Missouri districts, their own alert record off) is held at 49% on a freezing day,
    and at 32% on a warm one or where no high was read."""
    built = classed(ON)
    advisory = classes(*((i, WeatherClass.ADVISORY) for i in EVERYBODY))
    level = float(built.p[1, SITUATION_POSITION["advisory_after"]])
    assert level < 0.32
    flat = StateRecordBase(
        kind="state_record", points=32, state="MO", weather="advisory", floor="day_after"
    )
    cold = file(built, highs(dict.fromkeys(EVERYBODY, 25)), classes=advisory)
    assert day_of(cold, 1).p_no_school == 0.49
    assert day_of(cold, 1).why.base == AfterHighBase(
        kind="after_high", points=49, high=25, weather="advisory"
    )
    assert day_of(cold, 0).why.base == flat.model_copy(update={"borrowed": True})
    for read in (highs(dict.fromkeys(EVERYBODY, 45)), Highs()):
        assert day_of(file(built, read, classes=advisory), 1).why.base == flat
    # From one floor to the other: a rule's step, no "Up from 32%"; under it, the weather's.
    warm = file(built, highs(dict.fromkeys(EVERYBODY, 45)), classes=advisory)
    step = file(built, highs(dict.fromkeys(EVERYBODY, 25)), classes=advisory, last=warm, now=LATER)
    assert day_of(step, 1).previous is None
    eased = file(built, highs(dict.fromkeys(EVERYBODY, 34)), classes=advisory, last=cold, now=LATER)
    assert (day_of(eased, 1).p_no_school, day_of(eased, 1).previous is not None) == (0.4, True)
    # A warning day over both numbers keeps its class's chance.
    warned = classes(*((i, WeatherClass.SNOW_WARNING) for i in EVERYBODY))
    hard = day_of(file(built, highs(dict.fromkeys(EVERYBODY, 45)), classes=warned), 1)
    if hard.p_no_school > 0.32:
        assert isinstance(hard.why.base, ClassBase)


def test_kentucky_takes_missouri_s_level_and_nothing_else_moves(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """SYNTHETIC world, its first district's LEAID made a Kentucky one (21...). At the record's
    level it says what a Missouri district says on the same day: on a day with no alert, at each
    high and with none read; its snow raises it from there under its own advisory day; its alert day
    is held at the larger of the flat 32% (lent, Missouri's record) and the high's number. Every
    other district's day and every private school's is the same whatever Kentucky's level is."""
    monkeypatch.setattr(world, "DISTRICTS", ("2100004", *world.DISTRICTS[1:]))
    monkeypatch.setitem(world.ZONES, "2100004", world.ZONES["2000004"])
    both = world.day_after_high(world.CONFIG, "mo", "ky")
    advisory = classes(*((i, WeatherClass.ADVISORY) for i in EVERYBODY))
    snowy = Forecasts({WEDNESDAY: {i: forecast(8.0) for i in EVERYBODY}})
    for make in (model, classed, adjusting):
        full, lower = make(both), make(ON)
        assert full.after_high is not None
        assert full.after_high.less[0] == 0
        for high in (25, 38, 52, None):
            read = Highs() if high is None else highs(dict.fromkeys(EVERYBODY, high))
            for given in (
                {},
                {"classes": advisory},
                {"adjust": True, "forecasts": snowy},
                {"adjust": True, "forecasts": snowy, "classes": advisory},
            ):
                if "adjust" in given and make is not adjusting:
                    continue
                one, other = file(full, read, **given), file(lower, read, **given)
                assert one.districts[1:] == other.districts[1:]
                assert one.districts[0].days[1] == other.districts[0].days[1]
                assert (one.schools, one.outlooks) == (other.schools, other.outlooks)
                here, missouri = day_of(one, 0), day_of(one, 1)
                if not given:
                    assert here.why.base == missouri.why.base
                    assert here.p_no_school == missouri.p_no_school
                assert here.p_no_school >= day_of(other, 0).p_no_school
                if "classes" in given:
                    found = full.after_high.start(0, high)
                    assert found is not None
                    start = percent(found.p)
                    held = 32 if high is None else max(32, start)
                    assert percent(here.p_no_school) >= held
                    if isinstance(here.why.base, AfterHighBase):
                        assert (here.why.base.points, here.why.base.weather) == (held, "advisory")
                        assert not here.why.base.lower
                    if isinstance(here.why.base, StateRecordBase):
                        assert here.why.base.borrowed


# --- what January's judging may change ----------------------------------------------------------

type January = tuple[tuple[Literal["mo", "ky", "wv", "nm"], ...], float, float | Literal["flat"]]
"""``full``, ``lower`` and ``mo_ky``."""
RECORD = [8, 11, 15, 18, 21, 24, 28, 32, 36, 40, 44, 49, 32]
"""The chances at :data:`~snowlight.predict.after_high.SHOWN` and with no high read, at the record's
level, ..."""
LESS = {
    0.9: [3, 5, 7, 8, 10, 11, 13, 16, 18, 21, 25, 28, 16],
    1.75: [1, 2, 3, 4, 4, 5, 6, 7, 9, 10, 12, 14, 8],
    3.0: [1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 4, 5, 2],
}
"""... and that much lower."""
JANUARY: tuple[tuple[January, tuple[list[int], list[int], list[int], list[int]]], ...] = (
    # Missouri; Kentucky; West Virginia and New Mexico; Ohio and a district in no state.
    ((("mo", "ky"), 1.75, 0), (RECORD, RECORD, LESS[1.75], LESS[1.75])),
    ((("mo", "ky", "wv", "nm"), 1.75, 0), (RECORD, RECORD, RECORD, LESS[1.75])),
    ((("mo", "ky"), 3.0, 0), (RECORD, RECORD, LESS[3.0], LESS[3.0])),
    ((("mo", "ky"), 0.9, 0), (RECORD, RECORD, LESS[0.9], LESS[0.9])),
    ((("mo", "ky"), 1.75, 0.9), (LESS[0.9], LESS[0.9], LESS[1.75], LESS[1.75])),
    ((("mo", "ky"), 0.9, 0.9), (LESS[0.9], LESS[0.9], LESS[0.9], LESS[0.9])),
    ((("mo", "ky", "wv", "nm"), 3.0, 0.9), (LESS[0.9], LESS[0.9], RECORD, LESS[3.0])),
    ((("mo", "ky"), 1.75, "flat"), ([32] * 13, [32] * 13, LESS[1.75], LESS[1.75])),
    ((("mo", "ky", "wv", "nm"), 0.9, "flat"), ([32] * 13, [32] * 13, RECORD, LESS[0.9])),
    # A Kentucky that is not in full goes with the other states, whatever mo_ky says.
    ((("mo",), 1.75, "flat"), ([32] * 13, LESS[1.75], LESS[1.75], LESS[1.75])),
    ((("mo",), 1.75, 0.9), (LESS[0.9], LESS[1.75], LESS[1.75], LESS[1.75])),
)
STATES = ("2100004", "5400004", "3500004", "3900004", "5900004")
"""SYNTHETIC LEAIDs: Kentucky, West Virginia, New Mexico, Ohio, and one that names no state."""


def january(setting: January, lent: world.Lent = "alert_days") -> PredictConfig:
    full, lower, mo_ky = setting
    made = world.day_after_high(world.CONFIG, *full, lower=lower, mo_ky=mo_ky)
    return made.model_copy(update={"model": made.model.model_copy(update={"day_after_lent": lent})})


@pytest.mark.parametrize(
    ("setting", "chances"), JANUARY, ids=[str(setting) for setting, _ in JANUARY]
)
def test_january_s_changes_are_lines_of_the_config(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    setting: January,
    chances: tuple[list[int], ...],
) -> None:
    """Each setting loads from the file with those lines alone turned, and a pass says its numbers
    in the states it names and in no other: on a day with no alert, at each high and with none
    read, with no "Up from" on the first file after the turn."""
    full, lower, mo_ky = setting
    text = CONFIG_PATH.read_text()
    said = f'"{mo_ky}"' if isinstance(mo_ky, str) else f"{mo_ky}"
    for key, value in (("full", f"[{', '.join(full)}]"), ("lower", f"{lower}"), ("mo_ky", said)):
        line = re.compile(rf"^    {key}: (?:\[[a-z, ]+\]|[\d.]+|\"?flat\"?)(.*)$", re.MULTILINE)
        assert len(line.findall(text)) == 1
        text = line.sub(rf"    {key}: {value}\1", text)
    path = tmp_path / "predict.yaml"
    path.write_text(text)
    assert PredictConfig.load(path).model.day_after_high == settings().model_copy(
        update={"full": full, "lower": lower, "mo_ky": mo_ky}
    )
    missouri, *others = chances
    for leaid, want in zip(
        STATES, (others[0], others[1], others[1], others[2], others[2]), strict=True
    ):
        monkeypatch.setattr(world, "DISTRICTS", (leaid, *DISTRICTS[1:]))
        monkeypatch.setitem(world.ZONES, leaid, world.ZONES["2000004"])
        built, before = model(january(setting)), model(january(JANUARY[0][0]))
        for high, mine, theirs in zip((*after_high.SHOWN, None), want, missouri, strict=True):
            read = Highs() if high is None else highs(dict.fromkeys(EVERYBODY, high))
            old = file(before, read)
            made = file(built, read, last=old, now=LATER)
            here = [day_of(made, i) for i in range(4)]
            assert [percent(item.p_no_school) for item in here] == [mine, theirs, theirs, theirs]
            assert all(item.previous is None for item in here)
            assert (made.schools, made.outlooks) == (
                (then := file(before, read, last=old, now=LATER)).schools,
                then.outlooks,
            )
            assert made.districts[0].days[1] == then.districts[0].days[1]


def test_a_state_back_at_the_flat_number_says_whose_it_is(monkeypatch: pytest.MonkeyPatch) -> None:
    """``mo_ky: "flat"``: Missouri's and Kentucky's days are the ones the forecast high's switch
    being off with the number lent (``day_after_lent: "on"``) gave them, to the field, with an alert
    and with none, whatever ``day_after_lent`` says now; and every other state's are the rule's."""
    monkeypatch.setattr(world, "DISTRICTS", ("2100004", *DISTRICTS[1:]))
    monkeypatch.setitem(world.ZONES, "2100004", world.ZONES["2000004"])
    advisory = classes(*((i, WeatherClass.ADVISORY) for i in EVERYBODY))
    snowy = Forecasts({WEDNESDAY: {i: forecast(8.0) for i in EVERYBODY}})
    lents: tuple[world.Lent, ...] = ("alert_days", "on", "off")
    for make in (classed, adjusting):
        was = make(world.day_after_lent(world.CONFIG, "on"))
        for lent in lents:
            flat = make(january((("mo", "ky"), 1.75, "flat"), lent))
            rule = make(january((("mo", "ky"), 1.75, 0), lent))
            for high in (25, 38, 52):
                read = highs(dict.fromkeys(EVERYBODY, high))
                for given in (
                    {},
                    {"classes": advisory},
                    {"adjust": True, "forecasts": snowy},
                    {"adjust": True, "forecasts": snowy, "classes": advisory},
                ):
                    if "adjust" in given and make is not adjusting:
                        continue
                    now, old = file(flat, read, **given), file(was, read, **given)
                    assert now.districts[:4] == old.districts[:4]
                    assert now.districts[4] == file(rule, read, **given).districts[4]
    built = model(january((("mo", "ky"), 1.75, "flat")))
    calm = file(built, highs(dict.fromkeys(EVERYBODY, 25)))
    assert day_of(calm, 0).why.base == StateRecordBase(
        kind="state_record", points=32, state="MO", borrowed=True
    )


def test_a_lowered_missouri_is_held_at_the_flat_number_on_an_alert_day() -> None:
    """``mo_ky: 0.9`` says at most 28%, under the 32% that holds an alert day up in every state; one
    so little lower that it still says more than 32% on a freezing day holds it there, and the base
    says that it starts lower than the record."""
    advisory = classes(*((i, WeatherClass.ADVISORY) for i in EVERYBODY))
    read = highs(dict.fromkeys(EVERYBODY, 25))
    eased = file(classed(january((("mo",), 1.75, 0.9))), read, classes=advisory)
    assert day_of(eased, 1).why.base == StateRecordBase(
        kind="state_record", points=32, state="MO", weather="advisory", floor="day_after"
    )
    built = classed(january((("mo",), 1.75, 0.5)))
    assert day_of(file(built, read, classes=advisory), 1).why.base == AfterHighBase(
        kind="after_high", points=37, high=25, lower=True, weather="advisory"
    )
    # The frozen record keeps the lowered rule's own chance before rounding.
    item = day_of(file(built, highs({1: 36})), 1)
    k = SITUATION_POSITION["none_after"]
    share, _late = frozen._unrounded(built, 1, k, item, None, set())
    assert share == after_high.level_less(settings(), 36, 0.5)
    assert item.why.base == AfterHighBase(kind="after_high", points=22, high=36, lower=True)


def test_the_drill_s_day_after_starts_where_missouri_s_does() -> None:
    cases: tuple[tuple[January, tuple[int, str, str]], ...] = (
        ((("mo", "ky"), 1.75, 0), (40, "after_high", "a high of 34 F")),
        ((("mo", "ky"), 1.75, 0.9), (21, "after_high", "a high of 34 F")),
        ((("mo", "ky"), 1.75, "flat"), (32, "state_record", "Missouri's record")),
    )
    for setting, start in cases:
        assert drill._day_after_start(january(setting)) == start


def test_the_command_says_what_missouri_and_kentucky_start_at() -> None:
    found = after_high.count(_rows(), 45, 32, 0.32)
    for mo_ky, line in (
        (0, None),
        (0.9, "  but 0.9 lower in mo, ky: 45 F"),
        ("flat", "  but in mo, ky the flat number, whatever the high"),
    ):
        ruled = settings().model_copy(update={"full": ("mo", "ky"), "mo_ky": mo_ky})
        said = after_high.lines(found, ruled, "0" * 64)
        assert [text for text in said if text.startswith("  but")] == (
            [] if line is None else [next(text for text in said if text.startswith(line))]
        )


# --- the record and the file --------------------------------------------------------------------


def test_the_frozen_record_keeps_the_rule_s_unrounded_chance() -> None:
    built = model()
    rule = built.after_high
    assert rule is not None
    item = day_of(file(built, highs({0: 36, 1: 36})), 1)
    k = SITUATION_POSITION["none_after"]
    share, late = frozen._unrounded(built, 1, k, item, None, set())
    start = rule.start(1, 36)
    assert start is not None
    assert share == start.level
    assert share == pytest.approx(0.3155, abs=5e-4)
    assert late == (1.0 - item.p_no_school) * rule.q_rate[1]
    # An alert day held up by it: the rule's chance, and its own class's late starts.
    built = classed(ON)
    held = file(built, highs({1: 25}), classes=classes((1, WeatherClass.ADVISORY)))
    k = SITUATION_POSITION["advisory_after"]
    share, late = frozen._unrounded(built, 1, k, day_of(held, 1), None, set())
    assert built.after_high is not None
    held_at = built.after_high.start(1, 25)
    assert held_at is not None
    assert share == held_at.level
    assert late == pytest.approx((1.0 - 0.49) * float(built.q_rate[1, k]))


def test_the_base_names_an_alert_day_s_alert_and_refuses_what_it_cannot_be() -> None:
    warned = after_high_base(Situation(WeatherClass.ICE), 0.49, 25, lower=False)
    assert (warned.alert, warned.weather) == ("ice_storm_warning", None)
    coded = after_high_base(Situation(WeatherClass.LAKE_SNOW), 0.49, 25, lower=False)
    assert (coded.alert, coded.weather) == (None, "lake_snow")
    for wrong, says in (
        ({"alert": "ice_storm_warning", "weather": "advisory"}, "not both"),
        ({"alert": "winter_weather_advisory"}, "alert"),
        ({"high": None, "weather": "advisory"}, "raises no alert day"),
        ({"high": 200}, "high"),
    ):
        with pytest.raises(ValidationError, match=says):
            AfterHighBase.model_validate({"kind": "after_high", "points": 49, "high": 25, **wrong})
