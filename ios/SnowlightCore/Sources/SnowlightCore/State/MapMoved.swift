import Foundation

// The map behind a panel once a hand has moved it (Map/MapHost.swift in the kit): where it was moved to,
// how far it has taken the school's marker from the page's own point for it, and where the round button that brings
// the map back goes. The marker, its stem and its callout are drawn once, where they stand with the map at rest; the
// map then carries that drawing as it is, by the way worked out here for the very frame it is about to draw
// (Map/MapCarried.swift in the kit).
//
// Kept is not the camera but the place under the marker's own point. The map behind a panel is drawn in
// windows of several heights (a strip while the panel is at its rest, the whole window once it has been let
// down), and My School's marker stands at another height than Call it's: with that place kept, the map a
// person sees stays as it was through all of them.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// The camera a map shows, and the window it is drawn in.
public struct MapSight: Equatable, Sendable {
    public let camera: MapView
    /// The map's own size, in points.
    public let width: Double
    public let height: Double

    public init(camera: MapView, width: Double, height: Double) {
        self.camera = camera
        self.width = width
        self.height = height
    }

    /// Where a place is, in points from the window's top leading corner; also outside the window.
    public func point(of place: MapPlace) -> (x: Double, y: Double) {
        return pointOf(place, in: camera, width: width, height: height)
    }

    /// The place at a point of the window: `point(of:)` the other way round.
    public func place(x: Double, y: Double) -> MapPlace {
        let scale = tileSize * pow(2, camera.zoom)
        return MapPlace(
            lat: latFromMercatorY(mercatorYFromLat(camera.lat) + (y - height / 2) / scale),
            lon: lngFromMercatorX(mercatorXFromLng(camera.lon) + (x - width / 2) / scale)
        )
    }
}

/// Where a hand has moved the map behind a panel to.
public struct MapMoved: Equatable, Sendable {
    /// The place that stands at the marker's own point now.
    public let under: MapPlace
    public let zoom: Double

    /// As a map shows it whose page draws the marker of a map at rest at `x`, `y`.
    public init(_ sight: MapSight, x: Double, y: Double) {
        under = sight.place(x: x, y: y)
        zoom = sight.camera.zoom
    }
}

extension MapModel {
    /// The camera that shows a moved map again in this window, whose marker's own point is `x`, `y`.
    public func again(_ moved: MapMoved, x: Double, y: Double) -> MapView {
        return viewPlacing(moved.under, dx: x - window.width / 2, dy: y - window.height / 2, zoom: moved.zoom)
    }

    /// Whether a hand is kept to the same limits behind a panel as on the Map tab. Not with a school off the
    /// continental US, where those limits would take the map away from it.
    public func limitsHand(at school: MapPlace) -> Bool {
        return nearUs(school)
    }

    /// The camera that opens the Map tab at what the map behind My School shows: its middle in the middle of
    /// the room this window's insets leave, as close. Nil where the Map tab does not go, off the continental US.
    public func opening(at middle: MapPlace, zoom: Double) -> MapView? {
        let frame = window.frame
        let view = constrained(viewPlacing(middle, dx: frame.dx, dy: frame.dy, zoom: zoom))
        let at = pointOf(middle, in: view, width: window.width, height: window.height)
        guard at.x >= 0, at.x <= window.width, at.y >= 0, at.y <= window.height else {
            return nil
        }
        return view
    }
}

/// Where the school's marker stands on a map that is moved.
public struct MovedMarker: Equatable, Sendable {
    /// The marker's middle, in points from the window's top leading corner; also outside the window.
    public let x: Double
    public let y: Double

    /// `width` and `height` are the map's own. Nil where nothing of the marker or its callout can be in the window
    /// any more.
    public init?(x: Double, y: Double, width: Double, height: Double) {
        guard x.isFinite, y.isFinite, x > -width, x < 2 * width,
              y > -MapBack.beside, y < height + MapBack.over + MapBack.tall else {
            return nil
        }
        self.x = x
        self.y = y
    }
}

/// How far the map has taken what a page draws at the school from the page's own point for it. The callout goes by the
/// same way as its marker, so what kept it between the window's edges at rest goes along.
public struct CarriedWay: Equatable, Sendable {
    public let dx: Double
    public let dy: Double

    /// At the page's own point.
    public static let none: CarriedWay = CarriedWay(dx: 0, dy: 0)

    private init(dx: Double, dy: Double) {
        self.dx = dx
        self.dy = dy
    }

    /// From the page's point to where the map has the school, both from the window's top leading corner, in whole
    /// pixels of a screen with so many to a point: the words stay as sharp as they were drawn, and a map at rest, whose
    /// own sums end a hair beside that point, moves nothing.
    public init(from rest: (x: Double, y: Double), to at: (x: Double, y: Double), pixels: Double) {
        func whole(_ way: Double) -> Double {
            return way.isFinite && pixels > 0 ? (way * pixels).rounded() / pixels : 0
        }
        dx = whole(at.x - rest.x)
        dy = whole(at.y - rest.y)
    }
}

/// Where the round button that takes a moved map back to the school stands: at the map's trailing edge over
/// the map's credit, near the panel's top edge, and out of the way of the school's callout.
public struct MapBack: Equatable, Sendable {
    /// The button's bottom edge, from the window's top.
    public let foot: Double
    /// Whether the callout has sent it up from its own place.
    public let isAside: Bool

    /// The callout's bottom over the marker's middle, how tall the callout is at the largest size it grows
    /// to, and the marker at its widest, the chance's ring.
    static let over: Double = Bands.length(Band.calloutLift)
    static let tall = 56.0
    static let beside = 21.0

    /// Its own place has its foot at `rest`; `top` is the lowest edge of what is at the window's top, and
    /// `leading` the button's own leading edge. The callout may be as wide as the map, so it is kept clear of
    /// from side to side; the marker only where it is at the button's edge of the map.
    public init(rest: Double, top: Double, leading: Double, marker: MovedMarker?) {
        let side = MapBands.length(MapBand.button)
        let gap = MapBands.length(MapBand.buttonGap)
        func place(under low: Double, above high: Double) -> Double? {
            if rest - side >= low + gap || rest <= high - gap {
                return rest
            }
            let up = high - gap
            return up - side >= top ? up : nil
        }
        guard let marker = marker else {
            foot = rest
            isAside = false
            return
        }
        let high = marker.y - MapBack.over - MapBack.tall
        let low = marker.y - MapBack.over
        let ofBoth: Double? = marker.x + MapBack.beside + gap > leading ? place(under: marker.y + MapBack.beside, above: high) : nil
        // In a window too short for the button over the callout it stands beside the marker.
        foot = ofBoth ?? place(under: low, above: high) ?? rest
        isAside = foot != rest
    }
}
