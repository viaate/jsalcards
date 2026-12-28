"""Maryland and Pennsylvania. Switched off: open and answering, but no written terms were found."""

from __future__ import annotations

from road_reports import scale
from road_reports.net import ChangedError, Web
from road_reports.sources import arcgis
from road_reports.sources.base import MINUTE, Piece, Reading, Report, Source, epoch, need, words


class Maryland(Source):
    """Each maintenance shop says how its interstates, main roads and small roads are. Only shops
    that reported lately are listed."""

    name = "maryland"
    title = "Maryland's maintenance shops: interstates, main roads and small roads apart"
    states = ("MD",)
    on = False
    why = "Openly offered, but no sentence says what others may do with it."
    every = 15 * MINUTE
    credit = "Maryland road conditions: MDOT SHA (CHART)"
    licence = "none found"
    terms = "https://chart.maryland.gov/DataFeeds/GetDataFeeds"
    hosts = ("chartexp1.sha.maryland.gov",)
    may_be_empty = True
    lists_all = False
    dated = True
    address = "https://chartexp1.sha.maryland.gov/CHARTExportClientService/getIPSMapDataJSON.do"
    values: dict[str, int] = {  # noqa: RUF012 - never changed
        "dry": scale.CLEAR,
        "wet": scale.CLEAR,
        "isolated coverage": scale.PARTLY,
        "overall coverage": scale.COVERED,
        "restricted lanes": scale.NOT_ADVISED,
        "closed": scale.CLOSED,
    }

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del now
        data = web.json(self.address)
        rows = data.get("data") if isinstance(data, dict) else None
        if not isinstance(rows, list):
            raise ChangedError("no list of shops in the file")
        reading = Reading([])
        for row in rows:
            need(row, "id", "name", "county", "lat", "lon", "lastUpdate")
            time = epoch(row["lastUpdate"])
            for sort in ("interstate", "primary", "secondary"):
                need(row, sort)
                key = f"{row['id']}:{sort}"
                said = words((row[sort] or {}).get("description"))
                value = self.values.get(said.lower())
                if not said:
                    reading.reports.append(Report(key, scale.NONE, scale.NO_REPORT))
                elif value is None:
                    reading.reports.append(Report(key, scale.UNKNOWN, None, "", said, time))
                else:
                    reading.reports.append(Report(key, scale.REPORT, value, "", said, time))
                if shapes or key not in known:
                    where = f"{row['name']} shop, {row['county']} county"
                    place = [[(float(row["lon"]), float(row["lat"]))]]
                    reading.pieces.append(Piece(key, "MD", f"{sort} roads", where, "area", place))
        return reading


class Pennsylvania(Source):
    """Roads with trouble only, and no time at all: a service that stopped would not be noticed."""

    name = "pennsylvania"
    title = "Pennsylvania's winter conditions of interstates and US routes (trouble only)"
    states = ("PA",)
    on = False
    why = "Made for screens in welcome centers; no terms found. The full feed needs a free form."
    every = 15 * MINUTE
    credit = "Pennsylvania road conditions: PennDOT"
    licence = "none found"
    terms = (
        "https://gis.penndot.pa.gov/gis/rest/services/winterconditions/winterconditions/MapServer"
    )
    hosts = ("gis.penndot.pa.gov",)
    may_be_empty = True
    lists_all = False
    values: dict[int, tuple[int, str]] = {  # noqa: RUF012 - never changed
        1: (scale.CLEAR, "clear"),
        2: (scale.PARTLY, "wet with freezing conditions"),
        3: (scale.COVERED, "snow or slush covered"),
        4: (scale.COVERED, "snow packed"),
        5: (scale.COVERED, "icy"),
        6: (scale.CLOSED, "impassable"),
    }

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del known, shapes, now
        fields = ["ROAD_SECTION_ID", "COUNTY_NAME", "ST_RT_NO", "DOMINANT_CONDITIONID"]
        worst: dict[str, tuple[Report, Piece]] = {}
        for layer in range(5):
            for row in arcgis.rows(web, f"{self.terms}/{layer}", fields, geometry=True):
                facts = row["attributes"]
                need(facts, *fields)
                key = str(facts["ROAD_SECTION_ID"])
                number = facts["DOMINANT_CONDITIONID"]
                if number in self.values:
                    value, said = self.values[number]
                    report = Report(key, scale.REPORT, value, str(number), said)
                else:
                    said = f"condition {number}"
                    report = Report(key, scale.UNKNOWN, None, str(number), said)
                road = f"route {str(facts['ST_RT_NO']).lstrip('0')}"
                shape = arcgis.shape_of(row.get("geometry"))
                piece = Piece(key, "PA", road, words(facts["COUNTY_NAME"]), "", shape)
                if key not in worst or (report.value or 0) > (worst[key][0].value or 0):
                    worst[key] = (report, piece)
        found = list(worst.values())
        return Reading([report for report, _ in found], [piece for _, piece in found])
