// TONIGHT: the Home Screen widget as a picture of the night, small and wide.
//
// Behind a ridge the hours to the morning stand as pillars of snow light, one an hour, as tall as the snow in it. The
// light over them is Snowlight's own and stands over the hour it is now. At the end of the night a small yellow light:
// the bus, at 7 AM. In front of the ridge lies the app's night map of the town, seen low, with the school's own marker
// on it. When a closing is posted the light comes up over the ridge, the sky turns ice blue, and the closed schools
// light up on the map. A delay is the same morning in amber.
//
// The valley with its ridge is one picture (tonight-ground, clear above the ridge). In the app the map part of it is
// drawn once for the home school by MapLibre's snapshotter; here it is a real town's roads with no names. All else is
// drawn here. Every number, hour and school is made up.
//
// It draws to the widget's edges: the configuration needs .contentMarginsDisabled(), and no padding of its own.
import SwiftUI
import WidgetKit

/// Where everything stands on the two pictures, in points of the phone they were drawn for (TonightShapes.swift).
struct TonightPlace {
    let name: String
    let size: CGSize
    /// The ridge's middle height, the first hour's left edge, an hour's width, a pillar's width and the tallest one.
    let ridge: CGFloat, start: CGFloat, step: CGFloat, bar: CGFloat, tall: CGFloat
    /// Where the morning's light comes up.
    let light: CGFloat
    let home: CGPoint, bus: CGPoint
    let windows: [CGPoint], schools: [CGPoint]
    var wide: Bool { name == "wide" }
}

/// The night hour by hour, 8 PM to 7 AM: each hour's snow from 0 to 1, as in the app's own chart, and how much of the night is over.
struct TonightHours {
    let snow: [Double]
    let gone: Double
}

/// What the widget says and how the sky looks, made from the mock-up's Face.
struct TonightSays {
    enum Sky { case night, closed, delayed, plain, old }
    let sky: Sky
    var percent: Int? = nil
    var hours: TonightHours? = nil
    /// The small one's word and the two lines under it; the wide one's word and its line, first with the school's name.
    var word = "", under = ("", "")
    var wideWord = "", wideUnder = ""

    init(_ face: Face) {
        let name = " · " + face.school
        switch face.kind {
        case .chance(let n):
            sky = .night
            percent = n
            hours = TonightFaces.hours[face.id] ?? TonightFaces.hours["s41"]
            under = ("Chance of no school", face.when)
            wideWord = "Chance of no school"
            wideUnder = face.when + name
        case .closed:
            sky = .closed
            word = "Closed"
            under = (face.when, face.second)
            wideWord = face.lines[0]
            wideUnder = face.second + name
        case .delayed:
            sky = .delayed
            word = "Delayed"
            under = (face.lines[0], face.second)
            wideWord = face.lines[0]
            wideUnder = face.when + " · " + face.second
        case .off:
            sky = .plain
            word = "No school"
            under = (face.when, face.second)
            wideWord = face.lines[0]
            wideUnder = face.second + name
        case .waiting:
            sky = .plain
            word = "Not posted"
            under = (face.when, face.second)
            wideWord = "Not posted yet"
            wideUnder = face.second + name
        case .old:
            sky = .old
            word = "No update"
            under = ("Since 6:12 PM", "")
            wideWord = "No update"
            wideUnder = "Since 6:12 PM" + name
        }
    }
}

/// Every state the pictures show, with made-up numbers.
enum TonightFaces {
    static let hours: [String: TonightHours] = [
        "s41": TonightHours(snow: [0, 0, 0, 0, 0, 0, 0.26, 0.5, 0.66, 0.46, 0.22], gone: 0.06),
        "s82": TonightHours(snow: [0, 0.18, 0.4, 0.62, 0.84, 1, 0.97, 0.84, 0.66, 0.46, 0.26], gone: 0.06),
        "s41-late": TonightHours(snow: [0, 0, 0, 0, 0, 0, 0.26, 0.5, 0.66, 0.46, 0.22], gone: 0.8),
    ]
    static let late = Face(id: "s41-late", kind: .chance(41), tag: "TUE", when: "Today", day: "Tuesday", shortDay: "Tue", longDate: Face.tuesday,
                           shortDate: "Tue, Jan 12", lines: ["41% today", "Chance of no school"], second: "", clock: "4:48", lockDate: Face.tuesday)
    static let delay = Face.tue("delay-2", .delayed, "Today", ["2-hour delay", "Starts at 10:00 AM"], "Starts at 10:00 AM", "6:12", Face.tuesday)
}

/// The widget, small or wide, edge to edge. Give it the widget's whole size.
struct TonightHome: View {
    @Environment(\.widgetRenderingMode) private var mode
    let wide: Bool
    let face: Face
    var body: some View {
        let place = wide ? TonightPlace.wide : TonightPlace.small
        let says = TonightSays(face)
        GeometryReader { room in
            // Another phone's widget is a few points bigger or smaller: all of it grows or shrinks together.
            let scale = max(room.size.width / place.size.width, room.size.height / place.size.height)
            ZStack {
                if !Look.measuring { TonightPicture(place: place, says: says, one: mode != .fullColor) }
                TonightWords(place: place, says: says)
            }
            .frame(width: place.size.width, height: place.size.height)
            .scaleEffect(scale)
            .frame(width: room.size.width, height: room.size.height)
        }
        .clipped()
    }
}

/// The widget's own ground, for containerBackground: the sky alone. The system takes it away on tinted and clear Home
/// Screens and lays its glass there, and the ridge, the pillars and the light then stand on the glass.
struct TonightGround: View {
    let wide: Bool
    let face: Face
    var body: some View {
        if Look.measuring { Color.black } else { TonightSky(sky: TonightSays(face).sky, ridge: (wide ? TonightPlace.wide : TonightPlace.small).ridge) }
    }
}

// MARK: The picture

struct TonightSky: View {
    let sky: TonightSays.Sky
    let ridge: CGFloat
    /// Colors from the top of the widget (0) to just under the ridge (1 is the ridge).
    var colors: [(CGFloat, UInt32)] {
        switch sky {
        case .night: return [(0, 0x010308), (0.43, 0x061226), (0.78, 0x0D2A4A), (1.1, 0x1A4A72)]
        case .closed: return [(0, 0x042A4D), (0.42, 0x0B72BC), (0.8, 0x3DB2F5), (1.08, 0x9FE0FF)]
        case .delayed: return [(0, 0x17121F), (0.42, 0x5A3420), (0.8, 0xC97A22), (1.08, 0xF6B84A)]
        case .plain: return [(0, 0x1C2A40), (0.45, 0x445B7A), (0.8, 0x8298B2), (1.08, 0xC3CFDC)]
        case .old: return [(0, 0x08090B), (0.5, 0x16181D), (1.08, 0x34373F)]
        }
    }
    var body: some View {
        let stops = colors.map { Gradient.Stop(color: hex($0.1), location: $0.0 * ridge / TonightPlace.small.size.height) }
        LinearGradient(stops: stops, startPoint: .top, endPoint: .bottom)
    }
}

struct TonightPicture: View {
    let place: TonightPlace
    let says: TonightSays
    /// One color only: the tinted and the clear Home Screen. There how bright a thing is has to be how solid it is.
    let one: Bool

    private func ink(_ v: UInt32) -> Color { one ? .white : hex(v) }
    private var morning: Bool { says.sky == .closed || says.sky == .delayed }
    /// The state's own color: closed, delayed, or the chance's.
    private var state: UInt32 {
        switch says.sky {
        case .night: return 0x5FE3CC
        case .closed: return 0x7FD4FF
        case .delayed: return 0xF6B84A
        case .plain: return 0xC3CFDC
        case .old: return 0x5D606B
        }
    }

    var body: some View {
        ZStack {
            if !one { TonightSky(sky: says.sky, ridge: place.ridge) }
            light.widgetAccentable()
            if let hours = says.hours { pillars(hours).widgetAccentable() }
            if says.sky != .old && says.sky != .plain { TonightSnow(flakes: flakes, bottom: place.ridge + 6) }
            // The tinted looks would paint the valley one flat color; as a full-color picture it stays the night map.
            Image("tonight-ground-" + place.name).resizable().widgetAccentedRenderingMode(.fullColor)
            if says.sky == .old { Color.black.opacity(0.35).mask { ground } }
            spill.widgetAccentable()
            rim.widgetAccentable()
            if says.hours != nil || says.sky == .delayed { warm }
            schools.widgetAccentable()
            marker.widgetAccentable()
        }
        .frame(width: place.size.width, height: place.size.height)
        .clipped()
        .accessibilityHidden(true)
    }

    private var ground: some View { Image("tonight-ground-" + place.name).resizable() }
    private var flakes: Int {
        let few = says.sky == .closed ? 26 : says.sky == .delayed ? 40 : (says.hours?.snow.max() ?? 0) > 0.8 ? 150 : 24
        return place.wide ? few * 2 : few
    }

    // The light: over the hour it is now at night, over the ridge in the morning, pale and high on a day without school.

    @ViewBuilder private var light: some View {
        let ridge = place.ridge
        switch says.sky {
        case .night:
            let gone = CGFloat(says.hours?.gone ?? 0)
            moon(CGPoint(x: place.start + gone * place.step * 11 + 7, y: 25 - 5 * sin(.pi * gone)), halo: 0x7FD4FF, 0.85)
        case .plain: moon(CGPoint(x: place.light, y: 30), halo: 0xFFFFFF, 0.45)
        case .closed, .delayed:
            let blue = says.sky == .closed
            glow(ink(state), [(0, 0.7), (40, 0.5), (80, 0.2), (150, 0)], one ? 0.7 : 1).scaleEffect(x: 1.35).position(x: place.light, y: ridge - 3)
            glow(ink(blue ? 0xA5E3FF : 0xFFD27A), [(0, 0.9), (14, 0.7), (32, 0.32), (58, 0.08), (84, 0)]).scaleEffect(x: 1.25).position(x: place.light, y: ridge - 3)
            glow(ink(blue ? 0xE9F8FF : 0xFFEFCB), [(0, 1), (13, 0.9), (18, 0.5), (27, 0.16), (40, 0)]).position(x: place.light, y: ridge - 5)
            glow(.white, [(0, 1), (9.5, 1), (12, 0.4), (15, 0)]).position(x: place.light, y: ridge - 5)
        case .old: EmptyView()
        }
    }

    private func moon(_ at: CGPoint, halo: UInt32, _ strong: Double) -> some View {
        ZStack {
            glow(ink(halo), [(0, 0.5), (5.7, 0.5), (11.3, 0.26), (21.4, 0.1), (37.8, 0.03), (60, 0)], strong)
            glow(ink(0xE4F6FF), [(0, 1), (5.7, 1), (6.7, 0.5), (8.2, 0.12), (10.7, 0)])
            glow(.white, [(0, 1), (3.2, 1), (6, 0)])
        }
        .position(at)
    }

    /// A round light: how solid it is at each distance from its middle.
    private func glow(_ color: Color, _ steps: [(CGFloat, Double)], _ strong: Double = 1) -> some View {
        let far = steps.last?.0 ?? 1
        let stops = steps.map { Gradient.Stop(color: color.opacity($0.1 * strong), location: $0.0 / far) }
        return Circle().fill(RadialGradient(stops: stops, center: .center, startRadius: 0, endRadius: far)).frame(width: 2 * far, height: 2 * far)
    }

    // The hours.

    private func done(_ i: Int, _ hours: TonightHours) -> Bool { Double(i + 1) / 11 <= hours.gone }

    private func pillars(_ hours: TonightHours) -> some View {
        ZStack {
            shine(hours, 0x36C9B3).blur(radius: 13).opacity(0.62)
            shine(hours, 0x5FE3CC).blur(radius: 3.5).opacity(0.42)
            each(hours) { i, height in pillar(height, done: done(i, hours)) }
        }
    }
    private func shine(_ hours: TonightHours, _ color: UInt32) -> some View {
        each(hours) { i, _ in
            RoundedRectangle(cornerRadius: 2.2).fill(ink(color)).opacity((0.35 + 0.65 * hours.snow[i]) * (done(i, hours) ? 0.25 : 1))
        }
    }
    /// One view for each hour with snow in it, standing on the ridge's foot, 14 points of it behind the ridge.
    private func each<V: View>(_ hours: TonightHours, @ViewBuilder _ draw: @escaping (Int, CGFloat) -> V) -> some View {
        ForEach(hours.snow.indices.filter { hours.snow[$0] > 0 }, id: \.self) { i in
            let height = CGFloat(hours.snow[i]) * place.tall + 3
            draw(i, height)
                .frame(width: place.bar, height: height + 14)
                .position(x: place.start + (CGFloat(i) + 0.5) * place.step, y: place.ridge + 7 - height + (height + 14) / 2)
        }
    }
    @ViewBuilder private func pillar(_ height: CGFloat, done: Bool) -> some View {
        let shape = RoundedRectangle(cornerRadius: 2.2, style: .continuous)
        if done {
            shape.fill(ink(0x2A8C82).opacity(one ? 0.3 : 0.55))
        } else {
            let all = height + 14
            let stops = [
                Gradient.Stop(color: ink(0x3CCDB7).opacity(one ? 0.62 : 0.82), location: 0),
                Gradient.Stop(color: ink(0x5FE3CC).opacity(one ? 0.8 : 0.93), location: height * 0.45 / all),
                Gradient.Stop(color: ink(0xD4FFF6), location: max(height * 0.5, height - 7) / all),
            ]
            shape.fill(LinearGradient(stops: stops, startPoint: .top, endPoint: .bottom))
                .overlay(alignment: .top) { Rectangle().fill(ink(0xC9FFF4).opacity(0.9)).frame(height: 1.3) }
                .clipShape(shape)
        }
    }

    // What the light does to the ridge and to the ground behind it.

    /// How lit the ridge is from left to right: by the hours over it, or by the morning's light.
    private var lit: [Gradient.Stop] {
        if let hours = says.hours {
            return hours.snow.indices.map { i in
                let x = (place.start + (CGFloat(i) + 0.5) * place.step) / place.size.width
                return Gradient.Stop(color: .black.opacity(hours.snow[i] * (done(i, hours) ? 0.2 : 1)), location: x)
            }
        }
        let strong = morning ? 1.0 : says.sky == .plain ? 0.35 : 0
        return (0...12).map { i in
            let x = CGFloat(i) / 12, away = (x * place.size.width - place.light) / 62
            return Gradient.Stop(color: .black.opacity(strong * exp(-Double(away * away))), location: x)
        }
    }
    private var spill: some View {
        let hold = place.size.height, r = place.ridge
        let down = [Gradient.Stop(color: ink(state).opacity(0), location: (r - 6) / hold), Gradient.Stop(color: ink(state).opacity(0.34), location: (r + 2) / hold),
                    Gradient.Stop(color: ink(state).opacity(0), location: (r + 22) / hold)]
        return LinearGradient(stops: down, startPoint: .top, endPoint: .bottom)
            .mask { LinearGradient(stops: lit, startPoint: .leading, endPoint: .trailing) }
            .mask { ground }
    }
    private var rim: some View {
        let color: UInt32 = says.sky == .night ? 0xC9FFF4 : says.sky == .delayed ? 0xFFEFCB : says.sky == .old ? 0x8B8E99 : 0xFFFFFF
        return ZStack {
            Rectangle().fill(ink(color).opacity(0.16))
            Rectangle().fill(ink(color).opacity(0.8)).mask { LinearGradient(stops: lit, startPoint: .leading, endPoint: .trailing) }
        }
        .mask { Image("tonight-rim-" + place.name).resizable() }
    }

    /// The windows on the ridge, and the bus on its way to the school at 7.
    private var warm: some View {
        ZStack {
            ForEach(place.windows.indices, id: \.self) { i in
                glow(ink(0xFFB950), [(0, 0.6), (1.4, 0.35), (3.4, 0)]).position(place.windows[i])
                RoundedRectangle(cornerRadius: 0.2).fill(ink(0xFFE2A8)).frame(width: 1.3, height: 1.6).position(place.windows[i])
            }
            glow(ink(0xFFC247), [(0, 0.9), (2, 0.55), (6, 0.18), (15, 0)]).position(place.bus)
            glow(ink(0xFFF4D0), [(0, 1), (1.15, 1), (2, 0)]).position(place.bus)
        }
    }

    // The map's lights.

    private var schools: some View {
        ForEach(place.schools.indices, id: \.self) { i in
            let at = place.schools[i]
            // Nearer schools are bigger, as the map lies on the ground.
            let near = 0.75 + 0.5 * (at.y - place.ridge) / 60
            if says.sky == .closed {
                glow(ink(0x7FD4FF), [(0, 0.75), (2.2, 0.5), (4.5, 0.22), (11, 0)]).scaleEffect(near).position(at)
                glow(ink(0xE9F9FF), [(0, 1), (0.9, 1), (1.6, 0)]).scaleEffect(near).position(at)
            } else if says.sky == .delayed && i % 3 == 0 {
                glow(ink(0xF6B84A), [(0, 0.6), (3, 0.3), (8, 0)]).scaleEffect(near).position(at)
                glow(ink(0xFFEFCB), [(0, 1), (0.9, 1), (1.5, 0)]).scaleEffect(near).position(at)
            } else {
                glow(ink(0xAEB3BE), [(0, 0.8), (0.6, 0.8), (1.1, 0)]).scaleEffect(near).position(at)
            }
        }
    }

    /// The home school's marker, the app's own: the ring of the chance, or the posted color in a white ring.
    @ViewBuilder private var marker: some View {
        if let n = says.percent {
            ZStack {
                glow(one ? .clear : .black, [(0, 0.85), (9.5, 0.85), (14, 0)])
                Circle().stroke(one ? Color.white.opacity(0.28) : hex(0x3A3B43), lineWidth: 2.1).frame(width: 14.8, height: 14.8)
                Circle().trim(from: 0, to: CGFloat(n) / 100).stroke(ink(0x5FE3CC), style: StrokeStyle(lineWidth: 2.1, lineCap: .round))
                    .rotationEffect(.degrees(-90)).frame(width: 14.8, height: 14.8)
                glow(.white, [(0, 0.45), (3, 0.45), (5.6, 0)])
                Circle().fill(.white).frame(width: 6.4, height: 6.4)
            }
            .position(place.home)
        } else if morning {
            ZStack {
                glow(ink(state), [(0, 0.95), (6, 0.8), (11, 0.38), (18, 0.14), (30, 0)], one ? 0.5 : 1)
                if one { // white in white would be one blob: a ring, a gap and the dot
                    Circle().stroke(.white, lineWidth: 1.4).frame(width: 11, height: 11)
                    Circle().fill(.white).frame(width: 6.4, height: 6.4)
                } else {
                    Circle().fill(.white).frame(width: 10.4, height: 10.4)
                    Circle().fill(hex(state)).frame(width: 7.8, height: 7.8)
                }
            }
            .position(place.home)
        } else {
            ZStack {
                Circle().fill(one ? .clear : .black).frame(width: 12, height: 12)
                Circle().stroke(ink(0x8B8E99), lineWidth: 1.2).frame(width: 7.2, height: 7.2)
                Circle().fill(ink(0x8B8E99)).frame(width: 2.6, height: 2.6)
            }
            .position(place.home)
        }
    }
}

/// Snow in the sky, always in the same places: soft dots, never drawn flakes.
struct TonightSnow: View {
    let flakes: Int
    let bottom: CGFloat
    var body: some View {
        Canvas { context, size in
            var luck = TonightLuck(17)
            for _ in 0..<flakes {
                let x = luck.next() * size.width, y = luck.next() * bottom, kind = luck.next(), strong = 0.35 + 0.55 * luck.next()
                let r: CGFloat = kind < 0.45 ? 0.4 : kind < 0.75 ? 0.6 : kind < 0.93 ? 0.85 : 1.5
                let dot = Path(ellipseIn: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
                context.fill(dot, with: .color(hex(0xEAF7FF).opacity(r > 1 ? strong * 0.4 : strong)))
            }
        }
    }
}

/// The same small random numbers every time (and the same as in the sketch), so that the snow never jumps.
struct TonightLuck {
    var state: UInt32
    init(_ seed: UInt32) { state = seed }
    mutating func next() -> CGFloat {
        state = state &* 1_664_525 &+ 1_013_904_223
        return CGFloat(state) / 4_294_967_296
    }
}

// MARK: The words

struct TonightWords: View {
    let place: TonightPlace
    let says: TonightSays
    private let quiet = hex(0xBFD0E2)
    private var color: Color {
        switch says.sky {
        case .night: return .white
        case .closed: return hex(0x7FD4FF)
        case .delayed: return hex(0xF6B84A)
        case .plain: return hex(0xF4F5F7)
        case .old: return hex(0xC9CCD2)
        }
    }

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            Color.clear
            if place.wide { wide } else { small }
        }
        .frame(width: place.size.width, height: place.size.height)
    }

    @ViewBuilder private var small: some View {
        if let n = says.percent {
            TonightNumber(n: n, size: 45).set(x: 15, base: 47.5, size: 45)
        } else {
            // The y of Delayed reaches under its line, so that word stands a little higher.
            T(says.word, wordSize, .bold, color, tight: -wordSize * 0.02).set(x: 15, base: says.word == "Delayed" ? 49 : 47.5, size: wordSize).widgetAccentable()
        }
        T(says.under.0, 12.5, .semibold, .white.opacity(0.95)).set(x: 16, base: 31.5, size: 12.5)
        T(says.under.1, 12.5, .semibold, quiet).set(x: 16, base: 16, size: 12.5)
    }
    private var wordSize: CGFloat { ["Closed": 37, "Delayed": 29, "No school": 25.5, "No update": 24.5][says.word] ?? 24 }

    @ViewBuilder private var wide: some View {
        if let n = says.percent {
            hours
            TonightNumber(n: n, size: 56).set(x: 15, base: 16, size: 56)
            T(says.wideWord, 15, .semibold, .white).set(x: 122, base: 33.5, size: 15)
            line(.medium, room: 212).set(x: 122, base: 16, size: 13)
        } else {
            T(says.wideWord, wideSize, .bold, color, tight: -wideSize * 0.02).set(x: 15, base: 37.5, size: wideSize).widgetAccentable()
            line(.semibold, room: 290).set(x: 16, base: 16, size: 13)
        }
    }
    private var wideSize: CGFloat { says.wideWord.count > 14 ? 34 : says.wideWord.count > 12 ? 38 : 43 }
    /// The line with the school's name. A name too long for it is not cut: the line then ends before it.
    private func line(_ weight: Font.Weight, room: CGFloat) -> some View {
        ViewThatFits(in: .horizontal) {
            T(says.wideUnder, 13, weight, quiet)
            T(says.wideUnder.components(separatedBy: " · ")[0], 13, weight, quiet)
        }
        .frame(width: room, alignment: .leading)
    }

    /// The hours' names under the ridge; the last one is the bus's, in its yellow.
    @ViewBuilder private var hours: some View {
        let base = place.size.height - place.ridge - 19
        T("8 PM", 11, .medium, quiet).set(x: place.start, base: base, size: 11)
        T("12 AM", 11, .medium, quiet).set(x: place.start + 4 * place.step, base: base, size: 11)
        T("4 AM", 11, .medium, quiet).set(x: place.start + 8 * place.step, base: base, size: 11)
        T("7 AM", 11, .semibold, hex(0xFFD88E)).frame(width: place.size.width - 16, alignment: .trailing).set(x: 0, base: base, size: 11)
    }
}

extension View {
    /// Puts a line of text with its left edge at x and its baseline `base` above the widget's bottom (San Francisco
    /// hangs 0.2412 of its size under the baseline).
    func set(x: CGFloat, base: CGFloat, size: CGFloat) -> some View {
        offset(x: x, y: -(base - 0.2412 * size))
    }
}

/// The number with its small raised sign, as on the app's own page.
struct TonightNumber: View {
    let n: Int
    let size: CGFloat
    var body: some View {
        let sign = (size * 0.46).rounded()
        HStack(alignment: .top, spacing: size * 0.05) {
            T("\(n)", size, .bold, .white, tight: -size * 0.03)
            // Its top on the figures' top: capitals start 0.2476 of their size under the line's top.
            T("%", sign, .bold, .white).padding(.top, 0.2476 * (size - sign))
        }
    }
}
