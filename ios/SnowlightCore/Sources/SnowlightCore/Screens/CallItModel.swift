// The model of the Call it screen (R36, lane CALLIT): the owner-approved draft 3's "Call it"
// (premium/d3t/callit-light.html) for one person: its Friends are a model of their own (Screens/FriendsModel.swift), and there are no other players on
// the map. Top to bottom: the map's callout as My School has it, the title with the flakes and
// the streak, the result of the school's last pick while it is news, the question for the day picks
// are open for with its chance and its two tiles, and the school's last picks in the place of the
// Friends rows; until the person's first pick has settled, how it works there too.
//
// The result is ours, the drawing has none: a pick settles while nobody looks, so the first thing
// said is how it went, until the next pick is made and for a week at most (`CallItBook.told`). It
// needs no mark of having been seen. While the tab stays on the screen that pick does not take it away
// (`keepsResult`), so the tiles do not move under the finger; nor does it one with the button, until
// picks have closed.
//
// The question is for the day a pick can be made for (`callItOffer`, from 3:30 PM the day before);
// else for the school's waiting pick until its day is over, its tiles closed; else there is none,
// and one line says when the next shows, by its day (`callItNext`). While the file that tells a pick is on
// its way (a second, most often) its own question stays and the next one is not asked, so nothing is shown and
// taken away again; once a read of it has failed the next is, and the pick waits as a row of the list. The fine print says what comes next:
// when picks close, when the answer is there, that picks have closed (`CallItPick.wait`); so do the line, for
// a person who made none, and the row of a pick that waits.
// The chance and its bar are the site's own for that day, left out where the site gives none
// (the day posted, the file too old).
//
// Under the tiles, once a side is picked, stands a card on an evening when flakes can go on it (`CallItBook.card`): the
// amounts, and with one chosen its button; with flakes on, how the chance has moved since and the button that sells
// them; or one sentence on why there is neither. What an amount chosen changes on the page is the core's too
// (`choosing`): a tile says "Win 156 flakes" for that amount alone, so with none chosen both have their word only. With
// flakes on, the picked tile says it, the other "Sell to switch" where the card has the button that sells them, and
// neither can be tapped.
//
// Where nothing was found for the day of a pick with flakes on it, the person is asked, on a card in the result's
// place (`asks`). That pick is never the question over the tiles: it is a row with "Waiting", and no result shows
// until it is answered. Then how that day went stands there (`answered`), and the next question, if there is one, comes
// when the tab is shown again.
//
// "Send to a friend" (the owner's yes to the Friends pictures, December 25, 2026) hands a short text to the
// phone's own share sheet, from two places: under the fine print once a pick is made, for as long as the site
// gives its chance for that day (`Question.send`), and on the result (`Result.send`).
//
// The rows are this school's picks alone: a pick belongs to the school it was made for. The
// flakes and the streak are the person's, whatever the school, and so is the record over the rows
// (ours, the drawing has none): this school year's picks right, the person's and the forecast's, and, where
// it is longer than the streak the flame says, the best one, which no storm sets back to nothing. It stands
// under the list's title at a school with no pick yet too.
//
// How it works is ours too: a title and six lines for a person who has never played, who may meet
// the tab in a break, weeks before a pick can be made. It stands in the empty list's place, under
// the first pick's row if that has one, whatever else the screen shows, and goes once one
// pick has settled, at any school: the book's settled picks say so, so nothing more is kept. It comes back under the
// rows on the evenings when flakes can go on a pick, until the person has put some on once.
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
    public let flakes: Count?
    public let streak: Count?
    /// In the result's place: the day the person is asked about; nil for none.
    public let asks: Ask?
    /// How the school's last pick went; nil when there is none to tell, and while the person is asked about a day.
    public let result: Result?
    /// Under them: that a pick at another school waits for the person's word, where this school's has nothing to ask;
    /// nil for none.
    public var elsewhere: ShownText? = nil
    /// "Synthetic Middle School B · Wednesday"; with no question, the name alone.
    public let school: ShownText?
    public let question: Question?
    /// In the question's place: when the next pick shows, or that the data cannot be reached.
    /// Nil while the first reads are on their way.
    public let line: ShownText?
    /// Under the line that the data cannot be reached: "It tries again by itself."; nil under any other.
    public let next: ShownText?
    /// Over the record and the rows; nil with neither.
    public let listTitle: ShownText?
    /// "Right this year: you 12 of 15, the forecast 13 of 15." and "Best streak 6", each where there is one.
    public let record: [ShownText]
    public let rows: [Row]
    /// Under them; nil once a pick of the person's has settled.
    public let howItWorks: HowItWorks?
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
        /// "No closing was up for Tuesday when we checked. Was your school closed or remote?"
        public let words: ShownText
        /// "Yes", it was, and "No".
        public let yes: ShownText
        public let no: ShownText
    }

    /// The school's last settled pick, told once in plain words.
    public struct Result: Equatable, Sendable {
        /// The side that was picked, as in its row.
        public let side: CallSide
        /// "You got Tuesday right. Won 156 flakes."
        public let words: ShownText
        /// The button "My school was closed", under a wrong Closed the person can set aside; nil for none.
        public let saysClosed: ShownText?
        /// "Send to a friend": how the pick went; nil for one that does not count.
        public let send: PickShare?
    }

    public struct Question: Equatable, Sendable {
        /// "Closed or open Wednesday?"
        public let asks: ShownText
        public let split: Split?
        /// Closed, then Open.
        public let tiles: [Tile]
        /// Under them, once a side is picked, on an evening when flakes can go on it or did; nil on every other.
        public let card: Card?
        public let fine: ShownText
        /// "Send to a friend": the pick made, asking for theirs. Nil with none, and where the site gives no chance
        /// for its day (posted, from 7:30 AM of the day itself, the file too old), which the text says.
        public let send: PickShare?
    }

    /// The chance as a bar cut in two.
    public struct Split: Equatable, Sendable {
        /// The chance of no school, 0 to 1: how much of the bar is filled.
        public let fraction: Double
        public let closed: ShownText
        public let open: ShownText
    }

    public struct Tile: Equatable, Sendable {
        public let side: CallSide
        public let word: ShownText
        /// "Win 156 flakes" with flakes on the pick or an amount chosen; "Sell to switch" on the other side while flakes
        /// are on; nil for the word alone. The tile is as tall either way.
        public let pays: ShownText?
        public let isPicked: Bool
        /// Whether a tap picks it: not once picks have closed, and not while flakes are on the pick.
        public let canTap: Bool
    }

    /// What there is to do about flakes on the pick. One of its buttons stands at a time.
    public struct Card: Equatable, Sendable {
        /// "Put flakes on Closed?" or "100 flakes on Closed"; nil where the line says all.
        public let title: ShownText?
        /// "The chance went from 64% to 79%.", "Sold for 123 flakes. Your pick still counts.", or why nothing goes on
        /// or is sold now.
        public let line: ShownText?
        /// The amounts to choose from; none once flakes are on.
        public let amounts: [PickAmount]
        /// The amount chosen (`choosing`); nil until one is.
        public let put: Put?
        /// The flakes on it sold; nil with none on, and while they are paused.
        public let sale: Sale?
    }

    /// The amount chosen, its button and what stands under that. A tap is `CallItBook.putting(flakes, for: wins)`.
    public struct Put: Equatable, Sendable {
        public let flakes: Int
        public let wins: Int
        /// "Put 100 on Closed"
        public let button: ShownText
        /// "A wrong pick loses them. You can sell until 9:00 PM."
        public let loses: ShownText
    }

    /// The button that sells. A tap is `CallItBook.selling(for: price)`.
    public struct Sale: Equatable, Sendable {
        public let price: Int
        /// "Sell for 123"
        public let button: ShownText
    }

    /// One pick of the list: its day, "Picked Closed", and what it brought.
    public struct Row: Equatable, Sendable {
        public let side: CallSide
        /// "Wed, Jan 13"
        public let day: ShownText
        /// "Picked ", with its space: drawn as one line with the side's word.
        public let picked: ShownText
        public let word: ShownText
        /// "Won 156", "Lost 100" or "Got back 100", "Right", "Wrong" or "Doesn’t count" with no flakes on it, "Sold for
        /// 123"; "Waiting" while the pick does.
        public let end: ShownText?
        /// Whether that is a right pick's, "Won 156" or "Right": drawn darker than the others.
        public let isWon: Bool
    }

    /// What the game is, for a person who has not played yet: "How it works" and its lines.
    public struct HowItWorks: Equatable, Sendable {
        public let title: ShownText
        public let lines: [ShownText]
    }

    /// The most rows shown.
    static let rowsMost = 5

    /// The page with an amount chosen on the card: what a right pick brings with it on both tiles, and its button. The same
    /// page with nil, and for an amount the card does not have (any more). Which one is chosen is the page's own to
    /// keep; it goes with the side, the flakes or the chance.
    public func choosing(_ flakes: Int?) -> CallItModel {
        guard let shown = question, let card = shown.card, let amount = card.amounts.first(where: { $0.flakes == flakes }) else {
            return self
        }
        let chosen = Question(
            asks: shown.asks,
            split: shown.split,
            tiles: shown.tiles.map { Tile(side: $0.side, word: $0.word, pays: amount.pays($0.side), isPicked: $0.isPicked, canTap: $0.canTap) },
            card: Card(
                title: card.title, line: card.line, amounts: card.amounts,
                put: Put(flakes: amount.flakes, wins: amount.wins, button: amount.button, loses: amount.loses), sale: card.sale
            ),
            fine: shown.fine,
            send: shown.send
        )
        return CallItModel(
            tabs: tabs, callout: callout, title: title, flakes: self.flakes, streak: streak, asks: asks, result: result, elsewhere: elsewhere, school: school, question: chosen, line: line,
            next: next, listTitle: listTitle, record: record, rows: rows, howItWorks: howItWorks, nextLook: nextLook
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

/// The two tiles, with what stands under their words before an amount is chosen: something only with flakes on the pick,
/// and on the other side only while there is a button that sells them (`canSell`).
private func tiles(_ pick: CallItPick?, canSell: Bool, canTap: Bool) throws -> [CallItModel.Tile] {
    return try CallSide.allCases.map { side in
        var pays: ShownText?
        if let made = pick, made.isOn {
            pays = side == made.side ? try CallItLines.win(made.pays) : canSell ? AppWords.callItSellToSwitch : nil
        }
        return CallItModel.Tile(side: side, word: CallItLines.side(side), pays: pays, isPicked: pick?.side == side, canTap: canTap)
    }
}

/// The card under them for a pick made, at the chance shown.
private func card(_ flakes: CallItCard, _ pick: CallItPick, percent: Int, closes: Int64, zone: String?) throws -> CallItModel.Card {
    var title: ShownText?
    var line: ShownText?
    var amounts: [PickAmount] = []
    var sale: CallItModel.Sale?
    switch flakes {
    case .amounts(let counts):
        title = CallItLines.putOn(pick.side)
        amounts = try counts.map { try CallItLines.amount($0, on: pick.side, percent: percent, closes: closes, zone: zone) }
    case .on(let price):
        title = try CallItLines.areOn(pick)
        line = price == nil ? try CallItLines.none(pick) : try CallItLines.moved(pick, to: percent)
        sale = try price.map { CallItModel.Sale(price: $0, button: try CallItLines.sell($0)) }
    case .sold(let price):
        line = try CallItLines.sold(price)
    case .paused:
        line = try CallItLines.none(pick)
    case .elsewhere:
        line = try CallItLines.elsewhere(pick.day)
    case .used:
        line = AppWords.callItUsed
    }
    return CallItModel.Card(title: title, line: line, amounts: amounts, put: nil, sale: sale)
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

private func split(_ chance: Double, percent: Int) throws -> CallItModel.Split {
    return CallItModel.Split(fraction: chance, closed: try CallItLines.chance(percent), open: try CallItLines.rest(percent))
}

private func row(_ side: CallSide, day: String, end: CallItPast?) -> CallItModel.Row? {
    guard let said = try? SiteFormat.day(day) else {
        return nil
    }
    return CallItModel.Row(
        side: side,
        day: said,
        picked: CallItLines.picked(),
        word: CallItLines.side(side),
        end: try? CallItLines.end(end),
        isWon: end.map { $0.end == CallItEnd.won && $0.sold == nil } ?? false
    )
}

private func result(_ told: CallItTold, streak: Int) -> CallItModel.Result? {
    guard let words = try? CallItLines.result(told) else {
        return nil
    }
    return CallItModel.Result(
        side: told.pick.side,
        words: words,
        saysClosed: told.canSayClosed ? AppWords.callItWasClosed : nil,
        send: try? CallItLines.telling(told, streak: streak)
    )
}

/// How it works, until the person's first pick has settled, and again on an evening when flakes can go on a pick (`card`)
/// for one who has never had any on: a first pick made at 1% says nothing of them, and that evening may be weeks later.
private func howItWorks(_ book: CallItBook, _ card: CallItCard? = nil) -> CallItModel.HowItWorks? {
    var isNews = false
    if case .amounts? = card {
        isNews = !book.hasPut
    }
    return book.past.isEmpty || isNews ? CallItModel.HowItWorks(title: AppWords.callItWorks, lines: CallItLines.works) : nil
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

/// The Call it model before the school's record is read: the flakes and the streak, how it works for a
/// person who has not played yet, and, once the first reads have ended without the record, that the data
/// cannot be reached.
public func callItModel(_ book: CallItBook, _ reads: CallItReads) -> CallItModel {
    return CallItModel(
        tabs: waitingModel(nil, settled: reads.settled).tabs,
        callout: nil,
        title: AppWords.callIt,
        flakes: count(book.flakes, CallItLines.flakes),
        streak: count(book.streak, CallItLines.streak),
        asks: nil,
        result: nil,
        school: nil,
        question: nil,
        line: reads.settled ? AppWords.cantReach : nil,
        next: reads.settled ? AppWords.triesByItself : nil,
        listTitle: nil,
        record: [],
        rows: [],
        howItWorks: howItWorks(book),
        nextLook: nil
    )
}

/// My School's callout over the page, with no chip where that is another day's chance than the one the page asks
/// about: from 7:30 AM until the pick is told, the one percent there would be the next day's.
private func callout(_ page: MySchoolModel, about day: String?) -> MySchoolModel.Callout? {
    guard let shown = page.callout, let asked = day, case .chance = shown.form, shown.day != .dated(asked) else {
        return page.callout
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
        question = try? CallItModel.Question(
            asks: CallItLines.question(open.day),
            split: split(open.chance, percent: open.percent),
            // A look at the friends' picks keeps the side, sold or not.
            tiles: tiles(pick, canSell: canSell && pick?.looked != true, canTap: pick?.isOn != true && pick?.looked != true),
            card: pick.flatMap { made in try flakes.map { try card($0, made, percent: open.percent, closes: open.closesAt, zone: input.viewerZone) } },
            fine: CallItLines.fine(pick: pick, card: flakes, closes: open.closesAt, zone: input.viewerZone),
            send: pick.map { made in try CallItLines.asking(made, shown: open.percent) }
        )
        shownDay = open.day
        priceEnds = pricesEnd(flakes, input)
    } else if let pick = book.open.last(where: { $0.school == id && $0.isUnfound != true }), localDay(input.now, pick.zone).map({ $0 <= pick.day }) ?? false {
        // The site's chance for the waiting pick's day, while it still gives one.
        var bar: CallItModel.Split?
        var shown: Int?
        if let chance = callItChance(input)?.headline, chance.day == pick.day {
            let percent = CallIt.percent(of: chance.noSchool)
            bar = try? split(chance.noSchool, percent: percent)
            shown = percent
        }
        let stands = pick.wait(input)
        question = try? CallItModel.Question(
            asks: CallItLines.question(pick.day),
            split: bar,
            tiles: tiles(pick, canSell: false, canTap: false),
            // Picks are open and the phone has no fresh file to sell by.
            card: pick.isOn && !stands.isClosed ? card(.on(price: nil), pick, percent: pick.percent, closes: input.now, zone: nil) : nil,
            fine: CallItLines.waiting(pick, stands, zone: input.viewerZone),
            send: shown.map { percent in try CallItLines.asking(pick, shown: percent) }
        )
        shownDay = pick.day
        wait = stands
    }

    // Flakes on a pick at another school, which only that school's page asks about.
    let elsewhere = asked == nil && answer == nil && book.asksElsewhere(input) ? AppWords.callItAsksElsewhere : nil

    var line: ShownText?
    var next: CallItNext?
    if question == nil, !isAsking, input.reads?.settled ?? true {
        next = callItNext(input)
        line = input.closings == nil ? AppWords.cantReach : CallItLines.waits(next)
    }

    // The picks still waiting for another day first, then the settled ones, latest first.
    let waiting = book.open.reversed().filter { $0.school == id && $0.day != shownDay }.compactMap { row($0.side, day: $0.day, end: nil) }
    let settled = book.past.filter { $0.school == id }.compactMap { row($0.side, day: $0.day, end: $0) }
    let rows = Array((waiting + settled).prefix(CallItModel.rowsMost))
    let record = book.record(input)
    let lines = CallItLines.record(record)

    return CallItModel(
        tabs: mySchool.tabs,
        callout: callout(mySchool, about: question == nil ? nil : shownDay),
        title: AppWords.callIt,
        flakes: count(book.flakes, CallItLines.flakes),
        streak: count(book.streak, CallItLines.streak),
        asks: asked.flatMap(ask),
        result: told.flatMap { shown in result(shown, streak: book.streak) },
        elsewhere: elsewhere,
        school: CallItLines.school(name, day: question == nil ? nil : shownDay),
        question: question,
        line: line,
        next: line == AppWords.cantReach ? AppWords.triesByItself : nil,
        listTitle: rows.isEmpty && lines.isEmpty ? nil : AppWords.callItList,
        record: lines,
        rows: rows,
        howItWorks: howItWorks(book, flakes),
        nextLook: turnWait(
            [
                offer?.closesAt ?? callItOpens(input), priceEnds, wait?.turnsAt, next?.turnsAt, asked?.turnsAt, told?.turnsAt, record.turnsAt, mySchool.nextChange,
            ].compactMap { $0 }.min(),
            now: input.now
        )
    )
}
