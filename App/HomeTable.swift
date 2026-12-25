// The Home Screen widgets at their true size, every state with its name under it, for a look without the Home Screen.
import SwiftUI

/// The widget as the Home Screen shows it: the system's size and corner, no margins.
struct HomeCell: View {
    let way: HomeWay
    let size: NightSize
    let state: String
    var body: some View {
        HomeInside(way: way, size: size, state: state)
            .frame(width: size.usual.width, height: size.usual.height)
            .background(HomeGround(way: way, size: size, state: state))
            .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
    }
}

struct HomeTable: View {
    let way: HomeWay
    let size: NightSize
    let page: Int
    var body: some View {
        let count = size == .small ? 8 : size == .medium ? 4 : 2
        let rows = Array(HomeState.all.dropFirst(page * count).prefix(count))
        let columns = Array(repeating: GridItem(.fixed(size.usual.width), spacing: 21), count: size == .small ? 2 : 1)
        ZStack(alignment: .top) {
            LinearGradient(colors: [hex(0x4F7BB0), hex(0x8FA6D0)], startPoint: .top, endPoint: .bottom)
            LazyVGrid(columns: columns, spacing: 12) {
                ForEach(rows) { row in
                    VStack(spacing: 5) {
                        HomeCell(way: way, size: size, state: row.id)
                        Text(verbatim: row.says).font(.system(size: 13, weight: .medium)).foregroundStyle(.white)
                    }
                }
            }
            .padding(.top, 62)
        }
    }
}

/// The words for the sheets in Apple's own font, black on white: one in each row of 36 points from 60 down.
struct Labels: View {
    static let rows = HomeState.all.map { $0.says } + ["Tinted", "Clear", "Dark wallpaper", "Light wallpaper", "Small", "Medium", "Large"]
    var body: some View {
        VStack(spacing: 0) {
            ForEach(Self.rows, id: \.self) { Text(verbatim: $0).font(.system(size: 20, weight: .medium)).foregroundStyle(.black).frame(width: 402, height: 36) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top).padding(.top, 60).background(.white)
    }
}
