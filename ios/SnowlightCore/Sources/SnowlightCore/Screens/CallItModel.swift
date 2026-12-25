// The model of the Call it screen (R36, lane CALLIT): the owner-approved draft 3's "Call it"
// (premium/d3t/callit-light.html) for one person, without its Friends and the other players on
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
// (the day posted, the file too old); a tile then keeps what it paid when picked. A tile
// picked keeps the payout it was picked at; the other shows the chance's now.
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
// How it works is ours too: a title and four lines for a person who has never played, who may meet
// the tab in a break, weeks before a pick can be made. It stands in the empty list's place, under
// the first pick's row if that has one, whatever else the screen shows, and goes for good once one
// pick has settled, at any school: the book's settled picks say so, so nothing more is kept.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

import Foundation

/// What the Call it screen shows.
public struct CallItModel: Equatable, Sendable {
    /// The four tab titles, first to last.
    public let tabs: [ShownText]
    /// The callout over the school's marker, as My School's map draws it, or nil; its form is the
    /// marker's too.
    public let callout: MySchoolModel.Callout?
    public let title: ShownText
    public let flakes: Count?
    public let streak: Count?
    /// How the school's last pick went; nil when there is none to tell.
    public let result: Result?
    /// "Synthetic Middle School B · Wednesday"; with no question, the name alone.
    public let school: ShownText?
    public let question: Question?
    /// In the question's place: when the next pick shows, or that the data cannot be reached.
    /// Nil while the first reads are on their way.
    public let line: ShownText?
    /// Over the record and the rows; nil with neither.
    public let listTitle: ShownText?
    /// "Right this year: you 12 of 15, the forecast 13 of 15." and "Best streak 6", each where there is one.
    public let record: [ShownText]
    public let rows: [Row]
    /// Under them; nil once a pick of the person's has settled.
    public let howItWorks: HowItWorks?
    /// How long from the moment told until the screen may change by the clock alone (picks open or
    /// close, the day of a waiting pick could be told or is over, the line in the question's place names
    /// another day, the result its own by its date, a new school year begins, or the site's own turns), in
    /// milliseconds; nil for never.
    public let nextLook: Int64?

    /// A number in a chip, and what VoiceOver reads for it.
    public struct Count: Equatable, Sendable {
        public let number: ShownText
        public let spoken: ShownText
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
        /// Whether a tile can be tapped now.
        public let canPick: Bool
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
        /// "Win 156 flakes"
        public let pays: ShownText
        public let isPicked: Bool
    }

    /// One pick of the list: its day, "Picked Closed", and what it brought.
    public struct Row: Equatable, Sendable {
        public let side: CallSide
        /// "Wed, Jan 13"
        public let day: ShownText
        /// "Picked ", with its space: drawn as one line with the side's word.
        public let picked: ShownText
        public let word: ShownText
        /// "Won 156", "Lost 100" or "100 back"; "Waiting" while the pick does.
        public let end: ShownText?
        public let isWon: Bool
    }

    /// What the game is, for a person who has not played yet: "How it works" and its lines.
    public struct HowItWorks: Equatable, Sendable {
        public let title: ShownText
        public let lines: [ShownText]
    }

    /// The most rows shown.
    static let rowsMost = 5
}

/// The percent a tile pays by: the picked one's the one it was picked at.
private func percent(of side: CallSide, shown: Int, pick: CallItPick?) -> Int {
    return pick.flatMap { $0.side == side ? $0.percent : nil } ?? shown
}

/// The two tiles: each at what it pays.
private func tiles(_ shown: Int, pick: CallItPick?) throws -> [CallItModel.Tile] {
    return try CallSide.allCases.map { side in
        return CallItModel.Tile(
            side: side,
            word: CallItLines.side(side),
            pays: try CallItLines.win(CallIt.pays(side, percent: percent(of: side, shown: shown, pick: pick))),
            isPicked: pick?.side == side
        )
    }
}

/// The fine print under them while picks are open, which says so where one is held to the most a pick brings.
private func fine(_ shown: Int, pick: CallItPick?, closes: Int64, zone: String?) throws -> ShownText {
    let isCapped = CallSide.allCases.contains { CallIt.isCapped($0, percent: percent(of: $0, shown: shown, pick: pick)) }
    return try CallItLines.fine(shown, isCapped: isCapped, pick: pick, closes: closes, zone: zone)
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
        isWon: end?.end == CallItEnd.won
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

/// How it works, until the person's first pick has settled.
private func howItWorks(_ book: CallItBook) -> CallItModel.HowItWorks? {
    return book.past.isEmpty ? CallItModel.HowItWorks(title: AppWords.callItWorks, lines: CallItLines.works) : nil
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

    /// The screen's input at a moment, for a phone whose zone has this name (its UTF-8 bytes);
    /// nil until the school's record is read.
    public func input(phoneZone: Data, now: Int64) -> MySchoolInput? {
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
        input.reads = LiveReads(settled: settled, online: true, closingsHeldMs: 0)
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
        result: nil,
        school: nil,
        question: nil,
        line: reads.settled ? AppWords.cantReach : nil,
        listTitle: nil,
        record: [],
        rows: [],
        howItWorks: howItWorks(book),
        nextLook: nil
    )
}

/// The Call it model for the game kept and a screen's input, at its moment. `keepsResult` is whether the
/// result on the screen stays there though the next pick has been made since (`CallItBook.told`).
public func callItModel(_ book: CallItBook, _ input: MySchoolInput, keepsResult: Bool = false) -> CallItModel {
    let mySchool = mySchoolModel(input)
    let id = input.record.id
    let name = SchoolLines.schoolName(input.record)?.name
    // The next question waits for today's answer: its day's file is on its way.
    let isAsking = book.isAsking(input)
    let offer = isAsking ? nil : callItOffer(input)
    let told = book.told(input, keeps: keepsResult)

    var question: CallItModel.Question?
    var asked: String?
    var wait: CallItWait?
    if let open = offer {
        let pick = book.pick(for: id, day: open.day)
        question = try? CallItModel.Question(
            asks: CallItLines.question(open.day),
            split: split(open.chance, percent: open.percent),
            tiles: tiles(open.percent, pick: pick),
            canPick: pick != nil || book.canPay,
            fine: fine(open.percent, pick: pick, closes: open.closesAt, zone: input.viewerZone),
            send: pick.map { made in try CallItLines.asking(made, shown: open.percent) }
        )
        asked = open.day
    } else if let pick = book.open.last(where: { $0.school == id }), localDay(input.now, pick.zone).map({ $0 <= pick.day }) ?? false {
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
            tiles: tiles(pick.percent, pick: pick),
            canPick: false,
            fine: CallItLines.waiting(pick, stands, shown: shown, zone: input.viewerZone),
            send: shown.map { percent in try CallItLines.asking(pick, shown: percent) }
        )
        asked = pick.day
        wait = stands
    }

    var line: ShownText?
    var next: CallItNext?
    if question == nil, !isAsking, input.reads?.settled ?? true {
        next = callItNext(input)
        line = input.closings == nil ? AppWords.cantReach : CallItLines.waits(next)
    }

    // The picks still waiting for another day first, then the settled ones, latest first.
    let waiting = book.open.reversed().filter { $0.school == id && $0.day != asked }.compactMap { row($0.side, day: $0.day, end: nil) }
    let settled = book.past.filter { $0.school == id }.compactMap { row($0.side, day: $0.day, end: $0) }
    let rows = Array((waiting + settled).prefix(CallItModel.rowsMost))
    let record = book.record(input)
    let lines = CallItLines.record(record)

    return CallItModel(
        tabs: mySchool.tabs,
        callout: mySchool.callout,
        title: AppWords.callIt,
        flakes: count(book.flakes, CallItLines.flakes),
        streak: count(book.streak, CallItLines.streak),
        result: told.flatMap { shown in result(shown, streak: book.streak) },
        school: CallItLines.school(name, day: question == nil ? nil : asked),
        question: question,
        line: line,
        listTitle: rows.isEmpty && lines.isEmpty ? nil : AppWords.callItList,
        record: lines,
        rows: rows,
        howItWorks: howItWorks(book),
        nextLook: turnWait(
            [offer?.closesAt ?? callItOpens(input), wait?.turnsAt, next?.turnsAt, told?.turnsAt, record.turnsAt, mySchool.nextChange].compactMap { $0 }.min(),
            now: input.now
        )
    )
}
