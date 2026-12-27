"""How cold it feels at 7 AM where school is closed (docs/predict.md, "How cold it feels at 7 AM"):
which days say it, what it says, and that no chance, no other word, no size step, no upload and no
record of the trial's moves for it. Every school, forecast and closing here is SYNTHETIC."""

import json
import math
from collections.abc import Callable, Sequence
from dataclasses import replace
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from predict import test_forecast_adjust as fa_test
from predict import test_frozen as fz
from predict import test_loop, world
from predict import test_trial_pass as tp
from predict.test_opens import closings
from predict.test_publish import MemoryHost
from snowlight.output import dumps_json
from snowlight.predict import artifact, cli, feels, ndfd, parts, serve, trial_serve
from snowlight.predict.config import PredictConfig
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.publish import content_digest
from snowlight.schemas.predictions import (
    MAX_OUTLOOKS,
    Forecast,
    NoThreat,
    PredictionsFile,
    PredictionsPart,
    without_alert_from,
    without_alert_over,
    without_feels,
)
from snowlight.schemas.vocab import Status

KEY, CLOSINGS = tp.KEY, "v1/live/closings.json"
DAY = fa_test.DAY
EVE = DAY - timedelta(days=1)
NEXT = DAY + timedelta(days=1)
AT = datetime.fromisoformat("2026-01-14T11:40:00+00:00")
"""The morning of :data:`DAY`, before the buses."""
CLOSED, DELAYED, REMOTE, EARLY = (
    Status.CLOSED,
    Status.DELAYED,
    Status.REMOTE,
    Status.EARLY_DISMISSAL,
)
ON = world.CONFIG.model_copy(
    update={"serve": world.CONFIG.serve.model_copy(update={"feels_7am": True})}
)
OFF = world.CONFIG.model_copy(
    update={"serve": world.CONFIG.serve.model_copy(update={"feels_7am": False})}
)
type Rows = Sequence[tuple[int, date, Status]]


def degrees_of(data: bytes | PredictionsFile) -> dict[tuple[int, date], int]:
    """Each district-day of a file that says it, and what it says."""
    made = PredictionsFile.from_json_bytes(data) if isinstance(data, bytes) else data
    return {
        (entry.district, day): item.feels_7am
        for entry in made.districts
        for day, item in zip(made.days, entry.days, strict=True)
        if isinstance(item, Forecast) and item.feels_7am is not None
    }


def bare(data: bytes) -> bytes:
    """The bytes with the key taken out of every day, by the plain reading of JSON."""
    document = json.loads(data)
    for entry in document["districts"]:
        for day in entry["days"]:
            day.pop("feels_7am", None)
    return dumps_json(document)


def reading(degrees: int) -> Any:
    return replace(fa_test.forecast(6.0, feels=degrees), run_time=fa_test.RUN, snow_bus=4.0)


READ = Forecasts(
    {
        DAY: {i: reading(10 + i) for i in range(5)},
        NEXT: {i: reading(-20 - i) for i in range(5)},
    }
)
"""Every district read on both days, no two numbers the same."""


def one(  # noqa: PLR0913 - what a test may change
    rows: Rows,
    config: PredictConfig = ON,
    *,
    at: datetime = AT,
    made_at: datetime | None = None,
    read: Forecasts = READ,
    host: MemoryHost | None = None,
    change: Callable[[cli.Pass], None] | None = None,
) -> bytes:
    """The file of one pass at ``at`` with these closings on the map."""
    host = MemoryHost() if host is None else host
    host.files[CLOSINGS] = closings(rows, made_at or at).to_json_bytes()
    run = fz.adjusting_pass(None, fz.Clock(at.strftime("%Y-%m-%dT%H:%M:%S")), host)
    run.config = config
    run.forecast = lambda _model, _days, _now: read
    if change is not None:
        change(run)
    assert cli.one_pass(run, grid=True) == 0
    return host.files[KEY]


def test_the_committed_config_says_it_and_a_config_without_the_line_does_not() -> None:
    assert PredictConfig.load().serve.feels_7am
    fields = world.CONFIG.serve.model_dump()
    del fields["feels_7am"]
    assert not type(world.CONFIG.serve).model_validate(fields).feels_7am


def test_only_a_closed_day_says_it_and_with_its_own_day_s_number() -> None:
    # School 0 (district 1) is closed today, 2 (district 2) delayed, 4 (district 3) remote, 5
    # (district 0) lets out early, 6 (district 4) is closed tomorrow only.
    data = one(
        [(0, DAY, CLOSED), (2, DAY, DELAYED), (4, DAY, REMOTE), (5, DAY, EARLY), (6, NEXT, CLOSED)]
    )
    assert degrees_of(data) == {(1, DAY): 11, (4, NEXT): -24}
    # One school of the district closed and the other delayed: the district's day says it.
    assert degrees_of(one([(0, DAY, CLOSED), (1, DAY, DELAYED)])) == {(1, DAY): 11}
    assert degrees_of(one([(0, DAY, DELAYED), (1, DAY, DELAYED)])) == {}
    # Both days closed: each says its own.
    assert degrees_of(one([(0, DAY, CLOSED), (0, NEXT, CLOSED)])) == {
        (1, DAY): 11,
        (1, NEXT): -21,
    }
    assert degrees_of(one([])) == {}


def test_a_charter_s_closing_counts_and_a_private_school_s_does_not() -> None:
    # School 3 is a charter of district 2: its page shows the district's day. School 7 is private.
    data = one([(3, DAY, CLOSED), (7, DAY, CLOSED)])
    assert degrees_of(data) == {(2, DAY): 12}


def test_a_closing_of_the_day_before_says_nothing_today() -> None:
    # Made at 11 PM in Chicago the evening before, when yesterday was still today there.
    late = datetime.fromisoformat("2026-01-14T05:00:00+00:00")
    assert degrees_of(one([(0, EVE, CLOSED)], at=AT, made_at=late)) == {}


def test_a_day_off_says_nothing() -> None:
    friday = date(2026, 1, 16)
    saturday = friday + timedelta(days=1)
    read = Forecasts({friday: READ.by_day[DAY], saturday: READ.by_day[NEXT]})
    at = datetime.fromisoformat("2026-01-16T11:40:00+00:00")
    data = one([(0, friday, CLOSED), (0, saturday, CLOSED)], at=at, read=read)
    assert degrees_of(data) == {(1, friday): 11}
    made = PredictionsFile.from_json_bytes(data)
    assert all(isinstance(entry.days[1], NoThreat) for entry in made.districts)


@pytest.mark.parametrize(
    ("coldest", "least_cold", "said"),
    [
        (17.0, 23.0, True),
        (16.9, 20.0, False),
        (20.0, 23.1, False),
        (None, 20.0, False),
        (20.0, None, False),
    ],
)
def test_it_is_said_only_where_every_deciding_school_feels_about_that(
    coldest: float | None, least_cold: float | None, said: bool
) -> None:
    found = replace(fa_test.forecast(0.0, feels=20), feels_low=coldest, feels_high=least_cold)
    assert feels.degrees(found) == (20 if said else None)


def test_a_number_out_of_bounds_or_not_read_is_not_said() -> None:
    assert feels.degrees(None) is None
    assert feels.degrees(replace(fa_test.forecast(0.0), feels=None)) is None
    for value, said in ((-80, True), (-81, False), (130, True), (131, False), (0, True)):
        assert (feels.degrees(fa_test.forecast(0.0, feels=value)) == value) is said


def test_the_number_is_the_read_at_7_on_the_district_s_own_clock() -> None:
    """The number is the read's own ``feels``: 7 AM of the day on each zone's clock, whichever
    side of a clock change, and never another day's."""
    for zone, day, utc in (
        ("America/New_York", date(2026, 1, 14), "2026-01-14T12:00:00+00:00"),
        ("America/Chicago", date(2026, 1, 14), "2026-01-14T13:00:00+00:00"),
        ("America/Phoenix", date(2026, 1, 14), "2026-01-14T14:00:00+00:00"),
        ("America/Los_Angeles", date(2026, 1, 14), "2026-01-14T15:00:00+00:00"),
        ("America/New_York", date(2026, 3, 9), "2026-03-09T11:00:00+00:00"),
    ):
        assert ndfd.bus_time(day, zone) == datetime.fromisoformat(utc)


def test_closings_of_another_directory_say_nothing() -> None:
    found = closings([(0, DAY, CLOSED)], AT)
    points = world.points()
    assert feels.closed_days(found, world.STAMP, points) == {(1, DAY)}
    other = world.STAMP.model_copy(update={"generated_on": date(2026, 10, 15)})
    assert feels.closed_days(found, other, points) == frozenset()


def test_no_private_outlook_and_no_day_off_may_say_it() -> None:
    made = PredictionsFile.from_json_bytes(one([(0, DAY, CLOSED)]))
    outlook = next(day for day in made.outlooks if isinstance(day, Forecast))
    document = made.model_dump(mode="json", exclude_defaults=True)
    k = made.outlooks.index(outlook)
    document["outlooks"][k]["feels_7am"] = 10
    with pytest.raises(ValidationError, match="only on a district's day"):
        PredictionsFile.model_validate_json(json.dumps(document))
    with pytest.raises(ValidationError):
        NoThreat.model_validate({"state": "no_threat", "feels_7am": 10})


def test_the_file_is_the_one_made_with_it_off_but_for_the_number() -> None:
    rows = [(0, DAY, CLOSED), (2, NEXT, CLOSED), (6, DAY, CLOSED)]
    on, off = one(rows, ON), one(rows, OFF)
    assert len(degrees_of(on)) == 3
    assert b"feels_7am" not in off
    assert bare(on) == off
    assert cli.FEELS.sub(b"", on) == off
    assert without_feels(PredictionsFile.from_json_bytes(on)).to_json_bytes() == off
    plain = PredictionsFile.from_json_bytes(off)
    assert without_feels(plain) is plain
    assert feels.with_feels(plain, {}) is plain
    assert feels.with_feels(plain, {(1, EVE): 5, (99, DAY): 5}) is plain


def test_the_parts_a_phone_reads_carry_it() -> None:
    data = one([(0, DAY, CLOSED)])
    directory = world.directory()
    found: dict[tuple[int, date], int] = {}
    for part in parts.cut(data, directory.district_ids, directory.school_ids).values():
        found |= degrees_of(PredictionsPart.model_validate_json(part))
    assert found == {(1, DAY): 11}


def test_what_cannot_be_read_costs_the_number_and_nothing_else(capsys: Any) -> None:
    rows = [(0, DAY, CLOSED)]
    off = one(rows, OFF)
    capsys.readouterr()

    def garbled(run: cli.Pass) -> None:
        assert isinstance(run.host, MemoryHost)
        run.host.files[CLOSINGS] = b"{"

    def gone(run: cli.Pass) -> None:
        assert isinstance(run.host, MemoryHost)
        del run.host.files[CLOSINGS]

    assert one(rows, change=garbled) == off
    assert "feels at 7 AM: " in capsys.readouterr().err
    assert one(rows, change=gone) == off
    assert "feels at 7 AM" not in capsys.readouterr().err


@pytest.mark.parametrize("step", ["at_seven", "with_feels", "closed_days"])
def test_a_step_that_fails_leaves_the_file_as_it_was(
    monkeypatch: pytest.MonkeyPatch, capsys: Any, step: str
) -> None:
    off = one([(0, DAY, CLOSED)], OFF)

    def broken(*_args: object) -> None:
        raise RuntimeError(step)

    monkeypatch.setattr(feels, step, broken)
    assert one([(0, DAY, CLOSED)]) == off
    assert "feels at 7 AM: RuntimeError" in capsys.readouterr().err


def test_with_no_forecast_the_closings_are_not_read() -> None:
    read: list[str] = []

    class Host(MemoryHost):
        def read(self, path: str) -> bytes | None:
            read.append(path)
            return super().read(path)

    one([(0, DAY, CLOSED)], read=Forecasts({}), host=Host())
    without = read.count(CLOSINGS)
    read.clear()
    one([(0, DAY, CLOSED)], host=Host())
    assert read.count(CLOSINGS) == without + 1


def test_a_closing_alone_uploads_no_file_and_moves_no_previous_time() -> None:
    """The closing comes between two passes that say the same: the file waits for the grid, as it
    did, and then carries the number; the digest the records are held to does not move."""
    host = MemoryHost()
    clock = fz.Clock(AT.strftime("%Y-%m-%dT%H:%M:%S"))
    run = fz.adjusting_pass(None, clock, host)
    run.config = ON
    run.forecast = lambda _model, _days, _now: READ

    def at(minutes: int, rows: Rows, *, grid: bool = False) -> int:
        """One pass that many minutes on, with those closings: the files gone up so far."""
        now = AT + timedelta(minutes=minutes)
        clock.to(now.strftime("%Y-%m-%dT%H:%M:%S"))
        host.files[CLOSINGS] = closings(rows, now).to_json_bytes()
        assert cli.one_pass(run, grid=grid) == 0
        return host.writes

    at(0, [], grid=True)
    writes = at(5, [])
    first = host.files[KEY]
    assert at(10, []) == writes  # the same file: nothing goes up
    assert at(15, [(0, DAY, CLOSED)]) == writes
    assert host.files[KEY] == first
    assert at(35, [(0, DAY, CLOSED)], grid=True) == writes + 1
    assert degrees_of(host.files[KEY]) == {(1, DAY): 11}
    assert content_digest(host.files[KEY]) == content_digest(first)


@pytest.mark.parametrize("served", ["A", "C"])
def test_a_night_and_a_morning_of_passes_are_the_same_but_for_the_number(
    tmp_path: Path, served: str
) -> None:
    """The trial's own passes (docs/predict.md, "The trial on the passes"), each file the next
    one's last file: with it on, every file, every frozen record, the state the next pass reads and
    the trial's sizes are those with it off, but for the number."""
    found: dict[bool, Any] = {}
    deep = {i: reading(10 + i) for i in range(5)}
    for on in (False, True):
        folder = tmp_path / str(on)
        folder.mkdir()
        clock = fz.Clock(tp.TIMES[0])
        host = MemoryHost()
        run = tp.known_pass(folder, clock, host)
        run.config = ON if on else OFF
        run.trial = tp.trial_run(lambda: trial_serve.files_of(tp.switch(served), (tp.FIT,)))
        run.forecast = lambda _model, days, _now: Forecasts(dict.fromkeys(days, deep))
        files = []
        for at in tp.TIMES:
            clock.to(at)
            rows = [(k, DAY, CLOSED) for k in (0, 2, 4, 5, 6)]
            host.files[CLOSINGS] = closings(rows, clock()).to_json_bytes()
            assert cli.one_pass(run, grid=True) == 0
            files.append(host.files[KEY])
        found[on] = (files, tp._frozen(folder), tp._state(run), run.trial.sizes, set(host.files))
    off, on_ = found[False], found[True]
    assert all(degrees_of(data) for data in on_[0])
    assert [bare(data) for data in on_[0]] == off[0]
    assert any(tp._lined(data) for data in off[0]) is (served == "C")
    assert off[1]
    assert on_[1:] == off[1:]


def test_on_every_day_of_the_worst_case_it_costs_the_file_nothing_else(capsys: Any) -> None:
    """The least worst case has no room for it on every day: the file goes out as it was before,
    never a step further down, late alerts and alerts over tried only after."""
    model = artifact.load()
    districts = math.ceil(len(model.districts) * test_loop.GROWTH)
    schools = math.ceil(len(model.private) * test_loop.GROWTH)
    least = test_loop.worst_case_file(
        districts, districts, schools=schools, outlooks=MAX_OUTLOOKS, records=False,
        previous=False,
    )  # fmt: skip
    plain = test_loop.parsed(least)
    cold = {(entry.district, day): -80 for entry in plain.districts for day in plain.days}
    said = feels.with_feels(plain, cold)
    written = {id(plain): least, id(said): dumps_json(said.to_json_value())}
    assert len(written[id(said)]) - len(least) == len(b'"feels_7am":-80,') * 2 * districts
    assert len(written[id(said)]) > test_loop.SETTINGS.budget_raw_bytes

    def lighter(made: PredictionsFile) -> PredictionsFile | None:
        for step in (without_feels, without_alert_from, without_alert_over):
            if (found := step(made)) is not made:
                return found
        return None

    tried: list[serve.Fit] = []

    def make(fit: serve.Fit, _nights: Any) -> PredictionsFile:
        tried.append(fit)
        return said

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(
            PredictionsFile, "to_json_bytes", lambda self: dumps_json(self.to_json_value())
        )
        made, data, _packed, _withheld = cli.fitted(make, test_loop.SETTINGS, lighter=lighter)
    assert (data, made) == (least, plain)
    assert tried == [serve.Fit.WHOLE]
    assert "with how cold it feels said; published it with none said" in capsys.readouterr().err
