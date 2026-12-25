// The Home Screen's widgets, small (162 x 162) and wide (344 x 162 on this phone): what stands inside
// the system's 16 point margins, and the ground behind it.
import SwiftUI

enum HomeWay: String { case ring, color, map }

struct HomeInside: View {
    let way: HomeWay
    let wide: Bool
    let face: Face
    var body: some View {
        switch way {
        case .ring: RingHome(wide: wide, face: face)
        case .color: ColorHome(wide: wide, face: face)
        case .map: MapHome(wide: wide, face: face)
        }
    }
}

struct HomeGround: View {
    let way: HomeWay
    let wide: Bool
    let face: Face
    var body: some View {
        if Look.measuring {
            Color.black
        } else {
            switch way {
            case .ring: Ink.sheet
            case .color: LinearGradient(colors: ColorHome.colors(face), startPoint: .top, endPoint: .bottom)
            case .map: MapGround(wide: wide, face: face)
            }
        }
    }
}

// MARK: 4. The ring from the ad, with air around it

struct AdRing: View {
    let face: Face
    let side: CGFloat
    var body: some View {
        let line = side * 0.115
        ZStack {
            Circle().inset(by: line / 2).stroke(Look.ring(Ink.rail), lineWidth: line)
            if part > 0 {
                Circle().inset(by: line / 2).trim(from: 0, to: part)
                    .stroke(Look.ring(tint), style: StrokeStyle(lineWidth: line, lineCap: .round))
                    .rotationEffect(.degrees(-90))
            }
            switch face.kind {
            case .chance(let n): Percent(n: n, size: (side * 0.36).rounded())
            case .closed: T("Closed", (side * 0.19).rounded(), .bold, Ink.closed, tight: -0.3)
            case .delayed: Sym("clock", side * 0.32, .semibold, Ink.delayedText)
            case .off: Sym("calendar", side * 0.3, .medium, Ink.quiet)
            case .old: Sym("icloud.slash", side * 0.28, .medium, Ink.quiet)
            }
        }
        .frame(width: side, height: side)
    }
    var part: CGFloat {
        switch face.kind {
        case .chance(let n): return CGFloat(n) / 100
        case .closed: return 1
        default: return 0
        }
    }
    var tint: Color { face.kind == .closed ? Ink.closed : Ink.chance }
}

struct RingHome: View {
    let wide: Bool
    let face: Face
    var body: some View {
        if wide {
            HStack(spacing: 20) {
                AdRing(face: face, side: 114)
                VStack(alignment: .leading, spacing: 0) {
                    T(head, 17, .semibold)
                    T(face.kind == .old ? "since 6:12 PM" : face.longDate, 15, .regular, Ink.quiet).padding(.top, 2)
                    Group {
                        if let more { HStack(spacing: 5) { Sym(more.0, 13, .semibold); T(more.1, 15, .medium) } }
                    }.padding(.top, 12)
                    Name(face: face, size: 13, lines: 2).padding(.top, 2)
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else {
            VStack(spacing: 0) {
                AdRing(face: face, side: 98)
                Spacer(minLength: 0)
                T(under, 15, .semibold)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
    var under: String {
        switch face.kind {
        case .chance, .off: return "No school \(face.shortDay)"
        case .closed: return face.when == "Today" ? "Today" : "Tomorrow"
        case .delayed: return "Delayed start"
        case .old: return "No update"
        }
    }
    var head: String {
        switch face.kind {
        case .chance: return "Chance of no school"
        case .closed, .delayed, .off, .old: return face.lines[0]
        }
    }
    var more: (String, String)? {
        switch face.kind {
        case .chance: return ("snowflake", "5 to 8 in by 7 AM")
        case .closed: return ("clock", face.second)
        case .delayed: return ("clock", face.second)
        case .off: return ("calendar", face.second)
        case .old: return ("arrow.clockwise", "Trying again")
        }
    }
}

/// The school's name: whole, on one line, or on as many as are meant for it.
struct Name: View {
    let face: Face
    let size: CGFloat
    var lines = 1
    var color: Color = Ink.quiet
    init(face: Face, size: CGFloat, lines: Int = 1, color: Color = Ink.quiet) {
        self.face = face; self.size = size; self.lines = lines; self.color = color
        Look.sizes.insert(size)
    }
    var body: some View {
        if lines == 1 {
            T(face.school, size, .regular, color)
        } else {
            Text(verbatim: face.school).font(.system(size: size)).foregroundStyle(Look.ink(color))
                .lineLimit(lines).fixedSize(horizontal: false, vertical: true)
        }
    }
}

// MARK: 5. The whole square in the day's color, as Weather fills its own

struct ColorHome: View {
    let wide: Bool
    let face: Face
    var on: Color { face.kind == .delayed ? hex(0x0D0E12) : .white }
    static func colors(_ face: Face) -> [Color] {
        switch face.kind {
        case .chance: return [hex(0x0E8F81), hex(0x0A7C6F)]
        case .closed: return [hex(0x0B84CC), hex(0x0A74B8)]
        case .delayed: return [hex(0xF6B84A), hex(0xF0A020)]
        case .off: return [hex(0x6F727B), hex(0x5B5E67)]
        case .old: return [hex(0x393A42), hex(0x2A2B31)]
        }
    }
    var top: String { face.kind == .old ? face.shortDate : face.when }
    @ViewBuilder var big: some View {
        switch face.kind {
        case .chance(let n): T("\(n)%", 52, .regular, on, tight: -1.5)
        case .closed: T("Closed", 38, .semibold, on, tight: -0.8)
        case .delayed: T("Delayed", 33, .semibold, on, tight: -0.7)
        case .off: T("No school", 27, .semibold, on, tight: -0.4)
        case .old: T("No update", 26, .semibold, on, tight: -0.4)
        }
    }
    var body: some View {
        if wide {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top, spacing: 0) {
                    VStack(alignment: .leading, spacing: 0) { T(top, 15, .semibold, on); big.frame(height: 48) }
                    Spacer(minLength: 0)
                    VStack(alignment: .trailing, spacing: 2) {
                        Sym(face.symbol, 15, .semibold, on).frame(height: 18)
                        T(right.0, 13, .semibold, on)
                        T(right.1, 13, .medium, on)
                    }
                }
                Spacer(minLength: 0)
                if face.snow.isEmpty {
                    T(face.kind == .old ? "Snowlight can’t reach its data right now." : "Monday’s chance shows up here on Sunday.", 13, .medium, on)
                } else {
                    HStack(spacing: 0) {
                        ForEach(face.snow.indices, id: \.self) { i in
                            VStack(spacing: 3) {
                                T("\(i + 1) AM", 11, .medium, on)
                                Sym("cloud.snow.fill", 14, .regular, on).frame(height: 16)
                                T(String(format: "%.1f", face.snow[i]), 13, .semibold, on)
                            }
                            if i + 1 < face.snow.count { Spacer(minLength: 0) }
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                T(top, 15, .semibold, on)
                big.frame(height: 52)
                Spacer(minLength: 0)
                Sym(face.symbol, 15, .semibold, on)
                T(bottom, 13, .semibold, on).padding(.top, 3)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }
    var bottom: String { face.percent != nil ? "Chance of no school" : face.second }
    var right: (String, String) {
        switch face.kind {
        case .chance: return ("Chance of no school", "Snow 5 to 8 in")
        case .closed: return (face.second, "Snow 5 to 8 in")
        case .delayed: return ("Starts 10:00 AM", "2-hour delay")
        case .off: return ("Next chance", "Sunday")
        case .old: return ("Last update", "6:12 PM")
        }
    }
}

// MARK: 6. A piece of the app's dark map, with its lights

struct MapHome: View {
    let wide: Bool
    let face: Face
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Spacer(minLength: 0)
            switch face.kind {
            case .chance(let n): T("\(n)%", 44, .bold, .white, tight: -1.6)
            case .closed: T("Closed", 36, .bold, hex(0x7FD4FF), tight: -1)
            case .delayed: T("Delayed", 32, .bold, hex(0xF6B84A), tight: -0.9)
            case .off: T("No school", 26, .bold, .white, tight: -0.6)
            case .old: T("No update", 25, .bold, .white, tight: -0.6)
            }
            T(sub, 15, .semibold, face.percent != nil ? hex(0x5FE3CC) : .white)
            if wide { Name(face: face, size: 13, color: hex(0xA8ABB5)).padding(.top, 2) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
    }
    var sub: String {
        switch face.kind {
        case .chance: return "No school \(face.shortDay)"
        case .closed, .delayed: return face.when
        case .off: return face.when
        case .old: return "since 6:12 PM"
        }
    }
}

struct MapGround: View {
    let wide: Bool
    let face: Face
    var body: some View {
        ZStack {
            Color.black
            Canvas { c, size in draw(&c, size) }
            LinearGradient(stops: [.init(color: .black.opacity(0), location: 0.35), .init(color: .black.opacity(0.72), location: 1)],
                           startPoint: .top, endPoint: .bottom)
            LinearGradient(stops: [.init(color: .black.opacity(wide ? 0.75 : 0), location: 0), .init(color: .black.opacity(0), location: 0.6)],
                           startPoint: .leading, endPoint: .trailing)
            Canvas { c, size in marker(&c, size) }
        }
    }
    private func home(_ size: CGSize) -> CGPoint {
        wide ? CGPoint(x: size.width * 0.72, y: size.height * 0.45) : CGPoint(x: size.width * 0.66, y: size.height * 0.33)
    }
    private func spot(_ lon: Double, _ lat: Double, _ size: CGSize) -> CGPoint {
        let k = 24.0, m = { (l: Double) in log(tan(.pi / 4 + l * .pi / 360)) * 180 / .pi }
        let h = home(size)
        return CGPoint(x: h.x + (lon + 85) * k, y: h.y - (m(lat) - m(43)) * k)
    }
    private func lines(_ list: [[Double]], _ size: CGSize) -> Path {
        var p = Path()
        for l in list {
            for i in stride(from: 0, to: l.count, by: 2) {
                let q = spot(l[i], l[i + 1], size)
                if i == 0 { p.move(to: q) } else { p.addLine(to: q) }
            }
        }
        return p
    }
    private func glow(_ c: inout GraphicsContext, _ at: CGPoint, _ r: CGFloat, _ color: Color, _ strength: Double) {
        c.fill(Path(ellipseIn: CGRect(x: at.x - r, y: at.y - r, width: 2 * r, height: 2 * r)),
               with: .radialGradient(Gradient(colors: [color.opacity(strength), color.opacity(strength * 0.3), color.opacity(0)]),
                                     center: at, startRadius: 0, endRadius: r))
    }
    private func draw(_ c: inout GraphicsContext, _ size: CGSize) {
        c.stroke(lines(Geo.borders, size), with: .color(.white.opacity(0.22)), lineWidth: 0.7)
        c.stroke(lines(Geo.coast, size), with: .color(.white.opacity(0.42)), lineWidth: 0.8)
        // Made-up lights, the same in every picture. None where nothing is known or nothing is closed.
        let count: Int
        switch face.kind {
        case .chance(let n): count = n / 3
        case .closed: count = 110
        case .delayed: count = 70
        case .off, .old: count = 0
        }
        var seed: UInt64 = 7
        func r() -> Double { seed = seed &* 6364136223846793005 &+ 1442695040888963407; return Double(seed >> 33) / Double(1 << 31) }
        for i in 0..<count {
            let a = r() * 2 * .pi, d = pow(r(), 0.7) * 3.1
            let q = spot(-85.2 + cos(a) * d * 1.35, 42.6 + sin(a) * d * 0.72, size)
            let late = face.kind == .delayed ? i % 3 != 0 : i % 7 == 0
            let color = late ? hex(0xF6B84A) : hex(0x7FD4FF)
            glow(&c, q, 6, color, 0.45)
            c.fill(Path(ellipseIn: CGRect(x: q.x - 1.1, y: q.y - 1.1, width: 2.2, height: 2.2)), with: .color(color))
        }
    }
    private func marker(_ c: inout GraphicsContext, _ size: CGSize) {
        let h = home(size)
        func dot(_ r: CGFloat, _ color: Color) {
            c.fill(Path(ellipseIn: CGRect(x: h.x - r, y: h.y - r, width: 2 * r, height: 2 * r)), with: .color(color))
        }
        switch face.kind {
        case .chance(let n):
            glow(&c, h, 30, hex(0x36C9B3), 0.45)
            dot(11, hex(0x1B1C21))
            let ring = Path { $0.addArc(center: h, radius: 9.4, startAngle: .degrees(0), endAngle: .degrees(360), clockwise: false) }
            c.stroke(ring, with: .color(hex(0x3A3B43)), lineWidth: 3.2)
            let part = Path { $0.addArc(center: h, radius: 9.4, startAngle: .degrees(-90), endAngle: .degrees(-90 + 3.6 * Double(n)), clockwise: false) }
            c.stroke(part, with: .color(hex(0x36C9B3)), style: StrokeStyle(lineWidth: 3.2, lineCap: .round))
            dot(3.6, .white)
        case .closed, .delayed:
            let color = face.kind == .closed ? hex(0x7FD4FF) : hex(0xF6B84A)
            glow(&c, h, 46, color, 0.75)
            dot(9, .white); dot(6.6, color)
        case .off, .old:
            dot(8, hex(0x8B8E99)); dot(6, hex(0x1B1C21))
        }
    }
}
