"""What a school did on a day its status went dark before midnight, and its readers.

Every timeline, read and label here is made up for the tests (SYNTHETIC)."""

import random
from collections.abc import Mapping, Sequence
from datetime import date, time, timedelta
from pathlib import Path
from typing import Any, Final

import pytest

from predict import world
from predict.test_learn import (
    CFG,
    DAY,
    MONDAY,
    SHORT,
    WHOLE,
    built,
    label,
    morning_of,
    snapshots_for,
)
from predict.test_live_read import RULE, ReadingSource, coverage_kc
from snowlight.competitor import truth
from snowlight.predict import day_status, learn, live_labels
from snowlight.predict.day_status import FIRST_READING
from snowlight.predict.labels import LitStatus
from snowlight.predict.live_labels import Lit, lit_of
from snowlight.predict.live_read import Label, _Storms, read_day, read_new_days
from snowlight.predict.record import morning_end, shown_of
from snowlight.predict.serve import morning_minute
from snowlight.predict.situations import WeatherClass, Window
from snowlight.schemas.live import DayTimeline
from snowlight.schemas.vocab import SHIFTED, Reason, Status

LABELS = CFG.labels
SNOW = Reason.WINTER_STORM
CLOSED, REMOTE, DELAYED = Status.CLOSED, Status.REMOTE, Status.DELAYED
EARLY = Status.EARLY_DISMISSAL
NOW: Final = world.utc("2026-01-08T06:00:00")
"""The 5th and the 6th are over everywhere, the 7th is not."""

type Changes = Sequence[tuple[str, Status | None]]


def minute(clock: str) -> int:
    """``09:30`` as the minute of the day."""
    hours, minutes = clock.split(":")
    return int(hours) * 60 + int(minutes)


def timeline(schools: Mapping[int, Changes], day: date = DAY) -> DayTimeline:
    """SYNTHETIC: a finished day of these schools' changes, all for snow."""
    listed = sorted(schools)
    flat = [change for school in listed for change in schools[school]]
    shifted = [status for _, status in flat if status in SHIFTED]
    return DayTimeline.model_validate(
        {
            "schema_version": 1,
            "day": day,
            "generated_at": world.utc("2026-01-07T12:00:00"),
            "directory": world.STAMP,
            "content_sha256": None,
            "final": True,
            "gaps": tuple(s - (listed[i - 1] + 1 if i else 0) for i, s in enumerate(listed)),
            "counts": tuple(len(schools[s]) for s in listed),
            "minutes": tuple(minute(clock) for clock, _ in flat),
            "statuses": tuple(status for _, status in flat),
            "reasons": tuple(None if status is None else SNOW for _, status in flat),
            "shifts": tuple(120 if s is DELAYED else None for s in shifted),
            "clocks": (None,) * len(shifted),
        }
    )


CASES: Final[dict[str, tuple[Changes, Status | None]]] = {
    "dark at 9:29 is taken back": ([("06:00", CLOSED), ("09:29", None)], None),
    "dark at 9:30 is kept": ([("06:00", CLOSED), ("09:30", None)], CLOSED),
    "dark at 9:31 is kept": ([("06:00", CLOSED), ("09:31", None)], CLOSED),
    "lit at 9:29 is showing at 9:30": ([("09:29", CLOSED), ("11:00", None)], CLOSED),
    "lit at 9:30 was not showing yet": ([("09:30", CLOSED), ("11:00", None)], None),
    "the next day's line, shown for five minutes": ([("22:01", CLOSED), ("22:06", None)], None),
    "first lit at 5 PM, then dark": ([("17:00", CLOSED), ("18:20", None)], None),
    "dark before 9:30, lit again late, dark": (
        [("00:00", CLOSED), ("05:26", None), ("17:01", CLOSED), ("18:21", None)], None,
    ),
    "early dismissal, then closed, then dark": (
        [("10:56", EARLY), ("13:20", CLOSED), ("14:20", None)], None,
    ),
    "a delay that became a closing, then dark": (
        [("05:40", DELAYED), ("10:26", CLOSED), ("19:06", None)], CLOSED,
    ),
    "a delay, then dark": ([("05:40", DELAYED), ("12:00", None)], DELAYED),
    "dark, lit again, dark": (
        [("05:00", CLOSED), ("06:00", None), ("06:10", REMOTE), ("11:00", None)], REMOTE,
    ),
    "dark over 9:30, lit again, dark": (
        [("05:00", CLOSED), ("09:10", None), ("09:40", CLOSED), ("11:00", None)], None,
    ),
    "lit to the end": ([("05:00", CLOSED), ("09:10", None), ("17:00", DELAYED)], DELAYED),
}  # fmt: skip


@pytest.mark.parametrize("name", CASES)
def test_a_school_that_goes_dark_keeps_what_it_showed_only_if_it_showed_it_at_9_30(
    name: str,
) -> None:
    changes, did = CASES[name]
    day = timeline({3: changes})
    lit = lit_of(day, LABELS)
    shown = truth.last_shown(day, LABELS)
    if did is None:
        assert lit == Lit({}, frozenset({3}))
        assert shown == {}
    else:
        assert lit == Lit({3: LitStatus(did, SNOW)}, frozenset())
        assert shown == {3: truth.Shown(did, int(SNOW))}


def generated(seed: int) -> DayTimeline:
    """SYNTHETIC: every school with a run of its own, half of the changes near 09:30."""
    rng = random.Random(seed)  # noqa: S311 - a test's made-up runs
    schools: dict[int, list[tuple[str, Status | None]]] = {}
    for school in range(len(world.SCHOOLS)):
        minutes = sorted(
            rng.randrange(560, 581) if rng.random() < 0.5 else rng.randrange(0, 1440)
            for _ in range(rng.randrange(1, 7))
        )
        run: list[tuple[str, Status | None]] = []
        for at in minutes:
            last = run[-1][1] if run else None
            options = [s for s in (CLOSED, REMOTE, DELAYED, EARLY, None) if s is not last]
            run.append((f"{at // 60}:{at % 60:02d}", rng.choice(options)))
        schools[school] = run
    return timeline(schools)


def disagreements(days: Sequence[DayTimeline]) -> int:
    """The schools the labels' reader and the boards' reader do not read alike."""
    found = 0
    for day in days:
        lit, shown = lit_of(day, LABELS), truth.last_shown(day, LABELS)
        schools = set(day.schools())
        assert schools == set(lit.statuses) | lit.retracted
        for school in schools:
            mine, theirs = lit.statuses.get(school), shown.get(school)
            found += (None if mine is None else (mine.status, mine.reason)) != (
                None if theirs is None else (theirs.status, theirs.reason)
            )
    return found


def test_the_labels_and_the_boards_read_every_school_alike(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    days = [generated(seed) for seed in range(200)]
    assert disagreements(days) == 0
    # They are kept alike by reading through one function. Either reader alone on the first
    # rule (every dark last change is a status taken back) is told from the other here.
    rule = day_status.last_statuses

    def first(day: DayTimeline, settings: Any, _reading: int = FIRST_READING) -> Any:
        return rule(day, settings, FIRST_READING)

    for module in (live_labels, truth):
        with monkeypatch.context() as patch:
            patch.setattr(module, "last_statuses", first)
            assert disagreements(days) > 100


def test_a_kept_status_is_one_the_record_s_9_30_view_shows_and_none_else() -> None:
    # The morning record's own reading of 09:30 (record.shown_of) decides alike: a school is
    # taken back exactly when it ends the day dark and that view does not hold it.
    for day in (generated(seed) for seed in range(200, 260)):
        at_end, morning = shown_of(day), shown_of(day, morning_end(LABELS))
        lit = lit_of(day, LABELS)
        assert lit.retracted == set(day.schools()) - at_end.keys() - morning.keys()
        assert all(lit.statuses[s].status is found.status for s, found in at_end.items())


def test_the_minute_comes_from_the_labels_read_window_alone() -> None:
    assert morning_minute(LABELS) == morning_end(LABELS) == minute("09:30")
    source = Path(day_status.__file__).read_text(encoding="utf-8")
    code = source.split('"""', 2)[2]
    assert "570" not in code
    assert "time(" not in code
    # Moved in the settings, it moves in both readers.
    late = LABELS.model_copy(update={"read_until": time(10, 0)})
    early = LABELS.model_copy(update={"read_until": time(8, 45)})
    day = timeline(
        {
            0: [("06:00", CLOSED), ("09:45", None)],
            1: [("09:00", CLOSED), ("12:00", None)],
            2: [("08:40", CLOSED), ("12:00", None)],
        }
    )
    for settings, kept in ((LABELS, {0, 1, 2}), (late, {1, 2}), (early, {0, 2})):
        assert set(lit_of(day, settings).statuses) == kept
        assert set(truth.last_shown(day, settings)) == kept


# --- the labels -----------------------------------------------------------------------------------

GONE: Final[Changes] = [("05:00", CLOSED), ("10:55", None)]
"""SYNTHETIC: closed from 5 AM, the line gone at 10:55."""


def test_a_district_whose_lines_went_at_10_55_is_labeled_closed() -> None:
    lit = lit_of(timeline({0: GONE, 1: GONE}), LABELS)
    found = label(morning_of({"tv": [WHOLE]}), lit=lit)
    assert found["2900001"] == ("no_school", None)
    # Half its market had no school: the dark districts of the storm are unknown, not open.
    assert found["2900002"] == ("unknown", "absent_in_storm")


def test_a_district_with_one_school_taken_back_stays_unknown() -> None:
    # One school's line was gone at 7 AM (taken back), the other's at 11.
    lit = lit_of(timeline({0: [("05:00", CLOSED), ("07:00", None)], 1: GONE}), LABELS)
    assert lit.retracted == {0}
    assert label(morning_of({"tv": [WHOLE]}), lit=lit)["2900001"] == ("unknown", "retracted")


def test_a_closing_with_no_reason_on_a_day_with_no_alert_stays_unknown_in_the_labels() -> None:
    day = timeline({0: GONE, 1: GONE})
    unnamed = day.model_copy(update={"reasons": (None,) * 4})
    lit = lit_of(unnamed, LABELS)
    assert lit.statuses[0] == LitStatus(CLOSED, None)
    quiet = label(morning_of({"tv": [WHOLE]}), WeatherClass.NONE, lit)
    assert quiet["2900001"][0] == "unknown"
    # The boards count it: a closing that names no reason is a winter one there.
    assert truth.last_shown(unnamed, LABELS)[0].winter


# --- the read labels: the three places ------------------------------------------------------------


def test_the_read_labels_keep_a_line_gone_after_9_30_in_all_three_places(tmp_path: Path) -> None:
    monday = timeline({0: GONE, 1: GONE}, MONDAY)
    tuesday = timeline({2: GONE, 3: GONE})
    directory = learn.directory_of(built())
    folder = tmp_path / "reads"
    read_new_days(
        folder, ReadingSource({DAY: tuesday, MONDAY: monday}), directory=directory,
        coverage=coverage_kc(), snapshots={**snapshots_for(DAY), **snapshots_for(MONDAY)},
        config=SHORT, now=NOW,
    )  # fmt: skip
    found = read_day(folder, DAY)
    assert found is not None
    rows = {row.district: row for row in found.rows}
    # The day's own label.
    assert (rows["2900002"].label, rows["2900002"].why) == (Label.NO_SCHOOL, None)
    # The day before's map: who follows a closing.
    assert {row.district for row in found.rows if row.after} == {"2900001"}
    # The past days' maps, which decide the closing-size days that prove a list.
    weather = SHORT.weather
    storms = _Storms(
        snapshots_for(MONDAY), directory,
        Window(weather.window_from, weather.window_until, weather.snapshot_hour),
        timedelta(minutes=SHORT.learn.snapshot_slack_minutes), settings=RULE.labels,
        timeline=lambda _when: monday,
    )  # fmt: skip
    assert storms(MONDAY) == {"2900001"}
