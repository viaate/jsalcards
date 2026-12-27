// The model of the Call it screen (R36, lane CALLIT), as the page with almost no words draws it (December 26, 2026): a
// state shows one question or one result, the numbers, and at most one short line. Top to bottom: the map's callout as
// My School has it, the title with the "?", the flakes and the streak, the result of the school's last pick while it is
// news, the question for the day picks are open for with its two tiles and each side's percent, and, where no pick
// can be made, the school's last picks. All else is behind the "?" (`HowItWorks`): four short lines, and all rules.
// Wherever the page says less than it means, VoiceOver is given the whole (`CallItLine.spoken`).
//
// A pick settles while nobody looks, so the first thing said is how it went, until the next pick is made and for a week
// at most (`CallItBook.told`). It needs no mark of having been seen. While the tab stays on the screen that pick does not
// take it away (`keepsResult`), so the tiles do not move under the finger; nor does it one with the button, until
// picks have closed. The card says "You were right" and "+56"; what was posted or found is a tap on it away, with the
// button "My school was closed" where there is one, and when the next pick shows.
//
// The question is for the day a pick can be made for (`callItOffer`, from 3:30 PM the day before);
// else for the school's waiting pick until its day is over, its tiles closed; else there is none, and where no result
// stands there two lines say so and when to come back (`callItNext`). While the file that tells a pick is on
// its way (a second, most often) its own question stays and the next one is not asked, so nothing is shown and
// taken away again; once a read of it has failed the next is, and the pick waits as a row of the list.
//
// The two percents are the site's own chance for that day, the one My School shows, and what it leaves of 100; there are
// none where the site gives none (the day posted, the file too old). `share` is the number itself, for the page to roll.
//
// Under the tiles, once a side is picked, stand on an evening when flakes can go on it (`CallItBook.card`) the amounts,
// and with one chosen (`choosing`) its button and what a wrong pick loses; with flakes on, how the chance has moved since
// and the button that sells them. The line under all of it, `fine`, is when picks close, or one line on why there is
// neither: so do a pick that waits and one at another school that asks for the person's word stand in that place.
//
// Where nothing was found for the day of a pick with flakes on it, the person is asked, on a card in the result's
// place (`asks`). That pick is never the question over the tiles: it is a row with "Waiting", and no result shows
// until it is answered. Then how that day went stands there (`answered`), and the next question, if there is one, comes
// when the tab is shown again.
//
// "Send to a friend" (the owner's yes to the Friends pictures, December 25, 2026) hands a short text to the
// phone's own share sheet, from two places, each a share mark alone: once a pick is made, for as long as the site
// gives its chance for that day (`Question.send`), and on the result (`Result.send`).
//
// The rows are this school's picks alone: a pick belongs to the school it was made for. The
// flakes and the streak are the person's, whatever the school, and so is the record on the line of the rows' title,
// "14 of 17 right". While a pick can be made the list makes way for it; what the forecast had right and the best
// streak are in the rules.
//
// The person's friends are a model of their own (Screens/FriendsModel.swift). A look at their picks keeps the side, which
// one short line then says (`why`, its lock before it).
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

import Foundation

/// What the Call it screen shows.
public struct CallItModel: Equatable, Sendable {
    /// The four tab titles, first to last.
    public let tabs: [ShownText]
    /// The callout over the school's marker, as My School's map draws it, or nil; its form is the
    /// marker's too.
    public private(set) var callout: MySchoolModel.Callout?
    public let title: ShownText
    /// What the "?" beside it opens.
    public let howItWorks: HowItWorks
    public let flakes: Count?
    public let streak: Count?
    /// "Synthetic Middle School B", for where the callout on the map cannot be seen.
    public let school: ShownText?
    /// In the result's place: the day the person is asked about; nil for none.
    public let asks: Ask?
    /// How the school's last pick went; nil when there is none to tell, and while the person is asked about a day.
    public let result: Result?
    public let question: Question?
    /// In the question's place where nothing else is said: "No pick tonight".
    public let noPick: CallItLine?
    /// Under that: "Come back Sunday". Alone, with no question: that the data cannot be reached, or that a pick at another
    /// school waits for the person's word. Nil while the first reads are on their way.
    public let line: CallItLine?
    /// Over the rows, while no pick can be made; nil with no rows.
    public let listTitle: ShownText?
    /// "14 of 17 right", on its line; nil without that, and with no pick told this school year.
    public let record: ShownText?
    public let rows: [Row]
    /// How long from the moment told until the screen may change by the clock alone (picks open or
    /// close, a price is too old to stand, the day of a waiting pick could be told or is over, the line in the question's place names
    /// another day, the result its own by its date, a new school year begins, or the site's own turns), in
    /// milliseconds; nil for never.
    public let nextLook: Int64?

    /// A number in a chip, and what VoiceOver reads for it.
    public struct Count: Equatable, Sendable {
        public let number: ShownText
        public let spoken: ShownText
    }

    /// The question to the person where nothing was found and flakes are on their pick. A tap on either button is
    /// `CallItBook.answering`.
    public struct Ask: Equatable, Sendable {
        /// Which pick it is about, for the tap to carry.
        public let about: CallItAsked
        /// The side that was picked, as in its row.
        public let side: CallSide
        /// "Was your school closed Tuesday?"
        public let words: CallItLine
        /// "Yes", it was, and "No".
        public let yes: ShownText
        public let no: ShownText
    }

    /// The school's last settled pick.
    public struct Result: Equatable, Sendable {
        /// The side that was picked, as in its row.
        public let side: CallSide
        public let isRight: Bool
        /// "You were right", "Not this time" or "Called off"
        public let title: ShownText
        /// "+56", "−100" or "100 back"; nil with no flakes on it.
        public let change: ShownText?
        /// A tap on the card away, and to VoiceOver at once: "You got Tuesday right. You got 156 back, 56 more than you put in."
        public let words: ShownText
        /// Under them: "Come back Sunday", where there is no question; nil for none.
        public let next: ShownText?
        /// Under those: the button "My school was closed", for a wrong Closed the person can set aside; nil for none.
        public let saysClosed: ShownText?
        /// The same words in the same place, for a button that is dimmed and takes no tap: they have set aside as many as
        /// they can this school year (`CallIt.asideMost`). Nil while they can, and where no button would be.
        public let usedClosed: ShownText?
        /// "Send to a friend": how the pick went; nil for one that does not count.
        public let send: PickShare?
    }

    public struct Question: Equatable, Sendable {
        /// "Closed or open Wednesday?"
        public let asks: ShownText
        /// Closed, then Open.
        public let tiles: [Tile]
        /// Under them, once a side is picked: the amounts, or the flakes that are on it; nil for neither.
        public let card: Card?
        /// "Picks close at 9 PM", or the one line there is in its place; nil with flakes on that can be sold, and under a
        /// question to the person.
        public let fine: CallItLine?
        /// What `fine` would say, where it is nil, for VoiceOver to hear with the question.
        public let unshown: ShownText?
        /// Whether picks for the day have closed, or the side stays for a look at the friends' picks: a lock stands before the line.
        public let isLocked: Bool
        /// "Send to a friend": the pick made, asking for theirs. Nil with none, and where the site gives no chance
        /// for its day (posted, from 7:30 AM of the day itself, the file too old), which the text says.
        public let send: PickShare?
    }

    public struct Tile: Equatable, Sendable {
        public let side: CallSide
        public let word: ShownText
        /// "64" and "%", and the number itself; nil where the site gives no chance.
        public let number: ShownText?
        public let percent: ShownText?
        public let share: Int?
        /// After the word, to VoiceOver: "64% chance of no school."; with flakes on, "Get 156 flakes." or "Sell to switch."
        public let spoken: ShownText?
        public let isPicked: Bool
        /// Whether a tap picks it: not once picks have closed or the friends' picks were seen, and not while flakes are on the pick.
        public let canTap: Bool
    }

    /// The flakes on the pick, or to be put on it. One of its buttons stands at a time.
    public struct Card: Equatable, Sendable {
        /// The amounts to choose from; none once flakes are on.
        public let amounts: [PickAmount]
        /// The amount chosen (`choosing`); nil until one is.
        public let put: Put?
        /// The flakes that are on; nil with none.
        public let stake: Stake?
        /// The flakes on it sold; nil with none on, and while they are paused.
        public let sale: Sale?
    }

    /// The amount chosen and its button. A tap is `CallItBook.putting(flakes, for: wins)`.
    public struct Put: Equatable, Sendable {
        public let flakes: Int
        public let wins: Int
        /// "Put 100, get 156"
        public let button: CallItLine
    }

    /// The flakes that are on.
    public struct Stake: Equatable, Sendable {
        /// "100 on Closed"
        public let words: ShownText
        /// "64% → 79%", how the picked side's chance has moved since; nil where it has not.
        public let move: CallItLine?
        /// "Get 156", in that place then.
        public let wins: ShownText?
    }

    /// The button that sells. A tap is `CallItBook.selling(for: price)`.
    public struct Sale: Equatable, Sendable {
        public let price: Int
        /// "Sell for 123"
        public let button: ShownText
    }

    /// One pick of the list, on one line.
    public struct Row: Equatable, Sendable {
        public let side: CallSide
        /// "Wed, Jan 13"
        public let day: ShownText
        /// "+56", "−100" or "100 back"; "Right", "Wrong" or "Called off" with no flakes on it; "Sold for 123"; "Waiting"
        /// while the pick does.
        public let end: ShownText
        /// The whole row to VoiceOver: "Wed, Jan 13. Picked Closed. You got 156 back, 56 more than you put in."
        public let spoken: ShownText
        /// Whether that is a right pick's: drawn darker than the others.
        public let isWon: Bool
    }

    /// What the "?" opens. Of all of it only its title is a word of the page (`shownTexts`); `words` are its own two pages'.
    public struct HowItWorks: Equatable, Sendable, CustomReflectable {
        /// "How it works", the "?" to VoiceOver too.
        public let title: ShownText
        /// A line each after a side's dot, the coin, two arrows and the flame.
        public let steps: [ShownText]
        /// "Flakes have no cash value."
        public let cash: ShownText
        /// "All rules", the button after it and the title over them.
        public let allRules: ShownText
        public let rules: [ShownText]
        /// After them: "Right this year: you 12 of 15, the forecast 13 of 15." and "Best streak 6", each where there is one.
        public let record: [ShownText]

        public var customMirror: Mirror {
            return Mirror(self, unlabeledChildren: [title])
        }

        /// The words of the first of its pages, or of all rules.
        public func words(allRules isAll: Bool) -> [ShownText] {
            return isAll ? [allRules] + rules + record : [title] + steps + [cash, allRules]
        }
    }

    /// The most rows shown.
    static let rowsMost = 5

    /// The page with an amount chosen on the card: its button, and what a wrong pick loses in the line's place. The same
    /// page with nil, and for an amount the card does not have (any more). Which one is chosen is the page's own to
    /// keep; it goes with the side, the flakes or the chance.
    public func choosing(_ flakes: Int?) -> CallItModel {
        guard let shown = question, let card = shown.card, let amount = card.amounts.first(where: { $0.flakes == flakes }) else {
            return self
        }
        let chosen = Question(
            asks: shown.asks,
            tiles: shown.tiles,
            card: Card(amounts: card.amounts, put: Put(flakes: amount.flakes, wins: amount.wins, button: amount.button), stake: card.stake, sale: card.sale),
            fine: amount.loses,
            unshown: shown.unshown,
            isLocked: shown.isLocked,
            send: shown.send
        )
        return CallItModel(
            tabs: tabs, callout: callout, title: title, howItWorks: howItWorks, flakes: self.flakes, streak: streak, school: school, asks: asks, result: result, question: chosen,
            noPick: noPick, line: line, listTitle: listTitle, record: record, rows: rows, nextLook: nextLook
        )
    }

    /// The same page with other words over the school's marker: how many friends picked a side (Screens/FriendsModel.swift).
    public func over(_ count: ShownText?) -> CallItModel {
        guard let words = count, let had = callout else {
            return self
        }
        var page = self
        page.callout = MySchoolModel.Callout(name: words, chip: nil, form: had.form)
        return page
    }
}

/// The two tiles, at a chance of no school in percent; nil where the site gives none. `canSell` is whether there is a
/// button that sells the flakes on the pick.
private func tiles(_ pick: CallItPick?, percent: Int?, canSell: Bool, canTap: Bool) throws -> [CallItModel.Tile] {
    return try CallSide.allCases.map { side in
        let isPicked = pick?.side == side
        let isOn = pick?.isOn ?? false
        let share = percent.map { side == CallSide.closed ? $0 : 100 - $0 }
        return CallItModel.Tile(
            side: side,
            word: CallItLines.side(side),
            number: try share.map { try CallItLines.number($0) },
            percent: share == nil ? nil : AppWords.percent,
            share: share,
            spoken: try CallItLines.spoken(side, percent: percent, wins: isPicked && isOn ? pick?.pays : nil, canSwitch: !isPicked && isOn && canSell),
            isPicked: isPicked,
            canTap: canTap
        )
    }
}

/// What stands under them for a pick made, at the chance shown; nil where nothing does.
private func card(_ flakes: CallItCard?, _ pick: CallItPick, percent: Int?, closes: Int64, zone: String?) throws -> CallItModel.Card? {
    if case .amounts(let counts)? = flakes, let chance = percent {
        let amounts = try counts.map { try CallItLines.amount($0, on: pick.side, percent: chance, closes: closes, zone: zone) }
        return CallItModel.Card(amounts: amounts, put: nil, stake: nil, sale: nil)
    }
    guard pick.isOn else {
        return nil
    }
    let move = try percent.flatMap { try CallItLines.moved(pick, to: $0) }
    let stake = CallItModel.Stake(words: try CallItLines.areOn(pick), move: move, wins: move == nil ? try CallItLines.wins(pick) : nil)
    var sale: CallItModel.Sale?
    if case .on(let price?)? = flakes {
        sale = CallItModel.Sale(price: price, button: try CallItLines.sell(price))
    }
    return CallItModel.Card(amounts: [], put: nil, stake: stake, sale: sale)
}

/// When what the page says of flakes is over by the clock alone: the closings file stops being live. Nil where nothing on
/// it stands by that file.
private func pricesEnd(_ flakes: CallItCard?, _ input: MySchoolInput) -> Int64? {
    switch flakes {
    case .amounts?, .on(price: .some)?:
        return input.closings.map { liveEnds(generatedAt: $0.generatedAtMs, heldMs: input.reads?.closingsHeldMs ?? 0, now: input.now) }
    default:
        return nil
    }
}

private func ask(_ asked: CallItAsk) -> CallItModel.Ask? {
    return try? CallItModel.Ask(about: CallItAsked(school: asked.pick.school, day: asked.pick.day), side: asked.pick.side, words: CallItLines.asks(asked), yes: AppWords.callItYes, no: AppWords.callItNo)
}

private func row(_ side: CallSide, day: String, end: CallItPast?) -> CallItModel.Row? {
    guard let said = try? SiteFormat.day(day), let how = try? CallItLines.end(end), let spoken = try? CallItLines.spoken(said, side, end) else {
        return nil
    }
    return CallItModel.Row(side: side, day: said, end: how, spoken: spoken, isWon: end.map { $0.end == CallItEnd.won && $0.sold == nil } ?? false)
}

/// The school's picks: those still waiting for another day than the one shown first, then the settled ones, latest first.
func callItRows(_ book: CallItBook, _ school: String, shown day: String?) -> [CallItModel.Row] {
    let waiting = book.open.reversed().filter { $0.school == school && $0.day != day }.compactMap { row($0.side, day: $0.day, end: nil) }
    let settled = book.past.filter { $0.school == school }.compactMap { row($0.side, day: $0.day, end: $0) }
    return Array((waiting + settled).prefix(CallItModel.rowsMost))
}

private func result(_ told: CallItTold, streak: Int, next: ShownText?) -> CallItModel.Result? {
    guard let words = try? CallItLines.result(told) else {
        return nil
    }
    return CallItModel.Result(
        side: told.pick.side,
        isRight: told.pick.end == CallItEnd.won,
        title: CallItLines.headline(told.pick.end),
        change: try? CallItLines.change(told.pick),
        words: words,
        next: next,
        saysClosed: told.canSayClosed ? AppWords.callItWasClosed : nil,
        usedClosed: told.hasSaidAll ? AppWords.callItWasClosed : nil,
        send: try? CallItLines.telling(told, streak: streak)
    )
}

private func howItWorks(_ record: [ShownText]) -> CallItModel.HowItWorks {
    return CallItModel.HowItWorks(
        title: AppWords.callItWorks, steps: CallItLines.steps, cash: AppWords.callItNoCash, allRules: AppWords.callItAllRules, rules: CallItLines.rules, record: record
    )
}

private func count(_ number: Int, _ spoken: (Int) throws -> ShownText) -> CallItModel.Count? {
    return try? CallItModel.Count(number: CallItLines.number(number), spoken: spoken(number))
}

/// What the game is told of the live school's reads: the newest files taken, and the record of
/// the school shown. The kit makes one from what Net/LiveSchool.swift publishes.
public struct CallItReads: Equatable, Sendable {
    let closings: ClosingsFile?
    let predictions: PredictionsFile?
    let season: SeasonFile?
    let record: SchoolRecord?
    let settled: Bool
    /// Whether the chances of the predictions file are over: the school's clock is still told from it.
    let chanceIsOver: Bool
    /// What is known of the days the game asked for (`CallItBook.days`).
    let days: DayWords

    /// `settled` is whether this launch's own first reads have ended (`RootedRun.settled`), which a page told
    /// from the phone's copies does not say; `chanceIsOver` whether the predictions file's chances are over by the
    /// run's own count (`RootedRun.chanceIsOver`), so that the game asks at no chance My School has none of.
    public init(closings: ClosingsFile?, predictions: PredictionsFile?, season: SeasonFile?, record: SchoolRecord?, settled: Bool, chanceIsOver: Bool, days: DayWords) {
        self.closings = closings
        self.predictions = predictions
        self.season = season
        self.record = record
        self.settled = settled
        self.chanceIsOver = chanceIsOver
        self.days = days
    }

    /// When the closings file was made: another one is had from then on.
    public var closingsMade: Int64? {
        return closings?.generatedAtMs
    }

    /// How old, in milliseconds, a closings file is told to be once it has been had for as long, by waits that go on
    /// while the phone sleeps: too old for a price, and hour by hour until any made since picks opened says that they have
    /// closed. The clock that only moves forward stands still in that sleep, and the other can be set back.
    public static let ages: [Int64] = [liveFreshMs + 1] + (1...6).map { $0 * 60 * minuteMs }

    /// The screen's input at a moment, for a phone whose zone has this name (its UTF-8 bytes);
    /// nil until the school's record is read. `closingsHeldMs` is how long the phone has had the closings file at that
    /// moment (`RootedRun.closingsHeld`, and never less than the waits of `ages` have come to), asked for at each look:
    /// flakes are sold at no price older than My School calls live, and no pick is made once 9 PM must have struck, also
    /// with the phone's clock set back.
    public func input(phoneZone: Data, now: Int64, closingsHeldMs: Int64) -> MySchoolInput? {
        guard let school = record else {
            return nil
        }
        var input = MySchoolInput(
            closings: closings,
            predictions: chanceIsOver ? nil : predictions,
            season: season,
            school: school.index,
            record: school,
            schoolZone: toldSchoolZone(predictions, record: school),
            viewerZone: String(data: phoneZone, encoding: .utf8).flatMap { MySchoolInput.viewerClock(phone: $0) },
            now: now
        )
        input.reads = LiveReads(settled: settled, online: true, closingsHeldMs: closingsHeldMs)
        input.days = days
        return input
    }
}

/// The Call it model before the school's record is read: the flakes and the streak, and, once the first reads have ended
/// without the record, that the closings cannot be got.
public func callItModel(_ book: CallItBook, _ reads: CallItReads) -> CallItModel {
    return CallItModel(
        tabs: waitingModel(nil, settled: reads.settled).tabs,
        callout: nil,
        title: AppWords.callIt,
        howItWorks: howItWorks([]),
        flakes: count(book.flakes, CallItLines.flakes),
        streak: count(book.streak, CallItLines.streak),
        school: nil,
        asks: nil,
        result: nil,
        question: nil,
        noPick: nil,
        line: reads.settled ? CallItLine(shown: AppWords.callItCantReach, spoken: AppWords.callItCantReach) : nil,
        listTitle: nil,
        record: nil,
        rows: [],
        nextLook: nil
    )
}

/// My School's callout over the page, with no chip where that is another day's chance than the one the page asks
/// about: from 7:30 AM until the pick is told, the one percent there would be the next day's. It never has the person's own
/// picture of the school, which stands on the school's page and its tag on the map alone.
private func callout(_ page: MySchoolModel, about day: String?) -> MySchoolModel.Callout? {
    guard var shown = page.callout else {
        return nil
    }
    shown.school = nil
    guard let asked = day, case .chance = shown.form, shown.day != .dated(asked) else {
        return shown
    }
    return MySchoolModel.Callout(name: shown.name, chip: nil, form: .unlit)
}

/// The Call it model for the game kept and a screen's input, at its moment. `keepsResult` is whether the
/// result on the screen stays there though the next pick has been made since (`CallItBook.told`), and `answered` the
/// question the person has answered on it: how that day went stands in its place for as long as this is given, and until
/// then no other day is asked about, so that no tap meant for the one lands on the next.
public func callItModel(_ book: CallItBook, _ input: MySchoolInput, keepsResult: Bool = false, answered: CallItAsked? = nil) -> CallItModel {
    let mySchool = mySchoolModel(input)
    let id = input.record.id
    let name = SchoolLines.schoolName(input.record)?.name
    // The next question waits for today's answer: its day's file is on its way.
    let isAsking = book.isAsking(input)
    let offer = book.offer(input)
    let answer = book.told(input, answered: answered)
    let asked = answer == nil ? book.asks(input) : nil
    // Flakes on a pick at another school, which only that school's page asks about.
    let elsewhere = asked == nil && answer == nil && book.asksElsewhere(input) ? AppWords.callItAsksElsewhere : nil
    // The person's own word comes first, in the same place.
    let told = answer ?? (asked == nil ? book.told(input, keeps: keepsResult) : nil)

    var question: CallItModel.Question?
    var shownDay: String?
    var wait: CallItWait?
    var priceEnds: Int64?
    var flakes: CallItCard?
    if let open = offer {
        let pick = book.pick(for: id, day: open.day)
        flakes = book.card(open, input)
        var canSell = false
        if case .on(price: .some)? = flakes {
            canSell = true
        }
        let why = pick.flatMap { made in try? CallItLines.why(flakes, made) }
        // A look at the friends' picks keeps the side, sold or not.
        let isKept = pick?.looked == true
        let whole = try? CallItLines.fine(pick: pick, why: why ?? (isKept ? AppWords.callItLooked : nil), closes: open.closesAt, zone: input.viewerZone)
        // One short line: a question to the person, or the button that sells, stands without it.
        let fine = why == nil && (asked != nil || canSell) ? nil : whole
        question = try? CallItModel.Question(
            asks: CallItLines.question(open.day),
            tiles: tiles(pick, percent: open.percent, canSell: canSell && !isKept, canTap: pick?.isOn != true && !isKept),
            card: pick.flatMap { made in try card(flakes, made, percent: open.percent, closes: open.closesAt, zone: input.viewerZone) },
            fine: why == nil ? elsewhere.map { CallItLines.instead($0, of: whole) } ?? fine : fine,
            unshown: fine == nil && elsewhere == nil ? whole?.spoken : nil,
            isLocked: isKept && why == nil && elsewhere == nil,
            send: pick.map { made in try CallItLines.asking(made, shown: open.percent) }
        )
        shownDay = open.day
        priceEnds = pricesEnd(flakes, input)
    } else if let pick = book.open.last(where: { $0.school == id && $0.isUnfound != true }), localDay(input.now, pick.zone).map({ $0 <= pick.day }) ?? false {
        // The site's chance for the waiting pick's day, while it still gives one.
        let shown = callItChance(input).flatMap { $0.headline.day == pick.day ? CallIt.percent(of: $0.headline.noSchool) : nil }
        let stands = pick.wait(input)
        // Picks are open and the phone has no fresh file to sell by.
        let why = pick.isOn && !stands.isClosed ? try? CallItLines.why(.on(price: nil), pick) : nil
        let whole = try? CallItLines.waiting(pick, stands, why: why, zone: input.viewerZone)
        let fine = why == nil && asked != nil ? nil : whole
        question = try? CallItModel.Question(
            asks: CallItLines.question(pick.day),
            tiles: tiles(pick, percent: shown, canSell: false, canTap: false),
            card: card(nil, pick, percent: shown, closes: input.now, zone: nil),
            fine: why == nil ? elsewhere.map { CallItLines.instead($0, of: whole) } ?? fine : fine,
            unshown: fine == nil && elsewhere == nil ? whole?.spoken : nil,
            isLocked: stands.isClosed,
            send: shown.map { percent in try CallItLines.asking(pick, shown: percent) }
        )
        shownDay = pick.day
        wait = stands
    }

    var next: CallItNext?
    var comeBack: ShownText?
    var cantReach: ShownText?
    if question == nil, !isAsking, input.reads?.settled ?? true {
        next = callItNext(input)
        if input.closings == nil {
            cantReach = AppWords.callItCantReach
        } else {
            comeBack = CallItLines.waits(next)
        }
    }
    // One question or one result: with either there, when to come back is a tap away.
    let isAlone = asked == nil && told == nil
    let noPick = isAlone && comeBack != nil ? CallItLines.noPick(next) : nil
    let below = (cantReach ?? (isAlone ? comeBack : nil)).map { CallItLine(shown: $0, spoken: $0) }
    let line = question == nil ? elsewhere.map { CallItLines.instead($0, of: below) } ?? below : nil

    let record = book.record(input)
    // While a pick can be made the page is its own.
    let rows = offer == nil ? callItRows(book, id, shown: shownDay) : []
    // Neither the title nor the count beside it stands over nothing: at a school with no pick yet, the count of the
    // person's other schools is behind the "?" alone.
    let right = rows.isEmpty ? nil : CallItLines.right(record)

    return CallItModel(
        tabs: mySchool.tabs,
        callout: callout(mySchool, about: question == nil ? nil : shownDay),
        title: AppWords.callIt,
        howItWorks: howItWorks(CallItLines.record(record)),
        flakes: count(book.flakes, CallItLines.flakes),
        streak: count(book.streak, CallItLines.streak),
        school: name,
        asks: asked.flatMap(ask),
        result: told.flatMap { shown in result(shown, streak: book.streak, next: comeBack) },
        question: question,
        noPick: noPick,
        line: line,
        listTitle: rows.isEmpty ? nil : AppWords.callItList,
        record: right,
        rows: rows,
        nextLook: turnWait(
            [
                offer?.closesAt ?? callItOpens(input), priceEnds, wait?.turnsAt, next?.turnsAt, asked?.turnsAt, told?.turnsAt, record.turnsAt, mySchool.nextChange,
            ].compactMap { $0 }.min(),
            now: input.now
        )
    )
}
