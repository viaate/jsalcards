// A plain Home Screen around the widgets, with blank icons, for the looks the simulator's own screen is not shot in.
import SwiftUI

enum Phone {
    /// What the system gives on this phone, written down by our widget.
    static let small = CGSize(width: 164.33, height: 164.33), wide = CGSize(width: 349.67, height: 164.33)
    static let corner: CGFloat = 28
}

/// A Home Screen widget at its true size, with the system's 16 point margins and corner.
struct HomeWidget: View {
    let way: HomeWay
    let wide: Bool
    let face: Face
    var body: some View {
        let size = wide ? Phone.wide : Phone.small
        HomeInside(way: way, wide: wide, face: face).padding(16)
            .frame(width: size.width, height: size.height)
            .background(HomeGround(way: way, face: face))
            .clipShape(RoundedRectangle(cornerRadius: Phone.corner, style: .continuous))
    }
}

struct HomeScreen: View {
    let face = Args.face
    var way: HomeWay { [4: .ring, 5: .color, 6: .map][Args.way] ?? .ring }
    // The simulator's own places: columns every 92.6, rows every 100.33, icons 64, the first at 30 and 90.
    static let left: CGFloat = 30.2, top: CGFloat = 90, stepX: CGFloat = 92.57, stepY: CGFloat = 100.33
    var body: some View {
        let wideRows = way == .color ? 0 : 2, smallRows = way == .map ? 0 : 2
        ZStack(alignment: .topLeading) {
            Wallpaper(dark: Args.dark)
            StatusLine(time: face.clock)
            if wideRows > 0 {
                HomeWidget(way: way, wide: true, face: face).offset(x: 26.17, y: Self.top)
                label("Snowlight", 201, Self.top + Phone.wide.height)
            }
            if smallRows > 0 {
                let y = Self.top + CGFloat(wideRows) * Self.stepY
                HomeWidget(way: way, wide: false, face: face).offset(x: 26.17, y: y)
                label("Snowlight", 26.17 + Phone.small.width / 2, y + Phone.small.height)
            }
            ForEach(wideRows..<6, id: \.self) { r in
                ForEach(0..<4, id: \.self) { c in
                    if !(r < wideRows + smallRows && c < 2) {
                        blank.offset(x: Self.left + CGFloat(c) * Self.stepX, y: Self.top + CGFloat(r) * Self.stepY)
                    }
                }
            }
            Color.clear.frame(width: 366, height: 102).glassEffect(.regular, in: .rect(cornerRadius: 38)).position(x: 201, y: 807)
            ForEach(0..<4, id: \.self) { c in blank.offset(x: Self.left + CGFloat(c) * Self.stepX, y: 775) }
        }
    }
    private var blank: some View {
        RoundedRectangle(cornerRadius: 17, style: .continuous).fill(.white.opacity(0.22)).frame(width: 64, height: 64)
    }
    private func label(_ s: String, _ x: CGFloat, _ y: CGFloat) -> some View {
        Text(s).font(.system(size: 12, weight: .medium)).foregroundStyle(.white).shadow(color: .black.opacity(0.3), radius: 2, y: 0.5)
            .fixedSize().position(x: x, y: y + 12)
    }
}
