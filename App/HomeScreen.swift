// A Home Screen around the widgets, with plain made-up apps.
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
            .background(HomeGround(way: way, wide: wide, face: face))
            .clipShape(RoundedRectangle(cornerRadius: Phone.corner, style: .continuous))
    }
}

struct HomeScreen: View {
    let face = Args.face
    var way: HomeWay { [4: .ring, 5: .color, 6: .map][Args.way] ?? .ring }
    static let apps: [(String, String, UInt32, UInt32)] = [
        ("Homework", "pencil", 0xFFB340, 0xFF8A1F), ("Bus", "bus.fill", 0xFFE066, 0xF7C325),
        ("Lunch", "fork.knife", 0x7BD88F, 0x34B36A), ("Piano", "pianokeys", 0x4B4F5C, 0x23252C),
        ("Soccer", "figure.run", 0x6BC5FF, 0x2F8BF0), ("Books", "book.fill", 0xFF8E8E, 0xE8505B),
        ("Chess", "crown.fill", 0xC7A6FF, 0x8A63E8), ("Plants", "leaf.fill", 0xA8E6A1, 0x55B85A),
        ("Skating", "snowflake", 0xBFE8FF, 0x6DBDEB), ("Drums", "music.note", 0xFF9BC4, 0xE85A97),
        ("Puzzle", "puzzlepiece.fill", 0x8FE3DA, 0x2FAFA3), ("Camp", "tent.fill", 0xD8B48A, 0xA97B4C),
    ]
    // The simulator's own places: columns every 92.6, rows every 100.33, icons 64, the first at 30 and 90.
    // A widget's top and bottom stand level with the icons beside it.
    static let left: CGFloat = 30.2, top: CGFloat = 90, stepX: CGFloat = 92.57, stepY: CGFloat = 100.33
    var body: some View {
        ZStack(alignment: .topLeading) {
            Wallpaper(dark: Args.dark)
            StatusLine(time: face.clock)
            HomeWidget(way: way, wide: true, face: face).offset(x: 26.17, y: Self.top)
            label("Snowlight", 201, Self.top + Phone.wide.height)
            HomeWidget(way: way, wide: false, face: face).offset(x: 26.17, y: Self.top + 2 * Self.stepY)
            label("Snowlight", 26.17 + Phone.small.width / 2, Self.top + 2 * Self.stepY + Phone.small.height)
            ForEach(Self.apps.indices, id: \.self) { i in
                let c = i < 4 ? i % 2 + 2 : i % 4, r = i < 4 ? i / 2 + 2 : i / 4 + 3
                let x = Self.left + CGFloat(c) * Self.stepX, y = Self.top + CGFloat(r) * Self.stepY
                tile(Self.apps[i]).offset(x: x, y: y)
                label(Self.apps[i].0, x + 32, y + 64)
            }
            HStack(spacing: 4) { Image(systemName: "magnifyingglass").font(.system(size: 11, weight: .semibold)); Text("Search").font(.system(size: 13, weight: .medium)) }
                .foregroundStyle(.white).frame(width: 78, height: 30).glassEffect(.clear, in: .capsule).environment(\.colorScheme, .dark)
                .position(x: 201, y: 718.7)
            Color.clear.frame(width: 366, height: 102).glassEffect(.regular, in: .rect(cornerRadius: 38)).position(x: 201, y: 807)
            ForEach(Array([5, 2, 9, 6].enumerated()), id: \.offset) { c, i in
                tile(Self.apps[i]).offset(x: Self.left + CGFloat(c) * Self.stepX, y: 775)
            }
        }
    }
    private func label(_ s: String, _ x: CGFloat, _ y: CGFloat) -> some View {
        Text(s).font(.system(size: 12, weight: .medium)).foregroundStyle(.white).shadow(color: .black.opacity(0.3), radius: 2, y: 0.5)
            .fixedSize().position(x: x, y: y + 12)
    }
    private func tile(_ a: (String, String, UInt32, UInt32)) -> some View {
        Image(systemName: a.1).font(.system(size: 27, weight: .semibold)).foregroundStyle(.white)
            .frame(width: 64, height: 64)
            .background(LinearGradient(colors: [hex(a.2), hex(a.3)], startPoint: .top, endPoint: .bottom))
            .clipShape(RoundedRectangle(cornerRadius: 17, style: .continuous))
    }
}
