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
            school: home.map { MapLive.School(id: "999999000001", index: $0.0, place: $0.1, status: nil) },
            directory: directory ?? stamp,
            nextChange: nil
        )
    }

    /// The map of a window.
    private static func model(width: Double, height: Double, top: Double, leading: Double, bottom: Double, trailing: Double) -> MapModel {
        let layout = MapLayout(width: width, height: height, top: top, leading: leading, bottom: bottom, trailing: trailing)
        return mapModel(MapInput(appearance: ResolvedAppearance.light, pairing: Pairing.standard, layout: layout))
    }

    /// The iPhone 17 Pro's Map tab, where a test names no other.
    fileprivate static let phone = MapTapTests.model(width: 402, height: 874, top: 62, leading: 0, bottom: 83, trailing: 0)

    private var phone: MapModel {
        return MapTapTests.phone
    }

    /// The camera a tap zooms to; nil for one that does anything else.
    private func zoomed(_ action: MapTapAction) -> MapView? {
        if case .zoom(let view) = action {
            return view
        }
        return nil
    }

    private func points(_ places: [MapPlace]) -> SchoolPoints {
        return SchoolPoints(
            directory: DirectoryStamp(generatedOn: stamp.generatedOn, schools: stamp.schools, districts: stamp.districts),
            longitudes: places.map { Int32(($0.lon * 1e6).rounded()) },
            latitudes: places.map { Int32(($0.lat * 1e6).rounded()) },
            districts: places.map { _ in 0 }
        )
    }

    // What a tap does -------------------------------------------------------------------------

    /// Every tap of the family `map-tap` does what the site's own `tapAction` says: the marks as big as
    /// the app draws them, on three windows, from the country to the closest zoom.
    func testATapDoesWhatTheSitesDoes() throws {
        let cases = try GoldenFile.family("map-tap").cases.compactMap { kindOf($0) }
        func numbers(_ value: GoldenValue?) -> [Double] {
            return (value?.elements ?? []).compactMap { $0.numeric }
        }
        let marks = try XCTUnwrap(cases.first { $0.kind == "marks" }?.entries)
        XCTAssertEqual((marks[1].elements ?? []).map { numbers($0) }, MapMarks.light.map { [$0.zoom, $0.radius] })
        XCTAssertEqual((marks[2].elements ?? []).map { numbers($0) }, MapMarks.dot.map { [$0.zoom, $0.radius] })
        XCTAssertEqual(marks[3].numeric, MapMarks.reach)
        let windows: [MapModel] = cases.filter { $0.kind == "window" }.map { one in
            let row = one.entries.dropFirst().compactMap { $0.numeric }
            return MapTapTests.model(width: row[0], height: row[1], top: row[2], leading: row[3], bottom: row[4], trailing: row[5])
        }
        XCTAssertEqual(windows.count, 3)
        // The closings file's codes, and the order the lights are drawn in (glow/pack.ts drawRank).
        let codes: [StatusKey] = [.closed, .delayed, .remote, .earlyDismissal]
        var kinds: [String: Int] = [:]
        let differences = Differences()
        for one in cases where one.kind == "tap" {
            let entries = one.entries
            let lights = (entries[5].elements ?? []).map { numbers($0) }
            let dots = (entries[6].elements ?? []).map { numbers($0) }
            let places = lights.map { MapPlace(lat: $0[2], lon: $0[1]) } + dots.map { MapPlace(lat: $0[1], lon: $0[0]) }
            let map = live([.earlyDismissal, .remote, .delayed, .closed].map { status in
                (status, lights.indices.filter { codes[Int(lights[$0][0])] == status }.map { ($0, places[$0]) })
            })
            let window = try XCTUnwrap(entries[1].numeric.map { windows[Int($0)] })
            let zoom = try XCTUnwrap(entries[2].numeric)
            let spot = MapPlace(lat: try XCTUnwrap(entries[4].numeric), lon: try XCTUnwrap(entries[3].numeric))
            let answer: GoldenValue
            switch map.tap(at: spot, zoom: zoom, among: points(places), on: window) {
            case .nothing:
                answer = .null
            case .open(let school):
                answer = .array([.string("open"), .number(Double(school.index))])
            case .zoom(let view):
                answer = .array([.string("zoom")] + (MapViewFamily.golden(view).elements ?? []))
            }
            if answer != entries[7] {
                differences.note("\(entries): the app \(answer)")
            }
            kinds[entries[7].elements?.first?.text ?? "nothing", default: 0] += 1
            differences.compared()
        }
        differences.report("map-tap")
        for kind in ["open", "zoom", "nothing"] {
            XCTAssertGreaterThan(kinds[kind] ?? 0, 50, "\(kind): \(kinds)")
        }
    }

    /// Several schools in reach, none or more than one under the finger: none opens. The map goes to
    /// where they are all in its free part, 48 points from its edges, their middle in its middle.
    func testATapThatCouldMeanSeveralZoomsIn() throws {
        let window = MapTapTests.model(width: 402, height: 874, top: 62, leading: 0, bottom: 83, trailing: 0)
        let left = place(from: middle, dx: -14, dy: -4, zoom: 4)
        let right = place(from: middle, dx: 10, dy: 8, zoom: 4)
        let map = live([(.delayed, [(1, left)]), (.closed, [(2, right)])])
        let view = try XCTUnwrap(zoomed(map.tap(at: middle, zoom: 4, among: nil, on: window)))
        XCTAssertGreaterThanOrEqual(view.zoom, 6)
        let one = pointOf(left, in: view, width: 402, height: 874)
        let other = pointOf(right, in: view, width: 402, height: 874)
        XCTAssertEqual(one.x, 48, accuracy: 1e-6)
        XCTAssertEqual(other.x, 402 - 48, accuracy: 1e-6)
        XCTAssertEqual((one.y + other.y) / 2, (62 + 874 - 83) / 2, accuracy: 1e-6)
        // There the same finger on either opens it.
        XCTAssertEqual(map.tap(at: right, zoom: view.zoom, among: nil, on: window), .open(TappedSchool(index: 2, directory: stamp, place: right)))
    }

    /// One under the finger is meant, whatever else is in reach.
    func testTheOneUnderTheFingerOpens() {
        let zoom = 6.0
        let beside = place(from: middle, dx: 7, dy: 0, zoom: zoom)
        let map = live([(.closed, [(1, beside)]), (.earlyDismissal, [(2, middle)])])
        XCTAssertEqual(map.opened(at: middle, zoom: zoom, among: nil)?.index, 2)
        XCTAssertEqual(map.opened(at: beside, zoom: zoom, among: nil)?.index, 1)
        XCTAssertNotNil(zoomed(map.tap(at: place(from: middle, dx: 3.5, dy: 0, zoom: zoom), zoom: zoom, among: nil, on: phone)))
    }

    /// How far it goes: to zoom 11 at most, by two levels at least, and never past the closest zoom.
    func testHowFarATapZoomsIn() throws {
        func goes(from zoom: Double, apart: Double) -> Double? {
            let map = live([(.closed, [(1, place(from: middle, dx: -apart / 2, dy: 0, zoom: zoom)), (2, place(from: middle, dx: apart / 2, dy: 0, zoom: zoom))])])
            return zoomed(map.tap(at: middle, zoom: zoom, among: nil, on: phone))?.zoom
        }
        XCTAssertEqual(try XCTUnwrap(goes(from: 9, apart: 24)), 11, "a metro's schools stand apart there")
        XCTAssertEqual(try XCTUnwrap(goes(from: 10, apart: 24)), 12, "two levels at least")
        XCTAssertEqual(try XCTUnwrap(goes(from: 14.5, apart: 24)), 16, "the closest zoom")
        XCTAssertEqual(try XCTUnwrap(goes(from: 15.5, apart: 24)), 16, "half a level is still a zoom")
        XCTAssertNil(goes(from: 15.6, apart: 24), "less is none")
        XCTAssertNil(goes(from: 16, apart: 24))
        // Far out, as far as keeps both in the free part of the map, and no farther.
        let far = try XCTUnwrap(goes(from: 3, apart: 30))
        XCTAssertEqual(far, 3 + log2((402.0 / 2 - 48) / 15), accuracy: 1e-9)
    }

    /// Schools no zoom tells apart open the nearest: at one place, or on the closest map.
    func testSchoolsNoZoomTellsApartOpenTheNearest() {
        // 1.9 points apart at zoom 16, and 2.1.
        let near = place(from: middle, dx: 1.9, dy: 0, zoom: 16)
        let far = place(from: middle, dx: 2.1, dy: 0, zoom: 16)
        XCTAssertEqual(live([(.closed, [(1, middle)]), (.delayed, [(2, near)])]).opened(at: middle, zoom: 7, among: nil)?.index, 2, "both under the finger: the one on top")
        XCTAssertNotNil(zoomed(live([(.closed, [(1, middle)]), (.delayed, [(2, far)])]).tap(at: middle, zoom: 7, among: nil, on: phone)))
        // On the closest map the nearest edge, a light's or a dot's.
        let dot = place(from: middle, dx: 13, dy: 0, zoom: 16)
        let light = place(from: middle, dx: -25, dy: 0, zoom: 16)
        let held = points([light, dot])
        let map = live([(.closed, [(0, light)])])
        XCTAssertEqual(map.opened(at: middle, zoom: 16, among: held)?.index, 1)
        XCTAssertEqual(map.opened(at: place(from: middle, dx: -6, dy: 0, zoom: 16), zoom: 16, among: held)?.index, 0)
    }

    /// Beside the open iPhone Duo's panel the schools go to the middle of the map that is left.
    func testATapZoomsIntoTheMapBesideThePanel() throws {
        let window = MapTapTests.model(width: 951, height: 669, top: 24, leading: 408, bottom: 0, trailing: 84)
        let map = live([(.closed, [(1, middle), (2, place(from: middle, dx: 20, dy: 0, zoom: 5))])])
        let view = try XCTUnwrap(zoomed(map.tap(at: place(from: middle, dx: 10, dy: 0, zoom: 5), zoom: 5, among: nil, on: window)))
        let first = pointOf(middle, in: view, width: 951, height: 669)
        XCTAssertEqual(first.x, 408 + 48, accuracy: 1e-6)
        XCTAssertEqual(first.y, (24 + 669) / 2, accuracy: 1e-6)
    }

    /// What a page draws over the map behind a panel moves with it, and is left out where it would not
    /// be whole beside the panel.
    func testWhatIsDrawnOverAZoomedMap() throws {
        let from = MapView(lat: 41, lon: -84, zoom: 12.5)
        let school = place(from: middle, dx: 90, dy: 20, zoom: 12.5)
        let to = viewPlacing(school, dx: 162, dy: 0, zoom: 14.5)
        let zoomed = MapZoomed(from: from, to: to)
        let seen = try XCTUnwrap(zoomed.marker(x: 951.0 / 2 + 90, y: 669.0 / 2 + 20, width: 951, height: 669, leading: 408, trailing: 867))
        XCTAssertEqual(seen.x, 951.0 / 2 + 162, accuracy: 1e-6)
        XCTAssertEqual(seen.y, 669.0 / 2, accuracy: 1e-6)
        let same = try XCTUnwrap(MapZoomed(from: from, to: from).marker(x: 600, y: 300, width: 951, height: 669, leading: 408, trailing: 867))
        XCTAssertEqual(same.x, 600, accuracy: 1e-6)
        XCTAssertEqual(same.y, 300, accuracy: 1e-6)
        // The map's own middle is now four times as far from the school as it was: under the panel.
        XCTAssertNil(zoomed.marker(x: 951.0 / 2, y: 669.0 / 2, width: 951, height: 669, leading: 408, trailing: 867))
        for (x, y) in [(410.0, 300.0), (866, 300), (600, 30), (600, 660)] {
            XCTAssertNil(MapZoomed(from: from, to: from).marker(x: x, y: y, width: 951, height: 669, leading: 408, trailing: 867), "\(x), \(y)")
        }
    }

    // Which school a tap means ---------------------------------------------------------------

    /// The site's reach for a finger: 16 points from the light's edge, at every zoom.
    func testALightIsReachedWithinTheSitesReach() {
        for zoom in [2.3, 5, 8.5, 12, 15] {
            let radius = MapMarks.radius(MapMarks.light, at: zoom)
            let map = live([(.closed, [(3, middle)])])
            for (dx, dy) in [(0.0, 0.0), (radius + 15.9, 0), (0, -(radius + 15.9)), (-10, 10)] {
                let tapped = map.opened(at: place(from: middle, dx: dx, dy: dy, zoom: zoom), zoom: zoom, among: nil)
                XCTAssertEqual(tapped, TappedSchool(index: 3, directory: stamp, place: middle), "\(dx), \(dy) at \(zoom)")
            }
            for (dx, dy) in [(radius + 16.1, 0.0), (0, radius + 16.1), (30, 30)] {
                XCTAssertNil(map.opened(at: place(from: middle, dx: dx, dy: dy, zoom: zoom), zoom: zoom, among: nil), "\(dx), \(dy) at \(zoom)")
            }
        }
    }

    /// Of two lights, the one alone in reach opens; between them the map zooms in.
    func testTheOneLightInReachOpens() {
        let zoom = 6.0
        let right = place(from: middle, dx: 20, dy: 0, zoom: zoom)
        let map = live([(.delayed, [(1, right)]), (.closed, [(2, middle)])])
        XCTAssertEqual(map.opened(at: place(from: middle, dx: 1, dy: 0, zoom: zoom), zoom: zoom, among: nil)?.index, 2)
        XCTAssertEqual(map.opened(at: place(from: middle, dx: 19, dy: 0, zoom: zoom), zoom: zoom, among: nil)?.index, 1)
        for dx in [8.0, 12] {
            XCTAssertNotNil(zoomed(map.tap(at: place(from: middle, dx: dx, dy: 0, zoom: zoom), zoom: zoom, among: nil, on: phone)), "\(dx)")
        }
        // Far apart, once nearer: the same tap means one of them alone.
        XCTAssertNil(map.opened(at: place(from: middle, dx: 0, dy: 40, zoom: zoom), zoom: zoom, among: nil))
    }

    /// Of schools at one place, the one whose light is drawn on top (glow/pack.ts drawRank), then the
    /// first in the directory.
    func testAtOnePlaceTheLightOnTopWins() {
        let map = live([(.earlyDismissal, [(0, middle)]), (.remote, [(1, middle)]), (.delayed, [(2, middle)]), (.closed, [(4, middle), (5, middle)])])
        XCTAssertEqual(map.opened(at: middle, zoom: 10, among: nil)?.index, 4)
        let without = live([(.earlyDismissal, [(0, middle)]), (.remote, [(1, middle)])])
        XCTAssertEqual(without.opened(at: middle, zoom: 10, among: nil)?.index, 1)
        // Both lights under the finger on the closest map: the one on top, though the other's middle is
        // nearer. Farther out a closer look tells them apart.
        let zoom = 16.0
        let beside = place(from: middle, dx: 6, dy: 0, zoom: zoom)
        let both = live([(.delayed, [(2, middle)]), (.closed, [(4, beside)])])
        XCTAssertEqual(both.opened(at: middle, zoom: zoom, among: nil)?.index, 4)
        XCTAssertNotNil(zoomed(both.tap(at: middle, zoom: 12, among: nil, on: phone)))
    }

    /// Over the whole country a school with nothing posted has no dot, and a tap there does nothing, as on the site. One
    /// with something posted answers at every zoom.
    func testAPlainSchoolAnswersNoTapFarOut() {
        let held = points([middle])
        let dark = live([])
        let lit = live([(.delayed, [(0, middle)])])
        for zoom in [2.0, 2.2911058, 2.7, 4, 5, 6, 8.9] {
            XCTAssertNil(dark.opened(at: middle, zoom: zoom, among: held), "zoom \(zoom)")
            XCTAssertEqual(lit.opened(at: middle, zoom: zoom, among: held)?.index, 0, "zoom \(zoom)")
        }
    }

    /// A school's dot opens it too, from zoom 9 on.
    func testADotIsReachedWhereItIsDrawn() {
        let zoom = 13.0
        let dot = place(from: middle, dx: 30, dy: 0, zoom: zoom)
        let held = points([middle, dot])
        let dark = live([])
        XCTAssertEqual(dark.opened(at: dot, zoom: zoom, among: held)?.index, 1)
        XCTAssertEqual(dark.opened(at: dot, zoom: 9, among: held)?.index, 1)
        XCTAssertNil(dark.opened(at: dot, zoom: 8.9, among: held), "no tap means the small faint one there")
        XCTAssertNil(dark.opened(at: dot, zoom: zoom, among: nil), "nor before the places are had")
        let map = live([(.closed, [(0, middle)])])
        // Between the two, with neither under the finger: both could be meant.
        XCTAssertNotNil(zoomed(map.tap(at: place(from: middle, dx: 20, dy: 0, zoom: zoom), zoom: zoom, among: held, on: phone)))
        // On the dot itself: the dot.
        XCTAssertEqual(map.opened(at: dot, zoom: zoom, among: held)?.index, 1)
        XCTAssertEqual(map.opened(at: middle, zoom: zoom, among: held)?.index, 0)
        // Places of another edition of the directory are no school of these lights.
        let other = live([], directory: DirectoryStamp(generatedOn: "2027-01-09", schools: 6, districts: 1))
        XCTAssertNil(other.opened(at: dot, zoom: zoom, among: held))
    }

    func testTheHomeSchoolsMarker() {
        let zoom = 6.0
        let near = place(from: middle, dx: 5, dy: 0, zoom: zoom)
        let map = live([(.closed, [(1, near)])], home: (2, middle))
        XCTAssertEqual(map.opened(at: middle, zoom: zoom, among: nil)?.index, 2, "its marker is drawn over every light")
        XCTAssertNil(map.opened(at: middle, zoom: zoom, among: nil, skipsHome: true), "behind its own page it opens nothing, and no neighbor's card")
        let lit = live([(.closed, [(2, middle)])], home: (2, middle))
        XCTAssertNil(lit.opened(at: middle, zoom: zoom, among: nil, skipsHome: true), "nor its light, behind its own page")
        XCTAssertNil(lit.opened(at: middle, zoom: 12, among: points([place(from: middle, dx: 90, dy: 0, zoom: 12), place(from: middle, dx: 90, dy: 0, zoom: 12), middle]), skipsHome: true))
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
                return map.opened(at: place(from: middle, dx: dx, dy: 0, zoom: zoom), zoom: zoom, among: held, skipsHome: true)?.index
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
                let does = map.tap(at: spot, zoom: zoom, among: held, on: phone)
                var expected = does
                if case .open(let school) = does, school.index == 0 {
                    expected = .nothing
                }
                XCTAssertEqual(map.tap(at: spot, zoom: zoom, among: held, on: phone, skipsHome: true), expected, "\(dx)")
            }
        }
    }

    func testNoTapMeansASchoolThatIsNotKnown() {
        XCTAssertNil(MapLive.empty.opened(at: middle, zoom: 5, among: nil))
        let map = live([(.closed, [(1, middle)])])
        XCTAssertNil(map.opened(at: MapPlace(lat: Double.nan, lon: -84), zoom: 5, among: nil))
        XCTAssertNil(map.opened(at: middle, zoom: Double.nan, among: nil))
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

    /// The second tap of a double is no tap of its own, by the site's limits: under 500 milliseconds
    /// after the first and under 30 points from it.
    func testTheSecondOfADoubleTapIsNoTap() {
        XCTAssertTrue(MapMarks.isSecond(touched: 5_200, before: 5_000, dx: 0, dy: 0))
        XCTAssertTrue(MapMarks.isSecond(touched: 5_499, before: 5_000, dx: -17.9, dy: 24))
        XCTAssertFalse(MapMarks.isSecond(touched: 5_500, before: 5_000, dx: 0, dy: 0))
        XCTAssertFalse(MapMarks.isSecond(touched: 5_200, before: 5_000, dx: 18, dy: -24))
        XCTAssertFalse(MapMarks.isSecond(touched: 4_900, before: 5_000, dx: 0, dy: 0))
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
                    let tapped = try XCTUnwrap(map.opened(at: place, zoom: 15, among: held))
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
        XCTAssertEqual(held.place(of: 54_321).flatMap { map.opened(at: $0, zoom: 14, among: held) }?.index, 54_321)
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
        for path in try FixtureFiles.paths(under: "tour") where !path.hasPrefix("tour/tour-map-") && !path.hasPrefix("tour/tour-friends-") && path != "tour/tour-habits.json" {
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
        let tapped = try XCTUnwrap(shown.opened(at: place, zoom: 2.2911058, among: map.points))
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
        XCTAssertEqual(shown.opened(at: home.place, zoom: 2.2911058, among: map.points)?.index, 0)
    }

    /// The taps UITests/MapTapTests.swift makes on the storm at its home view, on the iPhone 17 Pro: each
    /// does the same a point to any side of where it is made.
    func testTheTapsOfTheUITests() throws {
        let map = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let shown = mapLive(map)
        func does(_ x: Double, _ y: Double, in view: MapView) -> MapTapAction {
            let spot = viewPlacing(MapPlace(lat: view.lat, lon: view.lon), dx: 402 / 2 - x, dy: 874 / 2 - y, zoom: view.zoom)
            return shown.tap(at: MapPlace(lat: spot.lat, lon: spot.lon), zoom: view.zoom, among: nil, on: phone)
        }
        func opened(_ action: MapTapAction) -> Int? {
            if case .open(let school) = action {
                return school.index
            }
            return nil
        }
        // On the light itself, within its own radius: that school, though others are in reach.
        for (dx, dy) in [(0.0, 0.0), (0.8, 0), (-0.8, 0), (0, 0.8), (0, -0.8)] {
            XCTAssertEqual(opened(does(255.6 + dx, 392.5 + dy, in: phone.home)), 49, "\(dx), \(dy)")
            XCTAssertEqual(does(40 + dx, 560 + dy, in: phone.home), .nothing)
        }
        // Between several: the map zooms in, and there the same school is where the second tap is made.
        for (dx, dy) in [(0.0, 0.0), (1, 0), (-1, 0), (0, 1), (0, -1)] {
            let view = try XCTUnwrap(zoomed(does(248 + dx, 384 + dy, in: phone.home)), "\(dx), \(dy)")
            for (ax, ay) in [(0.0, 0.0), (1, 0), (-1, 0), (0, 1), (0, -1)] {
                XCTAssertEqual(opened(does(269.8 + ax, 542 + ay, in: view)), 49, "\(dx), \(dy), then \(ax), \(ay)")
            }
        }
        XCTAssertEqual(does(269.8, 542, in: phone.home), .nothing, "on the country no school is there")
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
        XCTAssertEqual(try offered(1, schools), ["Make this my home school"], "the first one saved is the home school")
        schools.choose(HomeSchool(id: "999999000001"))
        XCTAssertEqual(try offered(0, schools), ["My School"])
        XCTAssertEqual(try offered(1, schools), ["Make this my home school", "Save this school"])
        XCTAssertEqual(ShellModel(appearance: .system, schools: schools).settings.savedSchools?.add, ShownText("Add a school"), "the list keeps its own word")
        schools.add(HomeSchool(id: "999999000002"))
        XCTAssertEqual(try offered(1, schools), ["Make this my home school"])
        for number in 3...5 {
            schools.add(HomeSchool(id: "99999900000\(number)"))
        }
        XCTAssertEqual(try offered(9, schools), ["Make this my home school"], "no room for a sixth")

        // With every saved school lost from the directory Pick is back, over the country's map: a school
        // saved there would be the home school, and My School is not to be opened.
        var lost = ChosenSchools()
        lost.choose(HomeSchool(id: "999999000001"))
        lost.hear(DirectoryWord(lost: HomeSchool(id: "999999000001")))
        XCTAssertTrue(lost.allLost)
        XCTAssertEqual(try offered(1, lost), ["Make this my home school"])
        XCTAssertEqual(try offered(0, lost), ["Make this my home school"], "back in the directory, before it is looked for")
        // With another saved that is there, that one is home, and the lost one can be home again.
        lost.add(HomeSchool(id: "999999000002"))
        XCTAssertEqual(try offered(1, lost), ["My School"])
        XCTAssertEqual(try offered(0, lost), ["Make this my home school"])
        XCTAssertEqual(try offered(2, lost), ["Make this my home school", "Save this school"])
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

private extension MapLive {
    /// The school a tap opens; nil where it does nothing, and a failure where it zooms in.
    func opened(at spot: MapPlace, zoom: Double, among points: SchoolPoints?, skipsHome: Bool = false,
                file: StaticString = #filePath, line: UInt = #line) -> TappedSchool? {
        switch tap(at: spot, zoom: zoom, among: points, on: MapTapTests.phone, skipsHome: skipsHome) {
        case .open(let school):
            return school
        case .zoom(let view):
            XCTFail("the tap zooms in, to \(view)", file: file, line: line)
            return nil
        case .nothing:
            return nil
        }
    }
}

private extension GoldenValue {
    /// A list's values; nil for anything else.
    var elements: [GoldenValue]? {
        if case .array(let values) = self {
            return values
        }
        return nil
    }
}
