// A Home Screen around the widgets, with plain made-up apps.
import SwiftUI

enum Phone {
    static let small = CGSize(width: 162, height: 162), wide = CGSize(width: 344, height: 162)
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
    var body: some View {
        ZStack(alignment: .top) {
            Wallpaper(dark: Args.dark)
            VStack(spacing: 0) {
                named { HomeWidget(way: way, wide: true, face: face) }
                HStack(spacing: 20) {
                    named { HomeWidget(way: way, wide: false, face: face) }
                    VStack(spacing: 0) { row(0..<2, 162); row(2..<4, 162) }
                }
                .padding(.top, 12)
                row(4..<8, 344)
                row(8..<12, 344)
            }
            .frame(width: 344).padding(.top, 78)
            VStack(spacing: 14) {
                Spacer()
                HStack(spacing: 4) { Image(systemName: "magnifyingglass").font(.system(size: 11, weight: .semibold)); Text("Search").font(.system(size: 13, weight: .medium)) }
                    .foregroundStyle(.white).padding(.horizontal, 12).frame(height: 30).glassEffect(.regular, in: .capsule)
                HStack(spacing: 0) {
                    ForEach([5, 2, 9, 6], id: \.self) { i in
                        tile(Self.apps[i])
                        if i != 6 { Spacer(minLength: 0) }
                    }
                }
                .padding(.horizontal, 17).frame(width: 374, height: 96).glassEffect(.regular, in: .rect(cornerRadius: 40))
            }
            .padding(.bottom, 14)
        }
    }
    private func named<V: View>(@ViewBuilder _ v: () -> V) -> some View {
        VStack(spacing: 5) { v(); Text("Snowlight").font(.system(size: 12, weight: .medium)).foregroundStyle(.white).frame(height: 15) }
    }
    private func tile(_ a: (String, String, UInt32, UInt32)) -> some View {
        Image(systemName: a.1).font(.system(size: 27, weight: .semibold)).foregroundStyle(.white)
            .frame(width: 64, height: 64)
            .background(LinearGradient(colors: [hex(a.2), hex(a.3)], startPoint: .top, endPoint: .bottom))
            .clipShape(RoundedRectangle(cornerRadius: 17, style: .continuous))
    }
    private func row(_ r: Range<Int>, _ width: CGFloat) -> some View {
        HStack(spacing: 0) {
            ForEach(Array(r), id: \.self) { i in
                VStack(spacing: 5) {
                    tile(Self.apps[i])
                    Text(Self.apps[i].0).font(.system(size: 12, weight: .medium)).foregroundStyle(.white).lineLimit(1).fixedSize().frame(width: 64, height: 15)
                }
                if i != r.upperBound - 1 { Spacer(minLength: 0) }
            }
        }
        .frame(width: width - 4, height: 98, alignment: .top)
    }
}
