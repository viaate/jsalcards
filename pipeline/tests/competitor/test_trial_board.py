"""C, the trial, in the competitor score: the outcomes across directory editions, the weekdays'
statuses, the in-season fits, switch.json and the scoreboard key (every value made up)."""

import json
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from competitor import test_places_truth as fixtures
from competitor.fakes import FakeReader
from competitor.test_pass import DAY, _index, _world, _zips
from competitor.test_trial_pass import START, _c, _maker, _predictions, _settings, _setup
from snowlight.competitor import cli, score, trial_board, trial_issue, trial_score, trial_switch
from snowlight.competitor.pairs import Issue
from snowlight.live.publishers import DirPublisher
from snowlight.predict import trial
from snowlight.schemas.vocab import Status

# --- outcomes, editions and the score -------------------------------------------------------------


def _divide(*_args: object, **_kw: object) -> Any:
    return 1 / 0


def _days(world: cli.World, generated: str = "2026-12-09T12:00:00Z") -> cli.LiveDays:
    closed = fixtures._timeline(
        "2026-12-07", [(0, [(Status.CLOSED, 0)]), (1, [(Status.CLOSED, 0)])]
    )
    index = _index([("2026-12-07", True)], generated)
    return cli.live_days(index, {DAY: closed}.get, world.directory)


def test_outcomes_follow_the_leaid_and_an_earlier_edition_s_kept_rows() -> None:
    world = _world(_predictions())
    cf = _c(world, Issue.MORNING)
    days = _days(world)
    of = cli.trial_outcomes(days, world.directory, {})
    assert of(cf) == {1: 1}
    # A C file of an earlier edition whose district sits at another index: found by its LEAID.
    moved = replace(
        cf,
        directory={**cf.directory, "generated_on": "2026-01-01"},
        rows=tuple(replace(r, k=7) for r in cf.rows),
    )
    assert of(moved) == {7: 1}
    # A day over in an earlier edition: from the board's rows kept in that edition only.
    old = replace(days, final=frozenset(), other_final=frozenset({DAY}))
    stamp = dict(moved.directory)
    kept = {(DAY, "morning"): trial_board.Kept(stamp, {7: 1})}
    assert cli.trial_outcomes(old, world.directory, kept)(moved) == {7: 1}
    assert cli.trial_outcomes(old, world.directory, kept)(cf) == {}
    assert cli.trial_outcomes(replace(days, final=frozenset()), world.directory, kept)(moved) == {}


def test_a_timeline_of_another_edition_that_is_final_is_over_for_the_trial() -> None:
    world = _world(_predictions())
    closed = fixtures._timeline("2026-12-07", [(0, [(Status.CLOSED, 0)])])
    moved = closed.model_copy(
        update={"directory": closed.directory.model_copy(update={"schools": 9})}
    )
    index = _index([("2026-12-07", True)], "2026-12-09T12:00:00Z")
    days = cli.live_days(index, {DAY: moved}.get, world.directory)
    assert DAY in days.other_edition
    assert DAY in days.other_final
    assert DAY not in days.final


def _host_with_c(tmp_path: Path, world: cli.World) -> DirPublisher:
    store = DirPublisher(tmp_path / "host")
    maker = _maker()
    for issue in Issue:
        pair, found, inputs = cli.issue_parts(world, _zips(world), DAY, issue)
        maker.add(pair, found, world.directory, _zips(world), inputs)
    store.write(maker.files(START))
    return store


def _score(store: DirPublisher, world: cli.World, now: datetime) -> trial_board.Result:
    days = _days(world)
    return trial_board.score_trial(
        store,
        world.directory,
        days.final | days.other_final,
        cli.trial_outcomes(days, world.directory, {}),
        [],
        now,
        _settings(),
    )


def test_the_score_fits_moves_the_switch_state_and_writes_nothing_new_twice(tmp_path: Path) -> None:
    world = _world(_predictions())
    store = _host_with_c(tmp_path, world)
    now = datetime(2026, 12, 8, 13, tzinfo=UTC)
    first = _score(store, world, now)
    assert sorted(first.files) == [trial_issue.FITS_KEY, trial_issue.SWITCH_KEY]
    key = first.key
    assert key["checked_through"] == "2026-12-07"
    assert key["rows"] == 2  # one district at both issues
    assert key["closed_district_days"] == 1
    assert key["served"] == "A"
    assert key["serving"] == "A"
    assert key["note"] is None
    assert key["measures"]["A"]["brier"] == pytest.approx((1 - 0.62) ** 2)
    assert [line["name"] for line in key["rule"]][:3] == [
        "closing_storms",
        "closed_district_days",
        "mo_closing_storms",
    ]
    fits = trial_issue.fits_of(first.files[trial_issue.FITS_KEY])
    assert [(f.through, f.rows, set(f.keys)) for f in fits] == [(DAY, 2, {"NY|2026-27"})]
    assert fits[0].keys["NY|2026-27"] > 0  # NY closed over A's 62%
    state = trial_switch.state_of(first.files[trial_issue.SWITCH_KEY], "x", "y")
    assert (state.served, state.through, state.history) == ("A", DAY, ())
    store.write(first.files)
    second = _score(store, world, now + timedelta(hours=8))
    assert second.files == {}
    assert second.key == first.key | {"fits": 1}
    assert json.dumps(second.key, sort_keys=True) == json.dumps(
        first.key | {"fits": 1}, sort_keys=True
    )


def test_the_refit_takes_each_row_s_own_phase_and_leaves_out_rows_where_c_was_a() -> None:
    world = _world(_predictions())
    # A morning issue paired with a file made in the evening phase (the passes after it failed):
    # its C was made with morning 0, and so is its refit row.
    stale = replace(_c(world, Issue.MORNING), morning=0)
    # An evening issue paired with a file made before the evening phase: C was A, so no fit row.
    early = replace(_c(world, Issue.EVENING), morning=None)
    items = trial_board.items_of([stale, early], lambda cf: {r.k: 1 for r in cf.rows})
    assert [(it.row.issue, it.morning) for it in items] == [("morning", 0.0), ("evening", None)]
    setup = _setup()
    evaluation = trial_switch.Evaluation(DAY, frozenset(), False, None)
    now = datetime(2026, 12, 8, 13, tzinfo=UTC)
    (fit,) = trial_board.fits_to_add(setup, items, evaluation, [], START, now)
    assert fit.rows == 1
    row = items[0]
    alone = trial.refit(
        setup.model,
        trial.Rows(
            key=(trial.key_of(row.row.state, DAY),),
            a=np.array([row.row.a]),
            snow=np.array([row.snow]),
            ice=np.array([row.ice]),
            warning=np.array([row.warning]),
            morning=np.zeros(1),
            y=np.ones(1),
            w=np.array([row.row.w]),
        ),
        through=DAY,
        made_at=now,
        model_id=setup.model_id,
        bound=setup.settings.model.refit_key_bound,
        days=1,
        state_days={row.row.state: 1},
        state_neff={row.row.state: 1.0},
    )
    assert fit.state_days == {row.row.state: 1}  # stage 2: the state's labeled days it counted
    assert fit.state_neff == {row.row.state: 1.0}  # stage 3: one district-day counts one
    assert fit.keys == alone.keys
    assert fit.sha256 == alone.sha256
    # Only rows where C was A: no fit.
    assert trial_board.fits_to_add(setup, items[1:], evaluation, [], START, now) == []


def test_the_fit_reads_the_a_that_c_read_and_never_a_as_published() -> None:
    # Since Dec 22, 2026 A as published starts at levels C was not fitted on: a fit on it would
    # carry them into C for good.
    world = _world(_predictions())
    made = _c(world, Issue.MORNING)
    evaluation = trial_switch.Evaluation(DAY, frozenset(), False, None)

    def fit(a: int, a_read: int) -> trial.Fit:
        rows = tuple(replace(r, a=a, a_read=a_read) for r in made.rows)
        items = trial_board.items_of(
            [replace(made, rows=rows)], lambda cf: {r.k: 1 for r in cf.rows}
        )
        assert [(it.row.a, it.a_read) for it in items] == [(a / 100, a_read / 100)]
        now = datetime(2026, 12, 8, 13, tzinfo=UTC)
        (found,) = trial_board.fits_to_add(_setup(), items, evaluation, [], START, now)
        return found

    published, read = 62, 41
    assert fit(published, read) == fit(read, read)
    assert fit(published, read).keys != fit(published, published).keys


def test_a_c_file_that_does_not_read_holds_the_rule_and_writes_no_fit(tmp_path: Path) -> None:
    world = _world(_predictions())
    store = _host_with_c(tmp_path, world)
    store.write({trial_issue.key_of(DAY, Issue.EVENING): b"{"})
    found = _score(store, world, datetime(2026, 12, 8, 13, tzinfo=UTC))
    assert found.key["hold"] == "a C file did not read this run"
    assert trial_issue.FITS_KEY not in found.files
    assert found.key["checked_through"] is None


def test_a_switch_state_that_does_not_read_is_left_as_it_is(tmp_path: Path) -> None:
    world = _world(_predictions())
    store = _host_with_c(tmp_path, world)
    store.write({trial_issue.SWITCH_KEY: b"{"})
    found = _score(store, world, datetime(2026, 12, 8, 13, tzinfo=UTC))
    assert trial_issue.SWITCH_KEY not in found.files
    assert found.key["switch_error"] == "switch.json does not read: left as it is"


def test_a_weekday_with_no_c_file_is_open_then_given_up_and_unknown(tmp_path: Path) -> None:
    index = trial_issue.Index()
    index.made[("2026-12-07", "evening")] = {
        "day": "2026-12-07",
        "issue": "evening",
        "key": "k",
        "districts": 0,
    }
    status, unknown = trial_board.statuses(
        START, date(2026, 12, 9), index, set(), frozenset({DAY, date(2026, 12, 8)})
    )
    assert status == {DAY: "open", date(2026, 12, 8): "open"}
    assert unknown == [DAY, date(2026, 12, 8)]
    index.made[("2026-12-07", "morning")] = {
        "day": "2026-12-07",
        "issue": "morning",
        "key": "k",
        "districts": 0,
    }
    index.skipped[("2026-12-08", "evening")] = {"day": "2026-12-08", "issue": "evening", "why": "x"}
    index.skipped[("2026-12-08", "morning")] = {"day": "2026-12-08", "issue": "morning", "why": "x"}
    status, unknown = trial_board.statuses(
        START, date(2026, 12, 9), index, {(DAY, "morning")}, frozenset({DAY, date(2026, 12, 8)})
    )
    assert status == {DAY: "unread", date(2026, 12, 8): "final"}
    assert unknown == [date(2026, 12, 8)]
    del tmp_path


def test_a_failure_in_the_trial_never_stops_the_board(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    world = _world(_predictions())
    store = DirPublisher(tmp_path / "host")
    monkeypatch.setattr(trial_board, "score_trial", _divide)
    found = cli.score_trial(
        store, world.directory, _days(world), score.frame_of([]), set(), {}, START
    )
    assert found.files == {}
    assert found.key == {"error": "ZeroDivisionError('division by zero')"}
    assert "trial: not scored" in capsys.readouterr().out
    board = cli.scoreboard(score.frame_of([]), None, START, found.key)
    assert board["trial"] == found.key


def test_a_model_that_does_not_hold_scores_nothing(tmp_path: Path) -> None:
    world = _world(_predictions())
    settings = _settings()
    other = settings.model_copy(
        update={"model": settings.model.model_copy(update={"sha256": "0" * 64})}
    )
    days = _days(world)
    found = trial_board.score_trial(
        DirPublisher(tmp_path),
        world.directory,
        days.final,
        cli.trial_outcomes(days, world.directory, {}),
        [],
        START,
        other,
    )
    assert found.files == {}
    assert "not the pinned" in found.key["error"]


def test_b_is_scored_in_its_own_block_on_the_board_s_rows(tmp_path: Path) -> None:
    world = _world(_predictions())
    store = _host_with_c(tmp_path, world)
    days = _days(world)
    found_pairs = [cli.issue_parts(world, _zips(world), DAY, i)[0] for i in Issue]
    fresh_frame = cli.scored_rows(found_pairs, days, world.directory, _zips(world), world.zctas)
    fresh = cli.fresh_issues(found_pairs, days, world.directory)
    issues = cli.board_issues(fresh_frame, fresh, world.directory, {}, START)
    assert [(i.day, i.issue, i.rows.height) for i in issues] == [
        (DAY, "evening", 1),
        (DAY, "morning", 1),
    ]
    # Before trial.start: no issue of the board is the trial's.
    late = START + timedelta(days=1)
    assert cli.board_issues(fresh_frame, fresh, world.directory, {}, late) == []
    found = trial_board.score_trial(
        store,
        world.directory,
        days.final,
        cli.trial_outcomes(days, world.directory, {}),
        issues,
        datetime(2026, 12, 8, 13, tzinfo=UTC),
        _settings(),
    )
    block = found.key["board"]
    assert block["rows"] == 2
    assert set(block) == {"rows", "schools", "A", "B", "C"}
    assert block["A"]["brier"] == pytest.approx((1 - 0.62) ** 2)
    assert block["C"]["brier"] == pytest.approx(found.key["measures"]["C"]["brier"])
    # A board issue of another edition than its C file is left out of the block.
    moved = [replace(i, directory={**i.directory, "schools": 9}) for i in issues]
    again = trial_board.score_trial(
        store,
        world.directory,
        days.final,
        cli.trial_outcomes(days, world.directory, {}),
        moved,
        datetime(2026, 12, 8, 13, tzinfo=UTC),
        _settings(),
    )
    assert again.key["board"] == {"rows": 0}


def test_kept_rows_give_each_issue_s_outcomes_in_their_edition(tmp_path: Path) -> None:
    world = _world(_predictions())
    days = _days(world)
    pair = cli.issue_parts(world, _zips(world), DAY, Issue.MORNING)[0]
    frame = cli.scored_rows([pair], days, world.directory, _zips(world), world.zctas)
    fresh = cli.fresh_issues([pair], days, world.directory)
    _, files = cli.kept_rows(frame, fresh, world.directory, {"2026-12": None})
    held = {"2026-12": files["v1/competitor/rows/2026-12.json"], "2026-11": None, "bad": b"{"}
    kept = trial_board.kept_by_issue(held)
    assert list(kept) == [(DAY, "morning")]
    assert kept[(DAY, "morning")].y == {1: 1}
    assert trial_board.same_edition(kept[(DAY, "morning")].directory, world.directory.stamp())
    # An issue kept before, and not scored now, comes to the board's rows in its own edition.
    issues = cli.board_issues(score.frame_of([]), set(), world.directory, held, START)
    assert [(i.day, i.issue, i.rows.height) for i in issues] == [(DAY, "morning", 1)]
    del tmp_path


def test_an_index_that_does_not_read_scores_nothing_and_a_broken_fit_is_not_added(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    world = _world(_predictions())
    store = _host_with_c(tmp_path, world)

    def broken(*_args: object, **_kw: object) -> Any:
        raise trial.TrialError("the fit did not converge")

    monkeypatch.setattr(trial, "refit", broken)
    found = _score(store, world, datetime(2026, 12, 8, 13, tzinfo=UTC))
    assert trial_issue.FITS_KEY not in found.files
    assert "no fit through 2026-12-07" in capsys.readouterr().out
    store.write({trial_issue.INDEX_KEY: b"{"})
    found = _score(store, world, datetime(2026, 12, 8, 13, tzinfo=UTC))
    assert found.files == {}
    assert "does not read" in found.key["error"]


def test_a_switch_or_a_revert_writes_one_warning_line(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    world = _world(_predictions())
    store = _host_with_c(tmp_path, world)
    real = trial_switch.advance

    def switched(*args: Any) -> tuple[trial_switch.State, str]:
        state, _ = real(*args)
        return replace(
            state, served="C", history=({"at": "2026-12-08T13:00:00Z", "action": "switch"},)
        ), "switch"

    monkeypatch.setattr(trial_switch, "advance", switched)
    found = _score(store, world, datetime(2026, 12, 8, 13, tzinfo=UTC))
    assert found.action == "switch"
    # Stage 2: switch.json says C, and the newest issue's pass record (none here) says what the
    # paired file served: A, so the note says why.
    assert found.key["note"] == "switch.json says C; the newest issue served A (no record)"
    assert found.key["serving"] == "A"
    assert found.key["since"] == "2026-12-08T13:00:00Z"
    assert "::warning::competitor: trial: switch through 2026-12-07" in capsys.readouterr().out


def _item(leaid: str, day: date, issue: str, schools: int, state: str = "MO") -> trial_board.Item:
    row = trial_score.Row(
        leaid=leaid,
        state=state,
        region="midwest",
        day=day,
        issue=issue,
        w=float(schools),
        y=1,
        a=0.1,
        c=0.2,
    )
    return trial_board.Item(row, 3.0, 0.0, 0.0, 0.0, a_read=0.1)


def test_state_neff_counts_district_days_by_their_school_weight() -> None:
    # Stage 3 (DECISIONS3 3): the evidence a state's key learned from, as an effective count of
    # labeled district-days (Kish), each district-day weighted as the fit weights it.
    days = [DAY + timedelta(days=d) for d in range(3)]
    # One district of 60 schools on 3 days, at both issues: 3, however large it is.
    one = [_item("2900001", d, i, 60) for d in days for i in ("evening", "morning")]
    assert trial_board.state_neff(one) == {"MO": 3.0}
    # 20 districts of one school each on one day: 20.
    small = [_item(f"29{k:05d}", DAY, "evening", 1) for k in range(20)]
    assert trial_board.state_neff(small) == {"MO": 20.0}
    # Mixed: one district of 60 and ten of 1 on one day: 70^2 / (60^2 + 10) = 1.357.
    mixed = [_item("2999999", DAY, "evening", 60), *small[:10]]
    assert trial_board.state_neff(mixed) == {"MO": round(70**2 / (60**2 + 10), 3)}
    # Each state on its own.
    both = [*one, _item("1900001", DAY, "evening", 4, state="IA")]
    assert trial_board.state_neff(both) == {"IA": 1.0, "MO": 3.0}


def test_the_maker_reads_the_switch_history_and_an_unreadable_switch_makes_no_c(
    tmp_path: Path,
) -> None:
    # Stage 3 (truth B4): each C file scores what it showed once its file was made under C, so
    # the maker carries switch.json's history; a switch state that does not read makes no C
    # this run (as an index that does not read), and the backfill makes it next run.
    store = DirPublisher(tmp_path)
    fresh = trial_issue.maker_of(store)
    assert fresh is not None
    assert fresh.setup.history == ()
    settings = trial.load_settings()
    state = trial.SwitchState(
        rule=trial.rule_sha256(settings),
        model=trial.model_sha256(settings),
        winter="2026-27",
        served="C",
        history=({"at": "2026-12-06T13:00:00Z", "action": "switch"},),
    )
    store.write({trial_issue.SWITCH_KEY: state.to_bytes()})
    made = trial_issue.maker_of(store)
    assert made is not None
    assert made.setup.history == ({"at": "2026-12-06T13:00:00Z", "action": "switch"},)
    store.write({trial_issue.SWITCH_KEY: b"{"})
    assert trial_issue.maker_of(store) is None


def _row(  # noqa: PLR0913, PLR0917 - one scored row's values
    state: str, day: date, y: int, a: float, c: float, leaid: str = "2900001"
) -> trial_score.Row:
    return trial_score.Row(
        leaid=leaid,
        state=state,
        region=trial_score.region_of(state),
        day=day,
        issue="evening",
        w=2.0,
        y=y,
        a=a,
        c=c,
    )


def test_the_board_shows_the_rule_s_measures_where_c_would_serve_and_the_revert_window() -> None:
    # Display only (DECISIONS3, open question 7): the rule is earned on the whole country's rows;
    # the board adds the 8 measures and the row share on the rows of the states that would
    # serve, and how many rows of the revert's window C moved off A.
    rows = [
        _row("MO", DAY, 1, 0.3, 0.6),
        _row("MO", DAY, 0, 0.2, 0.1, leaid="2900002"),
        _row("KY", DAY, 1, 0.4, 0.4, leaid="2100001"),
        _row("KY", DAY, 0, 0.1, 0.5, leaid="2100002"),
    ]
    found = trial_board.served_share(rows, ["MO"])
    assert (found["rows"], found["row_share"], found["school_share"]) == (2, 0.5, 0.5)
    assert set(found["measures"]) == {"A", "C"}
    assert list(found["measures"]["C"]) == list(trial.MEASURES)
    assert found["measures"]["C"]["brier"] == pytest.approx((0.4**2 + 0.1**2) / 2, abs=1e-6)
    assert trial_board.served_share(rows, [])["rows"] == 0
    ids = trial_score.storm_ids(rows)
    window = sorted(set(ids.values()))
    moved = trial_board.moved_last6(rows, window, [])
    assert moved == {
        "rows": 4,
        "under_a": {"rows": 4, "differ": 3, "storms": len(window)},
        "under_c": {"rows": 0, "moved": 0, "storms": 0},
    }
    assert trial_board.moved_last6(rows, [], [])["rows"] == 0


def test_the_revert_window_counts_moved_rows_only_where_a_file_was_made_under_c() -> None:
    # Words review: before any switch every file scores C the job computes, which no one saw, so
    # the board says how many of those rows differ from A, never that the trial moved them; a
    # row moved only where its file was made while the switch said C and showed the step.
    day, later = DAY, DAY + timedelta(days=7)
    before = [_row("MO", day, 1, 0.30, 0.42, leaid=f"29{i:05d}") for i in range(3)]
    before += [_row("KY", later, 1, 0.30, 0.42, leaid=f"21{i:05d}") for i in range(3)]
    window = sorted(set(trial_score.storm_ids(before).values()))
    found = trial_board.moved_last6(before, window, [])
    assert found["under_a"] == {"rows": 6, "differ": 6, "storms": 2}
    assert found["under_c"] == {"rows": 0, "moved": 0, "storms": 0}
    # The KY storm's issue made under C: its held rows showed A, one row showed the step.
    after = [
        *before[:3],
        _row("KY", later, 1, 0.30, 0.30, leaid="2100000"),
        _row("KY", later, 1, 0.30, 0.30, leaid="2100001"),
        _row("KY", later, 1, 0.30, 0.42, leaid="2100002"),
    ]
    found = trial_board.moved_last6(after, window, [], frozenset({(later, "evening")}))
    assert found["under_a"] == {"rows": 3, "differ": 3, "storms": 1}
    assert found["under_c"] == {"rows": 3, "moved": 1, "storms": 1}


def test_the_board_knows_which_files_were_made_under_c_by_the_switch_history() -> None:
    world = _world(_predictions())
    made = _c(world, Issue.MORNING)
    key = {(made.day, made.issue.value)}
    assert trial_board.made_under_c([made], ()) == frozenset()
    switch = {"at": "2026-12-06T13:00:00Z", "through": "2026-12-04", "action": "switch"}
    assert trial_board.made_under_c([made], (switch,)) == key
    reverted = (switch, {"at": "2026-12-06T20:00:00Z", "through": "2026-12-05", "action": "revert"})
    assert trial_board.made_under_c([made], reverted) == frozenset()
    last_winter = ({**switch, "through": "2026-02-04"},)
    assert trial_board.made_under_c([made], last_winter) == frozenset()
    unread = replace(made, predictions_at="soon")
    assert trial_board.made_under_c([unread], (switch,)) == frozenset()


def _host_made_under(
    path: Path, world: cli.World, history: tuple[dict[str, Any], ...]
) -> DirPublisher:
    """A host whose C files were made with ``history`` as switch.json held it then."""
    store = DirPublisher(path)
    maker = trial_issue.Maker(
        replace(_setup(), history=history),
        trial_issue.Index(),
        START,
        read=trial_issue.blend_read(FakeReader(3)),  # type: ignore[arg-type]
    )
    for issue in Issue:
        pair, found, inputs = cli.issue_parts(world, _zips(world), DAY, issue)
        maker.add(pair, found, world.directory, _zips(world), inputs)
    store.write(maker.files(START))
    return store


@pytest.mark.parametrize(
    ("at", "through", "winter", "made_with", "under_c"),
    [
        # made_with: the maker read that history when it made the files (it was there then).
        # The switch before the files (made at 10:37 on the day): both issues, each scoring what
        # its file showed (A's 62%, nothing stepped), so neither moved.
        ("2026-12-06T13:00:00Z", "2026-12-04", "2026-27", True, 2),
        # The switch after the files: none (C the job computes, which differs from A).
        ("2026-12-07T12:00:00Z", "2026-12-06", "2026-27", False, 0),
        # A switch of last winter: none.
        ("2026-02-05T13:00:00Z", "2026-02-04", "2025-26", True, 0),
        # No history (no switch.json): none.
        (None, None, None, False, 0),
    ],
)
def test_the_board_splits_the_revert_window_by_switch_json_s_history(  # noqa: PLR0913, PLR0917
    tmp_path: Path,
    at: str | None,
    through: str | None,
    winter: str | None,
    made_with: bool,
    under_c: int,
) -> None:
    # Verify nit: score_trial hands made_under_c, read from the switch history it keeps, to the
    # revert window's split; one closed district makes the day a closing storm in the window.
    world = _world(_predictions())
    switch = None if at is None else {"at": at, "through": through, "action": "switch"}
    history = () if switch is None else (switch,)
    store = _host_made_under(tmp_path, world, history if made_with else ())
    settings = _settings()
    settings = settings.model_copy(
        update={"rule": settings.rule.model_copy(update={"closing_storm_min": 1})}
    )
    if switch is not None:
        state = trial.SwitchState(
            rule=trial.rule_sha256(settings),
            model=trial.model_sha256(settings),
            winter=winter,
            served="C",
            history=history,
        )
        store.write({trial_issue.SWITCH_KEY: state.to_bytes()})
    days = _days(world)
    found = trial_board.score_trial(
        store,
        world.directory,
        days.final | days.other_final,
        cli.trial_outcomes(days, world.directory, {}),
        [],
        datetime(2026, 12, 8, 13, tzinfo=UTC),
        settings,
    )
    assert len(found.key["last6"]["storms"]) == 1
    moved = found.key["moved_last6"]
    assert moved["rows"] == 2  # one district at both issues
    if under_c:
        # Made under C: each row scores what its file showed, A's 62% here, so none moved.
        assert moved["under_c"] == {"rows": 2, "moved": 0, "storms": 0}
        assert moved["under_a"] == {"rows": 0, "differ": 0, "storms": 0}
    else:
        # Made under A: each row scores C the job computes (88%), which differs from A's 62%.
        assert moved["under_c"] == {"rows": 0, "moved": 0, "storms": 0}
        assert moved["under_a"] == {"rows": 2, "differ": 2, "storms": 1}
