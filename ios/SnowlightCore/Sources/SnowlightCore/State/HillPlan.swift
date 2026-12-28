import Foundation

// The measures of the look "Snow hill" (ios/Widget/HillViews.swift), in points of an iPhone 17 Pro: where the snowflake
// stands on the hill, how far up it is lit, and where each line of words stands. Another phone's are larger or smaller together.
//
// The snowflake is the app's own icon's, by the icon's own points (web/scripts/logo/icon.svg).

public struct HillPlan: Sendable {
    /// Where words stand: how large, how high their baseline, and how wide they may be.
    public struct Line: Sendable {
        public let size: Double
        public let at: Double
        public let room: Double
    }

    public let height: Double
    public let width: Double
    /// Where the snowflake stands, its foot's height, and how large it is, to one point of the icon's.
    public let middle: Double
    public let foot: Double
    public let scale: Double
    /// The hill's top. It falls by `drop` within `left` and `right` of the snowflake.
    public let crest: Double
    let drop: Double
    let left: Double
    let right: Double
    /// How wide the line of a snowflake that is only an outline is; it is cut along its own edge, so half of this shows.
    public let edge: Double
    /// The number, or the word, in the snow; on the medium one in the sky.
    public let isInSnow: Bool
    public let number: Line
    public let word: Line
    /// The lines under it, or the one line where there is no second.
    public let first: Line
    public let second: Line?
    public let only: Line
    /// On the small one, words too long for its one line stand in two, and the big word is smaller over them.
    public let two: (word: Line, first: Line, second: Line)?
    /// Smaller than this, in points of the phone, nobody reads a line: then it is set in two.
    public static let least: Double = 10.4
    /// A few plain words in the sky are lower than "Closed", so they come to where the snowflake is widest: they end this much earlier.
    public static let earlier: Double = 9
    /// The day beside the small one's number.
    public let day: Double
    /// The school's name in the sky; none on the small one.
    public let name: Line?

    /// The snowflake from its foot to its top, in points of the icon, and from its middle to its foot.
    static let tall: Double = 518
    static let below: Double = 62
    /// One long arm and one short one, from the snowflake's middle up, across and up by turns; the short ones point down.
    static let long: [Double] = [
        -40, 0, -40, -262, -134, -316.3, -134, -396.3, -40, -342, -40, -432.9, 0, -456, 40, -432.9, 40, -342, 134, -396.3, 134, -316.3, 40, -262, 40, 0,
    ]
    static let short: [Double] = [-40, 0, -40, -146.9, 0, -170, 40, -146.9, 40, 0]

    /// `width` is the widget's, in the plan's points, and `side` the margin at its left and right.
    public init(_ size: NightSize, width: Double, side: Double) {
        let room = width - 2 * side
        self.width = width
        switch size {
        case .small:
            height = 164.33
            middle = width / 2
            foot = 79
            scale = 0.1265
            crest = 84.5
            drop = 10
            left = width / 2
            right = width / 2
            edge = 4
            isInSnow = true
            number = Line(size: 50, at: 131.5, room: room)
            word = Line(size: 41, at: 131.5, room: room)
            first = Line(size: 12, at: 149, room: room)
            second = nil
            only = first
            two = (word: Line(size: 32, at: 117.2, room: room), first: Line(size: 11.5, at: 135.8, room: room), second: Line(size: 11.5, at: 150.5, room: room))
            day = 12.5
            name = nil
        case .medium:
            height = 164.33
            middle = width - 84
            foot = 109
            scale = 0.168
            crest = 115
            drop = 9.5
            left = 250
            right = 84
            edge = 4.6
            isInSnow = false
            number = Line(size: 88, at: 101, room: 176)
            word = Line(size: 56, at: 87, room: width - 156 - side)
            first = Line(size: 14, at: 147.3, room: room)
            second = nil
            only = first
            two = nil
            day = 0
            name = Line(size: 13, at: 27, room: 212)
        case .large:
            height = 365
            middle = width / 2
            foot = 210
            scale = 0.32
            crest = 219.5
            drop = 19
            left = width / 2
            right = width / 2
            edge = 7
            isInSnow = true
            number = Line(size: 90, at: 305, room: room)
            word = Line(size: 76, at: 301, room: room)
            first = Line(size: 18, at: 328, room: room)
            second = Line(size: 14, at: 348, room: room)
            only = Line(size: 18, at: 332, room: room)
            two = nil
            day = 0
            name = Line(size: 15, at: 31, room: room)
        }
    }

    /// The hill's height at this place.
    public func hill(at x: Double) -> Double {
        let way = (x - middle) / (x < middle ? left : right)
        return crest + drop * way * way
    }

    /// The snowflake's one outline, clockwise: three long arms up and three short ones under them, whose foot is cut along the hill with
    /// the icon's own gap.
    public var flake: [NightSpot] {
        // Two neighbors' edges meet where both are half an arm's width from their middles.
        let meet = HillPlan.long[0] / tan(Double.pi / 6)
        var whole: [NightSpot] = []
        for turn in stride(from: 0.0, to: 360, by: 60) {
            let arm = turn > 90 && turn < 270 ? HillPlan.short : HillPlan.long
            let angle = turn * Double.pi / 180
            let points = [HillPlan.long[0], meet] + arm[2 ..< arm.count - 2]
            for at in stride(from: 0, to: points.count, by: 2) {
                let (x, y) = (points[at] * scale, points[at + 1] * scale)
                whole.append(NightSpot(x: middle + x * cos(angle) - y * sin(angle), y: foot - HillPlan.below * scale + x * sin(angle) + y * cos(angle)))
            }
        }
        func over(_ spot: NightSpot) -> Double {
            return hill(at: spot.x) - (crest - foot) - spot.y
        }
        var cut: [NightSpot] = []
        var left: NightSpot?
        for (at, spot) in whole.enumerated() {
            let next = whole[(at + 1) % whole.count]
            if over(spot) >= 0 {
                cut.append(spot)
            }
            guard (over(spot) >= 0) != (over(next) >= 0) else {
                continue
            }
            // Where this edge meets the hill's line.
            let part = over(spot) / (over(spot) - over(next))
            let edge = NightSpot(x: spot.x + (next.x - spot.x) * part, y: spot.y + (next.y - spot.y) * part)
            if let from = left {
                for step in 1 ..< 12 {
                    let x = from.x + (edge.x - from.x) * Double(step) / 12
                    cut.append(NightSpot(x: x, y: hill(at: x) - (crest - foot)))
                }
                left = nil
            } else {
                left = edge
            }
            cut.append(edge)
        }
        return cut
    }

    /// The snowflake's top, and how high up it is lit: past its top for a whole one, at its foot for none.
    public var top: Double {
        return foot - HillPlan.tall * scale
    }

    /// How far from its foot the light of a lit one falls on the snow.
    public var glow: Double {
        return 368 * scale
    }

    /// How large a word may be, to "Closed": the other posted ones and the plain ones are quieter.
    public static func share(of light: Night.Light) -> Double {
        guard case .posted(let status, isNew: _) = light else {
            return 0.65
        }
        return status == StatusKey.closed ? 1 : 0.86
    }

    /// A high chance leaves enough of the top dark to be seen: only a closing looks whole.
    public func level(_ share: Double) -> Double {
        return share >= 1 ? -height : max(top + (3 + 16 * scale), foot - HillPlan.tall * scale * share)
    }
}
