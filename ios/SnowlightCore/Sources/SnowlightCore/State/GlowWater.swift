import Foundation

// The white map's lights as water: the app's own (ios/README.md lists every difference from the site in one place, and why).
//
// By day every lit school is a drop of one clear water. Drops that lie near each other run together, and where many are lit the
// water is deep. Two sums tell all of it. In the narrow one each school is a small round spot (`drop`), and the shore is where the
// spots together pass a level; one alone passes it `half` points from its middle. In the wide one each is a wide spot, made of the
// narrow sum by one halving and one blur (`waterHalving`, `waterBlurring`), and it says how many are lit round a place. A school
// alone is 1 in the middle of both. What the shader makes of the two is Map/Glow/glow.msl's `water`; here is what it is handed at a
// zoom.

/// The colors of the water: at the shore, in the middle and where it is deepest, each a kind of light.
struct GlowPool: Equatable, Sendable {
    let pale: [GlowColor]
    let middle: [GlowColor]
    let deep: [GlowColor]

    /// Closed, delayed, remote, early.
    static let lights = GlowPool(
        pale: [0xA4D8F5, 0xFAD489, 0xD0C0FA, 0xA0E0BF], middle: [0x2A8DD6, 0xEC961A, 0x8A69EA, 0x20A36D], deep: [0x053C74, 0xAB5E00, 0x3B1F98, 0x044C2E]
    )
    /// Tomorrow's chances are one water, deeper where the chance is higher.
    static let chances = GlowPool(pale: [0xB0E9DE], middle: [0x1FAE9B], deep: [0x045A50])

    private init(pale: [UInt32], middle: [UInt32], deep: [UInt32]) {
        (self.pale, self.middle, self.deep) = (pale.map { GlowColor($0) }, middle.map { GlowColor($0) }, deep.map { GlowColor($0) })
    }

    /// The color of the water so deep, from 0 at its palest to 1 at its deepest (glow.msl's `deeper`).
    func color(_ kind: Int, deep depth: Double) -> SIMD3<Double> {
        let (from, to) = depth < 0.5 ? (pale[kind].display, middle[kind].display) : (middle[kind].display, deep[kind].display)
        return from + (to - from) * (depth < 0.5 ? 2 * depth : 2 * depth - 1)
    }
}

/// The marks of the map's key: by day the water's own colors, a status's middle one and a chance as deep as its step's water is, and
/// by night the colors they had.
public enum MapKeyColors {
    /// How deep the water of a step is, in glow.msl's `water`: 10, 30 and 60 of 100.
    static let depths = [0.2, 0.52, 0.88]

    public static func mark(_ status: StatusKey) -> TokenPair {
        let middle = GlowPool.lights.middle.map { $0.display }
        switch status {
        case .closed:
            return pair(middle[0], .closed)
        case .delayed:
            return pair(middle[1], .delayed)
        case .remote:
            return pair(middle[2], .remote)
        case .earlyDismissal:
            return pair(middle[3], .early)
        }
    }

    public static func mark(_ step: ChanceStep) -> TokenPair {
        let water = GlowPool.chances.color(0, deep: depths[step.rawValue])
        switch step {
        case .some:
            return pair(water, .chanceLo)
        case .more:
            // The water's own shade is a hair lighter, and would be under 3 to 1 on the key's white.
            return Tokens.pair(.chance)
        case .most:
            return pair(water, .chanceInk)
        }
    }

    private static func pair(_ day: SIMD3<Double>, _ night: Token) -> TokenPair {
        let parts = [day.x, day.y, day.z].map { UInt32(($0 * 255).rounded()) }
        return TokenPair(light: TokenColor(parts[0] << 16 | parts[1] << 8 | parts[2]), dark: Tokens.pair(night).dark)
    }
}

extension GlowFrame {
    private static let zooms = [2.3, 3, 4, 5, 6, 7, 8.6, 11]

    private static func stops(_ values: [Double]) -> GlowNumbers.Stops {
        return zip(zooms, values).map { (zoom: $0, value: $1) }
    }

    /// A drop's half width, points; at zoom 11 it is its round mark's.
    private static let half = stops([1.9, 2.5, 3.3, 3.8, 4.1, 4.3, 4.5, 4.5])
    /// The narrow sum at the shore: the higher, the farther two drops reach for each other.
    private static let level = stops([0.40, 0.50, 0.62, 0.62, 0.58, 0.50, 0.38, 0.30])
    /// How much lower it is for one alone, whose bead would be lost from far out.
    private static let alone = stops([0.72, 0.50, 0.15, 0, 0, 0, 0, 0])
    /// How wide a spot of the wide sum is: its standard deviation, points.
    private static let wide = stops([4, 5, 6.2, 7, 7, 7, 7, 7])
    /// The wide sum in a storm's heart, which has the deepest color.
    private static let heart = stops([900, 620, 330, 170, 95, 60, 40, 40])
    /// So much of the wide sum closes a small gap among many.
    private static let filling = stops([14, 8, 3.2, 2.2, 2.0, 2.4, 5, 20])
    /// How deep a school alone is.
    private static let depth = stops([0.58, 0.57, 0.55, 0.54, 0.54, 0.56, 0.60, 0.72])
    /// How soon one of another kind is found inside a storm: where so many of it, times this, are more than one. Its logarithm, for a
    /// spot has to come in as slowly from one number to a small one as from one to a big one.
    private static let found = stops([0.05, 0.075, 0.18, 0.62, 1.6, 2.3, 2.8, 2.8].map { log($0) })
    /// How narrow the edge between two kinds gets inside a storm. Far out a sharp one, or small spots would be half mixed to gray;
    /// closer in a wide one, so that a spot comes in slowly.
    private static let edge: GlowNumbers.Stops = [(2.5, 0.45), (3.5, 0.6), (4.2, 1.1)]
    /// Over the roads the water is a little clearer.
    private static let clear: GlowNumbers.Stops = [(7, 1), (8, 0.9)]
    /// How far a spot of the narrow sum is drawn, in its own standard deviation.
    static let dropReach = 4.3
    /// What is left of the chances' water under what is posted.
    private static let under = 0.7
    /// Where a pool ends though its schools' ground goes on: at the sea, which has the ground's color beyond the country, and at a lake. From
    /// zoom 7 to 7.5 the map turns the sea into the land's color and brings its own lakes in, so there the sea stops being a shore, over a
    /// quarter of a zoom, while it can still be told from the land. From zoom 9 every river has the lakes' color, and would cut a line
    /// through the water.
    private static let turn = (from: 7.0, whole: 7.5)
    private static let seas: GlowNumbers.Stops = [(7, 1), (7.25, 0)]
    private static let lake = GlowColor(0xD7E0E9)
    private static let lakes: GlowNumbers.Stops = [(8.6, 1), (9, 0)]

    /// The standard deviation of a school's narrow spot, points: its middle is 1, and it passes the shore's level at the drop's half width.
    var dropSigma: Double {
        return GlowCurves.at(GlowFrame.half, view.zoom) / (-2 * log(GlowCurves.at(GlowFrame.level, view.zoom))).squareRoot()
    }

    /// One school's spot in the narrow sum.
    var drop: GlowLight {
        return GlowLight(
            core: SIMD4(Float(GlowFrame.dropReach * dropSigma * target), Float(GlowFrame.dropReach * GlowFrame.dropReach / 2), 1, 0),
            halo: SIMD4(0, 0, 1, 0)
        )
    }

    /// The narrow sum at half its size.
    public var waterHalving: GlowPass {
        return GlowPass(step: SIMD4(1 / Float(width), 1 / Float(height), 0, 1), floor: .zero)
    }

    /// How the wide sum is made of that: the blur's standard deviation and its reach, in its own pixels, and how much stronger it is then.
    var waterSpread: (sigma: Double, radius: Int, weight: Double) {
        let texel = 2 / target
        let (own, wide) = (dropSigma, GlowCurves.at(GlowFrame.wide, view.zoom))
        // The halving spreads it a little by itself: each of its pixels is a mean of four by four.
        let sigma = max(wide * wide - own * own - 0.3125 * texel * texel, 0).squareRoot() / texel
        // As far as four of it: at three a thousand schools of one city still tell, and the edge of that ran through a drop beside them as
        // fine lines.
        return (sigma: sigma, radius: Int((4 * sigma).rounded(.up)), weight: wide * wide / (own * own))
    }

    public func waterBlurring(down: Bool) -> GlowPass {
        let (at, spread) = (size(1), waterSpread)
        let along = down ? SIMD2(0, 1 / Float(at.height)) : SIMD2(1 / Float(at.width), 0)
        return GlowPass(step: SIMD4(along.x, along.y, Float(spread.sigma), Float(spread.radius)), floor: SIMD4(down ? Float(spread.weight) : 1, 1, 1, 0))
    }

    /// The water laid over the map; nil by night.
    public var water: GlowWater? {
        guard let pool = look.pool else {
            return nil
        }
        func at(_ stops: GlowNumbers.Stops) -> Float {
            return Float(GlowCurves.at(stops, view.zoom))
        }
        func color(_ of: [GlowColor], _ kind: Int) -> SIMD4<Float> {
            return SIMD4(SIMD3<Float>(of[min(kind, of.count - 1)].display), 1)
        }
        let offset = (1 - share) / 2
        let shores = self.shores
        return GlowWater(
            place: SIMD4(Float(share.x), Float(share.y), Float(offset.x), Float(offset.y)),
            shape: SIMD4(Float(dropSigma), at(GlowFrame.half), at(GlowFrame.wide), Float(view.ratio)),
            shore: SIMD4(at(GlowFrame.level), at(GlowFrame.alone), at(GlowFrame.filling), exp(at(GlowFrame.found))),
            depth: SIMD4(at(GlowFrame.heart), at(GlowFrame.depth), at(GlowFrame.clear), Float((1 - style.glyphOpacity) * (look.isUnder ? GlowFrame.under : 1))),
            beside: SIMD4(Float(0.5 * target / Double(width)), Float(0.5 * target / Double(height)), look.isRound ? 1 : 0, at(GlowFrame.edge)),
            pale0: color(pool.pale, 0), pale1: color(pool.pale, 1), pale2: color(pool.pale, 2), pale3: color(pool.pale, 3),
            middle0: color(pool.middle, 0), middle1: color(pool.middle, 1), middle2: color(pool.middle, 2), middle3: color(pool.middle, 3),
            deep0: color(pool.deep, 0), deep1: color(pool.deep, 1), deep2: color(pool.deep, 2), deep3: color(pool.deep, 3),
            beyond: shores.sea, lake: shores.lake
        )
    }

    /// The colors the sea and a lake have on the map at this zoom, and how much of a shore each is.
    private var shores: (sea: SIMD4<Float>, lake: SIMD4<Float>) {
        let none = SIMD4<Float>(-1, -1, -1, 0)
        guard let sea = look.beyond.first?.display else {
            return (sea: none, lake: none)
        }
        let turn = GlowFrame.turn
        let come = min(max((view.zoom - turn.from) / (turn.whole - turn.from), 0), 1)
        // Along the coast the sea turns later than farther out: its color is taken between the two, which are never a step of the screen apart.
        let bed = sea + (look.ground.display - sea) * (come + come * come) / 2
        let (kept, laked) = (Float(GlowCurves.at(GlowFrame.seas, view.zoom)), Float(GlowCurves.at(GlowFrame.lakes, view.zoom)))
        return (
            sea: kept > 0 ? SIMD4(SIMD3<Float>(bed), kept) : none,
            lake: view.zoom >= turn.from ? SIMD4(SIMD3<Float>(bed + (GlowFrame.lake.display - bed) * come), laked) : none
        )
    }
}
