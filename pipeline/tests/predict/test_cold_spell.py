"""What a pass knows of the very cold mornings of its days (snowlight.predict.cold_spell): how cold
each was last forecast to feel, the spell before it, who held school, and what the private state
keeps. SYNTHETIC alerts, closings, forecasts and counts only (the test world's)."""

import json
from collections.abc import Collection, Mapping
from dataclasses import replace
from datetime import date, datetime, timedelta
from typing import Any, Final

import numpy as np
import pytest

from predict import test_forecast_adjust as fa_test
from predict import world
from predict.test_cold_days import (
    COLD,
    FRI,
    KANSAS,
    MODEL,
    MON,
    NEXT_MON,
    NEXT_TUE,
    NONE,
    THU,
    TUE,
    TUESDAY_EVENING,
    UTAH,
    WED,
    cold_pass,
    served,
)
from predict.test_cold_morning import config, line
from predict.test_frozen import Clock
from predict.test_learn import DAY as LABELED
from predict.test_learn import KC_CARRIED, snapshots_for
from predict.test_morning_reads import PAST, run_of, source_of
from predict.test_publish import MemoryHost
from snowlight.predict import cli, cold_days, cold_places, cold_spell, learn, live_read
from snowlight.predict.cold_advisories import AdvisoryOut
from snowlight.predict.cold_morning import Morning
from snowlight.predict.cold_places import ColdPlaces
from snowlight.predict.config import PredictConfig
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.publish import State
from snowlight.sources.nws.alerts import ActiveFeed, parse_active

LINE: Final = line()
MISSOURI: Final = 1
KNOWN: Final = ColdPlaces(("2018-19", "2025-26"), dict.fromkeys(world.DISTRICTS, (1.0, 1.0, 1.0)))
NEAR: Final = cold_spell.places_of(LINE, MODEL, KNOWN)
PLACES: Final = replace(NEAR, rare=np.array([0.562, 0.6154, 0.6154, 0.6154, 0.562]))
"""The world's places, as if none of them were near a state line."""
NOW: Final = datetime.fromisoformat("2026-01-07T03:37:00+00:00")
CONTENT: Final = "c"


def felt(days: Mapping[date, int | Mapping[int, int] | None]) -> cold_spell.Felt:
    """Each day's feel, for all five districts or by district."""
    found: dict[date, cold_spell.Feels] = {}
    for day, given in days.items():
        by = given if isinstance(given, Mapping) else dict.fromkeys(range(5), given)
        read = {i: replace(fa_test.forecast(0.0), feels=x) for i, x in by.items()}
        one = cold_spell.Felt(CONTENT, 5).taking(Forecasts({day: read}), [day], LINE)
        found.update(one.days)
    return cold_spell.Felt(CONTENT, 5, found)


def on(  # noqa: PLR0913 - the day and what is known of the days before
    day: date,
    feels: Mapping[date, int | Mapping[int, int] | None],
    *,
    held: Collection[date] = (),
    closed: Mapping[date, Collection[int]] | None = None,
    warned: Collection[date] = (),
    advisories: Mapping[tuple[int, int], AdvisoryOut] | None = None,
) -> dict[int, Morning]:
    """Every district's morning on ``day``; on ``held`` each district's own list showed school."""
    shut = closed or {}
    found, _schools = cold_spell.mornings(
        LINE,
        MODEL,
        PLACES,
        felt(feels),
        [day],
        classes=np.zeros((5, 1), dtype=np.int64),
        advisories=advisories or {},
        before=cold_spell.DaysBefore(
            classes_on=lambda at: [COLD if at in warned else NONE] * 5,
            closed_on=lambda at: frozenset(shut.get(at, ())),
            held_on=lambda at, wanted: frozenset(wanted) if at in held else frozenset(),
        ),
        floor=0.01,
    )
    return {i: one for (i, _d), one in found.items()}


def percent(one: Morning, *, advisory: bool = False) -> int:
    return round(100 * (one.start if advisory else one.p))


# --- a morning and the spell before it ------------------------------------------------------------


def test_a_first_very_cold_morning_starts_by_the_rule() -> None:
    found = on(WED, {WED: -14})
    assert sorted(found) == [0, 1, 2, 3, 4]
    kansas = found[KANSAS]
    assert (percent(kansas), percent(kansas, advisory=True)) == (10, 56)
    assert (kansas.feels, kansas.n, kansas.often, kansas.own) == (-14, 1.0, 1, False)
    assert (kansas.earlier, kansas.how, kansas.back, kansas.out) == (0, None, None, None)
    # Missouri has its own number, and says so.
    assert (found[MISSOURI].own, percent(found[MISSOURI], advisory=True)) == (True, 62)
    out = AdvisoryOut(over=False, seen=NOW)
    warm = on(WED, {WED: 6}, advisories={(0, 0): out})
    assert warm == {}  # no advisory makes a start on a morning that is not that cold
    told = on(WED, {WED: -14}, advisories={(0, 0): out, (4, 0): replace(out, over=True)})
    assert [(told[i].out, percent(told[i])) for i in (KANSAS, MISSOURI, UTAH)] == [
        ("advisory", 56), (None, 11), ("over", 56),
    ]  # fmt: skip
    assert told[KANSAS].seen == NOW


def test_a_place_is_its_district_s_and_near_missouri_its_number_runs_into_kansas() -> None:
    assert NEAR.states == ("ks", "mo", "mo", "mo", "ut")
    assert NEAR.rare[UTAH] == pytest.approx(0.562)
    assert NEAR.rare[KANSAS] == pytest.approx(0.5785, abs=0.0005)  # some 30 km from the line
    assert NEAR.rare[MISSOURI] == pytest.approx(0.5976, abs=0.02)
    assert NEAR.counts.tolist() == [[1.0, 1.0, 1.0]] * 5


def test_a_morning_nobody_forecast_or_no_school_day_has_no_start() -> None:
    assert on(WED, {WED: None}) == {}
    assert sorted(on(WED, {WED: {KANSAS: -14}})) == [KANSAS]
    assert on(date(2026, 1, 10), {date(2026, 1, 10): -14}) == {}  # a Saturday


def test_the_start_is_never_over_a_first_cold_warning_day_s() -> None:
    often = replace(MODEL, cold=replace(MODEL.cold, first=np.full(5, 0.2)))  # type: ignore[type-var]
    assert cold_spell.warned_start(often, KANSAS, -14) == pytest.approx(0.2)
    assert cold_spell._first(LINE, often, PLACES, KANSAS, -14, warned=False) == pytest.approx(0.2)
    # Missouri's cold days are served from its own record, a state with none from its class.
    kept = MODEL.alert_record[MISSOURI][int(COLD), False].p
    assert cold_spell.warned_start(MODEL, MISSOURI, -14) == kept
    bare = replace(MODEL, cold=None, alert_record={})
    assert 0 < cold_spell.warned_start(bare, KANSAS, -14) < 1


def test_each_such_morning_with_school_held_lowers_the_next() -> None:
    week = dict.fromkeys((MON, TUE, WED, THU, FRI), -14)
    days = (MON, TUE, WED, THU, FRI)
    found = [on(day, week, held=days)[KANSAS] for day in days]
    assert [percent(one, advisory=True) for one in found] == [56, 34, 24, 19, 16]
    assert [percent(one) for one in found] == [10, 7, 5, 5, 4]
    assert [(one.earlier, one.back) for one in found] == [(0, None), (1, 1), (2, 1), (3, 1), (4, 1)]
    assert {one.how for one in found[1:]} == {"list"}
    # One nobody knows of lowers nothing and ends nothing, and one that is not that cold is none.
    assert percent(on(THU, week, held=(TUE,))[KANSAS]) == 7
    assert percent(on(THU, {**week, WED: 20}, held=(TUE, WED))[KANSAS]) == 7
    assert on(THU, week)[KANSAS].start == pytest.approx(0.562)


def test_a_closing_ends_the_spell_and_so_do_five_days() -> None:
    week = dict.fromkeys((MON, TUE, WED, THU, FRI, NEXT_MON, NEXT_TUE), -14)
    assert percent(on(THU, week, held=(MON, TUE), closed={WED: (KANSAS,)})[KANSAS]) == 10
    assert percent(on(THU, week, held=(MON, WED), closed={TUE: (KANSAS,)})[KANSAS]) == 7
    # Friday to Tuesday is four days; Thursday to Tuesday five.
    four, five = {FRI: -14, NEXT_TUE: -14}, {THU: -14, NEXT_TUE: -14}
    assert on(NEXT_TUE, four, held=(FRI,))[KANSAS].back == 4
    assert percent(on(NEXT_TUE, five, held=(THU,))[KANSAS]) == 10
    # The gap is counted from each cold morning to the next.
    assert on(NEXT_TUE, week, held=tuple(week))[KANSAS].earlier == 6


def test_a_cold_warning_day_with_school_lowers_it_as_a_warning_day() -> None:
    week = {TUE: -14, WED: -14}
    plain = on(WED, week, held=(TUE,))[KANSAS]
    warned = on(WED, week, held=(TUE,), warned=(TUE,))[KANSAS]
    # It started at 80% there: open on such a day says more than open on one at 56%.
    assert cold_spell.warned_start(MODEL, KANSAS, -14) == pytest.approx(0.8)
    assert (percent(plain, advisory=True), percent(warned, advisory=True)) == (34, 23)
    # Its class is known though its feel never was.
    blind = on(WED, {WED: -14}, held=(TUE,), warned=(TUE,))[KANSAS]
    assert blind.earlier == 1
    assert blind.back is None  # nobody knows that it was as cold


def test_the_word_that_school_was_open_needs_a_morning_as_cold() -> None:
    def back(before: int) -> int | None:
        return on(WED, {TUE: before, WED: -14}, held=(TUE,))[KANSAS].back

    assert [back(x) for x in (-20, -14, -11, -10, 3)] == [1, 1, 1, None, None]
    # Only the last such morning is named.
    assert on(THU, {TUE: -14, WED: 2, THU: -14}, held=(TUE, WED))[KANSAS].back is None
    monday = on(THU, {MON: -14, THU: -14}, held=(MON,))[KANSAS]
    assert (monday.back, monday.earlier) == (3, 1)


def test_the_day_before_yesterday_s_unread_lists_leave_the_number() -> None:
    assert on(WED, {TUE: -14, WED: -14})[KANSAS].start == on(WED, {WED: -14})[KANSAS].start


# --- the neighbors where the district has no list -------------------------------------------------


def around(open_: int, shut: int, miles: float = 20.0) -> set[int]:
    """District 0 with ``open_`` neighbors that held and ``shut`` that closed, ``miles`` away."""
    n = 1 + open_ + shut
    lat = np.radians(np.array([40.0] + [40.0 + miles / 69.09] * (n - 1)))
    lon = np.radians(np.full(n, -90.0) + np.arange(n) * 1e-6)
    at = np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], axis=1)
    places = replace(PLACES, at=at)
    held, closed = range(1, 1 + open_), range(1 + open_, n)
    return cold_spell._near(places, LINE, [0], set(held), set(closed))


@pytest.mark.parametrize(
    ("open_", "shut", "miles", "counts"),
    [
        (4, 0, 20, False),
        (5, 0, 20, True),
        (4, 1, 20, True),
        (3, 2, 20, False),
        (79, 21, 20, False),
        (80, 20, 20, True),
        (9, 0, 49.5, True),
        (9, 0, 50.5, False),
    ],
)
def test_eight_in_ten_of_five_neighbors_stand_in_for_a_list(
    open_: int, shut: int, miles: float, counts: bool
) -> None:
    assert around(open_, shut, miles) == ({0} if counts else set())


def test_a_neighbor_s_word_lowers_the_number_but_never_says_school_was_open(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        cold_spell, "_near", lambda _p, _l, asked, _held, _closed: {i for i in asked if i == UTAH}
    )
    found = on(WED, {TUE: -14, WED: -14})
    assert (found[UTAH].earlier, found[UTAH].how, found[UTAH].back) == (1, "near", None)
    assert found[KANSAS].earlier == 0


# --- the feels the private state keeps ------------------------------------------------------------


def test_the_feels_are_kept_for_14_days_and_a_read_that_fails_keeps_the_last() -> None:
    first = felt({TUE: {0: -14, 1: 40, 4: 5}})
    assert first.on(TUE).tolist() == [-14, cold_spell.MILD, -128, -128, 5]
    assert first.cold(TUE, LINE).tolist() == [True, False, False, False, True]
    read = {
        0: replace(fa_test.forecast(0.0), feels=None),
        1: replace(fa_test.forecast(0.0), feels=-2),
    }
    again = first.taking(Forecasts({TUE: read}), [TUE], LINE)
    assert again.on(TUE).tolist() == [-14, -2, -128, -128, 5]
    later = again.taking(Forecasts({}), [TUE + timedelta(days=14)], LINE)
    assert TUE in later.days
    assert TUE not in again.taking(Forecasts({}), [TUE + timedelta(days=15)], LINE).days
    kept = json.loads(json.dumps(replace(again, file=NOW).as_json()))
    back = cold_spell.Felt.from_json(kept, CONTENT, 5)
    assert back.on(TUE).tolist() == again.on(TUE).tolist()
    assert back.file == NOW
    # Another directory's, a day that does not read, and a state from before keep nothing.
    assert not cold_spell.Felt.from_json(kept, "other", 5).days
    broken = {
        **kept,
        "days": {**kept["days"], "2026-01-07": "?", "x": kept["days"][TUE.isoformat()]},
    }
    assert list(cold_spell.Felt.from_json(broken, CONTENT, 5).days) == [TUE]
    assert not cold_spell.Felt.from_json({}, CONTENT, 5).days


def test_a_day_of_the_whole_country_takes_at_most_24_kb_of_the_state() -> None:
    rng = np.random.default_rng(1)
    wild = rng.integers(-60, 6, 18_300, dtype=np.int8)
    kept = cold_spell.Felt(CONTENT, wild.size, {WED: wild}).as_json()
    assert len(json.dumps(kept)) < 24_500
    mild = np.full(18_300, cold_spell.MILD, dtype=np.int8)
    assert len(json.dumps(cold_spell.Felt(CONTENT, mild.size, {WED: mild}).as_json())) < 150


def test_a_day_moves_for_its_weather_only_where_the_last_file_s_pass_had_its_feel() -> None:
    kept = replace(felt({WED: {0: -14, 1: 40}}), file=NOW)
    found = cold_spell.pass_mornings(({}, {}), MODEL, kept, [WED, THU], NOW)
    assert found.steady == frozenset({(0, 0), (1, 0)})
    assert found.steady_schools is not None
    # Made by another run, before the rule, or no file at all: nothing is known to be steady.
    for made in (None, NOW - timedelta(minutes=30)):
        assert cold_spell.pass_mornings(({}, {}), MODEL, kept, [WED], made).steady is None


# --- a pass and the learn step --------------------------------------------------------------------


@pytest.fixture(autouse=True)
def counts(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cold_places, "load", lambda: KNOWN)


def cold_advisories(zones: Collection[str]) -> list[dict[str, Any]]:
    """A cold weather advisory from midnight to 10 AM on Wednesday in each of ``zones``."""
    return [
        world.feature(
            "/O.NEW.KTOP.CW.Y.0007.260107T0600Z-260107T1600Z/",
            (zone,),
            sent="2026-01-06T20:00:00+00:00",
            onset="2026-01-07T06:00:00+00:00",
            ends="2026-01-07T16:00:00+00:00",
            event="Cold Weather Advisory",
        )
        for zone in zones
    ]


def a_pass(
    host: MemoryHost,
    *,
    mornings: str = "on",
    of: PredictConfig | None = None,
    advisory: Collection[str] = ("KSZ104",),
    state: State | None = None,
) -> cli.Pass:
    """9:37 PM on Tuesday: it will feel like 14 below on Wednesday, with no cold warning out."""
    run = cold_pass(
        host, Clock(TUESDAY_EVENING), config=of or config(serve=mornings), feels=-14, state=state
    )

    def alerts() -> tuple[ActiveFeed, bool]:
        at = (run.now() - timedelta(minutes=5)).isoformat()
        return parse_active(world.feed_bytes(cold_advisories(advisory), at)), True

    run.alerts = alerts
    return run


def test_a_pass_keeps_the_feels_the_advisories_and_when_its_file_went_up(capsys: Any) -> None:
    host = MemoryHost()
    run = a_pass(host)
    assert cli.one_pass(run) == 0
    out = capsys.readouterr().out
    assert (
        "predict: cold mornings: 10 district-days at 5 F or colder with no cold warning, 1 with an "
        "advisory, 0 after such days with school, 10 at 10% or more"
    ) in out
    content = learn.content_key(MODEL.directory)
    kept = cold_spell.Felt.from_json(run.state.cold_mornings, content, 5)
    assert {day: kept.on(day).tolist() for day in kept.days} == {TUE: [-14] * 5, WED: [-14] * 5}
    assert kept.file == served(host).generated_at
    assert [row["ugcs"] for row in run.state.cold_advisories] == [["KSZ104"]]
    again = State.from_json(json.loads(json.dumps(run.state.as_json())))
    assert again.cold_mornings == run.state.cold_mornings


@pytest.mark.parametrize(("mornings", "warnings"), [("off", "on"), ("on", "off"), ("off", "off")])
def test_with_either_switch_off_the_state_keeps_nothing_of_it(mornings: str, warnings: str) -> None:
    run = a_pass(MemoryHost())
    assert cli.one_pass(run) == 0
    found = config(serve=mornings)
    assert found.cold_start is not None
    start = found.cold_start.model_copy(update={"serve": warnings})
    off = a_pass(MemoryHost(), of=found.model_copy(update={"cold_start": start}), state=run.state)
    assert cli.one_pass(off) == 0
    assert {"cold_mornings", "cold_advisories"}.isdisjoint(off.state.as_json())


def test_no_failure_in_it_stops_the_pass(monkeypatch: pytest.MonkeyPatch, capsys: Any) -> None:
    def broken(*_a: Any, **_k: Any) -> Any:
        raise RuntimeError("SYNTHETIC")

    monkeypatch.setattr(cli, "advisories_on", broken)
    assert cli.one_pass(a_pass(MemoryHost())) == 0
    told = "".join(capsys.readouterr())
    assert "cold mornings: the advisories: RuntimeError: none counts this pass" in told
    assert "0 with an advisory" in told
    monkeypatch.setattr(cold_places, "load", broken)
    assert cli.one_pass(a_pass(MemoryHost())) == 0
    assert "cold mornings: RuntimeError: each keeps the chance" in "".join(capsys.readouterr())


def test_a_day_file_long_gone_that_does_not_read_proves_nothing_and_darkens_nothing(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    content = learn.content_key(MODEL.directory)
    everyone = {"content": content, "read": cold_days._hex(range(5), 5), "final": True}

    def thursday(host: MemoryHost) -> str:
        """9:37 PM on Thursday, after a Monday and a Tuesday that cold with school everywhere."""
        feels = replace(felt({MON: -14, TUE: -14, WED: 20}), content=content)
        state = State(cold_mornings=feels.as_json())
        state.cold_reads = {MON.isoformat(): everyone, TUE.isoformat(): everyone}
        run = a_pass(host, state=state)
        run.now = Clock("2026-01-09T03:37:00")
        assert cli.one_pass(run) == 0
        return "".join(capsys.readouterr())

    assert "10 after such days with school" in thursday(MemoryHost())
    host = MemoryHost()
    read = host.read
    monkeypatch.setattr(
        host,
        "read",
        lambda key: b"?" if key.endswith(f"/days/{TUE.isoformat()}.json") else read(key),
    )
    told = thursday(host)
    assert "cold mornings: 2026-01-06: " in told
    assert "nothing is known of that day" in told
    assert "10 after such days with school" in told  # Monday's still counts


def test_the_learn_step_reads_the_lists_of_such_days_too(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(live_read, "load_audiences", lambda: PAST)
    monkeypatch.setattr(live_read, "load_audience_season", lambda: 2025)
    kept: list[Mapping[str, object]] = []

    def keep(found: Mapping[str, object]) -> bool:
        kept.append(found)
        return True

    base = run_of(MemoryHost(), source_of())  # type: ignore[arg-type]
    directory = learn.directory_of(base.model)
    feels = felt({LABELED: {0: -3}, LABELED - timedelta(days=1): 20})
    run = replace(
        base,
        config=config(),
        snapshots={
            **snapshots_for(LABELED, NONE),
            **snapshots_for(LABELED - timedelta(1), NONE),
        },
        cold_mornings=replace(feels, content=directory.content).as_json(),
        keep_cold_reads=keep,
    )
    cli._cold_learn(run)
    (found,) = kept
    assert list(found) == [LABELED.isoformat()]
    read = cold_days.read_on(found, LABELED, directory.content, len(directory.districts))
    assert {directory.districts[i] for i in read} == set(KC_CARRIED)
    cli._cold_learn(replace(run, config=config(serve="off")))
    assert len(kept) == 1
