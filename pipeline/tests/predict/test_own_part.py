"""Each district's own history: the file, the part that counts, its strength and its balance
(:mod:`snowlight.predict.own_part`). Every district here is made up (``99xxxxx``)."""

import gzip
import hashlib
import re
from collections.abc import Sequence
from datetime import date
from pathlib import Path

import numpy as np
import pytest

from snowlight.predict import own_part, state_levels
from snowlight.predict.config import OwnPartSettings, OwnStrength, PredictConfig, StateLevel
from snowlight.predict.own_part import OwnPartError, Parts

HEADER = ",".join(own_part.COLUMNS)
LEVELS = (0.25, 0.57)
KINDS: tuple[own_part.Kind, own_part.Kind] = ("advisory", "warning")


def line(  # noqa: PLR0913 - a line's values
    leaid: str,
    mean: float,
    *,
    state: str = "oh",
    storms: int = 8,
    start: float = 0.0,
    flags: int = 3,
    variance: float = 0.3,
    rest: str = "0,,,,,,,",
) -> str:
    return f"{leaid},{state},{mean:.2f},{variance:.2f},{storms},{start:.2f},{flags},{rest}"


def packed(lines: Sequence[str], header: str = HEADER) -> tuple[bytes, str]:
    raw = ("\n".join([header, *lines]) + "\n").encode()
    return gzip.compress(raw, mtime=0), hashlib.sha256(raw).hexdigest()


def settings(
    up: float = 1.0,
    down: float = 1.0,
    warnings: float = 1.0,
    *,
    serve: float = 1.0,
    sha256: str = "0" * 64,
) -> OwnPartSettings:
    return OwnPartSettings(
        serve=serve,
        up=OwnStrength(default=up),
        down=OwnStrength(default=down),
        warnings=OwnStrength(default=warnings),
        sha256=sha256,
        a_changed=date(2027, 1, 3),
    )


def parts(
    t: Sequence[float],
    state: Sequence[str] | str = "oh",
    charter: Sequence[bool] | None = None,
    falls: Sequence[bool] | None = None,
) -> Parts:
    size = len(t)
    return Parts(
        np.array(t, dtype=np.float64),
        (state,) * size if isinstance(state, str) else tuple(state),
        np.array(charter if charter is not None else [False] * size),
        np.array(falls if falls is not None else [True] * size),
    )


def levels(size: int) -> own_part.Floats:
    return np.tile(np.array(LEVELS), (size, 1))


# --- the file ---------------------------------------------------------------------------------


GOOD = [
    line("9900001", 1.25, flags=3, rest="4,20,9,2,6,8,5,0"),
    line("9900002", -0.80, flags=2, start=-0.21, rest="0,,,,,,,"),
    line("9900003", 0.10, state="mo", flags=6, storms=1),
]


def test_the_file_is_read_as_written() -> None:
    data, sha = packed(GOOD)
    found = own_part.read(data, sha)
    first, second, third = found.rows
    assert (first.leaid, first.state, first.mean, first.storms) == ("9900001", "oh", 1.25, 8)
    assert (first.guard, first.filed, first.charter) == (True, True, False)
    assert first.habit == ("9900001", 4, 20, 9, 2, 6, 8, 5, 0)
    assert (second.guard, second.filed, second.line, second.habit) == (False, True, -0.21, None)
    assert (third.charter, third.guard, third.state) == (True, False, "mo")
    assert found.sha256 == sha


@pytest.mark.parametrize(
    "bad",
    [
        line("5400001", 0.1, state="wv"),
        line("3500001", 0.1, state="nm"),
        line("5400001", 0.1),
        line("3500001", 0.1),
        line("9900004", 0.1, state="wv"),
        line("9900004", 0.1, state="nm"),
        line("3900001", 0.1, state="il"),
        line("99000", 0.1),
        line("9900004", 4.01),
        line("9900004", 0.1, variance=0.0),
        line("9900004", 0.1, start=0.51),
        line("9900004", 0.1, storms=0),
        line("9900004", 0.1, flags=8),
        line("9900004", 0.1, flags=1),
        line("9900004", 0.1, rest="6,20,9,2,6,8,5,0"),
        line("9900004", 0.1, rest="0,20,,,,,,"),
        line("9900004", 0.1, rest="4,20,9,2,6,8,5,1"),
        line("9900004", 0.1, rest="0,,,,,,"),
        line("9900004", -0.9, flags=2, rest="1,20,2,0,8,8,5,0"),
        line("9900004", -0.9, flags=2, rest="2,20,2,0,8,8,5,0"),
        line("9900004", -0.9, flags=7, rest="2,20,2,0,8,8,5,1"),
        "9900004,oh,0.1,0.30,8,0.00,3,0,,,,,,,",
        "9900004,oh,nan,0.30,8,0.00,3,0,,,,,,,",
        "9900004,oh,0.10,0.30,-8,0.00,3,0,,,,,,,",
        "",
    ],
)  # fmt: skip
def test_one_bad_line_and_nothing_of_the_file_is_used(bad: str) -> None:
    rows = sorted([*GOOD, bad])
    data, sha = packed(rows)
    with pytest.raises(OwnPartError):
        own_part.read(data, sha)


def test_the_lines_are_sorted_and_each_once() -> None:
    for rows in ([GOOD[1], GOOD[0]], [GOOD[0], GOOD[0]], []):
        data, sha = packed(rows)
        with pytest.raises(OwnPartError):
            own_part.read(data, sha)


def test_only_the_pinned_bytes_are_read() -> None:
    data, sha = packed(GOOD)
    other, _ = packed(GOOD[:2])
    with pytest.raises(OwnPartError, match="SHA-256"):
        own_part.read(other, sha)
    for broken in (data[:-9], data[: len(data) // 2], data + b"x", b"", b"not gzip", data[4:]):
        with pytest.raises(OwnPartError):
            own_part.read(broken, sha)
    header, pin = packed(GOOD, header=HEADER.replace("n_s", "n"))
    with pytest.raises(OwnPartError, match="header"):
        own_part.read(header, pin)
    raw = b"\xff" + HEADER.encode()
    with pytest.raises(OwnPartError, match="UTF-8"):
        own_part.read(gzip.compress(raw), hashlib.sha256(raw).hexdigest())


def test_a_file_that_unpacks_to_too_much_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    data, sha = packed(GOOD)
    monkeypatch.setattr(own_part, "MAX_BYTES", 40)
    with pytest.raises(OwnPartError, match="more than it may"):
        own_part.read(data, sha)


def test_a_file_that_is_missing_or_wrong_gives_no_part_and_one_loud_line(tmp_path: Path) -> None:
    data, sha = packed(GOOD)
    said: list[str] = []
    assert own_part.load(settings(sha256=sha), said.append, tmp_path) is None
    path = own_part.path_of(1, tmp_path)
    assert path.name == "own-ed1.csv.gz"
    for broken in (data[:30], b"", packed(GOOD[:1])[0]):
        path.write_bytes(broken)
        assert own_part.load(settings(sha256=sha), said.append, tmp_path) is None
    sealed, pin = packed([*GOOD[:1], line("5400001", 0.1, state="wv")][::-1])
    path.write_bytes(sealed)
    assert own_part.load(settings(sha256=pin), said.append, tmp_path) is None
    assert len(said) == 5
    assert all(text.startswith("OWN PART OFF: own-ed1.csv.gz can't be used") for text in said)
    path.write_bytes(data)
    found = own_part.load(settings(sha256=sha), said.append, tmp_path)
    assert found is not None
    assert len(found.rows) == 3
    assert len(said) == 5
    assert own_part.load(OwnPartSettings(), said.append, tmp_path) is None
    assert len(said) == 5


def unread(settings: OwnPartSettings, root: Path) -> list[str]:
    """What is wrong with the files ``settings`` pins, switched on or not; nothing where each is
    there and reads (or none is pinned)."""
    wrong: list[str] = []
    for path, sha256, read in (
        (own_part.path_of(settings.edition, root), settings.sha256, own_part.read),
        (state_levels.path_of(settings.edition, root), settings.levels_sha256, state_levels.read),
    ):
        if sha256 is None:
            continue
        try:
            read(path.read_bytes(), sha256)
        except (OSError, ValueError) as error:
            wrong.append(f"{path.name}: {error}")
    state_levels.load(settings, wrong.append, root)
    return wrong


def test_every_file_the_committed_config_pins_is_in_the_repository_and_reads() -> None:
    """A wrong pin breaks nothing loudly: a pass warns and serves every chance without the part.
    So it is found here, before it lands."""
    assert unread(PredictConfig.load().own_part, own_part.FOLDER) == []


def test_a_stranger_finds_no_day_no_name_and_no_sealed_state_in_the_committed_files() -> None:
    """They stand in a public repository: one line for each district of a state whose own public
    records were read, its own numbers and nothing else."""
    pins = PredictConfig.load().own_part
    data = own_part.path_of(pins.edition).read_bytes()
    assert data[3] == 0, "the packed file carries its first name or a comment"
    text = gzip.decompress(data).decode("ascii")
    header, *lines = text.splitlines()
    assert header == HEADER
    # An id, a state and numbers: no letters elsewhere, so no name, and no cell of a date's form.
    form = re.compile(r"[0-9]{7},[a-z]{2}(,-?[0-9]{1,2}(\.[0-9]{1,2})?|,){13}")
    assert [one for one in lines if form.fullmatch(one) is None] == []
    fips = {"il": "17", "mo": "29", "nd": "38", "oh": "39", "ri": "44", "sc": "45"}
    assert {(one[8:10], one[:2]) for one in lines} == set(fips.items())
    levels = state_levels.path_of(pins.edition).read_text(encoding="ascii")
    # The states' own levels are counts by state, never by district or day.
    assert {one.split(",")[0] for one in levels.splitlines()[1:]} == set(fips) - {"mo"}
    assert re.search(r"[0-9]{7}|20[0-9]{2}-", levels) is None


def test_the_strengths_are_those_the_proof_gave() -> None:
    """docs/predict.md, "How it is proven": half for both directions, a quarter for warning days,
    and lowering at half of that wherever the posted closings did not agree. Another number is a
    new decision, never a tuning."""
    pins = PredictConfig.load().own_part
    assert (pins.up, pins.warnings) == (OwnStrength(default=0.5), OwnStrength(default=0.25))
    halved = dict.fromkeys(("il", "nd", "oh", "ri", "sc"), 0.25)
    assert pins.down == OwnStrength(default=0.5, states=halved)
    on = pins.model_copy(update={"serve": 1.0})
    served = {
        state: (*own_part.strengths(on, state, "advisory"),
                *own_part.strengths(on, state, "warning"))
        for state in ("mo", "oh", "ri", "sc", "il", "nd")
    }  # fmt: skip
    # raised and lowered on an advisory day, raised and lowered on a warning day, today's levels
    assert served["mo"] == (0.5, 0.5, 0.25, 0.25)
    assert served["oh"] == served["ri"] == served["sc"] == (0.5, 0.25, 0.25, 0.25)
    assert served["il"] == pytest.approx((0.3, 0.15, 0.25, 0.15))
    assert served["nd"] == pytest.approx((0.165, 0.0825, 0.165, 0.0825))


def test_a_pin_that_no_file_answers_is_found(tmp_path: Path) -> None:
    data, sha = packed(GOOD)
    assert unread(settings(sha256=sha), tmp_path) != []
    own_part.path_of(1, tmp_path).write_bytes(data)
    assert unread(settings(sha256=sha), tmp_path) == []
    # the pin is of the text, not of the packed file
    assert unread(settings(sha256=hashlib.sha256(data).hexdigest()), tmp_path) != []
    with_levels = settings(sha256=sha).model_copy(update={"levels_sha256": "0" * 64})
    assert unread(with_levels, tmp_path) != []
    state_levels.path_of(1, tmp_path).write_bytes(b"not a file of levels\n")
    assert unread(with_levels, tmp_path) != []


# --- the part that counts -----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("storms", "low", "high"),
    [
        (1, -0.3, 0.4),
        (2, -0.5, 2 / 3),
        (4, -0.75, 1.0),
        (8, -1.0, 4 / 3),
        (16, -1.0, 1.6),
        (9999, -1.0, 2.0),
    ],
)
def test_the_bounds_grow_with_the_storms(storms: int, low: float, high: float) -> None:
    most = own_part.held(4.0, 0.0, storms, guard=True, filed=True)
    least = own_part.held(-4.0, 0.0, storms, guard=True, filed=True)
    assert most == pytest.approx(high, abs=1e-3)
    assert least == pytest.approx(low, abs=1e-3)
    assert own_part.held(0.1, 0.0, storms, guard=False, filed=False) == pytest.approx(0.1)
    assert own_part.held(-0.1, 0.0, storms, guard=True, filed=True) == pytest.approx(-0.1)


def test_lowering_needs_a_closing_of_its_own_and_the_guard() -> None:
    # With the guard, down to the bound.
    assert own_part.held(-0.9, 0.2, 16, guard=True, filed=True) == pytest.approx(-0.9)
    # Without it, only as far as districts built up like it.
    assert own_part.held(-0.9, -0.3, 16, guard=False, filed=True) == pytest.approx(-0.3)
    assert own_part.held(-0.2, -0.3, 16, guard=False, filed=True) == pytest.approx(-0.2)
    assert own_part.held(-0.9, 0.3, 16, guard=False, filed=True) == 0.0
    assert own_part.held(-0.9, -0.5, 1, guard=False, filed=True) == pytest.approx(-0.3)
    # Never filed one: no part, so the chance stays to the bit.
    assert own_part.held(-0.9, -0.5, 16, guard=False, filed=False) is None
    # A charter is lowered only with the guard, not even to its line.
    assert own_part.held(-0.9, 0.0, 16, guard=False, filed=True, charter=True) is None
    assert own_part.held(-0.9, 0.0, 16, guard=True, filed=True, charter=True) == -0.9
    # Nothing on file: no part.
    assert own_part.held(0.9, 0.0, 0, guard=True, filed=True) is None


def test_a_district_that_is_gone_sealed_or_excluded_has_no_part() -> None:
    data, sha = packed(GOOD)
    known = own_part.standings(own_part.read(data, sha))
    found = own_part.parts_of(("9900001", "9900009", "9900003"), known, frozenset({"9900003"}))
    assert np.isfinite(found.t).tolist() == [True, False, False]
    assert found.state == ("oh", "", "")
    stands = known["9900001"]
    assert own_part.parts_of(("5400001",), {"5400001": stands}).known == 0
    assert own_part.parts_of(("3500001",), {"3500001": stands}).known == 0


# --- the strengths ------------------------------------------------------------------------------


def test_each_direction_and_kind_of_day_has_its_own_strength() -> None:
    found = settings(up=0.8, down=0.4, warnings=0.5, serve=0.5)
    assert own_part.strengths(found, "oh", "advisory") == pytest.approx((0.4, 0.2))
    # A warning day never takes more than the same direction's advisory strength.
    assert own_part.strengths(found, "oh", "warning") == pytest.approx((0.25, 0.2))
    by_state = found.model_copy(update={"up": OwnStrength(default=0.8, states={"oh": 0.1})})
    assert own_part.strengths(by_state, "oh", "advisory") == pytest.approx((0.05, 0.2))
    assert own_part.strengths(by_state, "ri", "advisory") == pytest.approx((0.4, 0.2))


def test_a_state_whose_level_is_far_too_high_takes_less_until_its_level_is_on() -> None:
    off = settings()
    assert own_part.strengths(off, "il", "advisory") == pytest.approx((0.6, 0.6))
    assert own_part.strengths(off, "nd", "advisory") == pytest.approx((0.33, 0.33))
    assert own_part.strengths(off, "nd", "warning") == pytest.approx((0.33, 0.33))
    assert own_part.strengths(off, "oh", "advisory") == (1.0, 1.0)
    for state in ("il", "nd"):
        assert own_part.strengths(off, state, "advisory", own_level=True) == (1.0, 1.0)


def test_the_smaller_strength_counts_on_the_very_days_whose_level_is_off() -> None:
    """Two districts of North Dakota and one of Ohio; the first starts its advisory days, and only
    them, from the state's own level."""
    mine = np.array([[True, False], [False, False], [False, False]])
    three = parts([1.0, 1.0, 1.0], state=("nd", "nd", "oh"))
    pushed = own_part.pushes(three, settings(), KINDS, mine)
    assert pushed[0].tolist() == pytest.approx([0.30, 0.33 * 0.15])
    assert pushed[1].tolist() == pytest.approx([0.33 * 0.30, 0.33 * 0.15])
    assert pushed[2].tolist() == pytest.approx([0.30, 0.15])


def test_a_charter_takes_half() -> None:
    pushed = own_part.pushes(parts([1.0, 1.0], charter=[False, True]), settings(), KINDS)
    assert pushed[0].tolist() == pytest.approx([0.30, 0.15])
    assert pushed[1].tolist() == pytest.approx([0.15, 0.075])


# --- the chance ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("up", "down", "advisory", "warning"),
    [
        (
            1.0,
            1.0,
            [35.108, 28.612, 22.894, 20.354, 18.030],
            [63.154, 59.600, 55.942, 54.086, 52.219],
        ),
        (
            1.0,
            0.1,
            [33.525, 27.199, 21.678, 21.424, 21.173],
            [62.188, 58.602, 54.922, 54.737, 54.551],
        ),
    ],
)
def test_the_numbers_of_a_small_state_are_the_scorers(
    up: float, down: float, advisory: list[float], warning: list[float]
) -> None:
    """Five made-up districts at 25% and 57%: the numbers the scorer the proof was run with gives
    for them, to a tenth of a point (worked out apart, once)."""
    given = settings(up, down)
    found = own_part.moved(levels(5), parts([2.0, 1.0, 0.0, -0.5, -1.0]), given, KINDS)
    assert (100 * found.p[:, 0]).tolist() == pytest.approx(advisory, abs=0.1)
    assert (100 * found.p[:, 1]).tolist() == pytest.approx(warning, abs=0.1)


@pytest.mark.parametrize(
    ("up", "down"), [(1.0, 1.0), (1.0, 0.1), (0.1, 1.0), (0.0, 1.0), (0.5, 0.25)]
)
def test_the_state_average_stays_with_any_strengths(up: float, down: float) -> None:
    rng = np.random.default_rng(3)
    t = np.clip(rng.normal(0.2, 0.8, 300), -1, 2)
    state = ["oh"] * 200 + ["ri"] * 100
    level = levels(300)
    level[:100] = (0.31, 0.74)
    found = own_part.moved(level, parts(t.tolist(), state), settings(up, down), KINDS)
    for first, last in ((0, 200), (200, 300)):
        assert found.p[first:last].mean(axis=0) == pytest.approx(
            level[first:last].mean(axis=0), abs=1e-9
        )
    assert found.touched.all()


def test_the_balance_is_worked_out_after_the_strengths() -> None:
    """Raises in full with a tenth of the lowerings: the balance takes back what is not matched,
    and it is not the one of the full strengths."""
    t = [2.0, 1.0, 0.5, -0.5, -1.0]
    whole = own_part.moved(levels(5), parts(t), settings(1.0, 1.0), KINDS)
    tilted = own_part.moved(levels(5), parts(t), settings(1.0, 0.1), KINDS)
    assert tilted.shift["oh"][0] < whole.shift["oh"][0] - 0.05
    assert tilted.p[:, 0].mean() == pytest.approx(0.25, abs=1e-9)


@pytest.mark.parametrize("state", ["", "oh"])
def test_a_district_without_a_part_keeps_its_chance_to_the_bit(state: str) -> None:
    level = levels(4)
    level[3] = np.nan
    # Its state's name beside it or not: with no part it takes no balance either.
    given = parts([1.0, np.nan, -1.0, 1.0], ["oh", state, "oh", "oh"])
    found = own_part.moved(level, given, settings(up=1.0, down=0.5), KINDS)
    assert found.shift["oh"][0] != 0
    assert found.p[1].tolist() == list(LEVELS)
    assert not found.touched[1].any()
    assert np.isnan(found.p[3]).all()
    assert found.touched[[0, 2]].all()


def test_a_state_without_a_strength_moves_nobody() -> None:
    given = settings().model_copy(
        update={name: OwnStrength(default=1.0, states={"ri": 0.0}) for name in ("up", "down")}
    )
    found = own_part.moved(
        levels(4), parts([1.0, -1.0, 1.0, -0.5], ["ri", "ri", "oh", "oh"]), given, KINDS
    )
    assert found.p[:2].tolist() == levels(2).tolist()
    assert found.touched[2:].all()
    assert list(found.shift) == ["oh"]


def test_the_balance_alone_never_lowers_a_district_that_never_filed_a_closing() -> None:
    """Its number is a little over 0 and the balance a little under: it has no part, and the
    others' average is worked out without it."""
    found = own_part.moved(
        levels(4), parts([2.0, 1.5, 0.05, -0.2], falls=[True, True, False, True]), settings(), KINDS
    )
    assert found.shift["oh"][0] < -0.05
    assert found.p[2].tolist() == list(LEVELS)
    assert found.p[[0, 1, 3]].mean(axis=0) == pytest.approx(np.array(LEVELS), abs=1e-9)
    free = own_part.moved(levels(4), parts([2.0, 1.5, 0.05, -0.2]), settings(), KINDS)
    assert free.p[2, 0] < 0.25


def test_a_charter_takes_the_balance_and_does_not_set_it() -> None:
    alone = own_part.moved(levels(3), parts([1.0, 0.5, -1.0]), settings(), KINDS)
    joined = own_part.moved(
        levels(4), parts([1.0, 0.5, -1.0, 2.0], charter=[False, False, False, True]), settings(),
        KINDS,
    )  # fmt: skip
    assert joined.p[:3].tolist() == alone.p.tolist()
    a = joined.shift["oh"][0]
    odds = np.log(joined.p[3, 0] / (1 - joined.p[3, 0])) - np.log(0.25 / 0.75)
    assert odds == pytest.approx(0.30 * 2.0 / 2 + a)


def grid(p: own_part.Floats) -> own_part.Floats:
    return np.clip(np.round(p, 2), 0.01, 0.99)


def test_a_raise_stops_at_the_limit_and_the_average_still_holds() -> None:
    """A district with many alert days a winter may not come to more than 6.0 days without
    school; one that is there already is not raised at all."""
    days = np.array([[24.5, 0.0], [23.0, 0.0], [5.0, 1.0], [5.0, 1.0], [5.0, 1.0]])
    level = levels(5)

    def closings(p: own_part.Floats) -> own_part.Floats:
        return np.asarray((days * p).sum(axis=1), dtype=np.float64)

    most = np.maximum(6.0, closings(grid(level))) + 1e-9
    limit = own_part.Limit(over=lambda p: closings(p) > most, published=grid)
    free = own_part.moved(level, parts([2.0, 2.0, -1.0, 1.0, -0.5]), settings(), KINDS)
    assert closings(grid(free.p))[0] > 6.5
    found = own_part.moved(level, parts([2.0, 2.0, -1.0, 1.0, -0.5]), settings(), KINDS, limit)
    assert (closings(grid(found.p)) <= most).all()
    assert grid(found.p)[0, 0] == 0.25
    assert grid(found.p)[1, 0] == 0.26
    assert found.held == 2
    assert found.p.mean(axis=0) == pytest.approx(level.mean(axis=0), abs=1e-6)
    # The others are where the balance puts them, not cut.
    assert found.p[3, 0] > 0.29


def test_the_log_says_what_moved() -> None:
    given = parts([2.0, 1.0, 0.0, -0.5, -1.0])
    found = own_part.moved(levels(5), given, settings(), KINDS)
    text = own_part.describe(found, grid(levels(5)), grid(found.p), given)
    assert "5 districts have one, 5 move (+10 to -7 points)" in text
    assert "0 held short of a limit" in text
    assert "balance oh -0.12/-0.04" in text


# --- the settings -------------------------------------------------------------------------------


def test_the_settings_refuse_what_cannot_be_served() -> None:
    day = date(2027, 1, 20)
    oh: StateLevel = {"oh": {"advisory": ("first",)}}
    with pytest.raises(ValueError, match="sha256"):
        OwnPartSettings(serve=0.5)
    with pytest.raises(ValueError, match="a_changed"):
        OwnPartSettings(serve=0.5, sha256="0" * 64)
    with pytest.raises(ValueError, match="a_changed"):
        OwnPartSettings(state_level=oh, levels_sha256="0" * 64)
    with pytest.raises(ValueError, match="levels_sha256"):
        OwnPartSettings(state_level=oh, a_changed=day)
    with pytest.raises(ValueError, match="never read"):
        OwnPartSettings(state_level={"wv": oh["oh"]}, levels_sha256="0" * 64, a_changed=day)
    with pytest.raises(ValueError, match="never read"):
        OwnStrength(states={"nm": 0.5})
    with pytest.raises(ValueError, match="Missouri has its own"):
        OwnPartSettings(state_level={"mo": oh["oh"]}, levels_sha256="0" * 64, a_changed=day)
    with pytest.raises(ValueError, match="no level of its own"):
        OwnPartSettings(state_level={"ga": oh["oh"]}, levels_sha256="0" * 64, a_changed=day)
    for none in ({}, {"advisory": ()}, {"advisory": ("first", "first")}):
        with pytest.raises(ValueError, match="names no kind of day"):
            OwnPartSettings.model_validate(
                {"state_level": {"oh": none}, "levels_sha256": "0" * 64, "a_changed": day}
            )
    with pytest.raises(ValueError, match="cold"):
        OwnPartSettings.model_validate({"state_level": {"oh": {"cold": ["first"]}}})
    with pytest.raises(ValueError, match="less than or equal to 1"):
        OwnStrength(default=1.2)
