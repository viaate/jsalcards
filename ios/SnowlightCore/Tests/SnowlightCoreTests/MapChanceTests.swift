import Foundation
import XCTest
@testable import SnowlightCore

/// The Map tab's map of tomorrow's chances (Screens/MapChance.swift).
final class MapChanceTests: XCTestCase {
    private typealias Object = [String: Any]

    /// Five schools of three districts and a private one, made up, at 6 AM on a Tuesday in New York.
    private func input(chances: [Double], now: String = "2027-01-12T11:00:00Z", made: String = "2027-01-12T10:30:00Z", posted: Object? = nil,
                       online: Bool = true, settled: Bool = true, has: Bool = true, home: Int? = nil) throws -> MapLiveInput {
        let stamp: Object = ["generated_on": "2027-01-10", "schools": 5, "districts": 3]
        func day(_ chance: Double) -> Object {
            chance == 0 ? ["state": "no_threat"] : ["state": "forecast", "p_no_school": chance, "p_delay": 0, "reasons": [0]]
        }
        let zones = ["America/New_York", "America/New_York", "America/Chicago"]
        let predictions: Object = [
            "schema_version": 1, "generated_at": made, "directory": stamp, "days": ["2027-01-12", "2027-01-13"],
            "districts": zones.indices.map { index -> Object in
                ["district": index, "time_zone": zones[index], "neighbors": [Int](), "days": [day(0.99), day(chances[index])]]
            },
        ]
        let closings: Object = ["schema_version": 1, "generated_at": "2027-01-12T10:55:00Z", "directory": stamp, "days": posted.map { [$0] } ?? []]
        let directory = DirectoryStamp(generatedOn: "2027-01-10", schools: 5, districts: 3)
        let read: (Object) throws -> JSONValue = { object in try XCTUnwrap(JSONValue.read(try JSONSerialization.data(withJSONObject: object))) }
        let numbers = (0..<5).flatMap { [JSONValue.read(Data("\(-84_000_000 - $0 * 100_000)".utf8)), JSONValue.read(Data("41000000".utf8))] }.compactMap { $0 }
        return MapLiveInput(
            closings: try XCTUnwrap(parseClosings(try read(closings))),
            predictions: has ? try XCTUnwrap(parsePredictions(try read(predictions))) : nil,
            points: MapLiveInput.placesOf(numbers, directory: directory, districts: [0, 0, 1, 2, -1]),
            record: try home.map { index in try XCTUnwrap(recordOf(row, index: index, directory: directory, shown: nil, districtShown: nil)) },
            zone: Data("America/New_York".utf8),
            now: try XCTUnwrap(parseInstant(now)),
            online: online,
            heldMs: 0,
            settled: settled
        )
    }

    private let row: JSONValue = .array([.string("999999000001"), .string("Synthetic School 2"), .number(0), .number(0), .string("9999900"), .string("Synthetic District 1"),
                                         .null, .null, .string("NY"), .null, .null, .null, .null, .null, .null, .array([])])

    private func map(_ input: MapLiveInput) -> MapLive {
        mapChance(input, over: mapLive(input))
    }

    /// Each school by its district's chance for tomorrow, in three steps, the highest drawn last; never today's.
    func testEverySchoolByItsChanceForTomorrow() throws {
        let made = map(try input(chances: [0.62, 0.34, 0.1]))
        XCTAssertEqual(made.chances.map { $0.step }, [.some, .more, .most])
        XCTAssertEqual(made.chances.map { $0.schools }, [[3], [2], [0, 1]])
        XCTAssertEqual(made.chances.map { $0.code }, [4, 5, 6])
        XCTAssertEqual(made.lights, [])
        XCTAssertEqual(made.pill?.day?.drawnString, "Wednesday, January 13")
        XCTAssertEqual(made.pill?.update?.drawnString, "Updated 5:30\u{00A0}AM")
        XCTAssertEqual(made.pill?.updateAfterDay?.drawnString, " · Updated 5:30\u{00A0}AM")
        XCTAssertEqual(made.pill?.live, false)
        let key = try XCTUnwrap(made.key.chances)
        XCTAssertEqual(key.title.drawnString, "Chance of no school")
        XCTAssertEqual(key.steps.map { $0.name.drawnString }, ["10%+", "30%+", "60%+"])
        XCTAssertEqual(made.key.items, [])
        XCTAssertNil(made.key.none)
        XCTAssertFalse(made.waits)
        // A tap on such a light means its school, as on any other.
        XCTAssertEqual(made.directory?.schools, 5)
    }

    /// As it is written on a page: 9.5% is 10%, 29.4% is 29%.
    func testTheStepsGoByTheChanceAsItIsWritten() {
        let cases: [(Double, ChanceStep?)] = [(0.01, nil), (0.094, nil), (0.095, .some), (0.294, .some), (0.295, .more), (0.594, .more), (0.6, .most), (0.99, .most)]
        for (chance, step) in cases {
            XCTAssertEqual(ChanceStep.of(chance), step, "\(chance)")
        }
    }

    /// With none of 10% the key says so; the map is never taken for one that did not load.
    func testNoChanceAnywhere() throws {
        let made = map(try input(chances: [0.09, 0, 0.02]))
        XCTAssertEqual(made.chances, [])
        XCTAssertEqual(made.key.none?.drawnString, "No chance of 10% or more tomorrow.")
        XCTAssertEqual(made.pill?.day?.drawnString, "Wednesday, January 13")
    }

    /// A school that has posted for tomorrow has its status's light and no chance.
    func testWhatIsPostedForTomorrowTakesTheChancesPlace() throws {
        let posted: Object = ["day": "2027-01-13", "gaps": [1], "statuses": [0], "announced": [5], "reasons": [0], "shifts": [Any](), "clocks": [Any](), "manual": [Any](), "details": [Any]()]
        let made = map(try input(chances: [0.62, 0.34, 0.1], posted: posted))
        XCTAssertEqual(made.chances.map { $0.schools }, [[3], [2], [0]])
        XCTAssertEqual(made.lights.map { $0.schools }, [[1]])
        XCTAssertEqual(made.lights.map { $0.status }, [.closed])
        // The chances are drawn under the lights. What is posted is counted by itself: alone among any number of chances it is
        // drawn as strong as one light alone, and is not lost among them.
        XCTAssertEqual(made.drawn.map { $0.light }, [4, 5, 6, 0])
        XCTAssertEqual(made.drawn.flatMap { $0.places }, made.chances.flatMap { $0.places } + made.lights.flatMap { $0.places })
        XCTAssertEqual(made.drawn.map { $0.near > 0 }, [true, true, true, false], "\(made.drawn.map { $0.near })")
        XCTAssertEqual(made.key.items.map { $0.name.drawnString + " " + ($0.count?.drawnString ?? "") }, ["Closed 1"])
        // What is posted for today is not tomorrow's.
        let today: Object = ["day": "2027-01-12", "gaps": [1], "statuses": [0], "announced": [5], "reasons": [0], "shifts": [Any](), "clocks": [Any](), "manual": [Any](), "details": [Any]()]
        XCTAssertEqual(map(try input(chances: [0.62, 0.34, 0.1], posted: today)).lights, [])
    }

    /// The chosen school's name has the chip of the day the map shows: its chance for tomorrow, however small, what it has
    /// posted for tomorrow, or none; never today's.
    func testTheNameSaysTomorrow() throws {
        let today = MySchoolModel.Callout(name: AppWords.mySchool, chip: SiteWords.status(.closed), form: .status(.closed), day: .today, school: HomeSchool(id: "999999000001"))
        let some = try input(chances: [0.62, 0.34, 0.04], home: 2)
        XCTAssertEqual(mapLive(some).name(today), today, "the map of the closings")
        let chance = map(some).name(today)
        XCTAssertEqual(chance.chip?.drawnString, "34%")
        XCTAssertEqual(chance.form, .chance(0.34))
        XCTAssertEqual(chance.said?.drawnString, "34% chance of no school Wednesday")
        XCTAssertEqual(chance.name, today.name)
        XCTAssertEqual(chance.school, today.school)
        XCTAssertEqual(map(try input(chances: [0.62, 0.34, 0.04], home: 3)).name(today).chip?.drawnString, "4%")

        let posted: Object = ["day": "2027-01-13", "gaps": [1], "statuses": [0], "announced": [5], "reasons": [0], "shifts": [Any](), "clocks": [Any](), "manual": [Any](), "details": [Any]()]
        let decided = map(try input(chances: [0.62, 0.34, 0.1], posted: posted, home: 1))
        XCTAssertEqual(decided.name(today).chip?.drawnString, "Closed")
        XCTAssertEqual(decided.name(today).said?.drawnString, "Closed tomorrow")
        XCTAssertEqual(decided.school?.status, .closed)

        for none in [try input(chances: [0.62, 0, 0.1], home: 2), try input(chances: [0.62, 0.34, 0.1], has: false, home: 2)] {
            XCTAssertNil(map(none).name(today).chip)
            XCTAssertEqual(map(none).name(today).form, .unlit)
        }
    }

    /// After midnight in New York and before it in Chicago, each school's tomorrow is its own.
    func testTwoTomorrows() throws {
        let made = map(try input(chances: [0.62, 0.34, 0.5], now: "2027-01-13T05:30:00Z", made: "2027-01-13T05:00:00Z"))
        // The file has no Thursday for the two in the east.
        XCTAssertEqual(made.chances.map { $0.schools }, [[3]])
        XCTAssertEqual(made.pill?.day?.drawnString, "Thursday in ET · Wednesday in CT")
    }

    /// With no file, or one too old, there is no chance and no word that there is none.
    func testNoFile() throws {
        for one in [try input(chances: [0.6, 0.6, 0.6], has: false), try input(chances: [0.6, 0.6, 0.6], made: "2027-01-08T10:30:00Z")] {
            let made = map(one)
            XCTAssertEqual(made.chances, [])
            XCTAssertNil(made.key.none)
            XCTAssertNil(made.pill?.day)
        }
        XCTAssertTrue(map(try input(chances: [0.6, 0.6, 0.6], settled: false, has: false)).waits)
        let offline = map(try input(chances: [0.6, 0.6, 0.6], online: false))
        XCTAssertEqual(offline.pill?.update?.drawnString, "Offline · Updated 5:30\u{00A0}AM")
    }

    /// The picture tour's own, made up from the storm's places: some of each step, and no school closed.
    func testTheToursChances() throws {
        let storm = try XCTUnwrap(MapLiveInput.decode(read: try FixtureFile.json("tour/tour-map-lights.json")))
        let made = map(try XCTUnwrap(storm.ofTomorrowsChances))
        XCTAssertEqual(made.chances.map { $0.step }, ChanceStep.allCases)
        XCTAssertGreaterThan(made.chances.map { $0.schools.count }.min() ?? 0, 15)
        XCTAssertEqual(made.lights, [])
        XCTAssertNotNil(made.school)
        XCTAssertEqual(made.pill?.day?.drawnString, "Wednesday, January 13")
    }

    /// The menu's words.
    func testTheMenu() {
        XCTAssertEqual(MapLayer.allCases.map { MapControls.standard.layer($0).drawnString }, ["Closings today", "Chance for tomorrow"])
        XCTAssertEqual(MapControls.standard.roads.drawnString, "Roads")
        XCTAssertEqual(MapControls.country.layers.drawnString, "Map layers")
    }
}
