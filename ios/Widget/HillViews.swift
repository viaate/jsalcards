// The look "Snow hill": the app's icon come to life. The icon's own snowflake stands on the icon's white hill, and it is the
// gauge: it fills with light from the snow up, as far as the chance. Only a posted closing makes it whole, and then the sky is
// the blue of the closed card. Every other posted status is its outline, in its own color. Everything is drawn here from the
// icon's own points; there is no picture file and no map.
//
// It says what the night map says, by the same words (SnowlightCore's Night). On the small and the large one the big word stands in
// the snow, on the medium one in the sky beside the snowflake.
//
// On tinted and clear Home Screens the system keeps only how see-through a thing is. There a dark pane keeps the wallpaper
// quiet, the snow is white, and what is written in the snow is cut out of it, so that the pane shows through the letters.
//
// Every place and size is SnowlightCore's (State/HillPlan.swift).

import SnowlightCore
import SwiftUI
import UIKit
import WidgetKit

struct HillFace: View {
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var hasGround
    @Environment(\.widgetContentMargins) private var margins
    @ScaledMetric(relativeTo: .footnote) var setting: CGFloat = 1
    let entry: HomeEntry
    let size: NightSize

    var body: some View {
        GeometryReader { room in
            stage(room.size)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(entry.glance.nightSpoken.text)
        .widgetURL(entry.glance.page)
        .containerBackground(for: .widget) {
            HillSky(ink: HillInk.of(entry.glance.night.light))
        }
    }

    private func stage(_ room: CGSize) -> some View {
        let night: Night = entry.glance.night
        let hill = HillScene(size, share: night.share, margin: margins.leading, in: room)
        let text = HillText(night: night, name: entry.glance.school, hill: hill, grown: min(max(setting, 1), 1.25))
        let isPlain: Bool = mode != WidgetRenderingMode.fullColor
        return ZStack(alignment: .topLeading) {
            if isPlain {
                HillPlain(hill: hill, light: night.light, lines: text.lines.filter { $0.isInSnow })
            } else {
                HillFull(hill: hill, light: night.light, hasSky: hasGround)
                    .mask {
                        // In StandBy there is no tile around a widget: the snow fades into the black there.
                        if hasGround {
                            Rectangle()
                        } else {
                            RoundedRectangle(cornerRadius: 30, style: .continuous)
                                .inset(by: 4)
                                .blur(radius: 4)
                        }
                    }
            }
            ForEach(text.lines.indices, id: \.self) { at in
                if !isPlain || !text.lines[at].isInSnow {
                    line(text.lines[at], isPlain: isPlain)
                }
            }
        }
        .frame(width: room.width, height: room.height)
    }

    private func line(_ line: HillLine, isPlain: Bool) -> some View {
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

private extension Color {
    static func fixed(_ color: TokenColor) -> Color {
        Color(uiColor: UIColor.fixed(color))
    }
}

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
    /// The snowflake is lit from here down, in points of the phone.
    let level: CGFloat

    init(_ size: NightSize, share: Double, margin: CGFloat, in room: CGSize) {
        let unit: CGFloat = max(room.height, 1) / CGFloat(HillPlan(size, width: 1, side: 0).height)
        let side: CGFloat = max(16, margin / unit)
        let plan = HillPlan(size, width: Double(room.width / unit), side: Double(side))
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
        level = CGFloat(plan.level(share)) * unit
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

    var isLit: Bool {
        level < CGFloat(plan.foot) * unit
    }

    /// A height of the plan as a part of the whole.
    func part(_ high: Double) -> CGFloat {
        CGFloat(high / plan.height)
    }
}

/// Everything below a level: what of the snowflake is lit.
private struct Below: Shape {
    let level: CGFloat

    func path(in frame: CGRect) -> Path {
        Path(CGRect(x: frame.minX, y: level, width: frame.width, height: max(0, frame.maxY - level)))
    }
}

/// Only the outline of the snowflake stands in the sky: a posted status that is no closing, or one that is not new.
private func isOutline(_ light: Night.Light) -> Bool {
    switch light {
    case .posted(.closed, isNew: true), .chance, .plain, .out, .pick:
        return false
    case .posted:
        return true
    }
}

/// A posted status that is no longer new.
private func isOld(_ light: Night.Light) -> Bool {
    if case .posted(_, isNew: false) = light {
        return true
    }
    return false
}

/// No school is picked: a plus on the snowflake.
private struct HillPlus: View {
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
private struct HillSky: View {
    let ink: HillInk

    var body: some View {
        LinearGradient(colors: ink.sky.map { Color.fixed($0) }, startPoint: UnitPoint.top, endPoint: UnitPoint(x: 0.5, y: 0.62))
    }
}

private struct HillFull: View {
    let hill: HillScene
    let light: Night.Light
    let hasSky: Bool

    var body: some View {
        let ink = HillInk.of(light)
        ZStack(alignment: .topLeading) {
            if hasSky {
                HillSky(ink: ink)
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
            if case .chance(let part) = light {
                RadialGradient(
                    gradient: glow(0.36 * min(1, 0.35 + part)), center: UnitPoint(x: hill.plan.middle / hill.plan.width, y: hill.part(hill.plan.crest - 6)),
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

// In one color ----------------------------------------------------------------------------------

private struct HillPlain: View {
    @Environment(\.displayScale) private var dots
    let hill: HillScene
    let light: Night.Light
    /// What is written in the snow.
    let lines: [HillLine]

    var body: some View {
        ZStack(alignment: .topLeading) {
            Image(uiImage: HillPlain.pane)
                .resizable()
                .widgetAccentedRenderingMode(.fullColor)
            hill.flake.fill(Color.white.opacity(isOutline(light) ? 0.12 : 0.26))
            if isOutline(light) {
                hill.flake.stroke(Color.white.opacity(isOld(light) ? 0.5 : 1), style: StrokeStyle(lineWidth: CGFloat(hill.plan.edge) * hill.unit, lineJoin: CGLineJoin.miter))
                    .clipShape(hill.flake)
                    .widgetAccentable()
            } else if hill.isLit {
                hill.flake.fill(Color.white)
                    .clipShape(Below(level: hill.level))
                    .widgetAccentable()
            }
            if light == Night.Light.pick {
                HillPlus(hill: hill, isPlain: true)
            }
            Image(uiImage: snow)
                .resizable()
        }
    }

    private static let pane: UIImage = {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = false
        return UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8), format: format).image { drawing in
            UIColor(white: 0, alpha: 0.5).setFill()
            drawing.fill(CGRect(x: 0, y: 0, width: 8, height: 8))
        }
    }()

    /// The hill with its words cut out, as a small picture made on the spot, so that every letter keeps its smooth edge.
    private var snow: UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = max(2, dots)
        format.opaque = false
        return UIGraphicsImageRenderer(size: CGSize(width: CGFloat(hill.plan.width) * hill.unit, height: CGFloat(hill.plan.height) * hill.unit), format: format).image { drawing in
            let context: CGContext = drawing.cgContext
            context.setFillColor(UIColor(white: 1, alpha: light == Night.Light.out ? 0.7 : 0.94).cgColor)
            context.addPath(hill.snow.cgPath)
            context.fillPath()
            context.setBlendMode(CGBlendMode.clear)
            for line in lines {
                line.words.cut(line.font, tracking: line.tracking, at: line.at)
            }
        }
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

/// Every line of one face. A larger text setting makes the lines larger; the last one's baseline stays, and what is over it makes room.
private struct HillText {
    let night: Night
    let name: ShownText?
    let hill: HillScene
    let grown: CGFloat

    private var ink: HillInk {
        HillInk.of(night.light)
    }

    private var side: CGFloat {
        hill.side
    }

    var lines: [HillLine] {
        let plan: HillPlan = hill.plan
        let isInSnow: Bool = plan.isInSnow
        let color: TokenColor = isInSnow ? ink.ink : ink.big
        var all: [HillLine] = []
        let rows = self.rows
        /// How much higher what stands over the lines has to be, as they are larger than usual.
        let raised: CGFloat
        if let under = plan.second, let last = fitting(night.wide.second, under) {
            let first = fitting(night.wide.first, plan.first)
            let step: CGFloat = CGFloat(under.at - plan.first.at) * (last.size / CGFloat(under.size) - 1)
            all += [line(first, at: CGFloat(plan.first.at) - step), line(last, at: CGFloat(under.at))].compactMap { $0 }
            raised = step + larger(first, plan.first)
        } else {
            let forms: [ShownText] = plan.second == nil ? night.foot(isWide: !isInSnow) : night.wide.first
            let only = fitting(forms, plan.only)
            if night.sign == nil, let two = plan.two, let one = only, one.size < CGFloat(HillPlan.least), let under = fitting(night.small.second, two.second) {
                all += [line(fitting(night.small.first, two.first), at: CGFloat(two.first.at)), line(under, at: CGFloat(two.second.at))].compactMap { $0 }
                all.append(word(CGFloat(plan.word.size), most: two.word, at: CGFloat(two.word.at), color, isInSnow: true))
                return all
            }
            all += [line(only, at: CGFloat(plan.only.at))].compactMap { $0 }
            raised = larger(only, plan.only)
        }
        // In the snow the big one grows no higher: what the lines take from under it, it loses. In the sky it stays.
        let up: CGFloat = isInSnow ? raised : 0
        if let sign = night.sign {
            let place: HillPlan.Line = plan.number
            let baseline: CGFloat = CGFloat(place.at) - up
            // Over it a long name takes two rows on the medium one.
            let made = number(sign, (CGFloat(place.size) - 1.42 * up) * (rows == nil ? 1 : 0.88), at: baseline, most: CGFloat(place.room), color, isInSnow: isInSnow)
            all += made.lines
            // On the small one the day stands under the raised sign, at the other edge.
            let edge: CGFloat = side + CGFloat(place.room)
            if plan.day > 0, let day = night.day, let fits = fitting([day], CGFloat(plan.day), edge - made.digitsEnd - 5) {
                all.append(line(fits.words, fits.size, x: edge - width(fits.words, fits.size), at: baseline, ink.small, isInSnow: true))
            }
        } else {
            let place: HillPlan.Line = plan.word
            let most = HillPlan.Line(size: place.size - 1.42 * Double(up), at: place.at, room: place.room)
            all.append(word(CGFloat(place.size), most: most, at: CGFloat(place.at) - up, color, isInSnow: isInSnow))
        }
        // A long name is set smaller, so that on the medium one it ends before the snowflake's top.
        if let above = plan.name, let rows {
            for (at, row) in rows.names.enumerated() {
                all.append(line(row, rows.size, x: side, at: CGFloat(above.at) - 5 + CGFloat(at) * rows.size * 1.18, ink.name, isInSnow: false))
            }
        } else if let above = plan.name, let name = name, let fits = fitting([name], above) {
            let lower: CGFloat = max(0, fits.size - CGFloat(above.size)) * 0.5
            all.append(line(fits.words, fits.size, x: side, at: CGFloat(above.at) + lower, ink.name, isInSnow: false))
        }
        return all
    }

    /// The name in two rows, where one would be too small to read; on the medium one alone, whose snowflake is beside it.
    private var rows: (names: [ShownText], size: CGFloat)? {
        guard !hill.plan.isInSnow, let above = hill.plan.name, let name, let one = fitting([name], above), one.size < 11 else {
            return nil
        }
        let forms: [(names: [ShownText], size: CGFloat)] = Night.names(name).filter { $0.count == 2 }.map { names in
            (names: names, size: names.map { min(12, 12 * CGFloat(above.room) / max(width($0, 12), 1)) }.min() ?? 0)
        }
        return forms.max { $0.size < $1.size }
    }

    /// How much larger than usual a line is.
    private func larger(_ fits: (words: ShownText, size: CGFloat)?, _ line: HillPlan.Line) -> CGFloat {
        fits.map { max(0, $0.size - CGFloat(line.size)) } ?? 0
    }

    // One line ------------------------------------------------------------------------------------

    private func line(_ words: ShownText, _ size: CGFloat, x: CGFloat, at: CGFloat, _ color: TokenColor, isBold: Bool = false, tracking: CGFloat = 0, isInSnow: Bool) -> HillLine {
        HillLine(
            words: words, size: size * hill.unit, isBold: isBold, tracking: tracking * size * hill.unit, at: CGPoint(x: x * hill.unit, y: at * hill.unit), color: color,
            isInSnow: isInSnow
        )
    }

    /// One in the snow, at the left edge.
    private func line(_ fits: (words: ShownText, size: CGFloat)?, at: CGFloat) -> HillLine? {
        fits.map { line($0.words, $0.size, x: side, at: at, ink.small, isInSnow: true) }
    }

    private func width(_ words: ShownText, _ size: CGFloat, isBold: Bool = false, tracking: CGFloat = 0) -> CGFloat {
        words.width(in: UIFont.systemFont(ofSize: size, weight: isBold ? UIFont.Weight.bold : UIFont.Weight.semibold), tracking: tracking * size)
    }

    /// The longest form that fits at the usual size or larger; else the shortest, as small as it takes.
    private func fitting(_ forms: [ShownText], _ line: HillPlan.Line) -> (words: ShownText, size: CGFloat)? {
        fitting(forms, CGFloat(line.size), CGFloat(line.room))
    }

    private func fitting(_ forms: [ShownText], _ usual: CGFloat, _ most: CGFloat) -> (words: ShownText, size: CGFloat)? {
        var last: (words: ShownText, size: CGFloat)?
        for words in forms {
            let size: CGFloat = min(usual * grown, usual * most / max(width(words, usual), 1))
            if size >= usual {
                return (words: words, size: size)
            }
            last = (words: words, size: size)
        }
        return last
    }

    /// The number with its raised sign, whose top is level with the number's: a capital is 0.705 of its size high.
    private func number(_ sign: ShownText, _ usual: CGFloat, at: CGFloat, most: CGFloat, _ color: TokenColor, isInSnow: Bool) -> (lines: [HillLine], digitsEnd: CGFloat) {
        let tight: CGFloat = -0.045
        func ends(_ size: CGFloat) -> CGFloat {
            width(night.word, size, isBold: true, tracking: tight) - size * 0.03
        }
        let needs: CGFloat = ends(usual) + usual * 0.02 + width(sign, usual * 0.46, isBold: true)
        let size: CGFloat = min(usual, usual * most / max(needs, 1))
        let small: CGFloat = size * 0.46
        let end: CGFloat = side + ends(size)
        return (
            lines: [
                line(night.word, size, x: side - size * 0.03, at: at, color, isBold: true, tracking: tight, isInSnow: isInSnow),
                line(sign, small, x: end + size * 0.02, at: at - 0.705 * (size - small), color, isBold: true, isInSnow: isInSnow),
            ],
            digitsEnd: end
        )
    }

    /// A longer word is set smaller.
    private func word(_ usual: CGFloat, most line: HillPlan.Line, at: CGFloat, _ color: TokenColor, isInSnow: Bool) -> HillLine {
        let tight: CGFloat = -0.034
        let wanted: CGFloat = min(usual * wordShare, CGFloat(line.size))
        let size: CGFloat = min(wanted, wanted * CGFloat(line.room) / max(width(night.word, wanted, isBold: true, tracking: tight), 1))
        return self.line(night.word, size, x: side - size * 0.03, at: at, color, isBold: true, tracking: tight, isInSnow: isInSnow)
    }

    private var wordShare: CGFloat {
        guard case .posted(let status, isNew: _) = night.light else {
            return 0.65
        }
        return status == StatusKey.closed ? 1 : 0.86
    }
}
