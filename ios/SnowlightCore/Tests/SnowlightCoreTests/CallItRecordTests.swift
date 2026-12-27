import Foundation
import XCTest
@testable import SnowlightCore

/// The record under "Your picks" (State/CallItRecord.swift): this school year's picks right, the person's and the
/// forecast's, and the best streak. Whole days are played on made-up files as the app meets them: a pick at 7 PM
/// the evening before, at a chance, and a look at 4 PM on the day. What is told is read off the screen's words,
/// and what is kept off the stored text.
///
/// The school is the fixtures' Synthetic Middle School B, position 1 of a directory of 6, on Chicago's clock, as
/// its reader is; a second one is at position 3. January 4, 2027 is a Monday, and the 18th a day many schools take off.
final class CallItRecordTests: XCTestCase {
    private let directory = DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)
    private let zone = "America/Chicago"

    /// What a day turned out to be: no school, school, or a closing seen the evening before and gone with nothing in
    /// its place, which no file can tell: its flakes are given back.
    private enum Was {
        case closed
        case open
        case gone
    }

    private typealias Pick = (day: String, chance: Double, side: CallSide, was: Was)

    private func json(_ value: Any) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(JSONSerialization.data(withJSONObject: value)))
    }

    private var stamp: [String: Any] {
        return ["generated_on": directory.generatedOn, "schools": directory.schools, "districts": directory.districts]
    }

    private func wall(_ day: String, _ hour: Int64, _ minutes: Int64 = 0) throws -> Int64 {
        return try XCTUnwrap(atWall(day, hour * 60 + minutes, zone))
    }

    private func dayBefore(_ day: String) throws -> String {
        return try XCTUnwrap(isoDay(XCTUnwrap(siteDayStart(day)) - dayMs))
    }

    /// A closings file with a closed row on each of these days for the school at `school`.
    private func closings(_ made: Int64, closed: [String] = [], school: Int = 1) throws -> ClosingsFile {
        let days: [[String: Any]] = closed.map { day in
            return ["day": day, "gaps": [school], "statuses": [0], "announced": [NSNull()], "reasons": [NSNull()], "shifts": [], "clocks": []]
        }
        let file: [String: Any] = ["schema_version": 1, "generated_at": LiveRunTests.World.instant(made), "directory": stamp, "days": days]
        return try XCTUnwrap(parseClosings(json(file)), "the closings file does not read")
    }

    private func predictions(_ made: Int64, _ day: String, _ chance: Double) throws -> PredictionsFile {
        let entries: [[String: Any]] = [["state": "no_threat"], ["state": "forecast", "p_no_school": chance, "p_delay": 0.0, "reasons": [0]]]
        let entry: [String: Any] = ["district": 0, "time_zone": zone, "neighbors": [], "days": entries]
        let file: [String: Any] = [
            "schema_version": 1, "generated_at": LiveRunTests.World.instant(made), "directory": stamp, "days": [try dayBefore(day), day], "districts": [entry],
        ]
        return try XCTUnwrap(parsePredictions(json(file)), "the chance file does not read")
    }

    /// The season's counts through a day, of the school year it is in.
    private func season(_ through: String, closed: Int = 2, school: Int = 1) throws -> SeasonFile {
        let year = try XCTUnwrap(Int(through.prefix(4))) - (through.dropFirst(5) < "07" ? 1 : 0)
        let file: [String: Any] = [
            "schema_version": 1, "season": "\(year)-\(year + 1)", "since": "\(year)-07-01", "through": through, "directory": stamp,
            "content_sha256": String(repeating: "5", count: 64), "gaps": [school], "closed": [closed], "delayed": [0], "remote": [0], "early_dismissal": [0],
        ]
        return try XCTUnwrap(parseSeason(json(file)), "the season file does not read")
    }

    private func input(_ closings: ClosingsFile?, _ predictions: PredictionsFile?, _ season: SeasonFile?, school: Int = 1, reader: String? = nil, now: Int64) throws -> MySchoolInput {
        let row: [Any] = [
            school == 1 ? "000000000002" : "000000000004", "Synthetic School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA",
            NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any](),
        ]
        let shown = school == 1 ? "Synthetic Middle School B" : "Synthetic Elementary School D"
        let record = try XCTUnwrap(recordOf(json(row), index: school, directory: directory, shown: shown, districtShown: "Synthetic District One"))
        return MySchoolInput(
            closings: closings, predictions: predictions, season: season, school: school, record: record, schoolZone: zone, viewerZone: reader ?? zone, now: now
        )
    }

    /// 7 PM the evening before a day, with a chance for it.
    private func evening(before day: String, _ chance: Double, school: Int = 1) throws -> MySchoolInput {
        let eve = try dayBefore(day)
        let now = try wall(eve, 19)
        return try input(closings(now), predictions(now, day, chance), season(dayBefore(eve)), school: school, now: now)
    }

    /// 4 PM on a day, with what was posted for it.
    private func afternoon(_ day: String, closed: Bool = false, school: Int = 1) throws -> MySchoolInput {
        let now = try wall(day, 16)
        return try input(closings(now, closed: closed ? [day] : [], school: school), nil, season(dayBefore(day)), school: school, now: now)
    }

    /// The book after these picks, each made the evening before its day and settled that afternoon; from a new game, or
    /// from one played before.
    private func play(_ picks: [Pick], from start: CallItBook = CallItBook(), school: Int = 1, line: UInt = #line) throws -> CallItBook {
        var book = start
        for pick in picks {
            let eve = try evening(before: pick.day, pick.chance, school: school)
            book = book.seen(eve).picking(pick.side, in: eve)
            XCTAssertNotNil(book.pick(for: eve.record.id, day: pick.day), "no pick can be made for \(pick.day)", line: line)
            if pick.was == .gone {
                let night = try wall(dayBefore(pick.day), 23)
                book = book.seen(try input(closings(night, closed: [pick.day], school: school), nil, nil, school: school, now: night))
            }
            book = book.seen(try afternoon(pick.day, closed: pick.was == .closed, school: school))
            XCTAssertNil(book.pick(for: eve.record.id, day: pick.day), "\(pick.day) is not settled", line: line)
        }
        return book
    }

    private func words(_ book: CallItBook, _ input: MySchoolInput) -> [String] {
        return (shownTexts(in: callItModel(book, input)) + callItModel(book, input).howItWorks.record).map { $0.drawnString }
    }

    /// The lines of the record: the school year's as a screen has it, and the best streak kept. The screen has that
    /// one where it is longer than the streak there is, which the flame says.
    private func record(_ book: CallItBook, _ input: MySchoolInput, line: UInt = #line) -> [String] {
        let shown = words(book, input)
        let best = "Best streak \(book.best)"
        XCTAssertEqual(shown.filter { $0.hasPrefix("Best streak ") }, book.best > book.streak ? [best] : [], "over a streak of \(book.streak)", line: line)
        return shown.filter { $0.hasPrefix("Right this year: ") } + (book.best > 0 ? [best] : [])
    }

    private func book(_ text: String, line: UInt = #line) throws -> CallItBook {
        return try XCTUnwrap(CallItBook.decode(Data(text.utf8)), "the text does not read", line: line)
    }

    private func readBack(_ book: CallItBook) throws -> CallItBook {
        return try XCTUnwrap(CallItBook.decode(XCTUnwrap(book.stored())))
    }

    /// The first days from one on that a pick can be made for.
    private func days(from first: String, _ count: Int) throws -> [String] {
        var found: [String] = []
        var day = first
        while found.count < count {
            if isSchoolDay(day), !isOffForMany(day) {
                found.append(day)
            }
            day = try XCTUnwrap(siteNextDay(day))
        }
        return found
    }

    // What is counted --------------------------------------------------------------------------

    /// Four mild weeks at 1%, Open every evening: both sides right each time. The record is there from the first pick
    /// told, under the title and over the rows, and on no screen before it.
    func testAMildMonth() throws {
        let month = try days(from: "2027-01-04", 19)
        XCTAssertEqual(month.last, "2027-01-29")
        let first = try afternoon("2027-01-04")
        XCTAssertEqual(record(CallItBook(), first), [])
        let eve = try evening(before: "2027-01-04", 0.01)
        XCTAssertEqual(record(CallItBook().picking(.open, in: eve), eve), [], "the first pick waits")
        let one = try play([("2027-01-04", 0.01, .open, .open)])
        XCTAssertEqual(record(one, first), ["Right this year: you 1 of 1, the forecast 1 of 1.", "Best streak 1"])
        let book = try play(month.map { ($0, 0.01, .open, .open) })
        let shown = try afternoon("2027-01-29")
        let all = words(book, shown)
        let title = try XCTUnwrap(all.firstIndex(of: "Your picks"))
        XCTAssertEqual(Array(all[title...].prefix(4)), [
            "Your picks", "19 of 19 right", "Fri, Jan 29", "Right",
        ])
        XCTAssertEqual(record(try readBack(book), shown), record(book, shown))
    }

    /// Two snowy weeks: one the person calls better than the forecast, one it calls better than they do.
    func testASnowyWeek() throws {
        let better = try play([
            ("2027-02-01", 0.4, .closed, .closed), ("2027-02-02", 0.45, .closed, .closed), ("2027-02-03", 0.3, .open, .open),
            ("2027-02-04", 0.62, .closed, .closed), ("2027-02-05", 0.1, .open, .open),
        ])
        XCTAssertEqual(record(better, try afternoon("2027-02-05")), ["Right this year: you 5 of 5, the forecast 3 of 5.", "Best streak 5"])
        let worse = try play([
            ("2027-02-08", 0.55, .open, .closed), ("2027-02-09", 0.71, .closed, .closed), ("2027-02-10", 0.4, .closed, .open),
            ("2027-02-11", 0.35, .closed, .open), ("2027-02-12", 0.2, .closed, .open),
        ], from: better)
        XCTAssertEqual(record(worse, try afternoon("2027-02-12")), ["Right this year: you 6 of 10, the forecast 8 of 10.", "Best streak 5"])
        XCTAssertTrue(words(worse, try afternoon("2027-02-12")).contains("Streak 0"), "one storm ends the streak, not the best one")
    }

    /// The forecast calls Closed from 50% up, as the chance is shown: 49.6% reads 50%.
    func testTheForecastCallsClosedFromFiftyPercent() throws {
        let nights: [(Double, Was, Int)] = [
            (0.5, .closed, 1), (0.5, .open, 0), (0.496, .closed, 1), (0.494, .closed, 0), (0.49, .open, 1), (0.99, .open, 0), (0.01, .closed, 0),
        ]
        for (chance, was, right) in nights {
            for side in CallSide.allCases {
                let book = try play([("2027-01-12", chance, side, was)])
                let yours = (side == .closed) == (was == .closed) ? 1 : 0
                XCTAssertEqual(
                    record(book, try afternoon("2027-01-12", closed: was == .closed)).first,
                    "Right this year: you \(yours) of 1, the forecast \(right) of 1.", "\(chance), \(side) picked, the day \(was)"
                )
            }
        }
    }

    /// A day given back counts for neither side and ends no run.
    func testADayGivenBackCountsForNeither() throws {
        let back = try play([("2027-01-11", 0.6, .closed, .gone)])
        let monday = try afternoon("2027-01-11")
        XCTAssertEqual(callItRows(back, monday.record.id, shown: nil).map { $0.end.drawnString }, ["Called off"])
        XCTAssertEqual(record(back, monday), [])
        let more = try play([("2027-01-12", 0.6, .closed, .closed), ("2027-01-13", 0.6, .open, .gone), ("2027-01-14", 0.2, .open, .open)], from: back)
        XCTAssertEqual(record(more, try afternoon("2027-01-14")), ["Right this year: you 2 of 2, the forecast 2 of 2.", "Best streak 2"])
    }

    /// "My school was closed" takes its day out of both counts, whether the forecast had it right or not; tapped again
    /// it takes nothing more. How many there were is kept beside them.
    func testSayingClosedTakesItsDayOut() throws {
        let two: [Pick] = [("2027-01-11", 0.01, .open, .open), ("2027-01-12", 0.7, .open, .open)]
        let day = try afternoon("2027-01-13")
        for (chance, forecast) in [(0.3, "2 of 3"), (0.7, "1 of 3")] {
            let lost = try play(two + [("2027-01-13", chance, .closed, .open)])
            XCTAssertEqual(record(lost, day), ["Right this year: you 2 of 3, the forecast \(forecast).", "Best streak 2"])
            let back = lost.sayingClosed(in: day)
            XCTAssertEqual(record(back, day), ["Right this year: you 2 of 2, the forecast 1 of 2.", "Best streak 2"])
            XCTAssertEqual(back.sayingClosed(in: day), back)
            XCTAssertEqual([lost.year?.aside, back.year?.aside, try readBack(back).year?.aside], [0, 1, 1])
            XCTAssertEqual(record(try readBack(lost).sayingClosed(in: day), day), record(back, day))
            let next = try play([("2027-01-14", 0.01, .open, .open)], from: back)
            XCTAssertEqual(record(next, try afternoon("2027-01-14")), ["Right this year: you 3 of 3, the forecast 2 of 3.", "Best streak 3"])
        }
        // The one pick told: with its day out there is nothing to tell, and none comes back from the rows.
        let only = try play([("2027-01-13", 0.3, .closed, .open)])
        XCTAssertEqual(record(only, day), ["Right this year: you 0 of 1, the forecast 1 of 1."], "with no pick right there is no best streak")
        XCTAssertEqual(record(only.sayingClosed(in: day), day), [])
        XCTAssertEqual(record(try readBack(only.sayingClosed(in: day)), day), [])
        XCTAssertEqual(try readBack(only.sayingClosed(in: day)).year?.aside, 1)
    }

    /// Three picks a school year can be set aside, at any school: without an end to it every Closed would cost nothing.
    /// The number is kept with the year's counts, and the next school year starts it again. On the fourth the button is
    /// still there, dimmed, and a tap would change nothing.
    func testThreePicksASchoolYearCanBeSetAside() throws {
        func button(_ book: CallItBook, _ input: MySchoolInput) -> String? {
            return callItModel(book, input).result?.saysClosed?.drawnString
        }
        func dimmed(_ book: CallItBook, _ input: MySchoolInput) -> String? {
            return callItModel(book, input).result?.usedClosed?.drawnString
        }
        var played = try play([("2027-01-04", 0.01, .open, .open)])
        let flakes = played.flakes
        for (day, school) in [("2027-01-05", 1), ("2027-01-06", 3), ("2027-01-07", 1)] {
            let after = try afternoon(day, school: school)
            let lost = try play([(day, 0.3, .closed, .open)], from: played, school: school)
            XCTAssertEqual(button(lost, after), "My school was closed", day)
            played = try readBack(lost.sayingClosed(in: after))
            XCTAssertEqual(played.flakes, flakes, day)
            XCTAssertEqual(played.streak, 1, day)
        }
        let after = try afternoon("2027-01-08")
        let fourth = try play([("2027-01-08", 0.3, .closed, .open)], from: played)
        XCTAssertNil(button(fourth, after))
        XCTAssertEqual(dimmed(fourth, after), "My school was closed")
        XCTAssertEqual(dimmed(try readBack(fourth), after), "My school was closed", "and in an app opened anew")
        XCTAssertEqual(words(fourth, after).filter { $0 == "My school was closed" }.count, 1)
        XCTAssertEqual(Heard.page(callItModel(fourth, after)).filter { $0.hasPrefix("My school") }, ["My school was closed, dimmed, button"])
        XCTAssertEqual(fourth.sayingClosed(in: after), fourth)
        XCTAssertEqual(fourth.flakes, flakes)
        XCTAssertEqual(record(fourth, after), ["Right this year: you 1 of 2, the forecast 2 of 2.", "Best streak 1"])
        // The next school year's first.
        let autumn = try play([("2027-09-08", 0.3, .closed, .open)], from: fourth)
        let day = try afternoon("2027-09-08")
        XCTAssertEqual(button(autumn, day), "My school was closed")
        XCTAssertNil(dimmed(autumn, day))
        XCTAssertEqual(autumn.sayingClosed(in: day).flakes, autumn.flakes)
        XCTAssertEqual(autumn.sayingClosed(in: day).year?.aside, 1)
        // More than three, or fewer than none, is no number of ours: the year's counts are made from the rows then.
        let text = String(decoding: try XCTUnwrap(fourth.stored()), as: UTF8.self)
        XCTAssertTrue(text.contains(#""aside":3"#))
        for wrong in [4, -1] {
            let read = try book(text.replacingOccurrences(of: #""aside":3"#, with: #""aside":\#(wrong)"#))
            XCTAssertEqual(record(read, after), record(fourth, after))
            XCTAssertEqual(read.past, fourth.past)
        }
    }

    /// The button is dimmed only where the limit alone is in the way: not while one is left, and with all three used not
    /// under a result that would have no button either.
    func testTheButtonIsNotDimmedBeforeTheLimit() throws {
        var played = CallItBook()
        XCTAssertNil(callItModel(played, try afternoon("2027-01-04")).result)
        for (used, day) in ["2027-01-04", "2027-01-05", "2027-01-06"].enumerated() {
            let after = try afternoon(day)
            let lost = try play([(day, 0.3, .closed, .open)], from: played)
            XCTAssertEqual(lost.year?.aside ?? 0, used, day)
            XCTAssertNotNil(callItModel(lost, after).result?.saysClosed, day)
            XCTAssertNil(callItModel(lost, after).result?.usedClosed, day)
            played = lost.sayingClosed(in: after)
            // Set aside, the third too: "Called off", with nothing to say again.
            XCTAssertEqual(callItModel(played, after).result?.title.drawnString, "Called off", day)
            XCTAssertNil(callItModel(played, after).result?.saysClosed, day)
            XCTAssertNil(callItModel(played, after).result?.usedClosed, day)
        }
        XCTAssertEqual(played.year?.aside, 3)
        // A right pick, a wrong Open and a day given back.
        for (side, was) in [(CallSide.closed, Was.closed), (.open, .open), (.open, .closed), (.closed, .gone)] {
            let after = try afternoon("2027-01-07", closed: was == .closed)
            let result = try XCTUnwrap(callItModel(try play([("2027-01-07", 0.3, side, was)], from: played), after).result)
            XCTAssertNil(result.saysClosed, "\(side), the day \(was)")
            XCTAssertNil(result.usedClosed, "\(side), the day \(was)")
        }
        // A wrong Closed: the limit alone. Not once a later day is told at another school, nor where a late start was
        // posted for its day or the person's own word settled it.
        let after = try afternoon("2027-01-07")
        let fourth = try play([("2027-01-07", 0.3, .closed, .open)], from: played)
        XCTAssertNotNil(callItModel(fourth, after).result?.usedClosed)
        let later = try play([("2027-01-08", 0.3, .open, .open)], from: fourth, school: 3)
        XCTAssertEqual(callItModel(later, try afternoon("2027-01-08")).result?.words.drawnString, "No closing was up for Thursday when we checked, so Open wins.")
        XCTAssertNil(callItModel(later, try afternoon("2027-01-08")).result?.usedClosed)
        let text = String(decoding: try XCTUnwrap(fourth.stored()), as: UTF8.self)
        let ends = #""day":"2027-01-07""#
        XCTAssertEqual(text.components(separatedBy: ends).count, 2)
        for why in ["shifted", "said"] {
            let told = try book(text.replacingOccurrences(of: ends, with: ends + #","\#(why)":true"#))
            XCTAssertEqual(told.past.first.map { why == "said" ? $0.said : $0.shifted }, true, why)
            XCTAssertNotNil(callItModel(told, after).result, why)
            XCTAssertNil(callItModel(told, after).result?.usedClosed, why)
        }
    }

    /// The streak that comes back counts for the best one. A pick of another school for the same day, told after the wrong
    /// one, was right: 1 in a row, and with the 2 the wrong one had ended, 3.
    func testAStreakGivenBackCanBeTheBest() throws {
        let late = try book(#"""
        {"version":1,"flakes":800,"streak":0,"open":[{"school":"000000000004","day":"2027-01-12","closed":true,"percent":50,"zone":"America/Chicago","index":3,
        "directory":{"generatedOn":"2026-09-24","schools":6,"districts":2},"before":{"season":"2026-2027","since":"2026-07-01","through":"2027-01-11","noSchool":2}}],
        "past":[{"school":"000000000002","day":"2027-01-12","closed":true,"percent":64,"right":false,"ended":2}]}
        """#)
        let now = try wall("2027-01-13", 6)
        let morning = try input(closings(now), nil, season("2027-01-12", closed: 3, school: 3), now: now)
        let told = late.seen(morning)
        XCTAssertEqual(record(told, morning), ["Right this year: you 1 of 2, the forecast 1 of 2.", "Best streak 2"])
        XCTAssertEqual(record(told.sayingClosed(in: morning), morning), ["Right this year: you 1 of 1, the forecast 1 of 1.", "Best streak 3"])
    }

    /// The record is the person's, over all their schools: the same whichever is shown, and its line in all rules is there
    /// at a school they have made no pick for, where no row is.
    func testTwoSchools() throws {
        let one = try play([("2027-01-11", 0.6, .closed, .closed)])
        let other = try afternoon("2027-01-11", school: 3)
        XCTAssertEqual(words(one, other).last, "Right this year: you 1 of 1, the forecast 1 of 1.")
        XCTAssertEqual(words(one, other).filter { ["Your picks", "1 of 1 right"].contains($0) }, [])
        let both = try play([("2027-01-12", 0.6, .open, .closed), ("2027-01-13", 0.2, .open, .open)], from: one, school: 3)
        for school in [1, 3] {
            let shown = try afternoon("2027-01-13", school: school)
            XCTAssertEqual(record(both, shown), ["Right this year: you 2 of 3, the forecast 3 of 3.", "Best streak 1"], "school \(school)")
        }
        // Before a school's own record is read there is no list, so no record of the picks either.
        let reads = CallItReads(closings: nil, predictions: nil, season: nil, record: nil, settled: false, chanceIsOver: false, days: DayWords())
        XCTAssertFalse(shownTexts(in: callItModel(both, reads)).map { $0.drawnString }.contains("Your picks"))
    }

    /// "Your picks" and the count beside it stand over rows alone: at a school with no pick yet, and at one whose only pick
    /// is the question over it, there is neither, whatever the person has right elsewhere.
    func testAnEmptyListHasNoTitle() throws {
        func head(_ book: CallItBook, _ input: MySchoolInput) -> [String?] {
            let page = callItModel(book, input)
            return [page.listTitle?.drawnString, page.record?.drawnString, String(page.rows.count)]
        }
        let monday = "2027-01-11"
        let one = try play([(monday, 0.6, .closed, .closed)])
        XCTAssertEqual(head(CallItBook(), try afternoon(monday)), [nil, nil, "0"], "a new game")
        XCTAssertEqual(head(one, try afternoon(monday)), ["Your picks", "1 of 1 right", "1"], "the school of the pick")
        XCTAssertEqual(head(one, try afternoon(monday, school: 3)), [nil, nil, "0"], "the other one")
        XCTAssertEqual(callItModel(one, try afternoon(monday, school: 3)).howItWorks.record.count, 1, "the year's line stays")
        // The other school's first pick, once picks have closed: it is the question, and a row only when it is told.
        let eve = try evening(before: "2027-01-12", 0.2, school: 3)
        let both = one.seen(eve).picking(.open, in: eve)
        let late = try wall(monday, 22)
        let night = try input(closings(late), predictions(late, "2027-01-12", 0.2), season("2027-01-10"), school: 3, now: late)
        XCTAssertNotNil(callItModel(both, night).question)
        XCTAssertEqual(head(both, night), [nil, nil, "0"])
        let told = both.seen(try afternoon("2027-01-12", school: 3))
        XCTAssertEqual(head(told, try afternoon("2027-01-12", school: 3)), ["Your picks", "2 of 2 right", "1"])
        // A day given back leaves a row and nothing to count.
        let back = try play([(monday, 0.6, .closed, .gone)])
        XCTAssertEqual(head(back, try afternoon(monday)), ["Your picks", nil, "1"])
    }

    // The school year --------------------------------------------------------------------------

    /// A school year is July 1 to June 30, by the pick's day: the first pick told of a new one starts the counts again,
    /// one of the old year told after it changes nothing, and the best streak stays.
    func testASchoolYearBeginsOnJulyFirst() throws {
        let start = #"{"version":1,"flakes":1000,"streak":0,"open":[],"past":["#
        func row(_ day: String, _ right: Bool, _ school: String = "000000000002") -> String {
            return #"{"school":"\#(school)","day":"\#(day)","closed":false,"percent":1,"right":\#(right)}"#
        }
        let rows = [row("2026-07-02", false), row("2026-07-01", true), row("2026-06-30", true), row("2026-06-29", true)]
        func at(_ day: String, _ hour: Int64, reader: String? = nil) throws -> MySchoolInput {
            return try input(closings(wall(day, hour)), nil, nil, reader: reader, now: wall(day, hour))
        }
        let made = try book(start + rows.joined(separator: ",") + "]}")
        XCTAssertEqual(record(made, try at("2026-07-02", 16)), ["Right this year: you 1 of 2, the forecast 1 of 2.", "Best streak 3"])
        let old = try book(start + rows.suffix(2).joined(separator: ",") + "]}")
        XCTAssertEqual(record(old, try at("2026-06-30", 16)), ["Right this year: you 2 of 2, the forecast 2 of 2.", "Best streak 2"])

        // The old year's counts go with it, on the reader's July 1, and the screen is looked at again then.
        let last = try at("2026-06-30", 22)
        XCTAssertEqual(record(old, last).count, 2)
        XCTAssertEqual(callItModel(old, last).nextLook, 2 * hourMs + 250)
        XCTAssertEqual(record(old, try at("2026-07-01", 0)), ["Best streak 2"])
        XCTAssertEqual(record(old, try at("2026-06-30", 22, reader: "Asia/Tokyo")), ["Best streak 2"], "it is July 1 where the reader is")

        // A pick of June 30 at the other school, told by the season's count on July 2.
        let waits = #"""
        {"version":1,"flakes":900,"streak":1,"open":[{"school":"000000000004","day":"2026-06-30","closed":true,"percent":50,"zone":"America/Chicago","index":3,
        "directory":{"generatedOn":"2026-09-24","schools":6,"districts":2},"before":{"season":"2025-2026","since":"2025-07-01","through":"2026-06-29","noSchool":2}}],
        "past":[\#(row("2026-07-01", true))]}
        """#
        let now = try wall("2026-07-02", 6)
        let morning = try input(closings(now), nil, season("2026-06-30", closed: 3, school: 3), now: now)
        let told = try book(waits).seen(morning)
        XCTAssertEqual(told.past.count, 2)
        XCTAssertEqual(record(told, morning), ["Right this year: you 1 of 1, the forecast 1 of 1.", "Best streak 2"])
    }

    /// A game played into the next school year: nothing is said of a year with no pick told, and the first one told in
    /// August starts it.
    func testTheNextSchoolYear() throws {
        let spring = try play(try days(from: "2027-06-07", 5).map { ($0, 0.01, .open, .open) })
        XCTAssertEqual(record(spring, try afternoon("2027-06-11")), ["Right this year: you 5 of 5, the forecast 5 of 5.", "Best streak 5"])
        let eve = try evening(before: "2027-08-17", 0.01)
        XCTAssertEqual(record(spring, eve), ["Best streak 5"])
        let back = try play([("2027-08-17", 0.01, .closed, .gone)], from: spring)
        XCTAssertEqual(record(back, try afternoon("2027-08-17")), ["Best streak 5"], "a day given back starts no year")
        let next = try play([("2027-08-18", 0.01, .closed, .open)], from: back)
        XCTAssertEqual(record(next, try afternoon("2027-08-18")), ["Right this year: you 0 of 1, the forecast 1 of 1.", "Best streak 5"])
    }

    // What is kept -----------------------------------------------------------------------------

    /// The counts are not made from the rows, which are the last 40: 55 picks, over the app closed and opened again. The
    /// first 12 are right, and that run has left the rows; from then on every fifth is wrong.
    func testMorePicksThanTheRowsKept() throws {
        var played: [Pick] = []
        for (at, day) in try days(from: "2027-01-04", 55).enumerated() {
            played.append((day, 0.01, at >= 12 && at % 5 == 2 ? .closed : .open, .open))
        }
        XCTAssertEqual(played.last?.day, "2027-03-23")
        var kept = CallItBook()
        for half in [played.prefix(30), played.suffix(25)] {
            kept = try readBack(try play(Array(half), from: kept))
        }
        XCTAssertEqual(kept.past.count, 40)
        XCTAssertEqual(kept.past.last?.day, played[15].day)
        XCTAssertEqual(record(kept, try afternoon("2027-03-23")), ["Right this year: you 46 of 55, the forecast 55 of 55.", "Best streak 12"])
    }

    /// The very text the app wrote before there was a record: it reads whole, and its record is made from its rows, once.
    /// From then on it is kept.
    func testTheTextKeptBeforeIsFilledIn() throws {
        let text = #"""
        {"streak":2,"flakes":1240,"past":[{"right":true,"day":"2027-01-12","closed":true,"percent":64,"school":"000000000002"},{"right":true,"day":"2027-01-12","closed":false,"percent":12,"school":"000000000004"},{"right":false,"day":"2027-01-11","ended":4,"closed":true,"percent":58,"school":"000000000002"},{"day":"2027-01-08","closed":true,"percent":55,"school":"000000000002"},{"right":true,"day":"2027-01-07","closed":false,"percent":50,"school":"000000000002"}],"open":[{"index":3,"day":"2027-01-13","percent":64,"school":"000000000004","before":{"since":"2026-10-27","through":"2027-01-11","season":"2026-2027","noSchool":2},"posted":true,"eve":false,"zone":"America\/Chicago","closed":true,"directory":{"generatedOn":"2026-09-24","schools":6,"districts":2}}],"version":1}
        """#
        let before = try book(text)
        XCTAssertEqual(before.flakes, 1_240)
        XCTAssertEqual(before.streak, 2)
        XCTAssertEqual(before.past.map { $0.end }, [.won, .won, .lost, .returned, .won])
        XCTAssertEqual(before.past.map { $0.ended }, [nil, nil, 4, nil, nil])
        XCTAssertEqual(before.open.map { $0.posted }, [true])
        let day = try afternoon("2027-01-12")
        // The streak the wrong pick ended was longer than any run of the rows. The forecast called Closed at 50% and 58%,
        // and both days had school.
        let lines = ["Right this year: you 3 of 4, the forecast 2 of 4.", "Best streak 4"]
        XCTAssertEqual(record(before, day), lines)
        let stored = String(decoding: try XCTUnwrap(before.stored()), as: UTF8.self)
        for part in [#""version":1"#, #""best":4"#, #""year":{"#, #""from":2026"#, #""told":4"#, #""yours":3"#, #""forecasts":2"#] {
            XCTAssertTrue(stored.contains(part), part)
        }
        XCTAssertEqual(try readBack(before), before)
        // The streak now can be longer than the rows tell too.
        let long = try book(#"{"version":1,"flakes":1000,"streak":47,"open":[],"past":[{"school":"000000000002","day":"2027-01-12","closed":false,"percent":1,"right":true}]}"#)
        XCTAssertEqual(record(long, day), ["Right this year: you 1 of 1, the forecast 1 of 1.", "Best streak 47"])
        // A person who has not played has none.
        XCTAssertEqual(try book(#"{"version":1,"flakes":1000,"streak":0,"open":[],"past":[]}"#), CallItBook())
        // Each pick after it counts once.
        let next = try play([("2027-01-13", 0.2, .open, .open)], from: before)
        XCTAssertEqual(record(next, try afternoon("2027-01-13")).last, "Best streak 4")
        XCTAssertEqual(record(next, try afternoon("2027-01-13")).first, "Right this year: you 4 of 5, the forecast 3 of 5.")
    }

    /// A part of the record that is not one of ours is left out alone, and made from the rows: the flakes, the streak,
    /// the picks and the other part stay.
    func testANumberOutOfRangeIsRefusedAlone() throws {
        let good = (best: "6", year: #"{"from":2026,"told":15,"yours":12,"forecasts":13}"#)
        func kept(best: String?, year: String?) throws -> CallItBook {
            let parts = [best.map { #""best":\#($0),"# }, year.map { #""year":\#($0),"# }].compactMap { $0 }.joined()
            return try book(#"""
            {"version":1,"flakes":1240,"streak":1,\#(parts)"open":[],"past":[{"school":"000000000002","day":"2027-01-12","closed":true,"percent":64,"right":true},
            {"school":"000000000002","day":"2027-01-11","closed":true,"percent":30,"right":false}]}
            """#)
        }
        let day = try afternoon("2027-01-12")
        let year = "Right this year: you 12 of 15, the forecast 13 of 15."
        let own = "Right this year: you 1 of 2, the forecast 2 of 2."
        let whole = try kept(best: good.best, year: good.year)
        XCTAssertEqual(record(whole, day), [year, "Best streak 6"])
        func rest(_ book: CallItBook) -> [String] {
            return words(book, day).filter { text in !record(book, day).contains(text) && !text.hasSuffix(" right") }
        }
        XCTAssertTrue(rest(whole).contains("1,240 flakes"))
        for best in [nil, "-1", "1000000001", "9223372036854775808", "2.5", #""6""#, "null", "{}", "[]"] {
            let book = try kept(best: best, year: good.year)
            XCTAssertEqual(record(book, day), [year, "Best streak 1"], best ?? "none")
            XCTAssertEqual(rest(book), rest(whole), best ?? "none")
        }
        func changed(_ from: String, _ to: String) -> String {
            XCTAssertTrue(good.year.contains(from), from)
            return good.year.replacingOccurrences(of: from, with: to)
        }
        let badYears = [
            nil, changed(#""told":15"#, #""told":-15"#), changed(#""told":15"#, #""told":1000000001"#), changed("12", "-1"), changed("12", "16"), changed("13", "-1"),
            changed("13", "16"), changed("2026", "2027"), changed("2026", "0"), changed("2026", "-9223372036854775808"), changed("12", "1.5"), changed("12", #""12""#),
            changed(#","yours":12"#, ""), "null", "7", "{}", "[]",
        ]
        for bad in badYears {
            let book = try kept(best: good.best, year: bad)
            XCTAssertEqual(record(book, day), [own, "Best streak 6"], bad ?? "none")
            XCTAssertEqual(rest(book), rest(whole), bad ?? "none")
        }
        // The best streak is never less than the one there is, and more right than were told is said of nobody.
        let low = try book(#"{"version":1,"flakes":1240,"streak":9,"best":3,"open":[],"past":[]}"#)
        XCTAssertEqual(record(low, day), ["Best streak 9"])
    }
}
