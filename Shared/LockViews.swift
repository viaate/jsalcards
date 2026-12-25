// The Lock Screen's widgets: the circle (72 x 72), the wide one (160 x 72) and the line above the clock.
import SwiftUI
import WidgetKit

/// The system's own closed gauge, filled to the edge of the circle a widget has.
struct SystemRing: View {
    let value: Double
    var side: CGFloat = 72
    @State private var natural: CGFloat = 0
    var body: some View {
        Gauge(value: value) { EmptyView() } currentValueLabel: { EmptyView() }
            .gaugeStyle(.accessoryCircularCapacity)
            .tint(Look.ring(Ink.lock))
            .foregroundStyle(Look.ring(Ink.lock))
            .fixedSize()
            .background(GeometryReader { g in
                Color.clear.onAppear { natural = g.size.width; Facts.add("gauge natural size \(g.size)") }
            })
            .scaleEffect(natural > 0 ? side / natural : 1)
            .frame(width: side, height: side)
    }
}

/// The system's ground for a round widget that has no ring.
struct Disc: View {
    var body: some View {
        if Look.measuring {
            Color.clear
        } else if Look.inWidget {
            AccessoryWidgetBackground().clipShape(Circle())
        } else {
            Circle().fill(.white.opacity(0.2))
        }
    }
}

struct RoundLock: View {
    let face: Face
    var body: some View {
        ZStack {
            switch face.kind {
            case .chance(let n):
                SystemRing(value: Double(n) / 100)
                VStack(spacing: -1) {
                    T("\(n)%", 20, .semibold, Ink.lock)
                    T(face.tag, 11, .semibold, Ink.lockQuiet)
                }
            case .closed:
                SystemRing(value: 1)
                VStack(spacing: 0) {
                    T("Closed", 13, .semibold, Ink.lock)
                    T(face.tag, 11, .semibold, Ink.lockQuiet)
                }
            case .delayed:
                Disc()
                VStack(spacing: 0) {
                    T("Delayed", 13, .semibold, Ink.lock)
                    T(face.tag, 11, .semibold, Ink.lockQuiet)
                }
            case .off:
                Disc()
                VStack(spacing: 0) {
                    T("No school", 11, .semibold, Ink.lock)
                    T(face.tag, 11, .semibold, Ink.lockQuiet)
                }
            case .old:
                Disc()
                VStack(spacing: 2) {
                    Sym(face.symbol, 18, .medium, Ink.lock)
                    T("No update", 11, .medium, Ink.lock)
                }
            }
        }
        .frame(width: 72, height: 72)
    }
}

/// Three lines straight on the wallpaper, as Weather has them.
struct WideLock: View {
    let face: Face
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 5) { Sym(face.symbol, 15, .semibold, Ink.lock); T(face.lines[0], 17, .semibold, Ink.lock) }
                T(face.lines[0], 17, .semibold, Ink.lock)
            }
            T(face.lines[1], 15, .regular, Ink.lock)
            // A name too long for the line is not cut: the date stands there instead.
            ViewThatFits(in: .horizontal) {
                T(face.school, 15, .regular, Ink.lockQuiet)
                T(face.school, 13, .regular, Ink.lockQuiet)
                T(face.shortDate, 15, .regular, Ink.lockQuiet)
            }
        }
        .frame(width: 160, height: 72, alignment: .leading)
    }
}

/// The night's snow by the hour, as the app's own chart has it.
struct SnowBars: View {
    let snow: [Double]
    var height: CGFloat = 26
    var color: Color = Ink.lock
    var body: some View {
        let top = 1.4
        HStack(alignment: .bottom, spacing: 5) {
            ForEach(snow.indices, id: \.self) { i in
                RoundedRectangle(cornerRadius: 3, style: .continuous)
                    .fill(Look.ink(color.opacity(0.5 + 0.5 * snow[i] / top)))
                    .frame(height: max(5, height * snow[i] / top))
            }
        }
        .frame(height: height, alignment: .bottom)
    }
}

/// The ring's partner: why. It says another thing than the ring.
struct WhyLock: View {
    let face: Face
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if face.snow.isEmpty || face.kind == .delayed {
                VStack(alignment: .leading, spacing: 1) {
                    T(first, 17, .semibold, Ink.lock)
                    T(next, 15, .regular, Ink.lock)
                    ViewThatFits(in: .horizontal) {
                        T(face.school, 15, .regular, Ink.lockQuiet)
                        T(face.shortDate, 15, .regular, Ink.lockQuiet)
                    }
                }
            } else {
                HStack(spacing: 5) { Sym("snowflake", 13, .semibold, Ink.lock); T("Snow 5 to 8 in", 15, .semibold, Ink.lock) }
                SnowBars(snow: face.snow, height: 27).padding(.top, 5)
                HStack { T("1 AM", 11, .medium, Ink.lockQuiet); Spacer(minLength: 0); T("7 AM", 11, .medium, Ink.lockQuiet) }
                    .padding(.top, 3)
            }
        }
        .frame(width: 160, height: 72, alignment: .leading)
    }
    var first: String {
        switch face.kind {
        case .delayed: return "Starts 10:00 AM"
        case .off: return "Next chance"
        default: return "Last update"
        }
    }
    var next: String {
        switch face.kind {
        case .delayed: return "2-hour delay"
        case .off: return "Sunday, for Monday"
        default: return "6:12 PM"
        }
    }
}

struct LineLock: View {
    let face: Face
    var body: some View {
        ViewThatFits(in: .horizontal) {
            Label(face.inline, systemImage: face.symbol)
            Text(face.inline)
        }
    }
}
