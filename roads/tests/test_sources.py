"""Each source with a few made-up rows in the source's own form."""

from __future__ import annotations

import unittest
from typing import Any

from road_reports import scale
from road_reports.net import ChangedError, DownError
from road_reports.sources import ALL, BY_NAME, chosen
from road_reports.sources.base import DAY, HOUR, Reading, Report, Source, epoch, iso, words
from road_reports.sources.midwest import MISSOURI_DEAD
from tests.helpers import NOON, FakeWeb


def row(source: str, number: str, value: Any, **facts: Any) -> dict[str, Any]:
    plain = {
        "OBJECTID": 1,
        "SOURCE": source,
        "SEGMENT_ID": number,
        "SEGMENT_NAME": f"from {number} on",
        "ROAD_CONDITION": value,
        "STATUS": "ACTIVE-CURRENT",
        "HEADLINE": "",
        "DESCRIPTION": None,
        "REPORT_UPDATED": NOON * 1000,
        "REPORT_CREATED": (NOON - HOUR) * 1000,
        "FMEDATA_READ": (NOON - 600) * 1000,
        "ROUTE_NAME": "I-35",
        "ROUTE_RANK": 1,
    }
    line = {"paths": [[[-94.5, 39.0], [-94.4, 39.1]]]}
    return {"attributes": {**plain, **facts}, "geometry": line}


def read(source: Source, web: FakeWeb, now: int = NOON) -> tuple[dict[str, Report], Reading]:
    reading = source.read(web, set(), False, now)
    return {report.key: report for report in reading.reports}, reading


class MidwestFeed(unittest.TestCase):
    def ask(self, *rows: dict[str, Any]) -> tuple[dict[str, Report], Reading]:
        return read(BY_NAME["midwest"], FakeWeb({"Midwest_Winter": {"features": list(rows)}}))

    def test_the_scale(self) -> None:
        found, reading = self.ask(
            row("Nebraska DOT", "a", 1, HEADLINE="Normal"),
            row("Nebraska DOT", "b", 2, HEADLINE="Slush"),
            row("Nebraska DOT", "c", 9, HEADLINE="Lava"),
        )
        self.assertEqual(found["NE:a"].value, scale.CLEAR)
        self.assertEqual(found["NE:a"].time, NOON)
        self.assertEqual(found["NE:b"].value, scale.PARTLY)
        self.assertEqual((found["NE:c"].kind, found["NE:c"].value), (scale.UNKNOWN, None))
        self.assertEqual(reading.pieces[0].road, "I-35")
        self.assertEqual(reading.pieces[0].rank, "interstate")

    def test_zero_is_no_report_and_never_clear(self) -> None:
        found, _ = self.ask(row("Kansas DOT", "a", 0), row("Kansas DOT", "b", None))
        self.assertEqual({report.kind for report in found.values()}, {scale.NONE})
        self.assertEqual({report.value for report in found.values()}, {scale.NO_REPORT})

    def test_zero_with_the_words_road_closed_is_closed(self) -> None:
        found, _ = self.ask(row("Kansas DOT", "a", 0, HEADLINE="Road Closed"))
        self.assertEqual(found["KS:a"].value, scale.CLOSED)

    def test_zero_with_other_words_is_not_guessed(self) -> None:
        found, _ = self.ask(row("Kansas DOT", "a", 0, HEADLINE="Whatever"))
        self.assertEqual((found["KS:a"].kind, found["KS:a"].value), (scale.UNKNOWN, None))

    def test_a_feed_that_stands_still_is_not_believed(self) -> None:
        old, new = {"FMEDATA_READ": (NOON - 4 * HOUR) * 1000}, {"FMEDATA_READ": None}
        found, reading = self.ask(
            row("Missouri DOT", "1", 1, **old),
            row("Illinois DOT", "2", 3, **new),
            row("Kansas DOT", "3", 1, **old),  # moves only while there are reports
            row("Missouri DOT", "4", 1),
        )
        self.assertEqual((found["MO:1"].kind, found["MO:1"].value), (scale.STILL, None))
        self.assertEqual((found["IL:2"].kind, found["IL:2"].value), (scale.STILL, None))
        self.assertEqual(found["KS:3"].value, scale.CLEAR)
        self.assertEqual(found["MO:4"].value, scale.CLEAR)
        self.assertIn("the feed stands still for IL, MO", reading.notes)

    def test_a_closed_lane_does_not_close_the_road(self) -> None:
        for number, said in enumerate(("Right lane closed", "Ramp closed", "Road reopened")):
            found, _ = self.ask(row("Kansas DOT", str(number), 0, HEADLINE=said))
            self.assertEqual([r.kind for r in found.values()], [scale.UNKNOWN], said)

    def test_which_states_give_a_time(self) -> None:
        midwest = BY_NAME["midwest"]
        states = ("MO", "KS", "NE", "MN")
        self.assertEqual([midwest.is_dated(s) for s in states], [False, True, True, True])
        self.assertEqual([midwest.tells_age(s) for s in states], [False, True, True, False])

    def test_a_time_that_is_only_the_program_s_is_dropped(self) -> None:
        found, _ = self.ask(row("Missouri DOT", "1", 1), row("Minnesota DOT", "2", 1))
        self.assertIsNone(found["MO:1"].time)
        self.assertEqual(found["MN:2|from 2 on"].time, NOON - HOUR)

    def test_missouri_pieces_that_no_longer_exist_are_left_out(self) -> None:
        self.assertEqual(len(MISSOURI_DEAD), 39)
        found, reading = self.ask(row("Missouri DOT", "57", 1), row("Missouri DOT", "58", 1))
        self.assertEqual(set(found), {"MO:58"})
        self.assertEqual([piece.key for piece in reading.pieces], ["MO:58"])

    def test_of_two_reports_on_one_piece_the_worse_is_kept(self) -> None:
        found, reading = self.ask(row("Missouri DOT", "5", 3), row("Missouri DOT", "5", 1))
        self.assertEqual(found["MO:5"].value, scale.COVERED)
        self.assertIn("twice", reading.notes[0])

    def test_a_missing_field_is_said(self) -> None:
        broken = row("Missouri DOT", "5", 3)
        del broken["attributes"]["ROAD_CONDITION"]
        with self.assertRaisesRegex(ChangedError, "ROAD_CONDITION"):
            self.ask(broken)

    def test_all_pages_are_read(self) -> None:
        web = FakeWeb(
            {
                '"resultOffset": 0': {
                    "features": [row("Missouri DOT", "5", 1)],
                    "exceededTransferLimit": True,
                },
                '"resultOffset": 1': {"features": [row("Missouri DOT", "6", 1)]},
            }
        )
        found, _ = read(BY_NAME["midwest"], web)
        self.assertEqual(set(found), {"MO:5", "MO:6"})

    def test_trouble_inside_a_good_answer(self) -> None:
        for code, error in ((500, DownError), (400, ChangedError)):
            web = FakeWeb({"Midwest_Winter": {"error": {"code": code, "message": "no"}}})
            with self.assertRaises(error):
                read(BY_NAME["midwest"], web)

    def test_held_states_are_not_asked_for(self) -> None:
        web = FakeWeb({"Midwest_Winter": {"features": []}})
        read(BY_NAME["midwest"], web)
        self.assertNotIn("Wisconsin", str(web.asked))
        self.assertNotIn("North Dakota", str(web.asked))

    def test_kansas_gets_old_after_a_day(self) -> None:
        self.assertEqual(BY_NAME["midwest"].age_limit("KS"), DAY)


class IowaFile(unittest.TestCase):
    def test_codes(self) -> None:
        def piece(number: int, code: Any) -> dict[str, Any]:
            line = {"type": "LineString", "coordinates": [[-93.0, 42.0], [-93.1, 42.0]]}
            return {"id": number, "properties": {"code": code}, "geometry": line}

        web = FakeWeb(
            {"winter_roads": {"features": [piece(1, 0), piece(2, 47), piece(3, None), piece(4, 5)]}}
        )
        found, reading = read(BY_NAME["iowa"], web)
        self.assertEqual(found["1"].value, scale.CLEAR)
        self.assertEqual(found["2"].value, scale.COVERED)
        self.assertEqual(found["3"].kind, scale.NONE)
        self.assertEqual(found["4"].kind, scale.UNKNOWN)
        self.assertTrue(all(report.time is None for report in found.values()))
        self.assertEqual(len(reading.pieces), 4)

    def test_a_file_nobody_writes_any_more(self) -> None:
        row = {"id": 1, "properties": {"code": 0}, "geometry": None}
        for hours, fails in ((1, False), (4, True)):
            written = f"2026-12-28T{12 - hours:02}:00:00Z"
            web = FakeWeb({"winter_roads": {"features": [row], "generated_at": written}})
            if fails:
                with self.assertRaisesRegex(DownError, "4 hours old"):
                    read(BY_NAME["iowa"], web)
            else:
                self.assertEqual(read(BY_NAME["iowa"], web)[0]["1"].value, scale.CLEAR)

    def test_faster_while_roads_are_covered(self) -> None:
        iowa = BY_NAME["iowa"]
        self.assertEqual(iowa.pace([1] * 99 + [2]), HOUR)
        self.assertEqual(iowa.pace([1] * 9 + [2]), HOUR // 2)


STATION = """<ess id="{id}"><name>Pass {id}</name><lat>44000000</lat><lon>-70000000</lon>
<status>{status}</status><roadSurfaceCond>{said}</roadSurfaceCond>
<surfaceFriction>{grip}</surfaceFriction><timestamp>{time}</timestamp></ess>"""


class NewEnglandStations(unittest.TestCase):
    def ask(self, *stations: str) -> dict[str, Report]:
        body = f"<all>{''.join(stations)}</all>"
        web = FakeWeb({'"Maine"': body, "NewHampshire": "<all/>", "Vermont": "<all/>"})
        found, reading = read(BY_NAME["new-england"], web)
        self.notes = reading.notes
        return found

    @staticmethod
    def station(number: int, said: str, time: str, status: str = "online", grip: str = "0") -> str:
        return STATION.format(id=number, said=said, time=time, status=status, grip=grip)

    def test_the_clock_is_utc_whatever_its_label_says(self) -> None:
        found = self.ask(self.station(1, "Dry", "2026-12-28T11:50:00-05:00"))
        self.assertEqual(found["ME:1"].time, NOON - 600)
        self.assertEqual(found["ME:1"].value, scale.CLEAR)

    def test_stations_silent_for_five_hours_do_not_look_new(self) -> None:
        # Believing the label here would make 5 hours and 10 minutes into 10 minutes.
        found = self.ask(self.station(1, "Dry", "2026-12-28T06:50:00-05:00"))
        self.assertEqual((found["ME:1"].kind, found["ME:1"].status), (scale.NONE, "silent"))
        self.assertIn("Maine: the newest station is 5 hours old", self.notes[0])

    def test_a_field_with_a_new_name_is_said(self) -> None:
        station = self.station(1, "Dry", "2026-12-28T11:50:00-05:00")
        with self.assertRaisesRegex(ChangedError, "road surface"):
            self.ask(station.replace("roadSurfaceCond", "surfaceCond"))

    def test_snow_on_one_spot_is_never_more_than_partly(self) -> None:
        found = self.ask(self.station(1, "Snow", "2026-12-28T11:50:00-05:00", grip="0.2"))
        self.assertEqual(found["ME:1"].value, scale.PARTLY)
        self.assertEqual(found["ME:1"].words, "Snow | grip low")

    def test_offline_and_silent_stations_have_no_report(self) -> None:
        found = self.ask(
            self.station(1, "Dry", "2026-12-28T11:50:00-05:00", status="offline"),
            self.station(2, "Dry", "2026-12-28T07:00:00-05:00"),
            self.station(3, "Unknown", "2026-12-28T11:50:00-05:00"),
        )
        self.assertEqual([report.kind for report in found.values()], [scale.NONE] * 3)

    def test_no_document_of_its_own_types(self) -> None:
        with self.assertRaises(ChangedError):
            self.ask('<!DOCTYPE a [<!ENTITY b "c">]>')


class KansasSensors(unittest.TestCase):
    def test_silent_stations_say_nothing(self) -> None:
        def station(time: str, said: str, more: Any = None) -> dict[str, Any]:
            place = {"station": time, "name": "x", "lon": -95.0, "lat": 39.0}
            return {**place, "utc_valid": time, "scond0": said, "scond1": more}

        web = FakeWeb(
            {
                "currents": {
                    "data": [
                        station("2026-08-27T10:00:00Z", "Dry"),
                        station("2026-12-29T11:30:00Z", "Dry"),  # a clock a day ahead
                        station("2026-12-28T11:30:00Z", "Ice Warning"),
                        station("2026-12-28T11:35:00Z", "Dry", "Word we do not know"),
                    ]
                }
            }
        )
        found, _ = read(BY_NAME["kansas-pavement"], web)
        self.assertEqual(found["2026-08-27T10:00:00Z"].kind, scale.NONE)
        self.assertEqual(found["2026-12-28T11:30:00Z"].value, scale.PARTLY)
        self.assertEqual(found["2026-12-28T11:35:00Z"].kind, scale.UNKNOWN)
        self.assertEqual(found["2026-12-29T11:30:00Z"].kind, scale.NONE)
        self.assertEqual(BY_NAME["kansas-pavement"].pace([0, 0]), 7 * DAY)
        self.assertEqual(BY_NAME["kansas-pavement"].pace([0, 2]), 1200)


class NewMexicoEvents(unittest.TestCase):
    def ask(self, *kinds: str) -> tuple[dict[str, Report], Reading]:
        rows = [
            {
                "id": f"e{number}",
                "geometry": {"type": "LineString", "coordinates": [[-106, 35], [-106, 36]]},
                "properties": {
                    "core_details": {
                        "event_type": kind,
                        "description": "snow",
                        "road_names": ["I-25"],
                        "update_date": "2026-12-28T04:00:00-07:00",
                    }
                },
            }
            for number, kind in enumerate(kinds)
        ]
        return read(BY_NAME["new-mexico"], FakeWeb({"nmroads": {"features": rows}}))

    def test_driving_conditions_and_closures_only(self) -> None:
        found, reading = self.ask("Fair Driving Conditions", "work-zone", "Closure")
        self.assertEqual({k: r.value for k, r in found.items()}, {"e0": 2, "e2": 5})
        self.assertEqual(found["e0"].time, NOON - HOUR)
        self.assertEqual(reading.notes, [])

    def test_only_road_work_is_a_good_answer_with_no_report(self) -> None:
        self.assertEqual(self.ask("work-zone")[0], {})

    def test_an_unknown_condition_is_kept_without_a_value(self) -> None:
        found, reading = self.ask("Awful Driving Conditions", "Parade")
        self.assertEqual({k: r.kind for k, r in found.items()}, {"e0": scale.UNKNOWN})
        self.assertIn("Parade", reading.notes[0])

    def test_no_event_at_all_is_not_believed(self) -> None:
        with self.assertRaises(ChangedError):
            self.ask()


BLOCK = """<div class="result-detail"><p class="roadCondition-location"> OR22: MP 80 <br/>
<span>Santiam &amp; Pass</span></p><dl><dt class='pavementCondition'>Pavement</dt>
<dd>{said}</dd><dt class="timeStamp"> Last Updated</dt> <dd> 12/28/2026 03:30 AM </dd></dl>"""


class OregonPage(unittest.TestCase):
    end = "</html>"

    def ask(self, page: str) -> tuple[dict[str, Report], Reading]:
        return read(BY_NAME["oregon"], FakeWeb({"tripcheck": f"<html>{page}{self.end}"}))

    def test_a_station(self) -> None:
        found, reading = self.ask(BLOCK.format(said="Packed Snow"))
        report = found["OR22: MP 80 Santiam & Pass"]
        self.assertEqual((report.value, report.words), (scale.COVERED, "Packed Snow"))
        self.assertEqual(report.time, NOON - HOUR // 2)
        self.assertEqual(reading.pieces[0].road, "OR22")

    def test_words(self) -> None:
        for said, value in (
            ("Bare Pavement", 1),
            ("Spots of Ice", 2),
            ("Black Ice", 2),
            ("Slush, Snow Pack Breaking Up", 2),
            ("Wet Snow", 2),
            ("Packed Snow with bare spots", 3),
            ("Bare and Wet", 1),
            ("Unknown", 0),
            ("Sand", None),
        ):
            found, _ = self.ask(BLOCK.format(said=said))
            self.assertEqual(next(iter(found.values())).value, value, said)

    def test_a_new_page_is_said(self) -> None:
        with self.assertRaises(ChangedError):
            self.ask("We have moved")

    def test_half_a_page_is_not_believed(self) -> None:
        self.end = ""
        with self.assertRaisesRegex(DownError, "cut off"):
            self.ask(BLOCK.format(said="Packed Snow"))


class CityStreets(unittest.TestCase):
    def test_a_plow_is_not_a_condition(self) -> None:
        def street(before: str) -> dict[str, Any]:
            facts = {"ROUTE": "7", "TREATMENT": "PLOW", "TIME": NOON * 1000, "LEVEL": None}
            return {
                "attributes": {before + name: value for name, value in facts.items()},
                "geometry": {"paths": [[[-94.4, 38.9], [-94.4, 38.91]]]},
            }

        long = "BASEMAP.sde.SNOW_CURRENTEVENTACTIVITY."
        web = FakeWeb(
            {
                "MapServer/1/": {"features": [street(""), street("")]},
                "MapServer/2/": {"features": [street(long)]},
            }
        )
        found, reading = read(BY_NAME["lees-summit"], web)
        self.assertEqual({(r.kind, r.value) for r in found.values()}, {(scale.PLOW, None)})
        self.assertEqual({r.status for r in found.values()}, {"done", "under way"})
        self.assertEqual(len(reading.pieces), 2)

    def test_only_counts_of_calls_are_asked_for(self) -> None:
        answer = [
            {"day": "2026-01-24T00:00:00.000", "area": "4", "n": "17"},
            {"day": "2026-01-24T00:00:00.000", "n": "2"},
        ]
        web = FakeWeb({"d4px-6rwg": answer})
        _, reading = read(BY_NAME["kcmo-snow-calls"], web)
        self.assertEqual(reading.counts, [("2026-01-24", "4", 17), ("2026-01-24", "unknown", 2)])
        self.assertNotIn("address", str(web.asked[0][1]).lower())


class SwitchedOff(unittest.TestCase):
    def test_missouri_own_list(self) -> None:
        shape = {"paths": [[[-94.5, 39.0], [-94.4, 39.0]]]}
        web = FakeWeb(
            {
                "RcGeomV1": [{"s": number, "g": shape} for number in (1, 2, 3)],
                "RcCondV1": [{"s": 2, "c": "V"}, {"s": 3, "c": "Q"}],
            }
        )
        found, _ = read(BY_NAME["modot"], web)
        self.assertEqual([found[key].value for key in "123"], [scale.CLEAR, scale.COVERED, None])

    def test_missouri_table(self) -> None:
        rest = """<td class="rc-descr">{}</td><td><span class="b">{}</span></td>
        <td class="rc-upd-date">12-28-2026 at 05:30 AM</td></tr>"""
        page = (
            """<tr><td><img src="/shields/i.png" alt="Interstate"><div
            style="position:absolute;top:1px">35</div>""".replace("div\n            ", "div ")
            + rest.format("Exit 1 to Exit 9", "Covered")
            + """<tr><td><div style="border:1px solid">CST HARBOR RD</div>"""
            + rest.format("A to B", "Clear")
        )
        found, reading = read(BY_NAME["modot-table"], FakeWeb({"tisreport": page}))
        report = found["Interstate 35|Exit 1 to Exit 9"]
        self.assertEqual((report.value, report.time), (scale.COVERED, NOON - HOUR // 2))
        self.assertEqual(reading.pieces[0].rank, "interstate")
        self.assertEqual(found["CST HARBOR RD|A to B"].value, scale.CLEAR)

    def test_olathe(self) -> None:
        facts = {"OBJECTID": 1, "SubZoneID": "3B", "Status": "Plowed", "last_edited_date": None}
        web = FakeWeb({"Sub_Zones": {"features": [{"attributes": facts}]}})
        found, _ = read(BY_NAME["olathe"], web)
        self.assertEqual((found["1"].kind, found["1"].value), (scale.PLOW, None))

    def test_oklahoma(self) -> None:
        def piece(number: int, said: Any) -> dict[str, Any]:
            facts = {"FID": number, "ROUTE": "I-40", "CO_NAME": "CANADIAN", "STATUS": said}
            return {"attributes": facts}

        rows = {"features": [piece(1, "CLEAR"), piece(2, "SEVERE"), piece(3, None), piece(4, "X")]}
        found, _ = read(BY_NAME["oklahoma"], FakeWeb({"OKRoads": rows, "County": {"features": []}}))
        self.assertEqual([found[f"road:{n}"].value for n in (1, 2, 3, 4)], [1, 3, 0, None])

    def test_maryland(self) -> None:
        shop = {
            "id": 1,
            "name": "A",
            "county": "B",
            "lat": 39.0,
            "lon": -77.0,
            "lastUpdate": NOON * 1000,
            "interstate": {"description": "Wet"},
            "primary": {"description": "Overall Coverage"},
            "secondary": None,
        }
        found, _ = read(BY_NAME["maryland"], FakeWeb({"getIPS": {"data": [shop]}}))
        self.assertEqual([report.value for report in found.values()], [1, 3, 0])

    def test_pennsylvania(self) -> None:
        facts = {"ROAD_SECTION_ID": 9, "COUNTY_NAME": "ERIE", "ST_RT_NO": "0090"}
        rows = {"features": [{"attributes": {**facts, "DOMINANT_CONDITIONID": 5}}]}
        found, reading = read(BY_NAME["pennsylvania"], FakeWeb({"winterconditions": rows}))
        self.assertEqual(found["9"].value, scale.COVERED)
        self.assertEqual(reading.pieces[0].road, "route 90")


class AllSources(unittest.TestCase):
    def test_each_says_what_it_is(self) -> None:
        self.assertEqual(len(BY_NAME), len(ALL))
        for source in ALL:
            self.assertTrue(source.credit and source.licence and source.terms, source.name)
            self.assertTrue(source.on or source.why, f"{source.name}: off without a reason")
            self.assertGreaterEqual(source.every, 600)

    def test_choosing(self) -> None:
        self.assertEqual([s.name for s in chosen(["iowa"])], ["iowa"])
        self.assertIn("modot", [s.name for s in chosen(also=["modot"])])
        self.assertNotIn("modot", [s.name for s in chosen()])
        with self.assertRaisesRegex(ValueError, "nowhere"):
            chosen(["nowhere"])


class Helpers(unittest.TestCase):
    def test_times(self) -> None:
        self.assertEqual(epoch(NOON * 1000), NOON)
        self.assertIsNone(epoch(0))
        self.assertIsNone(epoch("x"))
        self.assertEqual(iso("2026-12-28T12:00:00Z"), NOON)
        self.assertIsNone(iso("2026-12-28T12:00:00"))
        for part in ("2", "25", "2534567"):  # Python 3.9 stumbles over these by itself
            self.assertEqual(iso(f"2026-12-28T07:00:00.{part}-05:00"), NOON)

    def test_words(self) -> None:
        self.assertEqual(words("Wet ", None, "wet", "a\n b"), "Wet | a b")
