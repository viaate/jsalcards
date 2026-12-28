import Foundation
import XCTest
@testable import SnowlightCore

/// The map's limits (Screens/MapView.swift) against the site's own viewLimits and
/// constrainView (web/src/map/basemap/limits.ts), for every case of map-view.json: each
/// window's national view, home view, zoom limits, area box and frame, and the allowed view
/// nearest every view the family gives. The generator rounds every degree and zoom of the
/// site's answers to 1e-7 and every world unit to 1e-10 (MAP_VIEW_DEGREES and MAP_VIEW_WORLD
/// in ios/tools/gen-golden.mjs); the app's answers are rounded the same way here, so the two
/// machines' math libraries may differ in a number's last bit and the answers still match.
final class MapViewTests: XCTestCase {
    func testEveryWindowsLimitsAreTheSites() throws {
        let family = try MapViewFamily.read()
        XCTAssertEqual(family.windows.count, 4, "map-view: the two rows of map-windows.json and the same two with no insets.")
        let differences = Differences()
        for (index, window) in family.windows.enumerated() {
            let answer = MapViewFamily.golden(viewLimits(window.layout))
            if answer != window.limits {
                differences.note("window \(index): the site says \(window.limits), the app \(answer)")
            }
            differences.compared()
        }
        differences.report("map-view windows")
    }

    func testEveryViewIsConstrainedAsTheSiteDoes() throws {
        let family = try MapViewFamily.read()
        let limits = family.windows.map { viewLimits($0.layout) }
        var perWindow = Array(repeating: 0, count: limits.count)
        let differences = Differences()
        for one in family.views {
            guard one.window >= 0, one.window < limits.count else {
                XCTFail("map-view: a view names window \(one.window), which the family does not hold.")
                continue
            }
            perWindow[one.window] += 1
            let answer = MapViewFamily.golden(constrainView(limits[one.window], one.view))
            if answer != one.answer {
                differences.note("window \(one.window), \(one.view): the site says \(one.answer), the app \(answer)")
            }
            differences.compared()
        }
        differences.report("map-view views")
        XCTAssertEqual(perWindow, Array(repeating: 83, count: limits.count), "map-view: 4 zooms by 20 centers and 3 odd views for each window.")
    }

    func testTheHomeViewNearAPlaceIsTheSites() throws {
        let family = try MapViewFamily.read()
        let differences = Differences()
        for one in family.near {
            let window = try XCTUnwrap(family.windows.indices.contains(one.window) ? family.windows[one.window] : nil)
            let answer = MapViewFamily.golden(homeNear(viewLimits(window.layout), one.place))
            if answer != one.home {
                differences.note("window \(one.window), \(one.place): the site opens at \(one.home), the app \(answer)")
            }
            differences.compared()
        }
        differences.report("map-view near")
        XCTAssertEqual(family.near.count, 36, "map-view: nine places for each window.")
    }

    func testAPlaceIsPutWhereItIsAsked() {
        let place = MapPlace(lat: 42, lon: -84)
        let view = viewPlacing(place, dx: -26, dy: -200, zoom: 12)
        let scale = 512 * pow(2.0, 12.0)
        XCTAssertEqual((mercatorXFromLng(place.lon) - mercatorXFromLng(view.lon)) * scale, -26, accuracy: 1e-6)
        XCTAssertEqual((mercatorYFromLat(place.lat) - mercatorYFromLat(view.lat)) * scale, -200, accuracy: 1e-6)
        XCTAssertEqual(view.zoom, 12)
    }
}

/// The family map-view, read: its windows in order, then its views.
struct MapViewFamily {
    /// A "near" case: the window by its place, a place near it, and the site's home view.
    struct Near {
        let window: Int
        let place: MapPlace
        let home: GoldenValue
    }

    /// A "window" case: the window and its insets, and the site's limits for it.
    struct Window {
        let layout: MapLayout
        let limits: GoldenValue
    }

    /// A "view" case: the window by its place, the view, and the site's nearest allowed one.
    struct View {
        let window: Int
        let view: MapView
        let answer: GoldenValue
    }

    /// The generator's rounding: MAP_VIEW_DEGREES and MAP_VIEW_WORLD in ios/tools/gen-golden.mjs.
    static let degreeScale = 1e7
    static let worldScale = 1e10

    var windows: [Window] = []
    var views: [View] = []
    var near: [Near] = []

    static func read() throws -> MapViewFamily {
        let golden = try GoldenFile.family("map-view")
        var read = MapViewFamily()
        for value in golden.cases {
            guard let found = kindOf(value) else {
                XCTFail("map-view: a case this test cannot read: \(value)")
                continue
            }
            let entries = found.entries
            switch found.kind {
            case "window":
                let numbers = entries.dropFirst().prefix(6).compactMap { $0.numeric }
                guard entries.count == 8, numbers.count == 6 else {
                    XCTFail("map-view: a window case this test cannot read: \(value)")
                    continue
                }
                let layout = MapLayout(width: numbers[0], height: numbers[1], top: numbers[2], leading: numbers[3], bottom: numbers[4], trailing: numbers[5])
                read.windows.append(Window(layout: layout, limits: entries[7]))
            case "view":
                guard entries.count == 6,
                      let index = entries[1].numeric.flatMap({ Int(exactly: $0) }),
                      let zoom = inputNumber(entries[2]),
                      let lon = inputNumber(entries[3]),
                      let lat = inputNumber(entries[4])
                else {
                    XCTFail("map-view: a view case this test cannot read: \(value)")
                    continue
                }
                read.views.append(View(window: index, view: MapView(lat: lat, lon: lon, zoom: zoom), answer: entries[5]))
            case "near":
                guard entries.count == 5,
                      let index = entries[1].numeric.flatMap({ Int(exactly: $0) }),
                      let lon = entries[2].numeric,
                      let lat = entries[3].numeric
                else {
                    XCTFail("map-view: a near case this test cannot read: \(value)")
                    continue
                }
                read.near.append(Near(window: index, place: MapPlace(lat: lat, lon: lon), home: entries[4]))
            default:
                XCTFail("map-view: a case of a kind this test does not know: \(found.kind)")
            }
        }
        return read
    }

    /// `Math.round(value * scale) / scale`, as the generator rounds the site's answers: to
    /// the nearest whole number, a half going up.
    static func rounded(_ value: Double, _ scale: Double) -> Double {
        let scaled = value * scale
        let whole = scaled.rounded(.down)
        return (scaled - whole >= 0.5 ? whole + 1 : whole) / scale
    }

    /// A view in the family's encoding: [zoom, lon, lat], rounded.
    static func golden(_ view: MapView) -> GoldenValue {
        return .array([
            .number(rounded(view.zoom, degreeScale)),
            .number(rounded(view.lon, degreeScale)),
            .number(rounded(view.lat, degreeScale)),
        ])
    }

    /// A box in the family's encoding: [x0, y0, x1, y1] in world units, rounded.
    static func golden(world box: MapBox) -> GoldenValue {
        return .array([box.x0, box.y0, box.x1, box.y1].map { GoldenValue.number(rounded($0, worldScale)) })
    }

    /// A box's edges in the family's encoding: [west, south, east, north] in degrees, rounded.
    static func golden(degrees box: MapBox) -> GoldenValue {
        return .array([box.west, box.south, box.east, box.north].map { GoldenValue.number(rounded($0, degreeScale)) })
    }

    /// A window's limits in the family's encoding.
    static func golden(_ limits: ViewLimits) -> GoldenValue {
        return .object([
            "fit": golden(limits.fit),
            "home": golden(limits.home),
            "minZoom": .number(rounded(limits.minZoom, degreeScale)),
            "maxZoom": .number(rounded(limits.maxZoom, degreeScale)),
            "area": golden(world: limits.area),
            "areaDegrees": golden(degrees: limits.area),
            "frame": .array([limits.frame.width, limits.frame.height, limits.frame.dx, limits.frame.dy].map { GoldenValue.number($0) }),
        ])
    }
}
