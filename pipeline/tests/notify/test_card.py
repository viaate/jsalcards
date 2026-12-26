"""The storm card's rule (:mod:`snowlight.notify.card`): when a unit's cards start, change and
end, what they show, and the memory row, all as the contract with the app has them.

Every school, district and channel here is SYNTHETIC.
"""

import json
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from snowlight.notify import card, words
from snowlight.notify.card import Call, Memory, Step, Unit, View

ZONE = "America/New_York"
NY = ZoneInfo(ZONE)
DAY = date(2027, 1, 12)
HOME, OTHER = "130000000001", "130000000009"
CLOSED = Call("closed", 1_799_750_400)


def at(hour: int, minute: int = 0, day: date = DAY) -> datetime:
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=NY).astimezone(UTC)


class Morning:
    """One unit through a morning: a pass every five minutes, as the sender runs them."""

    def __init__(self, *schools: str, chance: int | None = 88, day: date = DAY) -> None:
        self.unit = Unit(day, channel="chan", evening=64, midnight=79)
        self.memory = Memory(calls=dict.fromkeys(schools or (HOME,)), cards=set(schools or (HOME,)))
        self.view = View(ZONE, chance, near=3)
        self.steps: list[tuple[str, Step]] = []

    def say(self, **calls: Call) -> None:
        self.view = replace(self.view, calls={key[1:]: call for key, call in calls.items()})

    def step(self, now: datetime) -> Step:
        card.take_in(self.memory, self.view, now)
        step = card.decide(now, self.unit, self.view, self.memory)
        if step.does != "nothing":
            self.unit.last = card.content_hash(step.content)
            self.memory.told = card.calls_hash(step.content)
            self.memory.pushed = int(now.timestamp())
            self.unit.ended = step.does == "end"
            self.steps.append((f"{now.astimezone(NY):%H:%M}", step))
        return step

    def until(self, start: datetime, end: datetime) -> None:
        now = start
        while now <= end:
            self.step(now)
            now += timedelta(minutes=5)

    def did(self, *kinds: str) -> list[str]:
        return [when for when, step in self.steps if step.does in (kinds or ("start", "end"))]


def test_a_start_an_update_and_an_end_to_the_byte() -> None:
    """The bodies docs/notify.md and the app have."""
    now = datetime.fromtimestamp(1_799_748_000, UTC)
    unit = Unit(DAY, channel="chan", evening=64, midnight=79)
    memory = Memory(calls={HOME: None}, cards={HOME})
    view = View(ZONE, 88, near=3)
    step = card.decide(now, unit, view, memory)
    assert step.does == "start"
    assert step.starts == {HOME}
    state = (
        b'{"v":1,"at":1799748000,"evening":64,"midnight":79,"now":88,"near":3,"call":null,'
        b'"posted":null,"shift":null,"clock":null,"others":[]}'
    )
    body = card.start_body(now, unit, step.content, school=HOME, name="Lincoln High", zone=ZONE)
    assert words.packed(body) == (
        b'{"aps":{"timestamp":1799748000,"event":"start","attributes-type":"StormMorning",'
        b'"attributes":{"school":"130000000001","name":"Lincoln High","day":"2027-01-12",'
        b'"zone":"America/New_York"},"content-state":' + state + b',"input-push-channel":"chan",'
        b'"stale-date":1799753400,"alert":{"title":"Lincoln High","body":"Storm morning. '
        b'88% chance of no school."}}}'
    )
    unit.last = card.content_hash(step.content)
    memory.told = card.calls_hash(step.content)

    later = datetime.fromtimestamp(1_799_750_820, UTC)
    others = {f"13000000001{n}": None for n in range(3)}
    memory.calls |= {OTHER: None, **others}
    memory.cards |= {OTHER, *others}
    view = replace(view, calls={OTHER: CLOSED})
    card.take_in(memory, view, later)
    step = card.decide(later, unit, view, memory)
    assert (step.does, step.loud) == ("update", True)
    assert words.packed(card.change_body(later, step)) == (
        b'{"aps":{"timestamp":1799750820,"event":"update","content-state":{"v":1,'
        b'"at":1799750820,"evening":64,"midnight":79,"now":88,"near":3,"call":null,"posted":null,'
        b'"shift":null,"clock":null,"others":[{"s":"130000000009","call":"closed",'
        b'"posted":1799750400,"shift":null,"clock":null}]},"stale-date":1799756220}}'
    )
    end = json.loads(words.packed(card.change_body(later, Step("end", step.content, loud=True))))
    assert end["aps"]["event"] == "end"
    assert end["aps"]["dismissal-date"] == 1_799_750_820, "off at once"
    assert not {"alert", "sound", "stale-date"} & set(end["aps"]), "the end never rings"


def test_nothing_posted_says_none_at_half_past_seven_and_goes_at_a_quarter_to_eight() -> None:
    one = Morning()
    one.until(at(4, 30), at(12))
    assert one.did() == ["05:00", "07:45"]
    none = next(when for when, step in one.steps if step.content["call"] == "none")
    assert none == "07:30"
    assert [step.loud for when, step in one.steps if when == "07:30"] == [True]


@pytest.mark.parametrize("call", ["closed", "remote", "open"])
def test_a_call_shows_for_half_an_hour(call: str) -> None:
    one = Morning()
    one.until(at(4, 30), at(5, 55))
    one.say(_130000000001=Call(call, 1_799_750_400))
    one.until(at(6), at(12))
    assert one.did() == ["05:00", "06:30"]
    [told] = [step for when, step in one.steps if when == "06:00"]
    assert told.loud
    assert (told.content["call"], told.content["posted"]) == (call, 1_799_750_400)


@pytest.mark.parametrize(
    ("call", "end"),
    [
        (Call("delayed", None, 120, 600), "10:00"),  # the new start it names
        (Call("delayed", None, 90, None), "09:30"),  # 8:00 and an hour and a half
        (Call("delayed", None, None, None), "10:00"),  # two hours, when it says nothing
        (Call("delayed", None, None, 660), "10:00"),  # four hours after the call at most
        (Call("delayed", None, None, 375), "06:30"),  # half an hour at least
        (Call("early_dismissal", None, None, 750), "06:30"),
    ],
)
def test_a_delay_shows_until_the_new_start(call: Call, end: str) -> None:
    one = Morning()
    one.until(at(5), at(5, 55))
    one.say(_130000000001=call)
    one.until(at(6), at(12))
    assert one.did() == ["05:00", end]


def test_a_delay_that_becomes_a_closing_ends_half_an_hour_after_the_closing() -> None:
    one = Morning()
    one.until(at(5), at(5, 55))
    one.say(_130000000001=Call("delayed", None, 120, None))
    one.until(at(6), at(7, 55))
    one.say(_130000000001=CLOSED)
    one.until(at(8), at(12))
    assert one.did() == ["05:00", "08:30"]
    assert [when for when, step in one.steps if step.loud] == ["06:00", "08:00", "08:30"]


def test_a_closing_that_is_taken_back_says_open_and_one_that_only_leaves_stays() -> None:
    back, left = Morning(), Morning()
    for one in (back, left):
        one.until(at(5), at(5, 55))
        one.say(_130000000001=CLOSED)
        one.until(at(6), at(6, 10))
    left.say()
    left.until(at(6, 15), at(12))
    assert left.did() == ["05:00", "06:30"]
    assert {step.content["call"] for when, step in left.steps if when > "06"} == {"closed"}
    back.say(_130000000001=Call("open"))
    back.until(at(6, 15), at(12))
    assert back.did() == ["05:00", "06:45"]
    assert back.steps[-1][1].content["call"] == "open"


def test_no_card_starts_after_its_call_or_outside_five_to_seven() -> None:
    called = Morning()
    called.say(_130000000001=CLOSED)
    called.until(at(4), at(12))
    assert called.steps == []

    mixed = Morning(HOME, OTHER)
    mixed.say(_130000000001=CLOSED)
    assert mixed.step(at(5)).starts == {OTHER}

    for now in (
        at(4, 55),
        at(7),
        at(9),
        at(5, day=date(2027, 1, 11)),
        at(5, day=date(2027, 1, 13)),
    ):
        assert Morning().step(now).does == "nothing"
    assert Morning().step(at(6, 55)).does == "start"
    for chance, starts in ((None, False), (29, False), (30, True), (100, True)):
        assert (Morning(chance=chance).step(at(5)).does == "start") is starts


def test_files_that_cannot_be_read_start_nothing_and_say_no_none() -> None:
    one = Morning()
    one.view = replace(one.view, current=False)
    assert one.step(at(5)).does == "nothing"
    one = Morning()
    one.step(at(5))
    one.view = replace(one.view, current=False, calls={HOME: CLOSED})
    one.until(at(5, 5), at(12))
    assert one.did() == ["05:00", "07:45"], "a card never stays for want of a file"
    assert {step.content["call"] for _when, step in one.steps} == {None}


def test_a_unit_ends_with_its_last_school() -> None:
    one = Morning(HOME, OTHER)
    one.until(at(5), at(5, 55))
    one.say(_130000000001=CLOSED)
    one.until(at(6), at(7, 25))
    [told] = [step for when, step in one.steps if when == "06:00"]
    everyone = [told.content, *told.content["others"]]
    assert sorted(str(call["call"]) for call in everyone) == ["None", "closed"]
    one.until(at(7, 30), at(12))
    assert one.did() == ["05:00", "07:45"]


def test_a_card_told_nothing_new_is_told_so_every_half_hour() -> None:
    one = Morning()
    one.until(at(5), at(7, 25))
    assert one.did("update") == ["05:30", "06:00", "06:30", "07:00"]
    assert not any(step.loud for _when, step in one.steps)
    one = Morning()
    one.until(at(5), at(5, 5))
    one.view = replace(one.view, chance=91)
    assert one.step(at(5, 10)).content["now"] == 91
    one.view = replace(one.view, near=5)
    step = one.step(at(5, 15))
    assert (step.does, step.loud, step.content["near"]) == ("update", False, 5)


def test_a_dead_night_leaves_no_card_after_a_quarter_to_twelve() -> None:
    late = Morning()
    late.step(at(6))
    late.say(_130000000001=Call("delayed", None, None, 780))
    late.step(at(9))  # the first pass in three hours
    late.until(at(9, 5), at(12))
    assert late.did() == ["06:00", "11:45"]
    slept = Morning()
    slept.step(at(6))
    assert slept.step(at(15, 0)).does == "end"
    assert slept.step(at(15, 5)).does == "nothing"


# --- what a card shows -------------------------------------------------------------------


def shown(calls: dict[str, Call | None]) -> dict[str, Any]:
    kept = {k: None if c is None else (c, 0) for k, c in calls.items()}
    memory = Memory(calls=kept, cards=set(kept))
    value, _left = card.content(at(6), Unit(DAY, "c"), View(ZONE, 50), memory, none=False)
    return value


def test_the_unit_says_what_most_of_its_schools_say() -> None:
    delayed = Call("delayed", 5, 120, None)
    value = shown({"a": CLOSED, "b": CLOSED, "c": delayed, "d": None})
    assert value["call"] == "closed"
    assert value["others"] == [
        {"s": "c", "call": "delayed", "posted": 5, "shift": 120, "clock": None},
        {"s": "d", "call": None, "posted": None, "shift": None, "clock": None},
    ]
    later = Call("closed", CLOSED.posted and CLOSED.posted + 60)
    assert shown({"a": CLOSED, "b": later, "c": later})["others"] == [], "the time is no difference"


def test_at_most_twelve_others_and_every_card_fits_apples_sizes() -> None:
    many = {f"13000000{n:04}": Call("closed", 1_799_750_400 + n, 120, n) for n in range(40)}
    memory = Memory(calls={school: (call, 0) for school, call in many.items()}, cards=set(many))
    unit = Unit(DAY, "c" * 64, evening=100, midnight=100)
    value, left = card.content(at(6), unit, View(ZONE, 100, near=99), memory, none=False)
    assert (len(value["others"]), left) == (12, 27)
    start = card.start_body(
        at(6), unit, value, school="1" * 12, name="\U0001f3eb" * words.NAME_MOST, zone=ZONE
    )
    assert len(words.packed(start)) <= 4096
    assert len(words.packed(card.change_body(at(6), Step("update", value)))) <= 4096


# --- the evening, the channel, noon --------------------------------------------------------


def test_the_evenings_and_the_midnights_chance_are_kept_once() -> None:
    unit = Unit(DAY)
    evening = date(2027, 1, 11)
    card.remember(unit, at(20, 55, evening), ZONE, 60)
    assert (unit.evening, unit.midnight) == (None, None)
    card.remember(unit, at(21, 0, evening), ZONE, 64)
    card.remember(unit, at(21, 5, evening), ZONE, 70)
    card.remember(unit, at(0, 2), ZONE, 79)
    card.remember(unit, at(0, 7), ZONE, 80)
    assert (unit.evening, unit.midnight) == (64, 79)
    late = Unit(DAY)
    card.remember(late, at(2, 0), ZONE, 90)
    assert late.midnight is None, "two in the morning is not midnight"


@pytest.mark.parametrize(
    ("now", "day"),
    [
        (at(20, 59), None),
        (at(21), date(2027, 1, 13)),
        (at(0), DAY),
        (at(11, 59), DAY),
        (at(12), None),
    ],
)
def test_the_day_a_units_memory_is_about(now: datetime, day: date | None) -> None:
    assert card.day_of(now, ZONE) == day


def test_a_channel_from_half_past_four_to_seven_on_a_storm_morning_and_gone_at_noon() -> None:
    view = View(ZONE, 88)
    due = [
        hour
        for hour in ((4, 29), (4, 30), (6, 59), (7, 0))
        if card.channel_due(at(*hour), Unit(DAY), view)
    ]
    assert due == [(4, 30), (6, 59)]
    assert not card.channel_due(at(5), Unit(DAY, "has one"), view)
    assert not card.channel_due(at(5), Unit(DAY, ended=True), view)
    assert not card.channel_due(at(5), Unit(DAY), View(ZONE, 29))
    assert not card.channel_due(at(5), Unit(DAY), View(ZONE, None))
    assert not card.over(at(11, 59), Unit(DAY, "c"), ZONE)
    assert card.over(at(12), Unit(DAY, "c"), ZONE)


@pytest.mark.parametrize("day", [date(2027, 3, 14), date(2026, 11, 1)])
def test_the_school_clock_holds_on_a_clock_change_day(day: date) -> None:
    one = Morning(day=day)
    one.until(at(4, 30, day), at(5, 55, day))
    one.say(_130000000001=Call("delayed", None, 120, 540))
    one.until(at(6, 0, day), at(12, 0, day))
    assert one.did() == ["05:00", "09:00"]


def test_when_apple_stops_trying() -> None:
    unit = Unit(DAY, "c")
    assert card.start_expires(at(5), unit, ZONE) == int(at(5, 30).timestamp())
    assert card.start_expires(at(6, 45), unit, ZONE) == int(at(7).timestamp())
    assert card.start_expires(at(7), unit, ZONE) == int(at(7, 1).timestamp())
    eight = 8 * 3600
    assert card.change_expires(at(6), unit, ZONE, eight) == int(at(12).timestamp())
    assert card.change_expires(at(3), unit, ZONE, eight) == int(at(11).timestamp())
    assert card.change_expires(at(13), unit, ZONE, eight) == int(at(13, 1).timestamp())


# --- the row -----------------------------------------------------------------------------


def test_the_row_is_the_contracts_and_reads_back() -> None:
    units = {"d1300001": Unit(DAY, "<Apple's id>", "<hash>", evening=64, midnight=79)}
    text = card.pack(units)
    assert text == (
        '{"v":1,"day":{"d1300001":"2027-01-12"},"units":{"d1300001":{"channel":"<Apple\'s id>",'
        '"last":"<hash>","ended":false,"evening":64,"midnight":79}}}'
    )
    assert card.unpack(text) == units


@pytest.mark.parametrize(
    "text",
    [None, "", "x", "[]", "3", "{}", '{"day":{},"units":[]}', '{"day":[],"units":{"d1":{}}}'],
)
def test_a_row_that_does_not_read_is_no_memory(text: str | None) -> None:
    assert card.unpack(text) == {}


def test_one_odd_entry_loses_only_itself() -> None:
    text = card.pack({"d1": Unit(DAY, "one"), "d2": Unit(DAY, "two")})
    value = json.loads(text)
    value["units"]["d1"] = 7
    value["units"]["d3"] = {"channel": "three"}  # no day
    assert list(card.unpack(json.dumps(value))) == ["d2"]


def test_every_unit_apple_lets_us_have_fits_in_one_row() -> None:
    units = {
        f"d{n:07}": Unit(DAY, "c" * 44, "h" * 16, evening=100, midnight=100)
        for n in range(card.UNITS_MOST)
    }
    assert len(card.pack(units)) < 2_000_000
