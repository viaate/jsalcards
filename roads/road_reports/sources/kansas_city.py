"""City streets around Kansas City: plow reports, and calls about snow. None is a road condition.

A plow that passed says nothing about how the street is now, so these reports have no value on the
scale. They are kept as what they are.
"""

from __future__ import annotations

import hashlib
from typing import Any

from road_reports import scale
from road_reports.net import ChangedError, Web
from road_reports.shapes import encode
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


class LeesSummit(Source):
    """Both layers are empty until it snows. The layers also hold truck numbers and the names of
    the plows; they are not asked for."""

    name = "lees-summit"
    title = "Lee's Summit, Missouri: streets as they get plowed or treated"
    states = ("MO",)
    why = "Plow reports, written down by the drivers. Empty until a storm."
    every = HOUR
    credit = "Plow reports: City of Lee's Summit, Missouri"
    licence = "public record, open for copying (section 610.011, RSMo); nothing on passing it on"
    own_use = True  # until the city says that others may have it from us
    terms = "https://cityofls.net/city-of-lees-summit/privacy-policy"
    hosts = ("maps.cityofls.net",)
    may_be_empty = True
    lists_all = False
    counts_time = True
    base = "https://maps.cityofls.net/arcgis/rest/services/Snow/MapServer/"
    long = "BASEMAP.sde.SNOW_CURRENTEVENTACTIVITY."

    def pace(self, values: Any) -> int:
        return 15 * MINUTE if values else self.every

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del known, shapes, now
        reading = Reading([])
        newest: dict[str, tuple[int, Report, Piece]] = {}
        for layer, kind, before in ((1, "done", ""), (2, "under way", self.long)):
            fields = [before + name for name in ("ROUTE", "TREATMENT", "TIME", "LEVEL")]
            rows = arcgis.rows(
                web,
                f"{self.base}{layer}",
                fields,
                order=before + "OBJECTID",
                geometry=True,
                paged=layer == 1,
            )
            for row in rows:
                facts = row["attributes"]
                need(facts, *fields)
                route, treatment, time, level = (facts[name] for name in fields)
                shape = arcgis.shape_of(row.get("geometry"))
                # Row numbers start anew with each storm, so the street's own line is its name.
                key = f"{kind}:{hashlib.sha256(encode(shape).encode()).hexdigest()[:16]}"
                stamp = epoch(time) or 0
                if key in newest and newest[key][0] >= stamp:
                    continue
                report = Report(key, scale.PLOW, None, kind, words(treatment), stamp or None)
                place = words(f"route {route}" if route else "", level)
                newest[key] = (stamp, report, Piece(key, "MO", place, "", "street", shape))
        for _, report, piece in newest.values():
            reading.reports.append(report)
            reading.pieces.append(piece)
        return reading


class Olathe(Source):
    name = "olathe"
    title = "Olathe, Kansas: 124 residential snow zones"
    states = ("KS",)
    on = False
    why = (
        "The host answers 403 for robots.txt, which our own rule reads as a no. The city's terms "
        "allow our own use but no handing on for profit."
    )
    every = HOUR
    credit = "Snow zones: City of Olathe, Kansas"
    licence = "own use; not to be handed on for profit"
    terms = "https://www.arcgis.com/home/item.html?id=7d34a2e1cb314630a88318abb7649f08"
    hosts = ("services6.arcgis.com",)
    own_use = True
    layer = (
        "https://services6.arcgis.com/V5kJ9QPOiI1K62Ac/arcgis/rest/services/"
        "Sub_Zones_VW/FeatureServer/14"
    )

    def pace(self, values: Any) -> int:
        del values
        return self.every

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        # The layer also names the people who edited it. Those fields are never asked for.
        del now
        fields = ["OBJECTID", "SubZoneID", "Status", "last_edited_date"]
        wanted = shapes or not known
        reading = Reading([])
        for row in arcgis.rows(web, self.layer, fields, geometry=wanted):
            facts = row["attributes"]
            need(facts, *fields)
            key, said = str(facts["OBJECTID"]), words(facts["Status"])
            if said:
                time = epoch(facts["last_edited_date"])
                reading.reports.append(Report(key, scale.PLOW, None, "", said, time))
            else:
                reading.reports.append(Report(key, scale.NONE, scale.NO_REPORT))
            if wanted:
                shape = arcgis.shape_of(row.get("geometry"))
                name = f"snow zone {facts['SubZoneID']}"
                reading.pieces.append(Piece(key, "KS", name, "", "area", shape))
        return reading


class SnowCalls(Source):
    """Calls to the city about snow or ice on a street. Only how many, per day and council
    district: the city's file also holds addresses, and they are never asked for.

    People call after the snow, and the file is updated once a week. So this is for looking back
    and must never be used as if it had been known the evening before."""

    name = "kcmo-snow-calls"
    title = "Kansas City, Missouri: calls about snow and ice on streets, since March 2021"
    states = ("MO",)
    why = "For looking back only: the city's file is a week behind."
    every = 7 * DAY
    credit = "Calls about snow on streets: City of Kansas City, Missouri, open data"
    licence = "public domain"
    terms = "https://data.kcmo.org/d/d4px-6rwg"
    hosts = ("data.kcmo.org",)
    may_be_empty = True
    address = "https://data.kcmo.org/resource/d4px-6rwg.json"
    day = "open_date_time"
    chosen = "issue_type='Snow'"

    def pace(self, values: Any) -> int:
        del values
        return self.every

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del known, shapes, now
        rows = web.json(
            self.address,
            {
                "$select": f"date_trunc_ymd({self.day}) as day,"
                "council_district as area,count(*) as n",
                "$where": self.chosen,
                "$group": "day,area",
                "$order": "day,area",
                "$limit": 50000,
            },
        )
        if not isinstance(rows, list) or not rows:
            raise ChangedError("no counts in the answer")
        reading = Reading([])
        for row in rows:
            need(row, "day", "n")
            area = str(row.get("area") or "unknown").strip()
            reading.counts.append((str(row["day"])[:10], area, int(row["n"])))
        return reading


class OldSnowCalls(SnowCalls):
    name = "kcmo-snow-calls-2007"
    title = "The same from January 2007 to February 2021"
    why = "A closed file, so it is read once."
    every = 400 * DAY
    terms = "https://data.kcmo.org/d/7at3-sxhp"
    address = "https://data.kcmo.org/resource/7at3-sxhp.json"
    day = "creation_date"
    chosen = (
        "(category='Snow & Ice' AND type='Street') OR "
        "(category='Streets / Roadways / Alleys' AND type='Snow / Ice')"
    )
