import Foundation

// The school's marker on a map that a hand takes far out (Map/MapCarried.swift in the kit). Drawn for a town's streets, its
// disc and its glow would cover a whole state of closings over the country. So from zoom 9 down to zoom 5 it shrinks: its
// dot to 9 points, its ring to 2, the disc and the glow to nothing; a small shadow stays, so that it is found. The name
// over it leaves on the way to zoom 6.5: the row or the card says it. All of it comes back on the way in, and near by the
// marker is what it is.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// How the school's marker is drawn at one distance.
public struct FarMarker: Equatable, Sendable {
    /// How much of the way to its smallest it has gone: 0 near by, 1 far out.
    public let share: Double
    /// How much of the name over it is seen: 1 near by, 0 far out.
    public let name: Double

    /// Near by, and wherever no map says how far.
    public static let near: FarMarker = FarMarker(share: 0, name: 1)

    private init(share: Double, name: Double) {
        self.share = share
        self.name = name
    }

    /// Where it begins to shrink, and where it is at its smallest.
    static let whole = 9.0
    static let small = 5.0
    /// Where the name begins to leave, and where it is gone.
    static let named = 7.0
    static let nameless = 6.5
    /// The dot, the ring round it and what is left of its shadow, at the smallest.
    static let dot = 9.0
    static let ring = 2.0
    static let shade: (y: Double, blur: Double) = (y: 1, blur: 3)
    /// From the ring to the stem's end, as near by.
    static let gap = 0.5

    /// At a map's zoom. In steps too small to be seen, or it would be drawn again for a map that stands still.
    public init(zoom: Double) {
        guard zoom.isFinite else {
            self = FarMarker.near
            return
        }
        func part(from: Double, to: Double, steps: Double) -> Double {
            return (min(1, max(0, (zoom - from) / (to - from))) * steps).rounded() / steps
        }
        share = part(from: FarMarker.whole, to: FarMarker.small, steps: 80)
        name = part(from: FarMarker.nameless, to: FarMarker.named, steps: 40)
    }

    private func between(_ near: Double, _ far: Double) -> Double {
        return near + (far - near) * share
    }

    /// The dot's side, `near` near by.
    public func dot(_ near: Double) -> Double {
        return between(near, FarMarker.dot)
    }

    /// The side of the chance's ring and of the disc under it: far out the disc is the dot's white ring.
    public func gauge(_ near: Double) -> Double {
        return between(near, FarMarker.dot + 2 * FarMarker.ring)
    }

    /// How much of the chance's ring is seen.
    public var gaugeSeen: Double {
        return 1 - share
    }

    /// From the dot's middle to the stem's end.
    public func stemEnd(_ near: Double) -> Double {
        return between(near, FarMarker.dot / 2 + FarMarker.ring + FarMarker.gap)
    }

    /// The marker's layers: a ring gets thinner, a shadow smaller, and what lies round it as a disc or a glow fades away.
    public func layers(_ near: [ShadowLayer]) -> [ShadowLayer] {
        guard share > 0 else {
            return near
        }
        return near.enumerated().map { place, layer in
            let isRing: Bool = place == 0 && layer.blur == 0
            let isShadow: Bool = layer.y != 0
            return ShadowLayer(
                x: layer.x,
                y: isShadow ? between(layer.y, FarMarker.shade.y) : layer.y,
                blur: between(layer.blur, min(layer.blur, FarMarker.shade.blur)),
                spread: between(layer.spread, min(layer.spread, FarMarker.ring)),
                color: isRing || isShadow ? layer.color : layer.color.faded(to: Int((Double(layer.color.alpha) * (1 - share)).rounded()))
            )
        }
    }
}
