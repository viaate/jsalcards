// Call it's lines (R36, lane CALLIT): the approved draft's own ("Closed or open Wednesday?",
// "64% chance of no school", "Win 156 flakes", "Picked Closed") and the few the drawing has
// none for, each joined from the site's numbers, days and times and the app words of
// Words/AppWords.swift. This file holds no text in quotes.
//
// None of them says what a school will do, nor what it did: the chance is the site's, a side is the
// person's, and a pick settled says what was posted or found and what the pick brought. A pick that waits
// says when its answer is there. What "Send to a friend" hands over is the person's own sentence, sent by
// their own hand: it alone says "I", and how the day went ("It was open.").
//
// Not public: no code outside SnowlightCore can name this table.

/// What a "Send to a friend" button hands to the app a person picks in the phone's own share sheet: a pick, or
/// how one went, in a few words, and nothing else. Never the school, its town, a name or the flakes; and no
/// address: the site's link to a school, which My School's share button gives, names the school, and the site has
/// no game to open. The page draws the button's word and not the message, so only the word is a `ShownText` for the
/// page's words to be read off (`shownTexts`), as with `SchoolShare`.
public struct PickShare: Equatable, Sendable {
    /// "Send to a friend"
    public let button: ShownText
    private let message: String

    fileprivate init(_ message: ShownText) {
        button = AppWords.callItSend
        self.message = message.drawnString
    }

    /// "I called Closed for Tuesday. Snowlight says 64% chance of no school. What do you call?"
    public var text: ShownText {
        return ShownText(message)
    }
}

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

    /// The fine print under the tiles while picks are open: "Each pick is 100 flakes. Payouts follow the 64%
    /// forecast. Flakes have no cash value. Settled by the closings we find. Picks close at 9:00 PM.", on the
    /// reader's clock. With a tile held to the most a pick brings (`isCapped`), "Payouts follow the 1%
    /// forecast, up to 1,000." With a pick made it ends in "You’ll know by Tuesday afternoon." and, where the
    /// chance has moved since, has "You picked at 64%." after the payouts, which that tile still follows.
    static func fine(_ percent: Int, isCapped: Bool, pick: CallItPick?, closes: Int64, zone: String?) throws -> ShownText {
        let most = isCapped ? [AppWords.callItUpTo, AppWords.space, try number(CallIt.paysMost), AppWords.callItStop] : [AppWords.callItForecast]
        var sentences = [AppWords.callItEach, joined([AppWords.callItPayouts, AppWords.space, try whole(percent), AppWords.space] + most)]
        if let made = pick, made.percent != percent {
            sentences.append(try pickedAt(made))
        }
        sentences += [AppWords.callItNoCash, AppWords.callItSettles]
        if let viewer = zone, let time = try? SiteFormat.time(closes, zone: viewer) {
            sentences.append(joined([AppWords.callItCloses, AppWords.space, time, AppWords.callItStop]))
        }
        if let made = pick {
            sentences.append(try know(made, zone: zone))
        }
        return spaced(sentences)
    }

    /// The fine print under the tiles of a waiting pick, which can't be tapped: "Picks for Tuesday are locked.
    /// You’ll know by Tuesday afternoon. Flakes have no cash value."; from 3:30 PM on that day, "… Still waiting
    /// for Tuesday’s closings. …" Where the picks are open and the phone can't ask, it says neither that they
    /// have closed nor by what chance they pay; `shown` is the chance over its tiles, where there is one.
    static func waiting(_ pick: CallItPick, _ wait: CallItWait, shown: Int?, zone: String?) throws -> ShownText {
        let answer = wait.isOver
            ? joined([AppWords.callItStillWaiting, AppWords.space, try SiteFormat.weekday(pick.day), AppWords.callItClosings])
            : try know(pick, zone: zone)
        if wait.isClosed {
            return spaced([try locked(pick.day), answer, AppWords.callItNoCash])
        }
        let own = shown.map { $0 != pick.percent } ?? false ? [try pickedAt(pick)] : []
        return spaced([AppWords.callItEach] + own + [AppWords.callItNoCash, AppWords.callItSettles, answer])
    }

    /// "You’ll know by Tuesday afternoon.": a closing settles a pick sooner, nothing posted at 3:30 PM. "…
    /// at the school." for a reader whose own afternoon is over by then.
    private static func know(_ pick: CallItPick, zone: String?) throws -> ShownText {
        let whose = pick.isToldAfterTheAfternoon(of: zone) ? [AppWords.space, AppWords.callItAtSchool] : []
        let day = [AppWords.callItKnow, AppWords.space, try SiteFormat.weekday(pick.day), AppWords.space, AppWords.callItAfternoon]
        return joined(day + whose + [AppWords.callItStop])
    }

    /// "You picked at 64%."
    private static func pickedAt(_ pick: CallItPick) throws -> ShownText {
        return joined([AppWords.callItPickedAt, AppWords.space, try whole(pick.percent), AppWords.callItStop])
    }

    /// "Picks for Tuesday are locked."
    private static func locked(_ day: String) throws -> ShownText {
        return joined([AppWords.callItPicksFor, AppWords.space, try SiteFormat.weekday(day), AppWords.space, AppWords.callItAreLocked])
    }

    /// In the question's place, when the next pick shows: "Your next pick shows up here on
    /// Sunday.", "… later today." or, with a long break before it or a week or more ahead, "… Sunday,
    /// Jan 3."; where no day can be named, "… the day before school." On an evening whose picks 9 PM has
    /// closed, "Picks for Tuesday are locked." before it, until the school's midnight.
    static func waits(_ next: CallItNext?) -> ShownText {
        let when = next.flatMap { try? day($0) } ?? AppWords.callItBeforeSchool
        let shows = joined([AppWords.callItNext, AppWords.space, when, AppWords.callItStop])
        let over = next?.closed.flatMap { try? locked($0) }
        return spaced([over, shows].compactMap { $0 })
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

    /// How the school's last pick went. Closed, right: "You got Tuesday right. Won 156 flakes."; Open, right: "Your
    /// pick for Tuesday won 278 flakes."; Open, wrong: "Tuesday was posted closed or remote, so Closed wins.";
    /// Closed, wrong: "No closing was up for Tuesday when we checked, so Open wins."; given back: "Tuesday doesn’t
    /// count. Your 100 flakes are back." A day further off than its weekday tells is "Tue, Jan 12".
    ///
    /// Where Open wins it says what was found, not what the school did: a closing can have been up and gone.
    static func result(_ told: CallItTold) throws -> ShownText {
        let pick = told.pick
        let day = try name(of: told)
        switch pick.end {
        case .won:
            let won = [AppWords.space, try flakes(pick.pays), AppWords.callItStop]
            return pick.side == CallSide.open
                ? joined([AppWords.callItYourPick, AppWords.space, day, AppWords.space, AppWords.callItPickWon] + won)
                : joined([AppWords.callItYouGot, AppWords.space, day, AppWords.space, AppWords.callItRight, AppWords.space, AppWords.callItWon] + won)
        case .lost:
            return pick.side == CallSide.open
                ? joined([day, AppWords.space, AppWords.callItClosedWins])
                : joined([AppWords.callItNoClosing, AppWords.space, day, AppWords.space, AppWords.callItOpenWins])
        case .returned:
            return joined([day, AppWords.space, AppWords.callItNoCount])
        }
    }

    /// A settled pick's day: "Tuesday", or "Tue, Jan 12" once the weekday alone would not tell it.
    private static func name(of told: CallItTold) throws -> ShownText {
        return told.isNear ? try SiteFormat.weekday(told.pick.day) : try SiteFormat.day(told.pick.day)
    }

    /// What "Send to a friend" hands over for a pick that waits: "I called Closed for Tuesday. Snowlight says 64%
    /// chance of no school. What do you call?" `shown` is the chance over its tiles, the site's now, whatever the
    /// pick was made at.
    static func asking(_ pick: CallItPick, shown: Int) throws -> PickShare {
        let says = joined([AppWords.callItSays, AppWords.space, try chance(shown), AppWords.callItStop])
        return PickShare(spaced([joined([try called(pick.side, try SiteFormat.weekday(pick.day)), AppWords.callItStop]), says, AppWords.callItAsksFriend]))
    }

    /// What it hands over for the result shown. Right: "I called Closed for Tuesday at 64% and got it right. Streak
    /// 3.", the streak from two in a row on. Wrong: "I called Closed for Tuesday at 64%. It was open."; Open: "… There
    /// was no school." Nil for a pick that does not count.
    ///
    /// The percent is the side's own, as the bar has it when the pick is made: Closed at 64% is Open at 36%. A friend
    /// who read "Open at 64%" would take it that the forecast was for open.
    static func telling(_ told: CallItTold, streak count: Int) throws -> PickShare? {
        let pick = told.pick
        let share = pick.side == CallSide.closed ? pick.percent : 100 - pick.percent
        let made = joined([try called(pick.side, try name(of: told)), AppWords.space, AppWords.callItAt, AppWords.space, try whole(share)])
        switch pick.end {
        case .won:
            let right = joined([made, AppWords.space, AppWords.callItGotIt])
            return PickShare(spaced([right] + (count > 1 ? [joined([try streak(count), AppWords.callItStop])] : [])))
        case .lost:
            let was = pick.side == CallSide.closed ? AppWords.callItWasOpen : AppWords.callItWasNoSchool
            return PickShare(spaced([joined([made, AppWords.callItStop]), was]))
        case .returned:
            return nil
        }
    }

    /// "I called Closed for Tuesday"
    private static func called(_ picked: CallSide, _ day: ShownText) throws -> ShownText {
        return joined([AppWords.callItICalled, AppWords.space, side(picked), AppWords.space, AppWords.callItFor, AppWords.space, day])
    }

    /// The four lines under "How it works": when a pick is made, what it costs and brings, which side a
    /// posting is, and what the flame counts. CallItTests holds each to the game.
    static let works = [AppWords.callItWorksPick, AppWords.callItWorksFlakes, AppWords.callItWorksSides, AppWords.callItWorksStreak]

    /// The record under "Your picks": "Right this year: you 12 of 15, the forecast 13 of 15." and "Best streak
    /// 6", each where there is one.
    static func record(_ record: CallItRecord) -> [ShownText] {
        let year = record.year.flatMap { counts in try? thisYear(counts) }
        let best = record.best.flatMap { streak in try? joined([AppWords.callItBest, AppWords.space, number(streak)]) }
        return [year, best].compactMap { $0 }
    }

    private static func thisYear(_ counts: CallItYear) throws -> ShownText {
        let yours = [AppWords.callItYear, AppWords.space, try share(counts.yours, of: counts.told)]
        return joined(yours + [AppWords.callItForecasts, AppWords.space, try share(counts.forecasts, of: counts.told), AppWords.callItStop])
    }

    /// "12 of 15"
    private static func share(_ right: Int, of told: Int) throws -> ShownText {
        return joined([try number(right), AppWords.space, AppWords.of, AppWords.space, try number(told)])
    }

    /// "Picked ", before the side's word.
    static func picked() -> ShownText {
        return joined([AppWords.callItPicked, AppWords.space])
    }

    /// "Won 156", "Lost 100" or "100 back"; "Waiting" for a pick not settled yet.
    static func end(_ pick: CallItPast?) throws -> ShownText {
        guard let settled = pick else {
            return AppWords.callItWaiting
        }
        switch settled.end {
        case .won:
            return joined([AppWords.callItWon, AppWords.space, try number(settled.pays)])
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

    /// Sentences, one after another.
    private static func spaced(_ sentences: [ShownText]) -> ShownText {
        return joined(sentences.enumerated().flatMap { $0.offset == 0 ? [$0.element] : [AppWords.space, $0.element] })
    }

    private static func joined(_ pieces: [ShownText]) -> ShownText {
        return ShownText(pieces.map { $0.drawnString }.joined())
    }
}
