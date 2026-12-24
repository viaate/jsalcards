"""The further lists of snowy markets added on 2026-12-24, each read whole: from the bytes its
address answers with to the map. The registry's own entry is read by its real adapter. An empty
list lights nothing; a filled one, in the form its generator writes and with SYNTHETIC names,
lights its districts, and no other school."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import pytest

from live.lists import ALDER, BIRCH, Lists, Where, both

STORM = date(2027, 1, 11)
"""A Monday; the lists are read empty for four days before it."""

type Rows = tuple[tuple[str, str], ...]
"""Each organization's name and status, as a list shows them."""

CLOSINGS: Rows = (
    ("SYNTHETIC Alder R-I Schools", "Closed"),
    ("SYNTHETIC Birch R-II Schools", "2 Hours Late"),
    ("SYNTHETIC Senior Center", "Closed"),
)


def newsticker_xml(rows: Rows) -> bytes:
    """NewsTicker's XML export, with the fields KOMU's file declares."""
    records = "".join(
        f"<RECORD>\n<REC_ID>{number}</REC_ID>\n"
        f"<FORCED_ORGANIZATION_NAME>{name}</FORCED_ORGANIZATION_NAME>\n"
        f"<ORGANIZATION_NAME1>{name}</ORGANIZATION_NAME1>\n"
        "<FORCED_COUNTY_NAME></FORCED_COUNTY_NAME>\n<CATEGORY_NAME1>Schools</CATEGORY_NAME1>\n"
        f"<COMPLETE_STATUS>{status}</COMPLETE_STATUS>\n"
        f"<FORCED_STATUS_NAME>{status}</FORCED_STATUS_NAME>\n"
        f"<STATUS_NAME1>{status}</STATUS_NAME1>\n<UPDATED>2027-01-11 04:50:12</UPDATED>\n"
        "<COMMENTS_LINE1></COMMENTS_LINE1>\n</RECORD>\n"
        for number, (name, status) in enumerate(rows, start=1)
    )
    return (
        '<?xml version="1.0" standalone="no" ?>\n<!DOCTYPE DATA [\n'
        "  <!ELEMENT DATA (SOURCE,EXPORT_TYPE,NUM_CLOSINGS,RUN_DATE,RUN_EPOCH,RECORD*)>\n]>\n"
        "<DATA>\n<SOURCE>NewsTicker</SOURCE>\n<EXPORT_TYPE>L1</EXPORT_TYPE>\n"
        f"<NUM_CLOSINGS>{len(rows)}</NUM_CLOSINGS>\n"
        "<RUN_DATE>Mon Jan 11 05:00:01 CST 2027</RUN_DATE>\n<RUN_EPOCH>1799665201</RUN_EPOCH>\n"
        f"{records}</DATA>\n"
    ).encode()


def closings_xml(rows: Rows) -> bytes:
    """The closings application's XML, with the fields its sites' pages show."""
    records = "".join(
        f"<Closing>\n  <Name1>{name}</Name1>\n  <Status>{status}</Status>\n"
        "  <Status2></Status2>\n  <EntityType>School</EntityType>\n  <County>DANE</County>\n"
        "  <UpdateTime>01/11/2027 04:50am</UpdateTime>\n</Closing>\n"
        for name, status in rows
    )
    return (
        '<?xml version="1.0" encoding="ISO-8859-1"?>\n'
        f'<File Time="01/11/2027 04:55am">\n{records}</File>\n'
    ).encode("latin-1")


def closings_page(rows: Rows) -> bytes:
    """A BLOX closings page: its closings block, one article card for each closing."""
    cards = "".join(
        f'<article id="card-summary-1-{number}" class="tnt-asset-type-article clearfix card '
        'summary inherit tnt-section-closings"><div class="card-body"><div class="card-headline">'
        f'<h3 class="tnt-headline "><a href="/closings/synthetic/article_{number}.html" '
        f'class="tnt-asset-link">{name}</a></h3></div><div class="card-lead">'
        f'<p class="tnt-summary">{status} </p></div></div></article>'
        for number, (name, status) in enumerate(rows, start=1)
    )
    section = f'<section id="block-1" class="block">{cards}</section>' if rows else ""
    return (
        "<!DOCTYPE html><html><body><h1>Closings</h1>"
        f'<div id="tncms-block-1" class="tncms-block closings">{section}</div></body></html>'
    ).encode()


@dataclass(frozen=True, slots=True)
class Second:
    """One list: its registry id, the place it is for and how its generator writes rows."""

    source: str
    where: Where
    writes: Callable[[Rows], bytes]


SECOND = (
    Second("blox-komu", Where("MO", "29", "29019", "America/Chicago"), newsticker_xml),
    Second("blox-wisc", Where("WI", "55", "55025", "America/Chicago"), closings_xml),
    Second("blox-wkbt", Where("WI", "55", "55063", "America/Chicago"), closings_xml),
    Second("blox-wboc", Where("MD", "24", "24045", "America/New_York"), closings_page),
)


@pytest.fixture(params=SECOND, ids=lambda one: one.source)
def second(request: pytest.FixtureRequest) -> Second:
    assert isinstance(request.param, Second)
    return request.param


def test_a_storm_on_a_second_list_lights_its_districts(tmp_path: Path, second: Second) -> None:
    lists = Lists(tmp_path, second.where, second.source)
    lists.district(CLOSINGS[0][0], ALDER)
    lists.district(CLOSINGS[1][0], BIRCH)
    lists.warm("2027-01-10 18:00", {second.source: second.writes(())})
    assert lists.lit("2027-01-10 18:00") == {}
    lists.read(second.source, "2027-01-11 05:00", second.writes(CLOSINGS))
    assert lists.lit("2027-01-11 05:00") == {
        **both(ALDER, STORM, "CLOSED"),
        **both(BIRCH, STORM, "DELAYED"),
    }


def test_a_second_list_that_is_cleared_lights_nothing(tmp_path: Path, second: Second) -> None:
    lists = Lists(tmp_path, second.where, second.source)
    lists.district(CLOSINGS[0][0], ALDER)
    for when in ("2027-01-07 18:00", "2027-01-08 06:00", "2027-01-11 05:00"):
        lists.read(second.source, when, second.writes(()))
        assert lists.reasons[second.source] is None
        assert lists.lit(when) == {}
