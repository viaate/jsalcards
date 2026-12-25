import Foundation
import XCTest
@testable import SnowlightCore

/// Call it, the tricks with the clock, the network, a closing that is known and a second tap (State/CallIt.swift; README
/// "Call it", "Flakes on a pick"): once a closing was seen or the day has begun nothing is sold, nothing put on and no side
/// picked, whatever the phone's clock says. On the made-up evenings of CallItFlakesTests: January 12, 2027 is a Tuesday, and
/// the school's clock is Chicago's.
final class CallItTricksTests: XCTestCase {
    typealias Row = MadeEvening.Row
    private let made = MadeEvening()
    private let tuesday = "2027-01-12"
    private let minute: Int64 = 60_000

    /// What is kept on the phone and read back, as after the app was closed.
    private func again(_ book: CallItBook) throws -> CallItBook {
        return try XCTUnwrap(CallItBook.decode(try XCTUnwrap(book.stored())))
    }

    /// The same files on a phone whose clock and zone say something else, had for so long.
    private func input(_ from: MySchoolInput, now: Int64, held: Int64, reader: String? = nil) -> MySchoolInput {
        var input = MySchoolInput(
            closings: from.closings, predictions: from.predictions, season: from.season, school: from.school, record: from.record,
            schoolZone: from.schoolZone, viewerZone: reader ?? from.viewerZone, now: now
        )
        input.reads = LiveReads(settled: true, online: true, closingsHeldMs: held)
        input.days = from.days
        return input
    }

    /// Whether any tap does anything with flakes: a sale of those on a pick, at every price there can be, or an amount put
    /// on one without.
    private func moves(_ on: CallItBook, _ free: CallItBook, _ input: MySchoolInput) -> Bool {
        let percents = Set([1, 30, 64, 79, 99] + [callItOffer(input)?.percent].compactMap { $0 })
        return percents.contains { percent in
            on.open.contains { on.selling(for: $0.price(at: percent), in: input) != on }
                || CallSide.allCases.contains { side in free.putting(100, for: CallIt.brings(100, on: side, percent: percent), in: input) != free }
        }
    }

    private func books(_ side: CallSide, in evening: MySchoolInput) -> (on: CallItBook, free: CallItBook) {
        let free = CallItBook().picking(side, in: evening)
        return (CallItBook().picking(side, with: 100, in: evening), free)
    }

    // A closing seen ------------------------------------------------------------------------------

    /// Up when the app looks, or gone again, in the app that saw it or in one opened anew: flakes do not move, at no later
    /// chance either, and the page says why. A free pick changes sides once the row is gone.
    func testNothingMovesOnceAClosingWasSeen() throws {
        let start = try made.evening(18, 0)
        for side in CallSide.allCases {
            let (on, free) = books(side, in: start)
            XCTAssertTrue(moves(on, free, start), "before it they do")
            for status in [0, 2] {
                let up = try made.evening(18, 30, rows: [Row(tuesday, status)])
                XCTAssertFalse(moves(on, free, up), "the tap that comes before the game has looked")
                XCTAssertFalse(moves(on.seen(up), free.seen(up), up))
                for (hour, minutes, chance) in [(18, 40, 64), (19, 40, 79), (20, 59, 30)] as [(Int64, Int64, Int)] {
                    let gone = try made.evening(hour, minutes, chance: chance)
                    let (held, left) = (try again(on.seen(up)).seen(gone), try again(free.seen(up)).seen(gone))
                    XCTAssertFalse(moves(held, left, gone))
                    let line = "A closing was up for Tuesday, so flakes are locked."
                    XCTAssertEqual(callItModel(held, gone).question?.card?.line?.drawnString, line)
                    XCTAssertNil(callItModel(held, gone).question?.card?.sale)
                    let card = callItModel(left, gone).question?.card
                    XCTAssertEqual(card?.line?.drawnString, line)
                    XCTAssertEqual(card?.amounts, [])
                }
            }
        }
    }

    /// Seen while another school is shown: the pick keeps it.
    func testAClosingSeenWhileAnotherSchoolIsShown() throws {
        let start = try made.evening(18, 0)
        let (on, free) = books(.closed, in: start)
        let there = try made.evening(18, 30, place: MadeEvening.Place(school: 3))
        var shown = MySchoolInput(
            closings: try made.evening(18, 30, rows: [Row(tuesday, 0)]).closings, predictions: there.predictions, season: there.season, school: there.school,
            record: there.record, schoolZone: there.schoolZone, viewerZone: there.viewerZone, now: there.now
        )
        shown.reads = there.reads
        let gone = try made.evening(19, 40)
        let (held, left) = (try again(on.seen(shown)).seen(gone), try again(free.seen(shown)).seen(gone))
        XCTAssertEqual(held.closings, [], "the school shown has none")
        XCTAssertFalse(moves(held, left, gone))
    }

    /// A closing seen before there was a pick: one made once its row is gone has seen it too. At that school alone, for that
    /// day alone, and no longer than until it begins.
    func testAClosingSeenBeforeThePick() throws {
        let up = try made.evening(18, 30, rows: [Row(tuesday, 0)])
        let gone = try made.evening(19, 40)
        let saw = try again(CallItBook().seen(up))
        XCTAssertEqual(saw.open, [])
        XCTAssertEqual(saw.closings, [CallItAsked(school: up.record.id, day: tuesday)])
        XCTAssertEqual(saw.seen(up), saw, "kept once")
        XCTAssertFalse(callItModel(saw, gone).question?.fine.drawnString.contains("Then you can put flakes on it.") ?? true)
        for (side, wins) in [(CallSide.closed, 156), (.open, 278)] {
            let picked = try again(saw.seen(gone).picking(side, in: gone))
            XCTAssertEqual(picked.open.first?.posted, true)
            XCTAssertEqual(picked.putting(100, for: wins, in: gone), picked)
            XCTAssertEqual(callItModel(picked, gone).question?.card?.line?.drawnString, "A closing was up for Tuesday, so flakes are locked.")
        }
        // Another school, and a late start seen, are no such closing.
        let there = try made.evening(19, 40, place: MadeEvening.Place(school: 3))
        XCTAssertEqual(saw.picking(.closed, with: 100, in: there).flakes, 900)
        XCTAssertEqual(CallItBook().seen(try made.evening(18, 30, rows: [Row(tuesday, 1)])).closings, [])
        // Seen for Wednesday on Monday, it is known on Tuesday evening. Once Wednesday has begun it goes.
        let early = CallItBook().seen(try made.evening(18, 30, rows: [Row("2027-01-13", 0)]))
        let wednesday = try made.evening("2027-01-13")
        let late = early.seen(wednesday).picking(.closed, in: wednesday)
        XCTAssertEqual(late.putting(100, for: 156, in: wednesday), late)
        XCTAssertEqual(late.seen(try made.day("2027-01-13", 0, 10)).closings, [])
        // What is not ours in the kept text is left out alone.
        let text = #"{"version":1,"flakes":900,"streak":0,"open":[],"past":[],"closings":[{"school":"x","day":"2027-01-12"},7,{"school":"000000000002","day":"no"},{"school":"000000000002","day":"2027-01-12"}]}"#
        let kept = try XCTUnwrap(CallItBook.decode(Data(text.utf8)))
        XCTAssertEqual(kept.closings, saw.closings)
        XCTAssertEqual(kept.flakes, 900)
    }

    // The clock -----------------------------------------------------------------------------------

    /// From 9 PM on, through the night and the day: nothing moves and no side is picked, with new files or with those of the
    /// evening, on a phone whose clock is right.
    func testNothingMovesFromNinePM() throws {
        let start = try made.evening(20, 55)
        for side in CallSide.allCases {
            let (on, free) = books(side, in: start)
            XCTAssertTrue(moves(on, free, start))
            let nine = try made.wall("2027-01-11", 21, 0, "America/Chicago")
            for step in 0..<54 {
                let now = nine + Int64(step) * 30 * minute
                let old = input(start, now: now, held: now - start.now)
                XCTAssertFalse(moves(on, free, old), "\(step) half hours after 9 PM, the evening's files")
                XCTAssertNotEqual(callItOffer(old)?.day, tuesday)
            }
            for hour in 0..<24 as Range<Int64> {
                let day = try made.day(hour, 5)
                XCTAssertFalse(moves(on, free, day), "\(hour):05 on Tuesday, files of then")
                XCTAssertEqual(free.picking(side == .closed ? .open : .closed, in: day).open.first { $0.day == tuesday }?.side, side)
            }
        }
    }

    /// The clock set to any quarter of an hour of three days, on a phone that had its file at 7:20 PM and has been without a
    /// network since: how long it has had the file says that the price is old, and from 9 PM on that picks have closed.
    /// The same with the files of Tuesday morning, whose own stamps say it.
    func testNoClockOpensWhatHasClosed() throws {
        let start = try made.evening()
        let (on, free) = books(.closed, in: start)
        let morning = try made.day(6, 30)
        let from = try made.wall("2027-01-10", 0, 0, "America/Chicago")
        for (hours, why) in [(1, "8:20 PM"), (2, "9:20 PM"), (11, "6:20 AM on Tuesday")] as [(Int64, String)] {
            var changes = 0
            for step in 0..<288 as Range<Int64> {
                let now = from + step * 15 * minute
                let old = input(start, now: now, held: hours * 60 * minute)
                XCTAssertFalse(moves(on, free, old), "\(why), the clock at \(step)")
                changes += free.picking(.open, in: old) == free ? 0 : 1
                XCTAssertFalse(moves(on, free, input(morning, now: now, held: 0)), "files of Tuesday morning, the clock at \(step)")
                XCTAssertEqual(free.picking(.open, in: input(morning, now: now, held: 0)), free)
            }
            // Before 9 PM a free pick can change on an old file; after it, at no clock.
            XCTAssertEqual(changes > 0, hours == 1, why)
        }
    }

    /// A clock set ahead brings no evening that is not there, and set back again nothing of the one there is: one evening
    /// is used, and those of another day or year are not begun.
    func testAClockSetAheadAndBack() throws {
        let start = try made.evening()
        let put = CallItBook().picking(.closed, with: 100, in: start)
        for days in [1, 2, 7, 30, 170, 365] as [Int64] {
            let ahead = input(start, now: start.now + days * dayMs, held: 0)
            XCTAssertNil(callItOffer(ahead), "\(days) days ahead")
            let seen = put.seen(ahead)
            XCTAssertEqual(seen, put, "no day is told by a clock")
            let sold = seen.selling(for: 100, in: start)
            XCTAssertEqual(sold.putting(100, for: 156, in: start), sold)
            XCTAssertEqual(sold.evenings, CallItEvenings(from: 2026, days: [tuesday]))
        }
    }

    /// The phone set to another time zone: picks open and close on the school's clock, at the same price.
    func testAnotherTimeZoneChangesNothing() throws {
        for zone in ["Pacific/Honolulu", "America/Los_Angeles", "America/New_York", "Europe/London", "Asia/Tokyo", "Pacific/Kiritimati"] {
            let start = try made.evening()
            let (on, free) = books(.closed, in: start)
            XCTAssertEqual(on.selling(for: 100, in: input(start, now: start.now, held: 0, reader: zone)).flakes, 1_000, zone)
            for late in [try made.evening(21, 0), try made.evening(23, 30), try made.day(0, 5), try made.day(7, 0)] {
                XCTAssertFalse(moves(on, free, input(late, now: late.now, held: 0, reader: zone)), zone)
            }
        }
    }

    /// The waits that go on while the phone sleeps (`CallItReads.ages`): the first is over as My School stops saying "Live",
    /// and by the last picks have closed for any file they were opened by.
    func testTheWaitsForAFileToGrowOld() throws {
        let ages = CallItReads.ages
        XCTAssertEqual(ages, ages.sorted())
        XCTAssertEqual(ages.first, liveFreshMs + 1)
        XCTAssertGreaterThanOrEqual(try XCTUnwrap(ages.last), (CallIt.closesAtMinute - CallIt.opensAtMinute) * minute)
        let first = try made.evening(15, 31, age: 0)
        let (on, free) = books(.closed, in: first)
        // The clock set back to the moment it was, and the one that only moves forward having stood still.
        XCTAssertTrue(moves(on, free, input(first, now: first.now, held: 0)))
        for age in ages {
            XCTAssertFalse(moves(on, free, input(first, now: first.now, held: age)), "\(age)")
        }
        let last = input(first, now: first.now, held: try XCTUnwrap(ages.last))
        XCTAssertNil(callItOffer(last))
        XCTAssertEqual(free.picking(.open, in: last), free)
        XCTAssertEqual(callItModel(free, last).question?.tiles.map { $0.canTap }, [false, false])
        XCTAssertEqual(callItModel(free, last).question?.fine.drawnString.hasPrefix("Picks for Tuesday are locked."), true)
        // The kit starts them again with each new file, by when it was made.
        let reads = CallItReads(closings: first.closings, predictions: nil, season: nil, record: nil, settled: true, chanceIsOver: false, days: DayWords())
        XCTAssertEqual(reads.closingsMade, first.closings?.generatedAtMs)
    }

    // The second tap -------------------------------------------------------------------------------

    /// Two taps made on one page that has not been drawn again: the first counts, the second changes nothing.
    func testASecondTapOnTheSamePage() throws {
        let start = try made.evening()
        for side in CallSide.allCases {
            let picked = CallItBook().picking(side, in: start)
            let put = try XCTUnwrap(callItModel(picked, start).choosing(100).question?.card?.put)
            let on = picked.putting(put.flakes, for: put.wins, in: start)
            XCTAssertEqual(on.flakes, 900)
            XCTAssertEqual(on.putting(put.flakes, for: put.wins, in: start), on, "put on twice")
            for chance in [64, 40, 79] {
                let later = try made.evening(chance: chance)
                let sale = try XCTUnwrap(callItModel(on, later).question?.card?.sale)
                let sold = on.selling(for: sale.price, in: later)
                XCTAssertEqual(sold.flakes, 900 + sale.price)
                XCTAssertEqual(sold.selling(for: sale.price, in: later), sold, "sold twice")
                XCTAssertEqual(sold.putting(put.flakes, for: put.wins, in: later), sold, "put on again")
            }
        }
    }

    // The schools ----------------------------------------------------------------------------------

    /// A school taken off the list and added again finds its pick, its flakes, the evening used and the closing seen.
    func testASchoolTakenOffAndAddedAgain() throws {
        let start = try made.evening()
        let there = try made.evening(place: MadeEvening.Place(school: 3))
        let put = CallItBook().picking(.closed, with: 100, in: start)
        let sold = put.selling(for: 100, in: start)
        for book in [put, sold] {
            let back = try again(try again(book).seen(there)).seen(start)
            XCTAssertEqual(back.open.first?.flakes, 100)
            XCTAssertEqual(back.putting(100, for: 156, in: start), back)
            XCTAssertEqual(back.flakes, book.flakes)
        }
        let up = try made.evening(18, 30, rows: [Row(tuesday, 0)])
        let gone = try made.evening(19, 40)
        let seen = try again(CallItBook().seen(up).seen(there)).seen(gone).picking(.open, in: gone)
        XCTAssertEqual(seen.putting(100, for: 278, in: gone), seen)
    }

    // The best streak -------------------------------------------------------------------------------

    /// Tuesday waits for the person's word while Wednesday and Thursday come right: 5 in a row, until they say that it
    /// was wrong. What was sure before is kept over a restart.
    func testTheBestStreakAfterALateNo() throws {
        let text = #"{"version":1,"flakes":1000,"streak":3,"best":4,"open":[],"past":[]}"#
        var book = try XCTUnwrap(CallItBook.decode(Data(text.utf8))).picking(.closed, with: 100, in: try made.evening())
        book = book.seen(try made.day(nothing: true))
        for day in ["2027-01-13", "2027-01-14"] {
            book = try again(book.picking(.open, in: try made.evening(day)).seen(try made.day(day, nothing: true)))
        }
        XCTAssertEqual(book.streak, 5)
        XCTAssertEqual(book.best, 5)
        XCTAssertEqual(book.sure, 4)
        let last = try made.day("2027-01-14", nothing: true)
        let wrong = book.answering(noSchool: false, in: last)
        XCTAssertEqual(wrong.streak, 2)
        XCTAssertEqual(wrong.best, 4)
        XCTAssertNil(wrong.sure)
        XCTAssertEqual(callItModel(wrong, last).record.last?.drawnString, "Best streak 4")
        let right = book.answering(noSchool: true, in: last)
        XCTAssertEqual(right.streak, 6)
        XCTAssertEqual(right.best, 6)
        // A week without an answer: the day counts for neither, and the run over it stands.
        let week = book.seen(try made.day("2027-01-20", nothing: true))
        XCTAssertEqual(week.best, 5)
        XCTAssertNil(week.sure)
        // One that is not ours is as none.
        XCTAssertNil(CallItBook.decode(Data(#"{"version":1,"flakes":1000,"streak":3,"best":4,"sure":5,"open":[],"past":[]}"#.utf8))?.sure)
    }
}
