"""C, the trial, in the competitor job: the per-issue C files beside the pairs, the backfill and
the trial's files on the host (every value made up)."""

import json
from collections.abc import Mapping
from dataclasses import replace
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import pytest

from competitor import test_places_truth as fixtures
from competitor.fakes import FakeReader
from competitor.test_pass import DAY, _world, _zips
from snowlight.competitor import (
    blend,
    cli,
    mapping,
    pairs,
    served,
    trial_issue,
)
from snowlight.competitor.pairs import Issue, PairFile
from snowlight.live.publishers import DirPublisher, PublishError
from snowlight.predict import trial

START = datetime(2026, 12, 7, 3, tzinfo=UTC)


def _settings(start: datetime = START) -> trial.Settings:
    settings = trial.load_settings()
    return settings.model_copy(update={"rule": settings.rule.model_copy(update={"start": start})})


def _setup(fits: tuple[trial.Fit, ...] = ()) -> trial_issue.Setup:
    settings = _settings()
    model = trial.load_model(settings.model.sha256)
    return trial_issue.Setup(model, settings, trial.model_sha256(settings), fits)


def _maker(
    index: trial_issue.Index | None = None, read: trial_issue.Read | None = None
) -> trial_issue.Maker:
    return trial_issue.Maker(
        _setup(),
        index or trial_issue.Index(),
        START,
        read=read or trial_issue.blend_read(FakeReader(3)),  # type: ignore[arg-type]
    )


class Asked(FakeReader):
    """A made-up reader that keeps every (cycle, hour) and field any of its reads asked for."""

    def __init__(self, points: int) -> None:
        super().__init__(points)
        self.every: dict[tuple[datetime, int], set[blend.Field]] = {}

    def read(self, wanted: Any) -> Any:
        for key, fields in wanted.items():
            self.every.setdefault(key, set()).update(fields)
        return super().read(wanted)


def _own(world: cli.World, pair: PairFile) -> tuple[mapping.Inputs, datetime]:
    """C's own blend read for a pair (the fake blend's values do not depend on the cycle)."""
    read = trial_issue.blend_read(world.reader)
    return trial_issue.c_blend(read, pair, _zips(world).zone, None)


def _parts(
    world: cli.World, issue: Issue, day: date = DAY
) -> tuple[PairFile, dict[str, Any], mapping.Inputs, datetime]:
    pair, found, _ = cli.issue_parts(world, _zips(world), day, issue)
    return (pair, found, *_own(world, pair))


def _predictions(**day: Any) -> dict[str, Any]:
    found = fixtures._predictions()
    district = found["districts"][0]  # type: ignore[index]
    entry = dict(district["days"][0])
    entry["why"] = {"base": {"kind": "class", "points": 62, "alert": "winter_storm_warning"}}
    entry.update(day)
    district["days"][0] = entry
    return found


class Recording(DirPublisher):
    """A folder host that records each publish (one publish is one commit on the live host)."""

    def __init__(self, root: Path) -> None:
        super().__init__(root)
        object.__setattr__(self, "commits", [])

    def write(self, files: Mapping[str, bytes]) -> None:
        self.commits.append(sorted(files))  # type: ignore[attr-defined]
        super().write(files)


def _clock(at: datetime) -> Any:
    return lambda: at


def _raise(*_args: object) -> Any:
    raise ValueError("x")


def _reader(world: cli.World) -> Any:
    return lambda data: pairs.from_bytes(data, world.zctas)


# --- the C file at an issue -----------------------------------------------------------------------


def test_the_c_file_is_written_in_the_same_publish_as_its_pair(tmp_path: Path) -> None:
    world = _world(_predictions())
    store = Recording(tmp_path / "host")
    maker = _maker()
    made = cli.run_issues(
        world,
        store,
        _zips(world),
        [(DAY, Issue.MORNING)],
        _clock(datetime(2026, 12, 7, 16, tzinfo=UTC)),
        trial=maker,
    )
    assert made == 1
    key = trial_issue.key_of(DAY, Issue.MORNING)
    assert store.commits == [  # type: ignore[attr-defined]
        sorted([pairs.key_of(DAY, Issue.MORNING), key, trial_issue.INDEX_KEY, pairs.INDEX_KEY])
    ]
    found = trial_issue.from_bytes(store.read(key) or b"")
    assert found.predictions_at == "2026-12-07T10:37:00Z"
    # The pair reads the 09Z cycle at 11:00; C the newest posted when the 10:37 file was made.
    assert found.pair_cycle == datetime(2026, 12, 7, 9, tzinfo=UTC)
    assert found.cycle == datetime(2026, 12, 7, 8, tzinfo=UTC)
    assert found.morning == 1  # the 10:37 file serves the morning phase
    assert found.served == "A"
    assert found.fit is None
    assert found.model == trial.model_sha256(_settings())
    (row,) = found.rows
    assert (row.k, row.leaid, row.state, row.weight, row.a, row.warning) == (
        1,
        "3600001",
        "NY",
        3,
        62,
        1,
    )
    assert row.c == row.c_job
    # The blend's made-up hours give 0.5 inch an hour, 4 to 10 UTC, at every ZIP code.
    assert row.snow == 350
    assert row.ice == 0
    settings = _settings()
    model = trial.load_model(settings.model.sha256)
    expect = trial.chance(
        model, np.array([0.62]), np.array([3.5]), np.array([0.0]), np.array([1.0]), np.ones(1)
    )
    assert row.c == trial.whole_percent(expect, 0.01, 0.99)[0]
    index = trial_issue.index_of(store.read(trial_issue.INDEX_KEY))
    assert index.made[(DAY.isoformat(), "morning")]["districts"] == 1
    # Asked again: nothing new, nothing written.
    again = trial_issue.Maker(_setup(), index, START)
    assert not again.wanted(DAY, Issue.MORNING)


def test_a_stale_paired_file_gets_no_blend_cycle_newer_than_the_one_posted_when_it_was_made(
    tmp_path: Path,
) -> None:
    # The 11:00 issue pairs a file made at 03:07 (the passes after it failed). The pair reads the
    # 09Z cycle at its moment; the pass that made the file could have read 01Z at the newest.
    world = _world({**_predictions(), "generated_at": "2026-12-07T03:07:00Z"})
    zips = _zips(world)
    at = datetime(2026, 12, 7, 16, tzinfo=UTC)
    posted = datetime(2026, 12, 7, 1, tzinfo=UTC)
    key = trial_issue.key_of(DAY, Issue.MORNING)
    asked = Asked(3)
    store = DirPublisher(tmp_path / "host")
    maker = _maker(read=trial_issue.blend_read(asked))  # type: ignore[arg-type]
    cli.run_issues(world, store, zips, [(DAY, Issue.MORNING)], _clock(at), trial=maker)
    cf = trial_issue.from_bytes(store.read(key) or b"")
    assert cf.pair_cycle == datetime(2026, 12, 7, 9, tzinfo=UTC)
    assert cf.cycle == posted
    assert cf.morning == 0  # the file's own phase: it was made in the evening one
    assert asked.every
    assert max(cycle for cycle, _ in asked.every) == posted
    assert set().union(*asked.every.values()) <= set(trial_issue.C_FIELDS)
    # The backfill makes the same file, and reads no newer cycle either.
    again = Asked(3)
    other = DirPublisher(tmp_path / "other")
    cli.run_issues(world, other, zips, [(DAY, Issue.MORNING)], _clock(at))
    trial_issue.backfill(
        trial_issue.Backfill(
            world.predictions_at,
            trial_issue.blend_read(again),  # type: ignore[arg-type]
            world.directory,
        ),
        other,
        zips,
        _maker(),
        24,
        _clock(at),
        _reader(world),
    )
    assert other.read(key) == store.read(key)
    assert max(cycle for cycle, _ in again.every) == posted


def test_c_reads_its_own_cycle_only_where_the_pair_s_is_newer_and_never_holds_a_newer_one() -> None:
    world = _world(_predictions())
    zips = _zips(world)
    pair, found, inputs = cli.issue_parts(world, zips, DAY, Issue.MORNING)
    asked = Asked(3)
    read = trial_issue.blend_read(asked)  # type: ignore[arg-type]
    # The pair stepped back past a file missing from the bucket, older than C's newest: C takes
    # the pair's own read.
    stepped = replace(pair, cycle=datetime(2026, 12, 7, 6, tzinfo=UTC))
    own, cycle = trial_issue.c_blend(read, stepped, zips.zone, inputs)
    assert (own is inputs, cycle, asked.every) == (True, stepped.cycle, {})
    # A file missing from C's own newest cycle steps C back an hour, as the pair's read does.
    missing = Asked(3)
    real = missing.read
    tries = iter([True])

    def gone_once(wanted: Any) -> Any:
        if next(tries, False):
            raise blend.MissingFileError("not in the bucket")
        return real(wanted)

    object.__setattr__(missing, "read", gone_once)
    _, cycle = trial_issue.c_blend(
        trial_issue.blend_read(missing),  # type: ignore[arg-type]
        pair,
        zips.zone,
        inputs,
    )
    assert cycle == datetime(2026, 12, 7, 7, tzinfo=UTC)
    # A cycle newer than the one posted when our file was made is refused, and with no read C
    # is not made from the pair's.
    with pytest.raises(trial_issue.TrialFileError, match="newer than"):
        trial_issue.c_file(_setup(), pair, found, world.directory, zips, inputs, pair.cycle)
    with pytest.raises(trial_issue.TrialFileError, match="no blend read"):
        trial_issue.c_blend(None, pair, zips.zone, inputs)

    def ahead(*_args: object) -> Any:
        return None, pair.cycle

    with pytest.raises(trial_issue.TrialFileError, match="newer than"):
        trial_issue.c_blend(ahead, pair, zips.zone, inputs)


def test_a_calm_issue_writes_an_empty_list_and_c_is_left_at_a_where_it_does_not_apply() -> None:
    world = _world(fixtures._predictions())
    pair, found, inputs, cycle = _parts(world, Issue.MORNING)
    calm = {
        **found,
        "districts": [{**d, "days": [{"state": "no_threat"}] * 2} for d in found["districts"]],
    }
    made = trial_issue.c_file(_setup(), pair, calm, world.directory, _zips(world), inputs, cycle)
    assert made.rows == ()
    assert b'"districts":[]' in trial_issue.to_bytes(made)
    # Off the blend's grid (no 7 AM temperature): no row.
    off = replace(inputs, t=np.full(3, np.nan))
    made = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), off, cycle)
    assert made.rows == ()
    # With nothing active C needs no blend; with a district active it does.
    assert not trial_issue.any_active(DAY, calm, world.directory)
    made = trial_issue.c_file(_setup(), pair, calm, world.directory, _zips(world), None, cycle)
    assert made.rows == ()
    active = _world(_predictions())
    pair, found, _, cycle = _parts(active, Issue.MORNING)
    assert trial_issue.any_active(DAY, found, active.directory)
    with pytest.raises(trial_issue.TrialFileError, match="read no blend"):
        trial_issue.c_file(_setup(), pair, found, active.directory, _zips(active), None, cycle)
    # A file that does not hold the day says yes, and C says why it makes none, as before.
    assert trial_issue.any_active(date(2026, 12, 20), found, active.directory)


def test_a_calm_issue_reads_no_blend_of_c_s_own_at_the_issue_or_in_the_backfill(
    tmp_path: Path,
) -> None:
    # Our file at 10:37 holds no active district: C's own cycle (08Z) is older than the pair's
    # (09Z), and before, C read it anyway, one more blend read on every calm issue.
    world = _world(_predictions(state="no_threat"))
    zips = _zips(world)
    at = datetime(2026, 12, 7, 16, tzinfo=UTC)
    key = trial_issue.key_of(DAY, Issue.MORNING)
    asked = Asked(3)
    store = DirPublisher(tmp_path / "host")
    maker = _maker(read=trial_issue.blend_read(asked))  # type: ignore[arg-type]
    cli.run_issues(world, store, zips, [(DAY, Issue.MORNING)], _clock(at), trial=maker)
    cf = trial_issue.from_bytes(store.read(key) or b"")
    assert cf.rows == ()
    assert asked.every == {}
    pair, _, _ = cli.issue_parts(world, zips, DAY, Issue.MORNING)
    assert cf.pair_cycle == datetime(2026, 12, 7, 9, tzinfo=UTC)
    assert cf.cycle == trial_issue.c_cycle(pair) == datetime(2026, 12, 7, 8, tzinfo=UTC)
    # The backfill makes the same file and reads nothing either.
    again = Asked(3)
    other = DirPublisher(tmp_path / "other")
    cli.run_issues(world, other, zips, [(DAY, Issue.MORNING)], _clock(at))
    made = trial_issue.backfill(
        trial_issue.Backfill(
            world.predictions_at,
            trial_issue.blend_read(again),  # type: ignore[arg-type]
            world.directory,
        ),
        other,
        zips,
        _maker(),
        24,
        _clock(at),
        _reader(world),
    )
    assert made == 1
    assert other.read(key) == store.read(key)
    assert again.every == {}
    # An active issue still reads C's own cycle (08Z), and no newer one.
    busy = Asked(3)
    active = _world(_predictions())
    cli.run_issues(
        active,
        DirPublisher(tmp_path / "busy"),
        _zips(active),
        [(DAY, Issue.MORNING)],
        _clock(at),
        trial=_maker(read=trial_issue.blend_read(busy)),  # type: ignore[arg-type]
    )
    assert max(cycle for cycle, _ in busy.every) == datetime(2026, 12, 7, 8, tzinfo=UTC)


def test_a_file_made_before_the_evening_phase_keeps_a() -> None:
    world = _world(_predictions())
    pair, found, inputs = cli.issue_parts(world, _zips(world), DAY, Issue.EVENING)
    early = replace(pair, predictions_at="2026-12-07T02:20:00Z")
    made = trial_issue.c_file(
        _setup(), early, found, world.directory, _zips(world), *_own(world, early)
    )
    assert made.morning is None
    assert [(r.a, r.c, r.c_job) for r in made.rows] == [(62, 62, 62)]
    on_time = replace(pair, predictions_at="2026-12-07T02:37:00Z")
    made = trial_issue.c_file(
        _setup(), on_time, found, world.directory, _zips(world), *_own(world, on_time)
    )
    assert made.morning == 0
    assert made.cycle == datetime(2026, 12, 7, 0, tzinfo=UTC)  # the pair's is 01Z
    with pytest.raises(trial_issue.TrialFileError, match="does not read"):
        trial_issue.c_file(
            _setup(),
            replace(pair, predictions_at=""),
            found,
            world.directory,
            _zips(world),
            inputs,
            pair.cycle,
        )


def test_a_stage_2_trial_line_is_taken_off_for_a_and_kept_as_the_published_c() -> None:
    world = _world(_predictions())
    lined = _predictions(p_no_school=0.70)
    lined["districts"][0]["days"][0]["why"]["reasons"] = [{"kind": "trial", "points": 8}]
    pair, _, inputs, cycle = _parts(world, Issue.MORNING)
    made = trial_issue.c_file(_setup(), pair, lined, world.directory, _zips(world), inputs, cycle)
    (row,) = made.rows
    assert (row.a, row.c, made.served) == (62, 70, "C")


def test_the_fit_used_is_the_newest_committed_before_the_paired_file() -> None:
    world = _world(_predictions())
    pair, found, inputs, cycle = _parts(world, Issue.MORNING)
    zips = _zips(world)
    settings = _settings()
    model_id = trial.model_sha256(settings)
    fit = trial.Fit(
        through=date(2026, 12, 4),
        made_at=datetime(2026, 12, 7, 10, 0, tzinfo=UTC),
        winter="2026-27",
        model=model_id,
        beta=tuple(trial.load_model(settings.model.sha256).beta.tolist()),
        keys={"NY|2026-27": 1.5},
        rows=1,
        days=1,
    ).sealed()
    made = trial_issue.c_file(_setup((fit,)), pair, found, world.directory, zips, inputs, cycle)
    assert made.fit == {
        "through": "2026-12-04",
        "made_at": "2026-12-07T10:00:00Z",
        "sha256": fit.sha256,
    }
    base = trial_issue.c_file(_setup(), pair, found, world.directory, zips, inputs, cycle)
    assert made.rows[0].c > base.rows[0].c  # NY's key lifts C
    # Made 30 minutes before the file, the fit counts; made 5 minutes before, not yet committed.
    late = replace(fit, made_at=datetime(2026, 12, 7, 10, 32, tzinfo=UTC)).sealed()
    later = trial_issue.c_file(_setup((late,)), pair, found, world.directory, zips, inputs, cycle)
    assert later.fit is None


def test_no_c_without_the_model_and_a_failure_in_c_never_stops_the_pair(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    store = DirPublisher(tmp_path / "host")
    broken = _maker()
    monkeypatch.setattr(trial, "MODEL_PATH", tmp_path / "missing.json")
    monkeypatch.setattr(trial.load_model, "__defaults__", (tmp_path / "missing.json",))
    assert trial_issue.maker_of(store) is None
    assert "no C this run" in capsys.readouterr().out
    world = _world(_predictions())
    monkeypatch.setattr(trial_issue, "c_file", _raise)
    made = cli.run_issues(
        world,
        store,
        _zips(world),
        [(DAY, Issue.MORNING)],
        _clock(datetime(2026, 12, 7, 16, tzinfo=UTC)),
        trial=broken,
    )
    assert made == 1
    assert store.read(pairs.key_of(DAY, Issue.MORNING)) is not None
    assert store.read(trial_issue.key_of(DAY, Issue.MORNING)) is None
    assert store.read(trial_issue.INDEX_KEY) is None
    assert "no C (ValueError" in capsys.readouterr().out


class Failing(DirPublisher):
    """A folder host whose reads of some keys fail as the live writer's do (HTTP 502)."""

    def __init__(self, root: Path, bad: set[str]) -> None:
        super().__init__(root)
        object.__setattr__(self, "bad", bad)

    def read(self, key: str) -> bytes | None:
        if key in self.bad:  # type: ignore[attr-defined]
            raise PublishError(f"read {key}: HTTP 502")
        return super().read(key)


def test_a_failed_read_of_the_trial_s_index_or_fits_makes_no_c_and_never_stops_the_pairs(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    world = _world(_predictions())
    at = datetime(2026, 12, 7, 16, tzinfo=UTC)
    for bad in (trial_issue.INDEX_KEY, trial_issue.FITS_KEY):
        store = Failing(tmp_path / bad.replace("/", "-"), {bad})
        store.write({trial_issue.FITS_KEY: trial_issue.fits_bytes([])})
        assert trial_issue.maker_of(store) is None  # not C from the base fit: C waits a run
        assert "no C this run (read v1/competitor/trial/" in capsys.readouterr().out
        made = cli.run_issues(
            world, store, _zips(world), [(DAY, Issue.MORNING)], _clock(at), trial=None
        )
        assert made == 1
        assert store.read(pairs.key_of(DAY, Issue.MORNING)) is not None


def test_an_index_that_does_not_read_is_never_written_over(tmp_path: Path) -> None:
    store = DirPublisher(tmp_path / "host")
    store.write({trial_issue.INDEX_KEY: b"{"})
    assert trial_issue.maker_of(store) is None
    assert store.read(trial_issue.INDEX_KEY) == b"{"
    store.write({trial_issue.INDEX_KEY: b"[]", trial_issue.FITS_KEY: b"{"})
    with pytest.raises(trial_issue.TrialFileError):
        trial_issue.index_of(b"[]")
    with pytest.raises(trial_issue.TrialFileError):
        trial_issue.fits_of(b"{")
    with pytest.raises(trial_issue.TrialFileError):
        trial_issue.fits_of(b'{"schema_version": 1}')
    store.write({trial_issue.INDEX_KEY: trial_issue.Index().to_bytes(START)})
    maker = trial_issue.maker_of(store)
    assert maker is not None
    assert maker.setup.fits == ()  # fits.json does not read: C from the base, logged


def test_a_blend_error_makes_neither_the_pair_nor_its_c(tmp_path: Path) -> None:
    class Gone(FakeReader):
        def read(self, wanted: Any) -> Any:  # noqa: ARG002 - nothing is held
            raise blend.MissingFileError("not in the bucket")

    world = replace(_world(_predictions()), reader=Gone(3))  # type: ignore[arg-type]
    store = DirPublisher(tmp_path / "host")
    at = datetime(2026, 12, 7, 16, tzinfo=UTC)
    assert (
        cli.run_issues(
            world, store, _zips(world), [(DAY, Issue.MORNING)], _clock(at), trial=_maker()
        )
        == 0
    )
    assert store.read(pairs.INDEX_KEY) is None
    assert store.read(trial_issue.INDEX_KEY) is None


# --- the backfill ---------------------------------------------------------------------------------


def _backfill_world(world: cli.World) -> trial_issue.Backfill:
    read = trial_issue.blend_read(world.reader)
    return trial_issue.Backfill(world.predictions_at, read, world.directory)


def test_the_backfill_makes_the_c_file_of_a_pair_with_none_and_touches_no_pair(
    tmp_path: Path,
) -> None:
    world = _world(_predictions())
    zips = _zips(world)
    store = Recording(tmp_path / "host")
    at = datetime(2026, 12, 7, 16, tzinfo=UTC)
    cli.run_issues(world, store, zips, [(DAY, Issue.EVENING), (DAY, Issue.MORNING)], _clock(at))
    pair_files = {k: store.read(k) for k in (pairs.INDEX_KEY, pairs.key_of(DAY, Issue.MORNING))}
    maker = _maker()
    made = trial_issue.backfill(
        _backfill_world(world), store, zips, maker, 24, _clock(at), _reader(world)
    )
    assert made == 2
    assert store.commits[-1] == sorted(  # type: ignore[attr-defined]
        [trial_issue.key_of(DAY, i) for i in Issue] + [trial_issue.INDEX_KEY]
    )
    assert all(store.read(k) == v for k, v in pair_files.items())
    # The backfilled file is the one made at the issue: C's own cycle and our file then.
    direct = _maker()
    pair, found, inputs = cli.issue_parts(world, zips, DAY, Issue.MORNING)
    direct.add(pair, found, world.directory, zips, inputs)
    key = trial_issue.key_of(DAY, Issue.MORNING)
    assert direct.files(at)[key] == store.read(key)
    # Nothing new next run: nothing written.
    again = trial_issue.Maker(
        _setup(), trial_issue.index_of(store.read(trial_issue.INDEX_KEY)), START
    )
    count = len(store.commits)  # type: ignore[attr-defined]
    assert (
        trial_issue.backfill(
            _backfill_world(world), store, zips, again, 24, _clock(at), _reader(world)
        )
        == 0
    )
    assert len(store.commits) == count  # type: ignore[attr-defined]


def test_the_backfill_gives_up_on_a_c_that_does_not_compute_after_two_days(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    world = _world(_predictions())
    zips = _zips(world)
    store = DirPublisher(tmp_path / "host")
    at = datetime(2026, 12, 7, 16, tzinfo=UTC)
    cli.run_issues(world, store, zips, [(DAY, Issue.MORNING)], _clock(at))
    monkeypatch.setattr(trial_issue, "c_file", _raise)
    counted = Asked(3)

    def run(now: datetime) -> trial_issue.Index:
        index = trial_issue.index_of(store.read(trial_issue.INDEX_KEY))
        world_c = trial_issue.Backfill(
            world.predictions_at,
            trial_issue.blend_read(counted),  # type: ignore[arg-type]
            world.directory,
        )
        maker = _maker(index)
        trial_issue.backfill(world_c, store, zips, maker, 24, _clock(now), _reader(world))
        return trial_issue.index_of(store.read(trial_issue.INDEX_KEY))

    # Within two days of the issue it is asked again next run, recorded nowhere.
    assert run(at).have() == set()
    assert "no C (ValueError('x')); asked again next run" in capsys.readouterr().out
    # Two days on it is given up for good, so later runs read nothing for it.
    index = run(datetime(2026, 12, 9, 12, tzinfo=UTC))
    assert index.skipped[(DAY.isoformat(), "morning")]["why"] == "C failed: ValueError('x')"
    counted.every.clear()
    run(datetime(2027, 1, 20, 16, tzinfo=UTC))
    assert counted.every == {}


def test_a_day_that_does_not_read_is_asked_again_then_given_up_and_never_stops_the_backfill(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Whether any district is active is asked before C's own blend read, outside the handling
    of a C that does not compute: a day entry that does not read must still be asked again and
    then given up, never leave the backfill before it writes (every run would stop there)."""
    world = _world(_predictions())
    zips = _zips(world)
    store = DirPublisher(tmp_path / "host")
    at = datetime(2026, 12, 7, 16, tzinfo=UTC)
    cli.run_issues(world, store, zips, [(DAY, Issue.MORNING)], _clock(at))

    def broken(_entry: Mapping[str, Any]) -> Any:
        raise KeyError("p_no_school")

    monkeypatch.setattr(trial, "active", broken)
    found = served.parse(world.predictions_at(pairs.issued_at(DAY, Issue.MORNING)))
    assert trial_issue.any_active(DAY, found, world.directory)  # yes, as for a day not held

    def run(now: datetime) -> tuple[int, trial_issue.Index]:
        index = trial_issue.index_of(store.read(trial_issue.INDEX_KEY))
        made = trial_issue.backfill(
            _backfill_world(world), store, zips, _maker(index), 24, _clock(now), _reader(world)
        )
        return made, trial_issue.index_of(store.read(trial_issue.INDEX_KEY))

    made, index = run(at)
    assert (made, index.have()) == (0, set())
    assert "no C (KeyError('p_no_school')); asked again next run" in capsys.readouterr().out
    made, index = run(datetime(2026, 12, 9, 12, tzinfo=UTC))
    assert made == 0
    assert index.skipped[(DAY.isoformat(), "morning")]["why"] == "C failed: KeyError('p_no_school')"


def test_the_backfill_gives_up_on_a_blend_that_cannot_cover_its_window_after_two_days(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A paired file many hours stale gives C a cycle whose hours end before the window does, so
    the blend plan refuses it (a BlendError, not a missing file): asked again within two days,
    then given up for good like a missing file, so later runs do not read it again."""
    world = _world(_predictions())
    zips = _zips(world)
    store = DirPublisher(tmp_path / "host")
    at = datetime(2026, 12, 7, 16, tzinfo=UTC)
    cli.run_issues(world, store, zips, [(DAY, Issue.MORNING)], _clock(at))

    def refuse(*_args: object, **_kwargs: object) -> None:
        raise blend.BlendError("the window ends past f036")

    monkeypatch.setattr(trial_issue, "c_blend", refuse)

    def run(now: datetime) -> trial_issue.Index:
        index = trial_issue.index_of(store.read(trial_issue.INDEX_KEY))
        maker = _maker(index)
        trial_issue.backfill(
            _backfill_world(world), store, zips, maker, 24, _clock(now), _reader(world)
        )
        return trial_issue.index_of(store.read(trial_issue.INDEX_KEY))

    assert run(at).have() == set()
    assert "not made (BlendError: the window ends past f036)" in capsys.readouterr().out
    index = run(datetime(2026, 12, 9, 12, tzinfo=UTC))
    assert index.skipped[(DAY.isoformat(), "morning")]["why"] == (
        "given up after 2 days: BlendError: the window ends past f036"
    )


def test_the_backfill_records_what_can_never_have_a_c_file(tmp_path: Path) -> None:
    world = _world(_predictions())
    zips = _zips(world)
    store = DirPublisher(tmp_path / "host")
    at = datetime(2026, 12, 7, 16, tzinfo=UTC)
    cli.run_issues(world, store, zips, [(DAY, Issue.MORNING)], _clock(at))
    entries = pairs.index_entries(store.read(pairs.INDEX_KEY))
    skipped = [{"day": "2026-12-08", "issue": "evening", "why": "our file was of another edition"}]
    store.write({pairs.INDEX_KEY: pairs.index_bytes(entries, at, skipped)})
    other = replace(
        world,
        predictions_at=lambda _m: json.dumps(
            {**_predictions(), "generated_at": "2026-12-07T10:07:00Z"}
        ).encode(),
    )
    maker = _maker()
    trial_issue.backfill(_backfill_world(other), store, zips, maker, 24, _clock(at), _reader(world))
    index = trial_issue.index_of(store.read(trial_issue.INDEX_KEY))
    assert (
        index.skipped[("2026-12-08", "evening")]["why"]
        == "no pair: our file was of another edition"
    )
    assert (
        index.skipped[("2026-12-07", "morning")]["why"]
        == "our file then is not the one the pair holds"
    )
    assert index.made == {}


def _c(world: cli.World, issue: Issue, day: date = DAY) -> trial_issue.CFile:
    pair, found, inputs, cycle = _parts(world, issue, day)
    return trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)


# --- the host -------------------------------------------------------------------------------------


def test_the_trial_s_changing_files_are_read_through_the_writer(tmp_path: Path) -> None:
    public = {trial_issue.SWITCH_KEY: b"stale", trial_issue.key_of(DAY, Issue.MORNING): b"c file"}

    def answer(request: httpx.Request) -> httpx.Response:
        found = public.get(request.url.path.removeprefix("/"))
        return httpx.Response(404) if found is None else httpx.Response(200, content=found)

    writer = DirPublisher(tmp_path)
    writer.write(dict.fromkeys(trial_issue.THROUGH_WRITER, b"now"))
    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        store = cli.PagesStore(cli.Http(client), "https://live.invalid/", writer)
        for key in (trial_issue.INDEX_KEY, trial_issue.FITS_KEY, trial_issue.SWITCH_KEY):
            assert store.read(key) == b"now"
        assert store.read(trial_issue.key_of(DAY, Issue.MORNING)) == b"c file"


def test_the_trial_s_files_are_kept_for_good() -> None:
    keys = [
        trial_issue.key_of(DAY, Issue.MORNING),
        trial_issue.INDEX_KEY,
        trial_issue.FITS_KEY,
        trial_issue.SWITCH_KEY,
        pairs.kept_key("2026-12"),
    ]
    assert pairs.TRIAL_PREFIX in pairs.KEPT_FOR_GOOD
    assert all(k.startswith(pairs.KEPT_FOR_GOOD) for k in keys)
    assert not any(k.startswith(prune) for k in keys for prune in pairs.PRUNABLE)
    assert not any(
        kept.startswith(prune) or prune.startswith(kept)
        for kept in pairs.KEPT_FOR_GOOD
        for prune in pairs.PRUNABLE
    )
    assert pairs.key_of(DAY, Issue.MORNING).startswith(pairs.PRUNABLE)


def test_a_c_file_round_trips_and_one_that_does_not_read_is_refused() -> None:
    world = _world(_predictions())
    cf = _c(world, Issue.MORNING)
    assert trial_issue.from_bytes(trial_issue.to_bytes(cf)) == cf
    body = json.loads(trial_issue.to_bytes(cf))
    for bad, why in (
        ({**body, "schema_version": 2}, "schema"),
        ({**body, "columns": ["k"]}, "columns"),
        ({**body, "districts": [[1]]}, "every column"),
        ({k: v for k, v in body.items() if k != "cycle"}, "does not read"),
    ):
        with pytest.raises(trial_issue.TrialFileError, match=why):
            trial_issue.from_bytes(json.dumps(bad).encode())
