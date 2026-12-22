import Foundation

// Which school a tap on the map means. The site's marks and the site's reach (web/src/map/
// school-taps.ts): what the map shows of a school is its light, when it is lit, at every zoom, and
// its own dot from zoom 9 on; the chosen school has its marker besides. A mark is in reach of a
// finger within 16 points of its edge. The lights are found from the data they are drawn from, as
// the site finds them, not by asking the engine what it has painted: four shapes hold them all, and
// a school's place in the directory, by which every published file names it, comes with each.
//
// Of the marks under the finger, or else of those in reach, a light goes before a dot; then the
// nearest edge; of marks as near, the one drawn on top (closed over delayed over remote over early
// dismissal, `drawRank`), then the nearest middle, then the first in the directory.
//
// The one difference from the site (lead R37): where a tap could mean several schools that a closer
// look would tell apart, the site zooms in toward them and opens none; the app opens the nearest.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// A school tapped on the map, by its place in the directory.
public struct TappedSchool: Equatable, Sendable {
    /// Its position in the directory.
    let index: Int
    /// The directory the position is of.
    let directory: DirectoryStamp
    /// Where it is on the map.
    public let place: MapPlace
}

/// How well a mark answers a tap: the least is the one meant.
private struct TapAnswer {
    /// 0 for a light under the finger, 1 for a dot under it, 2 and 3 for one in reach.
    let turn: Int
    /// How far the finger is from the mark's edge, in points; 0 with the mark under it.
    let distance: Double
    /// How many of the marks at one place are drawn over this one.
    let under: Int
    /// How far it is from the mark's middle.
    let middle: Double

    func isBetter(than other: TapAnswer) -> Bool {
        if turn != other.turn {
            return turn < other.turn
        }
        if distance != other.distance {
            return distance < other.distance
        }
        if under != other.under {
            return under < other.under
        }
        return middle < other.middle
    }
}

extension MapLive {
    /// The school a tap means, or nil where none is in reach. `spot` is what the map shows under the
    /// finger and `zoom` how close it is; `points` is every school's place, for the dots. Behind My
    /// School's panel a tap that means the home school opens nothing (`skipsHome`), since its own page
    /// lies beside it. Its marks still count there, so that a tap on them never means a neighbor's.
    public func tapped(at spot: MapPlace, zoom: Double, among points: SchoolPoints?, skipsHome: Bool = false) -> TappedSchool? {
        guard let directory = directory, spot.lat.isFinite, spot.lon.isFinite, zoom.isFinite else {
            return nil
        }
        let scale = tileSize * pow(2, zoom)
        let x = mercatorXFromLng(spot.lon)
        let y = mercatorYFromLat(spot.lat)
        var found: (answer: TapAnswer, school: TappedSchool)?

        /// Looks at one mark of a school: `rank` is how many of the lights' statuses are drawn over it.
        func look(_ index: Int, at place: MapPlace, radius: Double, isLight: Bool, rank: Int) {
            let dx = (mercatorXFromLng(place.lon) - x) * scale
            let dy = (mercatorYFromLat(place.lat) - y) * scale
            let middle = (dx * dx + dy * dy).squareRoot()
            let distance = max(0, middle - radius)
            guard distance <= MapMarks.reach else {
                return
            }
            let answer = TapAnswer(turn: (distance > 0 ? 2 : 0) + (isLight ? 0 : 1), distance: distance, under: rank, middle: middle)
            if let best = found, !answer.isBetter(than: best.answer) {
                return
            }
            found = (answer: answer, school: TappedSchool(index: index, directory: directory, place: place))
        }
        /// How far across a mark of this radius may be and be reached, in degrees.
        func across(_ radius: Double) -> Double {
            return (MapMarks.reach + radius) / scale * 360
        }
        if let own = school {
            look(own.index, at: own.place, radius: MapMarks.radius(MapMarks.chosen, at: zoom), isLight: true, rank: 0)
        }
        let light = MapMarks.radius(MapMarks.light, at: zoom)
        let near = across(light)
        // The last group is drawn over the others.
        for (rank, group) in lights.reversed().enumerated() {
            for (place, index) in zip(group.places, group.schools) where abs(place.lon - spot.lon) <= near {
                look(index, at: place, radius: light, isLight: true, rank: rank + 1)
            }
        }
        if let held = points, sameStamp(held.directory, directory), MapMarks.drawsDots(at: zoom) {
            let dot = MapMarks.radius(MapMarks.dot, at: zoom)
            let reach = across(dot)
            for index in 0..<held.count {
                if let place = held.place(of: index), abs(place.lon - spot.lon) <= reach {
                    look(index, at: place, radius: dot, isLight: false, rank: 0)
                }
            }
        }
        if skipsHome, let own = school, found?.school.index == own.index {
            return nil
        }
        return found?.school
    }

    /// Whether these lights are of the directory a tapped school is of; true while none is known.
    public func areOf(_ school: TappedSchool) -> Bool {
        return directory.map { sameStamp($0, school.directory) } ?? true
    }
}
