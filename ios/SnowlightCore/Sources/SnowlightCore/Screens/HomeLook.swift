import Foundation

// The three looks of the Home Screen's widget. Each says the very same of a school, by the same face (Screens/Night.swift):
//
//   - the night map, `Night` as it is;
//   - the snow hill, the app's icon come to life: its snowflake fills with light from the snow up, as far as the chance, and is
//     whole for a posted closing alone;
//   - light beams, the night map seen from low over the ground: a light stands over the school, as high as the chance, and
//     without an end for a posted closing alone.
//
// This file says how the other two set the night map's lines.

/// A look, in the order of the gallery and of the widget's editor.
public enum HomeLook: CaseIterable, Sendable {
    case night
    case hill
    case beams

    public var name: ShownText {
        return LookLines.name(self)
    }

    /// The look a line of the widget's editor means, which is its name; nil for any other words.
    public static func chosen(_ line: Data) -> HomeLook? {
        return allCases.first { $0.name.drawnString == String(decoding: line, as: UTF8.self) }
    }

    /// What the gallery says of it.
    public var about: ShownText {
        return LookLines.about(self)
    }

    /// What the widget's editor asks for.
    public static var what: ShownText {
        return AppWords.homeLook
    }
}

extension Night {
    /// How much of the snowflake is lit, or of the way up the light stands: all of it for a posted closing alone. The surest chance is
    /// 0.95 (Words/NightLines.swift).
    public var share: Double {
        switch light {
        case .chance(let part):
            return part
        case .posted(.closed, isNew: true):
            return 1
        case .posted, .plain, .out, .pick:
            return 0
        }
    }

    /// The day beside a number, on the small hill.
    public var day: ShownText? {
        return sign == nil ? nil : small.second.first
    }

    /// The one line in the hill's snow, in its forms, the longest first.
    public func foot(isWide: Bool) -> [ShownText] {
        return LookLines.foot(self, isWide: isWide)
    }

    /// The two lines under the word of the light beams: on the medium one how many are closed is not said, for that is
    /// seen from above. The first of them has the day in every look.
    public func beamLines(_ size: NightSize) -> Lines {
        return size == .small || (size == .medium && count != nil) ? small : wide
    }
}
