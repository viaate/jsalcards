// The words of the storm card (Screens/StormFace.swift): the app's own and the site's, joined.
//
// Not public: no code outside SnowlightCore can name this table.

enum StormLines {
    static let evening = AppWords.stormEvening
    static let midnight = AppWords.stormMidnight
    static let now = AppWords.stormNow
    static let call = AppWords.stormCall
    static let nearby = AppWords.stormNearby

    /// The status the sender's word for a call means; nil for open, for nothing posted, and for a word of a newer sender.
    static func status(_ call: String?) -> ClosingStatus? {
        switch call {
        case "closed":
            return .closed
        case "delayed":
            return .delayed
        case "remote":
            return .remote
        case "early_dismissal":
            return .earlyDismissal
        default:
            return nil
        }
    }

    /// "no school", after the number.
    static var meaning: ShownText {
        return lowered(AppWords.noSchool)
    }

    /// The school's name as the sender has it.
    static func name(_ said: String) -> ShownText {
        return PickLines.kept(said) ?? AppWords.yourSchool
    }

    /// "5:47 AM", on the school's clock; nil for a time or a zone that is none.
    static func time(_ seconds: Int64, zone: String) -> ShownText? {
        guard seconds > 0, seconds < 100_000_000_000 else {
            return nil
        }
        return try? SiteFormat.time(seconds * 1000, zone: zone)
    }

    /// "Storm morning · 5:47 AM".
    static func morning(at time: ShownText?) -> ShownText {
        return SiteFormat.dotted([AppWords.stormMorning] + [time].compactMap { $0 }) ?? AppWords.stormMorning
    }

    /// "No update since 5:47 AM".
    static func old(since time: ShownText?) -> ShownText {
        return time.map { spaced([AppWords.noUpdate, AppWords.since, $0]) } ?? AppWords.noUpdate
    }

    /// "88"; nil for a number that is no percent.
    static func percent(_ value: Int) -> ShownText? {
        guard value >= 0, value <= 100 else {
            return nil
        }
        return try? SiteFormat.chanceNumber(Double(value) / 100)
    }

    /// "64%", at a stop.
    static func value(_ value: Int?) -> ShownText? {
        return value.flatMap { percent($0) }.map { ShownText($0.drawnString + AppWords.percent.drawnString) }
    }

    /// What the school said, in the card's big words and in one word, and the line under it: "Closed today", "Closed", "Posted
    /// 6:02 AM"; "Nothing posted" at 7:30, which is never told as open. Nil while there is no call.
    static func called(_ row: StatusRow?, call: String?, posted: Int64?, zone: String) -> (word: ShownText, short: ShownText?, note: ShownText?)? {
        let at = posted.flatMap { time($0, zone: zone) }.map { spaced([SiteWords.detailPosted, $0]) }
        if let found = row {
            let short = CardLines.short(statusKey(found.status))
            let isEarly = found.status == .earlyDismissal
            let hours = isEarly && found.clockMinute == nil && found.shiftMinutes == nil ? [] : CardLines.hours(found)
            return (
                word: isEarly ? SiteWords.statusLine(found.status).today : spaced([short, AppWords.today]), short: short,
                note: hours.first ?? at
            )
        }
        switch call {
        case "open":
            return (word: spaced([AppWords.callItOpen, AppWords.today]), short: AppWords.callItOpen, note: at)
        case "none":
            return (word: AppWords.nothingPostedShort, short: nil, note: nil)
        default:
            return nil
        }
    }

    /// "88 percent chance of no school".
    static func chance(_ number: ShownText) -> ShownText {
        return spaced([GlanceLines.percent(number), lowered(SiteWords.chanceNoSchool)])
    }

    /// Its parts, a sentence each, for VoiceOver.
    static func spoken(name: ShownText, line: ShownText, said: ShownText?, note: ShownText?) -> ShownText {
        return CardLines.spoken([name, line] + [said, note].compactMap { $0 })
    }

    private static func lowered(_ words: ShownText) -> ShownText {
        return ShownText(words.drawnString.prefix(1).lowercased() + words.drawnString.dropFirst())
    }

    private static func spaced(_ words: [ShownText]) -> ShownText {
        return ShownText(words.map { $0.drawnString }.joined(separator: AppWords.space.drawnString))
    }
}
