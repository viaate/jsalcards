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

/// An amount of flakes that can be put on a pick, with all that the page says once it is chosen: the page keeps which
/// one that is and makes no word and no number of its own. Before that only the number is on the page, so the rest is no
/// `ShownText` for the page's words to be read off, as with `PickShare`; `CallItModel.choosing` gives the page with it.
public struct PickAmount: Equatable, Sendable {
    /// How many, and what a right pick brings with them: what `CallItBook.putting` is called with.
    public let flakes: Int
    public let wins: Int
    /// "100"
    public let number: ShownText
    /// "100 flakes", what VoiceOver reads for it.
    public let spoken: ShownText
    private let closed: String
    private let open: String
    private let put: String
    private let under: String

    fileprivate init(_ flakes: Int, wins: Int, number: ShownText, spoken: ShownText, closed: ShownText, open: ShownText, put: ShownText, under: ShownText) {
        self.flakes = flakes
        self.wins = wins
        self.number = number
        self.spoken = spoken
        self.closed = closed.drawnString
        self.open = open.drawnString
        self.put = put.drawnString
        self.under = under.drawnString
    }

    /// "Win 156 flakes", under a side's word.
    public func pays(_ side: CallSide) -> ShownText {
        return ShownText(side == CallSide.closed ? closed : open)
    }

    /// "Put 100 on Closed", the button.
    public var button: ShownText {
        return ShownText(put)
    }

    /// "A wrong pick loses them. You can sell until 9:00 PM.", under it.
    public var loses: ShownText {
        return ShownText(under)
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
        return joined([try number(count), AppWords.space, count == 1 ? AppWords.callItFlake : AppWords.callItFlakes])
    }

    /// "Win 156 flakes": all a right pick brings, the flakes put on among them (`pays`). They left the balance as they
    /// went on, so of 156 on 100 put on, 56 are more than before.
    static func win(_ count: Int) throws -> ShownText {
        return joined([AppWords.callItWin, AppWords.space, try flakes(count)])
    }

    /// "Streak 4"
    static func streak(_ count: Int) throws -> ShownText {
        return joined([AppWords.callItStreak, AppWords.space, try number(count)])
    }

    /// The fine print under the tiles while picks are open: "Your pick is free. The closings we find decide it. Picks
    /// close at 9:00 PM.", on the reader's clock. Before a side is picked, where flakes could go on one, "Then you can
    /// put flakes on it." after the first; with a pick made, "You’ll know by Tuesday afternoon." at its end. With
    /// flakes on it: "The closings we find decide it. If we find none, we’ll ask you. …" And last, with a pick
    /// made and anything said of flakes over it (`card`), "Flakes have no cash value."; on no other evening.
    static func fine(pick: CallItPick?, card: CallItCard?, closes: Int64, zone: String?) throws -> ShownText {
        var sentences = [AppWords.callItFree, AppWords.callItSettles]
        if pick?.isOn ?? false {
            sentences = [AppWords.callItSettles, AppWords.callItWillAsk]
        } else if pick == nil, case .amounts? = card {
            sentences.insert(AppWords.callItThenPut, at: 1)
        }
        if let viewer = zone, let time = try? SiteFormat.time(closes, zone: viewer) {
            sentences.append(joined([AppWords.callItCloses, AppWords.space, time, AppWords.callItStop]))
        }
        if let made = pick {
            sentences.append(try know(made, zone: zone))
            sentences += card == nil ? [] : [AppWords.callItNoCash]
        }
        return spaced(sentences)
    }

    /// The fine print under the tiles of a waiting pick, which can't be tapped: "Picks for Tuesday are locked.
    /// You’ll know by Tuesday afternoon."; from 3:30 PM on that day, "… Still waiting for Tuesday’s closings." Where
    /// the picks are open and the phone can't ask, it does not say that they have closed: "Settled by the closings we
    /// find. You’ll know by Tuesday afternoon." With flakes on it, "Flakes have no cash value." after either.
    static func waiting(_ pick: CallItPick, _ wait: CallItWait, zone: String?) throws -> ShownText {
        let answer = wait.isOver
            ? joined([AppWords.callItStillWaiting, AppWords.space, try SiteFormat.weekday(pick.day), AppWords.callItClosings])
            : try know(pick, zone: zone)
        return spaced([wait.isClosed ? try locked(pick.day) : AppWords.callItSettles, answer] + (pick.isOn ? [AppWords.callItNoCash] : []))
    }

    /// An amount that can be put on a side at the chance shown, with the time picks close on the reader's clock.
    static func amount(_ count: Int, on side: CallSide, percent: Int, closes: Int64, zone: String?) throws -> PickAmount {
        let until = zone.flatMap { try? SiteFormat.time(closes, zone: $0) }
        let sells = until.map { [joined([AppWords.callItSellUntil, AppWords.space, $0, AppWords.callItStop])] } ?? []
        return PickAmount(
            count,
            wins: CallIt.brings(count, on: side, percent: percent),
            number: try number(count),
            spoken: try flakes(count),
            closed: try win(CallIt.brings(count, on: .closed, percent: percent)),
            open: try win(CallIt.brings(count, on: .open, percent: percent)),
            put: joined([AppWords.callItPut, AppWords.space, try number(count), AppWords.space, AppWords.callItOn, AppWords.space, self.side(side)]),
            under: spaced([AppWords.callItLoses] + sells)
        )
    }

    /// "Put flakes on Closed?", over the amounts.
    static func putOn(_ side: CallSide) -> ShownText {
        return joined([AppWords.callItPutFlakesOn, AppWords.space, self.side(side), AppWords.callItAsks])
    }

    /// "100 flakes on Closed"
    static func areOn(_ pick: CallItPick) throws -> ShownText {
        return joined([try flakes(pick.flakes), AppWords.space, AppWords.callItOn, AppWords.space, side(pick.side)])
    }

    /// "The chance went from 64% to 79%.", from when the flakes went on until now; nil where it is the same. On Open it
    /// says whose chance that is, "The chance of no school went from 64% to 40%.": the title names the other side.
    static func moved(_ pick: CallItPick, to percent: Int) throws -> ShownText? {
        guard pick.percent != percent else {
            return nil
        }
        return joined([
            pick.side == CallSide.closed ? AppWords.callItWentFrom : AppWords.callItNoSchoolWentFrom, AppWords.space, try whole(pick.percent), AppWords.space, AppWords.callItTo, AppWords.space, try whole(percent), AppWords.callItStop,
        ])
    }

    /// "Sell for 123", the button.
    static func sell(_ price: Int) throws -> ShownText {
        return joined([AppWords.callItSellFor, AppWords.space, try number(price)])
    }

    /// "Sold for 123 flakes. Your pick still counts."
    static func sold(_ price: Int) throws -> ShownText {
        return spaced([joined([AppWords.callItSoldFor, AppWords.space, try flakes(price), AppWords.callItStop]), AppWords.callItStillCounts])
    }

    /// Why flakes are neither put on nor sold: "A closing was up for Tuesday, so flakes are locked.", for good; else
    /// "Flakes are paused until the next update comes in."
    static func none(_ pick: CallItPick) throws -> ShownText {
        guard pick.posted == true else {
            return AppWords.callItPaused
        }
        return joined([AppWords.callItWasUp, AppWords.space, try SiteFormat.weekday(pick.day), AppWords.callItFlakesLocked])
    }

    /// "You already put flakes on another school for Tuesday."
    static func elsewhere(_ day: String) throws -> ShownText {
        return joined([AppWords.callItElsewhere, AppWords.space, try SiteFormat.weekday(day), AppWords.callItStop])
    }

    /// "No closing was up for Tuesday when we checked. Was your school closed or remote?"
    static func asks(_ asked: CallItAsk) throws -> ShownText {
        let day = try name(asked.pick.day, isNear: asked.isNear)
        return spaced([joined([AppWords.callItNoClosing, AppWords.space, day, AppWords.space, AppWords.callItWhenChecked]), AppWords.callItWasIt])
    }

    /// "You’ll know by Tuesday afternoon.": a closing settles a pick sooner, nothing posted at 3:30 PM. "…
    /// at the school." for a reader whose own afternoon is over by then.
    private static func know(_ pick: CallItPick, zone: String?) throws -> ShownText {
        let whose = pick.isToldAfterTheAfternoon(of: zone) ? [AppWords.space, AppWords.callItAtSchool] : []
        let day = [AppWords.callItKnow, AppWords.space, try SiteFormat.weekday(pick.day), AppWords.space, AppWords.callItAfternoon]
        return joined(day + whose + [AppWords.callItStop])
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
    /// With no flakes on it to the end, free or sold: "You got Tuesday right.", a right Open the sentence of a wrong
    /// Closed, and "Tuesday doesn’t count." An Open that the person's own word made wrong: "You said Tuesday was closed
    /// or remote, so Closed wins."
    ///
    /// Where Open wins it says what was found, not what the school did: a closing can have been up and gone.
    static func result(_ told: CallItTold) throws -> ShownText {
        let pick = told.pick
        let day = try name(pick.day, isNear: told.isNear)
        let openWins = joined([AppWords.callItNoClosing, AppWords.space, day, AppWords.space, AppWords.callItOpenWins])
        switch pick.end {
        case .won:
            let won = pick.isOn ? [AppWords.space, try flakes(pick.pays), AppWords.callItStop] : []
            if pick.side == CallSide.closed {
                let right = joined([AppWords.callItYouGot, AppWords.space, day, AppWords.space, AppWords.callItRight])
                return pick.isOn ? spaced([right, joined([AppWords.callItWon] + won)]) : right
            }
            return pick.isOn ? joined([AppWords.callItYourPick, AppWords.space, day, AppWords.space, AppWords.callItPickWon] + won) : openWins
        case .lost where pick.side == CallSide.closed:
            return openWins
        case .lost where pick.said == true:
            return joined([AppWords.callItYouSaid, AppWords.space, day, AppWords.space, AppWords.callItSaidClosed])
        case .lost:
            return joined([day, AppWords.space, AppWords.callItClosedWins])
        case .returned:
            let count = joined([day, AppWords.space, AppWords.callItNoCount])
            return pick.isOn ? spaced([count, joined([AppWords.callItYour, AppWords.space, try flakes(pick.flakes), AppWords.space, AppWords.callItAreBack])]) : count
        }
    }

    /// A day gone by: "Tuesday", or "Tue, Jan 12" once the weekday alone would not tell it.
    private static func name(_ day: String, isNear: Bool) throws -> ShownText {
        return isNear ? try SiteFormat.weekday(day) : try SiteFormat.day(day)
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
        let made = joined([try called(pick.side, try name(pick.day, isNear: told.isNear)), AppWords.space, AppWords.callItAt, AppWords.space, try whole(share)])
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

    /// The six lines under "How it works": when a pick is made, when flakes can go on it, what they bring and are sold
    /// for, which side a posting is, what flakes are, and what the flame counts. CallItTests holds each to the game.
    static let works = [
        AppWords.callItWorksPick, AppWords.callItWorksPut, AppWords.callItWorksWin, AppWords.callItWorksSides, AppWords.callItWorksPoints, AppWords.callItWorksStreak,
    ]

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

    /// "Won 156", "Lost 100" or "Got back 100"; "Right", "Wrong" or "Doesn’t count" with no flakes on it; "Sold for 123"
    /// however a sold one went; "Waiting" for a pick not settled yet.
    static func end(_ pick: CallItPast?) throws -> ShownText {
        guard let settled = pick else {
            return AppWords.callItWaiting
        }
        if let price = settled.sold {
            return joined([AppWords.callItSoldFor, AppWords.space, try number(price)])
        }
        switch settled.end {
        case .won:
            return settled.isOn ? joined([AppWords.callItWon, AppWords.space, try number(settled.pays)]) : AppWords.callItRowRight
        case .lost:
            return settled.isOn ? joined([AppWords.callItLost, AppWords.space, try number(settled.flakes)]) : AppWords.callItRowWrong
        case .returned:
            return settled.isOn ? joined([AppWords.callItBack, AppWords.space, try number(settled.flakes)]) : AppWords.callItRowNoCount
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
