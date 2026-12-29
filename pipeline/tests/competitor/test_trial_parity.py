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


def _v2(**more: Any) -> dict[str, Any]:
    """A schema-2 record's held set (stage 3): the committed gate and nothing held unless
    given."""
    body: dict[str, Any] = {
        "schema_version": 2,
        "least": {"days": 3, "neff": 20.0, "key": 1.0},
        "held": [],
        "inside": [],
        "states": {},
    }
    body.update(more)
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
    body = _record(pair, plain, served="C", why="", **_v2())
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
    body = _record(pair, a_made, served="C", why="", **_v2())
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
    # Every row held, as a served record with no in-season fit must (stage 3's gate).
    held = _v2(held=[r.k for r in plain.rows])
    body = _record(pair, plain, served="C", why="", **{**held, **change})
    body["districts"] = [[r.k, r.a, r.a, r.snow, r.ice] for r in plain.rows]
    made = _check(world, pair, found, inputs, cycle, body, read=None)
    assert made.passed["verdict"] == verdict
    assert [row.c for row in made.rows] == [row.a for row in plain.rows]
    assert [row.c_job for row in made.rows] == [row.c_job for row in plain.rows]
    # A record of another file scores C the job computes, as with no record.
    other = _record(pair, plain, served="C", generated_at="2026-12-07T02:37:00Z", **_v2())
    elsewhere = _check(world, pair, found, inputs, cycle, other, read=None)
    assert [row.c for row in elsewhere.rows] == [row.c_job for row in plain.rows]


def test_a_record_whose_cycle_cannot_be_read_is_still_checked_for_its_held_set() -> None:
    # Truth review: the held set's legs need no blend read, so a record whose cycle cannot be
    # read here (unchecked) is still a fault where it leaves a row unheld under the evidence
    # gate, or puts a step on a held row; with neither it stays unchecked.
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    older = trial_issue.zulu(cycle - timedelta(hours=1))
    loose = _record(pair, plain, cycle=older, **_v2())
    made = _check(world, pair, found, inputs, cycle, loose, read=None)
    assert made.passed["verdict"] == "fault"
    assert made.passed["cause"] == "no blend read for the record's cycle"
    assert [f["why"] for f in made.passed["faults"]] == [
        "C not held in a state under the evidence gate"
    ]
    every = [r.k for r in plain.rows]
    held = _record(pair, plain, cycle=older, **_v2(held=every))
    made = _check(world, pair, found, inputs, cycle, held, read=None)
    assert made.passed["verdict"] == "unchecked"
    # A served record with a step on a row it holds.
    lined = _predictions(p_no_school=0.70)
    lined["districts"][0]["days"][0]["why"]["reasons"] = [
        {"kind": "trial", "points": 8, "state": "NY", "days": 1}
    ]
    stepped = trial_issue.c_file(
        _setup(), pair, lined, world.directory, _zips(world), inputs, cycle
    )
    body = _record(pair, stepped, served="C", why="", cycle=older, **_v2(held=every))
    body["districts"] = [[r.k, r.a, 70, r.snow, r.ice] for r in stepped.rows]
    made = _check(world, pair, lined, inputs, cycle, body, read=None)
    assert made.passed["verdict"] == "fault"
    assert "a step on a held district" in [f["why"] for f in made.passed["faults"]]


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


def test_a_state_record_s_alert_day_is_an_alert_day_for_c_and_its_day_after_is_not() -> None:
    # Missouri's alert days from its own record (a state record base naming the alert or the
    # weather) are alert days on every board and for C, with A the file's chance less the
    # trial's step; its record of the day after a closing names neither and is no alert day. So
    # is each read where the record is lent to another state (model.day_after_lent on): an alert
    # day at its floor, and its day after. A day by its forecast high (model.day_after_high) is
    # read alike: the alert day it holds up is one, the day after with no alert is none. An extreme
    # cold warning day that starts by cold_start is one too, by itself or beside a stronger alert.
    for base, warning in (
        ({"kind": "state_record", "points": 39, "state": "MO", "weather": "advisory"}, 0.0),
        (
            {
                "kind": "state_record", "points": 98, "state": "MO",
                "alert": "winter_storm_warning", "after": True,
            },
            1.0,
        ),
        (
            {
                "kind": "state_record", "points": 66, "state": "MO",
                "alert": "ice_storm_warning", "after": True, "floor": "advisory",
            },
            1.0,
        ),
        (
            {
                "kind": "state_record", "points": 32, "state": "MO", "weather": "advisory",
                "floor": "day_after", "borrowed": True,
            },
            0.0,
        ),
        ({"kind": "after_high", "points": 49, "high": 25, "weather": "advisory"}, 0.0),
        ({"kind": "after_high", "points": 49, "high": 25, "alert": "winter_storm_warning"}, 1.0),
        ({"kind": "cold_start", "points": 80, "rests": "three_states", "weather": "cold"}, 0.0),
        (
            {
                "kind": "cold_start", "points": 80, "rests": "three_states",
                "alert": "winter_storm_warning",
            },
            1.0,
        ),
    ):  # fmt: skip
        lined = _predictions(p_no_school=0.70)
        entry = lined["districts"][0]["days"][0]
        entry["why"] = {
            "base": base,
            "reasons": [{"kind": "trial", "points": 8, "state": "MO", "days": 3}],
        }
        assert served.ours_on(lined, DAY).alert[1] is True
        found = trial.active(entry)
        assert found is not None
        assert found.a == pytest.approx(0.62)
        assert found.warning == warning
    for base in (
        {"kind": "state_record", "points": 32, "state": "MO"},
        {"kind": "state_record", "points": 32, "state": "MO", "borrowed": True},
        {"kind": "after_high", "points": 32, "high": 36},
        {"kind": "after_high", "points": 8, "lower": True},
    ):
        after = _predictions(p_no_school=0.32)
        day = after["districts"][0]["days"][0]
        day["why"] = {"base": base}
        assert served.ours_on(after, DAY).alert[1] is False
        assert trial.active(day) is None


# --- stage 3: the held set in the record, the parity and the scoring --------------------------


def _fit_for(pair: Any, **changed: Any) -> trial.Fit:
    """An in-season fit made well before the paired file, NY live by default."""
    made_at = datetime.fromisoformat(pair.predictions_at)
    found = trial.Fit(
        through=DAY - timedelta(days=3),
        made_at=made_at - timedelta(hours=2),
        winter="2026-27",
        model=_setup().model_id,
        beta=tuple(float(v) for v in _setup().model.beta),
        keys={"NY|2026-27": 0.5},
        rows=40,
        days=3,
        state_days={"NY": 3},
        state_neff={"NY": 25.0},
    )
    return replace(found, **changed).sealed()


def _with_fit(fit: trial.Fit) -> tuple[Any, ...]:
    world, pair, found, inputs, cycle = _base()
    setup = _setup((fit,))
    job = trial_issue.c_file(setup, pair, found, world.directory, _zips(world), inputs, cycle)
    entry = {"through": "x", "made_at": "x", "sha256": fit.sha256}
    return world, pair, found, inputs, cycle, setup, job, entry


def test_a_schema_1_record_still_reads_with_no_held_rows() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    body = _record(pair, plain)
    record = trial_issue.record_of(json.dumps(body).encode())
    assert (record.schema, record.least, record.held, record.states) == (1, None, frozenset(), {})
    made = _check(world, pair, found, inputs, cycle, body)
    assert made.passed["verdict"] == "compared"
    assert "held" not in made.passed  # a stage-2 record's block is as it was


def test_a_schema_1_record_that_served_c_is_a_fault() -> None:
    # Only a stage-2 pass writes one, and it served C on the whole country.
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    body = _record(pair, plain, served="C", why="")
    made = _check(world, pair, found, inputs, cycle, body)
    assert made.passed["verdict"] == "fault"
    assert made.passed["faults"] == [{"why": "a record without the held set served C"}]


def test_a_held_row_with_no_step_on_a_served_file_is_no_fault() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    (row,) = plain.rows
    assert row.c_job != row.a  # C would move it: only the hold keeps it at A
    body = _record(pair, plain, served="C", why="", **_v2(held=[row.k]))
    made = _check(world, pair, found, inputs, cycle, body)
    assert made.passed["verdict"] == "compared", made.passed
    # Unheld, the same row with no step is a fault (as in stage 2).
    loose = _record(pair, plain, served="C", why="", **_v2())
    faults = _check(world, pair, found, inputs, cycle, loose).passed["faults"]
    assert any(f["why"] == "a served C with no step" for f in faults)


def test_a_step_on_a_held_row_is_a_fault() -> None:
    world = _world(_predictions())
    lined = _predictions(p_no_school=0.70)
    lined["districts"][0]["days"][0]["why"]["reasons"] = [
        {"kind": "trial", "points": 8, "state": "NY", "days": 1}
    ]
    pair, _found, inputs, cycle = _parts(world, Issue.MORNING)
    plain = trial_issue.c_file(_setup(), pair, lined, world.directory, _zips(world), inputs, cycle)
    body = _record(pair, plain, served="C", why="", **_v2(held=[plain.rows[0].k]))
    body["districts"] = [[r.k, r.a, 70, r.snow, r.ice] for r in plain.rows]
    made = _check(world, pair, lined, inputs, cycle, body)
    assert made.passed["verdict"] == "fault"
    assert any(f["why"] == "a step on a held district" for f in made.passed["faults"])


@pytest.mark.parametrize(
    ("fit_change", "least", "why"),
    [
        ({}, None, None),
        ({"state_days": {"NY": 2}}, None, "C not held in a state under the evidence gate"),
        ({"state_neff": {"NY": 5.0}}, None, "C not held in a state under the evidence gate"),
        ({"state_neff": {}}, None, "C not held in a state under the evidence gate"),
        ({"keys": {"NY|2026-27": 1.5}}, None, "C not held in a state over the key bound"),
        (
            {},
            {"days": 2, "neff": 20.0, "key": 1.0},
            "the record's gate is under the job's settings",
        ),
        (
            {},
            {"days": 3, "neff": 10.0, "key": 1.0},
            "the record's gate is under the job's settings",
        ),
        (
            {},
            {"days": 3, "neff": 20.0, "key": 2.0},
            "the record's gate is under the job's settings",
        ),
        # Truth review: a count or a bound that is not a number fails its leg, as on the pass.
        (
            {"state_neff": {"NY": float("nan")}},
            None,
            "C not held in a state under the evidence gate",
        ),
        (
            {},
            {"days": 3, "neff": float("nan"), "key": 1.0},
            "the record's gate is under the job's settings",
        ),
        (
            {},
            {"days": 3, "neff": 20.0, "key": float("nan")},
            "the record's gate is under the job's settings",
        ),
    ],
    ids=[
        "live",
        "days",
        "neff",
        "no-neff",
        "key",
        "least-days",
        "least-neff",
        "least-key",
        "nan-neff",
        "least-nan-neff",
        "least-nan-key",
    ],
)
def test_a_row_under_the_evidence_gate_that_is_not_held_is_a_fault(
    fit_change: dict[str, Any], least: dict[str, Any] | None, why: str | None
) -> None:
    # The legs of the held set the job can check from the record's own fit, on a dry record as
    # on a served one: the evidence, the key bound and the gate's own settings (DECISIONS3 3).
    fit = _fit_for(_base()[1], **fit_change)
    world, pair, found, inputs, cycle, setup, job, entry = _with_fit(fit)
    gate = {} if least is None else {"least": least}
    body = _record(pair, job, fit=entry, **_v2(**gate))
    made = _check(world, pair, found, inputs, cycle, body, setup=setup)
    faults = [f["why"] for f in made.passed["faults"]]
    if why is None:
        assert made.passed["verdict"] == "compared", made.passed
    else:
        assert made.passed["verdict"] == "fault"
        assert why in faults
    # Held, the row is no fault of the gate's legs (the gate's own settings still are).
    held = _record(pair, job, fit=entry, **_v2(held=[job.rows[0].k], **gate))
    again = [
        f["why"]
        for f in _check(world, pair, found, inputs, cycle, held, setup=setup).passed["faults"]
    ]
    assert ("the record's gate is under the job's settings" in again) == (least is not None)
    assert not any("C not held" in f for f in again)


@pytest.mark.filterwarnings("ignore:invalid value encountered in cast:RuntimeWarning")
def test_a_row_of_a_state_whose_key_is_not_a_number_that_is_not_held_is_a_fault() -> None:
    # Truth review: the pass holds a key that is not a number as one over the bound (c076d65);
    # the job's leg is the same predicate, so such a row left unheld is a fault (C of a key that
    # is not a number casts with a warning, which this test expects).
    fit = _fit_for(_base()[1], keys={"NY|2026-27": float("nan")})
    world, pair, found, inputs, cycle, setup, job, entry = _with_fit(fit)
    body = _record(pair, job, fit=entry, **_v2())
    made = _check(world, pair, found, inputs, cycle, body, setup=setup)
    assert made.passed["verdict"] == "fault"
    assert "C not held in a state over the key bound" in [f["why"] for f in made.passed["faults"]]


def test_with_no_in_season_fit_every_row_must_be_held() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    loose = _check(world, pair, found, inputs, cycle, _record(pair, plain, **_v2()))
    assert [f["why"] for f in loose.passed["faults"]] == [
        "C not held in a state under the evidence gate"
    ]
    held = _record(pair, plain, **_v2(held=[r.k for r in plain.rows]))
    assert _check(world, pair, found, inputs, cycle, held).passed["verdict"] == "compared"


@pytest.mark.parametrize(
    "change",
    [{"held": [5]}, {"held": ["1"]}, {"held": None}, {"inside": [1]}, {"least": {"days": 3}}],
    ids=["not-a-row", "a-string", "none", "inside-not-held", "no-gate"],
)
def test_a_held_list_naming_a_row_not_in_the_record_does_not_read(change: dict[str, Any]) -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    body = _record(pair, plain, **_v2(**change))
    with pytest.raises(trial_issue.TrialFileError):
        trial_issue.record_of(json.dumps(body).encode())
    made = _check(world, pair, found, inputs, cycle, body)
    assert made.passed["verdict"] == "none"  # no step on the file: the record does not read
    lined = _predictions(p_no_school=0.70)
    lined["districts"][0]["days"][0]["why"]["reasons"] = [
        {"kind": "trial", "points": 8, "state": "NY", "days": 1}
    ]
    assert _check(world, pair, lined, inputs, cycle, body).passed["verdict"] == "fault"


def test_a_held_row_s_c_is_still_compared_with_c_job() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    body = _record(pair, plain, **_v2(held=[plain.rows[0].k]))
    k, a, c, snow, ice = body["districts"][0]
    body["districts"][0] = [k, a, c + 1, snow, ice]
    made = _check(world, pair, found, inputs, cycle, body)
    assert any(f["why"] == "another C" for f in made.passed["faults"])


def test_a_held_row_on_a_served_file_scores_a() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    (row,) = plain.rows
    body = _record(pair, plain, served="C", why="", **_v2(held=[row.k]))
    made = _check(world, pair, found, inputs, cycle, body)
    assert [r.c for r in made.rows] == [row.a]  # what the public saw: A
    assert [r.c_job for r in made.rows] == [row.c_job]


def test_c_job_the_scored_rows_and_the_rule_s_sha_are_unchanged_by_the_held_set() -> None:
    # Before a switch the C file's c is c_job everywhere, held or not: the rule is earned on the
    # whole country's C, as locked; nothing of the rule changes.
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    held = _check(world, pair, found, inputs, cycle, _record(pair, plain, **_v2(held=[1])))
    assert held.rows == plain.rows
    assert [r.c for r in held.rows] == [r.c_job for r in plain.rows]
    settings = trial.load_settings()
    assert trial.rule_sha256(settings) == trial.TRIAL_RULE_SHA256


def test_the_pass_block_and_scoreboard_count_held_rows_per_state() -> None:
    fit = _fit_for(_base()[1], keys={"NY|2026-27": 1.5})
    world, pair, found, inputs, cycle, setup, job, entry = _with_fit(fit)
    k = job.rows[0].k
    states = {"NY": "key +1.50 over +1.0"}
    body = _record(pair, job, fit=entry, **_v2(held=[k], states=states))
    made = _check(world, pair, found, inputs, cycle, body, setup=setup)
    assert made.passed["verdict"] == "compared", made.passed
    assert made.passed["held"] == 1
    assert made.passed["states"] == {"NY": [1, 1, 0, "key +1.50 over +1.0"]}
    again = trial_issue.from_bytes(trial_issue.to_bytes(made))
    assert again.passed == made.passed
    board = trial_board.where_of([made], (fit,))
    assert board == {
        "day": DAY.isoformat(),
        "issue": "morning",
        "served": "A",
        "at_a": 1,
        "rows": 1,
        "states": {
            "NY": {
                "active": 1,
                "at_a": 1,
                "inside": 0,
                "why": "key +1.50 over +1.0",
                "days": 3,
                "neff": 25.0,
                "key": 1.5,
            }
        },
    }
    assert trial_board.serving_states(board) == []
    serving = {**board, "states": {"NY": {**board["states"]["NY"], "why": "serves"}}}
    assert trial_board.serving_states(serving) == ["NY"]
    # Without the fit (the base, or not in fits.json) the fit's numbers are not known.
    unknown = trial_board.where_of([made])
    assert unknown is not None
    assert unknown["states"]["NY"]["days"] is None
    # A C file before stage 3 (no held set in its pass block) shows nothing new.
    assert trial_board.where_of([replace(made, passed={"verdict": "compared"})]) is None


# --- scoring after a switch (truth B4) --------------------------------------------------------


def _history(at: str, *more: tuple[str, str]) -> tuple[dict[str, Any], ...]:
    return ({"at": at, "action": "switch"}, *({"at": a, "action": x} for a, x in more))


def test_switched_at_reads_the_history_at_the_file_s_time() -> None:
    at = datetime(2026, 12, 7, 10, 37, tzinfo=UTC)
    assert not trial_issue.switched_at((), at)
    assert trial_issue.switched_at(_history("2026-12-06T13:00:00Z"), at)
    assert not trial_issue.switched_at(_history("2026-12-07T13:00:00Z"), at)
    reverted = _history("2026-12-05T13:00:00Z", ("2026-12-06T13:00:00Z", "revert"))
    assert not trial_issue.switched_at(reverted, at)
    fresh = _history("2026-12-05T13:00:00Z", ("2026-12-06T13:00:00Z", "new winter: served A"))
    assert not trial_issue.switched_at(fresh, at)
    unreadable = ({"at": "soon", "action": "switch"}, {"action": "switch"})
    assert not trial_issue.switched_at(unreadable, at)


def test_a_switch_of_another_winter_is_no_switch_for_a_file_of_this_one() -> None:
    # A switch from last winter reads as C until the job appends "new winter: served A", on its
    # first run whose checked-through day is past July 1; the pass refuses a switch of another
    # winter, so a file of the new winter made before that entry served A and scores C the job
    # computes, as before any switch.
    at = datetime(2027, 7, 2, 10, 37, tzinfo=UTC)
    last = ({"at": "2027-02-01T13:00:00Z", "through": "2027-01-29", "action": "switch"},)
    assert not trial_issue.switched_at(last, at, date(2027, 7, 2))
    assert trial_issue.switched_at(last, at, date(2027, 6, 30))
    assert trial_issue.switched_at(last, at)
    # An entry whose day does not read keeps the switch (as before stage 3's winter check).
    assert trial_issue.switched_at(_history("2027-02-01T13:00:00Z"), at, date(2027, 7, 2))
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    (row,) = plain.rows
    winter = trial.winter_of(pair.day)
    other = f"{int(winter[:4]) - 1}-01-29"
    old = ({"at": "2026-02-01T13:00:00Z", "through": other, "action": "switch"},)
    made = _check(world, pair, found, inputs, cycle, None, setup=replace(_setup(), history=old))
    assert [r.c for r in made.rows] == [row.c_job]
    this = ({"at": "2026-12-06T13:00:00Z", "through": "2026-12-04", "action": "switch"},)
    made = _check(world, pair, found, inputs, cycle, None, setup=replace(_setup(), history=this))
    assert [r.c for r in made.rows] == [row.a]


@pytest.mark.parametrize("record", ["404", "unreadable", "another file", "says A", "says C"])
def test_after_a_switch_a_file_scores_what_it_showed_whatever_its_record_says(
    record: str,
) -> None:
    # DECISIONS3 (truth B4): a file made while the job's switch state said C scores the chance
    # the public saw on every row (A where it has no step: a held or unstepped row), never C the
    # job computes, whatever its record says or if it is missing.
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    (row,) = plain.rows
    assert row.c_job != row.a
    body: Any = {
        "404": None,
        "unreadable": {"not": "a record"},
        "another file": _record(pair, plain, generated_at="2026-12-07T02:37:00Z", **_v2()),
        "says A": _record(pair, plain, **_v2(held=[row.k])),
        "says C": _record(pair, plain, served="C", why="", **_v2(held=[row.k])),
    }[record]
    after = replace(_setup(), history=_history("2026-12-06T13:00:00Z"))
    made = _check(world, pair, found, inputs, cycle, body, setup=after)
    assert [r.c for r in made.rows] == [row.a]
    assert [r.c_job for r in made.rows] == [row.c_job]
    # Before a switch nothing changes: C the job computes (or what a served record says).
    before = _check(world, pair, found, inputs, cycle, body, setup=_setup())
    assert [r.c for r in before.rows] == [row.a if record == "says C" else row.c_job]


# --- the A that C reads (Dec 22, 2026) --------------------------------------------------------


SINCE = datetime(2026, 12, 1, tzinfo=UTC)
"""A ``serving.reads_from`` before the made-up files' day."""


def _reading(fits: tuple[trial.Fit, ...] = ()) -> trial_issue.Setup:
    """The setup whose files are all made since the A that C reads was recorded."""
    setup = _setup(fits)
    serving = setup.settings.serving.model_copy(update={"reads_from": SINCE})
    return replace(setup, settings=setup.settings.model_copy(update={"serving": serving}))


def _alone(pair: Any, reads: list[list[int]], **changed: Any) -> dict[str, Any]:
    """The record of a file the pass made no C of its own for."""
    body: dict[str, Any] = {
        "schema_version": 3,
        "generated_at": pair.predictions_at,
        "day": pair.day.isoformat(),
        "morning": 1,
        "why": "not at an issue",
        "model": _setup().model_id,
        "read": {"ready": False},
        "directory": {},
        "reads": reads,
    }
    body.update(changed)
    return body


def test_c_is_made_on_the_a_it_reads_and_compared_with_a_as_published() -> None:
    # The file shows A at 70% and C reads 62%, the A it was fitted on: C is what it was when A
    # was published at 62%, and the row keeps both (A as published is what C is scored against).
    world, pair, before, inputs, cycle = _base()
    was = trial_issue.c_file(
        _setup(), pair, before, world.directory, _zips(world), inputs, cycle
    ).rows
    assert [(r.a, r.a_read) for r in was] == [(62, 62)]
    moved = _predictions(p_no_school=0.70, p_delay=0.2)
    own = trial_issue.c_file(_setup(), pair, moved, world.directory, _zips(world), inputs, cycle)
    reads = [[r.k, 62] for r in was]
    for body, verdict in (
        (_alone(pair, reads), "none"),
        (_record(pair, own, reads=reads, **_v2(schema_version=3, held=[r.k for r in was])), None),
    ):
        made = _check(world, pair, moved, inputs, cycle, body, setup=_reading())
        assert [(r.a, r.a_read, r.c, r.c_job) for r in made.rows] == [
            (70, 62, r.c, r.c_job) for r in was
        ]
        assert verdict is None or made.passed["verdict"] == verdict
        # The file keeps the A it read, and reads back.
        assert trial_issue.from_bytes(trial_issue.to_bytes(made)).rows == made.rows
    assert [r.c_job for r in own.rows] != [r.c_job for r in was]  # on A as published: another C


def test_the_pass_s_c_is_checked_on_the_a_its_record_says_it_read() -> None:
    world, pair, before, inputs, cycle = _base()
    was = trial_issue.c_file(_setup(), pair, before, world.directory, _zips(world), inputs, cycle)
    moved = _predictions(p_no_school=0.70, p_delay=0.2)
    own = trial_issue.c_file(_setup(), pair, moved, world.directory, _zips(world), inputs, cycle)
    held = _v2(schema_version=3, held=[r.k for r in was.rows])
    body = _record(pair, own, reads=[[r.k, 62] for r in was.rows], **held)
    body["districts"] = [[r.k, 70, r.c_job, r.snow, r.ice] for r in was.rows]
    made = _check(world, pair, moved, inputs, cycle, body, setup=_reading())
    assert (made.passed["verdict"], made.passed["exact"]) == ("compared", len(was.rows))
    # A pass that made C on A as published is a fault: another C.
    body["districts"] = [[r.k, 70, r.c_job, r.snow, r.ice] for r in own.rows]
    made = _check(world, pair, moved, inputs, cycle, body, setup=_reading())
    assert made.passed["verdict"] == "fault"
    assert any("another C" in f["why"] for f in made.passed["faults"])


@pytest.mark.parametrize("schema", [1, 2])
def test_an_older_record_s_file_showed_the_a_that_c_reads(schema: int) -> None:
    # Every record before Dec 22, 2026 stays readable: its file's own A is the A C read, at any
    # time (a rollback of the code writes such records again).
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    more = _v2(held=[r.k for r in plain.rows]) if schema == 2 else {}
    for setup in (_setup(), _reading()):
        made = _check(world, pair, found, inputs, cycle, _record(pair, plain, **more), setup=setup)
        assert made.passed["verdict"] == "compared"
        assert made.rows == plain.rows


def test_with_no_record_of_the_a_that_c_reads_no_c_is_made_and_none_is_made_up() -> None:
    world, pair, found, inputs, cycle = _base()
    plain = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    ks = [r.k for r in plain.rows]
    bad = (
        None,  # no record
        _alone(pair, [[k, 62] for k in ks], generated_at="2026-12-07T02:37:00Z"),  # another file's
        _alone(pair, [[k, 62] for k in ks], day="2026-12-08"),  # another day's
        _alone(pair, [[k, 62] for k in ks], schema_version=9),  # a schema not known
        {"schema_version": 3, "generated_at": pair.predictions_at, "day": pair.day.isoformat()},
        _alone(pair, []),  # without a district C applies to
        _alone(pair, [[k + 100, 62] for k in ks]),
    )
    for body in bad:
        with pytest.raises(trial_issue.NoReadsError):
            _check(world, pair, found, inputs, cycle, body, setup=_reading())
        if body is None:
            # A file made before the levels moved shows the A that C reads.
            made = _check(world, pair, found, inputs, cycle, body)
            assert made.rows == plain.rows
    # Never asked (no pass block): the same rule.
    with pytest.raises(trial_issue.NoReadsError):
        trial_issue.c_file(_reading(), pair, found, world.directory, _zips(world), inputs, cycle)


def test_a_c_file_from_before_dec_22_reads_its_a_as_the_a_it_was_made_on() -> None:
    world, pair, found, inputs, cycle = _base()
    made = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    body = json.loads(trial_issue.to_bytes(made))
    assert body["columns"][-2:] == ["a_read", "class"]

    def without(last: int) -> dict[str, Any]:
        rows = [row[:-last] for row in body["districts"]]
        return {**body, "columns": body["columns"][:-last], "districts": rows}

    old = without(2)
    assert old["columns"] == list(trial_issue.FIRST_COLUMNS)
    bare = tuple(replace(row, klass="") for row in made.rows)
    assert trial_issue.from_bytes(json.dumps(old).encode()).rows == bare
    # One made after it and before the rows said their class: the A that C read, and no class.
    later = without(1)
    assert later["columns"] == list(trial_issue.READ_COLUMNS)
    read = trial_issue.from_bytes(json.dumps(later).encode())
    assert read.has_reads
    assert read.rows == bare
    # Stored again as it was read, it reads the same.
    assert trial_issue.from_bytes(trial_issue.to_bytes(read)) == read
    assert trial_issue.from_bytes(json.dumps(body).encode()).rows == made.rows


def test_a_c_file_s_row_says_the_class_of_the_day_s_alert() -> None:
    def of(warning: bool = False, **base: object) -> str:
        return trial_issue.class_of({"why": {"base": base}}, warning=warning)

    assert of(kind="class", alert="winter_weather_advisory", weather="advisory") == "advisory"
    assert of(kind="class", alert="winter_storm_warning", weather="snow_warning", warning=True) == (
        "warning"
    )
    assert of(kind="class", alert=None, weather="cold") == "cold"
    assert of(kind="class", alert="extreme_cold_warning", weather=None) == "cold"
    # Missouri's own record names the weather too, and a day that starts by the cold start is one
    # with a stronger alert out beside it.
    assert of(kind="state_record", alert=None, weather="cold") == "cold"
    assert of(kind="cold_start", alert="winter_storm_warning", weather=None, warning=True) == "cold"
    world, pair, found, inputs, cycle = _base()
    made = trial_issue.c_file(_setup(), pair, found, world.directory, _zips(world), inputs, cycle)
    body = json.loads(trial_issue.to_bytes(made))
    body["districts"][0][-1] = "snow"
    broken = json.dumps(body).encode()
    with pytest.raises(trial_issue.TrialFileError, match="the class 'snow'"):
        trial_issue.from_bytes(broken)


COLD_BASE = {"kind": "cold_start", "points": 80, "rests": "three_states", "weather": "cold"}


def test_a_day_that_starts_at_the_cold_start_scores_a_and_keeps_what_c_learns_from() -> None:
    # No pass puts C's step on such a day, so neither side of the comparison gains or loses by
    # where it starts, before a switch as after one. The fit still reads the A of before.
    world, pair, _found, inputs, cycle = _base()
    reads = _predictions(p_no_school=0.10, p_delay=0.2)
    reads["districts"][0]["days"][0]["why"]["base"] = {
        "kind": "class", "points": 10, "weather": "cold",
    }  # fmt: skip
    before = trial_issue.c_file(
        _setup(), pair, reads, world.directory, _zips(world), inputs, cycle
    ).rows
    cold = _predictions(p_no_school=0.80, p_delay=0.1)
    cold["districts"][0]["days"][0]["why"]["base"] = COLD_BASE
    alone = _alone(pair, [[r.k, 10] for r in before])
    switched = replace(_reading(), history=_history("2026-12-06T13:00:00Z"))
    for setup in (_reading(), switched):
        made = _check(world, pair, cold, inputs, cycle, alone, setup=setup)
        assert [(r.klass, r.a, r.c, r.a_read) for r in made.rows] == [("cold", 80, 80, 10)]
        assert [r.c_job for r in made.rows] == [r.c_job for r in before]
        assert made.rows[0].c_job != 80


def test_a_served_file_s_cold_start_day_has_no_step_and_is_no_fault() -> None:
    cold = _predictions(p_no_school=0.80, p_delay=0.1)
    day = cold["districts"][0]["days"][0]
    day["why"]["base"] = COLD_BASE
    world = _world(cold)
    pair, _found, inputs, cycle = _parts(world, Issue.MORNING)
    plain = trial_issue.c_file(_setup(), pair, cold, world.directory, _zips(world), inputs, cycle)
    (row,) = plain.rows
    assert row.c_job != row.a  # C would move it, were it not for where the day starts
    body = _record(pair, plain, served="C", why="", **_v2())

    def steps() -> list[str]:
        made = _check(world, pair, cold, inputs, cycle, body)
        return [f["why"] for f in made.passed["faults"] if "step" in f["why"]]

    assert steps() == []
    # A step there is a fault, even one that shows the record's C.
    day["p_no_school"] = row.c_job / 100
    day["why"]["reasons"] = [
        {"kind": "trial", "points": row.c_job - row.a, "state": "NY", "days": 1}
    ]
    assert steps() == ["a step on a cold start day"]
