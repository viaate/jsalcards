import XCTest
@testable import SnowlightCore

/// The card of the schools around (Screens/Nearby.swift): the map's own lights within 10 miles of the
/// page's school, itself left out.
final class NearbyTests: XCTestCase {
    private let stamp = DirectoryStamp(generatedOn: "2026-09-24", schools: 20, districts: 2)
    private let here = MapPlace(lat: 32.55, lon: -83.15)

    private func input(_ name: String = "tour-closed-next") throws -> MySchoolInput {
        return try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), name)
    }

    /// The tour's town, behind a fixture of its directory.
    private func town(_ input: MySchoolInput) throws -> MapLive {
        return mapLive(try XCTUnwrap(MapLiveInput.around(input, town: try FixtureFile.data("tour/tour-map-town.json"))))
    }

    /// Lights where the page's school is the directory's second.
    private func live(_ lights: [(StatusKey, [(MapPlace, Int)])], directory: DirectoryStamp? = nil, school: Int = 1) -> MapLive {
        return MapLive(
            lights: lights.map { MapLive.Lights(status: $0.0, places: $0.1.map { $0.0 }, schools: $0.1.map { $0.1 }) },
            pill: nil,
            key: MapLive.empty.key,
            school: MapLive.School(id: "999999000001", index: school, place: here, status: .closed),
            directory: directory ?? stamp,
            nextChange: nil
        )
    }

    /// `count` schools a mile off, from the directory's third on.
    private func close(_ count: Int) -> [(MapPlace, Int)] {
        return (0..<count).map { (MapPlace(lat: here.lat + 1.0 / 69, lon: here.lon), $0 + 2) }
    }

    func testTheTownAround() throws {
        let page = try input()
        let shown = try XCTUnwrap(nearby(try town(page), under: mySchoolModel(page)))
        XCTAssertEqual(shownTexts(in: shown).map { $0.drawnString }, ["Nearby", "11 closed \u{00B7} 3 delayed ", "within 10 miles", "Map"])
        XCTAssertEqual(shown.dots, Array(repeating: .closed, count: 11) + Array(repeating: .delayed, count: 3))
        XCTAssertEqual(shown.parts.map { $0.status }, [.closed, .delayed])
        // The map lights 17: the page's own, and two further than 10 miles.
        XCTAssertEqual(try town(page).lights.map { $0.places.count }.reduce(0, +), 17)
    }

    /// The edge is 10 miles along the ground, north and east alike.
    func testTheEdge() throws {
        let page = mySchoolModel(try input())
        let mile = 1_609.344 / 6_371_008.8 * 180 / Double.pi
        func count(_ north: Double, _ east: Double) -> Int? {
            let place = MapPlace(lat: here.lat + north * mile, lon: here.lon + east * mile / cos(here.lat * Double.pi / 180))
            return nearby(live([(.closed, [(place, 5)])]), under: page)?.dots.count
        }
        XCTAssertEqual(count(9.99, 0), 1)
        XCTAssertEqual(count(-9.99, 0), 1)
        XCTAssertEqual(count(0, 9.99), 1)
        XCTAssertNil(count(10.01, 0))
        XCTAssertNil(count(0, 10.01))
        XCTAssertNil(count(7.2, 7.2))
        XCTAssertEqual(metres(here, MapPlace(lat: here.lat + 1, lon: here.lon)), 111_195, accuracy: 1)
        XCTAssertEqual(metres(here, here), 0)
    }

    /// The school itself is not one of them, and with no other there is no card.
    func testItselfIsLeftOut() throws {
        let page = mySchoolModel(try input())
        XCTAssertNil(nearby(live([(.closed, [(here, 1)])]), under: page))
        // Another school in the same building is.
        XCTAssertEqual(nearby(live([(.closed, [(here, 1), (here, 2)])]), under: page)?.dots, [.closed])
        XCTAssertNil(nearby(live([]), under: page))
    }

    /// The counts stand in the page's order whatever order the map draws its lights in, and each status
    /// in the words the season card has for it.
    func testTheFourStatuses() throws {
        let page = mySchoolModel(try input())
        let far = MapPlace(lat: here.lat + 1, lon: here.lon)
        let shown = try XCTUnwrap(nearby(live([
            (.earlyDismissal, [close(1)[0]]), (.remote, [(far, 9)] + close(2)), (.delayed, close(3)), (.closed, close(4)),
        ]), under: page))
        XCTAssertEqual(shown.counts.drawnString, "4 closed \u{00B7} 3 delayed \u{00B7} 2 remote \u{00B7} 1 dismissed early ")
        XCTAssertEqual(shown.parts, zip([StatusKey.closed, .delayed, .remote, .earlyDismissal], [0.4, 0.3, 0.2, 0.1]).map { Nearby.Part(status: $0, share: $1) })
        XCTAssertEqual(shown.dots.count, 10)
    }

    /// A dot a school up to what one line holds, and one bar over that.
    func testManySchools() throws {
        let page = mySchoolModel(try input())
        let most = ClosedBands.nearbyMost
        XCTAssertEqual(nearby(live([(.closed, close(most))]), under: page)?.dots.count, most)
        let more = try XCTUnwrap(nearby(live([(.closed, close(most)), (.delayed, close(1))]), under: page))
        XCTAssertEqual(more.dots, [])
        XCTAssertEqual(more.parts.map { $0.share }.reduce(0, +), 1, accuracy: 1e-12)
        XCTAssertEqual(nearby(live([(.closed, close(1_204))]), under: page)?.counts.drawnString, "1,204 closed ")
        // The dots of a full line fit a card on an iPhone 402 points wide, whose inside is 330; on one of
        // 375 a few less do, and the bar stands there instead.
        let full = try XCTUnwrap(nearby(live([(.closed, close(most))]), under: page))
        XCTAssertTrue(full.fits(in: 330))
        XCTAssertFalse(full.fits(in: 303))
        XCTAssertEqual(try XCTUnwrap(nearby(live([(.closed, close(25))]), under: page)).fits(in: 303), true)
        XCTAssertFalse(more.fits(in: 1_000))
    }

    /// Two editions of the directory give the same position to different schools: nothing is said.
    func testTwoEditions() throws {
        let page = mySchoolModel(try input())
        let other = DirectoryStamp(generatedOn: "2027-01-10", schools: 20, districts: 2)
        XCTAssertNotNil(nearby(live([(.closed, close(2))]), under: page))
        XCTAssertNil(nearby(live([(.closed, close(2))], directory: other), under: page))
        XCTAssertNil(nearby(live([(.closed, close(2))], school: 3), under: page), "a home school just changed")
        // The tour's own town is of no other fixture's directory.
        XCTAssertNil(MapLiveInput.around(try input("tour-closed"), town: try FixtureFile.data("tour/tour-map-town.json")))
        XCTAssertNil(MapLiveInput.around(try input(), town: Data("{}".utf8)))
    }

    /// Any school's page, by the schools' places.
    func testASavedSchoolsPage() throws {
        let page = try input()
        let points = try XCTUnwrap(XCTUnwrap(MapLiveInput.around(page, town: try FixtureFile.data("tour/tour-map-town.json"))).points)
        let map = try town(page)
        XCTAssertEqual(nearby(map, points: points, under: mySchoolModel(page)), nearby(map, under: mySchoolModel(page)))
        let other = SchoolPoints(directory: DirectoryStamp(generatedOn: "2027-01-10", schools: 20, districts: 2),
                                 longitudes: points.longitudes, latitudes: points.latitudes, districts: points.districts)
        XCTAssertNil(nearby(map, points: other, under: mySchoolModel(page)))
    }

    /// Under a leading chance, another day's status, a first read and a page that cannot reach its files there
    /// is no card.
    func testUnderEachLead() throws {
        let page = try input()
        let lights = live([(.closed, close(2))])
        func lead(_ shown: MySchoolInput) -> Bool {
            return nearby(lights, under: mySchoolModel(shown)) != nil
        }
        XCTAssertTrue(lead(page))
        XCTAssertFalse(lead(page.reading(LiveReads(settled: false, online: true, closingsHeldMs: 0)).withNoLiveFile()))
        XCTAssertFalse(lead(page.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)).withNoLiveFile()))
        // Nothing posted for the school, on a Friday afternoon: the ones around it still are.
        let quiet = try XCTUnwrap(withChanges(try FixtureFile.json("tour/tour-closed-friday.json"), .array([
            .array([.array([.string("now")]), .string("2027-01-22T20:00:00Z")]),
            .array([.array([.string("closings"), .string("days"), .number(0), .string("gaps"), .number(0)]), .number(2)]),
            .array([.array([.string("closings"), .string("days"), .number(0), .string("gaps"), .number(16)]), .number(0)]),
        ])))
        let nothing = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(read: quiet, viewerZone: nil)))
        guard case .nothing = nothing.lead else {
            XCTFail("\(nothing.lead)")
            return
        }
        XCTAssertNotNil(nearby(lights, under: nothing))
        // The map's lights are the day's own, so they do not stand under "Closed tomorrow"; and tour-chance's
        // own school. Each over lights of its own directory, which count under tour-closed's status.
        func over(_ name: String) throws -> (lead: MySchoolModel.Lead, card: Nearby?) {
            let model = mySchoolModel(try input(name))
            let place = try XCTUnwrap(model.place)
            return (model.lead, nearby(live([(.closed, [(here, 4)])], directory: place.directory, school: place.school), under: model))
        }
        XCTAssertNotNil(try over("tour-closed").card)
        let another = try over("tour-early-posted")
        guard case .other = another.lead else {
            XCTFail("\(another.lead)")
            return
        }
        XCTAssertNil(another.card)
        let chance = try over("tour-chance")
        XCTAssertEqual(chance.lead, .chance)
        XCTAssertNil(chance.card)
    }
}
