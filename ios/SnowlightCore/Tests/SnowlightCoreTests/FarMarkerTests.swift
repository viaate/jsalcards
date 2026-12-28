import XCTest
@testable import SnowlightCore

/// The school's marker on a map taken far out (the kit's Map/MapCarried.swift).
final class FarMarkerTests: XCTestCase {
    /// Near by it is what the draft draws, to the last layer; and where no zoom is known.
    func testNearByNothingChanges() {
        for zoom in [9, 9.5, 11, 14, 22, Double.nan, Double.infinity] {
            let far = FarMarker(zoom: zoom)
            XCTAssertEqual(far, FarMarker.near, "\(zoom)")
            XCTAssertEqual(far.dot(16), 16)
            XCTAssertEqual(far.gauge(34), 34)
            XCTAssertEqual(far.stemEnd(11.5), 11.5)
            for look in [ResolvedAppearance.light, .dark] {
                XCTAssertEqual(far.layers(Shadows.closedMarker(in: look)), Shadows.closedMarker(in: look))
            }
        }
    }

    /// Over the country: a dot of 9 in a ring of 2, no disc, no glow, in both looks and for every marker.
    func testFarOutItIsASmallDot() {
        for zoom in [5, 4, 2.5, 0] {
            let far = FarMarker(zoom: zoom)
            XCTAssertEqual(far.dot(16), 9)
            XCTAssertEqual(far.dot(12), 9)
            XCTAssertEqual(far.gauge(34), 13)
            XCTAssertEqual(far.gaugeSeen, 0)
            XCTAssertEqual(far.name, 0)
            for look in [ResolvedAppearance.light, .dark] {
                for near in [Shadows.closedMarker(in: look), Shadows.statusMarker(.delayed, in: look).layers, Shadows.unlitMarker(in: look).layers] {
                    let layers = far.layers(near)
                    XCTAssertEqual(layers.count, near.count)
                    XCTAssertEqual(layers[0].spread, 2)
                    XCTAssertEqual(layers[0].color, near[0].color)
                    for layer in layers.dropFirst() where layer.y == 0 {
                        XCTAssertEqual(layer.color.alpha, 0)
                    }
                    for layer in layers where layer.y != 0 {
                        XCTAssertLessThanOrEqual(layer.y + layer.spread + layer.blur, 6)
                    }
                }
            }
        }
    }

    /// Between them it goes evenly, never by a jump, and the same way out as in.
    func testItShrinksEvenly() {
        var last = FarMarker(zoom: 9.2)
        for step in 1...460 {
            let next = FarMarker(zoom: 9.2 - Double(step) / 100)
            XCTAssertLessThanOrEqual(next.dot(16), last.dot(16))
            XCTAssertLessThan(last.dot(16) - next.dot(16), 0.1)
            XCTAssertLessThan(last.gauge(34) - next.gauge(34), 0.3)
            XCTAssertLessThanOrEqual(next.name, last.name)
            XCTAssertLessThanOrEqual(last.name - next.name, 0.026)
            last = next
        }
        XCTAssertEqual(FarMarker(zoom: 7).dot(16), 12.5)
    }

    /// The name is whole to zoom 7 and gone below 6.5.
    func testTheNameLeavesFarOut() {
        XCTAssertEqual(FarMarker(zoom: 7).name, 1)
        XCTAssertEqual(FarMarker(zoom: 6.75).name, 0.5)
        XCTAssertEqual(FarMarker(zoom: 6.5).name, 0)
    }
}
