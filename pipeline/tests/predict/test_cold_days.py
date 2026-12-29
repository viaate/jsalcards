"""What a pass and the learn step know of extreme cold warning days: the run of cold days before
one, the proof that school was held, the feel of the morning, the alerts beside it, what the frozen
record and the live labels keep of it, and the stop rule. SYNTHETIC alerts, closings, districts and
labels only (the test world's)."""

import json
from collections.abc import Collection, Mapping, Sequence
from dataclasses import replace
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from predict import test_forecast_adjust as fa_test
from predict import world
from predict.test_cold_start import ALL, ON, SHUT_OFF, USUAL_DAYS, exposure
from predict.test_frozen import Clock, frozen_pass
from predict.test_learn import DAY as LABELED
from predict.test_learn import KC_CARRIED, snapshots_for
from predict.test_morning_reads import PAST, run_of, source_of
from predict.test_publish import MemoryHost
from snowlight.predict import anchor as an
from snowlight.predict import cli, cold_days, cold_notes, frozen, learn, live_read, read_cli
from snowlight.predict.cold_start import Before, ColdNote, line_of
from snowlight.predict.config import PredictConfig
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.live_labels import Morning
from snowlight.predict.publish import State
from snowlight.predict.serve import ServeModel, build_model
from snowlight.predict.situations import WeatherClass
from snowlight.schemas.live import DayTimeline
from snowlight.schemas.predictions import ColdStartBase, Forecast, PredictionsFile
from snowlight.schemas.vocab import Reason, Status
from snowlight.sources.nws.alerts import ActiveFeed, parse_active

COLD, NONE, ADVISORY = WeatherClass.COLD, WeatherClass.NONE, WeatherClass.ADVISORY
KANSAS, UTAH = 0, 4
MON, TUE, WED, THU, FRI = (date(2026, 1, 5) + timedelta(days=n) for n in range(5))
SAT, NEXT_MON, NEXT_TUE = FRI + timedelta(days=1), FRI + timedelta(days=3), FRI + timedelta(days=4)
KEY = "v1/predictions/latest.json"


# --- the run of cold days -------------------------------------------------------------------------


type Known = Mapping[date, WeatherClass | None]


def run_before(
    day: date,
    classes: Known,
    *,
    closed: Mapping[date, Collection[int]] | None = None,
    held: Collection[date] = (),
) -> Before:
    """What came before ``day`` for one district, whose other days have no alert."""
    shut = closed or {}
    asked: list[date] = []

    def classes_on(at: date) -> Sequence[WeatherClass | None]:
        asked.append(at)
        return [classes.get(at, NONE)]

    found = cold_days.before(
        [(0, 0)],
        [day],
        classes_on=classes_on,
        closed_on=lambda at: frozenset(shut.get(at, ())),
        held_on=lambda at, wanted: frozenset(wanted) if at in held else frozenset(),
        gap=4,
    )
    assert all(at < day for at in asked)
    return found.get((0, 0), Before())


def test_a_run_counts_the_cold_days_school_is_known_to_have_been_held_on() -> None:
    cold = {TUE: COLD, WED: COLD}
    assert run_before(THU, {}) == Before()
    assert run_before(THU, cold, held=(TUE, WED)) == Before(went=2, first=False)
    # A day nobody knows of proves nothing: it counts none and ends nothing.
    assert run_before(THU, cold, held=(TUE,)) == Before(went=1, first=False)
    assert run_before(THU, cold) == Before(went=0, first=False)
    # A closing ends the run: what came before it no longer counts.
    assert run_before(THU, cold, held=(TUE,), closed={WED: (0,)}) == Before(first=False)
    assert run_before(FRI, {**cold, THU: COLD}, held=(TUE, THU), closed={WED: (0,)}) == Before(
        went=1, first=False
    )


def test_two_cold_days_more_than_four_days_apart_are_two_runs() -> None:
    # Friday to Tuesday is four days, with the weekend and one mild Monday between.
    assert run_before(NEXT_TUE, {FRI: COLD}, held=(FRI,)) == Before(went=1, first=False)
    assert run_before(NEXT_TUE, {THU: COLD}, held=(THU,)) == Before()
    # The gap is counted from each cold day to the next, so a long run holds together.
    assert run_before(NEXT_MON, {MON: COLD, FRI: COLD}, held=(MON, FRI)) == Before(
        went=2, first=False
    )
    # A cold Saturday is no school day and counts nothing.
    assert run_before(NEXT_MON, {SAT: COLD}, held=(SAT,)) == Before()


def test_a_holiday_inside_a_run_neither_counts_nor_ends_it() -> None:
    king = date(2027, 1, 18)  # Martin Luther King Jr. Day, a Monday
    friday, tuesday = king - timedelta(days=3), king + timedelta(days=1)
    # No list read whole on such a day proves that school was held: most districts are off.
    assert cold_days.school_held(king, None, MODEL, range(5), range(5), ON.labels) == frozenset()
    assert len(cold_days.school_held(friday, None, MODEL, range(5), range(5), ON.labels)) == 5
    found = run_before(tuesday, {friday: COLD, king: COLD}, held=(friday,))
    assert found == Before(went=1, first=False)


def test_a_first_day_is_one_whose_days_before_are_all_known() -> None:
    assert not run_before(THU, {WED: None}).first
    assert not run_before(THU, {}, closed={WED: (0,)}).first
    # Five days back says nothing.
    assert run_before(FRI, {MON - timedelta(days=3): None}).first


def test_a_snow_day_earlier_in_the_week_leaves_a_true_first_day() -> None:
    # Only the last school day's closing says anything of the day after it. A day off on Tuesday,
    # with school again on Wednesday, is no reason to leave Thursday's outcome unread.
    assert run_before(THU, {}, closed={TUE: (0,)}) == Before()
    assert run_before(THU, {TUE: WeatherClass.SNOW_WARNING}, closed={TUE: (0,)}) == Before()
    # A cold day within the four days is one whether or not school was held on it, and one that
    # lies before the snow day is still seen.
    assert not run_before(THU, {TUE: COLD}, closed={TUE: (0,)}).first
    assert run_before(FRI, {MON: COLD}, held=(MON,), closed={TUE: (0,)}) == Before(first=False)
    # After a weekend the last school day is Friday.
    assert not run_before(NEXT_MON, {}, closed={FRI: (0,)}).first
    assert run_before(NEXT_MON, {}, closed={THU: (0,)}).first


# --- the proof that school was held ---------------------------------------------------------------


def the_model(config: PredictConfig = ON, **cold: float) -> ServeModel:
    settings = an.with_cold_start(an.AnchorSettings.of(config), line_of(config, USUAL_DAYS))
    anchor = an.fit(settings, exposure(None, **(cold or ALL)), an.NO_LABELS, {})
    return build_model(world.directory(), world.model(), config, lambda _x, _y: None, anchor=anchor)


def shown(day: date, statuses: Mapping[int, Status | None]) -> DayTimeline:
    """SYNTHETIC: each school with the word it was shown with from 6 AM (``None``: taken back)."""
    schools = sorted(statuses)
    runs = [(statuses[s],) if statuses[s] is not None else (Status.CLOSED, None) for s in schools]
    words = [word for run in runs for word in run]
    shifted = sum(word in {Status.DELAYED, Status.EARLY_DISMISSAL} for word in words)
    plain = world.changes_timeline({}, day)
    return DayTimeline(
        schema_version=1,
        day=day,
        generated_at=plain.generated_at,
        directory=plain.directory,
        content_sha256=None,
        final=True,
        gaps=tuple(s - (schools[k - 1] + 1 if k else 0) for k, s in enumerate(schools)),
        counts=tuple(len(run) for run in runs),
        minutes=tuple(360 + 40 * k for run in runs for k in range(len(run))),
        statuses=tuple(words),
        reasons=tuple(None if word is None else Reason.EXTREME_COLD for word in words),
        shifts=(None,) * shifted,
        clocks=(None,) * shifted,
    )


def held(
    day: date, statuses: Mapping[int, Status | None] | None, read: Collection[int]
) -> set[int]:
    timeline = None if statuses is None else shown(day, statuses)
    return set(cold_days.school_held(day, timeline, MODEL, range(5), read, ON.labels))


MODEL = the_model()


def test_school_was_held_where_half_are_late_or_a_list_read_whole_shows_next_to_nobody() -> None:
    # District 1's schools are 0 and 1, district 2's (one of them a charter) 2 and 3.
    assert held(WED, None, ()) == set()
    assert held(WED, None, (KANSAS, 1)) == {KANSAS, 1}
    assert held(WED, {0: Status.DELAYED}, ()) == {1}
    assert held(WED, {0: Status.EARLY_DISMISSAL}, (1,)) == set()
    assert held(WED, {0: None}, (1,)) == set()  # a word taken back says nothing for certain
    # A day most schools may be on break proves nothing.
    assert held(date(2025, 12, 29), None, (KANSAS, 1)) == set()


def test_a_day_of_another_directory_proves_nothing() -> None:
    timeline = shown(WED, {0: Status.DELAYED}).model_copy(
        update={"directory": world.STAMP.model_copy(update={"schools": 99})}
    )
    assert not cold_days.school_held(WED, timeline, MODEL, range(5), (1,), ON.labels)


def test_the_learn_step_keeps_the_districts_read_whole_on_a_cold_day(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    monkeypatch.setattr(live_read, "load_audiences", lambda: PAST)
    monkeypatch.setattr(live_read, "load_audience_season", lambda: 2025)
    kept: list[Mapping[str, object]] = []

    def keep(found: Mapping[str, object]) -> bool:
        kept.append(found)
        return True

    host = MemoryHost()
    source = source_of()
    run = replace(
        run_of(host, source),  # type: ignore[arg-type]
        config=ON,
        snapshots={**snapshots_for(LABELED, COLD), **snapshots_for(LABELED - timedelta(1), NONE)},
        keep_cold_reads=keep,
    )
    cli._cold_learn(run)
    (found,) = kept
    assert list(found) == [LABELED.isoformat()]  # the cold day alone
    directory = learn.directory_of(run.model)
    read = cold_days.read_on(found, LABELED, directory.content, len(directory.districts))
    assert {directory.districts[i] for i in read} == set(KC_CARRIED)
    assert "the districts read on 1 cold warning days are kept" in capsys.readouterr().out
    # A day that is over is worked out once.
    asked: list[date] = []

    def morning(day: date) -> Morning | str:
        asked.append(day)
        return source_of().morning(day)

    source.morning = morning  # type: ignore[method-assign]
    cli._cold_learn(replace(run, cold_reads=found, now=run.now + timedelta(days=1)))
    assert asked == []
    assert len(kept) == 1
    # Another directory, a day not held and a broken entry prove nothing.
    assert not cold_days.read_on(found, LABELED, "other", 5)
    assert not cold_days.read_on(found, WED, directory.content, 5)
    broken = {LABELED.isoformat(): {"content": directory.content, "read": "zz"}}
    assert not cold_days.read_on(broken, LABELED, directory.content, 5)
    # With the switch off nothing is read or kept.
    cli._cold_learn(replace(run, config=SHUT_OFF))
    assert len(kept) == 1


def test_the_passes_carry_it_in_their_private_state() -> None:
    reads: dict[str, object] = {"2026-01-06": {"content": "c", "read": "80", "final": True}}
    felt: dict[str, object] = {"content": "c", "districts": {"2026-01-06": {"0": -12}}}
    state = State(cold_reads=reads, cold_feels=felt)
    again = State.from_json(json.loads(json.dumps(state.as_json())))
    assert (again.cold_reads, again.cold_feels) == (reads, felt)
    assert {"cold_reads", "cold_feels"}.isdisjoint(State().as_json())


# --- a pass ---------------------------------------------------------------------------------------


def alert(
    code: str, zone: str, n: int, *, ends: str = "2026-01-15T00:00:00+00:00"
) -> dict[str, Any]:
    names = {"EC.W": "Extreme Cold Warning", "WW.Y": "Winter Weather Advisory",
             "WS.W": "Winter Storm Warning"}  # fmt: skip
    return world.feature(
        f"/O.NEW.KTOP.{code}.{n:04d}.260106T0600Z-260115T0000Z/",
        (zone,),
        sent="2026-01-05T20:00:00+00:00",
        onset="2026-01-06T06:00:00+00:00",
        ends=ends,
        event=names[code],
    )


def feed(now: datetime, *codes: tuple[str, str]) -> ActiveFeed:
    features = [alert(code, zone, n + 1) for n, (code, zone) in enumerate(codes)]
    return parse_active(world.feed_bytes(features, (now - timedelta(minutes=5)).isoformat()))


ZONES = ("KSZ104", "UTZ105", "MOZ028")
EVERYWHERE = tuple(("EC.W", zone) for zone in ZONES)


def cold_pass(  # noqa: PLR0913 - the pass and what it reads
    host: MemoryHost,
    clock: Clock,
    *codes: tuple[str, str],
    config: PredictConfig = ON,
    feels: int | None = -30,
    folder: Path | None = None,
    state: State | None = None,
) -> cli.Pass:
    settings = an.with_cold_start(an.AnchorSettings.of(config), line_of(config, USUAL_DAYS))
    anchor = an.fit(settings, exposure(None, **ALL), an.NO_LABELS, {})
    read = {i: replace(fa_test.forecast(0.0), feels=feels) for i in range(5)}
    run = frozen_pass(folder, clock, host, anchor=anchor, config=config)
    run.forecast = lambda _model, days, _now: Forecasts({} if feels is None else dict.fromkeys(days, read))  # fmt: skip # noqa: E501
    run.alerts = lambda: (feed(clock(), *(codes or EVERYWHERE)), True)
    if state is not None:
        run.state = state
    return run


def served(host: MemoryHost) -> PredictionsFile:
    return PredictionsFile.from_json_bytes(host.files[KEY])


def day_of(made: PredictionsFile, index: int, day: date) -> Forecast:
    found = made.districts[index].days[made.days.index(day)]
    assert isinstance(found, Forecast)
    return found


def percent(made: PredictionsFile, index: int, day: date) -> int:
    return round(100 * day_of(made, index, day).p_no_school)


TUESDAY_EVENING = "2026-01-07T03:37:00"
"""9:37 PM in Chicago, 8:37 PM in Denver, on Tuesday, January 6."""


def test_a_pass_starts_a_cold_day_by_its_place_and_its_forecast(capsys: Any) -> None:
    host = MemoryHost()
    clock = Clock(TUESDAY_EVENING)
    run = cold_pass(host, clock)
    assert cli.one_pass(run) == 0
    made = served(host)
    assert [percent(made, i, WED) for i in (KANSAS, UTAH)] == [80, 56]
    base = day_of(made, KANSAS, WED).why.base
    assert isinstance(base, ColdStartBase)
    assert (base.weather, base.alert, base.felt) == ("cold", None, None)
    out = capsys.readouterr().out
    assert "predict: cold start: " in out
    assert "0 after cold days with school" in out
    # The private schools of Kansas City and Utah start by their counties, whose cold days a winter
    # the world does not know, so they keep their class level.
    assert made.schools is not None
    # A forecast that does not read keeps the last one: no chance moves for it.
    clock.to("2026-01-07T05:07:00")
    run.forecast = lambda _model, _days, _now: Forecasts({})
    assert cli.one_pass(run) == 0
    after = served(host)
    assert [day_of(after, i, WED) for i in range(5)] == [day_of(made, i, WED) for i in range(5)]


def test_a_pass_that_never_read_the_morning_serves_the_level_it_had() -> None:
    host, off = MemoryHost(), MemoryHost()
    assert cli.one_pass(cold_pass(host, Clock(TUESDAY_EVENING), feels=None)) == 0
    assert cli.one_pass(cold_pass(off, Clock(TUESDAY_EVENING), feels=None, config=SHUT_OFF)) == 0
    for i in range(5):
        assert percent(served(host), i, WED) == percent(served(off), i, WED)
    base = day_of(served(host), KANSAS, WED).why.base
    assert isinstance(base, ColdStartBase)
    assert base.felt == "unread"


def cold_state(*days: date, read: Collection[int] = ()) -> State:
    """A state whose snapshots hold a cold warning everywhere on ``days`` (and no alert on the
    school days around them), with ``read`` the districts read whole on each."""
    model = the_model()
    content = learn.content_key(model.directory)
    state = State()
    taken = dict.fromkeys(("America/Chicago", "America/Denver"), "")
    for n in range(-12, 1):
        day = WED + timedelta(days=n)
        at = {zone: f"{(day - timedelta(days=1)).isoformat()}T{hour}:07:00+00:00"
              for zone, hour in zip(taken, ("23", "23"), strict=True)}  # fmt: skip
        at = {z: f"{day.isoformat()}T05:07:00+00:00" for z in at}
        code = str(int(COLD if day in days else NONE))
        state.snapshots[day.isoformat()] = {"content": content, "taken": at, "classes": code * 5}
    bits = cold_days._hex(read, 5)
    state.cold_reads = {
        day.isoformat(): {"content": content, "read": bits, "final": True} for day in days
    }
    return state


def test_a_run_lowers_the_day_only_where_school_is_proved_to_have_been_held() -> None:
    for read, wanted in (((KANSAS,), [52, 56]), ((KANSAS, UTAH), [52, 34]), ((), [80, 56])):
        host = MemoryHost()
        run = cold_pass(host, Clock(TUESDAY_EVENING), state=cold_state(TUE, read=read))
        assert cli.one_pass(run) == 0
        made = served(host)
        assert [percent(made, i, WED) for i in (KANSAS, UTAH)] == wanted
        base = day_of(made, KANSAS, WED).why.base
        assert isinstance(base, ColdStartBase)
        assert base.run == (1 if read else None)


def test_two_alerts_give_the_greater_start_in_a_pass_and_its_frozen_record(tmp_path: Path) -> None:
    host = MemoryHost()
    codes = (*EVERYWHERE, ("WS.W", "KSZ104"), ("WW.Y", "UTZ105"))
    run = cold_pass(host, Clock(TUESDAY_EVENING), *codes, folder=tmp_path)
    assert cli.one_pass(run) == 0
    made = served(host)
    assert [percent(made, i, WED) for i in (KANSAS, UTAH)] == [80, 56]
    base = day_of(made, KANSAS, WED).why.base
    assert isinstance(base, ColdStartBase)
    assert base.alert == "winter_storm_warning"
    day = frozen.parse_day(frozen.day_path(tmp_path, WED.isoformat()).read_bytes())
    row = next(r for r in day.rows if r.leaid == world.DISTRICTS[KANSAS])
    assert (row.klass, row.base) == ("warning", "cold_start")
    assert row.cold is not None
    assert row.cold.start == pytest.approx(0.8)
    assert (row.cold.first, row.cold.feels, row.cold.said) == (False, -30, 0.8)
    assert row.p_raw == pytest.approx(0.8, abs=1e-6)


def test_the_frozen_record_says_what_each_cold_day_started_from(tmp_path: Path) -> None:
    host = MemoryHost()
    state = cold_state(TUE, read=(UTAH,))
    run = cold_pass(host, Clock(TUESDAY_EVENING), folder=tmp_path, state=state, feels=0)
    assert cli.one_pass(run) == 0
    day = frozen.parse_day(frozen.day_path(tmp_path, WED.isoformat()).read_bytes())
    by = {row.leaid: row for row in day.rows if row.freeze == "d1_2130"}
    kansas, missouri = by[world.DISTRICTS[KANSAS]], by[world.DISTRICTS[1]]
    assert kansas.cold is not None
    assert (kansas.cold.first, kansas.cold.feels, kansas.klass) == (False, 0, "cold")
    assert kansas.cold.start == pytest.approx(0.8, abs=1e-6)
    assert kansas.p_raw == pytest.approx(0.62, abs=0.005)
    assert kansas.p == kansas.cold.said == 0.62
    # Missouri's own record serves its day, which has no start of the line; its day is noted.
    assert missouri.cold is not None
    assert (missouri.cold.start, missouri.base) == (None, "state_record")


def test_the_switch_off_puts_every_byte_of_a_pass_back(tmp_path: Path) -> None:
    bare = ON.model_copy(update={"cold_start": None})
    files = []
    for name, config in (("off", SHUT_OFF), ("bare", bare)):
        host = MemoryHost()
        codes = (*EVERYWHERE, ("WS.W", "KSZ104"), ("WW.Y", "UTZ105"))
        state = cold_state(TUE, read=(KANSAS, UTAH))
        run = cold_pass(host, Clock(TUESDAY_EVENING), *codes, config=config, state=state,
                        folder=tmp_path / name)  # fmt: skip
        assert cli.one_pass(run) == 0
        assert run.state.cold_feels == {}
        files.append((host.files[KEY], (tmp_path / name / f"{WED.isoformat()}.jsonl.gz").exists()))
        rows = frozen.parse_day(frozen.day_path(tmp_path / name, WED.isoformat()).read_bytes())
        assert all(row.cold is None for row in rows.rows)
    assert files[0] == files[1]


def test_a_failure_in_it_leaves_the_part_out_and_the_pass_publishes(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    def broken(*_a: Any, **_k: Any) -> Any:
        raise RuntimeError("SYNTHETIC")

    monkeypatch.setattr(cold_days, "beside", broken)
    monkeypatch.setattr(cold_days, "before", broken)
    host = MemoryHost()
    run = cold_pass(host, Clock(TUESDAY_EVENING), state=cold_state(TUE, read=(KANSAS,)))
    assert cli.one_pass(run) == 0
    assert percent(served(host), KANSAS, WED) == 80
    told = "".join(capsys.readouterr())
    assert "cold start: the alerts beside it: RuntimeError" in told
    assert "cold start: the days before: RuntimeError" in told


# --- the live labels and the stop rule ------------------------------------------------------------


def test_the_labels_keep_what_each_cold_day_was_served_with(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    host = MemoryHost()
    record, folder = tmp_path / "frozen", tmp_path / "reads"
    assert cli.one_pass(cold_pass(host, Clock(TUESDAY_EVENING), folder=record)) == 0
    kansas, utah, missouri = (world.DISTRICTS[i] for i in (KANSAS, UTAH, 1))

    class Read:
        rows = tuple(
            type("Row", (), {"district": leaid, "weather": int(COLD)})() for leaid in (kansas, utah)
        )

    monkeypatch.setattr(live_read, "labeled_days", lambda _folder: (WED,))
    monkeypatch.setattr(live_read, "read_day", lambda _folder, _day: Read)
    run = type("Run", (), {"config": ON, "frozen": record, "folder": folder})()
    (line,) = read_cli.cold_notes_lines(run)
    assert "2 districts read on a cold warning day, 2 with what they were served" in line
    notes = cold_notes.notes_of(folder, WED)
    assert {leaid: note.said for leaid, note in notes.items()} == {kansas: 0.8, utah: 0.56}
    assert list(read_cli.cold_notes_lines(run)) == []  # kept once
    off = type("Run", (), {"config": SHUT_OFF, "frozen": record, "folder": tmp_path / "none"})()
    assert list(read_cli.cold_notes_lines(off)) == []
    # The anchor reads them back beside the rows; a day the record calls a day after is no first.
    rows = [live(kansas, "cold"), live(kansas, "cold_after"), live(missouri, "cold"),
            live(kansas, "advisory")]  # fmt: skip
    found = cold_notes.with_notes(rows, folder)
    assert [None if row.cold is None else row.cold.first for row in found] == [
        notes[kansas].first, False, None, None,
    ]  # fmt: skip
    cold_notes.note_path(folder, WED).write_text("{")
    assert cold_notes.notes_of(folder, WED) == {}


def live(leaid: str, weather: str, *, closed: bool = False, day: date = WED) -> an.LiveRow:
    return an.LiveRow(
        day=day, district=leaid, market="616", tier="A",
        label="no_school" if closed else "unnamed", weather=weather,
    )  # fmt: skip


JAN = date(2027, 1, 12)


def told(  # noqa: PLR0913 - a state's days
    state: str, days: int, closed: int, *, start: float = 0.8, said: float | None = None,
    first: bool = True, day: date = JAN,
) -> list[an.LiveRow]:  # fmt: skip
    note = ColdNote(first=first, feels=-20, start=start, said=start if said is None else said)
    return [
        replace(live(f"{state}{k:05d}", "cold", closed=k < closed, day=day), cold=note)
        for k in range(days)
    ]


def lines_of(rows: Sequence[an.LiveRow]) -> tuple[cold_notes.StopLine, ...]:
    line = line_of(ON, USUAL_DAYS)
    assert line is not None
    return cold_notes.stop_lines(rows, line)


def test_the_stop_rule_is_said_by_state_and_loud_only_when_it_is_met() -> None:
    (one,) = lines_of(told("17", 100, 29))
    assert one.met
    assert one.text.startswith(
        "cold start: IL: 100 known district-days on first cold days, 29% with no school; "
        "said 50% or more: 100, 29% with no school. THE STOP RULE IS MET: set cold_start.by_hand "
    )
    # The middle, on the log-odds, of 80% and 29%.
    assert "{il: 0.56}" in one.text
    assert not lines_of(told("17", 99, 0))[0].met  # too few days
    assert not lines_of(told("17", 100, 30))[0].met  # not under 30%
    (up,) = lines_of(told("38", 100, 71, start=0.09))
    assert up.met
    assert "{nd: 0.33}" in up.text
    assert not lines_of(told("38", 100, 70, start=0.09))[0].met


def test_the_stop_rule_counts_true_first_days_of_its_months_only() -> None:
    assert lines_of(told("17", 100, 0, first=False)) == ()
    assert lines_of(told("17", 100, 0, day=date(2027, 4, 1))) == ()
    assert lines_of(told("17", 100, 0, day=date(2026, 12, 18))) == ()
    assert lines_of([live("1700001", "cold", day=JAN)]) == ()  # a day with no note
    mixed = [*told("17", 60, 0), *told("17", 40, 20, said=0.4)]
    (line,) = lines_of(mixed)
    assert line.met  # 100 days, and none of the 60 said at 50% or more had no school
    assert "{il: 0.15}" in line.text
    # Missouri's own record moves only with its own setting.
    (missouri,) = lines_of(told("29", 120, 0))
    assert not missouri.met
    assert "its own record serves it" in missouri.text


def test_the_stop_rule_names_no_number_where_the_mornings_were_warm_and_not_the_start_low() -> None:
    # 100 days that started at 80% and were said at 22% for a warm morning, or a forecast that was
    # not read: three in four had no school. The middle of 80% and 75% would lower the start.
    (warm,) = lines_of(told("17", 100, 75, said=0.22))
    assert warm.met
    assert "by_hand" not in warm.text
    assert "not by where they start (80%)" in warm.text
    # Where more had no school than the start says, it is the start's too.
    (both,) = lines_of(told("17", 100, 95, said=0.22))
    assert "{il: 0.90}" in both.text


def test_the_learn_step_says_it(capsys: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    line = line_of(ON, USUAL_DAYS)
    settings = an.with_cold_start(an.AnchorSettings.of(ON), line)
    rows = (*told("17", 100, 10), *told("39", 50, 45))
    anchor = replace(
        an.fit(settings, exposure(None, **ALL), an.NO_LABELS, {}), labels=an.LiveLabels(rows=rows)
    )
    monkeypatch.setattr(cold_days, "read_days", lambda *_a, **_k: {})
    monkeypatch.setenv("GITHUB_ACTIONS", "true")  # as the step's own run says it: a loud line
    run = replace(run_of(MemoryHost(), source_of()), config=ON, anchor=anchor)  # type: ignore[arg-type]
    cli._cold_learn(run)
    out = "".join(capsys.readouterr())
    assert "::warning::predict learn: cold start: IL: 100 known" in out
    assert "THE STOP RULE IS MET" in out
    assert "predict learn: cold start: OH: 50 known district-days on first cold days, 90%" in out
    cli._cold_learn(replace(run, anchor=replace(anchor, labels=an.NO_LABELS)))
    assert "no known district-day on a first cold day yet" in "".join(capsys.readouterr())
