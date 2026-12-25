"""KVRR's report of school closings, a Google document (:mod:`snowlight.sources.stations.kvrr`).

No document with a closing in it has been seen, so every one below but the empty ones is made up:
the real document's own markup (read 2026-12-24) with SYNTHETIC words where a list would stand.
"""

import re
from collections.abc import Sequence
from datetime import UTC, date, datetime
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pytest

from snowlight.live.causes import Cause, cause_of
from snowlight.live.ledger import Outcome
from snowlight.live.pool import SourceResult, classify
from snowlight.predict.labels import SILENT_LISTS
from snowlight.sources.stations import fetch, kvrr
from snowlight.sources.stations.http import (
    USER_AGENT,
    ConditionalStore,
    PoliteClient,
    Timing,
)
from snowlight.sources.stations.model import (
    FIRST_FILLED,
    HealthStatus,
    ListingState,
    ShapeError,
)
from snowlight.sources.stations.registry import (
    AccessPolicy,
    CountyBasis,
    StationStatus,
    load_registry,
)

FARGO = ZoneInfo("America/Chicago")
TODAY = "Today's School Closings or Delays:"
TOMORROW = "Tomorrow's School Closings or Delays:"
NOTHING = "No announcements at this time."
MORNING = "Monday January 11 2027 07:38:07"
EVENING = "Monday January 11 2027 17:38:06"
ROW = "SYNTHETIC Alder School District: Closed"


def line(text: str) -> str:
    """One line of the document, as Google writes it."""
    return f'<p class="c1"><span class="c0">{escape(text, quote=True)}</span></p>'


BLANK = '<p class="c1 c2"><span class="c0"></span></p>'
LOGO = (
    '<div><p class="c1 c3 c2"><span class="c0"></span></p><p class="c1 c3"><span style="overflow: '
    'hidden; display: inline-block;"><img alt="" src="https://docs.google.com/docs-images-rt/x" '
    'title=""></span></p></div>'
)


OTHER = f'<div class="doc-content">{line(ROW)}</div>'.encode()


def page(content: str) -> bytes:
    """The published document around its content."""
    return (
        '<!DOCTYPE html><html><head><meta http-equiv="content-type" content="text/html; '
        'charset=UTF-8"><script nonce="x">var a = "Today\'s School Closings";</script></head><body>'
        '<style type="text/css">.c1{padding-top:0pt}</style>'
        f'<div class="c4 doc-content">{content}</div>'
        '<script nonce="x">(function(){var b = "Closed";})();</script></body></html>'
    ).encode()


def said(generated: str | None, *under: str, heading: str | None = TODAY) -> bytes:
    """A document made at ``generated`` with ``under`` as the markup below its heading."""
    parts = [
        LOGO,
        line("Report of School Standings Generated on "),
        "" if generated is None else line(generated),
        line("Standings for the day will be removed after 4:00 p.m."),
        line("New standings for tomorrow will start to be posted today after 5:00 p.m."),
        BLANK * 3,
        "" if heading is None else line(heading),
        BLANK,
        *under,
    ]
    return page("".join(parts))


# --- the empty document ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("generated", "heading", "made", "day"),
    [
        (MORNING, TODAY, "2027-01-11T13:38:07", date(2027, 1, 11)),
        (EVENING, TOMORROW, "2027-01-11T23:38:06", date(2027, 1, 12)),
        ("Thursday December 31 2026 17:38:06", TOMORROW, "2026-12-31T23:38:06", date(2027, 1, 1)),
        ("Friday January 1 2027 07:38:06", TODAY, "2027-01-01T13:38:06", date(2027, 1, 1)),
        ("Friday January 01 2027 07:38:06", TODAY, "2027-01-01T13:38:06", date(2027, 1, 1)),
        # The clocks go forward on March 14 and back on November 7: the next day is the next
        # date, 23 or 25 hours long.
        ("Saturday March 13 2027 23:59:59", TOMORROW, "2027-03-14T05:59:59", date(2027, 3, 14)),
        ("Sunday March 14 2027 00:00:00", TODAY, "2027-03-14T06:00:00", date(2027, 3, 14)),
        ("Sunday March 14 2027 02:30:00", TODAY, "2027-03-14T08:30:00", date(2027, 3, 14)),
        ("Sunday March 14 2027 23:59:59", TOMORROW, "2027-03-15T04:59:59", date(2027, 3, 15)),
        ("Sunday November 7 2027 01:30:00", TODAY, "2027-11-07T06:30:00", date(2027, 11, 7)),
        ("Sunday November 7 2027 23:59:59", TOMORROW, "2027-11-08T05:59:59", date(2027, 11, 8)),
    ],
)
def test_an_empty_document_says_when_it_was_made_and_which_day_it_is_for(
    generated: str, heading: str, made: str, day: date
) -> None:
    body = said(generated, line(NOTHING), heading=heading)
    listing = kvrr.parse(body)
    assert (listing.variant, listing.state) == (kvrr.VARIANT, ListingState.EMPTY)
    assert (listing.rows, listing.skipped_rows, listing.declared_count) == ((), 0, None)
    assert listing.list_updated_at == datetime.fromisoformat(made).replace(tzinfo=UTC)
    assert kvrr.standings(body).day == day


# --- a document that is not read ------------------------------------------------------------------


@pytest.mark.parametrize(
    "under",
    [
        [line(ROW)],
        [line(ROW), line("SYNTHETIC Birch Public School: 2 Hours Late")],
        [line(NOTHING), line(ROW)],
        [line(ROW), line(NOTHING)],
        [line("No announcements at this time")],
        [line("No announcements at this time. SYNTHETIC Alder: Closed")],
        [line("no announcements at this time.")],
        [line("There are no closings.")],
        [f"<table><tbody><tr><td>{line(ROW)}</td></tr></tbody></table>"],
        [f'<ul class="lst"><li class="c1"><span>{ROW}</span></li></ul>'],
        [f"<div>{line(ROW)}</div>", line(NOTHING)],
        [f"{line(NOTHING)}{ROW}"],
        [f'<p class="c1"><span>{NOTHING}<br>{ROW}</span></p>'],
        [LOGO],
        [line(NOTHING), LOGO],
        [line(NOTHING), line(NOTHING)],
        [line(NOTHING), line(TOMORROW), line(ROW)],
        [line(NOTHING), line(TOMORROW), line(NOTHING)],
    ],
    ids=[
        "a-row",
        "rows",
        "a-row-after-the-sentence",
        "a-row-before-it",
        "no-full-stop",
        "in-one-line-with-a-row",
        "lower-case",
        "other-words",
        "a-table",
        "a-list",
        "a-block",
        "bare-text",
        "a-line-break",
        "a-picture",
        "a-picture-after-the-sentence",
        "the-sentence-twice",
        "a-second-heading",
        "a-second-empty-heading",
    ],
)
@pytest.mark.parametrize(
    ("generated", "heading", "day"),
    [(MORNING, TODAY, "2027-01-11"), (EVENING, TOMORROW, "2027-01-12")],
    ids=["today", "tomorrow"],
)
def test_any_other_text_under_the_heading_is_a_first_filled_document_and_no_list(
    under: Sequence[str], generated: str, heading: str, day: str
) -> None:
    with pytest.raises(ShapeError, match=re.escape(f"{FIRST_FILLED}, for {day}")) as raised:
        kvrr.parse(said(generated, *under, heading=heading))
    # Its words go to no log: a person reads the document itself.
    assert "SYNTHETIC" not in str(raised.value)


@pytest.mark.parametrize(
    ("body", "why"),
    [
        (said(None, line(NOTHING)), "does not say when it was made"),
        (said("", line(NOTHING)), "does not say when it was made"),
        (said("Monday January 11 2027", line(NOTHING)), "does not say when it was made"),
        (said("Monday January 11 2027 7:38 AM", line(NOTHING)), "does not say when it was made"),
        (said("Monday January 32 2027 07:38:07", line(NOTHING)), "does not say when it was made"),
        # The day it names is no Tuesday: one of the two is wrong.
        (said("Tuesday January 11 2027 07:38:07", line(NOTHING)), "no Tuesday"),
        (said(MORNING, line(NOTHING), heading=None), "no heading this code knows"),
        (said(MORNING, line(NOTHING), heading="Monday's School Closings or Delays:"), "no heading"),
        (said(MORNING, line(NOTHING), heading="School Closings or Delays:"), "no heading"),
        (said(MORNING, line(NOTHING), heading="Today's School Closings:"), "no heading"),
        (said(MORNING, line(ROW), heading="Wednesday's School Closings or Delays:"), "no heading"),
        (said(MORNING, line(ROW) + line(TODAY) + line(NOTHING), heading=None), "above its heading"),
        (said(MORNING), "nothing stands under its heading"),
        (said(MORNING, BLANK * 4), "nothing stands under its heading"),
        (page(LOGO + line(NOTHING)), "does not begin with its title"),
        (page(line(ROW) + LOGO + line(NOTHING)), "does not begin with its title"),
        (page(""), "does not begin with its title"),
        (
            b"<!DOCTYPE html><html><body><p>Sorry, unable to open the file.</p></body></html>",
            "holds no",
        ),
        (said(MORNING, line(NOTHING)).replace(b"<script nonce", OTHER + b"<script nonce"), "one"),
        (b"", "holds no document"),
    ],
    ids=[
        "no-date",
        "an-empty-date",
        "no-time",
        "another-clock",
        "no-such-day",
        "another-weekday",
        "no-heading",
        "a-weekday",
        "no-day",
        "a-shorter-heading",
        "a-weekday-with-a-row",
        "a-row-above-the-heading",
        "nothing",
        "only-blank-lines",
        "no-title",
        "a-row-first",
        "an-empty-document",
        "an-error-page",
        "a-second-document",
        "no-body",
    ],
)
def test_a_document_in_another_form_is_no_empty_list(body: bytes, why: str) -> None:
    with pytest.raises(ShapeError, match=why) as raised:
        kvrr.parse(body)
    assert FIRST_FILLED not in str(raised.value)
    assert "SYNTHETIC" not in str(raised.value)


# --- the registry entry and a read through the client ---------------------------------------------


def test_the_registry_entry() -> None:
    registry = load_registry()
    station = registry.stations["kvrr-fargo"]
    beside = registry.stations["gray-kvly"]
    terms = registry.platform_of(station).terms
    assert station.status is StationStatus.ACTIVE
    assert terms.automated_access is AccessPolicy.PERMITTED
    assert terms.pollable
    said_there = " ".join(" ".join(one.excerpt) for one in terms.evidence)
    assert "solely for your personal noncommercial use" in said_there
    assert station.counties is not None
    assert beside.counties is not None
    assert station.counties.basis is CountyBasis.DMA
    assert station.counties.fips == beside.counties.fips
    assert len(station.counties.fips) == 35
    assert (station.states, station.dma) == (beside.states, beside.dma)
    # The document itself is polled, not the page that frames it.
    assert station.data_url is not None
    assert station.data_url.startswith("https://docs.google.com/document/d/e/")
    assert [file.url for file in station.list_files] == [station.data_url]
    assert all(check.allowed for check in station.robots)
    # What is not known is said where the entry says what was seen.
    assert "no document with a closing in it has been seen" in station.evidence.lower()
    assert "read by a person" in station.evidence
    # So it is no proof for a school, by what it says or by its silence.
    assert station.id in SILENT_LISTS


def read(tmp_path: Path, body: bytes, when: str) -> fetch.RunResult:
    """One live read of the entry at ``when`` in Fargo, its document answering ``body``."""
    now = datetime.fromisoformat(when).replace(tzinfo=FARGO).astimezone(UTC)

    def serve(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(200, content=b"User-agent: *\nAllow: /document\nCrawl-delay: 1")
        assert request.url.host == "docs.google.com"
        return httpx.Response(200, content=body)

    client = PoliteClient(
        httpx.Client(transport=httpx.MockTransport(serve), headers={"User-Agent": USER_AGENT}),
        ConditionalStore(tmp_path / "cache"),
        timing=Timing(clock=lambda: now, monotonic=lambda: 0.0, sleep=lambda _seconds: None),
    )
    registry = load_registry()
    return fetch.read_station(registry, registry.stations["kvrr-fargo"], client, now)


@pytest.mark.parametrize(
    ("generated", "heading", "when", "good"),
    [
        (MORNING, TODAY, "2027-01-11 07:39:00", True),
        (MORNING, TODAY, "2027-01-11 23:59:59", True),
        (EVENING, TOMORROW, "2027-01-11 17:39:00", True),
        (EVENING, TOMORROW, "2027-01-11 23:59:59", True),
        # Past midnight yesterday's "tomorrow" is today, and its "today" is over.
        (EVENING, TOMORROW, "2027-01-12 00:00:00", False),
        (MORNING, TODAY, "2027-01-12 00:00:00", False),
        (MORNING, TODAY, "2027-01-12 07:38:00", False),
        (MORNING, TODAY, "2027-02-11 07:38:00", False),
        ("Tuesday January 12 2027 00:00:01", TODAY, "2027-01-12 00:01:00", True),
        ("Tuesday January 12 2027 00:00:01", TODAY, "2027-01-11 23:59:59", False),
        # 6 PM in Fargo is the next day in UTC, in winter as from March on.
        ("Monday January 11 2027 18:30:00", TOMORROW, "2027-01-11 18:31:00", True),
        ("Monday March 15 2027 19:30:00", TOMORROW, "2027-03-15 19:31:00", True),
        # The night the clocks go forward, and the one they go back.
        ("Saturday March 13 2027 23:58:00", TOMORROW, "2027-03-13 23:59:00", True),
        ("Saturday March 13 2027 23:58:00", TOMORROW, "2027-03-14 00:01:00", False),
        ("Sunday March 14 2027 00:01:00", TODAY, "2027-03-14 23:59:00", True),
        ("Sunday November 7 2027 00:01:00", TODAY, "2027-11-07 23:59:00", True),
        ("Sunday November 7 2027 00:01:00", TODAY, "2027-11-08 00:00:00", False),
    ],
)
def test_a_document_counts_on_the_day_it_was_made_in_fargo(
    tmp_path: Path, generated: str, heading: str, when: str, good: bool
) -> None:
    result = read(tmp_path, said(generated, line(NOTHING), heading=heading), when)
    found = result.health[-1]
    assert (found.status, found.rows, result.rows) == (
        HealthStatus.EMPTY if good else HealthStatus.ERROR,
        0,
        [],
    )
    assert ("of another day" in (found.reason or "")) is not good
    assert len(result.reads) == good


def test_a_filled_document_is_an_error_that_says_so_whatever_day_it_is_of(tmp_path: Path) -> None:
    for when in ("2027-01-11 07:40:00", "2027-01-12 07:40:00"):
        result = read(tmp_path, said(MORNING, line(ROW)), when)
        found = result.health[-1]
        assert (found.status, found.http_status, result.rows, result.reads) == (
            HealthStatus.ERROR,
            200,
            [],
            [],
        )
        assert FIRST_FILLED in (found.reason or "")
        assert "SYNTHETIC" not in (found.reason or "")
        outcome, status = classify(result, "kvrr-fargo")
        kept = SourceResult("kvrr-fargo", outcome, 1.0, 1.0, status, None, result)
        assert cause_of(kept) is Cause.FIRST_FILLED  # which opens its alert
    stale = read(tmp_path, said(MORNING, line(NOTHING)), "2027-01-12 07:40:00")
    outcome, status = classify(stale, "kvrr-fargo")
    kept = SourceResult("kvrr-fargo", outcome, 1.0, 1.0, status, None, stale)
    assert (outcome, cause_of(kept)) == (Outcome.ERROR, Cause.ERROR)


def test_only_a_list_that_says_its_day_is_held_to_it() -> None:
    stations = load_registry().stations
    listing = kvrr.parse(said(MORNING, line(NOTHING)))
    late = datetime(2027, 1, 13, 12, tzinfo=UTC)
    fetch._check_current(stations["gray-kvly"], listing, late)
    with pytest.raises(ShapeError, match="of another day"):
        fetch._check_current(stations["kvrr-fargo"], listing, late)
    unsaid = listing.model_copy(update={"list_updated_at": None})
    with pytest.raises(ShapeError, match="says no time"):
        fetch._check_current(stations["kvrr-fargo"], unsaid, late)
    assert set(fetch.DAY_PLATFORMS) == {"kvrr"}
    assert fetch.DAY_PLATFORMS["kvrr"] == kvrr.FARGO.key
