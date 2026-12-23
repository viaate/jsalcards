"""Alabama State Department of Education: the statewide school closures and delays list.

The ALSDE keeps one public list of the closings, delays and early dismissals that
Alabama's public school systems report to it, "School Closures/Delays"
(``https://schoolnotification.alsde.edu/SchoolClosuresPublic.aspx``). Its
"Weather Closure List" page (``https://www.alabamaachieves.org/weather-closure-list/``)
frames that page in an ``iframe`` and links it ("Click Here"). The list is an
ASP.NET page whose DevExpress grid (``ClosuresGrid``) is rendered on the server, so
the page as served holds every row the grid shows, and so do archived captures of it.

Variant this adapter reads:

``alsde-closures-grid``
    The grid's header row (``td[id^=ClosuresGrid_col]``, captions "Date", "System",
    "School(s)", "Type of Closure", "Opening or Closing Time", "Reason",
    "Extracurricular / After School Activities Cancelled", "Superintendent Comments",
    "Modified") over its data table ``table#ClosuresGrid_DXMainTable``, one
    ``tr.dxgvDataRow`` per report. Seen live on 2026-09-28: four reports, newest
    first: Pike County's early dismissal of 2026-09-25 at 1:00 PM (Pike County
    Elementary School and Pike County High School, a water main break), Perry County's
    closings of 2026-09-16 and 2026-08-24 and Tallapoosa County's of 2026-09-14. The
    grid shows the school year's reports, not only the day's: each row carries its own
    date. Archived captures read the same way (archive-captures run 36445058527): the
    capture of 2025-01-21 17:26 UTC, in the Gulf Coast snowstorm, holds 118 reports of
    54 systems (180 rows: "Closed", "Delayed", "Early Dismissal", "After School
    Activities Cancelled", with the reason "Snow/Ice" and the superintendents'
    comments); those of 2022-06-05, 2023-08-30 and 2026-05-17 hold a school year's
    reports each (176, 20 and 147 rows, among them "COVID-19" as a type of closure).

A report for a whole system names "All Schools" (as most do on storm days) and is one row
named for the system. Each school another report names (the School(s) cell, one name per
line) is a row of its own, with its system behind it in brackets ("Example High School
(Example County)"), which tells it from its namesakes in the state. A report whose
School(s) cell is empty does not say which schools it is for: it is one row named for the
system that says only that (:data:`NO_SCHOOL`), so a report cut from "All Schools" to an empty
cell, or filled in later, is another row. The systems' names are NCES's (all 54 on the storm
list, and all 98 seen), so the system's NCES id goes with every row of it (:data:`SYSTEMS`,
``leaid``): no school outside that system lights by the row, a school's row never lights a
system, and one of a system not in that table lights nothing
(:data:`snowlight.live.provenance.BOARD_ROW_DISTRICTS`).

``raw_status`` is made of the report's cells, as the live reader needs them: the Type of
Closure in the words the status reader knows, the opening or closing time, the day the report
is for and the reason ("Delayed opening at 9:30 AM on Wednesday, January 22, 2025.
Snow/Ice"). Only the three types of :data:`TYPES` say what a school does that day: "After
School Activities Cancelled" and "COVID-19" (:data:`NO_DAY_STATUS`) do not. Only a report for
one of the four weather reasons (:data:`WEATHER_REASONS`) says a status. "Other"
(:data:`NOT_WEATHER`) covers a lack of drivers, a threat and a burst water main as well as ice:
of 142 such reports 45 had a word for weather in their comment, and they stay unlit. A report
for a reason this file does not know says only that (:data:`UNKNOWN_REASON`). None of these rows
says anything against another list.

The superintendent's comment is kept in ``raw_extra`` (``comment_text``) and is not read as
the report's words: most say the closing again, many name another day ("schools will reopen on
Thursday") or call a closed day an eLearning one, and the Type is the state's own answer. The
list has no type for learning at home, so its "Closed" gives way to another list's word for it
(:data:`snowlight.live.provenance.NO_REMOTE_WORD`). A comment that says the report no longer
holds (:data:`TAKEN_BACK`; never seen) leaves the row with no status.

``raw_updated_text`` is the Modified cell (``9/25/2026 11:32:39 AM``, ``updated_scope``
``row``): when the system last changed the report, which may be long after its day. The rest of
``raw_extra`` is ``system``, ``date`` as written and ``closure_date`` (``2025-01-22``: the day the
row lights, :data:`snowlight.live.provenance.BOARD_ROW_DATES`), ``type``, ``time``, ``reason``,
``activities_cancelled`` (the Extracurricular check box, true or false), ``schools`` (how many
schools the report names) and ``all_schools``.

The list is whole at every read, all of the school year's reports with it, so one gone from it
was taken back (:data:`snowlight.live.provenance.WHOLE_LISTS`). A system reports when it can,
some days after its closing (Baldwin County's of January 2025), so the list's silence says
nothing (:data:`snowlight.predict.labels.SILENT_LISTS`).

A grid with its header but no data row (DevExpress writes a ``tr.dxgvEmptyDataRow``
then) is an empty list. Anything else raises
:class:`~snowlight.sources.stations.model.ShapeError`: a page without the grid, a
grid without the System or Type of Closure column, or a data row whose cells do not
line up with the header.
"""

import re
from collections.abc import Mapping
from datetime import date
from html import escape
from typing import Final

from selectolax.parser import HTMLParser, Node

from snowlight.sources.stations.gap_markup import (
    collapse,
    document,
    html_text,
    make_listing,
    make_row,
    node_text,
)
from snowlight.sources.stations.model import JsonScalar, Listing, ParsedRow, ShapeError
from snowlight.sources.stations.regional import on_day

VARIANT = "alsde-closures-grid"
DATE = "Date"
SYSTEM = "System"
SCHOOLS = "School(s)"
TYPE = "Type of Closure"
TIME = "Opening or Closing Time"
REASON = "Reason"
ACTIVITIES = "Extracurricular / After School Activities Cancelled"
COMMENTS = "Superintendent Comments"
MODIFIED = "Modified"
REQUIRED = (SYSTEM, TYPE)
_EXTRA = {DATE: "date", TYPE: "type", TIME: "time", REASON: "reason", COMMENTS: "comment_text"}
ALL_SCHOOLS = "all schools"
TYPES: Final[Mapping[str, str]] = {
    "Closed": "Closed",
    "Delayed": "Delayed opening",
    "Early Dismissal": "Early dismissal",
}
"""The types of closure that say what a school does that day, in the status reader's words."""
WEATHER_REASONS: Final = frozenset(
    {
        "Snow/Ice",
        "Severe Thunderstorm Watch/Warning",
        "Tornado Watch/Warning",
        "Tropical Storm/Hurricane",
    }
)
OTHER_REASON: Final = "Other"
NOT_WEATHER: Final = "Not for weather: Other"
"""The words of a report for the list's one other reason: they say no status."""
UNKNOWN_REASON: Final = "Reason not known"
"""The words of a report for a reason this file does not know: they say no status."""
NO_DAY_STATUS: Final = "Says nothing of the school day"
"""The words of a report of any other type, or for a day that does not read: they say no status."""
NO_SCHOOL: Final = "Names no school"
"""The words of a report with an empty School(s) cell: they say no status."""
CHANGED: Final = "Changed by its comment"
"""The words of a report whose comment takes it back: they say no status."""
TAKEN_BACK: Final = re.compile(
    r"\b(?:rescind\w*|retract\w*|disregard|in\s+error|by\s+mistake|no\s+longer\s+clos\w+)\b",
    re.IGNORECASE,
)
_DAY = re.compile(r"(\d{1,2})/(\d{1,2})/(\d{4})")
_CLOCK = re.compile(r"\d{1,2}:\d{2} [AP]M")
_STATE = re.compile(r"'(pageIndex|pageCount|pageRowCount)':(-?\d+)")
_CHECKED = "dxWeb_edtCheckBoxChecked"
_UNCHECKED = "dxWeb_edtCheckBoxUnchecked"


def _captions(tree: HTMLParser) -> list[str]:
    """The grid's column captions in order, without the leading command column."""
    captions = [node_text(node) for node in tree.css('td[id^="ClosuresGrid_col"]')]
    while captions and not captions[0]:
        captions.pop(0)
    return captions


def _data_cells(row: Node) -> list[Node]:
    """A data row's cells under the captions (not the command column or the filler)."""
    cells: list[Node] = []
    for cell in row.css("td"):
        classes = (cell.attributes.get("class") or "").split()
        if "dxgv" in classes and "dxgvCommandColumn" not in classes:
            cells.append(cell)
    return cells


def _lines(cell: Node) -> list[str]:
    """A cell's lines (its ``<br>``-separated names), each collapsed, empty ones dropped."""
    parts = (cell.html or "").replace("<br/>", "\n").replace("<br>", "\n").split("\n")
    return [text for text in (collapse(HTMLParser(part).text(deep=True)) for part in parts) if text]


def _checked(cell: Node) -> bool | None:
    classes = " ".join((span.attributes.get("class") or "") for span in cell.css("span"))
    if _CHECKED in classes:
        return True
    if _UNCHECKED in classes:
        return False
    return None


def _day(text: str) -> date | None:
    found = _DAY.fullmatch(text)
    try:
        return None if found is None else date(int(found[3]), int(found[1]), int(found[2]))
    except ValueError:
        return None


def _status(cells: Mapping[str, JsonScalar], day: date | None) -> str:
    """A report's words for the status reader."""
    words, reason = TYPES.get(str(cells.get("type"))), str(cells.get("reason", ""))
    if words is None or day is None:
        return NO_DAY_STATUS
    if reason not in WEATHER_REASONS:
        return NOT_WEATHER if reason == OTHER_REASON else UNKNOWN_REASON
    if TAKEN_BACK.search(str(cells.get("comment_text", ""))):
        return CHANGED
    time = str(cells.get("time", ""))
    at = f" at {time}" if _CLOCK.fullmatch(time) and words != TYPES["Closed"] else ""
    return f"{words}{at} {on_day(day)}. {reason}"


def _report(captions: list[str], cells: list[Node]) -> tuple[list[ParsedRow], int]:
    if len(cells) != len(captions):
        raise ShapeError(f"a closures row has {len(cells)} cells, not {len(captions)}")
    by_caption = dict(zip(captions, cells, strict=True))
    system = node_text(by_caption[SYSTEM])
    modified = node_text(by_caption[MODIFIED]) if MODIFIED in by_caption else ""
    extra: dict[str, JsonScalar] = {"system": system}
    for caption, key in _EXTRA.items():
        text = node_text(by_caption[caption]) if caption in by_caption else ""
        if text:
            extra[key] = text
    if ACTIVITIES in by_caption:
        checked = _checked(by_caption[ACTIVITIES])
        if checked is not None:
            extra["activities_cancelled"] = checked
    day = _day(str(extra.get("date", "")))
    schools = _lines(by_caption[SCHOOLS]) if SCHOOLS in by_caption else []
    status = _status(extra, day) if schools else NO_SCHOOL
    if day is not None:
        extra["closure_date"] = day.isoformat()
    if modified:
        extra["updated_scope"] = "row"
    extra["leaid"] = SYSTEMS.get(system)
    extra["schools"] = len(schools)
    rows: list[ParsedRow] = []
    skipped = 0
    for school in schools or [""]:
        whole = school.casefold() == ALL_SCHOOLS  # the report is for the whole system
        name = f"{school} ({system})" if school and not whole else system
        fields = {**extra, "all_schools": whole}
        found = make_row(name, status, modified or None, fields)
        if found is None:
            skipped += 1
        else:
            rows.append(found)
    return rows, skipped


def parse(body: bytes) -> Listing:
    """Read the ALSDE School Closures/Delays page."""
    tree = HTMLParser(html_text(body))
    table = tree.css_first("table#ClosuresGrid_DXMainTable")
    if table is None:
        raise ShapeError("not the ALSDE School Closures/Delays page (no ClosuresGrid table)")
    captions = _captions(tree)
    missing = [caption for caption in REQUIRED if caption not in captions]
    if missing:
        raise ShapeError(f"the closures grid has no {', '.join(missing)} column")
    reports = table.css("tr.dxgvDataRow")
    _check_all_shown(tree, len(reports))
    rows: list[ParsedRow] = []
    skipped = 0
    for tr in reports:
        found, nameless = _report(captions, _data_cells(tr))
        rows.extend(found)
        skipped += nameless
    return make_listing(VARIANT, rows, skipped=skipped)


def _check_all_shown(tree: HTMLParser, shown: int) -> None:
    """Refuse a grid that shows one page of several, or fewer reports than it says it holds.

    The grid's client state (its ``ASPxClientGridView`` script, present in the page as
    served, not in a sliced fixture) gives ``pageIndex`` (-1 when every row is shown
    on one page, as in every capture read), ``pageCount`` and ``pageRowCount``.
    """
    script = next(
        (node.text() for node in tree.css("script") if "ASPxClientGridView" in node.text()), ""
    )
    state = {key: int(value) for key, value in _STATE.findall(script)}
    if state.get("pageIndex", -1) != -1 and state.get("pageCount", 1) > 1:
        raise ShapeError("the closures grid shows one page of several")
    if "pageRowCount" in state and state["pageRowCount"] != shown:
        raise ShapeError(
            f"the closures grid says it holds {state['pageRowCount']} reports but shows {shown}"
        )


def slice_body(body: bytes) -> bytes:
    """Keep the grid's captions and data table (rows as served), nothing else."""
    parse(body)
    tree = HTMLParser(html_text(body))
    captions = "".join(
        f'<td id="{escape(node.attributes.get("id") or "")}">{escape(node_text(node))}</td>'
        for node in tree.css('td[id^="ClosuresGrid_col"]')
    )
    table = tree.css_first("table#ClosuresGrid_DXMainTable")
    rows = table.html if table is not None else ""  # parse() found it
    return document(f"<table><tr>{captions}</tr></table>{rows or ''}")


SYSTEMS: Final[Mapping[str, str]] = {
    "Al Inst Deaf And Blind": "0100009",
    "Alabama Aerospace and Aviation": "0100213",
    "Alabaster City": "0100190",
    "Albertville City": "0100005",
    "Alexander City": "0100030",
    "Andalusia City": "0100060",
    "Anniston City": "0100090",
    "Arab City": "0100100",
    "Athens City": "0100120",
    "Attalla City": "0100180",
    "Auburn City": "0100210",
    "Autauga County": "0100240",
    "Baldwin County": "0100270",
    "Barbour County": "0100300",
    "Bessemer City": "0100330",
    "Bibb County": "0100360",
    "Birmingham City": "0100390",
    "Blount County": "0100420",
    "Boaz City": "0100012",
    "Breakthrough Charter School": "0100208",
    "Brewton City": "0100450",
    "Bullock County": "0100480",
    "Butler County": "0100510",
    "Calhoun County": "0100540",
    "Chambers County": "0100600",
    "Cherokee County": "0100630",
    "Chickasaw City": "0100188",
    "Chilton County": "0100660",
    "Choctaw County": "0100690",
    "Clarke County": "0100720",
    "Clay County": "0100750",
    "Cleburne County": "0100780",
    "Coffee County": "0100810",
    "Colbert County": "0100840",
    "Conecuh County": "0100870",
    "Coosa County": "0100900",
    "Covenant Academy of Mobile": "0103583",
    "Covington County": "0100930",
    "Crenshaw County": "0100960",
    "Cullman City": "0100990",
    "Cullman County": "0101020",
    "Dale County": "0101050",
    "Daleville City": "0101080",
    "Dallas County": "0101110",
    "DeKalb County": "0101140",
    "Decatur City": "0101170",
    "Demopolis City": "0101200",
    "Dothan City": "0101230",
    "Elba City": "0101260",
    "Elmore County": "0101290",
    "Empower Schools of Alabama": "0103582",
    "Enterprise City": "0101320",
    "Escambia County": "0101350",
    "Etowah County": "0101380",
    "Eufaula City": "0101410",
    "Fairfield City": "0101440",
    "Fayette County": "0101470",
    "Florence City": "0101530",
    "Floretta P Carson Visual and Performing Arts": "0103586",
    "Fort Payne City": "0101560",
    "Franklin County": "0101590",
    "Freedom Prep Academy": "0103585",
    "Gadsden City": "0101620",
    "Geneva City": "0101640",
    "Geneva County": "0101660",
    "Greene County": "0101680",
    "Gulf Shores City": "0100202",
    "Guntersville City": "0101690",
    "Hale County": "0101710",
    "Haleyville City": "0101720",
    "Hartselle City": "0101730",
    "Henry County": "0101740",
    "Homewood City": "0101760",
    "Hoover City": "0100007",
    "Houston County": "0101770",
    "Huntsville City": "0101800",
    "Ivy Classical Academy": "0100209",
    "Jackson County": "0101830",
    "Jacksonville City": "0101860",
    "Jasper City": "0101890",
    "Jefferson County": "0101920",
    "LEAD Academy": "0100203",
    "LIFE Academy": "0100207",
    "Lamar County": "0101950",
    "Lanett City": "0101980",
    "Lauderdale County": "0102010",
    "Lawrence County": "0102040",
    "Lee County": "0102070",
    "Leeds City": "0100011",
    "Legacy Prep": "0100201",
    "Limestone County": "0102100",
    "Linden City": "0102130",
    "Lowndes County": "0102160",
    "MAEF Public Charter Schools": "0100197",
    "Macon County": "0102190",
    "Madison City": "0100008",
    "Madison County": "0102220",
    "Magic City Acceptance Academy": "0100211",
    "Marengo County": "0102250",
    "Marion County": "0102310",
    "Marshall County": "0100006",
    "Midfield City": "0102350",
    "Mobile County": "0102370",
    "Monroe County": "0102400",
    "Montgomery County": "0102430",
    "Morgan County": "0102480",
    "Mountain Brook City": "0102490",
    "Muscle Shoals City": "0102520",
    "Oneonta City": "0102550",
    "Opelika City": "0102580",
    "Opp City": "0102610",
    "Orange Beach City": "0103581",
    "Oxford City": "0102635",
    "Ozark City": "0102640",
    "Pelham City": "0100194",
    "Pell City": "0102650",
    "Perry County": "0102670",
    "Phenix City": "0102700",
    "Pickens County": "0102730",
    "Piedmont City": "0102760",
    "Pike County": "0102790",
    "Pike Road City": "0100195",
    "Randolph County": "0102820",
    "Roanoke City": "0102850",
    "Russell County": "0102880",
    "Russellville City": "0102910",
    "Saraland City": "0100185",
    "Satsuma City": "0100189",
    "Scottsboro City": "0102940",
    "Selma City": "0102970",
    "Sheffield City": "0103000",
    "Shelby County": "0103030",
    "St Clair County": "0103062",
    "Sumter County": "0103090",
    "Sylacauga City": "0103120",
    "Talladega City": "0103150",
    "Talladega County": "0103180",
    "Tallapoosa County": "0103210",
    "Tallassee City": "0103240",
    "Tarrant City": "0103270",
    "Thomasville City": "0103300",
    "Troy City": "0103330",
    "Trussville City": "0100013",
    "Tuscaloosa City": "0103360",
    "Tuscaloosa County": "0103390",
    "Tuscumbia City": "0103420",
    "University Charter School": "0100199",
    "Vestavia Hills City": "0103430",
    "Walker County": "0103450",
    "Washington County": "0103480",
    "Wilcox County": "0103510",
    "Winfield City": "0103540",
    "Winston County": "0103580",
    "i3 Academy": "0100204",
}
"""Each Alabama school system's NCES id by the name NCES and this list give it: the CCD's
``LEA_NAME`` and ``LEAID`` in the school directory of 2024-25
(``ccd_sch_029_2425_w_1a_073025.csv``), the release the map's directory is built from."""
