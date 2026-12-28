"""Iowa: road crews' reports, from Iowa State University's weather archive (the Mesonet)."""

from __future__ import annotations

from road_reports import scale
from road_reports.net import ChangedError, DownError, Web
from road_reports.shapes import tidy
from road_reports.sources.base import HOUR, MINUTE, Piece, Reading, Report, Source, iso, need

# The archive's own code list (its program is open): code, words, our value.
CODES = {
    0: ("seasonal", scale.CLEAR),
    1: ("wet", scale.CLEAR),
    27: ("partly covered with ice", scale.PARTLY),
    39: ("partly covered with snow", scale.PARTLY),
    3: ("partly covered with frost", scale.PARTLY),
    56: ("partly covered with slush", scale.PARTLY),
    15: ("partly covered, mixed", scale.PARTLY),
    35: ("completely covered with ice", scale.COVERED),
    47: ("completely covered with snow", scale.COVERED),
    11: ("completely covered with frost", scale.COVERED),
    64: ("completely covered with slush", scale.COVERED),
    23: ("completely covered, mixed", scale.COVERED),
    51: ("travel not advised", scale.NOT_ADVISED),
    86: ("impassable", scale.CLOSED),
}


class Iowa(Source):
    name = "iowa"
    title = "Iowa's winter road reports, from the Iowa Environmental Mesonet"
    states = ("IA",)
    why = "The file gives no time per report. A road stays as it was last said to be, for days."
    every = 60 * MINUTE  # 3 MB each time, so not more often than the test needs
    storm_every = 30 * MINUTE
    credit = "Iowa road conditions: Iowa DOT, by way of the Iowa Environmental Mesonet"
    licence = "public domain"
    terms = "https://mesonet.agron.iastate.edu/disclaimer.php"
    hosts = ("mesonet.agron.iastate.edu",)
    address = "https://mesonet.agron.iastate.edu/geojson/winter_roads.geojson"

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        data = web.json(self.address)
        rows = data.get("features") if isinstance(data, dict) else None
        if not isinstance(rows, list):
            raise ChangedError("no list of roads in the file")
        written = iso(data.get("generated_at"))
        if written is not None and now - written > 3 * HOUR:
            raise DownError(f"the file is {(now - written) // HOUR} hours old")
        reading = Reading([])
        for row in rows:
            need(row, "id", "properties", "geometry")
            need(row["properties"], "code")
            key, code = str(row["id"]), row["properties"]["code"]
            if code is None:
                reading.reports.append(Report(key, scale.NONE, scale.NO_REPORT))
            elif code in CODES:
                said, value = CODES[code]
                reading.reports.append(Report(key, scale.REPORT, value, str(code), said))
            else:
                reading.reports.append(Report(key, scale.UNKNOWN, None, str(code), f"code {code}"))
            if shapes or key not in known:
                geometry = row["geometry"] or {}
                lines = geometry.get("coordinates") or []
                if geometry.get("type") == "LineString":
                    lines = [lines]
                reading.pieces.append(Piece(key, "IA", f"road piece {key}", "", "", tidy(lines)))
        return reading
