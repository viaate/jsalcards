import XCTest
@testable import SnowlightCore

/// My School's map stands in a strip behind the page and in the whole window once the panel is let down. The window's
/// camera is reckoned anew in the turn the map grows, so that no place on it moves on the screen (the usual phone,
/// 402 by 874, safe area 62 to 791; the strip at each of the page's three rests).
final class MapGrowsTests: XCTestCase {
    private let school = MapPlace(lat: 41.5, lon: -83.25)
    private let whole = MapLayout(width: 402, height: 874, top: 62, leading: 0, bottom: 83, trailing: 0)

    /// The strip behind the page at each rest, and where the school stands in it.
    private func strips() throws -> [(layout: MapLayout, x: Double, y: Double)] {
        return try [MySchoolModel.PanelRest.statusOnly, .chance, .details].map { rest in
            let place = try XCTUnwrap(panelPlace(shape: .bottomBar, rest: rest, windowHeight: 874, bottomInset: 83, safeWidth: 402))
            let foot = try XCTUnwrap(place.mapFoot(shape: .bottomBar, isFree: false))
            return (MapLayout(width: 402, height: foot, top: 0, leading: 0, bottom: 0, trailing: 0), place.markerX, place.markerY)
        }
    }

    private func model(_ layout: MapLayout) -> MapModel {
        return mapModel(MapInput(appearance: ResolvedAppearance.light, pairing: Pairing.standard, layout: layout))
    }

    private func sight(_ camera: MapView, _ layout: MapLayout) -> MapSight {
        return MapSight(camera: camera, width: layout.width, height: layout.height)
    }

    /// The two cameras show the same places at the same points, at the same zoom, all over the strip.
    private func same(_ strip: MapView, in layout: MapLayout, _ grown: MapView, _ what: String, line: UInt = #line) {
        XCTAssertEqual(strip.zoom, grown.zoom, what, line: line)
        for x in [0.0, 175, 402] {
            for y in [0, layout.height / 2, layout.height] {
                let place = sight(strip, layout).place(x: x, y: y)
                let point = sight(grown, whole).point(of: place)
                XCTAssertEqual(point.x, x, accuracy: 0.01, what, line: line)
                XCTAssertEqual(point.y, y, accuracy: 0.01, what, line: line)
            }
        }
    }

    func testTheMapStandsTheSameWhenItGrows() throws {
        for (layout, x, y) in try strips() {
            let what = "a strip \(layout.height) high"
            let before = model(layout).placing(school, x: x, y: y, columns: Columns.one)
            let after = model(whole).placing(school, x: x, y: y, columns: Columns.one)
            same(before, in: layout, after, what)
            let point = sight(after, whole).point(of: school)
            XCTAssertEqual(point.x, x, accuracy: 0.01, what)
            XCTAssertEqual(point.y, y, accuracy: 0.01, what)
            // The strip's own camera, kept as the map grows, would let the school fall by half of what it grew.
            XCTAssertEqual(sight(before, whole).point(of: school).y - y, (874 - layout.height) / 2, accuracy: 0.01, what)
        }
    }

    /// The same for a map a finger or two have moved: what stood at the school's point stands there still.
    func testAMovedMapStandsTheSameWhenItGrows() throws {
        for (layout, x, y) in try strips() {
            let home = model(layout).placing(school, x: x, y: y, columns: Columns.one)
            for (dx, dy, zoom) in [(60.0, -45.0, 0.0), (-150, 80, -0.7), (0, 12, 1.4)] {
                let what = "a strip \(layout.height) high, moved by \(dx), \(dy) and \(zoom)"
                let centre = sight(home, layout).place(x: layout.width / 2 - dx, y: layout.height / 2 - dy)
                let hand = MapView(lat: centre.lat, lon: centre.lon, zoom: home.zoom + zoom)
                let moved = MapMoved(sight(hand, layout), x: x, y: y)
                same(model(layout).again(moved, x: x, y: y), in: layout, model(whole).again(moved, x: x, y: y), what)
            }
        }
    }
}
