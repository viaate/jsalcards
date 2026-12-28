// The app's own formats for My School (M1 4.2a, as the lead ruled): the day line, the
// district line and the season card as the approved draft 3 draws them. Each joins the
// site's own pieces (the weekday, a number, a short month and day, the grades) with the app
// words of Words/AppWords.swift, and nothing else: this file holds no text in quotes, and
// ios/tools/check-ios.mjs refuses one here (`appformat.literal`).
//
// Not public: no code outside SnowlightCore can name this table.

enum AppFormat {
    /// A calendar day as the draft's day line: "Tuesday, January 12". The weekday is the
    /// site's (`SiteFormat.weekday`), the month the app's table, the day the site's number.
    /// It throws where the site's weekday throws: for a text that is not a calendar day.
    static func dayLine(_ localDate: String) throws -> ShownText {
        let weekday = try SiteFormat.weekday(localDate)
        guard let parts = localDateParts(localDate),
              let month = element(AppWords.months, Int(parts.month) - 1) else {
            throw SiteRefusal()
        }
        let day = try SiteFormat.number(Double(parts.day))
        return joined([weekday, AppWords.dayComma, month, AppWords.space, day])
    }

    /// A public school's district and grades: "Synthetic District One · Grades 6–8".
    /// `grades` is the site's own (`SiteFormat.grades`). The space before them is a no-break one, so a line
    /// too long for its room breaks at the dot and never leaves "6–8" alone.
    static func districtLine(district: ShownText, grades: ShownText) -> ShownText {
        return joined([district, AppWords.dot, AppWords.grades, ShownText(SiteFormat.noBreakSpace), grades])
    }

    /// The counts of the season card: "2 closed · 1 delayed · 1 remote · 1 dismissed early ". Each count
    /// above 0, in the site's order, which leaves out a 0, joined by the dot. Remote and dismissed early
    /// are the season line's own words. Where a since follows, one space ends them, which the draft draws
    /// in the counts' own weight. It throws for a count the site's number refuses, and for no count
    /// above 0.
    static func seasonCounts(_ days: SeasonDays, beforeSince: Bool) throws -> ShownText {
        let counts: [(count: Int, word: ShownText)] = [
            (count: days.closed, word: AppWords.closed),
            (count: days.delayed, word: AppWords.delayed),
            (count: days.remote, word: SeasonWords.remote),
            (count: days.earlyDismissal, word: SeasonWords.dismissedEarly),
        ]
        var parts: [ShownText] = []
        for entry in counts where entry.count != 0 {
            let number = try SiteFormat.number(Double(entry.count))
            parts.append(joined([number, AppWords.space, entry.word]))
        }
        guard parts.isEmpty == false else {
            throw SiteRefusal()
        }
        let said = parts.map { $0.drawnString }.joined(separator: AppWords.dot.drawnString)
        return beforeSince ? ShownText(said + AppWords.space.drawnString) : ShownText(said)
    }

    /// In their place for a school with none, with the space before the since: "No closed, late or remote days found ".
    static let seasonNone = joined([AppWords.noDaysFound, AppWords.space])

    /// The counts of the card of the schools around: "11 closed · 3 delayed ", each status with its
    /// number, joined as `seasonCounts` and ended with its space. Remote and early are the season line's own words.
    /// It throws for a count the site's number refuses, and for no status at all.
    static func nearbyCounts(_ counts: [(status: StatusKey, count: Int)]) throws -> ShownText {
        var parts: [ShownText] = []
        for entry in counts {
            let word: ShownText
            switch entry.status {
            case .closed:
                word = AppWords.closed
            case .delayed:
                word = AppWords.delayed
            case .remote:
                word = SeasonWords.remote
            case .earlyDismissal:
                word = SeasonWords.dismissedEarly
            }
            parts.append(joined([try SiteFormat.number(Double(entry.count)), AppWords.space, word]))
        }
        guard parts.isEmpty == false else {
            throw SiteRefusal()
        }
        return ShownText(parts.map { $0.drawnString }.joined(separator: AppWords.dot.drawnString) + AppWords.space.drawnString)
    }

    /// The day counting began, as the season card says it: "since Oct 27". The day is the
    /// site's `monthDay`; it throws where that throws.
    static func seasonSince(_ since: String) throws -> ShownText {
        let day = try SiteFormat.monthDay(since)
        return joined([AppWords.since, AppWords.space, day])
    }

    /// What a status line says of itself after its headline, on the headline's own line, as the
    /// draft's saved-school row writes it (map-light.html:59, " · Posted 5:42 AM"): the dot, then
    /// each part with the site's dot between them; nil for no part.
    static func trailing(_ parts: [ShownText]) -> ShownText? {
        guard let said = SiteFormat.dotted(parts) else {
            return nil
        }
        return joined([AppWords.dot, said])
    }

    /// The live update time as the map's drawing writes it beside the day: "Live 6:55 AM"
    /// (map-full-light.html:52). It throws for a zone with no clock.
    static func liveTime(_ instant: Int64, zone: String) throws -> ShownText {
        let time = try SiteFormat.time(instant, zone: zone)
        return joined([SiteWords.navLive, AppWords.space, time])
    }

    /// Parts said on one line, the site's dot between them: "Not posted yet · Live · 5:50 AM"; nil for
    /// no part.
    static func oneLine(_ parts: [ShownText]) -> ShownText? {
        return SiteFormat.dotted(parts)
    }

    /// "10%+": where a step of the map's chances begins.
    static func atLeast(_ percent: Int) -> ShownText {
        return joined([(try? SiteFormat.number(Double(percent))) ?? ShownText(String()), AppWords.orMore])
    }

    /// Words set after others on one line, with the site's dot before them: " · Live 6:55 AM".
    static func afterDot(_ words: ShownText) -> ShownText {
        return joined([AppWords.dot, words])
    }

    /// Pieces of one sentence, a space between them: "Snow in Sampleton".
    static func oneAfterOther(_ pieces: [ShownText]) -> ShownText {
        return ShownText(pieces.map { $0.drawnString }.joined(separator: AppWords.space.drawnString))
    }

    /// Pieces of words, one after the other.
    private static func joined(_ pieces: [ShownText]) -> ShownText {
        var characters = String()
        for piece in pieces {
            characters += piece.drawnString
        }
        return ShownText(characters)
    }
}
