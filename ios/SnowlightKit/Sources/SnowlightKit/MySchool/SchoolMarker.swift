// The school's marker on the map, and its stem (approved draft 3: d3t/app.css:225-238 and
// app.js:157-166).
//
// The draft draws the marker as a 16 point round core with CSS box-shadows: a white ring
// and two pale halos by day, two glows at night, and a soft drop shadow by day. A
// box-shadow `x y b s c` on a round box of radius 8 is a circle of radius 8 + s, moved by
// (x, y), filled c, then blurred by a Gaussian whose standard deviation is b / 2; the
// layers lie under the core, the first listed on top (M1 2.6, the marker table). So the
// marker is a stack of circles, the last listed at the back; SwiftUI's blur radius is that
// standard deviation. The values are SnowlightCore's Shadows.swift and Bands.swift.
//
// The stem is 1 point wide. It starts where the callout's bottom sits, 30 above the dot,
// and stops 11.5 above it by day and 11 at night, a gradient from its top down (JS:165-166,
// CSS:232, :238). It is drawn after the core, as the draft appends it after the core.
//
// Both are drawings: hidden from VoiceOver, and they take no touch. The marker of a school
// nothing lights (route step 9, sheet D's D3: draft 3's `pin({ kind: 'none' })`, CSS:237 light,
// :231 dark) is the same core in `ink` by day and white at night, with its own ring, shadow and
// glow, and the closed marker's stem. A delay, remote learning and an early dismissal, for which the
// draft draws none, have the closed marker in their own color (lead R39: Shadows.statusMarker).
//
// The chance's marker (route step 6, sheet D's D1: draft 3's `pin({ kind: 'chance' })`,
// JS:157-166, CSS:226-236) is a 34 point ring under the dot: a full track and, over it from
// 12 o'clock and clockwise with round ends, an arc as long as the chance (JS:42-46, `gauge`),
// on a white disc with a hairline and a soft shadow in the light look (CSS:235); the dot is
// `ink`, 12 round, by day (CSS:236), and white, 16 round, with a dark ring and a glow at night
// (CSS:231). Its stem stops 17 above the dot in both looks (JS:165), at the ring's top.
//
// On a map taken far out every one of them shrinks to a small dot in its ring (SnowlightCore's FarMarker).

import SnowlightCore
import SwiftUI

/// The marker of a school with a status posted, or of one nothing lights, centred on the point it is
/// placed at.
struct SchoolMarker: View {
    let look: ResolvedAppearance
    /// The status posted; nil for a school nothing lights.
    let status: StatusKey?

    @Environment(\.markerFar) private var far

    var body: some View {
        let core = CGFloat(far.dot(Bands.length(Band.markerCore)))
        let shadow: [ShadowLayer] = self.shadow
        let fill: TokenColor = self.fill
        let layers: [DrawnShadow] = DrawnShadow.layers(far.layers(shadow)).reversed()
        ZStack {
            ForEach(layers.indices, id: \.self) { index in
                let layer = layers[index]
                Circle()
                    .fill(layer.color)
                    .frame(width: core + 2 * layer.spread, height: core + 2 * layer.spread)
                    .offset(x: layer.x, y: layer.y)
                    .blur(radius: layer.deviation)
            }
            Circle()
                .fill(Color.fixed(fill))
                .frame(width: core, height: core)
        }
        .frame(width: core, height: core)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private var fill: TokenColor {
        if let posted = status {
            return Shadows.statusMarker(posted, in: look).core
        }
        return Shadows.unlitMarker(in: look).fill
    }

    private var shadow: [ShadowLayer] {
        if let posted = status {
            return Shadows.statusMarker(posted, in: look).layers
        }
        return Shadows.unlitMarker(in: look).layers
    }
}

/// The chance's marker, centred on the point it is placed at: the ring of the chance, its
/// disc by day, and the dot.
struct ChanceMarker: View {
    let look: ResolvedAppearance
    /// The chance, 0 to 1: how far round the ring the arc runs.
    let fraction: Double

    @Environment(\.markerFar) private var far

    var body: some View {
        let near = Bands.length(Band.chanceGauge)
        let side = CGFloat(far.gauge(near))
        let stroke = side / CGFloat(near) * CGFloat(Bands.length(look == ResolvedAppearance.light ? Band.chanceGaugeStrokeLight : Band.chanceGaugeStrokeDark))
        // JS:44: R = c - sw / 2 - 0.3, the circle the stroke is centred on.
        let diameter = side - stroke - 2 * side / CGFloat(near) * CGFloat(Bands.length(Band.chanceGaugeInset))
        let ring = Shadows.chanceRing(in: look)
        let core = Shadows.chanceCore(in: look)
        let coreSide = CGFloat(far.dot(Bands.length(look == ResolvedAppearance.light ? Band.chanceCoreLight : Band.markerCore)))
        ZStack {
            if let disc = Shadows.chanceDisc(in: look) {
                ChanceMarker.layered(DrawnShadow.layers(far.layers(disc.layers)), side: side)
                Circle()
                    .fill(Color.fixed(disc.fill))
                    .frame(width: side, height: side)
            }
            Circle()
                .stroke(Color.fixed(ring.track), lineWidth: stroke)
                .frame(width: diameter, height: diameter)
                .opacity(far.gaugeSeen)
            Circle()
                .trim(from: 0, to: CGFloat(min(1, max(0, fraction))))
                .stroke(Color.fixed(ring.arc), style: StrokeStyle(lineWidth: stroke, lineCap: CGLineCap.round))
                .rotationEffect(Angle.degrees(-90))
                .frame(width: diameter, height: diameter)
                .opacity(far.gaugeSeen)
            ChanceMarker.layered(DrawnShadow.layers(far.layers(core.layers)), side: coreSide)
            Circle()
                .fill(Color.fixed(core.fill))
                .frame(width: coreSide, height: coreSide)
        }
        .frame(width: side, height: side)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// A round box's shadow, its layers in the CSS's order (the first on top), each a circle
    /// grown by its spread, moved and blurred, as SchoolMarker draws the closed one's.
    private static func layered(_ shadow: [DrawnShadow], side: CGFloat) -> some View {
        let layers = Array(shadow.reversed())
        return ZStack {
            ForEach(layers.indices, id: \.self) { index in
                let layer = layers[index]
                Circle()
                    .fill(layer.color)
                    .frame(width: side + 2 * layer.spread, height: side + 2 * layer.spread)
                    .offset(x: layer.x, y: layer.y)
                    .blur(radius: layer.deviation)
            }
        }
    }
}

/// The marker's stem: from the callout's bottom down to just above the dot, or under the
/// chance to the ring's top.
struct SchoolStem: View {
    let look: ResolvedAppearance
    /// True under the chance's marker.
    var chance: Bool = false
    var far = FarMarker.near

    var body: some View {
        let ends = Shadows.stem(in: look)
        LinearGradient(
            colors: [Color.fixed(ends.top), Color.fixed(ends.bottom)],
            startPoint: UnitPoint.top,
            endPoint: UnitPoint.bottom
        )
        .frame(width: CGFloat(Bands.length(Band.stemWidth)), height: SchoolStem.height(in: look, chance: chance, far: far))
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// Its length: from 30 above the dot to 11.5 (day) or 11 (night) above it, or to 17 under
    /// the chance (JS:165).
    static func height(in look: ResolvedAppearance, chance: Bool = false, far: FarMarker = FarMarker.near) -> CGFloat {
        let end = chance ? Bands.length(Band.chanceStemEnd) : Bands.stemEnd(in: look)
        return CGFloat(Bands.length(Band.calloutLift) - far.stemEnd(end))
    }
}
