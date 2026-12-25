// The colors of the look "Snow hill" (ios/Widget/HillViews.swift): the site's own share cards', and the app icon's black night
// where nothing is on. One look, day and night: the sky says what is so, not the phone's setting.

/// One state's colors.
public struct HillInk: Equatable, Sendable {
    /// The sky, from its top to the hill.
    public let sky: [TokenColor]
    /// The snowflake where it is not lit, and its light from its top to its foot.
    public let dim: TokenColor
    public let light: [TokenColor]
    /// The snow, from the hill's top to the widget's end.
    public let snow: [TokenColor]
    /// The big word in the sky and the school's name there; the big word in the snow and the small lines there.
    public let big: TokenColor
    public let name: TokenColor
    public let ink: TokenColor
    public let small: TokenColor

    /// The icon's own snow.
    private static let white: [TokenColor] = [TokenColor(0xFFFFFF), TokenColor(0xF3F9FD), TokenColor(0xBDD9EE)]
    private static let night: [TokenColor] = [TokenColor(0x04060A), TokenColor(0x0B0F17)]
    /// What the lit snowflake lays on the snow at its foot.
    public static let glow: TokenColor = TokenColor(0x36C9B3)

    public static func of(_ light: Night.Light) -> HillInk {
        switch light {
        case .chance:
            return HillInk(
                sky: [TokenColor(0x0E2E2C), TokenColor(0x143F3C)], dim: TokenColor(0x245F59), light: [TokenColor(0x5FE3CC), TokenColor(0x45D4BD)], snow: white,
                big: TokenColor(0x5FE3CC), name: TokenColor(0xB4D6D1), ink: TokenColor(0x143F3C), small: TokenColor(0x143F3C)
            )
        case .posted(.closed, isNew: true):
            return HillInk(
                sky: [TokenColor(0x1184CE), TokenColor(0x1791DC)], dim: TokenColor(0x0D80CA), light: [TokenColor(0xFFFFFF), TokenColor(0xFFFFFF)], snow: white,
                big: TokenColor(0xFFFFFF), name: TokenColor(0xFFFFFF), ink: TokenColor(0x0B84CC), small: TokenColor(0x095A92)
            )
        case .posted(.closed, isNew: false):
            return outline(TokenColor(0x7FD4FF), dim: TokenColor(0x18242E), name: TokenColor(0xB9C3CF), ink: TokenColor(0x0A74B8), small: TokenColor(0x095A92))
        case .posted(.delayed, isNew: _):
            return outline(TokenColor(0xF6B84A), dim: TokenColor(0x2A2620), name: TokenColor(0xC9C2B4), ink: TokenColor(0x9A6200), small: TokenColor(0x764A00))
        case .posted(.remote, isNew: _):
            return outline(TokenColor(0xB79CFF), dim: TokenColor(0x25212F), name: TokenColor(0xC3BED0), ink: TokenColor(0x6A4AD8), small: TokenColor(0x5539B8))
        case .posted(.earlyDismissal, isNew: _):
            return outline(TokenColor(0x5AD497), dim: TokenColor(0x1B2A23), name: TokenColor(0xB8CCC1), ink: TokenColor(0x0F7A49), small: TokenColor(0x0C653C))
        case .plain, .pick:
            return HillInk(
                sky: night, dim: TokenColor(0x2F5872), light: [TokenColor(0x7FD4FF), TokenColor(0x7FD4FF)], snow: white,
                big: TokenColor(0xFFFFFF), name: TokenColor(0xB9C3CF), ink: TokenColor(0x1D2A38), small: TokenColor(0x1D2A38)
            )
        case .out:
            return HillInk(
                sky: [TokenColor(0x0B0C0F), TokenColor(0x15161A)], dim: TokenColor(0x34363E), light: [TokenColor(0xA8ABB5), TokenColor(0xA8ABB5)],
                snow: [TokenColor(0xB4B7C0), TokenColor(0xA6A9B2), TokenColor(0x868993)],
                big: TokenColor(0xD5D8E0), name: TokenColor(0xA8ABB5), ink: TokenColor(0x1B1C21), small: TokenColor(0x1B1C21)
            )
        }
    }

    /// The night with the snowflake's outline in a status's own color: only a closing fills it.
    private static func outline(_ color: TokenColor, dim: TokenColor, name: TokenColor, ink: TokenColor, small: TokenColor) -> HillInk {
        return HillInk(sky: night, dim: dim, light: [color, color], snow: white, big: color, name: name, ink: ink, small: small)
    }
}

extension HillInk {
    /// These colors on their way to others, as the sky of a chance turns into a closing's: 0 for these, 1 for those.
    public func turned(to other: HillInk, _ part: Double) -> HillInk {
        func each(_ one: [TokenColor], _ two: [TokenColor]) -> [TokenColor] {
            return zip(one, two).map { $0.turned(to: $1, part) }
        }
        return HillInk(
            sky: each(sky, other.sky), dim: dim.turned(to: other.dim, part), light: each(light, other.light), snow: each(snow, other.snow),
            big: big.turned(to: other.big, part), name: name.turned(to: other.name, part), ink: ink.turned(to: other.ink, part), small: small.turned(to: other.small, part)
        )
    }
}

extension TokenColor {
    /// This color on its way to another.
    public func turned(to other: TokenColor, _ part: Double) -> TokenColor {
        let way = min(1, max(0, part))
        func between(_ one: Int, _ two: Int) -> UInt32 {
            return UInt32((Double(one) + Double(two - one) * way).rounded())
        }
        let value = between(red, other.red) << 16 | between(green, other.green) << 8 | between(blue, other.blue)
        return TokenColor(value, alpha: Int(between(alpha, other.alpha)))
    }
}
