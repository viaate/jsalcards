// The Home Screen widget "the snow hill": the app's icon come to life. The icon's own snowflake stands on the icon's
// white hill, and it is the gauge: it fills with light from the snow up, as far as the chance. Only a closed school
// makes it whole, and then the sky is the blue of the closed card. A delay is its outline in amber, as on the map.
// Everything is drawn here from the icon's own points; there is no picture file and no map.
import CoreText
import SwiftUI
import WidgetKit

// MARK: What it says

struct HillWords {
    /// The one big word; nil for a chance, whose number is the big thing.
    var big: String?
    /// The day beside the number, and the line in the snow, for the small one.
    var day = "", foot: String
    /// The line in the snow for the wide one.
    var wideFoot: String
}

extension Face {
    /// The chances this widget is shown with besides 41%: a night of heavy snow and two plain nights.
    static let heavySnow = chance(82, "s82"), quietDay = chance(9, "s9"), quietest = chance(2, "s2")

    var hill: HillWords {
        let inside = when == "Tomorrow" || when == "Today" ? when.lowercased() : when
        switch kind {
        case .chance: return HillWords(big: nil, day: when, foot: "Chance of no school", wideFoot: "Chance of no school \(inside)")
        case .closed: return HillWords(big: "Closed", foot: "\(when) · \(second)", wideFoot: "\(when) · \(second)")
        case .delayed: return HillWords(big: "Delayed", foot: "\(when) · Starts 10:00 AM", wideFoot: "\(when) · Starts at 10:00 AM")
        case .off: return HillWords(big: "No school", foot: "\(when) · \(second)", wideFoot: "\(when) · \(second)")
        case .old: return HillWords(big: "No update", foot: "Since 6:12 PM", wideFoot: "Since 6:12 PM")
        case .waiting: return HillWords(big: "Not posted", foot: "\(when) · None on file", wideFoot: "\(when) · \(second)")
        }
    }
    var spoken: String { [percent.map { "\($0)%" } ?? hill.big ?? "", hill.wideFoot, school].joined(separator: ", ") }
    /// How much of the snowflake is lit.
    var share: Double { kind == .closed ? 1 : Double(percent ?? 0) / 100 }
}

// MARK: Its colors: the site's own share cards, and the icon's black night when nothing is on

struct HillColors {
    /// The sky from top to bottom, the unlit snowflake, its light from top to bottom, the snow.
    var sky: [UInt32], dim: UInt32, light: [UInt32], snow: [UInt32]
    /// The big thing in the sky, the school's name there, the big thing in the snow and the small line there.
    var big: UInt32, name: UInt32, ink: UInt32, small: UInt32

    static let white: [UInt32] = [0xFFFFFF, 0xF3F9FD, 0xBDD9EE] // the icon's own snow
    static func of(_ kind: Face.Kind) -> HillColors {
        switch kind {
        case .chance: return HillColors(sky: [0x0E2E2C, 0x143F3C], dim: 0x245F59, light: [0x5FE3CC, 0x45D4BD], snow: white, big: 0x5FE3CC, name: 0xB4D6D1, ink: 0x143F3C, small: 0x143F3C)
        case .closed: return HillColors(sky: [0x1184CE, 0x1791DC], dim: 0x0D80CA, light: [0xFFFFFF, 0xFFFFFF], snow: white, big: 0xFFFFFF, name: 0xFFFFFF, ink: 0x0B84CC, small: 0x0A65A3)
        case .delayed: return HillColors(sky: [0x04060A, 0x0B0F17], dim: 0x2A2620, light: [0xF6B84A, 0xF6B84A], snow: white, big: 0xF6B84A, name: 0xC9C2B4, ink: 0x9A6200, small: 0x855400)
        case .off, .waiting: return HillColors(sky: [0x04060A, 0x0B0F17], dim: 0x2F5872, light: [0x7FD4FF, 0x7FD4FF], snow: white, big: 0xFFFFFF, name: 0xB9C3CF, ink: 0x1D2A38, small: 0x1D2A38)
        case .old: return HillColors(sky: [0x0B0C0F, 0x15161A], dim: 0x34363E, light: [0xA8ABB5, 0xA8ABB5], snow: [0xB4B7C0, 0xA6A9B2, 0x868993], big: 0xD5D8E0, name: 0xA8ABB5, ink: 0x1B1C21, small: 0x1B1C21)
        }
    }
}

// MARK: The shapes, at the size the phone gives

struct HillScene {
    /// Points of the phone to one of the plan, which is 164.33 high, and the plan's width.
    let u: CGFloat, w: CGFloat, wide: Bool
    /// Where the snowflake stands, how large it is (points to one of the icon's), and the top of the hill.
    let x: CGFloat, foot: CGFloat, k: CGFloat, crest: CGFloat
    let snow: Path, flake: Path
    /// The snowflake is lit from here down, in points of the phone.
    let level: CGFloat
    static let high: CGFloat = 164.33

    init(_ share: Double, _ size: CGSize) {
        let u = size.height / Self.high, w = size.width / u, wide = w > Self.high * 1.5
        let x = wide ? w - 84 : w / 2, foot: CGFloat = wide ? 109 : 79, k: CGFloat = wide ? 0.168 : 0.1265, crest: CGFloat = wide ? 115 : 84.5
        self.u = u; self.w = w; self.wide = wide; self.x = x; self.foot = foot; self.k = k; self.crest = crest
        // The hill: one bow to each side of the snowflake, both flat at its foot.
        let drop: CGFloat = wide ? 9.5 : 10, left: CGFloat = wide ? 250 : x, right: CGFloat = wide ? 84 : x
        func bow(up: CGFloat) -> Path {
            let a: CGFloat = -4, b = w + 4
            func y(_ v: CGFloat, _ half: CGFloat) -> CGFloat { crest - up + drop * pow((v - x) / half, 2) }
            var p = Path()
            p.move(to: CGPoint(x: a, y: y(a, left)))
            p.addQuadCurve(to: CGPoint(x: x, y: crest - up), control: CGPoint(x: (a + x) / 2, y: crest - up))
            p.addQuadCurve(to: CGPoint(x: b, y: y(b, right)), control: CGPoint(x: (b + x) / 2, y: crest - up))
            return p
        }
        func closed(_ line: Path, at y: CGFloat) -> Path {
            var p = line
            p.addLine(to: CGPoint(x: w + 4, y: y)); p.addLine(to: CGPoint(x: -4, y: y)); p.closeSubpath()
            return p
        }
        let zoom = CGAffineTransform(scaleX: u, y: u)
        snow = closed(bow(up: 0), at: Self.high + 4).applying(zoom)
        // The snowflake's foot is cut along the hill, with the icon's own gap.
        let whole = HillFlake.path(center: CGPoint(x: x, y: foot - 62 * k), k: k).intersection(closed(bow(up: crest - foot), at: -4))
        flake = whole.applying(zoom)
        level = share >= 1 ? -20 : (foot - 518 * k * CGFloat(share)) * u
    }
}

/// Everything below a level: what of the snowflake is lit. Cutting it as a view is exact; cutting its outline a second time is not.
struct Below: Shape {
    let y: CGFloat
    func path(in r: CGRect) -> Path { Path(CGRect(x: r.minX, y: y, width: r.width, height: max(0, r.maxY - y))) }
}

/// The icon's own crystal (web/scripts/logo/icon.svg): three long arms up, three short ones under them for its foot.
enum HillFlake {
    static func path(center: CGPoint, k: CGFloat) -> Path {
        let long: [(CGFloat, CGFloat)] = [(-40, 0), (-40, -262), (-134, -316.3), (-134, -396.3), (-40, -342), (-40, -432.9), (0, -456), (40, -432.9), (40, -342), (134, -396.3), (134, -316.3), (40, -262), (40, 0)]
        let short: [(CGFloat, CGFloat)] = [(-40, 0), (-40, -146.9), (0, -170), (40, -146.9), (40, 0)]
        var out = Path()
        for (points, turn) in [(long, 0.0), (long, 60), (long, -60), (short, 120), (short, -120), (short, 180)] {
            var a = Path(); a.addLines(points.map { CGPoint(x: $0.0, y: $0.1) }); a.closeSubpath()
            out.addPath(a, transform: CGAffineTransform(translationX: center.x, y: center.y).scaledBy(x: k, y: k).rotated(by: CGFloat(turn) * .pi / 180))
        }
        return out
    }
}

/// Letters as outlines, to cut them out of the snow where the system leaves only one color.
enum HillType {
    static func outline(_ s: String, size: CGFloat, weight: UIFont.Weight, kern: CGFloat, at: CGPoint) -> (CGPath, end: CGFloat) {
        let text = NSAttributedString(string: s, attributes: [.font: UIFont.systemFont(ofSize: size, weight: weight), .kern: kern])
        let line = CTLineCreateWithAttributedString(text), out = CGMutablePath()
        for run in CTLineGetGlyphRuns(line) as! [CTRun] {
            let n = CTRunGetGlyphCount(run), all = CFRange(location: 0, length: 0)
            let font = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName as String] as! CTFont
            var glyphs = [CGGlyph](repeating: 0, count: n), places = [CGPoint](repeating: .zero, count: n)
            CTRunGetGlyphs(run, all, &glyphs); CTRunGetPositions(run, all, &places)
            for i in 0..<n {
                var t = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: at.x + places[i].x, ty: at.y - places[i].y)
                if let g = CTFontCreatePathForGlyph(font, glyphs[i], &t) { out.addPath(g) }
            }
        }
        return (out, at.x + CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil)))
    }
    static func width(_ s: String, size: CGFloat, weight: UIFont.Weight) -> CGFloat {
        (s as NSString).size(withAttributes: [.font: UIFont.systemFont(ofSize: size, weight: weight)]).width
    }
    /// The size at which a line ends inside its room.
    static func fit(_ s: String, _ size: CGFloat, _ room: CGFloat) -> CGFloat {
        let need = width(s, size: size, weight: .semibold)
        return need > room ? size * room / need : size
    }
}

// MARK: The widget: it fills the whole square, so it needs the system's margins off

struct SnowHill: View {
    @Environment(\.widgetRenderingMode) private var mode
    let face: Face
    var body: some View {
        GeometryReader { g in
            let s = HillScene(face.share, g.size), one = mode != .fullColor
            ZStack(alignment: .topLeading) {
                Color.clear
                if one { HillOne(s: s, face: face) } else { HillFull(s: s, face: face) }
                HillLines(s: s, face: face, one: one)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: face.spoken))
    }
}

/// The sky by itself: the widget's ground.
struct HillSky: View {
    let kind: Face.Kind
    var body: some View {
        LinearGradient(colors: HillColors.of(kind).sky.map(hex), startPoint: .top, endPoint: UnitPoint(x: 0.5, y: 0.62))
    }
}

/// The full-color picture.
struct HillFull: View {
    let s: HillScene
    let face: Face
    var body: some View {
        let c = HillColors.of(face.kind), light = hex(c.light[0]), top = s.crest / HillScene.high
        ZStack(alignment: .topLeading) {
            HillSky(kind: face.kind)
            if face.kind == .delayed {
                s.flake.fill(light).shadow(color: light.opacity(0.5), radius: 11 * s.u).shadow(color: light.opacity(0.35), radius: 4 * s.u)
                s.flake.fill(hex(c.dim))
                s.flake.stroke(light, style: StrokeStyle(lineWidth: (s.wide ? 4.6 : 4) * s.u, lineJoin: .miter)).clipShape(s.flake)
            } else {
                if face.share > 0 {
                    s.flake.fill(light).clipShape(Below(y: s.level)).shadow(color: light.opacity(0.55), radius: 13 * s.u).shadow(color: light.opacity(0.35), radius: 4.5 * s.u)
                }
                s.flake.fill(hex(c.dim))
                if face.share > 0 {
                    let from = UnitPoint(x: 0.5, y: (s.foot - 518 * s.k) / HillScene.high), to = UnitPoint(x: 0.5, y: s.foot / HillScene.high)
                    s.flake.fill(LinearGradient(colors: c.light.map(hex), startPoint: from, endPoint: to)).clipShape(Below(y: s.level))
                }
            }
            ZStack {
                LinearGradient(stops: [.init(color: hex(c.snow[0]), location: 0), .init(color: hex(c.snow[1]), location: 0.3), .init(color: hex(c.snow[2]), location: 1)],
                               startPoint: UnitPoint(x: 0.5, y: top), endPoint: .bottom)
                // What is lit falls on the snow at its foot too.
                if face.percent != nil {
                    RadialGradient(gradient: glow(hex(0x36C9B3), 0.36 * min(1, 0.35 + face.share), 2), center: UnitPoint(x: s.x / s.w, y: (s.crest - 6) / HillScene.high), startRadius: 0, endRadius: (s.wide ? 62 : 46) * s.u)
                }
            }
            .clipShape(s.snow)
        }
    }
}

/// The tinted and the clear look: the system keeps only how see-through a thing is. A dark pane keeps the wallpaper quiet,
/// the snow is white, and what is written in the snow is cut out of it, so the dark pane shows through the letters.
struct HillOne: View {
    @Environment(\.displayScale) private var scale
    let s: HillScene
    let face: Face
    var body: some View {
        ZStack(alignment: .topLeading) {
            Image(uiImage: pane).resizable().widgetAccentedRenderingMode(.fullColor)
            s.flake.fill(.white.opacity(face.kind == .delayed ? 0.12 : 0.26))
            if face.kind == .delayed {
                s.flake.stroke(.white, style: StrokeStyle(lineWidth: (s.wide ? 4.6 : 4) * s.u, lineJoin: .miter)).clipShape(s.flake).widgetAccentable()
            } else if face.share > 0 {
                s.flake.fill(.white).clipShape(Below(y: s.level)).widgetAccentable()
            }
            Image(uiImage: snow).resizable()
        }
    }
    private var pane: UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1; format.opaque = false
        return UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8), format: format).image { context in
            UIColor(white: 0, alpha: 0.5).setFill(); context.fill(CGRect(x: 0, y: 0, width: 8, height: 8))
        }
    }
    /// The hill with its words cut out, as a small picture made on the spot, so that every letter keeps its smooth edge.
    private var snow: UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = max(2, scale); format.opaque = false
        return UIGraphicsImageRenderer(size: CGSize(width: s.w * s.u, height: HillScene.high * s.u), format: format).image { context in
            let c = context.cgContext
            c.setFillColor(UIColor.white.withAlphaComponent(face.kind == .old ? 0.7 : 0.94).cgColor)
            c.addPath(s.snow.cgPath); c.fillPath()
            c.setBlendMode(.clear)
            c.scaleBy(x: s.u, y: s.u)
            let p = HillPlan(s.wide)
            func cut(_ t: String, _ size: CGFloat, _ weight: UIFont.Weight, _ kern: CGFloat, x: CGFloat, y: CGFloat) -> CGFloat {
                let (letters, end) = HillType.outline(t, size: size, weight: weight, kern: kern, at: CGPoint(x: x, y: y))
                c.addPath(letters); c.fillPath()
                return end
            }
            let foot = s.wide ? face.hill.wideFoot : face.hill.foot
            _ = cut(foot, HillType.fit(foot, p.line, s.w - 32), .semibold, 0, x: 16, y: p.lineAt)
            guard !s.wide else { return }
            if let n = face.percent {
                let sign = p.number * 0.46, end = cut("\(n)", p.number, .bold, -p.number * 0.045, x: 16 - p.number * 0.03, y: p.numberAt)
                _ = cut("%", sign, .bold, 0, x: end + p.number * 0.02, y: p.numberAt - 0.705 * (p.number - sign))
                let day = face.hill.day
                _ = cut(day, p.day, .semibold, 0, x: s.w - 16 - HillType.width(day, size: p.day, weight: .semibold), y: p.numberAt)
            } else if let big = face.hill.big {
                let size = p.word * p.share(face.kind)
                _ = cut(big, size, .bold, -size * 0.034, x: 16 - size * 0.03, y: p.wordAt)
            }
        }
    }
}

/// Sizes and baselines, in points of the plan.
struct HillPlan {
    let number: CGFloat, numberAt: CGFloat, word: CGFloat, wordAt: CGFloat, line: CGFloat, lineAt: CGFloat, day: CGFloat = 12.5
    init(_ wide: Bool) {
        if wide { number = 88; numberAt = 101; word = 56; wordAt = 87; line = 14; lineAt = 147.3 } else { number = 50; numberAt = 131.5; word = 41; wordAt = 131.5; line = 12; lineAt = 149 }
    }
    func share(_ kind: Face.Kind) -> CGFloat { kind == .closed ? 1 : kind == .delayed ? 0.86 : 0.65 }
}

/// The words, each on its own baseline.
struct HillLines: View {
    let s: HillScene
    let face: Face
    let one: Bool
    var body: some View {
        let c = HillColors.of(face.kind), p = HillPlan(s.wide), u = s.u, big = one ? Color.white : hex(s.wide ? c.big : c.ink), words = face.hill
        ZStack {
            // In one color what stands in the snow is cut out of it instead (HillOne).
            if s.wide || !one {
                if let n = face.percent {
                    BigNumber(n: n, size: p.number * u, color: big).padding(.leading, 16 * u).standing(at: p.numberAt * u)
                } else if let word = words.big {
                    BigWord(word: word, size: p.word * p.share(face.kind) * u, color: big).padding(.leading, 16 * u).standing(at: p.wordAt * u)
                }
            }
            if !one {
                let foot = s.wide ? words.wideFoot : words.foot
                T(foot, HillType.fit(foot, p.line, s.w - 32) * u, .semibold, hex(c.small)).padding(.leading, 16 * u).standing(at: p.lineAt * u)
                if !s.wide, !words.day.isEmpty {
                    T(words.day, p.day * u, .semibold, hex(c.small)).padding(.trailing, 16 * u).standing(at: p.numberAt * u, .trailing)
                }
            }
            if s.wide {
                // A long name is set smaller, so that it ends before the snowflake's top.
                T(face.school, HillType.fit(face.school, 13, 212) * u, .semibold, one ? .white : hex(c.name)).padding(.leading, 16 * u).standing(at: 27 * u)
            }
        }
    }
}
