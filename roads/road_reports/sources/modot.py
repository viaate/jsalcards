"""Missouri's own files. Switched off: free and open, but no terms were found (Dec 28, 2026)."""

from __future__ import annotations

import html
import re
from typing import Any

from road_reports import scale
from road_reports.net import ChangedError, Web
from road_reports.shapes import tidy
from road_reports.sources.base import DAY, HOUR, MINUTE, Piece, Reading, Report, Source, need, words
from road_reports.sources.west import local_time

ASK = "No terms were found. Ask MoDOT whether a public website may use them with credit."


class ModotFresh(Source):
    """A tiny file with the pieces that are NOT clear. A piece that is not in it is clear for
    MoDOT, so this source needs MoDOT's own list of pieces first."""

    name = "modot"
    title = "Missouri's own list of roads that are not clear"
    states = ("MO",)
    on = False
    why = ASK
    every = 10 * MINUTE
    credit = "Missouri road conditions: MoDOT"
    licence = "none found"
    terms = "https://www.modot.org/privacy (says nothing on reuse)"
    hosts = ("traveler.modot.org",)
    own_use = True
    base = "https://traveler.modot.org/timconfig/feed/desktop/"
    values: dict[str, tuple[int, str]] = {  # noqa: RUF012 - never changed
        "M": (scale.CLEAR, "mostly clear"),
        "P": (scale.PARTLY, "partly covered"),
        "V": (scale.COVERED, "covered"),
    }

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del now
        reading = Reading([])
        if shapes or not known:
            rows = web.json(self.base + "RcGeomV1.json")
            if not isinstance(rows, list) or not rows:
                raise ChangedError("no list of road pieces")
            for row in rows:
                need(row, "s", "g")
                shape = tidy((row["g"] or {}).get("paths") or [])
                reading.pieces.append(Piece(str(row["s"]), "MO", f"piece {row['s']}", shape=shape))
            known = {piece.key for piece in reading.pieces}
        listed: dict[str, str] = {}
        rows = web.json(self.base + "RcCondV1.json")
        if not isinstance(rows, list):
            raise ChangedError("no list of conditions")
        for row in rows:
            need(row, "s", "c")
            listed[str(row["s"])] = str(row["c"])
        for key in sorted(known):
            code = listed.pop(key, None)
            if code is None:
                reading.reports.append(Report(key, scale.REPORT, scale.CLEAR, "", "not listed"))
            elif code in self.values:
                value, said = self.values[code]
                reading.reports.append(Report(key, scale.REPORT, value, code, said))
            else:
                reading.reports.append(Report(key, scale.UNKNOWN, None, code, f"code {code}"))
        if listed:
            reading.notes.append(f"{len(listed)} pieces with a condition but no line")
        return reading


class ModotTable(Source):
    """The only place with the true time of each report. No piece numbers and no lines."""

    name = "modot-table"
    title = "Missouri's table of winter road conditions, with the time of each report"
    states = ("MO",)
    on = False
    why = ASK
    every = DAY // 2
    dated = True
    credit = "Missouri road conditions: MoDOT"
    licence = "none found"
    terms = "https://www.modot.org/privacy (says nothing on reuse)"
    hosts = ("traveler.modot.org",)
    own_use = True
    address = "https://traveler.modot.org/tisreport/"
    values: dict[str, int] = {  # noqa: RUF012 - never changed
        "CLEAR": scale.CLEAR,
        "MOSTLY CLEAR": scale.CLEAR,
        "PARTLY COVERED": scale.PARTLY,
        "COVERED": scale.COVERED,
        "CLOSED": scale.CLOSED,
    }
    row = re.compile(
        # A numbered road has a picture of its shield. The others have a green box with their name.
        r'(?:<img src="[^"]*shields/[^"]*" alt="(?P<sort>[^"]*)".*?)?'
        r'<div style="(?:position:absolute|border:1px)[^>]*>(?P<number>[^<]*)</div>'
        r'.*?class="rc-descr">(?P<where>[^<]*)<.*?<span[^>]*>(?P<said>[^<]*)</span>'
        r'.*?class="rc-upd-date">(?P<time>[^<]*)<',
        re.S,
    )
    ranks: dict[str, str] = {"Interstate": "interstate", "US": "us"}  # noqa: RUF012

    def pace(self, values: Any) -> int:
        return HOUR if any(value >= scale.PARTLY for value in values) else self.every

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        del shapes, now
        reading = Reading([])
        seen: set[str] = set()
        for part in web.text(self.address).split("<tr>"):
            if 'class="rc-descr"' not in part:
                continue
            found = self.row.search(part)
            if not found:
                raise ChangedError("a row of the table has another form")
            facts = {
                name: words(html.unescape(text or "")) for name, text in found.groupdict().items()
            }
            key = f"{facts['sort']} {facts['number']}|{facts['where']}".strip()
            if key in seen:
                continue
            seen.add(key)
            time = local_time(facts["time"], "%m-%d-%Y at %I:%M %p", "America/Chicago")
            said = facts["said"].upper()
            value = self.values.get(said)
            kind = scale.UNKNOWN if value is None else scale.REPORT
            reading.reports.append(Report(key, kind, value, "", said, time))
            if key not in known:
                road = f"{facts['sort']} {facts['number']}".strip()
                rank = self.ranks.get(facts["sort"].split(" ")[0], "state")
                reading.pieces.append(Piece(key, "MO", road, facts["where"], rank))
        if not seen:
            raise ChangedError("no table of winter road conditions on the page")
        return reading
