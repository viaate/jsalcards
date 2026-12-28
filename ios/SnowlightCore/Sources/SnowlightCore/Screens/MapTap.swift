import Foundation

// What a tap on the map does: it opens a school, or it zooms the map in toward several. The site's
// rule, with the site's numbers (web/src/map/school-taps.ts `tapAction`, `drillView`).
//
// What a tap can mean of a school is its light, when it is lit, at every zoom, and its own dot from
// zoom 9 on (further out that is a small faint one, and from zoom 5 out none is drawn); the chosen
// school has its marker besides. A mark is in reach of a finger within 16 points of its edge. The lights are found from the data they are drawn from, as the site finds them,
// not by asking the engine what it has painted: a few shapes hold them all, and a school's place in the
// directory, by which every published file names it, comes with each. A school counts once, by its
// nearest mark.
//
// A tap could mean the schools whose mark is under the finger, or else all in reach. Where that is one,
// it opens. Where it is several, none opens: the map zooms in toward them, their middle in the middle
// of the free part of the map (its frame), as far as keeps them all 48 points inside it, to zoom 11 at
// most and by two levels at least, so tap by tap it comes down to one school under the finger. Schools
// that no zoom tells apart open the nearest: they are within two points of each other at the closest
// zoom, or the map is within half a level of it. Of marks as near, the one drawn on top (the chosen
// school's marker, then closed over delayed over remote over early dismissal, `drawRank`, then a dot),
// then the nearest middle, then the first in the directory.
//
// The golden family `map-tap` (ios/tools/gen-golden.mjs) holds this to the site's own code.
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

/// What a tap on the map does.
public enum MapTapAction: Equatable, Sendable {
    /// Opens the one school it means.
    case open(TappedSchool)
    /// Zooms in toward the several it could mean, to this camera, and opens none.
    case zoom(MapView)
    /// Nothing: no school is in reach, or the one meant is the home school beside its own page.
    case nothing
}

/// The site's numbers for a tap that could mean several schools (school-taps.ts).
enum MapDrill {
    /// The zoom it goes to at most, where a metro's schools stand apart (`DRILL_ZOOM`), and the levels
    /// it goes by at least (`DRILL_STEP`).
    static let zoom = 11.0
    static let step = 2.0
    /// Room kept between the schools and the edge of the free part of the map, in points (`DRILL_MARGIN`).
    static let margin = 48.0
    /// Schools this close at the map's closest zoom are at one place, in points (`ONE_PLACE_PX`).
    static let onePlace = 2.0
    /// A zoom in by fewer levels tells nothing apart (`LEAST_DRILL`).
    static let least = 0.5
}

/// A school's mark in reach of the finger.
private struct ReachedMark {
    let index: Int
    let place: MapPlace
    /// Where its middle is from the finger, in points.
    let dx: Double
    let dy: Double
    /// How far the finger is from its edge, in points; 0 with the mark under it.
    let distance: Double
    /// Its turn among marks at one place: the higher is drawn over the lower.
    let drawn: Int

    var middle: Double {
        return (dx * dx + dy * dy).squareRoot()
    }

    /// Whether a tap that nothing else decides means this one and not the other (the site's `nearer`).
    func isNearer(than other: ReachedMark) -> Bool {
        if distance != other.distance {
            return distance < other.distance
        }
        if drawn != other.drawn {
            return drawn > other.drawn
        }
        return middle < other.middle
    }
}

extension MapLive {
    /// What a tap does. `spot` is what the map shows under the finger and `zoom` how close it is, on the
    /// map `model` was made for; `points` is every school's place, for the dots. Behind My School's panel
    /// a tap that means the home school opens nothing (`skipsHome`), since its own page lies beside it.
    /// Its marks still count there, so that a tap on them never means a neighbor's.
    public func tap(at spot: MapPlace, zoom: Double, among points: SchoolPoints?, on model: MapModel, skipsHome: Bool = false) -> MapTapAction {
        guard let directory = directory, spot.lat.isFinite, spot.lon.isFinite, zoom.isFinite else {
            return MapTapAction.nothing
        }
        let reached = marks(at: spot, zoom: zoom, among: points)
        let under = reached.filter { $0.distance <= 0 }
        let pool = under.isEmpty ? reached : under
        if pool.count > 1, let view = drillView(toward: pool, at: spot, zoom: zoom, in: model.window) {
            return MapTapAction.zoom(model.constrained(view))
        }
        guard let first = pool.first else {
            return MapTapAction.nothing
        }
        let meant = pool.dropFirst().reduce(first) { best, mark in mark.isNearer(than: best) ? mark : best }
        if skipsHome && meant.index == school?.index {
            return MapTapAction.nothing
        }
        return MapTapAction.open(TappedSchool(index: meant.index, directory: directory, place: meant.place))
    }

    /// Every school with a mark in reach of the finger, each once, by its nearest mark (the site's
    /// `schoolsInReach`): the chosen school, the lights from the top one down, then the dots.
    private func marks(at spot: MapPlace, zoom: Double, among points: SchoolPoints?) -> [ReachedMark] {
        let scale = tileSize * pow(2, zoom)
        let x = mercatorXFromLng(spot.lon)
        let y = mercatorYFromLat(spot.lat)
        var found: [ReachedMark] = []
        var turns: [Int: Int] = [:]

        /// Looks at one mark of a school.
        func look(_ index: Int, at place: MapPlace, radius: Double, drawn: Int) {
            let dx = (mercatorXFromLng(place.lon) - x) * scale
            let dy = (mercatorYFromLat(place.lat) - y) * scale
            let distance = max(0, (dx * dx + dy * dy).squareRoot() - radius)
            guard distance <= MapMarks.reach else {
                return
            }
            let mark = ReachedMark(index: index, place: place, dx: dx, dy: dy, distance: distance, drawn: drawn)
            guard let turn = turns[index] else {
                turns[index] = found.count
                found.append(mark)
                return
            }
            let known = found[turn]
            if distance < known.distance || (distance == known.distance && drawn > known.drawn) {
                found[turn] = mark
            }
        }
        /// How far across a mark of this radius may be and be reached, in degrees.
        func across(_ radius: Double) -> Double {
            return (MapMarks.reach + radius) / scale * 360
        }
        // Tomorrow's chances, on the map that shows them, are the same lights.
        let lit = chances.map { (places: $0.places, schools: $0.schools) } + lights.map { (places: $0.places, schools: $0.schools) }
        // The last group of lights is drawn over the others, and the chosen school's marker over all.
        if let own = school {
            look(own.index, at: own.place, radius: MapMarks.radius(MapMarks.chosen, at: zoom), drawn: lit.count)
        }
        let light = MapMarks.radius(MapMarks.light, at: zoom)
        let near = across(light)
        for (rank, group) in lit.enumerated().reversed() {
            for (place, index) in zip(group.places, group.schools) where abs(place.lon - spot.lon) <= near {
                look(index, at: place, radius: light, drawn: rank)
            }
        }
        if let directory = directory, let held = points, sameStamp(held.directory, directory), MapMarks.drawsDots(at: zoom) {
            let dot = MapMarks.radius(MapMarks.dot, at: zoom)
            let reach = across(dot)
            for index in 0..<held.count {
                if let place = held.place(of: index), abs(place.lon - spot.lon) <= reach {
                    look(index, at: place, radius: dot, drawn: -1)
                }
            }
        }
        return found
    }

    /// The camera a tap on several schools zooms to, or nil where no zoom tells them apart (the site's
    /// `drillView`): `at` is the finger on the map, from which each mark's place is told.
    private func drillView(toward pool: [ReachedMark], at spot: MapPlace, zoom: Double, in window: ViewLimits) -> MapView? {
        let left = pool.map { $0.dx }.min() ?? 0
        let right = pool.map { $0.dx }.max() ?? 0
        let top = pool.map { $0.dy }.min() ?? 0
        let bottom = pool.map { $0.dy }.max() ?? 0
        let across = right - left
        let down = bottom - top
        let closest = window.maxZoom
        guard (across * across + down * down).squareRoot() * pow(2, closest - zoom) >= MapDrill.onePlace else {
            return nil
        }
        // How many times farther apart they can be and all stay in the frame, around its middle.
        let frame = window.frame
        let room = min(
            across > 0 ? (frame.width / 2 - MapDrill.margin) / (across / 2) : Double.infinity,
            down > 0 ? (frame.height / 2 - MapDrill.margin) / (down / 2) : Double.infinity
        )
        let fit = zoom + log2(max(room, 0))
        let target = min(closest, max(min(fit, MapDrill.zoom), zoom + MapDrill.step))
        guard target - zoom >= MapDrill.least else {
            return nil
        }
        // The middle of them, put in the middle of the frame.
        let scale = tileSize * pow(2, zoom)
        let middle = MapPlace(
            lat: latFromMercatorY(mercatorYFromLat(spot.lat) + (top + bottom) / 2 / scale),
            lon: lngFromMercatorX(mercatorXFromLng(spot.lon) + (left + right) / 2 / scale)
        )
        return viewPlacing(middle, dx: frame.dx, dy: frame.dy, zoom: target)
    }

    /// Whether these lights are of the directory a tapped school is of; true while none is known.
    public func areOf(_ school: TappedSchool) -> Bool {
        return directory.map { sameStamp($0, school.directory) } ?? true
    }
}
