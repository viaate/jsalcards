"""New Mexico, Oregon and (switched off) Oklahoma."""

from __future__ import annotations

import datetime as dt
import html
import re
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from road_reports import scale
from road_reports.net import ChangedError, DownError, Web
from road_reports.shapes import tidy
from road_reports.sources import arcgis
from road_reports.sources.base import (
    HOUR,
    MINUTE,
    Piece,
    Reading,
    Report,
    Source,
    iso,
    need,
    words,
)


def local_time(text: str, form: str, zone: str) -> int | None:
    """A clock time printed on a page, in seconds. None when it can't be read for certain."""
    try:
        clock = dt.datetime.strptime(text, form)
        return int(clock.replace(tzinfo=ZoneInfo(zone)).timestamp())
    except (ValueError, ZoneInfoNotFoundError):
        return None


class NewMexico(Source):
    """It lists trouble only. A road that is not in it has no report: it is not "clear"."""

    name = "new-mexico"
    title = "New Mexico's road events (winter driving conditions and closures only)"
    states = ("NM",)
    why = "Roads with trouble only. A road that is not listed has no report."
    every = 30 * MINUTE
    credit = "New Mexico road conditions: NMDOT"
    licence = "CC0 1.0 (public domain), named in the file itself"
    terms = "https://nmroads.com/nmroads.json"
    hosts = ("nmroads.com",)
    may_be_empty = True
    lists_all = False
    dated = True
    address = "https://nmroads.com/nmroads.json"
    values: dict[str, int] = {  # noqa: RUF012 - never changed
        "Fair Driving Conditions": scale.PARTLY,
        "Difficult Driving Conditions": scale.COVERED,
        "Severe Driving Conditions": scale.NOT_ADVISED,
        "Closure": scale.CLOSED,
        "Seasonal Closure": scale.CLOSED,
    }
    not_ours = frozenset({"work-zone", "Alert", "Special Event"})

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del now
        data = web.json(self.address)
        rows = data.get("features") if isinstance(data, dict) else None
        if not isinstance(rows, list):
            raise ChangedError("no list of events in the file")
        if not rows:
            raise ChangedError("not one event in the file, not even road work")
        reading = Reading([])
        others: set[str] = set()
        for row in rows:
            need(row, "id", "properties", "geometry")
            need(row["properties"], "core_details")
            core = row["properties"]["core_details"]
            need(core, "event_type", "description")
            kind = str(core["event_type"])
            if kind in self.not_ours:
                continue
            key, value = str(row["id"]), self.values.get(kind)
            time = iso(core.get("update_date"))
            if value is None:
                others.add(kind)
                if "driving" not in kind.lower() and "clos" not in kind.lower():
                    continue
                reading.reports.append(Report(key, scale.UNKNOWN, None, "", kind, time))
            else:
                reading.reports.append(Report(key, scale.REPORT, value, "", kind, time))
            if shapes or key not in known:
                road = words(*(core.get("road_names") or []))
                where = words(core["description"])
                shape = self._shape(row["geometry"])
                reading.pieces.append(Piece(key, "NM", road, where, "", shape))
        if others:
            reading.notes.append("kinds of event not known: " + ", ".join(sorted(others)))
        return reading

    @staticmethod
    def _shape(geometry: dict[str, object] | None) -> list[list[tuple[float, float]]]:
        kind = (geometry or {}).get("type")
        points: object = (geometry or {}).get("coordinates")
        if not isinstance(points, list):
            return []
        if kind == "MultiLineString":
            return tidy(points)
        if kind in ("LineString", "MultiPoint"):
            return tidy([points])
        return tidy([[points]]) if kind == "Point" else []


class Oregon(Source):
    name = "oregon"
    title = "Oregon's road reporting stations, from TripCheck's report page"
    states = ("OR",)
    why = "Short stretches by mile marker, without coordinates, so they are not on a map yet."
    every = HOUR  # crews report about five times a day
    credit = "Oregon road conditions: courtesy of ODOT (TripCheck)"
    licence = "use allowed, with credit"
    terms = "https://www.tripcheck.com/Pages/Frequently-Asked-Questions"
    hosts = ("www.tripcheck.com",)
    address = "https://www.tripcheck.com/DynamicReports/Report/RoadConditions"
    dated = True
    values = (  # the first that fits, so the words of a clear road come last
        ("breaking up", scale.PARTLY),
        ("packed snow", scale.COVERED),
        ("snow pack", scale.COVERED),
        ("ice", scale.PARTLY),
        ("slush", scale.PARTLY),
        ("snow", scale.PARTLY),
        ("frost", scale.PARTLY),
        ("bare", scale.CLEAR),
        ("wet", scale.CLEAR),
    )

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del shapes, now
        page = web.text(self.address)
        if "</html>" not in page:
            raise DownError("the page was cut off")
        blocks = page.split('<div class="result-detail">')[1:]
        if not blocks:
            raise ChangedError("the page has no reports in the form we know")
        reading = Reading([])
        seen: set[str] = set()
        for block in blocks:
            said = self._field(block, "pavementCondition")
            if said is None:
                continue  # road work, a crash, a chain rule: not a road condition
            place = re.search(
                r'class="roadCondition-location">\s*(.*?)<br\s*/?>\s*<span>(.*?)</span>',
                block,
                re.S,
            )
            if not place:
                raise ChangedError("a report without its place")
            marks, station = (words(html.unescape(part)) for part in place.groups())
            key = f"{marks} {station}".strip()
            if key in seen:
                continue
            seen.add(key)
            stamp = re.search(
                r'timeStamp">\s*Last Updated</dt>\s*<dd>\s*(.*?)\s*</dd>', block, re.S
            )
            time = (
                local_time(stamp.group(1), "%m/%d/%Y %I:%M %p", "America/Los_Angeles")
                if stamp
                else None
            )
            reading.reports.append(self._report(key, said, time))
            if key not in known:
                road, _, miles = marks.partition(":")
                reading.pieces.append(Piece(key, "OR", road, words(miles, station), "station"))
        if not seen:
            raise ChangedError("the page has reports, but none on the pavement")
        return reading

    @staticmethod
    def _field(block: str, name: str) -> str | None:
        found = re.search(rf"<dt class='{name}'>[^<]*</dt>\s*<dd>(.*?)</dd>", block, re.S)
        return words(html.unescape(found.group(1))) if found else None

    def _report(self, key: str, said: str, time: int | None) -> Report:
        if not said or said.lower() in ("unknown", "no report", "not available"):
            return Report(key, scale.NONE, scale.NO_REPORT)
        for word, value in self.values:
            if word in said.lower():
                return Report(key, scale.REPORT, value, "", said, time)
        return Report(key, scale.UNKNOWN, None, "", said, time)


class Oklahoma(Source):
    name = "oklahoma"
    title = "Oklahoma's highways (1,205 pieces) and its 77 counties' local roads"
    states = ("OK",)
    on = False
    why = "Open to all, but no terms were found, and the host answers 403 for robots.txt."
    every = 15 * MINUTE
    credit = "Oklahoma road conditions: ODOT and Oklahoma Highway Patrol"
    licence = "none found"
    terms = "https://oklahoma.gov/about/policy-disclaimers.html (says nothing on reuse)"
    hosts = ("services.arcgis.com",)
    base = "https://services.arcgis.com/268FQVIBhnf3Eunr/arcgis/rest/services/"
    # Both layers have an edit time. It moves for all rows at once, so it is the minute of a
    # program and not of a look at the road. It is left out.
    layers = (
        ("road", "Prod_OKRoadsRoadways_2024_ViewLayer/FeatureServer/0", "ROUTE"),
        ("county", "Prod_WeatherCounty_ViewLayer/FeatureServer/0", "CO_NAME"),
    )
    # MODERATE and SEVERE were never seen in a storm. Look again when they appear.
    values: dict[str, int] = {  # noqa: RUF012 - never changed
        "CLEAR": scale.CLEAR,
        "FOG": scale.CLEAR,
        "MODERATE": scale.PARTLY,
        "SEVERE": scale.COVERED,
        "CLOSED": scale.CLOSED,
    }

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del now
        reading = Reading([])
        for kind, layer, road in self.layers:
            fields = list(dict.fromkeys(["FID", road, "CO_NAME", "STATUS"]))
            wanted = shapes or not known
            for row in arcgis.rows(web, self.base + layer, fields, order="FID", geometry=wanted):
                facts = row["attributes"]
                need(facts, *fields)
                key = f"{kind}:{facts['FID']}"
                said = str(facts["STATUS"] or "").strip().upper()
                value = self.values.get(said)
                if not said:
                    reading.reports.append(Report(key, scale.NONE, scale.NO_REPORT))
                elif value is None:
                    reading.reports.append(Report(key, scale.UNKNOWN, None, "", said))
                else:
                    reading.reports.append(Report(key, scale.REPORT, value, "", said))
                if wanted:
                    shape = arcgis.shape_of(row.get("geometry"))
                    rank = "area" if kind == "county" else ""
                    name = words(facts[road])
                    county = words(facts["CO_NAME"]) + " county"
                    reading.pieces.append(Piece(key, "OK", name, county, rank, shape))
        return reading
