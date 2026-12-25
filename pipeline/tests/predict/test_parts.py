"""``predictions/latest.json`` cut into parts: they add up to it, and go up with it or not at all.

Every id, school and chance here is SYNTHETIC."""

import json
from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
import pytest
from pydantic import ValidationError

from predict import world
from predict.test_publish import NOW, MemoryHost, feed, make_pass
from snowlight.live.publishers import HostRefusal, HostRefusedError, PublishError
from snowlight.predict import cli, parts
from snowlight.predict.publish import Mode, blank_file, stamp_file
from snowlight.predict.serve import DeployedDirectory
from snowlight.schemas.predictions import PARTS, PredictionsFile, PredictionsPart

KEY = "v1/predictions/latest.json"
FOLDER = "v1/predictions/"
PART_KEYS = [f"{FOLDER}parts/{k}.json" for k in range(127)]


def held_parts(files: Mapping[str, bytes]) -> dict[str, bytes]:
    """The parts among a host's files, by their names beside the file."""
    return {
        key.removeprefix(FOLDER): body
        for key, body in files.items()
        if key.startswith(f"{FOLDER}parts/")
    }


def whole_of(found: Mapping[str, bytes], district_ids: Any, school_ids: Any) -> dict[str, Any]:
    """The whole file put together again from its parts, as JSON values, each part checked
    against its shape, its own number, the ids it holds and the fields it shares."""
    assert list(found) == [f"parts/{k}.json" for k in range(127)]
    districts: list[Any] = []
    schools: dict[int, Any] = {}
    shared: list[dict[str, Any]] = []
    for k, body in enumerate(found.values()):
        checked = PredictionsPart.from_json_bytes(body)
        assert checked.to_json_bytes() == body  # compact, sorted, defaults left out
        part = json.loads(body)
        assert (part.pop("part"), part.pop("parts")) == (k, 127)
        own = part.pop("districts")
        assert all(int(district_ids[entry["district"]]) % 127 == k for entry in own)
        districts += own
        outlooks = part.pop("outlooks", [])
        rows = part.pop("school_rows")
        held = part.pop("schools", [])
        assert len(rows) == len(held)
        for row, entry in zip(rows, held, strict=True):
            assert int(school_ids[entry["school"]], 36) % 127 == k
            assert row not in schools
            schools[row] = {**entry, "days": [outlooks[index] for index in entry["days"]]}
        shared.append(part)
    assert all(part == shared[0] for part in shared)
    whole = {**shared[0], "districts": sorted(districts, key=lambda entry: entry["district"])}
    if schools:
        whole["schools"] = [schools[row] for row in range(len(schools))]
    return whole


def resolved(data: bytes) -> dict[str, Any]:
    """The whole file as JSON values, each school's outlooks by value."""
    whole: dict[str, Any] = json.loads(data)
    outlooks = whole.pop("outlooks", [])
    for entry in whole.get("schools", []):
        entry["days"] = [outlooks[index] for index in entry["days"]]
    return whole


def made_up(district_ids: tuple[str, ...], school_ids: tuple[str, ...]) -> bytes:
    """A file with a day of each kind for every district and private school named: one
    outlook the schools share and one of each school's own, some named by both its days."""
    day = date(2026, 1, 7)
    host = MemoryHost()
    assert cli.one_pass(make_pass(host, directory=world.directory())) == 0
    seen = json.loads(host.files[KEY])
    district = {**seen["districts"][1], "neighbors": []}
    outlook = next(item for item in seen["outlooks"] if item["state"] == "forecast")
    outlook.pop("announces_at", None)
    outlook.pop("buses_at", None)
    n = len(school_ids)
    minute = datetime(2026, 1, 7, tzinfo=UTC)
    own = [
        {
            **outlook,
            "previous": {
                "p_no_school": 0.5,
                "at": (minute + timedelta(minutes=i)).isoformat().replace("+00:00", "Z"),
            },
        }
        for i in range(n)
    ]
    body = {
        **{key: seen[key] for key in ("schema_version", "generated_at")},
        "directory": {
            "generated_on": "2026-10-14", "districts": len(district_ids), "schools": 100 + n
        },
        "days": [day.isoformat(), "2026-01-08"],
        "standing": "0123456789ab",
        "zones": ["America/Chicago", "America/Denver"],
        "districts": [{**district, "district": i} for i in range(len(district_ids))],
        "schools": [
            {"school": 100 + i, "zone": i % 2, "days": [i + 1, 0 if i % 3 else i + 1]}
            for i in range(n)
        ],
        "outlooks": [{"state": "no_threat"}, *own],
    }  # fmt: skip
    return PredictionsFile.model_validate_json(json.dumps(body)).to_json_bytes()


EDGES = ("0000000", "0000126", "0000127", "0000128", "0100127", "2900001", "5605830", "9999999")
PRIVATE = ("00000000", "0000003I", "0000003J", "0000003K", "A0000007", "K9Z8Y7X6", "ZZZZZZZZ")
"""``3I`` in base 36 is 126, ``3J`` 127."""


def test_a_unit_s_part_is_its_id_by_127() -> None:
    assert PARTS == 127
    assert [parts.part_of_district(leaid) for leaid in EDGES[:4]] == [0, 126, 0, 1]
    assert parts.part_of_district("2900001") == 2900001 % 127
    assert [parts.part_of_school(ppin) for ppin in PRIVATE[:4]] == [0, 126, 0, 1]
    # Each letter's worth, as a page counts it: 0-9 then A-Z (10 to 35).
    worth = 0
    for letter in "K9Z8Y7X6":
        worth = worth * 36 + "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ".index(letter)
    assert parts.part_of_school("K9Z8Y7X6") == worth % 127
    for bad in ("", "290001", "29000011", "+900001", "29_0001", "290000A", "２900001"):  # noqa: RUF001 - a full-width digit
        with pytest.raises(parts.PartsError, match="not a district id"):
            parts.part_of_district(bad)
    for bad in ("", "a0000007", "A000007", "A00_0007", " A000007", "000000000001"):
        with pytest.raises(parts.PartsError, match="not a private school id"):
            parts.part_of_school(bad)


def test_the_parts_add_up_to_the_file() -> None:
    schools = tuple(f"{i:012d}" for i in range(100)) + PRIVATE
    data = made_up(EDGES, PRIVATE)
    found = parts.cut(data, EDGES, schools)
    assert whole_of(found, EDGES, schools) == resolved(data)
    # Two schools of part 0 (ids 0 and 127), with only the outlooks they name, numbered again.
    first = json.loads(found["parts/0.json"])
    assert first["school_rows"][:2] == [0, 2]
    assert [entry["school"] for entry in first["schools"]][:2] == [100, 102]
    named = {index for entry in first["schools"] for index in entry["days"]}
    assert named == set(range(len(first["outlooks"])))
    assert first["zones"] == json.loads(data)["zones"]
    # A part no unit is in is still a whole one, with nothing in it.
    empty = next(
        body for body in map(json.loads, found.values()) if not body["districts"]
        and "schools" not in body
    )  # fmt: skip
    assert empty["school_rows"] == []
    assert "outlooks" not in empty


def test_an_entry_with_no_known_id_gives_no_parts() -> None:
    schools = tuple(f"{i:012d}" for i in range(100)) + PRIVATE
    data = made_up(EDGES, PRIVATE)
    for districts, ids in (
        (EDGES, None),  # the pass was not given the school ids
        (EDGES, schools[:-1]),
        (EDGES[:-1], schools),
        (EDGES, tuple(f"{i:012d}" for i in range(107))),  # public schools' ids
    ):
        with pytest.raises(parts.PartsError):
            parts.cut(data, districts, ids)
    for other in (b"", b"[]", b"{}", b'{"districts":5}'):
        with pytest.raises(ValueError):  # noqa: PT011 - bytes that are not the file's
            parts.cut(other, EDGES, schools)


def test_a_part_says_which_it_is_and_one_row_for_each_school() -> None:
    schools = tuple(f"{i:012d}" for i in range(100)) + PRIVATE
    body = json.loads(parts.cut(made_up(EDGES, PRIVATE), EDGES, schools)["parts/0.json"])
    PredictionsPart.model_validate_json(json.dumps(body))
    for change, why in (
        ({"part": 127}, "less than 127"),
        ({"part": -1}, "greater than or equal to 0"),
        ({"parts": 128}, "127"),
        ({"school_rows": body["school_rows"][1:]}, "one row for each school"),
        ({"school_rows": body["school_rows"][::-1]}, "sorted and unique"),
        ({"outlooks": [*body["outlooks"], {"state": "no_threat"}]}, "outlooks must not repeat"),
    ):
        with pytest.raises(ValidationError, match=why):
            PredictionsPart.model_validate_json(json.dumps({**body, **change}))
    with pytest.raises(ValidationError):  # the page's sign to read the whole file is no part
        PredictionsPart.model_validate_json(parts.GONE)
    # The whole file itself still names every zone it holds.
    plain = {key: body[key] for key in body.keys() - {"part", "parts", "school_rows"}}
    plain["zones"] = [*plain["zones"], "America/New_York"]
    with pytest.raises(ValidationError, match="every zone is named by a school"):
        PredictionsFile.model_validate_json(json.dumps(plain))


def test_a_pass_puts_the_parts_up_in_the_file_s_own_write() -> None:
    host = MemoryHost()
    run = make_pass(host, directory=world.directory())
    assert cli.one_pass(run) == 0
    assert host.writes == 1
    assert set(host.files) == {KEY, f"{FOLDER}stamp.json", *PART_KEYS}
    ids = world.school_ids()
    data = host.files[KEY]
    assert json.loads(data)["schools"]  # the world's private schools have chances
    assert whole_of(held_parts(host.files), world.DISTRICTS, ids) == resolved(data)
    # The heartbeat: every part again, of the new file, in one write.
    run.now = lambda: NOW + timedelta(minutes=31)
    run.alerts = lambda: (feed(updated="2026-01-07T02:30:00+00:00"), True)
    assert cli.one_pass(run) == 0
    assert host.writes == 2
    again = held_parts(host.files)
    assert {json.loads(body)["generated_at"] for body in again.values()} == {"2026-01-07T02:31:00Z"}
    assert whole_of(again, world.DISTRICTS, ids) == resolved(host.files[KEY])


def test_the_shadow_folder_gets_no_parts() -> None:
    host = MemoryHost()
    assert cli.one_pass(make_pass(host, mode=Mode.SHADOW, directory=world.directory())) == 0
    assert set(host.files) == {
        "v1-shadow/predictions/latest.json",
        "v1-shadow/predictions/stamp.json",
    }


def test_blank_blanks_every_part_in_the_same_write() -> None:
    host = MemoryHost()
    assert cli.one_pass(make_pass(host, directory=world.directory())) == 0
    at = NOW + timedelta(minutes=1)
    assert cli.blank(host, world.STAMP, world.CONFIG, at) == 0
    assert host.writes == 3  # the pass, the holds, the empty files with their parts
    found = held_parts(host.files)
    assert whole_of(found, (), ()) == json.loads(host.files[KEY])
    assert all(PredictionsPart.from_json_bytes(body).districts == () for body in found.values())
    assert not any(key.startswith("v1-shadow/predictions/parts/") for key in host.files)
    data = blank_file(world.STAMP, (date(2026, 1, 7),), NOW)
    assert len(parts.cut(data, (), None)) == 127


def test_a_pass_not_given_the_school_ids_marks_every_part_gone(capsys: Any) -> None:
    whole = world.directory()
    bare = DeployedDirectory(whole.stamp, whole.district_ids, whole.points)
    host = MemoryHost()
    run = make_pass(host, directory=bare)
    run.zone_fallback = lambda _lon, _lat: "America/Chicago"
    assert cli.one_pass(run) == 0
    assert json.loads(host.files[KEY])["schools"]  # private schools whose ids are not known
    assert {key: host.files[key] for key in PART_KEYS} == dict.fromkeys(PART_KEYS, parts.GONE)
    assert capsys.readouterr().err.count("no parts this pass (PartsError)") == 1


@pytest.mark.parametrize(
    "error", [ZeroDivisionError, parts.PartsError, MemoryError, RecursionError]
)
def test_parts_that_cannot_be_made_never_touch_the_pass(
    error: type[Exception], monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    plain = MemoryHost()
    assert cli.one_pass(make_pass(plain, directory=world.directory())) == 0

    def broken(*_args: object) -> dict[str, bytes]:
        raise error

    host = MemoryHost()
    host.files.update(
        {key: plain.files[key] for key in PART_KEYS}
    )  # an older file's parts are there
    monkeypatch.setattr(cli, "cut", broken)
    assert cli.one_pass(make_pass(host, directory=world.directory())) == 0
    assert host.writes == 1
    assert host.files[KEY] == plain.files[KEY]
    assert host.files[f"{FOLDER}stamp.json"] == stamp_file(host.files[KEY])
    assert {key: host.files[key] for key in PART_KEYS} == dict.fromkeys(PART_KEYS, parts.GONE)
    assert json.loads(parts.GONE) == {"schema_version": 1, "gone": True}
    assert capsys.readouterr().err.count(f"no parts this pass ({error.__name__})") == 1


class PickyHost(MemoryHost):
    """A host that fails each write with parts in it as ``fault`` makes it fail."""

    def __init__(self, fault: Callable[[], Exception]) -> None:
        super().__init__()
        self.fault = fault
        self.asked: list[dict[str, bytes]] = []

    def write(self, files: Mapping[str, bytes]) -> None:
        self.asked.append(dict(files))
        if files.get(PART_KEYS[0], parts.GONE) != parts.GONE:
            raise self.fault()
        super().write(files)


def refused(status: int, until: datetime | None = None) -> Callable[[], Exception]:
    return lambda: HostRefusedError("write tree", HostRefusal(status, "server", until=until))


def lost(cause: Exception) -> Callable[[], Exception]:
    def fault() -> Exception:
        error = PublishError(f"POST git/trees: {type(cause).__name__}")
        error.__cause__ = cause
        return error

    return fault


@pytest.mark.parametrize(
    "fault",
    [
        *(refused(status) for status in (400, 403, 404, 408, 409, 413, 415, 422, 431)),
        refused(502),
        lost(httpx.WriteTimeout("slow")),
        lost(httpx.ReadTimeout("slow")),
        lost(httpx.RemoteProtocolError("closed")),
    ],
)
def test_a_host_that_does_not_take_the_parts_gets_the_file_without_them(
    fault: Callable[[], Exception], capsys: Any
) -> None:
    host = PickyHost(fault)
    assert cli.one_pass(make_pass(host, directory=world.directory())) == 0
    first, second = host.asked
    assert first.keys() == second.keys()
    assert {key: second[key] for key in PART_KEYS} == dict.fromkeys(PART_KEYS, parts.GONE)
    assert all(first[key] == second[key] for key in first.keys() - set(PART_KEYS))
    assert PredictionsFile.from_json_bytes(host.files[KEY]).districts
    assert "the host did not take the parts" in capsys.readouterr().err


@pytest.mark.parametrize(
    "fault",
    [
        refused(401),
        refused(429, NOW + timedelta(minutes=5)),
        refused(503, NOW + timedelta(minutes=5)),
        lost(httpx.ConnectError("down")),
        lost(httpx.ConnectTimeout("down")),
        lost(OSError("disk")),
        lambda: PublishError("read branch: not JSON"),
    ],
)
def test_any_other_failure_is_the_dark_it_was(fault: Callable[[], Exception]) -> None:
    host = PickyHost(fault)
    assert cli.one_pass(make_pass(host, directory=world.directory())) == cli.EXIT_DARK
    assert len(host.asked) == 1
    assert host.files == {}
