// Call it's lines (R36, lane CALLIT): the approved draft's own ("Closed or open Wednesday?",
// "64% chance of no school", "Win 156 flakes", "Picked Closed") and the few the drawing has
// none for, each joined from the site's numbers, days and times and the app words of
// Words/AppWords.swift. This file holds no text in quotes.
//
// None of them says what a school will do, nor what it did: the chance is the site's, a side is the
// person's, and a pick settled says what was posted or found and what the pick brought.
//
// Not public: no code outside SnowlightCore can name this table.

enum CallItLines {
    /// "Closed or open Wednesday?"
    static func question(_ day: String) throws -> ShownText {
        return joined([AppWords.callItQuestion, AppWords.space, try SiteFormat.weekday(day), AppWords.callItAsks])
    }

    /// "Synthetic Middle School B · Wednesday", or the one of the two there is.
    static func school(_ name: ShownText?, day: String?) -> ShownText? {
        let weekday = day.flatMap { try? SiteFormat.weekday($0) }
        return SiteFormat.dotted([name, weekday].compactMap { $0 })
    }

    /// "64% chance of no school"
    static func chance(_ percent: Int) throws -> ShownText {
        return joined([try whole(percent), AppWords.space, AppWords.callItChance])
    }

    /// "36% open", what the chance leaves.
    static func rest(_ percent: Int) throws -> ShownText {
        return joined([try whole(100 - percent), AppWords.space, AppWords.callItRest])
    }

    /// A side's word.
    static func side(_ side: CallSide) -> ShownText {
        return side == CallSide.closed ? SiteWords.statusClosed : AppWords.callItOpen
    }

    /// "1,240 flakes"
    static func flakes(_ count: Int) throws -> ShownText {
        return joined([try number(count), AppWords.space, AppWords.callItFlakes])
    }

    /// "Win 156 flakes"
    static func win(_ count: Int) throws -> ShownText {
        return joined([AppWords.callItWin, AppWords.space, try flakes(count)])
    }

    /// "Streak 4"
    static func streak(_ count: Int) throws -> ShownText {
        return joined([AppWords.callItStreak, AppWords.space, try number(count)])
    }

    /// "Each pick is 100 flakes. Payouts follow the 64% forecast. Flakes have no cash value.
    /// Settled by the closings we find.", then, while picks are open, "Picks close at 9:00 PM.",
    /// on the reader's clock. With a tile held to the most a pick brings (`isCapped`), "Payouts follow
    /// the 1% forecast, up to 1,000."
    static func fine(_ percent: Int, isCapped: Bool, closes: Int64?, zone: String?) throws -> ShownText {
        var pieces = [AppWords.callItEach, AppWords.space, AppWords.callItPayouts, AppWords.space, try whole(percent), AppWords.space]
        pieces += isCapped ? [AppWords.callItUpTo, AppWords.space, try number(CallIt.paysMost), AppWords.callItStop] : [AppWords.callItForecast]
        pieces += [AppWords.space, AppWords.callItNoCash, AppWords.space, AppWords.callItSettles]
        if let at = closes, let viewer = zone, let time = try? SiteFormat.time(at, zone: viewer) {
            pieces += [AppWords.space, AppWords.callItCloses, AppWords.space, time, AppWords.callItStop]
        }
        return joined(pieces)
    }

    /// In the question's place, when the next pick shows: "Your next pick shows up here on
    /// Sunday.", "… later today." or, with a long break before it or a week or more ahead, "… Sunday,
    /// Jan 3."; where no day can be named, "… the day before school."
    static func waits(_ next: CallItNext?) -> ShownText {
        let when = next.flatMap { try? day($0) } ?? AppWords.callItBeforeSchool
        return joined([AppWords.callItNext, AppWords.space, when, AppWords.callItStop])
    }

    private static func day(_ next: CallItNext) throws -> ShownText {
        if next.isToday {
            return AppWords.callItLater
        }
        if next.isDated {
            return try SiteFormat.weekdayAndDay(next.shows)
        }
        return joined([AppWords.callItOn, AppWords.space, try SiteFormat.weekday(next.shows)])
    }

    /// How the school's last pick went: "You got Tuesday right. Won 156 flakes."; for a wrong Open,
    /// "Tuesday was posted closed or remote, so Closed wins."; for a wrong Closed, "We found no closing for
    /// Tuesday, so Open wins."; for one given back, "Tuesday doesn’t count. Your 100 flakes are back." A day
    /// further off than its weekday tells is "Tue, Jan 12".
    static func result(_ told: CallItTold) throws -> ShownText {
        let pick = told.pick
        let day = told.isNear ? try SiteFormat.weekday(pick.day) : try SiteFormat.day(pick.day)
        switch pick.end {
        case .won:
            let won = [AppWords.callItWon, AppWords.space, try flakes(pick.pays), AppWords.callItStop]
            return joined([AppWords.callItYouGot, AppWords.space, day, AppWords.space, AppWords.callItRight, AppWords.space] + won)
        case .lost:
            return pick.side == CallSide.open
                ? joined([day, AppWords.space, AppWords.callItClosedWins])
                : joined([AppWords.callItNoClosing, AppWords.space, day, AppWords.callItOpenWins])
        case .returned:
            return joined([day, AppWords.space, AppWords.callItNoCount])
        }
    }

    /// The four lines under "How it works": when a pick is made, what it costs and brings, which side a
    /// posting on the map is, and what the flame counts. CallItTests holds each to the game.
    static let works = [AppWords.callItWorksPick, AppWords.callItWorksFlakes, AppWords.callItWorksSides, AppWords.callItWorksStreak]

    /// "Picked ", before the side's word.
    static func picked() -> ShownText {
        return joined([AppWords.callItPicked, AppWords.space])
    }

    /// "Won 156", "Lost 100" or "100 back".
    static func end(_ pick: CallItPast) throws -> ShownText {
        switch pick.end {
        case .won:
            return joined([AppWords.callItWon, AppWords.space, try number(pick.pays)])
        case .lost:
            return joined([AppWords.callItLost, AppWords.space, try number(CallIt.stake)])
        case .returned:
            return joined([try number(CallIt.stake), AppWords.space, AppWords.callItBack])
        }
    }

    /// A count as the site writes it: "1,240".
    static func number(_ count: Int) throws -> ShownText {
        return try SiteFormat.number(Double(count))
    }

    /// A whole percent as the site writes a chance: "64%".
    private static func whole(_ percent: Int) throws -> ShownText {
        return try SiteFormat.chance(Double(percent) / 100)
    }

    private static func joined(_ pieces: [ShownText]) -> ShownText {
        return ShownText(pieces.map { $0.drawnString }.joined())
    }
}
