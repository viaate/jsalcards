// The words of the Home Screen widget's three looks: their names and what the gallery says of each, and the night map's own
// lines (Words/NightLines.swift) as the other two set them. No state has a word of its own here.
//
// Not public: no code outside SnowlightCore can name this table.

enum LookLines {
    static func name(_ look: HomeLook) -> ShownText {
        switch look {
        case .night:
            return AppWords.nightMap
        case .hill:
            return AppWords.snowHill
        case .beams:
            return AppWords.lightBeams
        }
    }

    /// The night map's own line; and one for each of the other two, with whose map it is where one is shown.
    static func about(_ look: HomeLook) -> ShownText {
        switch look {
        case .night:
            return NightLines.about
        case .hill:
            return AppWords.hillAbout
        case .beams:
            return ShownText([AppWords.beamsAbout, AppWords.map, MapWords.credit.openStreetMap].map { $0.drawnString }.joined(separator: AppWords.space.drawnString) + AppWords.callItStop.drawnString)
        }
    }

    /// The one line in the snow: "Chance of no school", with the day where that has no place of its own beside the number, "Chance of
    /// no school tomorrow"; "Today · Posted 5:42 AM". The longest form first.
    static func foot(_ night: Night, isWide: Bool) -> [ShownText] {
        let small = night.small
        guard night.sign == nil else {
            guard isWide, let day = small.second.first else {
                return small.first
            }
            return small.first.map { spaced($0, inside(day)) }
        }
        let first = small.first.first
        // The wide one has room for the longer way to say it.
        let second = isWide && night.count == nil ? night.wide.second + small.second : small.second
        let whole = second.map { SiteFormat.dotted([first, $0].compactMap { $0 }) }
        return (whole.isEmpty ? small.first : whole).compactMap { $0 }
    }

    /// "tomorrow", inside a line; the name of a day stays as it is.
    private static func inside(_ day: ShownText) -> ShownText {
        return [AppWords.today, AppWords.tomorrow].first { $0.drawnString == day.drawnString.lowercased() } ?? day
    }

    private static func spaced(_ words: ShownText...) -> ShownText {
        return ShownText(words.map { $0.drawnString }.joined(separator: AppWords.space.drawnString))
    }
}
