// Where the snow stands and how it lies: plain numbers, no drawing, so that it can be tried without a Mac.
// Every length is in the points of a widget 164.33 high; the views scale them to the size the phone gives.
import Foundation

enum Hill {
    static let height: CGFloat = 164.33
    /// The icon's arms stand 60 degrees apart, so the school's roof has the same slope: 30 degrees.
    static let slope: CGFloat = 0.577350269
    /// The peak of the school's roof over its door sill, before scaling.
    static let peak: CGFloat = 55 + 29 * slope

    /// What decides the picture. The chance is the app's own whole number.
    enum Mood: Equatable { case chance(Int), closed, delayed, off, old, waiting }

    struct Plan: Equatable {
        /// How far up the snow stands, 0 to 1. Only a chance is a gauge; the other states have one fixed height each.
        var share: CGFloat = 0
        var schoolX: CGFloat = 0, schoolY: CGFloat = 0, schoolScale: CGFloat = 0
        /// The snow's top at the left edge and at the school (smaller is higher).
        var left: CGFloat = 0, right: CGFloat = 0
        /// The snowflake: its arm and its center's height. It stands on the school's roof, and on the hill once the school is under.
        var arm: CGFloat = 0, flakeY: CGFloat = 0
        /// How thick the snow lies on the roofs, and on the number.
        var roofSnow: CGFloat = 0, wordSnow: CGFloat = 0
        /// The one big number or word: its size, where it starts, the line it stands on, and the most room it may take.
        var size: CGFloat = 0, x: CGFloat = 0, base: CGFloat = 0, room: CGFloat = 0
        var roofPeak: CGFloat { schoolY - Hill.peak * schoolScale }
        var schoolShows = true
    }

    static func plan(_ mood: Mood, wide: Bool) -> Plan {
        var p = Plan()
        let closed = mood == .closed, dead = mood == .off || mood == .old
        switch mood {
        // Under 8% the hill stays as it is: any lower and its edge would run through the words that stand on it.
        case .chance(let n): p.share = CGFloat(min(99, max(8, n))) / 100
        case .delayed: p.share = 0.5
        case .waiting, .off, .old: p.share = 0.08
        case .closed: p.share = 1
        }
        p.schoolX = wide ? 252 : 126; p.schoolY = wide ? 142 : 138; p.schoolScale = wide ? 1.04 : 0.58
        p.left = closed ? (wide ? 71 : 79) : 141 - (wide ? 84 : 78) * p.share
        p.right = closed ? (wide ? 66 : 70) : (wide ? 139 - 63 * p.share : 137 - 32 * p.share)
        p.arm = closed ? (wide ? 40 : 30) : (wide ? 27 : 17.5)
        p.schoolShows = !closed
        p.roofSnow = dead || closed ? 0 : (1.5 + p.share * 7) * p.schoolScale + 0.6
        p.flakeY = closed ? p.right - p.arm * 0.30 : p.roofPeak - min(p.roofSnow, 4) - p.arm * 0.42
        switch mood {
        case .chance(let n):
            p.size = wide ? 86 : 70; p.x = 13.5; p.base = wide ? 104 : 92; p.room = wide ? 190 : 134
            p.wordSnow = n < 5 ? 0 : 1.2 + p.share * 8.6
        case .closed: p.size = wide ? 64 : 42; p.x = 14.5; p.base = wide ? 127 : 118; p.room = wide ? 300 : 134
        case .delayed: p.size = wide ? 50 : 35; p.x = 14.5; p.base = wide ? 82 : 62; p.room = wide ? 200 : 134; p.wordSnow = wide ? 3.2 : 2.4
        case .off, .old, .waiting: p.size = wide ? 38 : 28; p.x = 15; p.base = wide ? 74 : 60; p.room = wide ? 200 : 134
        }
        return p
    }

    // MARK: Snow on every ledge

    /// One edge of a shape that faces up, from left to right, and the free air over it.
    struct Ledge { var points: [CGPoint]; var room: CGFloat }

    /// Finds the ledges in a mask (1 where there is ink; the first row is the top one), `px` pixels to a point.
    static func ledges(_ ink: [UInt8], width w: Int, height h: Int, px: CGFloat) -> [Ledge] {
        struct Live { var y: Int; var ledge: Ledge }
        struct Edge { let y: Int; let room: CGFloat; var used = false }
        var live: [Live] = [], done: [Ledge] = []
        for x in 0..<w {
            var edges: [Edge] = [], lastBottom = -1_000_000
            for y in 1..<max(1, h) {
                let above = ink[(y - 1) * w + x] != 0, here = ink[y * w + x] != 0
                if above, !here { lastBottom = y }
                if here, !above { edges.append(Edge(y: y, room: CGFloat(y - lastBottom) / px)) }
            }
            var next: [Live] = []
            for var one in live {
                var best: Int?
                // An edge goes on where the next column's is at most three pixels up or down: steeper than that, snow slides off.
                for i in edges.indices where !edges[i].used && abs(edges[i].y - one.y) <= 3 {
                    if best == nil || abs(edges[i].y - one.y) < abs(edges[best!].y - one.y) { best = i }
                }
                guard let i = best else { done.append(one.ledge); continue }
                edges[i].used = true
                one.y = edges[i].y
                one.ledge.points.append(CGPoint(x: CGFloat(x) / px, y: CGFloat(one.y) / px))
                one.ledge.room = min(one.ledge.room, edges[i].room)
                next.append(one)
            }
            for e in edges where !e.used {
                next.append(Live(y: e.y, ledge: Ledge(points: [CGPoint(x: CGFloat(x) / px, y: CGFloat(e.y) / px)], room: e.room)))
            }
            live = next
        }
        return (done + live.map(\.ledge)).filter { CGFloat($0.points.count) / px > 2.2 }
    }

    static func smooth(_ a: [CGFloat], _ r: Int) -> [CGFloat] {
        a.indices.map { i in
            let from = max(0, i - r), to = min(a.count - 1, i + r)
            return a[from...to].reduce(0, +) / CGFloat(to - from + 1)
        }
    }

    /// The soft pillow of snow lying on one ledge, as the corners of a closed shape that is drawn round.
    static func pillow(_ ledge: Ledge, thick: CGFloat, px: CGFloat, seed: CGFloat) -> [CGPoint] {
        let p = ledge.points, n = p.count, long = CGFloat(n) / px, one = Int(px.rounded())
        let y = smooth(p.map(\.y), Int((px * 0.7).rounded()))
        let top = min(thick, long * 0.5, ledge.room * 0.5)
        guard top > 0.6 else { return [] } // a hair of snow in a tight corner reads as a scratch
        let bend = min(long / 2, max(top * 1.15, 1))
        var t: [CGFloat] = p.indices.map { i in
            let end = min(CGFloat(i) + 0.5, CGFloat(n - i) - 0.5) / px
            let round = end >= bend ? 1 : (1 - pow(1 - end / bend, 2)).squareRoot()
            let a = max(0, i - one), b = min(n - 1, i + one)
            let steep = b > a ? (y[b] - y[a]) / (CGFloat(b - a) / px) : 0
            return top * round / (1 + pow(steep / 1.25, 2)) * (1 + 0.07 * sin(p[i].x * 0.24 + seed))
        }
        t = smooth(t, Int((px * 1.1).rounded()))
        let every = max(1, Int((px * 0.6).rounded())), over = min(0.8, top * 0.14)
        var up: [CGPoint] = [], down: [CGPoint] = [], i = 0
        while true {
            let k = min(i, n - 1), part = CGFloat(k) / CGFloat(max(1, n - 1)), x = p[k].x + (part - 0.5) * 2 * over
            up.append(CGPoint(x: x, y: y[k] - t[k]))
            down.append(CGPoint(x: x, y: y[k] + min(1.4, t[k] * 0.3) * (0.8 + 0.35 * sin(p[k].x * 0.34 + seed * 3)) + 0.2))
            if k == n - 1 { break }
            i += every
        }
        return up + down.reversed()
    }

    // MARK: Falling snow

    struct Dot { let x: CGFloat, y: CGFloat, r: CGFloat, light: Double }
    /// Always the same dots for the same seed, and none where the small line of words stands at the top.
    static func falling(width: CGFloat, count: Int, seed: Int) -> [Dot] {
        var s = seed
        func next() -> CGFloat { s = (s * 16807) % 2_147_483_647; return CGFloat(s) / 2_147_483_647 }
        return (0..<count).compactMap { _ in
            let k = next(), x = next() * width, y = next() * height
            return x < 170 && y < 32 ? nil : Dot(x: x, y: y, r: 0.45 + k * k * 1.25, light: 0.3 + Double(k) * 0.6)
        }
    }
}
