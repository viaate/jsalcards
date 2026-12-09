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
    trial_issue,
)
from snowlight.competitor.pairs import Issue
from snowlight.live.publishers import DirPublisher
from snowlight.predict import trial

START = datetime(2026, 12, 7, 3, tzinfo=UTC)


def _settings(start: datetime = START) -> trial.Settings:
    settings = trial.load_settings()
    return settings.model_copy(update={"rule": settings.rule.model_copy(update={"start": start})})


def _setup(fits: tuple[trial.Fit, ...] = ()) -> trial_issue.Setup:
    settings = _settings()
    model = trial.load_model(settings.model.sha256)
    return trial_issue.Setup(model, settings, trial.model_sha256(settings), fits)


def _maker(index: trial_issue.Index | None = None) -> trial_issue.Maker:
    return trial_issue.Maker(_setup(), index or trial_issue.Index(), START)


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
    assert found.cycle == datetime(2026, 12, 7, 9, tzinfo=UTC)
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


def test_a_calm_issue_writes_an_empty_list_and_c_is_left_at_a_where_it_does_not_apply() -> None:
    world = _world(fixtures._predictions())
    pair, found, inputs = cli.issue_parts(world, _zips(world), DAY, Issue.MORNING)
    calm = {
        **found,
        "districts": [{**d, "days": [{"state": "no_threat"}] * 2} for d in found["districts"]],
    }
    made = trial_issue.c_file(_setup(), pair, calm, world.directory, _zips(world), inputs)
    assert made.rows == ()
    assert b'"districts":[]' in trial_issue.to_bytes(made)
    # Off the blend's grid (no 7 AM temperature): no row.
    off = replace(inputs, t=np.full(3, np.nan))
    assert trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), off).rows == ()


def test_a_file_made_before_the_evening_phase_keeps_a() -> None:
    world = _world(_predictions())
    pair, found, inputs = cli.issue_parts(world, _zips(world), DAY, Issue.EVENING)
    early = replace(pair, predictions_at="2026-12-07T02:20:00Z")
    made = trial_issue.c_file(_setup(), early, found, world.directory, _zips(world), inputs)
    assert made.morning is None
    assert [(r.a, r.c, r.c_job) for r in made.rows] == [(62, 62, 62)]
    on_time = replace(pair, predictions_at="2026-12-07T02:37:00Z")
    made = trial_issue.c_file(_setup(), on_time, found, world.directory, _zips(world), inputs)
    assert made.morning == 0
    with pytest.raises(trial_issue.TrialFileError, match="does not read"):
        trial_issue.c_file(
            _setup(), replace(pair, predictions_at=""), found, world.directory, _zips(world), inputs
        )


def test_a_stage_2_trial_line_is_taken_off_for_a_and_kept_as_the_published_c() -> None:
    world = _world(_predictions())
    lined = _predictions(p_no_school=0.70)
    lined["districts"][0]["days"][0]["why"]["reasons"] = [{"kind": "trial", "points": 8}]
    pair, _, inputs = cli.issue_parts(world, _zips(world), DAY, Issue.MORNING)
    made = trial_issue.c_file(_setup(), pair, lined, world.directory, _zips(world), inputs)
    (row,) = made.rows
    assert (row.a, row.c, made.served) == (62, 70, "C")


def test_the_fit_used_is_the_newest_committed_before_the_paired_file() -> None:
    world = _world(_predictions())
    pair, found, inputs = cli.issue_parts(world, _zips(world), DAY, Issue.MORNING)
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
    made = trial_issue.c_file(_setup((fit,)), pair, found, world.directory, _zips(world), inputs)
    assert made.fit == {
        "through": "2026-12-04",
        "made_at": "2026-12-07T10:00:00Z",
        "sha256": fit.sha256,
    }
    base = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs)
    assert made.rows[0].c > base.rows[0].c  # NY's key lifts C
    # Made 30 minutes before the file, the fit counts; made 5 minutes before, not yet committed.
    late = replace(fit, made_at=datetime(2026, 12, 7, 10, 32, tzinfo=UTC)).sealed()
    later = trial_issue.c_file(_setup((late,)), pair, found, world.directory, _zips(world), inputs)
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
    def forecast(day: date, zones: Any, at: datetime, cycle: datetime) -> mapping.Hourly:
        return blend.forecast(world.reader, day, zones, at, cycle)[0]

    return trial_issue.Backfill(world.predictions_at, forecast, world.directory)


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
    # The backfilled file is the one made at the issue: the pair's own cycle and our file then.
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
    pair, found, inputs = cli.issue_parts(world, _zips(world), day, issue)
    return trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs)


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
