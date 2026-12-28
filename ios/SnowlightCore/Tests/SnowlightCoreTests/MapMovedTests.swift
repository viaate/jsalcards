import XCTest
@testable import SnowlightCore

/// The map behind a panel once a hand has moved it (State/MapMoved.swift): the marker over the school's true
/// place at every camera on the way, the moved place kept through windows of other sizes, and the button
/// back clear of the callout. The places are made up; the windows are an iPhone 17 Pro's strip and whole
/// window behind My School, and the open iPhone Duo's.
final class MapMovedTests: XCTestCase {
    private let school = MapPlace(lat: 41.5, lon: -83.25)
    private let strip = MapLayout(width: 402, height: 446, top: 0, leading: 0, bottom: 0, trailing: 0)
    private let whole = MapLayout(width: 402, height: 874, top: 0, leading: 0, bottom: 0, trailing: 0)

    private func model(_ layout: MapLayout) -> MapModel {
        return mapModel(MapInput(appearance: ResolvedAppearance.light, pairing: Pairing.standard, layout: layout))
    }

    private func sight(_ camera: MapView, _ layout: MapLayout) -> MapSight {
        return MapSight(camera: camera, width: layout.width, height: layout.height)
    }

    /// The camera a finger that has gone so far leaves: the map goes with it.
    private func dragged(_ camera: MapView, dx: Double, dy: Double, in layout: MapLayout) -> MapView {
        let place = sight(camera, layout).place(x: layout.width / 2 - dx, y: layout.height / 2 - dy)
        return MapView(lat: place.lat, lon: place.lon, zoom: camera.zoom)
    }

    /// Frame by frame of a drag the marker is as far from its own point as the finger is from where it went down.
    func testTheMarkerGoesWithTheFinger() throws {
        let start = model(strip).placing(school, x: 175, y: 229, columns: Columns.one)
        for step in 0...40 {
            let dx = Double(step) * 5.5
            let dy = Double(step) * -3.25
            let camera = dragged(start, dx: dx, dy: dy, in: strip)
            let marker = try XCTUnwrap(MovedMarker(of: school, on: sight(camera, strip), from: 16, to: 386), "step \(step)")
            XCTAssertEqual(marker.x, 175 + dx, accuracy: 1e-6)
            XCTAssertEqual(marker.y, 229 + dy, accuracy: 1e-6)
        }
    }

    /// While two fingers pinch, the marker goes straight away from the point they hold, by as much as the map grows.
    func testTheMarkerGoesWithAPinch() throws {
        let start = model(strip).placing(school, x: 175, y: 229, columns: Columns.one)
        let held = sight(start, strip).place(x: 100, y: 150)
        for step in 0...30 {
            let zoom = 11 + Double(step) * 0.1 - 1
            let camera = viewPlacing(held, dx: 100 - 201, dy: 150 - 223, zoom: zoom)
            let grown = pow(2, zoom - 11)
            let marker = MovedMarker(of: school, on: sight(camera, strip), from: 16, to: 386)
            if 100 + 75 * grown < 804 && 150 + 79 * grown < 500 {
                XCTAssertEqual(try XCTUnwrap(marker).x, 100 + 75 * grown, accuracy: 1e-6)
                XCTAssertEqual(try XCTUnwrap(marker).y, 150 + 79 * grown, accuracy: 1e-6)
            }
        }
    }

    /// The callout stays in the page's room as long as its marker does, and leaves the map with it.
    func testTheCalloutLeavesWithTheMarker() throws {
        let start = model(strip).placing(school, x: 175, y: 229, columns: Columns.one)
        func marker(dx: Double, dy: Double) -> MovedMarker? {
            return MovedMarker(of: school, on: sight(dragged(start, dx: dx, dy: dy, in: strip), strip), from: 16, to: 386)
        }
        let near = try XCTUnwrap(marker(dx: 40, dy: 0))
        XCTAssertEqual(near.calloutFrom, 16)
        XCTAssertEqual(near.calloutTo, 386)
        XCTAssertTrue(near.isSeen(width: 402, foot: 370))
        let right = try XCTUnwrap(marker(dx: 300, dy: 0))
        XCTAssertEqual(right.calloutTo, 475 + MovedMarker.stem, accuracy: 1e-6)
        XCTAssertEqual(right.calloutFrom, 16)
        XCTAssertFalse(right.isSeen(width: 402, foot: 370))
        let left = try XCTUnwrap(marker(dx: -200, dy: 0))
        XCTAssertEqual(left.calloutFrom, -25 - MovedMarker.stem, accuracy: 1e-6)
        XCTAssertFalse(left.isSeen(width: 402, foot: 370))
        XCTAssertFalse(try XCTUnwrap(marker(dx: 0, dy: 160)).isSeen(width: 402, foot: 370), "under the panel")
        XCTAssertNil(marker(dx: 0, dy: -260), "over the window's top")
        XCTAssertNil(marker(dx: 0, dy: 320), "far under the panel")
        XCTAssertNil(marker(dx: 900, dy: 0))
        XCTAssertNil(MovedMarker(of: MapPlace(lat: Double.nan, lon: 0), on: sight(start, strip), from: 16, to: 386))
    }

    /// The strip over a panel at rest and the whole window once it is let down show one map: every place
    /// stays where it was on the screen. On a page whose marker stands elsewhere, what was under the marker is again.
    func testAMovedMapStaysAsItWasInAnotherWindow() {
        let start = model(strip).placing(school, x: 175, y: 229, columns: Columns.one)
        let camera = dragged(start, dx: 73, dy: -41, in: strip)
        let moved = MapMoved(sight(camera, strip), x: 175, y: 229)
        let again = model(strip).again(moved, x: 175, y: 229)
        XCTAssertEqual(again.lat, camera.lat, accuracy: 1e-9)
        XCTAssertEqual(again.lon, camera.lon, accuracy: 1e-9)
        XCTAssertEqual(again.zoom, camera.zoom)

        let tall = sight(model(whole).again(moved, x: 175, y: 229), whole)
        XCTAssertEqual(tall.point(of: school).x, 175 + 73, accuracy: 1e-6)
        XCTAssertEqual(tall.point(of: school).y, 229 - 41, accuracy: 1e-6)

        let other = sight(model(strip).again(moved, x: 175, y: 190), strip)
        XCTAssertEqual(other.point(of: moved.under).x, 175, accuracy: 1e-6)
        XCTAssertEqual(other.point(of: moved.under).y, 190, accuracy: 1e-6)
        XCTAssertEqual(model(strip).again(moved, x: 175, y: 229), again, "the same word gives the same camera")
    }

    func testAPlaceAndItsPointAreOneAndTheOther() {
        let seen = sight(MapView(lat: 44, lon: -90, zoom: 9.3), whole)
        for (x, y) in [(0.0, 0.0), (402, 874), (13, 700), (-50, 900)] {
            let at = seen.point(of: seen.place(x: x, y: y))
            XCTAssertEqual(at.x, x, accuracy: 1e-6)
            XCTAssertEqual(at.y, y, accuracy: 1e-6)
        }
    }

    /// The hand has the Map tab's limits, but with a school that map does not go to.
    func testTheLimitsAreTheMapTabs() {
        XCTAssertTrue(model(strip).limitsHand(at: school))
        XCTAssertFalse(model(strip).limitsHand(at: MapPlace(lat: 61.25, lon: -150)))
        XCTAssertFalse(model(strip).limitsHand(at: MapPlace(lat: 21.3, lon: -157.8)))
    }

    /// The Map tab opens with the middle of the map behind My School in the middle of its own free room.
    func testTheMapTabOpensAtTheSamePlace() throws {
        let tab = MapLayout(width: 402, height: 874, top: 62, leading: 0, bottom: 83, trailing: 0)
        let view = try XCTUnwrap(model(tab).opening(at: school, zoom: 11))
        let at = pointOf(school, in: view, width: 402, height: 874)
        XCTAssertEqual(at.x, 201, accuracy: 1e-6)
        XCTAssertEqual(at.y, (62 + 791) / 2, accuracy: 1e-6)
        XCTAssertEqual(view.zoom, 11)
        XCTAssertNil(model(tab).opening(at: MapPlace(lat: 61.25, lon: -150), zoom: 11), "where the Map tab does not go")
    }

    /// Wherever the map is moved the button is whole on the map and off the callout: in the drawn places of the
    /// phones, down to the smallest, at the callout's largest size.
    func testTheButtonIsNeverOnTheCallout() {
        // The window's width, what is at its top, and the button's own place over the credit.
        let maps: [(width: Double, top: Double, rest: Double)] = [(402, 62, 328), (440, 62, 380), (375, 20, 195), (375, 20, 185), (951, 24, 627)]
        for (width, top, rest) in maps {
            let leading = width - 16 - 46
            var aside = 0
            for y in stride(from: -60.0, through: rest + 160, by: 1) {
                for x in [-300.0, 20, 175, width - 40, width + 60] {
                    let sight = MapSight(camera: MapView(lat: 41, lon: -84, zoom: 11), width: width, height: rest + 118)
                    guard let marker = MovedMarker(of: sight.place(x: x, y: y), on: sight, from: 16, to: width - 16) else {
                        continue
                    }
                    let back = MapBack(rest: rest, top: top, leading: leading, marker: marker)
                    XCTAssertLessThanOrEqual(back.foot, rest)
                    XCTAssertGreaterThanOrEqual(back.foot - 46, top)
                    let clear = back.foot - 46 >= marker.y - 30 + 7.99 || back.foot <= marker.y - 30 - 56 - 7.99
                    XCTAssertTrue(clear, "\(width) wide, the marker at \(x), \(y): the button's foot at \(back.foot)")
                    aside += back.isAside ? 1 : 0
                }
            }
            XCTAssertGreaterThan(aside, 0, "\(width): the callout sends it up somewhere")
        }
        XCTAssertEqual(MapBack(rest: 328, top: 62, leading: 340, marker: nil), MapBack(rest: 328, top: 62, leading: 340, marker: nil))
        XCTAssertEqual(MapBack(rest: 328, top: 62, leading: 340, marker: nil).foot, 328)
    }

    /// With the map as it opens, or moved a little, the button is in its own place.
    func testTheButtonStandsByThePanelsEdgeAtFirst() throws {
        let start = model(strip).placing(school, x: 175, y: 229, columns: Columns.one)
        let marker = try XCTUnwrap(MovedMarker(of: school, on: sight(dragged(start, dx: 20, dy: -10, in: strip), strip), from: 16, to: 386))
        let back = MapBack(rest: 328, top: 62, leading: 340, marker: marker)
        XCTAssertEqual(back.foot, 328)
        XCTAssertFalse(back.isAside)
    }
}
