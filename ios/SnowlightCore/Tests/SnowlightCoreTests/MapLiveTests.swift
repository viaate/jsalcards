import Foundation
import XCTest
@testable import SnowlightCore

/// The map's live model (Screens/MapLive.swift) against the site's own code, over the family
/// map-lights: points.bin read, the schools lit and their statuses, the counts, the days shown
/// and their words, and the credit; then the pill, the key, the chosen school and the next
/// change, which the app arranges itself.
final class MapLiveTests: XCTestCase {
    func testPointsReadAsTheSiteReadsThem() throws {
        let family = try MapLightsFamily.read()
        XCTAssertGreaterThan(family.points.count, 10)
        for (index, one) in family.points.enumerated() {
            let read = parsePoints([UInt8](one.bytes), directory: family.stamp)
            guard let expected = one.read else {
                XCTAssertNil(read, "points \(index): the site reads none")
                continue
            }
            let points = try XCTUnwrap(read, "points \(index): the site reads these")
            XCTAssertEqual(points.count, family.stamp.schools)
            var places: [Int] = []
            for at in 0..<points.count {
                places.append(Int(points.longitudes[at]))
                places.append(Int(points.latitudes[at]))
            }
            XCTAssertEqual(places, expected.places, "points \(index)")
            XCTAssertEqual(points.districts.map { Int($0) }, expected.districts, "points \(index)")
        }
    }

    /// The file's bytes are the site's list's own directory's, and no other's; and it is told when
    /// they are read already.
    func testPointsAreOfTheDirectoryTheListNames() throws {
        let family = try MapLightsFamily.read()
        let bytes = try XCTUnwrap(family.points.first?.bytes)
        func list(_ day: String, schools: Int) throws -> SiteFiles {
            let text = "{\"schema_version\":1,\"directory\":{\"generated_on\":\"\(day)\",\"schools\":\(schools),\"districts\":\(family.stamp.districts)},\"files\":{}}"
            return try XCTUnwrap(SiteFiles.decode(Data(text.utf8)), text)
        }
        let same = try list(family.stamp.generatedOn, schools: family.stamp.schools)
        let points = try XCTUnwrap(SchoolPoints.decode(bytes, of: same))
        XCTAssertEqual(points, try family.goodPoints())
        XCTAssertTrue(points.areFor(same))
        XCTAssertFalse(points.areFor(try list("2027-01-09", schools: family.stamp.schools)))
        XCTAssertNil(SchoolPoints.decode(bytes, of: try list(family.stamp.generatedOn, schools: family.stamp.schools + 1)))
        XCTAssertTrue(points.areFor(try XCTUnwrap(parseClosings(family.files["storm"]))))
        XCTAssertFalse(points.areFor(try XCTUnwrap(parseClosings(family.files["other"]))))
    }

    func testTheLightsCountsAndDaysAreTheSites() throws {
        let family = try MapLightsFamily.read()
        let points = try family.goodPoints()
        let differences = Differences()
        for one in family.lights {
            let closings = try XCTUnwrap(parseClosings(family.files[one.file]), one.file)
            let told = try family.told(one.zones)
            let lit = litSchools(closings, points: points, told: told, now: one.now)
            let here = "\(one.file), \(one.zones), \(one.now)"
            if lit.schools != one.schools || lit.statuses.map({ $0.rawValue }) != one.statuses {
                differences.note("\(here): the site lights \(one.schools) \(one.statuses), the app \(lit.schools) \(lit.statuses)")
            }
            if lit.counts != one.counts {
                differences.note("\(here): the site counts \(String(describing: one.counts)), the app \(String(describing: lit.counts))")
            }
            let days = shownDays(one.now, mapZones(told, unzoned: lit.unzoned).named)
            if days != one.days {
                differences.note("\(here): the site shows \(one.days), the app \(days)")
            }
            let words = try MapWords.days(days)
            if one.days.count > 1 {
                if words?.drawnString != one.words {
                    differences.note("\(here): the site says \(String(describing: one.words)), the app \(String(describing: words))")
                }
            } else if let day = one.days.first {
                // One day: the drawing's own form of it, which starts with the weekday the site names.
                let weekday = try SiteFormat.weekday(day.day).drawnString
                XCTAssertEqual(one.words, "Showing " + weekday)
                XCTAssertEqual(words, try AppFormat.dayLine(day.day))
                XCTAssertEqual(words?.drawnString.hasPrefix(weekday), true)
            } else {
                XCTAssertNil(words)
                XCTAssertNil(one.words)
            }
            differences.compared()
        }
        differences.report("map-lights")
        XCTAssertGreaterThan(family.lights.count, 130)
    }

    func testEveryLightIsItsSchoolsBigStatus() throws {
        let family = try MapLightsFamily.read()
        let points = try family.goodPoints()
        for one in family.lights where one.zones == "all" && one.file == "storm" {
            let closings = try XCTUnwrap(parseClosings(family.files[one.file]))
            let told = try family.told(one.zones)
            for school in 0..<points.count {
                let place = try XCTUnwrap(points.place(of: school))
                let zone = schoolZone(told, school: school, district: Int(points.districts[school]), lon: place.lon, lat: place.lat)
                let status = litStatus(closings, directory: family.stamp, school: school, zone: zone, now: one.now)
                let at = one.schools.firstIndex(of: school)
                XCTAssertEqual(status?.rawValue, at.map { one.statuses[$0] }, "school \(school) at \(one.now)")
            }
        }
    }

    // The model -----------------------------------------------------------------------------

    private let morning: Int64 = 1_799_755_200_000 + 3_600_000 // 2027-01-12, 8 AM in New York

    private func model(_ file: String, zones: String = "all", now: Int64, record: SchoolRecord? = nil, online: Bool = true,
                       heldMs: Int64 = 0, points held: Bool = true, zone: String = "America/New_York", settled: Bool = false, isCut: Bool = false) throws -> MapLive {
        let family = try MapLightsFamily.read()
        return mapLive(MapLiveInput(
            closings: parseClosings(family.files[file]),
            predictions: parsePredictions(family.zones[zones] ?? nil),
            points: held ? try family.goodPoints() : nil,
            record: record,
            zone: Data(zone.utf8),
            now: now,
            online: online,
            heldMs: heldMs,
            settled: settled,
            isCut: isCut
        ))
    }

    func testAStormMorning() throws {
        let generated = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z"))
        let shown = try model("storm", now: generated + 60_000)
        XCTAssertEqual(shown.lights.map { $0.status }, [.earlyDismissal, .remote, .delayed, .closed], "closed is drawn last, over the others")
        XCTAssertEqual(shown.lights.map { $0.places.count }, [2, 3, 3, 3])
        XCTAssertEqual(shown.lights.last?.places.first, MapPlace(lat: 41, lon: -74))
        // What is drawn: the same lights in the same order, each status by how many lights stand near.
        XCTAssertEqual(shown.drawn.map { $0.light }.reduce(into: [Int]()) { if $0.last != $1 { $0.append($1) } }, [3, 2, 1, 0])
        for group in shown.lights {
            let drawn = shown.drawn.filter { $0.light == group.status.light }
            XCTAssertEqual(drawn.map { $0.near }, Array(Set(drawn.map { $0.near })).sorted())
            XCTAssertEqual(Set(drawn.flatMap { $0.places }), Set(group.places))
            XCTAssertEqual(drawn.map { $0.places.count }.reduce(0, +), group.places.count)
        }
        // Every one of them by its number in the archive of the plain dots.
        XCTAssertEqual(shown.everyLit.count, 11)
        XCTAssertEqual(shown.everyLit, Set(shown.lights.flatMap { $0.schools }))
        let pill = try XCTUnwrap(shown.pill)
        XCTAssertTrue(pill.live)
        XCTAssertEqual(pill.day?.drawnString, "Tuesday, January 12")
        XCTAssertEqual(pill.update?.drawnString, "Live 6:55\u{00A0}AM")
        XCTAssertEqual(pill.updateAfterDay?.drawnString, " \u{00B7} Live 6:55\u{00A0}AM")
        XCTAssertEqual(shown.key.label.drawnString, "Legend")
        XCTAssertEqual(shown.key.items.map { $0.name.drawnString }, ["Closed", "Delayed", "Remote", "Early"])
        XCTAssertEqual(shown.key.items.map { $0.count?.drawnString }, ["3", "3", "3", "2"])
        XCTAssertEqual(shown.key.items.map { $0.quiet }, [false, false, false, false])
        // The file stops being called live twenty minutes after it was made.
        XCTAssertEqual(shown.nextChange, generated + 20 * 60_000 + 1)
        XCTAssertEqual(try model("storm", now: generated + 60_000, heldMs: 19 * 60_000).nextChange, generated + 2 * 60_000 + 1)
    }

    func testAStatusWithNoneIsQuietAndNoLightGivesNoCount() throws {
        let one = try model("one", now: morning)
        XCTAssertEqual(one.lights.map { $0.status }, [.closed])
        XCTAssertEqual(one.drawn, [MapLive.Drawn(light: 0, near: 0, places: one.lights[0].places, schools: one.lights[0].schools)])
        XCTAssertEqual(one.key.items.map { $0.count?.drawnString }, ["1", "0", "0", "0"])
        XCTAssertEqual(one.key.items.map { $0.quiet }, [false, true, true, true])
        for file in ["quiet", "later"] {
            let shown = try model(file, now: morning)
            XCTAssertEqual(shown.lights, [])
            XCTAssertEqual(shown.drawn, [])
            XCTAssertEqual(shown.key.items.map { $0.count }, [nil, nil, nil, nil])
            XCTAssertEqual(shown.key.items.map { $0.quiet }, [false, false, false, false])
            // The file is shown with nothing to light: its day and its time stand.
            XCTAssertEqual(shown.pill?.day?.drawnString, "Tuesday, January 12")
            XCTAssertEqual(try model(file, now: morning, points: false).pill, shown.pill)
            XCTAssertFalse(shown.waits)
        }
        // By a file known to be new, and with the places had, the map says that it is empty.
        let made = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z")) + 60_000
        XCTAssertEqual(try model("quiet", now: made).key.none?.drawnString, "No closings on the map now.")
        XCTAssertNil(try model("quiet", now: morning).key.none, "an old file says nothing of now")
        XCTAssertNil(try model("quiet", now: made, online: false).key.none)
        XCTAssertNil(try model("quiet", now: made, points: false).key.none)
        XCTAssertNil(try model("one", now: made).key.none)
    }

    func testTheUpdateLineIsTheSitesWhenItIsNotLive() throws {
        let old = try model("storm", now: morning)
        XCTAssertEqual(old.pill?.live, false)
        XCTAssertEqual(old.pill?.update?.drawnString, "Updated 6:55\u{00A0}AM")
        let offline = try model("storm", now: morning, online: false)
        XCTAssertEqual(offline.pill?.live, false)
        XCTAssertEqual(offline.pill?.update?.drawnString, "Offline \u{00B7} Updated 6:55\u{00A0}AM")
        XCTAssertEqual(offline.lights, old.lights, "the lights of the file held stay")
        // A phone whose zone the app does not know tells no time, and the day stands alone.
        let nowhere = try model("storm", now: morning, zone: "Mars/Olympus")
        XCTAssertNil(nowhere.pill?.update)
        XCTAssertNil(nowhere.pill?.updateAfterDay)
        XCTAssertEqual(nowhere.pill?.day, old.pill?.day)
    }

    func testTwoDaysAreNamedInTheSitesWords() throws {
        let evening = try XCTUnwrap(parseInstant("2027-01-12T21:00:00Z"))
        let shown = try model("one", zones: "mainland", now: evening)
        XCTAssertEqual(shown.pill?.day?.drawnString, "Wednesday in ET \u{00B7} Tuesday in CT, MT and PT")
        // The next turn: 3:30 PM in Chicago.
        XCTAssertEqual(shown.nextChange, try XCTUnwrap(parseInstant("2027-01-12T21:30:00Z")))
    }

    func testNothingIsShownThatCannotBeTrue() throws {
        XCTAssertEqual(MapLive.empty.lights, [])
        XCTAssertNil(MapLive.empty.pill)
        // No closings file yet.
        let none = mapLive(MapLiveInput(closings: nil, predictions: nil, points: nil, record: nil, zone: Data(), now: morning, online: true, heldMs: 0))
        XCTAssertEqual(none, MapLive.empty)
        XCTAssertEqual(none.slow, AppWords.stillLoading)
        let cut = mapLive(MapLiveInput(closings: nil, predictions: nil, points: nil, record: nil, zone: Data(), now: morning, online: false, heldMs: 0))
        XCTAssertEqual(cut.pill?.day, AppWords.youreOffline)
        XCTAssertTrue(try model("storm", now: morning, points: false).waits)
        XCTAssertNil(try model("storm", now: morning).slow)
        // Rows to light and no places for them: no light, no count, and no time over them.
        for shown in [try model("storm", now: morning, points: false), try model("other", now: morning)] {
            XCTAssertEqual(shown.lights, [])
            XCTAssertNil(shown.pill)
            XCTAssertNil(shown.key.items.first?.count)
        }
        // The zones not had, and the clocks of the country apart: no day is told, and none is named.
        let blind = try model("storm", zones: "unread", now: try XCTUnwrap(parseInstant("2027-01-12T21:00:00Z")))
        XCTAssertEqual(blind.lights, [])
        XCTAssertNil(blind.pill)
        XCTAssertNotNil(blind.nextChange, "it is told again once they agree")
    }

    // The line where there is no data (lead, Dec 25, 2026) --------------------------------------------

    private func line(_ shown: MapLive) -> String? {
        XCTAssertNil(shown.pill?.update)
        XCTAssertNil(shown.pill?.updateAfterDay)
        XCTAssertNotEqual(shown.pill?.live, true)
        return shown.pill?.day?.drawnString
    }

    /// With nothing read: nothing while the reads go on, then that the data cannot be reached; offline, at once that.
    func testTheLineWithNothingRead() throws {
        func none(online: Bool, settled: Bool, isCut: Bool = false) -> MapLive {
            return mapLive(MapLiveInput(closings: nil, predictions: nil, points: nil, record: nil, zone: Data("America/New_York".utf8), now: morning,
                                        online: online, heldMs: 0, settled: settled, isCut: isCut))
        }
        XCTAssertNil(none(online: true, settled: false).pill, "the reads go on: nothing is known yet")
        XCTAssertNil(none(online: true, settled: true).pill, "the network is back, and they are asked for again")
        XCTAssertEqual(line(none(online: true, settled: true, isCut: true)), "Snowlight can’t reach its data right now.")
        XCTAssertEqual(line(none(online: false, settled: false)), "You’re offline")
        XCTAssertEqual(line(none(online: false, settled: true)), "You’re offline")
    }

    /// With files held: a map with lights keeps its day and its time; one with none says in one line why it has none,
    /// and never a day alone, or with an old time, as if that day had no closings.
    func testTheLineOverAMapWithNoLight() throws {
        let generated = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z"))
        for cut in [false, true] {
            // Lights: the pill as ever.
            XCTAssertEqual(try model("storm", now: morning, settled: true, isCut: cut).pill, try model("storm", now: morning).pill)
            XCTAssertEqual(try model("storm", now: morning, online: false, settled: true, isCut: cut).pill, try model("storm", now: morning, online: false).pill)
            // A quiet file that is live: the day, with nothing on it, and that is true.
            XCTAssertEqual(try model("quiet", now: generated + 60_000, settled: true, isCut: cut).pill?.day?.drawnString, "Tuesday, January 12")
            XCTAssertEqual(try model("quiet", now: generated + 60_000, settled: true, isCut: cut).pill?.live, true)
        }
        // A quiet file no longer live, with the phone offline: its time in the day's place.
        XCTAssertEqual(line(try model("quiet", now: morning, online: false)), "You’re offline")
        XCTAssertEqual(line(try model("quiet", now: generated + 60_000, online: false)), "You’re offline")
        // Online, and newer ones do not come.
        XCTAssertEqual(line(try model("quiet", now: morning, settled: true, isCut: true)), "Snowlight can’t reach its data right now.")
        XCTAssertEqual(try model("quiet", now: morning, settled: true).pill?.day?.drawnString, "Tuesday, January 12", "they come, and say the same")
        // Rows to light and no places for them.
        XCTAssertNil(try model("storm", now: morning, points: false, settled: true).pill, "they are on their way")
        XCTAssertEqual(line(try model("storm", now: morning, points: false, settled: true, isCut: true)), "Snowlight can’t reach its data right now.")
        XCTAssertEqual(line(try model("storm", now: morning, online: false, points: false)), "You’re offline")
        // A phone whose zone the app does not know tells no time.
        XCTAssertEqual(line(try model("storm", now: morning, online: false, points: false, zone: "Mars/Olympus")), "You’re offline")
    }

    func testTheArrowWithNoSchoolSaysWhereItGoes() {
        XCTAssertEqual(MapControls.behind.locate.drawnString, "Back to your school")
        XCTAssertEqual(MapControls.country.locate.drawnString, "Show the whole country")
        XCTAssertEqual(MapControls.country.credit, MapControls.behind.credit)
    }

    func testTheChosenSchool() throws {
        let family = try MapLightsFamily.read()
        let row: JSONValue = .array([.string("999999000001"), .string("Synthetic School 2"), .number(0), .number(0), .string("9999900"), .string("Synthetic District 1"),
                                     .null, .null, .string("NY"), .null, .null, .null, .null, .null, .null, .array([])])
        let record = try XCTUnwrap(recordOf(row, index: 1, directory: family.stamp, shown: nil, districtShown: nil))
        let lit = try model("storm", now: morning, record: record)
        XCTAssertEqual(lit.school, MapLive.School(id: "999999000001", index: 1, place: MapPlace(lat: 42.5, lon: -84.25), status: .delayed))
        let unlit = try model("one", now: morning, record: record)
        XCTAssertEqual(unlit.school, MapLive.School(id: "999999000001", index: 1, place: MapPlace(lat: 42.5, lon: -84.25), status: nil))
        XCTAssertNil(try model("one", now: morning, record: record, points: false).school)
    }

    /// The picture tour's map: its words, as the two map pictures' committed words files hold them.
    func testTheToursStormReads() throws {
        let folder = try XCTUnwrap(GoldenFile.folder()).deletingLastPathComponent().appendingPathComponent("tour", isDirectory: true)
        let bytes = try Data(contentsOf: folder.appendingPathComponent("tour-map-lights.json", isDirectory: false))
        let shown = mapLive(try XCTUnwrap(MapLiveInput.decode(bytes)))
        XCTAssertEqual(shownTexts(in: shown).map { $0.drawnString }, [
            "Tuesday, January 12", "Live 6:55\u{00A0}AM", " \u{00B7} Live 6:55\u{00A0}AM",
            "Legend", "Closed", "216", "Delayed", "43", "Remote", "18", "Early", "14",
        ])
        let quiet = mapLive(try XCTUnwrap(MapLiveInput.decode(try Data(contentsOf: folder.appendingPathComponent("tour-map-quiet.json", isDirectory: false)))))
        XCTAssertEqual(shownTexts(in: quiet).map { $0.drawnString }, [
            "Tuesday, January 12", "Live 6:55\u{00A0}AM", " \u{00B7} Live 6:55\u{00A0}AM", "Legend", "Closed", "Delayed", "Remote", "Early",
            "No closings on the map now.",
        ])
        XCTAssertEqual(quiet.lights.count, 0)
        XCTAssertEqual(shown.school?.status, .closed)
        XCTAssertEqual(shown.school?.place.lon ?? 0, -84.3076, accuracy: 1e-9)
        XCTAssertEqual(shown.school?.place.lat ?? 0, 41.654144, accuracy: 1e-9)
        XCTAssertNil(MapLiveInput.decode(Data("{}".utf8)))

        // The same with no home school, and the three lines of a map with nothing on it.
        let input = try XCTUnwrap(MapLiveInput.decode(bytes))
        let country = mapLive(input.ofTheCountry)
        XCTAssertNil(country.school)
        XCTAssertEqual(country.lights, shown.lights)
        XCTAssertEqual(shownTexts(in: country), shownTexts(in: shown))
        for (map, says) in [(input.unread(online: false), "You’re offline"), (input.unread(online: false, kept: true), "You’re offline"),
                            (input.unread(online: true), "Snowlight can’t reach its data right now.")] {
            let empty = mapLive(map)
            XCTAssertEqual(empty.lights, [])
            XCTAssertEqual(shownTexts(in: empty).map { $0.drawnString }, [says, "Legend", "Closed", "Delayed", "Remote", "Early"])
        }
    }

    func testTheCreditIsTheSites() throws {
        let family = try MapLightsFamily.read()
        let credit = MapWords.credit
        let said = family.credit.flatMap { MapLightsFamily.linkTexts($0) }
        XCTAssertEqual(said, [credit.openFreeMap, credit.openMapTiles, credit.openStreetMap, credit.terrain].map { $0.drawnString })
    }

    func testTheMapsNewWordsAreTheSites() throws {
        let file = try GoldenFile.family("copy")
        let first = try XCTUnwrap(file.cases.first)
        XCTAssertEqual(SiteWords.mapAttribution.drawnString, first.at(["copy", "map", "attribution"])?.text)
        XCTAssertEqual(SiteWords.legendLabel.drawnString, first.at(["copy", "legend", "label"])?.text)
    }

    /// 100,000 schools, a fifth of them closed: a sorted, checked, counted answer. The kit asks
    /// for it off the main thread; the test holds the answer, not a time.
    func testAHundredThousandSchools() throws {
        let count = 100_000
        let stamp = DirectoryStamp(generatedOn: "2027-01-10", schools: count, districts: 0)
        var longitudes: [Int32] = []
        var latitudes: [Int32] = []
        for at in 0..<count {
            longitudes.append(Int32(-120_000_000 + at * 400))
            latitudes.append(Int32(30_000_000 + (at % 1000) * 15_000))
        }
        let points = SchoolPoints(directory: stamp, longitudes: longitudes, latitudes: latitudes, districts: Array(repeating: -1, count: count))
        let rows = count / 5
        let day = ClosingsDay(day: "2027-01-12", gaps: [0] + Array(repeating: 4, count: rows - 1), statuses: Array(repeating: .closed, count: rows),
                              announced: Array(repeating: nil, count: rows), reasons: Array(repeating: nil, count: rows), shifts: [], clocks: [], manual: [], details: nil)
        let closings = ClosingsFile(generatedAt: "2027-01-12T11:55:00Z", generatedAtMs: morning, directory: stamp, days: [day])
        let shown = mapLive(MapLiveInput(closings: closings, predictions: nil, points: points, record: nil, zone: Data(), now: morning, online: true, heldMs: 0))
        XCTAssertEqual(shown.lights.map { $0.places.count }, [rows])
        XCTAssertEqual(shown.key.items.first?.count?.drawnString, "20,000")
    }
}

/// The family map-lights, read.
struct MapLightsFamily {
    struct Points {
        let bytes: Data
        let read: (places: [Int], districts: [Int])?
    }

    struct Lights {
        let file: String
        let zones: String
        let now: Int64
        let schools: [Int]
        let statuses: [Int]
        let counts: [Int]?
        let days: [ShownDay]
        let words: String?
    }

    var stamp = DirectoryStamp(generatedOn: "", schools: 0, districts: 0)
    var points: [Points] = []
    var files: [String: JSONValue] = [:]
    var zones: [String: JSONValue?] = [:]
    var lights: [Lights] = []
    var credit: [String] = []

    static func read() throws -> MapLightsFamily {
        let file = try GoldenFile.family("map-lights")
        var family = MapLightsFamily()
        let whole: (GoldenValue?) -> [Int]? = { value in value?.entries?.compactMap { $0.numeric.map { Int($0) } } }
        for one in file.cases {
            let entries = try XCTUnwrap(one.entries)
            switch entries.first?.text {
            case "points":
                let bytes = try XCTUnwrap(entries[1].text.flatMap { Data(base64Encoded: $0) })
                var read: (places: [Int], districts: [Int])?
                if let pair = entries[2].entries {
                    read = (places: try XCTUnwrap(whole(pair[0])), districts: try XCTUnwrap(whole(pair[1])))
                }
                family.points.append(Points(bytes: bytes, read: read))
            case "stamp":
                family.stamp = try XCTUnwrap(parseStamp(entries[1].json))
            case "file":
                family.files[try XCTUnwrap(entries[1].text)] = entries[2].json
            case "zones":
                family.zones[try XCTUnwrap(entries[1].text)] = .some(entries[2] == .null ? nil : entries[2].json)
            case "lights":
                let lit = try XCTUnwrap(entries[4].entries)
                let days = try XCTUnwrap(entries[6].entries).map { shown -> ShownDay in
                    let parts = try XCTUnwrap(shown.entries)
                    return ShownDay(day: try XCTUnwrap(parts[0].text), zones: try XCTUnwrap(parts[1].entries).map { $0.text }, today: try XCTUnwrap(parts[2].flag))
                }
                family.lights.append(Lights(
                    file: try XCTUnwrap(entries[1].text),
                    zones: try XCTUnwrap(entries[2].text),
                    now: Int64(try XCTUnwrap(entries[3].numeric)),
                    schools: try XCTUnwrap(whole(lit[0])),
                    statuses: try XCTUnwrap(whole(lit[1])),
                    counts: whole(entries[5]),
                    days: days,
                    words: entries[7].text
                ))
            case "credit":
                family.credit = [try XCTUnwrap(entries[1].text), try XCTUnwrap(entries[2].text)]
            default:
                XCTFail("map-lights: a case of no kind this test reads")
            }
        }
        return family
    }

    func goodPoints() throws -> SchoolPoints {
        let bytes = try XCTUnwrap(points.first?.bytes)
        return try XCTUnwrap(parsePoints([UInt8](bytes), directory: stamp))
    }

    func told(_ key: String) throws -> ToldZones {
        guard let file = try XCTUnwrap(zones[key], key) else {
            return ToldZones.unread
        }
        return ToldZones.zones(zonesOf(try XCTUnwrap(parsePredictions(file), key)))
    }

    /// The words between each link's tags, with the one entity they hold turned into its sign.
    static func linkTexts(_ html: String) -> [String] {
        return html.components(separatedBy: "</a>").compactMap { part in
            part.components(separatedBy: ">").last
        }.filter { $0.isEmpty == false }.map { $0.replacingOccurrences(of: "&copy;", with: "\u{00A9}") }
    }
}
