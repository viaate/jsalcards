"""The further lists of snowy markets added on 2026-12-24, each read whole: from the bytes its
address answers with to the map. The registry's own entry is read by its real adapter. An empty
list lights nothing; a filled one, in the form its generator writes and with SYNTHETIC names,
lights its districts, and no other school."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import pytest

from live.lists import ALDER, BIRCH, TUESDAY, Lists, Where, both
from snowlight.sources.stations.model import FIRST_FILLED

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


# Fargo's: watched, and nothing more until a filled document was read by a person ----------------

FARGO = Where("ND", "38", "38017", "America/Chicago")
KVRR = "kvrr-fargo"
NOTHING = "No announcements at this time."


def standings(generated: str, day: str, *under: str) -> bytes:
    """KVRR's document as its program writes it, with ``under`` as the lines below its heading."""
    lines = (
        "Report of School Standings Generated on ",
        generated,
        "Standings for the day will be removed after 4:00 p.m.",
        "New standings for tomorrow will start to be posted today after 5:00 p.m.",
        "",
        f"{day}&#39;s School Closings or Delays:",
        "",
        *under,
    )
    content = "".join(f'<p class="c1"><span class="c0">{line}</span></p>' for line in lines)
    return (
        "<!DOCTYPE html><html><head></head><body>"
        f'<div class="c4 doc-content">{content}</div></body></html>'
    ).encode()


def test_fargos_second_list_lights_nothing_and_takes_nothing_away(tmp_path: Path) -> None:
    lists = Lists(tmp_path, FARGO, KVRR)
    row = "SYNTHETIC Alder School District: Closed"
    lists.district("SYNTHETIC Alder School District", ALDER)
    evening = "Monday January 11 2027 17:38:06"
    lists.tv("2027-01-11 17:30")
    lists.read(KVRR, "2027-01-11 17:40", standings(evening, "Tomorrow", NOTHING))
    assert lists.reasons[KVRR] is None
    assert lists.lit("2027-01-11 17:40") == {}
    # A first filled document gives no row, and says what it is.
    lists.read(KVRR, "2027-01-11 18:10", standings(evening, "Tomorrow", row))
    assert FIRST_FILLED in (lists.reasons[KVRR] or "")
    assert lists.lit("2027-01-11 18:10") == {}
    # What another list says of the same schools stands, whatever KVRR's says or does not.
    lists.tv("2027-01-11 18:20", alder="Closed Tuesday")
    morning = "Tuesday January 12 2027 05:38:06"
    for when, answer in (
        ("2027-01-11 18:25", standings(evening, "Tomorrow", row)),
        ("2027-01-11 18:55", standings(evening, "Tomorrow", NOTHING)),
        ("2027-01-12 00:10", standings(evening, "Tomorrow", NOTHING)),
        ("2027-01-12 05:40", standings(morning, "Today", NOTHING)),
        ("2027-01-12 06:10", standings(morning, "Today", row)),
    ):
        lists.read(KVRR, when, answer)
        lists.tv(when, alder="Closed Tuesday")
        assert lists.lit(when) == both(ALDER, TUESDAY, "CLOSED")
