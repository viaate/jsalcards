"""This winter's finished storms in each district's own part
(:mod:`snowlight.predict.own_winter`). Every district here is made up (``99xxxxx``)."""

import math
from collections.abc import Iterable, Mapping, Sequence
from datetime import date, timedelta

import numpy as np
import pytest

from snowlight.directory.points import Points
from snowlight.predict import morning_reads, own_winter
from snowlight.predict.learn import LearnStore
from snowlight.predict.own_part import Standing, held, parts_of
from snowlight.predict.own_winter import Winter, of_winter

COUNT = 12
IDS = tuple(f"99000{i:02d}" for i in range(COUNT))
TODAY = date(2027, 3, 1)
MON, TUE, WED, THU, FRI = (date(2027, 1, d) for d in range(11, 16))
"""One school week."""


@pytest.fixture(autouse=True)
def _in_ohio(monkeypatch: pytest.MonkeyPatch) -> None:
    """The made-up ids name no state: they are taken as Ohio's."""
    monkeypatch.setattr(own_winter, "state_of_leaid", lambda _leaid: "OH")


def points(count: int = COUNT, charters: Iterable[int] = ()) -> Points:
    """One school a district, a few miles apart, in one row."""
    kind = np.zeros(count, dtype=np.uint8)
    kind[list(charters)] = 0x02
    return Points(
        lon_e6=np.full(count, -83_000_000, dtype=np.int32),
        lat_e6=(40_000_000 + 20_000 * np.arange(count)).astype(np.int32),
        district=np.arange(count, dtype=np.uint32),
        kind=kind,
        district_count=count,
    )


def day_of(  # noqa: PLR0913 - a day's labels
    store: LearnStore,
    day: date,
    closed: Iterable[int],
    *,
    situation: str = "advisory",
    unknown: Iterable[int] = (),
    late: Iterable[int] = (),
) -> LearnStore:
    """One labeled day: these had no school, those are not known, the rest were open."""
    none, left, slow = set(closed), set(unknown), set(late)
    by_did: dict[str, list[str]] = {
        "closed": [IDS[i] for i in sorted(none)],
        "delayed": [IDS[i] for i in sorted(slow)],
        "open": [IDS[i] for i in range(COUNT) if i not in none | left | slow],
    }
    return store.with_day(day, {situation: by_did}, len(left))


def winter(
    store: LearnStore, known: Mapping[str, Standing] | None = None, today: date = TODAY
) -> Winter:
    return of_winter(known or {}, store, IDS, points(), frozenset(), today)


def on_file(mean: float = 0.2, storms: int = 10, *, guard: bool = True) -> Standing:
    return Standing("oh", mean, 0.25, -0.1, storms, guard, filed=True, charter=False)


def test_the_first_day_that_counts_is_the_boards() -> None:
    """The boards keep who was read from the same day on; it stands in both files, since the
    boards' module is not read by a pass."""
    assert own_winter.SINCE == morning_reads.FIRST_DAY


def test_nothing_this_winter_leaves_the_file_as_it_is() -> None:
    known = {IDS[0]: on_file(), "9999999": on_file()}
    for store in (None, LearnStore.empty()):
        found = of_winter(known, store, IDS, points(), frozenset(), TODAY)
        assert found.known == known
        assert (found.storms, found.gone) == (0, 1)
    before = day_of(
        day_of(LearnStore.empty(), date(2026, 12, 15), [0, 1, 2]), date(2026, 12, 16), []
    )
    assert winter(before, known).known == known
    # Nor do December's days count once January's do.
    january = [(MON, [0, 1, 2], "advisory"), (TUE, [], "none")]
    alone, both = LearnStore.empty(), before
    for day, closed, situation in january:
        alone = day_of(alone, day, closed, situation=situation)
        both = day_of(both, day, closed, situation=situation)
    assert winter(both, known).known == winter(alone, known).known != known


def test_a_storm_still_running_is_not_counted() -> None:
    known = {IDS[0]: on_file()}
    one = day_of(LearnStore.empty(), MON, [0, 1, 2])
    assert winter(one, known).known == known
    two = day_of(one, TUE, [0, 1])
    assert winter(two, known).known == known
    # A school day without an alert has passed: the storm is over.
    over = winter(day_of(two, WED, [], situation="none"), known).known[IDS[0]]
    assert over.storms == 11
    assert over.mean > 0.2
    # Another alert day is not one.
    still = winter(day_of(two, WED, [], situation="snow_warning"), known)
    assert still.known == known


def test_a_cold_day_ends_a_storm_and_a_day_of_unknown_label_ends_it_by_its_neighbors() -> None:
    one = day_of(LearnStore.empty(), MON, [0, 1, 2])
    assert winter(day_of(one, TUE, [], situation="cold")).storms > 0
    unknown = day_of(one, TUE, [], situation="none", unknown=[0])
    assert IDS[0] in winter(unknown).known
    # With its neighbors under an alert too, it is not known to be over.
    warned = day_of(one, TUE, [], unknown=[0])
    assert IDS[0] not in winter(warned).known


def alone(mean: float, spread: float, storms: list[list[tuple[bool, int, int]]]) -> float:
    """The middle of a district's part worked out the long way: a normal start, and for each
    storm the chance of all its mornings together, its own draw summed out over many points."""
    grid = np.linspace(-4, 4, 161)
    draws = np.linspace(-6, 6, 1201)
    weight = np.exp(-(draws**2) / 2)
    curve = np.exp(-((grid - mean) ** 2) / 2 / spread)
    for storm in storms:
        for at, theta in enumerate(grid):
            chance = weight.copy()
            for none, k, n in storm:
                odds = 1.8 * math.log((k + 0.5) / (n - k + 0.5)) + theta + draws
                p = 1 / (1 + np.exp(-odds))
                chance *= p if none else 1 - p
            curve[at] *= chance.sum() / weight.sum()
    return float((curve * grid).sum() / curve.sum())


def test_the_number_is_the_storms_likelihood_worked_out_the_long_way() -> None:
    store = day_of(LearnStore.empty(), MON, [0, 1, 2])
    store = day_of(store, TUE, [0, 3])
    store = day_of(store, WED, [], situation="none")
    store = day_of(store, THU, [1, 2, 3], situation="ice")
    store = day_of(store, FRI, [], situation="none")
    found = winter(store, {IDS[0]: on_file()}).known[IDS[0]]
    storms = [[(True, 2, 11), (True, 1, 11)], [(False, 3, 11)]]
    assert found.storms == 12
    assert found.mean == pytest.approx(alone(0.2, 0.25, storms), abs=0.01)
    # The days of one storm are one look: apart they would say more.
    apart = alone(0.2, 0.25, [[day] for storm in storms for day in storm])
    assert apart > found.mean + 0.02


def test_a_day_without_an_alert_counts_where_its_neighbors_closed() -> None:
    quiet = day_of(LearnStore.empty(), MON, [], situation="none")
    assert winter(quiet).storms == 0
    one = day_of(LearnStore.empty(), MON, [0], situation="none")
    assert IDS[0] not in winter(one).known  # none of its neighbors
    two = day_of(LearnStore.empty(), MON, [0, 1, 2], situation="none")
    assert winter(two).known[IDS[0]].storms == 1


def test_only_mornings_of_one_kind_are_compared() -> None:
    """Neighbors under a warning say nothing about a district under an advisory."""
    labels = {
        "advisory": {"closed": [IDS[0]], "open": list(IDS[1:4])},
        "snow_warning": {"closed": list(IDS[4:9]), "open": list(IDS[9:])},
    }
    store = LearnStore.empty().with_day(MON, labels, 0)
    store = day_of(store, TUE, [], situation="none")
    found = winter(store).known
    assert IDS[0] not in found
    assert IDS[4] in found


def test_an_unknown_morning_is_never_an_open_one() -> None:
    store = day_of(
        day_of(LearnStore.empty(), MON, [1, 2, 3], unknown=[0]), TUE, [], situation="none"
    )
    assert IDS[0] not in winter(store).known
    # A list of closings alone proves no open day: every known neighbor closed, as it did.
    closings = day_of(LearnStore.empty(), MON, range(8), unknown=range(8, COUNT))
    closings = day_of(closings, TUE, [], situation="none")
    assert winter(closings).storms == 0
    # One proven open day among them, and they are compared.
    proven = day_of(LearnStore.empty(), MON, range(8), unknown=range(9, COUNT))
    proven = day_of(proven, TUE, [], situation="none")
    assert IDS[0] in winter(proven).known


def test_a_late_start_is_open() -> None:
    late = day_of(LearnStore.empty(), MON, [1, 2, 3], late=[0])
    late = day_of(late, TUE, [], situation="none")
    none = day_of(day_of(LearnStore.empty(), MON, [0, 1, 2, 3]), TUE, [], situation="none")
    known = {IDS[0]: on_file()}
    assert winter(late, known).known[IDS[0]].mean < 0.2 < winter(none, known).known[IDS[0]].mean


def test_a_district_without_a_record_moves_little_after_its_first_storm() -> None:
    store = day_of(LearnStore.empty(), MON, [0])
    store = day_of(store, TUE, [], situation="none")
    found = winter(store)
    raised = found.known[IDS[0]]
    assert (raised.state, raised.storms, raised.filed) == ("oh", 1, True)
    assert raised.step == pytest.approx(0.4)
    # The others held: none has a closing of its own, so none is lowered.
    others = [found.known[leaid] for leaid in IDS[1:]]
    assert all(one.t is None or one.t >= 0 for one in others)
    assert found.new == COUNT


APART = [date(2027, 1, d) for d in (5, 7, 12, 14, 20, 26)]
"""Six storms of one day, a day without an alert after each."""


def storms(closed: Sequence[Iterable[int]]) -> LearnStore:
    """A storm of one day on each of :data:`APART`, these districts closed in each."""
    store = LearnStore.empty()
    for day, none in zip(APART, closed, strict=False):
        store = day_of(store, day, none)
        store = day_of(store, day + timedelta(days=1), [], situation="none")
    return store


def test_it_is_lowered_only_with_the_guard() -> None:
    """It closed once and held on five mornings on which most around it closed: it holds more
    often, and its own closing says that closings of its own are seen."""
    holds = storms([range(9), *[range(1, 9)] * 5])
    found = winter(holds).known[IDS[0]]
    assert (found.guard, found.filed, found.storms) == (True, True, 6)
    assert found.t is not None
    assert found.t < -0.3
    # One that never closed itself has no part: a list that never names it looks the same.
    never = winter(storms([range(1, 9)] * 6)).known[IDS[0]]
    assert (never.guard, never.filed, never.t) == (False, False, None)
    # One that reads open while nine in ten around it are closed is a hole in a list.
    holes = storms([range(COUNT), *[range(1, COUNT)] * 5])
    assert not winter(holes).known[IDS[0]].guard
    # ... which takes the guard away from a district whose file had it, and nothing gives it.
    assert not winter(holes, {IDS[0]: on_file()}).known[IDS[0]].guard
    assert winter(holds, {IDS[0]: on_file()}).known[IDS[0]].guard
    assert not winter(holds, {IDS[0]: on_file(guard=False)}).known[IDS[0]].guard


def test_a_part_moves_at_most_half_a_unit_a_night() -> None:
    known = {IDS[0]: Standing("oh", -0.95, 1.0, 0.0, 20, guard=True, filed=True, charter=False)}
    store = storms([[0]] * 4)
    steps = [-0.95]
    for last in sorted(store.labeled()):
        found = winter(store, known, today=last + timedelta(days=1)).known[IDS[0]]
        steps.append(-0.95 if found.step is None else found.step)
    moves = np.diff(steps)
    assert moves[0] == 0.0  # the first storm's own morning: it is not over
    assert moves[1] == pytest.approx(own_winter.NIGHT)
    assert moves.max() == pytest.approx(own_winter.NIGHT)
    there = winter(store, known).known[IDS[0]].t
    assert there is not None
    assert steps[2] < there - 0.5


def test_a_label_taken_back_is_gone() -> None:
    store = day_of(day_of(LearnStore.empty(), MON, [0, 1, 2]), TUE, [], situation="none")
    known = {IDS[0]: on_file()}
    assert winter(store, known).known[IDS[0]].mean > 0.2
    back = day_of(store, MON, [1, 2], unknown=[0])
    assert winter(back, known).known[IDS[0]] == known[IDS[0]]


def test_the_two_states_never_read_and_the_excluded_have_none(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store = day_of(day_of(LearnStore.empty(), MON, [0, 1, 2]), TUE, [], situation="none")
    found = of_winter({}, store, IDS, points(), frozenset({IDS[0]}), TODAY)
    assert IDS[0] not in found.known
    assert IDS[1] in found.known
    for state in ("WV", "NM"):
        monkeypatch.setattr(own_winter, "state_of_leaid", lambda _leaid, state=state: state)
        assert not of_winter({}, store, IDS, points(), frozenset(), TODAY).known
    sealed = tuple(leaid.replace("99", "54", 1) for leaid in IDS)
    monkeypatch.setattr(own_winter, "state_of_leaid", lambda _leaid: "OH")
    named = LearnStore.empty()
    for item in store.days:
        labels = {
            key: {did: [sealed[p] for p in at] for did, at in by_did.items()}
            for key, by_did in item.labels.items()
        }
        named = named.with_day(item.day, labels, 0)
    assert not of_winter({}, named, sealed, points(), frozenset(), TODAY).known


def test_a_charter_is_no_ones_neighbor() -> None:
    where = own_winter.around(IDS, points(charters=[3]), frozenset())
    assert where.charter.tolist() == [i == 3 for i in range(COUNT)]
    assert where.near[:, 3].sum() == 0
    assert where.line[3] == 0.0
    assert where.near[3].sum() == COUNT - 1
    assert where.near[0, 0] == 0


@pytest.mark.parametrize("more", [20, 60])
def test_a_district_built_up_more_than_its_neighbors_starts_lower(more: int) -> None:
    base = points()
    town = Points(
        lon_e6=np.concatenate([base.lon_e6, np.full(more, -83_600_000, dtype=np.int32)]),
        lat_e6=np.concatenate([base.lat_e6, np.full(more, 40_000_000, dtype=np.int32)]),
        district=np.concatenate([base.district, np.full(more, COUNT, dtype=np.uint32)]),
        kind=np.concatenate([base.kind, np.zeros(more, dtype=np.uint8)]),
        district_count=COUNT + 1,
    )
    where = own_winter.around((*IDS, "9900099"), town, frozenset())
    # The row's districts are 1.4 miles apart: those up to seven places away are within ten miles.
    built = [math.log(1 + sum(abs(i - j) <= 7 for j in range(COUNT))) for i in range(COUNT)]
    near = where.near[COUNT].toarray().ravel()[:COUNT] > 0
    assert 8 <= near.sum() <= COUNT
    ahead = math.log(1 + more) - float(np.mean([x for x, y in zip(built, near, strict=True) if y]))
    assert where.line[COUNT] == pytest.approx(max(-0.35 * ahead, -0.5))
    assert (where.line[COUNT] == -0.5) == (more == 60)
    assert (np.abs(where.line) <= 0.5).all()


def test_a_standing_with_a_step_counts_by_the_step() -> None:
    stands = Standing("oh", 1.0, 0.2, 0.0, 16, True, filed=True, charter=False, step=0.5)
    assert stands.t == held(1.0, 0.0, 16, guard=True, filed=True) == 1.0
    assert parts_of((IDS[0],), {IDS[0]: stands}).t.tolist() == [0.5]
