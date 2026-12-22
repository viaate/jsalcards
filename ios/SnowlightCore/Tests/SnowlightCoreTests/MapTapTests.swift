import Foundation
import XCTest
@testable import SnowlightCore

/// A tap on the map (Screens/MapTap.swift), the card it opens (Screens/MapCard.swift) and where the
/// card stands (State/MapCardPlace.swift), over made-up schools.
final class MapTapTests: XCTestCase {
    private let stamp = DirectoryStamp(generatedOn: "2027-01-10", schools: 6, districts: 1)
    private let middle = MapPlace(lat: 41, lon: -84)

    /// The place `dx` points to the right of another and `dy` below it, at a zoom.
    private func place(from: MapPlace, dx: Double, dy: Double, zoom: Double) -> MapPlace {
        let view = viewPlacing(from, dx: -dx, dy: -dy, zoom: zoom)
        return MapPlace(lat: view.lat, lon: view.lon)
    }

    private func live(_ lights: [(StatusKey, [(Int, MapPlace)])], home: (Int, MapPlace)? = nil, directory: DirectoryStamp? = nil) -> MapLive {
        return MapLive(
            lights: lights.map { group in
                MapLive.Lights(status: group.0, places: group.1.map { $0.1 }, schools: group.1.map { $0.0 })
            },
            pill: nil,
            key: MapLive.empty.key,
            school: home.map { MapLive.School(index: $0.0, place: $0.1, status: nil) },
            directory: directory ?? stamp,
            nextChange: nil
        )
    }

    private func points(_ places: [MapPlace]) -> SchoolPoints {
        return SchoolPoints(
            directory: DirectoryStamp(generatedOn: stamp.generatedOn, schools: stamp.schools, districts: stamp.districts),
            longitudes: places.map { Int32(($0.lon * 1e6).rounded()) },
            latitudes: places.map { Int32(($0.lat * 1e6).rounded()) },
            districts: places.map { _ in 0 }
        )
    }

    // What a tap means ------------------------------------------------------------------------

    /// The site's reach for a finger: 16 points from the light's edge, at every zoom.
    func testALightIsReachedWithinTheSitesReach() {
        for zoom in [2.3, 5, 8.5, 12, 15] {
            let radius = MapMarks.radius(MapMarks.light, at: zoom)
            let map = live([(.closed, [(3, middle)])])
            for (dx, dy) in [(0.0, 0.0), (radius + 15.9, 0), (0, -(radius + 15.9)), (-10, 10)] {
                let tapped = map.tapped(at: place(from: middle, dx: dx, dy: dy, zoom: zoom), zoom: zoom, among: nil)
                XCTAssertEqual(tapped, TappedSchool(index: 3, directory: stamp, place: middle), "\(dx), \(dy) at \(zoom)")
            }
            for (dx, dy) in [(radius + 16.1, 0.0), (0, radius + 16.1), (30, 30)] {
                XCTAssertNil(map.tapped(at: place(from: middle, dx: dx, dy: dy, zoom: zoom), zoom: zoom, among: nil), "\(dx), \(dy) at \(zoom)")
            }
        }
    }

    func testTheNearestLightWins() {
        let zoom = 6.0
        let right = place(from: middle, dx: 20, dy: 0, zoom: zoom)
        let map = live([(.delayed, [(1, right)]), (.closed, [(2, middle)])])
        XCTAssertEqual(map.tapped(at: place(from: middle, dx: 8, dy: 0, zoom: zoom), zoom: zoom, among: nil)?.index, 2)
        XCTAssertEqual(map.tapped(at: place(from: middle, dx: 12, dy: 0, zoom: zoom), zoom: zoom, among: nil)?.index, 1)
        // Far apart, once nearer: the same tap means one of them alone.
        XCTAssertNil(map.tapped(at: place(from: middle, dx: 0, dy: 40, zoom: zoom), zoom: zoom, among: nil))
    }

    /// Of schools at one place, the one whose light is drawn on top (glow/pack.ts drawRank), then the
    /// first in the directory.
    func testAtOnePlaceTheLightOnTopWins() {
        let map = live([(.earlyDismissal, [(0, middle)]), (.remote, [(1, middle)]), (.delayed, [(2, middle)]), (.closed, [(4, middle), (5, middle)])])
        XCTAssertEqual(map.tapped(at: middle, zoom: 10, among: nil)?.index, 4)
        let without = live([(.earlyDismissal, [(0, middle)]), (.remote, [(1, middle)])])
        XCTAssertEqual(without.tapped(at: middle, zoom: 10, among: nil)?.index, 1)
        // Both lights under the finger: the one on top, though the other's middle is nearer.
        let zoom = 12.0
        let beside = place(from: middle, dx: 6, dy: 0, zoom: zoom)
        let both = live([(.delayed, [(2, middle)]), (.closed, [(4, beside)])])
        XCTAssertEqual(both.tapped(at: middle, zoom: zoom, among: nil)?.index, 4)
    }

    /// A school's dot opens it too, from the zoom the dots are drawn at; a light goes first.
    func testADotIsReachedWhereItIsDrawn() {
        let zoom = 13.0
        let dot = place(from: middle, dx: 30, dy: 0, zoom: zoom)
        let held = points([middle, dot])
        let dark = live([])
        XCTAssertEqual(dark.tapped(at: dot, zoom: zoom, among: held)?.index, 1)
        XCTAssertEqual(dark.tapped(at: dot, zoom: 9, among: held)?.index, 1)
        XCTAssertNil(dark.tapped(at: dot, zoom: 8.9, among: held), "no dot is drawn there")
        XCTAssertNil(dark.tapped(at: dot, zoom: zoom, among: nil), "nor before the places are had")
        let map = live([(.closed, [(0, middle)])])
        // Between the two, nearer the dot's edge: the light, which is in reach.
        XCTAssertEqual(map.tapped(at: place(from: middle, dx: 20, dy: 0, zoom: zoom), zoom: zoom, among: held)?.index, 0)
        // On the dot itself: the dot.
        XCTAssertEqual(map.tapped(at: dot, zoom: zoom, among: held)?.index, 1)
        XCTAssertEqual(map.tapped(at: middle, zoom: zoom, among: held)?.index, 0)
        // Places of another edition of the directory are no school of these lights.
        let other = live([], directory: DirectoryStamp(generatedOn: "2027-01-09", schools: 6, districts: 1))
        XCTAssertNil(other.tapped(at: dot, zoom: zoom, among: held))
    }

    func testTheHomeSchoolsMarker() {
        let zoom = 6.0
        let near = place(from: middle, dx: 5, dy: 0, zoom: zoom)
        let map = live([(.closed, [(1, near)])], home: (2, middle))
        XCTAssertEqual(map.tapped(at: middle, zoom: zoom, among: nil)?.index, 2, "its marker is drawn over every light")
        XCTAssertNil(map.tapped(at: middle, zoom: zoom, among: nil, skipsHome: true), "behind its own page it opens nothing, and no neighbor's card")
        let lit = live([(.closed, [(2, middle)])], home: (2, middle))
        XCTAssertNil(lit.tapped(at: middle, zoom: zoom, among: nil, skipsHome: true), "nor its light, behind its own page")
        XCTAssertNil(lit.tapped(at: middle, zoom: 12, among: points([place(from: middle, dx: 90, dy: 0, zoom: 12), place(from: middle, dx: 90, dy: 0, zoom: 12), middle]), skipsHome: true))
    }

    /// Behind the home school's own page (`skipsHome`) a tap means exactly what it means anywhere
    /// else, but for the home school, which opens nothing: a neighbor, lit or a dot, opens only where its
    /// own mark is the better answer, never from the home school's marker, light or dot.
    func testANeighborOfTheHomeSchoolOpensOnlyByItsOwnMark() {
        let zoom = 12.5
        let edge = MapMarks.radius(MapMarks.chosen, at: zoom)
        let beside = place(from: middle, dx: 30, dy: 0, zoom: zoom)
        let held = points([middle, beside])
        let dark = live([], home: (0, middle))
        let lit = live([(.closed, [(0, middle), (1, beside)])], home: (0, middle))
        for (name, map) in [("dark", dark), ("lit", lit)] {
            func tapped(_ dx: Double) -> Int? {
                return map.tapped(at: place(from: middle, dx: dx, dy: 0, zoom: zoom), zoom: zoom, among: held, skipsHome: true)?.index
            }
            XCTAssertNil(tapped(0), name)
            XCTAssertNil(tapped(edge - 0.5), "\(name): still on the marker, with the neighbor in reach")
            XCTAssertEqual(tapped(30), 1, "\(name): on the neighbor's own mark")
            XCTAssertEqual(tapped(44), 1, "\(name): beyond it, the marker out of reach")
            XCTAssertNil(tapped(-20), "\(name): in reach of the marker alone")
        }
        for dx in stride(from: -40.0, through: 60.0, by: 0.5) {
            for map in [dark, lit] {
                let spot = place(from: middle, dx: dx, dy: 3, zoom: zoom)
                let meant = map.tapped(at: spot, zoom: zoom, among: held)
                XCTAssertEqual(map.tapped(at: spot, zoom: zoom, among: held, skipsHome: true), meant?.index == 0 ? nil : meant, "\(dx)")
            }
        }
    }

    func testNoTapMeansASchoolThatIsNotKnown() {
        XCTAssertNil(MapLive.empty.tapped(at: middle, zoom: 5, among: nil))
        let map = live([(.closed, [(1, middle)])])
        XCTAssertNil(map.tapped(at: MapPlace(lat: Double.nan, lon: -84), zoom: 5, among: nil))
        XCTAssertNil(map.tapped(at: middle, zoom: Double.nan, among: nil))
        XCTAssertTrue(map.areOf(TappedSchool(index: 1, directory: stamp, place: middle)))
        XCTAssertFalse(map.areOf(TappedSchool(index: 1, directory: DirectoryStamp(generatedOn: "2027-01-09", schools: 6, districts: 1), place: middle)))
        XCTAssertTrue(MapLive.empty.areOf(TappedSchool(index: 1, directory: stamp, place: middle)))
    }

    func testAMarksSizeByZoom() {
        XCTAssertEqual(MapMarks.radius(MapMarks.light, at: 0), 0.9)
        XCTAssertEqual(MapMarks.radius(MapMarks.light, at: 3), 1.2, accuracy: 1e-9)
        XCTAssertEqual(MapMarks.radius(MapMarks.light, at: 12), 8.2)
        XCTAssertEqual(MapMarks.radius(MapMarks.light, at: 22), 10.2)
        XCTAssertEqual(MapMarks.radius([], at: 5), 0)
        XCTAssertFalse(MapMarks.drawsDots(at: 8.99))
        XCTAssertTrue(MapMarks.drawsDots(at: 9))
    }

    /// A touch that stops a map still gliding after a drag is no tap.
    func testATouchOnAMovingMapIsNoTap() {
        XCTAssertTrue(MapMarks.wasStill(touched: 5_000, moved: nil))
        XCTAssertTrue(MapMarks.wasStill(touched: 5_000, moved: 4_900))
        XCTAssertFalse(MapMarks.wasStill(touched: 5_000, moved: 4_901))
        XCTAssertFalse(MapMarks.wasStill(touched: 5_000, moved: 5_000))
    }

    // The lights' schools ----------------------------------------------------------------------

    /// Each light carries its school's place in the directory, as the site's lit schools do.
    func testEachLightKnowsItsSchool() throws {
        let family = try MapLightsFamily.read()
        let held = try family.goodPoints()
        for one in family.lights where one.zones == "all" {
            let map = mapLive(MapLiveInput(
                closings: parseClosings(family.files[one.file]), predictions: parsePredictions(family.zones[one.zones] ?? nil),
                points: held, record: nil, zone: Data("America/New_York".utf8), now: one.now, online: true, heldMs: 0
            ))
            XCTAssertEqual(map.lights.flatMap { $0.schools }.sorted(), one.schools)
            for group in map.lights {
                XCTAssertEqual(group.places, group.schools.compactMap { held.place(of: $0) })
                for (place, school) in zip(group.places, group.schools) {
                    let tapped = try XCTUnwrap(map.tapped(at: place, zoom: 15, among: held))
                    XCTAssertEqual(tapped.place, place)
                    XCTAssertTrue(tapped.index == school || held.place(of: tapped.index) == place)
                }
            }
        }
    }

    /// A tap among 100,000 schools finds the one under the finger.
    func testATapAmongAHundredThousandSchools() {
        let count = 100_000
        let whole = DirectoryStamp(generatedOn: "2027-01-10", schools: count, districts: 0)
        var longitudes: [Int32] = []
        var latitudes: [Int32] = []
        for at in 0..<count {
            longitudes.append(Int32(-120_000_000 + at * 400))
            latitudes.append(Int32(30_000_000 + (at % 1000) * 15_000))
        }
        let held = SchoolPoints(directory: whole, longitudes: longitudes, latitudes: latitudes, districts: Array(repeating: -1, count: count))
        let map = live([], directory: whole)
        XCTAssertEqual(held.place(of: 54_321).flatMap { map.tapped(at: $0, zoom: 14, among: held) }?.index, 54_321)
    }

    // The record -------------------------------------------------------------------------------

    /// A school known by its place is in the shard of its 256, and is the row of its place there.
    func testASchoolsShardByItsPlace() throws {
        let many = DirectoryStamp(generatedOn: "2027-01-10", schools: 600, districts: 0)
        let text = "{\"schema_version\":1,\"directory\":{\"generated_on\":\"2027-01-10\",\"schools\":600,\"districts\":0},\"shards\":3,"
            + "\"first_ids\":[\"010000000001\",\"020000000001\",\"A0000001\"],\"files\":[\"0.0123456789.json\",\"1.0123456789.json\",\"2.json\"]}"
        let shards = try XCTUnwrap(SchoolShards.decode(Data(text.utf8)))
        func file(_ index: Int, _ directory: DirectoryStamp) -> String? {
            return shards.file(of: TappedSchool(index: index, directory: directory, place: middle))?.address.lastPathComponent
        }
        XCTAssertEqual(file(0, many), "0.0123456789.json")
        XCTAssertEqual(file(255, many), "0.0123456789.json")
        XCTAssertEqual(file(256, many), "1.0123456789.json")
        XCTAssertEqual(file(599, many), "2.json")
        XCTAssertNil(file(600, many))
        XCTAssertNil(file(-1, many))
        XCTAssertNil(file(0, stamp), "an index of another directory")
        XCTAssertNil(SchoolShards.decode(Data("{}".utf8)))

        let bytes = try FixtureFile.data("tour/tour-map-shard.json")
        let shard = try XCTUnwrap(parseShard(JSONValue.read(bytes)))
        for index in [0, 7, 49] {
            let record = try XCTUnwrap(TappedSchool(index: index, directory: shard.directory, place: middle).record(in: bytes))
            XCTAssertEqual(record.index, index)
            XCTAssertEqual(shard.record(of: record.id), record, "the same row its id finds")
        }
        XCTAssertNil(TappedSchool(index: 50, directory: shard.directory, place: middle).record(in: bytes))
        XCTAssertNil(TappedSchool(index: 0, directory: stamp, place: middle).record(in: bytes))
        XCTAssertNil(TappedSchool(index: 0, directory: shard.directory, place: middle).record(in: Data("[]".utf8)))
    }

    // The card ---------------------------------------------------------------------------------

    /// The card says what My School leads with, for every fixture of the tour.
    func testTheCardSaysWhatMySchoolLeadsWith() throws {
        var kinds: Set<String> = []
        for path in try FixtureFiles.paths(under: "tour") where !path.hasPrefix("tour/tour-map-") {
            let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data(path), viewerZone: nil), path)
            let zone = Data((input.viewerZone ?? "").utf8)
            let card = mapCard(input.record, at: middle, MapCardInput(
                closings: input.closings, predictions: input.predictions, zone: zone, now: input.now, settled: true))
            let page = mySchoolModel(MySchoolInput(
                closings: input.closings, predictions: input.predictions, season: nil, school: input.school, record: input.record,
                schoolZone: toldSchoolZone(input.predictions, record: input.record), viewerZone: input.viewerZone, now: input.now))
            XCTAssertEqual(card.name, page.header?.name, path)
            XCTAssertEqual(card.campus, page.header?.campus, path)
            XCTAssertEqual(card.nextChange, page.nextChange, path)
            switch (card.says, page.lead) {
            case (.posted(let status, let line, let fact, let day), .posted(let shown)):
                XCTAssertEqual(status, shown.status, path)
                XCTAssertEqual(line, shown.spoken, path)
                XCTAssertEqual(fact, shown.fact, path)
                XCTAssertTrue(day.drawnString.hasPrefix(shown.day.drawnString), path)
                kinds.insert("posted")
            case (.posted(_, let line, _, _), .other(let shown)):
                XCTAssertEqual(line, shown.line, path)
                kinds.insert("other")
            case (.chance(let chance, let day), .chance):
                XCTAssertEqual(chance, page.chance, path)
                XCTAssertEqual(day, try AppFormat.dayLine(chance.day), path)
                kinds.insert("chance")
            case (.nothing(let line, let day), .nothing(let shown)):
                XCTAssertEqual(line, shown.line, path)
                XCTAssertEqual(day, shown.day, path)
                kinds.insert("nothing")
            case (.unsaid, .held):
                kinds.insert("unsaid")
            default:
                XCTFail("\(path): the card says \(card.says), My School \(page.lead)")
            }
            // Before the first reads have ended, only what is posted for the day is said.
            let early = mapCard(input.record, at: middle, MapCardInput(
                closings: input.closings, predictions: input.predictions, zone: zone, now: input.now, settled: false))
            if case .posted = page.lead {
                XCTAssertEqual(early, card, path)
            } else {
                XCTAssertEqual(early.says, .loading, path)
            }
        }
        XCTAssertTrue(kinds.isSuperset(of: ["posted", "chance", "nothing", "other"]), "\(kinds)")
    }

    /// The card's words, for a school of the tour's storm: the ones the picture and the UI test read.
    func testTheToursCard() throws {
        let map = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let shown = mapLive(map)
        let place = try XCTUnwrap(map.points?.place(of: 49))
        let tapped = try XCTUnwrap(shown.tapped(at: place, zoom: 2.2911058, among: map.points))
        XCTAssertEqual(tapped.index, 49)
        let record = try XCTUnwrap(tapped.record(in: try FixtureFile.data("tour/tour-map-shard.json")))
        let card = mapCard(record, at: tapped.place, MapCardInput(
            closings: map.closings, predictions: map.predictions, zone: Data("America/New_York".utf8), now: map.now, settled: true))
        XCTAssertEqual(shownTexts(in: card).map { $0.drawnString }, [
            "Synthetic Middle School 49", "Sampleton, IN \u{00B7} Synthetic District One",
            "Delayed start today", "2-hour delay", "Tuesday, January 12",
            "Synthetic Middle School 49", "Sampleton, IN",
        ])
        XCTAssertEqual(card.spoken?.drawnString,
                       "Synthetic Middle School 49 \u{00B7} Sampleton, IN \u{00B7} Synthetic District One \u{00B7} Delayed start today \u{00B7} 2-hour delay \u{00B7} Tuesday, January 12")
        XCTAssertEqual(card.row?.school, HomeSchool(id: "999999000050"))
        XCTAssertEqual(card.row?.spot, place)
        let home = try XCTUnwrap(shown.school)
        XCTAssertEqual(shown.tapped(at: home.place, zoom: 2.2911058, among: map.points)?.index, 0)
    }

    /// What VoiceOver is told of a card as it changes: its words once the name is had, once more where
    /// the day's word comes after the name, and nothing when a card is only renewed.
    func testWhatVoiceOverIsToldOfACard() throws {
        let map = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let tapped = TappedSchool(index: 1, directory: DirectoryStamp(generatedOn: "2027-01-10", schools: 430, districts: 0), place: middle)
        let record = try XCTUnwrap(tapped.record(in: try FixtureFile.data("tour/tour-map-shard.json")))
        func card(_ closings: ClosingsFile?, settled: Bool) -> MapCard {
            return mapCard(record, at: middle, MapCardInput(
                closings: closings, predictions: nil, zone: Data("America/New_York".utf8), now: map.now, settled: settled))
        }
        let waiting = MapCard.waiting(failed: false)
        let named = card(nil, settled: false)
        let known = card(map.closings, settled: true)
        XCTAssertEqual(named.says, .loading)
        XCTAssertNotEqual(known.says, .loading)
        XCTAssertNotEqual(named.spoken, known.spoken)

        // All at once, or the name first and then the day: nothing of either goes unsaid.
        XCTAssertEqual(known.aloud(after: waiting), known.spoken)
        XCTAssertEqual(named.aloud(after: waiting), named.spoken)
        XCTAssertEqual(known.aloud(after: named), known.spoken)
        XCTAssertNotNil(known.spoken)
        // Renewed, the same or with another word of the day; not known any more; not had at all.
        let other = card(nil, settled: true)
        XCTAssertNotEqual(other.says, known.says)
        XCTAssertNil(known.aloud(after: known))
        XCTAssertNil(other.aloud(after: known))
        XCTAssertNil(named.aloud(after: known))
        XCTAssertNil(MapCard.waiting(failed: true).aloud(after: waiting))
        // Where the day turns out to have no word, the name is not said twice.
        let unsaid = MapCard(name: named.name, campus: named.campus, place: named.place, says: .unsaid, row: named.row, nextChange: nil)
        XCTAssertNil(unsaid.aloud(after: named))
    }

    func testACardWithNoRecord() {
        XCTAssertEqual(shownTexts(in: MapCard.waiting(failed: false)), [])
        XCTAssertEqual(MapCard.waiting(failed: false).says, .loading)
        XCTAssertEqual(MapCard.waiting(failed: true).says, .cantReach(ShownText("Snowlight can\u{2019}t reach its data right now.")))
        XCTAssertNil(MapCard.waiting(failed: false).spoken)
        XCTAssertEqual(MapCard.loading, ShownText("Loading"))
        XCTAssertEqual(MapCardOffers(MapCard.waiting(failed: true), in: ChosenSchools()), MapCardOffers(MapCard.waiting(failed: false), in: ChosenSchools()))
        XCTAssertNil(MapCardOffers(MapCard.waiting(failed: false), in: ChosenSchools()).asHome)
    }

    func testTheCloseButtonsWordIsTheSites() throws {
        let copy = try XCTUnwrap(try GoldenFile.family("copy").cases.first)
        XCTAssertEqual(MapCard.close.drawnString, copy.at(["copy", "map", "closePopup"])?.text)
    }

    /// The town in the site's case, and what the school is where it has no district.
    func testTheTownAndTheDistrict() throws {
        func record(city: String?, district: String?, isPrivate: Bool) throws -> SchoolRecord {
            let row: JSONValue = .array([.string("999999000001"), .string("SYNTHETIC SCHOOL"), .number(isPrivate ? 1 : 0), .null, .null, .null,
                                         .null, city.map { .string($0) } ?? .null, .string("NY"), .null, .null, .null, .null, .null, .null, .array([])])
            return try XCTUnwrap(recordOf(row, index: 1, directory: stamp, shown: "Synthetic School", districtShown: district))
        }
        XCTAssertEqual(SchoolLines.townAndDistrict(try record(city: "NORTH SAMPLETON", district: "Synthetic District", isPrivate: false))?.drawnString,
                       "North Sampleton, NY \u{00B7} Synthetic District")
        XCTAssertEqual(SchoolLines.townAndDistrict(try record(city: "Sampleton", district: nil, isPrivate: true))?.drawnString, "Sampleton, NY \u{00B7} Private school")
        XCTAssertEqual(SchoolLines.townAndDistrict(try record(city: nil, district: "Synthetic District", isPrivate: false))?.drawnString, "Synthetic District")
    }

    func testWhatACardOffers() throws {
        let map = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        func card(_ index: Int) throws -> MapCard {
            let tapped = TappedSchool(index: index, directory: DirectoryStamp(generatedOn: "2027-01-10", schools: 430, districts: 0), place: middle)
            let record = try XCTUnwrap(tapped.record(in: try FixtureFile.data("tour/tour-map-shard.json")))
            return mapCard(record, at: middle, MapCardInput(closings: map.closings, predictions: nil, zone: Data(), now: map.now, settled: true))
        }
        func offered(_ index: Int, _ schools: ChosenSchools) throws -> [String] {
            return shownTexts(in: MapCardOffers(try card(index), in: schools)).map { $0.drawnString }
        }
        var schools = ChosenSchools()
        XCTAssertEqual(try offered(1, schools), ["Home school, opens first"], "the first one saved is the home school")
        schools.choose(HomeSchool(id: "999999000001"))
        XCTAssertEqual(try offered(0, schools), ["My School"])
        XCTAssertEqual(try offered(1, schools), ["Home school, opens first", "Add a school"])
        schools.add(HomeSchool(id: "999999000002"))
        XCTAssertEqual(try offered(1, schools), ["Home school, opens first"])
        for number in 3...5 {
            schools.add(HomeSchool(id: "99999900000\(number)"))
        }
        XCTAssertEqual(try offered(9, schools), ["Home school, opens first"], "no room for a sixth")

        // With every saved school lost from the directory Pick is back, over the country's map: a school
        // saved there would be the home school, and My School is not to be opened.
        var lost = ChosenSchools()
        lost.choose(HomeSchool(id: "999999000001"))
        lost.hear(DirectoryWord(lost: HomeSchool(id: "999999000001")))
        XCTAssertTrue(lost.allLost)
        XCTAssertEqual(try offered(1, lost), ["Home school, opens first"])
        XCTAssertEqual(try offered(0, lost), ["Home school, opens first"], "back in the directory, before it is looked for")
        // With another saved that is there, that one is home, and the lost one can be home again.
        lost.add(HomeSchool(id: "999999000002"))
        XCTAssertEqual(try offered(1, lost), ["My School"])
        XCTAssertEqual(try offered(0, lost), ["Home school, opens first"])
        XCTAssertEqual(try offered(2, lost), ["Home school, opens first", "Add a school"])
    }

    // Its place --------------------------------------------------------------------------------

    /// On the smallest phone, the phone of the drawings and both screens of the iPhone Duo, the card
    /// is inside the free room and never over the two round buttons, a pill of two lines included.
    func testTheCardNeverCoversTheButtons() {
        let screens: [(name: String, width: Double, height: Double, top: Double, bottom: Double, trailing: Double, panel: Double?)] = [
            ("the smallest phone", 375, 667, 20, 49, 0, nil),
            ("iPhone 17 Pro", 402, 874, 62, 83, 0, nil),
            ("the closed Duo", 466, 678, 0, 34, 84, nil),
            ("the open Duo", 951, 669, 0, 0, 84, 408),
            ("the open Duo with a foot of its own", 951, 669, 24, 20, 84, 408),
        ]
        for screen in screens {
            for pill in [MapBands.length(.pillHeight), 78] {
                // Where the map's page puts the buttons (Map/MapScreen.swift).
                let start = MapBands.pillTop(safeTop: screen.top) + pill + MapBands.length(.buttonsBelowPill) - MapBands.length(.pillHeight)
                let under = start + 2 * MapBands.length(.button) + MapBands.length(.buttonGap)
                let place = mapCardPlace(windowWidth: screen.width, windowHeight: screen.height, leading: 0, bottom: screen.bottom,
                                         trailing: screen.trailing, panelEnd: screen.panel, under: under)
                XCTAssertGreaterThanOrEqual(place.foot - place.most, under + 12, screen.name)
                XCTAssertLessThanOrEqual(place.foot, screen.height - max(screen.bottom + 12, 24), screen.name)
                XCTAssertGreaterThanOrEqual(place.most, 240, "\(screen.name): room for the card")
                XCTAssertGreaterThanOrEqual(place.leading, (screen.panel ?? 0) + 16, screen.name)
                XCTAssertLessThanOrEqual(place.leading + place.room, screen.width - screen.trailing - 16, screen.name)
                XCTAssertGreaterThanOrEqual(place.width, 340, screen.name)
                XCTAssertLessThanOrEqual(place.width, place.room, screen.name)
            }
        }
        // Behind My School's panel on the open Duo the school's marker stands at the window's middle.
        let behind = mapCardPlace(windowWidth: 951, windowHeight: 669, leading: 0, bottom: 0, trailing: 84, panelEnd: 408, under: 669.0 / 2 + 24)
        XCTAssertGreaterThanOrEqual(behind.most, 240)
        // No room at all is no card, never one of a negative height.
        XCTAssertEqual(mapCardPlace(windowWidth: 300, windowHeight: 100, leading: 0, bottom: 0, trailing: 0, panelEnd: nil, under: 90).most, 0)
    }
}
