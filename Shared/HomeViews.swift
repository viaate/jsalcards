// The Home Screen's widgets, small (164 x 164) and wide (350 x 164 on this phone): what stands inside
// the system's 16 point margins, and the ground behind it. The color comes small only.
import SwiftUI
import WidgetKit

enum HomeWay: String { case ring, color }

struct HomeInside: View {
    let way: HomeWay
    let wide: Bool
    let face: Face
    var body: some View {
        switch way {
        case .ring: RingHome(wide: wide, face: face)
        case .color: ColorHome(face: face)
        }
    }
}

struct HomeGround: View {
    let way: HomeWay
    let face: Face
    var body: some View {
        if Look.measuring {
            Color.black
        } else {
            switch way {
            case .ring: Ink.sheet
            case .color: LinearGradient(colors: ColorHome.colors(face), startPoint: .top, endPoint: .bottom)
            }
        }
    }
}

// MARK: 4. The ring from the ad, with air around it

struct AdRing: View {
    @Environment(\.widgetRenderingMode) var mode
    let face: Face
    let side: CGFloat
    /// In the clear and tinted looks all turns white, so the empty track has to be see-through there, or the ring would look full.
    var rail: Color { mode == .fullColor ? Ink.rail : .white.opacity(0.28) }
    var body: some View {
        let line = side * 0.115
        ZStack {
            Circle().inset(by: line / 2).stroke(Look.ring(rail), lineWidth: line)
            if part > 0 {
                Circle().inset(by: line / 2).trim(from: 0, to: part)
                    .stroke(Look.ring(tint), style: StrokeStyle(lineWidth: line, lineCap: .round))
                    .rotationEffect(.degrees(-90)).widgetAccentable()
            }
            switch face.kind {
            case .chance(let n): Percent(n: n, size: (side * 0.36).rounded())
            case .closed: T("Closed", side > 100 ? 24 : 17, .bold, Ink.closed, tight: -0.3)
            case .delayed: Sym("clock", side * 0.32, .semibold, Ink.delayedText)
            case .off: Sym("calendar", side * 0.3, .medium, Ink.quiet)
            case .old: Sym("icloud.slash", side * 0.28, .medium, Ink.quiet)
            case .waiting: EmptyView()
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
                    T(words.0, 17, .semibold)
                    T(words.1, 15, .regular, Ink.quiet).padding(.top, 2)
                    Name(face: face, size: 13, lines: 2).padding(.top, 8)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else {
            VStack(spacing: 0) {
                AdRing(face: face, side: 90)
                Spacer(minLength: 0)
                T(under.0, 13, .semibold)
                T(under.1, 13, .regular, Ink.quiet)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
    /// Under the small ring: what it is, and the day. The word Closed is in the ring and nowhere else.
    var under: (String, String) {
        switch face.kind {
        case .chance: return ("Chance of no school", face.day)
        case .closed: return (face.day, face.second)
        case .delayed: return ("Delayed start", "Tuesday, 10:00 AM")
        case .off: return ("No school", face.day)
        case .old: return ("No update", face.second)
        case .waiting: return ("Not posted yet", face.day)
        }
    }
    var words: (String, String) {
        switch face.kind {
        case .chance: return ("Chance of no school", face.longDate)
        case .closed: return (face.longDate, face.second)
        case .delayed: return ("Delayed start", "Tuesday, 10:00 AM")
        case .off: return ("No school today", face.second)
        case .old: return ("No update", face.second)
        case .waiting: return ("Not posted yet", face.longDate)
        }
    }
}

/// The school's name: whole, on as many lines as are meant for it.
struct Name: View {
    let face: Face
    let size: CGFloat
    let lines: Int
    init(face: Face, size: CGFloat, lines: Int) { self.face = face; self.size = size; self.lines = lines; Look.sizes.insert(size) }
    var body: some View {
        Text(verbatim: face.school).font(.system(size: size)).foregroundStyle(Look.ink(Ink.quiet))
            .lineLimit(lines).fixedSize(horizontal: false, vertical: true)
    }
}

// MARK: 5. The whole square in the day's color, as Weather fills its own

struct ColorHome: View {
    @Environment(\.widgetRenderingMode) var mode
    let face: Face
    var on: Color { face.kind == .delayed && mode == .fullColor ? hex(0x0D0E12) : .white }
    static func colors(_ face: Face) -> [Color] {
        switch face.kind {
        case .chance: return [hex(0x0C8376), hex(0x0A7266)]
        case .closed: return [hex(0x0A7ABD), hex(0x0969A6)]
        case .delayed: return [hex(0xF6B84A), hex(0xF0A020)]
        case .off, .waiting: return [hex(0x6A6D76), hex(0x565962)]
        case .old: return [hex(0x393A42), hex(0x2A2B31)]
        }
    }
    @ViewBuilder var big: some View {
        switch face.kind {
        case .chance(let n): T("\(n)%", 50, .semibold, on, tight: -1.4)
        case .closed: T("Closed", 38, .semibold, on, tight: -0.8)
        case .delayed: T("Delayed start", 22, .semibold, on, tight: -0.5)
        case .off: T("No school", 27, .semibold, on, tight: -0.4)
        case .old: T("No update", 26, .semibold, on, tight: -0.4)
        case .waiting: T("Not posted", 25, .semibold, on, tight: -0.4)
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            T(face.when, 15, .semibold, on)
            big.frame(height: 52).widgetAccentable()
            Spacer(minLength: 0)
            Sym(face.symbol, 15, .semibold, on)
            T(face.percent != nil ? "Chance of no school" : face.second, 13, .semibold, on).padding(.top, 3)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
