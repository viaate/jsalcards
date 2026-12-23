"""Louisiana GOHSEP: the parish school system closures layer (a state list of school systems).

The Governor's Office of Homeland Security and Emergency Preparedness keeps a
standing public ArcGIS feature layer, ``Parish_School_Closures_Public_View_Layer``
(owner ``Andy.Venuto_GOHSEP``, created 2025-05-19), that its "Parish Emergency
School Closures Dashboard" draws: one feature per parish and day, each parish's
public school system with its ``STATUS`` for that ``CLOSURE_DATE``. Before it,
GOHSEP made one layer per incident (``24_006_school_closures`` for the January
2024 winter storm, ``25_007_school_closures`` for January 2025's, and others);
this one stands between incidents. Read live on 2026-09-27: 640 features, the 64
parishes over ten date groups, 627 "Open", 11 "Closed", one "Early Dismissal" and
one "Planned Closure".

The layer is read through its query endpoint as JSON (``f=json``, every feature,
no geometry). Variant this adapter reads:

``gohsep-feature-query``
    An ArcGIS REST query answer: ``fields`` (the layer's fields, with ``STATUS``'s
    coded values) and ``features``, each with ``attributes`` ``OBJECTID``,
    ``GEOID`` (the parish's five-digit county FIPS code), ``NAME`` (the parish,
    "Acadia", "St. Tammany"), ``DATE_GROUP``, ``CLOSURE_DATE`` (epoch
    milliseconds: local midnight of the day the status is for) and ``STATUS``.

A new table is "Open" for all 64 parishes on all ten days: that is its default, not a
parish's word, and a feature that is "Open" or blank is no row. Read as rows, a new
table's "Open" would stand against every closing a TV list shows. Each other feature is
one row: ``raw_name`` the parish school system as NCES names it ("Acadia Parish", by the
parish code: :data:`PARISHES`), ``raw_status`` the ``STATUS`` in the words
the status reader knows (:data:`STATUSES`) and the day it is for ("Closed on Tuesday,
September 1, 2026"), no ``raw_updated_text`` (the answer does not say when a status was
set), and ``raw_extra`` ``name`` and ``status`` (as written), ``geoid``, ``objectid``,
``date_group``, ``closure_date_ms`` (verbatim), ``closure_date`` (that instant as a
Louisiana calendar date, ``YYYY-MM-DD``: the day the row lights,
:data:`snowlight.live.provenance.BOARD_ROW_DATES`), ``leaid`` (the system's NCES id: no
school outside it lights by the row,
:data:`snowlight.live.provenance.BOARD_ROW_DISTRICTS`) and ``all_schools``. A "Planned
Closure" (:data:`PLANNED`) and a status this file does not know
(:data:`UNKNOWN_STATUS`) are rows that say no status: they light nothing, and say nothing
against another list. An instant that is not a local midnight names no day for certain
(every one of the 1,280 read was one), so its row has no ``closure_date`` and lights
nothing.

A parish set back to "Open" is no row any more: its closing was taken back
(:data:`snowlight.live.provenance.WHOLE_LISTS`). The table keeps its old days until the next
event (June's were on it in September), so a row is judged by its own day alone, and its
silence is not read as open (:data:`snowlight.predict.labels.SILENT_LISTS`). An answer with
no features, or with "Open" alone, is an empty list. Anything else raises
:class:`~snowlight.sources.stations.model.ShapeError`: an ArcGIS ``error`` object,
a partial page (``exceededTransferLimit``), a feature without a parish code or
name, or a body that is not such an answer.

The list names parish school systems, not schools, so the registry entry is a
district-level source: its ``leaids`` are the 64 parish school systems' NCES
district IDs, and only their schools count as covered. The city systems (Monroe, Bogalusa,
Baker, Zachary, Central) and the charter districts in the same parishes are not on it.
"""

import json
from collections.abc import Mapping
from datetime import UTC, date, datetime, time
from typing import Any, Final
from zoneinfo import ZoneInfo

from snowlight.sources.stations.body import decode
from snowlight.sources.stations.gap_markup import collapse, make_listing, make_row
from snowlight.sources.stations.model import JsonScalar, Listing, ParsedRow, ShapeError
from snowlight.sources.stations.regional import on_day

VARIANT = "gohsep-feature-query"
LOUISIANA = ZoneInfo("America/Chicago")
FIPS_LENGTH = 5
LOUISIANA_FIPS = "22"
OPEN: Final = frozenset({"", "Open"})
"""What a parish shows when nothing was said of it."""
STATUSES: Final[Mapping[str, str]] = {
    "Closed": "Closed",
    "Virtual Classes": "Remote learning",
    "Early Dismissal": "Early dismissal",
    "Delayed Start": "Delayed opening",
}
"""The layer's statuses (its ``STATUS`` domain), in the words the status reader knows."""
PLANNED_STATUS: Final = "Planned Closure"
PLANNED: Final = "Planned, not for weather"
UNKNOWN_STATUS: Final = "Status not known"


def _answer(body: bytes) -> dict[str, Any]:
    try:
        data = json.loads(decode(body))
    except (ValueError, UnicodeDecodeError) as error:
        raise ShapeError(f"not a JSON answer: {error}") from error
    if not isinstance(data, dict):
        raise ShapeError("the answer is not a JSON object")
    if "error" in data:
        raise ShapeError(f"the layer answered an error: {str(data['error'])[:200]}")
    if data.get("exceededTransferLimit"):
        raise ShapeError("the layer answered a partial page (exceededTransferLimit)")
    if not isinstance(data.get("features"), list) or not isinstance(data.get("fields"), list):
        raise ShapeError("the answer has no fields and features: not a feature query")
    names = {field.get("name") for field in data["fields"] if isinstance(field, dict)}
    missing = {"GEOID", "NAME", "STATUS", "CLOSURE_DATE"} - names
    if missing:
        raise ShapeError(f"the layer lacks the fields {sorted(missing)}")
    return data


def _closure_date(value: object) -> date | None:
    """The day of a local midnight; ``None`` for no value, or an instant that is no midnight."""
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int):
        raise ShapeError(f"CLOSURE_DATE is not epoch milliseconds: {value!r}")
    moment = datetime.fromtimestamp(value / 1000, UTC).astimezone(LOUISIANA)
    return moment.date() if moment.time() == time(0) else None


def _words(status: str, day: date | None) -> str:
    if status == PLANNED_STATUS:
        return PLANNED
    if status not in STATUSES:
        return UNKNOWN_STATUS
    return STATUSES[status] if day is None else f"{STATUSES[status]} {on_day(day)}"


def _row(attributes: dict[str, Any]) -> ParsedRow | None:
    """A parish's row, or ``None`` where it is "Open" or has no name."""
    geoid, name = attributes.get("GEOID"), attributes.get("NAME")
    if not (isinstance(geoid, str) and len(geoid) == FIPS_LENGTH and geoid.isdigit()):
        raise ShapeError(f"a feature has no parish code: {attributes!r}"[:300])
    if not geoid.startswith(LOUISIANA_FIPS):
        raise ShapeError(f"a feature's parish code {geoid} is not in Louisiana")
    if not isinstance(name, str):
        raise ShapeError(f"feature {geoid} has no parish name")
    status = attributes.get("STATUS")
    if status is not None and not isinstance(status, str):
        raise ShapeError(f"feature {geoid} has a status that is not text: {status!r}")
    moment = attributes.get("CLOSURE_DATE")
    day = _closure_date(moment)
    shown = collapse(status or "")
    if shown in OPEN or not collapse(name):
        return None
    leaid, called = PARISHES.get(geoid, (None, f"{name} Parish"))
    extra: dict[str, JsonScalar] = {
        "name": name,
        "status": shown,
        "geoid": geoid,
        "objectid": attributes.get("OBJECTID"),
        "date_group": attributes.get("DATE_GROUP"),
        "closure_date_ms": moment,
        "closure_date": None if day is None else day.isoformat(),
        "leaid": leaid,
        "all_schools": True,
    }
    return make_row(called, _words(shown, day), None, extra)


def parse(body: bytes) -> Listing:
    """Read one answer of the parish school closures layer's query endpoint."""
    data = _answer(body)
    rows: list[ParsedRow] = []
    for feature in data["features"]:
        attributes = feature.get("attributes") if isinstance(feature, dict) else None
        if not isinstance(attributes, dict):
            raise ShapeError("a feature has no attributes")
        row = _row(attributes)
        if row is not None:
            rows.append(row)
    return make_listing(VARIANT, rows)


def slice_body(body: bytes) -> bytes:
    """Keep an answer whole (a list file is never cut)."""
    return decode(body)


PARISHES: Final[Mapping[str, tuple[str, str]]] = {
    "22001": ("2200030", "Acadia Parish"),
    "22003": ("2200060", "Allen Parish"),
    "22005": ("2200090", "Ascension Parish"),
    "22007": ("2200120", "Assumption Parish"),
    "22009": ("2200150", "Avoyelles Parish"),
    "22011": ("2200180", "Beauregard Parish"),
    "22013": ("2200210", "Bienville Parish"),
    "22015": ("2200270", "Bossier Parish"),
    "22017": ("2200300", "Caddo Parish"),
    "22019": ("2200330", "Calcasieu Parish"),
    "22021": ("2200360", "Caldwell Parish"),
    "22023": ("2200390", "Cameron Parish"),
    "22025": ("2200420", "Catahoula Parish"),
    "22027": ("2200450", "Claiborne Parish"),
    "22029": ("2200480", "Concordia Parish"),
    "22031": ("2200510", "DeSoto Parish"),
    "22033": ("2200540", "East Baton Rouge Parish"),
    "22035": ("2200570", "East Carroll Parish"),
    "22037": ("2200600", "East Feliciana Parish"),
    "22039": ("2200630", "Evangeline Parish"),
    "22041": ("2200660", "Franklin Parish"),
    "22043": ("2200690", "Grant Parish"),
    "22045": ("2200720", "Iberia Parish"),
    "22047": ("2200750", "Iberville Parish"),
    "22049": ("2200780", "Jackson Parish"),
    "22051": ("2200840", "Jefferson Parish"),
    "22053": ("2200810", "Jefferson Davis Parish"),
    "22055": ("2200870", "Lafayette Parish"),
    "22057": ("2200900", "Lafourche Parish"),
    "22059": ("2200960", "LaSalle Parish"),
    "22061": ("2200990", "Lincoln Parish"),
    "22063": ("2201020", "Livingston Parish"),
    "22065": ("2201050", "Madison Parish"),
    "22067": ("2201110", "Morehouse Parish"),
    "22069": ("2201140", "Natchitoches Parish"),
    "22071": ("2201170", "Orleans Parish"),
    "22073": ("2201200", "Ouachita Parish"),
    "22075": ("2201230", "Plaquemines Parish"),
    "22077": ("2201260", "Pointe Coupee Parish"),
    "22079": ("2201290", "Rapides Parish"),
    "22081": ("2201320", "Red River Parish"),
    "22083": ("2201350", "Richland Parish"),
    "22085": ("2201380", "Sabine Parish"),
    "22087": ("2201410", "St. Bernard Parish"),
    "22089": ("2201440", "St. Charles Parish"),
    "22091": ("2201470", "St. Helena Parish"),
    "22093": ("2201500", "St. James Parish"),
    "22095": ("2201530", "St. John the Baptist Parish"),
    "22097": ("2201560", "St. Landry Parish"),
    "22099": ("2201590", "St. Martin Parish"),
    "22101": ("2201620", "St. Mary Parish"),
    "22103": ("2201650", "St. Tammany Parish"),
    "22105": ("2201680", "Tangipahoa Parish"),
    "22107": ("2201710", "Tensas Parish"),
    "22109": ("2201740", "Terrebonne Parish"),
    "22111": ("2201770", "Union Parish"),
    "22113": ("2201800", "Vermilion Parish"),
    "22115": ("2201830", "Vernon Parish"),
    "22117": ("2201860", "Washington Parish"),
    "22119": ("2201890", "Webster Parish"),
    "22121": ("2201920", "West Baton Rouge Parish"),
    "22123": ("2201950", "West Carroll Parish"),
    "22125": ("2201980", "West Feliciana Parish"),
    "22127": ("2202010", "Winn Parish"),
}
"""The NCES id and name of each parish's own school system, by the parish's county FIPS code: the
one district of the parish that the CCD of 2024-25 names for it."""
