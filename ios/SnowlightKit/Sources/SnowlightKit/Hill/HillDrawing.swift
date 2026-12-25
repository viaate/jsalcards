// The snow hill, drawn once for the app: the look of the Home Screen's widget (ios/Widget/HillViews.swift) and the live card in
// Messages (Text/LiveCardView.swift). Both extensions compile this same file.
//
// The icon's own snowflake stands on the icon's white hill and fills with light from the snow up, as far as the chance. Only a
// posted closing makes it whole. Every place and size is SnowlightCore's (State/HillPlan.swift), and every color (State/HillInk.swift).

import SnowlightCore
import SwiftUI
import UIKit

// The shapes -------------------------------------------------------------------------------------

/// The hill and the snowflake at the size the phone gives, by SnowlightCore's measures (State/HillPlan.swift).
struct HillScene {
    let plan: HillPlan
    /// Points of the phone to one of the plan's.
    let unit: CGFloat
    /// The margin at both sides, in the plan's points.
    let side: CGFloat
    let snow: Path
    let flake: Path
    /// How much of the snowflake is lit, 0 to 1. The shapes stay as they are while it changes.
    var share: Double

    init(_ plan: HillPlan, unit: CGFloat, side: CGFloat, share: Double) {
        let start: CGFloat = -4
        let end: CGFloat = CGFloat(plan.width) + 4
        let edges: [CGPoint] = [start, end].map { CGPoint(x: $0, y: CGFloat(plan.hill(at: Double($0)))) }
        // One bow to each side of the snowflake, both flat at its foot.
        func hill(up: CGFloat, closedAt floor: CGFloat) -> Path {
            let top = CGPoint(x: CGFloat(plan.middle), y: CGFloat(plan.crest) - up)
            var path = Path()
            path.move(to: CGPoint(x: start, y: edges[0].y - up))
            path.addQuadCurve(to: top, control: CGPoint(x: (start + top.x) / 2, y: top.y))
            path.addQuadCurve(to: CGPoint(x: end, y: edges[1].y - up), control: CGPoint(x: (end + top.x) / 2, y: top.y))
            path.addLine(to: CGPoint(x: end, y: floor))
            path.addLine(to: CGPoint(x: start, y: floor))
            path.closeSubpath()
            return path
        }
        let zoom = CGAffineTransform(scaleX: unit, y: unit)
        self.plan = plan
        self.unit = unit
        self.side = side
        snow = hill(up: 0, closedAt: CGFloat(plan.height) + 4).applying(zoom)
        // The snowflake's foot is cut along the hill, with the icon's own gap.
        flake = HillScene.crystal(CGPoint(x: plan.middle, y: plan.foot - HillPlan.below * plan.scale), CGFloat(plan.scale))
            .intersection(hill(up: CGFloat(plan.crest - plan.foot), closedAt: -4)).applying(zoom)
        self.share = share
    }

    /// Three long arms up, three short ones under them for its foot.
    private static func crystal(_ center: CGPoint, _ scale: CGFloat) -> Path {
        let arms: [(points: [Double], turn: CGFloat)] = [
            (points: HillPlan.long, turn: 0), (points: HillPlan.long, turn: 60), (points: HillPlan.long, turn: -60),
            (points: HillPlan.short, turn: 120), (points: HillPlan.short, turn: -120), (points: HillPlan.short, turn: 180),
        ]
        return arms.reduce(Path()) { whole, arm in
            var one = Path()
            one.addLines(stride(from: 0, to: arm.points.count, by: 2).map { CGPoint(x: arm.points[$0], y: arm.points[$0 + 1]) })
            one.closeSubpath()
            let place = CGAffineTransform(translationX: center.x, y: center.y).scaledBy(x: scale, y: scale).rotated(by: arm.turn * CGFloat.pi / 180)
            return whole.union(one.applying(place))
        }
    }

    /// The snowflake is lit from here down, in points of the phone.
    var level: CGFloat {
        CGFloat(plan.level(share)) * unit
    }

    var isLit: Bool {
        level < CGFloat(plan.foot) * unit
    }

    /// A height of the plan as a part of the whole.
    func part(_ high: Double) -> CGFloat {
        CGFloat(high / plan.height)
    }
}

/// Everything below a level: what of the snowflake is lit.
struct Below: Shape {
    let level: CGFloat

    func path(in frame: CGRect) -> Path {
        Path(CGRect(x: frame.minX, y: level, width: frame.width, height: max(0, frame.maxY - level)))
    }
}

/// Only the outline of the snowflake stands in the sky: a posted status that is no closing, or one that is not new.
func isOutline(_ light: Night.Light) -> Bool {
    switch light {
    case .posted(.closed, isNew: true), .chance, .plain, .out, .pick:
        return false
    case .posted:
        return true
    }
}

/// No school is picked: a plus on the snowflake.
struct HillPlus: View {
    let hill: HillScene
    let isPlain: Bool

    var body: some View {
        let wide: CGFloat = 165 * CGFloat(hill.plan.scale) * hill.unit
        ZStack {
            Circle()
                .fill(Color.white)
            SymbolName.plus.image
                .font(Font.system(size: wide * 0.54, weight: Font.Weight.bold))
                .foregroundStyle(Color.black)
                .blendMode(isPlain ? BlendMode.destinationOut : BlendMode.normal)
        }
        .compositingGroup()
        .frame(width: wide, height: wide)
        .position(x: CGFloat(hill.plan.middle) * hill.unit, y: CGFloat(hill.plan.foot - 200 * hill.plan.scale) * hill.unit)
    }
}

// In color --------------------------------------------------------------------------------------

/// The sky by itself: the widget's ground too.
struct HillSky: View {
    let ink: HillInk
    /// Where it has its lower color, as a part of the whole.
    var end: CGFloat = 0.62

    var body: some View {
        LinearGradient(colors: ink.sky.map { Color.fixed($0) }, startPoint: UnitPoint.top, endPoint: UnitPoint(x: 0.5, y: end))
    }
}

struct HillFull: View {
    let hill: HillScene
    let light: Night.Light
    let hasSky: Bool
    var skyEnd: CGFloat = 0.62
    /// How far the light and the sky have turned to a closing's, 0 to 1: the live card's, on its way there.
    var closing: Double = 0

    var body: some View {
        let own = HillInk.of(light)
        let ink: HillInk = closing > 0 ? own.turned(to: HillInk.of(CardPlan.closing), closing) : own
        ZStack(alignment: .topLeading) {
            if hasSky {
                HillSky(ink: ink, end: skyEnd)
            }
            if isOutline(light) {
                outline(ink)
            } else {
                filled(ink)
            }
            if light == Night.Light.pick {
                HillPlus(hill: hill, isPlain: false)
            }
            snow(ink)
        }
    }

    private var isNew: Bool {
        if case .posted(_, isNew: true) = light {
            return true
        }
        return false
    }

    /// One that is not new has no glow.
    @ViewBuilder private func outline(_ ink: HillInk) -> some View {
        let color = Color.fixed(ink.light[0])
        if isNew {
            hill.flake.fill(color)
                .shadow(color: color.opacity(0.5), radius: 11 * hill.unit)
                .shadow(color: color.opacity(0.35), radius: 4 * hill.unit)
        }
        hill.flake.fill(Color.fixed(ink.dim))
        hill.flake.stroke(color.opacity(isNew ? 1 : 0.75), style: StrokeStyle(lineWidth: CGFloat(hill.plan.edge) * hill.unit, lineJoin: CGLineJoin.miter))
            .clipShape(hill.flake)
    }

    @ViewBuilder private func filled(_ ink: HillInk) -> some View {
        let color = Color.fixed(ink.light[0])
        if hill.isLit {
            hill.flake.fill(color)
                .clipShape(Below(level: hill.level))
                .shadow(color: color.opacity(0.55), radius: 13 * hill.unit)
                .shadow(color: color.opacity(0.35), radius: 4.5 * hill.unit)
        }
        hill.flake.fill(Color.fixed(ink.dim))
        if hill.isLit {
            let top = UnitPoint(x: 0.5, y: hill.part(hill.plan.top))
            hill.flake.fill(LinearGradient(colors: ink.light.map { Color.fixed($0) }, startPoint: top, endPoint: UnitPoint(x: 0.5, y: hill.part(hill.plan.foot))))
                .clipShape(Below(level: hill.level))
        }
    }

    private func snow(_ ink: HillInk) -> some View {
        let colors: [Color] = ink.snow.map { Color.fixed($0) }
        let stops: [Gradient.Stop] = [Gradient.Stop(color: colors[0], location: 0), Gradient.Stop(color: colors[1], location: 0.3), Gradient.Stop(color: colors[2], location: 1)]
        return ZStack {
            LinearGradient(stops: stops, startPoint: UnitPoint(x: 0.5, y: hill.part(hill.plan.crest)), endPoint: UnitPoint.bottom)
            // What is lit falls on the snow at its foot too.
            if case .chance = light {
                RadialGradient(
                    gradient: glow(0.36 * min(1, 0.35 + hill.share) * (1 - closing)), center: UnitPoint(x: hill.plan.middle / hill.plan.width, y: hill.part(hill.plan.crest - 6)),
                    startRadius: 0, endRadius: CGFloat(hill.plan.glow) * hill.unit
                )
            }
        }
        .clipShape(hill.snow)
    }

    private func glow(_ strength: Double) -> Gradient {
        Gradient(stops: (0 ... 12).map { step in
            let far = Double(step * step) / 144
            return Gradient.Stop(color: Color.fixed(HillInk.glow).opacity(strength * exp(-2 * far) * (1 - far) * (1 - far)), location: Double(step) / 12)
        })
    }
}

// The words --------------------------------------------------------------------------------------

/// One line of words: how large, where its baseline begins, and in which color, in points of the phone.
struct HillLine {
    let words: ShownText
    let size: CGFloat
    let isBold: Bool
    let tracking: CGFloat
    let at: CGPoint
    let color: TokenColor
    let isInSnow: Bool

    var font: UIFont {
        UIFont.systemFont(ofSize: size, weight: isBold ? UIFont.Weight.bold : UIFont.Weight.semibold)
    }
}

/// One line where it stands, in its color; white where the phone has one color for all of it.
struct HillWords: View {
    let line: HillLine
    var isPlain = false

    var body: some View {
        ShownLabel(line.words)
            .font(Font.system(size: line.size, weight: line.isBold ? Font.Weight.bold : Font.Weight.semibold))
            .tracking(line.tracking)
            .foregroundStyle(isPlain ? Color.white : Color.fixed(line.color))
            .lineLimit(1)
            .fixedSize()
            .hung(at: line.at.y)
            .padding(.leading, line.at.x)
    }
}

extension View {
    /// One line at the left edge with its baseline this far from the top. It takes no room, so it moves nothing else.
    func hung(at height: CGFloat) -> some View {
        Color.clear.overlay(alignment: .topLeading) {
            self.alignmentGuide(.top) { line in
                line[.lastTextBaseline] - height
            }
        }
    }
}
