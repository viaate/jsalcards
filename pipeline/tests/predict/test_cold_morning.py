"""Where a very cold morning with no warning starts (snowlight.predict.cold_morning): the ruled
numbers, how they fade with the count, the feel and the distance to a state line, the run of such
mornings, and the switch.

SYNTHETIC: every place and count here is made up."""

import re
from collections.abc import Mapping
from itertools import pairwise
from typing import Any

import numpy as np
import pytest
from pydantic import ValidationError

from snowlight.predict import cold_morning as cm
from snowlight.predict.config import PIPELINE_ROOT, ColdMorningSettings, PredictConfig

ONCE = (1.0, 1.0, 1.0)


def config(**changed: object) -> PredictConfig:
    """The committed settings with ``cold_morning`` on, and ``changed`` in it."""
    found = PredictConfig.load()
    assert found.cold_morning is not None
    block = found.cold_morning.model_dump() | {"serve": "on"} | changed
    return found.model_copy(update={"cold_morning": ColdMorningSettings(**block)})


def line(**changed: object) -> cm.Line:
    found = cm.line_of(config(**changed))
    assert found is not None
    return found


def served(  # noqa: PLR0913 - the morning and its place
    feels: int,
    counts: tuple[float, float, float],
    *,
    advisory: bool,
    rare: float = 0.562,
    held: tuple[float, ...] = (),
    state: str | None = None,
    use: cm.Line | None = None,
) -> int:
    found = use or line()
    start = cm.after_these(found.start(feels, counts, rare), held, found.lean, 0.01)
    return round(found.served(start, advisory=advisory, state=state) * 100)


@pytest.mark.parametrize(
    ("counts", "full", "half"),
    [
        ((0.2, 0.0, 0.0), 56, 10),
        ((1.0, 1.0, 1.0), 56, 10),
        ((1.5, 1.5, 1.5), 33, 7),
        ((2.0, 2.0, 2.0), 20, 5),
        ((3.0, 3.0, 3.0), 9, 3),
        ((4.0, 4.0, 4.0), 5, 2),
        ((6.0, 6.0, 6.0), 2, 1),
        ((8.0, 8.0, 8.0), 1, 1),
        ((30.0, 20.0, 9.0), 1, 1),
    ],
)
def test_the_rarer_the_cold_the_higher_it_starts_and_half_as_far_with_no_advisory(
    counts: tuple[float, float, float], full: int, half: int
) -> None:
    assert served(-15, counts, advisory=True) == full
    assert served(-15, counts, advisory=False) == half


@pytest.mark.parametrize(
    ("state", "full", "half"), [("il", 43, 8), ("oh", 61, 11), ("mo", 62, 11), ("nd", 1, 1)]
)
def test_the_states_with_a_record_have_their_own_number(state: str, full: int, half: int) -> None:
    settings = line().settings
    rare = settings.states[state]
    assert served(-15, ONCE, advisory=True, rare=rare) == full
    assert served(-15, ONCE, advisory=False, rare=rare) == half


def test_the_start_comes_in_between_5_above_and_10_below() -> None:
    found = [served(x, ONCE, advisory=True) for x in (20, 5, 4, 0, -5, -9, -10, -11, -40)]
    assert found == [1, 1, 1, 5, 20, 48, 56, 56, 56]
    assert line().cold(5)
    assert not line().cold(6)
    assert not line().cold(None)  # no forecast read: no start


def test_each_count_stands_at_the_usual_feel_of_its_step() -> None:
    found = line()
    counts = (9.0, 3.0, 1.0)
    assert [found.mornings(x, counts) for x in (0, -4, -9, -14, -19, -24, -30)] == [
        9.0, 9.0, 6.0, 3.0, 2.0, 1.0, 1.0,
    ]  # fmt: skip


def test_colder_never_starts_lower() -> None:
    found = line()
    for counts in ((9.0, 3.0, 1.0), (30.0, 20.0, 9.0), (0.4, 0.0, 0.0)):
        starts = [found.start(x, counts, 0.562) for x in range(5, -45, -1)]
        assert all(b >= a - 1e-12 for a, b in pairwise(starts))
        assert min(starts) == 0.01


def test_a_spell_of_such_mornings_with_school_held_goes_down_day_by_day() -> None:
    full = [served(-15, ONCE, advisory=True, held=(0.562,) * n) for n in range(5)]
    half = [served(-15, ONCE, advisory=False, held=(0.562,) * n) for n in range(5)]
    assert full == [56, 34, 24, 19, 16]
    assert half == [10, 7, 5, 5, 4]


def test_a_mild_morning_with_school_says_little_of_a_hard_one_and_order_says_nothing() -> None:
    mild, hard = (served(-15, ONCE, advisory=True, held=(v,)) for v in (0.05, 0.562))
    assert 50 < mild < 56
    assert hard == 34
    lean = line().lean
    assert cm.after_these(0.5, (0.1, 0.4), lean, 0.01) == cm.after_these(
        0.5, (0.4, 0.1), lean, 0.01
    )
    assert cm.after_these(0.5, (), lean, 0.01) == 0.5
    assert cm.after_these(0.011, (0.9,) * 9, lean, 0.01) == 0.01


def test_the_words_count_each_place_where_it_was_counted() -> None:
    found = line()
    counts = (12.4, 3.4, 0.6)
    assert [found.often(x, counts) for x in (3, 1, 0, -5, -10, -15, -20, -24)] == [
        None, None, 12, 8, 3, 2, 1, 1,
    ]  # fmt: skip
    assert found.often(-25, counts) is None  # nobody counted mornings that cold
    assert found.often(-12, (1.0, 0.2, 0.0)) == 0
    assert found.often(-30, (1.0, 0.2, 0.0)) == 0  # rarer still
    assert found.often(-10, (1.0, 0.5, 0.0)) == 1


def test_a_state_put_down_by_hand_keeps_that_share_of_both_numbers() -> None:
    found = line(by_hand={"il": 0.5})
    assert served(-15, ONCE, advisory=True, state="il", use=found) == 10
    assert served(-15, ONCE, advisory=False, state="il", use=found) == 3
    assert served(-15, ONCE, advisory=True, state="oh", use=found) == 56


def test_the_docs_say_how_to_put_a_state_or_every_state_down_to_1_percent() -> None:
    docs = (PIPELINE_ROOT.parent / "docs" / "predict.md").read_text(encoding="utf-8")
    state = re.search(r"`by_hand: \{il: ([\d.]+)\}` puts\s+Illinois down to 1%", docs)
    every = re.search(r"`strength: ([\d.]+)` puts\s+every state's mornings without one", docs)
    assert state is not None
    assert every is not None
    most = max(line().settings.states.values())
    found = line(by_hand={"il": float(state[1])})
    for advisory in (True, False):
        assert served(-15, ONCE, advisory=advisory, rare=most, state="il", use=found) == 1
    assert served(-15, ONCE, advisory=True, state="oh", use=found) == 56
    found = line(strength=float(every[1]))
    assert served(-15, ONCE, advisory=False, rare=most, use=found) == 1
    assert served(-15, ONCE, advisory=True, use=found) == 56
    with pytest.raises(ValidationError):  # the settings refuse 0, as the docs say
        config(by_hand={"il": 0.0})
    with pytest.raises(ValidationError):
        config(strength=0.0)


def test_a_state_s_own_number_runs_into_the_next_one_s_over_50_km() -> None:
    # Ohio's side and Pennsylvania's, 1, 50 and 150 km apart, and two states with no number.
    ids = ["3900001", "4200001", "3900002", "4200002", "3900003", "4200003", "3600001"]
    states = ["OH", "PA", "OH", "PA", "OH", "PA", "NY"]
    degree = 111.19
    lat = np.array([40.0, 40.0 + 1 / degree, 44.0, 44.0 + 50 / degree - 1e-6, 48.0, 49.5, 49.6])
    lon = np.full(7, -81.0)
    found = cm.rare_starts(line(), ids, states, lat, lon, np.ones(7, dtype=np.bool_))
    half = cm.between(0.562, 0.6072, 0.5)
    assert found[0] == pytest.approx(half, abs=0.001)
    assert found[1] == pytest.approx(half, abs=0.001)
    assert found[2:].tolist() == pytest.approx([0.6072, 0.562, 0.6072, 0.562, 0.562], abs=1e-5)


@pytest.mark.parametrize(
    ("mornings", "warnings", "on"),
    [("on", "on", True), ("on", "off", False), ("off", "on", False), ("off", "off", False)],
)
def test_the_rule_is_on_only_with_the_cold_warnings_rule(
    mornings: str, warnings: str, on: bool
) -> None:
    found = config(serve=mornings)
    assert found.cold_start is not None
    start = found.cold_start.model_copy(update={"serve": warnings})
    assert (cm.line_of(found.model_copy(update={"cold_start": start})) is not None) == on
    assert cm.line_of(found.model_copy(update={"cold_morning": None})) is None


@pytest.mark.parametrize(
    ("changed", "why"),
    [
        ({"common": 0.6}, "common is not under first"),
        ({"feels_full": 5}, "feels_full is not under feels_none"),
        ({"stands": (-4, -14, -14)}, "stands does not fall"),
        ({"counted": (0, 1, -20)}, "counted does not fall"),
        ({"fades": ("il", "pa")}, "fades names a state with no number"),
        ({"by_hand": {"il": 1.2}}, "il: a state and a share under 1"),
        ({"states": {"IL": 0.4}, "fades": ()}, "IL: a state and a share under 1"),
    ],
)
def test_settings_that_make_no_sense_are_refused(changed: Mapping[str, Any], why: str) -> None:
    with pytest.raises(ValidationError, match=why):
        config(**changed)


def test_the_committed_rule_is_the_signed_one() -> None:
    """A number here is a ruling: it moves only with a new one, never as a tuning."""
    found = PredictConfig.load().cold_morning
    assert found is not None
    assert (found.first, found.common, found.often_from, found.strength) == (0.562, 0.01, 8, 0.5)
    assert found.states == {"il": 0.4294, "oh": 0.6072, "mo": 0.6154, "nd": 0.01}
    assert (found.feels_full, found.feels_none, found.near_km) == (-10, 5, 50)
    assert list(found.stands) == [-4, -14, -24]
    assert list(found.counted) == [0, -10, -20]
    assert (found.near_miles, found.near_districts, found.near_share) == (50, 5, 0.8)
