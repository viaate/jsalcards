import Foundation

// Which dots the map draws for the schools, by how close it is (the kit's Map/SchoolDots.swift): from zoom 5 in each
// place that has a school has a dot of its own; further out the places so near each other that an eye could not tell
// their dots apart are one dot, as strong as all of them one on the other. So the whole country is drawn with a third of the
// dots, looks the same, and no tile of the engine's is ever as full as it would be.

/// The dots that are drawn at the same zooms and equally strong.
public struct MapDots: Equatable, Sendable {
    /// The first and the last of the map's whole zoom steps they are drawn in: step 3 is from zoom 3 to 4.
    public let from: Int
    public let to: Int
    /// How many places each dot stands for.
    public let places: Int
    /// Where they are.
    public let dots: [MapPlace]

    /// In the last of the zoom steps, and in every one closer.
    static let closest = 24
    /// The zoom steps in which near places are one dot, the first of them for every one further out.
    static let merged = 1...4
    /// The cells whose places are one dot: this many halvings of a tile's side, which is 512 points of the screen as its
    /// step begins and 1,024 as it ends. So a cell is a quarter to half a point wide.
    static let halvings = 11
    /// More than this many dots one on the other are no stronger to the eye.
    static let strongest = 12
}

extension SchoolPoints {
    /// Every school's dot, for every zoom.
    public var dots: [MapDots] {
        let places: [MapPlace] = self.places
        var cells: [(cell: UInt64, place: Int)] = []
        cells.reserveCapacity(places.count)
        for (index, place) in places.enumerated() {
            cells.append((cell: finestCell(place), place: index))
        }
        cells.sort { $0 < $1 }
        var gathered = GatheredDots(places: places, cells: cells)
        for run in gathered.runs(cells.indices, at: MapDots.merged.lowerBound) {
            gathered.gather(run, since: 0, at: MapDots.merged.lowerBound)
        }
        return gathered.all
    }
}

/// The cell of the closest merged step a place is in: which quarter of the world, which quarter of that, and so on, two
/// bits each, so a wider step's cell is the same number without its last bits, and its places stand together once sorted.
private func finestCell(_ place: MapPlace) -> UInt64 {
    let depth: Int = MapDots.merged.upperBound + MapDots.halvings
    let across: Double = Double(1 << depth)
    let x: Int = min(max(Int(mercatorXFromLng(place.lon) * across), 0), (1 << depth) - 1)
    let y: Int = min(max(Int(mercatorYFromLat(place.lat) * across), 0), (1 << depth) - 1)
    var cell: UInt64 = 0
    for bit in stride(from: depth - 1, through: 0, by: -1) {
        cell = cell << 2 | UInt64((y >> bit & 1) << 1 | (x >> bit & 1))
    }
    return cell
}

/// The dots found so far.
private struct GatheredDots {
    struct Kind: Hashable {
        let from: Int
        let to: Int
        let places: Int
    }

    let places: [MapPlace]
    /// The places by their cell.
    let cells: [(cell: UInt64, place: Int)]
    var found: [Kind: [MapPlace]] = [:]

    init(places: [MapPlace], cells: [(cell: UInt64, place: Int)]) {
        self.places = places
        self.cells = cells
    }

    /// The parts of a stretch of the cells that are one cell each at a step.
    func runs(_ stretch: Range<Int>, at step: Int) -> [Range<Int>] {
        let bits: UInt64 = UInt64(2 * (MapDots.merged.upperBound - step))
        var runs: [Range<Int>] = []
        var start: Int = stretch.lowerBound
        for index in stretch where cells[index].cell >> bits != cells[start].cell >> bits {
            runs.append(start..<index)
            start = index
        }
        if start < stretch.upperBound {
            runs.append(start..<stretch.upperBound)
        }
        return runs
    }

    /// The dots of the places of one cell of a step, which have been together, and alone, since another.
    mutating func gather(_ run: Range<Int>, since from: Int, at step: Int) {
        if run.count == 1 {
            add(places[cells[run.lowerBound].place], Kind(from: from, to: MapDots.closest, places: 1))
            return
        }
        let next: Int = step + 1
        let parts: [Range<Int>] = next > MapDots.merged.upperBound ? run.map { $0..<($0 + 1) } : runs(run, at: next)
        if parts.count == 1 {
            gather(run, since: from, at: next)
            return
        }
        add(middle(of: run), Kind(from: from, to: step, places: min(run.count, MapDots.strongest)))
        for part in parts {
            gather(part, since: next, at: next)
        }
    }

    private func middle(of run: Range<Int>) -> MapPlace {
        var lat: Double = 0
        var lon: Double = 0
        for index in run {
            lat += places[cells[index].place].lat
            lon += places[cells[index].place].lon
        }
        return MapPlace(lat: lat / Double(run.count), lon: lon / Double(run.count))
    }

    private mutating func add(_ dot: MapPlace, _ kind: Kind) {
        found[kind, default: []].append(dot)
    }

    var all: [MapDots] {
        return found.map { MapDots(from: $0.key.from, to: $0.key.to, places: $0.key.places, dots: $0.value) }
            .sorted { ($0.from, $0.to, $0.places) < ($1.from, $1.to, $1.places) }
    }
}
