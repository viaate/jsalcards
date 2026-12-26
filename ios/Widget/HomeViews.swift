// The night map on the Home Screen. From back to front:
//   1. the map picture the app drew: black, thin roads, water, dark where the words stand;
//   2. the lights, drawn here: a small gray dot for every other school, a sharp light of its own for each that is closed
//      or delayed, and the school itself with its ring or its light, the brightest;
//   3. the words, each line hanging from its own baseline, so nothing moves when they change.
//
// The ground is black in every look, so only what is true shines on it. The map runs to every edge (the widget takes no
// margins), and the words keep the system's own. All of it is content and no background, since tinted and clear Home
// Screens take a background away; there the picture keeps its grays and everything over it is white.
//
// Every place and size is the design's, in points of an iPhone 17 Pro. A smaller phone has all of it smaller together;
// on a larger one the picture grows to fill. A larger text setting makes the lines larger, up to a quarter, and no word is
// ever cut: a line that is too long takes its shorter form, or is set smaller.

import SnowlightCore
import SwiftUI
import UIKit
import WidgetKit

struct HomeFace: View {
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var hasGround
    @Environment(\.widgetContentMargins) private var margins
    /// How much larger than usual the person has text: 1 at the usual setting.
    @ScaledMetric(relativeTo: .footnote) var setting: CGFloat = 1
    let entry: HomeEntry
    let scene: NightScene

    var body: some View {
        GeometryReader { room in
            stage(room.size)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(entry.glance.nightSpoken.text)
        .widgetURL(entry.glance.page)
        .containerBackground(for: .widget) {
            Color.black
        }
    }

    private func stage(_ room: CGSize) -> some View {
        let night: Night = entry.glance.night
        let field = CGSize(width: scene.size.width, height: scene.size.height)
        let share: CGFloat = room.width / NightLook.usual(scene.size)
        let isSmall: Bool = share < 0.94
        let scale: CGFloat = isSmall ? share : max(1, room.width / field.width, room.height / field.height)
        let isPlain: Bool = mode != WidgetRenderingMode.fullColor
        let words = NightWords(
            margin: margins.leading, setting: setting, night: night, name: entry.glance.school, size: scene.size, room: room, scale: isSmall ? share : 1, isPlain: isPlain
        )
        // A place of the words, on the map.
        let toMap: (CGRect) -> CGRect = { place in
            let left: CGFloat = (place.minX - room.width / 2) / scale + field.width / 2
            let top: CGFloat = (place.minY - room.height / 2) / scale + field.height / 2
            return CGRect(x: left, y: top, width: place.width / scale, height: place.height / scale)
        }
        return ZStack {
            ZStack {
                NightGroundView(map: scene.map, field: field, home: scene.size.home, strength: groundStrength(night.light), isPlain: isPlain)
                // Where the system gives every color its own, black would be a light patch.
                if !isPlain, let name = words.namePlace {
                    let place: CGRect = toMap(name)
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(Color.black.opacity(0.8))
                        .frame(width: place.width + 12, height: place.height + 12)
                        .blur(radius: 7)
                        .position(x: place.midX, y: place.midY)
                }
                NightLights(night: night, scene: scene, isPlain: isPlain, words: words.places.map(toMap))
                    .blendMode(isPlain ? BlendMode.normal : BlendMode.screen)
                NightHome(light: night.light, isPlain: isPlain, scale: NightLook.mark(scene.size))
                    .position(x: scene.size.home.x, y: scene.size.home.y)
            }
            .frame(width: field.width, height: field.height)
            .scaleEffect(scale)
            .frame(width: room.width, height: room.height)
            .mask {
                // In StandBy there is no tile around a widget: the map fades into the black there.
                if mode != WidgetRenderingMode.accented && !hasGround {
                    RoundedRectangle(cornerRadius: 40, style: .continuous)
                        .inset(by: 10)
                        .blur(radius: 12)
                } else {
                    Rectangle()
                }
            }
            words
        }
        .frame(width: room.width, height: room.height)
    }

    private func groundStrength(_ light: Night.Light) -> Double {
        switch light {
        case .out, .posted(_, isNew: false):
            return 0.7
        case .pick:
            return 0.6
        case .chance, .posted, .plain:
            return 1
        }
    }
}

// The design's own numbers -----------------------------------------------------------------------

/// The sizes of the words, and where each line's baseline stands from the widget's top on an iPhone 17 Pro.
struct NightLook {
    let number: CGFloat
    let word: CGFloat
    let first: CGFloat
    let second: CGFloat
    let wordAt: CGFloat
    let firstAt: CGFloat
    let secondAt: CGFloat
    /// The school's name; none on the small one, which has no room for it.
    var name: CGFloat = 0
    var nameAt: CGFloat = 0

    static func of(_ size: NightSize) -> NightLook {
        switch size {
        case .small:
            return NightLook(number: 64, word: 41, first: 12.5, second: 12.5, wordAt: 115.3, firstAt: 132.3, secondAt: 147.8)
        case .medium:
            return NightLook(number: 78, word: 58, first: 15, second: 13, wordAt: 111.3, firstAt: 130.3, secondAt: 147.3, name: 13, nameAt: 27)
        case .large:
            return NightLook(number: 116, word: 86, first: 19, second: 15, wordAt: 299, firstAt: 299 + 23, secondAt: 299 + 45, name: 15, nameAt: 31)
        }
    }

    /// The widget's width on an iPhone 17 Pro.
    static func usual(_ size: NightSize) -> CGFloat {
        CGFloat(size.width) - (size == NightSize.small ? 5.67 : 14.33)
    }

    /// Its height there.
    static func tall(_ size: NightSize) -> CGFloat {
        CGFloat(size.height) - (size == NightSize.large ? 17 : 5.67)
    }

    /// The school's own mark: a touch smaller on the small one, larger on the large one; and the other schools' lights.
    static func mark(_ size: NightSize) -> CGFloat {
        size == NightSize.small ? 0.86 : size == NightSize.medium ? 1 : 1.1
    }

    static func light(_ size: NightSize) -> CGFloat {
        size == NightSize.small ? 0.82 : size == NightSize.medium ? 1 : 1.05
    }
}

/// The colors of a light: its bright one, the app's own for the night, and the deep one round it.
struct NightColors {
    let bright: Color
    let deep: Color

    static func of(_ status: StatusKey) -> NightColors {
        switch status {
        case .closed:
            return NightColors(bright: token(Token.closed), deep: fixed(NightInk.deepClosed))
        case .delayed:
            return NightColors(bright: token(Token.delayed), deep: fixed(NightInk.deepDelayed))
        case .remote:
            return NightColors(bright: token(Token.remote), deep: fixed(NightInk.deepRemote))
        case .earlyDismissal:
            return NightColors(bright: token(Token.early), deep: fixed(NightInk.deepEarly))
        }
    }

    static let chance = NightColors(bright: token(Token.chanceInk), deep: fixed(NightInk.deepChance))
    static let core: Color = fixed(NightInk.core)
    static let dot: Color = fixed(NightInk.dot)
    static let gone: Color = fixed(NightInk.gone)
    static let oldWord: Color = fixed(NightInk.oldWord)

    private static func token(_ token: Token) -> Color {
        Color.token(token, in: ResolvedAppearance.dark)
    }

    private static func fixed(_ color: TokenColor) -> Color {
        Color(uiColor: UIColor.fixed(color))
    }
}

// The ground -------------------------------------------------------------------------------------

/// The map; or, until the app has drawn one, black with faint rings round the school, as on a chart of the sky.
private struct NightGroundView: View {
    let map: UIImage?
    let field: CGSize
    let home: NightSpot
    let strength: Double
    let isPlain: Bool

    var body: some View {
        if let picture = map {
            Image(uiImage: picture)
                .resizable()
                .widgetAccentedRenderingMode(.fullColor)
                .frame(width: field.width, height: field.height)
                .opacity(strength)
        } else {
            ZStack {
                // Where the system gives every color its own, black would be a white tile under white words.
                if !isPlain {
                    Color.black
                }
                ForEach(1 ..< 9) { ring in
                    Circle()
                        .stroke(Color.white.opacity(0.17 * strength * exp(-0.24 * Double(ring))), lineWidth: 0.8)
                        .frame(width: 76 * CGFloat(ring), height: 76 * CGFloat(ring))
                        .position(x: home.x, y: home.y)
                }
            }
            .frame(width: field.width, height: field.height)
            .clipped()
        }
    }
}

// The lights -------------------------------------------------------------------------------------

/// A late start around the school, where the system gives every color its own: a small ring, and its light around it, since
/// there no color tells it from a closing's full dot. The light beams have the same.
enum LateRing {
    /// The same drawing, but for what is inside the ring.
    static func around(_ at: CGPoint, _ radius: CGFloat, in context: GraphicsContext) -> GraphicsContext {
        var outside = context
        // Past the end of any light there is.
        let far: CGFloat = radius * 200
        var all = Path(CGRect(x: at.x - far, y: at.y - far, width: 2 * far, height: 2 * far))
        all.addPath(circle(at, radius))
        outside.clip(to: all, style: FillStyle(eoFill: true))
        return outside
    }

    static func draw(_ at: CGPoint, _ radius: CGFloat, _ strength: Double, in context: GraphicsContext) {
        context.stroke(circle(at, radius), with: .color(Color.white.opacity(strength)), lineWidth: radius / 2)
    }

    private static func circle(_ at: CGPoint, _ radius: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: at.x - radius, y: at.y - radius, width: 2 * radius, height: 2 * radius))
    }
}

/// The light on the ground and the other schools: one drawing, so that dozens of lights cost the widget one layer.
private struct NightLights: View {
    let night: Night
    let scene: NightScene
    let isPlain: Bool
    /// Where the words stand: a light under one is faint, so that no word is broken by it.
    let words: [CGRect]

    var body: some View {
        Canvas { context, _ in
            var layer = context
            layer.blendMode = GraphicsContext.BlendMode.screen
            others(layer)
            own(layer)
        }
        .frame(width: scene.size.width, height: scene.size.height)
    }

    private func others(_ context: GraphicsContext) {
        let scale: CGFloat = NightLook.light(scene.size)
        var lit: [(at: CGPoint, colors: NightColors, isLate: Bool)] = []
        for dot in scene.dots {
            let at = CGPoint(x: dot.x, y: dot.y)
            if night.closed.contains(dot.school) {
                lit.append((at: at, colors: NightColors.of(StatusKey.closed), isLate: false))
            } else if night.delayed.contains(dot.school) {
                lit.append((at: at, colors: NightColors.of(StatusKey.delayed), isLate: true))
            } else {
                fill(context, at, 0.95 * scale, NightColors.dot, (isDim ? 0.4 : 0.85) * shown(at))
            }
        }
        for one in lit {
            let part: Double = shown(one.at)
            let isRing: Bool = isPlain && one.isLate
            let light: GraphicsContext = isRing ? LateRing.around(one.at, 2.2 * scale, in: context) : context
            shine(light, one.at, 15 * scale, one.colors.deep, 0.75 * part, 3)
            shine(light, one.at, 8 * scale, one.colors.bright, 0.9 * part, 2.6)
            if isRing {
                LateRing.draw(one.at, 2.2 * scale, part, in: context)
            } else {
                fill(context, one.at, 1.6 * scale, NightColors.core, part)
            }
        }
    }

    /// All of it from 9 points off every word; a sixth right under one.
    private func shown(_ at: CGPoint) -> Double {
        // None is under the ring, where it would be a mark on it.
        if case .chance = night.light, hypot(at.x - scene.size.home.x, at.y - scene.size.home.y) < 18.5 * NightLook.mark(scene.size) {
            return 0
        }
        let near: CGFloat = words.map { word in
            hypot(max(word.minX - at.x, at.x - word.maxX, 0), max(word.minY - at.y, at.y - word.maxY, 0))
        }.min() ?? 9
        return 0.16 + 0.84 * min(Double(near) / 9, 1)
    }

    private var isDim: Bool {
        switch night.light {
        case .out, .posted(_, isNew: false):
            return true
        case .chance, .posted, .plain, .pick:
            return false
        }
    }

    private func own(_ context: GraphicsContext) {
        let scale: CGFloat = NightLook.mark(scene.size)
        let home = CGPoint(x: scene.size.home.x, y: scene.size.home.y)
        switch night.light {
        case .posted(let status, isNew: true):
            let colors = NightColors.of(status)
            shine(context, home, 62 * scale, colors.deep, 0.85, 3.2)
            shine(context, home, 32 * scale, colors.bright, 0.95, 2.4)
        case .chance(let part):
            shine(context, home, (52 + 40 * CGFloat(part)) * scale, NightColors.chance.deep, 0.25 + 0.55 * part, 3)
            shine(context, home, 34 * scale, NightColors.chance.bright, 0.1 + 0.4 * part, 2.6)
        case .plain, .pick:
            shine(context, home, 30 * scale, Color.white, 0.35, 3)
        case .out, .posted:
            break
        }
    }

    /// Light that falls off as it does on the map: bright in the middle, nothing at the rim, no edge to see.
    private func shine(_ context: GraphicsContext, _ at: CGPoint, _ radius: CGFloat, _ color: Color, _ strength: Double, _ fall: Double) {
        let ink: Color = isPlain ? Color.white : color
        let most: Double = isPlain ? strength * 0.45 : strength
        let stops: [Gradient.Stop] = (0 ... 12).map { step in
            let out = Double(step) / 12
            let far: Double = out * out
            return Gradient.Stop(color: ink.opacity(most * exp(-fall * far) * (1 - far) * (1 - far)), location: out)
        }
        context.fill(circle(at, radius), with: .radialGradient(Gradient(stops: stops), center: at, startRadius: 0, endRadius: radius))
    }

    private func fill(_ context: GraphicsContext, _ at: CGPoint, _ radius: CGFloat, _ color: Color, _ strength: Double) {
        context.fill(circle(at, radius), with: .color((isPlain ? Color.white : color).opacity(strength)))
    }

    private func circle(_ at: CGPoint, _ radius: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: at.x - radius, y: at.y - radius, width: 2 * radius, height: 2 * radius))
    }
}

/// The school itself, as the app's own map marks it at night.
private struct NightHome: View {
    let light: Night.Light
    let isPlain: Bool
    let scale: CGFloat

    var body: some View {
        ZStack {
            switch light {
            case .chance(let part):
                ring(part)
            case .posted(let status, isNew: true):
                posted(NightColors.of(status).bright)
            case .posted(let status, isNew: false):
                outline(NightColors.of(status).bright)
            case .plain:
                disc(16, Color.white)
            case .out:
                outline(NightColors.gone)
            case .pick:
                disc(24, Color.white)
                SymbolName.plus.image
                    .font(Font.system(size: 13 * scale, weight: Font.Weight.bold))
                    .foregroundStyle(Color.black)
                    .blendMode(isPlain ? BlendMode.destinationOut : BlendMode.normal)
            }
        }
        .compositingGroup()
        .frame(width: 36 * scale, height: 36 * scale)
    }

    /// How far a round end reaches past its line: half the line's width, as a part of the ring.
    private static let tip: Double = 3.3 / 2 / (30.4 * Double.pi)

    /// The arc ends, round ends and all, just where the number says.
    @ViewBuilder private func ring(_ part: Double) -> some View {
        if !isPlain {
            disc(35, Color.black.opacity(0.7))
        }
        Circle()
            .stroke(Color.white.opacity(isPlain ? 0.3 : 0.2), lineWidth: 3.3 * scale)
            .frame(width: 30.4 * scale, height: 30.4 * scale)
        Circle()
            .trim(from: NightHome.tip, to: max(part - NightHome.tip, NightHome.tip + 0.001))
            .stroke(isPlain ? Color.white : NightColors.chance.bright, style: StrokeStyle(lineWidth: 3.3 * scale, lineCap: CGLineCap.round))
            .rotationEffect(Angle.degrees(-90))
            .frame(width: 30.4 * scale, height: 30.4 * scale)
            .widgetAccentable()
        disc(16, Color.white)
    }

    @ViewBuilder private func posted(_ color: Color) -> some View {
        if isPlain {
            // White in white would be one blob: a ring, a gap and the dot.
            Circle()
                .stroke(Color.white, lineWidth: 2 * scale)
                .frame(width: 20 * scale, height: 20 * scale)
            disc(13, Color.white)
                .widgetAccentable()
        } else {
            disc(19.2, Color.white)
            disc(14.4, color)
        }
    }

    private func outline(_ color: Color) -> some View {
        Circle()
            .stroke((isPlain ? Color.white : color).opacity(0.9), lineWidth: 2)
            .frame(width: 14 * scale, height: 14 * scale)
    }

    private func disc(_ size: CGFloat, _ color: Color) -> some View {
        Circle()
            .fill(color)
            .frame(width: size * scale, height: size * scale)
    }
}

// The words --------------------------------------------------------------------------------------

private struct NightWords: View {
    /// The system's own margin, and how much larger than usual the person has text.
    let margin: CGFloat
    let setting: CGFloat
    let night: Night
    let name: ShownText?
    let size: NightSize
    let room: CGSize
    let scale: CGFloat
    let isPlain: Bool

    /// The lines grow by this; the number and the big word are large at every setting.
    private var grown: CGFloat {
        min(max(setting, 1), 1.25)
    }

    private var side: CGFloat {
        max(16 * scale, margin)
    }

    private var wide: CGFloat {
        room.width - 2 * side
    }

    /// How far the big word may go: on the medium one it stands beside the school's light, and ends before it.
    private var wideWord: CGFloat {
        guard size == NightSize.medium else {
            return wide
        }
        return min(wide, room.width / 2 + CGFloat(size.home.x - size.width / 2) * scale - 26 * scale - side)
    }

    /// Where the lines stand, from the widget's top.
    private var lines: (word: CGFloat, first: CGFloat, second: CGFloat) {
        let look = NightLook.of(size)
        // Larger lines take their room from over them: the last one's baseline never moves.
        let firstAt: CGFloat = said.second.isEmpty ? look.firstAt : look.secondAt - (look.secondAt - look.firstAt) * grown
        let wordAt: CGFloat = firstAt - (look.firstAt - look.wordAt) * grown
        // They stand on the widget's foot, as far from it on an iPad, whose large one is no taller than wide.
        let foot: CGFloat = room.height - NightLook.tall(size) * scale
        return (word: foot + wordAt * scale - tail(look, firstAt - wordAt), first: foot + firstAt * scale, second: foot + look.secondAt * scale)
    }

    /// How far the big word is raised where a letter of it that reaches below the line would touch the line under it.
    private func tail(_ look: NightLook, _ apart: CGFloat) -> CGFloat {
        guard let before = night.beforeTail, let under = fitting(said.first, look.first * scale, UIFont.Weight.semibold) else {
            return 0
        }
        let size: CGFloat = wordSize(look)
        let starts: CGFloat = before.width(in: UIFont.systemFont(ofSize: size, weight: UIFont.Weight.bold), tracking: size * NightWords.tight)
        let ends: CGFloat = under.words.width(in: UIFont.systemFont(ofSize: under.size, weight: UIFont.Weight.semibold), tracking: 0)
        guard ends + 4 * scale > starts else {
            return 0
        }
        return max(0, 0.21 * size + 3 * scale - (apart * scale - 0.72 * under.size))
    }

    private var said: Night.Lines {
        size == NightSize.small ? night.small : night.wide
    }

    /// The room each line takes, from its capitals' tops to its baseline.
    var places: [CGRect] {
        let look = NightLook.of(size)
        var all: [CGRect] = []
        func add(_ width: CGFloat, _ size: CGFloat, _ baseline: CGFloat) {
            all.append(CGRect(x: side, y: baseline - 0.72 * size, width: width, height: 0.72 * size))
        }
        if let sign = night.sign {
            let size: CGFloat = numberSize(look)
            let font = UIFont.systemFont(ofSize: size, weight: UIFont.Weight.bold)
            let small = UIFont.systemFont(ofSize: size * 0.46, weight: UIFont.Weight.bold)
            add(night.word.width(in: font, tracking: -size * 0.045) + sign.width(in: small, tracking: 0), size, lines.word)
        } else {
            let size: CGFloat = wordSize(look)
            add(night.word.width(in: UIFont.systemFont(ofSize: size, weight: UIFont.Weight.bold), tracking: size * NightWords.tight), size, lines.word)
        }
        if let fits = fitting(said.first, look.first * scale, UIFont.Weight.semibold) {
            add(fits.words.width(in: UIFont.systemFont(ofSize: fits.size, weight: UIFont.Weight.semibold), tracking: 0), fits.size, lines.first)
        }
        if let fits = second(look) {
            add(fits.words.width(in: UIFont.systemFont(ofSize: fits.size, weight: UIFont.Weight.medium), tracking: 0), fits.size, lines.second)
        }
        if look.name > 0, let school = name {
            let set = setName(school, look)
            for row in set.rows.indices {
                add(set.rows[row].width(in: UIFont.systemFont(ofSize: set.size, weight: UIFont.Weight.semibold), tracking: 0), set.size, set.first + CGFloat(row) * set.size * 1.28)
            }
        }
        return all
    }

    /// The room of a name in two rows, which goes on past where the map is dark; nil for a shorter one.
    var namePlace: CGRect? {
        let look = NightLook.of(size)
        guard look.name > 0, let school = name, setName(school, look).rows.count > 1 else {
            return nil
        }
        return places.suffix(2).reduce(CGRect.null) { $0.union($1) }
    }

    var body: some View {
        let look = NightLook.of(size)
        ZStack {
            big(look)
                .hung(at: lines.word)
            line(fitting(said.first, look.first * scale, UIFont.Weight.semibold), Font.Weight.semibold, isOut ? 0.8 : 0.95)
                .hung(at: lines.first)
            line(second(look), Font.Weight.medium, isOut ? 0.6 : 0.68)
                .hung(at: lines.second)
            if look.name > 0, let school = name {
                named(school, look)
            }
        }
        .padding(.leading, side)
    }

    private var isOut: Bool {
        night.light == Night.Light.out
    }

    // The number and the word ------------------------------------------------------------------

    @ViewBuilder private func big(_ look: NightLook) -> some View {
        if let sign = night.sign {
            number(sign, numberSize(look))
        } else {
            word(wordSize(look))
        }
    }

    private func numberSize(_ look: NightLook) -> CGFloat {
        look.number * (grown > 1.1 && size == NightSize.medium ? 0.9 : 1) * scale
    }

    private static let tight: CGFloat = -0.034

    private func wordSize(_ look: NightLook) -> CGFloat {
        let most: CGFloat = look.word * wordShare * scale
        let needs: CGFloat = night.word.width(in: UIFont.systemFont(ofSize: most, weight: UIFont.Weight.bold), tracking: most * NightWords.tight)
        return min(most, most * wideWord / max(needs, 1))
    }

    /// The number with its raised sign, whose top is level with the number's: a capital is 0.705 of its size high.
    private func number(_ sign: ShownText, _ size: CGFloat) -> some View {
        let small: CGFloat = size * 0.46
        return HStack(alignment: .lastTextBaseline, spacing: size * 0.02) {
            ShownLabel(night.word)
                .font(Font.system(size: size, weight: Font.Weight.bold))
                .tracking(-size * 0.045)
            ShownLabel(sign)
                .font(Font.system(size: small, weight: Font.Weight.bold))
                .alignmentGuide(.lastTextBaseline) { sign in
                    sign[.lastTextBaseline] + 0.705 * (size - small)
                }
        }
        .foregroundStyle(Color.white)
        .lineLimit(1)
        .fixedSize()
        .offset(x: -size * 0.03)
    }

    private func word(_ size: CGFloat) -> some View {
        ShownLabel(night.word)
            .font(Font.system(size: size, weight: Font.Weight.bold))
            .tracking(size * NightWords.tight)
            .foregroundStyle(isPlain ? Color.white : ink)
            .lineLimit(1)
            .fixedSize()
            .offset(x: -size * 0.03)
    }

    /// A longer word is set smaller, so that all of them end before the light.
    private var wordShare: CGFloat {
        guard case .posted(let status, isNew: _) = night.light else {
            return 0.65
        }
        return status == StatusKey.closed ? 1 : 0.86
    }

    private var ink: Color {
        switch night.light {
        case .posted(let status, isNew: let isNew):
            return NightColors.of(status).bright.opacity(isNew ? 1 : 0.8)
        case .out:
            return NightColors.oldWord
        case .chance, .plain, .pick:
            return Color.white
        }
    }

    // A line ----------------------------------------------------------------------------------

    /// The second line, never larger than the first.
    private func second(_ look: NightLook) -> (words: ShownText, size: CGFloat)? {
        let first: CGFloat = fitting(said.first, look.first * scale, UIFont.Weight.semibold)?.size ?? CGFloat.infinity
        return fitting(said.second, look.second * scale, UIFont.Weight.medium).map { (words: $0.words, size: min($0.size, first)) }
    }

    @ViewBuilder private func line(_ fits: (words: ShownText, size: CGFloat)?, _ weight: Font.Weight, _ strength: Double) -> some View {
        if let fits = fits {
            ShownLabel(fits.words)
                .font(Font.system(size: fits.size, weight: weight))
                .foregroundStyle(Color.white.opacity(strength))
                .lineLimit(1)
                .fixedSize()
        }
    }

    /// The longest form that fits at the usual size or larger; else the shortest, as small as it takes.
    private func fitting(_ forms: [ShownText], _ usual: CGFloat, _ weight: UIFont.Weight) -> (words: ShownText, size: CGFloat)? {
        var last: (words: ShownText, size: CGFloat)?
        for words in forms {
            let needs: CGFloat = words.width(in: UIFont.systemFont(ofSize: usual, weight: weight), tracking: 0)
            let size: CGFloat = min(usual * grown, usual * wide / max(needs, 1))
            if size >= usual {
                return (words: words, size: size)
            }
            last = (words: words, size: size)
        }
        return last
    }

    // The name --------------------------------------------------------------------------------

    /// In one line where that ends before the light; else in two rows about as long as each other.
    private func setName(_ name: ShownText, _ look: NightLook) -> (rows: [ShownText], size: CGFloat, first: CGFloat) {
        let usual: CGFloat = look.name * scale
        let font = UIFont.systemFont(ofSize: usual, weight: UIFont.Weight.semibold)
        let all: [(rows: [ShownText], needs: CGFloat)] = Night.names(name).map { rows in
            (rows: rows, needs: rows.map { $0.width(in: font, tracking: 0) }.max() ?? 0)
        }
        let most: CGFloat = 170 * scale
        let one = all.first { $0.needs <= most }
        let best = one ?? all.dropFirst().min { $0.needs < $1.needs } ?? all[0]
        // On the medium one two rows do not grow: the number stands right under them.
        let growth: CGFloat = best.rows.count == 1 || size == NightSize.large ? grown : 1
        let sized: CGFloat = min(usual * growth, usual * max(most, min(wide, 230 * scale)) / max(best.needs, 1))
        return (rows: best.rows, size: sized, first: look.nameAt * scale + usual * (growth - 1))
    }

    private func named(_ name: ShownText, _ look: NightLook) -> some View {
        let set = setName(name, look)
        return ZStack {
            ForEach(set.rows.indices, id: \.self) { row in
                ShownLabel(set.rows[row])
                    .font(Font.system(size: set.size, weight: Font.Weight.semibold))
                    .foregroundStyle(Color.white.opacity(isOut ? 0.6 : 0.74))
                    .lineLimit(1)
                    .fixedSize()
                    .hung(at: set.first + CGFloat(row) * set.size * 1.28)
            }
        }
    }
}
