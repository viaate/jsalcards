// Every state of one Lock Screen way at its true size, on the wallpaper, each with its state's name under it.
import SwiftUI

struct Cells: View {
    static let names = ["s41": "41% tomorrow", "s72": "72% tomorrow", "closed-today": "Closed today", "closed-tomorrow": "Closed tomorrow",
                        "delayed": "Delayed start", "waiting": "Morning, nothing posted", "no-school": "No school that day", "old": "Can’t reach it, old data", "long-name": "Longest name, 38 letters"]
    struct Cell { let face: Face; let frame: CGRect }
    var way: Int { Args.way }
    var size: CGSize { way == 1 ? CGSize(width: Lock.circle, height: Lock.circle) : Lock.wide }
    let columns = 2
    var cells: [Cell] {
        let gapX: CGFloat = way == 1 ? 124 : 36, stepY = size.height + 40
        let left = (402 - CGFloat(columns) * size.width - CGFloat(columns - 1) * gapX) / 2
        return Face.all.enumerated().map { i, f in
            Cell(face: f, frame: CGRect(x: left + CGFloat(i % columns) * (size.width + gapX), y: 68 + CGFloat(i / columns) * stepY,
                                        width: size.width, height: size.height))
        }
    }
    var body: some View {
        ZStack(alignment: .topLeading) {
            if Look.measuring { Color.black } else {
                LinearGradient(colors: Args.dark ? [hex(0x16233F), hex(0x31406A)] : [hex(0x3E6BA3), hex(0x6F93C4)], startPoint: .top, endPoint: .bottom)
            }
            ForEach(cells.indices, id: \.self) { i in
                let c = cells[i]
                one(c.face).frame(width: c.frame.width, height: c.frame.height).offset(x: c.frame.minX, y: c.frame.minY)
                if !Look.measuring {
                    Text(Self.names[c.face.id] ?? "").font(.system(size: 13, weight: .medium)).foregroundStyle(.white)
                        .fixedSize().frame(width: c.frame.width, height: 16).offset(x: c.frame.minX, y: c.frame.maxY + 5)
                }
            }
        }
        .statusBarHidden()
        .onAppear {
            Facts.cells = cells.map { ["state": $0.face.id, "x": $0.frame.minX, "y": $0.frame.minY, "w": $0.frame.width, "h": $0.frame.height] }
        }
    }
    @ViewBuilder func one(_ f: Face) -> some View {
        if way == 1 { RoundLock(face: f) } else { WideLock(face: f) }
    }
}
