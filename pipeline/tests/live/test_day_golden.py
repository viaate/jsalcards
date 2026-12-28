"""The contract golden file ``golden/day_statuses.json``: what a school did on a day, by the rule
of :mod:`snowlight.predict.day_status`, for the iPhone app's own port of that rule
(``ios/SnowlightCore/Sources/SnowlightCore/Files/DayFile.swift``: the game Call it settles a pick
by the day's file). ``ios/tools/sync-fixtures.mjs`` copies it byte for byte and the app's tests read
every entry of it.

Every school, change and day here is made up (SYNTHETIC). Each entry gives the day file the live
run's own writer makes of changes on the school's own clock
(:func:`snowlight.live.history.timeline`), and what
:func:`~snowlight.predict.day_status.last_statuses` says of each school in it: its status, or null
for one that was taken back.

Set SNOWLIGHT_WRITE_GOLDEN=1 to write it again after a deliberate change.
"""

import json
import os
import random
from collections.abc import Mapping, Sequence
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, Final
from zoneinfo import ZoneInfo

from live.world import ALPHA, EASTERN, PACIFIC, directory
from snowlight.live.history import Change, Event, Shown, timeline
from snowlight.predict.config import PredictConfig
from snowlight.predict.day_status import last_statuses
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.vocab import Reason, Status

GOLDEN: Final = Path(__file__).parent / "golden" / "day_statuses.json"
WORLD: Final = directory()
STAMP: Final = DirectoryStamp(generated_on=date(2026, 10, 14), schools=11, districts=6)
A, B, WEST, EAST = ALPHA[0], ALPHA[1], PACIFIC, EASTERN
TUESDAY: Final = "2027-01-12"
LABELS: Final = PredictConfig.load().labels

CLOSED: Final = Shown(int(Status.CLOSED), int(Reason.WINTER_STORM), None, None)
REMOTE: Final = Shown(int(Status.REMOTE), int(Reason.WINTER_STORM), None, None)
LATE: Final = Shown(int(Status.DELAYED), int(Reason.ICE), 120, None)
EARLY: Final = Shown(int(Status.EARLY_DISMISSAL), int(Reason.WINTER_STORM), None, 780)

type Step = tuple[str, Shown | None]
"""When a change was shown on the school's own clock, and what from then on (none: taken back)."""


def on(day: str, *steps: Step) -> list[Step]:
    """Steps of one day, by their times alone."""
    return [(f"{day}T{clock}", shown) for clock, shown in steps]


EVENING: Final = ("2027-01-11T19:00", CLOSED)
NAMED: Final[dict[str, tuple[str, Mapping[str, Sequence[Step]]]]] = {
    "up at 9:29 and gone": (TUESDAY, {A: on(TUESDAY, ("05:40", CLOSED), ("09:29", None))}),
    "up at 9:30 and gone at 9:30": (TUESDAY, {A: on(TUESDAY, ("05:40", CLOSED), ("09:30", None))}),
    "up at 9:30 and gone at 10:40": (TUESDAY, {A: on(TUESDAY, ("05:40", CLOSED), ("10:40", None))}),
    "remote and gone at 10:40": (TUESDAY, {A: on(TUESDAY, ("05:40", REMOTE), ("10:40", None))}),
    "a late start in its place": (TUESDAY, {A: on(TUESDAY, ("05:40", CLOSED), ("07:10", LATE))}),
    "a late start in its place, gone at noon": (
        TUESDAY, {A: on(TUESDAY, ("05:40", CLOSED), ("07:10", LATE), ("12:00", None))},
    ),
    "a late start that became a closing, gone at noon": (
        TUESDAY, {A: on(TUESDAY, ("05:40", LATE), ("07:10", CLOSED), ("12:00", None))},
    ),
    "an early dismissal": (TUESDAY, {A: on(TUESDAY, ("11:20", EARLY))}),
    "first posted at noon": (TUESDAY, {A: on(TUESDAY, ("12:00", CLOSED))}),
    "first posted at noon and gone": (
        TUESDAY, {A: on(TUESDAY, ("12:00", CLOSED), ("14:00", None))},
    ),
    "first posted at 9:30 and gone": (
        TUESDAY, {A: on(TUESDAY, ("09:30", CLOSED), ("11:00", None))},
    ),
    "posted the evening before, and stood": (TUESDAY, {A: [EVENING]}),
    "posted the evening before, and gone in the afternoon": (
        TUESDAY, {A: [EVENING, *on(TUESDAY, ("15:10", None))]},
    ),
    "posted the evening before and taken back that night": (
        TUESDAY, {A: [EVENING, ("2027-01-11T22:15", None)]},
    ),
    "posted the evening before and taken back at 6": (
        TUESDAY, {A: [EVENING, *on(TUESDAY, ("06:00", None))]},
    ),
    "taken back at 8, posted again at 9 and gone": (
        TUESDAY,
        {A: on(TUESDAY, ("05:40", CLOSED), ("08:00", None), ("09:00", CLOSED), ("13:00", None))},
    ),
    "two schools on one day, one taken back": (
        TUESDAY,
        {
            A: on(TUESDAY, ("05:40", CLOSED), ("09:00", None)),
            B: on(TUESDAY, ("05:40", CLOSED), ("11:00", None)),
        },
    ),
    # At one instant, 9:30 in Chicago: 10:30 in the east and 7:30 in the west.
    "one instant on three clocks": (
        TUESDAY,
        {
            A: on(TUESDAY, ("05:40", CLOSED), ("09:30", None)),
            WEST: on(TUESDAY, ("05:40", CLOSED), ("07:30", None)),
            EAST: on(TUESDAY, ("05:40", CLOSED), ("10:30", None)),
        },
    ),
    # The clocks go back on Sunday, November 1, 2026 and forward on Sunday, March 14, 2027. The file
    # counts its minutes from the day's first, so on those two days alone 570 is 8:30 and 10:30.
    "the Monday after the clocks go back": (
        "2026-11-02",
        {
            A: [("2026-10-31T20:00", CLOSED), ("2026-11-02T09:29", None)],
            B: [("2026-11-01T20:00", CLOSED), ("2026-11-02T09:30", None)],
        },
    ),
    "the Monday after the clocks go forward": (
        "2027-03-15",
        {
            A: [("2027-03-13T20:00", CLOSED), ("2027-03-15T09:29", None)],
            B: [("2027-03-14T20:00", CLOSED), ("2027-03-15T09:30", None)],
        },
    ),
    "the day the clocks go back": (
        "2026-11-01",
        {
            A: on("2026-11-01", ("05:40", CLOSED), ("08:29", None)),
            B: on("2026-11-01", ("05:40", CLOSED), ("08:30", None)),
        },
    ),
    "the day the clocks go forward": (
        "2027-03-14",
        {
            A: on("2027-03-14", ("05:40", CLOSED), ("10:29", None)),
            B: on("2027-03-14", ("05:40", CLOSED), ("10:30", None)),
        },
    ),
}  # fmt: skip


def drawn(seed: int) -> Mapping[str, Sequence[Step]]:
    """Some of the schools with a run of their own, half of the changes near 9:30."""
    rng = random.Random(seed)  # noqa: S311 - a test's made-up runs
    runs: dict[str, Sequence[Step]] = {}
    for school in rng.sample([A, B, WEST, EAST], rng.randrange(1, 5)):
        run: list[Step] = []
        minutes = {
            rng.randrange(560, 581) if rng.random() < 0.5 else rng.randrange(0, 1440)
            for _ in range(rng.randrange(1, 6))
        }
        for at in sorted(minutes):
            last = run[-1][1] if run else None
            shown = rng.choice([s for s in (CLOSED, REMOTE, LATE, EARLY, None) if s != last])
            run.append((f"{TUESDAY}T{at // 60:02d}:{at % 60:02d}", shown))
        runs[school] = run
    return runs


def entry(name: str, day: str, runs: Mapping[str, Sequence[Step]]) -> dict[str, Any]:
    """One entry: the file of the runs, and what the rule says of each school in it."""
    changes: list[Change] = []
    for school, run in runs.items():
        zone = ZoneInfo(WORLD.schools[school].zones[0])
        for wall, shown in run:
            at = datetime.fromisoformat(wall).replace(tzinfo=zone).astimezone(UTC)
            event = Event.DARK if shown is None else Event.LIT
            changes.append(Change(at, date.fromisoformat(day), school, event, shown, {}))
    made = timeline(
        date.fromisoformat(day),
        changes,
        directory=WORLD,
        stamp=STAMP,
        generated_at=datetime(2027, 3, 20, tzinfo=UTC),
        final=True,
    )
    assert made is not None
    says = {
        str(school): None if at is None else made.statuses[at]
        for school, at in last_statuses(made, LABELS)
    }
    return {"name": name, "file": json.loads(made.to_json_bytes()), "says": says}


def golden() -> bytes:
    entries = [entry(name, day, runs) for name, (day, runs) in NAMED.items()]
    for seed in range(120):
        runs = {school: run for school, run in drawn(seed).items() if any(s for _, s in run)}
        entries.append(entry(f"drawn {seed}", TUESDAY, runs))
    lines = [json.dumps(one, separators=(",", ":")) for one in entries]
    return ("[\n" + ",\n".join(lines) + "\n]\n").encode()


def test_the_golden_file_is_what_the_rule_says() -> None:
    data = golden()
    if os.environ.get("SNOWLIGHT_WRITE_GOLDEN") == "1":
        GOLDEN.write_bytes(data)
    assert GOLDEN.read_bytes() == data


def test_the_golden_file_says_what_the_rule_is_for() -> None:
    said = {one["name"]: one["says"] for one in json.loads(GOLDEN.read_bytes())}
    assert said["up at 9:29 and gone"] == {"0": None}
    assert said["up at 9:30 and gone at 10:40"] == {"0": Status.CLOSED}
    assert said["a late start in its place"] == {"0": Status.DELAYED}
    assert said["first posted at noon"] == {"0": Status.CLOSED}
    assert said["posted the evening before and taken back that night"] == {"0": None}
    assert said["one instant on three clocks"] == {"0": 0, "7": None, "10": 0}
    for name in ("the Monday after the clocks go back", "the Monday after the clocks go forward"):
        assert said[name] == {"0": None, "1": Status.CLOSED}
