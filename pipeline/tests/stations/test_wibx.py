"""WIBX's closings sheet for Utica (:mod:`snowlight.sources.stations.wibx`), a Google Sheet's CSV.

The sheets are made up in the form of the real one (read 2026-12-25): the day in the first
cell, the header, a row for each district, blank rows. What a day's rows light, from the bytes
to the map, is in ``tests/live/test_dated_lists.py``.
"""

from datetime import UTC, date, datetime
from pathlib import Path

import httpx
import pytest

from snowlight.predict.labels import SILENT_LISTS
from snowlight.sources.stations import fetch, wibx
from snowlight.sources.stations.http import (
    USER_AGENT,
    ConditionalStore,
    PoliteClient,
    Timing,
)
from snowlight.sources.stations.model import HealthStatus, ListingState, ShapeError
from snowlight.sources.stations.registry import (
    AccessPolicy,
    StationStatus,
    load_registry,
)

HEADER = "SCHOOL,STATUS,Notes"
ALDER = 'SYNTHETIC Alder,"2 Hour Delay, No AM BOCES",'
BIRCH = "SYNTHETIC Birch,Closed,Buses at 10"


def sheet(*lines: str, blank: int = 3) -> bytes:
    """The CSV as Google writes it: CRLF between the lines, blank rows at the end."""
    return "\r\n".join((*lines, *[",,"] * blank)).encode()


def test_a_sheet_gives_a_row_for_each_district_on_its_day() -> None:
    listing = wibx.parse(sheet("12/21/26,,", HEADER, ALDER, ",,", BIRCH, blank=130))
    assert (listing.variant, listing.state) == (wibx.VARIANT, ListingState.POPULATED)
    assert (listing.skipped_rows, listing.declared_count, listing.list_updated_at) == (
        0,
        None,
        None,
    )
    alder, birch = listing.rows
    assert (alder.name, alder.status, alder.updated_text) == (
        "SYNTHETIC Alder",
        "Monday, December 21, 2026: 2 Hour Delay",
        None,
    )
    assert alder.extra == {
        "closure_date": "2026-12-21",
        "status": "2 Hour Delay, No AM BOCES",
        "boces": "No AM BOCES",
    }
    assert birch.status == "Monday, December 21, 2026: Closed"
    assert birch.extra == {
        "closure_date": "2026-12-21",
        "status": "Closed",
        "note": "Buses at 10",
    }


@pytest.mark.parametrize(
    ("written", "day"),
    [
        ("1/4/27", date(2027, 1, 4)),
        ("01/04/27", date(2027, 1, 4)),
        ("1/4/2027", date(2027, 1, 4)),
        ("01/04/2027", date(2027, 1, 4)),
        (" 1/4/27 ", date(2027, 1, 4)),
        ("12/31/26", date(2026, 12, 31)),
        ("2/29/28", date(2028, 2, 29)),
    ],
)
def test_the_day_is_read_with_a_year_of_two_or_of_four_digits(written: str, day: date) -> None:
    (row,) = wibx.parse(sheet(f"{written},,", HEADER, BIRCH)).rows
    assert row.extra["closure_date"] == day.isoformat()
    assert row.status == f"{day:%A, %B} {day.day}, {day.year}: Closed"


def test_a_day_and_a_header_with_no_rows_under_them_is_an_empty_list() -> None:
    for blank in (0, 1, 130):
        listing = wibx.parse(sheet("1/4/27,,", HEADER, blank=blank))
        assert (listing.state, listing.rows, listing.skipped_rows) == (ListingState.EMPTY, (), 0)


def test_a_name_with_no_status_keeps_an_empty_one_and_a_status_with_no_name_is_skipped() -> None:
    listing = wibx.parse(sheet("1/4/27,,", HEADER, "SYNTHETIC Alder,,", ",Closed,", BIRCH))
    assert [(row.name, row.status) for row in listing.rows] == [
        ("SYNTHETIC Alder", ""),
        ("SYNTHETIC Birch", "Monday, January 4, 2027: Closed"),
    ]
    assert listing.skipped_rows == 1


@pytest.mark.parametrize(
    ("body", "why"),
    [
        (sheet(",,", HEADER, BIRCH), "no one day"),
        (sheet(HEADER, BIRCH), "no one day"),
        (sheet("Monday,,", HEADER, BIRCH), "no one day"),
        (sheet("1/4,,", HEADER, BIRCH), "no one day"),
        (sheet("1/4/7,,", HEADER, BIRCH), "no one day"),
        (sheet("1/4/027,,", HEADER, BIRCH), "no one day"),
        (sheet("1/4/1927,,", HEADER, BIRCH), "no one day"),
        (sheet("2027-01-04,,", HEADER, BIRCH), "no one day"),
        (sheet("1/4/27 and 1/5/27,,", HEADER, BIRCH), "no one day"),
        (sheet("1/4/27,1/5/27,", HEADER, BIRCH), "no one day"),
        (sheet("1/4/27,,Updated 6 AM", HEADER, BIRCH), "no one day"),
        (sheet("13/4/27,,", HEADER, BIRCH), "no day of the calendar"),
        (sheet("2/29/27,,", HEADER, BIRCH), "no day of the calendar"),
        (sheet("1/4/27,,", BIRCH), "header"),
        (sheet("1/4/27,,", ",,", HEADER, BIRCH), "header"),
        (sheet("1/4/27,,", "School,Status,Notes", BIRCH), "header"),
        (sheet("1/4/27,,", "SCHOOL,Notes,STATUS", BIRCH), "header"),
        (sheet("1/4/27,,", "SCHOOL,STATUS,", BIRCH), "header"),
        (b"1/4/27,,,\r\nSCHOOL,STATUS,Notes,COUNTY\r\nSYNTHETIC Birch,Closed,,", "header"),
        (b"1/4/27,\r\nSCHOOL,STATUS\r\nSYNTHETIC Birch,Closed", "header"),
        (sheet("1/4/27,,"), "header"),
        # A second day further down: whose rows are whose is not said.
        (sheet("1/4/27,,", HEADER, BIRCH, "1/5/27,,", HEADER, ALDER), "another day"),
        (sheet("1/4/27,,", HEADER, BIRCH, "1/5/2027,Closed,"), "another day"),
        (sheet("1/4/27,,", HEADER, BIRCH, "TUESDAY,,", ALDER), "another day"),
        (sheet("1/4/27,,", HEADER, BIRCH, "Tomorrow:,,", ALDER), "another day"),
        (sheet("1/4/27,,", HEADER, BIRCH, HEADER, ALDER), "another day"),
        (b"1/4/27,,\r\nSCHOOL,STATUS,Notes\r\nSYNTHETIC Birch,Closed", "same width"),
        (b"<!DOCTYPE html><html><body><p>Sorry, unable to open the file.</p></body></html>", "day"),
        (b'<html><body class="' + b"x" * 200_000 + b"</html>", "not a sheet's CSV"),
        (b"", "same width"),
    ],
)
def test_a_sheet_in_another_form_is_an_error_that_names_none_of_its_words(
    body: bytes, why: str
) -> None:
    with pytest.raises(ShapeError, match=why) as raised:
        wibx.parse(body)
    assert "SYNTHETIC" not in str(raised.value)


def test_a_cell_longer_than_a_row_may_hold_is_cut_and_not_an_error() -> None:
    long = "SYNTHETIC " * 2_000
    (row,) = wibx.parse(sheet("1/4/27,,", HEADER, f"{long},Closed {long},{long}")).rows
    assert row.name.endswith("…")
    assert row.status.startswith("Monday, January 4, 2027: Closed SYNTHETIC")
    assert str(row.extra["note"]).endswith("…")


def test_a_name_that_begins_with_a_weekday_and_has_a_status_is_a_name() -> None:
    (row,) = wibx.parse(sheet("1/4/27,,", HEADER, "Sunday School of SYNTHETIC,Closed,")).rows
    assert row.name == "Sunday School of SYNTHETIC"


@pytest.mark.parametrize(
    ("typed", "read", "apart"),
    [
        ("2 Hour Delay, No AM BOCES", "2 Hour Delay", "No AM BOCES"),
        ("2 Hour Delay; no morning boces.", "2 Hour Delay", "no morning boces"),
        ("2 Hour Delay No BOCES", "2 Hour Delay", "No BOCES"),
        ("2 Hour Delay (No A.M. BOCES)", "2 Hour Delay", "No A.M. BOCES"),
        ("2 Hour Delay and No AM BOCES", "2 Hour Delay", "No AM BOCES"),
        ("No PM BOCES - Early Dismissal", "Early Dismissal", "No PM BOCES"),
        ("Closed, No BOCES, Buses at 10", "Closed, Buses at 10", "No BOCES"),
        # What says more than that, or something else, is read whole.
        ("Closed, No BOCES students", "Closed, No BOCES students", None),
        ("AM BOCES on a 2 Hour Delay", "AM BOCES on a 2 Hour Delay", None),
        ("Closed for BOCES", "Closed for BOCES", None),
        ("2 Hour Delay, No AM Pre-K", "2 Hour Delay, No AM Pre-K", None),
        ("Casino BOCES", "Casino BOCES", None),
    ],
)
def test_no_boces_is_set_apart_from_what_the_district_does(
    typed: str, read: str, apart: str | None
) -> None:
    day = "Monday, January 4, 2027:"
    (row,) = wibx.parse(sheet("1/4/27,,", HEADER, f'SYNTHETIC Alder,"{typed}",')).rows
    assert (row.status, row.extra["status"]) == (f"{day} {read}", typed)
    assert row.extra.get("boces") == apart
    (row,) = wibx.parse(sheet("1/4/27,,", HEADER, f'SYNTHETIC Alder,Closed,"{typed}"')).rows
    assert (row.status, row.extra["note"]) == (f"{day} Closed", read)
    assert row.extra.get("boces") == apart


def test_a_row_that_says_only_that_there_is_no_boces_says_nothing_of_the_district() -> None:
    (row,) = wibx.parse(sheet("1/4/27,,", HEADER, "SYNTHETIC Alder,No AM BOCES,")).rows
    assert (row.status, row.extra["boces"]) == ("", "No AM BOCES")


# --- the registry entry and a read through the client ---------------------------------------------


def test_the_registry_entry() -> None:
    registry = load_registry()
    station = registry.stations["wibx-utica"]
    terms = registry.platform_of(station).terms
    assert station.status is StationStatus.ACTIVE
    # Its terms forbid scripts: read by the owner's decision for every such station.
    assert terms.automated_access is AccessPolicy.FORBIDDEN
    assert terms.pollable
    assert terms.owner_decision is not None
    said_there = " ".join(" ".join(one.excerpt) for one in terms.evidence)
    assert "Any automated use of the system, such as using scripts, is prohibited." in said_there
    # The market's other two lists have the same three counties: Herkimer, Oneida and Otsego.
    assert station.counties is not None
    assert station.counties.fips == ("36043", "36065", "36077")
    for beside in ("allen-wktv", "nexstar-wutr"):
        counties = registry.stations[beside].counties
        assert counties is not None
        assert counties.fips == station.counties.fips
    # The sheet itself is polled, not the page that frames it.
    assert station.page_url == "https://wibx950.com/school-closings/"
    assert station.data_url is not None
    assert station.data_url.startswith("https://docs.google.com/spreadsheets/d/e/")
    assert station.data_url.endswith("/pub?gid=0&single=true&output=csv")
    assert all(check.allowed for check in station.robots)
    assert station.id in SILENT_LISTS


def read(tmp_path: Path, answer: bytes, when: str) -> fetch.RunResult:
    """One live read of the entry, Google sending it on to where it serves the CSV from."""
    now = datetime.fromisoformat(when).replace(tzinfo=UTC)

    def serve(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.host == "docs.google.com":
            there = "https://doc-00-00-sheets.googleusercontent.com/pub/synthetic"
            return httpx.Response(307, headers={"Location": there})
        assert request.url.host == "doc-00-00-sheets.googleusercontent.com"
        return httpx.Response(200, content=answer, headers={"Content-Type": "text/csv"})

    client = PoliteClient(
        httpx.Client(transport=httpx.MockTransport(serve), headers={"User-Agent": USER_AGENT}),
        ConditionalStore(tmp_path / "cache"),
        timing=Timing(clock=lambda: now, monotonic=lambda: 0.0, sleep=lambda _seconds: None),
    )
    registry = load_registry()
    return fetch.read_station(registry, registry.stations["wibx-utica"], client, now)


def test_the_entry_reads_the_sheet_behind_googles_redirect(tmp_path: Path) -> None:
    found = read(tmp_path, sheet("1/4/27,,", HEADER, ALDER, BIRCH), "2027-01-04T10:40:00")
    assert (found.health[-1].status, len(found.rows)) == (HealthStatus.OK, 2)
    assert {row.raw_extra["closure_date"] for row in found.rows} == {"2027-01-04"}
    broken = read(tmp_path, sheet("Monday,,", HEADER, ALDER), "2027-01-04T10:50:00")
    assert (broken.health[-1].status, broken.rows) == (HealthStatus.ERROR, [])
    assert "SYNTHETIC" not in (broken.health[-1].reason or "")
