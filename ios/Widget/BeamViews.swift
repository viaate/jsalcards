// The look "Light beams": the night map, seen from low over the ground. A light stands over the school, as high as the
// chance, with dots over it that show how high it can go. Over a posted school it has no end, and every other school that is closed or
// delayed throws its own up into the dark. From back to front:
//   1. the map picture the app drew with its camera tilted, black at the far end and where the words stand;
//   2. the other schools and their lights, the farthest first;
//   3. the school's own light, and its mark on the ground;
//   4. the words, the night map's own (HomeViews.swift), hanging from the top.
//
// Where a school stands, and how high its light goes there, is SnowlightCore's (State/BeamGround.swift). All of it is content
// and no background, as the night map is, and for the same reason.

import SnowlightCore
import SwiftUI
import UIKit
import WidgetKit

/// What is under the light beams: the low map, where the app has drawn it, and the other schools on it.
struct BeamScene: Sendable {
    let size: NightSize
    let dots: [NightGround.Dot]
    let map: UIImage?

    /// A school's own.
    init(_ size: NightSize, on ground: NightGround?) {
        let place: NightGround.Beams? = ground?.beams(size)
        self.size = size
        dots = place?.dots ?? []
        if let ground, let place {
            map = NightFiles.picture(place, of: ground).flatMap { UIImage(data: $0) }
        } else {
            map = nil
        }
    }

    /// The made-up one's, with its schools or without.
    init(example size: NightSize, hasSchools: Bool) {
        self.size = size
        dots = hasSchools ? size.exampleBeams : []
        map = MadeUpNight.beams(size).picture
    }
}

struct BeamFace: View {
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var hasGround
    @Environment(\.widgetContentMargins) private var margins
    /// How much larger than usual the person has text: 1 at the usual setting.
    @ScaledMetric(relativeTo: .footnote) var setting: CGFloat = 1
    let entry: HomeEntry
    let scene: BeamScene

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
        let view: BeamView = night.light == Night.Light.pick ? scene.size.beams.picking : scene.size.beams
        let share: CGFloat = room.width / NightLook.usual(scene.size)
        let isSmall: Bool = share < 0.94
        let scale: CGFloat = isSmall ? share : max(1, max(room.width / CGFloat(view.width), room.height / CGFloat(view.height)))
        let isPlain: Bool = mode != WidgetRenderingMode.fullColor
        let words: CGFloat = isSmall ? share : 1
        // The words end this far before where the light really stands: a narrow phone cuts the picture at both sides.
        let light: CGFloat = room.width / 2 + CGFloat(view.home.x - view.width / 2) * scale
        let free: CGFloat = (light - max(16 * words, margins.leading)) / words - (scene.size == NightSize.small ? 9 : 12)
        let written = BeamWords(
            night: night, lines: night.beamLines(scene.size), look: BeamLook.of(scene.size, isNumber: night.sign != nil, isNameLong: isNameLong, free: free, height: room.height / words),
            name: entry.glance.school, size: scene.size, room: room, scale: words, isPlain: isPlain, setting: setting, margin: margins.leading
        )
        // Where the words stand on the picture.
        let places: [CGRect] = written.places
        let names: [CGRect] = written.nameRows.map { place in
            CGRect(
                x: (place.minX - room.width / 2) / scale + CGFloat(view.width) / 2, y: (place.minY - room.height / 2) / scale + CGFloat(view.height) / 2,
                width: place.width / scale, height: place.height / scale
            )
        }
        let lines: [BeamLine] = places.map { place in
            BeamLine(
                left: Double((place.minX - room.width / 2) / scale) + view.width / 2, right: Double((place.maxX - room.width / 2) / scale) + view.width / 2,
                top: Double((place.minY - room.height / 2) / scale) + view.height / 2, bottom: Double((place.maxY - room.height / 2) / scale) + view.height / 2
            )
        }
        return ZStack {
            ZStack {
                // Without its colors the widget stands on glass: a road taken away there would let the wallpaper through.
                BeamGroundView(map: scene.map, view: view, names: isPlain ? [] : names, strength: isDim(night.light) ? 0.7 : 1, isPlain: isPlain)
                TownLights(night: night, scene: scene, view: view, lines: lines, isDim: isDim(night.light), isPlain: isPlain)
                    .blendMode(isPlain ? BlendMode.normal : BlendMode.screen)
                HomeBeam(light: night.light, view: view, isPlain: isPlain)
                    .mask {
                        LinearGradient(stops: end(night.light, view, isPlain: isPlain), startPoint: UnitPoint.top, endPoint: UnitPoint.bottom)
                    }
                    .blendMode(isPlain ? BlendMode.normal : BlendMode.screen)
                HomeMark(light: night.light, scale: view.mark, isPlain: isPlain)
                    .position(x: view.home.x, y: view.home.y)
            }
            .frame(width: view.width, height: view.height)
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
            written
        }
        .frame(width: room.width, height: room.height)
    }

    /// A light with no end grows a little fainter on its way out of the picture. In one color nothing else tells a late start from a
    /// closing: there every other posted status thins out halfway.
    private func end(_ light: Night.Light, _ view: BeamView, isPlain: Bool) -> [Gradient.Stop] {
        guard case .posted(let status, isNew: true) = light else {
            return [Gradient.Stop(color: Color.black, location: 0)]
        }
        guard isPlain, status != StatusKey.closed else {
            return [Gradient.Stop(color: Color.black.opacity(0.5), location: 0), Gradient.Stop(color: Color.black, location: 0.5)]
        }
        func high(_ part: Double) -> CGFloat {
            CGFloat((view.home.y - view.tall * part) / view.height)
        }
        return [Gradient.Stop(color: Color.clear, location: high(0.6)), Gradient.Stop(color: Color.black, location: high(0.25))]
    }

    /// Whether the name takes two rows at the medium one's foot, right under the lines.
    private var isNameLong: Bool {
        let font = UIFont.systemFont(ofSize: 13, weight: UIFont.Weight.semibold)
        return scene.size == NightSize.medium && (entry.glance.school.map { $0.width(in: font, tracking: 0) > 170 } ?? false)
    }

    private func isDim(_ light: Night.Light) -> Bool {
        switch light {
        case .out, .posted(_, isNew: false):
            return true
        case .chance, .posted, .plain, .pick:
            return false
        }
    }
}

/// The sizes of the words, and where each line's baseline stands from the widget's top.
private struct BeamLook {
    let number: CGFloat
    let word: CGFloat
    let first: CGFloat
    let second: CGFloat
    let wordAt: CGFloat
    let firstAt: CGFloat
    let secondAt: CGFloat
    /// The school's name; none on the small one, which has no room for it. Where its last row stands.
    var name: CGFloat = 0
    var nameAt: CGFloat = 0
    /// How wide a line may be, and how much larger it may grow with the person's text.
    var room: CGFloat = 0
    var most: CGFloat = 1.25

    /// The words over the far end of the map: the number stands lower than a word does, since it is higher. The name stands at the
    /// widget's own foot, and no line is wider than what is `free` before the light.
    static func of(_ size: NightSize, isNumber: Bool, isNameLong: Bool, free: CGFloat, height: CGFloat) -> BeamLook {
        var look: BeamLook
        switch size {
        case .small:
            look = BeamLook(number: 62, word: 38, first: 12, second: 12, wordAt: isNumber ? 60 : 45, firstAt: isNumber ? 79 : 66, secondAt: isNumber ? 94.5 : 81.5)
            look.room = 121
            look.most = 1.12
        case .medium:
            look = BeamLook(
                number: 80, word: 58, first: 15, second: 13, wordAt: isNumber ? 72 : 62, firstAt: isNumber ? 94 : 85, secondAt: isNumber ? 112 : 103, name: 13, nameAt: height - 17
            )
            // Where the widget is lower, as on an iPad, the words come closer together, so that the name stands apart from them.
            let lack: CGFloat = min(12, max(0, look.secondAt + 13 - (look.nameAt - (isNameLong ? 27 : 10))))
            look = BeamLook(
                number: look.number - 1.42 * lack, word: look.word - 0.8 * lack, first: look.first, second: look.second,
                wordAt: look.wordAt - lack, firstAt: look.firstAt - lack, secondAt: look.secondAt - lack, name: look.name, nameAt: look.nameAt
            )
            look.room = 226
            look.most = isNameLong ? 1.03 : 1.25
        case .large:
            look = BeamLook(
                number: 116, word: 80, first: 19, second: 15, wordAt: isNumber ? 112 : 94, firstAt: isNumber ? 137 : 122, secondAt: isNumber ? 159 : 144, name: 15, nameAt: height - 19
            )
            look.room = 250
        }
        look.room = min(look.room, free)
        return look
    }
}

// The words --------------------------------------------------------------------------------------

/// The words hang from the widget's top, the name stands at its foot, and all of them end before the light.
private struct BeamWords: View {
    let night: Night
    let lines: Night.Lines
    let look: BeamLook
    let name: ShownText?
    let size: NightSize
    let room: CGSize
    let scale: CGFloat
    let isPlain: Bool
    let setting: CGFloat
    let margin: CGFloat

    /// The lines grow by this; the number and the big word are large at every setting.
    private var grown: CGFloat {
        min(max(setting, 1), look.most)
    }

    private var side: CGFloat {
        max(16 * scale, margin)
    }

    private var wide: CGFloat {
        min(room.width - 2 * side, look.room * scale)
    }

    /// Every word begins at one height, that of "Closed": a smaller one stands higher by what its capitals are lower.
    private var wordAt: CGFloat {
        night.sign == nil ? look.wordAt - 0.705 * (look.word - wordSize(look.word * wordShare * scale) / scale) : look.wordAt
    }

    // Larger lines take their room from under them: the number never moves.
    private var firstAt: CGFloat {
        wordAt + (look.firstAt - look.wordAt) * grown
    }

    private var secondAt: CGFloat {
        firstAt + (look.secondAt - look.firstAt) * grown
    }

    private var first: (words: ShownText, size: CGFloat)? {
        // A posted time a little too long is set a little smaller, before it gives way to the day alone.
        fitting(lines.first, look.first * scale, UIFont.Weight.semibold, least: 0.9)
    }

    /// Where each line stands in the widget, so that no other school's light comes too near.
    var places: [CGRect] {
        let large: CGFloat
        let raised: CGFloat
        if let sign = night.sign {
            large = numberSize(sign, look.number * scale)
            raised = sign.width(in: UIFont.systemFont(ofSize: large * 0.46, weight: UIFont.Weight.bold), tracking: 0)
        } else {
            large = wordSize(look.word * wordShare * scale)
            raised = 0
        }
        var all: [CGRect] = [place(night.word, large, UIFont.Weight.bold, wordAt * scale, more: raised)]
        if let first {
            all.append(place(first.words, first.size, UIFont.Weight.semibold, firstAt * scale))
        }
        if let second {
            all.append(place(second.words, second.size, UIFont.Weight.medium, secondAt * scale))
        }
        return all + nameRows
    }

    /// The same of the school's name alone.
    var nameRows: [CGRect] {
        guard look.name > 0, let school = name else {
            return []
        }
        let set = rows(of: school)
        return set.rows.indices.map { place(set.rows[$0], set.size, UIFont.Weight.semibold, rowAt($0, of: set.rows.count, set.size)) }
    }

    private func place(_ words: ShownText, _ size: CGFloat, _ weight: UIFont.Weight, _ at: CGFloat, more: CGFloat = 0) -> CGRect {
        let width: CGFloat = words.width(in: UIFont.systemFont(ofSize: size, weight: weight), tracking: 0) + more
        return CGRect(x: side, y: at - 0.75 * size, width: width, height: 0.98 * size)
    }

    var body: some View {
        ZStack {
            big
                .hung(at: wordAt * scale)
            line(first, Font.Weight.semibold, isOut ? 0.8 : 0.95)
                .hung(at: firstAt * scale)
            line(second, Font.Weight.medium, isOut ? 0.6 : 0.68)
                .hung(at: secondAt * scale)
            if look.name > 0, let school = name {
                named(school)
            }
        }
        .padding(.leading, side)
    }

    private var isOut: Bool {
        night.light == Night.Light.out
    }

    // The number and the word ------------------------------------------------------------------

    @ViewBuilder private var big: some View {
        if let sign = night.sign {
            number(sign, numberSize(sign, look.number * scale))
        } else {
            word(look.word * wordShare * scale)
        }
    }

    /// "<1%" is wider than "41%": it ends in the same room.
    private func numberSize(_ sign: ShownText, _ most: CGFloat) -> CGFloat {
        let needs: CGFloat = night.word.width(in: UIFont.systemFont(ofSize: most, weight: UIFont.Weight.bold), tracking: -most * 0.045)
            + sign.width(in: UIFont.systemFont(ofSize: most * 0.46, weight: UIFont.Weight.bold), tracking: 0)
        return min(most, most * wide / max(needs, 1))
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

    private func wordSize(_ most: CGFloat) -> CGFloat {
        let needs: CGFloat = night.word.width(in: UIFont.systemFont(ofSize: most, weight: UIFont.Weight.bold), tracking: -most * 0.034)
        return min(most, most * wide / max(needs, 1))
    }

    private func word(_ most: CGFloat) -> some View {
        let tight: CGFloat = -0.034
        let size: CGFloat = wordSize(most)
        return ShownLabel(night.word)
            .font(Font.system(size: size, weight: Font.Weight.bold))
            .tracking(size * tight)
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
    private var second: (words: ShownText, size: CGFloat)? {
        let most: CGFloat = first?.size ?? CGFloat.infinity
        return fitting(lines.second, look.second * scale, UIFont.Weight.medium).map { (words: $0.words, size: min($0.size, most)) }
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

    /// The longest form that fits at `least` of the usual size or larger; else the shortest, as small as it takes.
    private func fitting(_ forms: [ShownText], _ usual: CGFloat, _ weight: UIFont.Weight, least: CGFloat = 1) -> (words: ShownText, size: CGFloat)? {
        var last: (words: ShownText, size: CGFloat)?
        for words in forms {
            let needs: CGFloat = words.width(in: UIFont.systemFont(ofSize: usual, weight: weight), tracking: 0)
            let size: CGFloat = min(usual * grown, usual * wide / max(needs, 1))
            if size >= usual {
                return (words: words, size: size)
            }
            // Small letters stand a little wider apart than large ones: measured again as it will be.
            let then: CGFloat = words.width(in: UIFont.systemFont(ofSize: size, weight: weight), tracking: 0)
            let set: CGFloat = size * min(1, wide / max(then, 1))
            if set >= usual * least {
                return (words: words, size: set)
            }
            last = (words: words, size: set)
        }
        return last
    }

    // The name --------------------------------------------------------------------------------

    /// In one line where that ends before the light; else in two rows about as long as each other.
    private func rows(of name: ShownText) -> (rows: [ShownText], size: CGFloat) {
        let usual: CGFloat = look.name * scale
        let font = UIFont.systemFont(ofSize: usual, weight: UIFont.Weight.semibold)
        let all: [(rows: [ShownText], needs: CGFloat)] = Night.names(name).map { rows in
            (rows: rows, needs: rows.map { $0.width(in: font, tracking: 0) }.max() ?? 0)
        }
        let most: CGFloat = 170 * scale
        let one = all.first { $0.needs <= most }
        let best = one ?? all.dropFirst().min { $0.needs < $1.needs } ?? all[0]
        // Two rows grow less: the lines stand right over them.
        let growth: CGFloat = best.rows.count == 1 || size == NightSize.large ? grown : min(grown, 1.08)
        return (rows: best.rows, size: min(usual * growth, usual * max(most, min(wide, 230 * scale)) / max(best.needs, 1)))
    }

    /// The last row stands at the widget's foot.
    private func rowAt(_ row: Int, of count: Int, _ size: CGFloat) -> CGFloat {
        look.nameAt * scale - CGFloat(count - 1 - row) * size * 1.28
    }

    private func named(_ name: ShownText) -> some View {
        let set = rows(of: name)
        return ZStack {
            ForEach(set.rows.indices, id: \.self) { row in
                ShownLabel(set.rows[row])
                    .font(Font.system(size: set.size, weight: Font.Weight.semibold))
                    .foregroundStyle(Color.white.opacity(isOut ? 0.6 : 0.74))
                    .lineLimit(1)
                    .fixedSize()
                    .hung(at: rowAt(row, of: set.rows.count, set.size))
            }
        }
    }
}

// The ground -------------------------------------------------------------------------------------

/// The low map; or, until the app has drawn one, black with faint rings round the school, lying on the ground.
private struct BeamGroundView: View {
    let map: UIImage?
    let view: BeamView
    /// Where the school's name stands: no road runs through its letters.
    let names: [CGRect]
    let strength: Double
    let isPlain: Bool

    var body: some View {
        if let picture = map {
            Image(uiImage: picture)
                .resizable()
                .widgetAccentedRenderingMode(.fullColor)
                .frame(width: view.width, height: view.height)
                .opacity(strength)
                .mask {
                    ZStack {
                        Rectangle()
                        ForEach(names.indices, id: \.self) { row in
                            Rectangle()
                                .frame(width: names[row].width + 16, height: names[row].height + 12)
                                .position(x: names[row].midX, y: names[row].midY)
                                .blur(radius: 7)
                                .opacity(0.8)
                                .blendMode(BlendMode.destinationOut)
                        }
                    }
                    .compositingGroup()
                }
        } else {
            ZStack {
                // Where the system gives every color its own, black would be a white tile under white words.
                if !isPlain {
                    Color.black
                }
                ForEach(1 ..< 9) { ring in
                    Ellipse()
                        .stroke(Color.white.opacity(0.2 * strength * exp(-0.24 * Double(ring))), lineWidth: 0.8)
                        .frame(width: 58 * CGFloat(ring), height: 27 * CGFloat(ring))
                        // The farther half of a ring is seen flatter than the nearer one: its middle stands a little higher.
                        .position(x: view.home.x, y: view.home.y - 0.6 * Double(ring * ring))
                }
                .mask {
                    LinearGradient(
                        stops: [Gradient.Stop(color: Color.clear, location: view.far / view.height), Gradient.Stop(color: Color.black, location: view.clear / view.height)],
                        startPoint: UnitPoint.top, endPoint: UnitPoint.bottom
                    )
                }
            }
            .frame(width: view.width, height: view.height)
            .clipped()
        }
    }
}

// The lights -------------------------------------------------------------------------------------

/// Light that falls off as it does on the map: bright in the middle, nothing at the rim, no edge to see.
private func fading(_ color: Color, _ strength: Double, _ fall: Double) -> Gradient {
    Gradient(stops: (0 ... 12).map { step in
        let out = Double(step) / 12
        let far: Double = out * out
        return Gradient.Stop(color: color.opacity(strength * exp(-fall * far) * (1 - far) * (1 - far)), location: out)
    })
}

private func disc(_ at: CGPoint, _ radius: CGFloat) -> Path {
    Path(ellipseIn: CGRect(x: at.x - radius, y: at.y - radius, width: 2 * radius, height: 2 * radius))
}

/// The other schools: plain dots, or a light on the ground with a beam over it, each by its own status. One drawing, so that
/// dozens of lights cost the widget one layer.
private struct TownLights: View {
    let night: Night
    let scene: BeamScene
    let view: BeamView
    /// The words over it: no light stands on a line or touches one.
    let lines: [BeamLine]
    let isDim: Bool
    let isPlain: Bool

    var body: some View {
        Canvas { context, _ in
            var layer = context
            layer.blendMode = GraphicsContext.BlendMode.screen
            for dot in scene.dots {
                let at = CGPoint(x: dot.x, y: dot.y)
                let seen: Double = view.seen(dot.x, dot.y) * BeamView.clear(dot.x, dot.y, of: lines)
                let near = CGFloat(view.near(dot.y))
                if night.closed.contains(dot.school) {
                    lit(layer, at, near, seen, NightColors.of(StatusKey.closed), CGFloat(view.rise(dot.x, dot.y, under: lines)), isLate: false)
                } else if night.delayed.contains(dot.school) {
                    // A late start is no closing: its light goes less high.
                    lit(layer, at, near, seen, NightColors.of(StatusKey.delayed), CGFloat(view.rise(dot.x, dot.y, under: lines)) * 0.6, isLate: true)
                } else {
                    layer.fill(disc(at, 0.95 * near), with: .color((isPlain ? Color.white : NightColors.dot).opacity((isDim ? 0.35 : 0.85) * seen)))
                }
            }
        }
        .frame(width: view.width, height: view.height)
    }

    private func lit(_ context: GraphicsContext, _ at: CGPoint, _ near: CGFloat, _ seen: Double, _ colors: NightColors, _ high: CGFloat, isLate: Bool) {
        // In one color a late start is a ring on the ground, as on the night map, and not a full dot.
        let isRing: Bool = isPlain && isLate
        let light: GraphicsContext = isRing ? LateRing.around(at, 2 * near, in: context) : context
        shine(light, at, 13 * near, colors.deep, 0.75 * seen, 3)
        shine(light, at, 6.5 * near, colors.bright, 0.9 * seen, 2.6)
        if high > 6 {
            beam(light, at, 10 * near, high, colors.deep, 0.46 * seen)
            beam(light, at, 3.8 * near, high, colors.bright, 0.74 * seen)
            beam(light, at, 1.3 * near, high, Color.white, 0.83 * seen)
        }
        if isRing {
            LateRing.draw(at, 2 * near, seen, in: context)
        } else {
            context.fill(disc(at, 1.3 * near), with: .color((isPlain ? Color.white : NightColors.core).opacity(seen)))
        }
    }

    private func shine(_ context: GraphicsContext, _ at: CGPoint, _ radius: CGFloat, _ color: Color, _ strength: Double, _ fall: Double) {
        let light: Gradient = fading(isPlain ? Color.white : color, isPlain ? strength * 0.45 : strength, fall)
        context.fill(disc(at, radius), with: .radialGradient(light, center: at, startRadius: 0, endRadius: radius))
    }

    /// Half an oval of light standing on the ground, thin and tall.
    private func beam(_ context: GraphicsContext, _ at: CGPoint, _ wide: CGFloat, _ high: CGFloat, _ color: Color, _ strength: Double) {
        var up = context
        up.translateBy(x: at.x, y: at.y)
        up.scaleBy(x: wide, y: high)
        let light: Gradient = fading(isPlain ? Color.white : color, isPlain ? strength * 0.6 : strength, 2.2)
        up.fill(Path(CGRect(x: -1, y: -1, width: 2, height: 1)), with: .radialGradient(light, center: CGPoint.zero, startRadius: 0, endRadius: 1))
    }
}

/// The school's own light: a bright line in a soft column, drawn as lines of growing width, so that it has no seam at its ends.
private struct HomeBeam: View {
    let light: Night.Light
    let view: BeamView
    let isPlain: Bool

    var body: some View {
        Canvas { context, _ in
            var layer = context
            layer.blendMode = GraphicsContext.BlendMode.screen
            switch light {
            case .chance(let part):
                stands(layer, NightColors.chance, CGFloat(part))
            case .posted(let status, isNew: true):
                stands(layer, NightColors.of(status), nil)
            case .plain, .pick:
                let foot = CGPoint(x: view.home.x, y: view.home.y)
                layer.fill(disc(foot, 26), with: .radialGradient(fading(Color.white, isPlain ? 0.12 : 0.25, 3), center: foot, startRadius: 0, endRadius: 26))
            case .out, .posted:
                break
            }
        }
        .frame(width: view.width, height: view.height)
    }

    /// `part` of the way up to where a sure thing would end; without an end where that is nil.
    private func stands(_ context: GraphicsContext, _ colors: NightColors, _ part: CGFloat?) {
        let foot = CGPoint(x: view.home.x, y: view.home.y)
        let tall = CGFloat(view.tall)
        let mark = CGFloat(view.mark)
        let head = CGPoint(x: foot.x, y: part.map { foot.y - tall * $0 } ?? -40)
        let line = Path { path in
            path.move(to: foot)
            path.addLine(to: head)
        }
        if part == nil {
            let radius: CGFloat = 70 * mark
            let pool: Gradient = fading(isPlain ? Color.white : colors.deep, isPlain ? 0.3 : 0.7, 3)
            context.fill(disc(foot, radius), with: .radialGradient(pool, center: foot, startRadius: 0, endRadius: radius))
        }
        column(context, line, 44 * mark, colors.deep, 0.42, 26)
        column(context, line, 18.7 * mark, colors.bright, 0.5, 16)
        column(context, line, 7.8 * mark, colors.bright, 0.75, 10)
        if part != nil, !isPlain {
            context.stroke(line, with: .color(colors.bright.opacity(0.6)), style: StrokeStyle(lineWidth: 3.8 * mark, lineCap: CGLineCap.round))
        }
        ray(context, line, foot, (isPlain ? 3 : 3.8) * mark, isPlain ? 1 : 0.72, colors.bright, hasEnd: part != nil)
        ray(context, line, foot, 1.6 * mark, 1, colors.bright, hasEnd: part != nil)
        // How high it could go.
        let top: CGFloat = foot.y - tall
        if part != nil, head.y - top > 9 {
            let rest = Path { path in
                path.move(to: CGPoint(x: foot.x, y: top))
                path.addLine(to: CGPoint(x: foot.x, y: head.y - 6))
            }
            context.stroke(rest, with: .color(Color.white.opacity(0.34)), style: StrokeStyle(lineWidth: 1.5, dash: [2.4, 2.6]))
        }
    }

    private func column(_ context: GraphicsContext, _ line: Path, _ reach: CGFloat, _ color: Color, _ strength: Double, _ steps: Int) {
        for step in 0 ..< steps {
            let out: Double = (Double(step) + 0.5) / Double(steps)
            let part: Double = strength * 12.7 * out * exp(-6.36 * out * out) / Double(steps) * (isPlain ? 0.5 : 1)
            context.stroke(line, with: .color((isPlain ? Color.white : color).opacity(part)), style: StrokeStyle(lineWidth: 2 * reach * CGFloat(out), lineCap: CGLineCap.round))
        }
    }

    /// The light itself is white at the school; one with no end takes its own color on the way up and thins out.
    private func ray(_ context: GraphicsContext, _ line: Path, _ foot: CGPoint, _ width: CGFloat, _ strength: Double, _ color: Color, hasEnd: Bool) {
        let near: Color = Color.white.opacity(strength)
        let far: Color = isPlain ? Color.white : color
        let stops: [Gradient.Stop] = hasEnd ? [Gradient.Stop(color: near, location: 0), Gradient.Stop(color: near, location: 1)] : [
            Gradient.Stop(color: near, location: 0), Gradient.Stop(color: near, location: 0.3),
            Gradient.Stop(color: far.opacity(strength * 0.8), location: 0.72), Gradient.Stop(color: far.opacity(strength * 0.25), location: 1),
        ]
        let paint: GraphicsContext.Shading = .linearGradient(Gradient(stops: stops), startPoint: foot, endPoint: CGPoint(x: foot.x, y: 0))
        context.stroke(line, with: paint, style: StrokeStyle(lineWidth: width, lineCap: CGLineCap.round))
    }
}

/// The school's mark, lying on the ground.
private struct HomeMark: View {
    let light: Night.Light
    let scale: CGFloat
    let isPlain: Bool

    var body: some View {
        ZStack {
            switch light {
            case .chance:
                halo(NightColors.chance.bright)
                flat(15.2)
            case .posted(let status, isNew: true):
                halo(NightColors.of(status).bright)
                flat(15.2)
            case .posted(let status, isNew: false):
                outline(NightColors.of(status).bright)
            case .plain:
                flat(15.2)
            case .out:
                outline(NightColors.gone)
            case .pick:
                // Not of the tint's own group, which is painted by itself: the plus could cut nothing out of it.
                spot(28, 0.7)
                SymbolName.plus.image
                    .font(Font.system(size: 13 * scale, weight: Font.Weight.heavy))
                    .foregroundStyle(Color.black)
                    .scaleEffect(x: 1, y: 0.75)
                    .blendMode(isPlain ? BlendMode.destinationOut : BlendMode.normal)
            }
        }
        .compositingGroup()
        .frame(width: 32 * scale, height: 22 * scale)
    }

    private func flat(_ width: CGFloat) -> some View {
        spot(width, 0.52)
            .widgetAccentable()
    }

    private func spot(_ width: CGFloat, _ part: CGFloat) -> some View {
        Ellipse()
            .fill(Color.white)
            .frame(width: width * scale, height: width * part * scale)
    }

    private func halo(_ color: Color) -> some View {
        Ellipse()
            .fill((isPlain ? Color.white : color).opacity(0.3))
            .frame(width: 25 * scale, height: 13 * scale)
    }

    private func outline(_ color: Color) -> some View {
        Ellipse()
            .stroke((isPlain ? Color.white : color).opacity(0.9), lineWidth: 1.8)
            .frame(width: 14.4 * scale, height: 7.5 * scale)
    }
}
