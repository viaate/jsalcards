"""Road weather stations: a sensor in the pavement, or a camera that looks at one spot of it."""

from __future__ import annotations

import datetime as dt
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from typing import Any

from road_reports import scale
from road_reports.net import ChangedError, Web
from road_reports.sources.base import (
    DAY,
    HOUR,
    MINUTE,
    Piece,
    Reading,
    Report,
    Source,
    need,
    words,
)

SILENT = 3 * HOUR  # a station that said nothing for this long has no report

BARE = {
    "dry",
    "wet",
    "damp",
    "moist",
    "trace moisture",
    "dew",
    "absorption",
    "chemically wet",
    "wet and chemically treated",
}
WHITE = ("snow", "ice", "slush", "frost")


def spot(said: str) -> int | None:
    """A surface word on the scale. One spot can't say how much of the road is covered, so snow or
    ice there is "partly covered" and never more. None for a word not known yet."""
    low = said.lower().strip()
    if low in BARE:
        return scale.CLEAR
    if any(word in low for word in WHITE):
        return scale.PARTLY
    return None


def report_of(key: str, surface: list[str], status: str, extra: str, time: int | None) -> Report:
    """The worst of a station's sensors."""
    said = [s for s in surface if s.strip() and s.lower() not in ("unknown", "no report", "error")]
    if not said:
        return Report(key, scale.NONE, scale.NO_REPORT, status)
    values = [value for value in map(spot, said) if value is not None]
    if not values:
        return Report(key, scale.UNKNOWN, None, status, words(*said, extra), time)
    return Report(key, scale.REPORT, max(values), status, words(*said, extra), time)


def _tree(text: str) -> ET.Element:
    if "<!DOCTYPE" in text or "<!ENTITY" in text:
        raise ChangedError("the XML answer defines things of its own")
    try:
        return ET.fromstring(text)  # noqa: S314 - no document type, so nothing to expand
    except ET.ParseError as error:
        raise ChangedError(f"not XML: {error}") from None


class NewEngland(Source):
    """Three traps, all seen on Dec 28, 2026. The clock is UTC although it is labeled -05:00, and
    the label is right again when that makes the newest station fit the present. Most stations in
    Maine are offline. Grip 0 means no reading, not ice."""

    name = "new-england"
    title = "Road weather stations of Maine, New Hampshire and Vermont"
    states = ("ME", "NH", "VT")
    why = "Points, not roads: one spot per station."
    every = 20 * MINUTE
    credit = "Station data provided by Tri-State (the road departments of ME, NH and VT)"
    licence = "free to use, reproduce and redistribute, with credit"
    terms = "https://nec-por.ne-compass.com/DeveloperPortal/Home/Terms"
    hosts = ("nec-por.ne-compass.com",)
    counts_time = False
    address = "https://nec-por.ne-compass.com/NEC.XmlDataPortal/api/c2c"
    networks = (("Maine", "ME"), ("NewHampshire", "NH"), ("Vermont", "VT"))

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        reading = Reading([])
        for network, state in self.networks:
            text = web.text(self.address, {"networks": network, "dataTypes": "essData"})
            stations = list(self._stations(_tree(text)))
            if not stations:
                reading.notes.append(f"{network}: no stations in the answer")
            shift = self._shift([station["timestamp"] for station in stations], now)
            for station in stations:
                key = f"{state}:{station['id']}"
                time = self._time(station["timestamp"], shift)
                online = "offline" not in station["status"].lower()
                if not online or time is None or now - time > SILENT:
                    status = "silent" if online else "offline"
                    reading.reports.append(Report(key, scale.NONE, scale.NO_REPORT, status))
                else:
                    surface = [station["roadSurfaceCond"]]
                    grip = self._grip(station["surfaceFriction"])
                    reading.reports.append(report_of(key, surface, "", grip, time))
                if shapes or key not in known:
                    reading.pieces.append(self._piece(key, state, station))
        return reading

    @staticmethod
    def _stations(tree: ET.Element) -> Iterator[dict[str, str]]:
        names = ("name", "lat", "lon", "status", "roadSurfaceCond", "surfaceFriction", "timestamp")
        for node in tree.iter():
            if node.tag.rpartition("}")[2] != "ess":
                continue
            found = dict.fromkeys(names, "")
            found["id"] = node.get("id") or ""
            found["roadway"] = ""
            for part in node.iter():
                tag = part.tag.rpartition("}")[2]
                if tag in found and tag != "id" and part.text and not found[tag]:
                    found[tag] = part.text.strip()
            if not found["id"] or not found["lat"]:
                raise ChangedError("a station without its number or place")
            yield found

    @staticmethod
    def _time(text: str, shift: int) -> int | None:
        try:
            clock = dt.datetime.fromisoformat(text[:19]).replace(tzinfo=dt.timezone.utc)
        except ValueError:
            return None
        return int(clock.timestamp()) + shift

    def _shift(self, stamps: list[str], now: int) -> int:
        """0 when the clock is UTC; the label's own offset when that fits the present."""
        newest = max(stamps, key=lambda stamp: stamp[:19], default="")
        try:
            offset = dt.datetime.fromisoformat(newest).utcoffset() or dt.timedelta()
        except ValueError:
            return 0
        labeled = -int(offset.total_seconds())
        read = self._time(newest, labeled)
        return labeled if read is not None and -10 * MINUTE < now - read < HOUR else 0

    @staticmethod
    def _grip(text: str) -> str:
        try:
            grip = float(text)
        except ValueError:
            return ""
        if grip <= 0:
            return ""
        return "grip good" if grip >= 0.6 else "grip fair" if grip >= 0.4 else "grip low"

    @staticmethod
    def _piece(key: str, state: str, station: dict[str, str]) -> Piece:
        lon, lat = int(station["lon"]) / 1e6, int(station["lat"]) / 1e6
        return Piece(key, state, station["roadway"], station["name"], "station", [[(lon, lat)]])


class KansasPavement(Source):
    name = "kansas-pavement"
    title = "Pavement sensors in Kansas, from the Iowa Environmental Mesonet"
    states = ("KS",)
    why = "Silent since Aug 27, 2026. Asked once a week whether it is back, then every 20 minutes."
    every = 7 * DAY
    credit = "Kansas road weather stations: KDOT, by way of the Iowa Environmental Mesonet"
    licence = "public domain"
    terms = "https://mesonet.agron.iastate.edu/disclaimer.php"
    hosts = ("mesonet.agron.iastate.edu",)
    may_be_empty = True
    counts_time = False
    address = "https://mesonet.agron.iastate.edu/api/1/currents.json"

    def pace(self, values: Any) -> int:
        return 20 * MINUTE if any(values) else self.every

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        data = web.json(self.address, {"network": "KS_RWIS"})
        rows = data.get("data") if isinstance(data, dict) else None
        if not isinstance(rows, list):
            raise ChangedError("no list of stations in the file")
        reading = Reading([])
        for row in rows:
            need(row, "station", "name", "lon", "lat", "utc_valid", "scond0")
            key = str(row["station"])
            time = self._time(row["utc_valid"])
            if time is None or now - time > SILENT:
                reading.reports.append(Report(key, scale.NONE, scale.NO_REPORT, "silent"))
            else:
                surface = [str(row.get(f"scond{i}") or "") for i in range(4)]
                reading.reports.append(report_of(key, surface, "", "", time))
            if shapes or key not in known:
                place = [[(float(row["lon"]), float(row["lat"]))]]
                reading.pieces.append(Piece(key, "KS", "", str(row["name"]), "station", place))
        return reading

    @staticmethod
    def _time(text: object) -> int | None:
        try:
            clock = dt.datetime.fromisoformat(str(text).replace("Z", "+00:00"))
        except ValueError:
            return None
        return int((clock if clock.tzinfo else clock.replace(tzinfo=dt.timezone.utc)).timestamp())
