"""How easily a school closes: the ready made rows, the files, their stamp and the switch.

Every district, school, count and closing here is SYNTHETIC."""

import gzip
import hashlib
import json
from collections.abc import Callable, Sequence
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Final

import numpy as np
import pytest
from numpy.typing import NDArray
from pydantic import ValidationError

from predict import world
from predict.test_publish import NOW, MemoryHost, feed, make_pass
from snowlight.live.publishers import PublishError
from snowlight.predict import cli, habit_files, own_part
from snowlight.predict.config import OwnPartSettings, PredictConfig
from snowlight.predict.geography import state_of_leaid
from snowlight.predict.habit_files import NAMES
from snowlight.predict.publish import State
from snowlight.schemas.habits import HabitFile, borne_out
from snowlight.schemas.predictions import PredictionsFile, PredictionsPart

KEY: Final = "v1/predictions/latest.json"
FOLDER: Final = "v1/predictions/"
MADE: Final = date(2026, 1, 7)
TOWN: Final = world.DISTRICTS[:4]
"""Four districts of the made-up directory."""


def _state(leaid: str) -> str:
    return (state_of_leaid(leaid) or "xx").lower()


def _line(leaid: str, tier: int, counts: str, flags: int = 3) -> str:
    return f"{leaid},{_state(leaid)},0.40,0.30,16,-0.10,{flags},{tier},{counts}"


ROWS: Final = {
    TOWN[0]: (5, "16,16,0,7,16,2,0"),
    TOWN[1]: (3, "16,8,1,8,16,2,0"),
    TOWN[2]: (2, "16,4,0,8,16,2,0"),
    TOWN[3]: (0, ",,,,,,"),
}
"""One tier of each kind, and a district nothing is said of."""


def _pack(lines: Sequence[str]) -> tuple[bytes, str]:
    raw = ("\n".join((",".join(own_part.COLUMNS), *lines)) + "\n").encode()
    return gzip.compress(raw, mtime=0), hashlib.sha256(raw).hexdigest()


def _lend(root: Path, monkeypatch: pytest.MonkeyPatch, lines: Sequence[str] | None = None) -> str:
    """A made-up file stands in for the repository's; its pin."""
    if lines is None:
        lines = [_line(leaid, tier, counts) for leaid, (tier, counts) in sorted(ROWS.items())]
    data, sha256 = _pack(lines)
    own_part.path_of(1, root).write_bytes(data)
    monkeypatch.setattr(own_part, "FOLDER", root)
    return sha256


def _config(sha256: str | None) -> PredictConfig:
    """The pass's settings with the files on (``None``: off)."""
    update: dict[str, object] = {
        "serve": world.CONFIG.serve.model_copy(update={"habits": sha256 is not None})
    }
    if sha256 is not None:
        update["own_part"] = world.CONFIG.own_part.model_copy(update={"sha256": sha256})
    return world.CONFIG.model_copy(update=update)


# --- the files ------------------------------------------------------------------------------------


def _empty(part: int) -> dict[str, Any]:
    return {
        "schema_version": 1, "part": part, "parts": 127, "stamp": "0123456789ab", "rule": 1,
        "made_on": MADE, "districts": (), "schools": (),
    }  # fmt: skip


def _made(
    root: Path, monkeypatch: pytest.MonkeyPatch, deployed: Sequence[str] = world.DISTRICTS
) -> habit_files.Habits:
    settings = OwnPartSettings(sha256=_lend(root, monkeypatch))
    found = habit_files.build(settings, deployed, MADE, root)
    assert found is not None
    return found


def test_all_127_files_are_there_the_empty_ones_too(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    made = _made(tmp_path, monkeypatch)
    assert tuple(made.files) == NAMES
    assert len(NAMES) == 127
    seen: dict[str, tuple[object, ...]] = {}
    for k, name in enumerate(NAMES):
        found = HabitFile.from_json_bytes(made.files[name])
        assert (found.part, found.stamp, found.made_on) == (k, made.stamp, MADE)
        assert found.rule == habit_files.RULE_VERSION
        assert found.schools == ()
        for row in found.districts:
            assert int(row[0]) % 127 == k
            seen[row[0]] = row[1:]
    # Each row as it stands in the file, the district nothing is said of left out.
    assert seen == {
        leaid: (tier, *(int(cell) for cell in counts.split(",")))
        for leaid, (tier, counts) in ROWS.items()
        if tier
    }
    assert made.rows == 3


def test_the_file_in_the_repository_makes_all_127_files_and_every_row_can_be_true() -> None:
    """The rows a pass would put up from the committed file, each looked at by the schema."""
    pins = PredictConfig.load().own_part
    assert pins.sha256 is not None
    file = own_part.read(own_part.path_of(pins.edition).read_bytes(), pins.sha256)
    said = {row.leaid: row for row in file.rows if row.habit is not None}
    made = habit_files.build(pins, sorted(row.leaid for row in file.rows), MADE, own_part.FOLDER)
    assert made is not None
    assert (len(made.files), made.rows) == (127, len(said))
    rows = [
        row for data in made.files.values() for row in HabitFile.from_json_bytes(data).districts
    ]
    assert {row[0]: row for row in rows} == {leaid: row.habit for leaid, row in said.items()}
    assert {row[1] for row in rows} == {1, 2, 3, 4, 5}
    # Strict is said only where its own filings are whole enough, and of no charter district.
    strict = [said[row[0]] for row in rows if row[1] < 3]
    assert strict
    assert all(row.guard and not row.charter for row in strict)
    # Small enough to read one with each school that is opened.
    assert max(map(len, made.files.values())) < 1000


def test_a_file_holds_no_number_of_the_chance_and_no_sureness(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    body = json.loads(_made(tmp_path, monkeypatch).files[NAMES[int(TOWN[0]) % 127]])
    assert set(body) == {
        "schema_version", "part", "parts", "stamp", "rule", "made_on", "districts", "schools",
    }  # fmt: skip
    assert [TOWN[0], 5, 16, 16, 0, 7, 16, 2, 0] in body["districts"]


def test_a_district_the_directory_does_not_have_has_no_row(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    made = _made(tmp_path, monkeypatch, deployed=TOWN[1:])
    assert made.rows == 2
    assert TOWN[0].encode() not in b"".join(made.files.values())
    settings = OwnPartSettings(sha256=_lend(tmp_path, monkeypatch))
    assert habit_files.build(settings, ["9999999"], MADE, tmp_path) is None
    assert habit_files.build(OwnPartSettings(), TOWN, MADE, tmp_path) is None


def test_the_stamp_is_the_rows_and_the_rule_and_not_the_day(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rows = [(leaid, tier, 16, none, 0, 8, 16, 2, 0) for leaid, tier, none in
            (("9900001", 3, 8), ("9900002", 4, 10), ("9900003", 5, 11))]  # fmt: skip
    first = habit_files.files(rows, MADE)
    assert habit_files.files(rows[::-1], MADE + timedelta(days=9)).stamp == first.stamp
    assert habit_files.files(rows[1:], MADE).stamp != first.stamp
    monkeypatch.setattr(habit_files, "RULE_VERSION", habit_files.RULE_VERSION + 1)
    assert habit_files.files(rows, MADE).stamp != first.stamp
    assert habit_files.stamp_on(first.files.get) == first.stamp
    assert habit_files.stamp_on(lambda _name: None) is None
    assert habit_files.stamp_on(lambda _name: b"not one of ours") is None


RULE: Final = json.loads((Path(__file__).parent / "golden" / "habit_rows.json").read_text())
"""Rows that are taken and rows that are refused, and every pair of counts by what it bears out:
the pipeline (here) and the site's reader (web/src/data/tests/habit.test.ts) are held to this one
file."""


@pytest.mark.parametrize("row", RULE["taken"], ids=lambda row: "-".join(map(str, row)))
def test_a_row_that_can_be_true_is_taken(row: list[Any]) -> None:
    found = HabitFile.model_validate({**_empty(int(row[0]) % 127), "districts": (tuple(row),)})
    assert found.districts == (tuple(row),)


@pytest.mark.parametrize(
    ("why", "row"), RULE["refused"], ids=lambda told: told if isinstance(told, str) else ""
)
def test_a_row_that_cannot_be_true_is_refused(why: str, row: list[Any]) -> None:
    part = RULE["another"] if why == "another part" else int(row[0]) % 127
    with pytest.raises(ValidationError, match=why):
        HabitFile.model_validate({**_empty(part), "districts": (tuple(row),)})


def _as_made(tier: int, days: int) -> NDArray[np.bool_]:
    """Whether the maker of the file of rows keeps a tier beside each two counts of ``days`` (none
    by near): its own lines, in its own numbers."""
    none, near = np.meshgrid(np.arange(days + 1), np.arange(days + 1), indexing="ij")
    more = none - near
    size = np.abs(more)
    shows = (size >= 2) & ((size >= 0.05 * days) | (size >= 0.15 * near))
    big = (size >= 3) & ((size >= 0.10 * days) | (size >= 0.30 * near))
    side = more > 0 if tier > 3 else more < 0
    return ~shows if tier == 3 else (big if tier in {1, 5} else shows) & side


def test_a_tier_is_borne_out_exactly_where_the_file_of_rows_keeps_it() -> None:
    """Every tier, storm days, days without school and nearby number up to 80 days."""
    said: list[str] = []
    for days in range(RULE["borne_out"]["days"] + 1):
        counts = range(days + 1)
        for tier in range(1, 6):
            found = [borne_out(tier, days, none, near) for none in counts for near in counts]
            assert found == _as_made(tier, days).ravel().tolist(), (tier, days)
            said.append("".join("1" if yes else "0" for yes in found))
    text = "".join(said)
    assert RULE["borne_out"] == {
        "days": 80,
        "rows": len(text),
        "yes": text.count("1"),
        "sha256": hashlib.sha256(text.encode()).hexdigest(),
    }


@pytest.mark.parametrize("fips", ["54", "35"])
def test_no_row_of_a_sealed_state(
    fips: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sealed = f"{fips}99900"
    with pytest.raises(ValidationError, match="sealed state"):
        HabitFile.model_validate(
            {**_empty(int(sealed) % 127), "districts": ((sealed, 3, 16, 8, 0, 8, 16, 2, 0),)}
        )
    lines = [_line(TOWN[0], *ROWS[TOWN[0]]), f"{sealed},xx,0.40,0.30,16,-0.10,3,3,16,8,0,8,16,2,0"]
    sha256 = _lend(tmp_path, monkeypatch, sorted(lines))
    with pytest.raises(own_part.OwnPartError, match="never read"):
        habit_files.build(OwnPartSettings(sha256=sha256), [*TOWN, sealed], MADE, tmp_path)


# --- the pass -------------------------------------------------------------------------------------


def _habits(host: MemoryHost) -> dict[str, bytes]:
    return {
        key.removeprefix(FOLDER): body
        for key, body in host.files.items()
        if key.startswith(f"{FOLDER}habits/")
    }


def test_the_switch_is_off_in_the_committed_config_and_needs_the_file() -> None:
    config = PredictConfig.load()
    assert config.serve.habits is False
    settings = config.model_dump()
    settings["serve"]["habits"] = True
    settings["own_part"]["sha256"] = "0" * 64
    assert PredictConfig.model_validate(settings).serve.habits
    settings["own_part"] = OwnPartSettings().model_dump()
    with pytest.raises(ValidationError, match=r"serve\.habits needs own_part\.sha256"):
        PredictConfig.model_validate(settings)


def test_off_every_public_file_and_the_state_are_byte_for_byte_as_before(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sha256 = _lend(tmp_path, monkeypatch)
    off, on = MemoryHost(), MemoryHost()
    quiet = make_pass(off, directory=world.directory(), config=_config(None))
    loud = make_pass(on, directory=world.directory(), config=_config(sha256))
    assert cli.one_pass(quiet) == 0
    assert cli.one_pass(loud) == 0
    assert _habits(off) == {}
    assert b"habits" not in b"".join(off.files.values())
    # the pass's private state keeps nothing of them (its digest is the public file's)
    assert {**loud.state.as_json(), "digest": ""} == {**quiet.state.as_json(), "digest": ""}
    # on, the 127 files join and each file that names them holds one field more, and nothing else
    assert set(on.files) - set(off.files) == {FOLDER + name for name in NAMES}
    stamp = json.loads(on.files[KEY])["habits"]
    field = f'"habits":"{stamp}",'.encode()
    for key, body in off.files.items():
        assert on.files[key].replace(field, b"") == body, key
        assert (field in on.files[key]) is (key != f"{FOLDER}stamp.json")


def _again(run: cli.Pass, minutes: int) -> None:
    at = NOW + timedelta(minutes=minutes)
    run.now = lambda: at
    run.alerts = lambda: (feed(updated=(at - timedelta(minutes=1)).isoformat()), True)


def test_the_files_go_up_in_the_file_s_own_write_and_only_when_the_stamp_is_new(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    config = _config(_lend(tmp_path, monkeypatch))
    host = MemoryHost()
    run = make_pass(host, directory=world.directory(), config=config)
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
    # a new process: the host holds this stamp
    host.files.update({FOLDER + name: body for name, body in first.items()})
    fresh = make_pass(host, directory=world.directory(), config=config)
    fresh.state = State.from_json(json.loads(json.dumps(run.state.as_json())))
    _again(fresh, 62)
    capsys.readouterr()
    assert cli.one_pass(fresh) == 0
    assert f"predict: habits {named} already up" in capsys.readouterr().out
    assert _habits(host) == first


def test_a_new_edition_of_the_file_goes_up_as_it_stands(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """From the easiest tier to none in one step: nothing of what was said is remembered."""
    host = MemoryHost()
    config = _config(_lend(tmp_path, monkeypatch))
    assert cli.one_pass(make_pass(host, directory=world.directory(), config=config)) == 0
    name = NAMES[int(TOWN[0]) % 127]
    assert TOWN[0].encode() in _habits(host)[name]
    lines = [_line(leaid, *ROWS[leaid]) for leaid in sorted(TOWN[1:])]
    config = _config(_lend(tmp_path, monkeypatch, lines))
    run = make_pass(host, directory=world.directory(), config=config)
    _again(run, 31)
    assert cli.one_pass(run) == 0
    assert TOWN[0].encode() not in _habits(host)[name]


class SilentHost(MemoryHost):
    """A host whose habit files do not read."""

    def read(self, key: str) -> bytes | None:
        if "/habits/" in key:
            raise PublishError(f"read {key}: HTTP 502 (server)")
        return super().read(key)


def test_a_host_that_does_not_say_which_files_it_holds_gets_them(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = _config(_lend(tmp_path, monkeypatch))
    host = SilentHost()
    assert cli.one_pass(make_pass(host, directory=world.directory(), config=config)) == 0
    assert tuple(_habits(host)) == NAMES


def _gone(root: Path) -> None:
    own_part.path_of(1, root).unlink()


def _cut(root: Path) -> None:
    path = own_part.path_of(1, root)
    path.write_bytes(path.read_bytes()[:-12])


def _other(root: Path) -> None:
    own_part.path_of(1, root).write_bytes(_pack([_line(TOWN[0], *ROWS[TOWN[0]])])[0])


@pytest.mark.parametrize(
    ("spoil", "said"),
    [(_gone, "FileNotFoundError"), (_cut, "cut off"), (_other, "not the pinned")],
)
def test_a_file_that_can_t_be_used_is_one_warning_and_the_pass_is_as_with_them_off(
    spoil: Callable[[Path], None],
    said: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    config = _config(_lend(tmp_path, monkeypatch))
    spoil(tmp_path)
    plain, host = MemoryHost(), MemoryHost()
    assert cli.one_pass(make_pass(plain, directory=world.directory(), config=_config(None))) == 0
    capsys.readouterr()
    assert cli.one_pass(make_pass(host, directory=world.directory(), config=config)) == 0
    assert host.files == plain.files
    told = [line for line in capsys.readouterr().err.splitlines() if "habits:" in line]
    assert len(told) == 1
    assert "habits: none this model" in told[0]
    assert said in told[0]


def test_a_row_that_can_t_be_true_never_touches_the_pass(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    lines = [_line(TOWN[0], 5, "16,4,0,7,16,2,0")]  # the easiest, and fewer days than around it
    config = _config(_lend(tmp_path, monkeypatch, lines))
    plain, host = MemoryHost(), MemoryHost()
    assert cli.one_pass(make_pass(plain, directory=world.directory(), config=_config(None))) == 0
    assert cli.one_pass(make_pass(host, directory=world.directory(), config=config)) == 0
    assert host.files == plain.files
    assert "habits: none this model (ValidationError)" in capsys.readouterr().err
