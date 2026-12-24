"""Storm reports through time: the watch's windows, the finder and the part rules every 10
minutes over a SYNTHETIC storm (tests/social/storm_world.py), in standard and daylight time;
and, opt-in, a replay of the host's real day timelines (``SNOWLIGHT_STORM_REPLAY``)."""

import json
import os
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from typing import Any, Final
from zoneinfo import ZoneInfo

import pytest

from snowlight.social.post import STORM_GAP, part_rule
from snowlight.social.render import directory_of
from snowlight.social.report import Prev, check, write
from snowlight.social.store import MAX_STORM_PER_DAY
from snowlight.social.storm import (
    Story,
    areas,
    cities_of,
    district_name,
    district_state,
    find,
    framed,
    parse_slot,
    state_shapes,
    watch_window,
)
from social.storm_world import ZONE, Storm, closings, ring, storm_world

EASTERN = ZoneInfo(ZONE)
WATCH_GAP = timedelta(minutes=40)


@dataclass
class Posted:
    """What the store would hold: the slots and when each was claimed."""

    slots: dict[str, datetime] = field(default_factory=dict)
    stories: list[tuple[datetime, Story]] = field(default_factory=list)
    kept: dict[str, Prev] = field(default_factory=dict)

    def prev_of(self, story: Story) -> Prev | None:
        """The evening's report of the story's place (post.Run.storm_prev)."""
        day = f"storm-{story.day.isoformat()}"
        if story.part != "m":
            return None
        for kind in ("w", "s") if story.kind in {"w", "s"} else (story.kind,):
            slot = story.slot.replace(f"{day}-m-{story.kind}", f"{day}-e-{kind}", 1)
            if slot in self.kept:
                return self.kept[slot]
        return None

    def part(self, story: Story) -> dict[str, int | None]:
        """The part's reports, each with its count (Store.storm_told)."""
        name = f"storm-{story.day}-{story.part}-"
        return {slot: self.kept[slot].count for slot in self.slots if slot.startswith(name)}

    def state_told(self, story: Story) -> bool:
        """Whether the part holds a report about a state of the story's (post.Run.state_told)."""
        return any(
            set(found[3]) & set(story.fips)
            for slot in self.part(story)
            if (found := parse_slot(slot)) is not None
        )

    def post(self, story: Story, now: datetime) -> bool:
        """The post job's rules on a story: its slot once, the part rules, the gap, the cap,
        and a morning report of the evening's place only when its count grew."""
        if story.slot in self.slots:
            return False
        before = self.prev_of(story)
        if before is not None and before.lead == story.lead and story.lead_count <= before.count:
            return False
        if part_rule(story, self.part(story)) is not None:
            return False
        if self.slots and now - max(self.slots.values()) < STORM_GAP:
            return False
        if sum(1 for at in self.slots.values() if at.date() == now.date()) >= MAX_STORM_PER_DAY:
            return False
        self.slots[story.slot] = now
        self.stories.append((now, story))
        self.kept[story.slot] = Prev.model_validate(
            {
                "lead": story.lead,
                "count": story.lead_count,
                "total": story.total,
                "at": story.closings_at,
            }
        )
        return True


def _rows(file: dict[str, Any], now: datetime, part: str) -> int:
    """The watch's row count: statuses 0-2 on or after Honolulu's date (morning), after it
    (evening)."""
    today = now.astimezone(ZoneInfo("Pacific/Honolulu")).date().isoformat()
    return sum(
        1
        for day in file["days"]
        if (day["day"] >= today if part == "morning" else day["day"] > today)
        for status in day["statuses"]
        if status <= 2
    )


def _replay(s: Storm, rows_at: Any, start: datetime, end: datetime) -> Posted:
    """Every 10 minutes from ``start`` to ``end``: the watch dispatches in its window with 10
    rows or more, at most every 40 minutes; each dispatch finds the stories and posts the first
    the post rules take, a state the part has not told before one it has."""
    posted = Posted()
    last: datetime | None = None
    directory, found = s.world.directory(), s.world.areas()
    now = start
    while now <= end:
        part = watch_window(now)
        rows = rows_at(now)
        file = closings(s.world, rows, (now - timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%SZ"))
        if part and _rows(file, now, part) >= 10 and (last is None or now - last >= WATCH_GAP):
            last = now
            day = now.astimezone(EASTERN).date()
            told = framed(
                closings=file,
                predictions=s.world.predictions(
                    (day, day + timedelta(days=1)), file["generated_at"]
                ),
                directory=directory,
                areas=found,
                now=now,
            )
            stories = sorted((one.story for one in told), key=posted.state_told)
            story = next((one for one in stories if posted.post(one, now)), None)
            if story is not None:
                before = posted.prev_of(story)
                text = write(story, before)
                assert check(text, story, before) == [], text
        now += timedelta(minutes=10)
    return posted


def _local(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=EASTERN).astimezone(UTC)


@pytest.mark.parametrize("storm_day", [date(2026, 12, 2), date(2027, 3, 15)])
def test_storm_cadence(storm_day: date) -> None:
    """A storm announced the night before posts once that evening and once on the morning."""
    s = storm_world()
    eve = storm_day - timedelta(days=1)
    metro = s.metro[1:61]
    state = s.metro[:100] + s.rest[:140]

    def rows_at(now: datetime) -> dict[date, dict[int, int]]:
        if now >= _local(storm_day, 5):
            return {storm_day: dict.fromkeys(state, 0)}
        if now >= _local(eve, 20):
            return {storm_day: dict.fromkeys(metro, 0)}
        return {}

    posted = _replay(s, rows_at, _local(eve, 18), _local(storm_day, 10))
    assert [(story.kind, story.part, story.day_word) for _, story in posted.stories] == [
        ("m", "e", "tomorrow"),
        ("w", "m", "today"),
    ]
    (evening, _), (morning, _) = posted.stories
    assert _local(eve, 20) <= evening <= _local(eve, 20, 40)
    assert _local(storm_day, 5, 30) <= morning < _local(storm_day, 5, 40)
    assert posted.stories[1][1].most


@pytest.mark.parametrize("storm_day", [date(2026, 12, 2), date(2027, 3, 15)])
def test_storm_escalation(storm_day: date) -> None:
    """A growing morning posts the metro, then the whole state, and no third."""
    s = storm_world()
    metro = s.metro[1:61]
    state = s.metro[:100] + s.rest[:140]

    def rows_at(now: datetime) -> dict[date, dict[int, int]]:
        if now >= _local(storm_day, 7):
            return {storm_day: dict.fromkeys(state, 0)}
        if now >= _local(storm_day, 5):
            return {storm_day: dict.fromkeys(metro, 1)}
        return {}

    posted = _replay(s, rows_at, _local(storm_day, 4), _local(storm_day, 10))
    assert [(story.kind, story.part) for _, story in posted.stories] == [("m", "m"), ("w", "m")]
    assert posted.stories[0][0] < _local(storm_day, 5, 40)
    assert _local(storm_day, 7) <= posted.stories[1][0] < _local(storm_day, 7, 40)


@pytest.mark.parametrize("storm_day", [date(2026, 12, 2), date(2027, 3, 15)])
def test_two_states_each_get_their_report(storm_day: date) -> None:
    """A metro and another state's district hold all morning: the first run posts the metro,
    the next, 40 minutes later, the district, and no run after it posts anything."""
    s = storm_world()
    ohio = s.world.district("<District O> Schools", state="39")
    other = s.world.schools(ring(40.0, -83.0, 20, 3.0), ohio, state="39")

    def rows_at(now: datetime) -> dict[date, dict[int, int]]:
        if now < _local(storm_day, 5):
            return {}
        return {storm_day: dict.fromkeys(s.metro[1:61], 0) | dict.fromkeys(other, 0)}

    posted = _replay(s, rows_at, _local(storm_day, 4), _local(storm_day, 10))
    assert [(at, story.kind, story.state) for at, story in posted.stories] == [
        (_local(storm_day, 5, 30), "m", "Indiana"),
        (_local(storm_day, 6, 10), "d", "Ohio"),
    ]


@pytest.mark.parametrize(("away", "stories"), [(59, ["m"]), (60, ["m", "w"])])
def test_a_state_follows_its_metro_only_with_twice_its_count(away: int, stories: list[str]) -> None:
    """The metro is told first, on 60 closings; then much of the rest of the state closes too:
    under twice as many in all is the same story again."""
    s = storm_world()
    day = date(2026, 12, 2)

    def rows_at(now: datetime) -> dict[date, dict[int, int]]:
        if now < _local(day, 5):
            return {}
        late = s.rest[:away] if now >= _local(day, 6) else []
        return {day: dict.fromkeys([*s.metro[1:61], *late], 0)}

    posted = _replay(s, rows_at, _local(day, 4), _local(day, 10))
    assert [story.kind for _, story in posted.stories] == stories


def test_a_synthetic_storm_morning_gives_the_expected_story_and_text() -> None:
    s = storm_world()
    now = _local(date(2026, 12, 2), 7)
    rows = dict.fromkeys(s.metro[:70], 0) | dict.fromkeys(s.metro[70:90], 1)
    rows |= dict.fromkeys(s.private[:10], 0) | {s.private[10]: 3, s.rest[0]: 3}
    file = closings(
        s.world,
        {date(2026, 12, 2): rows},
        (now - timedelta(minutes=3)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        manual=set(s.metro[:5]),
    )
    story = find(
        closings=file,
        predictions=s.world.predictions(
            (date(2026, 12, 2), date(2026, 12, 3)), file["generated_at"]
        ),
        directory=s.world.directory(),
        areas=s.world.areas(),
        now=now,
    )
    assert story is not None
    assert (story.kind, story.where, story.closed, story.delayed, story.total) == (
        "m",
        "the Testville area",
        80,
        20,
        220,
    )
    assert [n.name for n in story.named] == [
        "<District A> Community Schools",
        "<District M0> Schools",
        "<District M1> Schools",
    ]
    assert story.slot == "storm-2026-12-02-m-m5-18"
    assert (story.city, story.state) == ("Testville", "Indiana")
    assert write(story) == (
        "Testville area, Indiana: school closings today\n\n"
        "\u2022 80 schools closed (36% of area schools)\n"
        "\u2022 20 delayed\n"
        "\u2022 Closed include <District A> and <District M0>\n\n"
        "Updated 6:57 AM ET, Wed, Dec 2\n"
        "Map: snowlightmap.com\n"
        "#INwx #Testville #SchoolClosings"
    )


# -- the opt-in real replay ---------------------------------------------------------------

REPLAY = os.environ.get("SNOWLIGHT_STORM_REPLAY", "")


def _statuses_at(day: dict[str, Any], minute: int) -> dict[int, int]:
    """A host day timeline's statuses shown at ``minute`` past local midnight."""
    out: dict[int, int] = {}
    school, k = -1, 0
    for gap, count in zip(day["gaps"], day["counts"], strict=True):
        school += 1 + gap
        shown = None
        for _ in range(count):
            if day["minutes"][k] <= minute:
                shown = day["statuses"][k]
            k += 1
        if shown is not None:
            out[school] = shown
    return out


REPLAY_BAR: Final = {
    "instant": {"2026-11-17": "storm-2026-11-17-m-m107-18"},
    "cadence": [["2026-11-17", "06:50", "m", "the Fort Wayne area"]],
}
"""The bar of the real replay under the floors (LR-SR16 S-a, S-k): of the nine real days one
story, the Fort Wayne area's delays on the morning of Nov 17, posted once at 06:50."""


@pytest.mark.skipif(not REPLAY, reason="SNOWLIGHT_STORM_REPLAY names no folder of real days")
def test_no_real_name_gains_a_repeated_word() -> None:  # pragma: no cover - opt-in
    """SF1: over every real directory name, the written name never repeats a word the
    directory's own name does not (no "District District", no "Schools schools")."""
    folder = Path(REPLAY)
    directory = directory_of(
        (folder / "meta.json").read_bytes(), (folder / "points.bin").read_bytes()
    )
    checked = 0
    for index, raw in enumerate(directory.district_names):
        shown = district_name(raw, district_state(directory, index)).lower().split()
        own = raw.lower().split()
        for a, b in pairwise(shown):
            assert a != b or any(x == y == a for x, y in pairwise(own)), (raw, shown)
        checked += 1
    assert checked > 10_000


@pytest.mark.skipif(not REPLAY, reason="SNOWLIGHT_STORM_REPLAY names no folder of real days")
def test_the_real_days_give_the_replay_stories() -> None:  # pragma: no cover - opt-in
    folder = Path(REPLAY)
    directory = directory_of(
        (folder / "meta.json").read_bytes(), (folder / "points.bin").read_bytes()
    )
    root = Path(__file__).resolve().parents[3]
    found = areas(directory, cities_of(root), state_shapes(root))
    zones: dict[str, Any] = {
        "schema_version": 1,
        "directory": directory.stamp(),
        "districts": [
            {"district": i, "time_zone": ZONE, "days": [{"state": "no_threat"}] * 2}
            for i in range(len(directory.district_ids))
        ],
        "zones": [ZONE],
        "outlooks": [{"state": "no_threat"}],
        "schools": [
            {"school": i, "zone": 0, "days": [0, 0]}
            for i, school in enumerate(directory.school_ids)
            if len(school) != 12
        ],
    }
    expected = json.loads((folder / "expected.json").read_text())
    assert expected == REPLAY_BAR
    made: list[list[str]] = []
    for path in sorted(folder.glob("days/*.json")):
        day = json.loads(path.read_text())
        on = date.fromisoformat(day["day"])
        story = _real_find(directory, found, zones, day, on, 8 * 60)
        assert (story.slot if story else None) == expected["instant"].get(day["day"]), day["day"]
        # The cadence: a dispatch every 40 minutes over 19:00-21:30 the evening before and
        # 05:30-09:30 the morning, through the part rules (as replay2-cadence.out).
        posted = Posted()
        for minute in [*range(-300, -150, 40), *range(330, 570, 40)]:
            told = _real_find(directory, found, zones, day, on, minute)
            now = _local(on, 0) + timedelta(minutes=minute)
            if told is not None and posted.post(told, now):
                hour, rest = divmod(minute % 1440, 60)
                made.append([day["day"], f"{hour:02d}:{rest:02d}", told.kind, told.where])
    assert made == expected["cadence"]


def _real_find(  # noqa: PLR0913, PLR0917 - the replay's parts
    directory: Any, found: Any, zones: dict[str, Any], day: dict[str, Any], on: date, minute: int
) -> Story | None:
    """The story at ``minute`` past the day's local midnight (negative: the evening before),
    every school on Eastern time (the one real story, Fort Wayne's, is in Eastern time)."""
    now = _local(on, 0) + timedelta(minutes=minute)
    file = closings_from(directory.stamp(), on, _statuses_at(day, minute), now)
    local = now.astimezone(EASTERN).date()
    served = zones | {
        "generated_at": file["generated_at"],
        "days": [local.isoformat(), (local + timedelta(days=1)).isoformat()],
    }
    return find(closings=file, predictions=served, directory=directory, areas=found, now=now)


def closings_from(
    stamp: dict[str, object], on: date, shown: dict[int, int], now: datetime
) -> dict[str, Any]:
    gaps, statuses, previous = [], [], -1
    for school in sorted(shown):
        gaps.append(school - previous - 1)
        previous = school
        statuses.append(shown[school])
    return {
        "generated_at": (now - timedelta(minutes=3)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "directory": stamp,
        "days": [
            {
                "day": on.isoformat(),
                "gaps": gaps,
                "statuses": statuses,
                "reasons": [None] * len(gaps),
            }
        ],
    }
