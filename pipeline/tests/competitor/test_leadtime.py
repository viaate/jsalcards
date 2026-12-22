"""How early (live): each chance at fixed times before 7 AM and its first reach, A from every
version of our file and B and C at their issues; the file; competitor score's part; and the web's
golden fixture (every value made up: no real district, school, ZIP code or day)."""

import json
import math
import os
import statistics
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import httpx
import numpy as np
import numpy.typing as npt
import polars as pl
import pytest

from competitor.test_leaderboard import _scored
from competitor.test_pass import DAY
from competitor.test_trial_pass import _settings
from snowlight.competitor import cli, leadtime, pairs, score, trial_board, trial_issue
from snowlight.competitor.leadtime import Day, Model
from snowlight.competitor.pairs import Issue
from snowlight.competitor.trial_board import BoardIssue
from snowlight.directory.zones import ZONE_OVERRIDES
from snowlight.live.publishers import DirPublisher
from snowlight.predict import trial
from snowlight.weather.timezones import IANA_ZONES

type Floats = npt.NDArray[np.float64]

EXACT = 1e-12
GOLDEN = (
    Path(__file__).resolve().parents[3]
    / "web"
    / "src"
    / "admin"
    / "tests"
    / "fixtures"
    / "leadtime-golden.json"
)
EDITION = {"districts": 3, "generated_on": "2026-10-14", "schools": 9}
D15 = date(2026, 12, 15)
EAST = "America/New_York"


def _at(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=UTC)


def _body(
    days: Sequence[str],
    chances: Sequence[Sequence[float]],
    zones: Sequence[str] | None = None,
    edition: Mapping[str, Any] = EDITION,
) -> bytes:
    """A made-up predictions file: each district's chance on each day it holds."""
    zones = zones or [EAST] * len(chances)
    return json.dumps(
        {
            "days": list(days),
            "directory": dict(edition),
            "districts": [
                {
                    "district": k,
                    "time_zone": zones[k],
                    "days": [{"state": "forecast", "p_no_school": p} for p in pk],
                }
                for k, pk in enumerate(chances)
            ],
        }
    ).encode()


@dataclass
class Passes:
    """Made-up versions of our file, each read counted."""

    versions_held: list[tuple[datetime, bytes]]
    reads: list[str] = field(default_factory=list)
    listed: int = 0

    def commits(self, since: datetime, until: datetime) -> list[tuple[datetime, str]]:
        self.listed += 1
        found = [(m, str(i)) for i, (m, _) in enumerate(self.versions_held) if since < m <= until]
        before = [(m, str(i)) for i, (m, _) in enumerate(self.versions_held) if m <= since]
        return sorted(found + before[-1:])

    def read(self, version: str) -> bytes:
        self.reads.append(version)
        return self.versions_held[int(version)][1]


def _day(
    y: Sequence[float] = (1.0, 0.0, 1.0),
    b: Mapping[Issue, Sequence[float]] | None = None,
    c: Mapping[Issue, Sequence[float]] | None = None,
    day: date = D15,
) -> Day:
    n = len(y)
    nothing = [math.nan] * n
    b = b or {Issue.EVENING: [0.3, 0.05, math.nan], Issue.MORNING: [0.6, 0.1, 0.2]}
    c = c or {}
    return Day(
        day=day,
        edition=dict(EDITION),
        district=np.arange(n, dtype=np.int64),
        y=np.asarray(y, dtype=np.float64),
        b={i: np.asarray(b.get(i, nothing), dtype=np.float64) for i in leadtime.ISSUES},
        c={i: np.asarray(c.get(i, nothing), dtype=np.float64) for i in leadtime.ISSUES},
    )


def _storm_versions() -> list[tuple[datetime, bytes]]:
    """Dec 15's chances as passes publish them: the file takes on the day at 08:05Z Dec 14
    (00:05 in Los Angeles), at 1% until a 21:00Z pass (4 PM Eastern), up again at 02:00Z; Dec 16's
    from 08:05Z Dec 15, at 60% from 16:00Z."""
    ones = [[0.01, 0.01]] * 3
    storm = [[0.55, 0.01], [0.02, 0.01], [0.6, 0.01]]
    return [
        (_at("2026-12-14T07:30"), _body(["2026-12-13", "2026-12-14"], ones)),
        (_at("2026-12-14T08:05"), _body(["2026-12-14", "2026-12-15"], ones)),
        (
            _at("2026-12-14T21:00"),
            _body(["2026-12-14", "2026-12-15"], [[0.01, 0.12], [0.01, 0.02], [0.01, 0.3]]),
        ),
        (
            _at("2026-12-15T02:00"),
            _body(["2026-12-14", "2026-12-15"], [[0.01, 0.55], [0.01, 0.02], [0.01, 0.6]]),
        ),
        (_at("2026-12-15T08:05"), _body(["2026-12-15", "2026-12-16"], storm)),
        (_at("2026-12-15T16:00"), _body(["2026-12-15", "2026-12-16"], [[0.9, 0.6]] * 3)),
        (_at("2026-12-16T08:05"), _body(["2026-12-16", "2026-12-17"], [[0.6, 0.01]] * 3)),
    ]


def _count(
    days: Sequence[Day], versions: list[tuple[datetime, bytes]], **limits: Any
) -> tuple[dict[date, leadtime.Entry], Passes]:
    passes = Passes(versions)
    now = _at("2026-12-17T00:00")
    found = leadtime.counted(passes, days, lambda: now, lambda _text: None, **limits)
    return found, passes


# --- each row's chance at each moment ------------------------------------------------------------


def _plain_at(times: Floats, values: Floats, moment: float) -> float:
    found = math.nan
    for j, t in enumerate(times.tolist()):
        if t <= moment:
            found = float(values[j])
    return found


def _plain_first(
    times: Floats, values: Floats, start: float, end: float, threshold: float
) -> float:
    """Walk the versions: the one standing at ``start``, then each later one up to ``end``."""
    standing = None
    for j, t in enumerate(times.tolist()):
        if t <= start:
            standing = j
    order = ([] if standing is None else [standing]) + [
        j for j, t in enumerate(times.tolist()) if start < t <= end
    ]
    for j in order:
        v = float(values[j])
        if not math.isnan(v) and v >= threshold - 1e-9:
            return end - max(float(times[j]), start)
    return math.nan


@pytest.mark.parametrize("seed", range(8))
def test_the_moments_and_first_reaches_equal_a_plain_walk_of_the_versions(seed: int) -> None:
    rng = np.random.default_rng(seed)
    versions, rows = int(rng.integers(0, 30)), 40
    times = np.sort(rng.choice(np.arange(0, 200_000, 60), versions, replace=False)).astype(float)
    values = np.round(rng.random((versions, rows)), 2)
    values[rng.random((versions, rows)) < 0.2] = np.nan
    ends = rng.uniform(50_000, 210_000, rows)
    starts = ends - leadtime.WINDOW.total_seconds()
    moments = ends - rng.choice([1, 10, 15, 24, 31], rows) * 3600.0
    found = leadtime.at_moments(times, values, moments)
    want = [_plain_at(times, values[:, i], moments[i]) for i in range(rows)]
    np.testing.assert_array_equal(found, np.asarray(want))
    for t in (0.1, 0.25, 0.5):
        reach = leadtime.first_reach(times, values, starts, ends, t)
        want = [_plain_first(times, values[:, i], starts[i], ends[i], t) for i in range(rows)]
        np.testing.assert_array_equal(reach, np.asarray(want))
    held = leadtime.held(times, values, starts, ends)
    for i in range(rows):
        standing = [j for j, s in enumerate(times.tolist()) if s <= starts[i]][-1:]
        inside = standing + [j for j, s in enumerate(times.tolist()) if starts[i] < s <= ends[i]]
        assert held[i] == any(not math.isnan(values[j, i]) for j in inside)


def test_seven_is_on_the_district_s_own_clock_and_no_zone_is_no_seven() -> None:
    assert leadtime.seven_of(D15, EAST) == _at("2026-12-15T12:00").timestamp()
    assert leadtime.seven_of(D15, "America/Los_Angeles") == _at("2026-12-15T15:00").timestamp()
    # Summer time: 7 AM Eastern is 11:00 UTC.
    assert leadtime.seven_of(date(2027, 3, 15), EAST) == _at("2027-03-15T11:00").timestamp()
    assert math.isnan(leadtime.seven_of(D15, None))
    assert math.isnan(leadtime.seven_of(D15, "Not/AZone"))


# --- one day -------------------------------------------------------------------------------------


def test_a_storm_day_counts_each_chance_as_it_stood_at_each_lead() -> None:
    found, _ = _count([_day()], _storm_versions())
    entry = found[D15]
    assert (entry["closed"], entry["open"], entry["no_zone"]) == (2, 1, 0)
    leads = entry["leads"]
    # 31 hours before 7 AM Eastern (05:00Z Dec 14) the file did not hold the day yet.
    assert "31" not in leads
    # 24 hours ahead every district stood at 1%.
    assert leads["24"] == {"a": {"rows": 3, "models": {"A": [[10, 2, 1]]}}}
    # 15 hours ahead (4 PM Eastern, 21:00Z the day before): the 21:00Z pass.
    assert leads["15"]["a"]["models"]["A"] == [[20, 0, 1], [120, 1, 0], [300, 1, 0]]
    # 10 hours ahead is 10 PM... 2 AM UTC: before the evening issue, so B has no number.
    assert sorted(leads["10"]) == ["a"]
    # 1 hour ahead: A from the 02:00Z pass, B from the morning issue.
    assert leads["1"]["ab"] == {
        "rows": 3,
        "models": {
            "A": [[20, 0, 1], [550, 1, 0], [600, 1, 0]],
            "B": [[100, 0, 1], [200, 1, 0], [600, 1, 0]],
        },
    }
    # First reaches, in tenths of an hour ahead of 7 AM: A at 10% with the 21:00Z pass (15 h),
    # B at its issues only (the evening's at 9 h, the morning's at 1 h).
    first = entry["first"]
    assert first["ab"]["rows"] == 2
    a, b = first["ab"]["models"]["A"], first["ab"]["models"]["B"]
    assert a["10"] == {"ahead": [[150, 2]], "never": 0}
    assert a["25"] == {"ahead": [[100, 1], [150, 1]], "never": 0}
    assert a["50"] == {"ahead": [[100, 2]], "never": 0}
    assert b["10"] == {"ahead": [[10, 1], [90, 1]], "never": 0}
    assert b["25"] == {"ahead": [[90, 1]], "never": 1}
    assert b["50"] == {"ahead": [[10, 1]], "never": 1}
    # No C file: no comparison with C.
    assert "ac" not in first
    assert all("ac" not in blocks for blocks in leads.values())


def test_a_central_district_has_b_ten_hours_ahead_and_c_where_its_file_holds_it() -> None:
    zones = ["America/Chicago"] * 3
    versions = [
        (m, _body(json.loads(data)["days"], _chances(data), zones)) for m, data in _storm_versions()
    ]
    c = {Issue.EVENING: [0.4, math.nan, 0.1], Issue.MORNING: [0.7, math.nan, 0.3]}
    found, _ = _count([_day(c=c)], versions)
    leads = found[D15]["leads"]
    # 7 AM Central is 13:00Z: 10 hours ahead is 03:00Z, the evening issue itself.
    assert leads["10"]["ab"]["models"]["B"] == [[50, 0, 1], [300, 1, 0]]
    assert leads["10"]["abc"]["rows"] == 1
    assert leads["10"]["ac"]["models"]["C"] == [[100, 1, 0], [400, 1, 0]]
    assert found[D15]["first"]["abc"]["rows"] == 2
    assert found[D15]["first"]["ac"]["models"]["C"]["25"] == {
        "ahead": [[20, 1], [100, 1]],
        "never": 0,
    }


def _chances(data: bytes) -> list[list[float]]:
    return [[d["p_no_school"] for d in item["days"]] for item in json.loads(data)["districts"]]


def test_a_version_of_another_edition_or_without_the_district_gives_no_number() -> None:
    versions = _storm_versions()
    other = {**EDITION, "generated_on": "2026-12-01"}
    moment, data = versions[3]
    versions[3] = (moment, _body(json.loads(data)["days"], _chances(data), edition=other))
    # The version standing 10 hours ahead gives no number: an older one's is not used instead.
    found, _ = _count([_day()], versions)
    leads = found[D15]["leads"]
    assert "10" not in leads
    assert leads["15"]["a"]["models"]["A"] == [[20, 0, 1], [120, 1, 0], [300, 1, 0]]
    assert leads["1"]["a"]["models"]["A"] == [[20, 0, 1], [550, 1, 0], [600, 1, 0]]
    # Its first reach of 50% waits for the next version of the rows' edition (3.9 hours ahead).
    assert found[D15]["first"]["a"]["models"]["A"]["50"] == {"ahead": [[39, 2]], "never": 0}
    # A district with no forecast in a version (another state) has no number from it either.
    body = json.loads(versions[2][1])
    body["districts"][1]["days"][1] = {"state": "no_threat"}
    versions[2] = (versions[2][0], json.dumps(body).encode())
    found, _ = _count([_day()], versions)
    assert found[D15]["leads"]["15"]["a"]["rows"] == 2


def test_a_day_s_window_holds_every_row_s_31_hours_in_every_zone_a_district_can_have() -> None:
    assert leadtime.ZONES == (
        "America/Chicago",
        "America/Denver",
        "America/Los_Angeles",
        "America/New_York",
        "America/Phoenix",
    )
    assert set(IANA_ZONES.values()) <= set(leadtime.ZONES)
    assert {z for o in ZONE_OVERRIDES for z in o.zones} <= set(leadtime.ZONES)
    # Winter: 31 hours before 7 AM Eastern (05:00Z the day before) to 7 AM Pacific (15:00Z).
    assert leadtime.window_of(D15) == (_at("2026-12-14T05:00"), _at("2026-12-15T15:00"))
    # Summer time moves both an hour; Arizona keeps its own (7 AM is 14:00Z either way).
    summer = date(2027, 3, 15)
    assert leadtime.window_of(summer) == (_at("2027-03-14T04:00"), _at("2027-03-15T14:00"))
    for day in (D15, summer, date(2026, 11, 2)):
        start, end = leadtime.window_of(day)
        for zone in leadtime.ZONES:
            seven = leadtime.seven_of(day, zone)
            assert start.timestamp() <= seven - leadtime.WINDOW.total_seconds()
            assert seven <= end.timestamp()


def test_a_district_of_a_zone_no_district_can_have_is_left_out_and_counted() -> None:
    zones = [EAST, "America/Anchorage", EAST]
    versions = [
        (m, _body(json.loads(data)["days"], _chances(data), zones)) for m, data in _storm_versions()
    ]
    found, _ = _count([_day()], versions)
    # Its 31 hours need not be in the day's window: it is left out, as one with no zone.
    assert found[D15]["no_zone"] == 1
    assert found[D15]["leads"]["24"]["a"]["rows"] == 2


def test_a_district_no_version_names_a_zone_for_is_left_out_and_counted() -> None:
    versions = [
        (m, data.replace(b'"time_zone": "America/New_York"', b'"time_zone": ""', 1))
        for m, data in _storm_versions()
    ]
    found, _ = _count([_day()], versions)
    assert found[D15]["no_zone"] == 1
    assert found[D15]["leads"]["24"]["a"]["rows"] == 2


# --- the board's rows ----------------------------------------------------------------------------


def _issue_rows(
    day: date, issue: str, rows: Sequence[tuple[int, str, float, float, float]]
) -> pl.DataFrame:
    """Board rows: (district, ZIP code, outcome, B, schools)."""
    return score.frame_of(
        [
            {
                "day": day,
                "issue": issue,
                "district": k,
                "zip": z,
                "state": "NY",
                "region": "northeast",
                "alert": False,
                "storm": False,
                "winter": False,
                "y": y,
                "delayed": 0.0,
                "ours": 0.01,
                "ours_any": 0.01,
                "theirs": b,
                "value": b * 100,
                "weight": w,
            }
            for k, z, y, b, w in rows
        ]
    )


def _c_file(
    day: date, issue: Issue, chances: Mapping[int, int], edition: Mapping[str, Any]
) -> trial_issue.CFile:
    rows = tuple(
        trial_issue.CRow(k, f"36000{k}", "NY", 1, 1, c, c, 0, 0, 0, 1) for k, c in chances.items()
    )
    moment = pairs.issued_at(day, issue)
    return trial_issue.CFile(
        day=day,
        issue=issue,
        issued_at=moment,
        predictions_at="",
        cycle=moment,
        pair_cycle=moment,
        directory=dict(edition),
        model="m",
        morning=None,
        fit=None,
        served="A",
        rows=rows,
    )


def test_a_day_s_rows_are_the_board_s_districts_with_b_their_schools_mean_and_c_their_file_s() -> (
    None
):
    evening = _issue_rows(
        D15, "evening", [(4, "10001", 1.0, 0.2, 1.0), (4, "10002", 1.0, 0.5, 3.0)]
    )
    morning = _issue_rows(
        D15,
        "morning",
        [(4, "10001", 1.0, 0.4, 1.0), (4, "10002", 1.0, 0.6, 3.0), (7, "10003", 0.0, 0.1, 2.0)],
    )
    other = {**EDITION, "generated_on": "2026-01-01"}
    issues = [
        BoardIssue(D15, "evening", EDITION, evening),
        BoardIssue(D15, "morning", EDITION, morning),
        BoardIssue(
            date(2026, 12, 16),
            "evening",
            other,
            evening.with_columns(pl.lit(date(2026, 12, 16)).alias("day")),
        ),
    ]
    files = {
        (D15, "evening"): _c_file(D15, Issue.EVENING, {4: 30, 9: 50}, EDITION),
        (D15, "morning"): _c_file(D15, Issue.MORNING, {7: 20}, other),
    }
    days = leadtime.days_from(issues, files)
    assert [d.day for d in days] == [D15, date(2026, 12, 16)]
    first = days[0]
    assert first.district.tolist() == [4, 7]
    assert first.y.tolist() == [1.0, 0.0]
    # B: each issue's school-weighted mean over the district's ZIP codes; none where the issue
    # holds no row of it.
    np.testing.assert_allclose(first.b[Issue.EVENING], [(0.2 + 1.5) / 4, math.nan])
    np.testing.assert_allclose(first.b[Issue.MORNING], [(0.4 + 1.8) / 4, 0.1])
    # C: the evening file's (district 9 is not on the board); the morning file is of another
    # edition, so it gives none.
    np.testing.assert_allclose(first.c[Issue.EVENING], [0.3, math.nan])
    assert np.isnan(first.c[Issue.MORNING]).all()
    # A day counted in its own (earlier) edition.
    assert days[1].edition == other
    # Of two editions in one day, the morning's counts.
    mixed = [
        BoardIssue(D15, "evening", other, evening),
        BoardIssue(D15, "morning", EDITION, morning),
    ]
    found = leadtime.days_from(mixed, {})
    assert found[0].edition == EDITION
    assert np.isnan(found[0].b[Issue.EVENING]).all()


def test_the_digest_follows_the_outcomes_the_edition_and_the_issues_held() -> None:
    base = _day()
    assert base.digest() == _day().digest()
    assert replace(base, y=np.array([1.0, 1.0, 1.0])).digest() != base.digest()
    assert replace(base, edition={**EDITION, "schools": 10}).digest() != base.digest()
    with_c = _day(c={Issue.MORNING: [0.1, 0.2, 0.3]})
    assert with_c.digest() != base.digest()
    # The values themselves are not in it: they never change once made.
    assert (
        _day(b={Issue.EVENING: [0.9, 0.9, 0.9], Issue.MORNING: [0.1, 0.1, 0.1]}).digest()
        == base.digest()
    )


# --- reading the versions ------------------------------------------------------------------------


def test_each_version_is_read_once_for_every_day_its_window_holds() -> None:
    d16 = date(2026, 12, 16)
    found, passes = _count([_day(), _day(day=d16)], _storm_versions())
    assert sorted(found) == [D15, d16]
    assert passes.listed == 1
    assert sorted(passes.reads, key=int) == [str(i) for i in range(7)]
    # Dec 16 at 60% from the 16:00Z pass: 20 hours ahead of 7 AM Eastern, its first reach.
    assert found[d16]["first"]["a"]["models"]["A"]["50"] == {"ahead": [[200, 2]], "never": 0}
    # 31 hours ahead of Dec 16 (05:00Z Dec 15) the file held Dec 14 and 15 only.
    assert "31" not in found[d16]["leads"]
    assert found[d16]["leads"]["24"]["a"]["models"]["A"] == [[10, 2, 1]]


def test_a_day_whose_versions_are_not_read_in_time_waits() -> None:
    passes = Passes(_storm_versions())
    ticks = iter(range(100))
    start = _at("2026-12-17T00:00")

    def clock() -> datetime:
        return start + timedelta(seconds=60 * next(ticks))

    said: list[str] = []
    found = leadtime.counted(
        passes, [_day(), _day(day=date(2026, 12, 16))], clock, said.append, timedelta(seconds=370)
    )
    # A minute a read: Dec 15's five versions (to 7 AM Pacific, 15:00Z Dec 15) and the one after
    # them are read within the budget; Dec 16's last is not, so it waits.
    assert sorted(found) == [D15]
    assert any("budget" in s for s in said)


def test_a_day_whose_window_is_not_over_waits() -> None:
    passes = Passes(_storm_versions()[:4])
    found = leadtime.counted(passes, [_day()], lambda: _at("2026-12-15T13:00"), lambda _t: None)
    assert found == {}
    later = leadtime.counted(passes, [_day()], lambda: _at("2026-12-16T01:00"), lambda _t: None)
    assert sorted(later) == [D15]


def test_a_read_that_fails_keeps_the_days_read_before_it() -> None:
    class Refused(Passes):
        def read(self, version: str) -> bytes:
            if version == "6":
                raise httpx.HTTPStatusError(
                    "429",
                    request=httpx.Request("GET", "https://raw.invalid/"),
                    response=httpx.Response(429),
                )
            return super().read(version)

    said: list[str] = []
    found = leadtime.counted(
        Refused(_storm_versions()),
        [_day(), _day(day=date(2026, 12, 16))],
        lambda: _at("2026-12-17T00:00"),
        said.append,
    )
    # Dec 15's versions were all read before the refusal; Dec 16's last was not: it waits.
    assert sorted(found) == [D15]
    assert any("was not read" in s for s in said)


def test_a_refused_version_in_two_days_windows_stops_the_run_there() -> None:
    class Refused(Passes):
        def read(self, version: str) -> bytes:
            if version == "4":  # 08:05Z Dec 15: in Dec 15's window and in Dec 16's
                self.reads.append(version)
                raise httpx.ConnectError("refused")
            return super().read(version)

    passes = Refused(_storm_versions())
    said: list[str] = []
    found = leadtime.counted(
        passes, [_day(), _day(day=date(2026, 12, 16))], lambda: _at("2026-12-17T00:00"), said.append
    )
    # Dec 15's window was not all read, nor Dec 16's: neither is counted, and nothing after the
    # refused version is read.
    assert found == {}
    assert passes.reads == ["0", "1", "2", "3", "4"]
    assert sum("was not read" in s for s in said) == 1


def test_a_listing_that_fails_stops_the_run_and_keeps_the_days_read_before() -> None:
    class Down(Passes):
        def commits(self, since: datetime, until: datetime) -> list[tuple[datetime, str]]:
            if since < _at("2026-12-14T00:00"):
                raise httpx.ConnectError(f"down from {since} to {until}")
            return super().commits(since, until)

    passes = Down(_storm_versions())
    said: list[str] = []
    found = leadtime.counted(
        passes,
        [_day(), _day(day=date(2026, 12, 9)), _day(day=date(2026, 12, 2))],
        lambda: _at("2026-12-17T00:00"),
        said.append,
    )
    # Dec 15's group first: counted; Dec 9's listing fails: the run stops there.
    assert sorted(found) == [D15]
    assert sum("were not listed" in s for s in said) == 1


def test_a_version_that_does_not_read_gives_no_number_and_is_said() -> None:
    versions = _storm_versions()
    versions[2] = (versions[2][0], b"{cut")
    said: list[str] = []
    found = leadtime.counted(
        Passes(versions), [_day()], lambda: _at("2026-12-17T00:00"), said.append
    )
    assert any("does not read" in s for s in said)
    # The version standing 15 hours ahead did not read: no number then, the older one's unused.
    assert "15" not in found[D15]["leads"]
    assert found[D15]["leads"]["24"]["a"]["models"]["A"] == [[10, 2, 1]]


# --- the file ------------------------------------------------------------------------------------


def test_the_file_counts_a_day_again_only_when_its_digest_changes_and_never_prunes() -> None:
    now = _at("2026-12-17T00:00")

    def update(
        held: bytes | None, days: Sequence[Day], **limits: Any
    ) -> tuple[bytes | None, Passes]:
        passes = Passes(_storm_versions())
        body = leadtime.update(
            held, days, passes, now, clock=lambda: now, say=lambda _t: None, **limits
        )
        return body, passes

    first, passes = update(None, [_day()])
    assert first is not None
    assert passes.reads
    held = leadtime.days_of(first)
    assert sorted(held) == [D15]
    body = json.loads(first)
    assert body["leads"] == [31, 24, 15, 10, 1]
    assert body["thresholds"] == [10, 25, 50]
    assert body["comparisons"] == {
        "a": ["A"],
        "ab": ["A", "B"],
        "ac": ["A", "C"],
        "abc": ["A", "B", "C"],
    }
    # Nothing new: nothing read, nothing written.
    again, passes = update(first, [_day()])
    assert again is None
    assert passes.reads == []
    # A later day widened the audience: the day is counted again.
    wider, passes = update(first, [_day(y=(1.0, 1.0, 1.0))])
    assert wider is not None
    assert passes.reads
    assert leadtime.days_of(wider)[D15]["closed"] == 3
    # A day the board no longer holds is kept as held.
    kept, _ = update(wider, [])
    assert kept is None
    # At most max_days a run, newest first.
    days = [_day(day=D15), _day(day=date(2026, 12, 16))]
    some, _ = update(None, days, max_days=1)
    assert some is not None
    assert sorted(leadtime.days_of(some)) == [date(2026, 12, 16)]


def _update(
    held: bytes | None, days: Sequence[Day], passes: Passes | None = None, **limits: Any
) -> tuple[bytes | None, Passes]:
    now = _at("2026-12-17T00:00")
    passes = passes or Passes(_storm_versions())
    body = leadtime.update(
        held, days, passes, now, clock=lambda: now, say=lambda _t: None, **limits
    )
    return body, passes


def _entries(data: bytes | None) -> dict[str, bytes]:
    """Each day the file holds, as its own bytes."""
    assert data is not None
    return {
        item["day"]: json.dumps(item, sort_keys=True).encode() for item in json.loads(data)["days"]
    }


def test_a_held_day_is_kept_byte_for_byte_when_other_days_are_counted() -> None:
    d16 = date(2026, 12, 16)
    first, _ = _update(None, [_day()])
    held = _entries(first)
    # Only Dec 16 on the board now, or Dec 15 unchanged beside it: Dec 15 is kept as it was.
    for days in ([_day(day=d16)], [_day(), _day(day=d16)]):
        after, passes = _update(first, days)
        found = _entries(after)
        assert sorted(found) == ["2026-12-15", "2026-12-16"]
        assert found["2026-12-15"] == held["2026-12-15"]
        assert "0" not in passes.reads  # Dec 15's own first version is not read again


def test_new_days_go_first_newest_first_and_at_most_two_are_counted_again() -> None:
    def changed(day: date) -> Day:
        return _day(day=day, y=(1.0, 1.0, 1.0))

    old = [date(2026, 12, d) for d in (1, 2, 3, 4)]
    held = {d: {"rows_sha256": _day(day=d).digest()} for d in old}
    new = [date(2026, 12, d) for d in (8, 9, 10)]
    days = [changed(d) for d in old] + [_day(day=d) for d in new]
    picked = [d.day for d in leadtime.to_count(held, days)]
    assert picked == [new[2], new[1], new[0], old[3]]
    # With no new day, two counted again, newest first; with four new days, none.
    assert [d.day for d in leadtime.to_count(held, days[:4])] == [old[3], old[2]]
    more = [_day(day=date(2026, 12, d)) for d in (8, 9, 10, 11)]
    assert all(d.day.day >= 8 for d in leadtime.to_count(held, days[:4] + more))
    # A day the held file holds with its digest unchanged waits for nothing.
    assert leadtime.to_count(held, [_day(day=old[0])]) == []


def test_a_new_day_is_counted_before_a_held_day_whose_digest_changed() -> None:
    d16 = date(2026, 12, 16)
    first, _ = _update(None, [_day()])
    # Dec 15's truth changed and Dec 16 is new: with one day a run, Dec 16 is the one.
    after, _ = _update(first, [_day(y=(1.0, 1.0, 1.0)), _day(day=d16)], max_days=1)
    found = leadtime.days_of(after)
    assert sorted(found) == [D15, d16]
    assert found[D15] == leadtime.days_of(first)[D15]


def _shifted(versions: list[tuple[datetime, bytes]], back: int) -> list[tuple[datetime, bytes]]:
    """The same versions ``back`` days earlier, their days with them."""
    found = []
    for moment, data in versions:
        body = json.loads(data)
        body["days"] = [
            (date.fromisoformat(d) - timedelta(days=back)).isoformat() for d in body["days"]
        ]
        found.append((moment - timedelta(days=back), json.dumps(body).encode()))
    return found


def test_the_groups_are_read_in_the_order_of_the_days_to_count() -> None:
    passes = Passes(_shifted(_storm_versions(), 6) + _storm_versions())
    ticks = iter(range(100))
    start = _at("2026-12-17T00:00")

    def clock() -> datetime:
        return start + timedelta(seconds=60 * next(ticks))

    d16, d10 = date(2026, 12, 16), date(2026, 12, 10)
    found = leadtime.counted(
        passes, [_day(day=d16), _day(day=d10)], clock, lambda _t: None, timedelta(seconds=250)
    )
    # Dec 16 first: its four versions (the one standing at its start and three more) fit the
    # budget; Dec 10's group would come next, and waits.
    assert sorted(found) == [d16]
    assert sorted(passes.reads, key=int) == ["10", "11", "12", "13"]


@pytest.mark.parametrize(
    ("day", "at10", "evening", "morning", "at31"),
    [
        # Standard time: B 10 hours ahead in every zone but ET.
        (date(2027, 3, 12), 4, [90, 100, 110, 110, 120], [10, 20, 30, 30, 40], 0),
        # The Monday after the clocks go forward (Mar 14), and the day after it: not in CT either.
        (date(2027, 3, 15), 3, [80, 90, 100, 110, 110], [0, 10, 20, 30, 30], 0),
        (date(2027, 3, 16), 3, [80, 90, 100, 110, 110], [0, 10, 20, 30, 30], 0),
        # The Monday after they go back: midnight PT the day before is 32 hours ahead in PT.
        (date(2027, 11, 8), 4, [90, 100, 110, 110, 120], [10, 20, 30, 30, 40], 1),
    ],
)
def test_the_hours_a_number_is_ahead_on_both_sides_of_a_clock_change(
    day: date, at10: int, evening: list[int], morning: list[int], at31: int
) -> None:
    # One closing in each zone a district can have. The page's words name these hours and zones
    # (web/src/copy-account.ts, ``early``; web/src/admin/tests/leadtime.test.ts holds them there).
    n = len(leadtime.ZONES)
    sevens = np.array([leadtime.seven_of(day, zone) for zone in leadtime.ZONES])
    midnight = datetime.combine(
        day - timedelta(days=1), datetime.min.time(), tzinfo=ZoneInfo("America/Los_Angeles")
    )
    a = Model(np.array([midnight.timestamp() + 300.0]), np.full((1, n), 0.2))
    b = {Issue.EVENING: [0.3] * n, Issue.MORNING: [0.6] * n}
    entry = leadtime.entry_of(_day([1.0] * n, b=b, day=day), a, sevens)
    assert "ab" not in entry["leads"].get("15", {})
    assert entry["leads"]["10"]["ab"]["rows"] == at10
    assert entry["leads"].get("31", {"a": {"rows": 0}})["a"]["rows"] == at31
    reached = entry["first"]["ab"]["models"]["B"]
    ahead = {t: [h for h, k in reached[t]["ahead"] for _ in range(k)] for t in ("25", "50")}
    assert ahead == {"25": evening, "50": morning}


def _clock(at: datetime) -> Callable[[], datetime]:
    return lambda: at


def test_runs_that_count_nothing_are_counted_until_one_counts() -> None:
    class Refused(Passes):
        def read(self, version: str) -> bytes:
            raise httpx.ConnectError(f"refused {version}")

    said: list[str] = []
    data: bytes | None = None
    for run in range(1, 4):
        now = _at("2026-12-17T00:00") + timedelta(hours=run)
        data = leadtime.update(
            data, [_day()], Refused(_storm_versions()), now, clock=_clock(now), say=said.append
        )
        held = leadtime.held_of(data)
        assert held.stalled_runs == run
        assert held.days == {}
        # The time a day was last counted is kept (none was: the first file's own).
        assert held.updated_at == "2026-12-17T01:00:00Z"
    assert any("no day counted this run (3 in a row)" in s for s in said)
    later = _at("2026-12-18T00:00")
    data = leadtime.update(
        data, [_day()], Passes(_storm_versions()), later, clock=lambda: later, say=said.append
    )
    held = leadtime.held_of(data)
    assert (held.stalled_runs, sorted(held.days), held.updated_at) == (
        0,
        [D15],
        "2026-12-18T00:00:00Z",
    )


def test_a_run_with_nothing_left_to_count_ends_the_runs_in_a_row() -> None:
    # Two runs could not read the day they had to count, and then it is on the board no more: the
    # run after them has nothing to count, so a later run that counts none is the first in a row,
    # never the third.
    class Refused(Passes):
        def read(self, version: str) -> bytes:
            raise httpx.ConnectError(f"refused {version}")

    said: list[str] = []

    def run(data: bytes | None, days: list[leadtime.Day], hours: int) -> bytes | None:
        now = _at("2026-12-17T00:00") + timedelta(hours=hours)
        refused = Refused(_storm_versions())
        return leadtime.update(data, days, refused, now, clock=_clock(now), say=said.append)

    data, _ = _update(None, [_day()])
    counted = leadtime.held_of(data)
    waits = _day(day=date(2026, 12, 16))
    for hours in (1, 2):
        data = run(data, [_day(), waits], hours)
    assert leadtime.held_of(data).stalled_runs == 2
    data = run(data, [_day()], 3)
    # The days and the time a day was last counted stay as they were.
    assert leadtime.held_of(data) == counted
    assert "how early: no day waits: the 2 runs that counted none are over" in said
    # Written once: the next run with nothing to count writes nothing.
    assert run(data, [_day()], 4) is None
    assert leadtime.held_of(run(data, [_day(), waits], 5)).stalled_runs == 1


def test_a_held_planned_break_day_is_dropped_and_never_counted_again() -> None:
    # A file held from before the truth left out planned break days: Dec 15 beside a copy of it
    # dated Dec 18, the first day of the winter break (``calendar.likely_break``).
    said: list[str] = []
    first, _ = _update(None, [_day()])
    assert first is not None
    body = json.loads(first)
    (entry,) = body["days"]
    body["days"].append({**entry, "day": "2026-12-18"})
    body["stalled_runs"] = 2
    held = json.dumps(body, separators=(",", ":"), sort_keys=True).encode()
    assert sorted(leadtime.days_of(held)) == [D15, date(2026, 12, 18)]
    now = _at("2026-12-21T09:00")
    passes = Passes(_storm_versions())
    # Nothing to count (Dec 15's digest is the same; Dec 18's rows, if any, are not counted):
    # the file is written without Dec 18, its time as held and no run in a row left (no day
    # waits), nothing read.
    after = leadtime.update(
        held,
        [_day(), _day(day=date(2026, 12, 18))],
        passes,
        now,
        clock=lambda: now,
        say=said.append,
    )
    found = leadtime.held_of(after)
    assert sorted(found.days) == [D15]
    assert found.days[D15] == leadtime.days_of(first)[D15]
    assert (found.updated_at, found.stalled_runs) == (body["updated_at"], 0)
    assert passes.reads == []
    assert "how early: 1 held days dropped: planned break days" in said
    # Then nothing is left to drop or count: nothing is written.
    assert _update(after, [_day()])[0] is None


def test_a_first_file_with_nothing_counted_holds_no_day() -> None:
    now = _at("2026-12-17T00:00")
    body = leadtime.update(None, [], Passes([]), now, clock=lambda: now, say=lambda _t: None)
    assert body is not None
    assert json.loads(body)["days"] == []


@pytest.mark.parametrize(
    "data",
    [
        b"not json",
        b"[]",
        json.dumps({"schema_version": 2, "days": []}).encode(),
        json.dumps(
            {"schema_version": 1, "scale": 100, "leads": [31, 24, 15, 10, 1], "days": []}
        ).encode(),
        json.dumps({"schema_version": 1, "scale": 1000, "leads": [24], "days": []}).encode(),
        json.dumps(
            {
                "schema_version": 1,
                "scale": 1000,
                "leads": [31, 24, 15, 10, 1],
                "days": [{"day": "x"}],
            }
        ).encode(),
        json.dumps(
            {
                "schema_version": 1,
                "scale": 1000,
                "leads": [31, 24, 15, 10, 1],
                "days": [{"day": "2026-12-15", "rows_sha256": 1, "leads": {}}],
            }
        ).encode(),
        json.dumps(
            {
                "schema_version": 1,
                "scale": 1000,
                "leads": [31, 24, 15, 10, 1],
                "stalled_runs": -1,
                "days": [],
            }
        ).encode(),
    ],
)
def test_a_file_that_does_not_read_is_never_written_over(data: bytes) -> None:
    now = _at("2026-12-17T00:00")
    with pytest.raises(leadtime.LeadTimeError):
        leadtime.update(
            data, [_day()], Passes(_storm_versions()), now, clock=lambda: now, say=lambda _t: None
        )


def test_the_lead_time_file_is_kept_for_good_and_read_through_the_writer(tmp_path: Path) -> None:
    assert leadtime.KEY == "v1/competitor/leadtime.json"
    assert leadtime.KEY.startswith(pairs.KEPT_FOR_GOOD)
    assert not leadtime.KEY.startswith(pairs.PRUNABLE)
    writer = DirPublisher(tmp_path)
    writer.write({leadtime.KEY: b"now"})

    def answer(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"stale")

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        store = cli.PagesStore(cli.Http(client), "https://live.invalid/", writer)
        assert store.read(leadtime.KEY) == b"now"


def test_the_history_lists_every_version_of_the_window_with_the_one_standing_before_it() -> None:
    asked: list[dict[str, str]] = []
    commits = [
        {"sha": f"s{i}", "commit": {"committer": {"date": f"2026-12-14T{i:02d}:30:00Z"}}}
        for i in range(1, 23)
    ]

    def answer(request: httpx.Request) -> httpx.Response:
        params = dict(request.url.params)
        asked.append(params)
        if "since" not in params:  # the one standing at the window's start
            return httpx.Response(
                200, json=[{"sha": "s0", "commit": {"committer": {"date": "2026-12-13T23:00:00Z"}}}]
            )
        page, size = int(params["page"]), int(params["per_page"])
        assert size == 100
        newest_first = commits[::-1] + [commits[0]] * 90  # GitHub's order; a long second page
        return httpx.Response(200, json=newest_first[(page - 1) * size : page * size])

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        history = cli.History(cli.Http(client), "token")
        found = history.commits(_at("2026-12-14T00:00"), _at("2026-12-14T20:30"))
    assert [sha for _, sha in found] == ["s0"] + [f"s{i}" for i in range(1, 21)]
    assert [p.get("page") for p in asked] == ["1", "2", None]
    assert asked[0]["path"] == cli.PREDICTIONS_KEY
    assert asked[0]["since"] == "2026-12-14T00:00:00Z"
    assert asked[0]["until"] == "2026-12-14T20:30:00Z"
    assert asked[2]["until"] == "2026-12-14T00:00:00Z"
    assert asked[2]["per_page"] == "1"


def _history(
    token: str | None, answer: Any
) -> tuple[cli.History, list[httpx.Request], httpx.Client]:
    asked: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        found: httpx.Response = answer(request)
        return found

    client = httpx.Client(transport=httpx.MockTransport(handle))
    return cli.History(cli.Http(client), token), asked, client


def test_with_the_job_s_token_every_call_is_authenticated_and_versions_come_from_the_api() -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        left = {"x-ratelimit-remaining": "950"}
        if request.url.path.endswith("/commits"):
            return httpx.Response(200, json=[], headers=left)
        return httpx.Response(200, content=b"version", headers=left)

    history, asked, client = _history("job-token", answer)
    with client:
        history.commits(_at("2026-12-14T00:00"), _at("2026-12-14T20:30"))
        assert history.read("abc123") == b"version"
    assert all(r.headers["Authorization"] == "Bearer job-token" for r in asked)
    read = asked[-1]
    assert read.url.host == "api.github.com"
    assert read.url.path == f"/repos/{cli.LIVE_REPOSITORY}/contents/{cli.PREDICTIONS_KEY}"
    assert dict(read.url.params) == {"ref": "abc123"}
    assert read.headers["Accept"] == "application/vnd.github.raw+json"
    assert history.remaining == 950


def test_without_a_token_the_versions_come_from_raw_unauthenticated() -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/commits"):
            return httpx.Response(200, json=[])
        return httpx.Response(200, content=b"version")

    history, asked, client = _history(None, answer)
    with client:
        assert history.read("abc123") == b"version"
        history.commits(_at("2026-12-14T00:00"), _at("2026-12-14T20:30"))
    assert str(asked[0].url) == (
        f"https://raw.githubusercontent.com/{cli.LIVE_REPOSITORY}/abc123/{cli.PREDICTIONS_KEY}"
    )
    assert all("Authorization" not in r.headers for r in asked)


def test_the_version_reads_leave_the_hour_s_last_calls_to_the_pairs() -> None:
    left = iter([str(cli.API_RESERVE + 1), str(cli.API_RESERVE)])

    def answer(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"v", headers={"x-ratelimit-remaining": next(left)})

    history, asked, client = _history("job-token", answer)
    with client:
        assert history.read("a") == b"v"
        assert history.read("b") == b"v"
        with pytest.raises(cli.ApiReserveError):
            history.read("c")
    # The third read was not even asked for.
    assert len(asked) == 2


def test_a_refused_version_read_is_not_tried_again_and_a_server_error_is() -> None:
    codes = iter([502, 200, 403])

    def answer(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(next(codes), content=b"v")

    history, asked, client = _history("job-token", answer)
    with client:
        assert history.read("a") == b"v"
        with pytest.raises(httpx.HTTPStatusError):
            history.read("b")
    assert len(asked) == 3


# --- in competitor score -------------------------------------------------------------------------


def _world_versions() -> list[tuple[datetime, bytes]]:
    """The test world's file (_scored's DAY, Dec 7) as passes published it, rising overnight."""
    from competitor.test_trial_pass import _predictions  # noqa: PLC0415 - the world's own file

    def at(p: float) -> bytes:
        found = _predictions()
        found["days"] = ["2026-12-06", "2026-12-07"]
        for item in found["districts"]:
            item["days"] = [
                {"state": "forecast", "p_no_school": 0.01},
                {**item["days"][0], "p_no_school": p},
            ]
        return json.dumps(found).encode()

    return [
        (_at("2026-12-06T08:05"), at(0.01)),
        (_at("2026-12-06T21:30"), at(0.2)),
        (_at("2026-12-07T02:00"), at(0.62)),
    ]


def test_competitor_score_writes_how_early_beside_the_leaderboard(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    store, world, fresh_frame, fresh, trialed = _scored(tmp_path)
    settings = _settings()
    monkeypatch.setattr(trial, "load_settings", lambda: settings)
    now = _at("2026-12-09T13:00")
    passes = Passes(_world_versions())
    files = cli.leadtime_files(
        store, passes, fresh_frame, fresh, world.directory, {}, trialed, now, clock=lambda: now
    )
    assert sorted(files) == [leadtime.KEY]
    days = leadtime.days_of(files[leadtime.KEY])
    assert sorted(days) == [DAY]
    entry = days[DAY]
    closed = int(fresh_frame.filter(pl.col("y") > 0.5)["district"].n_unique())
    assert entry["closed"] == closed
    # The C files of the day's two issues are counted beside A and B.
    assert sorted(entry["first"]) == ["a", "ab", "abc", "ac"]
    # 7 AM Eastern on Dec 7 is 12:00Z: 15 hours ahead the 08:05Z pass stood (1%), 10 hours
    # ahead the 02:00Z one (62%); 10% first at the 21:30Z pass, 14.5 hours ahead.
    assert entry["leads"]["15"]["a"]["models"]["A"] == [[10, closed, entry["open"]]]
    assert entry["leads"]["10"]["a"]["models"]["A"] == [[620, closed, entry["open"]]]
    assert entry["first"]["a"]["models"]["A"]["10"] == {"ahead": [[145, closed]], "never": 0}
    store.write(files)
    # Nothing new: nothing written.
    assert (
        cli.leadtime_files(store, passes, fresh_frame, fresh, world.directory, {}, trialed, now)
        == {}
    )
    # The trial's part failed: nothing is counted (its C files were not read).
    failed = trial_board.Result(key={"error": "x"})
    assert (
        cli.leadtime_files(store, passes, fresh_frame, fresh, world.directory, {}, failed, now)
        == {}
    )
    assert "the trial's part did not read" in capsys.readouterr().out

    # The versions do not list: nothing written, and nothing stops the board.
    class Down(Passes):
        def commits(self, since: datetime, until: datetime) -> list[tuple[datetime, str]]:
            raise httpx.ConnectError(f"down from {since} to {until}")

    # The versions do not list: nothing is counted and nothing stops the board; the held days are
    # written again with one more stalled run (the time a day was last counted kept), and from
    # the third such run in a row the job warns.
    empty = leadtime.body_of({}, now)
    store.write({leadtime.KEY: empty})
    for run in (1, 2, 3):
        later = now + timedelta(hours=run)
        written = cli.leadtime_files(
            store, Down([]), fresh_frame, fresh, world.directory, {}, trialed, later
        )
        held = leadtime.held_of(written[leadtime.KEY])
        assert (held.days, held.stalled_runs, held.updated_at) == ({}, run, "2026-12-09T13:00:00Z")
        store.write(written)
    out = capsys.readouterr().out
    assert out.count("were not listed") == 3
    assert out.count("::warning::competitor: how early: no day counted for") == 1
    assert "::warning::competitor: how early: no day counted for 3 runs in a row" in out
    # A held file that does not read is never written over.
    store.write({leadtime.KEY: b"broken"})
    assert (
        cli.leadtime_files(store, passes, fresh_frame, fresh, world.directory, {}, trialed, now)
        == {}
    )
    assert store.read(leadtime.KEY) == b"broken"


# --- the web's golden fixture --------------------------------------------------------------------


GOLDEN_START = date(2026, 12, 1)
GOLDEN_TRIAL = date(2026, 12, 10)
GOLDEN_END = date(2026, 12, 18)
GOLDEN_ZONES = (
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "America/Anchorage",
    "Pacific/Honolulu",
)
"""The zones of the made-up districts: Alaska's and Hawaii's 7 AM come late enough for the file
to hold the day 31 hours before it."""
GOLDEN_CASES: Sequence[tuple[str, str | None, str | None]] = (
    ("a", None, None),
    ("ab", None, None),
    ("ac", None, None),
    ("abc", None, None),
    ("ab", "2026-12-07", "2026-12-11"),
    ("a", "2026-12-15", "2026-12-15"),
    ("abc", "2026-12-14", "2026-12-18"),
)
"""Each case: the comparison and the first and last day (``None``: open)."""


@dataclass(frozen=True)
class GoldenDay:
    """A made-up day: its rows, A's versions for them and each row's 7 AM."""

    found: Day
    a: Model
    sevens: Floats


def _golden_days() -> list[GoldenDay]:
    """SYNTHETIC: every weekday from Dec 1 to Dec 18, 2026, 12 to 30 districts in six zones, A
    rising through the night where a storm comes (whole percents, the file taking on the day at
    midnight in Los Angeles), B and C at their issues on their own grids (B tenths, C whole
    percents, C from Dec 10), now and then an issue or a district missing."""
    rng = np.random.default_rng(20261220)
    found: list[GoldenDay] = []
    day = GOLDEN_START
    while day <= GOLDEN_END:
        if day.isoweekday() > 5:
            day += timedelta(days=1)
            continue
        n = int(rng.integers(12, 31))
        storm = rng.random(n) < (0.6 if rng.random() < 0.3 else 0.1)
        y = (rng.random(n) < np.where(storm, 0.7, 0.03)).astype(np.float64)
        zones = rng.choice(len(GOLDEN_ZONES), n)
        sevens = np.array([leadtime.seven_of(day, GOLDEN_ZONES[z]) for z in zones])
        held_from = datetime.combine(
            day - timedelta(days=1), datetime.min.time(), tzinfo=ZoneInfo("America/Los_Angeles")
        ).timestamp()
        start = held_from - 3 * 3600
        times = np.sort(start + rng.choice(np.arange(0, 40 * 3600, 60), 70, replace=False)).astype(
            float
        )
        rise = rng.uniform(0, 1, n) * np.where(storm, 1.0, 0.15)
        when = rng.uniform(held_from, held_from + 30 * 3600, n)
        values = np.where(times[:, None] >= when[None, :], rise[None, :], 0.0)
        values = (
            np.clip(np.round((0.01 + values + rng.normal(0, 0.02, values.shape)) * 100), 1, 99)
            / 100
        )
        values[times < held_from, :] = np.nan
        values[rng.random(values.shape) < 0.03] = np.nan
        if rng.random() < 0.15:
            sevens[int(rng.integers(0, n))] = np.nan  # a district with no zone
        b = {}
        c = {}
        for issue in leadtime.ISSUES:
            gone = rng.random() < 0.1
            tenths = np.clip(np.round((rise * 100 + rng.normal(0, 8, n)) * 10) / 10, 0, 99) / 100
            tenths[rng.random(n) < 0.1] = np.nan
            b[issue] = np.full(n, np.nan) if gone else tenths
            whole = np.clip(np.round(rise * 100 + rng.normal(0, 5, n)), 1, 99) / 100
            c[issue] = whole if day >= GOLDEN_TRIAL and rng.random() < 0.9 else np.full(n, np.nan)
        found.append(
            GoldenDay(
                Day(day, dict(EDITION), np.arange(n, dtype=np.int64), y, b, c),
                Model(times, values),
                sevens,
            )
        )
        day += timedelta(days=1)
    return found


def _plain_rows(g: GoldenDay) -> list[dict[str, Any]]:
    """Each row's chances at each lead and first reaches, by a plain walk (not the module's)."""
    issue_times = np.array([pairs.issued_at(g.found.day, i).timestamp() for i in leadtime.ISSUES])
    rows: list[dict[str, Any]] = []
    for i in range(len(g.found.district)):
        end = float(g.sevens[i])
        if math.isnan(end):
            continue
        start = end - leadtime.WINDOW.total_seconds()
        models = {
            "A": (g.a.times, g.a.values[:, i]),
            "B": (issue_times, np.array([g.found.b[s][i] for s in leadtime.ISSUES])),
            "C": (issue_times, np.array([g.found.c[s][i] for s in leadtime.ISSUES])),
        }
        row: dict[str, Any] = {"y": float(g.found.y[i]), "at": {}, "first": {}, "held": {}}
        for m, (times, values) in models.items():
            row["at"][m] = {
                lead: _plain_at(times, values, end - lead * 3600.0) for lead in leadtime.LEADS
            }
            row["first"][m] = {
                t: _plain_first(times, values, start, end, t / 100) for t in leadtime.THRESHOLDS
            }
            standing = [j for j, s in enumerate(times.tolist()) if s <= start][-1:]
            inside = standing + [j for j, s in enumerate(times.tolist()) if start < s <= end]
            row["held"][m] = any(not math.isnan(values[j]) for j in inside)
        rows.append(row)
    return rows


def _plain_summary(
    rows_by_day: Mapping[date, list[dict[str, Any]]], comparison: str
) -> dict[str, Any]:
    """What the page shows, from the rows themselves."""
    names = leadtime.COMPARISONS[comparison]
    leads: dict[str, Any] = {}
    for lead in leadtime.LEADS:
        used = [
            (day, r)
            for day, rows in sorted(rows_by_day.items())
            for r in rows
            if all(not math.isnan(r["at"][m][lead]) for m in names)
        ]
        days = sorted({day.isoformat() for day, _ in used})
        models = {}
        for m in names:
            closed = [r["at"][m][lead] for _, r in used if r["y"] > 0.5]
            opened = [r["at"][m][lead] for _, r in used if r["y"] <= 0.5]
            every = [(r["at"][m][lead], r["y"]) for _, r in used]
            models[m] = {
                "closed": len(closed),
                "open": len(opened),
                "median": statistics.median(closed) if closed else None,
                "closed_at": {
                    str(t): sum(p >= t / 100 - 1e-9 for p in closed) / len(closed)
                    if closed
                    else None
                    for t in leadtime.THRESHOLDS
                },
                "open_at": {
                    str(t): sum(p >= t / 100 - 1e-9 for p in opened) / len(opened)
                    if opened
                    else None
                    for t in leadtime.THRESHOLDS
                },
                "brier": sum((p - y) ** 2 for p, y in every) / len(every) if every else None,
            }
        leads[str(lead)] = {
            "rows": len(used),
            "days": len(days),
            "from": days[0] if days else None,
            "to": days[-1] if days else None,
            "models": models,
        }
    closings = [
        (day, r)
        for day, rows in sorted(rows_by_day.items())
        for r in rows
        if r["y"] > 0.5 and all(r["held"][m] for m in names)
    ]
    days = sorted({day.isoformat() for day, _ in closings})
    first_models = {}
    for m in names:
        per: dict[str, Any] = {}
        for t in leadtime.THRESHOLDS:
            reached = [
                math.floor(r["first"][m][t] / 360 + 1e-9) / 10
                for _, r in closings
                if not math.isnan(r["first"][m][t])
            ]
            per[str(t)] = {
                "reached": len(reached),
                "median_hours": statistics.median(reached) if reached else None,
                "never": sum(math.isnan(r["first"][m][t]) for _, r in closings),
            }
        first_models[m] = per
    first = {
        "rows": len(closings),
        "days": len(days),
        "from": days[0] if days else None,
        "to": days[-1] if days else None,
        "models": first_models,
    }
    return {"comparison": comparison, "leads": leads, "first": first}


def _in(day: date, first: str | None, last: str | None) -> bool:
    text = day.isoformat()
    return (first is None or text >= first) and (last is None or text <= last)


def golden() -> dict[str, Any]:
    """The web's golden fixture: a SYNTHETIC lead-time file and, for each case, what the page
    shows as worked out on the rows themselves."""
    made = _golden_days()
    entries = {g.found.day: leadtime.entry_of(g.found, g.a, g.sevens) for g in made}
    body = json.loads(leadtime.body_of(entries, datetime(2026, 12, 19, 13, tzinfo=UTC)))
    rows = {g.found.day: _plain_rows(g) for g in made}
    cases = [
        {
            "from": first,
            "to": last,
            **_plain_summary({d: r for d, r in rows.items() if _in(d, first, last)}, comparison),
        }
        for comparison, first, last in GOLDEN_CASES
    ]
    return {"leadtime": body, "cases": cases}


def _close(found: Any, want: Any) -> bool:
    if isinstance(want, dict):
        return (
            isinstance(found, dict)
            and found.keys() == want.keys()
            and all(_close(found[k], want[k]) for k in want)
        )
    if isinstance(want, list):
        return (
            isinstance(found, list)
            and len(found) == len(want)
            and all(_close(f, w) for f, w in zip(found, want, strict=True))
        )
    if isinstance(want, float) and isinstance(found, (int, float)):
        return math.isclose(found, want, rel_tol=0, abs_tol=EXACT)
    return bool(found == want)


def test_the_web_s_golden_fixture_is_the_one_python_makes() -> None:
    made = json.loads(json.dumps(golden()))
    if os.environ.get("SNOWLIGHT_WRITE_FIXTURES") == "1":
        GOLDEN.write_text(json.dumps(made, indent=1) + "\n", encoding="utf-8")
    held = json.loads(GOLDEN.read_text(encoding="utf-8"))
    assert held["leadtime"]["days"] == made["leadtime"]["days"]
    assert _close(held, made)
    # Its sums give what the rows give, to 1e-12: the module's own summary as the page's.
    days = leadtime.days_of(json.dumps(held["leadtime"]).encode())
    for case in held["cases"]:
        picked = {d: e for d, e in days.items() if _in(d, case["from"], case["to"])}
        found = leadtime.summary(picked, case["comparison"])
        assert _close(found, {k: case[k] for k in ("comparison", "leads", "first")})
    # The fixture is a real test of the edges: some days lack B at an issue, C starts Dec 10,
    # a district has no zone, and every lead holds closings and open days for A.
    every = held["cases"][0]["leads"]
    assert all(every[str(lead)]["models"]["A"]["closed"] > 0 for lead in leadtime.LEADS[1:])
    assert every["31"]["rows"] > 0
    assert held["cases"][2]["first"]["from"] >= GOLDEN_TRIAL.isoformat()
    assert any(e["no_zone"] for e in held["leadtime"]["days"])


def test_the_fixture_s_comparisons_hold_identical_rows() -> None:
    made = golden()
    for case in made["cases"]:
        for lead in case["leads"].values():
            counts = {(m["closed"], m["open"]) for m in lead["models"].values()}
            assert len(counts) == 1
