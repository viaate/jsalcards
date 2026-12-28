// Call it's lines (R36, lane CALLIT; the page with almost no words, December 26, 2026): each is joined from the
// site's numbers, days and times and the app words of Words/AppWords.swift. This file holds no text in quotes.
//
// A line of the page is short, and beside it stands what VoiceOver says in its place (`CallItLine`): all that a person
// sees there from the tile, the ring, the arrow or the dimmed side, and what the page leaves to the "?".
//
// None of them says what a school will do, nor what it did: the chance is the site's, a side is the
// person's, and a pick settled says what was posted or found and what the pick brought. A pick that waits
// says when its answer is there. What "Send to a friend" hands over is the person's own sentence, sent by
// their own hand: it alone says "I", and how the day went ("It was open.").
//
// Not public: no code outside SnowlightCore can name this table.

/// A line of the page, and what VoiceOver says in its place.
public struct CallItLine: Equatable, Sendable {
    public let shown: ShownText
    public let spoken: ShownText
}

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
    private let put: String
    private let putSpoken: String
    private let under: String
    private let underSpoken: String

    fileprivate init(_ flakes: Int, wins: Int, number: ShownText, spoken: ShownText, put: CallItLine, under: CallItLine) {
        self.flakes = flakes
        self.wins = wins
        self.number = number
        self.spoken = spoken
        self.put = put.shown.drawnString
        self.putSpoken = put.spoken.drawnString
        self.under = under.shown.drawnString
        self.underSpoken = under.spoken.drawnString
    }

    /// "Put 100, get 156", the button; "Put 100 on Closed. Get 156 flakes." to VoiceOver.
    public var button: CallItLine {
        return CallItLine(shown: ShownText(put), spoken: ShownText(putSpoken))
    }

    /// "Lose 100 if you’re wrong", under it; to VoiceOver with "You can sell until 9 PM." after it.
    public var loses: CallItLine {
        return CallItLine(shown: ShownText(under), spoken: ShownText(underSpoken))
    }
}

enum CallItLines {
    /// "Closed or open Wednesday?"
    static func question(_ day: String) throws -> ShownText {
        return joined([AppWords.callItQuestion, AppWords.space, try SiteFormat.weekday(day), AppWords.callItAsks])
    }

    /// What VoiceOver says of a tile after its side: "64% chance of no school" or, for the other, "36%"; with flakes on
    /// the pick, "Get 156 flakes" after the picked one's and "Sell to switch" after the other's.
    static func spoken(_ side: CallSide, percent: Int?, wins: Int?, canSwitch: Bool) throws -> ShownText? {
        var said: [ShownText] = []
        if let chance = percent {
            said.append(side == CallSide.closed ? joined([try whole(chance), AppWords.space, AppWords.callItChance]) : try whole(100 - chance))
        }
        if let count = wins {
            said.append(try get(count))
        }
        if canSwitch {
            said.append(AppWords.callItSellToSwitch)
        }
        return said.isEmpty ? nil : sentences(said)
    }

    /// A side's word.
    static func side(_ side: CallSide) -> ShownText {
        return side == CallSide.closed ? SiteWords.statusClosed : AppWords.callItOpen
    }

    /// "1,240 flakes"
    static func flakes(_ count: Int) throws -> ShownText {
        return joined([try number(count), AppWords.space, count == 1 ? AppWords.callItFlake : AppWords.callItFlakes])
    }

    /// "Get 156 flakes": all a right pick brings, the flakes put on among them (`pays`). They left the balance as they
    /// went on, so of 156 on 100 put on, 56 are more than before.
    static func get(_ count: Int) throws -> ShownText {
        return joined([AppWords.callItGet, AppWords.space, try flakes(count)])
    }

    /// "Streak 4"
    static func streak(_ count: Int) throws -> ShownText {
        return joined([AppWords.callItStreak, AppWords.space, try number(count)])
    }

    /// The one line under the tiles while picks are open, "Picks close at 9 PM" on the reader's clock, or in its place why
    /// there is nothing to do about flakes (`why`). VoiceOver hears both, and, once a pick is made, when its answer is
    /// there: "Picks close at 9 PM. You’ll know by Tuesday afternoon." Nil before a pick on a phone whose clock the app does not know.
    static func fine(pick: CallItPick?, why: ShownText?, closes: Int64, zone: String?) throws -> CallItLine? {
        let time = zone.flatMap { try? SiteFormat.hour(closes, zone: $0) }.map { joined([AppWords.callItCloses, AppWords.space, $0]) }
        let answer = try pick.map { try know($0, zone: zone) }
        // The answer's hour alone on a phone whose clock the app does not know.
        guard let shown = why ?? time ?? answer else {
            return nil
        }
        return CallItLine(shown: shown, spoken: sentences([why, time, answer].compactMap { $0 }))
    }

    /// Why nothing can be done about the flakes of a pick made, or that they were sold; nil where something can.
    static func why(_ card: CallItCard?, _ pick: CallItPick) throws -> ShownText? {
        switch card {
        case nil, .amounts?, .on(price: .some)?:
            return nil
        case .on(price: nil)?, .paused?:
            return pick.posted == true ? AppWords.callItFlakesLocked : AppWords.callItPaused
        case .sold(let price)?:
            return joined([AppWords.callItSoldFor, AppWords.space, try number(price), AppWords.callItStop, AppWords.space, AppWords.callItStillCounts])
        case .elsewhere?:
            return AppWords.callItElsewhere
        case .used?:
            return AppWords.callItUsed
        }
    }

    /// The same line for a waiting pick, which can't be tapped: "You’ll know by Tuesday afternoon"; from 3:30 PM on that
    /// day, "Still waiting for Tuesday’s closings". To VoiceOver after "Picks for Tuesday are locked.", where a
    /// person sees a lock. Where the picks are open and the phone can't ask it is why flakes are paused, if any are on.
    static func waiting(_ pick: CallItPick, _ wait: CallItWait, why: ShownText?, zone: String?) throws -> CallItLine {
        let answer = wait.isOver
            ? joined([AppWords.callItStillWaiting, AppWords.space, try SiteFormat.weekday(pick.day), AppWords.callItClosings])
            : try know(pick, zone: zone)
        return CallItLine(shown: why ?? answer, spoken: sentences([why, wait.isClosed ? try locked(pick.day) : nil, answer].compactMap { $0 }))
    }

    /// Another line in the place of one, VoiceOver hearing it first.
    static func instead(_ words: ShownText, of line: CallItLine?) -> CallItLine {
        return CallItLine(shown: words, spoken: sentences([words, line?.spoken].compactMap { $0 }))
    }

    /// An amount that can be put on a side at the chance shown, with the time picks close on the reader's clock.
    static func amount(_ count: Int, on side: CallSide, percent: Int, closes: Int64, zone: String?) throws -> PickAmount {
        let wins = CallIt.brings(count, on: side, percent: percent)
        let put = joined([AppWords.callItPut, AppWords.space, try number(count)])
        let loses = joined([AppWords.callItLose, AppWords.space, try number(count), AppWords.space, AppWords.callItIfWrong])
        let until = zone.flatMap { try? SiteFormat.hour(closes, zone: $0) }.map { joined([AppWords.callItSellUntil, AppWords.space, $0]) }
        return PickAmount(
            count,
            wins: wins,
            number: try number(count),
            spoken: try flakes(count),
            put: CallItLine(
                shown: joined([put, AppWords.callItPutGet, AppWords.space, try number(wins)]),
                spoken: sentences([joined([put, AppWords.space, AppWords.callItOn, AppWords.space, self.side(side)]), try get(wins)])
            ),
            under: CallItLine(shown: loses, spoken: sentences([loses, until].compactMap { $0 }))
        )
    }

    /// "100 on Closed"
    static func areOn(_ pick: CallItPick) throws -> ShownText {
        return joined([try number(pick.flakes), AppWords.space, AppWords.callItOn, AppWords.space, side(pick.side)])
    }

    /// "Get 156", beside it while the chance is what it was.
    static func wins(_ pick: CallItPick) throws -> ShownText {
        return joined([AppWords.callItGet, AppWords.space, try number(pick.pays)])
    }

    /// "64% → 79%", the picked side's own chance from when the flakes went on until now, as its tile has it; nil where it
    /// is the same. To VoiceOver "The chance went from 64% to 79%."
    static func moved(_ pick: CallItPick, to percent: Int) throws -> CallItLine? {
        guard pick.percent != percent else {
            return nil
        }
        let shares = try [pick.percent, percent].map { try whole(pick.side == CallSide.closed ? $0 : 100 - $0) }
        return CallItLine(
            shown: joined([shares[0], AppWords.space, AppWords.callItArrow, AppWords.space, shares[1]]),
            spoken: joined([AppWords.callItWentFrom, AppWords.space, shares[0], AppWords.space, AppWords.callItTo, AppWords.space, shares[1]])
        )
    }

    /// "Sell for 123", the button.
    static func sell(_ price: Int) throws -> ShownText {
        return joined([AppWords.callItSellFor, AppWords.space, try number(price)])
    }

    /// "Was your school closed Tuesday?"; to VoiceOver "No closing was up for Tuesday when we checked. Was your school
    /// closed or remote?"
    static func asks(_ asked: CallItAsk) throws -> CallItLine {
        let day = try name(asked.pick.day, isNear: asked.isNear)
        return CallItLine(
            shown: joined([AppWords.callItWasClosedOn, AppWords.space, day, AppWords.callItAsks]),
            spoken: spaced([joined([AppWords.callItNoClosing, AppWords.space, day, AppWords.space, AppWords.callItWhenChecked]), AppWords.callItWasIt])
        )
    }

    /// "You’ll know by Tuesday afternoon": a closing settles a pick sooner, nothing posted at 3:30 PM. "…
    /// at the school" for a reader whose own afternoon is over by then.
    private static func know(_ pick: CallItPick, zone: String?) throws -> ShownText {
        let whose = pick.isToldAfterTheAfternoon(of: zone) ? [AppWords.space, AppWords.callItAtSchool] : []
        let day = [AppWords.callItKnow, AppWords.space, try SiteFormat.weekday(pick.day), AppWords.space, AppWords.callItAfternoon]
        return joined(day + whose)
    }

    /// "Picks for Tuesday are locked."
    private static func locked(_ day: String) throws -> ShownText {
        return joined([AppWords.callItPicksFor, AppWords.space, try SiteFormat.weekday(day), AppWords.space, AppWords.callItAreLocked])
    }

    /// In the question's place, over the day the next pick shows: "No pick tonight"; "No pick yet" where one may still
    /// come up today or no day can be named; "Picks are locked" on an evening whose picks 9 PM has closed, until the
    /// school's midnight, "Picks for Tuesday are locked." to VoiceOver.
    static func noPick(_ next: CallItNext?) -> CallItLine {
        if let over = next?.closed.flatMap({ try? locked($0) }) {
            return CallItLine(shown: AppWords.callItAllLocked, spoken: over)
        }
        let title = next.map { $0.isToday ? AppWords.callItNoPickYet : AppWords.callItNoPick } ?? AppWords.callItNoPickYet
        return CallItLine(shown: title, spoken: title)
    }

    /// Under it: "Come back Sunday", "Come back later today" or, with a long break before it or a week or more ahead,
    /// "Come back Sunday, Jan 3"; where no day can be named, "Come back the night before school".
    static func waits(_ next: CallItNext?) -> ShownText {
        let when = next.flatMap { try? day($0) } ?? AppWords.callItNightBefore
        return joined([AppWords.callItComeBack, AppWords.space, when])
    }

    private static func day(_ next: CallItNext) throws -> ShownText {
        if next.isToday {
            return AppWords.callItLater
        }
        return next.isDated ? try SiteFormat.weekdayAndDay(next.shows) : try SiteFormat.weekday(next.shows)
    }

    /// What the card of a settled pick says: "You were right", "Not this time" or "Called off".
    static func headline(_ end: CallItEnd) -> ShownText {
        switch end {
        case .won:
            return AppWords.callItWereRight
        case .lost:
            return AppWords.callItNotThisTime
        case .returned:
            return AppWords.callItCalledOff
        }
    }

    /// Under that, with flakes on it to the end: "+56", "−100" or "100 back", each counted from before the flakes went on; nil with none.
    static func change(_ pick: CallItPast) throws -> ShownText? {
        guard pick.isOn else {
            return nil
        }
        switch pick.end {
        case .won:
            return joined([AppWords.callItPlus, try number(pick.pays - pick.flakes)])
        case .lost:
            return joined([AppWords.callItMinus, try number(pick.flakes)])
        case .returned:
            return joined([try number(pick.flakes), AppWords.space, AppWords.callItGivenBack])
        }
    }

    /// How the school's last pick went, a tap on that card away and in its place to VoiceOver. Closed, right: "You got Tuesday right. You got 156 back, 56
    /// more than you put in."; Open, right: "No closing was up for Tuesday when we checked, so Open wins. You got 278 back, 178 more than you put in."; Open, wrong: "Tuesday was posted closed or remote, so Closed wins.";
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
            let right = pick.side == CallSide.closed ? joined([AppWords.callItYouGot, AppWords.space, day, AppWords.space, AppWords.callItRight]) : openWins
            return pick.isOn ? spaced([right, try gotBack(pick)]) : right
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

    /// "You got 156 back, 56 more than you put in.": what a right pick with flakes on it brought, both ways to count it.
    private static func gotBack(_ pick: CallItPast) throws -> ShownText {
        let back = [AppWords.callItYouGot, AppWords.space, try number(pick.pays), AppWords.space, AppWords.callItBackAnd]
        return joined(back + [AppWords.space, try number(pick.pays - pick.flakes), AppWords.space, AppWords.callItMoreThanPut])
    }

    /// A day gone by: "Tuesday", or "Tue, Jan 12" once the weekday alone would not tell it.
    private static func name(_ day: String, isNear: Bool) throws -> ShownText {
        return isNear ? try SiteFormat.weekday(day) : try SiteFormat.day(day)
    }

    /// What "Send to a friend" hands over for a pick that waits: "I called Closed for Tuesday. Snowlight says 64%
    /// chance of no school. What do you call?" `shown` is the chance over its tiles, the site's now, whatever the
    /// pick was made at.
    static func asking(_ pick: CallItPick, shown: Int) throws -> PickShare {
        let says = joined([AppWords.callItSays, AppWords.space, try whole(shown), AppWords.space, AppWords.callItChance, AppWords.callItStop])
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

    /// The four lines behind the "?".
    static let steps = [AppWords.callItStepPick, AppWords.callItStepFlakes, AppWords.callItStepSell, AppWords.callItStepStreak]

    /// "All rules": when a pick is made and told, which side a posting is, when flakes can go on it, what they bring and
    /// are sold for, when they are locked, what they are, what the flame counts, and last that Apple has no part in it, which
    /// Apple asks the rules of a contest to say. CallItTests holds each to the game.
    static let rules = [
        AppWords.callItWorksPick, AppWords.callItWorksHours, AppWords.callItWorksSides, AppWords.callItWorksKnow, AppWords.callItWorksMissed,
        AppWords.callItWorksPut, AppWords.callItWorksWin, AppWords.callItWorksSold, AppWords.callItWorksLocked, AppWords.callItWorksPoints, AppWords.callItWorksStreak,
        AppWords.callItWorksApple,
    ]

    /// "14 of 17 right", on the line of "Your picks": the person's picks of this school year.
    static func right(_ record: CallItRecord) -> ShownText? {
        return record.year.flatMap { counts in try? joined([share(counts.yours, of: counts.told), AppWords.space, AppWords.callItOfRight]) }
    }

    /// The record at the end of the rules: "Right this year: you 12 of 15, the forecast 13 of 15." and "Best streak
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

    /// What the row of a pick ends with: "+56" or "−100"; "100 back"; "Right", "Wrong" or "Called off" with no flakes on
    /// it; "Sold for 123" however a sold one went; "Waiting" for a pick not settled yet.
    static func end(_ pick: CallItPast?) throws -> ShownText {
        guard let settled = pick else {
            return AppWords.callItWaiting
        }
        if let price = settled.sold {
            return joined([AppWords.callItSoldFor, AppWords.space, try number(price)])
        }
        if let brought = try change(settled) {
            return brought
        }
        switch settled.end {
        case .won:
            return AppWords.callItRowRight
        case .lost:
            return AppWords.callItRowWrong
        case .returned:
            return AppWords.callItCalledOff
        }
    }

    /// The whole row to VoiceOver: "Wed, Jan 13. Picked Closed. You got 156 back, 56 more than you put in.", with "Lost 100" and "Got back 100" for the signs.
    static func spoken(_ day: ShownText, _ side: CallSide, _ pick: CallItPast?) throws -> ShownText {
        var how = try end(pick)
        if let settled = pick, settled.isOn {
            switch settled.end {
            case .won:
                how = try gotBack(settled)
            case .lost:
                how = joined([AppWords.callItLost, AppWords.space, try number(settled.flakes)])
            case .returned:
                how = joined([AppWords.callItBack, AppWords.space, try number(settled.flakes)])
            }
        }
        return sentences([day, joined([AppWords.callItPicked, AppWords.space, self.side(side)]), how])
    }

    /// A count as the site writes it: "1,240".
    static func number(_ count: Int) throws -> ShownText {
        return try SiteFormat.number(Double(count))
    }

    /// A whole percent as the site writes a chance: "64%".
    private static func whole(_ percent: Int) throws -> ShownText {
        return try SiteFormat.chance(Double(percent) / 100)
    }

    /// Lines of the page as sentences, for VoiceOver to stop between.
    static func sentences(_ lines: [ShownText]) -> ShownText {
        return spaced(lines.map { $0.drawnString.hasSuffix(AppWords.callItStop.drawnString) ? $0 : joined([$0, AppWords.callItStop]) })
    }

    /// Sentences, one after another.
    private static func spaced(_ sentences: [ShownText]) -> ShownText {
        return joined(sentences.enumerated().flatMap { $0.offset == 0 ? [$0.element] : [AppWords.space, $0.element] })
    }

    private static func joined(_ pieces: [ShownText]) -> ShownText {
        return ShownText(pieces.map { $0.drawnString }.joined())
    }
}
