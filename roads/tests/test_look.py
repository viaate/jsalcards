from __future__ import annotations

import contextlib
import gzip
import io
import json

from road_reports import cli, export, look, scale
from road_reports.sources import BY_NAME
from road_reports.sources.base import DAY, HOUR, Piece, Reading, Report
from road_reports.store import Store
from tests.helpers import NOON, FolderCase, Made

NEAR = [[(-94.5, 39.0), (-94.4, 39.0)]]
FAR = [[(-91.0, 39.0), (-90.9, 39.0)]]


class Looking(FolderCase):
    def setUp(self) -> None:
        super().setUp()
        self.made = self.store()
        self.source = Made()
        reports = [
            Report("a", scale.REPORT, scale.CLEAR, "", "", NOON - HOUR),
            Report("b", scale.REPORT, scale.PARTLY, "", "", NOON - 40 * HOUR),
            Report("c", scale.NONE, scale.NO_REPORT),
            Report("far", scale.REPORT, scale.COVERED, "", "", NOON),
        ]
        pieces = [
            Piece(r.key, "MO", "I-1", "", "interstate", FAR if r.key == "far" else NEAR)
            for r in reports
        ]
        self.made.add("made", Reading(reports, pieces), NOON)

    def test_the_table(self) -> None:
        told = look.table(self.made, [self.source], NOON + 60, "kansas-city")
        line = next(line for line in told.splitlines() if line.startswith("MO interstates"))
        self.assertEqual(line.split()[2:], ["1", "0", "0", "0", "2", "61", "min", "61", "min"])
        self.assertIn("report too old: 1", told)

    def test_nothing_is_shown_when_the_source_was_not_read(self) -> None:
        told = look.table(self.made, [self.source], NOON + 5 * HOUR, "all")
        line = next(line for line in told.splitlines() if line.startswith("MO interstates"))
        self.assertEqual(line.split()[2:7], ["0", "0", "0", "0", "4"])

    def test_a_slow_source_with_a_value_must_be_read_often(self) -> None:
        # Asked once a week while it is silent, every 20 minutes once a station speaks.
        sensors = BY_NAME["kansas-pavement"]
        said = Reading([Report("a", scale.REPORT, 1)], [Piece("a", "KS", "", "", "station", NEAR)])
        self.made.add(sensors.name, said, NOON)
        for minutes, value in ((40, 1), (50, 0)):
            found = list(look.seen(self.made, [sensors], NOON + minutes * 60))
            self.assertEqual([one.value for one in found], [value])
        self.assertIn("LATE", look.health(self.made, [sensors], NOON + 2 * HOUR)[0])

    def test_a_time_that_says_nothing_is_not_shown_as_an_age(self) -> None:
        midwest = BY_NAME["midwest"]
        for state, told in (("MN", "not given"), ("NE", "61 min")):
            said = Reading(
                [Report(state, scale.REPORT, 1, "", "", NOON - HOUR)],
                [Piece(state, state, "I-1", "", "interstate", NEAR)],
            )
            self.made.add(midwest.name, said, NOON)
            line = look.table(self.made, [midwest], NOON + 60, state).splitlines()[3]
            self.assertTrue(line.startswith(f"{state} interstates"), line)
            self.assertIn(told, line)

    def test_before_the_first_reading_there_is_nothing(self) -> None:
        self.assertIn("Nothing", look.table(self.made, [self.source], NOON - 60, "all"))

    def test_the_miles_are_those_in_the_area(self) -> None:
        found = {s.piece.key: s for s in look.seen(self.made, [self.source], NOON, "kansas-city")}
        self.assertEqual(set(found), {"a", "b", "c"})
        self.assertAlmostEqual(found["a"].miles, 5.4, places=1)

    def test_health(self) -> None:
        self.made.note("made", "down", "HTTP 500", NOON + HOUR, HOUR)
        line = look.health(self.made, [self.source, Made("other")], NOON + 2 * HOUR)
        self.assertIn("down: HTTP 500", line[0])
        self.assertIn("LATE", line[0])
        self.assertIn("never asked", line[1])


class Exporting(FolderCase):
    def test_the_files_hold_the_same_history(self) -> None:
        store = self.store()
        source = Made()
        for step in range(60):
            said = {"a": 1 + step % 3, "b": 1}
            reports = [Report(k, scale.REPORT, v, "", "", None) for k, v in said.items()]
            pieces = [Piece(k, "MO", "", "", "", NEAR) for k in said]
            store.add("made", Reading(reports, pieces), NOON + step * HOUR)
        out = self.folder / "out"
        made = export.export(store, [source], out, NOON + 60 * HOUR)
        days = [path for path in made if path.name.startswith("roads-2")]
        self.assertEqual(len(days), 4)
        for path in days:
            text = gzip.decompress(path.read_bytes()).decode()
            lines = [json.loads(line) for line in text.splitlines()]
            head, start = lines[0], lines[0]["from"]
            self.assertEqual(head["sources"]["made"]["credit"], "nobody")
            now = {row["piece"]: row["value"] for row in lines if row.get("at") == "start"}
            for row in lines:
                if row.get("at") == "change":
                    now[row["piece"]] = row["value"]
            end = store.at("made", start + DAY - 1)
            keys = {number: piece.key for number, piece in store.pieces("made").items()}
            self.assertEqual(now, {keys[n]: stored.value for n, stored in end.items()})
        # A finished day is not written again.
        again = export.export(store, [source], out, NOON + 60 * HOUR)
        self.assertEqual(len([path for path in again if path.name.startswith("roads-2")]), 2)


class Commands(FolderCase):
    def ask(self, *words: str) -> tuple[int, str]:
        told = io.StringIO()
        with contextlib.redirect_stdout(told), contextlib.redirect_stderr(told):
            code = cli.main(words)
        return code, told.getvalue()

    def test_without_a_history(self) -> None:
        code, told = self.ask("show", "--to", str(self.folder))
        self.assertEqual(code, 2)
        self.assertIn("no history", told)

    def test_show_check_and_export(self) -> None:
        store = Store(self.folder, write=True)
        iowa = Reading([Report("1", scale.REPORT, 1)], [Piece("1", "IA", shape=NEAR)])
        store.add("iowa", iowa, NOON)
        zones = Reading([Report("1", scale.PLOW)], [Piece("1", "KS", shape=NEAR)])
        store.add("olathe", zones, NOON)
        store.close()
        folder = str(self.folder)
        code, told = self.ask("show", "--to", folder, "--area", "ia", "--at", "2026-12-28T12:30Z")
        self.assertEqual(code, 0)
        self.assertIn("IA roads", told)
        code, told = self.ask("check", "--to", folder)
        self.assertIn("NOT running", told)
        code, told = self.ask("export", "--to", folder, "--out", folder + "/out")
        self.assertIn("Left out, for our own use only: olathe", told)
        code, told = self.ask("show", "--to", folder, "--at", "2026-12-28T12:30")
        self.assertEqual(code, 2)
        self.assertIn("time zone", told)

    def test_the_list_of_sources(self) -> None:
        _, told = self.ask("sources")
        for name in BY_NAME:
            self.assertIn(name, told)
