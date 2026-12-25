// A snowy dawn, drawn here from soft gradients: one light, one dark.
import SwiftUI

struct Wallpaper: View {
    let dark: Bool
    var body: some View {
        if Look.measuring { Color.black } else { picture }
    }
    private var picture: some View {
        GeometryReader { g in
            let w = g.size.width, h = g.size.height
            ZStack {
                LinearGradient(stops: dark
                    ? [.init(color: hex(0x0B1226), location: 0), .init(color: hex(0x16233F), location: 0.3),
                       .init(color: hex(0x31406A), location: 0.52), .init(color: hex(0x6B5F8A), location: 0.66), .init(color: hex(0xB98795), location: 0.74)]
                    : [.init(color: hex(0x4F7BB0), location: 0), .init(color: hex(0x7BA0CB), location: 0.3),
                       .init(color: hex(0xA9BEDD), location: 0.5), .init(color: hex(0xE3CBD3), location: 0.64), .init(color: hex(0xFFDDC4), location: 0.74)],
                    startPoint: .top, endPoint: .bottom)
                RadialGradient(colors: [(dark ? hex(0xE8A08A) : hex(0xFFF1DC)).opacity(dark ? 0.55 : 0.95), .clear],
                               center: UnitPoint(x: 0.72, y: 0.71), startRadius: 0, endRadius: w * 0.75)
                hill(w, h, base: 0.70, rise: 0.035, phase: 0.4, waves: 1.1)
                    .fill(LinearGradient(colors: dark ? [hex(0x5A5E88), hex(0x3C4670)] : [hex(0xC9D2E8), hex(0xB4C4E0)], startPoint: .top, endPoint: .bottom))
                    .blur(radius: 5)
                hill(w, h, base: 0.765, rise: 0.045, phase: 2.6, waves: 0.85)
                    .fill(LinearGradient(colors: dark ? [hex(0x47517E), hex(0x232F55)] : [hex(0xE4E7F3), hex(0xBFD0E8)], startPoint: .top, endPoint: .bottom))
                    .blur(radius: 2.5)
                hill(w, h, base: 0.86, rise: 0.05, phase: 4.4, waves: 0.7)
                    .fill(LinearGradient(colors: dark ? [hex(0x36426E), hex(0x111A35)] : [hex(0xFBF7F8), hex(0xCFDDF0)], startPoint: .top, endPoint: .bottom))
                    .blur(radius: 1)
            }
        }
    }
    private func hill(_ w: CGFloat, _ h: CGFloat, base: CGFloat, rise: CGFloat, phase: CGFloat, waves: CGFloat) -> Path {
        Path { p in
            p.move(to: CGPoint(x: -20, y: h + 20))
            for x in stride(from: CGFloat(-20), through: w + 20, by: 4) {
                p.addLine(to: CGPoint(x: x, y: h * (base + rise * sin(phase + waves * 2 * .pi * x / w * 0.8))))
            }
            p.addLine(to: CGPoint(x: w + 20, y: h + 20)); p.closeSubpath()
        }
    }
}
