"""The joined winter road feed made by Iowa's road department. It holds no Iowa.

What its marks mean was worked out on Dec 28, 2026 by comparing it with the states' own data:

- Value 0 is never "clear". In Kansas it is "no report", and three pieces said "Road Closed" with
  the value 0. So the words are read too.
- Missouri, ACTIVE-STALE with "Clear": Missouri has nothing but clear on file for the piece.
- The report time is a real one for Nebraska, Kansas and Minnesota only. Missouri, South Dakota,
  Illinois (and North Dakota and Wisconsin) carry the minute the feed was made, so it is dropped.
  Minnesota writes the day in REPORT_UPDATED and the time in REPORT_CREATED. A program there
  renews the time of most roads every ten minutes, so it only helps to throw out what nobody
  renews. It does not say when somebody looked.
- FMEDATA_READ is the minute Iowa's program fetched the row from the state, about every ten
  minutes. When it stops, the feed goes on saying "clear" for ever. In Kansas it moves only while
  there are reports, so it says nothing there.
"""

from __future__ import annotations

from typing import Any, ClassVar

from road_reports import scale
from road_reports.net import Web
from road_reports.sources import arcgis
from road_reports.sources.base import (
    DAY,
    HOUR,
    MINUTE,
    Piece,
    Reading,
    Report,
    Source,
    epoch,
    need,
    words,
)

LAYER = (
    "https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/"
    "Midwest_Winter_Road_Conditions_View/FeatureServer/0"
)
FIELDS = [
    "OBJECTID",
    "SOURCE",
    "SEGMENT_ID",
    "SEGMENT_NAME",
    "ROAD_CONDITION",
    "STATUS",
    "HEADLINE",
    "DESCRIPTION",
    "REPORT_UPDATED",
    "REPORT_CREATED",
    "FMEDATA_READ",
]
STATES = {
    "Illinois DOT": "IL",
    "Kansas DOT": "KS",
    "Minnesota DOT": "MN",
    "Missouri DOT": "MO",
    "Nebraska DOT": "NE",
    "North Dakota DOT": "ND",
    "South Dakota DOT": "SD",
    "Wisconsin DOT": "WI",
}
HAS_TIME = {"KS", "MN", "NE"}
STOPPED = 3 * HOUR  # a row nobody has fetched for this long is not believed
RANKS = {1: "interstate", 2: "us", 3: "state"}

# Missouri pieces the feed still lists as clear though Missouri's own map no longer has them. They
# would say "clear" for ever. Compared piece by piece on Dec 28, 2026.
# fmt: off
MISSOURI_DEAD = frozenset(
    str(number) for number in (
        57, 59, 181, 224, 227, 229, 230, 231, 282, 285, 314, 315, 564, 625, 632, 634, 637, 638, 643,
        659, 680, 681, 683, 753, 754, 776, 777, 786, 997, 1013, 1136, 1144, 1148, 1161, 1264, 1286,
        1287, 1409, 1423,
    )
)
# fmt: on


def key_of(row: dict[str, Any]) -> tuple[str, str]:
    """The state and the piece's name; no state for a piece we leave out."""
    state = STATES.get(row["SOURCE"], "")
    number = str(row["SEGMENT_ID"] or "").replace("Segment Name: ", "").strip()
    if state == "MO" and number in MISSOURI_DEAD:
        state = ""
    if state == "MN":  # it uses one number for two pieces now and then
        number += "|" + " ".join(str(row["SEGMENT_NAME"] or "").split())
    return state, f"{state}:{number}"


def closes(said: str) -> bool:
    """A lane, a ramp or a shoulder that is closed does not close the road."""
    low = said.lower()
    part = ("lane", "ramp", "shoulder", "exit", "rest area", "reopen")
    return "closed" in low and not any(word in low for word in part)


def report_of(row: dict[str, Any], state: str, key: str, now: int) -> Report:
    said = words(row["HEADLINE"], row["DESCRIPTION"])
    status = row["STATUS"] or ""
    time: int | None = None
    if state in HAS_TIME:
        time = epoch(row["REPORT_CREATED"]) if state == "MN" else epoch(row["REPORT_UPDATED"])
    value = row["ROAD_CONDITION"]
    fetched = epoch(row["FMEDATA_READ"])
    if value and state != "KS" and (fetched is None or now - fetched > STOPPED):
        return Report(key, scale.STILL, None, status, said, time)
    if value in (0, None):
        if closes(said):
            return Report(key, scale.REPORT, scale.CLOSED, status, said, time)
        if said:
            return Report(key, scale.UNKNOWN, None, status, said, time)
        return Report(key, scale.NONE, scale.NO_REPORT, status)
    if isinstance(value, int) and scale.CLEAR <= value <= scale.CLOSED:
        return Report(key, scale.REPORT, value, status, said, time)
    return Report(key, scale.UNKNOWN, None, status, words(value, said), time)


class Midwest(Source):
    name = "midwest"
    title = "Winter road reports of six states, joined by Iowa's road department"
    states: ClassVar[tuple[str, ...]] = ("MO", "KS", "NE", "IL", "MN", "SD")
    every = 10 * MINUTE
    credit = (
        "Winter road conditions: Iowa DOT and the road departments of MO, KS, NE, IL, MN, SD, "
        "CC BY 4.0, put on our own scale"
    )
    licence = "CC BY 4.0"
    terms = "https://www.arcgis.com/home/item.html?id=c8475c490fd24aee8bdbbe5b2c0392c4"
    hosts = ("services.arcgis.com",)
    names: tuple[str, ...] = (
        "Missouri DOT",
        "Kansas DOT",
        "Nebraska DOT",
        "Illinois DOT",
        "Minnesota DOT",
        "South Dakota DOT",
    )

    def age_limit(self, state: str) -> int:
        # Kansas can get stuck: "Road Closed" from Dec 23 still stood there on Dec 28.
        return DAY if state == "KS" else self.max_age

    def is_dated(self, state: str) -> bool:
        return state in HAS_TIME

    def tells_age(self, state: str) -> bool:
        return state in HAS_TIME and state != "MN"

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        chosen = "SOURCE IN ({})".format(",".join(f"'{name}'" for name in self.names))
        found = arcgis.rows(web, LAYER, FIELDS, where=chosen)
        reports: dict[str, Report] = {}
        twice = 0
        fresh = shapes
        for row in found:
            attributes = row["attributes"]
            need(attributes, *FIELDS)
            state, key = key_of(attributes)
            if not state:
                continue
            report = report_of(attributes, state, key, now)
            if key in reports:
                twice += 1
                if (report.value or 0) <= (reports[key].value or 0):
                    continue
            reports[key] = report
            fresh = fresh or key not in known
        reading = Reading(list(reports.values()))
        still = sorted({key[:2] for key, one in reports.items() if one.kind == scale.STILL})
        if still:
            reading.notes.append("the feed stands still for " + ", ".join(still))
        if twice:
            reading.notes.append(f"{twice} pieces came twice; the worse report was kept")
        if fresh and reports:
            reading.pieces = self._pieces(web, chosen)
        return reading

    def _pieces(self, web: Web, chosen: str) -> list[Piece]:
        fields = ["OBJECTID", "SOURCE", "SEGMENT_ID", "SEGMENT_NAME", "ROUTE_NAME", "ROUTE_RANK"]
        pieces: dict[str, Piece] = {}
        for row in arcgis.rows(web, LAYER, fields, where=chosen, geometry=True):
            attributes = row["attributes"]
            need(attributes, *fields)
            state, key = key_of(attributes)
            if state:
                # Illinois reports by area (a county or a crew's district), not by road.
                rank = "area" if state == "IL" else RANKS.get(attributes["ROUTE_RANK"], "other")
                pieces[key] = Piece(
                    key,
                    state,
                    words(attributes["ROUTE_NAME"]),
                    words(attributes["SEGMENT_NAME"]),
                    rank,
                    arcgis.shape_of(row.get("geometry")),
                )
        return list(pieces.values())


class MidwestHeld(Midwest):
    name = "midwest-nd-wi"
    title = "The same feed, North Dakota and Wisconsin"
    states = ("ND", "WI")
    on = False
    why = "Both states ask for a written yes before anybody else uses or shows their reports."
    credit = "Winter road conditions: Iowa DOT and the road departments of ND and WI"
    names = ("North Dakota DOT", "Wisconsin DOT")
