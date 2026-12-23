"""South Carolina's state closures record: the adapter, its registry entry and its reads.

Every answer here is SYNTHETIC: invented districts and schools in the shape the state's
address (``/closures/active``) and its page's script had on 2026-12-23, when the list was
empty and the record of the days before held 49 reports.
"""

import json
import time
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from snowlight.live.ledger import seen_row
from snowlight.live.provenance import BOARD_ROW_DATES
from snowlight.predict.labels import SILENT_LISTS
from snowlight.sources.stations import fetch, scdoe
from snowlight.sources.stations.http import USER_AGENT, ConditionalStore, PoliteClient, Timing
from snowlight.sources.stations.model import HealthStatus, Listing, ListingState, ShapeError
from snowlight.sources.stations.registry import CountyBasis, load_registry

TODAY = "2027-01-11"
TOMORROW = "2027-01-12"
REPORTED = "2027-01-11T18:05:00-05:00"
WEATHER = ("Weather_Conditions", "Weather Conditions")
SUBMITTED = {
    "code": "submitted",
    "label": "Submitted",
    "step": 1,
    "reviewedBySCDE": False,
    "mixed": False,
}
TYPE_LABELS = {
    "closed": "Full day",
    "closed_elearning": "Closed \u2013 eLearning",
    "delayed_opening": "Delayed opening",
    "early_dismissal": "Early dismissal",
}


def school(number: int, name: str, reported: str | None = REPORTED) -> dict[str, Any]:
    return {"eeid": f"9901{number:03d}", "schoolName": name, "reportedAt": reported}


def report(  # noqa: PLR0913 - the fields a test sets
    *,
    code: str = "9901",
    name: str = "Example County School District",
    day: str = TOMORROW,
    kind: str = "closed",
    reason: tuple[str, str] = WEATHER,
    schools: list[dict[str, Any]] | None = None,
    everyone: bool = True,
    count: int = 9,
    total: int | None = 9,
    status: dict[str, Any] | None = SUBMITTED,
) -> dict[str, Any]:
    """One SYNTHETIC report, as the state's address writes one."""
    return {
        "district": {
            "districtId": "a0B000000000001AAA",
            "districtCode": code,
            "districtName": name,
            "county": "Example",
            "website": "https://example.invalid",
        },
        "closureDate": day,
        "schoolYear": "2026-2027",
        "type": {"code": kind, "label": TYPE_LABELS.get(kind, "Something new")},
        "reason": {"code": reason[0], "label": reason[1]},
        "scope": {
            "allSchools": everyone,
            "schoolCount": count,
            "totalSchools": total,
            "schools": schools or [],
        },
        "status": status,
        "makeUp": {"code": "pending", "label": "Pending", "date": None},
        "reportedAt": REPORTED,
        "lastUpdatedAt": REPORTED,
    }


def answer(*reports: dict[str, Any], **over: Any) -> dict[str, Any]:
    """A SYNTHETIC answer for today and tomorrow holding ``reports``."""
    count = len(reports)
    whole: dict[str, Any] = {
        "meta": {"today": TODAY, "generatedAt": REPORTED, "lastReportedAt": REPORTED},
        "filters": {
            "from": TODAY,
            "to": TOMORROW,
            "dateBasis": "closureDate",
            "sort": "closureDate,districtName",
            "include": ["schools"],
            "when": "all",
        },
        "pagination": {
            "limit": 200,
            "offset": 0,
            "count": count,
            "total": count,
            "hasMore": False,
            "nextOffset": None,
        },
        "data": list(reports),
    }
    return {**whole, **over}


def body(value: object) -> bytes:
    return json.dumps(value).encode()


def read(*reports: dict[str, Any]) -> Listing:
    return scdoe.parse(body(answer(*reports)))


# --- rows ----------------------------------------------------------------------------------------


def test_a_report_for_a_whole_district_is_one_row() -> None:
    listing = read(report(schools=[school(1, "Example Elementary"), school(2, "Example High")]))
    assert (listing.variant, listing.state) == (scdoe.VARIANT, ListingState.POPULATED)
    (row,) = listing.rows
    assert row.name == "Example County School District"
    assert row.status == "Closed on Tuesday, January 12, 2027. Weather Conditions"
    assert row.updated_text == REPORTED
    assert row.extra == {
        "closure_date": TOMORROW,
        "district": "Example County School District",
        "district_code": "9901",
        "county": "Example",
        "type": "closed",
        "reason": "Weather_Conditions",
        "review": "submitted",
        "all_schools": True,
        "schools": 9,
        "total_schools": 9,
        "updated_scope": "row",
    }


def test_a_district_is_named_by_the_code_the_state_and_nces_share() -> None:
    # Whatever the state calls it that day; a code NCES does not hold keeps the state's name.
    assert scdoe.DISTRICTS["1001"] == "Charleston 01"
    (row,) = read(report(code="1001", name="A Name The State May Change")).rows
    assert row.name == "Charleston 01"
    assert row.extra["district"] == "A Name The State May Change"
    assert len(set(scdoe.DISTRICTS.values())) == len(scdoe.DISTRICTS) == 92
    assert all(len(code) == 4 and code.isdigit() for code in scdoe.DISTRICTS)


def test_a_report_for_some_schools_is_a_row_each_with_its_district() -> None:
    own = "2027-01-11T17:40:00-05:00"
    listing = read(
        report(
            everyone=False,
            count=2,
            schools=[school(1, " Example  Elementary", own), school(2, "Example High", None)],
        )
    )
    assert [row.name for row in listing.rows] == [
        "Example Elementary (Example County School District)",
        "Example High (Example County School District)",
    ]
    assert [row.updated_text for row in listing.rows] == [own, REPORTED]
    assert [row.extra["school_id"] for row in listing.rows] == ["9901001", "9901002"]
    assert {row.extra["all_schools"] for row in listing.rows} == {False}


@pytest.mark.parametrize(
    ("everyone", "count", "total", "rows"),
    [
        (True, 9, 9, 1),
        (True, 0, None, 1),
        (False, 9, 9, 1),  # every school of the district is listed: the page's own test
        (False, 1, 1, 1),
        (False, 2, 9, 2),
        (False, 2, None, 2),
        (False, 0, 0, 2),
    ],
)
def test_whether_a_report_is_for_the_whole_district(
    everyone: bool, count: int, total: int | None, rows: int
) -> None:
    schools = [school(1, "Example Elementary"), school(2, "Example High")]
    listing = read(report(everyone=everyone, count=count, total=total, schools=schools))
    assert len(listing.rows) == rows
    assert listing.rows[0].extra["all_schools"] is (rows == 1)


def test_a_report_for_some_schools_that_names_none_is_counted_not_read() -> None:
    unnamed = report(everyone=False, count=3)
    listing = read(report(day=TODAY), unnamed)
    assert (len(listing.rows), listing.skipped_rows) == (1, 1)
    with pytest.raises(ShapeError, match="names no school in any"):
        read(unnamed)


@pytest.mark.parametrize(
    ("kind", "words"),
    [
        ("closed", "Closed on"),
        ("closed_elearning", "Closed - eLearning on"),
        ("delayed_opening", "Delayed opening on"),
        ("early_dismissal", "Early dismissal on"),
        ("virtual", "Something new on"),  # a type this file does not know: as the list labels it
    ],
)
def test_the_types_in_words(kind: str, words: str) -> None:
    (row,) = read(report(kind=kind, day=TODAY)).rows
    assert row.status == f"{words} Monday, January 11, 2027. Weather Conditions"
    assert row.extra["type"] == kind


def test_the_reasons_and_which_are_not_weather() -> None:
    closed = "Closed on Tuesday, January 12, 2027."
    reasons = {
        **{code: f"{closed} {code.replace('_', ' ')}" for code in scdoe.WEATHER_REASONS},
        **{code: f"Not for weather: {code.replace('_', ' ')}" for code in scdoe.OTHER_REASONS},
        "Staff_Shortage": f"{closed} Staff Shortage",  # one the list may add: its own words
    }
    for code, words in reasons.items():
        (row,) = read(report(reason=(code, code.replace("_", " ")))).rows
        assert row.status == words
        assert (row.extra["reason"], row.extra["type"]) == (code, "closed")


@pytest.mark.parametrize("review", ["submitted", "makeup_recorded", "approved", None])
def test_a_review_of_a_report_leaves_it_standing(review: str | None) -> None:
    status = None if review is None else {**SUBMITTED, "code": review, "label": "A label"}
    (row,) = read(report(status=status)).rows
    assert row.status.startswith("Closed on")
    assert row.extra["review"] == review


@pytest.mark.parametrize("review", ["withdrawn", "tentative", "Closed"])
def test_a_report_under_an_unknown_review_says_no_status(review: str) -> None:
    (row,) = read(report(status={"code": review, "label": review.title()})).rows
    assert row.status == scdoe.UNKNOWN_REVIEW
    assert row.extra["review"] == review


# --- what is an empty list, and what is no list at all --------------------------------------------


def test_no_reports_is_an_empty_list() -> None:
    listing = read()
    assert (listing.state, listing.rows, listing.skipped_rows) == (ListingState.EMPTY, (), 0)


PAGES = answer()["pagination"]
FILTERS = answer()["filters"]
REFUSED: dict[str, object] = {
    "an-error": {"error": "bad_request", "reason": "upstream: HTTP 400"},
    "an-error-beside-a-list": {**answer(), "error": "upstream"},
    "a-list-alone": [],
    "no-meta": {k: v for k, v in answer().items() if k != "meta"},
    "no-data": {k: v for k, v in answer().items() if k != "data"},
    "no-pagination": {k: v for k, v in answer().items() if k != "pagination"},
    "no-filters": {k: v for k, v in answer().items() if k != "filters"},
    "data-gone": answer(data=None),
    "more-pages": answer(report(), pagination={**PAGES, "count": 1, "total": 1, "hasMore": True}),
    "no-word-on-more": answer(pagination={k: v for k, v in PAGES.items() if k != "hasMore"}),
    "a-later-page": answer(pagination={**PAGES, "offset": 200}),
    "a-total-and-no-rows": answer(pagination={**PAGES, "total": 3}),
    "a-cut-list": answer(report(), pagination={**PAGES, "count": 1, "total": 201}),
    "a-count-in-words": answer(pagination={**PAGES, "total": "0"}),
    "history": answer(filters={**FILTERS, "from": "2026-07-01", "to": "2027-01-10"}),
    "another-day": answer(filters={**FILTERS, "from": TOMORROW}),
    "a-window-backwards": answer(filters={**FILTERS, "to": "2027-01-10"}),
    "upcoming-only": answer(filters={**FILTERS, "when": "upcoming"}),
    "by-another-date": answer(filters={**FILTERS, "dateBasis": "reportedAt"}),
}


@pytest.mark.parametrize("value", REFUSED.values(), ids=REFUSED.keys())
def test_an_answer_that_is_not_the_whole_list_is_refused(value: object) -> None:
    with pytest.raises(ShapeError):
        scdoe.parse(body(value))


@pytest.mark.parametrize(
    "raw",
    [b"", b"<!DOCTYPE html><html><body>Service unavailable</body></html>", b'{"meta": {', b"\xff"],
    ids=["nothing", "a-page", "cut-off", "not-text"],
)
def test_a_body_that_is_no_answer_is_refused(raw: bytes) -> None:
    with pytest.raises(ShapeError):
        scdoe.parse(raw)


def _without(*path: str) -> Callable[[dict[str, Any]], None]:
    def change(item: dict[str, Any]) -> None:
        for key in path[:-1]:
            item = item[key]
        del item[path[-1]]

    return change


def _with(value: object, *path: str) -> Callable[[dict[str, Any]], None]:
    def change(item: dict[str, Any]) -> None:
        for key in path[:-1]:
            item = item[key]
        item[path[-1]] = value

    return change


@pytest.mark.parametrize(
    "change",
    [
        _without("district"),
        _without("district", "districtName"),
        _with("  ", "district", "districtName"),
        _with(9901, "district", "districtCode"),
        _without("closureDate"),
        _with("01/12/2027", "closureDate"),
        _with("2027-01-13", "closureDate"),
        _with("2027-01-10", "closureDate"),
        _without("type"),
        _with("closed", "type"),
        _without("type", "code"),
        _without("reason"),
        _with(None, "reason", "label"),
        _without("scope"),
        _without("scope", "allSchools"),
        _with("yes", "scope", "allSchools"),
        _without("scope", "schoolCount"),
        _with("9", "scope", "totalSchools"),
        _with(True, "scope", "schoolCount"),
        _without("reportedAt"),
        _with("submitted", "status"),
        _with({"label": "Submitted"}, "status"),
    ],
)
def test_a_report_in_another_shape_is_refused(change: Callable[[dict[str, Any]], None]) -> None:
    changed = report()
    change(changed)
    with pytest.raises(ShapeError):
        read(report(), changed)


@pytest.mark.parametrize(
    "item", ["Example Elementary", {"eeid": "9901001"}, {"schoolName": "Example Elementary"}]
)
def test_a_school_in_another_shape_is_refused(item: object) -> None:
    some = report(everyone=False, count=1)
    some["scope"]["schools"] = [item]
    with pytest.raises(ShapeError):
        read(some)


def test_a_full_answer_is_read_in_time_speed() -> None:
    schools = [school(number, f"Example {number} Elementary") for number in range(60)]
    whole = answer(
        *(report(everyone=False, count=60, total=99, schools=schools) for _ in range(200))
    )
    raw = body(whole)
    began = time.process_time()
    assert len(scdoe.parse(raw).rows) == 200 * 60
    assert time.process_time() - began < 5.0


# --- the row as the live reader takes it ----------------------------------------------------------


def test_a_row_keeps_both_its_day_and_when_it_was_reported() -> None:
    assert BOARD_ROW_DATES["scdoe"] == "closure_date"
    now = datetime(2027, 1, 11, 23, 10, tzinfo=UTC)
    (raw,) = fetch.stamp_rows("scdoe-statewide", now, read(report()))
    seen = seen_row(raw, variant=scdoe.VARIANT, platform="scdoe", zone="America/New_York")
    assert seen.row_date == TOMORROW
    assert seen.row_stamp == datetime(2027, 1, 11, 23, 5, tzinfo=UTC)
    assert seen.text == "Closed on Tuesday, January 12, 2027. Weather Conditions"
    assert (seen.section, seen.places, seen.page_date) == (None, (), "")


# --- the registry entry and a read through the client ---------------------------------------------


def test_the_registry_entry() -> None:
    registry = load_registry()
    station = registry.stations["scdoe-statewide"]
    platform = registry.platform_of(station)
    # A source with district ids of its own never lights the live map; a statewide list does.
    assert station.leaids == ()
    assert station.states == ("SC",)
    assert station.counties is not None
    assert station.counties.basis is CountyBasis.STATE
    assert len(station.counties.fips) == 46
    assert platform.terms.pollable
    # No more often than the other state boards, and never faster than robots.txt asks.
    boards = ("alsde", "delaware", "gohsep", "wveis")
    assert platform.poll_minutes >= max(registry.platforms[name].poll_minutes for name in boards)
    assert station.poll_minutes is None
    assert {check.crawl_delay for check in station.robots} == {5.0}
    assert all(check.allowed for check in station.robots)
    assert station.data_url is not None
    asked = parse_qs(urlsplit(station.data_url).query)
    assert asked == {
        "method": ["proxy"],
        "p": ["/closures/active"],
        "days": ["1"],  # today and tomorrow: all the map shows, and well under 200 reports
        "sort": ["closureDate,districtName"],
        "include": ["schools"],
        "limit": ["200"],
        "offset": ["0"],
    }
    assert set(registry.stations) >= SILENT_LISTS
    assert station.id in SILENT_LISTS


def _client(tmp_path: Path, status: int, raw: bytes, now: datetime) -> PoliteClient:
    def serve(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(200, content=b"User-agent: *\nCrawl-Delay: 5\nDisallow: /admin/")
        assert request.url.path.endswith("/closuresProxy.cfc")
        return httpx.Response(status, content=raw)

    return PoliteClient(
        httpx.Client(transport=httpx.MockTransport(serve), headers={"User-Agent": USER_AGENT}),
        ConditionalStore(tmp_path / "cache"),
        timing=Timing(clock=lambda: now, monotonic=lambda: 0.0, sleep=lambda _seconds: None),
    )


@pytest.mark.parametrize(
    ("status", "raw", "health", "rows"),
    [
        (200, body(answer(report())), HealthStatus.OK, 1),
        (200, body(answer()), HealthStatus.EMPTY, 0),
        (200, body(answer(report(), pagination={**PAGES, "total": 201})), HealthStatus.ERROR, 0),
        (200, b"<html>Down for maintenance</html>", HealthStatus.ERROR, 0),
        (400, body(REFUSED["an-error"]), HealthStatus.ERROR, 0),
        (403, b"Request Rejected", HealthStatus.ERROR, 0),
        (503, b"", HealthStatus.ERROR, 0),
    ],
    ids=["reports", "none", "cut", "a-page", "bad-request", "refused", "down"],
)
def test_a_read_through_the_client(
    tmp_path: Path, status: int, raw: bytes, health: HealthStatus, rows: int
) -> None:
    now = datetime(2027, 1, 11, 23, 10, tzinfo=UTC)
    registry = load_registry()
    station = registry.stations["scdoe-statewide"]
    result = fetch.read_station(registry, station, _client(tmp_path, status, raw, now), now)
    found = result.health[-1]
    assert (found.status, found.rows, len(result.rows)) == (health, rows, rows)
    assert found.robots[0].crawl_delay == 5.0


def test_the_words_name_the_right_weekday() -> None:
    window = {**FILTERS, "to": "2027-02-01"}
    for ahead in range(14):
        day = date(2027, 1, 11) + timedelta(days=ahead)
        listing = scdoe.parse(body(answer(report(day=day.isoformat()), filters=window)))
        words = f"{day:%A}, {day:%B} {day.day}, {day.year}"
        assert listing.rows[0].status == f"Closed on {words}. Weather Conditions"
