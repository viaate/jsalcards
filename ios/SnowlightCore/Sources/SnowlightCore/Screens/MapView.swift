// Where the map opens, and how far it zooms out and pans (M3 SPEC r6 2.5): a port of the
// site's viewLimits and constrainView (web/src/map/basemap/limits.ts), with what they read:
// the Web Mercator math (web/src/map/glow/mercator.ts), the bounds (map/basemap/bounds.ts)
// and the bounds and land map of the bundled US lines (map/basemap/us-geo.ts, us-reach.ts).
//
// Everything is plain math on Web Mercator world units (0..1 across the world, y growing
// southward, as MapLibre uses), in the site's order of operations. MapLibre draws 512-point
// tiles for vector sources, as MapLibre GL JS draws 512-pixel ones, so a point here is the
// site's CSS pixel and the zooms are the same. The site's viewLimits also takes a place near
// the viewer, whose area a phone opens at; the app reads no place (M4's), so this is the
// site's call with none, its default, where the home view is the national view.
//
// The golden family `map-view` (ios/tools/gen-golden.mjs) holds the site's answers for each
// window of ios/tools/map-windows.json and for the same windows with no insets, and
// MapViewTests holds this port to them. The site's bounds and land map are the block that
// gen-golden.mjs writes at the end of this file; the rest is written by hand.

import Foundation

/// A map view: the center in degrees and the zoom level (the site's `MapView`, bounds.ts).
public struct MapView: Equatable, Hashable, Sendable {
    public let lat: Double
    public let lon: Double
    public let zoom: Double

    public init(lat: Double, lon: Double, zoom: Double) {
        self.lat = lat
        self.lon = lon
        self.zoom = zoom
    }
}

/// A rectangle in Web Mercator world units: its north-west corner (x0, y0) and its
/// south-east corner (x1, y1) (the site's `Box`, limits.ts).
public struct MapBox: Equatable, Sendable {
    public let x0: Double
    public let y0: Double
    public let x1: Double
    public let y1: Double

    /// The box's west edge, in degrees.
    public var west: Double {
        return lngFromMercatorX(x0)
    }

    /// The box's south edge, in degrees.
    public var south: Double {
        return latFromMercatorY(y1)
    }

    /// The box's east edge, in degrees.
    public var east: Double {
        return lngFromMercatorX(x1)
    }

    /// The box's north edge, in degrees.
    public var north: Double {
        return latFromMercatorY(y0)
    }
}

/// The window a map is laid out in and the insets of the frame the national view fits
/// into, in points: a row of ios/tools/map-windows.json. The leading inset is the site's
/// left and the trailing inset its right.
public struct MapLayout: Equatable, Sendable {
    public let width: Double
    public let height: Double
    public let top: Double
    public let leading: Double
    public let bottom: Double
    public let trailing: Double

    public init(width: Double, height: Double, top: Double, leading: Double, bottom: Double, trailing: Double) {
        self.width = width
        self.height = height
        self.top = top
        self.leading = leading
        self.bottom = bottom
        self.trailing = trailing
    }
}

/// How far the map zooms out and in.
public struct ZoomLimits: Equatable, Sendable {
    /// The widest zoom: ZOOM_SLACK below the national view.
    public let minZoom: Double
    /// Street level.
    public let maxZoom: Double
}

/// The frame, in points: its size, and how far its center sits right of and below the
/// window's. A frame with no area is the whole window.
struct MapFrame: Equatable, Sendable {
    let width: Double
    let height: Double
    let dx: Double
    let dy: Double
}

/// The limits for one window (the site's `ViewLimits`). Recomputed whenever the window or
/// its insets change.
struct ViewLimits: Equatable, Sendable {
    /// The window, in points.
    let width: Double
    let height: Double
    /// The national view: the continental US fitted into the frame.
    let fit: MapView
    /// Where the map opens and goes back to: here the national view itself. Always allowed.
    let home: MapView
    let minZoom: Double
    let maxZoom: Double
    /// The rectangle the window stays inside, in world units.
    let area: MapBox
    let frame: MapFrame
}

// The site's constants (limits.ts, bounds.ts, mercator.ts).

/// Zoom levels the map zooms out past the national view, at most (`ZOOM_SLACK`).
private let zoomSlack = 0.3
/// How much larger than the window at the widest zoom the area it pans in is (`VIEW_MARGIN`).
private let viewMargin = 0.1
/// Share of a half frame a coast or border can move past the frame's center (`LEASH`).
private let leash = 0.5
/// MapLibre's tiles are 512: the world is 512 * 2^zoom wide (`TILE_SIZE`).
let tileSize = 512.0
/// MapLibre refuses a minimum zoom below this (`MAPLIBRE_MIN_ZOOM`).
private let mapLibreMinZoom = -2.0
/// World units a position can sit past a limit and still count as inside (`EPSILON`).
private let epsilon = 1e-12
/// Degrees the center can always stray from the land map (`SHORE_SLACK`).
private let shoreSlack = 0.04
/// Street level: the map never zooms in further (`MAX_ZOOM`, bounds.ts).
private let maxZoomBound = 16.0
/// The lowest zoom any view can have (`MIN_ZOOM`, bounds.ts).
private let minZoomBound = 1.0
/// Degrees the center of the map can stray past the continental US at most (`CENTER_MARGIN`, bounds.ts).
private let centerMargin = 3.0
/// Latitude at which Web Mercator is clipped, in degrees (`MAX_MERCATOR_LATITUDE`, mercator.ts).
private let maxMercatorLatitude = 85.051129

// Web Mercator in MapLibre's convention (mercator.ts).

func mercatorXFromLng(_ lng: Double) -> Double {
    return (180 + lng) / 360
}

func mercatorYFromLat(_ lat: Double) -> Double {
    let clamped = min(max(lat, -maxMercatorLatitude), maxMercatorLatitude)
    let phi = (clamped * Double.pi) / 180
    let stretched: Double = log(tan(Double.pi / 4 + phi / 2))
    return (180 - (180 / Double.pi) * stretched) / 360
}

func lngFromMercatorX(_ x: Double) -> Double {
    return x * 360 - 180
}

func latFromMercatorY(_ y: Double) -> Double {
    let y2 = 180 - y * 360
    let turned: Double = atan(exp((y2 * Double.pi) / 180))
    return (360 / Double.pi) * turned - 90
}

private func clamp(_ value: Double, _ low: Double, _ high: Double) -> Double {
    return min(high, max(low, value))
}

/// West, south, east, north in degrees, as a box in world units (the site's `boxOf`).
private func boxOf(_ bounds: [Double]) -> MapBox {
    guard bounds.count == 4 else {
        return MapBox(x0: 0, y0: 0, x1: 0, y1: 0)
    }
    return MapBox(
        x0: mercatorXFromLng(bounds[0]),
        y0: mercatorYFromLat(bounds[3]),
        x1: mercatorXFromLng(bounds[2]),
        y1: mercatorYFromLat(bounds[1])
    )
}

/// What the site works out once, when its module loads: the boxes and the land map in world
/// units.
private enum MapGround {
    /// The continental US (`US_BOX`).
    static let usBox: MapBox = boxOf(MapGeography.usBounds)

    /// The box the center of the map stays in (`CENTER_BOUNDS`, bounds.ts): the US bounds
    /// grown by CENTER_MARGIN and rounded out to whole degrees, west, south, east, north.
    static let centerBounds: [Double] = MapGround.makeCenterBounds()

    /// `CENTER_BOX`.
    static let centerBox: MapBox = boxOf(MapGround.centerBounds)

    /// The land map as rectangles in world units, one per piece of land in each band of
    /// latitude: x0, y0, x1, y1 (north-west and south-east corners) in turn (`LAND`).
    static let land: [Double] = MapGround.makeLand()

    /// SHORE_SLACK in world units, the same across and down (`SLACK`).
    static let slack: Double = shoreSlack / 360

    private static func makeCenterBounds() -> [Double] {
        let bounds = MapGeography.usBounds
        guard bounds.count == 4 else {
            return [0, 0, 0, 0]
        }
        return [
            (bounds[0] - centerMargin).rounded(.down),
            (bounds[1] - centerMargin).rounded(.down),
            (bounds[2] + centerMargin).rounded(.up),
            (bounds[3] + centerMargin).rounded(.up),
        ]
    }

    private static func makeLand() -> [Double] {
        var corners: [Double] = []
        for run in MapGeography.usLandRuns {
            var i = 0
            while i + 3 < run.count {
                corners.append(mercatorXFromLng(run[i]))
                corners.append(mercatorYFromLat(run[i + 3]))
                corners.append(mercatorXFromLng(run[i + 1]))
                corners.append(mercatorYFromLat(run[i + 2]))
                i += 4
            }
        }
        return corners
    }
}

/// The limits for a window whose national view fits the US inside its insets, with no place
/// near (the site's `viewLimits(size, insets)`). A frame with no area falls back to the whole
/// window.
func viewLimits(_ layout: MapLayout) -> ViewLimits {
    let width = layout.width.isFinite ? max(0, layout.width) : 0
    let height = layout.height.isFinite ? max(0, layout.height) : 0
    var innerWidth = width - layout.leading - layout.trailing
    var innerHeight = height - layout.top - layout.bottom
    var offsetX = (layout.leading - layout.trailing) / 2
    var offsetY = (layout.top - layout.bottom) / 2
    if !(innerWidth > 0 && innerHeight > 0) {
        innerWidth = width
        innerHeight = height
        offsetX = 0
        offsetY = 0
    }
    let usBox = MapGround.usBox
    let fitScale: Double
    if innerWidth > 0 && innerHeight > 0 {
        fitScale = min(innerWidth / (usBox.x1 - usBox.x0), innerHeight / (usBox.y1 - usBox.y0))
    } else {
        fitScale = tileSize * pow(2, minZoomBound)
    }
    let fitZoom = clamp(log2(fitScale / tileSize), mapLibreMinZoom, maxZoomBound)
    // The same center MapLibre's fitBounds gives: the middle of the US, moved by half the
    // difference between opposite insets.
    let scale = tileSize * pow(2, fitZoom)
    let fitX = (usBox.x0 + usBox.x1) / 2 - offsetX / scale
    let fitY = (usBox.y0 + usBox.y1) / 2 - offsetY / scale
    // Tiny windows fit the US below MIN_ZOOM; they keep their fit, with no slack below it.
    let minZoom = clamp(max(fitZoom - zoomSlack, min(fitZoom, minZoomBound)), mapLibreMinZoom, fitZoom)
    let widest = tileSize * pow(2, minZoom)
    let halfWidth = (width / 2 / widest) * (1 + viewMargin)
    let halfHeight = (height / 2 / widest) * (1 + viewMargin)
    let fit = MapView(lat: latFromMercatorY(fitY), lon: lngFromMercatorX(fitX), zoom: fitZoom)
    return ViewLimits(
        width: width,
        height: height,
        fit: fit,
        home: fit,
        minZoom: minZoom,
        maxZoom: maxZoomBound,
        area: MapBox(x0: fitX - halfWidth, y0: fitY - halfHeight, x1: fitX + halfWidth, y1: fitY + halfHeight),
        frame: MapFrame(width: innerWidth, height: innerHeight, dx: offsetX, dy: offsetY)
    )
}

/// The zoom the map opens at over a person's own area: a metro (`NEARBY_ZOOM`).
private let nearbyZoom = 10.0
/// Degrees off the land map a place can be and still have its area shown (`NEARBY_SLACK`).
private let nearbySlack = 0.25

/// Whether a place is on the continental US as the land map has it, or within a quarter degree
/// of it (the site's `nearUs`).
func nearUs(_ place: MapPlace) -> Bool {
    guard place.lat.isFinite, place.lon.isFinite else {
        return false
    }
    for run in MapGeography.usLandRuns {
        var i = 0
        while i + 3 < run.count {
            if place.lon >= run[i] - nearbySlack && place.lon <= run[i + 1] + nearbySlack
                && place.lat >= run[i + 2] - nearbySlack && place.lat <= run[i + 3] + nearbySlack {
                return true
            }
            i += 4
        }
    }
    return false
}

/// The view with a place at a point of the window (from its center, in points), at a zoom.
func viewPlacing(_ place: MapPlace, dx: Double, dy: Double, zoom: Double) -> MapView {
    let scale = tileSize * pow(2, zoom)
    return MapView(
        lat: latFromMercatorY(mercatorYFromLat(place.lat) - dy / scale),
        lon: lngFromMercatorX(mercatorXFromLng(place.lon) - dx / scale),
        zoom: zoom
    )
}

/// Where a place is in a window that shows a view, in points from the window's top leading corner:
/// `viewPlacing` the other way round.
func pointOf(_ place: MapPlace, in view: MapView, width: Double, height: Double) -> (x: Double, y: Double) {
    let scale = tileSize * pow(2, view.zoom)
    return (
        x: width / 2 + (mercatorXFromLng(place.lon) - mercatorXFromLng(view.lon)) * scale,
        y: height / 2 + (mercatorYFromLat(place.lat) - mercatorYFromLat(view.lat)) * scale
    )
}

/// Whether a view has the continental US inside the frame the national view fits it in, each side at most
/// `slack` points past it.
func holdsCountry(_ limits: ViewLimits, _ view: MapView, slack: Double) -> Bool {
    let scale = tileSize * pow(2, view.zoom)
    let x = mercatorXFromLng(view.lon)
    let y = mercatorYFromLat(view.lat)
    guard scale.isFinite, x.isFinite, y.isFinite else {
        return false
    }
    let box = MapGround.usBox
    let frame = limits.frame
    // Each from the window's middle, in points.
    return (box.x0 - x) * scale >= frame.dx - frame.width / 2 - slack
        && (box.x1 - x) * scale <= frame.dx + frame.width / 2 + slack
        && (box.y0 - y) * scale >= frame.dy - frame.height / 2 - slack
        && (box.y1 - y) * scale <= frame.dy + frame.height / 2 + slack
}

/// The home view with a place near (the site's `viewLimits` with `near`): the area around it,
/// centered in the frame, when it is on the continental US, else the national view.
func homeNear(_ limits: ViewLimits, _ place: MapPlace) -> MapView {
    guard nearUs(place) else {
        return limits.home
    }
    let view = viewPlacing(place, dx: limits.frame.dx, dy: limits.frame.dy, zoom: nearbyZoom)
    return constrainView(limits, view)
}

/// The allowed view nearest `view` under `limits` (the site's `constrainView`). A view
/// already allowed comes back exactly as given; anything else comes back at the nearest zoom
/// the limits allow and, at that zoom, the nearest allowed center.
///
/// At one zoom the frame's center is allowed inside any piece of land grown by the leash,
/// cut to the box that keeps the window in the area and the center in CENTER_BOUNDS. Being
/// the nearest point of those rectangles, a view pushed against an edge slides along it.
func constrainView(_ limits: ViewLimits, _ view: MapView) -> MapView {
    let zoom = clamp(view.zoom.isFinite ? view.zoom : limits.fit.zoom, limits.minZoom, limits.maxZoom)
    if !view.lat.isFinite || !view.lon.isFinite {
        return MapView(lat: limits.fit.lat, lon: limits.fit.lon, zoom: zoom)
    }
    let x = mercatorXFromLng(view.lon)
    let y = mercatorYFromLat(view.lat)
    let scale = tileSize * pow(2, zoom)
    let halfWidth = limits.width / 2 / scale
    let halfHeight = limits.height / 2 / scale
    let area = limits.area
    let frame = limits.frame
    let leashX = max((leash * frame.width) / 2 / scale, MapGround.slack)
    let leashY = max((leash * frame.height) / 2 / scale, MapGround.slack)
    // The window's center that puts the frame's center on a point is that far back from it.
    let shiftX = frame.dx / scale
    let shiftY = frame.dy / scale
    let centerBox = MapGround.centerBox
    let boxX0 = max(area.x0 + halfWidth, centerBox.x0)
    let boxX1 = min(area.x1 - halfWidth, centerBox.x1)
    let boxY0 = max(area.y0 + halfHeight, centerBox.y0)
    let boxY1 = min(area.y1 - halfHeight, centerBox.y1)
    var nearest = Double.infinity
    var nearestX = mercatorXFromLng(limits.fit.lon)
    var nearestY = mercatorYFromLat(limits.fit.lat)
    let land = MapGround.land
    var i = 0
    while i + 3 < land.count {
        let x0 = max(land[i] - leashX - shiftX, boxX0)
        let x1 = min(land[i + 2] + leashX - shiftX, boxX1)
        let y0 = max(land[i + 1] - leashY - shiftY, boxY0)
        let y1 = min(land[i + 3] + leashY - shiftY, boxY1)
        i += 4
        if x0 > x1 || y0 > y1 {
            continue
        }
        let cx = x < x0 ? x0 : (x > x1 ? x1 : x)
        let cy = y < y0 ? y0 : (y > y1 ? y1 : y)
        let distance = (cx - x) * (cx - x) + (cy - y) * (cy - y)
        if distance <= epsilon * epsilon {
            return MapView(lat: view.lat, lon: view.lon, zoom: zoom)
        }
        if distance < nearest {
            nearest = distance
            nearestX = cx
            nearestY = cy
        }
    }
    // With no rectangle at all (never at a zoom the limits allow, since the national view's
    // center is over land and inside the box), it holds that center. Snapped into
    // CENTER_BOUNDS in degrees, which the round trip through world units can miss by a hair.
    let bounds = MapGround.centerBounds
    guard bounds.count == 4 else {
        return MapView(lat: latFromMercatorY(nearestY), lon: lngFromMercatorX(nearestX), zoom: zoom)
    }
    return MapView(
        lat: clamp(latFromMercatorY(nearestY), bounds[1], bounds[3]),
        lon: clamp(lngFromMercatorX(nearestX), bounds[0], bounds[2]),
        zoom: zoom
    )
}

/// The site's bounds and land map, as its build writes them (web/scripts/build-geo.mjs).
enum MapGeography {
    // BEGIN: written by ios/tools/gen-golden.mjs. Generated: do not edit.
    //
    // The site's US_BOUNDS (web/src/map/basemap/us-geo.ts): west, south, east, north of the
    // bundled continental US lines, in degrees.
    static let usBounds: [Double] = [-124.734, 24.515, -66.982, 49.385]

    // The site's US_LAND.runs (web/src/map/basemap/us-reach.ts): band by band of latitude,
    // the pieces of land in it as west, east, south, north quadruples in degrees.
    static let usLandRuns: [[Double]] = [
        [-82.165, -81.608, 24.515, 24.6],
        [-82.936, -81.077, 24.6, 24.7],
        [-81.643, -80.916, 24.7, 24.8],
        [-81.445, -80.657, 24.8, 24.9],
        [-80.7, -80.536, 24.899, 25],
        [-80.546, -80.432, 25, 25.1],
        [-81.154, -80.343, 25.1, 25.2],
        [-81.17, -80.286, 25.2, 25.3],
        [-81.154, -80.222, 25.3, 25.4],
        [-81.193, -80.176, 25.399, 25.5],
        [-81.232, -80.176, 25.5, 25.6],
        [-81.35, -80.155, 25.6, 25.7],
        [-81.417, -80.126, 25.7, 25.8],
        [-97.524, -97.36, 25.84, 25.9, -81.71, -80.119, 25.8, 25.9],
        [-97.623, -97.146, 25.899, 26, -81.76, -80.118, 25.899, 26],
        [-98.277, -97.15, 26, 26.1, -81.802, -80.107, 26, 26.1],
        [-98.423, -97.162, 26.1, 26.2, -81.815, -80.095, 26.1, 26.2],
        [-98.72, -97.18, 26.2, 26.3, -81.834, -80.076, 26.2, 26.3],
        [-99.081, -97.197, 26.3, 26.4, -81.879, -80.066, 26.3, 26.4],
        [-99.113, -97.227, 26.399, 26.5, -82.197, -80.053, 26.399, 26.5],
        [-99.174, -97.254, 26.5, 26.6, -82.244, -80.036, 26.5, 26.6],
        [-99.205, -97.294, 26.6, 26.7, -82.265, -80.034, 26.6, 26.7],
        [-99.242, -97.323, 26.7, 26.8, -82.271, -80.033, 26.7, 26.8],
        [-99.329, -97.349, 26.8, 26.9, -82.336, -80.037, 26.8, 26.9],
        [-99.393, -97.366, 26.899, 27, -82.401, -80.064, 26.899, 27],
        [-99.451, -97.377, 27, 27.1, -82.456, -80.092, 27, 27.1],
        [-99.44, -97.364, 27.1, 27.2, -82.504, -80.14, 27.1, 27.2],
        [-99.497, -97.343, 27.2, 27.3, -82.566, -80.173, 27.2, 27.3],
        [-99.537, -97.311, 27.3, 27.4, -82.642, -80.223, 27.3, 27.4],
        [-99.53, -97.266, 27.399, 27.5, -82.708, -80.265, 27.399, 27.5],
        [-99.532, -97.211, 27.5, 27.6, -82.742, -80.295, 27.5, 27.6],
        [-99.733, -97.153, 27.6, 27.7, -82.746, -80.335, 27.6, 27.7],
        [-99.878, -97.09, 27.7, 27.8, -82.789, -80.373, 27.7, 27.8],
        [-99.903, -97.014, 27.8, 27.9, -82.85, -80.423, 27.8, 27.9],
        [-99.993, -96.928, 27.899, 28, -82.844, -80.478, 27.899, 28],
        [-100.056, -96.816, 28, 28.1, -82.849, -80.529, 28, 28.1],
        [-100.208, -96.684, 28.1, 28.2, -82.859, -80.571, 28.1, 28.2],
        [-100.294, -96.504, 28.2, 28.3, -82.861, -80.594, 28.2, 28.3],
        [-100.338, -96.381, 28.3, 28.4, -82.732, -80.596, 28.3, 28.4],
        [-100.37, -96.22, 28.399, 28.5, -82.707, -80.524, 28.399, 28.5],
        [-100.413, -96.001, 28.5, 28.6, -82.672, -80.55, 28.5, 28.6],
        [-100.508, -95.769, 28.6, 28.7, -82.674, -80.596, 28.6, 28.7],
        [-100.541, -95.579, 28.7, 28.8, -82.714, -80.675, 28.7, 28.8],
        [-100.597, -95.358, 28.8, 28.9, -82.732, -80.747, 28.8, 28.9],
        [-103.288, -103.114, 28.974, 29, -100.653, -95.24, 28.899, 29, -89.419, -89.142, 28.925, 29, -82.755, -80.813, 28.899, 29],
        [-103.474, -103.076, 29, 29.1, -100.672, -95.111, 29, 29.1, -90.869, -89.067, 29, 29.1, -82.818, -80.878, 29, 29.1],
        [-103.726, -102.931, 29.1, 29.2, -100.775, -94.958, 29.1, 29.2, -91.096, -89.002, 29.1, 29.2, -83.077, -80.944, 29.1, 29.2],
        [-103.977, -94.781, 29.2, 29.3, -91.335, -89.025, 29.2, 29.3, -83.17, -80.997, 29.2, 29.3],
        [-104.15, -94.716, 29.3, 29.4, -91.335, -89.167, 29.3, 29.4, -83.202, -81.048, 29.3, 29.4],
        [-104.232, -94.543, 29.399, 29.5, -91.849, -89.476, 29.399, 29.5, -83.338, -81.096, 29.399, 29.5],
        [-104.425, -89.566, 29.5, 29.6, -85.048, -81.143, 29.5, 29.6],
        [-104.544, -89.431, 29.6, 29.7, -85.368, -81.185, 29.6, 29.7],
        [-104.58, -88.849, 29.7, 29.8, -85.408, -81.224, 29.7, 29.8],
        [-104.649, -88.821, 29.8, 29.9, -85.417, -81.263, 29.8, 29.9],
        [-104.687, -88.816, 29.899, 30, -85.542, -81.286, 29.899, 30],
        [-104.705, -88.845, 30, 30.1, -85.696, -81.32, 30, 30.1],
        [-104.695, -88.453, 30.1, 30.2, -85.837, -81.345, 30.1, 30.2],
        [-104.759, -81.37, 30.2, 30.3],
        [-104.86, -81.393, 30.3, 30.4],
        [-104.875, -81.397, 30.399, 30.5],
        [-104.912, -81.432, 30.5, 30.6],
        [-105.063, -81.429, 30.6, 30.7],
        [-105.262, -81.443, 30.7, 30.8],
        [-105.398, -81.412, 30.8, 30.9],
        [-105.556, -81.404, 30.899, 31],
        [-105.611, -81.4, 31, 31.1],
        [-105.782, -81.337, 31.1, 31.2],
        [-105.868, -81.274, 31.2, 31.3],
        [-111.251, -108.209, 31.325, 31.4, -106.08, -81.257, 31.3, 31.4],
        [-111.567, -81.199, 31.399, 31.5],
        [-111.882, -81.151, 31.5, 31.6],
        [-112.197, -81.131, 31.6, 31.7],
        [-112.519, -81.058, 31.7, 31.8],
        [-112.848, -80.956, 31.8, 31.9],
        [-113.175, -80.855, 31.899, 32],
        [-113.492, -80.844, 32, 32.1],
        [-113.814, -80.695, 32.1, 32.201],
        [-114.14, -80.539, 32.2, 32.301],
        [-114.466, -80.431, 32.299, 32.4],
        [-114.813, -80.318, 32.399, 32.5],
        [-117.132, -80.122, 32.5, 32.6],
        [-117.25, -79.884, 32.6, 32.701],
        [-117.257, -79.771, 32.7, 32.8],
        [-118.521, -79.631, 32.8, 32.9],
        [-118.575, -79.577, 32.9, 33],
        [-118.607, -79.329, 33, 33.1],
        [-117.378, -79.182, 33.1, 33.2],
        [-119.579, -79.171, 33.2, 33.3],
        [-118.488, -79.14, 33.3, 33.4],
        [-119.066, -79.079, 33.4, 33.5],
        [-117.878, -78.987, 33.5, 33.6],
        [-118.04, -78.88, 33.6, 33.7],
        [-118.427, -78.715, 33.7, 33.8],
        [-120.121, -77.953, 33.8, 33.9],
        [-120.234, -77.908, 33.9, 34],
        [-120.448, -77.868, 34, 34.1],
        [-119.238, -77.808, 34.1, 34.2],
        [-119.33, -77.723, 34.2, 34.3],
        [-119.73, -77.596, 34.3, 34.4],
        [-120.488, -77.427, 34.4, 34.5],
        [-120.645, -76.537, 34.5, 34.6],
        [-120.634, -76.471, 34.6, 34.7],
        [-120.638, -76.383, 34.7, 34.8],
        [-120.65, -76.257, 34.8, 34.9],
        [-120.671, -76.138, 34.9, 35],
        [-120.638, -75.976, 35, 35.1],
        [-120.817, -75.739, 35.1, 35.2],
        [-120.897, -75.512, 35.2, 35.3],
        [-120.877, -75.49, 35.3, 35.4],
        [-121.034, -75.47, 35.4, 35.5],
        [-121.131, -75.46, 35.5, 35.6],
        [-121.285, -75.463, 35.6, 35.7],
        [-121.338, -75.492, 35.7, 35.8],
        [-121.465, -75.545, 35.8, 35.9],
        [-121.496, -75.599, 35.9, 36],
        [-121.613, -75.652, 36, 36.1],
        [-121.719, -75.714, 36.1, 36.2],
        [-121.877, -75.764, 36.2, 36.3],
        [-121.905, -75.803, 36.3, 36.4],
        [-121.941, -75.832, 36.4, 36.5],
        [-121.973, -75.858, 36.5, 36.6],
        [-121.952, -75.885, 36.6, 36.7],
        [-121.809, -75.93, 36.7, 36.8],
        [-121.836, -75.966, 36.8, 36.9],
        [-122.161, -75.992, 36.9, 37],
        [-122.273, -75.941, 37, 37.1],
        [-122.404, -75.825, 37.1, 37.2],
        [-122.419, -75.794, 37.2, 37.3],
        [-122.417, -75.709, 37.3, 37.4],
        [-122.494, -75.657, 37.4, 37.5],
        [-122.519, -75.6, 37.5, 37.6],
        [-122.5, -75.581, 37.6, 37.7],
        [-122.515, -75.521, 37.7, 37.8],
        [-122.702, -75.343, 37.8, 37.9],
        [-122.821, -75.274, 37.9, 38],
        [-123.011, -75.202, 38, 38.1],
        [-122.969, -75.153, 38.1, 38.2],
        [-123.004, -75.113, 38.2, 38.3],
        [-123.087, -75.063, 38.299, 38.4],
        [-123.201, -75.051, 38.4, 38.5],
        [-123.349, -75.055, 38.5, 38.6],
        [-123.438, -75.061, 38.6, 38.7],
        [-123.558, -75.073, 38.7, 38.8],
        [-123.682, -75.097, 38.799, 38.9],
        [-123.739, -74.792, 38.9, 39],
        [-123.708, -74.725, 39, 39.1],
        [-123.756, -74.662, 39.1, 39.2],
        [-123.805, -74.555, 39.2, 39.3],
        [-123.826, -74.395, 39.299, 39.4],
        [-123.82, -74.3, 39.4, 39.5],
        [-123.788, -74.216, 39.5, 39.6],
        [-123.804, -74.147, 39.6, 39.7],
        [-123.844, -74.092, 39.7, 39.8],
        [-123.92, -74.08, 39.799, 39.9],
        [-124.015, -74.061, 39.9, 40],
        [-124.097, -74.038, 40, 40.1],
        [-124.265, -74.01, 40.1, 40.2],
        [-124.364, -73.98, 40.2, 40.3],
        [-124.374, -73.97, 40.299, 40.4],
        [-124.411, -73.977, 40.4, 40.5],
        [-124.383, -73.532, 40.5, 40.6],
        [-124.33, -72.994, 40.6, 40.7],
        [-124.265, -72.666, 40.7, 40.8],
        [-124.198, -72.338, 40.799, 40.9],
        [-124.145, -72.068, 40.9, 41.001],
        [-124.157, -71.856, 41, 41.1],
        [-124.159, -71.551, 41.1, 41.2],
        [-124.115, -69.961, 41.2, 41.3],
        [-124.089, -69.982, 41.299, 41.4],
        [-124.071, -70.449, 41.4, 41.501],
        [-124.1, -69.979, 41.5, 41.6],
        [-124.145, -69.929, 41.6, 41.7],
        [-124.256, -69.93, 41.7, 41.8],
        [-124.24, -83.338, 41.799, 41.9, -81.117, -69.936, 41.799, 41.9],
        [-124.213, -83.223, 41.9, 42.001, -80.758, -69.968, 41.9, 42.001],
        [-124.342, -83.134, 42, 42.1, -80.407, -70.03, 42, 42.1],
        [-124.368, -83.123, 42.1, 42.2, -80.158, -70.661, 42.1, 42.2],
        [-124.411, -83.089, 42.2, 42.3, -79.932, -70.722, 42.2, 42.3],
        [-124.433, -82.892, 42.299, 42.4, -79.652, -70.883, 42.299, 42.4],
        [-124.436, -82.872, 42.4, 42.501, -79.455, -70.854, 42.4, 42.501],
        [-124.409, -82.547, 42.5, 42.6, -79.292, -70.65, 42.5, 42.6],
        [-124.438, -82.499, 42.6, 42.7, -79.111, -70.596, 42.6, 42.7],
        [-124.535, -82.466, 42.7, 42.8, -78.986, -70.784, 42.7, 42.8],
        [-124.554, -82.462, 42.799, 42.9, -78.913, -70.812, 42.799, 42.9],
        [-124.504, -82.416, 42.9, 43.001, -79.013, -70.755, 42.9, 43.001],
        [-124.457, -82.423, 43, 43.1, -79.074, -70.658, 43, 43.1],
        [-124.436, -82.488, 43.1, 43.2, -79.058, -70.6, 43.1, 43.2],
        [-124.397, -82.52, 43.2, 43.3, -79.071, -70.569, 43.2, 43.3],
        [-124.403, -82.529, 43.299, 43.4, -78.851, -70.417, 43.299, 43.4],
        [-124.302, -82.536, 43.4, 43.501, -76.631, -70.363, 43.4, 43.501],
        [-124.256, -82.568, 43.5, 43.6, -76.432, -70.198, 43.5, 43.6],
        [-124.221, -82.601, 43.6, 43.7, -76.204, -70.087, 43.6, 43.7],
        [-124.193, -82.611, 43.7, 43.8, -76.225, -69.318, 43.7, 43.8],
        [-124.171, -82.63, 43.799, 43.9, -76.454, -68.881, 43.799, 43.9],
        [-124.149, -82.694, 43.9, 44.001, -76.427, -69.062, 43.9, 44.001],
        [-124.136, -82.775, 44, 44.1, -76.375, -68.583, 44, 44.1],
        [-124.123, -83.558, 44.1, 44.2, -76.371, -68.321, 44.1, 44.2],
        [-124.116, -83.409, 44.2, 44.3, -76.246, -68.191, 44.2, 44.3],
        [-124.108, -83.329, 44.299, 44.4, -76.099, -67.901, 44.299, 44.4],
        [-124.087, -83.319, 44.4, 44.501, -75.85, -67.51, 44.4, 44.501],
        [-124.084, -83.31, 44.5, 44.6, -75.769, -67.316, 44.5, 44.6],
        [-124.067, -83.28, 44.6, 44.7, -75.628, -67.139, 44.6, 44.7],
        [-124.077, -83.274, 44.7, 44.8, -75.506, -67.005, 44.7, 44.8],
        [-124.062, -83.301, 44.799, 44.9, -75.329, -66.982, 44.799, 44.9],
        [-124.035, -83.396, 44.9, 45.001, -75.111, -66.985, 44.9, 45.001],
        [-124.013, -83.27, 45, 45.1, -74.837, -67.073, 45, 45.1],
        [-123.986, -83.309, 45.1, 45.2, -71.443, -67.11, 45.1, 45.2],
        [-123.969, -83.381, 45.2, 45.3, -71.443, -67.432, 45.2, 45.3],
        [-123.973, -83.446, 45.299, 45.4, -71.285, -67.42, 45.299, 45.4],
        [-123.976, -83.721, 45.4, 45.501, -70.809, -67.457, 45.4, 45.501],
        [-123.958, -84.115, 45.5, 45.6, -70.722, -67.416, 45.5, 45.6],
        [-123.946, -84.187, 45.6, 45.7, -70.643, -67.449, 45.6, 45.7],
        [-123.983, -84.358, 45.7, 45.8, -70.471, -67.804, 45.7, 45.8],
        [-123.969, -84.533, 45.799, 45.9, -70.395, -67.754, 45.799, 45.9],
        [-123.994, -83.475, 45.9, 46.001, -70.316, -67.75, 45.9, 46.001],
        [-123.94, -83.532, 46, 46.1, -70.316, -67.779, 46, 46.1],
        [-123.981, -83.625, 46.1, 46.2, -70.291, -67.78, 46.1, 46.2],
        [-124.08, -84.117, 46.2, 46.3, -70.276, -67.782, 46.2, 46.3],
        [-124.073, -84.12, 46.299, 46.4, -70.209, -67.784, 46.299, 46.4],
        [-124.059, -84.116, 46.4, 46.501, -70.097, -67.785, 46.4, 46.501],
        [-124.065, -84.11, 46.5, 46.6, -70.038, -67.787, 46.5, 46.6],
        [-124.07, -85.029, 46.6, 46.7, -70.016, -67.789, 46.6, 46.7],
        [-124.098, -87.558, 46.7, 46.8, -85.383, -84.95, 46.7, 46.776, -69.98, -67.789, 46.7, 46.8],
        [-124.132, -87.638, 46.799, 46.9, -69.879, -67.789, 46.799, 46.9],
        [-124.181, -87.9, 46.9, 47.001, -69.778, -67.789, 46.9, 47.001],
        [-124.181, -88.299, 47, 47.1, -69.677, -67.789, 47, 47.1],
        [-124.202, -91.385, 47.1, 47.2, -88.863, -88.231, 47.1, 47.2, -69.576, -67.89, 47.1, 47.2],
        [-124.236, -91.255, 47.2, 47.3, -88.679, -88.055, 47.2, 47.3, -69.475, -67.989, 47.2, 47.3],
        [-124.327, -91.127, 47.299, 47.4, -88.484, -87.806, 47.299, 47.4, -69.374, -68.146, 47.299, 47.4],
        [-124.345, -90.982, 47.4, 47.501, -88.31, -87.714, 47.4, 47.479, -69.273, -69.042, 47.4, 47.46],
        [-124.368, -90.808, 47.5, 47.6],
        [-124.405, -90.553, 47.6, 47.7],
        [-124.481, -90.162, 47.7, 47.8],
        [-124.626, -88.912, 47.799, 47.9],
        [-124.671, -88.763, 47.9, 48.001],
        [-124.698, -88.573, 48, 48.1],
        [-124.734, -88.424, 48.1, 48.2],
        [-124.692, -90.836, 48.2, 48.3],
        [-124.726, -91.999, 48.299, 48.4],
        [-123.097, -92.455, 48.4, 48.501],
        [-123.205, -92.631, 48.5, 48.6],
        [-123.237, -92.951, 48.6, 48.7],
        [-123.072, -94.422, 48.7, 48.8],
        [-122.792, -94.684, 48.799, 48.9],
        [-123.087, -94.692, 48.9, 49.001],
        [-123.09, -118.198, 49, 49.002, -116.048, -114.375, 49.001, 49.002, -106.626, -106.626, 49, 49, -104.049, -104.049, 49, 49, -100.434, -94.722, 49, 49.1],
        [-95.154, -94.764, 49.1, 49.2],
        [-95.154, -94.8, 49.2, 49.3],
        [-95.154, -94.841, 49.299, 49.385],
    ]
    // END: written by ios/tools/gen-golden.mjs.
}
