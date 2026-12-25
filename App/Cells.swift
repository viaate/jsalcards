// Every state of one way at its true size, on the wallpaper, each with its state's name under it.
import SwiftUI

struct Cells: View {
    static let names = ["s41": "41% tomorrow", "s72": "72% tomorrow", "closed-today": "Closed today", "closed-tomorrow": "Closed tomorrow",
                        "delayed": "Delayed start", "no-school": "No school that day", "old": "Can’t reach it, old data", "long-name": "Longest name, 38 letters"]
    struct Cell { let face: Face; let frame: CGRect }
    var way: Int { Args.way }
    var home: HomeWay { [4: .ring, 5: .color, 6: .map][way] ?? .ring }
    var size: CGSize {
        switch way {
        case 1: return CGSize(width: Lock.circle, height: Lock.circle)
        case 2: return Lock.wide
        case 3: return CGSize(width: Lock.circle + Lock.gap + Lock.wide.width, height: Lock.circle)
        case 7: return CGSize(width: 342, height: 36)
        default: return Args.wide ? Phone.wide : Phone.small
        }
    }
    var columns: Int { way == 1 || way == 2 || (way < 7 && way > 3 && !Args.wide) ? 2 : 1 }
    var cells: [Cell] {
        var faces = Face.all
        if way > 3 && way < 7 && Args.wide { faces = Array(faces[(Args.page * 4)..<(Args.page * 4 + 4)]) }
        let gapX: CGFloat = way == 1 ? 124 : way == 2 ? 36 : 21, stepY = size.height + (way < 4 ? 40 : 30)
        let left = (402 - CGFloat(columns) * size.width - CGFloat(columns - 1) * gapX) / 2
        return faces.enumerated().map { i, f in
            Cell(face: f, frame: CGRect(x: left + CGFloat(i % columns) * (size.width + gapX), y: 68 + CGFloat(i / columns) * stepY,
                                        width: size.width, height: size.height))
        }
    }
    var body: some View {
        ZStack(alignment: .topLeading) {
            if Look.measuring { Color.black } else if way < 4 || way == 7 {
                LinearGradient(colors: Args.dark ? [hex(0x16233F), hex(0x31406A)] : [hex(0x3E6BA3), hex(0x6F93C4)], startPoint: .top, endPoint: .bottom)
            } else {
                LinearGradient(colors: Args.dark ? [hex(0x16233F), hex(0x31406A)] : [hex(0x4F7BB0), hex(0x8FA6D0)], startPoint: .top, endPoint: .bottom)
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
        switch way {
        case 1: RoundLock(face: f)
        case 2: WideLock(face: f)
        case 3: HStack(spacing: Lock.gap) { RoundLock(face: f); WhyLock(face: f) }
        case 7: HStack(spacing: 8) { Text(f.lockShort); LineLock(face: f).labelStyle(TightLabel()) }
            .font(.system(size: 22, weight: .semibold)).foregroundStyle(Look.ink(.white)).lineLimit(1).fixedSize()
        default: HomeWidget(way: home, wide: Args.wide, face: f)
        }
    }
}
