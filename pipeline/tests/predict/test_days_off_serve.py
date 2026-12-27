"""A storm over the days off, served in Missouri behind its switch (config ``model.days_off``,
:mod:`snowlight.predict.days_off`): with the switch off every file is the one with no such record at
all; on, the first school day back starts at the record's share, in Missouri alone. SYNTHETIC world:
districts 1 to 3 are in Missouri (LEAIDs 29...), district 0 in Kansas, district 4 in Utah."""

import json
from collections.abc import Callable, Sequence
from dataclasses import replace
from datetime import date, timedelta
from typing import Any

import numpy as np
import pytest
from pydantic import ValidationError

from predict import world
from predict.test_forecast_adjust import NATION, forecast
from predict.test_publish import MemoryHost, make_pass
from snowlight.predict import anchor as an
from snowlight.predict import cli, frozen
from snowlight.predict import forecast_adjust as fa
from snowlight.predict.config import PIPELINE_ROOT, PredictConfig
from snowlight.predict.exposure import Exposure
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.serve import (
    SITUATION_POSITION,
    ServeModel,
    build_model,
    days_off_records,
    forecast_file,
)
from snowlight.predict.share import points_of, say, says_true
from snowlight.predict.situations import Situation, WeatherClass
from snowlight.predict.why import DAYS_OFF_STORM, days_off_base
from snowlight.schemas.predictions import (
    AfterHighBase,
    DaysOffBase,
    Forecast,
    PredictionsFile,
)
from snowlight.sources.nws.alerts import parse_active

COMMITTED = PredictConfig.load()
RECORD = COMMITTED.model.days_off["mo"]
RULED = world.day_after_high(COMMITTED, "mo", "ky")
"""The committed config with the day after a closing as ruled on Dec 25, 2026, whatever January
makes of it (``model.day_after_high``): the tests that read such a day name its numbers here."""
MISSOURI = (1, 2, 3)
FRIDAY = date(2027, 1, 8)
SATURDAY, SUNDAY, MONDAY = (FRIDAY + timedelta(days=n) for n in (1, 2, 3))
KING = date(2027, 1, 18)
NONE = SITUATION_POSITION["none"]

type Storms = Callable[[date], Sequence[WeatherClass | None]]


def switched(to: str, config: PredictConfig = world.CONFIG) -> PredictConfig:
    """``config`` with Missouri's switch at ``to``."""
    block = {"mo": RECORD.model_copy(update={"serve": to})}
    return config.model_copy(update={"model": config.model.model_copy(update={"days_off": block})})


def without(config: PredictConfig = world.CONFIG) -> PredictConfig:
    """``config`` with no record of the days off at all."""
    return config.model_copy(update={"model": config.model.model_copy(update={"days_off": {}})})


def following(config: PredictConfig) -> ServeModel:
    """The world's model at ``config`` with the forecast on its days, the snow of a no-alert day
    too, by the committed settings on a national climate."""
    anchor = an.fit(
        an.AnchorSettings.of(COMMITTED), Exposure((), {}, {}, {}, {}, {}), an.NO_LABELS, {}
    )
    settings = replace(fa.AdjustSettings.of(COMMITTED), timing_bus=False)
    anchor = replace(anchor, climate=NATION, adjust=settings)
    return build_model(world.directory(), world.model(), config, lambda _x, _y: None, anchor=anchor)


def built(config: PredictConfig) -> ServeModel:
    return build_model(world.directory(), world.model(), config, lambda _lon, _lat: None)


def everywhere(storm: WeatherClass | None) -> Storms:
    """``storm`` over the days off before Monday Jan 11, 2027, at every district."""
    return lambda day: [storm if day == MONDAY else None] * len(world.DISTRICTS)


def made(  # noqa: PLR0913 - the model and what a test may swap
    model: ServeModel,
    storms: Storms | None,
    *,
    today: WeatherClass = WeatherClass.NONE,
    days: tuple[date, date] = (SUNDAY, MONDAY),
    closed: Callable[[date], frozenset[int]] = lambda _d: frozenset(),
    alerted: Callable[[date], frozenset[int]] = lambda _d: frozenset(),
    last: PredictionsFile | None = None,
    at: str = "2027-01-10T20:00:00",
    forecasts: Forecasts | None = None,
) -> PredictionsFile:
    classes = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)
    classes[:, 1] = int(today)
    assert model.private is not None
    schools = np.zeros((len(model.private), 2), dtype=np.int64)
    schools[:, 1] = int(today)
    more: dict[str, Any] = {} if forecasts is None else {"forecasts": forecasts, "adjust": True}
    return forecast_file(
        model, classes, days, world.utc(at), closed_on=closed, closed_alerted=alerted,
        last=last, private_classes=schools, storms_off=storms, **more,
    )  # fmt: skip


def day_of(file: PredictionsFile, index: int, d: int = 1) -> Forecast:
    item = file.districts[index].days[d]
    assert isinstance(item, Forecast)
    return item


def test_the_record_is_the_state_test_s_and_ships_switched_off() -> None:
    """The counts and the histories' SHA-256 are the ones counted in
    ``data/predict/state-test.json`` (``predict state-test-levels --check``), and the committed
    switch is off."""
    counted = json.loads((PIPELINE_ROOT / "data/predict/state-test.json").read_bytes())
    levels = counted["levels"]
    for group, record in (("off_advisory", RECORD.advisory), ("off_warning", RECORD.warning)):
        assert (record.closed, record.days) == (levels[group]["closed"], levels[group]["days"])
    assert counted["missouri_files"]["weather.parquet"] == RECORD.weather_sha256
    assert counted["missouri_files"]["weather-off.parquet"] == RECORD.weather_off_sha256
    assert list(COMMITTED.model.days_off) == ["mo"]
    # Where the switch is, nothing here says: turning it is one line of one file.
    assert RECORD.serve in ("off", "on")
    assert built(switched("off")).days_off_record == {}
    with pytest.raises(ValidationError):  # a bare off in YAML is false: refused, never "off"
        type(RECORD).model_validate({**RECORD.model_dump(), "serve": False})


def test_switched_off_every_file_is_the_one_with_no_such_record() -> None:
    """SYNTHETIC: a storm warning over the weekend, known at every district. Byte for byte the
    file made with no record of the days off in the config, and with nothing read of them."""
    off, bare = built(switched("off")), built(without())
    for today in (WeatherClass.NONE, WeatherClass.ADVISORY):
        plain = made(bare, None, today=today).to_json_bytes()
        assert made(off, everywhere(WeatherClass.SNOW_WARNING), today=today).to_json_bytes() == (
            plain
        )
        assert b"days_off" not in plain


@pytest.mark.parametrize(
    ("storm", "points"),
    [
        (WeatherClass.ADVISORY, 21),
        (WeatherClass.SNOW_WARNING, 42),
        (WeatherClass.ICE, 42),
        (WeatherClass.BLIZZARD, 42),
    ],
)
def test_switched_on_missouri_s_first_day_back_starts_at_the_record(
    storm: WeatherClass, points: int
) -> None:
    off, on = built(switched("off")), built(switched("on"))
    before, after = made(off, everywhere(storm)), made(on, everywhere(storm))
    for i in MISSOURI:
        item = day_of(after, i)
        assert round(item.p_no_school * 100) == item.why.total() == points
        assert item.why.base == DaysOffBase(
            kind="days_off", points=points, state="MO", storm=DAYS_OFF_STORM[storm]
        )
        assert item.p_no_school + item.p_delay <= 1
        assert (item.reasons, item.previous, item.record) == ((), None, None)
        assert item != day_of(before, i)
    # Kansas and Utah, and every private school, read what they read.
    for i in (0, 4):
        assert after.districts[i] == before.districts[i]
    assert (after.schools, after.outlooks) == (before.schools, before.outlooks)
    # Today, a Sunday, has no chance in either.
    assert after.districts[1].days[0] == before.districts[1].days[0]


def test_the_rule_stays_out_where_the_record_counts_nothing() -> None:
    """Only a weekend that had an advisory or a storm warning at its strongest, known for every
    day of it: never a cold, lake effect snow or tropical one, never none, never one not known."""
    off, on = built(switched("off")), built(switched("on"))
    for storm in (
        None, WeatherClass.NONE, WeatherClass.TROPICAL, WeatherClass.COLD, WeatherClass.LAKE_SNOW,
    ):  # fmt: skip
        assert made(on, everywhere(storm)).to_json_bytes() == (
            made(off, everywhere(storm)).to_json_bytes()
        )
    # A storm still on at 9 AM Monday: the day has a class of its own, and keeps its chance.
    for today in (WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING, WeatherClass.COLD):
        assert made(on, everywhere(WeatherClass.SNOW_WARNING), today=today).to_json_bytes() == (
            made(off, everywhere(WeatherClass.SNOW_WARNING), today=today).to_json_bytes()
        )


def test_a_district_closed_the_school_day_before_keeps_the_day_after_s_rule() -> None:
    """SYNTHETIC: Friday closed under a winter alert at district 1, and for weather with no alert
    at district 2. The first takes the forecast high's day after, the second the chain's day after,
    both as with the switch off; district 3 held school, so it takes the weekend's record."""
    config = world.day_after_high(world.CONFIG, "mo", "ky")
    off, on = built(switched("off", config)), built(switched("on", config))
    closed = {"closed": lambda d: frozenset({1, 2}) if d == FRIDAY else frozenset(),
              "alerted": lambda d: frozenset({1}) if d == FRIDAY else frozenset()}  # fmt: skip
    before = made(off, everywhere(WeatherClass.SNOW_WARNING), **closed)  # type: ignore[arg-type]
    after = made(on, everywhere(WeatherClass.SNOW_WARNING), **closed)  # type: ignore[arg-type]
    assert isinstance(day_of(after, 1).why.base, AfterHighBase)
    assert after.districts[:3] == before.districts[:3]
    assert isinstance(day_of(after, 3).why.base, DaysOffBase)


def test_the_tuesday_after_a_holiday_monday_takes_it_and_the_holiday_never_does() -> None:
    """SYNTHETIC: a storm over the weekend of Martin Luther King Jr. Day, which the site gives a
    chance and the record has off. A district said closed on the Monday is out: it closed."""
    off, on = built(switched("off")), built(switched("on"))
    tuesday = KING + timedelta(days=1)
    asked: list[date] = []

    def storms(day: date) -> list[WeatherClass | None]:
        asked.append(day)
        found = WeatherClass.ADVISORY if day == tuesday else None
        return [found] * len(world.DISTRICTS)

    how: dict[str, Any] = {"days": (KING, tuesday), "at": "2027-01-18T20:00:00"}
    how["closed"] = lambda d: frozenset({2}) if d == KING else frozenset()
    before, after = made(off, storms, **how), made(on, storms, **how)
    assert asked == [KING, tuesday]  # with the switch off nothing asks
    for i in (1, 3):
        assert day_of(after, i).p_no_school == 0.21
        assert after.districts[i].days[0] == before.districts[i].days[0]
    assert after.districts[2] == before.districts[2]


def test_the_forecast_s_snow_raises_the_record_s_day_as_it_does_the_day_after() -> None:
    """With the forecast's adjustment on: no snow leaves the record's share, much snow raises it
    with its line, under the advisory day's cap, and never under what the day reads switched off."""
    off, on = following(switched("off", RULED)), following(switched("on", RULED))
    seen: set[int] = set()
    for snow in (0.0, 3.0, 6.0, 10.0, 20.0):
        read = Forecasts({MONDAY: {i: forecast(snow) for i in range(len(world.DISTRICTS))}})
        before = made(off, everywhere(WeatherClass.ADVISORY), forecasts=read)
        after = made(on, everywhere(WeatherClass.ADVISORY), forecasts=read)
        # The day after a closing, which has the same steps on its own record's share.
        same = made(
            on, None, forecasts=read,
            closed=lambda _d: frozenset({3}), alerted=lambda _d: frozenset({3}),
        )  # fmt: skip
        item, plain, closed = day_of(after, 3), day_of(before, 3), day_of(same, 3)
        assert item.why.base.points == 21
        assert item.why.total() == round(item.p_no_school * 100) >= 21
        assert item.p_no_school >= plain.p_no_school
        assert item.p_no_school <= closed.p_no_school
        assert {line.kind for line in item.why.reasons} <= {
            line.kind for line in closed.why.reasons
        } | {line.kind for line in plain.why.reasons}
        seen.add(item.why.total())
        # The last file's raise is kept where a pass reads no forecast.
        kept = made(
            on, everywhere(WeatherClass.ADVISORY), forecasts=Forecasts(), last=after,
            at="2027-01-10T20:20:00",
        )  # fmt: skip
        assert day_of(kept, 3).p_no_school == item.p_no_school
    assert min(seen) == 21
    assert len(seen) > 1


def test_the_record_coming_or_going_makes_no_new_previous_chance() -> None:
    off, on = built(switched("off")), built(switched("on"))
    storms = everywhere(WeatherClass.SNOW_WARNING)
    first = made(off, storms)
    flipped = made(on, storms, last=first, at="2027-01-10T21:00:00")
    assert day_of(flipped, 1).p_no_school == 0.42
    assert day_of(flipped, 1).previous is None
    back = made(off, storms, last=flipped, at="2027-01-10T22:00:00")
    assert day_of(back, 1).p_no_school == day_of(first, 1).p_no_school
    assert day_of(back, 1).previous is None
    # An alert that comes for Monday is weather: the chance says what it was.
    warned = made(
        on, storms, last=flipped, at="2027-01-10T22:00:00", today=WeatherClass.SNOW_WARNING
    )
    previous = day_of(warned, 1).previous
    assert previous is not None
    assert previous.p_no_school == 0.42


def test_the_frozen_record_keeps_the_record_s_share_before_rounding() -> None:
    on = built(switched("on"))
    for storm, record in (
        (WeatherClass.ADVISORY, RECORD.advisory), (WeatherClass.ICE, RECORD.warning),
    ):  # fmt: skip
        item = day_of(made(on, everywhere(storm)), 3)
        found = frozen._unrounded(on, 3, NONE, item, None, set())
        assert found == (record.level, (1.0 - item.p_no_school) * float(on.q_rate[3, NONE]))


def test_only_a_state_s_own_districts_take_its_record() -> None:
    """The record is never lent, unlike the day after's: another state's district, or one whose
    LEAID names no state, has none."""
    deployed = ("2900001", "2000004", "3900007", "5900008")
    settings = world.model().settings
    found = days_off_records(deployed, np.full(4, 0.02), switched("on"), settings)
    assert list(found) == [0]
    assert {cell.p for cell in found[0].values()} == {0.21, 0.42}
    assert days_off_records(deployed, np.full(4, 0.02), switched("off"), settings) == {}
    assert days_off_records(deployed, np.full(4, 0.02), without(), settings) == {}


def test_a_days_off_base_is_a_calm_day_s_that_follows_no_closing() -> None:
    base = days_off_base(Situation(WeatherClass.NONE), 0.21, "MO", "advisory")
    assert base == DaysOffBase(kind="days_off", points=21, state="MO", storm="advisory")
    for day in (Situation(WeatherClass.NONE, after=True), Situation(WeatherClass.ADVISORY)):
        with pytest.raises(ValueError, match="only a day with no alert"):
            days_off_base(day, 0.21, "MO", "advisory")


# --- the whole pass ------------------------------------------------------------------------------


def _weekend(host: MemoryHost, config: PredictConfig, *, lose: bool = False) -> cli.Pass:
    """SYNTHETIC: passes on Friday and Saturday evening, then on Sunday, with a winter storm
    warning from Saturday to Sunday evening. ``lose``: Sunday's pass starts from a lost state."""
    storm = world.feature(
        "/O.NEW.KEAX.WS.W.0004.270109T1200Z-270111T0000Z/", ("MOZ028",),
        sent="2027-01-08T18:00:00+00:00", onset="2027-01-09T12:00:00+00:00",
        ends="2027-01-11T00:00:00+00:00",
    )  # fmt: skip
    run: cli.Pass | None = None
    for at in ("2027-01-09T02:50:00", "2027-01-10T02:50:00", "2027-01-10T18:00:00"):
        now = world.utc(at)
        alerts = parse_active(world.feed_bytes([storm], now.isoformat()))
        fresh = make_pass(host, directory=world.directory(), alerts=alerts, now=now, config=config)
        if run is not None and not (lose and at == "2027-01-10T18:00:00"):
            fresh.state = run.state
        assert cli.one_pass(fresh) == 0
        run = fresh
    assert run is not None
    return run


def test_the_pass_remembers_the_weekend_s_storm(capsys: pytest.CaptureFixture[str]) -> None:
    """Three real passes: Monday is the calm day's chance with the switch off, 42% in Missouri with
    it on, and the calm day's again where the state was lost on Sunday. The log counts them."""
    key = "v1/predictions/latest.json"
    files: dict[str, PredictionsFile] = {}
    raw: dict[str, bytes] = {}
    said: dict[str, str] = {}
    for name, config in (("bare", without()), ("off", switched("off")), ("on", switched("on"))):
        host = MemoryHost()
        run = _weekend(host, config)
        raw[name] = host.files[key]
        files[name] = PredictionsFile.from_json_bytes(raw[name])
        said[name] = capsys.readouterr().out
        assert list(run.state.days_off) == ["2027-01-09", "2027-01-10"]
    assert raw["off"] == raw["bare"]
    host = MemoryHost()
    _weekend(host, switched("on"), lose=True)
    lost = PredictionsFile.from_json_bytes(host.files[key])
    assert files["on"].days == (SUNDAY, MONDAY)
    for i in MISSOURI:
        assert day_of(files["on"], i).p_no_school == 0.42
        assert day_of(files["off"], i).p_no_school == day_of(lost, i).p_no_school < 0.1
    for i in (0, 4):
        assert files["on"].districts[i] == files["off"].districts[i]
    assert "3 from a state's record of a storm over the days off" in said["on"]
    assert "storm over the days off" not in said["off"] + said["bare"]


def test_the_words_are_true_of_the_counts_they_come_from() -> None:
    almost = COMMITTED.model.almost_share
    said = {}
    for name, count in (("advisory", RECORD.advisory), ("warning", RECORD.warning)):
        closed, days = np.array([float(count.closed)]), np.array([float(count.days)])
        points = points_of(closed / days)
        assert says_true(points, closed, days, almost).all(), name
        said[name] = (int(points[0]), say(int(points[0])))
    # As web/src/tests/copy-chance.test.ts words them.
    assert said == {"advisory": (21, "more than 1 in 5"), "warning": (42, "more than 2 in 5")}
