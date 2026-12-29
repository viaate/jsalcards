import Foundation

// One picture of the lights, worked out before it is drawn: how big the picture is that their light is gathered on, how it is
// spread, and what each of the shaders is handed (Map/Glow/glow.msl, whose structs are the ones here, line by line). The sums
// are those of the site's own frame (web/src/map/glow/GlowLayer.ts `beginFrame` and what its draw calls set), held to it by the
// golden family map-glow; what is the app's own is said where it stands.

/// The map as it stands in one picture.
public struct GlowView: Equatable, Sendable {
    /// Points.
    let size: SIMD2<Double>
    /// How many of the screen's pixels a point has.
    let ratio: Double
    let zoom: Double
    /// Lays the world, 0 to 1, on the picture.
    let matrix: GlowMatrix
    /// The camera's place on the world.
    let center: SIMD2<Double>

    public init(size: SIMD2<Double>, ratio: Double, zoom: Double, matrix: GlowMatrix, center: MapPlace) {
        self.size = size
        self.ratio = ratio
        self.zoom = zoom
        self.matrix = matrix
        self.center = SIMD2(mercatorXFromLng(center.lon), mercatorYFromLat(center.lat))
    }
}

/// The colors a look draws one sheet of lights with, and what else of it hangs on the look.
public struct GlowLook: Equatable, Sendable {
    /// Each color's light and the brightest it gets, where few are lit: far out, and close in (`GlowFrame.pointsByNight`).
    struct Few: Equatable, Sendable {
        let lights: [SIMD3<Double>]
        let most: SIMD4<Double>
        let mostClose: SIMD4<Double>
    }

    /// By day the lights lie on the map as water (`GlowFrame.water`); by night their light is added to the map.
    public let isFlat: Bool
    /// Whether it is laid over the lights of the chances, which it then hides.
    public let isOver: Bool
    /// Whether what is posted is laid over it.
    let isUnder: Bool
    /// The colors of the water; nil by night.
    let pool: GlowPool?
    let colors: [GlowColor]
    /// Whether every mark is a round one: a chance's step is told by its color alone.
    let isRound: Bool
    /// The same as light, by how much of it one light gives.
    let lights: [SIMD3<Double>]
    /// The brightest each color's light gets, however many lights add up.
    let most: SIMD4<Float>
    /// The same two where a map has few of tomorrow's chances, by night; nil for all else (`GlowFrame.light(of:)`).
    let few: Few?
    /// The chances' teal at a luminance of 1, for the highest step where its light is dim, by night; nil for all else.
    let deep: SIMD3<Double>?
    let tones: [Double]
    let outline: GlowColor
    let outlineWidth: Double
    let beyond: [GlowColor]
    let ground: GlowColor
    /// The gray of what the lights are laid over, 0 to 1.
    let lineGray: Double

    /// `overChances` is for posted statuses drawn over the lights of tomorrow's chances, `underPosted` for those chances.
    public init(_ look: MapLook, _ kind: GlowSheet.Kind, overChances: Bool = false, underPosted: Bool = false) {
        let own = look == .dark ? GlowNumbers.dark : GlowNumbers.light
        isFlat = own.isFlat
        isRound = kind == .chances
        isOver = kind == .lights && overChances
        isUnder = kind == .chances && underPosted
        pool = own.isFlat ? (kind == .chances ? .chances : .lights) : nil
        outline = GlowColor(own.outline)
        outlineWidth = own.outlineWidth
        beyond = own.beyond.map { GlowColor($0) }
        ground = GlowColor(own.ground)
        switch kind {
        case .lights:
            colors = own.status.map { GlowColor($0) }
            lights = colors.map { $0.light }
            most = SIMD4(repeating: Float(GlowNumbers.peak))
            (few, deep) = (nil, nil)
            // Laid on thin over the chances' own color, a status' would not be told.
            tones = overChances ? GlowLook.overTones : GlowNumbers.tones
            // By day the site's steps fall where the night's light would, whatever its lines' color.
            lineGray = own.isFlat ? GlowNumbers.lineGray : max(own.lineGray / 255, overChances ? GlowLook.chanceGray : 0)
        case .chances:
            // The app's own: the site draws no chances. Each step's light is its color's own, as a status' is, and a low one's
            // twice that, or one school of it would not be found. However many schools have it, a step stays below the next one,
            // so that a whole state of low chances is not taken for a storm.
            let steps = [Token.chanceLo, .chance, .chanceInk].map { token -> GlowColor in
                let pair = Tokens.pair(token)
                let color = look == .dark ? pair.dark : pair.light
                return GlowColor(UInt32(color.red) << 16 | UInt32(color.green) << 8 | UInt32(color.blue))
            }
            colors = steps + [steps[2]]
            // By day a light's strength only says how far its step reaches, so there all have a closed school's.
            lights = own.isFlat ? colors.map { _ in GlowColor(own.status[0]).light } : [2 * colors[0].light] + colors[1...].map { $0.light }
            most = SIMD4(0.2, 0.5, Float(GlowNumbers.peak), Float(GlowNumbers.peak))
            // The middle step's color is the deepest of the three. The other two are grayer, for words and soft fills.
            let teal = steps[1].light / steps[1].luminance
            deep = own.isFlat ? nil : teal
            few = own.isFlat ? nil : Few(
                lights: [4.2 * steps[0].luminance * teal, 1.05 * steps[1].light, 0.95 * steps[2].light, 0.95 * steps[2].light],
                most: SIMD4(0.1, 0.2, 0.52, 0.52), mostClose: SIMD4(0.15, 0.25, 0.52, 0.52)
            )
            // By day the color itself says the step, and a pale one laid on thin would not be seen.
            tones = GlowLook.chanceTones
            lineGray = own.isFlat ? GlowNumbers.lineGray : own.lineGray / 255
        }
    }

    private static let chanceTones = [0.55, 0.72, 0.92]
    private static let overTones = [0.7, 0.85, 0.92]
    private static let chanceGray = 0.4
}

/// One sheet's light in one picture.
public struct GlowFrame: Sendable {
    let view: GlowView
    public let look: GlowLook
    let style: GlowStyle
    /// Pixels a point of the picture the light is gathered on.
    let target: Double
    /// That picture's size, with room round the map for the lights just outside it.
    public let width: Int
    public let height: Int
    /// The map's share of it.
    let share: SIMD2<Double>
    let bloom: GlowBloom
    let dense: Double
    /// How far the whole map has few lights and no storm (`GlowSheet.calm`): the app's own, and nought is the site's picture.
    let calm: Double
    /// How few the chances are that this light is laid over (`GlowSheet.hides`): the app's own.
    let hides: Double

    public init(_ view: GlowView, look: GlowLook, calm: Double = 0, hides: Double = 0) {
        let room = view.size + 2 * GlowNumbers.margin
        let target = min(
            GlowNumbers.resolution,
            view.ratio,
            max(min(1, view.ratio), (GlowNumbers.targetLargest / (room.x * room.y)).squareRoot())
        )
        self.view = view
        self.look = look
        self.calm = calm
        self.hides = hides
        self.target = target
        style = GlowStyle(zoom: view.zoom, lineGray: look.lineGray, target: target)
        width = max(1, Int((room.x * target).rounded(.up)))
        height = max(1, Int((room.y * target).rounded(.up)))
        share = view.size * target / SIMD2(Double(width), Double(height))
        bloom = GlowBloom(style, target: target, side: min(width, height))
        dense = style.dense(target: target)
    }

    /// How many times the light is halved.
    public var steps: Int {
        return bloom.steps
    }

    /// The size of the picture after so many halvings.
    public func size(_ step: Int) -> (width: Int, height: Int) {
        return (GlowBloom.halved(width, step), GlowBloom.halved(height, step))
    }

    /// The weight of a step, the first of them 1.
    public func weight(_ step: Int) -> Double {
        return bloom.weights[step - 1]
    }

    /// The step the blend is blurred in, or nil for none.
    public var blurStep: Int? {
        return bloom.blur?.step
    }

    /// How many times halved the smallest picture is that it takes, and beside which of them it takes one more: by day the water has its
    /// narrow sum and, half that size, its wide one.
    public var pictures: (halved: Int, aside: Int?) {
        return look.isFlat ? (halved: 1, aside: 1) : (halved: steps, aside: blurStep)
    }

    /// Whether the light is seen at all: by day it has given way to the marks close up.
    public var hasLight: Bool {
        return !look.isFlat || style.glyphOpacity < 1
    }

    /// Whether each school has its own mark, as from zoom 10.5 on.
    public var hasMarks: Bool {
        return style.glyphOpacity > 0
    }

    /// Where the blend's blur has light to spread, or by day the water's, in the pixels of its step; nil for all of it.
    public func blurred(_ sheet: GlowSheet) -> (across: GlowBox, down: GlowBox)? {
        guard let (step, radius) = look.isFlat ? (1, waterSpread.radius) : bloom.blur.map({ ($0.step, $0.radius) }) else {
            return nil
        }
        let reach = Double(gathering.core.x) * (1 + GlowNumbers.pulseGrow)
        var box = GlowBox.lit(sheet.bounds, by: view.matrix, scale: share, size: size(0), reach: reach)
        for step in 0..<step {
            box = box?.halved(from: size(step), to: size(step + 1))
        }
        return box?.blurred(size: size(step), radius: radius)
    }

    // What the shaders are handed -----------------------------------------------------------------------------------------------

    /// The world on a surface as big as `share` says of the map: the light's own picture, or the screen with room round it.
    func place(share: SIMD2<Double>, now: Double, pulses: Bool) -> GlowPlace {
        let origin = SIMD2<Float>(view.center)
        let laid = view.matrix.from(origin)
        return GlowPlace(
            x: SIMD4<Float>(laid.x), y: SIMD4<Float>(laid.y), z: SIMD4<Float>(laid.z), w: SIMD4<Float>(laid.w),
            origin: SIMD4(origin.x, origin.y, Float(share.x), Float(share.y)),
            time: SIMD4(Float(now), pulses ? 1 : 0, 0, 0)
        )
    }

    /// The world on the light's own picture.
    public func gathered(now: Double, pulses: Bool) -> GlowPlace {
        return place(share: share, now: now, pulses: pulses)
    }

    /// How far outside the map a mark's middle may be and still reach it, pixels.
    public var reach: Int {
        let mark = max(GlowNumbers.diamond * 1.4 * style.glyphRadius, cover) * view.ratio
        return Int((mark + look.outlineWidth * view.ratio + GlowNumbers.markEdge).rounded(.up))
    }

    /// The world on the screen's own pixels, with `reach` of them round the map.
    public func laid(now: Double, pulses: Bool) -> GlowPlace {
        let pixels = view.size * view.ratio
        return place(share: pixels / (pixels + 2 * Double(reach)), now: now, pulses: pulses)
    }

    /// One light as it is gathered: by day a drop of the water.
    public var gathering: GlowLight {
        return look.isFlat ? drop : light
    }

    var light: GlowLight {
        let kernel = GlowKernel(style, target: target)
        return GlowLight(
            core: SIMD4(Float(kernel.radius), Float(kernel.coreFalloff), Float(kernel.coreWeight), Float(kernel.hole)),
            halo: SIMD4(Float(kernel.haloFalloff), Float(kernel.haloWeight), Float(style.gain), 0)
        )
    }

    /// The halving that makes `step`, from the one before it.
    public func halving(_ step: Int) -> GlowPass {
        let from = size(step - 1)
        // Only the light's own pixels are eased, so that no pile of lights blooms without end.
        return GlowPass(step: SIMD4(1 / Float(from.width), 1 / Float(from.height), step == 1 ? 1 : 0, 1), floor: .zero)
    }

    /// The adding back of `step` to the one before it, which is scaled by its own weight first.
    public func adding(_ step: Int) -> GlowPass {
        let from = size(step)
        return GlowPass(step: SIMD4(1 / Float(from.width), 1 / Float(from.height), 0, step == steps ? Float(weight(step)) : 1), floor: .zero)
    }

    /// The blend's blur along one side; the second pass, down, adds it at its weight and lifts one light alone.
    public func blurring(down: Bool) -> GlowPass {
        guard let blur = bloom.blur else {
            return GlowPass(step: .zero, floor: .zero)
        }
        let at = size(blur.step)
        let along = down ? SIMD2(0, 1 / Float(at.height)) : SIMD2(1 / Float(at.width), 0)
        return GlowPass(
            step: SIMD4(along.x, along.y, Float(blur.sigma), Float(blur.radius)),
            floor: SIMD4(down ? Float(blur.weight) : 1, down ? Float(blur.floorGain * lift.gain) : 1, down ? Float(blur.floorKnee * lift.knee) : 1, 0)
        )
    }

    /// The light laid over the map.
    public var laying: GlowLaying {
        let step = size(steps > 0 ? 1 : 0)
        let lone = GlowKernel(style, target: target).coreWeight * style.gain
        // The field round a pile of cores is asked for five of the blend's widths away.
        let far = 5 * style.blendSigma * target
        let offset = (1 - share) / 2
        func color(_ at: Int) -> GlowColor {
            return look.colors[at]
        }
        func display(_ of: GlowColor) -> SIMD4<Float> {
            return SIMD4(SIMD3<Float>(of.display), 1)
        }
        func ground(_ at: Int) -> SIMD4<Float> {
            return at < look.beyond.count ? display(look.beyond[at]) : SIMD4(repeating: -1)
        }
        return GlowLaying(
            place: SIMD4(Float(share.x), Float(share.y), Float(offset.x), Float(offset.y)),
            bloom: SIMD4(1 / Float(step.width), 1 / Float(step.height), steps == 0 ? 0 : steps == 1 ? Float(weight(1)) : 1, Float(style.coreShare)),
            // The grain where lights pile up is the night's alone.
            dense: SIMD4(look.isFlat ? 0 : Float(dense), Float(GlowNumbers.denseCap), Float(max(lone, 1e-6)), Float(max(style.fieldPeak, 1e-6))),
            gate: SIMD4(Float(GlowNumbers.denseGate.from), Float(GlowNumbers.denseGate.to), Float(GlowNumbers.denseField.from), Float(GlowNumbers.denseField.to)),
            reach: SIMD4(Float(far / Double(width)), Float(far / Double(height)), Float(look.outlineWidth * view.ratio), Float(1 - style.glyphOpacity)),
            light0: light(of: 0), light1: light(of: 1), light2: light(of: 2), light3: light(of: 3),
            color0: display(color(0)), color1: display(color(1)), color2: display(color(2)), color3: display(color(3)),
            steps: SIMD4(Float(GlowNumbers.steps[0]), Float(GlowNumbers.steps[1]), Float(GlowNumbers.steps[2]), hiding),
            tones: SIMD4(Float(look.tones[0]), Float(look.tones[1]), Float(look.tones[2]), 0),
            outline: display(look.outline),
            beyond0: ground(0), beyond1: ground(1),
            deep: deep
        )
    }

    /// The schools' marks, close up.
    public var marks: GlowMarks {
        let radius = style.glyphRadius * view.ratio
        func color(_ at: Int) -> SIMD4<Float> {
            return SIMD4(SIMD3<Float>(look.colors[at].display), 1)
        }
        return GlowMarks(
            shape: SIMD4(Float(radius), Float(style.glyphOpacity), Float(max(1.5 * view.ratio, radius * 0.36)), Float(look.outlineWidth * view.ratio)),
            kind: SIMD4(look.isRound ? 1 : 0, 0, 0, 0),
            outline: SIMD4(SIMD3<Float>(look.outline.display), 1),
            color0: color(0), color1: color(1), color2: color(2), color3: color(3)
        )
    }

    // The app's own -------------------------------------------------------------------------------------------------------------

    /// How far a lit school's plain dot is covered, points: its light stands in its place, as on the site, which leaves the dot
    /// out. Nought where the map has no dots yet.
    private var cover: Double {
        return view.zoom < GlowNumbers.dotsFrom ? 0 : GlowCurves.at(GlowNumbers.dotRadius, view.zoom) + 0.5
    }

    public var covers: GlowCover? {
        guard cover > 0 else {
            return nil
        }
        return GlowCover(shape: SIMD4(Float(cover * view.ratio), 0, 0, 0), color: SIMD4(SIMD3<Float>(look.ground.display), 1))
    }
}

// The shaders' own structs, in groups of four numbers and nothing between them.

/// Where the world lies: the matrix' columns, the origin and the map's share of the surface, and the clock.
public struct GlowPlace: Equatable, Sendable {
    let x: SIMD4<Float>
    let y: SIMD4<Float>
    let z: SIMD4<Float>
    let w: SIMD4<Float>
    let origin: SIMD4<Float>
    let time: SIMD4<Float>
}

/// One light: radius, core falloff, core weight, hole; halo falloff, halo weight, gain.
public struct GlowLight: Equatable, Sendable {
    let core: SIMD4<Float>
    let halo: SIMD4<Float>
}

/// One step of the bloom or of the blend's blur: a pixel's size along and down and two numbers more; scale, floor's gain, knee.
public struct GlowPass: Equatable, Sendable {
    let step: SIMD4<Float>
    let floor: SIMD4<Float>
}

/// The light laid over the map. The app's own are `steps.w`, how much more of the chances what is posted hides, and `deep`: the highest
/// chance's teal where it is dim, and how many times brighter it is there; nought for all else.
public struct GlowLaying: Equatable, Sendable {
    let place: SIMD4<Float>
    let bloom: SIMD4<Float>
    let dense: SIMD4<Float>
    let gate: SIMD4<Float>
    let reach: SIMD4<Float>
    let light0: SIMD4<Float>
    let light1: SIMD4<Float>
    let light2: SIMD4<Float>
    let light3: SIMD4<Float>
    let color0: SIMD4<Float>
    let color1: SIMD4<Float>
    let color2: SIMD4<Float>
    let color3: SIMD4<Float>
    let steps: SIMD4<Float>
    let tones: SIMD4<Float>
    let outline: SIMD4<Float>
    let beyond0: SIMD4<Float>
    let beyond1: SIMD4<Float>
    let deep: SIMD4<Float>
}

/// The schools' marks: radius, opacity, ring's width and ink's; whether they are all round; the colors.
public struct GlowMarks: Equatable, Sendable {
    let shape: SIMD4<Float>
    let kind: SIMD4<Float>
    let outline: SIMD4<Float>
    let color0: SIMD4<Float>
    let color1: SIMD4<Float>
    let color2: SIMD4<Float>
    let color3: SIMD4<Float>
}

/// What lies over a lit school's plain dot: its radius and the ground's color.
public struct GlowCover: Equatable, Sendable {
    let shape: SIMD4<Float>
    let color: SIMD4<Float>
}

/// The app's own, for few lights far out (`GlowFewness`): how much stronger each of them shines by night.
public struct GlowFew: Equatable, Sendable {
    let share: SIMD4<Float>
}

/// The app's own, the light by day as water (`GlowFrame.water`): the map's share of the pictures; a spot's standard deviation in the
/// narrow sum, a drop's half width, a spot's in the wide sum, and the screen's pixels a point; the shore's level, how much lower for one
/// alone, what closes a gap, how soon another kind is found; a storm's heart, how deep one alone is, how clear, how much is shown; half a
/// point in the pictures along and down, whether they are chances, the narrowest edge between two kinds; the colors at the shore, in the
/// middle and where it is deepest; the ground beyond the country and a lake's, each with how much of a shore it is.
public struct GlowWater: Equatable, Sendable {
    let place: SIMD4<Float>
    let shape: SIMD4<Float>
    let shore: SIMD4<Float>
    let depth: SIMD4<Float>
    let beside: SIMD4<Float>
    let pale0: SIMD4<Float>
    let pale1: SIMD4<Float>
    let pale2: SIMD4<Float>
    let pale3: SIMD4<Float>
    let middle0: SIMD4<Float>
    let middle1: SIMD4<Float>
    let middle2: SIMD4<Float>
    let middle3: SIMD4<Float>
    let deep0: SIMD4<Float>
    let deep1: SIMD4<Float>
    let deep2: SIMD4<Float>
    let deep3: SIMD4<Float>
    let beyond: SIMD4<Float>
    let lake: SIMD4<Float>
}
