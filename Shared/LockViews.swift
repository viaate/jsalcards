// The Lock Screen's widgets: the circle, the wide one and the line above the clock.
import SwiftUI
import WidgetKit

/// The sizes the system itself gives on this phone (iPhone 17 Pro, iOS 26.5), written down by our widget.
/// The system keeps 7 points free around each: its own editor has places of 72 and 162 by 72, 18 apart.
enum Lock {
    static let circle: CGFloat = 58, wide = CGSize(width: 148, height: 58), gap: CGFloat = 32
}

/// The system's own closed gauge, filled to the edge of the circle a widget has.
struct SystemRing: View {
    let value: Double
    var side: CGFloat = Lock.circle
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

/// The full ring of a posted closing: the gauge's own thickness, without the seam it has at 100.
struct FullRing: View {
    var body: some View {
        Circle().strokeBorder(Look.ring(Ink.lock), lineWidth: 5.8).frame(width: Lock.circle, height: Lock.circle)
    }
}

struct RoundLock: View {
    let face: Face
    var body: some View {
        ZStack {
            switch face.kind {
            case .chance(let n):
                SystemRing(value: Double(n) / 100)
                VStack(spacing: -2) {
                    T("\(n)%", 16, .semibold, Ink.lock, tight: -0.3)
                    T(face.tag, 11, .semibold, Ink.lockQuiet)
                }
                .offset(y: 1)
            case .closed:
                FullRing()
                word("Closed")
            case .delayed:
                Disc()
                word("Delayed")
            case .off:
                Disc()
                word("No school", 12)
            case .old:
                Disc()
                VStack(spacing: 1) {
                    Sym(face.symbol, 17, .medium, Ink.lock)
                    T("Offline", 11, .semibold, Ink.lock)
                }
            }
        }
        .frame(width: Lock.circle, height: Lock.circle)
    }
    /// The word on the circle's middle, where it is widest, and the day under it.
    private func word(_ w: String, _ size: CGFloat = 13) -> some View {
        VStack(spacing: -2) {
            T(w, size, .semibold, Ink.lock, narrow: true)
            T(face.tag, 11, .semibold, Ink.lockQuiet)
        }
        .offset(y: 3)
    }
}

/// Three lines straight on the wallpaper, as Weather has them.
struct WideLock: View {
    let face: Face
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 4) { Sym(face.symbol, 14, .semibold, Ink.lock); T(face.lines[0], 15, .semibold, Ink.lock) }
                T(face.lines[0], 15, .semibold, Ink.lock)
            }
            T(face.lines[1], 14, .regular, Ink.lock)
            // A name too long for the line is not cut: the date stands there instead.
            ViewThatFits(in: .horizontal) {
                T(face.school, 14, .regular, Ink.lockQuiet)
                T(face.shortDate, 14, .regular, Ink.lockQuiet)
            }
        }
        .frame(width: Lock.wide.width, height: Lock.wide.height, alignment: .leading)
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
                VStack(alignment: .leading, spacing: 0) {
                    T(first, 15, .semibold, Ink.lock)
                    T(next, 14, .regular, Ink.lock)
                    ViewThatFits(in: .horizontal) {
                        T(face.school, 14, .regular, Ink.lockQuiet)
                        T(face.shortDate, 14, .regular, Ink.lockQuiet)
                    }
                }
            } else {
                HStack(spacing: 4) { Sym("snowflake", 13, .semibold, Ink.lock); T("Snow 5 to 8 in", 14, .semibold, Ink.lock) }
                SnowBars(snow: face.snow, height: 20).padding(.top, 3)
                HStack { T("1 AM", 11, .medium, Ink.lockQuiet); Spacer(minLength: 0); T("7 AM", 11, .medium, Ink.lockQuiet) }
                    .padding(.top, 1)
            }
        }
        .frame(width: Lock.wide.width, height: Lock.wide.height, alignment: .leading)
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
