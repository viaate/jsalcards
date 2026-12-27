import Foundation

// The map behind a panel once a hand has moved it (Map/MapHost.swift in the kit): where it was moved to,
// where the school's marker then stands, and where the round button that brings the map back goes. The
// marker, its stem and its callout are drawn by the page over the map, at a point worked out for the camera
// the map's last frame was drawn with, so they stand over the school's true place on every frame.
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

/// The school's marker over a map that is moved.
public struct MovedMarker: Equatable, Sendable {
    /// The marker's middle, in points from the window's top leading corner; also outside the window.
    public let x: Double
    public let y: Double
    /// What its callout is kept between. On the map it is the page's own room; where the marker leaves that
    /// at a side the callout leaves with it, never farther from it than its stem.
    public let calloutFrom: Double
    public let calloutTo: Double

    /// How far from the end of the callout its stem stands at the least: the callout's round end, and a little.
    static let stem = 24.0

    /// Nil where nothing of the marker or its callout can be in the window any more.
    public init?(of school: MapPlace, on sight: MapSight, from: Double, to: Double) {
        let at = sight.point(of: school)
        guard at.x.isFinite, at.y.isFinite, at.x > -sight.width, at.x < 2 * sight.width,
              at.y > -MapBack.beside, at.y < sight.height + MapBack.over + MapBack.tall else {
            return nil
        }
        x = at.x
        y = at.y
        calloutFrom = min(from, at.x - MovedMarker.stem)
        calloutTo = max(to, at.x + MovedMarker.stem)
    }

    /// Whether the marker itself is in the part of the map that is seen: VoiceOver reads its callout only then.
    public func isSeen(width: Double, foot: Double) -> Bool {
        return x >= 0 && x <= width && y >= 0 && y <= foot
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
