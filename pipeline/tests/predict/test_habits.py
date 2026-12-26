"""How easily a school closes: the tiers, the files, their stamp and the switch.

Every district, school, day and closing here is SYNTHETIC."""

import json
from collections.abc import Callable, Mapping, Sequence
from dataclasses import replace
from datetime import date, timedelta
from functools import partial
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from numpy.typing import NDArray
from pydantic import ValidationError

from predict import world
from predict.test_publish import NOW, MemoryHost, feed, make_pass
from snowlight.directory import points as points_file
from snowlight.live.publishers import PublishError
from snowlight.predict import cli, habit_files, habit_own, habit_tiers
from snowlight.predict.calendar import is_school_day
from snowlight.predict.config import PredictConfig
from snowlight.predict.habit_files import NAMES
from snowlight.predict.habit_tiers import LabelRow, OwnPart, Place, Tag, settle
from snowlight.predict.publish import State
from snowlight.schemas.habits import HabitFile
from snowlight.schemas.predictions import PredictionsFile, PredictionsPart

TOWN = [f"99000{i:02d}" for i in range(12)]
"""Twelve made-up districts a mile or two apart."""
PLACES: dict[str, Place] = {
    unit: Place(-94.0 + 0.01 * i, 39.0 + 0.01 * i) for i, unit in enumerate(TOWN)
}
KEY = "v1/predictions/latest.json"
FOLDER = "v1/predictions/"
MADE = date(2026, 1, 7)
SNOW = [date(2025, 1, 6) + timedelta(days=7 * k) for k in range(8)] + [
    date(2026, 1, 5) + timedelta(days=7 * k) for k in range(8)
]
"""Sixteen Mondays of two winters, each a storm of its own but the holidays among them."""

type Did = Callable[[int, int], str]


def _half(i: int, k: int) -> str:
    """The districts 1 to 10 take turns: about half have no school on each storm."""
    return "closed" if (i + k) % 2 else "open"


def _town(i: int, k: int) -> str:
    """Like :func:`_half`, but the first never has no school and the last always."""
    return "open" if i == 0 else "closed" if i == 11 else _half(i, k)


def _rows(did: Did, units: Sequence[str] = TOWN, days: Sequence[date] = SNOW) -> list[LabelRow]:
    return [
        LabelRow(unit, day, "warning", did(i, k))
        for i, unit in enumerate(units)
        for k, day in enumerate(days)
    ]


def _tags(rows: Sequence[LabelRow], places: Mapping[str, Place] = PLACES) -> dict[str, Tag]:
    found = habit_tiers.compare(rows, places)
    if not found.unit.size:
        return {}
    return {tag.unit: tag for tag in habit_tiers.tags(found, habit_own.OWN_PART(found, "mo"))}


# --- the rule -----------------------------------------------------------------------------------


def test_the_easy_the_strict_and_the_like_the_rest() -> None:
    found = _tags(_rows(_town))
    assert found[TOWN[0]].tier == 1
    assert found[TOWN[11]].tier == 5
    assert {found[unit].tier for unit in TOWN[1:11]} == {3}
    last = found[TOWN[11]]
    assert (last.days, last.none, last.home, last.storms, last.winters) == (16, 16, 0, 16, 2)
    assert last.near == habit_tiers._half_up(sum(_share(k) for k in range(16)))


def _share(k: int) -> float:
    """The share of the eleven others with no school on storm ``k``, for the last district."""
    return sum(_town(i, k) == "closed" for i in range(11)) / 11


def test_more_snow_is_not_a_school_that_closes_more_easily() -> None:
    """A town with twice the storms and one with half of them: the same habit, the same tier."""
    for days in (SNOW, SNOW[:8]):
        assert [_tags(_rows(_half, days=days))[unit].tier for unit in TOWN[:4]] == [3] * 4


def test_school_at_home_is_no_school_and_a_late_start_is_a_day_with_school() -> None:
    def did(i: int, k: int) -> str:
        said = _town(i, k)
        return {"closed": "remote", "open": "delayed"}[said] if i in {0, 11} else said

    found, plain = _tags(_rows(did)), _tags(_rows(_town))
    assert found[TOWN[11]] == replace(plain[TOWN[11]], home=16)
    assert found[TOWN[0]] == plain[TOWN[0]]


def test_a_cold_day_and_a_day_with_no_known_outcome_do_not_count() -> None:
    more = [LabelRow(unit, date(2025, 3, 3), "cold", "closed") for unit in TOWN]
    more += [LabelRow(unit, date(2025, 3, 4), "warning", "unknown") for unit in TOWN]
    assert _tags(_rows(_town) + more) == _tags(_rows(_town))


def test_days_in_a_row_are_one_storm_and_a_weekend_does_not_end_it() -> None:
    days = [date(2025, 1, 9), date(2025, 1, 10), date(2025, 1, 13), date(2025, 1, 15)]
    assert all(is_school_day(day) for day in days)
    found = habit_tiers.compare(_rows(_half, days=days), PLACES)
    assert found.storms(np.ones(found.unit.size, dtype=np.bool_)).tolist() == [2] * 12


def test_too_few_storms_too_few_toss_ups_or_too_few_around_say_nothing() -> None:
    assert {tag.tier for tag in _tags(_rows(_town, days=SNOW[:5])).values()} == {0}
    # where all have no school, or all but one, nobody shows a habit
    assert {tag.tier for tag in _tags(_rows(lambda _i, _k: "closed")).values()} == {0}
    assert _tags(_rows(_town, units=TOWN[:5])) == {}


def test_a_gap_luck_could_explain_is_no_tier_and_never_like_the_rest() -> None:
    found = habit_tiers.compare(_rows(_town), PLACES)
    unsure = OwnPart.normal(dict.fromkeys(TOWN, 0.1), dict.fromkeys(TOWN, 1.0))
    tiers = {tag.unit: tag.tier for tag in habit_tiers.tags(found, unsure)}
    assert (tiers[TOWN[0]], tiers[TOWN[11]]) == (0, 0)
    assert tiers[TOWN[5]] == 3


def test_the_own_part_is_an_input_and_one_not_known_says_nothing() -> None:
    found = habit_tiers.compare(_rows(_town), PLACES)
    own = habit_own.OWN_PART(found, "mo")
    assert habit_own.OWN_PART is habit_own.grid_part
    assert min(own.theta, key=own.theta.__getitem__) == TOWN[0]
    assert max(own.theta, key=own.theta.__getitem__) == TOWN[11]
    assert own.above[TOWN[11]] > 0.95
    assert 0 < own.spread[TOWN[11]] < 1
    known = {unit: value for unit, value in own.theta.items() if unit != TOWN[11]}
    other = OwnPart.normal(known, own.spread)
    tiers = {tag.unit: tag.tier for tag in habit_tiers.tags(found, other)}
    assert tiers[TOWN[11]] == 0
    assert tiers[TOWN[0]] == 1


def test_the_radius_grows_until_eight_are_inside() -> None:
    # about 5.9 miles from each to the next: four on a side within 25 miles, five within 35
    far = {unit: Place(-94.0 + 0.11 * i, 39.0) for i, unit in enumerate(TOWN)}
    found = habit_tiers.compare(_rows(_half), far)
    assert found.radius.tolist() == [50.0] * 3 + [35.0] + [25.0] * 4 + [35.0] + [50.0] * 3
    assert habit_tiers.compare(_rows(_half), PLACES).radius.tolist() == [25.0] * 12


def test_the_filing_guard_takes_strict_away() -> None:
    """School "held" while all around had none, more than once: a file nobody kept, no habit."""
    more = [date(2025, 3, 3) + timedelta(days=7 * k) for k in range(3)]

    def did(i: int, _k: int) -> str:
        return "open" if i == 0 else "closed"

    found = _tags(_rows(_town) + _rows(did, days=more))
    assert (found[TOWN[0]].tier, found[TOWN[0]].strict) == (0, False)
    assert found[TOWN[11]].tier == 5


def test_a_charter_is_never_strict_and_nobody_is_compared_with_it() -> None:
    places = dict(PLACES) | {
        unit: replace(PLACES[unit], charter=True) for unit in (TOWN[0], TOWN[11])
    }
    found = _tags(_rows(_town), places)
    assert (found[TOWN[0]].tier, found[TOWN[0]].charter) == (0, True)
    assert (found[TOWN[11]].tier, found[TOWN[11]].charter) == (5, True)
    others = [unit for unit in TOWN if unit not in {TOWN[0], TOWN[11]}]
    alone = _tags([row for row in _rows(_town) if row.unit in others])
    assert {unit: found[unit] for unit in others} == alone


# --- West Virginia and New Mexico -----------------------------------------------------------------


@pytest.mark.parametrize("fips", ["54", "35"])
def test_no_row_of_a_sealed_state_and_nobody_is_compared_with_it(fips: str) -> None:
    sealed = [f"{fips}999{i:02d}" for i in range(12)]
    places = dict(zip(sealed, PLACES.values(), strict=True))
    assert _tags(_rows(_town, units=sealed), places) == {}
    assert _tags(_rows(_town) + _rows(_town, units=sealed), PLACES | places) == _tags(_rows(_town))
    row = (sealed[0], 3, 16, 8, 0, 8, 16, 2, 0)
    part = int(sealed[0]) % 127
    with pytest.raises(ValidationError, match="sealed state"):
        HabitFile.model_validate({**_empty(part), "districts": (row,)})


@pytest.mark.parametrize(
    ("state", "said"), [("WV", False), ("NM", False), (None, False), ("MO", True)]
)
def test_a_private_school_there_or_of_no_known_state_has_no_row(
    state: str | None, said: bool
) -> None:
    mine = replace(PLACES[TOWN[11]], private=True, state=state)
    places = {unit: place for unit, place in PLACES.items() if unit != TOWN[11]} | {
        "Z9900001": mine
    }
    rows = [replace(row, unit="Z9900001") if row.unit == TOWN[11] else row for row in _rows(_town)]
    found = _tags(rows, places)
    assert ("Z9900001" in found) is said
    # and no other is compared with it, wherever it is
    assert {unit: found[unit] for unit in TOWN[:11]} == _tags(
        [row for row in rows if row.unit in TOWN[:11]]
    )


# --- one step at a time ---------------------------------------------------------------------------

EASY = Tag("9900001", 5, 20, 18, 0, 10, 12, 4)
HARD = Tag("9900001", 1, 20, 4, 0, 10, 12, 4)


def test_a_tier_moves_one_step_and_only_after_a_new_storm() -> None:
    assert settle(EASY, {}).tier == 5  # nothing said before
    assert settle(EASY, {"9900001": (4, 12)}).tier == 4  # no new storm
    assert settle(EASY, {"9900001": (3, 11)}).tier == 4
    assert settle(EASY, {"9900001": (5, 11)}) == EASY
    # the same pass again says the same: the step is taken once
    once = settle(EASY, {"9900001": (3, 11)})
    assert settle(EASY, {"9900001": (once.tier, once.storms)}).tier == 4


def test_a_tier_its_own_counts_do_not_bear_out_is_passed_over() -> None:
    # 18 of 20 beside 10: "closes about as much" is as false as "closes less"
    assert settle(EASY, {"9900001": (3, 12)}).tier == 4
    assert settle(EASY, {"9900001": (1, 12)}).tier == 4
    assert settle(HARD, {"9900001": (5, 11)}).tier == 2
    like = replace(HARD, tier=3, none=9)
    assert settle(replace(like, strict=False), {"9900001": (1, 12)}).tier == 3
    # one day fewer carries "a bit less", never "clearly less"
    assert settle(like, {"9900001": (1, 12)}).tier == 2
    assert settle(like, {"9900001": (2, 11)}).tier == 3
    assert settle(replace(EASY, tier=0), {"9900001": (5, 11)}).tier == 0


def _drawn(shut: NDArray[np.bool_], unit: int, day: int) -> str:
    return "closed" if shut[unit, day] else "open"


def test_the_rule_never_finds_a_tier_its_own_counts_do_not_bear_out() -> None:
    draw = np.random.default_rng(7)
    seen: set[int] = set()
    for _ in range(60):
        pull = draw.normal(0.5, 0.25, len(TOWN))
        dice = draw.random((len(TOWN), len(SNOW)))
        shut = dice < pull[:, None]
        found = _tags(_rows(partial(_drawn, shut)))
        for tag in found.values():
            seen.add(tag.tier)
            assert not tag.tier or tag.fits(tag.tier), tag
    assert seen == {0, 1, 2, 3, 4, 5}


# --- the files ------------------------------------------------------------------------------------


def _empty(part: int) -> dict[str, Any]:
    return {
        "schema_version": 1, "part": part, "parts": 127, "stamp": "0123456789ab", "rule": 1,
        "made_on": MADE, "districts": (), "schools": (),
    }  # fmt: skip


def _made(rows: Sequence[LabelRow] | None = None, before: habit_tiers.Said | None = None) -> Any:
    found = _tags(_rows(_town) if rows is None else rows)
    return habit_files.files(list(found.values()), before or {}, MADE)


def test_all_127_files_are_there_the_empty_ones_too() -> None:
    made = _made()
    assert tuple(made.files) == NAMES
    assert len(NAMES) == 127
    seen: dict[str, int] = {}
    for k, name in enumerate(NAMES):
        found = HabitFile.from_json_bytes(made.files[name])
        assert (found.part, found.stamp, found.made_on) == (k, made.stamp, MADE)
        assert found.schools == ()
        for row in found.districts:
            assert int(row[0]) % 127 == k
            assert len(row) == 9
            seen[row[0]] = row[1]
    assert seen == {unit: tag.tier for unit, tag in _tags(_rows(_town)).items()}


def test_a_file_holds_no_place_no_own_part_and_no_sureness() -> None:
    body = json.loads(_made().files[NAMES[int(TOWN[11]) % 127]])
    assert set(body) == {
        "schema_version", "part", "parts", "stamp", "rule", "made_on", "districts", "schools",
    }  # fmt: skip
    assert body["districts"] == [[TOWN[11], 5, 16, 16, 0, 7, 16, 2, 0]]


def test_the_stamp_is_the_rows_and_the_rule_and_not_the_day(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    tags = list(_tags(_rows(_town)).values())
    first = habit_files.files(tags, {}, MADE)
    assert habit_files.files(tags[::-1], {}, MADE + timedelta(days=9)).stamp == first.stamp
    assert habit_files.files(tags[1:], {}, MADE).stamp != first.stamp
    monkeypatch.setattr(habit_files, "RULE_VERSION", 2)
    assert habit_files.files(tags, {}, MADE).stamp != first.stamp


@pytest.mark.parametrize(
    ("row", "why"),
    [
        (("9900017", 3, 16, 17, 0, 8, 16, 2, 0), "add up"),
        (("9900017", 3, 16, 8, 9, 8, 16, 2, 0), "add up"),
        (("9900017", 3, 16, 8, 0, 8, 5, 2, 0), "too little"),
        (("9900017", 4, 16, 8, 0, 8, 16, 2, 0), "bear out"),
        (("9900017", 2, 16, 8, 0, 8, 16, 2, 0), "bear out"),
        (("9900017", 1, 16, 7, 0, 8, 16, 2, 0), "bear out"),
        (("9900017", 5, 16, 9, 0, 8, 16, 2, 0), "bear out"),
        (("9900017", 3, 16, 3, 0, 8, 16, 2, 0), "bear out"),
        (("9900017", 2, 16, 4, 0, 8, 16, 2, 1), "charter"),
        (("9900018", 3, 16, 8, 0, 8, 16, 2, 0), "another part"),
    ],
)
def test_a_row_that_cannot_be_true_is_refused(row: tuple[Any, ...], why: str) -> None:
    with pytest.raises(ValidationError, match=why):
        HabitFile.model_validate({**_empty(113), "districts": (row,)})


def test_the_places_are_the_middle_of_a_district_s_schools() -> None:
    lon, lat = [-94_000_000, -94_200_000, -94_000_000, -94_100_000], [39_000_000] * 4
    found = habit_files.places(
        ["9900001", "9900002", "9900003"],
        ["990000100001", "990000100002", "990000200001", "Z9900001"],
        points_file.decode(
            points_file.encode(lon, lat, [0, 0, 1, points_file.NO_DISTRICT], [0, 2, 2, 1], 3)
        ),
        {"Z9900001": "WV"},
    )
    assert found["9900001"] == Place((-94.0 + -94.2) / 2, 39.0)
    assert found["9900002"] == Place(-94.0, 39.0, charter=True)
    assert "9900003" not in found
    assert found["Z9900001"] == Place(-94.1, 39.0, private=True, state="WV")


def test_with_no_days_at_hand_a_state_says_nothing(tmp_path: Path) -> None:
    said: list[str] = []
    assert habit_files.label_rows("mo", tmp_path) == []
    assert habit_files.build(tmp_path, PLACES, dict, MADE, said.append) is None
    assert said == []


def test_a_class_history_that_does_not_give_the_committed_record_is_refused(
    tmp_path: Path,
) -> None:
    import polars as pl  # noqa: PLC0415

    (tmp_path / "mo").mkdir()
    for name in habit_files.HISTORY:
        pl.DataFrame(
            {"district": ["9900001"], "day": [date(2025, 1, 6)], "weather": [1]}
        ).write_parquet(tmp_path / "mo" / name)
    said: list[str] = []
    assert habit_files.build(tmp_path, PLACES, dict, MADE, said.append) is None
    assert said == ["mo: no days (the class history does not give the committed record)"]


# --- the pass -------------------------------------------------------------------------------------


def _config(on: bool) -> PredictConfig:
    serve = world.CONFIG.serve.model_copy(update={"habits": on})
    return world.CONFIG.model_copy(update={"serve": serve})


def _lend(monkeypatch: pytest.MonkeyPatch, rows: Sequence[LabelRow]) -> None:
    """The made-up town stands in for Missouri's days and the directory's places."""
    monkeypatch.setattr(habit_files, "SOURCES", {"mo": lambda _folder: rows})
    monkeypatch.setattr(habit_files, "places", lambda *_args: PLACES)


def _habits(host: MemoryHost) -> dict[str, bytes]:
    return {
        key.removeprefix(FOLDER): body
        for key, body in host.files.items()
        if key.startswith(f"{FOLDER}habits/")
    }


def test_the_switch_is_off_in_the_committed_config() -> None:
    assert PredictConfig.load().serve.habits is False


def test_off_every_public_file_and_the_state_are_byte_for_byte_as_before(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _lend(monkeypatch, _rows(_town))
    off, on = MemoryHost(), MemoryHost()
    quiet = make_pass(off, directory=world.directory(), config=_config(False))
    loud = make_pass(on, directory=world.directory(), config=_config(True))
    assert cli.one_pass(quiet) == 0
    assert cli.one_pass(loud) == 0
    assert _habits(off) == {}
    assert b"habits" not in b"".join(off.files.values())
    assert "habits" not in quiet.state.as_json()
    # on, the 127 files join and each file that names them holds one field more, and nothing else
    assert set(on.files) - set(off.files) == {FOLDER + name for name in NAMES}
    stamp = json.loads(on.files[KEY])["habits"]
    field = f'"habits":"{stamp}",'.encode()
    for key, body in off.files.items():
        assert on.files[key].replace(field, b"") == body, key
        assert (field in on.files[key]) is (key != f"{FOLDER}stamp.json")


def test_on_with_no_days_at_hand_is_the_same_as_off(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(cli, "HABITS_ROOT", tmp_path)
    off, on = MemoryHost(), MemoryHost()
    assert cli.one_pass(make_pass(off, directory=world.directory(), config=_config(False))) == 0
    assert cli.one_pass(make_pass(on, directory=world.directory(), config=_config(True))) == 0
    assert on.files == off.files


def _again(run: cli.Pass, minutes: int) -> None:
    at = NOW + timedelta(minutes=minutes)
    run.now = lambda: at
    run.alerts = lambda: (feed(updated=(at - timedelta(minutes=1)).isoformat()), True)


def test_the_files_go_up_in_the_file_s_own_write_and_only_when_the_stamp_is_new(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    _lend(monkeypatch, _rows(_town))
    host = MemoryHost()
    run = make_pass(host, directory=world.directory(), config=_config(True))
    assert cli.one_pass(run) == 0
    assert host.writes == 1
    first = _habits(host)
    assert tuple(first) == NAMES
    named = PredictionsFile.from_json_bytes(host.files[KEY]).habits
    assert named == HabitFile.from_json_bytes(first[NAMES[0]]).stamp
    part = PredictionsPart.from_json_bytes(host.files[f"{FOLDER}parts/7.json"])
    assert part.habits == named
    # the heartbeat names the same stamp and puts none of them up again
    for name in NAMES:
        host.files[FOLDER + name] = b"untouched"
    _again(run, 31)
    assert cli.one_pass(run) == 0
    assert host.writes == 2
    assert set(_habits(host).values()) == {b"untouched"}
    # a new process, its state kept: the host holds this stamp
    host.files.update({FOLDER + name: body for name, body in first.items()})
    fresh = make_pass(host, directory=world.directory(), config=_config(True))
    fresh.state = State.from_json(json.loads(json.dumps(run.state.as_json())))
    _again(fresh, 62)
    capsys.readouterr()
    assert cli.one_pass(fresh) == 0
    assert f"predict: habits {named} already up" in capsys.readouterr().out
    assert _habits(host) == first


@pytest.mark.parametrize("kept", [True, False])
def test_a_tier_on_the_page_moves_one_step_across_processes_even_with_the_state_lost(
    kept: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The last district had no school as often as the rest, then on every one of 8 storms."""
    _lend(monkeypatch, _rows(_half, days=SNOW[:8]))
    host = MemoryHost()
    run = make_pass(host, directory=world.directory(), config=_config(True))
    assert cli.one_pass(run) == 0
    name = NAMES[int(TOWN[11]) % 127]
    assert HabitFile.from_json_bytes(_habits(host)[name]).districts[0][1] == 3
    found = _tags(_rows(_town))
    assert found[TOWN[11]].tier == 5
    _lend(monkeypatch, _rows(_town))
    for turn in (1, 2):  # the second process finds no new storm: no second step
        run = make_pass(host, directory=world.directory(), config=_config(True))
        if kept:
            run.state = State.from_json({"habits": _state_of(host)})
        _again(run, 31 * turn)
        assert cli.one_pass(run) == 0
        assert HabitFile.from_json_bytes(_habits(host)[name]).districts[0][1] == 4


def _state_of(host: MemoryHost) -> dict[str, object]:
    said = habit_files.said_on(lambda name: host.files.get(FOLDER + name))
    return habit_files.Habits("0123456789ab", {}, said).as_json()


def test_what_another_version_of_the_rule_said_is_not_a_step(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    made = _made()
    state = made.as_json()
    assert habit_files.said_by({}) is None
    assert habit_files.said_by(state) == made.said
    assert habit_files.said_on(made.files.get) == made.said
    assert habit_files.said_on(lambda _name: None) == {}
    assert habit_files.said_on(lambda _name: b'{"schema_version":1}') == {}
    assert habit_files.stamp_on(lambda _name: b"not one of ours") is None
    monkeypatch.setattr(habit_files, "RULE_VERSION", 2)
    assert habit_files.said_by(state) == {}
    assert habit_files.said_on(made.files.get) == {}


class SilentHost(MemoryHost):
    """A host whose habit files do not read."""

    def read(self, key: str) -> bytes | None:
        if "/habits/" in key:
            raise PublishError(f"read {key}: HTTP 502 (server)")
        return super().read(key)


def test_a_host_that_does_not_say_is_asked_again_and_never_stops_a_pass(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    _lend(monkeypatch, _rows(_town))
    plain, host = MemoryHost(), SilentHost()
    assert cli.one_pass(make_pass(plain, directory=world.directory(), config=_config(False))) == 0
    run = make_pass(host, directory=world.directory(), config=_config(True))
    assert cli.one_pass(run) == 0
    assert host.files == plain.files
    assert "habits: none this pass (the files on the host" in capsys.readouterr().err
    assert run.habits_made == {}


def test_a_rule_that_breaks_never_touches_the_pass(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    _lend(monkeypatch, _rows(_town))

    def broken(*_args: object) -> OwnPart:
        raise ZeroDivisionError

    monkeypatch.setattr(habit_own, "OWN_PART", broken)
    plain, host = MemoryHost(), MemoryHost()
    assert cli.one_pass(make_pass(plain, directory=world.directory(), config=_config(False))) == 0
    assert cli.one_pass(make_pass(host, directory=world.directory(), config=_config(True))) == 0
    assert host.files == plain.files
    assert "habits: none this model (ZeroDivisionError)" in capsys.readouterr().err
