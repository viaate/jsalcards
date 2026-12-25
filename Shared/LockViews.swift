// The Lock Screen's widgets: the circle, and the wide one.
import SwiftUI
import WidgetKit

/// The sizes the system itself gives on this phone (iPhone 17 Pro, iOS 26.5), written down by our widget.
/// The system keeps 7 points free around each: its own editor has places of 72 and 162 by 72, 18 apart.
enum Lock {
    static let circle: CGFloat = 58, wide = CGSize(width: 148, height: 58), line: CGFloat = 5.8
}

/// A closed ring with the system gauge's own size and thickness. The gauge itself leaves a bright dot at
/// the end of its arc on the real Lock Screen, and a seam at 100.
struct LockRing: View {
    let part: CGFloat
    var body: some View {
        ZStack {
            Circle().strokeBorder(Look.ring(.white.opacity(0.3)), lineWidth: Lock.line)
            if part >= 1 {
                Circle().strokeBorder(Look.ring(Ink.lock), lineWidth: Lock.line).widgetAccentable()
            } else {
                Circle().inset(by: Lock.line / 2).trim(from: 0, to: part)
                    .stroke(Look.ring(Ink.lock), style: StrokeStyle(lineWidth: Lock.line, lineCap: .round))
                    .rotationEffect(.degrees(-90)).widgetAccentable()
            }
        }
        .frame(width: Lock.circle, height: Lock.circle)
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
                LockRing(part: CGFloat(n) / 100)
                VStack(spacing: -2) {
                    T("\(n)%", 16, .semibold, Ink.lock, tight: -0.3)
                    T(face.tag, 11, .semibold, Ink.lockQuiet)
                }
                .offset(y: 0.5)
            case .closed:
                LockRing(part: 1)
                word("Closed")
            case .delayed:
                Disc()
                word("Delayed")
            case .off, .waiting: symbol(face.kind == .off ? 18 : 17, face.tag)
            case .old: symbol(17, "No data")
            }
        }
        .frame(width: Lock.circle, height: Lock.circle)
    }
    /// The word on the circle's middle, where it is widest, and the day under it.
    private func word(_ w: String) -> some View {
        VStack(spacing: -2) {
            T(w, 12.5, .semibold, Ink.lock, narrow: true)
            T(face.tag, 11, .semibold, Ink.lockQuiet)
        }
        .offset(y: 1.5)
    }
    private func symbol(_ size: CGFloat, _ under: String) -> some View {
        ZStack {
            Disc()
            VStack(spacing: 1) {
                Sym(face.symbol, size, .medium, Ink.lock)
                T(under, 11, .semibold, Ink.lock, narrow: under == "No data")
            }
        }
    }
}

/// Three lines straight on the wallpaper, as Weather has them: level with each other on the left, the
/// block in the middle of its place.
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
        .frame(width: Lock.wide.width, height: Lock.wide.height, alignment: .center)
    }
}
