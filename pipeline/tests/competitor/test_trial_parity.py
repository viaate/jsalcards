"""The parity monitor (stage 2, DECISIONS2 1, T-B1): the predict pass's beside record of each
paired file against C recomputed in the job from the record's own inputs, tolerance 0, with
every class of verdict; the published C scored where the record says it served (T-N2); the
scoreboard's parity and serving; switch.json's parity key; and A on every board read through the
trial's step. Every value here is made up."""

import json
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest

from competitor.test_pass import _world, _zips
from competitor.test_trial_pass import _parts, _predictions, _setup
from snowlight.competitor import served, trial_board, trial_issue, trial_switch
from snowlight.competitor.pairs import Issue
from snowlight.predict import trial

DAY = date(2026, 12, 7)


def _base() -> tuple[Any, ...]:
    world = _world(_predictions())
    pair, found, inputs, cycle = _parts(world, Issue.MORNING)
    return world, pair, found, inputs, cycle


def _record(pair: Any, made: trial_issue.CFile, **changed: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "schema_version": 1,
        "generated_at": pair.predictions_at,
        "day": pair.day.isoformat(),
        "issue": pair.issue.value,
        "morning": made.morning,
        "served": "A",
        "why": "switch.json says A",
        "model": made.model,
        "fit": None,
        "cycle": trial_issue.zulu(made.cycle),
        "stepped": 0,
        "read": {"ready": True, "ms": 3000, "bytes": 1},
        "directory": dict(made.directory),
        "columns": ["k", "a", "c", "snow", "ice"],
        "districts": [[r.k, r.a, r.c_job, r.snow, r.ice] for r in made.rows],
    }
    body.update(changed)
    return body


def _check(  # noqa: PLR0913, PLR0917 - the issue's parts and the record
    world: Any, pair: Any, found: Any, inputs: Any, cycle: Any, body: Any, **kw: Any
) -> Any:
    data = None if body is None else json.dumps(body).encode()
    setup = kw.pop("setup", _setup())
    return trial_issue.c_file(
        setup, pair, found, world.directory, _zips(world), inputs, cycle, record=data, **kw
    )


def test_a_record_of_the_same_inputs_is_compared_exact() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    assert plain.passed is None  # no record asked: a stage-1 C file, byte for byte
    made = _check(world, pair, found, inputs, cycle, _record(pair, plain))
    assert made.passed["verdict"] == "compared"
    assert made.passed["exact"] == len(plain.rows) == made.passed["rows"]
    assert made.passed["faults"] == []
    assert made.rows == plain.rows
    again = trial_issue.from_bytes(trial_issue.to_bytes(made))
    assert again.passed == made.passed
    assert b'"pass"' not in trial_issue.to_bytes(plain)


@pytest.mark.parametrize(
    ("change", "why"),
    [
        ({"day": "2026-12-08"}, "the record is of 2026-12-08"),
        ({"morning": 0}, "morning is 0"),
        ({"fit": {"through": "2026-12-04", "made_at": "x", "sha256": "f" * 64}}, "not in fits"),
        ({"cycle": "2026-12-07T10:00:00Z"}, "newer than the file could have read"),
    ],
)
def test_a_record_that_cannot_be_the_pass_s_is_a_fault(change: dict[str, Any], why: str) -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    made = _check(world, pair, found, inputs, cycle, _record(pair, plain, **change))
    assert made.passed["verdict"] == "fault"
    assert any(why in f["why"] for f in made.passed["faults"]), made.passed


def test_a_directory_of_another_edition_is_a_fault() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    other = {**plain.directory, "generated_on": "2020-01-01"}
    made = _check(world, pair, found, inputs, cycle, _record(pair, plain, directory=other))
    assert made.passed["verdict"] == "fault"
    assert "directory" in made.passed["faults"][0]["why"]


def test_a_directory_of_other_content_is_a_fault_by_the_key_the_pass_writes() -> None:
    # The pass writes the directory's content digest as ``content`` (its learn.content_key);
    # a record of another content is a fault, one of the same compares.
    world, pair, found, inputs, cycle = _base()
    world = replace(world, directory=replace(world.directory, content_sha256="a" * 64))
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    stamp = {k: v for k, v in plain.directory.items() if k != "content_sha256"}
    other = _record(pair, plain, directory={**stamp, "content": "b" * 64})
    made = _check(world, pair, found, inputs, cycle, other)
    assert made.passed["verdict"] == "fault"
    assert "of other content" in made.passed["faults"][0]["why"]
    same = _record(pair, plain, directory={**stamp, "content": "a" * 64})
    assert _check(world, pair, found, inputs, cycle, same).passed["verdict"] == "compared"
    # A pass whose directory had no digest writes its stamp as the content: the stamp decides.
    stamped = _record(pair, plain, directory={**stamp, "content": "2026-10-14/6/4"})
    assert _check(world, pair, found, inputs, cycle, stamped).passed["verdict"] == "compared"


def test_a_newer_fit_than_the_file_could_have_had_is_a_fault_and_an_older_one_compares() -> None:
    world, pair, found, inputs, cycle = _base()
    made_at = datetime.fromisoformat(pair.predictions_at)
    fit = trial.Fit(
        through=DAY - timedelta(days=3),
        made_at=made_at - timedelta(minutes=2),
        winter="2026-27",
        model=_setup().model_id,
        beta=tuple(float(v) for v in _setup().model.beta),
        keys={"NY|2026-27": 1.0},
        rows=4,
        days=1,
        state_days={"NY": 1},
    ).sealed()
    setup = _setup((fit,))
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    entry = {"through": "x", "made_at": "x", "sha256": fit.sha256}
    made = _check(world, pair, found, inputs, cycle, _record(pair, plain, fit=entry), setup=setup)
    assert any("newer" in f["why"] for f in made.passed["faults"])
    older = replace(fit, made_at=made_at - timedelta(hours=2)).sealed()
    setup = _setup((older,))
    job = trial_issue.c_file(setup, pair, found, world.directory, _zips(world), inputs, cycle)
    body = _record(pair, job, fit={"through": "x", "made_at": "x", "sha256": older.sha256})
    made = _check(world, pair, found, inputs, cycle, body, setup=setup)
    assert made.passed["verdict"] == "compared"
    # The record on the base while the job's own C uses the older fit: recomputed with the
    # record's own fit (the base), so compared, never "explained".
    made = _check(world, pair, found, inputs, cycle, _record(pair, plain), setup=setup)
    assert made.passed["verdict"] == "compared"


@pytest.mark.parametrize(
    ("what", "why"),
    [("a", "another A"), ("c", "another C"), ("snow", "other snow or ice"), ("set", "only")],
)
def test_any_difference_in_a_row_is_a_fault(what: str, why: str) -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    body = _record(pair, plain)
    k, a, c, snow, ice = body["districts"][0]
    changed = {"a": [k, a + 1, c, snow, ice], "c": [k, a, c + 1, snow, ice]}
    changed["snow"] = [k, a, c, snow + 1, ice]
    changed["set"] = [k + 1, a, c, snow, ice]
    body["districts"][0] = changed[what]
    made = _check(world, pair, found, inputs, cycle, body)
    assert made.passed["verdict"] == "fault"
    assert any(why in f["why"] for f in made.passed["faults"]), made.passed


def test_no_record_another_file_s_not_ready_and_another_model() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    assert _check(world, pair, found, inputs, cycle, None).passed["verdict"] == "none"
    # Another file's record (an earlier pass's left in the tree): compared as moments.
    earlier = _record(pair, plain, generated_at="2026-12-07T02:37:00Z")
    assert _check(world, pair, found, inputs, cycle, earlier).passed["verdict"] == "none"
    same = _record(pair, plain, generated_at=pair.predictions_at.replace("Z", "+00:00"))
    assert _check(world, pair, found, inputs, cycle, same).passed["verdict"] == "compared"
    late = _record(pair, plain, read={"ready": False, "ms": 15000, "bytes": 0}, districts=[])
    assert _check(world, pair, found, inputs, cycle, late).passed["verdict"] == "not_ready"
    other = _record(pair, plain, model="0" * 64)
    found_other = _check(world, pair, found, inputs, cycle, other).passed
    assert (found_other["verdict"], found_other["cause"]) == ("explained", "model")


def test_an_older_cycle_is_read_here_and_compared_or_left_unchecked() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    older = cycle - timedelta(hours=1)
    asked: list[datetime] = []

    def read(day: date, zones: Any, issued: datetime, newest: datetime) -> Any:
        asked.append(newest)
        hourly, got = trial_issue.blend_read(world.reader)(day, zones, issued, newest)
        return hourly, got

    body = _record(pair, plain, cycle=trial_issue.zulu(older))
    made = _check(world, pair, found, inputs, cycle, body, read=read)
    assert asked == [older]
    assert made.passed["verdict"] == "compared"  # the fake blend's values do not move with it
    unread = _check(world, pair, found, inputs, cycle, body, read=None)
    assert unread.passed["verdict"] == "unchecked"


def test_after_a_switch_the_published_c_is_scored_and_a_step_less_cell_is_a_fault() -> None:
    world = _world(_predictions())
    lined = _predictions(p_no_school=0.70)
    lined["districts"][0]["days"][0]["why"]["reasons"] = [
        {"kind": "trial", "points": 8, "state": "NY", "days": 1}
    ]
    pair, _found, inputs, cycle = _parts(world, Issue.MORNING)
    plain = trial_issue.c_file(_setup(), pair, lined, world.directory, _zips(world), inputs, cycle)
    body = _record(pair, plain, served="C", why="")
    body["districts"] = [[r.k, r.a, 70, r.snow, r.ice] for r in plain.rows]
    made = _check(world, pair, lined, inputs, cycle, body)
    (row,) = made.rows
    assert row.c == 70  # the published C (T-N2)
    assert any("another C" in f["why"] for f in made.passed["faults"])  # c_job differs
    # A served file with no record is a fault.
    none = _check(world, pair, lined, inputs, cycle, None)
    assert none.passed["verdict"] == "fault"
    # The record says C was served but the file shows no step on a cell where C is not A.
    a_file = _predictions()
    pair, found, inputs, cycle = _parts(world, Issue.MORNING)
    a_made = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    body = _record(pair, a_made, served="C", why="")
    body["districts"] = [[r.k, r.a, r.a + 5, r.snow, r.ice] for r in a_made.rows]
    made = _check(world, pair, a_file, inputs, cycle, body)
    assert any("no step" in f["why"] for f in made.passed["faults"])


@pytest.mark.parametrize(
    ("change", "verdict"),
    [
        ({"cycle": "older"}, "unchecked"),
        ({"morning": 0}, "fault"),
        ({"model": "0" * 64}, "explained"),
    ],
)
def test_a_served_record_scores_what_the_public_saw_whatever_the_verdict(
    change: dict[str, Any], verdict: str
) -> None:
    # The record of this file says C was served, and every cell's C rounded to A, so no cell
    # has a step: the public saw A on each, and that is what the rule scores, never C the job
    # computes, on every verdict (T-N2).
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    if change.get("cycle") == "older":
        change = {"cycle": trial_issue.zulu(cycle - timedelta(hours=1))}
    body = _record(pair, plain, served="C", why="", **change)
    body["districts"] = [[r.k, r.a, r.a, r.snow, r.ice] for r in plain.rows]
    made = _check(world, pair, found, inputs, cycle, body, read=None)
    assert made.passed["verdict"] == verdict
    assert [row.c for row in made.rows] == [row.a for row in plain.rows]
    assert [row.c_job for row in made.rows] == [row.c_job for row in plain.rows]
    # A record of another file scores C the job computes, as with no record.
    other = _record(pair, plain, served="C", generated_at="2026-12-07T02:37:00Z")
    elsewhere = _check(world, pair, found, inputs, cycle, other, read=None)
    assert [row.c for row in elsewhere.rows] == [row.c_job for row in plain.rows]


def test_the_scoreboard_keeps_the_newest_verdicts_and_switch_json_carries_them() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    good = _check(world, pair, found, inputs, cycle, _record(pair, plain))
    bad = _check(world, pair, found, inputs, cycle, _record(pair, plain, morning=0))
    evening = replace(bad, issue=Issue.EVENING, day=DAY + timedelta(days=1))
    verdicts = trial_board.parity_verdicts([good, evening])
    assert [v["verdict"] for v in verdicts] == ["fault", "compared"]
    board = trial_board.parity_board([good, evening])
    assert board["counts"] == {"compared": 1, "fault": 1}
    assert board["faults"][0]["day"] == "2026-12-08"
    assert trial_board.serving_of([good]) == ("A", "switch.json says A")
    assert trial_board.serving_of([plain]) == ("A", None)
    state = trial_switch.State(rule="r", model="m", parity=tuple(verdicts))
    back = trial_switch.state_of(state.to_bytes(), "r", "m")
    assert back.parity == tuple(verdicts)
    # The rule's fields never read it: the state without it is the same state otherwise.
    assert replace(back, parity=()) == trial_switch.State(rule="r", model="m")
    assert b'"parity"' not in trial_switch.State(rule="r", model="m").to_bytes()


def test_ours_on_every_board_is_a_read_through_the_trial_step() -> None:
    lined = _predictions(p_no_school=0.70, p_delay=0.30)
    lined["districts"][0]["days"][0]["why"]["reasons"] = [
        {"kind": "trial", "points": 8, "state": "NY", "days": 1, "delay_before": 0.35}
    ]
    ours = served.ours_on(lined, DAY)
    assert ours.p[1] == pytest.approx(0.62)
    assert ours.delay[1] == pytest.approx(0.35)
    plain = served.ours_on(_predictions(), DAY)
    assert plain.p[1] == pytest.approx(0.62)
    assert datetime(2026, 12, 7, tzinfo=UTC).date() == DAY
