"""Where C serves (stage 3, DECISIONS3, docs/predict.md "Where C serves"): the held set on
synthetic arrays, judged by the serving model's own clauses as the pass judges them
(``serve._adjust_check`` with the committed bars). Every district, state and value here is
made up."""

from dataclasses import dataclass, replace
from datetime import UTC, date, datetime
from types import SimpleNamespace
from typing import Any

import numpy as np
import numpy.typing as npt
import pytest

from snowlight.predict import serve, trial, trial_serve
from snowlight.predict.anchor import AnchorSettings
from snowlight.predict.config import CONFIG_PATH, PredictConfig
from snowlight.predict.trial_read import BlendRead

type Floats = npt.NDArray[np.float64]

SETTINGS = trial.load_settings()
MODEL = trial.load_model(SETTINGS.model.sha256)
MODEL_ID = trial.model_sha256(SETTINGS)
SERVING = SETTINGS.serving
WINTER = "2026-27"
DAY = date(2027, 1, 14)
RULES = AnchorSettings.of(PredictConfig.load(CONFIG_PATH)).plausibility
ANCHOR: Any = SimpleNamespace(settings=SimpleNamespace(plausibility=RULES))
BARS = trial_serve.Bars(
    advisory_mean=RULES.advisory_mean,
    advisory_p99=RULES.advisory_p99,
    advisory_warning_mean=RULES.advisory_warning_mean,
    district_max=RULES.district_max,
)
A_DAY = (0.086, 0.416, 0.086)
"""A's class means of a usual district (the real serve model's exposure-weighted means)."""
DAYS = (3.6, 1.6, 0.5)
"""A usual district's alert days a winter by class (advisory, warning, cold)."""


def failing(c: Floats, a: Floats, days: Floats) -> tuple[str, ...]:
    """The pass's own judge (cli._trial_plan): A's clauses on C, unchanged."""
    return serve._adjust_check(ANCHOR, c, a, days, 0).failing


JUDGE = trial_serve.Judge(failing=failing, bars=BARS, adjusting=True)


@dataclass(frozen=True)
class Check:
    """A's own check as the serving model keeps it (``serve.AdjustCheck``'s arrays)."""

    failing: tuple[str, ...]
    mean: Floats | None
    level: Floats | None
    days: Floats | None


@dataclass
class World:
    """Districts, each with a state (``None``: no climate region), eligible schools, A's class
    means and its days a winter by class (NaN: unknown)."""

    states: list[str | None]
    schools: list[int]
    a: list[tuple[float, float, float]]
    days: list[tuple[float, float, float]]

    def add(
        self,
        state: str | None,
        count: int,
        *,
        a: tuple[float, float, float] = A_DAY,
        days: tuple[float, float, float] = DAYS,
        schools: int = 2,
    ) -> list[int]:
        start = len(self.states)
        self.states += [state] * count
        self.schools += [schools] * count
        self.a += [a] * count
        self.days += [days] * count
        return list(range(start, start + count))

    def check(self, failing_: tuple[str, ...] = ()) -> Check:
        a = np.array(self.a, dtype=np.float64)
        return Check(failing_, a, a.copy(), np.array(self.days, dtype=np.float64))

    def plan(
        self,
        keys: dict[str, float],
        evidence: dict[str, tuple[int, float]] | None = None,
        *,
        snow: float = 3.0,
    ) -> trial_serve.Plan:
        """A served plan of a fit with ``keys`` and each state's (alert days, effective count):
        3 days and 25 by default for every state with a key."""
        given = dict.fromkeys(keys, (3, 25.0)) if evidence is None else evidence
        fit = trial.Fit(
            through=date(2027, 1, 12),
            made_at=datetime(2027, 1, 13, 12, tzinfo=UTC),
            winter=WINTER,
            model=MODEL_ID,
            beta=tuple(float(v) for v in MODEL.beta),
            keys={f"{s}|{WINTER}": v for s, v in keys.items()},
            rows=60,
            days=3,
            state_days={s: d for s, (d, _n) in given.items()},
            state_neff={s: n for s, (_d, n) in given.items()},
        ).sealed()
        n = len(self.states)
        read = BlendRead(
            day=DAY,
            top=datetime(2027, 1, 14, 1, tzinfo=UTC),
            cycle=datetime(2027, 1, 14, 1, tzinfo=UTC),
            stepped=0,
            content="content-1",
            snow_d=np.full(n, snow),
            ice_d=np.zeros(n),
            schools_d=np.array(self.schools, dtype=np.int64),
            ms=0,
            bytes=0,
            ended=0.0,
        )
        return trial_serve.Plan(
            day=DAY,
            morning=0,
            served=True,
            why="",
            model=MODEL,
            model_id=MODEL_ID,
            beta=np.array(fit.beta, dtype=np.float64),
            keys=dict(fit.keys),
            winter=WINTER,
            fit=fit,
            floor=SETTINGS.model.floor,
            ceiling=SETTINGS.model.ceiling,
            read=read,
            states=tuple(self.states),
        )

    def held(
        self,
        keys: dict[str, float],
        evidence: dict[str, tuple[int, float]] | None = None,
        *,
        serving: trial.ServingSettings = SERVING,
        check: Check | None = None,
        judge: trial_serve.Judge = JUDGE,
    ) -> trial_serve.Held:
        return trial_serve.held_of(
            self.plan(keys, evidence),
            self.check() if check is None else check,
            judge,
            serving,
            len(self.states),
        )


def c_of(a: float, warning: float, key: float) -> float:
    """C's centred class mean (the held set's)."""
    return float(
        trial.chance(
            MODEL,
            np.array([a]),
            np.array([float(np.expm1(MODEL.m_s))]),
            np.array([float(np.expm1(MODEL.m_i) / 10)]),
            np.array([warning]),
            np.array([0.5]),
            np.array([key]),
            MODEL.beta,
        )[0]
    )


def closures(a: tuple[float, float, float], days: tuple[float, float, float], key: float) -> float:
    """C's closures a winter of one district at ``key`` (every class)."""
    return sum(c_of(a[j], 1.0 if j == 1 else 0.0, key) * days[j] for j in range(3))


def wide(**changed: Any) -> trial.ServingSettings:
    """The committed serving settings with some changed (the key bound raised, to reach the
    clauses past it)."""
    return SERVING.model_copy(update=changed)


# --- the evidence ---------------------------------------------------------------------------


def test_a_state_under_the_evidence_gate_is_held_at_a() -> None:
    world = World([], [], [], [])
    mo = world.add("MO", 30)
    wa = world.add("WA", 30)
    found = world.held({"MO": -0.5, "WA": -0.5}, {"MO": (3, 25.0), "WA": (2, 25.0)})
    assert found.states == {"MO": trial_serve.SERVES, "WA": "2 alert days of 3"}
    assert set(wa) <= found.districts
    assert not set(mo) & found.districts
    assert found.why is None


def test_a_state_under_the_effective_count_is_held_and_a_fit_without_one_holds_all() -> None:
    # Three days of one large district are not evidence: the effective count of its labeled
    # district-days is about 3 (DECISIONS3 3).
    world = World([], [], [], [])
    world.add("MO", 30)
    ga = world.add("GA", 30)
    found = world.held({"MO": -0.5, "GA": -0.5}, {"MO": (3, 25.0), "GA": (3, 3.0)})
    assert found.states["GA"] == "an effective count of 3.0 of 20"
    assert set(ga) <= found.districts
    assert found.states["MO"] == trial_serve.SERVES
    # A fit written before stage 3 carries no effective count: every state is held.
    plan = world.plan({"MO": -0.5, "GA": -0.5})
    assert plan.fit is not None
    old = replace(plan, fit=replace(plan.fit, state_neff={}))
    none = trial_serve.held_of(old, world.check(), JUDGE, SERVING, len(world.states))
    assert none.districts == frozenset(trial_serve.candidates(old))
    assert set(none.states.values()) == {"no effective count in the fit"}
    assert none.why == "no state has 3 alert days and an effective count of 20 this winter"


def test_a_held_state_s_count_or_key_never_reads_as_passing_by_rounding() -> None:
    # Words and truth review: an effective count just under 20 never says 20.0 of 20, and a key
    # just over the bound never says the bound; away from the edge both round as before.
    world = World([], [], [], [])
    world.add("MO", 30)
    world.add("GA", 30)
    for neff, said in ((19.999, "19.9"), (19.96, "19.9"), (19.94, "19.9"), (3.0, "3.0")):
        found = world.held({"MO": -0.5, "GA": -0.5}, {"MO": (3, 25.0), "GA": (3, neff)})
        assert found.states["GA"] == f"an effective count of {said} of 20", neff
    for key, said in ((1.0001, "+1.01"), (1.004, "+1.01"), (1.2, "+1.20"), (1.256, "+1.26")):
        found = world.held({"MO": -0.5, "GA": key})
        assert found.states["GA"] == f"key {said} over +1.0", key
    # At the bound and at the gate exactly, the state is live (it is not held by either).
    assert world.held({"MO": -0.5, "GA": 1.0}).states["GA"] != "key +1.00 over +1.0"
    edge = world.held({"MO": -0.5, "GA": -0.5}, {"MO": (3, 25.0), "GA": (3, 20.0)})
    assert not edge.states["GA"].startswith("an effective count")


def test_a_state_at_the_gate_whose_clauses_pass_serves_c() -> None:
    world = World([], [], [], [])
    mo = world.add("MO", 40)
    found = world.held({"MO": -0.5})
    assert found.states == {"MO": trial_serve.SERVES}
    assert found.districts == frozenset()
    assert found.why is None
    assert found.backstop == ()
    plan = replace(world.plan({"MO": -0.5}), held=found.districts)
    assert not any(plan.held_at(k) for k in mo)


def test_a_plan_with_no_held_set_holds_every_district() -> None:
    # Plan.held defaults to None, read as "everything held" (DECISIONS3): a plan built without
    # its held set (plan_of is public) can never serve C anywhere.
    world = World([], [], [], [])
    mo = world.add("MO", 5)
    plan = world.plan({"MO": -0.5})
    assert plan.held is None
    assert all(plan.held_at(k) for k in mo)
    assert plan.verdicts == {}
    assert replace(plan, held=frozenset({mo[0]})).held_at(mo[0])
    assert not replace(plan, held=frozenset({mo[0]})).held_at(mo[1])


def test_a_live_state_whose_key_is_over_the_bound_is_held_whole_and_c_is_unchanged() -> None:
    # DECISIONS3 4: a key above serving.max_state_key (+1.0) holds the state whole. It changes
    # no C (the record's C is the job's), so parity with the job's C holds.
    world = World([], [], [], [])
    mo = world.add("MO", 30)
    oh = world.add("OH", 30, days=(0.2, 0.05, 0.0))
    keys = {"MO": -0.5, "OH": 1.2}
    found = world.held(keys)
    assert found.states["OH"] == "key +1.20 over +1.0"
    assert set(oh) <= found.districts
    assert found.states["MO"] == trial_serve.SERVES
    # A key that is not a number is held as one over the bound (any doubt means A).
    assert set(oh) <= world.held({"MO": -0.5, "OH": float("nan")}).districts
    # OH's own clauses pass at +1.2 (few alert days): only the bound holds it.
    assert world.held(keys, serving=wide(max_state_key=4.0)).states["OH"] == trial_serve.SERVES
    # C itself is the same with the bound or without it: the bound only holds.
    plan = world.plan(keys)
    index = np.array(mo + oh, dtype=np.int64)
    c = plan.chances(index, np.full(len(index), 9), np.zeros(len(index)))
    again = replace(plan, held=found.districts).chances(
        index, np.full(len(index), 9), np.zeros(len(index))
    )
    assert np.array_equal(c, again)


# --- the order: A's own check, the arrays, unknown exposure ----------------------------------


@pytest.mark.parametrize(
    ("check", "judge", "why"),
    [
        ("fails", JUDGE, trial_serve.A_FAILS),
        ("passes", replace(JUDGE, adjusting=False), trial_serve.A_NOT_ADJUSTED),
        ("none", JUDGE, trial_serve.NOT_JUDGED),
        ("passes", replace(JUDGE, bars=None), trial_serve.NOT_JUDGED),
    ],
    ids=["a-fails", "not-adjusting", "no-check", "no-bars"],
)
def test_c_is_not_judged_unless_a_s_own_check_passes_on_the_means_a_serves(
    check: str, judge: trial_serve.Judge, why: str
) -> None:
    # DECISIONS3 2: where A's own check fails (A then serves its class levels, not the means
    # C would be judged against), or the pass does not adjust (or the reasons' terms are on),
    # every district is held.
    world = World([], [], [], [])
    world.add("MO", 30)
    found = world.held(
        {"MO": -0.5},
        check=Check((), None, None, None)
        if check == "none"
        else world.check(("advisory_mean",) * (check == "fails")),
        judge=judge,
    )
    assert found.districts == frozenset(range(30))
    assert found.why == why
    assert found.states == {"MO": why}


def test_c_is_judged_on_the_a_it_reads_against_a_as_published() -> None:
    """Since the levels of Dec 22, 2026 C's own means are made from the A it reads, at the levels
    before, and A's are A's as published, higher: C, the same, is held where it breaks a bar and
    comes to more closures than the A it would take the place of."""
    served, reads = World([], [], [], []), World([], [], [], [])
    high = (0.22, 0.53, 0.086)
    served.add("MO", 30, a=high)
    reads.add("MO", 30)
    key = 0.2
    c = c_of(A_DAY[0], 0.0, key) * DAYS[0]
    # C's advisory days: over the bar (1), over the A it reads, under A as published at 0.45.
    assert BARS.advisory_mean < c
    assert A_DAY[0] * DAYS[0] < c
    plan = served.plan({"MO": key})

    def verdict(check: Check, read: Check | None) -> str:
        found = trial_serve.held_of(plan, check, JUDGE, SERVING, 30, read=read)
        return found.states["MO"]

    before = verdict(reads.check(), None)
    assert before.startswith("advisory_mean ")
    assert "> A 0.31" in before
    now = verdict(served.check(), reads.check())
    assert now.startswith("advisory_mean ")
    assert "> A 0.79" in now
    assert now.split(" > ")[0] == before.split(" > ")[0]  # the same C
    # A as published over C there: C comes to less, and the state's own clauses pass.
    above = World([], [], [], [])
    above.add("MO", 30, a=(0.45, 0.9, 0.086))
    assert verdict(above.check(), reads.check()) == trial_serve.SERVES
    # C read from A as published would be another C, held.
    assert verdict(above.check(), None) != trial_serve.SERVES
    # Either check failing, or the read's arrays another directory's: C is not judged.
    fails = ("advisory_mean",)
    assert verdict(served.check(fails), reads.check()) == trial_serve.A_FAILS
    assert verdict(served.check(), reads.check(fails)) == trial_serve.A_FAILS
    other = World([], [], [], [])
    other.add("MO", 29)
    assert verdict(served.check(), other.check()) == trial_serve.OTHER_ARRAYS
    assert verdict(served.check(), Check((), None, None, None)) == trial_serve.NOT_JUDGED


def test_arrays_not_of_the_model_s_directory_hold_everything() -> None:
    # DECISIONS3 1: the held set holds everything unless every array's length agrees with the
    # serving model's directory.
    world = World([], [], [], [])
    world.add("MO", 30)
    plan = world.plan({"MO": -0.5})
    found = trial_serve.held_of(plan, world.check(), JUDGE, SERVING, 31)
    assert found.why == trial_serve.OTHER_ARRAYS
    assert found.districts == frozenset(range(30))
    short = world.check()
    assert short.days is not None
    cut = replace(short, days=short.days[:-1])
    assert trial_serve.held_of(plan, cut, JUDGE, SERVING, 30).why == trial_serve.OTHER_ARRAYS


def test_a_district_of_unknown_days_in_a_live_state_is_held() -> None:
    world = World([], [], [], [])
    mo = world.add("MO", 30)
    lost = world.add("MO", 1, days=(np.nan, np.nan, np.nan))
    found = world.held({"MO": -0.5})
    assert found.states["MO"] == trial_serve.SERVES
    assert found.districts == frozenset(lost)
    assert found.inside == frozenset(lost)
    assert not set(mo) & found.districts


def test_a_live_state_with_no_district_of_known_days_is_held() -> None:
    world = World([], [], [], [])
    world.add("MO", 30)
    lost = world.add("KS", 4, days=(np.nan, 1.0, 1.0))
    found = world.held({"MO": -0.5, "KS": -0.5})
    assert found.states["KS"] == "no district with known exposure"
    assert set(lost) <= found.districts


def test_a_district_with_no_state_never_takes_c_and_is_in_no_state_s_judgement() -> None:
    world = World([], [], [], [])
    mo = world.add("MO", 30)
    # Districts with no climate region (no state from the LEAID) or no eligible school.
    nowhere = world.add(None, 10, days=(6.0, 2.0, 1.0))
    empty = world.add("MO", 10, days=(6.0, 2.0, 1.0), schools=0)
    found = world.held({"MO": -0.5})
    assert found.states == {"MO": trial_serve.SERVES}
    plan = world.plan({"MO": -0.5})
    assert set(trial_serve.candidates(plan)) == set(mo)
    assert not (set(nowhere) | set(empty)) & found.districts


# --- each state on its own C --------------------------------------------------------------------


def test_a_state_over_its_advisory_mean_is_held_whole() -> None:
    world = World([], [], [], [])
    world.add("MO", 40)
    ky = world.add("KY", 40)
    found = world.held({"MO": -0.5, "KY": 0.5})
    assert found.states["KY"].startswith("advisory_mean ")
    assert "> 1 and > A 0.31" in found.states["KY"]
    assert set(ky) <= found.districts
    assert found.states["MO"] == trial_serve.SERVES


def test_a_state_over_its_advisory_warning_mean_is_held_whole() -> None:
    world = World([], [], [], [])
    world.add("MO", 40)
    ky = world.add("KY", 40)
    # At key 0 the advisory mean passes (0.99 < 1) and the advisory and warning mean fails.
    assert closures(A_DAY, (DAYS[0], 0.0, 0.0), 0.0) < 1
    assert closures(A_DAY, (DAYS[0], DAYS[1], 0.0), 0.0) > 2
    found = world.held({"MO": -0.5, "KY": 0.0})
    assert found.states["KY"].startswith("advisory_warning_mean ")
    assert "advisory_mean" not in found.states["KY"]
    assert set(ky) <= found.districts


def test_a_state_over_its_advisory_p99_is_held_whole_and_p99_of_5_districts_is_near_the_most() -> (
    None
):
    world = World([], [], [], [])
    world.add("MO", 40)
    small = (1.0, 0.5, 0.0)
    ri = world.add("RI", 4, days=small)
    big = world.add("RI", 1, days=(20.0, 0.5, 0.0))
    found = world.held({"MO": -0.5, "RI": -0.5})
    assert found.states["RI"].startswith("advisory_p99 ")
    assert set(ri + big) <= found.districts
    # On 5 districts the 99th percentile is x4 + 0.96 (x5 - x4): about the most.
    values = sorted([c_of(A_DAY[0], 0.0, -0.5) * 1.0] * 4 + [c_of(A_DAY[0], 0.0, -0.5) * 20])
    p99 = float(np.quantile(values, 0.99))
    assert p99 == pytest.approx(values[3] + 0.96 * (values[4] - values[3]))
    assert p99 > RULES.advisory_p99 > c_of(A_DAY[0], 0.0, -0.5) * 1.0


def test_a_state_is_judged_on_its_own_districts_not_diluted_by_the_nation() -> None:
    # KY alone fails its advisory mean; with the nation's many calm districts the national
    # clauses would pass (the stage-2 check), but KY is held on its own C.
    world = World([], [], [], [])
    world.add("MO", 2000, days=(0.1, 0.05, 0.0))
    ky = world.add("KY", 40)
    found = world.held({"MO": -0.5, "KY": 0.5})
    assert found.states["KY"].startswith("advisory_mean ")
    assert set(ky) <= found.districts
    plan = world.plan({"MO": -0.5, "KY": 0.5})
    check = world.check()
    assert check.mean is not None
    assert check.days is not None
    c = trial_serve._c_means(plan, check.mean, trial_serve.candidates(plan))
    assert failing(c, check.mean, check.days) == ()


def test_a_dc_shaped_state_is_judged_on_its_few_districts_that_can_take_c() -> None:
    # 3 of DC's 62 districts can take C: the 59 others at A do not dilute the judgement (the
    # truth critique's DC shape). At a high key the 3 are held.
    world = World([], [], [], [])
    world.add("MO", 40)
    dc = world.add("DC", 3)
    world.add("DC", 59, schools=0)
    found = world.held({"MO": -0.5, "DC": 0.9})
    assert found.states["DC"].startswith("advisory_mean ")
    assert set(dc) <= found.districts
    # With the 59 at A in the slice (the design's first reading), DC would pass.
    plan = world.plan({"MO": -0.5, "DC": 0.9})
    check = world.check()
    assert check.mean is not None
    assert check.days is not None
    c = trial_serve._c_means(plan, check.mean, dc)
    only_dc = np.array([s == "DC" for s in world.states])
    diluted = np.where(only_dc[:, None], check.days, np.nan)
    assert failing(c, check.mean, diluted) == ()


def test_a_state_whose_a_already_breaks_a_bar_serves_c_only_at_or_under_a() -> None:
    # A's own advisory mean in ND is over the bar (many advisory days): C serves there only
    # where it comes to no more than A (a clause fails only over the bar and over A).
    heavy = (0.25, 0.416, 0.086)
    world = World([], [], [], [])
    world.add("MO", 40)
    nd = world.add("ND", 40, a=heavy, days=(5.0, 0.5, 0.0))
    assert heavy[0] * 5.0 > RULES.advisory_mean
    low = world.held({"MO": -0.5, "ND": -1.0})
    assert c_of(heavy[0], 0.0, -1.0) < heavy[0]
    assert low.states["ND"] == trial_serve.SERVES
    high = world.held({"MO": -0.5, "ND": 0.5})
    assert c_of(heavy[0], 0.0, 0.5) > heavy[0]
    assert high.states["ND"].startswith("advisory_mean ")
    assert set(nd) <= high.districts


# --- district_max per district ------------------------------------------------------------------


def test_a_district_over_district_max_is_held_and_its_state_still_serves() -> None:
    world = World([], [], [], [])
    mo = world.add("MO", 200)
    big_days = (25.0, 4.0, 0.0)
    big = world.add("MO", 1, days=big_days)
    assert closures(A_DAY, big_days, -0.5) > RULES.district_max
    found = world.held({"MO": -0.5})
    assert found.states["MO"] == trial_serve.SERVES
    assert found.districts == frozenset(big)
    assert found.inside == frozenset(big)
    assert not set(mo) & found.districts


def test_a_district_over_6_but_not_over_a_s_own_is_not_held() -> None:
    # A's own closures there are over 6 already (its adjusted means, as A's own cap): C under
    # them is not held.
    world = World([], [], [], [])
    world.add("MO", 200, days=(2.0, 1.0, 0.5))
    a = (0.5, 0.8, 0.3)
    days = (12.0, 2.0, 1.0)
    odd = world.add("MO", 1, a=a, days=days)
    at_a = sum(x * d for x, d in zip(a, days, strict=True))
    at_c = closures(a, days, -0.25)
    assert at_c > RULES.district_max
    assert at_c <= at_a
    found = world.held({"MO": -0.25})
    assert not set(odd) & found.districts
    assert found.states["MO"] == trial_serve.SERVES


def test_district_max_never_fails_a_state_after_the_district_holds() -> None:
    # district_max is never a state's clause (DECISIONS3 6, 7): the state is judged on its three
    # clauses, its district over 6 is held, and the served mix cannot break district_max.
    world = World([], [], [], [])
    world.add("MO", 200)
    big = world.add("MO", 1, days=(25.0, 4.0, 0.0))
    found = world.held({"MO": -0.5})
    assert found.states["MO"] == trial_serve.SERVES
    assert "district_max" not in found.backstop
    assert found.districts == frozenset(big)


def test_a_wi_shaped_state_whose_districts_are_nearly_all_over_6_is_held_at_a_high_key() -> None:
    # The truth critique's WI shape: at a high key nearly every district is over district_max.
    # Judged after those holds the state would serve its last district at a C near 96%;
    # judged on its own C first, it is held whole.
    world = World([], [], [], [])
    world.add("MO", 40)
    wi = world.add("WI", 99, days=(6.0, 2.5, 1.0))
    last = world.add("WI", 1, days=(0.5, 0.1, 0.0))
    found = world.held({"MO": -0.5, "WI": 3.5}, serving=wide(max_state_key=4.0))
    assert all(closures(A_DAY, (6.0, 2.5, 1.0), 3.5) > RULES.district_max for _ in wi)
    assert found.states["WI"].startswith("advisory_mean ")
    assert set(wi + last) <= found.districts


@pytest.mark.parametrize("bound", [SERVING.max_state_key, 4.0], ids=["committed", "wide"])
@pytest.mark.parametrize("shape", ["usual", "wi", "dc", "heavy", "mixed"])
def test_the_held_set_is_monotone_in_each_state_s_key(shape: str, bound: float) -> None:
    # Raising a state's key never turns a held district of that state into a served one: from
    # -4 to +4 (the refit bound), each state's held set only grows (DECISIONS3 6).
    world = World([], [], [], [])
    world.add("MO", 300)
    if shape == "usual":
        mine = world.add("KY", 60)
    elif shape == "wi":
        mine = world.add("KY", 99, days=(6.0, 2.5, 1.0)) + world.add("KY", 1, days=(0.5, 0.1, 0))
    elif shape == "dc":
        mine = world.add("KY", 3)
        world.add("KY", 59, schools=0)
    elif shape == "heavy":
        mine = world.add("KY", 40, a=(0.25, 0.5, 0.1), days=(5.0, 1.0, 0.5))
    else:
        mine = (
            world.add("KY", 150)
            + world.add("KY", 2, days=(25.0, 4.0, 0.0))
            + world.add("KY", 2, days=(np.nan, 1.0, 1.0))
            + world.add("KY", 20, days=(0.2, 0.05, 0.0))
        )
    serving = wide(max_state_key=bound)
    before: frozenset[int] = frozenset()
    keys = [round(-4 + 0.25 * i, 2) for i in range(33)]
    seen = set()
    for key in keys:
        found = world.held({"MO": -0.5, "KY": key}, serving=serving)
        held = found.districts & frozenset(mine)
        assert before <= held, (shape, key)
        before = held
        seen.add(found.states["KY"] == trial_serve.SERVES)
    assert seen == {True, False}  # each shape serves at some key and is held at another


# --- the national backstop and the first reason ------------------------------------------------


def test_the_national_backstop_holds_every_state_when_the_served_mix_fails() -> None:
    # ND's own A is over the advisory mean (C under it serves there); MO's C is under the bar.
    # Together the nation's advisory mean is over the bar and over A's: every district is held.
    heavy = (0.6, 0.6, 0.1)
    world = World([], [], [], [])
    world.add("ND", 40, a=heavy, days=(3.0, 0.2, 0.0))
    world.add("MO", 40, a=(0.05, 0.4, 0.05), days=(3.6, 0.2, 0.0))
    keys = {"ND": 0.0, "MO": 0.0}
    # Each state passes its own clauses (judged on its own C alone).
    plan = world.plan(keys)
    check = world.check()
    assert check.mean is not None
    assert check.days is not None
    c = trial_serve._c_means(plan, check.mean, trial_serve.candidates(plan))
    for state in ("ND", "MO"):
        only = np.array([s == state for s in world.states])
        assert failing(c, check.mean, np.where(only[:, None], check.days, np.nan)) == ()
    found = world.held(keys)
    assert found.backstop == ("advisory_mean",)
    # Said on a dry plan too, where nothing was served (words review): would serve, together.
    assert found.why == (
        "C fails plausibility on the states that would serve, together (advisory_mean)"
    )
    assert found.districts == frozenset(range(80))
    assert set(found.states.values()) == {found.why}


def test_no_district_left_serving_makes_the_plan_dry_with_the_first_reason() -> None:
    world = World([], [], [], [])
    world.add("MO", 40)
    world.add("KY", 40)
    # No live state at all.
    none = world.held({"MO": -0.5}, {"MO": (2, 25.0), "KY": (1, 2.0)})
    assert none.why == "no state has 3 alert days and an effective count of 20 this winter"
    assert none.states == {"MO": "2 alert days of 3", "KY": "1 alert day of 3"}
    # Every live state held: each named.
    every = world.held({"MO": 1.5, "KY": 0.5})
    assert every.why is not None
    assert every.why.startswith("no state with the evidence passes (KY: advisory_mean ")
    assert "MO: key +1.50 over +1.0" in every.why
    # No in-season fit.
    plan = replace(world.plan({"MO": -0.5}), fit=None)
    base = trial_serve.held_of(plan, world.check(), JUDGE, SERVING, len(world.states))
    assert base.why == trial_serve.NO_FIT
    assert base.districts == frozenset(range(80))


# --- once per fit, model, directory and check ---------------------------------------------------


def _run() -> trial_serve.TrialRun:
    setup = trial_serve.Setup(SETTINGS, MODEL, MODEL_ID, trial.rule_sha256(SETTINGS))
    return trial_serve.TrialRun(setup, "", None, clock=lambda: 0.0)


def _model(world: World, check: Check | None = None, read: Any = None) -> Any:
    """A serving model; ``read``: the check of its model at the earlier levels (none: C reads
    the served one's A)."""
    ids = tuple(f"29{k:05d}" for k in range(len(world.states)))
    return SimpleNamespace(
        adjust_check=world.check() if check is None else check,
        directory=SimpleNamespace(district_ids=ids),
        earlier_model=None if read is None else SimpleNamespace(adjust_check=read),
    )


def test_the_held_set_is_computed_once_per_fit_model_directory_and_check(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    world = World([], [], [], [])
    world.add("MO", 30)
    calls: list[int] = []
    real = trial_serve.held_of

    def counted(*args: Any, **named: Any) -> trial_serve.Held:
        calls.append(1)
        return real(*args, **named)

    monkeypatch.setattr(trial_serve, "held_of", counted)
    run = _run()
    model = _model(world)
    plan = world.plan({"MO": -0.5})
    first = run._held(plan, model, JUDGE, 30, "content-1")
    # Another pass of the same fit, model, directory and check (the morning phase, another
    # blend cycle with other snow): no new computation.
    again = run._held(
        replace(plan, morning=1, read=replace(plan.read, snow_d=plan.read.snow_d * 2)),
        model,
        JUDGE,
        30,
        "content-1",
    )
    assert again is first
    assert len(calls) == 1
    # Another directory content, another fit, other settings: computed again.
    run._held(plan, model, JUDGE, 30, "content-2")
    run._held(world.plan({"MO": -0.6}), model, JUDGE, 30, "content-2")
    assert len(calls) == 3


def test_a_new_check_object_recomputes_the_held_set_even_at_a_reused_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Stage 2 keyed on id(check), which a new serving model can reuse once the old is freed;
    # the cache now holds the check itself and needs the same object.
    world = World([], [], [], [])
    world.add("MO", 30)
    calls: list[int] = []
    real = trial_serve.held_of

    def counted(*args: Any, **named: Any) -> trial_serve.Held:
        calls.append(1)
        return real(*args, **named)

    monkeypatch.setattr(trial_serve, "held_of", counted)
    run = _run()
    plan = world.plan({"MO": -0.5})
    run._held(plan, _model(world), JUDGE, 30, "content-1")
    other = world.check(("advisory_mean",))
    found = run._held(plan, _model(world, other), JUDGE, 30, "content-1")
    assert len(calls) == 2
    assert found.why == trial_serve.A_FAILS
    assert run.held_set is not None
    assert run.held_set[1] is other


def test_the_held_set_does_not_read_the_pass_s_snow_values() -> None:
    world = World([], [], [], [])
    world.add("MO", 30)
    world.add("KY", 30)
    keys = {"MO": -0.5, "KY": 0.5}
    found = world.held(keys)
    plan = world.plan(keys)
    nan = replace(plan, read=replace(plan.read, snow_d=np.full(60, np.nan), ice_d=np.ones(60)))
    assert trial_serve.held_of(nan, world.check(), JUDGE, SERVING, 60) == found
