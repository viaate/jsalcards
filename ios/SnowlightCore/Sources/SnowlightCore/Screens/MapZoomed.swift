import Foundation

// The country behind a panel after a tap that could mean several schools has zoomed it in (Screens/
// MapTap.swift, lead ruling R38), and where what is drawn over that map stands then. The pins of the schools
// found are drawn by the page at points of the window worked out for the camera the page asked for; this moves
// those points with the map. The map behind My School, which a hand moves too, has State/MapMoved.swift.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// The map behind a panel, zoomed in by a tap.
public struct MapZoomed: Equatable, Hashable, Sendable {
    /// The camera the page has the map stand at.
    let from: MapView
    /// The one it stands at since the tap.
    let to: MapView

    public init(from: MapView, to: MapView) {
        self.from = from
        self.to = to
    }

    /// Where the school whose marker the page draws at `x`, `y` stands now, in points from the
    /// window's top leading corner. Nil where its marker, or the name over it, would not be whole in the
    /// room it has: `leading` to `trailing` across, and the window's height.
    public func marker(x: Double, y: Double, width: Double, height: Double, leading: Double, trailing: Double) -> (x: Double, y: Double)? {
        let closer = pow(2, to.zoom - from.zoom)
        let scale = tileSize * pow(2, to.zoom)
        let across = width / 2 + (x - width / 2) * closer + (mercatorXFromLng(from.lon) - mercatorXFromLng(to.lon)) * scale
        let down = height / 2 + (y - height / 2) * closer + (mercatorYFromLat(from.lat) - mercatorYFromLat(to.lat)) * scale
        let edge = MapMarks.reach
        let over = Bands.length(Band.calloutLift) + Bands.length(Band.calloutHeight)
        guard across >= leading + edge, across <= trailing - edge, down >= over + edge, down <= height - edge else {
            return nil
        }
        return (x: across, y: down)
    }
}
