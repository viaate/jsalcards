// The Home Screen widget "the night map", small, medium and large. From back to front:
//   1. the map picture (black, roads, water; dark where the type stands), drawn once by the app,
//   2. the light: every other school, the home school with its ring, all drawn here,
//   3. the type, each line on its own baseline.
// The ground stays black. Only a school that is closed (or delayed) shines, each with a small sharp light of its own,
// and the home school is the brightest. The widget has to be declared with .contentMarginsDisabled(): the map runs to
// every edge. All of it is content, not background, because tinted and clear Home Screens take a background away.
import SwiftUI
import WidgetKit

enum NightSize: String, CaseIterable {
    case small, medium, large
    init(_ family: WidgetFamily) { self = family == .systemSmall ? .small : family == .systemLarge ? .large : .medium }
    /// What the system gives on an iPhone 17 Pro.
    var usual: CGSize {
        switch self {
        case .small: return CGSize(width: 164.33, height: 164.33)
        case .medium: return CGSize(width: 349.67, height: 164.33)
        case .large: return CGSize(width: 349.67, height: 365)
        }
    }
    var place: NightPlace {
        switch self {
        case .small: return .small
        case .medium: return .medium
        case .large: return .large
        }
    }
    /// The marks on the map: a touch smaller on the small one, a touch larger on the large one.
    var mark: CGFloat { self == .small ? 0.86 : self == .medium ? 1 : 1.1 }
    var light: CGFloat { self == .small ? 0.82 : self == .medium ? 1 : 1.05 }
}

/// One map picture and what stands where on it, in points from its top left corner.
struct NightPlace {
    /// The picture's name in the assets. In the app: a file in the folder it shares with the widget.
    let picture: String
    let size: CGSize
    let home: CGPoint
    let dots: [Double]
    struct Dot { let at: CGPoint, says: Int }
    var others: [Dot] {
        var out: [Dot] = []
        for i in stride(from: 0, to: dots.count - 2, by: 3) { out.append(Dot(at: CGPoint(x: dots[i], y: dots[i + 1]), says: Int(dots[i + 2]))) }
        return out
    }
}

/// What the widget has to say.
struct NightFace {
    enum Kind: Equatable { case chance(Int), closed, delayed, off, waiting, old }
    let id: String
    let kind: Kind
    /// The big word; for a chance the number stands in its place.
    var word = ""
    let small: (String, String), wide: (String, String)
    var school = "Maple Street School"

    var percent: Int? { if case .chance(let n) = kind { return n } else { return nil } }
    var posted: Bool { kind == .closed || kind == .delayed }
    /// The low camera's words: the count belongs to the map from above.
    var plain: (String, String) { kind == .closed ? small : wide }
    var spoken: String {
        let head = percent.map { "\($0)%" } ?? word
        return [school, head, wide.0, wide.1].filter { !$0.isEmpty }.joined(separator: ", ")
    }
}

// MARK: The colors, the app's own for the night

enum NightInk {
    static let ice = hex(0x7FD4FF), deepIce = hex(0x2896EB)
    static let teal = hex(0x5FE3CC), deepTeal = hex(0x18B29C)
    static let amber = hex(0xF6B84A), deepAmber = hex(0xE68214)
    static let dot = hex(0xDEE2EA), gone = hex(0xA8ABB5)

    /// The word in the color the app has for it; white is kept for the chance.
    static func word(_ kind: NightFace.Kind) -> Color {
        switch kind {
        case .closed: return ice
        case .delayed: return amber
        case .old: return hex(0xBEC1CA)
        default: return .white
        }
    }
    /// The bright and the deep color of a school's light: 1 is closed, 2 is delayed on a morning of delays.
    static func light(_ says: Int, _ kind: NightFace.Kind) -> (Color, Color) {
        kind == .delayed && says == 2 ? (amber, deepAmber) : (ice, deepIce)
    }
}

/// Light that falls off as it does on the map: bright in the middle, nothing at the rim, no edge to see.
func glow(_ color: Color, _ strength: Double, _ fall: Double) -> Gradient {
    Gradient(stops: (0...12).map { i in
        let t = Double(i) / 12, d = t * t
        return Gradient.Stop(color: color.opacity(strength * exp(-fall * d) * (1 - d) * (1 - d)), location: t)
    })
}
func circle(_ p: CGPoint, _ r: CGFloat) -> Path { Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)) }

// MARK: The stage both maps stand on

/// The map picture with its lights, a little larger than the widget, and the type, which stands in the widget itself.
struct NightStage<Lights: View>: View {
    @Environment(\.showsWidgetContainerBackground) private var grounded
    let picture: String
    let field: CGSize
    let size: NightSize
    let one: Bool
    let old: Bool
    let words: (CGFloat) -> NightType
    @ViewBuilder let lights: Lights

    var body: some View {
        GeometryReader { room in
            // On a smaller phone all shrinks together; on a larger one the picture grows to fill.
            let share = room.size.width / size.usual.width
            let scale = share < 0.94 ? share : max(1, room.size.width / field.width, room.size.height / field.height)
            ZStack {
                ZStack {
                    Image(picture).resizable().widgetAccentedRenderingMode(.fullColor)
                        .frame(width: field.width, height: field.height)
                        .opacity(old ? 0.7 : 1)
                    lights
                }
                .frame(width: field.width, height: field.height)
                .scaleEffect(scale)
                .frame(width: room.size.width, height: room.size.height)
                // In StandBy there is no tile around the widget: the map fades into the black there.
                .mask { if !one && !grounded { RoundedRectangle(cornerRadius: 40, style: .continuous).inset(by: 10).blur(radius: 12) } else { Rectangle() } }
                words(share < 0.94 ? share : 1)
            }
            .frame(width: room.size.width, height: room.size.height)
        }
    }
}

// MARK: The night map

struct NightMap: View {
    @Environment(\.widgetRenderingMode) private var mode
    let face: NightFace
    let size: NightSize

    var body: some View {
        // Tinted and clear Home Screens draw everything but the picture in one color.
        let one = mode != .fullColor, place = size.place
        NightStage(picture: place.picture, field: place.size, size: size, one: one, old: face.kind == .old,
                   words: { NightType(face: face, says: size == .small ? face.small : face.wide, look: .map(size), scale: $0, one: one) }) {
            MapLights(face: face, size: size, place: place, one: one)
                .blendMode(one ? .normal : .screen)
                .id(face.id).transition(.opacity)
            HomeLight(kind: face.kind, one: one, k: size.mark).position(place.home)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: face.spoken))
    }
}

/// The light on the ground and the other schools. One drawing, so that dozens of lights cost the widget one layer.
private struct MapLights: View {
    let face: NightFace
    let size: NightSize
    let place: NightPlace
    let one: Bool

    var body: some View {
        Canvas { context, _ in
            var layer = context
            layer.blendMode = .screen
            let ctx = layer
            func shine(_ p: CGPoint, _ r: CGFloat, _ color: Color, _ strength: Double, _ fall: Double) {
                ctx.fill(circle(p, r), with: .radialGradient(glow(one ? Color.white : color, one ? strength * 0.45 : strength, fall), center: p, startRadius: 0, endRadius: r))
            }
            func dot(_ p: CGPoint, _ r: CGFloat, _ color: Color, _ strength: Double) {
                ctx.fill(circle(p, r), with: .color((one ? Color.white : color).opacity(strength)))
            }
            let k = size.light, m = size.mark, others = place.others
            for d in others where !face.posted || d.says == 0 {
                dot(d.at, 0.95 * k, NightInk.dot, face.kind == .old ? 0.4 : 0.85)
            }
            if face.posted {
                for d in others where d.says > 0 {
                    let (core, deep) = NightInk.light(d.says, face.kind)
                    shine(d.at, 15 * k, deep, 0.75, 3)
                    shine(d.at, 8 * k, core, 0.9, 2.6)
                    dot(d.at, 1.6 * k, hex(0xF2F9FF), 1)
                }
                let (core, deep) = NightInk.light(2, face.kind)
                shine(place.home, 62 * m, deep, 0.85, 3.2)
                shine(place.home, 32 * m, core, 0.95, 2.4)
            } else if let n = face.percent {
                let c = Double(n) / 100
                shine(place.home, (52 + 40 * CGFloat(c)) * m, NightInk.deepTeal, 0.25 + 0.55 * c, 3)
                shine(place.home, 34 * m, NightInk.teal, 0.1 + 0.4 * c, 2.6)
            } else if face.kind != .old {
                shine(place.home, 30 * m, .white, 0.35, 3)
            }
        }
        .frame(width: place.size.width, height: place.size.height)
    }
}

/// The home school, as the app's own map draws it at night.
private struct HomeLight: View {
    let kind: NightFace.Kind
    let one: Bool
    let k: CGFloat

    var body: some View {
        ZStack {
            switch kind {
            case .chance(let n):
                if !one { Circle().fill(.black.opacity(0.55)).frame(width: 35 * k, height: 35 * k) }
                Circle().stroke(.white.opacity(one ? 0.3 : 0.2), lineWidth: 3.3 * k).frame(width: 30.4 * k, height: 30.4 * k)
                Circle().trim(from: 0, to: CGFloat(n) / 100)
                    .stroke(one ? Color.white : NightInk.teal, style: StrokeStyle(lineWidth: 3.3 * k, lineCap: .round))
                    .rotationEffect(.degrees(-90)).frame(width: 30.4 * k, height: 30.4 * k).widgetAccentable()
                Circle().fill(.white).frame(width: 16 * k, height: 16 * k)
            case .closed, .delayed:
                if one { // white in white would be one blob: a ring, a gap and the dot
                    Circle().stroke(.white, lineWidth: 2 * k).frame(width: 20 * k, height: 20 * k)
                    Circle().fill(.white).frame(width: 13 * k, height: 13 * k).widgetAccentable()
                } else {
                    Circle().fill(.white).frame(width: 19.2 * k, height: 19.2 * k)
                    Circle().fill(kind == .closed ? NightInk.ice : NightInk.amber).frame(width: 14.4 * k, height: 14.4 * k)
                }
            case .off, .waiting:
                Circle().fill(.white).frame(width: 16 * k, height: 16 * k)
            case .old:
                Circle().stroke((one ? Color.white : NightInk.gone).opacity(0.9), lineWidth: 2).frame(width: 14 * k, height: 14 * k)
            }
        }
        .frame(width: 36 * k, height: 36 * k)
    }
}

// MARK: The type

/// The number with its raised sign: the sign's top level with the number's (SF's capitals are 0.705 of the size).
struct BigNumber: View {
    let n: Int
    let size: CGFloat
    let color: Color
    var body: some View {
        let sign = size * 0.46
        HStack(alignment: .lastTextBaseline, spacing: size * 0.02) {
            Text(verbatim: "\(n)").font(.system(size: size, weight: .bold)).tracking(-size * 0.045)
                .contentTransition(.numericText(value: Double(n)))
            Text(verbatim: "%").font(.system(size: sign, weight: .bold))
                .alignmentGuide(.lastTextBaseline) { $0[.lastTextBaseline] + 0.705 * (size - sign) }
        }
        .foregroundStyle(color).lineLimit(1).fixedSize().offset(x: -size * 0.03)
    }
}
struct BigWord: View {
    let word: String
    let size: CGFloat
    let color: Color
    var body: some View {
        Text(verbatim: word).font(.system(size: size, weight: .bold)).tracking(-size * 0.034)
            .foregroundStyle(color).lineLimit(1).fixedSize().offset(x: -size * 0.03)
    }
}

extension View {
    /// One line of text at the left edge with its baseline this far from the top. It takes no room, so it moves nothing else.
    func standing(at y: CGFloat, _ edge: HorizontalAlignment = .leading) -> some View {
        Color.clear.overlay(alignment: Alignment(horizontal: edge, vertical: .top)) { self.alignmentGuide(.top) { $0[.lastTextBaseline] - y } }
    }
}

/// Sizes, and where each baseline stands from the widget's top, in points of an iPhone 17 Pro.
struct NightLook {
    var number: CGFloat, word: CGFloat, first: CGFloat, second: CGFloat
    /// The number's baseline, the word's, and the two lines' under each.
    var numberAt: CGFloat, wordAt: CGFloat, underNumber: (CGFloat, CGFloat), underWord: (CGFloat, CGFloat)
    /// The school's name, 0 for none, and whether a long one's first line goes above or its second below.
    var name: CGFloat = 0, nameAt: CGFloat = 0, nameUp = false

    static func map(_ size: NightSize) -> NightLook {
        switch size {
        case .small: return NightLook(number: 64, word: 41, first: 12.5, second: 12.5, numberAt: 115.3, wordAt: 115.3, underNumber: (132.3, 147.8), underWord: (132.3, 147.8))
        case .medium: return NightLook(number: 78, word: 58, first: 15, second: 13, numberAt: 111.3, wordAt: 111.3, underNumber: (130.3, 147.3), underWord: (130.3, 147.3), name: 13, nameAt: 27)
        case .large: return NightLook(number: 116, word: 86, first: 19, second: 15, numberAt: 299, wordAt: 299, underNumber: (322, 344), underWord: (322, 344), name: 15, nameAt: 31)
        }
    }
    static func beam(_ size: NightSize) -> NightLook {
        size == .small
            ? NightLook(number: 62, word: 41, first: 12.5, second: 12.5, numberAt: 60, wordAt: 46, underNumber: (79, 94.5), underWord: (66, 81.5))
            : NightLook(number: 80, word: 58, first: 15, second: 13, numberAt: 72, wordAt: 62, underNumber: (94, 112), underWord: (85, 103), name: 13, nameAt: 147.3, nameUp: true)
    }
}

/// Every line hangs from its own baseline, so nothing moves when the words change.
struct NightType: View {
    let face: NightFace
    let says: (String, String)
    let look: NightLook
    let scale: CGFloat
    let one: Bool

    var body: some View {
        let old = face.kind == .old, under = face.percent == nil ? look.underWord : look.underNumber
        ZStack {
            if let n = face.percent {
                BigNumber(n: n, size: look.number * scale, color: .white).standing(at: look.numberAt * scale)
            } else {
                BigWord(word: face.word, size: look.word * share * scale, color: one ? .white : NightInk.word(face.kind)).standing(at: look.wordAt * scale)
            }
            line(says.0, look.first, .semibold, old ? 0.8 : 0.95, under.0)
            line(says.1, look.second, .medium, old ? 0.6 : 0.68, under.1)
            if look.name > 0 {
                let rows = name, step = look.name * 1.28
                ForEach(rows.indices, id: \.self) { i in
                    line(rows[i], look.name, .semibold, old ? 0.6 : 0.74, look.nameAt + step * CGFloat(look.nameUp ? i - rows.count + 1 : i))
                }
            }
        }
        .padding(.leading, 16 * scale)
    }

    /// A longer word is set smaller, so that all of them end before the light.
    private var share: CGFloat {
        switch face.kind {
        case .closed: return 1
        case .delayed: return 0.86
        default: return 0.65
        }
    }

    /// A long name in two lines about as long as each other, on the dark side of the map.
    private var name: [String] {
        guard HillType.width(face.school, size: look.name, weight: .semibold) > 170 else { return [face.school] }
        let words = face.school.split(separator: " ").map(String.init)
        let cuts = (1..<max(2, words.count)).map { i in [words.prefix(i).joined(separator: " "), words.dropFirst(i).joined(separator: " ")] }
        return cuts.min { a, b in longest(a) < longest(b) } ?? [face.school]
    }
    private func longest(_ rows: [String]) -> CGFloat { rows.map { HillType.width($0, size: look.name, weight: .semibold) }.max() ?? 0 }

    @ViewBuilder private func line(_ text: String, _ size: CGFloat, _ weight: Font.Weight, _ strength: Double, _ y: CGFloat) -> some View {
        if !text.isEmpty {
            Text(verbatim: text).font(.system(size: size * scale, weight: weight)).foregroundStyle(.white.opacity(strength))
                .lineLimit(1).fixedSize().standing(at: y * scale)
        }
    }
}
