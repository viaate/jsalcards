// The Home Screen widget "the school in the snow": the card's deep green night and huge number, the icon's white hill
// and snowflake. The snow is the gauge: the higher the chance, the higher it stands round the school and up the
// number. At Closed the school is under, the snowflake alone stands on the hill as in the icon, and the sky is the
// closed blue. Everything is drawn here from the numbers in HillGeometry.swift; there is no picture file.
import CoreText
import SwiftUI
import WidgetKit

// MARK: What it says

struct HillWords {
    var mood: Hill.Mood
    /// The one big word; nil for a chance, whose number is the big thing.
    var big: String?
    /// The small line at the top: the day in the small one, the school in the wide one.
    var top: String
    /// The line or two in the snow, and in the wide one a second thing at the right.
    var foot: [String]
    var side: String?
    var snowing = false
    var spoken: String
}

extension Face {
    /// The two chances this widget is shown with besides 41%: a plain day, and a night of heavy snow.
    static let quietDay = chance(8, "s8"), heavySnow = chance(82, "s82")

    func hill(wide: Bool) -> HillWords {
        let dayInside = when == "Tomorrow" || when == "Today" ? when.lowercased() : when
        let top = wide ? school : when
        func foot(_ s: String) -> [String] { [wide ? "\(when) · \(s)" : s] }
        switch kind {
        case .chance(let n):
            let snow = id == "s82"
            return HillWords(mood: .chance(n), big: nil, top: top, foot: [wide ? "Chance of no school \(dayInside)" : "Chance of no school"],
                             side: wide && snow ? "5–8 in of snow" : nil, snowing: snow, spoken: "\(n)% chance of no school \(dayInside), \(school)")
        case .closed:
            return HillWords(mood: .closed, big: "Closed", top: top, foot: foot(second), spoken: "Closed \(dayInside), \(second), \(school)")
        case .delayed:
            return HillWords(mood: .delayed, big: "Delayed", top: top, foot: wide ? foot("Starts at 10:00 AM") : ["2-hour delay", "Starts at 10:00 AM"],
                             side: wide ? "2-hour delay" : nil, spoken: "2-hour delay \(dayInside), starts at 10:00 AM, \(school)")
        case .off:
            return HillWords(mood: .off, big: "No school", top: top, foot: foot(second), spoken: "No school \(dayInside), \(second), \(school)")
        case .old:
            return HillWords(mood: .old, big: "No update", top: top, foot: ["Since 6:12 PM"], spoken: "No update \(second), \(school)")
        case .waiting:
            return HillWords(mood: .waiting, big: "Not posted", top: top, foot: foot(second), spoken: "Not posted yet \(dayInside), \(second), \(school)")
        }
    }
}

// MARK: Its colors: the site's own share cards and tokens, the same by day and by night, as the cards are

struct HillColors {
    var sky: [UInt32], wall: UInt32, gable: UInt32, trim: UInt32, lit: UInt32, glow: UInt32, flake: UInt32
    var big: UInt32, under: UInt32, quiet: UInt32, ink: UInt32, back: [UInt32], snow: [UInt32]
    /// Nobody is there: no light falls out of the windows.
    var dark = false

    static let white: [UInt32] = [0xFFFFFF, 0xF3F9FD, 0xBDD9EE] // the icon's own snow
    static let chance = HillColors(sky: [0x0F3230, 0x143F3C], wall: 0x1D5752, gable: 0x28716A, trim: 0x358A81, lit: 0xF1FFFB, glow: 0x5FE3CC, flake: 0x7FD4FF,
                                   big: 0x5FE3CC, under: 0x0A7C6F, quiet: 0xB4D6D1, ink: 0x143F3C, back: [0xCFE6E6, 0xA9CFD0, 0x8FBCC0], snow: white)
    static let closed = HillColors(sky: [0x1187D2, 0x1791DC], wall: 0x0D80CA, gable: 0x0D80CA, trim: 0x0D80CA, lit: 0x0D80CA, glow: 0xBFE9FF, flake: 0xFFFFFF,
                                   big: 0xFFFFFF, under: 0x0B84CC, quiet: 0xFFFFFF, ink: 0x0A5F99, back: [0xD7EDFB, 0xB4DCF5, 0x8EC9EE], snow: white)
    static let delayed = HillColors(sky: [0xE6930D, 0xF0A020], wall: 0xB87206, gable: 0xCC820A, trim: 0xA56503, lit: 0xFFF8E6, glow: 0xFFF0C4, flake: 0xFFFFFF,
                                    big: 0x241500, under: 0x241500, quiet: 0x3D2A04, ink: 0x3D2A04, back: [0xFDEBC8, 0xF8D79A, 0xF0C36E], snow: [0xFFFFFF, 0xFDFAF4, 0xF0DCB8])
    static let off = HillColors(sky: [0x414A57, 0x4B5563], wall: 0x39414D, gable: 0x434C59, trim: 0x566070, lit: 0x2D343E, glow: 0xFFFFFF, flake: 0xA9B2BF,
                                big: 0xFFFFFF, under: 0xFFFFFF, quiet: 0xD5D9E0, ink: 0x333B47, back: [0xC5CBD4, 0xA7AFBB, 0x8D96A4], snow: [0xFFFFFF, 0xF4F5F7, 0xCFD5DE], dark: true)
    static let old = HillColors(sky: [0x141519, 0x1B1C21], wall: 0x24252B, gable: 0x2A2B31, trim: 0x3A3B43, lit: 0x17181C, glow: 0xFFFFFF, flake: 0x5A5C66,
                                big: 0xF4F5F7, under: 0xF4F5F7, quiet: 0xA8ABB5, ink: 0x1B1C21, back: [0x6B6E78, 0x5A5C66, 0x4B4D56], snow: [0xB4B7C0, 0xA0A3AD, 0x80838E], dark: true)

    static func of(_ mood: Hill.Mood) -> HillColors {
        switch mood {
        case .chance: return chance
        case .closed: return closed
        case .delayed: return delayed
        case .off: return off
        case .old: return old
        case .waiting: var c = chance; c.big = 0xF4F5F7; return c // teal is kept for a number
        }
    }
}

// MARK: The shapes, at the size the phone gives

struct HillScene {
    let words: HillWords, plan: Hill.Plan, colors: HillColors
    /// Points of the phone to one point of the plan, and the plan's width.
    let u: CGFloat, w: CGFloat
    let front: Path, back: Path, crest: Path, above: Path
    let word: Path, wordSnow: Path, roofSnow: Path

    init(words: HillWords, size: CGSize, flat: Bool) {
        let u = size.height / Hill.height, w = size.width / u, wide = w > Hill.height * 1.5
        var p = Hill.plan(words.mood, wide: wide)
        if wide { p.schoolX = w - 97.67 }
        self.words = words; self.u = u; self.w = w; self.plan = p; self.colors = .of(words.mood)

        var line = Path()
        line.move(to: CGPoint(x: 0, y: p.left + 5))
        line.addCurve(to: CGPoint(x: p.schoolX - w * 0.22, y: (p.left + p.right) / 2 - 1), control1: CGPoint(x: w * 0.16, y: p.left - 5), control2: CGPoint(x: w * 0.34, y: p.left - 3))
        // The curve goes on without a kink: its first handle mirrors the last one.
        let bend = CGPoint(x: 2 * p.schoolX - w * 0.78, y: p.right + 1)
        line.addCurve(to: CGPoint(x: p.schoolX, y: p.right), control1: bend, control2: CGPoint(x: p.schoolX - w * 0.06, y: p.right - 1))
        line.addCurve(to: CGPoint(x: w, y: p.right + 8), control1: CGPoint(x: p.schoolX + w * 0.06, y: p.right + 1), control2: CGPoint(x: w * 0.95, y: p.right + 1))
        func closed(_ a: Path, at y: CGFloat) -> Path {
            var b = a; b.addLine(to: CGPoint(x: w, y: y)); b.addLine(to: CGPoint(x: 0, y: y)); b.closeSubpath(); return b
        }
        var far = Path()
        far.move(to: CGPoint(x: 0, y: p.left - 1))
        far.addCurve(to: CGPoint(x: w * 0.62, y: (p.left + p.right) / 2 - 4), control1: CGPoint(x: w * 0.2, y: p.left - 14), control2: CGPoint(x: w * 0.4, y: p.left - 9))
        far.addCurve(to: CGPoint(x: w, y: p.right - 10), control1: CGPoint(x: w * 0.84, y: p.right + 1), control2: CGPoint(x: w * 0.9, y: p.right - 9))
        let up = CGAffineTransform(scaleX: u, y: u)
        crest = line.applying(up); front = closed(line, at: Hill.height + 2).applying(up); above = closed(line, at: -2).applying(up)
        back = closed(far, at: Hill.height + 2).applying(up)

        let (whole, main) = Self.lettering(words, p)
        word = Path(whole).applying(up)
        // In one color the snow lies on the digits' heads only: more would break them up.
        let thick: CGFloat = flat && words.big != nil ? 0 : p.wordSnow
        let field = CGSize(width: w, height: Hill.height), box = main.boundingBoxOfPath
        let limit: CGFloat? = flat ? box.minY + box.height * 0.3 : nil
        wordSnow = Self.snow(on: flat ? main : whole, thick: thick, seed: 1.3, size: field, above: limit).applying(up)
        let roofs = HillSchool.roofs.applying(HillSchool.place(p)).cgPath
        roofSnow = Self.snow(on: roofs, thick: p.roofSnow, seed: 2.1, size: field, above: nil).applying(up)
    }

    /// The number with its small raised sign, or the word, as outlines of the phone's own font. The second is without the sign.
    static func lettering(_ words: HillWords, _ p: Hill.Plan) -> (CGPath, CGPath) {
        func made(_ size: CGFloat) -> (CGPath, CGPath) {
            let start = CGPoint(x: p.x, y: p.base)
            guard case .chance(let n) = words.mood else {
                let a = HillType.outline(words.big ?? "", size: size, weight: .bold, kern: -size * 0.03, at: start).0
                return (a, a)
            }
            let (digits, end) = HillType.outline("\(n)", size: size, weight: .bold, kern: -size * 0.03, at: start)
            let small = size * 0.46, lift = (size - small) * HillType.capShare
            let sign = HillType.outline("%", size: small, weight: .bold, kern: 0, at: CGPoint(x: end + size * 0.045, y: p.base - lift)).0
            let both = CGMutablePath(); both.addPath(digits); both.addPath(sign)
            return (both, digits)
        }
        let first = made(p.size), wide = first.0.boundingBoxOfPath.maxX - p.x
        return wide > p.room ? made(p.size * p.room / wide) : first
    }

    /// Fills the shape into a small mask, finds every edge that faces up, and lays a pillow of snow on each.
    static func snow(on shape: CGPath, thick: CGFloat, seed: CGFloat, size: CGSize, above limit: CGFloat?) -> Path {
        guard thick > 0 else { return Path() }
        let px: CGFloat = 4, w = Int((size.width * px).rounded()), h = Int((size.height * px).rounded())
        guard let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return Path() }
        c.translateBy(x: 0, y: CGFloat(h)); c.scaleBy(x: px, y: -px) // the first row in memory is the top one
        c.setFillColor(gray: 1, alpha: 1); c.addPath(shape); c.fillPath()
        guard let data = c.data else { return Path() }
        let raw = data.bindMemory(to: UInt8.self, capacity: w * h), ink = (0..<(w * h)).map { raw[$0] > 127 ? UInt8(1) : 0 }
        var out = Path()
        for (i, ledge) in Hill.ledges(ink, width: w, height: h, px: px).enumerated() {
            if let limit, (ledge.points.map(\.y).min() ?? 0) > limit { continue }
            out.addPath(round(Hill.pillow(ledge, thick: thick, px: px, seed: seed + CGFloat(i) * 1.7)))
        }
        return out
    }

    /// A closed line through the middles between the corners, bent at each corner.
    static func round(_ p: [CGPoint]) -> Path {
        guard p.count > 2 else { return Path() }
        func middle(_ i: Int) -> CGPoint { let a = p[i % p.count], b = p[(i + 1) % p.count]; return CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2) }
        var out = Path(); out.move(to: middle(0))
        for i in 1...p.count { out.addQuadCurve(to: middle(i), control: p[i % p.count]) }
        out.closeSubpath()
        return out
    }
}

/// Letters as outlines, because snow has to know where their edges are.
enum HillType {
    static let capShare: CGFloat = { let f = UIFont.systemFont(ofSize: 80, weight: .bold); return f.capHeight / f.pointSize }()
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
}

// MARK: The icon's snowflake, and the school

/// The icon's own crystal (web/scripts/logo/icon.svg): three long arms up, three short ones under them for its foot.
enum HillFlake {
    static func path(center: CGPoint, arm: CGFloat) -> Path {
        let long: [(CGFloat, CGFloat)] = [(-40, 0), (-40, -262), (-134, -316.3), (-134, -396.3), (-40, -342), (-40, -432.9), (0, -456), (40, -432.9), (40, -342), (134, -396.3), (134, -316.3), (40, -262), (40, 0)]
        let short: [(CGFloat, CGFloat)] = [(-40, 0), (-40, -146.9), (0, -170), (40, -146.9), (40, 0)]
        var out = Path()
        for (points, turn) in [(long, 0.0), (long, 60), (long, -60), (short, 120), (short, -120), (short, 180)] {
            var a = Path(); a.addLines(points.map { CGPoint(x: $0.0, y: $0.1) }); a.closeSubpath()
            out.addPath(a, transform: CGAffineTransform(translationX: center.x, y: center.y).scaledBy(x: arm / 456, y: arm / 456).rotated(by: CGFloat(turn) * .pi / 180))
        }
        return out
    }
}

/// The school about the middle of its door sill, in its own measure; `place` puts it into the plan.
enum HillSchool {
    static func place(_ p: Hill.Plan) -> CGAffineTransform { CGAffineTransform(translationX: p.schoolX, y: p.schoolY).scaledBy(x: p.schoolScale, y: p.schoolScale) }
    static let panes: [CGRect] = {
        var out: [CGRect] = []
        for side in [-1.0, 1.0] { for i in 0..<3 { for j in 0..<2 { out.append(CGRect(x: side * (38 + Double(i) * 14.5) - 4.6, y: -32.5 + Double(j) * 18, width: 9.2, height: 11.5)) } } }
        for i in 0..<3 { out.append(CGRect(x: -17.6 + Double(i) * 13, y: -37, width: 9.2, height: 11.5)) }
        return out
    }()
    static let wall = Path(CGRect(x: -78, y: -39, width: 156, height: 70))
    static let eaves = Path(CGRect(x: -80, y: -41.5, width: 160, height: 4))
    static let gable = Path { p in p.addLines([CGPoint(x: -24, y: 31), CGPoint(x: -24, y: -55), CGPoint(x: 0, y: -55 - 24 * Hill.slope), CGPoint(x: 24, y: -55), CGPoint(x: 24, y: 31)]); p.closeSubpath() }
    static let roof = Path { p in p.addLines([CGPoint(x: -29, y: -53.8), CGPoint(x: 0, y: -53.8 - 29 * Hill.slope), CGPoint(x: 29, y: -53.8)]) }.strokedPath(StrokeStyle(lineWidth: 3.4, lineCap: .butt, lineJoin: .miter))
    static let windows = Path { p in for r in panes { p.addRect(r) } }
    static let bars = Path { p in
        for r in panes {
            p.move(to: CGPoint(x: r.midX, y: r.minY)); p.addLine(to: CGPoint(x: r.midX, y: r.maxY))
            p.move(to: CGPoint(x: r.minX, y: r.minY + r.height * 0.42)); p.addLine(to: CGPoint(x: r.maxX, y: r.minY + r.height * 0.42))
        }
    }.strokedPath(StrokeStyle(lineWidth: 0.9))
    static let clock = Path(ellipseIn: CGRect(x: -6.2, y: -57.2, width: 12.4, height: 12.4))
    static let hands = Path { p in p.addLines([CGPoint(x: 0, y: -55), CGPoint(x: 0, y: -51), CGPoint(x: 3, y: -51)]) }.strokedPath(StrokeStyle(lineWidth: 1.1, lineCap: .round, lineJoin: .round))
    static let door = Path { p in
        p.move(to: CGPoint(x: -7.5, y: 31)); p.addLine(to: CGPoint(x: -7.5, y: -14.5))
        p.addArc(center: CGPoint(x: 0, y: -14.5), radius: 7.5, startAngle: .degrees(180), endAngle: .degrees(0), clockwise: false)
        p.addLine(to: CGPoint(x: 7.5, y: 31)); p.closeSubpath()
    }
    static let doorLine = Path(CGRect(x: -0.5, y: -22, width: 1, height: 53))
    /// What the snow on the roofs lies on.
    static let roofs = Path { p in p.addPath(eaves); p.addPath(gable); p.addPath(roof) }
}

// MARK: The ground: sky, light and falling snow. The system takes it away in the tinted and the clear look

struct SnowHillSky: View {
    let face: Face
    var body: some View {
        if Look.measuring { Color.black } else {
            GeometryReader { g in
                let u = g.size.height / Hill.height, w = g.size.width / u, wide = w > Hill.height * 1.5
                let words = face.hill(wide: wide), p = Hill.plan(words.mood, wide: wide), c = HillColors.of(words.mood), x = wide ? w - 97.67 : p.schoolX
                ZStack {
                    LinearGradient(colors: c.sky.map(hex), startPoint: .top, endPoint: UnitPoint(x: 0.5, y: 0.7))
                    if !c.dark {
                        if p.schoolShows { HillGlow(color: c.glow, light: 0.5, x: x / w, y: (p.schoolY - 34 * p.schoolScale) / Hill.height, radius: (wide ? 128 : 74) * u) }
                        HillGlow(color: words.mood == .delayed ? c.glow : c.flake, light: 0.42, x: x / w, y: p.flakeY / Hill.height, radius: p.arm * 2.3 * u)
                    }
                    let dots = words.snowing ? Hill.falling(width: w, count: wide ? 120 : 60, seed: 11) : words.mood == .closed ? Hill.falling(width: w, count: wide ? 26 : 12, seed: 5) : []
                    // Four paths and not a hundred views, each path one strength of white.
                    ForEach(0..<4, id: \.self) { k in
                        Path { path in
                            for d in dots where min(3, Int((d.light - 0.3) / 0.15)) == k { path.addEllipse(in: CGRect(x: (d.x - d.r) * u, y: (d.y - d.r) * u, width: 2 * d.r * u, height: 2 * d.r * u)) }
                        }.fill(.white.opacity(0.37 + Double(k) * 0.15))
                    }
                }
            }
        }
    }
}

struct HillGlow: View {
    let color: UInt32, light: Double
    let x: CGFloat, y: CGFloat, radius: CGFloat
    var body: some View {
        RadialGradient(stops: [.init(color: hex(color).opacity(light), location: 0), .init(color: hex(color).opacity(light * 0.4), location: 0.45), .init(color: hex(color).opacity(0), location: 1)],
                       center: UnitPoint(x: x, y: y), startRadius: 0, endRadius: radius)
    }
}

// MARK: The widget: it fills the whole square, so it needs the system's margins off

struct SnowHillHome: View {
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var grounded
    let face: Face
    /// For the table: show the tinted and clear look without the system.
    var flat: Bool?
    var body: some View {
        GeometryReader { g in
            let one = flat ?? (mode != .fullColor), wide = g.size.width > g.size.height * 1.5
            let s = HillScene(words: face.hill(wide: wide), size: g.size, flat: one)
            ZStack(alignment: .topLeading) {
                Color.clear
                // The sky is the ground too, but the system lays a pale veil over a ground: here it keeps its color.
                if !one, grounded, !Look.measuring { SnowHillSky(face: face) }
                if Look.measuring { s.word.fill(Look.ink(.white)) } else if one { HillFlat(s: s) } else { HillFull(s: s) }
                HillLines(s: s, flat: one)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: face.hill(wide: true).spoken))
    }
}

/// The full-color picture.
struct HillFull: View {
    let s: HillScene
    var body: some View {
        let c = s.colors, p = s.plan, top = min(p.left, p.right) / Hill.height
        ZStack(alignment: .topLeading) {
            LinearGradient(stops: Self.stops(c.back, 0.3), startPoint: UnitPoint(x: 0.5, y: top - 12 / Hill.height), endPoint: .bottom).clipShape(s.back)
            if p.schoolShows {
                HillHouse(s: s, wall: hex(c.wall), gable: hex(c.gable), trim: hex(c.trim), lit: hex(c.lit), bars: true)
                HillSnow(path: s.roofSnow, color: hex(c.snow[0]))
                HillPole(s: s).fill(hex(c.flake))
            }
            HillFlake.path(center: CGPoint(x: p.schoolX * s.u, y: p.flakeY * s.u), arm: p.arm * s.u).fill(hex(c.flake))
            s.word.fill(hex(c.big))
            ZStack {
                LinearGradient(stops: Self.stops(c.snow, 0.35), startPoint: UnitPoint(x: 0.5, y: top), endPoint: .bottom)
                // The light of the windows on the snow; the higher the snow, the less of it comes out.
                if p.schoolShows, !c.dark {
                    HillGlow(color: c.glow, light: 0.30 * (1 - 0.6 * p.share), x: p.schoolX / s.w, y: (p.right + 4) / Hill.height, radius: (s.w > 200 ? 105 : 56) * s.u)
                }
            }
            .clipShape(s.front)
            // Under the snow the number goes on in the color the app has for it on white.
            s.word.fill(hex(c.under)).clipShape(s.front)
            HillSnow(path: s.wordSnow, color: .white, within: s.above)
        }
    }
    static func stops(_ c: [UInt32], _ middle: CGFloat) -> [Gradient.Stop] {
        [.init(color: hex(c[0]), location: 0), .init(color: hex(c[1]), location: middle), .init(color: hex(c[2]), location: 1)]
    }
}

/// The snow as a small picture made on the spot: these outlines have hundreds of short bends, and the Home Screen, which
/// draws a widget from its own record of the shapes, frays them. A picture stays as it is.
struct HillSnow: View {
    @Environment(\.displayScale) private var scale
    let path: Path, color: Color
    var within: Path?
    var body: some View {
        let box = path.boundingRect.insetBy(dx: -1, dy: -1).integral
        if !path.isEmpty, box.width < 1000, box.height < 1000 {
            Image(uiImage: picture(box)).resizable().frame(width: box.width, height: box.height).offset(x: box.minX, y: box.minY)
        }
    }
    private func picture(_ box: CGRect) -> UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = scale; format.opaque = false
        return UIGraphicsImageRenderer(size: box.size, format: format).image { context in
            let c = context.cgContext
            c.translateBy(x: -box.minX, y: -box.minY)
            if let within { c.addPath(within.cgPath); c.clip() }
            c.setFillColor(UIColor(color).cgColor); c.addPath(path.cgPath); c.fillPath()
        }
    }
}

/// The tinted and the clear look: the system keeps only how see-through a thing is. The snow is a veil with a bright
/// edge, so that white words can stand on it, and a thin gap parts the snow from the digits it lies on.
struct HillFlat: View {
    let s: HillScene
    var body: some View {
        let p = s.plan
        ZStack(alignment: .topLeading) {
            ZStack(alignment: .topLeading) {
                s.back.fill(.white.opacity(0.09))
                if p.schoolShows {
                    HillHouse(s: s, wall: .white.opacity(0.2), gable: .white.opacity(0.24), trim: .white.opacity(0.5), lit: .white, bars: false)
                    s.roofSnow.fill(.white)
                    HillPole(s: s).fill(.white)
                }
            }
            .clipShape(s.above)
            HillFlake.path(center: CGPoint(x: p.schoolX * s.u, y: p.flakeY * s.u), arm: p.arm * s.u).fill(.white).clipShape(s.above).widgetAccentable()
            s.front.fill(.white.opacity(0.15))
            s.crest.stroke(.white, lineWidth: 1.6 * s.u)
            (s.wordSnow.isEmpty ? s.word : s.word.subtracting(s.wordSnow.union(s.wordSnow.strokedPath(StrokeStyle(lineWidth: 1.8 * s.u, lineJoin: .round)))))
                .fill(.white).widgetAccentable()
            s.wordSnow.fill(.white)
        }
    }
}

struct HillHouse: View {
    let s: HillScene
    let wall: Color, gable: Color, trim: Color, lit: Color
    let bars: Bool
    var body: some View {
        let t = HillSchool.place(s.plan).concatenating(CGAffineTransform(scaleX: s.u, y: s.u))
        ZStack(alignment: .topLeading) {
            HillSchool.wall.applying(t).fill(wall)
            HillSchool.eaves.applying(t).fill(trim)
            HillSchool.gable.applying(t).fill(gable)
            HillSchool.roof.applying(t).fill(trim)
            HillSchool.windows.applying(t).fill(lit)
            HillSchool.clock.applying(t).fill(lit)
            HillSchool.door.applying(t).fill(lit)
            if bars {
                HillSchool.bars.applying(t).fill(wall)
                HillSchool.hands.applying(t).fill(wall)
                HillSchool.doorLine.applying(t).fill(gable)
            }
        }
    }
}

/// The thin pole the snowflake stands on.
struct HillPole: Shape {
    let s: HillScene
    func path(in _: CGRect) -> Path {
        let p = s.plan, wide = 1.8 * p.schoolScale + 0.6
        return Path(CGRect(x: (p.schoolX - wide / 2) * s.u, y: p.flakeY * s.u, width: wide * s.u, height: (p.roofPeak - p.flakeY + 1) * s.u))
    }
}

/// The small lines, real text, each put by its base line.
struct HillLines: View {
    let s: HillScene
    let flat: Bool
    var body: some View {
        let c = s.colors, w = s.words, ink = flat ? Color.white : hex(c.ink)
        // The school's name must end before the snowflake: a long one gets smaller, never cut.
        let room = (s.w > 200 ? 204 : 132) * s.u, size = 13.5 * s.u, need = HillType.width(w.top, size: size, weight: .semibold)
        ZStack(alignment: .topLeading) {
            Color.clear
            line(w.top, need > room ? size * room / need : size, flat ? .white : hex(c.quiet), y: 27)
            ForEach(w.foot.indices, id: \.self) { i in line(w.foot[i], 13 * s.u, ink, y: 149 - CGFloat(w.foot.count - 1 - i) * 17) }
            if let side = w.side, HillType.width(w.foot[0] + side, size: 13 * s.u, weight: .semibold) < (s.w - 44) * s.u {
                T(side, 13 * s.u, .semibold, ink)
                    .alignmentGuide(.leading) { $0[.trailing] - (s.w - 16) * s.u }
                    .alignmentGuide(.top) { $0[.firstTextBaseline] - 149 * s.u }
            }
        }
    }
    func line(_ text: String, _ size: CGFloat, _ color: Color, y: CGFloat) -> some View {
        T(text, size, .semibold, color)
            .alignmentGuide(.leading) { $0[.leading] - 16 * s.u }
            .alignmentGuide(.top) { $0[.firstTextBaseline] - y * s.u }
    }
}
