"""South Carolina Department of Education (SCDE): the statewide district and school closures.

South Carolina's public school districts report their closings, eLearning days, delays and
early dismissals to the SCDE, which publishes them on "District and School Closures"
(``https://ed.sc.gov/districts-schools/schools/district-and-school-closures/``;
``scschoolclosings.com`` leads there). The record opened with the 2026-27 school year. The
page holds no list: its script (``closures_public.js``) reads the page's own data address,
``.../Salesforce_API/cfc/closuresProxy.cfc?method=proxy&p=<path>``, which answers a plain
GET with JSON. ``/closures/active`` gives the reports for today and the next ``days`` days,
``/closures/historical`` the days before today, ``/closures/reference`` the code lists.

What the page says of its own list, and what follows here: each district reports its own
closings and SCDE does not confirm them; a district has **up to five days after reopening**
to report, so "No report does not mean schools are open" (an empty answer is an empty list,
and :data:`snowlight.predict.labels.SILENT_LISTS` keeps its silence out of every open
label); a report may be changed, and the page shows the latest version with the time it was
reported.

Variant this adapter reads:

``scdoe-active-json``
    The answer of ``/closures/active``, as read live on 2026-12-23 (empty that day; the
    rows' shape is that of the 49 reports ``/closures/historical`` gave, which the page's
    script reads with the same function)::

        {"meta": {"today": "2027-01-11", "generatedAt": ..., "lastReportedAt": ...},
         "filters": {"from": "2027-01-11", "to": "2027-01-12", "dateBasis": "closureDate",
                     "when": "all", ...},
         "pagination": {"limit": 200, "offset": 0, "count": 1, "total": 1,
                        "hasMore": false, "nextOffset": null},
         "data": [{"district": {"districtCode": "9901", "districtName": ..., "county": ...},
                   "closureDate": "2027-01-12", "type": {"code": "closed", "label": "Full day"},
                   "reason": {"code": "Weather_Conditions", "label": "Weather Conditions"},
                   "scope": {"allSchools": false, "schoolCount": 1, "totalSchools": 9,
                             "schools": [{"eeid": "9901001", "schoolName": ...,
                                          "reportedAt": ...}]},
                   "status": {"code": "submitted", "label": "Submitted", ...},
                   "makeUp": {...}, "reportedAt": "2027-01-11T18:05:00-05:00", ...}]}

    One entry is one district, day, type and reason, with the schools it is for.

The list is whole at every read: it is what the state's record holds for today and the days
after, so a report gone from it was taken back, and one cut to some of its schools is gone as
the whole district's (:data:`snowlight.live.provenance.WHOLE_LISTS`).

Rows. A report for the whole district (``allSchools``, or as many schools as the district
has, the page's own test) is one row named for the district; a report for some of its
schools is one row a school, never one for the district. A report for some schools that
names none of them says nothing of any one school: it is counted as skipped.

Names. The state's district code is the one NCES keeps for the same district (``SC-1001``
in the CCD's ``ST_LEAID``), so a district is named by its NCES name (:data:`DISTRICTS`),
exactly and never by likeness, however the state spells it that day; a code not in that
table keeps the state's own name. The district's NCES id goes with every row of it (``leaid``):
no school outside that district lights by the row, and a school's row never lights a district
(:data:`snowlight.live.provenance.BOARD_ROW_DISTRICTS`). A school keeps the state's name for
it, with its district's behind it in brackets ("Example Elementary (Example 01)"), which tells
it from its namesakes in the state. The state's own spellings are in ``raw_extra``.

``raw_status`` is made of the report's codes: the type in the words the status reader knows
("Closed", "Closed - eLearning", "Delayed opening", "Early dismissal": the list's own label
of a full-day closing is only "Full day"), the day the report is for, and the reason's
label. The list never says how late or how early, so neither does the row. A type this file
does not know is written as the list labels it, for the reader to judge.

Of the list's seven reasons two are weather, and only a report for one of these two
(:data:`WEATHER_REASONS`) says a status. A report for one of the other five
(:data:`OTHER_REASONS`) is kept with the reason and no word of a status ("Not for weather:
Facility Maintenance"), and one for a reason this file does not know, a known code spelled
otherwise among them, says only that (:data:`UNKNOWN_REASON`). Neither lights anything, nor
says anything against another list: five neighbouring districts filed the same days' closings
(Nov 18-20, 2026) under three of those reasons, so the reason picked is no proof that a closing
a TV list shows is not for the storm.

``status`` is SCDE's own review of the report (submitted, make-up recorded, approved: none
takes the report back; the list has no "withdrawn" or "tentative", so a report taken back can
only be gone from it: none has been seen). A report under any other review status is kept with
words that say no status, so it lights nothing until this file knows what it means. A report
may have no review yet (``null``); one with no ``status`` field at all is in another shape.

``raw_updated_text`` is the time the report was made (``reportedAt``, a school's own where it
has one; ``updated_scope`` ``row``), and ``raw_extra`` holds ``closure_date`` (the day the
report is for, which must be the day the row lights:
:data:`snowlight.live.provenance.BOARD_ROW_DATES`), ``district``, ``district_code``,
``leaid``, ``county``, ``school_id``, ``type``, ``reason``, ``review``, ``all_schools``,
``schools`` and ``total_schools``.

An answer with no reports is an empty list only when it says so whole: no rows, a total of 0
and no further page, for a window that starts today. Anything else raises
:class:`~snowlight.sources.stations.model.ShapeError`: an ``error`` answer, one page of
several (``hasMore``, or a total other than the rows held: the address gives at most 200), or a
report for a day outside the window asked for. A report without its district, day, type,
reason, review, scope or time is left out and counted as skipped, so one bad record does not
switch the state's list off on a storm morning; where several are so (more than one, and more
than one in :data:`ODD_ONE_IN`), or every one is, the answer has another shape and is refused
whole. The answer says when it was made (``generatedAt``, the listing's ``declared_at``): the
live reader takes an old copy, which may cover other days, as no read
(:data:`snowlight.sources.stations.fetch.ANSWER_PLATFORMS`).
"""

from collections.abc import Mapping
from datetime import UTC, date, datetime
from typing import Final, NamedTuple

from snowlight.sources.stations.model import JsonScalar, Listing, ParsedRow, ShapeError
from snowlight.sources.stations.regional import collapse, json_body, listing, row

VARIANT: Final = "scdoe-active-json"
TYPES: Final[Mapping[str, str]] = {
    "closed": "Closed",
    "closed_elearning": "Closed - eLearning",
    "delayed_opening": "Delayed opening",
    "early_dismissal": "Early dismissal",
}
"""The list's types (``/closures/reference``), in the words the status reader knows."""
WEATHER_REASONS: Final = frozenset({"Weather_Conditions", "Road_Conditions"})
OTHER_REASONS: Final = frozenset(
    {
        "Environmental_Issues",
        "Facility_Maintenance",
        "Health_Safety_Concerns",
        "Honored_Remembrances",
        "Other",
    }
)
"""The list's reasons (``/closures/reference``) that are not weather: it names weather apart."""
NOT_WEATHER: Final = "Not for weather"
"""What a report for one of :data:`OTHER_REASONS` says before its reason: no status."""
UNKNOWN_REASON: Final = "Reason not known"
"""The words of a report for a reason this file does not know: they say no status."""
REVIEWS: Final = frozenset({"submitted", "makeup_recorded", "approved"})
"""SCDE's review of a report: each leaves the report standing."""
UNKNOWN_REVIEW: Final = "Review status not known"
"""The words of a report under a review status this file does not know: they say no status."""
ODD_ONE_IN: Final = 10
"""An answer is refused when more than one report, and more than one in this many, does not read."""


class Agency(NamedTuple):
    """A district as NCES keeps it."""

    leaid: str
    name: str


def _object(value: object, what: str) -> dict[str, object]:
    if not isinstance(value, dict):
        raise ShapeError(f"the closures answer has no {what}")
    return value


def _text(item: Mapping[str, object], key: str, what: str) -> str:
    value = item.get(key)
    if not isinstance(value, str) or not collapse(value):
        raise ShapeError(f"{what} has no {key}")
    return collapse(value)


def _count(item: Mapping[str, object], key: str, what: str) -> int:
    value = item.get(key)
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ShapeError(f"{what} has no {key}")
    return value


def _day(item: Mapping[str, object], key: str, what: str) -> date:
    text = _text(item, key, what)
    try:
        return date.fromisoformat(text)
    except ValueError as error:
        raise ShapeError(f"{what}'s {key} is not a date") from error


def _window(answer: Mapping[str, object]) -> tuple[date, date]:
    """The days the answer covers; it must be the list from today on, not narrowed to a part."""
    meta, filters = _object(answer.get("meta"), "meta"), _object(answer.get("filters"), "filters")
    today = _day(meta, "today", "the closures answer")
    first, last = _day(filters, "from", "the window"), _day(filters, "to", "the window")
    if first != today or last < first:
        raise ShapeError("the closures answer is not the list from today on")
    if filters.get("dateBasis") != "closureDate" or filters.get("when") != "all":
        raise ShapeError("the closures answer is narrowed to a part of the list")
    return first, last


def _made(answer: Mapping[str, object]) -> datetime | None:
    """When the answer says it was made (``generatedAt``), in whole seconds, where it does."""
    text = _object(answer.get("meta"), "meta").get("generatedAt")
    if not isinstance(text, str):
        return None
    try:
        made = datetime.fromisoformat(text)
        return made.astimezone(UTC).replace(microsecond=0) if made.tzinfo else None
    except (ValueError, OverflowError):
        return None


def _reports(answer: Mapping[str, object]) -> list[object]:
    """Every report of the list, or a refusal: one page of several is not the list."""
    reports = answer.get("data")
    if not isinstance(reports, list):
        raise ShapeError("the closures answer has no data")
    pages = _object(answer.get("pagination"), "pagination")
    total = _count(pages, "total", "the pagination")
    if (
        pages.get("hasMore") is not False
        or _count(pages, "offset", "the pagination")
        or not total == _count(pages, "count", "the pagination") == len(reports)
    ):
        raise ShapeError(f"the closures answer holds {len(reports)} of {total} reports")
    return reports


def _coded(report: Mapping[str, object], key: str) -> tuple[str, str]:
    """A code and its label, as the list writes each type, reason and review status."""
    item = _object(report.get(key), f"{key} in a report")
    return _text(item, "code", f"a report's {key}"), _text(item, "label", f"a report's {key}")


def _status(report: Mapping[str, object], day: date) -> tuple[str, dict[str, JsonScalar]]:
    """The report's words for the status reader, and its codes."""
    kind, kind_label = _coded(report, "type")
    reason, reason_label = _coded(report, "reason")
    review = None
    if "status" not in report:
        raise ShapeError("a report has no status")
    if report["status"] is not None:  # the page shows a report not reviewed yet as well
        review, _label = _coded(report, "status")
    extra: dict[str, JsonScalar] = {"type": kind, "reason": reason, "review": review}
    if review is not None and review not in REVIEWS:
        return UNKNOWN_REVIEW, extra
    if reason in OTHER_REASONS:
        return f"{NOT_WEATHER}: {reason_label}", extra
    if reason not in WEATHER_REASONS:
        return UNKNOWN_REASON, extra
    words = TYPES.get(kind, kind_label)
    return f"{words} on {day:%A, %B} {day.day}, {day.year}. {reason_label}", extra


def _school(
    item: object, district: str, status: str, reported: str, extra: Mapping[str, JsonScalar]
) -> ParsedRow | None:
    """One school of a report for some of its district's schools; ``None`` when it has no name."""
    if not isinstance(item, dict):
        return None
    name, own, number = (item.get(key) for key in ("schoolName", "reportedAt", "eeid"))
    if not isinstance(name, str) or not collapse(name):
        return None
    fields = {**extra, "school_id": number if isinstance(number, str) else None}
    made = own if isinstance(own, str) and own else reported
    return row(f"{collapse(name)} ({district})", status, made, fields)


def _rows(item: object) -> tuple[date, list[ParsedRow | None]]:
    """The day of one report and its rows: its district's, or one for each school it is for."""
    report = _object(item, "report where one should be")
    district = _object(report.get("district"), "district in a report")
    name = _text(district, "districtName", "a report's district")
    code = _text(district, "districtCode", "a report's district")
    day = _day(report, "closureDate", "a report")
    status, codes = _status(report, day)
    scope = _object(report.get("scope"), "scope in a report")
    everyone = scope.get("allSchools")
    if not isinstance(everyone, bool):
        raise ShapeError("a report's scope has no allSchools")
    count = _count(scope, "schoolCount", "a report's scope")
    total = scope.get("totalSchools")
    size = None if total is None else _count(scope, "totalSchools", "a report's scope")
    whole = everyone or (size is not None and 0 < size <= count)
    county = district.get("county")
    known = DISTRICTS.get(code)
    extra: dict[str, JsonScalar] = {
        "closure_date": day.isoformat(),
        "district": name,
        "district_code": code,
        "leaid": None if known is None else known.leaid,
        "county": county if isinstance(county, str) else None,
        **codes,
        "all_schools": whole,
        "schools": count,
        "total_schools": size,
        "updated_scope": "row",
    }
    called = name if known is None else known.name
    reported = _text(report, "reportedAt", "a report")
    if whole:
        return day, [row(called, status, reported, extra)]
    schools = scope.get("schools")
    if not isinstance(schools, list) or not schools:
        return day, [None]  # some of its schools, and not said which
    rows = [_school(school, called, status, reported, extra) for school in schools]
    if all(one is None for one in rows):
        raise ShapeError("a report names none of the schools it lists")
    return day, rows


def parse(body: bytes) -> Listing:
    """Read one answer of the closures list (``/closures/active``)."""
    answer = _object(json_body(body), "object")
    if "error" in answer:
        raise ShapeError("the closures address answered an error")
    first, last = _window(answer)
    reports = _reports(answer)
    found: list[ParsedRow | None] = []
    odd: list[str] = []
    for report in reports:
        try:
            day, rows = _rows(report)
        except ShapeError as error:
            odd.append(str(error))
            continue
        except ValueError:  # a field longer than a row may hold
            odd.append("a report has a text too long for a row")
            continue
        if not first <= day <= last:
            raise ShapeError("a report is for a day outside the window asked for")
        found += rows
    if odd and (len(odd) == len(reports) or len(odd) > max(1, len(reports) // ODD_ONE_IN)):
        raise ShapeError(f"{len(odd)} of {len(reports)} reports do not read: {odd[0]}")
    kept = [one for one in found if one is not None]
    if found and not kept:
        raise ShapeError("the closures answer holds reports and names no school in any")
    read = listing(VARIANT, kept, skipped=len(found) - len(kept) + len(odd))
    return read.model_copy(update={"declared_at": _made(answer)})


DISTRICTS: Final[Mapping[str, Agency]] = {
    "0160": Agency("4500690", "Abbeville 60"),
    "0201": Agency("4500720", "Aiken 01"),
    "0301": Agency("4500750", "Allendale 01"),
    "0401": Agency("4500780", "Anderson 01"),
    "0402": Agency("4500810", "Anderson 02"),
    "0403": Agency("4500840", "Anderson 03"),
    "0404": Agency("4500870", "Anderson 04"),
    "0405": Agency("4500900", "Anderson 05"),
    "0480": Agency("4500760", "Anderson 80"),
    "0481": Agency("4503911", "Anderson 81"),
    "0503": Agency("4503916", "Bamberg 03"),
    "0601": Agency("4501080", "Barnwell"),
    "0701": Agency("4501110", "Beaufort 01"),
    "0780": Agency("4501100", "Beaufort 80"),
    "0801": Agency("4501170", "Berkeley 01"),
    "0901": Agency("4501250", "Calhoun 01"),
    "1001": Agency("4501440", "Charleston 01"),
    "1101": Agency("4501500", "Cherokee 01"),
    "1201": Agency("4501530", "Chester 01"),
    "1301": Agency("4501560", "Chesterfield 01"),
    "1406": Agency("4503915", "Clarendon 06"),
    "1501": Agency("4501830", "Colleton 01"),
    "1601": Agency("4501860", "Darlington 01"),
    "1703": Agency("4501950", "Dillon 03"),
    "1704": Agency("4501920", "Dillon 04"),
    "1780": Agency("4501870", "Dillon 80"),
    "1802": Agency("4502010", "Dorchester 02"),
    "1804": Agency("4500002", "Dorchester 04"),
    "1880": Agency("4501990", "Dorchester 80"),
    "1901": Agency("4502070", "Edgefield 01"),
    "2001": Agency("4502100", "Fairfield 01"),
    "2101": Agency("4502130", "Florence 01"),
    "2102": Agency("4502160", "Florence 02"),
    "2103": Agency("4502190", "Florence 03"),
    "2105": Agency("4502250", "Florence 05"),
    "2201": Agency("4502280", "Georgetown 01"),
    "2301": Agency("4502310", "Greenville 01"),
    "2450": Agency("4502340", "Greenwood 50"),
    "2451": Agency("4502370", "Greenwood 51"),
    "2452": Agency("4502400", "Greenwood 52"),
    "2480": Agency("4500007", "Greenwood 80"),
    "2503": Agency("4503912", "Hampton"),
    "2601": Agency("4502490", "Horry 01"),
    "2701": Agency("4502520", "Jasper 01"),
    "2801": Agency("4502550", "Kershaw 01"),
    "2901": Agency("4502580", "Lancaster 01"),
    "3055": Agency("4502610", "Laurens 55"),
    "3056": Agency("4502640", "Laurens 56"),
    "3101": Agency("4502670", "Lee 01"),
    "3201": Agency("4502700", "Lexington 01"),
    "3202": Agency("4502730", "Lexington 02"),
    "3203": Agency("4502760", "Lexington 03"),
    "3204": Agency("4502790", "Lexington 04"),
    "3205": Agency("4502820", "Lexington 05"),
    "3301": Agency("4503000", "McCormick 01"),
    "3410": Agency("4503908", "Marion 10"),
    "3501": Agency("4502970", "Marlboro 01"),
    "3601": Agency("4503030", "Newberry 01"),
    "3701": Agency("4503060", "Oconee 01"),
    "3809": Agency("4503910", "Orangeburg"),
    "3880": Agency("4500008", "Orangeburg 80"),
    "3881": Agency("4503917", "Orangeburg 81"),
    "3901": Agency("4503330", "Pickens 01"),
    "4001": Agency("4503360", "Richland 01"),
    "4002": Agency("4503390", "Richland 02"),
    "4101": Agency("4503460", "Saluda 01"),
    "4201": Agency("4503480", "Spartanburg 01"),
    "4202": Agency("4503510", "Spartanburg 02"),
    "4203": Agency("4503540", "Spartanburg 03"),
    "4204": Agency("4503570", "Spartanburg 04"),
    "4205": Agency("4503600", "Spartanburg 05"),
    "4206": Agency("4503630", "Spartanburg 06"),
    "4207": Agency("4503660", "Spartanburg 07"),
    "4280": Agency("4503470", "Spartanburg 80"),
    "4281": Agency("4500010", "Spartanburg 81"),
    "4282": Agency("4500011", "Spartanburg 82"),
    "4301": Agency("4503902", "Sumter 01"),
    "4401": Agency("4503750", "Union 01"),
    "4501": Agency("4503780", "Williamsburg 01"),
    "4601": Agency("4503810", "York 01"),
    "4602": Agency("4503840", "York 02"),
    "4603": Agency("4503870", "York 03"),
    "4604": Agency("4503900", "York 04"),
    "4701": Agency("4503901", "SC Public Charter School District"),
    "4801": Agency("4503909", "Charter Institute at Erskine"),
    "4901": Agency("4503919", "Limestone Charters Association"),
    "5205": Agency("4503903", "SC Governor's School for Agriculture at John de la Howe Scho"),
    "5207": Agency("4500004", "Deaf & Blind School"),
    "5208": Agency("4503420", "Dept of Juvenile Justice"),
    "5209": Agency("4500001", "Dept Of Correction N04"),
    "5364": Agency("4503904", "Governor's School for the Arts and Humanities"),
    "5395": Agency("4503907", "Governor's School for Science and Mathematics"),
}
"""Each South Carolina agency's NCES id and name by the state's district code: the CCD's
``LEAID``, ``LEA_NAME`` and ``ST_LEAID`` (without its ``SC-``) in the school directory of 2024-25
(``ccd_sch_029_2425_w_1a_073025.csv``), the release the map's directory is built from."""
