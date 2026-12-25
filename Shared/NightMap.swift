// The Home Screen widget "the night map", small, medium and large. From back to front:
//   1. the map picture (black, roads, water; darker where the type stands), drawn once by the app,
//   2. the light: wide glows, the other schools, the home school with its ring, all drawn here,
//   3. snow, only on a night with snow in the forecast,
//   4. the type, set from the bottom left corner.
// The widget has to be declared with .contentMarginsDisabled(): the map runs to every edge. All of it is
// content, not background, because tinted and clear Home Screens take a widget's background away.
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
        case .large: return CGSize(width: 349.67, height: 366)
        }
    }
    var place: NightPlace {
        switch self {
        case .small: return .small
        case .medium: return .medium
        case .large: return .large
        }
    }
}

/// One map picture and what stands where on it, in points from its top left corner.
struct NightPlace {
    /// The picture's name in the assets. In the app: a file in the folder it shares with the widget.
    let picture: String
    let size: CGSize
    let home: CGPoint
    let others: [CGPoint]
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
    /// Snow in tonight's forecast, 0 none to 1 heavy (6 inches and more): how thick it falls in the picture.
    var snow = 0.0
    /// How many of the picture's other schools are closed (or delayed) too, the nearest first.
    var lit: [NightSize: Int] = [:]

    var percent: Int? { if case .chance(let n) = kind { return n } else { return nil } }
    var posted: Bool { kind == .closed || kind == .delayed }
}

// MARK: The colors, the app's own for the night

enum NightInk {
    static let ice = hex(0x7FD4FF), deepIce = hex(0x34A0EE)
    static let teal = hex(0x5FE3CC), deepTeal = hex(0x18B29C)
    static let amber = hex(0xF6B84A), deepAmber = hex(0xDE7A16)
    static let dot = hex(0xDEE2EA), gone = hex(0xA8ABB5)
}

// MARK: The widget

struct NightMap: View {
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var grounded
    let face: NightFace
    let size: NightSize

    /// Tinted and clear Home Screens draw everything but the picture in one color.
    private var one: Bool { mode != .fullColor }

    var body: some View {
        GeometryReader { room in
            let place = size.place
            // On a smaller phone all shrinks together; on a larger one the picture grows to fill.
            let share = room.size.width / size.usual.width
            let scale = share < 0.94 ? share : max(1, room.size.width / place.size.width, room.size.height / place.size.height)
            ZStack {
                ZStack {
                    picture(place)
                    light(place)
                }
                .frame(width: place.size.width, height: place.size.height)
                .scaleEffect(scale)
                // The picture is a little larger than the widget; what follows must stand in the widget, not in the picture.
                .frame(width: room.size.width, height: room.size.height)
                .mask { if !one && !grounded { edge } else { Rectangle() } }
                NightType(face: face, size: size, scale: scale, one: one)
            }
            .frame(width: room.size.width, height: room.size.height)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    @ViewBuilder private func picture(_ place: NightPlace) -> some View {
        let old = face.kind == .old
        Image(place.picture).resizable()
            .widgetAccentedRenderingMode(old ? .desaturated : .fullColor)
            .frame(width: place.size.width, height: place.size.height)
            .saturation(old ? 0 : 1)
            .opacity(old ? 0.62 : 1)
    }

    @ViewBuilder private func light(_ place: NightPlace) -> some View {
        ZStack {
            Lights(face: face, size: size, place: place, one: one)
                .blendMode(one ? .normal : .screen)
                .id(face.id).transition(.opacity)
            HomeLight(kind: face.kind, one: one).position(place.home)
            if face.snow > 0 { Snow(amount: face.snow, size: size, place: place) }
        }
    }

    /// In StandBy there is no tile around the widget: the map fades into the black there.
    private var edge: some View {
        RoundedRectangle(cornerRadius: 40, style: .continuous).inset(by: 10).blur(radius: 12)
    }

    private var spoken: String {
        let head = face.percent.map { "\($0)%" } ?? face.word
        return [face.school, head, face.wide.0, face.wide.1].filter { !$0.isEmpty }.joined(separator: ", ")
    }
}

// MARK: The light

/// Light that falls off as it does on the map: bright in the middle, nothing at the rim, no edge to see.
private func glow(_ color: Color, _ strength: Double, _ fall: Double) -> Gradient {
    Gradient(stops: (0...14).map { i in
        let t = Double(i) / 14, d = t * t
        return Gradient.Stop(color: color.opacity(strength * exp(-fall * d) * (1 - d) * (1 - d)), location: t)
    })
}

/// The wide glows and the other schools. One drawing, so that dozens of lights cost the widget one layer.
private struct Lights: View {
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
                ctx.fill(Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)),
                         with: .radialGradient(glow(one ? Color.white : color, one ? strength * 0.4 : strength, fall), center: p, startRadius: 0, endRadius: r))
            }
            func dot(_ p: CGPoint, _ r: CGFloat, _ color: Color, _ strength: Double = 1) {
                ctx.fill(Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)), with: .color((one ? Color.white : color).opacity(strength)))
            }
            let big = size != .small, count = face.posted ? min(place.others.count, face.lit[size] ?? 0) : 0
            let closed = face.kind == .closed
            let core = closed ? NightInk.ice : NightInk.amber, wide = closed ? NightInk.deepIce : NightInk.deepAmber
            let chance = Double(face.percent ?? 0) / 100
            // The whole widget is lit by the home school and by every school that is closed with it.
            if face.posted {
                shine(place.home, big ? 290 : 215, wide, 0.58, 3.2)
                for p in place.others.prefix(count) { shine(p, big ? 62 : 72, wide, 0.34, 3) }
                shine(place.home, 54, core, 0.55, 3.2)
            } else if chance > 0 {
                shine(place.home, big ? 150 : 120, NightInk.deepTeal, 0.26 + 0.44 * chance, 3.2)
            } else if face.kind != .old {
                shine(place.home, 40, .white, 0.3, 3)
            }
            for (i, p) in place.others.enumerated() {
                if i < count {
                    shine(p, 15, core, 0.9, 2.8)
                    dot(p, 2.3, closed ? hex(0xF2FAFF) : hex(0xFFF6E2))
                } else {
                    // Each school by its own chance. The mock-up has made-up ones a little under the home school's.
                    if chance > 0 { shine(p, 19, NightInk.deepTeal, 0.85 * pow(chance, 1.7) * (0.72 + 0.28 * Double(i * 37 % 10) / 9), 2.6) }
                    if face.kind != .old { shine(p, 7, .white, 0.3, 4.5) }
                    dot(p, 1.6, NightInk.dot, face.kind == .old ? 0.5 : 0.92)
                }
            }
        }
        .frame(width: place.size.width, height: place.size.height)
    }
}

/// The home school, as the app's own map draws it at night, a quarter larger.
private struct HomeLight: View {
    let kind: NightFace.Kind
    let one: Bool
    private let k: CGFloat = 1.25

    var body: some View {
        ZStack {
            switch kind {
            case .chance(let n):
                let track = 30.4 * k
                if !one { Circle().fill(.black.opacity(0.45)).frame(width: 33.4 * k, height: 33.4 * k) }
                Circle().stroke(.white.opacity(0.22), lineWidth: 3 * k).frame(width: track, height: track)
                Circle().trim(from: 0, to: CGFloat(n) / 100)
                    .stroke(one ? Color.white : NightInk.teal, style: StrokeStyle(lineWidth: 3 * k, lineCap: .round))
                    .rotationEffect(.degrees(-90)).frame(width: track, height: track).widgetAccentable()
                Circle().fill(RadialGradient(gradient: glow(.white, one ? 0.16 : 0.4, 3), center: .center, startRadius: 0, endRadius: 17 * k)).frame(width: 34 * k, height: 34 * k)
                Circle().fill(.white).frame(width: 16 * k, height: 16 * k)
            case .closed, .delayed:
                if one { // white in white would be one blob: a ring, a gap and the dot
                    Circle().stroke(.white, lineWidth: 2 * k).frame(width: 19.2 * k, height: 19.2 * k)
                    Circle().fill(.white).frame(width: 12.8 * k, height: 12.8 * k).widgetAccentable()
                } else {
                    Circle().fill(.white).frame(width: 21.2 * k, height: 21.2 * k)
                    Circle().fill(kind == .closed ? NightInk.ice : NightInk.amber).frame(width: 16 * k, height: 16 * k)
                }
            case .off, .waiting:
                Circle().fill(.white).frame(width: 16 * k, height: 16 * k)
            case .old:
                Circle().stroke((one ? Color.white : NightInk.gone).opacity(0.9), lineWidth: 2).frame(width: 14 * k, height: 14 * k)
            }
        }
        .frame(width: 34 * k, height: 34 * k)
    }
}

// MARK: Snow

/// SplitMix64: the same snow every time, so that it only changes when the forecast does.
private struct Dice {
    var state: UInt64
    mutating func roll() -> Double {
        state = state &+ 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return Double((z ^ (z >> 31)) >> 11) / 9_007_199_254_740_992
    }
}

/// Falling snow: round soft specks, a few near and out of focus, and hardly any behind the type.
private struct Snow: View {
    let amount: Double
    let size: NightSize
    let place: NightPlace

    var body: some View {
        let quiet = size.shade
        Canvas { ctx, _ in
            var dice = Dice(state: 7)
            let w = Double(place.size.width), h = Double(place.size.height)
            for _ in 0..<Int((w * h / 105 * amount).rounded()) {
                let x = dice.roll() * (w + 8) - 4, y = dice.roll() * (h + 8) - 4
                let near = pow(dice.roll(), 3)
                var strength = 0.5 + 0.5 * dice.roll()
                let dx = (x - Double(quiet.midX)) / (Double(quiet.width) * 0.41), dy = (y - Double(quiet.midY)) / (Double(quiet.height) * 0.41)
                let t = dx * dx + dy * dy
                strength *= t < 0.6 ? 0.16 : min(1, 0.16 + (t - 0.6) * 2.2)
                let r = 1 + 3.6 * near
                ctx.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r)),
                         with: .radialGradient(glow(hex(0xE2F2FF), strength * (1 - 0.5 * near), 1.1), center: CGPoint(x: x, y: y), startRadius: 0, endRadius: CGFloat(r)))
            }
        }
        .frame(width: place.size.width, height: place.size.height)
    }
}

extension NightSize {
    /// The oval the app darkens in the map picture so that the type stands on calm ground.
    var shade: CGRect {
        switch self {
        case .small: return CGRect(x: 38 - 150, y: 134 - 92, width: 300, height: 184)
        case .medium: return CGRect(x: 44 - 205, y: 112 - 132, width: 410, height: 264)
        case .large: return CGRect(x: 70 - 300, y: 330 - 150, width: 600, height: 300)
        }
    }
}

// MARK: The type

/// Every line hangs from its own baseline, so nothing moves when the words change.
private struct NightType: View {
    let face: NightFace
    let size: NightSize
    let scale: CGFloat
    let one: Bool

    private struct Sizes { let number, word, long, first, second, name: CGFloat; let up: (CGFloat, CGFloat, CGFloat); let top: CGFloat }
    private var sizes: Sizes {
        switch size {
        case .small: return Sizes(number: 64, word: 41, long: 26.5, first: 12.5, second: 11.5, name: 0, up: (50, 32.5, 17), top: 0)
        case .medium: return Sizes(number: 76, word: 54, long: 40, first: 13, second: 12, name: 12.5, up: (51, 33, 17.5), top: 27)
        case .large: return Sizes(number: 116, word: 84, long: 60, first: 17, second: 14, name: 15, up: (62, 40, 20), top: 27)
        }
    }

    var body: some View {
        let s = sizes, old = face.kind == .old, lines = size == .small ? face.small : face.wide
        ZStack(alignment: .bottomLeading) {
            Color.clear
            big(s).alignmentGuide(.bottom) { $0[.lastTextBaseline] + s.up.0 * scale }
            line(lines.0, s.first, .semibold, old ? 0.7 : 0.95).alignmentGuide(.bottom) { $0[.lastTextBaseline] + s.up.1 * scale }
            line(lines.1, s.second, .medium, old ? 0.5 : 0.72).alignmentGuide(.bottom) { $0[.lastTextBaseline] + s.up.2 * scale }
        }
        .overlay {
            ZStack(alignment: .topLeading) {
                Color.clear
                line(size == .small ? "" : face.school, s.name, .semibold, 0.72).alignmentGuide(.top) { $0[.firstTextBaseline] - s.top * scale }
            }
        }
        .padding(.horizontal, 16 * scale)
    }

    @ViewBuilder private func big(_ s: Sizes) -> some View {
        if let n = face.percent {
            let size = s.number * scale, sign = size * 0.46
            HStack(alignment: .lastTextBaseline, spacing: size * 0.02) {
                Text(verbatim: "\(n)").font(.system(size: size, weight: .bold)).tracking(-size * 0.045)
                    .contentTransition(.numericText(value: Double(n)))
                // The raised sign: its top level with the number's top (SF's capitals are 0.705 of the size).
                Text(verbatim: "%").font(.system(size: sign, weight: .bold))
                    .alignmentGuide(.lastTextBaseline) { $0[.lastTextBaseline] + 0.705 * (size - sign) }
            }
            .foregroundStyle(.white).lineLimit(1).fixedSize().offset(x: -size * 0.03)
        } else {
            let size = (face.kind == .closed ? s.word : face.kind == .delayed ? s.word * 0.87 : s.long) * scale
            Text(verbatim: face.word).font(.system(size: size, weight: .bold)).tracking(-size * 0.034)
                .foregroundStyle(face.kind == .old && !one ? hex(0xBEC1CA) : Color.white)
                .lineLimit(1).minimumScaleFactor(0.8).offset(x: -size * 0.03)
        }
    }

    private func line(_ text: String, _ size: CGFloat, _ weight: Font.Weight, _ strength: Double) -> some View {
        Text(verbatim: text).font(.system(size: size * scale, weight: weight)).foregroundStyle(.white.opacity(strength))
            .lineLimit(1).minimumScaleFactor(0.8)
    }
}
