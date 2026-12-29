import Foundation

// The lights of a map packed for the phone's graphics: where each is, what it is and since when, two groups of four numbers a
// light, in the order they are drawn. Packed as the site packs its own (web/src/map/glow/pack.ts), and away from the main thread:
// it is made once for each new set of lights, never for a picture.
//
// A place is told by two numbers a side, the second what the first one's 24 bits leave out. The shader takes the camera's place
// from the first and adds the second, so that a light stands still at street level while the map is dragged.

/// The lights of one map: the chances of the map of tomorrow's, and the posted statuses over them.
public struct GlowScene: Sendable {
    /// In the order they are drawn, none of them empty.
    public let sheets: [GlowSheet]
    /// What the next set is held against, for the schools that are new in it.
    public let lit: GlowLit

    public static let none: GlowScene = GlowScene(sheets: [], lit: GlowLit(schools: [], ofTomorrow: false, directory: nil))

    /// The lights of `live`. A school that was not lit on `before`, the same map's last lights, comes in with one soft pulse
    /// from `now` on (seconds of the caller's clock); with none before it, or on another map, nothing pulses.
    public init(_ live: MapLive, after before: GlowLit?, now: Double) {
        let ofTomorrow = live.tomorrow != nil
        let known = before.flatMap { $0.ofTomorrow == ofTomorrow && $0.directory == live.directory && !$0.schools.isEmpty ? $0.schools : nil }
        let posted = live.drawn.filter { $0.light < GlowSheet.statuses }
        let quiet = GlowFewness.calm(posted.reduce(0) { $0 + $1.places.count })
        let chances = GlowSheet(.chances, live.drawn.filter { $0.light >= GlowSheet.statuses }, known: nil, now: now, quiet: quiet)
        let lights = GlowSheet(.lights, posted, known: known, now: now, hides: chances.count > 0 ? chances.calm : 0)
        sheets = [chances, lights].filter { $0.count > 0 }
        lit = GlowLit(schools: Set(live.lights.flatMap { $0.schools }), ofTomorrow: ofTomorrow, directory: live.directory)
    }

    private init(sheets: [GlowSheet], lit: GlowLit) {
        self.sheets = sheets
        self.lit = lit
    }

    /// From when on nothing of it moves, in seconds of the clock it was made with.
    public var stillFrom: Double {
        return (sheets.map { $0.lastBorn }.max() ?? GlowSheet.always) + GlowNumbers.pulseSeconds
    }
}

/// The schools a map lit.
public struct GlowLit: Equatable, Sendable {
    let schools: Set<Int>
    let ofTomorrow: Bool
    let directory: DirectoryStamp?
}

/// Lights that are added up together.
public struct GlowSheet: Sendable {
    public enum Kind: Equatable, Hashable, Sendable, CaseIterable {
        case chances
        case lights
    }

    /// How many statuses there are, each with its own share of the light; the chances' codes come after them.
    static let statuses = 4
    /// Since when a light that does not pulse is there.
    static let always = -1e9

    public let kind: Kind
    /// Two groups a light: its place (east and south on the world, 0 to 1, then what those leave out), then when it came in
    /// (seconds), its status or its chance's step, and how much company it has (`GlowCompany`).
    public let packed: [SIMD4<Float>]
    /// One group a light: how far it is one of few (`GlowFewness`), for what the app does where the site's light is not enough.
    public let few: [SIMD4<Float>]
    /// West, north, east and south of them all, on the world.
    let bounds: SIMD4<Double>
    let lastBorn: Double
    /// How far there are few lights and no storm on the whole map, 1 to 0 (`GlowFewness`).
    public let calm: Double
    /// How few the chances under what is posted are, 1 to 0; nought where there are none (`GlowFrame.hiding`).
    public let hides: Double
    /// Whether any of them is one of few.
    public let hasFew: Bool

    public var count: Int {
        return packed.count / 2
    }

    /// `quiet` is for chances, how far what is posted over them is no storm; `hides` for what is posted.
    init(_ kind: Kind, _ groups: [MapLive.Drawn], known: Set<Int>?, now: Double, quiet: Double = 1, hides: Double = 0) {
        self.kind = kind
        self.hides = hides
        var packed = [SIMD4<Float>]()
        packed.reserveCapacity(2 * groups.reduce(0) { $0 + $1.places.count })
        var places = [SIMD2<Double>]()
        places.reserveCapacity(packed.capacity / 2)
        var bounds = SIMD4(Double.infinity, .infinity, -.infinity, -.infinity)
        var lastBorn = GlowSheet.always
        let company = GlowCompany(groups)
        // The groups are in the order drawn already: early under remote under delayed under closed.
        for group in groups {
            let status = Float(kind == .chances ? group.light - GlowSheet.statuses : group.light)
            for (at, place) in group.places.enumerated() {
                let world = SIMD2(mercatorXFromLng(place.lon), mercatorYFromLat(place.lat))
                let near = SIMD2<Float>(world)
                let rest = SIMD2<Float>(world - SIMD2<Double>(near))
                let isNew = known.map { !$0.contains(group.schools[at]) } ?? false
                packed.append(SIMD4(near.x, near.y, rest.x, rest.y))
                packed.append(SIMD4(Float(isNew ? now : GlowSheet.always), status, company.of(world), 0))
                places.append(world)
                lastBorn = isNew ? now : lastBorn
                bounds = SIMD4(lowHalf: pointwiseMin(bounds.lowHalf, world), highHalf: pointwiseMax(bounds.highHalf, world))
            }
        }
        self.packed = packed
        let told = GlowFewness.of(places)
        // Few chances shine by night as few closings do, each as much stronger as its step says: a low one stays below a high one. A
        // group beside thousands of others does not: how bright a step gets is one number for the whole map, and there it is theirs.
        // Nor do few under a storm that is posted: they would shine through it.
        let calm = kind == .lights ? told.calm : told.calm * quiet
        few = kind == .lights ? told.few : told.few.enumerated().map { at, few in
            SIMD4(few.x, few.y * Float(calm) * GlowFewness.steps[Int(packed[2 * at + 1].y)], few.z, few.w)
        }
        hasFew = told.few.contains { $0.x > 0 }
        self.calm = calm
        self.bounds = bounds
        self.lastBorn = lastBorn
    }
}

/// How far each light is from standing alone: 0 where nothing else is lit round its town, up to 1 within a storm. The app's own,
/// for the marks by day (`GlowFrame.loneMarks`). Told by the places lit round it and not by the schools, so that a whole town
/// closed alone is alone.
struct GlowCompany {
    /// The net's squares across the world, some 30 kilometers wide over the country.
    private static let across = 1024
    /// The light's own town: its square and those next to it. What is lit there is no company.
    private static let town = 1
    /// How many squares off, each way, another place still counts.
    private static let round = 4
    /// So many places round it, and a light is one of a storm's.
    private static let many: Float = 6

    private let company: [Int: Float]

    init(_ groups: [MapLive.Drawn]) {
        var lit = [Bool](repeating: false, count: GlowCompany.across * GlowCompany.across)
        var squares = [Int]()
        for group in groups {
            for place in group.places {
                let square = GlowCompany.square(SIMD2(mercatorXFromLng(place.lon), mercatorYFromLat(place.lat)))
                if !lit[square] {
                    lit[square] = true
                    squares.append(square)
                }
            }
        }
        var company = [Int: Float](minimumCapacity: squares.count)
        for square in squares {
            let round = GlowCompany.count(lit, round: square, GlowCompany.round) - GlowCompany.count(lit, round: square, GlowCompany.town)
            company[square] = min(1, Float(round) / GlowCompany.many)
        }
        self.company = company
    }

    /// Of a light at this place of the world.
    func of(_ world: SIMD2<Double>) -> Float {
        return company[GlowCompany.square(world)] ?? 0
    }

    private static func square(_ world: SIMD2<Double>) -> Int {
        func at(_ side: Double) -> Int {
            return min(max(Int(side * Double(across)), 0), across - 1)
        }
        return at(world.y) * across + at(world.x)
    }

    /// The lit squares so near to one, itself among them.
    private static func count(_ lit: [Bool], round square: Int, _ reach: Int) -> Int {
        let (y, x) = square.quotientAndRemainder(dividingBy: across)
        var count = 0
        for down in max(0, y - reach)...min(across - 1, y + reach) {
            for along in max(0, x - reach)...min(across - 1, x + reach) where lit[down * across + along] {
                count += 1
            }
        }
        return count
    }
}
