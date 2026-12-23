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

Rows. A report for the whole district (``allSchools``, or as many schools as the district
has, the page's own test) is one row named for the district; a report for some of its
schools is one row a school, never one for the district. A report for some schools that
names none of them says nothing of any one school: it is counted as skipped.

Names. The state's district code is the one NCES keeps for the same district (``SC-1001``
in the CCD's ``ST_LEAID``), so a district is named by its NCES name (:data:`DISTRICTS`),
exactly and never by likeness, however the state spells it that day; a code not in that
table keeps the state's own name. A school keeps the state's name for it, with its
district's behind it in brackets ("Example Elementary (Example 01)"), which tells it from
its namesakes in the state. The state's own spellings are in ``raw_extra``.

``raw_status`` is made of the report's codes: the type in the words the status reader knows
("Closed", "Closed - eLearning", "Delayed opening", "Early dismissal": the list's own label
of a full-day closing is only "Full day"), the day the report is for, and the reason's
label. The list never says how late or how early, so neither does the row. A type or reason
this file does not know is written as the list labels it, for the reader to judge.

Of the list's seven reasons two are weather (:data:`WEATHER_REASONS`). A report for one of the
other five (:data:`OTHER_REASONS`) is kept with the reason and no word of a status ("Not for
weather: Facility Maintenance"), so it lights nothing and says nothing against another list
either: five neighbouring districts filed the same days' closings (Nov 18-20, 2026) under three
of those reasons, so the reason picked is no proof that a closing a TV list shows is not for
the storm.

``status`` is SCDE's own review of the report (submitted, make-up recorded, approved: none
takes the report back; the list has no "withdrawn" or "tentative", so a report taken back can
only be gone from it: none has been seen). A report under any other review status is kept with
words that say no status, so it lights nothing until this file knows what it means.

``raw_updated_text`` is the time the report was made (``reportedAt``, a school's own where it
has one; ``updated_scope`` ``row``), and ``raw_extra`` holds ``closure_date`` (the day the
report is for, which must be the day the row lights:
:data:`snowlight.live.provenance.BOARD_ROW_DATES`), ``district``, ``district_code``,
``county``, ``school_id``, ``type``, ``reason``, ``review``, ``all_schools``, ``schools`` and
``total_schools``.

An answer with no reports is an empty list only when it says so whole: no rows, a total of 0
and no further page, for a window that starts today. Anything else raises
:class:`~snowlight.sources.stations.model.ShapeError`: an ``error`` answer, one page of
several (``hasMore``, or a total other than the rows held: the address gives at most 200), a
report without its district, day, type, reason or scope, or one for a day outside the window
asked for.
"""

from collections.abc import Mapping
from datetime import date
from typing import Final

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
REVIEWS: Final = frozenset({"submitted", "makeup_recorded", "approved"})
"""SCDE's review of a report: each leaves the report standing."""
UNKNOWN_REVIEW: Final = "Review status not known"
"""The words of a report under a review status this file does not know: they say no status."""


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
    if report.get("status") is not None:  # the page shows a report without one as well
        review, _label = _coded(report, "status")
    extra: dict[str, JsonScalar] = {"type": kind, "reason": reason, "review": review}
    if review is not None and review not in REVIEWS:
        return UNKNOWN_REVIEW, extra
    if reason in OTHER_REASONS:
        return f"{NOT_WEATHER}: {reason_label}", extra
    words = TYPES.get(kind, kind_label)
    return f"{words} on {day:%A, %B} {day.day}, {day.year}. {reason_label}", extra


def _school(
    item: object, district: str, status: str, reported: str, extra: Mapping[str, JsonScalar]
) -> ParsedRow | None:
    """One school of a report for some of its district's schools."""
    school = _object(item, "school in a report's list")
    name = _text(school, "schoolName", "a school in a report")
    own = school.get("reportedAt")
    fields = {**extra, "school_id": _text(school, "eeid", "a school in a report")}
    return row(
        f"{name} ({district})", status, own if isinstance(own, str) and own else reported, fields
    )


def _rows(item: object, first: date, last: date) -> list[ParsedRow | None]:
    """The rows of one report: its district's, or one for each school it is for."""
    report = _object(item, "report where one should be")
    district = _object(report.get("district"), "district in a report")
    name = _text(district, "districtName", "a report's district")
    code = _text(district, "districtCode", "a report's district")
    day = _day(report, "closureDate", "a report")
    if not first <= day <= last:
        raise ShapeError("a report is for a day outside the window asked for")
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
    extra: dict[str, JsonScalar] = {
        "closure_date": day.isoformat(),
        "district": name,
        "district_code": code,
        "county": county if isinstance(county, str) else None,
        **codes,
        "all_schools": whole,
        "schools": count,
        "total_schools": size,
        "updated_scope": "row",
    }
    known = DISTRICTS.get(code, name)
    reported = _text(report, "reportedAt", "a report")
    if whole:
        return [row(known, status, reported, extra)]
    schools = scope.get("schools")
    if not isinstance(schools, list) or not schools:
        return [None]  # some of its schools, and not said which
    return [_school(school, known, status, reported, extra) for school in schools]


def parse(body: bytes) -> Listing:
    """Read one answer of the closures list (``/closures/active``)."""
    answer = _object(json_body(body), "object")
    if "error" in answer:
        raise ShapeError("the closures address answered an error")
    first, last = _window(answer)
    found = [one for report in _reports(answer) for one in _rows(report, first, last)]
    rows = [one for one in found if one is not None]
    if found and not rows:
        raise ShapeError("the closures answer holds reports and names no school in any")
    return listing(VARIANT, rows, skipped=len(found) - len(rows))


DISTRICTS: Final[Mapping[str, str]] = {
    "0160": "Abbeville 60",
    "0201": "Aiken 01",
    "0301": "Allendale 01",
    "0401": "Anderson 01",
    "0402": "Anderson 02",
    "0403": "Anderson 03",
    "0404": "Anderson 04",
    "0405": "Anderson 05",
    "0480": "Anderson 80",
    "0481": "Anderson 81",
    "0503": "Bamberg 03",
    "0601": "Barnwell",
    "0701": "Beaufort 01",
    "0780": "Beaufort 80",
    "0801": "Berkeley 01",
    "0901": "Calhoun 01",
    "1001": "Charleston 01",
    "1101": "Cherokee 01",
    "1201": "Chester 01",
    "1301": "Chesterfield 01",
    "1406": "Clarendon 06",
    "1501": "Colleton 01",
    "1601": "Darlington 01",
    "1703": "Dillon 03",
    "1704": "Dillon 04",
    "1780": "Dillon 80",
    "1802": "Dorchester 02",
    "1804": "Dorchester 04",
    "1880": "Dorchester 80",
    "1901": "Edgefield 01",
    "2001": "Fairfield 01",
    "2101": "Florence 01",
    "2102": "Florence 02",
    "2103": "Florence 03",
    "2105": "Florence 05",
    "2201": "Georgetown 01",
    "2301": "Greenville 01",
    "2450": "Greenwood 50",
    "2451": "Greenwood 51",
    "2452": "Greenwood 52",
    "2480": "Greenwood 80",
    "2503": "Hampton",
    "2601": "Horry 01",
    "2701": "Jasper 01",
    "2801": "Kershaw 01",
    "2901": "Lancaster 01",
    "3055": "Laurens 55",
    "3056": "Laurens 56",
    "3101": "Lee 01",
    "3201": "Lexington 01",
    "3202": "Lexington 02",
    "3203": "Lexington 03",
    "3204": "Lexington 04",
    "3205": "Lexington 05",
    "3301": "McCormick 01",
    "3410": "Marion 10",
    "3501": "Marlboro 01",
    "3601": "Newberry 01",
    "3701": "Oconee 01",
    "3809": "Orangeburg",
    "3880": "Orangeburg 80",
    "3881": "Orangeburg 81",
    "3901": "Pickens 01",
    "4001": "Richland 01",
    "4002": "Richland 02",
    "4101": "Saluda 01",
    "4201": "Spartanburg 01",
    "4202": "Spartanburg 02",
    "4203": "Spartanburg 03",
    "4204": "Spartanburg 04",
    "4205": "Spartanburg 05",
    "4206": "Spartanburg 06",
    "4207": "Spartanburg 07",
    "4280": "Spartanburg 80",
    "4281": "Spartanburg 81",
    "4282": "Spartanburg 82",
    "4301": "Sumter 01",
    "4401": "Union 01",
    "4501": "Williamsburg 01",
    "4601": "York 01",
    "4602": "York 02",
    "4603": "York 03",
    "4604": "York 04",
    "4701": "SC Public Charter School District",
    "4801": "Charter Institute at Erskine",
    "4901": "Limestone Charters Association",
    "5205": "SC Governor's School for Agriculture at John de la Howe Scho",
    "5207": "Deaf & Blind School",
    "5208": "Dept of Juvenile Justice",
    "5209": "Dept Of Correction N04",
    "5364": "Governor's School for the Arts and Humanities",
    "5395": "Governor's School for Science and Mathematics",
}
"""Each South Carolina agency's NCES name by the state's district code: the CCD's ``LEA_NAME``
and ``ST_LEAID`` (without its ``SC-``) in the school directory of 2024-25
(``ccd_sch_029_2425_w_1a_073025.csv``), the release the map's directory is built from."""
