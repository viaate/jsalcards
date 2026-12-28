import Foundation

// How the lights look at each zoom: the site's own sums (web/src/map/glow/curves.ts), written again over the site's own numbers
// (State/GlowNumbers.swift, made by ios/tools/export-glow.mjs) and held to its answers by the golden family map-glow. All sizes
// are points.
//
// Every lit school is a small bright core. The light of all of them is added up, and spreads round them at several scales at
// once, like a city's lights seen through air. From far out no core is seen alone: a narrow field, the blend, carries their light,
// raised where one school stands alone so that it can be found over the state lines, and where many pile up in a town they show
// as grain. From zoom 4.5 the cores come out of it, and from zoom 11 each school is a mark with its own shape and a small halo.

enum GlowCurves {
    /// A curve by zoom: straight between two stops, and an end stop's beyond it.
    static func at(_ stops: GlowNumbers.Stops, _ zoom: Double) -> Double {
        guard let first = stops.first, zoom > first.zoom else {
            return stops.first?.value ?? 0
        }
        for i in 1..<max(1, stops.count) where zoom <= stops[i].zoom {
            let from = stops[i - 1]
            let to = stops[i]
            return from.value + (to.value - from.value) * ((zoom - from.zoom) / (to.zoom - from.zoom))
        }
        return stops[stops.count - 1].value
    }

    static func smooth(_ from: Double, _ to: Double, _ x: Double) -> Double {
        let t = min(max((x - from) / (to - from), 0), 1)
        return t * t * (3 - 2 * t)
    }

    /// How much smaller the glow is under the zoom of a wide screen's whole country, with the map.
    static func sizeScale(_ zoom: Double) -> Double {
        return zoom < GlowNumbers.wholeSize ? pow(2, zoom - GlowNumbers.wholeSize) : 1
    }

    /// The width a core is drawn at, pixels: its own narrowed, but never under a pixel's worth.
    static func drawnSigma(_ sigma: Double, _ focus: Double) -> Double {
        return max(sigma * focus, min(sigma, GlowNumbers.coreLeast))
    }

    /// How much of the cores is shown sharp where the light is gathered on `target` pixels a point: more on fewer, which draw
    /// them wider, so that each is as bright in its middle.
    static func coreShare(_ zoom: Double, target: Double) -> Double {
        let share = at(GlowNumbers.coreShare, zoom)
        guard share > 0, target != GlowNumbers.resolution else {
            return share
        }
        let sigma = at(GlowNumbers.coreSigma, zoom)
        let focus = at(GlowNumbers.coreFocus, zoom) * sizeScale(zoom)
        func spread(_ on: Double) -> Double {
            let drawn = drawnSigma(sigma * on, focus)
            return (drawn * drawn + GlowNumbers.footprint) / (on * on)
        }
        return min(1, share * spread(target) / spread(GlowNumbers.resolution))
    }

    /// The light that shows the closed schools' blue at `display` (0 to 1): the tone map undone on its fullest channel.
    static func light(shownAt display: Double) -> Double {
        let closed = GlowColor(GlowNumbers.dark.status[0])
        let blue = GlowColor.linear(display)
        return blue / (1 - (blue * closed.luminance) / GlowNumbers.peak)
    }

    /// The field's light as shown: raised by `gain` up to one lone school's own (`knee`), and never less than it is.
    static func floored(_ total: Double, gain: Double, knee: Double) -> Double {
        guard gain > 1, total > 0 else {
            return total
        }
        let x = total / (GlowNumbers.floorRoom * knee)
        let x8 = pow(x * x, 4)
        return max(total, gain * total / pow(1 + x8, 0.125))
    }

    /// The gain that shows the knee's light as `peak`.
    static func floorGain(knee: Double, peak: Double) -> Double {
        return peak > knee ? 1 + (peak / knee - 1) * pow(1 + pow(GlowNumbers.floorRoom, -8), 0.125) : 1
    }

    /// The light of a halo exp(-a d2) (1 - d2)^2 over its disc, a share of pi.
    static func windowed(_ a: Double) -> Double {
        if a < 1e-3 {
            return 1 / 3 - a / 12
        }
        let a2 = a * a
        let a3 = a2 * a
        return 1 / a - 2 / a2 + 2 / a3 - (2 * exp(-a)) / a3
    }
}

/// A color as the light is counted in.
struct GlowColor: Equatable, Sendable {
    /// 0 to 1, as a screen is told it.
    let display: SIMD3<Double>
    /// The same as light.
    let light: SIMD3<Double>

    init(_ rgb: UInt32) {
        display = SIMD3(Double((rgb >> 16) & 0xFF), Double((rgb >> 8) & 0xFF), Double(rgb & 0xFF)) / 255
        light = SIMD3(GlowColor.linear(display.x), GlowColor.linear(display.y), GlowColor.linear(display.z))
    }

    static func linear(_ display: Double) -> Double {
        return display <= 0.04045 ? display / 12.92 : pow((display + 0.055) / 1.055, 2.4)
    }

    var luminance: Double {
        return light.x * GlowNumbers.luma[0] + light.y * GlowNumbers.luma[1] + light.z * GlowNumbers.luma[2]
    }
}

/// All that hangs on the zoom.
struct GlowStyle: Equatable, Sendable {
    let sizeScale: Double
    let coreSigma: Double
    let coreFocus: Double
    let coreShare: Double
    let denseShare: Double
    let gain: Double
    let haloRadius: Double
    let haloEnergy: Double
    /// The weight of each scale of the bloom, less the light the blend carries; the rest of the eight are none.
    let bloom: SIMD8<Double>
    let blend: Double
    let blendSigma: Double
    var floorGain = 1.0
    var floorKnee = 0.0
    let glyphOpacity: Double
    let glyphRadius: Double

    /// `lineGray` is what the lights are laid over, 0 to 1, and `target` how many pixels a point they are gathered on.
    init(zoom: Double, lineGray: Double = GlowNumbers.lineGray, target: Double = GlowNumbers.resolution) {
        let size = GlowCurves.sizeScale(zoom)
        let share = GlowCurves.coreShare(zoom, target: target)
        sizeScale = size
        coreShare = share
        coreSigma = GlowCurves.at(GlowNumbers.coreSigma, zoom)
        coreFocus = GlowCurves.at(GlowNumbers.coreFocus, zoom) * size
        denseShare = GlowCurves.at(GlowNumbers.denseShare, zoom)
        gain = GlowCurves.at(GlowNumbers.gain, zoom) * size.squareRoot()
        haloRadius = GlowCurves.at(GlowNumbers.haloRadius, zoom) * size
        haloEnergy = GlowCurves.at(GlowNumbers.haloEnergy, zoom)
        glyphOpacity = GlowCurves.smooth(GlowNumbers.glyphsFrom, GlowNumbers.glyphsWhole, zoom)
        glyphRadius = GlowCurves.at(GlowNumbers.glyphRadius, zoom)

        // The blend takes the light of the cores that is not shown, and the same share of the scales no wider than it.
        var bloom = SIMD8<Double>()
        for i in 0..<GlowNumbers.bloomWeights.count {
            bloom[i] = GlowCurves.at(GlowNumbers.bloomWeights[i], zoom) * size * size.squareRoot()
        }
        let sigma = max(GlowCurves.at(GlowNumbers.blendSigma, zoom) * size, GlowNumbers.blendLeast)
        let cut = size < 1 ? pow(size, 1.5) : 1
        let moved = 1 - share
        var blend = 0.0
        if moved > 0 {
            blend = moved * cut
            for i in 0..<GlowNumbers.bloomScales.count {
                let scale = GlowNumbers.bloomScales[i] * size
                let part = moved * min(max(1 - 2 * log2(scale / sigma), 0), 1)
                blend += bloom[i] * part
                bloom[i] *= 1 - part
            }
        }
        self.bloom = bloom
        self.blend = blend
        blendSigma = sigma

        // One light alone keeps what the cut takes, and is shown over the state lines until its core is in.
        let knee = gain * blend * coreSigma * coreSigma / (sigma * sigma)
        let uncut = knee * ((blend + (1 - share) * (1 - cut)) / max(blend, 1e-12))
        let least = GlowCurves.light(shownAt: GlowNumbers.floorOverLines * lineGray)
            * (1 - GlowCurves.smooth(GlowNumbers.floorFade.from, GlowNumbers.floorFade.to, zoom))
        floorGain = GlowCurves.floorGain(knee: knee, peak: blend > 0 ? max(uncut, least) : uncut)
        floorKnee = knee
    }

    /// The light in the middle of one light alone from far out, as shown.
    var fieldPeak: Double {
        return GlowCurves.floored(floorKnee, gain: floorGain, knee: floorKnee)
    }

    /// The width its core is drawn at, pixels.
    func drawnCore(target: Double) -> Double {
        return GlowCurves.drawnSigma(coreSigma * target, coreFocus)
    }

    /// How much of the piled cores is shown: less where they are drawn wider than they are.
    func dense(target: Double) -> Double {
        let focused = coreSigma * target * coreFocus
        let share = focused / drawnCore(target: target)
        return denseShare * min(1, share * share)
    }
}

/// One light, as the shader wants it: with d2 the squared distance over `radius`,
/// coreWeight * exp(-d2 * coreFalloff) + haloWeight * exp(-d2 * haloFalloff) * (1 - d2)^2, less the hole a mark stands in.
struct GlowKernel: Equatable, Sendable {
    /// Pixels.
    let radius: Double
    let coreFalloff: Double
    let coreWeight: Double
    let haloFalloff: Double
    let haloWeight: Double
    let hole: Double

    init(_ style: GlowStyle, target: Double) {
        let sigma = style.coreSigma * target
        let drawn = style.drawnCore(target: target)
        let wide = drawn * drawn + GlowNumbers.footprint
        let coreReach = GlowNumbers.coreReach * wide.squareRoot()
        let haloReach = style.haloRadius * target
        let hasHalo = style.haloEnergy > 0
        let radius = hasHalo ? max(haloReach, coreReach) : coreReach
        let haloSigma = GlowNumbers.haloSigmaShare * haloReach
        let falloff = radius * radius / (2 * haloSigma * haloSigma)
        self.radius = radius
        coreFalloff = radius * radius / (2 * wide)
        // A mark takes the core's place.
        coreWeight = sigma * sigma / wide * (1 - style.glyphOpacity)
        haloFalloff = falloff
        haloWeight = hasHalo ? style.haloEnergy * 2 * sigma * sigma / (radius * radius * GlowCurves.windowed(falloff)) : 0
        hole = style.glyphOpacity > 0 && hasHalo ? style.glyphRadius * target / radius * style.glyphOpacity : 0
    }
}

/// How the bloom and the blend are made: the light's own picture halved step after step, each step the next one's source, and
/// all of them added back up.
struct GlowBloom: Equatable, Sendable {
    /// The weight of each step drawn, the first of them half the light's size.
    private(set) var weights = SIMD8<Double>()
    private(set) var steps = 0
    private(set) var blur: Blur?

    /// The blend's blur, in one of the steps.
    struct Blur: Equatable, Sendable {
        /// 1 for the first step.
        let step: Int
        /// In its pixels.
        let sigma: Double
        let radius: Int
        let weight: Double
        let floorGain: Double
        let floorKnee: Double
    }

    /// `side` is the smaller side of the light's picture, in pixels.
    init(_ style: GlowStyle, target: Double, side: Int) {
        spread(style, target: target, side: side)
        guard style.blend > 0 else {
            return
        }
        // At least half blurred, so that one light alone stays as bright as it moves.
        let widest = min(style.blendSigma / 2.0.squareRoot(), GlowNumbers.blendTexel) * target
        let step = max(1, Int((log2(widest) + 1e-9).rounded(.down)))
        let texel = pow(2, Double(step)) / target
        let sigma = max(style.blendSigma * style.blendSigma - texel * texel, 0).squareRoot() / texel
        let radius = Int((3 * sigma).rounded(.up))
        // A step coarser than the blend spreads one light wider and dimmer: its floor lifts it back.
        let share = style.blendSigma / max(style.blendSigma, texel)
        let gain = style.floorGain / (share * share)
        if (radius > 0 || gain > 1) && step < steps {
            blur = Blur(step: step, sigma: sigma, radius: radius, weight: style.blend, floorGain: gain, floorKnee: style.floorKnee * share * share)
            return
        }
        // It needs none, or has no room for one: then it is its step as it is.
        if GlowBloom.halved(side, step) >= 2 && step <= weights.scalarCount {
            steps = max(steps, step)
            weights[step - 1] += style.blend
        }
    }

    static func halved(_ size: Int, _ times: Int) -> Int {
        return (0..<times).reduce(size) { size, _ in (size + 1) / 2 }
    }

    /// Shares the bloom's scales out over the steps there are, so that together they spread the light as far.
    private mutating func spread(_ style: GlowStyle, target: Double, side: Int) {
        var size = side
        var count = 0
        while count < weights.scalarCount {
            let scale = pow(2, Double(count + 1)) / target
            size = (size + 1) / 2
            if (scale / 2 >= GlowNumbers.bloomLongest * 0.99 && count > 0) || size < 2 {
                break
            }
            count += 1
        }
        guard count > 0 else {
            return
        }
        let last = count - 1
        for i in 0..<GlowNumbers.bloomScales.count {
            let at = log2(GlowNumbers.bloomScales[i] * style.sizeScale / (2 / target))
            let low = min(max(Int(at.rounded(.down)), 0), last)
            let t = min(max((pow(4, at - Double(low)) - 1) / 3, 0), 1)
            weights[low] += style.bloom[i] * (1 - t)
            weights[min(low + 1, last)] += style.bloom[i] * t
        }
        steps = count
        while steps > 0 && weights[steps - 1] < GlowNumbers.bloomLeast {
            steps -= 1
            weights[steps] = 0
        }
    }
}
