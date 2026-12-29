import Foundation

// Few lights, seen from far out: the app's own (ios/README.md lists every difference from the site in one place, and why).
//
// The site's light is made for a storm. On a map of the whole country a phone shows a point every twelve kilometers, and there
// thousands of schools add up to a light with a bright heart, and by day to wide flat shapes. A few hundred, scattered over some
// states, do not: by night each stays at the one faint brightness that a lone school is lifted to, and by day their light
// hovers about the first flat step, which cuts it into slivers and crumbs. So each light is told how far it is one of few, by
// how many are lit on the whole map; and while there is a storm, by how many are lit for a long way round it. By night one of few
// shines stronger, the more so the fewer are close by; by day it is a small round dot, one size and one strength in its group, and
// gives no flat light. Tomorrow's chances are told the same by day; by night each shines as much stronger as its step says, a low
// one far less than a high one wherever the two are, and none as much as a closed school.
//
// Where thousands are lit nothing of this is left: `few` is nought there, not small, and the picture is the site's to the last
// bit. Closer in, where one school's light is big enough to be seen, it gives way to the site's own again.

/// What one light is told of the others, four numbers as the shaders have it (`Own` in Map/Glow/glow.msl).
enum GlowFewness {
    /// So many lit on the whole map, and each is one of few; and so many, and they are a storm, thin ends and all.
    static let few = (all: 400.0, none: 2000.0)
    /// While there is a storm, a group far from it is one of few by itself: so many lit within some 700 kilometers, and so many, and
    /// it is the storm's own thin end.
    static let apart = (all: 60.0, none: 160.0)
    /// However many are lit in so few places for as far, they are a town closed alone and no storm: seen from far out it is one
    /// place, and by day it is one dot. In so many places they are what `few` says.
    static let town = (all: 3.0, none: 15.0)
    /// So many in its part of the country, and a light is one of a group: a lone school's light is as strong as the site has it, and
    /// grows from there.
    static let group = (from: 1.0, all: 12.0)
    /// So many close by, and each shines for more than itself; and so many, a whole city, and together they are bright enough. With
    /// 250 for the second a city's light sank by a third while 120 of its schools became 250.
    static let near = (all: 25.0, none: 600.0)
    /// So many in its part of the country have their full strength; more of them share it, so that no group grows brighter than a storm.
    static let full = 100.0
    /// So many places lit round it, and a dot is as small and as pale as a group's.
    static let places = (from: 1.0, all: 12.0)
    /// How much of its color a dot has: a lone school's all of it, a group's less, and less still where it is one of many, whose
    /// dots lie side by side and are strong together.
    static let tones = (group: 0.8, crowd: 0.55)
    static let crowd = (from: 60.0, all: 600.0)
    /// How much of the night's strength each step of tomorrow's chances has, the lowest first.
    static let steps: [Float] = [0.05, 0.4, 0.85]

    /// How far one of few (1) and not of a storm (0); how much of the night's strength it gets (0 to 1); how far one of a group
    /// (0 to 1), told by the places round it and not by the schools, so that a town closed alone is as strong as a school closed
    /// alone; how much of its color its dot has.
    static func told(few: Double, lit: Double, near: Double, places: Double) -> SIMD4<Float> {
        guard few > 0 else {
            return GlowFewness.storms
        }
        let grown = GlowCurves.smooth(GlowFewness.group.from, GlowFewness.group.all, lit)
        let shared = min(1, full / max(lit, 1))
        let group = GlowCurves.smooth(GlowFewness.places.from, GlowFewness.places.all, places)
        let many = GlowCurves.smooth(log(crowd.from), log(crowd.all), log(max(lit, 1)))
        let tone = 1 + (tones.group + (tones.crowd - tones.group) * many - 1) * group
        return SIMD4(Float(few), Float(few * grown * bare(near) * shared), Float(group), Float(tone))
    }

    private static func bare(_ near: Double) -> Double {
        return 1 - GlowCurves.smooth(GlowFewness.near.all, GlowFewness.near.none, near)
    }

    /// How far a map with so many lit has no storm.
    static func calm(_ lit: Int) -> Double {
        return 1 - GlowCurves.smooth(GlowFewness.few.all, GlowFewness.few.none, Double(lit))
    }

    /// A light that is the site's own.
    static let storms = SIMD4<Float>(0, 0, 1, 1)

    /// Of each light, in the order given; and how far there is neither a storm nor a whole town anywhere among them, whose light
    /// has its heart by itself.
    static func of(_ places: [SIMD2<Double>]) -> (few: [SIMD4<Float>], calm: Double) {
        let calm = calm(places.count)
        let spots = GlowCrowd.spots(places, across: 1024)
        let (wide, wideSpots) = (GlowCrowd(places, across: 128, reach: 0.025), GlowCrowd(spots, across: 128, reach: 0.025))
        let (region, regionSpots) = (GlowCrowd(places, across: 256, reach: 0.0147), GlowCrowd(spots, across: 256, reach: 0.0147))
        let town = GlowCrowd(places, across: 2048, reach: 0.0026)
        var nearest = 0.0
        let few = places.map { place -> SIMD4<Float> in
            var few = calm
            if few < 1 {
                few = max(few, 1 - GlowCurves.smooth(apart.all, apart.none, wide.round(place)))
                few = max(few, 1 - GlowCurves.smooth(GlowFewness.town.all, GlowFewness.town.none, wideSpots.round(place)))
            }
            guard few > 0 else {
                return GlowFewness.storms
            }
            let near = town.round(place)
            nearest = max(nearest, near)
            return told(few: few, lit: region.round(place), near: near, places: regionSpots.round(place))
        }
        return (few: few, calm: calm * bare(nearest))
    }

    /// The same for tomorrow's chances, whose steps are held against each other all over the map, by `calm` and by how much of the
    /// night's strength each gets. One alone is one of a group as soon as lower ones are a group anywhere, and only those of its own
    /// step are close by or share the strength with it. Told as closings are, a high one alone was darker than a group of low ones far
    /// from it, and a high town darker than a city with one low chance for all of its schools.
    static func chances(_ places: [SIMD2<Double>], steps: [Int], told: [SIMD4<Float>], calm: Double) -> [SIMD4<Float>] {
        guard calm > 0 else {
            return told.map { SIMD4($0.x, 0, $0.z, $0.w) }
        }
        let region = GlowCrowd(places, across: 256, reach: 0.0147)
        var grown = places.map { GlowCurves.smooth(group.from, group.all, region.round($0)) }
        var (strength, lower) = ([Double](repeating: 0, count: places.count), 0.0)
        for step in GlowFewness.steps.indices {
            let own = places.indices.filter { steps[$0] == step }
            let alike = own.map { places[$0] }
            let (wide, town) = (GlowCrowd(alike, across: 256, reach: 0.0147), GlowCrowd(alike, across: 2048, reach: 0.0026))
            for at in own {
                grown[at] = max(grown[at], lower)
                strength[at] = grown[at] * bare(town.round(places[at])) * min(1, full / max(wide.round(places[at]), 1))
            }
            lower = own.reduce(lower) { max($0, grown[$1]) }
        }
        return places.indices.map { at in
            let few = told[at]
            return SIMD4(few.x, few.x * Float(calm * strength[at]) * GlowFewness.steps[steps[at]], few.z, few.w)
        }
    }
}

/// How many lights there are round a place: those near by count whole, those farther off less and less, and none counts beyond
/// `reach`. Soft, so that a light more or less never changes the count by more than one.
struct GlowCrowd {
    private let across: Int
    private let reach: Double
    private var counts: [Int: Double] = [:]

    /// `reach` in shares of the world: 0.001 is some 30 kilometers over the country.
    init(_ places: [SIMD2<Double>], across: Int, reach: Double) {
        self.across = across
        self.reach = reach
        for place in places {
            counts[GlowCrowd.square(place, across), default: 0] += 1
        }
    }

    func round(_ place: SIMD2<Double>) -> Double {
        let side = Double(across)
        func squares(_ at: Double) -> ClosedRange<Int> {
            let first = min(max(Int((at - reach) * side), 0), across - 1)
            return first...max(first, min(Int((at + reach) * side), across - 1))
        }
        var sum = 0.0
        for down in squares(place.y) {
            for along in squares(place.x) {
                guard let count = counts[down * across + along] else {
                    continue
                }
                let off = (SIMD2(Double(along), Double(down)) + 0.5) / side - place
                let far = (off * off).sum().squareRoot() / reach
                sum += count * (1 - GlowCurves.smooth(0.5, 1, far))
            }
        }
        return sum
    }

    /// The places themselves, those of one square as one.
    static func spots(_ places: [SIMD2<Double>], across: Int) -> [SIMD2<Double>] {
        var seen = Set<Int>()
        return places.filter { seen.insert(square($0, across)).inserted }
    }

    private static func square(_ place: SIMD2<Double>, _ across: Int) -> Int {
        func at(_ side: Double) -> Int {
            return min(max(Int(side * Double(across)), 0), across - 1)
        }
        return at(place.y) * across + at(place.x)
    }
}

extension GlowFrame {
    /// How far the lights of few are drawn the app's way at a zoom: by night their light, by day their dots. By night it goes slowly: a
    /// state with forty schools closed was duller at zoom 5 than from far out.
    private static let fewByNight: GlowNumbers.Stops = [(3, 1), (6.5, 0)]
    private static let dotsByDay: GlowNumbers.Stops = [(6, 1), (7.5, 0)]
    private static let bareByDay: GlowNumbers.Stops = [(5, 1), (6.5, 0)]
    /// So long a dot stays solid, and shrinks to the size of the light's own point, which then takes its place.
    private static let solidByDay: GlowNumbers.Stops = [(8, 1), (8.6, 0)]
    private static let pointSize: GlowNumbers.Stops = [(6.5, 1), (8, 0.58)]
    /// How many times stronger one of few shines by night: where there is no storm on the map, and beside one.
    private static let stronger = (calm: 6.0, beside: 12.0)
    /// The site lifts the light of one school to where it is seen, and holds the light of some more at that. Where there is no
    /// storm, it is held only at so many times as much, and so each of few has a heart and a soft edge and is no flat disc.
    private static let room = 6.0
    /// By day the flat light comes back under the dots first, and only then the dots shrink away: between these shares of few.
    private static let flatLight = (none: 0.7, all: 0.3)
    private static let dots = (none: 0.0, all: 0.5)
    /// Closer in a dot goes where there is light all round it, as in a town closed alone; two schools side by side light only one side
    /// of each other, and keep theirs: between so many first flat steps of light, the mean of its four sides. A group's keep theirs
    /// anyway, all alike.
    private static let kept = (all: 1.6, none: 3.0)
    /// A group's dot against a lone school's mark.
    private static let dotSize: GlowNumbers.Stops = [(2, 0.66), (3, 0.72), (4.5, 1)]

    /// What is made of the few, in this picture; where there are none it is the site's.
    public var few: GlowFew {
        return few(isRim: false)
    }

    /// The same for the rims of the dots, which are drawn first.
    public var fewRims: GlowFew {
        return few(isRim: true)
    }

    private func few(isRim: Bool) -> GlowFew {
        func at(_ stops: GlowNumbers.Stops, _ isDay: Bool) -> Double {
            return look.isFlat == isDay ? GlowCurves.at(stops, view.zoom) : 0
        }
        let more = GlowFrame.stronger.beside + (GlowFrame.stronger.calm - GlowFrame.stronger.beside) * calm - 1
        return GlowFew(
            share: SIMD4(Float(at(GlowFrame.fewByNight, false) * more), Float(at(GlowFrame.dotsByDay, true)), Float(at(GlowFrame.bareByDay, true)), Float(at(GlowFrame.solidByDay, true))),
            // Over the greens of tomorrow's chances what is posted is never pale.
            dot: SIMD4(Float(GlowCurves.at(GlowFrame.dotSize, view.zoom)), look.isOver ? 1 : 0, Float(GlowCurves.at(GlowFrame.pointSize, view.zoom)), isRim ? 1 : 0),
            turn: SIMD4(Float(GlowFrame.dots.none), Float(GlowFrame.dots.all), Float(GlowFrame.flatLight.all), Float(GlowFrame.flatLight.none)),
            kept: SIMD4(Float(GlowFrame.kept.all), Float(GlowFrame.kept.none), 0, 0),
            ground: SIMD4(SIMD3<Float>(look.ground.display), 1)
        )
    }

    /// Where few chances are lit each step has a light and a most of its own, so that the three are told from each other at one glance
    /// and the brightest stays under a closed school. To zoom 6.5 wholly: there each school's own point is seen, and the highest
    /// step's was as bright as a closed school's.
    private static let chancesByNight: GlowNumbers.Stops = [(6.5, 1), (8, 0)]
    /// The two lower steps are held low far out, where the schools of a town lie on each other and many low ones would add up to a high
    /// one. Closer in each is a point of its own among the gray dots of all schools, and has to stand out of them.
    private static let pointsByNight: GlowNumbers.Stops = [(4.5, 0), (6, 1)]
    /// How much brighter the highest step is where its light is dim, on a map with thousands of chances.
    private static let dimmest = 0.4

    /// The light of a color, and the brightest it gets.
    func light(of at: Int) -> SIMD4<Float> {
        let share = calm * GlowCurves.at(GlowFrame.chancesByNight, view.zoom)
        guard let few = look.few, share > 0 else {
            return SIMD4(SIMD3<Float>(look.lights[at]), look.most[at])
        }
        let light = look.lights[at] + (few.lights[at] - look.lights[at]) * share
        let most = Double(look.most[at])
        let held = few.most[at] + (few.mostClose[at] - few.most[at]) * GlowCurves.at(GlowFrame.pointsByNight, view.zoom)
        return SIMD4(SIMD3<Float>(light), Float(most + (held - most) * share))
    }

    /// The highest chance has the palest color, and a pale color shown dim is a gray one. So its light is the chances' own teal where
    /// it is dim and its own pale one where it is bright, however many are lit. And where thousands share one faint brightness it
    /// is brighter than the step below, which few have by their strength.
    var deep: SIMD4<Float> {
        guard let teal = look.deep else {
            return .zero
        }
        return SIMD4(SIMD3<Float>(teal), Float(1 + GlowFrame.dimmest * (1 - calm) * GlowCurves.at(GlowFrame.fewByNight, view.zoom)))
    }

    /// Few chances shine brighter than many, so what is posted hides more of them, and keeps the colors it had over them.
    var hiding: Float {
        return look.isOver && !look.isFlat ? Float(0.4 * hides * GlowCurves.at(GlowFrame.fewByNight, view.zoom)) : 0
    }

    /// What the site's lift of one school's light is multiplied by: how high it goes on, and what keeps that one school as it is.
    var lift: (gain: Double, knee: Double) {
        let share = look.isFlat ? 0 : calm * GlowCurves.at(GlowFrame.fewByNight, view.zoom)
        guard share > 0 else {
            return (gain: 1, knee: 1)
        }
        let knee = 1 + (GlowFrame.room - 1) * share
        func bent(_ room: Double) -> Double {
            return pow(1 + pow(room, -8), 0.125)
        }
        return (gain: bent(GlowNumbers.floorRoom * knee) / bent(GlowNumbers.floorRoom), knee: knee)
    }
}
