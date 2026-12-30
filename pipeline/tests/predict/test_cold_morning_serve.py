"""A very cold morning with no cold warning out as the pass serves it (snowlight.predict.serve,
``_or_very_cold``): the greater of its chance and every other rule's, what its base says, when it
says what the chance was, a private school's, and the file's room. SYNTHETIC alerts, forecasts and
counts only (the test world's)."""

import json
from collections.abc import Collection, Mapping
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Final

import pytest

from predict import test_forecast_adjust as fa_test
from predict import world
from predict.test_alert_from import by_school
from predict.test_cold_days import (
    KANSAS,
    KEY,
    MODEL,
    TUE,
    TUESDAY_EVENING,
    UTAH,
    WED,
    alert,
    cold_pass,
    day_of,
    percent,
    served,
)
from predict.test_cold_morning import config
from predict.test_cold_spell import KNOWN, MISSOURI, cold_advisories
from predict.test_frozen import Clock
from predict.test_publish import MemoryHost
from snowlight.predict import cli, cold_days, cold_places, learn, serve
from snowlight.predict.config import PredictConfig
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.opens import SaidOpen
from snowlight.predict.pool import publish_rates
from snowlight.predict.publish import State
from snowlight.predict.why import WEATHER_NAME
from snowlight.schemas.predictions import (
    MAX_OUTLOOKS,
    ColdMorningBase,
    ColdStartBase,
    Forecast,
    PredictionsFile,
)
from snowlight.schemas.vocab import Reason, Status
from snowlight.sources.nws.alerts import ActiveFeed, parse_active

ON: Final = config()
OFF: Final = config(serve="off")
SCHOOLS: Final = {7: KANSAS, 8: KANSAS, 9: UTAH}
"""The private schools (by place in the directory) and a public district they stand near."""


@pytest.fixture(autouse=True)
def counts(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cold_places, "load", lambda: KNOWN)


def feed(now: datetime, *codes: tuple[str, str], advisory: Collection[str] = ()) -> ActiveFeed:
    features = [alert(code.removesuffix("-"), zone, 1) for code, zone in codes]
    for (code, _zone), item in zip(codes, features, strict=True):
        if code.endswith("-"):  # taken back
            vtec = item["properties"]["parameters"]["VTEC"]
            vtec[0] = vtec[0].replace("O.NEW", "O.CAN")
            item["properties"]["messageType"] = "Update"
    at = (now - timedelta(minutes=5)).isoformat()
    return parse_active(world.feed_bytes([*features, *cold_advisories(advisory)], at))


class Evening:
    """Passes of one evening on one host, each with its own alerts and forecast."""

    def __init__(
        self,
        config: PredictConfig = ON,
        at: str = TUESDAY_EVENING,
        state: State | None = None,
        folder: Path | None = None,
    ) -> None:
        self.host, self.clock = MemoryHost(), Clock(at)
        self.run = cold_pass(self.host, self.clock, config=config, state=state, folder=folder)

    def __call__(
        self,
        *codes: tuple[str, str],
        at: str | None = None,
        feels: int | Mapping[int, int] | None = -14,
        snow: float = 0.0,
        advisory: Collection[str] = (),
        config: PredictConfig | None = None,
    ) -> PredictionsFile:
        if at is not None:
            self.clock.to(at)
        if config is not None:
            self.run.config = config
        by = feels if isinstance(feels, Mapping) else dict.fromkeys(range(5), feels)
        read = {i: replace(fa_test.forecast(snow), feels=x) for i, x in by.items() if x is not None}
        self.run.forecast = lambda _m, days, _n: Forecasts(
            dict.fromkeys(days, read) if read else {}
        )
        self.run.alerts = lambda: (feed(self.clock(), *codes, advisory=advisory), True)
        assert cli.one_pass(self.run) == 0
        return served(self.host)


def base_of(made: PredictionsFile, index: int) -> ColdMorningBase:
    base = day_of(made, index, WED).why.base
    assert isinstance(base, ColdMorningBase)
    return base


def told(made: PredictionsFile, index: int) -> dict[str, object]:
    return base_of(made, index).model_dump(exclude_defaults=True, exclude={"kind"})


def private_day(made: PredictionsFile, school: int) -> Forecast:
    (entry,) = [one for one in made.schools if one.school == school]
    found = made.outlook_of(entry)[made.days.index(WED)]
    assert isinstance(found, Forecast)
    return found


# --- the chance and what its base says ------------------------------------------------------------


def test_a_very_cold_morning_starts_by_the_rule_and_says_what_it_rests_on() -> None:
    made = Evening()(advisory=("UTZ105",))
    assert [percent(made, i, WED) for i in (KANSAS, MISSOURI, UTAH)] == [11, 11, 56]
    assert told(made, UTAH) == {"points": 56, "feels": -14, "often": 1, "out": "advisory"}
    assert told(made, KANSAS) == {"points": 11, "feels": -14, "often": 1}
    assert told(made, MISSOURI) == {"points": 11, "feels": -14, "often": 1, "own": True}
    day = day_of(made, UTAH, WED)
    assert (day.reasons, day.previous, day.why.reasons) == ((), None, ())
    # The late start is the same share of the days with school as without the cold.
    bare = day_of(Evening(OFF)(), UTAH, WED)
    assert day.p_delay == pytest.approx(0.44 * bare.p_delay / (1 - bare.p_no_school), abs=0.011)


def test_an_advisory_and_a_warning_that_reach_a_district_only_together_make_an_advisory_day() -> (
    None
):
    """Missouri's two schools, each in a zone of its own, and both needed."""
    weather = ON.weather.model_copy(update={"covered_share": 1.0})
    evening = Evening(ON.model_copy(update={"weather": weather}))
    evening.run.ugcs = lambda _directory: by_school()
    assert percent(evening(), MISSOURI, WED) == 11
    made = evening(advisory=("MOZ000",), at="2026-01-07T04:07")
    assert percent(made, MISSOURI, WED) == 11
    made = evening(("EC.W", "MOZ001"), advisory=("MOZ000",), at="2026-01-07T04:37")
    assert percent(made, MISSOURI, WED) == 60  # Missouri's number, near Kansas's
    assert told(made, MISSOURI)["out"] == "advisory"


def test_a_mild_morning_and_one_nobody_forecast_keep_their_day() -> None:
    for feels in (6, 30, None):
        assert Evening()(feels=feels).districts == Evening(OFF)(feels=feels).districts


def test_an_advisory_with_the_number_still_at_1_is_named(monkeypatch: pytest.MonkeyPatch) -> None:
    often = replace(KNOWN, counts=dict.fromkeys(world.DISTRICTS, (30.0, 20.0, 9.0)))
    monkeypatch.setattr(cold_places, "load", lambda: often)
    made = Evening()(advisory=("UTZ105",))
    assert told(made, UTAH) == {"points": 1, "feels": -14, "often": 16, "out": "advisory"}
    # With none out such a day reads as it always did.
    assert day_of(made, KANSAS, WED) == day_of(Evening(OFF)(), KANSAS, WED)


def test_the_greater_of_the_two_is_the_day_s_never_the_sum() -> None:
    # Snow raises the day on its own: over the cold's 10% it stays the snow's to the byte.
    for snow in (0.5, 2.0, 4.0, 8.0, 14.0):
        plain, both = Evening(OFF)(snow=snow), Evening()(snow=snow)
        for i in range(5):
            without, now = percent(plain, i, WED), percent(both, i, WED)
            cold = 10 if i == UTAH else 11
            assert now == max(without, cold)
            if without >= cold:
                assert day_of(both, i, WED) == day_of(plain, i, WED)
            else:
                said = base_of(both, i)
                assert said.without == (without if without > 1 else None)
                assert day_of(both, i, WED).why.reasons == ()


def test_under_a_snow_alert_the_greater_start_is_the_day_s_and_names_the_alert() -> None:
    plain = Evening(OFF)(("WW.Y", "UTZ105"))
    without = percent(plain, UTAH, WED)
    assert 11 < without < 56
    # With no cold advisory the snow's number is the greater.
    assert day_of(Evening()(("WW.Y", "UTZ105")), UTAH, WED) == day_of(plain, UTAH, WED)
    made = Evening()(("WW.Y", "UTZ105"), advisory=("UTZ105",))
    assert told(made, UTAH) == {"points": 56, "feels": -14, "often": 1, "weather": "advisory"}
    assert day_of(made, UTAH, WED).reasons == day_of(plain, UTAH, WED).reasons


def test_a_day_that_a_snow_alert_and_the_cold_share_says_what_it_would_be_without() -> None:
    high = config(strength=0.99, common=0.3)  # so that the cold is over an advisory's day
    made = Evening(high)(("WW.Y", "UTZ105"))
    without = percent(Evening(OFF)(("WW.Y", "UTZ105")), UTAH, WED)
    assert told(made, UTAH)["without"] == without
    assert told(made, UTAH)["weather"] == "advisory"


def test_a_cold_warning_day_keeps_its_own_rule_to_the_byte() -> None:
    codes = (("EC.W", "UTZ105"), ("EC.W", "KSZ104"), ("WS.W", "KSZ104"), ("EC.W", "MOZ028"))
    for snow in (0.0, 6.0):
        on, off = Evening()(*codes, snow=snow), Evening(OFF)(*codes, snow=snow)
        assert on == off
        assert isinstance(day_of(on, UTAH, WED).why.base, ColdStartBase)


def test_no_number_falls_whatever_is_out() -> None:
    kinds: tuple[tuple[tuple[str, str], ...], ...] = (
        (), (("WW.Y", "UTZ105"),), (("WS.W", "KSZ104"), ("WW.Y", "MOZ028")), (("EC.W", "UTZ105"),),
    )  # fmt: skip
    risen = 0
    for codes in kinds:
        for feels in (-31, -14, -4, 3, 20):
            for snow in (0.0, 5.0):
                for advisory in ((), ("UTZ105", "KSZ104", "MOZ028")):
                    given: dict[str, Any] = {"feels": feels, "snow": snow, "advisory": advisory}
                    on, off = Evening()(*codes, **given), Evening(OFF)(*codes, **given)
                    for day in on.days:
                        for i in range(5):
                            now, was = percent(on, i, day), percent(off, i, day)
                            assert now >= was
                            risen += now > was
    assert risen > 100


def test_a_school_that_said_it_is_open_reads_1_with_no_word_of_the_cold(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    said = SaidOpen(districts={WED: frozenset({UTAH})}, schools={WED: frozenset({9})})
    monkeypatch.setattr(cli, "_said_open", lambda _run, _model, _now: said)
    on, off = Evening()(advisory=("UTZ105",)), Evening(OFF)(advisory=("UTZ105",))
    assert percent(on, UTAH, WED) == 1
    assert day_of(on, UTAH, WED) == day_of(off, UTAH, WED)
    assert private_day(on, 9) == private_day(off, 9)
    assert percent(on, KANSAS, WED) == 11


def test_the_day_after_a_closing_is_the_greater_of_the_two_with_no_spell() -> None:
    """Tuesday was as cold and Utah's district closed: its spell is over, and so is its word."""
    content = learn.content_key(world.directory())
    everyone = {"content": content, "read": cold_days._hex(range(5), 5), "final": True}
    closed = world.changes_timeline({6: ((360, Status.CLOSED, Reason.EXTREME_COLD),)}, TUE)
    pairs = []
    for config_ in (ON, OFF):
        evening = Evening(config_, state=State(cold_reads={TUE.isoformat(): everyone}))
        key = f"{KEY.split('/', 1)[0]}/live/days/{TUE.isoformat()}.json"
        evening.host.files[key] = closed.to_json_bytes()
        made = evening(advisory=("UTZ105",))
        pairs.append(made)
    on, off = pairs
    assert percent(on, UTAH, WED) == max(56, percent(off, UTAH, WED))
    if percent(on, UTAH, WED) == 56:
        assert "open" not in told(on, UTAH)
    # Kansas had school on that Tuesday: the start is lower, and the day says so.
    assert (told(on, KANSAS)["open"], percent(on, KANSAS, WED)) == (1, 7)


# --- what the chance was --------------------------------------------------------------------------


LATER: Final = "2026-01-07T04:07:00"
LAST: Final = "2026-01-07T04:37:00"


def was(made: PredictionsFile, index: int) -> int | None:
    previous = day_of(made, index, WED).previous
    return None if previous is None else round(100 * previous.p_no_school)


def test_colder_air_and_an_advisory_say_what_the_chance_was() -> None:
    evening = Evening()
    evening(feels=8)
    made = evening(at=LATER)
    assert (percent(made, UTAH, WED), was(made, UTAH)) == (10, 1)
    assert base_of(made, UTAH).out is None
    made = evening(at=LAST, advisory=("UTZ105",))
    assert (percent(made, UTAH, WED), was(made, UTAH)) == (56, 10)
    assert base_of(made, UTAH).out == "new"  # "A cold weather advisory is out now."
    # Both stay while the page shows that chance, and go with it.
    made = evening(at="2026-01-07T05:07:00", advisory=("UTZ105",))
    assert (was(made, UTAH), base_of(made, UTAH).out) == (10, "new")
    made = evening(at="2026-01-07T05:37:00", advisory=("UTZ105",), feels=-7)
    assert (was(made, UTAH), base_of(made, UTAH).out) == (56, "advisory")
    # Warmer air than the rule reads: the day is its old one again, down from there.
    made = evening(at="2026-01-07T06:07:00", feels=12)
    assert (percent(made, UTAH, WED), was(made, UTAH)) == (1, percent_at(-7))


def percent_at(feels: int) -> int:
    return percent(Evening()(feels=feels, advisory=("UTZ105",)), UTAH, WED)


def test_an_advisory_already_out_when_the_air_turns_colder_is_not_new() -> None:
    evening = Evening()
    evening(feels=-4, advisory=("UTZ105",))
    made = evening(at=LATER, feels=-14, advisory=("UTZ105",))
    assert was(made, UTAH) is not None
    assert base_of(made, UTAH).out == "advisory"


def test_a_switch_or_a_first_read_is_no_news() -> None:
    # On: the day moved for the switch.
    evening = Evening(OFF)
    evening()
    made = evening(at=LATER, config=ON)
    assert (percent(made, UTAH, WED), was(made, UTAH)) == (10, None)
    made = evening(at=LAST, advisory=("UTZ105",))
    assert (was(made, UTAH), base_of(made, UTAH).out) == (10, "new")
    # Off again, on the way back.
    made = evening(at="2026-01-07T05:07:00", config=OFF, advisory=("UTZ105",))
    assert (percent(made, UTAH, WED), was(made, UTAH)) == (1, None)
    # A forecast read for the first time.
    evening = Evening()
    evening(feels={KANSAS: 20})
    made = evening(at=LATER)
    assert (was(made, UTAH), was(made, KANSAS)) == (None, 1)


def test_a_snow_alert_s_day_that_the_cold_takes_over_says_what_it_was() -> None:
    evening = Evening()
    snow = evening(("WW.Y", "UTZ105"))
    made = evening(("WW.Y", "UTZ105"), at=LATER, advisory=("UTZ105",))
    assert (percent(made, UTAH, WED), was(made, UTAH)) == (56, percent(snow, UTAH, WED))
    back = evening(("WW.Y", "UTZ105"), at=LAST, feels=20)
    assert (percent(back, UTAH, WED), was(back, UTAH)) == (percent(snow, UTAH, WED), 56)


def test_a_cold_warning_after_it_says_what_the_chance_was_and_back() -> None:
    evening = Evening()
    evening()
    made = evening(("EC.W", "UTZ105"), at=LATER)
    assert (percent(made, UTAH, WED), was(made, UTAH)) == (56, 10)
    made = evening(("EC.W-", "UTZ105"), at=LAST)
    assert (percent(made, UTAH, WED), was(made, UTAH)) == (10, 56)


# --- private schools and the file's room ----------------------------------------------------------


def test_a_private_school_has_the_number_and_the_words_of_the_district_next_door() -> None:
    evening = Evening()
    evening()
    made = evening(at=LATER, advisory=("UTZ105",))
    near = {u: made.schools[k].neighbors for k, u in enumerate(s.school for s in made.schools)}
    for school in SCHOOLS:
        public = near[school][0]
        mine, theirs = private_day(made, school), day_of(made, public, WED)
        assert mine.p_no_school == theirs.p_no_school
        assert mine.why == theirs.why
        assert mine.previous == theirs.previous
    assert private_day(made, 9).p_no_school == 0.56


def test_a_private_school_s_own_cold_warning_day_keeps_its_rule() -> None:
    codes = (("EC.W", "UTZ105"), ("EC.W", "KSZ104"), ("EC.W", "MOZ028"))
    assert Evening()(*codes).schools == Evening(OFF)(*codes).schools


@pytest.mark.parametrize(("feels", "words"), [(-14, (-14, None)), (-20, (None, None))])
def test_a_full_table_loses_how_often_then_how_cold_and_no_school(
    monkeypatch: pytest.MonkeyPatch, feels: int, words: tuple[int | None, int | None]
) -> None:
    """Two places with the same number, one of which almost never gets so cold: two outlooks, which
    are one without how often, or (each at another feel) without how cold too."""
    alike = config(states={"nd": 0.01}, fades=())
    rare = dict(KNOWN.counts) | {world.DISTRICTS[UTAH]: (0.2, 0.2, 0.2)}
    monkeypatch.setattr(cold_places, "load", lambda: replace(KNOWN, counts=rare))
    monkeypatch.setattr(  # and no late starts, which differ here
        serve, "publish_rates", lambda p, q, low, high: publish_rates(p, 0.0 * q, low, high)
    )
    felt = {**dict.fromkeys(range(4), -14), UTAH: feels}
    full = Evening(alike)(feels=felt)
    assert len(full.outlooks) == 2
    monkeypatch.setattr(serve, "MAX_OUTLOOKS", 1)
    made = Evening(alike)(feels=felt)
    assert len(made.outlooks) == 1
    for school in SCHOOLS:
        base = private_day(made, school).why.base
        assert isinstance(base, ColdMorningBase)
        assert (base.feels, base.often) == words
        assert private_day(made, school).p_no_school == 0.1
    assert made.districts == full.districts


def test_the_outlooks_a_full_table_leaves_are_all_counted_beforehand() -> None:
    """Every one a pass gives a private school, less how cold and how often, is one of the possible
    ones, and the table holds them all."""
    private = MODEL.private
    assert private is not None
    settings = MODEL.artifact.settings
    before = serve.possible_outlooks(private, (TUE, WED), settings)
    possible = serve.possible_outlooks(private, (TUE, WED), settings, 0.6154)
    assert before < possible
    assert len(possible) <= MAX_OUTLOOKS
    seen = 0
    for codes in ((), (("WW.Y", "UTZ105"), ("WS.W", "KSZ104"))):
        for feels in (-14, -6, 0):
            for advisory in ((), ("UTZ105", "KSZ104")):
                for item in Evening()(*codes, feels=feels, advisory=advisory).outlooks:
                    assert isinstance(item, Forecast)
                    base = item.why.base
                    if isinstance(base, ColdMorningBase):
                        base = base.model_copy(update={"feels": None, "often": None})
                        seen += 1
                    why = item.why.model_copy(update={"base": base})
                    assert item.model_copy(update={"why": why}) in possible
    assert seen > 10


def test_the_switch_off_gives_the_file_of_before_byte_for_byte() -> None:
    none = OFF.model_copy(update={"cold_morning": None})
    for codes in ((), (("WW.Y", "UTZ105"), ("EC.W", "KSZ104"))):
        files = []
        for config_ in (OFF, none):
            evening = Evening(config_)
            evening(*codes, snow=3.0)
            evening(*codes, at=LATER, snow=5.0, advisory=("UTZ105",))
            files.append((dict(evening.host.files), json.dumps(evening.run.state.as_json())))
        assert files[0] == files[1]


def test_every_weather_a_base_names_can_be_named_beside_the_cold() -> None:
    assert set(WEATHER_NAME.values()) >= {"advisory", "lake_snow", "tropical"}
    for name in ("advisory", "lake_snow", "tropical"):
        ColdMorningBase(kind="cold_morning", points=56, weather=name)
    for wrong in (
        {"weather": "cold"},
        {"weather": "advisory", "alert": "ice_storm_warning"},
        {"weather": "advisory", "out": "advisory"},
        {"weather": "advisory", "open": 1},
        {"out": "advisory", "without": 5},
        {"without": 57},
    ):
        with pytest.raises(ValueError, match=r"cold morning|own chance"):
            ColdMorningBase(kind="cold_morning", points=56, **wrong)
