import Foundation
import XCTest
@testable import SnowlightCore

/// What the Call it tab says of flakes (Screens/CallItModel.swift, Words/CallItLines.swift): the pictures of it the
/// owner said yes to, in the order one person meets them, and each card, sentence and row that no picture has. The
/// evenings are CallItFlakesTests' (`MadeEvening`); the rules behind them are held there.
final class CallItFlakesWordsTests: XCTestCase {
    typealias Row = MadeEvening.Row
    private let made = MadeEvening()
    private let tuesday = "2027-01-12"

    private func book(_ text: String) throws -> CallItBook {
        return try XCTUnwrap(CallItBook.decode(Data(text.utf8)))
    }

    /// The part of the page that is about the evening's pick: the tiles, the card, the fine print and what follows.
    private func pick(_ model: CallItModel) -> [String] {
        let all = Heard.page(model)
        return Array(all.suffix(from: all.firstIndex { $0.hasPrefix("Closed, ") || $0 == "Closed" } ?? all.endIndex))
    }

    /// The record's lines and the two numbers at the top.
    private func counts(_ model: CallItModel) -> [String] {
        return [model.flakes?.number, model.streak?.number].compactMap { $0?.drawnString } + shownTexts(in: [model.record] + model.howItWorks.record).map { $0.drawnString }
    }

    // The pictures -------------------------------------------------------------------------------

    /// From a Sunday evening at 3% to a Tuesday morning won: every word of the four pictures from the question down, and
    /// the numbers at the top.
    func testThePictures() throws {
        var book = try book(#"""
            {"version":1,"flakes":1240,"streak":2,"best":6,"year":{"from":2026,"told":15,"yours":12,"forecasts":13,"aside":0},"open":[],"past":[
            {"school":"000000000002","day":"2026-12-17","closed":false,"percent":3,"flakes":0,"right":true},
            {"school":"000000000002","day":"2026-12-16","closed":true,"percent":71,"flakes":100,"right":true}]}
            """#)

        // An ordinary evening: the free pick alone, and no word of flakes or of cash.
        let monday = "2027-01-04"
        let tuesday = "2027-01-05"
        let ordinary = try made.evening(monday, chance: 3)
        XCTAssertEqual(Heard.page(callItModel(book, ordinary)), [
            "Closed or open Monday?", "Closed, 3% chance of no school, button", "Open, 97%, button",
            "Picks close at 9 PM.",
        ])
        XCTAssertEqual(counts(callItModel(book, ordinary)), ["1,240", "2", "Right this year: you 12 of 15, the forecast 13 of 15.", "Best streak 6"])
        book = book.picking(.open, in: ordinary).seen(try made.day(monday, rows: [Row(monday, 1)]))
        XCTAssertEqual(book.flakes, 1_240)

        // An amount chosen.
        let evening = try made.evening(tuesday)
        book = book.picking(.closed, in: evening)
        let rows = ["Mon, Jan 4, Picked Open, Right", "Thu, Dec 17, Picked Open, Right", "Wed, Dec 16, Picked Closed, You got 141 back, 41 more than you put in"]
        let chosen = callItModel(book, evening).choosing(100)
        XCTAssertEqual(Heard.page(chosen), [
            "Closed or open Tuesday?", "Closed, 64% chance of no school, selected, button", "Open, 36%, button",
            "50 flakes, button", "100 flakes, selected, button", "250 flakes, button",
            "Put 100 on Closed. Get 156 flakes., button", "Lose 100 if you’re wrong. You can sell until 9 PM.", "Send to a friend, button",
        ])
        XCTAssertEqual(Heard.seen(chosen), [
            "Closed or open Tuesday?", "Closed", "64%", "Open", "36%", "50", "100", "250", "Put 100, get 156", "Lose 100 if you’re wrong",
        ])
        XCTAssertEqual(counts(chosen).prefix(2), ["1,240", "3"])

        // They are on, and the chance has gone up.
        let put = try XCTUnwrap(chosen.question?.card?.put)
        book = book.putting(put.flakes, for: put.wins, in: evening)
        let later = try made.evening(tuesday, 20, 0, chance: 79)
        let on = callItModel(book, later)
        XCTAssertEqual(Heard.page(on), [
            "Closed or open Tuesday?", "Picks close at 9 PM. You’ll know by Tuesday afternoon.",
            "Closed, 79% chance of no school. Get 156 flakes, selected", "Open, 21%. Sell to switch",
            "100 on Closed", "The chance went from 64% to 79%", "Sell for 123, button", "Send to a friend, button",
        ])
        XCTAssertEqual(Heard.seen(on), ["Closed or open Tuesday?", "Closed", "79%", "Open", "21%", "100 on Closed", "64% → 79%", "Sell for 123"])
        XCTAssertEqual(Heard.rows(callItRows(book, "000000000002", shown: tuesday)), rows)
        XCTAssertEqual(counts(on).prefix(2), ["1,140", "3"])

        // Tuesday morning.
        let morning = try made.day(tuesday, 5, 30, rows: [Row(tuesday, 0)])
        book = book.seen(morning)
        let won = callItModel(book, morning)
        XCTAssertEqual(Heard.page(won), [
            "You got Tuesday right. You got 156 back, 56 more than you put in.", "Come back later today", "Send to a friend, button",
            "Tue, Jan 5, Picked Closed, You got 156 back, 56 more than you put in",
        ] + rows)
        XCTAssertEqual(won.rows.map { $0.isWon }, [true, true, true, true], "\"Right\" is as dark as \"+56\"")
        XCTAssertEqual(Heard.seen(won), ["You were right", "+56", "Your picks", "14 of 17 right"])
        XCTAssertEqual(counts(won), ["1,296", "4", "14 of 17 right", "Right this year: you 14 of 17, the forecast 15 of 17.", "Best streak 6"])
    }

    // An amount ----------------------------------------------------------------------------------

    /// Each amount names what both sides would bring, its button what a tap does, and the book takes it at that number.
    /// With none chosen, or one that is not there, the page has the numbers alone.
    func testEachAmount() throws {
        let evening = try made.evening()
        let rich = try book(#"{"version":1,"flakes":2000,"streak":0,"open":[],"past":[]}"#)
        let wins = [50: ["78", "139"], 100: ["156", "278"], 250: ["391", "694"], 500: ["781", "1,389"]]
        for side in CallSide.allCases {
            let word = side == CallSide.closed ? "Closed" : "Open"
            let picked = rich.picking(side, in: evening)
            let page = callItModel(picked, evening)
            let card = try XCTUnwrap(page.question?.card)
            XCTAssertNil(card.stake)
            XCTAssertNil(card.put, "nothing is chosen for the person")
            XCTAssertNil(card.sale)
            XCTAssertEqual(card.amounts.map { $0.number.drawnString }, ["50", "100", "250", "500"])
            XCTAssertEqual(card.amounts.map { $0.spoken.drawnString }, ["50 flakes", "100 flakes", "250 flakes", "500 flakes"])
            XCTAssertEqual(page.choosing(nil), page)
            XCTAssertEqual(page.choosing(75), page)
            for amount in card.amounts {
                let chosen = page.choosing(amount.flakes)
                XCTAssertEqual(chosen.question?.tiles, page.question?.tiles, "the tiles stay as they are")
                XCTAssertEqual(chosen.question?.tiles.map { $0.canTap }, [true, true], "the side can still change")
                let put = try XCTUnwrap(chosen.question?.card?.put)
                let brings = try XCTUnwrap(wins[amount.flakes])[side == .closed ? 0 : 1]
                XCTAssertEqual(put.button.shown.drawnString, "Put \(amount.flakes), get \(brings)")
                XCTAssertEqual(put.button.spoken.drawnString, "Put \(amount.flakes) on \(word). Get \(brings) flakes.")
                XCTAssertEqual(chosen.question?.fine?.shown.drawnString, "Lose \(amount.flakes) if you’re wrong")
                XCTAssertEqual(try Heard.plain(XCTUnwrap(chosen.question?.fine).spoken), "Lose \(amount.flakes) if you’re wrong. You can sell until 9 PM.")
                let on = picked.putting(put.flakes, for: put.wins, in: evening)
                XCTAssertEqual(on.flakes, 2_000 - amount.flakes)
                XCTAssertEqual(callItModel(on, evening).question?.card?.stake?.wins?.drawnString, "Get \(brings)")
                XCTAssertEqual(callItModel(on, evening).choosing(amount.flakes), callItModel(on, evening), "there is none to choose any more")
                XCTAssertEqual(page.choosing(50).choosing(amount.flakes), chosen, "another one instead")
            }
        }
        // The hour is the reader's; on a phone whose clock the app does not know it is left out.
        let west = try made.evening(place: MadeEvening.Place(reader: "America/Los_Angeles"))
        let there = callItModel(rich.picking(.closed, in: west), west).choosing(50).question?.fine
        XCTAssertEqual(try Heard.plain(XCTUnwrap(there).spoken), "Lose 50 if you’re wrong. You can sell until 7 PM.")
        let nowhere = MySchoolInput(
            closings: evening.closings, predictions: evening.predictions, season: evening.season, school: 1, record: evening.record, schoolZone: evening.schoolZone,
            viewerZone: nil, now: evening.now
        )
        let bare = callItModel(rich.picking(.closed, in: nowhere), nowhere).choosing(50).question?.fine
        XCTAssertEqual(try Heard.plain(XCTUnwrap(bare).spoken), "Lose 50 if you’re wrong.")
    }

    // Flakes on ----------------------------------------------------------------------------------

    /// From the tap until the day is over, whatever comes: the chance the same, up and down, no new file, 9 PM, a posting,
    /// the day. The side stands and cannot be tapped; what the other one says is there while the card has the button for it.
    func testFromTheTapToTheDay() throws {
        let on = CallItBook().picking(.open, with: 100, in: try made.evening())
        let open = "Open, 36%. Get 278 flakes, selected"
        let bare = "Open, Get 278 flakes, selected"
        let closed = "Closed, 64% chance of no school"
        let on100 = ["100 on Open", "Get 278"]
        let still = "Picks close at 9 PM. You’ll know by Tuesday afternoon."
        let locked = "Picks for Tuesday are locked. You’ll know by Tuesday afternoon."
        let paused = "Flakes are paused until the next update. "
        let send = "Send to a friend, button"
        let steps: [(String, MySchoolInput, [String])] = [
            ("at once", try made.evening(), [closed + ". Sell to switch", open] + on100 + ["Sell for 100, button", send]),
            ("down to 40%", try made.evening(chance: 40), ["Closed, 40% chance of no school. Sell to switch", "Open, 60%. Get 278 flakes, selected", "100 on Open", "The chance went from 36% to 60%", "Sell for 166, button", send]),
            ("up to 99%", try made.evening(chance: 99), ["Closed, 99% chance of no school. Sell to switch", "Open, 1%. Get 278 flakes, selected", "100 on Open", "The chance went from 36% to 1%", "Sell for 2, button", send]),
            ("no new closings file for half an hour", try made.evening(age: 30), [closed, open] + on100 + [paused + still, send]),
            ("9 PM", try made.evening(21, 0), [closed, open] + on100 + [locked, send]),
            ("a closing is posted", try made.evening(rows: [Row(tuesday, 0)]), ["Closed", bare] + on100 + [locked]),
            ("a late start is", try made.evening(rows: [Row(tuesday, 1)]), ["Closed", bare] + on100 + [locked]),
            ("10 AM of the day", try made.day(10, 0), ["Closed", bare] + on100 + [locked]),
        ]
        for (name, input, words) in steps {
            let model = callItModel(on.seen(input), input)
            XCTAssertEqual(pick(model), words, name)
            XCTAssertEqual(model.question?.tiles.map { $0.canTap }, [false, false], name)
            // Where the button takes the line's place it is said with the question.
            XCTAssertEqual(model.question?.unshown?.drawnString.replacingOccurrences(of: SiteFormat.noBreakSpace, with: " "), model.question?.card?.sale == nil ? nil : still, name)
        }
        // With no chance to sell at, and with no file at all, picks are open and nothing can be sold.
        let evening = try made.evening()
        for (name, predictions, closings) in [("no chance file", nil, evening.closings), ("no closings file", evening.predictions, nil)] as [(String, PredictionsFile?, ClosingsFile?)] {
            var bare = MySchoolInput(
                closings: closings, predictions: predictions, season: evening.season, school: 1, record: evening.record, schoolZone: evening.schoolZone,
                viewerZone: evening.viewerZone, now: evening.now
            )
            bare.reads = evening.reads
            let words = pick(callItModel(on, bare)).filter { $0 != send }
            XCTAssertEqual(words, (predictions == nil ? ["Closed", "Open, Get 278 flakes, selected"] : ["Closed, 64% chance of no school", open]) + on100 + [paused + "You’ll know by Tuesday afternoon."], name)
        }
    }

    /// The price on the page is the one the book sells at, at every chance.
    func testThePriceIsTheBooks() throws {
        let on = CallItBook().picking(.closed, with: 250, in: try made.evening(chance: 30))
        for chance in [1, 15, 29, 30, 31, 60, 99] {
            let evening = try made.evening(chance: chance)
            let card = try XCTUnwrap(callItModel(on, evening).question?.card)
            let sale = try XCTUnwrap(card.sale)
            XCTAssertEqual(sale.button.drawnString, "Sell for \(sale.price)")
            XCTAssertEqual(card.stake?.move?.shown.drawnString, chance == 30 ? nil : "30% → \(chance)%")
            XCTAssertEqual(card.stake?.move?.spoken.drawnString, chance == 30 ? nil : "The chance went from 30% to \(chance)%")
            XCTAssertEqual(on.selling(for: sale.price, in: evening).flakes, 750 + sale.price, "\(chance)%")
        }
    }

    /// What flakes are is one tap away on every evening, whatever stands on the page: before a pick, with one, with flakes on
    /// it, sold, paused, late, and once they were won.
    func testHowItWorksIsThereWheneverFlakesAre() throws {
        let evening = try made.evening()
        let picked = CallItBook().picking(.closed, in: evening)
        let put = picked.putting(100, for: 156, in: evening)
        let won = put.seen(try made.day(6, 0, rows: [Row(tuesday, 0)]))
        for (book, input) in [
            (CallItBook(), evening), (picked, evening), (put, evening), (put.selling(for: 100, in: evening), evening), (picked, try made.evening(chance: 19)),
            (put, try made.evening(age: 30)), (put, try made.evening(22, 0)), (won, try made.evening("2027-01-13")), (won, try made.day(6, 0)),
        ] {
            let works = callItModel(book, input).howItWorks
            XCTAssertEqual(works.words(allRules: false).map { $0.drawnString }, CallItTests.howItWorks)
            XCTAssertEqual(works.words(allRules: true).map { $0.drawnString }.prefix(CallItTests.allRules.count), CallItTests.allRules[...])
        }
    }

    // The other cards ----------------------------------------------------------------------------

    /// After a sale the pick is free again: the side can change, and the card says what they were sold for until picks close.
    func testAfterASale() throws {
        let later = try made.evening(chance: 79)
        let free = "Picks close at 9 PM. You’ll know by Tuesday afternoon."
        let sold = CallItBook().picking(.closed, with: 100, in: try made.evening()).selling(for: 123, in: later)
        for (book, tiles) in [
            (sold, ["Closed, 79% chance of no school, selected, button", "Open, 21%, button"]),
            (sold.picking(.open, in: later), ["Closed, 79% chance of no school, button", "Open, 21%, selected, button"]),
        ] {
            XCTAssertEqual(pick(callItModel(book, later)), tiles + ["Sold for 123. Your pick still counts. " + free, "Send to a friend, button"])
        }
        let night = try made.evening(21, 0)
        XCTAssertEqual(pick(callItModel(sold, night)), ["Closed, 64% chance of no school, selected", "Open, 36%", "Picks for Tuesday are locked. You’ll know by Tuesday afternoon.", "Send to a friend, button"])
        // One flake.
        let gone = try made.evening(chance: 1)
        let one = CallItBook().picking(.closed, with: 50, in: try made.evening()).selling(for: 1, in: gone)
        XCTAssertEqual(callItModel(one, gone).question?.fine?.shown.drawnString, "Sold for 1. Your pick still counts.")
    }

    /// Why no flakes go on, where the chance would let them: a word and no button. With no side picked yet none of it is
    /// said, nor is anything promised.
    func testWhyNoneGoOn() throws {
        let evening = try made.evening()
        let days = (10...21).map { "\"2026-12-\($0)\"" }.joined(separator: ",")
        let used = try book(#"{"version":1,"flakes":1000,"streak":0,"open":[],"past":[],"evenings":{"from":2026,"days":["# + days + "]}}")
        let there = CallItBook().picking(.open, with: 100, in: try made.evening(place: MadeEvening.Place(school: 3)))
        let cases: [(String, CallItBook, MySchoolInput)] = [
            ("You used all 12 flake nights this year.", used, evening),
            ("Your flakes are on another school tonight.", there, evening),
            ("Flakes are paused until the next update.", CallItBook(), try made.evening(age: 30)),
        ]
        for (words, book, input) in cases {
            XCTAssertEqual(pick(callItModel(book.picking(.closed, in: input), input)), [
                "Closed, 64% chance of no school, selected, button", "Open, 36%, button",
                words + " Picks close at 9 PM. You’ll know by Tuesday afternoon.",
                "Send to a friend, button",
            ])
            XCTAssertEqual(pick(callItModel(book, input)), [
                "Closed, 64% chance of no school, button", "Open, 36%, button", "Picks close at 9 PM.",
            ], words)
        }
        // Outside 20% to 80% there is no card, whatever was used up; and none with too few flakes for the least amount.
        for chance in [1, 19, 81, 99] {
            let input = try made.evening(chance: chance)
            for book in [used, there, CallItBook()] {
                let model = callItModel(book.picking(.closed, in: input), input)
                XCTAssertNil(model.question?.card, "\(chance)%")
                XCTAssertEqual(model.question?.fine?.spoken.drawnString.contains("lakes"), false, "\(chance)%")
            }
        }
    }

    // The question to the person -----------------------------------------------------------------

    /// It stands in the result's place, over the next evening's question, until it is answered; its pick is a row that
    /// waits, and no result of another day comes before it.
    func testTheQuestion() throws {
        let day = try made.day(chance: 30, nothing: true)
        let asks = ["No closing was up for Tuesday when we checked. Was your school closed or remote?", "Yes, button", "No, button"]
        let next = [
            "Closed or open Wednesday?", "Closed, 30% chance of no school, button", "Open, 70%, button",
            "Picks close at 9 PM.",
        ]
        let answers: [(CallSide, Bool, [String])] = [
            (.closed, true, ["You got Tuesday right. You got 156 back, 56 more than you put in.", "Send to a friend, button", "You got 156 back, 56 more than you put in"]),
            (.closed, false, ["No closing was up for Tuesday when we checked, so Open wins.", "Send to a friend, button", "Lost 100"]),
            (.open, true, ["You said Tuesday was closed or remote, so Closed wins.", "Send to a friend, button", "Lost 100"]),
            (.open, false, ["No closing was up for Tuesday when we checked, so Open wins. You got 278 back, 178 more than you put in.", "Send to a friend, button", "You got 278 back, 178 more than you put in"]),
        ]
        for (side, noSchool, words) in answers {
            let asking = CallItBook().picking(side, with: 100, in: try made.evening()).seen(day)
            let row = "Tue, Jan 12, Picked \(side == .closed ? "Closed" : "Open"), "
            let model = callItModel(asking, day)
            XCTAssertEqual(Heard.page(model), asks + [next[0], next[3]] + next[1...2])
            XCTAssertEqual(Heard.seen(model), ["Was your school closed Tuesday?", "Yes", "No", "Closed or open Wednesday?", "Closed", "30%", "Open", "70%"])
            XCTAssertEqual(Heard.rows(callItRows(asking, "000000000002", shown: "2027-01-13")), [row + "Waiting"])
            XCTAssertEqual(model.asks?.side, side)
            XCTAssertNil(model.result)
            // The next pick can be made meanwhile, and the question stays.
            let both = asking.picking(.open, in: day)
            XCTAssertEqual(Heard.page(callItModel(both, day)).prefix(3), asks[...])
            XCTAssertEqual(callItRows(both, "000000000002", shown: "2027-01-13").map { $0.end.drawnString }, ["Waiting"])
            // Answered then, how that day went stays in the question's place until the tab is left, as the store asks for it.
            let answered = both.answering(noSchool: noSchool, in: day)
            XCTAssertEqual(callItModel(answered, day, answered: model.asks?.about).result?.words.drawnString, words[0])
            XCTAssertNil(callItModel(answered, day).result)
            let told = asking.answering(noSchool: noSchool, in: day)
            XCTAssertNil(callItModel(told, day).asks)
            XCTAssertEqual(Heard.page(callItModel(told, day)), words.dropLast() + next)
            XCTAssertEqual(Heard.rows(callItRows(told, "000000000002", shown: "2027-01-13")), [row + words[2]])
        }
        // On a Friday no question takes the page's place: the day's own is gone all the same.
        let friday = "2027-01-15"
        let after = try made.day(friday, nothing: true)
        let asking = CallItBook().picking(.closed, with: 100, in: try made.evening(friday)).seen(after)
        XCTAssertEqual(Heard.page(callItModel(asking, after)), [
            "No closing was up for Friday when we checked. Was your school closed or remote?", "Yes, button", "No, button",
            "Fri, Jan 15, Picked Closed, Waiting",
        ])
        // With a phone that has had no new file for days the weekday would not tell the day.
        let old = MySchoolInput(
            closings: day.closings, predictions: nil, season: day.season, school: 1, record: day.record, schoolZone: day.schoolZone, viewerZone: day.viewerZone,
            now: day.now + 8 * dayMs
        )
        let long = CallItBook().picking(.closed, with: 100, in: try made.evening()).seen(day)
        XCTAssertEqual(callItModel(long, old).asks?.words.spoken.drawnString, "No closing was up for Tue, Jan 12 when we checked. Was your school closed or remote?")
    }

    /// A result told before is not gone for good: it comes back once the person has answered, if nothing newer was told.
    func testAResultWaitsBehindTheQuestion() throws {
        let day = try made.day(nothing: true)
        let monday = #"{"school":"000000000002","day":"2027-01-11","closed":false,"percent":12,"flakes":0,"right":true}"#
        let start = try book(#"{"version":1,"flakes":1000,"streak":1,"open":[],"past":["# + monday + "]}")
        XCTAssertNotNil(callItModel(start, day).result)
        let asking = start.picking(.closed, with: 100, in: try made.evening()).seen(day)
        XCTAssertNil(callItModel(asking, day).result)
        XCTAssertNotNil(callItModel(asking, day).asks)
        XCTAssertEqual(
            callItModel(asking.answering(noSchool: true, in: day), day).result?.words.drawnString, "You got Tuesday right. You got 156 back, 56 more than you put in."
        )
    }

    /// Two days are asked about on one evening, and a third has been told in between. The answer to the first brings how
    /// that day went, over the newer result and over the question that is left; that one is asked once the tab is shown again.
    func testAnAnswerShowsItsOwnDay() throws {
        let wednesday = "2027-01-13"
        let friday = "2027-01-15"
        var book = CallItBook().picking(.closed, with: 100, in: try made.evening()).seen(try made.day(nothing: true))
        // Wednesday's was free and right, Thursday's had flakes on it too.
        book = book.picking(.open, in: try made.evening(wednesday)).seen(try made.day(wednesday, nothing: true))
        book = book.picking(.closed, with: 50, in: try made.evening("2027-01-14")).seen(try made.day("2027-01-14", nothing: true))
        XCTAssertEqual(book.past.map { $0.day }, [wednesday])
        let input = try made.day(friday, 9, 0)
        let asks = try XCTUnwrap(callItModel(book, input).asks)
        XCTAssertEqual(asks.words.spoken.drawnString, "No closing was up for Tuesday when we checked. Was your school closed or remote?")
        for (noSchool, words) in [(true, "You got Tuesday right. You got 156 back, 56 more than you put in."), (false, "No closing was up for Tuesday when we checked, so Open wins.")] {
            let told = book.answering(noSchool: noSchool, for: asks.about, in: input)
            let stays = callItModel(told, input, answered: asks.about)
            XCTAssertEqual(stays.result?.words.drawnString, words)
            XCTAssertNil(stays.result?.saysClosed)
            XCTAssertNil(stays.asks, "a second tap in the same place finds no button")
            // Another tap on the page, and a later look, leave it; so does what the store keeps then.
            XCTAssertEqual(callItModel(told.seen(input), input, keepsResult: true, answered: asks.about).result, stays.result)
            // Shown again, the tab asks about Thursday; that answered, it goes on with the newest day told.
            let next = callItModel(told, input)
            XCTAssertNil(next.result)
            XCTAssertEqual(next.asks?.words.spoken.drawnString, "No closing was up for Thursday when we checked. Was your school closed or remote?")
            let about = try XCTUnwrap(next.asks?.about)
            XCTAssertNotEqual(about, asks.about)
            let all = told.answering(noSchool: true, for: about, in: input)
            XCTAssertEqual(callItModel(all, input, answered: about).result?.words.drawnString, "You got Thursday right. You got 78 back, 28 more than you put in.")
            XCTAssertEqual(callItModel(all, input).result?.words.drawnString, "You got Thursday right. You got 78 back, 28 more than you put in.")
            // At another school the answer stands over nothing.
            XCTAssertNil(callItModel(told, try made.day(friday, 9, 0, place: MadeEvening.Place(school: 3)), answered: asks.about).result)
        }
    }

    // Results and rows ---------------------------------------------------------------------------

    /// Every way a pick with flakes on it can end, and one sold: its sentence, its row, and which rows are dark.
    func testResultsAndRows() throws {
        let evening = try made.evening()
        let closed = CallItBook().picking(.closed, with: 100, in: evening)
        let open = CallItBook().picking(.open, with: 100, in: evening)
        let quarter = CallItBook().picking(.closed, with: 250, in: evening)
        let dawn = try made.day(6, 0, rows: [Row(tuesday, 0)])
        let late = try made.day(changes: [(340, 1)])
        let nothing = try made.day(nothing: true)
        // The closing was up the evening before and gone by the day.
        let struck = try made.evening(22, 0, rows: [Row(tuesday, 0)])
        let calm = try made.day()
        let right = "You got Tuesday right."
        let posted = "Tuesday was posted closed or remote, so Closed wins."
        let none = "No closing was up for Tuesday when we checked, so Open wins."
        let cases: [(CallItBook, [MySchoolInput], String, String, Bool)] = [
            (closed, [dawn], right + " You got 156 back, 56 more than you put in.", "+56", true),
            (closed, [late], none, "−100", false),
            (open, [late], "No closing was up for Tuesday when we checked, so Open wins. You got 278 back, 178 more than you put in.", "+178", true),
            (open, [dawn], posted, "−100", false),
            (quarter, [struck, calm], "Tuesday doesn’t count. Your 250 flakes are back.", "250 back", false),
            (closed.selling(for: 100, in: evening), [dawn], right, "Sold for 100", false),
            (open.selling(for: 100, in: evening), [nothing], none, "Sold for 100", false),
            (open.selling(for: 100, in: evening), [dawn], posted, "Sold for 100", false),
            (quarter.selling(for: 250, in: evening), [struck, calm], "Tuesday doesn’t count.", "Sold for 250", false),
        ]
        for (book, inputs, words, row, isDark) in cases {
            let told = inputs.reduce(book) { $0.seen($1) }
            let last = try XCTUnwrap(inputs.last)
            let model = callItModel(told, last)
            XCTAssertEqual(model.result?.words.drawnString, words)
            XCTAssertEqual(callItRows(told, "000000000002", shown: nil).first?.end.drawnString, row)
            XCTAssertEqual(callItRows(told, "000000000002", shown: nil).first?.isWon, isDark, row)
            XCTAssertNil(model.result?.saysClosed, row)
        }
        // A Closed sold and then called wrong was a free pick at the end: the button is there.
        let sold = closed.selling(for: 100, in: evening).seen(nothing)
        XCTAssertEqual(callItModel(sold, nothing).result?.saysClosed?.drawnString, "My school was closed")
    }

    // The turn -----------------------------------------------------------------------------------

    /// With the tab left open a price goes by itself once its file is not live any more, 20 minutes after it was made or
    /// first held, whichever is first.
    func testAPriceGoesByTheClockAlone() throws {
        let minute: Int64 = 60_000
        let evening = try made.evening()
        let on = CallItBook().picking(.closed, with: 100, in: evening)
        let free = CallItBook().picking(.closed, in: evening)
        for (age, held, left) in [(5, 0, 15), (0, 0, 20), (5, 12, 8), (19, 3, 1)] as [(Int64, Int64, Int64)] {
            let input = try made.evening(age: age, held: held)
            for book in [on, free, CallItBook()] {
                XCTAssertEqual(callItModel(book, input).nextLook, left * minute + 1 + 250, "made \(age) min ago, held \(held)")
            }
            var later = MySchoolInput(
                closings: input.closings, predictions: input.predictions, season: input.season, school: 1, record: input.record, schoolZone: input.schoolZone,
                viewerZone: input.viewerZone, now: input.now + left * minute + 1
            )
            later.reads = LiveReads(settled: true, online: true, closingsHeldMs: (held + left) * minute + 1)
            XCTAssertEqual(callItModel(on, later).question?.fine?.shown.drawnString, "Flakes are paused until the next update")
            XCTAssertNil(callItModel(on, later).question?.card?.sale)
            XCTAssertNil(callItModel(free, later).question?.card)
        }
    }
}
