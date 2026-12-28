import Foundation

// How big a school's mark on the map is, and how far from it a finger may be and still mean it:
// what a tap on the map is judged by (Screens/MapTap.swift).
//
// The reach is the site's for a finger (web/src/map/school-taps.ts `HIT_RADIUS.touch`), measured
// from the mark's edge as there. The marks' own sizes are the ones the app's styles draw, by the
// map's zoom (ios/tools/export-style.mjs row 6, the pale look's, and the site's own school dots),
// which `export-style.mjs --check` holds these tables to.

/// The marks a school may have on the map.
public enum MapMarks {
    /// How far from a mark's edge a finger still reaches it, in points.
    static let reach = 16.0
    /// How long the map must have stood still before a touch may be a tap, in milliseconds: one that
    /// stops the map while it still glides after a drag is the end of the drag.
    static let stillFor: Int64 = 100
    /// A touch this soon after the last tap's, in milliseconds, and this near it, in points, is the second
    /// of a double tap: the site's own limits (school-taps.ts `DOUBLE_TAP_MS`, `DOUBLE_TAP_PX`).
    static let doubleFor: Int64 = 500
    static let doubleWithin = 30.0

    /// A light's radius by zoom, its white ring in it.
    static let light: [(zoom: Double, radius: Double)] = [(2, 0.9), (4, 1.5), (6, 2.6), (8, 4.7), (9, 5.625), (12, 8.2), (16, 10.2)]
    /// The chosen school's marker, its ring in it.
    static let chosen: [(zoom: Double, radius: Double)] = [(2, 6), (6, 7.4), (12, 11)]
    /// A school's own dot, drawn from zoom 9 on.
    static let dot: [(zoom: Double, radius: Double)] = [(9, 1.7), (10, 2.4), (11, 2.7), (12, 2.9), (13, 3.1), (15, 4.5), (17, 6)]

    /// A mark's radius at a zoom: straight between two stops, and an end stop's beyond it, as the
    /// styles' own `interpolate`.
    static func radius(_ stops: [(zoom: Double, radius: Double)], at zoom: Double) -> Double {
        guard let first = stops.first, let last = stops.last else {
            return 0
        }
        if zoom <= first.zoom {
            return first.radius
        }
        for (low, high) in zip(stops, stops.dropFirst()) where zoom <= high.zoom {
            return low.radius + (high.radius - low.radius) * (zoom - low.zoom) / (high.zoom - low.zoom)
        }
        return last.radius
    }

    /// Whether a tap can mean a dot at a zoom.
    static func drawsDots(at zoom: Double) -> Bool {
        return zoom >= (dot.first?.zoom ?? Double.infinity)
    }

    /// Whether a touch that began at `touched` found the map still: it last moved at `moved`, or
    /// never. Both on the phone's clock that only moves forward, in milliseconds.
    public static func wasStill(touched: Int64, moved: Int64?) -> Bool {
        guard let last = moved else {
            return true
        }
        return touched - last >= stillFor
    }

    /// Whether a tap is the second of a double, which means nothing of its own: the first has done what
    /// it does, and the map under the finger may be another (the site's `secondOf`). Its touch began at
    /// `touched` and the last tap's at `before`, on the same clock; `dx` and `dy` are from there to here.
    public static func isSecond(touched: Int64, before: Int64, dx: Double, dy: Double) -> Bool {
        let since = touched - before
        return since >= 0 && since < doubleFor && (dx * dx + dy * dy).squareRoot() < doubleWithin
    }
}
