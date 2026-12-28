// The look of "How cooked are you", in numbers (web/src/ui/habit-art.ts, and the scene of ui/HabitCard.svelte): the app's snow hill
// at night, five places along its top from "Closes less" to "Closes more", and the icon's snowflake standing on the school's own. The
// more easily a school closes, the larger the snowflake, the more snow falls and the bluer the night. The same in light and dark.
//
// Held to the site by the golden family habits. Nothing is drawn here: the kit's Hill/HabitScene.swift and Share/HabitDrawing.swift do.

import Foundation

public struct HabitLook: Equatable, Sendable {
    /// Where the school stands, as a share of the width.
    public let at: Double
    /// The snowflake's arm, as a share of the largest.
    let size: Double
    /// How many flakes fall.
    let falling: Int
    /// The night, from its top to the hill: on the page, and on the picture.
    public let night: [TokenColor]
    let sky: [TokenColor]
    /// The snowflake, and the light around it.
    public let flake: TokenColor
    public let glow: TokenColor

    /// By tier, 1 to 5.
    static let all: [HabitLook] = [
        HabitLook(0.19, 0.55, 0, [0x040507, 0x0B0F17], [0x030406, 0x0B1018]),
        HabitLook(0.345, 0.66, 10, [0x04070B, 0x0A1A29], [0x04070B, 0x0B2134]),
        HabitLook(0.5, 0.78, 22, [0x050B12, 0x0A263C], [0x050C14, 0x0C3452]),
        HabitLook(0.655, 0.89, 38, [0x061420, 0x0B3754], [0x07243A, 0x0F5F93], 0xBFE9FF, 0xA5E1FF),
        HabitLook(0.81, 1, 60, [0x08202F, 0x0D4C74], [0x0A5B95, 0x1791DC], 0xFFFFFF, 0xD8F2FF),
    ]

    private init(_ at: Double, _ size: Double, _ falling: Int, _ night: [UInt32], _ sky: [UInt32], _ flake: UInt32 = 0x7FD4FF, _ glow: UInt32 = 0x7FD4FF) {
        self.at = at
        self.size = size
        self.falling = falling
        self.night = night.map { TokenColor($0) }
        self.sky = sky.map { TokenColor($0) }
        self.flake = TokenColor(flake)
        self.glow = TokenColor(glow)
    }

    static func of(_ tier: Int) -> HabitLook {
        return element(all, tier - 1) ?? all[2]
    }

    /// The snow from the hill's top down, the app icon's own.
    public static let snow: [TokenColor] = [TokenColor(0xFFFFFF), TokenColor(0xF3F9FD), TokenColor(0xBDD9EE)]
    /// Words on the snow, the quiet ones, the school's own place, the four others, and the counts' words in the night.
    public static let big: TokenColor = TokenColor(0x0B1B2A)
    public static let small: TokenColor = TokenColor(0x3D566B)
    public static let own: TokenColor = TokenColor(0x0B84CC)
    public static let rest: TokenColor = TokenColor(0xA9C4D8)
    public static let quiet: TokenColor = TokenColor(0xA9B8C6)

    /// From the snowflake's tip to the hill under it, the band of night between its foot and the snow, and its reach to each side, for
    /// an arm of 1.
    static let stands: Double = (112.0 + 456) / 456
    static let gap: Double = 50.0 / 456
    static let reach: Double = 0.97

    /// The hill's height at `x`: its top in the middle, `drop` lower at both edges (`hillAt`).
    static func hill(_ x: Double, width: Double, crest: Double, drop: Double) -> Double {
        let way = 2 * x / width - 1
        return crest + drop * way * way
    }

    /// The snowflake's six arms as closed outlines around its middle, for an arm of `r` (`flakeArms`).
    static func arms(_ r: Double, x: Double, y: Double) -> [[NightSpot]] {
        return [0.0, 60, -60, 120, -120, 180].map { degrees in
            let turn = degrees * Double.pi / 180
            let across = cos(turn) * r / 456
            let down = sin(turn) * r / 456
            return (abs(degrees) > 90 ? CardMarkShapes.shortArm : CardMarkShapes.longArm).map { point in
                NightSpot(x: x + point.0 * across - point.1 * down, y: y + point.0 * down + point.1 * across)
            }
        }
    }

    /// The same snowfall every time (`snowfall`): places as shares of the sky, a size from 0 to 1.
    static func snowfall(_ count: Int) -> [(x: Double, y: Double, size: Double)] {
        var seed = 20_261
        func next() -> Double {
            seed = seed * 48_271 % 2_147_483_647
            return Double(seed) / 2_147_483_647
        }
        return (0 ..< count).map { at in
            let x = (0.37 + Double(at) * 0.618_034 + 0.05 * next()).truncatingRemainder(dividingBy: 1)
            let y = next()
            return (x: x, y: y, size: next())
        }
    }
}

/// One falling flake, in the scene's own points.
public struct HabitFlake: Equatable, Sendable {
    public let x: Double
    public let y: Double
    public let r: Double
    public let opacity: Double
}

/// One of the five places along the hill.
public struct HabitMark: Equatable, Sendable {
    public let x: Double
    public let y: Double
    public let r: Double
    /// The school's own.
    public let isOwn: Bool
}

/// The hill under the block's words, in units of a card 360 wide.
public struct HabitScenePlan: Equatable, Sendable {
    public static let width: Double = 360
    static let drop: Double = 13

    public let look: HabitLook
    let tier: Int
    /// The snowflake's arm and middle.
    public let arm: Double
    public let x: Double
    public let y: Double
    /// The hill's top in the middle, and the height of the whole.
    public let crest: Double
    public let height: Double
    public let snow: [HabitFlake]

    init(tier: Int) {
        let look = HabitLook.of(tier)
        self.look = look
        self.tier = tier
        let r = 58 * look.size
        let across = HabitScenePlan.width * look.at
        let way = 2 * look.at - 1
        // As low as this snowflake needs, and never so high that the night is a strip.
        let top = max(56, r * HabitLook.stands + 10 - HabitScenePlan.drop * way * way)
        let middle = HabitLook.hill(across, width: HabitScenePlan.width, crest: top, drop: HabitScenePlan.drop) - r * (HabitLook.stands - 1)
        arm = r
        x = across
        y = middle
        crest = top
        height = top + HabitScenePlan.drop + 16
        // Half the picture's snow, for a strip of night, and none on the snowflake.
        snow = HabitLook.snowfall(Int((Double(look.falling) * 0.6 + 0.5).rounded(.down))).compactMap { flake in
            let (left, down) = (flake.x * HabitScenePlan.width, flake.y * top)
            guard hypot(left - across, down - middle) > r * 1.1 else {
                return nil
            }
            return HabitFlake(x: left, y: down, r: 0.6 + flake.size * 1.1, opacity: (0.25 + flake.size * 0.5) * min(1, 0.15 + 1.6 * flake.y))
        }
    }

    /// The hill's edge, `lift` higher: where it starts and ends at both sides, and the point its curve bends to.
    public func edge(lift: Double = 0) -> (side: Double, bend: Double) {
        return (side: crest + HabitScenePlan.drop - lift, bend: crest - HabitScenePlan.drop - lift)
    }

    /// The snowflake stands this much over the snow.
    public var gap: Double {
        return HabitLook.gap * arm
    }

    public var arms: [[NightSpot]] {
        return HabitLook.arms(arm, x: x, y: y)
    }

    /// The five places along the hill, the school's own among them.
    public var marks: [HabitMark] {
        return HabitLook.all.enumerated().map { at, one in
            let across = one.at * HabitScenePlan.width
            let isOwn = at + 1 == tier
            return HabitMark(x: across, y: HabitLook.hill(across, width: HabitScenePlan.width, crest: crest, drop: HabitScenePlan.drop) + 13, r: isOwn ? 5.5 : 3, isOwn: isOwn)
        }
    }
}
