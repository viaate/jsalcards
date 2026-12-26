import Foundation
import XCTest
@testable import SnowlightCore

extension CallItBook {
    /// The three taps of an evening: a side, an amount and the button, at the chance the input shows.
    func picking(_ side: CallSide, with flakes: Int, in input: MySchoolInput) -> CallItBook {
        let picked = picking(side, in: input)
        guard let percent = offer(input)?.percent else {
            return picked
        }
        return picked.putting(flakes, for: CallIt.brings(flakes, on: side, percent: percent), in: input)
    }

    /// A tap on Yes or No under the question the page has for an input; with none, as one that comes too late.
    func answering(noSchool: Bool, in input: MySchoolInput) -> CallItBook {
        let about = callItModel(self, input).asks?.about ?? CallItAsked(school: input.record.id, day: "2027-01-12")
        return answering(noSchool: noSchool, for: about, in: input)
    }
}

/// Call it, flakes put on a pick and sold again (State/CallIt.swift): the two sums over every number they can meet,
/// each rule, each trick somebody could try, the question to the person, and what an old saved game becomes. On a
/// fake clock and made-up files: the fixtures' made-up schools, position 1 and 3 of a directory of 6, on Chicago's
/// clock but where a test says another. January 12, 2027 is a Tuesday. What is said on the screen meanwhile is
/// CallItFlakesWordsTests'.
final class CallItFlakesTests: XCTestCase {
    typealias Row = MadeEvening.Row
    private let made = MadeEvening()
    private let tuesday = "2027-01-12"

    /// A book of so many flakes and nothing else.
    private func book(_ flakes: Int = 1_000, more: String = "") throws -> CallItBook {
        return try XCTUnwrap(CallItBook.decode(Data(#"{"version":1,"flakes":\#(flakes),"streak":0,"open":[],"past":[]\#(more)}"#.utf8)))
    }

    /// What is kept on the phone and read back, as after the app was closed.
    private func again(_ book: CallItBook) throws -> CallItBook {
        return try XCTUnwrap(CallItBook.decode(try XCTUnwrap(book.stored())))
    }

    /// The card's word for an evening.
    private func card(_ book: CallItBook, _ input: MySchoolInput) throws -> CallItCard? {
        return book.card(try XCTUnwrap(callItOffer(input), "no pick can be made"), input)
    }

    /// A book with a pick for Tuesday and this many flakes on it, at 64% but where a test says another chance.
    private func on(_ side: CallSide = .closed, _ amount: Int = 100, chance: Int = 64, from start: CallItBook = CallItBook()) throws -> CallItBook {
        let evening = try made.evening(chance: chance)
        let put = start.picking(side, in: evening).putting(amount, for: CallIt.brings(amount, on: side, percent: chance), in: evening)
        XCTAssertEqual(put.flakes, start.flakes - amount, "\(amount) went on")
        return put
    }

    // The two sums -------------------------------------------------------------------------------

    /// Each amount, each chance flakes go on at and each chance they can be sold at, for both sides.
    func testNoSaleBringsMoreThanARightPick() {
        XCTAssertEqual(CallIt.brings(100, on: .closed, percent: 64), 156)
        XCTAssertEqual(CallIt.brings(100, on: .open, percent: 64), 278)
        XCTAssertEqual(CallIt.brings(500, on: .closed, percent: 20), 2_500)
        XCTAssertEqual(CallIt.worth(100, on: .closed, then: 64, now: 79), 123, "123.4, rounded down")
        XCTAssertEqual(CallIt.worth(100, on: .open, then: 64, now: 79), 58)
        XCTAssertEqual(CallIt.worth(250, on: .closed, then: 30, now: 60), 500, "twice the chance, twice the price")
        XCTAssertEqual(CallIt.worth(50, on: .closed, then: 80, now: 1), 1, "never nothing")
        var sales = 0
        for side in CallSide.allCases {
            for amount in CallIt.amounts {
                for then in CallIt.chances {
                    let brings = CallIt.brings(amount, on: side, percent: then)
                    let fair = Double(amount * 100) / Double(side == .closed ? then : 100 - then)
                    XCTAssertEqual(Double(brings), fair, accuracy: 0.5, "\(amount) on \(side) at \(then)%")
                    XCTAssertGreaterThan(brings, amount)
                    XCTAssertEqual(CallIt.worth(amount, on: side, then: then, now: then), amount, "an unchanged chance gives the amount back")
                    for now in 1...99 {
                        let worth = CallIt.worth(amount, on: side, then: then, now: now)
                        XCTAssertLessThanOrEqual(worth, brings, "\(amount) on \(side) at \(then)%, sold at \(now)%")
                        XCTAssertGreaterThanOrEqual(worth, 1)
                        XCTAssertLessThanOrEqual(worth, CallIt.soldMost)
                        sales += 1
                    }
                }
            }
        }
        XCTAssertEqual(sales, 2 * 24_156)
    }

    /// The 100 of a pick kept before there were amounts, at every chance it can have been made at: what it brought
    /// then, 1,000 at most, and no more than that at a sale.
    func testAnOldPicksHundred() {
        for percent in 1...99 {
            for side in CallSide.allCases {
                let share = side == .closed ? percent : 100 - percent
                XCTAssertEqual(CallIt.brings(100, on: side, percent: percent), min(1_000, (2 * 100 * 100 + share) / (2 * share)), "\(side) at \(percent)%")
                for now in 1...99 {
                    XCTAssertLessThanOrEqual(CallIt.worth(100, on: side, then: percent, now: now), 1_000, "\(side) at \(percent)%, sold at \(now)%")
                }
            }
        }
    }

    // The pick -----------------------------------------------------------------------------------

    /// Rules 1, 3 and 4: free at any chance, its side changed for nothing, and counted all the same.
    func testAPickIsFree() throws {
        for chance in [1, 19, 20, 64, 80, 99] {
            let evening = try made.evening(chance: chance)
            let picked = CallItBook().picking(.closed, in: evening)
            XCTAssertEqual(picked.flakes, 1_000, "\(chance)%")
            XCTAssertEqual(picked.open.first?.flakes, 0)
            let changed = picked.picking(.open, in: evening)
            XCTAssertEqual(changed.open.map { $0.side }, [.open])
            XCTAssertEqual(changed.flakes, 1_000)
            for (book, isRight) in [(picked, true), (changed, false)] {
                let told = book.seen(try made.day(rows: [Row(tuesday, 0)]))
                XCTAssertEqual(told.flakes, 1_000, "a free pick wins and loses no flakes")
                XCTAssertEqual(told.streak, isRight ? 1 : 0)
                XCTAssertEqual(told.year?.told, 1)
                XCTAssertEqual(told.year?.yours, isRight ? 1 : 0)
            }
        }
    }

    /// With flakes on it, sold or not, a pick counts as a free one does.
    func testEveryPickCountsForTheStreak() throws {
        let sold = try on().selling(for: 100, in: made.evening())
        for (book, flakes) in [(try on(), 1_056), (sold, 1_000), (CallItBook().picking(.closed, in: try made.evening()), 1_000)] {
            let right = book.seen(try made.day(rows: [Row(tuesday, 2)]))
            XCTAssertEqual(right.streak, 1)
            XCTAssertEqual(right.flakes, flakes)
            XCTAssertEqual(right.year?.yours, 1)
            let wrong = book.seen(try made.day(rows: [Row(tuesday, 1)]))
            XCTAssertEqual(wrong.streak, 0)
            XCTAssertEqual(wrong.year?.told, 1)
            XCTAssertEqual(wrong.year?.yours, 0)
        }
    }

    // Putting flakes on --------------------------------------------------------------------------

    /// Rule 5, and the first trick: Closed at 1% in the hope of a storm, or Open at 1% every night.
    func testFlakesGoOnFromTwentyToEightyPercent() throws {
        for chance in 1...99 {
            let evening = try made.evening(chance: chance)
            let isOn = (20...80).contains(chance)
            for side in CallSide.allCases {
                let picked = CallItBook().picking(side, in: evening)
                XCTAssertEqual(try card(picked, evening), isOn ? .amounts([50, 100, 250]) : nil, "\(chance)%")
                let put = picked.putting(50, for: CallIt.brings(50, on: side, percent: chance), in: evening)
                XCTAssertEqual(put.flakes, isOn ? 950 : 1_000, "\(chance)%")
                XCTAssertEqual(put == picked, !isOn)
            }
        }
    }

    /// Rule 6: a quarter of what the person has, and no amount but the four.
    func testAQuarterAtMost() throws {
        let evening = try made.evening()
        let shown: [(flakes: Int, amounts: [Int])] = [
            (200, [50]), (399, [50]), (400, [50, 100]), (999, [50, 100]), (1_000, [50, 100, 250]), (1_999, [50, 100, 250]), (2_000, [50, 100, 250, 500]),
            (1_000_000, [50, 100, 250, 500]),
        ]
        for (flakes, amounts) in shown {
            let picked = try book(flakes).picking(.closed, in: evening)
            XCTAssertEqual(try card(picked, evening), .amounts(amounts), "\(flakes)")
            for amount in [-100, -1, 0, 1, 49, 50, 75, 100, 250, 500, 1_000] {
                let put = picked.putting(amount, for: CallIt.brings(amount, on: .closed, percent: 64), in: evening)
                XCTAssertEqual(put.flakes, amounts.contains(amount) ? flakes - amount : flakes, "\(amount) of \(flakes)")
                XCTAssertEqual(put.open.first?.flakes, amounts.contains(amount) ? amount : 0)
            }
        }
    }

    /// Rules 9 and 10: at the chance shown when they went on, which can be another than the pick was made at; and
    /// only at the number that stood on the page.
    func testWhatFlakesBring() throws {
        let evening = try made.evening(chance: 64)
        XCTAssertEqual(CallItBook().putting(100, for: 156, in: evening), CallItBook(), "no pick to put them on")
        let picked = CallItBook().picking(.closed, in: try made.evening(chance: 50))
        for wrong in [155, 157, 200, 278, 0] {
            XCTAssertEqual(picked.putting(100, for: wrong, in: evening), picked, "\(wrong) is not the number for 64%")
        }
        let put = picked.putting(100, for: 156, in: evening)
        XCTAssertEqual(put.flakes, 900)
        XCTAssertEqual(put.open.first?.percent, 64)
        XCTAssertEqual(put.open.first?.pays, 156)
        XCTAssertEqual(put.putting(100, for: 156, in: evening), put, "once")
        XCTAssertEqual(put.putting(50, for: 78, in: evening), put)
        // Right, wrong by a late start that was posted, and a closing seen the evening before and struck out.
        XCTAssertEqual(put.seen(try made.day(rows: [Row(tuesday, 0)])).flakes, 1_056)
        XCTAssertEqual(put.seen(try made.day(rows: [Row(tuesday, 1)])).flakes, 900)
        let struck = put.seen(try made.evening(rows: [Row(tuesday, 0)])).seen(try made.day())
        XCTAssertEqual(struck.past.first?.end, .returned)
        XCTAssertEqual(struck.flakes, 1_000)
        XCTAssertEqual(try on(.open, 250).seen(try made.day(rows: [Row(tuesday, 1)])).flakes, 1_444, "250 on Open at 36%")
    }

    /// The second trick: no change of side while flakes are on, or the storm's chance would move the pick for nothing.
    func testTheSideStandsWhileFlakesAreOn() throws {
        let put = try on(.closed, chance: 30)
        let calmer = try made.evening(chance: 21)
        XCTAssertEqual(put.picking(.open, in: calmer), put)
        let sold = put.selling(for: 70, in: calmer)
        XCTAssertEqual(sold.flakes, 970)
        let changed = sold.picking(.open, in: calmer)
        XCTAssertEqual(changed.open.first?.side, .open)
        XCTAssertEqual(changed.flakes, 970)
        XCTAssertEqual(try card(changed, calmer), .sold(70), "and no flakes go on it again")
    }

    // Selling ------------------------------------------------------------------------------------

    /// Rules 11 to 13, and the third trick: put on and sell again and again.
    func testASale() throws {
        let put = try on()
        XCTAssertEqual(try card(put, made.evening()), .on(price: 100), "an unchanged chance gives the amount back")
        let later = try made.evening(20, 20, chance: 79)
        XCTAssertEqual(try card(put, later), .on(price: 123))
        for wrong in [100, 122, 124, 0, -123] {
            XCTAssertEqual(put.selling(for: wrong, in: later), put, "\(wrong) is an old number")
        }
        let sold = put.selling(for: 123, in: later)
        XCTAssertEqual(sold.flakes, 1_023)
        XCTAssertEqual(sold.open.count, 1, "the pick stays")
        XCTAssertEqual(sold.open.first?.sold, 123)
        XCTAssertEqual(try card(sold, later), .sold(123))
        XCTAssertEqual(sold.selling(for: 123, in: later), sold)
        for amount in CallIt.amounts {
            XCTAssertEqual(sold.putting(amount, for: CallIt.brings(amount, on: .closed, percent: 79), in: later), sold, "no flakes again that evening")
        }
        XCTAssertEqual(try again(sold), sold)
        for (row, streak) in [(0, 1), (1, 0)] {
            let told = sold.seen(try made.day(rows: [Row(tuesday, row)]))
            XCTAssertEqual(told.flakes, 1_023, "sold flakes are out of the pick")
            XCTAssertEqual(told.streak, streak)
        }
        let struck = sold.seen(try made.evening(rows: [Row(tuesday, 0)])).seen(try made.day())
        XCTAssertEqual(struck.past.first?.end, .returned)
        XCTAssertEqual(struck.flakes, 1_023)
        // Past 80% and under 20% a sale goes on, though nothing new could be put on.
        XCTAssertEqual(put.selling(for: 148, in: try made.evening(chance: 95)).flakes, 1_048)
        XCTAssertEqual(put.selling(for: 1, in: try made.evening(chance: 1)).flakes, 901)
    }

    /// Rule 14, and the trick of a sale after a closing is posted: nothing goes on and nothing is sold once a row of any
    /// kind is up for the day, or from 9 PM on, by the phone's clock or by a file's own stamp.
    func testNothingOnceItIsPostedOrLate() throws {
        let picked = CallItBook().picking(.closed, in: try made.evening())
        let put = try on()
        func refuses(_ input: MySchoolInput, _ why: String, line: UInt = #line) {
            XCTAssertEqual(picked.putting(100, for: 156, in: input), picked, why, line: line)
            XCTAssertEqual(put.selling(for: 100, in: input), put, why, line: line)
        }
        for status in 0...3 {
            refuses(try made.evening(rows: [Row(tuesday, status)]), "status \(status) is posted")
        }
        refuses(try made.evening(21, 0), "9 PM")
        refuses(try made.evening(20, 59, age: -2), "the file was made at 9:01 PM, and the phone's clock is slow")
        XCTAssertEqual(put.selling(for: 100, in: try made.evening(20, 59)).flakes, 1_000)
        XCTAssertEqual(picked.putting(100, for: 156, in: try made.evening(20, 59)).flakes, 900)
    }

    /// The trick of no network, and of a phone's clock set back: a price stands for as long as My School calls the
    /// closings file live, 20 minutes from when it was made and from when the phone first had it, and no longer.
    func testAnOldPriceIsPaused() throws {
        let put = try on()
        let picked = CallItBook().picking(.closed, in: try made.evening())
        for (age, held, isLive) in [(20, 0, true), (21, 0, false), (89, 0, false), (5, 20, true), (5, 21, false), (0, 60, false), (-2, 0, true), (-3, 0, false)] as [(Int64, Int64, Bool)] {
            let evening = try made.evening(age: age, held: held)
            XCTAssertEqual(try card(put, evening), .on(price: isLive ? 100 : nil), "made \(age) min ago, held \(held)")
            XCTAssertEqual(put.selling(for: 100, in: evening).flakes, isLive ? 1_000 : 900)
            XCTAssertEqual(try card(picked, evening), isLive ? .amounts([50, 100, 250]) : .paused)
            XCTAssertEqual(picked.putting(100, for: 156, in: evening).flakes, isLive ? 900 : 1_000)
        }
        // Had for ten hours, 9 PM must have struck since: there is no pick at all.
        let long = try made.evening(age: 0, held: 600)
        XCTAssertNil(callItOffer(long))
        XCTAssertEqual(put.selling(for: 100, in: long), put)
        XCTAssertEqual(picked.putting(100, for: 156, in: long), picked)
        // The free pick needs no fresh file: its side changes as before.
        XCTAssertEqual(picked.picking(.open, in: try made.evening(age: 30)).open.first?.side, .open)
        // And it is My School's own word, on the same files.
        for age in [19, 20, 21] as [Int64] {
            let evening = try made.evening(age: age)
            XCTAssertEqual(mySchoolModel(evening).freshness?.drawnString.contains("Live"), try card(put, evening) == .on(price: 100), "\(age) min")
        }
    }

    /// The trick of a closing that comes and goes: up at 6:30 PM and gone from the file an hour later, with the chance
    /// still at 64% of before it. The pick that saw it is free to change; flakes are neither put on it at that price nor
    /// sold. For a pick made at another school, and for one that saw a late start, nothing is different.
    func testAClosingSeenAndGoneHasNoPrice() throws {
        let gone = try made.evening(19, 40)
        for (side, wins) in [(CallSide.closed, 156), (.open, 278)] {
            let picked = CallItBook().picking(side, in: try made.evening(18, 0))
            let put = try again(picked.putting(100, for: wins, in: try made.evening(18, 0)))
            for status in [0, 2] {
                let up = try made.evening(18, 30, rows: [Row(tuesday, status)])
                let free = try again(picked.seen(up).seen(gone))
                XCTAssertEqual(free.open.first?.posted, true)
                XCTAssertEqual(try card(free, gone), .paused)
                XCTAssertEqual(free.putting(100, for: wins, in: gone), free)
                XCTAssertEqual(free.picking(side == .closed ? .open : .closed, in: gone).open.first?.side, side == .closed ? .open : .closed)
                let held = try again(put.seen(up).seen(gone))
                XCTAssertEqual(try card(held, gone), .on(price: nil))
                XCTAssertEqual(held.selling(for: 100, in: gone), held)
                XCTAssertEqual(try card(held, try made.evening(20, 30, chance: 79)), .on(price: nil), "and at no later chance")
            }
            let delayed = put.seen(try made.evening(18, 30, rows: [Row(tuesday, 1)])).seen(gone)
            XCTAssertEqual(try card(delayed, gone), .on(price: 100))
            let elsewhere = put.seen(try made.evening(18, 30, place: MadeEvening.Place(school: 3), rows: [Row(tuesday, 0)])).seen(gone)
            XCTAssertEqual(try card(elsewhere, gone), .on(price: 100))
        }
    }

    // How often ----------------------------------------------------------------------------------

    /// Rule 7 and the trick of two schools: one pick with flakes an evening, over all schools, sold or not.
    func testOneSchoolAnEvening() throws {
        let other = MadeEvening.Place(school: 3)
        let evening = try made.evening()
        let there = try made.evening(place: other)
        let put = try on().picking(.open, in: there)
        XCTAssertEqual(put.open.count, 2, "the free pick is each school's own")
        XCTAssertEqual(try card(put, there), .elsewhere)
        XCTAssertEqual(put.putting(100, for: 278, in: there), put)
        let sold = put.selling(for: 100, in: evening)
        XCTAssertEqual(try card(sold, there), .elsewhere, "a sale does not give the evening back")
        XCTAssertEqual(sold.putting(100, for: 278, in: there), sold)
        XCTAssertEqual(try again(sold), sold)
        // The next evening is another one.
        let wednesday = try made.evening("2027-01-13", place: other)
        let next = sold.seen(try made.day(rows: [Row(tuesday, 0)])).picking(.open, in: wednesday)
        XCTAssertEqual(try card(next, wednesday), .amounts([50, 100, 250]))
        XCTAssertEqual(next.putting(100, for: 278, in: wednesday).evenings?.days, ["2027-01-12", "2027-01-13"])
    }

    /// Two schools in two time zones have one evening before one school day: the one in the west still has its own
    /// after the one in the east has closed, or settled.
    func testTwoTimeZonesOnOneEvening() throws {
        let east = MadeEvening.Place(zone: "America/New_York")
        let west = MadeEvening.Place(school: 3, zone: "Pacific/Honolulu")
        let first = try made.evening(20, 50, place: east)
        let put = CallItBook().picking(.closed, in: first).putting(100, for: 156, in: first)
        XCTAssertEqual(put.flakes, 900)
        // 9:20 PM in New York, 4:20 PM in Honolulu.
        let later = try made.evening(16, 20, place: west)
        XCTAssertGreaterThan(later.now, first.now)
        XCTAssertLessThan(later.now - first.now, 3_600_000)
        let both = put.picking(.closed, in: later)
        XCTAssertEqual(both.open.map { $0.zone }.sorted(), ["America/New_York", "Pacific/Honolulu"])
        XCTAssertEqual(try card(both, later), .elsewhere)
        XCTAssertEqual(both.putting(100, for: 156, in: later), both)
        // Closed in New York at 1 AM, 8 PM in Honolulu: told, and the evening is still used.
        let night = try made.evening(20, 10, place: west)
        let told = both.seen(try made.day(1, 10, rows: [Row(tuesday, 0)], place: east))
        XCTAssertEqual(told.past.count, 1)
        XCTAssertEqual(try card(told, night), .elsewhere)
        XCTAssertEqual(told.putting(100, for: 156, in: night), told)
        // The other way round: the west's evening is the later one, and the east's next day is its own.
        let wednesday = try made.evening("2027-01-13", 15, 40, place: east)
        XCTAssertEqual(try card(told.picking(.closed, in: wednesday), wednesday), .amounts([50, 100, 250]))
    }

    /// Rule 8 and the trick of a storm somewhere every night: 12 evenings a school year, sold or not, over all schools.
    func testTwelveEveningsASchoolYear() throws {
        var book = try book(100_000)
        let days = try made.pickDays(from: "2027-01-05", 14)
        for (count, day) in days.enumerated() {
            let place = MadeEvening.Place(school: count % 2 == 0 ? 1 : 3)
            let evening = try made.evening(day, place: place)
            book = book.picking(.closed, in: evening)
            guard count < 12 else {
                XCTAssertEqual(try card(book, evening), .used, "evening \(count + 1)")
                XCTAssertEqual(book.putting(50, for: 78, in: evening), book)
                continue
            }
            XCTAssertEqual(try card(book, evening), .amounts(CallIt.amounts), "evening \(count + 1)")
            book = book.putting(50, for: 78, in: evening)
            if count % 3 == 0 {
                book = book.selling(for: 50, in: evening)
            }
            XCTAssertEqual(book.evenings?.days.count, count + 1)
            book = try again(book.seen(try made.day(day, rows: [Row(day, 1)], place: place)))
            XCTAssertTrue(book.open.isEmpty)
        }
        XCTAssertEqual(book.evenings, CallItEvenings(from: 2026, days: Array(days.prefix(12))))
        // The free pick goes on, and an evening with no snow about says nothing of flakes.
        let calm = try made.evening(try XCTUnwrap(days.last), chance: 3)
        XCTAssertNil(try card(book, calm))
    }

    /// July 1: a pick's day says which school year it is of, and the first evening of a new one starts the count again.
    func testTheCountTurnsOnJulyFirst() throws {
        let full = CallItEvenings(from: 2026, days: (1...12).map { "2027-02-" + ($0 < 10 ? "0" : "") + String($0) })
        XCTAssertEqual(CallItEvenings.used(full, for: "2027-06-30").count, 12)
        XCTAssertEqual(CallItEvenings.used(full, for: "2027-07-01").count, 0)
        XCTAssertEqual(CallItEvenings.used(full, for: "2026-07-01").count, 12)
        XCTAssertEqual(CallItEvenings.used(full, for: "2026-06-30").count, 0)
        XCTAssertEqual(CallItEvenings.used(nil, for: "2027-01-12").count, 0)
        XCTAssertEqual(CallItEvenings.adding("2027-07-01", to: full), CallItEvenings(from: 2027, days: ["2027-07-01"]))
        XCTAssertEqual(CallItEvenings.adding("2027-02-20", to: full)?.days.count, 13, "how many are too many is the card's to say")
        // A game with last winter's twelve kept, in January.
        let old = try book(more: #","evenings":{"from":2025,"days":["2026-01-05","2026-01-06","2026-01-07","2026-01-08","2026-01-09","2026-01-12","2026-01-13","2026-01-14","2026-01-15","2026-01-20","2026-01-21","2026-01-22"]}"#)
        XCTAssertEqual(old.evenings?.days.count, 12)
        let evening = try made.evening()
        let put = old.picking(.closed, in: evening).putting(100, for: 156, in: evening)
        XCTAssertEqual(put.evenings, CallItEvenings(from: 2026, days: [tuesday]))
    }

    // The question to the person -----------------------------------------------------------------

    /// Rule 15, and the trick of Open every time at a school no list names: nothing was found and flakes are on, so the
    /// person is asked, and their word settles flakes, streak and record.
    func testThePersonIsAskedWhenNothingWasFound() throws {
        let day = try made.day(nothing: true)
        for side in CallSide.allCases {
            let put = try on(side)
            let asking = put.seen(day)
            XCTAssertEqual(asking.open.count, 1, "it waits for their word")
            XCTAssertEqual(asking.flakes, 900)
            XCTAssertEqual(asking.asks(day)?.pick.day, tuesday)
            XCTAssertEqual(asking.seen(day), asking)
            for noSchool in [true, false] {
                let told = asking.answering(noSchool: noSchool, in: day)
                let isRight = noSchool == (side == .closed)
                XCTAssertTrue(told.open.isEmpty)
                XCTAssertNil(told.asks(day))
                XCTAssertEqual(told.past.first?.end, isRight ? .won : .lost)
                XCTAssertEqual(told.past.first?.said, true)
                XCTAssertEqual(told.streak, isRight ? 1 : 0)
                XCTAssertEqual(told.year?.yours, isRight ? 1 : 0)
                XCTAssertEqual(told.year?.forecasts, noSchool ? 1 : 0, "the forecast called Closed at 64%")
                XCTAssertEqual(told.flakes, isRight ? (side == .closed ? 1_056 : 1_178) : 900)
                XCTAssertEqual(told.answering(noSchool: !noSchool, in: day), told, "said once")
                XCTAssertEqual(try again(told), told)
                XCTAssertEqual(told.told(day)?.canSayClosed, false, "their word was asked for already")
                XCTAssertEqual(told.sayingClosed(in: day), told)
            }
        }
        XCTAssertEqual(CallItBook().answering(noSchool: true, in: day), CallItBook())
        XCTAssertEqual(try on().answering(noSchool: true, in: try made.evening()), try on(), "not before its day is told")
    }

    /// Nobody is asked about a free pick or a sold one, nor where something was found: a closing or a late start.
    func testWhoIsNotAsked() throws {
        let nothing = try made.day(nothing: true)
        for book in [CallItBook().picking(.open, in: try made.evening()), try on(.open).selling(for: 100, in: made.evening())] {
            let told = book.seen(nothing)
            XCTAssertNil(told.asks(nothing))
            XCTAssertEqual(told.past.first?.end, .won, "Open wins")
            XCTAssertNil(told.past.first?.said)
            XCTAssertEqual(told.flakes, 1_000)
        }
        for change in [0, 1, 2, 3] {
            let found = try made.day(changes: [(340, change)])
            let told = try on().seen(found)
            XCTAssertNil(told.asks(found), "status \(change)")
            XCTAssertEqual(told.past.first?.end, change == 0 || change == 2 ? .won : .lost)
        }
    }

    /// A closing on Tuesday whose row was gone by the evening, 250 put on Wednesday then, and nothing found on Wednesday:
    /// the one new day of the season's count is Tuesday's, so on Thursday neither side is told by it. The day's file, or
    /// the host's word that there is none, lets the person be asked; while it can't be read the pick waits.
    func testAClosingGoneByTheEveningIsNotThePicksDay() throws {
        let wednesday = "2027-01-13"
        let start = try XCTUnwrap(CallItBook.decode(Data(#"{"version":1,"flakes":1000,"streak":3,"open":[],"past":[]}"#.utf8)))
        func opened(_ word: DayWord?, _ book: CallItBook, day: String = "2027-01-14", closed: Int = 3) throws -> (book: CallItBook, input: MySchoolInput) {
            var input = try made.day(day, 10, 0, closed: closed)
            input.days?.said[try XCTUnwrap(LiveDay(wednesday))] = word
            return (try again(book).seen(input), input)
        }
        let read = try XCTUnwrap(try made.day(wednesday, nothing: true).days?.word(of: wednesday))
        for side in CallSide.allCases {
            let evening = try made.evening(wednesday)
            let put = start.picking(side, in: evening).putting(250, for: CallIt.brings(250, on: side, percent: 64), in: evening)
            XCTAssertEqual(put.flakes, 750)
            for (what, word, asks) in [("read", read, true), ("none", .absent, true), ("given up", .failed(isGivenUp: true), false), ("on its way", nil, false)] as [(String, DayWord?, Bool)] {
                let (book, input) = try opened(word, put)
                XCTAssertEqual(book.asks(input) != nil, asks, "\(what), \(side)")
                XCTAssertEqual(book.open.count, 1, "\(what), \(side)")
                XCTAssertEqual(book.flakes, 750, "\(what), \(side)")
                XCTAssertEqual(book.streak, 3, "\(what), \(side)")
                XCTAssertEqual(book.days(input), asks ? [] : [LiveDay(wednesday)], "its file is still asked for: \(what)")
            }
            // Never read: a week on the flakes come back and the streak stays.
            let (back, _) = try opened(.failed(isGivenUp: true), put, day: "2027-01-20")
            XCTAssertEqual(back.past.first?.end, .returned)
            XCTAssertEqual(back.flakes, 1_000)
            XCTAssertEqual(back.streak, 3)
            // Tuesday's closing still up that evening is known to be Tuesday's: then the count tells Wednesday.
            let seen = try made.evening(wednesday, rows: [Row(tuesday, 0)])
            let known = start.picking(side, in: seen).putting(250, for: CallIt.brings(250, on: side, percent: 64), in: seen)
            let (none, asked) = try opened(.failed(isGivenUp: true), known)
            XCTAssertNotNil(none.asks(asked), "one new day, Tuesday's")
            XCTAssertEqual(try opened(.failed(isGivenUp: true), known, closed: 4).book.past.first?.end, side == .closed ? .won : .lost, "two new days")
        }
    }

    /// The streak is the days' own: four days called right or wrong, some of them told at once and some only by the
    /// person's word after the last, make the streak they make in their order. And so with a wrong Closed set aside.
    func testTheStreakIsInTheOrderOfTheDays() throws {
        let days = [tuesday, "2027-01-13", "2027-01-14", "2027-01-15"]
        let evenings = try days.map { try made.evening($0) }
        let over = try days.map { try made.day($0, nothing: true) }
        let row = #"{"school":"000000000002","day":"2027-01-0N","closed":false,"percent":3,"flakes":0,"right":true}"#
        let rows = ["8", "7", "6"].map { row.replacingOccurrences(of: "N", with: $0) }.joined(separator: ",")
        // The streak of 3 there is, with its rows, and older than the rows that are kept.
        let starts = try ["", rows].map { try XCTUnwrap(CallItBook.decode(Data(#"{"version":1,"flakes":1000,"streak":3,"open":[],"past":[\#($0)]}"#.utf8))) }
        func streak(_ rights: [Bool]) -> (last: Int, best: Int) {
            return rights.reduce((3, 3)) { ran, right in (right ? ran.0 + 1 : 0, max(ran.1, right ? ran.0 + 1 : 0)) }
        }
        var asides = 0
        for kind in 0..<512 {
            let start = starts[kind / 256]
            let rights = days.indices.map { kind >> ($0 * 2) & 1 == 1 }
            let lates = days.indices.map { kind >> ($0 * 2) & 2 == 2 }
            var book = start
            for at in days.indices {
                // Nothing is found for any of them, so a free Open is right at once, a free Closed wrong, and one with
                // flakes on it waits for the person's word.
                book = book.picking(rights[at] && !lates[at] ? .open : .closed, in: evenings[at])
                book = lates[at] ? book.putting(100, for: 156, in: evenings[at]) : book
                book = book.seen(over[at])
            }
            let last = try XCTUnwrap(over.last)
            for at in days.indices where lates[at] {
                XCTAssertEqual(book.asks(last)?.pick.day, days[at])
                book = try again(book.answering(noSchool: rights[at], in: last))
            }
            let what = zip(rights, lates).map { ($0 ? "right" : "wrong") + ($1 ? " late" : "") }.joined(separator: ", ")
            XCTAssertTrue(book.open.isEmpty, what)
            XCTAssertEqual(book.streak, streak(rights).last, what)
            // And so is the best one: a run told over a day that turns out wrong is no run, and one that a late day joins is.
            // But for a run older than the rows, which two wrong ones ended before the late day that lengthens it was told.
            XCTAssertGreaterThanOrEqual(book.best, max(3, book.streak), what)
            XCTAssertLessThanOrEqual(book.best, streak(rights).best, what)
            if kind >= 256 || !days.indices.contains(where: { at in lates[at] && rights[at] && rights[(at + 1)...].filter { !$0 }.count > 1 }) {
                XCTAssertEqual(book.best, streak(rights).best, what)
            }
            XCTAssertNil(book.sure, what)
            if book.told(last)?.canSayClosed ?? false {
                XCTAssertEqual(book.sayingClosed(in: last).streak, streak(Array(rights.dropLast())).last, what)
                asides += 1
            }
        }
        XCTAssertEqual(asides, 128)
    }

    /// The question stays until it is answered: through the night, in an app opened anew, with no more reads made for it,
    /// and with no word of the day in the files any more. A closing that is found after all settles the pick.
    func testTheQuestionStays() throws {
        let day = try made.day(nothing: true)
        let asking = try again(try on().seen(day))
        XCTAssertEqual(asking.days(day), [], "its day's file has said what it can")
        XCTAssertFalse(asking.isAsking(day))
        for input in [try made.day(23, 30), try made.day("2027-01-13", 7, 0), try made.day("2027-01-15", 18, 0)] {
            let later = asking.seen(input)
            XCTAssertEqual(later.asks(input)?.pick.day, tuesday)
            XCTAssertEqual(later.days(input), [])
            XCTAssertEqual(later.answering(noSchool: true, in: input).flakes, 1_056)
        }
        let late = try made.day(17, 0, rows: [Row(tuesday, 0)])
        XCTAssertNil(asking.seen(late).asks(late))
        XCTAssertEqual(asking.seen(late).flakes, 1_056)
        XCTAssertNil(asking.seen(late).past.first?.said)
    }

    /// Rule 16: a week on the flakes come back and the streak stays, by the closings file's own stamp.
    func testAWeekWithoutAnAnswer() throws {
        let start = try XCTUnwrap(CallItBook.decode(Data(#"{"version":1,"flakes":1000,"streak":3,"open":[],"past":[]}"#.utf8)))
        let asking = try on(from: start).seen(try made.day(nothing: true))
        // Tuesday began at midnight: a file made up to seven days later still leaves it open.
        let before = try made.day("2027-01-18", 23, 59)
        XCTAssertNotNil(asking.seen(before).asks(before))
        let after = try made.day("2027-01-19", 0, 5)
        let back = asking.seen(after)
        XCTAssertNil(back.asks(after))
        XCTAssertEqual(back.past.first?.end, .returned)
        XCTAssertEqual(back.flakes, 1_000)
        XCTAssertEqual(back.streak, 3)
        XCTAssertNil(back.year)
        // A phone left in a drawer for ten days hears of its day and of the week at once.
        let drawer = try made.day("2027-01-22", 8, 0, nothing: true, on: tuesday)
        let found = try on(from: start).seen(drawer)
        XCTAssertNil(found.asks(drawer))
        XCTAssertEqual(found.flakes, 1_000)
        XCTAssertEqual(found.streak, 3)
    }

    /// Two days unanswered: the older one first. And only the school shown asks.
    func testTheOldestIsAskedFirst() throws {
        let first = try on().seen(try made.day(nothing: true))
        let evening = try made.evening("2027-01-13")
        let both = first.picking(.open, in: evening).putting(50, for: 139, in: evening)
        let wednesday = try made.day("2027-01-13", nothing: true)
        let asking = both.seen(wednesday)
        XCTAssertEqual(asking.open.map { $0.day }, [tuesday, "2027-01-13"])
        XCTAssertEqual(asking.asks(wednesday)?.pick.day, tuesday)
        let there = try made.day("2027-01-13", nothing: true, place: MadeEvening.Place(school: 3))
        XCTAssertNil(asking.asks(there))
        // Its page says that another school's waits; the page that asks says it of none.
        XCTAssertEqual(callItModel(asking, there).question?.fine?.shown.drawnString, "Another school’s pick needs your answer")
        XCTAssertNil(callItModel(asking, wednesday).question?.fine)
        XCTAssertNotEqual(callItModel(try on(), there).question?.fine?.shown.drawnString, "Another school’s pick needs your answer", "a pick that waits for the closings alone")
        XCTAssertEqual(asking.answering(noSchool: true, in: there), asking)
        let next = asking.answering(noSchool: false, in: wednesday)
        XCTAssertEqual(next.past.map { $0.day }, [tuesday])
        XCTAssertEqual(next.asks(wednesday)?.pick.day, "2027-01-13")
        XCTAssertEqual(next.answering(noSchool: false, in: wednesday).past.map { $0.end }, [.won, .lost])
        // A tap is the answer to the question it was under: a second one on Tuesday's tells nothing of Wednesday, nor does
        // one that lands as the page turns to another school that is asked about the same day.
        let about = try XCTUnwrap(callItModel(asking, wednesday).asks?.about)
        XCTAssertEqual(asking.answering(noSchool: false, for: about, in: wednesday), next)
        XCTAssertEqual(next.answering(noSchool: false, for: about, in: wednesday), next)
        XCTAssertEqual(next.answering(noSchool: true, for: about, in: wednesday), next)
        let school = MadeEvening.Place(school: 3)
        let other = CallItBook().picking(.closed, with: 100, in: try made.evening(place: school)).seen(try made.day(nothing: true, place: school))
        XCTAssertNotNil(other.asks(try made.day(nothing: true, place: school)))
        XCTAssertEqual(other.answering(noSchool: true, for: about, in: try made.day(nothing: true, place: school)), other)
    }

    /// Rule 17: "My school was closed" is for a pick nobody was asked about. It gives the streak back and no flakes.
    func testMySchoolWasClosedGivesNoFlakes() throws {
        let streak = try XCTUnwrap(CallItBook.decode(Data(#"{"version":1,"flakes":1000,"streak":4,"open":[],"past":[]}"#.utf8)))
        let day = try made.day(nothing: true)
        for (book, flakes) in [(streak.picking(.closed, in: try made.evening()), 1_000), (try on(from: streak).selling(for: 123, in: try made.evening(chance: 79)), 1_023)] {
            let lost = book.seen(day)
            XCTAssertEqual(lost.streak, 0)
            XCTAssertEqual(lost.told(day)?.canSayClosed, true)
            let said = lost.sayingClosed(in: day)
            XCTAssertEqual(said.streak, 4)
            XCTAssertEqual(said.flakes, flakes)
            XCTAssertEqual(said.year?.told, 0)
            XCTAssertEqual(said.year?.aside, 1)
        }
    }

    // The balance --------------------------------------------------------------------------------

    /// Rule 18, and the trick of losing on purpose: back at 200 and no further, and never while flakes are on a pick.
    func testBackAtTwoHundred() throws {
        let evening = try made.evening()
        XCTAssertEqual(try book(0).seen(evening).flakes, 200)
        XCTAssertEqual(try book(199).seen(evening).flakes, 200)
        XCTAssertEqual(try book(200).seen(evening).flakes, 200)
        XCTAssertEqual(try book(201).seen(evening).flakes, 201)
        let put = try on(.closed, 50, from: book(200))
        XCTAssertEqual(put.flakes, 150)
        XCTAssertEqual(put.seen(evening).flakes, 150, "50 are on a pick")
        let lost = put.seen(try made.day(rows: [Row(tuesday, 1)]))
        XCTAssertEqual(lost.flakes, 200)
        XCTAssertEqual(lost.seen(try made.day(rows: [Row(tuesday, 1)])).flakes, 200)
        XCTAssertEqual(put.selling(for: 1, in: try made.evening(chance: 1)).flakes, 200, "sold for less than it takes: none is on any more")
        // While Tuesday's flakes wait for an answer a quarter of the rest is too little for any amount.
        let asking = put.seen(try made.day(nothing: true))
        XCTAssertEqual(asking.flakes, 150)
        let wednesday = try made.evening("2027-01-13")
        XCTAssertNil(try card(asking.picking(.closed, in: wednesday), wednesday))
        XCTAssertEqual(asking.answering(noSchool: false, in: wednesday).flakes, 200)
    }

    /// Always the most, always lost: eight evenings from 1,000 to 200, a whole snowy winter.
    func testAlwaysTheMostAndAlwaysLost() throws {
        var book = CallItBook()
        var left: [Int] = []
        for day in try made.pickDays(from: "2027-01-05", 9) {
            let evening = try made.evening(day)
            book = book.picking(.closed, in: evening)
            guard case .amounts(let amounts)? = try card(book, evening), let most = amounts.last else {
                return XCTFail("no amount on \(day)")
            }
            book = book.putting(most, for: CallIt.brings(most, on: .closed, percent: 64), in: evening).seen(try made.day(day, rows: [Row(day, 1)]))
            left.append(book.flakes)
        }
        XCTAssertEqual(left, [750, 650, 550, 450, 350, 300, 250, 200, 200])
    }

    // What an old saved game becomes -------------------------------------------------------------

    private static let oldPick = #"{"school":"000000000002","day":"2027-01-12","closed":true,"percent":64,"zone":"America/Chicago","index":1,"directory":{"generatedOn":"2026-09-24","schools":6,"districts":2}}"#

    private func kept(flakes: Int = 900, open: [String] = [], past: [String] = [], more: String = "") -> CallItBook? {
        let text = #"{"version":1,"flakes":\#(flakes),"streak":2,"open":["# + open.joined(separator: ",") + #"],"past":["# + past.joined(separator: ",") + "]" + more + "}"
        return CallItBook.decode(Data(text.utf8))
    }

    /// A pick kept before there were amounts has its 100 on it: it can be sold, keeps its side while they are on, is asked
    /// about when nothing was found, and brings what it brought.
    func testAnOldPickThatWaits() throws {
        let old = try XCTUnwrap(kept(open: [Self.oldPick]))
        XCTAssertEqual(old.open.first?.flakes, 100)
        XCTAssertNil(old.open.first?.sold)
        XCTAssertNil(old.evenings, "no evening is used up")
        XCTAssertEqual(try again(old), old)
        let later = try made.evening(chance: 79)
        XCTAssertEqual(try card(old, later), .on(price: 123))
        XCTAssertEqual(old.picking(.open, in: later), old)
        XCTAssertEqual(old.selling(for: 123, in: later).flakes, 1_023)
        XCTAssertEqual(old.seen(try made.day(rows: [Row(tuesday, 0)])).flakes, 1_056)
        XCTAssertEqual(old.seen(try made.day(rows: [Row(tuesday, 1)])).flakes, 900)
        let nothing = try made.day(nothing: true)
        XCTAssertEqual(old.seen(nothing).asks(nothing)?.pick.flakes, 100)
        // The evening has a pick with flakes on it, at whichever school.
        let there = try made.evening(place: MadeEvening.Place(school: 3))
        XCTAssertEqual(try card(old.picking(.open, in: there), there), .elsewhere)
        XCTAssertEqual(try card(old.selling(for: 100, in: made.evening()).picking(.open, in: there), there), .elsewhere)
        // Closed at 2%, which no new pick can have flakes on: 1,000, as then, and no more at a sale.
        let long = try XCTUnwrap(kept(open: [Self.oldPick.replacingOccurrences(of: #""percent":64"#, with: #""percent":2"#)]))
        XCTAssertEqual(long.seen(try made.day(rows: [Row(tuesday, 0)])).flakes, 1_900)
        XCTAssertEqual(try card(long, made.evening(chance: 95)), .on(price: 950))
        XCTAssertEqual(try card(long, made.evening(chance: 2)), .on(price: 20))
    }

    /// Old rows stand as they stood, and "My school was closed" gives the 100 back for one of them alone.
    func testOldRows() throws {
        let wrong = #"{"school":"000000000002","day":"2027-01-12","closed":true,"percent":64,"right":false,"ended":2}"#
        let rows = [wrong, #"{"school":"000000000002","day":"2027-01-08","closed":false,"percent":12,"right":true}"#, #"{"school":"000000000002","day":"2027-01-07","closed":true,"percent":55}"#]
        let old = try XCTUnwrap(kept(past: rows))
        XCTAssertEqual(old.past.map { $0.flakes }, [100, 100, 100])
        XCTAssertEqual(old.past.map { $0.pays }, [156, 114, 182])
        XCTAssertEqual(try again(old), old)
        let day = try made.day()
        XCTAssertEqual(old.told(day)?.canSayClosed, true)
        let said = old.sayingClosed(in: day)
        XCTAssertEqual(said.flakes, 1_000)
        XCTAssertEqual(said.streak, 4)
        XCTAssertEqual(said.sayingClosed(in: day), said)
    }

    /// An amount that is not one of the five, a sale of nothing or for more than there is: that pick or row alone goes. And
    /// evenings that do not read count as none.
    func testWhatIsNotOurs() throws {
        let pick = String(Self.oldPick.dropLast())
        let row = #"{"school":"000000000002","day":"2027-01-08","closed":false,"percent":36,"right":true"#
        let read: [(String, Bool)] = [
            ("}", true), (#","flakes":0}"#, true), (#","flakes":50}"#, true), (#","flakes":500}"#, true), (#","flakes":100,"sold":1}"#, true),
            (#","flakes":500,"sold":2500}"#, true), (#","flakes":75}"#, false), (#","flakes":-50}"#, false), (#","flakes":1000}"#, false),
            (#","flakes":"100"}"#, false), (#","flakes":100,"sold":0}"#, false), (#","flakes":100,"sold":2501}"#, false), (#","flakes":0,"sold":50}"#, false),
            (#","sold":50}"#, false), (#","flakes":100,"sold":"50"}"#, false),
        ]
        for (end, isRead) in read {
            let book = try XCTUnwrap(kept(open: [pick + end], past: [row + end, row + "}"]), end)
            XCTAssertEqual(book.open.count, isRead ? 1 : 0, end)
            XCTAssertEqual(book.past.count, isRead ? 2 : 1, end)
            XCTAssertEqual(book.flakes, 900, "the rest is still the person's")
        }
        let days = (10...22).map { "\"2027-02-\($0)\"" }
        let evenings: [(String, Int?)] = [
            (days.prefix(12).joined(separator: ","), 12), (days.joined(separator: ","), nil), (#""2027-02-10","2027-02-10""#, nil), (#""2027-02-10","2026-02-01""#, nil),
            (#""2027-07-01""#, nil), (#""a day""#, nil), ("7", nil), ("", 0),
        ]
        for (text, count) in evenings {
            let book = try XCTUnwrap(kept(more: #","evenings":{"from":2026,"days":["# + text + "]}"), text)
            XCTAssertEqual(book.evenings?.days.count, count, text)
            XCTAssertEqual(book.flakes, 900)
        }
        XCTAssertNil(try XCTUnwrap(kept(more: #","evenings":[1]"#)).evenings)
    }

    // All of it together -------------------------------------------------------------------------

    /// Ten made-up people who tap at random through a stormy term at two schools, with old numbers, amounts of their
    /// own and files of every age. After every tap: one put an evening, 12 at most, never over a quarter, never at a
    /// chance outside 20% to 80%, no sale above what a right pick brings, and never under 200 with nothing on.
    func testTheRulesHoldTogether() throws {
        var dice = Dice(state: 11)
        let days = try made.pickDays(from: "2027-01-05", 24)
        let schools = [1, 3]
        var puts = 0
        var sales = 0
        var answers = 0
        for person in 0..<10 {
            var book = CallItBook()
            var evenings: Set<String> = []
            for day in days {
                for school in schools {
                    let place = MadeEvening.Place(school: school)
                    var chance = 15 + dice.roll(71)
                    for step in 0..<6 {
                        chance = min(99, max(1, chance + dice.roll(41) - 20))
                        let age: Int64 = dice.roll(4) == 0 ? 25 : 5
                        let isPosted = step == 5 && dice.roll(3) == 0
                        let evening = try made.evening(day, 18 + Int64(step / 3), Int64(step % 3) * 20, chance: chance, place: place, age: age, rows: isPosted ? [Row(day, 0)] : [])
                        let side = dice.roll(2) == 0 ? CallSide.closed : CallSide.open
                        let before = book
                        let pick = before.open.first { $0.school == evening.record.id && $0.day == day }
                        switch dice.roll(3) {
                        case 0:
                            book = book.picking(side, in: evening)
                            XCTAssertEqual(book.flakes, before.flakes)
                        case 1:
                            let amount = [50, 100, 250, 500, 75, -50][dice.roll(6)]
                            let wins = CallIt.brings(amount, on: pick?.side ?? side, percent: chance) + (dice.roll(8) == 0 ? 1 : 0)
                            book = book.putting(amount, for: wins, in: evening)
                            if book != before {
                                XCTAssertTrue((20...80).contains(chance) && age <= 20 && !isPosted)
                                XCTAssertLessThanOrEqual(4 * amount, before.flakes)
                                XCTAssertTrue(evenings.insert(day).inserted, "a second time on \(day)")
                                puts += 1
                            }
                        default:
                            guard let held = pick, held.isOn else {
                                XCTAssertEqual(book.selling(for: 100, in: evening), book)
                                continue
                            }
                            let price = CallIt.worth(held.flakes, on: held.side, then: held.percent, now: chance)
                            XCTAssertEqual(book.selling(for: price + 1, in: evening), book)
                            book = book.selling(for: price, in: evening)
                            if book != before {
                                XCTAssertTrue(age <= 20 && !isPosted)
                                XCTAssertLessThanOrEqual(price, held.pays)
                                sales += 1
                            }
                        }
                        XCTAssertGreaterThanOrEqual(book.flakes, 0)
                        XCTAssertLessThanOrEqual(evenings.count, 12)
                    }
                }
                let isFound = dice.roll(3) == 0
                let after = try made.day(day, rows: isFound ? [Row(day, 0)] : [], nothing: !isFound)
                book = try again(book.seen(after))
                if book.asks(after) != nil, dice.roll(3) > 0 {
                    book = book.answering(noSchool: dice.roll(2) == 0, in: after)
                    answers += 1
                }
                if !book.open.contains(where: { $0.isOn }) {
                    XCTAssertGreaterThanOrEqual(book.flakes, 200, "person \(person), \(day)")
                }
            }
        }
        XCTAssertGreaterThan(puts, 50)
        XCTAssertGreaterThan(sales, 10)
        XCTAssertGreaterThan(answers, 10)
    }

    /// Numbers drawn the same way on every machine.
    private struct Dice {
        var state: UInt64

        mutating func roll(_ sides: Int) -> Int {
            state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
            return Int((state >> 33) % UInt64(sides))
        }
    }
}

/// Made-up evenings before a school day, and the days after them: what the game's tests are played on.
struct MadeEvening {
    /// A row of the closings file: a day, and 0 closed, 1 delayed, 2 remote, 3 early dismissal.
    struct Row {
        let day: String
        let status: Int

        init(_ day: String, _ status: Int) {
            self.day = day
            self.status = status
        }
    }

    /// A school, by its place in the directory, its clock and the reader's; none for a reader on the school's.
    struct Place {
        var school: Int
        var zone: String
        var reader: String?

        init(school: Int = 1, zone: String = "America/Chicago", reader: String? = nil) {
            self.school = school
            self.zone = zone
            self.reader = reader
        }
    }

    private let minute: Int64 = 60_000

    private func json(_ value: Any) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(JSONSerialization.data(withJSONObject: value)))
    }

    func wall(_ day: String, _ hour: Int64, _ minutes: Int64, _ zone: String) throws -> Int64 {
        return try XCTUnwrap(atWall(day, hour * 60 + minutes, zone))
    }

    func before(_ day: String, _ count: Int64 = 1) throws -> String {
        return try XCTUnwrap(isoDay(try XCTUnwrap(siteDayStart(day)) - count * dayMs))
    }

    /// So many days from one on that a pick can be made for.
    func pickDays(from first: String, _ count: Int) throws -> [String] {
        var days: [String] = []
        var day = first
        while days.count < count {
            if isSchoolDay(day), !isOffForMany(day) {
                days.append(day)
            }
            day = try XCTUnwrap(siteNextDay(day))
        }
        return days
    }

    func closings(_ made: Int64, _ rows: [Row], school: Int) throws -> ClosingsFile {
        let days: [[String: Any]] = rows.map { row in
            let shifted = row.status == 1 || row.status == 3
            return [
                "day": row.day, "gaps": [school], "statuses": [row.status], "announced": [NSNull()], "reasons": [NSNull()],
                "shifts": shifted ? [120] : [], "clocks": shifted ? [NSNull()] : [],
            ]
        }
        let file: [String: Any] = ["schema_version": 1, "generated_at": isoInstant(made), "directory": MadeDay.edition, "days": days]
        return try XCTUnwrap(parseClosings(json(file)), "the closings file does not read")
    }

    /// The chances of a day and the next, `chance` percent on each that is a school day.
    func predictions(_ made: Int64, _ day: String, _ chance: Int, _ zone: String) throws -> PredictionsFile {
        let days = [day, try XCTUnwrap(siteNextDay(day))]
        let entries: [[String: Any]] = days.map { one in
            return isSchoolDay(one) ? ["state": "forecast", "p_no_school": Double(chance) / 100, "p_delay": 0.0, "reasons": [0]] : ["state": "no_threat"]
        }
        let district: [String: Any] = ["district": 0, "time_zone": zone, "neighbors": [], "days": entries]
        let file: [String: Any] = ["schema_version": 1, "generated_at": isoInstant(made), "directory": MadeDay.edition, "days": days, "districts": [district]]
        return try XCTUnwrap(parsePredictions(json(file)), "the predictions file does not read")
    }

    /// The season's counts through a day: two days without school at each of the two schools, none new since, but where a
    /// test says another number.
    func season(_ through: String, closed: Int = 2) throws -> SeasonFile {
        let file: [String: Any] = [
            "schema_version": 1, "season": "2026-2027", "since": "2026-10-27", "through": through, "directory": MadeDay.edition, "content_sha256": MadeDay.digest,
            "gaps": [1, 1], "closed": [closed, closed], "delayed": [0, 0], "remote": [0, 0], "early_dismissal": [0, 0],
        ]
        return try XCTUnwrap(parseSeason(json(file)), "the season file does not read")
    }

    func record(_ index: Int) throws -> SchoolRecord {
        let row: [Any] = [
            index == 1 ? "000000000002" : "000000000004", "Synthetic School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA",
            NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any](),
        ]
        let shown = index == 1 ? "Synthetic Middle School B" : "Synthetic Elementary School D"
        let directory = DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)
        return try XCTUnwrap(recordOf(json(row), index: index, directory: directory, shown: shown, districtShown: "Synthetic District One"))
    }

    private func isoInstant(_ moment: Int64) -> String {
        let format = ISO8601DateFormatter()
        format.timeZone = TimeZone(identifier: "UTC")
        return format.string(from: Date(timeIntervalSince1970: Double(moment) / 1000))
    }

    private func input(_ place: Place, _ closings: ClosingsFile, _ predictions: PredictionsFile, _ season: SeasonFile, now: Int64, held: Int64, days: DayWords) throws -> MySchoolInput {
        let school = try record(place.school)
        var input = MySchoolInput(
            closings: closings, predictions: predictions, season: season, school: place.school, record: school,
            schoolZone: toldSchoolZone(predictions, record: school), viewerZone: place.reader ?? place.zone, now: now
        )
        input.reads = LiveReads(settled: true, online: true, closingsHeldMs: held * minute)
        input.days = days
        return input
    }

    /// The evening before a day, 7:20 PM at the school but where a test says another time: the closings file made `age`
    /// minutes ago and held for `held`, with the rows given, and the chance of the day in percent.
    func evening(_ day: String = "2027-01-12", _ hour: Int64 = 19, _ minutes: Int64 = 20, chance: Int = 64, place: Place = Place(), age: Int64 = 5, held: Int64 = 0, rows: [Row] = []) throws -> MySchoolInput {
        let eve = try before(day)
        let now = try wall(eve, hour, minutes, place.zone)
        return try input(
            place, closings(now - age * minute, rows, school: place.school), predictions(now - 10 * minute, eve, chance, place.zone), season(before(day, 2)),
            now: now, held: held, days: DayWords()
        )
    }

    func evening(_ hour: Int64, _ minutes: Int64, chance: Int = 64, place: Place = Place(), age: Int64 = 5, rows: [Row] = []) throws -> MySchoolInput {
        return try evening("2027-01-12", hour, minutes, chance: chance, place: place, age: age, rows: rows)
    }

    /// The day itself or one after it, 3:40 PM at the school but where a test says another time, with files of then:
    /// the rows of the closings file, and what is known of the day's own file (of `on`, else of that day): with
    /// `changes` or `nothing` it is there, and else nothing is known of it, or, where rows are given, not asked. `closed` is
    /// the season's count through the day before.
    func day(
        _ day: String = "2027-01-12", _ hour: Int64 = 15, _ minutes: Int64 = 40, chance: Int = 64, rows: [Row] = [], changes: [(minute: Int, status: Int?)] = [], nothing: Bool = false,
        on: String? = nil, place: Place = Place(), closed: Int = 2
    ) throws -> MySchoolInput {
        let now = try wall(day, hour, minutes, place.zone)
        let told = on ?? day
        var days = DayWords()
        if nothing || !changes.isEmpty {
            let file = MadeDay.file(told, made: isoInstant(now - 4 * minute), changes.isEmpty ? [4: [(300, 0)]] : [place.school: changes])
            days.said[try XCTUnwrap(LiveDay(told))] = DayWord.file(try MadeDay.read(file))
        } else if day == told, hour >= 15 {
            // No file for the day: the old way, by the closings file and the season's counts.
            days.said[try XCTUnwrap(LiveDay(told))] = DayWord.absent
        }
        return try input(
            place, closings(now - 4 * minute, rows, school: place.school), predictions(now - 10 * minute, day, chance, place.zone), season(before(day), closed: closed),
            now: now, held: 0, days: days
        )
    }

    func day(_ hour: Int64, _ minutes: Int64, rows: [Row] = [], place: Place = Place()) throws -> MySchoolInput {
        return try day("2027-01-12", hour, minutes, rows: rows, place: place)
    }
}
