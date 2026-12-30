"""No alert, right after a storm: the rows, Missouri's numbers and the one score of them on other
states' files (snowlight.predict.after_storm; docs/predict.md, "No alert, right after a storm").

SYNTHETIC: every district, day, call and alert here is made up, whatever state its file is said to
be of.
"""

import hashlib
import json
import random
from collections import Counter, defaultdict
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from typing import Any

import polars as pl
import pytest

from snowlight.cli import main
from snowlight.predict import after_storm, day_after, state_history, state_records
from snowlight.predict.after_storm import (
    LIMITS,
    QUESTIONS,
    Before,
    Count,
    History,
    Level,
    Limits,
    Question,
    Row,
    Rule,
    Tally,
    change,
    drawn_range,
    judge,
    level_of,
    rows_of,
    rule_bytes,
)
from snowlight.predict.config import PIPELINE_ROOT
from snowlight.predict.situations import WeatherClass

ADVISORY, COLD, WARNING, ICE = (
    int(WeatherClass.ADVISORY),
    int(WeatherClass.COLD),
    int(WeatherClass.SNOW_WARNING),
    int(WeatherClass.ICE),
)
ALL = range(LIMITS.first_season, LIMITS.last_season + 1)
FIPS = {"MO": "29", "NM": "35", "VT": "50", "WV": "54", "WY": "56"}
ONE_DAY = timedelta(days=1)


# --- a made-up state ------------------------------------------------------------------------------


@dataclass
class State:
    """A made-up state's day file and alert history."""

    code: str
    calls: dict[str, dict[date, str]] = field(default_factory=dict)
    classes: dict[tuple[str, date], int] = field(default_factory=dict)
    left: set[tuple[str, date]] = field(default_factory=set)

    def district(self, n: int) -> str:
        """A made-up LEAID; the first use of one gives it a row far from every storm here."""
        leaid = f"{FIPS[self.code]}{n:05d}"
        self.calls.setdefault(leaid, {})
        return leaid

    def history(self) -> History:
        return History(self.classes, frozenset(self.left))

    def write(self, root: Path) -> list[str]:
        """The two files as the commands read them; returns ``state-test``'s arguments."""
        folder = root / self.code
        folder.mkdir(parents=True, exist_ok=True)
        lines = ["leaid,date,call,scope,weather"]
        for leaid, days in sorted(self.calls.items()):
            lines += [f"{leaid},{day},{call},W,1" for day, call in sorted(days.items())]
        (folder / "days.csv").write_text("\n".join(lines) + "\n", encoding="utf-8")
        frames = {name: self.frame(name) for name in state_history.FILES[:4]}
        digests = {}
        for name, frame in frames.items():
            frame.write_parquet(folder / name)
            digests[name] = hashlib.sha256((folder / name).read_bytes()).hexdigest()
        kept = {"state": self.code, "sha256": digests}
        (folder / "history.json").write_text(json.dumps(kept), encoding="utf-8")
        files = ["--days", str(folder / "days.csv"), "--weather", str(folder / "weather.parquet")]
        return ["--state", self.code, *files]

    def frame(self, name: str) -> pl.DataFrame:
        if name == state_history.LEFT:
            return pl.DataFrame(
                sorted(self.left), schema={"district": pl.String, "day": pl.Date}, orient="row"
            )
        rows = [
            (leaid, day, klass)
            for (leaid, day), klass in sorted(self.classes.items())
            if (day.weekday() >= 5) == (name == state_history.OFF)
            and name != state_history.CHARTERS
        ]
        schema = {"district": pl.String, "day": pl.Date, "weather": pl.Int8}
        return pl.DataFrame(rows, schema=schema, orient="row")


MONDAYS = [date(2017, 1, 9), date(2018, 1, 8), date(2019, 1, 14), date(2022, 1, 10),
           date(2023, 2, 6), date(2024, 1, 8)]  # fmt: skip
"""Six Mondays, each in a school year of its own, between a school Friday and a school Tuesday."""


def storms(state: State, question: Question, closed: int, *, of: int = 40, first: int = 1) -> None:
    """``of`` districts with a day of ``question`` on each of six dates, ``closed`` of them with no
    school then."""
    for monday in MONDAYS:
        for n in range(of):
            leaid = state.district(first + n)
            days = state.calls[leaid]
            days[monday + timedelta(days=30)] = "M"  # the file holds the district's year
            scored = monday
            if question == "next_day":
                days[monday] = "C"
                state.classes[leaid, monday] = WARNING
                scored = monday + ONE_DAY
            elif question == "after_off":
                days[monday - timedelta(days=3)] = "H"
                state.classes[leaid, monday - timedelta(days=3)] = ADVISORY
            else:
                klass = ADVISORY if question == "off_advisory" else ICE
                state.classes[leaid, monday - ONE_DAY] = klass
            if n < closed:
                days[scored] = "C"


# --- the rows -------------------------------------------------------------------------------------


def only(state: State, limits: Limits = LIMITS) -> list[tuple[Question, date, bool]]:
    found = rows_of(state.calls, state.history(), ALL, limits)
    return [(row.question, row.day, row.closed) for row in found.rows]


def test_each_question_s_day_worked_out_by_hand() -> None:
    friday, monday, tuesday = date(2025, 1, 10), date(2025, 1, 13), date(2025, 1, 14)
    state = State("VT")
    a, b, c, d = (state.district(n) for n in range(1, 5))
    state.calls = {
        a: {monday: "C", tuesday: "H"},  # the next day, closed at home
        b: {friday: "H", monday: "S"},  # after the weekend: a short day is school held
        c: {date(2024, 12, 3): "M"},  # held or not known on Friday
        d: {date(2024, 12, 3): "M", monday: "C"},
    }
    state.classes = {
        (a, monday): COLD,
        (b, friday): ADVISORY,
        (b, monday - ONE_DAY): WARNING,  # the closing goes before the days off
        (c, monday - 2 * ONE_DAY): ADVISORY,
        (d, monday - 2 * ONE_DAY): ADVISORY,
        (d, monday - ONE_DAY): WARNING,  # the strongest of the two days counts
    }
    assert only(state) == [
        ("next_day", tuesday, True),
        ("after_off", monday, False),
        ("off_advisory", monday, False),
        ("off_warning", monday, True),
    ]


def test_a_holiday_monday_and_the_longer_breaks() -> None:
    state = State("VT")
    a = state.district(1)
    # Martin Luther King Jr. Day 2025: Friday's closing is asked of Tuesday, four days on.
    state.calls[a] = {date(2025, 1, 17): "C", date(2025, 3, 5): "M"}
    state.classes = {(a, date(2025, 1, 17)): WARNING}
    assert only(state) == [("after_off", date(2025, 1, 21), False)]
    # A holiday Monday's own alert is one of the days off, and Friday was held.
    state.calls[a] = {date(2025, 3, 5): "M", date(2025, 1, 21): "C"}
    state.classes = {(a, date(2025, 1, 20)): ADVISORY}
    assert only(state) == [("off_advisory", date(2025, 1, 21), True)]
    # The first day back from the winter break or Thanksgiving week is no row.
    state.classes = {(a, date(2025, 1, 1)): WARNING, (a, date(2024, 11, 30)): WARNING}
    assert only(state) == []


def test_the_days_that_are_no_row() -> None:
    friday, monday = date(2025, 1, 10), date(2025, 1, 13)
    state = State("VT")
    a = state.district(1)
    held, off = {date(2024, 12, 3): "M"}, {(a, monday - ONE_DAY): ADVISORY}
    state.calls[a], state.classes = held, off
    assert only(state) == [("off_advisory", monday, False)]
    for calls, classes in (
        (held, off | {(a, monday): ADVISORY}),  # the day has an alert of its own
        (held | {friday: "C"}, off),  # closed on Friday with no alert
        (held | {monday - ONE_DAY: "C"}, off),  # the file says no school on the day off
        (held, {(a, monday - ONE_DAY): COLD}),
        (held, {(a, monday - ONE_DAY): int(WeatherClass.LAKE_SNOW)}),
        (held, {(a, monday - ONE_DAY): int(WeatherClass.TROPICAL)}),
        (held, off | {(a, monday - 2 * ONE_DAY): COLD}),  # the stronger class is the cold
    ):
        state.calls[a], state.classes = calls, classes
        assert only(state) == [], (calls, classes)


def test_the_season_and_the_pandemic_months_bound_the_rows() -> None:
    state = State("VT")
    a = state.district(1)
    for monday, kept in (
        (date(2020, 2, 24), True),
        (date(2020, 3, 2), False),
        (date(2021, 5, 10), False),
        (date(2021, 10, 25), True),
        (date(2017, 5, 22), True),
        (date(2017, 6, 5), False),
        (date(2017, 10, 2), False),  # its Friday is in September, as for the day after
        (date(2015, 1, 12), False),
        (date(2026, 11, 9), False),
    ):
        state.calls[a] = {monday + timedelta(days=2): "M", monday - timedelta(days=3): "M"}
        state.classes = {(a, monday - ONE_DAY): ADVISORY}
        assert bool(only(state)) is kept, monday


def test_a_day_an_alert_left_and_a_silent_year_are_left_out_and_counted() -> None:
    monday = date(2025, 1, 13)
    state = State("VT")
    a, b, c = (state.district(n) for n in range(1, 4))
    # c's only row of the year is the day itself: whether the file holds the year is told by it.
    state.calls = {a: {date(2024, 12, 3): "C"}, b: {date(2023, 12, 4): "C"}, c: {monday: "C"}}
    state.classes = {(leaid, monday - ONE_DAY): ADVISORY for leaid in (a, b, c)}
    state.left = {(a, monday)}
    found = rows_of(state.calls, state.history(), ALL, LIMITS)
    assert (found.rows, found.alert_left, found.silent_year) == ((), 1, 2)


# --- the second count, by other code --------------------------------------------------------------


EASTER = {
    d.year: d
    for d in (
        date(2014, 4, 20), date(2015, 4, 5), date(2016, 3, 27), date(2017, 4, 16),
        date(2018, 4, 1), date(2019, 4, 21), date(2020, 4, 12), date(2021, 4, 4),
        date(2022, 4, 17), date(2023, 4, 9), date(2024, 3, 31), date(2025, 4, 20),
        date(2026, 4, 5), date(2027, 3, 28),
    )
}  # fmt: skip


def _holidays(year: int) -> set[date]:
    """The days most Missouri districts have off in one calendar year, from the docs' words."""
    january = [date(year, 1, n) for n in range(1, 32)]
    february = [date(year, 2, n) for n in range(1, 29)]
    november = [date(year, 11, n) for n in range(1, 31)]
    thursday = [day for day in november if day.strftime("%a") == "Thu"][3]
    off = {date(year, 12, n) for n in range(20, 32)} | {january[0], january[1]}
    off |= {[day for day in days if day.strftime("%a") == "Mon"][2] for days in (january, february)}
    off |= {thursday + timedelta(days=n) for n in (-3, -2, -1, 0, 1)}
    return off | {EASTER[year] - timedelta(days=2), EASTER[year] + timedelta(days=1)}


def plain_count(  # noqa: PLR0912 - the docs' tests, one after another
    calls: Mapping[str, Mapping[date, str]],
    classes: Mapping[tuple[str, date], int],
    left: set[tuple[str, date]],
    seasons: range | list[int],
) -> tuple[dict[str, list[tuple[str, date, bool]]], int, int]:
    """The rows from the docs' words alone: every district on every date, one after another. It
    shares no code with the module."""
    holidays = {day for year in range(2014, 2028) for day in _holidays(year)}
    found: dict[str, list[tuple[str, date, bool]]] = defaultdict(list)
    counts = Counter[str]()
    by_district: dict[str, dict[date, int]] = defaultdict(dict)
    for (leaid, day), klass in classes.items():
        by_district[leaid][day] = klass
    for season in seasons:
        first, last = date(season, 10, 1), date(season + 1, 5, 31)
        dates = [first + timedelta(days=n) for n in range((last - first).days + 1)]
        school = [day for day in dates if day.isoweekday() < 6 and day not in holidays]
        for before, day in pairwise(school):
            if (day - before).days > 4 or date(2020, 2, 29) < day < date(2021, 6, 1):
                continue
            off = [day - timedelta(days=n) for n in range(1, (day - before).days)]
            for leaid, days in calls.items():
                alerts = by_district[leaid]
                if day in alerts:
                    continue
                shut = [d for d in (before, *off) if days.get(d, "-") in "CH"]
                peak = max([alerts.get(d, 0) for d in off] or [0])
                if before in shut:
                    if alerts.get(before, 0) not in (1, 3, 4, 5, 6, 7):
                        continue
                    name = "after_off" if off else "next_day"
                elif shut or peak not in (1, 5, 6, 7):
                    continue
                else:
                    name = "off_advisory" if peak == 1 else "off_warning"
                year = [d for d in days if date(season, 7, 1) <= d <= date(season + 1, 6, 30)]
                if (leaid, day) in left:
                    counts["left"] += 1
                elif set(year) <= {day}:
                    counts["silent"] += 1
                else:
                    found[name].append((leaid, day, days.get(day, "-") in "CH"))
    return dict(found), counts["left"], counts["silent"]


def random_state(code: str, seed: int, districts: int = 60) -> State:
    """A made-up state of storms: alerts over runs of days, closings under and after them, alerts
    called off, silent years and odd calls."""
    rng = random.Random(seed)  # noqa: S311 - made-up days, not a secret
    state = State(code)
    leaids = [state.district(n) for n in range(1, districts + 1)]
    for season in (2015, 2018, 2019, 2020, 2024, 2025):
        silent = set(rng.sample(leaids, 6))
        for _ in range(30):
            start = date(season, 10, 1) + timedelta(days=rng.randrange(243))
            klass = rng.choice([1, 1, 1, 2, 3, 4, 5, 5, 6, 7])
            under = rng.sample(leaids, 25)
            for leaid in under:
                for n in range(rng.randrange(1, 4)):
                    day = start + timedelta(days=n)
                    state.classes[leaid, day] = klass
                    if leaid not in silent and rng.random() < 0.6:
                        state.calls[leaid][day] = rng.choice("CCCCHHSPMN")
                for n in range(3, 6):
                    day = start + timedelta(days=n)
                    if leaid not in silent and rng.random() < 0.3:
                        state.calls[leaid][day] = rng.choice("CCHSM")
                    if rng.random() < 0.1:
                        state.left.add((leaid, day))
    return state


@pytest.mark.parametrize("seed", [1, 2, 3])
def test_a_second_plain_count_by_other_code_gives_the_same_rows(seed: int) -> None:
    state = random_state("VT", seed)
    found = rows_of(state.calls, state.history(), ALL, LIMITS)
    plain, left, silent = plain_count(state.calls, state.classes, state.left, ALL)
    assert (found.alert_left, found.silent_year) == (left, silent)
    assert min(left, silent) > 0
    for question in QUESTIONS:
        ours = {(r.leaid, r.day, r.closed) for r in found.rows if r.question == question}
        assert len(ours) > 40, question
        assert ours == set(plain[question]), question
    assert len(found.rows) == sum(len(rows) for rows in plain.values())
    # And the score's change is the plain mean of each row's own.
    for question in QUESTIONS:
        rows = plain[question]
        each = [(0.36 - shut) ** 2 - (0.01 - shut) ** 2 for _, _, shut in rows]
        ours_of = change(len(rows), sum(shut for _, _, shut in rows), 36, 1)
        assert ours_of == pytest.approx(sum(each) / len(each), abs=1e-12)


# --- Missouri's numbers ---------------------------------------------------------------------------


def made_rows(closed: int, of: int, dates: int) -> list[Row]:
    return [
        Row("next_day", f"29{n:05d}", monday, monday + ONE_DAY, n < closed)
        for monday in MONDAYS[:dates]
        for n in range(of)
    ]


def test_a_number_is_set_only_with_the_floors_and_better_than_one_percent_held_out() -> None:
    level, checked = level_of(made_rows(10, 25, 5), LIMITS)
    assert (level.closed, level.days, level.dates, level.percent) == (50, 125, 5, 40)
    assert level.is_set
    assert len(checked.folds) == 5
    assert level.without_largest_date == Count(closed=40, days=100)
    assert not level_of(made_rows(10, 25, 4), LIMITS)[0].is_set  # four dates
    assert not level_of(made_rows(9, 19, 5), LIMITS)[0].is_set  # 95 district-days
    # One school year shut and four held: the share of the others is no better than 1%.
    swinging = made_rows(0, 25, 4) + [
        replace(row, closed=True) for row in made_rows(0, 25, 5)[100:]
    ]
    assert (swung := level_of(swinging, LIMITS)[0]).brier_held_out > swung.brier_floor
    assert not swung.is_set
    with pytest.raises(ValueError, match="one school year alone"):
        level_of(made_rows(10, 200, 1), LIMITS)


# --- the score ------------------------------------------------------------------------------------


def made_level(percent: int, *, is_set: bool = True) -> Level:
    return Level(
        closed=percent, days=100, dates=9, percent=percent, is_set=is_set, brier_floor=0.3,
        brier_held_out=0.2, log_floor=1.5, log_held_out=0.7,
        without_largest_date=Count(closed=1, days=2),
    )  # fmt: skip


RULE = Rule(
    docs="made up",
    limits=LIMITS,
    levels={
        "next_day": made_level(36),
        "after_off": made_level(16),
        "off_advisory": made_level(18),
        "off_warning": made_level(50),
    },
    missouri_files={},
)


def even(days: int, closed: int, dates: int) -> Tally:
    return Tally(((days, closed),) * dates)


def test_the_answers_worked_out_by_hand() -> None:
    level = made_level(36)
    # Half closed on every date: (0.36^2 - 0.01^2) - 2 x 0.35 x 0.5, and no draw differs.
    found = judge("next_day", level, {"WV": even(20, 10, 6), "NM": even(30, 9, 6)}, LIMITS)
    assert found.verdict == "yes"
    assert found.changes == pytest.approx({"WV": -0.2205, "NM": -0.0805})
    assert found.mean == pytest.approx(-0.1505)  # the same weight, 120 rows and 180
    assert (found.low, found.high) == pytest.approx((-0.1505, -0.1505))
    assert found.share == pytest.approx(0.4)
    assert found.weighed == ("NM", "WV")
    # One in ten closed: worse than 1%, and 26 points over.
    found = judge("next_day", level, {"WV": even(20, 2, 6)}, LIMITS)
    assert found.verdict == "no"
    assert found.mean == pytest.approx(0.0595)
    assert found.failed == (
        "the 90% range is not wholly below 0",
        "WV alone is above 0",
        "more than 10 points over the share that closed",
    )


def test_each_limit_alone_can_stop_a_pass() -> None:
    level = made_level(36)
    good = even(20, 10, 6)
    # One state above 0 with the two together well below.
    found = judge("next_day", level, {"WV": good, "NM": even(20, 3, 6)}, LIMITS)
    assert (found.verdict, found.failed) == ("no", ("NM alone is above 0",))
    # A state with too few rows adds no weight, and still stops it.
    found = judge("next_day", level, {"WV": good, "NM": even(3, 0, 2)}, LIMITS)
    assert (found.verdict, found.failed) == ("no", ("NM alone is above 0",))
    assert found.weighed == ("WV",)
    assert found.mean == pytest.approx(-0.2205)
    found = judge("next_day", level, {"WV": good, "NM": even(3, 3, 2)}, LIMITS)
    assert found.verdict == "yes"
    assert found.mean == pytest.approx(-0.2205)
    # Below 0, but one storm carries it: the range reaches 0.
    found = judge("next_day", level, {"WV": Tally(((100, 80), *((20, 0),) * 9))}, LIMITS)
    assert found.failed == ("the 90% range is not wholly below 0",)
    assert found.mean is not None
    assert found.high is not None
    assert found.mean < 0 <= found.high
    # Better than 1% on every date, but 11 points over: 50% said, 39% closed.
    found = judge("off_warning", made_level(50), {"WV": even(100, 39, 6)}, LIMITS)
    assert found.failed == ("more than 10 points over the share that closed",)
    assert judge("off_warning", made_level(50), {"WV": even(100, 40, 6)}, LIMITS).verdict == "yes"


def test_too_few_rows_are_never_a_pass() -> None:
    level = made_level(36)
    for few in (even(99, 90, 1), even(19, 19, 5), even(200, 150, 4), Tally(())):
        found = judge("next_day", level, {"WV": few}, LIMITS)
        assert (found.verdict, found.mean, found.changes) == ("not judged", None, None)
    assert judge("next_day", level, {"WV": even(20, 10, 5)}, LIMITS).verdict == "yes"
    unset = judge("next_day", made_level(36, is_set=False), {"WV": even(20, 10, 6)}, LIMITS)
    assert (unset.verdict, unset.mean) == ("not set", None)


def test_the_range_is_the_same_whatever_the_order_of_the_states() -> None:
    a, b = Tally(((30, 20), (10, 1), (40, 9), (5, 5), (60, 30))), even(20, 10, 6)
    one = drawn_range({"WV": a, "NM": b}, "next_day", 36, LIMITS)
    two = drawn_range({"NM": b, "WV": a}, "next_day", 36, LIMITS)
    assert one == pytest.approx(two, abs=1e-12)
    assert one[0] < change(145, 65, 36, 1) / 2 + change(120, 60, 36, 1) / 2 < one[1]


# --- the command ----------------------------------------------------------------------------------


@dataclass
class Bench:
    """The command with a made-up rule, a clock of its own and an empty receipt folder."""

    root: Path
    monkeypatch: pytest.MonkeyPatch
    capsys: pytest.CaptureFixture[str]
    more: tuple[str, ...] = ("--without-highs",)
    """The registered questions alone; ``test_state_test_high.py`` has the two added below them."""

    def at(self, day: date) -> None:
        now = datetime(day.year, day.month, day.day, 15, tzinfo=UTC)
        self.monkeypatch.setattr(after_storm, "clock", lambda: now)

    def rule(self, rule: Rule) -> Path:
        path = self.root / "state-test.json"
        path.write_bytes(rule_bytes(rule))
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        self.monkeypatch.setattr(after_storm, "RULE_PATH", path)
        self.monkeypatch.setattr(after_storm, "RULE_SHA256", digest)
        return path

    def run(self, *states: State | list[str]) -> tuple[int, str, str]:
        args = [
            arg
            for state in states
            for arg in (state.write(self.root) if isinstance(state, State) else state)
        ]
        code = main(["predict", "state-test", *args, *self.more])
        said = self.capsys.readouterr()
        return code, said.out, said.err

    def receipts(self) -> list[Any]:
        folder = after_storm.RECEIPTS
        return [json.loads(path.read_text("utf-8")) for path in sorted(folder.glob("*.json"))]


@pytest.fixture
def bench(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> Bench:
    found = Bench(tmp_path, monkeypatch, capsys)
    monkeypatch.setattr(after_storm, "RECEIPTS", tmp_path / "receipts")
    found.rule(RULE)
    found.at(date(2027, 1, 19))
    return found


def known_answers() -> tuple[State, State]:
    """Two states whose answers are known: ``next_day`` passes, ``after_off`` fails,
    ``off_warning`` has too few rows, and ``off_advisory`` has rows an alert left."""
    west, south = State("WV"), State("NM")
    for state, closed in ((west, 20), (south, 14)):
        storms(state, "next_day", closed)
        storms(state, "after_off", 1, first=101)
        storms(state, "off_advisory", 20, first=201)
        storms(state, "off_warning", 9, of=9, first=301)
        # On these the alert was called off by 9 PM: with them NM alone would be above 0.
        for monday in MONDAYS:
            for n in range(30):
                leaid = state.district(401 + n)
                state.calls[leaid][monday + timedelta(days=30)] = "M"
                state.classes[leaid, monday - ONE_DAY] = ADVISORY
                state.left.add((leaid, monday))
    return west, south


def test_the_test_end_to_end_on_two_made_up_states(bench: Bench) -> None:
    code, out, err = bench.run(*known_answers())
    assert (code, err) == (0, "")
    said = out.splitlines()
    assert said[0] == (
        "predict state-test: NM: 180 days left out whose own alert was called off by 9 PM,"
        " 0 of a school year the file is silent on"
    )
    assert (
        "  next_day, WV: 240 district-days on 6 dates, 120 closed (2016-17 20 of 40,"
        " 2017-18 20 of 40, 2018-19 20 of 40, 2021-22 20 of 40, 2022-23 20 of 40,"
        " 2023-24 20 of 40)"
    ) in said
    # 0.1295 - 0.7 x 0.35 and 0.1295 - 0.7 x 0.5; 0.0255 - 0.3 x 0.025; 0.0323 - 0.34 x 0.5.
    assert (
        "predict state-test: next_day: YES: 36% against 1%, on NM and WV: change -0.1680"
        " (90% range -0.1680 to -0.1680); 42.5% closed"
    ) in said
    assert (
        "predict state-test: after_off: NO: 16% against 1%, on NM and WV: change +0.0180"
        " (90% range +0.0180 to +0.0180); 2.5% closed; missed: the 90% range is not wholly below"
        " 0; NM alone is above 0; WV alone is above 0; more than 10 points over the share that"
        " closed"
    ) in said
    assert (
        "predict state-test: off_advisory: YES: 18% against 1%, on NM and WV: change -0.1377"
        " (90% range -0.1377 to -0.1377); 50.0% closed"
    ) in said
    # Too few rows: how many closed is not said and not kept.
    assert "predict state-test: off_warning: NOT JUDGED: 50%" in said
    assert "  off_warning, WV: 54 district-days on 6 dates (2016-17 9, 2017-18 9, 2018-19 9," in out
    # Never a district or a date.
    assert not [leaid for state in known_answers() for leaid in state.calls if leaid in out]
    assert not [monday for monday in MONDAYS if f"{monday}" in out]

    (kept,) = bench.receipts()
    assert {name: one["verdict"] for name, one in kept["questions"].items()} == {
        "next_day": "yes", "after_off": "no", "off_advisory": "yes", "off_warning": "not judged",
    }  # fmt: skip
    assert kept["questions"]["off_warning"]["states"]["WV"] == {"days": 54, "dates": 6}
    assert kept["questions"]["next_day"]["states"]["NM"]["closed"] == 84
    days = (bench.root / "WV" / "days.csv").read_bytes()
    assert kept["states"]["WV"]["sha256"]["days"] == hashlib.sha256(days).hexdigest()
    assert kept["rule_sha256"] == after_storm.RULE_SHA256


def test_a_second_run_is_refused(bench: Bench) -> None:
    west, south = known_answers()
    assert bench.run(west, south)[0] == 0
    before = bench.receipts()
    # The same files again.
    code, out, err = bench.run(west, south)
    assert (code, out) == (1, "")
    assert "was scored before, and no state is scored twice" in err
    # A day file changed by one row is the same state still.
    bench.at(date(2027, 2, 1))
    south.calls[south.district(1)][date(2025, 2, 3)] = "C"
    code, out, err = bench.run(south)
    assert (code, out) == (1, "")
    assert "NM was scored before" in err
    # Another state's file asks only what was not judged.
    other = State("VT")
    storms(other, "next_day", 0)
    storms(other, "off_warning", 30, first=101)
    code, out, err = bench.run(other)
    assert (code, err) == (0, "")
    assert "next_day: JUDGED BEFORE" in out
    assert "next_day, VT" not in out
    assert "off_warning: YES" in out
    assert len(bench.receipts()) == 2
    assert before[0] in bench.receipts()
    # Then nothing is left to ask.
    storms(last := State("WY"), "off_warning", 30)
    code, out, err = bench.run(last)
    assert (code, out) == (1, "")
    assert "every question was judged before" in err


def test_a_file_with_too_few_rows_is_not_scored_again_either(bench: Bench) -> None:
    bench.at(date(2027, 1, 26))
    storms(few := State("WV"), "next_day", 5, of=10)
    code, out, _ = bench.run(few)
    assert code == 0
    assert out.count("NOT JUDGED") == 4
    assert " closed" not in out
    code, out, err = bench.run(few)
    assert (code, out) == (1, "")
    assert "WV: this day file was scored before" in err
    # With the second state's file the same questions are still open.
    storms(south := State("NM"), "next_day", 20)
    assert "next_day: YES" in bench.run(south)[1]


def test_a_changed_rule_file_is_refused(bench: Bench) -> None:
    states = known_answers()
    path = bench.rule(RULE)
    path.write_bytes(
        path.read_bytes().replace(b'"most_points_over": 10', b'"most_points_over": 40')
    )
    code, out, err = bench.run(*states)
    assert (code, out) == (1, "")
    assert "changed after it was frozen" in err
    path.unlink()
    assert "does not read" in bench.run(*states)[2]
    assert not bench.receipts()


@pytest.mark.parametrize("state", ["MO", "ND", "IL", "OH", "RI", "KY", "NY"])
def test_a_state_read_before_the_rule_is_refused_before_its_file_is_opened(
    bench: Bench, state: str
) -> None:
    bench.at(date(2027, 2, 1))
    nowhere = str(bench.root / "none")
    code, out, err = bench.run(["--state", state, "--days", nowhere, "--weather", nowhere])
    assert (code, out) == (1, "")
    assert "its file was read before the rule" in err


def test_the_days_it_may_run_on(bench: Bench) -> None:
    west, south = known_answers()
    for day in (date(2027, 1, 11), date(2027, 1, 25)):
        bench.at(day)
        for alone in ((west,), (west, State("VT"))):
            assert "before Jan 26 it needs both NM and WV" in bench.run(*alone)[2]
    bench.at(date(2027, 4, 1))
    assert "the test closed on Mar 31" in bench.run(west, south)[2]
    bench.at(date(2027, 3, 31))
    assert "a state is named twice" in bench.run(west, west)[2]
    assert "each --state needs its own" in bench.run(west, ["--state", "NM"])[2]
    assert not bench.receipts()
    assert bench.run(west)[0] == 0


def _edited(old: str, new: str) -> Callable[[Path], None]:
    def edit(folder: Path) -> None:
        text = (folder / "days.csv").read_text("utf-8")
        assert old in text
        (folder / "days.csv").write_text(text.replace(old, new, 1), "utf-8")

    return edit


def _moved(name: str) -> Callable[[Path], None]:
    def edit(folder: Path) -> None:
        pl.read_parquet(folder / name).head(3).write_parquet(folder / name)

    return edit


def _kept(**changes: object) -> Callable[[Path], None]:
    def edit(folder: Path) -> None:
        kept = json.loads((folder / "history.json").read_text("utf-8"))
        (folder / "history.json").write_text(json.dumps(kept | changes), "utf-8")

    return edit


@pytest.mark.parametrize(
    ("edit", "match"),
    [
        (_edited("leaid,date", "id,date"), "first line is not Missouri's columns"),
        (_edited("5400001,", "3500001,"), "line 2 of the day file names no district of the state"),
        (_edited("2017-01-09,C", "2017-01-09,X"), "a call Missouri's record does not know"),
        (_edited("2017-01-09,C", "1/9/2017,C"), "has no date"),
        (_edited("2017-01-09,C,W,1", "2017-01-09,C"), "has not five cells"),
        (_edited("5400001,2017-01-10", "5400001,2017-01-09"), "a second time"),
        (_moved("weather.parquet"), "changed since"),
        (_moved("weather-off.parquet"), "changed since"),
        (_moved("weather-left.parquet"), "changed since"),
        (_kept(state="VA"), "not this state's"),
        (_kept(first_ends=False), "make the alert history again with --first-ends"),
        (lambda folder: (folder / "weather-left.parquet").unlink(), "does not read"),
        (lambda folder: (folder / "days.csv").unlink(), "day file does not read"),
    ],
)
def test_a_file_that_is_not_what_it_must_be_is_refused_and_leaves_no_receipt(
    bench: Bench, edit: Callable[[Path], None], match: str
) -> None:
    west, south = known_answers()
    args = [west.write(bench.root), south.write(bench.root)]
    edit(bench.root / "WV")
    code, out, err = bench.run(*args)
    assert (code, out) == (1, "")
    assert match in err
    assert not bench.receipts()
    # Put right, it is scored: nothing was seen.
    assert bench.run(west, south)[0] == 0


def test_a_history_made_as_the_test_was_signed_is_taken(bench: Bench) -> None:
    west, south = known_answers()
    args = [west.write(bench.root), south.write(bench.root)]
    for state in ("WV", "NM"):
        _kept(first_ends=True)(bench.root / state)
    assert bench.run(*args)[0] == 0


def test_a_day_file_whose_districts_are_not_the_history_s_is_refused(bench: Bench) -> None:
    west, south = known_answers()
    west.calls = {str(int(leaid) + 50000): days for leaid, days in west.calls.items()}
    assert "most districts of the day file are not in the history" in bench.run(west, south)[2]
    assert not bench.receipts()


def test_no_result_is_said_when_its_receipt_cannot_be_kept(bench: Bench) -> None:
    (bench.root / "receipts").write_text("a file where the folder goes", "utf-8")
    code, out, err = bench.run(*known_answers())
    assert (code, out) == (1, "")
    assert "nothing was scored" in err


def test_a_receipt_that_does_not_read_stops_every_run(bench: Bench) -> None:
    after_storm.RECEIPTS.mkdir()
    (after_storm.RECEIPTS / "WV.json").write_text("{}", "utf-8")
    code, out, err = bench.run(*known_answers())
    assert (code, out) == (1, "")
    assert "the receipt WV.json does not read" in err


def test_the_receipts_lie_outside_the_repository() -> None:
    assert not after_storm.RECEIPTS.is_relative_to(PIPELINE_ROOT.parent)
    assert Before() == after_storm.read_receipts(after_storm.RECEIPTS / "none")


# --- the frozen file ------------------------------------------------------------------------------

DOCS = PIPELINE_ROOT.parent / "docs" / "predict.md"
REGISTERED = "8fcaa134cc90040e5d4516a2b2097fd2ab00334d3564b7e791d8da91c7246d4e"
"""The rule's words as they were committed before anything was counted."""


def test_the_frozen_file_holds_the_rule_s_limits_and_missouri_s_numbers() -> None:
    rule = after_storm.read_rule(after_storm.RULE_PATH, after_storm.RULE_SHA256)
    assert rule.limits == LIMITS
    assert tuple(rule.levels) == QUESTIONS
    assert all(level.is_set for level in rule.levels.values())
    for level in rule.levels.values():
        assert level.percent == round(100 * level.closed / level.days)
        assert level.brier_held_out < level.brier_floor
        assert level.log_held_out < level.log_floor
    # The record's own next days off agree with the day after's count in the docs, 559 and 290.
    assert (rule.levels["after_off"].days, rule.levels["after_off"].closed) == (849, 140)


def test_the_docs_say_the_rule_as_it_was_registered_and_the_numbers_of_the_file() -> None:
    text = DOCS.read_text("utf-8")
    start = text.index("### No alert, right after a storm: the test on other states' files")
    last = "it is no part of this test."
    end = text.index(last, start) + len(last)
    assert hashlib.sha256(text[start:end].encode()).hexdigest() == REGISTERED
    after = text[end : text.index("\n## ", end)]
    rule = after_storm.read_rule(after_storm.RULE_PATH, after_storm.RULE_SHA256)
    for name, level in rule.levels.items():
        rest = level.without_largest_date
        share = 100 * level.closed / level.days
        row = (
            f"| `{name}` | {level.days:,} | {level.dates} | {level.closed:,} | {share:.1f}% |"
            f" **{level.percent}%** | {level.brier_floor:.4f} / {level.brier_held_out:.4f} |"
            f" {level.log_floor:.4f} / {level.log_held_out:.4f} |"
            f" {rest.closed:,} of {rest.days:,} ({100 * rest.closed / rest.days:.1f}%) |"
        )
        assert row in after, row
    assert after_storm.RULE_SHA256 in after


def test_missouri_s_numbers_are_counted_from_its_committed_record(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """The count reads the real record beside a made-up alert history (a warning every Tuesday and
    Friday, an alert every Sunday), so it differs from the frozen file, and ``--check`` says so."""
    state = State("MO")
    record = state_records.load().states["mo"]
    calls = day_after.read_calls(state_records.read_derived(record, record.derived[0].name))
    for season in (2016, 2017, 2018, 2024, 2025):
        for n in range(150):
            day = date(season, 11, 1) + timedelta(days=n)
            klass = {1: WARNING, 4: WARNING, 6: (ADVISORY, ICE)[n // 7 % 2]}.get(day.weekday())
            if klass is not None:
                state.classes |= {(leaid, day): klass for leaid in sorted(calls)[:80]}
    weather = state.write(tmp_path)[-1]
    out = tmp_path / "rule.json"
    args = ["predict", "state-test-levels", "--weather", weather, "--out", str(out)]
    assert main(args) == 0
    said = capsys.readouterr().out
    assert [name for name in QUESTIONS if f"\n  {name}: " in said] == list(QUESTIONS)
    assert not [leaid for leaid in calls if leaid in said]
    made = Rule.model_validate_json(out.read_bytes())
    assert made.limits == LIMITS
    assert rule_bytes(made) == out.read_bytes()
    assert hashlib.sha256(out.read_bytes()).hexdigest() != after_storm.RULE_SHA256
    assert main([*args[:-2], "--check"]) == 1
    assert "the frozen rule file differs from the count" in capsys.readouterr().err
    # Another state's history is not Missouri's.
    kept = json.loads(Path(weather).with_name("history.json").read_text("utf-8"))
    Path(weather).with_name("history.json").write_text(json.dumps(kept | {"state": "WV"}), "utf-8")
    assert main(args) == 1
    assert "not this state's" in capsys.readouterr().err


def test_no_pass_reads_the_test() -> None:
    """The numbers are for a ruling: nothing that serves, learns or publishes may import them."""
    readers = [
        path.relative_to(PIPELINE_ROOT).as_posix()
        for path in sorted((PIPELINE_ROOT / "snowlight").rglob("*.py"))
        if "after_storm" in path.read_text("utf-8")
        and path.name != "after_storm.py"
        and "flights" not in (path.stem, path.parent.name)  # its own words for a day after a storm
    ]
    assert readers == [
        "snowlight/predict/cli.py",
        "snowlight/predict/state_highs.py",
        "snowlight/predict/state_history.py",
        "snowlight/predict/state_test_high.py",
    ]
    cli = (PIPELINE_ROOT / "snowlight" / "predict" / "cli.py").read_text("utf-8")
    assert cli.count("after_storm") == 2  # its import and its place among the commands
