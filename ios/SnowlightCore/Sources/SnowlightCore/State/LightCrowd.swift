import Foundation

// How many lights stand round each light of the map. While much of the country is in sight, one light alone has to be
// found, and thousands together have to stay a field of lights: circles laid over each other add up, so the styles draw
// each light the weaker and the narrower the more there are round it (ios/tools/export-style.mjs row 6, `FAR`, which
// holds the two numbers here to its own). From zoom 6 in it changes nothing.
//
// Every light is shared out over the three by three squares of a net round it, and what lies in those squares is read
// back in the same shares, so the work grows with the lights alone. The shares are those of a quadratic spline: they
// add up to one, and a light's number does not hang on where in its square it stands.

enum LightCrowd {
    /// The net's squares across the world, and down it: some 30 kilometers wide over the country. Lights in the same
    /// square or the next count, about as far as the glow of one alone reaches while it is as wide as its place on the map.
    static let across = 1024
    /// The highest number: that of 1,024 lights and more.
    static let most = 20

    /// Each light's number, list by list: 0 for one with no other near, and 2 more each time there are twice as many.
    static func near(_ lists: [[MapPlace]]) -> [[Int]] {
        let spots = lists.map { list in list.map { Spot($0) } }
        // A square more on each side, for the lights at the world's edge.
        var net = [Float](repeating: 0, count: Spot.wide * Spot.wide)
        for list in spots {
            for spot in list {
                for down in 0..<3 {
                    for along in 0..<3 {
                        net[spot.first + down * Spot.wide + along] += spot.x[along] * spot.y[down]
                    }
                }
            }
        }
        return spots.map { list in
            list.map { spot in
                var found: Float = 0
                for down in 0..<3 {
                    for along in 0..<3 {
                        found += net[spot.first + down * Spot.wide + along] * spot.x[along] * spot.y[down]
                    }
                }
                let own = (spot.x * spot.x).sum() * (spot.y * spot.y).sum()
                return min(most, Int((2 * log2(max(1, found / own))).rounded()))
            }
        }
    }

    /// A light on the net: the first of its nine squares, and its shares along them and down.
    private struct Spot {
        static let wide = LightCrowd.across + 2

        let first: Int
        let x: SIMD3<Float>
        let y: SIMD3<Float>

        init(_ place: MapPlace) {
            let along = Spot.shares(mercatorXFromLng(place.lon))
            let down = Spot.shares(mercatorYFromLat(place.lat))
            first = down.square * Spot.wide + along.square
            x = along.of
            y = down.of
        }

        private static func shares(_ world: Double) -> (square: Int, of: SIMD3<Float>) {
            let at = min(max(world, 0), 1) * Double(LightCrowd.across)
            let square = min(at.rounded(.down), Double(LightCrowd.across - 1))
            let past = Float(at - square)
            return (Int(square), SIMD3(0.5 * (1 - past) * (1 - past), 0.75 - (past - 0.5) * (past - 0.5), 0.5 * past * past))
        }
    }
}

// The try's alone (Tour/TourSights.swift): the groups the app draws, of lists by what the styles color them by.
extension MapLive {
    public static func tried(_ lists: [[MapPlace]]) -> [Drawn] {
        var made = MapLive.empty
        made.chances = [ChanceStep.some, .more, .most].enumerated().compactMap { at, step in
            lists[4 + at].isEmpty ? nil : Chances(step: step, places: lists[4 + at], schools: [])
        }
        let order: [ClosingStatus] = [.earlyDismissal, .remote, .delayed, .closed]
        return made.lighting(order.compactMap { status in
            lists[status.rawValue].isEmpty ? nil : Lights(status: lightKey(status), places: lists[status.rawValue], schools: [])
        }).drawn
    }
}

extension SchoolPoints {
    /// Every school's place, two at one place both.
    public var each: [MapPlace] {
        longitudes.indices.compactMap { place(of: $0) }
    }
}
