"""The forecast high's reader (snowlight.predict.forecast_high): the file it takes, the message
of the day, a district's value, and that a failed read is only a missing high.

Every GRIB message here is synthetic (tests/predict/grib.py); no real forecast is read."""

from collections.abc import Collection, Mapping
from datetime import UTC, date, datetime, timedelta

import numpy as np
import pytest

from predict import grib, world
from snowlight.predict import forecast_high as fh
from snowlight.predict import forecast_history as history
from snowlight.predict import ndfd
from snowlight.predict.config import PredictConfig
from snowlight.predict.ndfd import Element
from snowlight.predict.outlook_live import Budget
from snowlight.predict.serve import ServeModel, build_model

DAY = date(2026, 1, 7)
NOW = world.utc("2026-01-07T03:30:00")  # 9:30 PM in Missouri: its 9 PM file is fixed, 03:00Z
MISSOURI = (1, 2, 3)


def kelvin(degrees: float) -> float:
    return (degrees - 32) * 5 / 9 + 273.15


def high(reference: datetime, day: date, value: float | np.ndarray) -> bytes:
    """One day's high as the file holds it: 12Z to 00Z."""
    start = datetime.combine(day, datetime.min.time(), tzinfo=UTC) + timedelta(hours=12)
    return grib.message(
        Element.HIGH.parameter,
        reference,
        lead_hours=(start - reference).total_seconds() / 3600,
        end=start + timedelta(hours=12),
        values=value,
        span_hours=12,
        bits=16,
    )


class Host:
    """The forecast's bucket: files by stamp, each a value a day, and what was asked."""

    def __init__(self) -> None:
        self.files: dict[str, bytes] = {}
        self.written: dict[str, str] = {}
        self.asked: list[str] = []
        self.opened: list[str] = []
        self.down = False

    def put(self, stamp: str, values: Mapping[date, float | np.ndarray], *, late: int = 3) -> None:
        when = ndfd.stamp_of(stamp)
        key = f"wmo/maxt/{when:%Y/%m/%d}/YGUZ98_KWBN_{stamp}"
        reference = when.replace(minute=when.minute - when.minute % 30) + timedelta(minutes=30)
        self.files[key] = grib.framed(
            [high(reference, day, value) for day, value in values.items()], "YGUZ98 KWBN 070146"
        )
        self.written[key] = f"{when + timedelta(minutes=late):%Y-%m-%dT%H:%M:%S.000Z}"

    def get(self, url: str) -> bytes:
        self.asked.append(url)
        if self.down:
            raise ndfd.NdfdError("the host is down")
        prefix = url.split("prefix=")[1]
        rows = "".join(
            f"<Contents><Key>{key}</Key><LastModified>{self.written[key]}</LastModified></Contents>"
            for key in self.files
            if key.startswith(prefix)
        )
        return (
            f"<ListBucketResult><IsTruncated>false</IsTruncated>{rows}</ListBucketResult>"
        ).encode()

    def open(self, listed: ndfd.Listed) -> ndfd.Ranged:
        self.opened.append(f"{listed.stamp:%H%M}")
        return ndfd.bytes_reader(self.files[listed.url.removeprefix(f"{ndfd.AWS_ROOT}/")])


@pytest.fixture
def host() -> Host:
    return Host()


def reader(host: Host, budget: Budget | None = None) -> fh.HighReader:
    return fh.HighReader(host.get, host.open, 0.5, budget or Budget(seconds=fh.HIGH_SECONDS))


def model() -> ServeModel:
    return build_model(
        world.directory(), world.model(), PredictConfig.load(), lambda _lon, _lat: None
    )


def wanted(*rows: int, day: date = DAY) -> dict[date, Collection[int]]:
    return {day: frozenset(rows)}


def test_from_nine_pm_the_day_s_high_is_the_nine_pm_file_s(host: Host) -> None:
    """The newest file that counts at 9 PM the evening before on the district's clock: one
    stamped 02:46Z counts from 02:56Z; the one of 03:16Z, and one written after 9 PM, never do.
    Utah's 9 PM is an hour later. Tomorrow's high is the day's own message, not the first."""
    evening = {date(2026, 1, 6): kelvin(60.0), DAY: kelvin(38.0), date(2026, 1, 8): kelvin(50.0)}
    host.put("202601070216", evening)
    host.put("202601070246", {**evening, DAY: kelvin(31.0)})
    host.put("202601070248", {**evening, DAY: kelvin(12.0)}, late=40)
    host.put("202601070316", {**evening, DAY: kelvin(29.0)})
    read = reader(host)
    built = model()
    found = read(built, wanted(1, 3, 4), NOW)
    assert found.problems == ()
    # 9:30 PM in Missouri, 8:30 PM in Utah: its newest file so far.
    assert found.by_day == {DAY: {1: 31, 3: 31, 4: 29}}
    assert found.get(DAY, 2) is None
    assert found.get(date(2026, 1, 8), 1) is None
    # The morning's pass reads the same highs, and opens no file twice.
    host.put("202601071116", {**evening, DAY: kelvin(55.0)})
    opened = list(host.opened)
    morning = read(built, wanted(1, 3, 4), world.utc("2026-01-07T11:40:00"))
    assert morning.by_day[DAY][1] == 31
    assert morning.by_day[DAY][4] == 29
    assert host.opened == opened


def test_the_east_s_nine_pm_file_is_read_once_through_the_night(host: Host) -> None:
    """Two files an hour, and a school on the Pacific's clock beside one on the East's (made up: the
    small world's districts, moved): the East's 9 PM file (01:46Z) is opened once, and a morning on
    which it no longer reads leaves its high as it was."""
    for minutes in range(0, 12 * 60, 30):
        stamp = world.utc("2026-01-07T01:16:00") + timedelta(minutes=minutes)
        host.put(f"{stamp:%Y%m%d%H%M}", {DAY: kelvin(31.0 if minutes == 30 else 34.0)})
    read, built = reader(host), model()
    placed = read._place(built)
    placed.groups[:] = [
        history.ZoneGroup(
            {"America/Chicago": "America/New_York", "America/Denver": "America/Los_Angeles"}[
                one.zone
            ],
            one.schools,
            one.groups,
        )
        for one in placed.groups
    ]
    first = world.utc("2026-01-07T02:20:00")
    for quarter in range(4 * 10):
        if quarter == 4 * 7:
            for key in host.files:
                if key.endswith("0146"):
                    host.files[key] = b"not a file"
        found = read(built, wanted(1, 4), first + timedelta(minutes=15 * quarter))
        assert found.by_day[DAY][1] == 31
    assert host.opened.count("0146") == 1
    assert len(host.opened) == len(set(host.opened))


def test_before_nine_pm_a_pass_reads_the_newest_file(host: Host) -> None:
    host.put("202601061716", {DAY: kelvin(40.0)})
    read, built = reader(host), model()
    noon = world.utc("2026-01-06T18:00:00")
    assert read(built, wanted(1), noon).by_day == {DAY: {1: 40}}
    host.put("202601061746", {DAY: kelvin(33.4)})
    assert read(built, wanted(1), noon + timedelta(minutes=10)).by_day == {DAY: {1: 33}}


def test_nothing_wanted_reads_nothing(host: Host) -> None:
    host.put("202601070246", {DAY: kelvin(31.0)})
    read, built = reader(host), model()
    nothings: tuple[dict[date, frozenset[int]], ...] = ({}, {DAY: frozenset()})
    for nothing in nothings:
        assert read(built, nothing, NOW).by_day == {}
    assert host.asked == host.opened == []
    # A day no file can hold yet is no failure either.
    early = read(built, wanted(1, day=date(2026, 1, 9)), NOW)
    assert (early.get(date(2026, 1, 9), 1), early.problems, host.asked) == (None, (), [])


def test_a_file_that_does_not_read_gives_way_to_the_one_before(host: Host) -> None:
    host.put("202601070216", {DAY: kelvin(38.0)})
    host.put("202601070246", {DAY: kelvin(31.0)})
    newest = next(key for key in host.files if key.endswith("0246"))
    whole = host.files[newest]
    built = model()
    for broken in (
        whole[: len(whole) // 2],
        b"not a file",
        grib.framed([high(world.utc("2026-01-07T03:00:00"), date(2026, 1, 8), 270.0)]),
        grib.framed([high(world.utc("2026-01-06T03:00:00"), DAY, 270.0)]),  # another day's file
    ):
        host.files[newest] = broken
        found = reader(host)(built, wanted(1), NOW)
        assert (found.by_day, found.problems) == ({DAY: {1: 38}}, ())
    host.files[next(key for key in host.files if key.endswith("0216"))] = b"not a file"
    none = reader(host)(built, wanted(1), NOW)
    assert none.by_day == {DAY: {}}
    assert len(none.problems) == 1
    assert none.problems[0].startswith("2026-01-07 America/Chicago: the day's high was not read:")


def test_a_failed_read_keeps_the_last_good_high_and_says_why(host: Host) -> None:
    host.put("202601070216", {DAY: kelvin(38.0)})
    read, built = reader(host), model()
    assert read(built, wanted(1, 4), world.utc("2026-01-07T02:40:00")).by_day == {
        DAY: {1: 38, 4: 38}
    }
    host.down = True
    held = read(built, wanted(1, 4), NOW)
    assert held.by_day == {DAY: {1: 38, 4: 38}}
    assert held.problems == (
        "2026-01-07 America/Chicago, America/Denver: the day's high was not read: the host is down",
    )
    assert len([url for url in host.asked if "2026/01/06" in url]) == 2  # once a pass
    # Another directory's districts are other districts: nothing is kept over it.
    other = model()
    object.__setattr__(
        other.directory, "stamp", other.directory.stamp.model_copy(
            update={"generated_on": date(2026, 10, 15)}
        ),
    )  # fmt: skip
    assert read(other, wanted(1), NOW).by_day == {DAY: {}}


def test_a_pass_never_spends_more_than_its_seconds() -> None:
    """The clock runs 8 seconds a request: the third is never sent, and the pass goes on without
    a high; the next pass has its own seconds."""
    clock, cost = [0.0], [8.0]
    budget = Budget(seconds=15.0, clock=lambda: clock[0])

    class Slow(Host):
        def get(self, url: str) -> bytes:
            budget.check()
            clock[0] += cost[0]
            return super().get(url)

        def open(self, listed: ndfd.Listed) -> ndfd.Ranged:
            budget.check()
            clock[0] += cost[0]
            return super().open(listed)

    slow = Slow()
    slow.put("202601070246", {DAY: kelvin(31.0)})
    read, built = reader(slow, budget), model()
    found = read(built, wanted(1, 4), NOW)
    assert found.by_day == {DAY: {}}
    assert len(found.problems) == 1
    assert (clock[0], slow.opened) == (16.0, [])
    cost[0] = 1.0
    assert read(built, wanted(1, 4), NOW).by_day == {DAY: {1: 31, 4: 31}}


def test_a_district_s_high_is_the_one_half_its_schools_reach_or_colder() -> None:
    groups = ndfd.groups_of(np.array([0, 0, 0, 1, 1, 2, 3, 3]))
    group = history.ZoneGroup("America/Chicago", np.arange(8), groups)
    nan = float("nan")
    values = np.array([30.0, 36.0, 41.0, 33.0, 47.0, nan, 28.0, nan])
    # Half of three schools is two of them; a school with no value reaches nothing.
    assert fh.district_highs(values, group, 0.5) == {0: 36, 1: 33, 3: 28}
    assert fh.district_highs(np.full(8, 400.0), group, 0.5) == {}


def test_the_high_is_no_part_of_a_run() -> None:
    """The snow forecast's run is still its three elements: a high that does not list never
    makes one incomplete."""
    assert Element.HIGH not in ndfd.ELEMENTS
    assert Element.HIGH.heading == "YGUZ98"
    head = ndfd.parse_head(high(world.utc("2026-01-07T03:00:00"), DAY, 270.0), 0)
    assert ndfd.high_head([head], DAY) is head
    assert ndfd.high_head([head], date(2026, 1, 8)) is None
