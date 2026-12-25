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

from snowlight.social.post import STORM_GAP, evening_word, got_worse, part_rule
from snowlight.social.render import directory_of
from snowlight.social.report import Prev, check, write
from snowlight.social.store import MAX_STORM_PER_DAY, Gave
from snowlight.social.storm import (
    Story,
    anchors,
    areas,
    cities_of,
    district_name,
    district_state,
    find,
    framed,
    parse_slot,
    place_of,
    state_shapes,
    watch_window,
    worse_slot,
)
from social.storm_world import SHAPES, TOWN, ZONE, Storm, closings, ring, storm_world

EASTERN = ZoneInfo(ZONE)
WATCH_GAP = timedelta(minutes=40)


@dataclass
class Posted:
    """What the store would hold: the slots and when each was claimed."""

    slots: dict[str, datetime] = field(default_factory=dict)
    stories: list[tuple[datetime, Story]] = field(default_factory=list)
    kept: dict[str, Prev] = field(default_factory=dict)

    def prev_of(self, story: Story) -> Prev | None:
        """The evening's newest report of the story's place (post.Run.storm_prev)."""
        if story.part != "m":
            return None
        place = place_of(story.slot.replace(f"{story.day}-m-", f"{story.day}-e-", 1))
        told = [self.kept[slot] for slot in self.slots if place_of(slot) == place]
        return evening_word(told, story.lead)

    def part(self, story: Story) -> dict[str, Gave | None]:
        """The part's reports, with what each gave (Store.storm_told)."""
        name = f"storm-{story.day}-{story.part}-"
        return {
            slot: Gave(self.kept[slot].lead, self.kept[slot].count)
            for slot in self.slots
            if slot.startswith(name)
        }

    def waits(self, story: Story) -> bool:
        """Whether the run's other stories go before this one (post.Run.waits)."""
        return not got_worse(story, self.part(story)) and any(
            set(found[3]) & set(story.fips)
            for slot in self.part(story)
            if (found := parse_slot(slot)) is not None
        )

    def post(self, story: Story, now: datetime) -> bool:
        """The post job's rules on a story: its slot once (its own one when it says that its
        place's status got worse), the part rules, the gap, the cap, and a morning report of the
        evening's place only when its count grew."""
        worse = got_worse(story, self.part(story))
        if worse:
            slot = worse_slot(story.slot, story.lead)
            story = story.model_copy(update={"slot": slot})
        if story.slot in self.slots:
            return False
        before = self.prev_of(story)
        same = before is not None and before.lead == story.lead
        if before is not None and same and story.lead_count <= before.count and not worse:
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
                cities=anchors((TOWN,), SHAPES),
            )
            stories = sorted((one.story for one in told), key=posted.waits)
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


def _told(posted: Posted) -> list[tuple[str, str]]:
    """Each post's part and place, with the status it led with."""
    return [
        (f"{story.part} {story.state} {story.kind}", story.lead_word) for _, story in posted.stories
    ]


@pytest.mark.parametrize(
    ("turned", "status", "told"),
    [
        (60, 0, ["delayed", "closed"]),
        (60, 2, ["delayed", "remote"]),
        (6, 0, ["delayed"]),
    ],
)
def test_a_morning_of_delays_that_turn(turned: int, status: int, told: list[str]) -> None:
    """The metro's 60 delays stand from 5 AM and turn one by one from 6:45: one more report by
    8:10 when they all did, none when a tenth of them did, and never a third."""
    s = storm_world()
    day = date(2026, 12, 2)
    late = s.metro[1:61]

    def rows_at(now: datetime) -> dict[date, dict[int, int]]:
        if now < _local(day, 5):
            return {}
        gone = min(turned, max(0, (now - _local(day, 6, 45)) // timedelta(minutes=1)))
        return {day: dict.fromkeys(late[:gone], status) | dict.fromkeys(late[gone:], 1)}

    posted = _replay(s, rows_at, _local(day, 4), _local(day, 10))
    assert _told(posted) == [("m Indiana m", word) for word in told]
    if len(told) > 1:
        assert _local(day, 7, 15) <= posted.stories[1][0] <= _local(day, 8, 10)


@pytest.mark.parametrize("area_first", [True, False])
def test_delays_of_a_city_are_followed_by_its_closings_whoever_tells_them(area_first: bool) -> None:
    """The city's area is told as delayed and then its big district alone closes, or the district
    is told as delayed and then all of its area closes. Both reports lead with "Testville area,
    Indiana", so the last word on it is "school closings today"."""
    s = storm_world()
    day = date(2026, 12, 2)
    owner = s.world.district("<Big> County Schools")
    big = s.world.schools(ring(TOWN.lat, TOWN.lon, 80, 4.0), owner)
    around = s.metro[:60]

    def rows_at(now: datetime) -> dict[date, dict[int, int]]:
        if now < _local(day, 5):
            return {}
        turned = now >= _local(day, 6, 30)
        others = dict.fromkeys(around, int(area_first)) if area_first or turned else {}
        return {day: dict.fromkeys(big, int(not turned)) | others}

    posted = _replay(s, rows_at, _local(day, 4), _local(day, 10))
    assert [(story.kind, story.lead_word, story.lead_count) for _, story in posted.stories] == (
        [("m", "delayed", 140), ("d", "closed", 80)]
        if area_first
        else [("d", "delayed", 80), ("m", "closed", 140)]
    )
    assert {story.place for _, story in posted.stories} == {"Testville area, Indiana"}
    assert _local(day, 6, 30) <= posted.stories[1][0] <= _local(day, 7, 10)


def test_a_morning_of_closings_that_turn_to_delays_is_told_once() -> None:
    s = storm_world()
    day = date(2026, 12, 2)

    def rows_at(now: datetime) -> dict[date, dict[int, int]]:
        if now < _local(day, 5):
            return {}
        return {day: dict.fromkeys(s.metro[1:61], int(now >= _local(day, 7)))}

    posted = _replay(s, rows_at, _local(day, 4), _local(day, 10))
    assert _told(posted) == [("m Indiana m", "closed")]


def test_a_place_that_turns_after_another_state_was_told_is_no_third_report() -> None:
    """Two reports a part: Indiana's delays, then Ohio's closings; Indiana's turn is no third."""
    s = storm_world()
    day = date(2026, 12, 2)
    ohio = s.world.district("<District O> Schools", state="39")
    other = s.world.schools(ring(40.0, -83.0, 20, 3.0), ohio, state="39")

    def rows_at(now: datetime) -> dict[date, dict[int, int]]:
        if now < _local(day, 5):
            return {}
        turned = 0 if now >= _local(day, 7) else 1
        return {day: dict.fromkeys(s.metro[1:61], turned) | dict.fromkeys(other, 0)}

    posted = _replay(s, rows_at, _local(day, 4), _local(day, 10))
    assert _told(posted) == [("m Indiana m", "delayed"), ("m Ohio d", "closed")]


def test_delays_the_evening_before_then_closings_in_the_morning() -> None:
    """The evening tells the delays, the morning the closings, as a first report of its part."""
    s = storm_world()
    day = date(2026, 12, 2)

    def rows_at(now: datetime) -> dict[date, dict[int, int]]:
        if now < _local(day, 0) - timedelta(hours=5):
            return {}
        return {day: dict.fromkeys(s.metro[1:61], int(now < _local(day, 5)))}

    posted = _replay(s, rows_at, _local(day, 0) - timedelta(hours=6), _local(day, 10))
    assert _told(posted) == [("e Indiana m", "delayed"), ("m Indiana m", "closed")]
    assert list(posted.slots) == ["storm-2026-12-02-e-m5-18", "storm-2026-12-02-m-m5-18"]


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
