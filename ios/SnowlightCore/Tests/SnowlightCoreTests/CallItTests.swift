import Foundation
import XCTest
@testable import SnowlightCore

/// Call it (R36, lane CALLIT): the game's rules on a fake clock and made-up files. The school is
/// the fixtures' Synthetic Middle School B, position 1 of a directory of 6, on Chicago's clock;
/// a second one, position 3, shares its district and its clock. January 2027: the 11th is a Monday.
final class CallItTests: XCTestCase {
    private let directory = DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)
    private let zone = "America/Chicago"

    private func at(_ text: String, file: StaticString = #filePath, line: UInt = #line) throws -> Int64 {
        return try XCTUnwrap(parseInstant(text), text, file: file, line: line)
    }

    private func json(_ value: Any) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(JSONSerialization.data(withJSONObject: value)))
    }

    private func stamp(_ directory: DirectoryStamp) -> [String: Any] {
        return ["generated_on": directory.generatedOn, "schools": directory.schools, "districts": directory.districts]
    }

    /// A closings file with one row a day, for the school at `school`: 0 closed, 1 delayed,
    /// 2 remote, 3 early dismissal.
    private func closings(_ made: String, _ rows: [(day: String, status: Int)] = [], school: Int = 1, directory: DirectoryStamp? = nil) throws -> ClosingsFile {
        let days: [[String: Any]] = rows.map { row in
            let shifted = row.status == 1 || row.status == 3
            return [
                "day": row.day, "gaps": [school], "statuses": [row.status], "announced": [NSNull()], "reasons": [NSNull()],
                "shifts": shifted ? [120] : [], "clocks": shifted ? [NSNull()] : [],
            ]
        }
        let file: [String: Any] = ["schema_version": 1, "generated_at": made, "directory": stamp(directory ?? self.directory), "days": days]
        return try XCTUnwrap(parseClosings(json(file)), "the closings file does not read")
    }

    /// A predictions file for two days with the district's chance on each; nil is a day with
    /// no school in the file (`no_threat`).
    private func predictions(_ made: String, _ days: [String], _ chances: [Double?]) throws -> PredictionsFile {
        let entries: [[String: Any]] = chances.map { chance in
            guard let value = chance else {
                return ["state": "no_threat"]
            }
            return ["state": "forecast", "p_no_school": value, "p_delay": 0.0, "reasons": [0]]
        }
        let district: [String: Any] = ["district": 0, "time_zone": zone, "neighbors": [], "days": entries]
        let file: [String: Any] = ["schema_version": 1, "generated_at": made, "directory": stamp(directory), "days": days, "districts": [district]]
        return try XCTUnwrap(parsePredictions(json(file)), "the predictions file does not read")
    }

    /// A season file through a day with the school's days closed and remote.
    private func season(_ through: String, closed: Int, remote: Int = 0, delayed: Int = 1, school: Int = 1, since: String = "2026-10-27", blank: Bool = false) throws -> SeasonFile {
        let file: [String: Any] = [
            "schema_version": 1, "season": "2026-2027", "since": since, "through": through, "directory": stamp(directory),
            "content_sha256": blank ? NSNull() : String(repeating: "5", count: 64), "gaps": blank ? [] : [school], "closed": blank ? [] : [closed],
            "delayed": blank ? [] : [delayed], "remote": blank ? [] : [remote], "early_dismissal": blank ? [] : [0],
        ]
        return try XCTUnwrap(parseSeason(json(file)), "the season file does not read")
    }

    private func record(_ index: Int = 1, directory: DirectoryStamp? = nil) throws -> SchoolRecord {
        let row: [Any] = [
            index == 1 ? "000000000002" : "000000000004", "Synthetic School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA",
            NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any](),
        ]
        let shown = index == 1 ? "Synthetic Middle School B" : "Synthetic Elementary School D"
        return try XCTUnwrap(recordOf(json(row), index: index, directory: directory ?? self.directory, shown: shown, districtShown: "Synthetic District One"))
    }

    private func input(_ now: String, _ closings: ClosingsFile?, _ predictions: PredictionsFile?, _ season: SeasonFile? = nil, school: Int = 1) throws -> MySchoolInput {
        let place = try record(school)
        return MySchoolInput(
            closings: closings,
            predictions: predictions,
            season: season,
            school: school,
            record: place,
            schoolZone: toldSchoolZone(predictions, record: place),
            viewerZone: "America/New_York",
            now: try at(now)
        )
    }

    /// Monday January 11, 7:20 PM at the school: Tuesday's chance is 64%, nothing is posted, and
    /// the season file counts through Sunday.
    private func monday(school: Int = 1) throws -> MySchoolInput {
        return try input(
            "2027-01-12T01:20:00Z",
            closings("2027-01-12T01:15:00Z"),
            predictions("2027-01-12T01:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.64]),
            season("2027-01-10", closed: 2),
            school: school
        )
    }

    /// The same input at another moment.
    private func at(_ moment: Int64, _ input: MySchoolInput) -> MySchoolInput {
        var moved = MySchoolInput(
            closings: input.closings, predictions: input.predictions, season: input.season, school: input.school, record: input.record,
            schoolZone: input.schoolZone, viewerZone: input.viewerZone, now: moment
        )
        moved.reads = input.reads
        return moved
    }

    private func words(_ model: Any) -> [String] {
        return shownTexts(in: model).map { $0.drawnString }
    }

    // Picking ------------------------------------------------------------------------------

    func testPayoutsFollowTheChanceShown() {
        XCTAssertEqual(CallIt.pays(.closed, percent: 64), 156)
        XCTAssertEqual(CallIt.pays(.open, percent: 64), 278)
        XCTAssertEqual(CallIt.pays(.closed, percent: 50), 200)
        XCTAssertEqual(CallIt.pays(.open, percent: 1), 101)
        XCTAssertEqual(CallIt.pays(.closed, percent: 99), 101)
        for percent in 1...99 {
            for side in CallSide.allCases {
                XCTAssertGreaterThan(CallIt.pays(side, percent: percent), CallIt.stake, "a right pick always brings more than it cost")
            }
        }
    }

    /// Both sides at every percent. A side of 10% or more is a fair one: over many evenings it brings back the
    /// 100 it cost, no nearer than a payout in whole flakes can (the most it is off is 0.44, at 93%). One under
    /// 10% brings 1,000 and no more.
    func testAPickBringsAThousandAtMost() {
        XCTAssertEqual(CallIt.pays(.closed, percent: 1), 1_000)
        XCTAssertEqual(CallIt.pays(.closed, percent: 9), 1_000)
        XCTAssertEqual(CallIt.pays(.closed, percent: 10), 1_000)
        XCTAssertEqual(CallIt.pays(.closed, percent: 11), 909)
        XCTAssertEqual(CallIt.pays(.open, percent: 99), 1_000)
        for percent in 1...99 {
            for (side, share) in [(CallSide.closed, percent), (CallSide.open, 100 - percent)] {
                let pays = CallIt.pays(side, percent: percent)
                XCTAssertLessThanOrEqual(pays, 1_000)
                XCTAssertEqual(CallIt.isCapped(side, percent: percent), share < 10, "\(side) at \(percent)%")
                if share < 10 {
                    XCTAssertEqual(pays, 1_000, "\(side) at \(percent)%")
                } else {
                    XCTAssertEqual(Double(pays * share) / 100, 100, accuracy: Double(share) / 200, "\(side) at \(percent)%")
                }
            }
        }
    }

    func testAPickCostsAHundredAndCanChangeSides() throws {
        let evening = try monday()
        let fresh = CallItBook()
        XCTAssertEqual(fresh.flakes, 1_000)
        let picked = fresh.picking(.closed, in: evening)
        XCTAssertEqual(picked.flakes, 900)
        XCTAssertEqual(picked.open.count, 1)
        XCTAssertEqual(picked.open.first?.day, "2027-01-12")
        XCTAssertEqual(picked.open.first?.pays, 156)
        XCTAssertEqual(picked.picking(.closed, in: evening), picked, "the same side again changes nothing")
        // The other side, once the chance has moved: at the chance shown now, for no more flakes.
        let later = try input(
            "2027-01-12T02:20:00Z",
            closings("2027-01-12T02:15:00Z"),
            predictions("2027-01-12T02:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.75])
        )
        let changed = picked.picking(.open, in: later)
        XCTAssertEqual(changed.flakes, 900)
        XCTAssertEqual(changed.open.count, 1)
        XCTAssertEqual(changed.open.first?.side, .open)
        XCTAssertEqual(changed.open.first?.pays, 400)
        XCTAssertEqual(picked.picking(.closed, in: later).open.first?.pays, 156, "a pick keeps the payout it was made at")
    }

    func testPicksCloseAtNineOnTheSchoolsClock() throws {
        let evening = try monday()
        let nine = try at("2027-01-12T03:00:00Z")
        let fresh = CallItBook()
        // 8:59:59 PM and 9 PM in Chicago; the predictions file is under 90 minutes old till 2:30Z.
        let late = try input(
            "2027-01-12T02:50:00Z",
            closings("2027-01-12T02:45:00Z"),
            predictions("2027-01-12T02:30:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.64])
        )
        XCTAssertEqual(fresh.picking(.closed, in: at(nine - 1, late)).open.count, 1)
        XCTAssertEqual(fresh.picking(.closed, in: at(nine, late)), fresh)
        let picked = fresh.picking(.closed, in: evening)
        XCTAssertEqual(picked.picking(.open, in: at(nine, late)), picked, "nor can a side be changed")
        // A phone whose clock is slow: the file's own stamp is past 9 PM.
        let slow = try input(
            "2027-01-12T02:50:00Z",
            closings("2027-01-12T03:01:00Z"),
            predictions("2027-01-12T02:30:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.64])
        )
        XCTAssertEqual(fresh.picking(.closed, in: slow), fresh)
    }

    func testAPostingClosesThePicks() throws {
        for status in 0...3 {
            let posted = try input(
                "2027-01-12T01:20:00Z",
                closings("2027-01-12T01:15:00Z", [("2027-01-12", status)]),
                predictions("2027-01-12T01:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.64])
            )
            XCTAssertNil(callItOffer(posted), "status \(status)")
        }
    }

    /// No pick where the site gives no next school day: a Friday and a Saturday, a day before its
    /// 7:30 AM (the chance is still today's), no file, an old one, reads not ended.
    func testNoPickWithoutTheSitesOwnChanceForTomorrow() throws {
        let friday = try input(
            "2027-01-15T22:00:00Z",
            closings("2027-01-15T21:55:00Z"),
            predictions("2027-01-15T21:00:00Z", ["2027-01-15", "2027-01-16"], [0.3, nil])
        )
        XCTAssertNil(callItOffer(friday))
        let saturday = try input(
            "2027-01-16T22:00:00Z",
            closings("2027-01-16T21:55:00Z"),
            predictions("2027-01-16T21:00:00Z", ["2027-01-16", "2027-01-17"], [nil, nil])
        )
        XCTAssertNil(callItOffer(saturday))
        let sunday = try input(
            "2027-01-24T22:00:00Z",
            closings("2027-01-24T21:55:00Z"),
            predictions("2027-01-24T21:00:00Z", ["2027-01-24", "2027-01-25"], [nil, 0.3])
        )
        XCTAssertEqual(callItOffer(sunday)?.day, "2027-01-25")
        // 6 AM Tuesday: the chance shown is Tuesday's, and its picks closed at 9 PM.
        let dawn = try input(
            "2027-01-12T12:00:00Z",
            closings("2027-01-12T11:55:00Z"),
            predictions("2027-01-12T11:30:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.2])
        )
        XCTAssertNil(callItOffer(dawn))
        XCTAssertEqual(callItOffer(at(try at("2027-01-12T12:59:00Z"), dawn))?.day, nil)
        let morning = callItOffer(at(try at("2027-01-12T13:00:00Z"), dawn))
        XCTAssertNil(morning, "the file is 90 minutes old at 7 AM, and Tuesday is not under way till 7:30")
        let evening = try monday()
        XCTAssertNil(callItOffer(evening.withNoLiveFile()))
        XCTAssertNil(callItOffer(at(try at("2027-01-12T02:31:00Z"), evening)), "a file over 90 minutes old says no chance")
        XCTAssertNil(callItOffer(evening.reading(LiveReads(settled: false, online: true, closingsHeldMs: 0))))
        XCTAssertNotNil(callItOffer(evening.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0))))
        var noClosings = evening
        noClosings = MySchoolInput(
            closings: nil, predictions: evening.predictions, season: nil, school: 1, record: evening.record, schoolZone: zone, viewerZone: nil, now: evening.now
        )
        XCTAssertNil(callItOffer(noClosings), "with no closings file, whether the day is posted is not known")
    }

    // Settling on the day --------------------------------------------------------------------

    func testClosedAndRemoteSettleOnTheDayAndNotBefore() throws {
        for status in [0, 2] {
            let picked = CallItBook().picking(.closed, in: try monday())
            let eve = try input("2027-01-12T04:00:00Z", closings("2027-01-12T03:55:00Z", [("2027-01-12", status)]), nil)
            XCTAssertEqual(picked.seen(eve).open.count, 1, "posted the evening before: it waits for the day")
            XCTAssertEqual(picked.seen(eve).flakes, 900)
            let day = try input("2027-01-12T11:00:00Z", closings("2027-01-12T10:55:00Z", [("2027-01-12", status)]), nil)
            let won = picked.seen(eve).seen(day)
            XCTAssertEqual(won.open, [])
            XCTAssertEqual(won.flakes, 1_056)
            XCTAssertEqual(won.streak, 1)
            XCTAssertEqual(won.past.first?.end, .won)
            XCTAssertEqual(won.seen(day), won, "read again, it changes nothing")
            let lost = CallItBook().picking(.open, in: try monday()).seen(day)
            XCTAssertEqual(lost.flakes, 900)
            XCTAssertEqual(lost.streak, 0)
            XCTAssertEqual(lost.past.first?.end, .lost)
        }
    }

    /// Nothing posted, a delay or an early dismissal is not "no school", said only from 3:30 PM:
    /// a two-hour delay at dawn can still turn into a closing.
    func testTheRestSettlesAtTheSchoolDaysEnd() throws {
        for rows in [[], [("2027-01-12", 1)], [("2027-01-12", 3)]] as [[(day: String, status: Int)]] {
            let picked = CallItBook().picking(.open, in: try monday())
            let before = try input("2027-01-12T21:29:00Z", closings("2027-01-12T21:29:00Z", rows), nil, season("2027-01-11", closed: 2))
            XCTAssertEqual(picked.seen(before).open.count, 1)
            let after = try input("2027-01-12T21:30:00Z", closings("2027-01-12T21:30:00Z", rows), nil, season("2027-01-11", closed: 2))
            XCTAssertEqual(picked.seen(after).flakes, 900 + 278)
            XCTAssertEqual(CallItBook().picking(.closed, in: try monday()).seen(after).past.first?.end, .lost)
        }
        // An emptied file tells nothing: the season file beside it is emptied too, or not had.
        let picked = CallItBook().picking(.open, in: try monday())
        for beside in [nil, try season("2027-01-11", closed: 0, blank: true)] {
            let stopped = try input("2027-01-12T21:30:00Z", closings("2027-01-12T21:30:00Z"), nil, beside)
            XCTAssertEqual(picked.seen(stopped).open.count, 1)
        }
        // By the file's own time, never the phone's: a file held since noon, seen at 5 PM.
        let held = try input("2027-01-12T23:00:00Z", closings("2027-01-12T18:00:00Z"), nil, season("2027-01-11", closed: 2))
        XCTAssertEqual(CallItBook().picking(.open, in: try monday()).seen(held).open.count, 1)
    }

    // Settling days later --------------------------------------------------------------------

    /// Opened again on Wednesday or later: the closings file has no Tuesday any more, and the
    /// season file's count since Sunday tells it where it can.
    func testADayGoneByIsToldByTheSeasonsCount() throws {
        /// The end of a pick of Closed made Monday evening, seen next when the season file
        /// counts `closed` days through `through`, Monday's row then being `eve` (0 closed).
        func end(_ through: String, _ closed: Int, remote: Int = 0, since: String = "2026-10-27", mondayClosed: Bool = false) throws -> CallItEnd? {
            let evening = try input(
                "2027-01-12T01:20:00Z",
                closings("2027-01-12T01:15:00Z", mondayClosed ? [("2027-01-11", 0)] : []),
                predictions("2027-01-12T01:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.64]),
                season("2027-01-10", closed: 2)
            )
            let picked = CallItBook().picking(.closed, in: evening)
            XCTAssertEqual(picked.open.first?.eve, mondayClosed)
            let later = try input("2027-01-15T18:00:00Z", closings("2027-01-15T17:55:00Z"), nil, season(through, closed: closed, remote: remote, since: since))
            return picked.seen(later).past.first?.end
        }
        XCTAssertNil(try end("2027-01-11", 2), "Tuesday is not counted yet")
        XCTAssertEqual(try end("2027-01-12", 2), .lost)
        XCTAssertEqual(try end("2027-01-12", 3), .won)
        XCTAssertEqual(try end("2027-01-12", 2, remote: 1), .won)
        XCTAssertEqual(try end("2027-01-12", 3, mondayClosed: true), .lost, "the new day is Monday")
        XCTAssertEqual(try end("2027-01-12", 4, mondayClosed: true), .won)
        // Through Thursday: none or all three of Tuesday, Wednesday and Thursday tell; one or two do not.
        XCTAssertEqual(try end("2027-01-14", 2), .lost)
        XCTAssertEqual(try end("2027-01-14", 3), .returned)
        XCTAssertEqual(try end("2027-01-14", 4), .returned)
        XCTAssertEqual(try end("2027-01-14", 5), .won)
        XCTAssertEqual(try end("2027-01-14", 6), .returned, "more than the days there were: the counts are not of one ledger")
        XCTAssertEqual(try end("2027-01-14", 1), .returned)
        XCTAssertEqual(try end("2027-01-12", 3, since: "2026-11-02"), .returned, "the count began again")
    }

    func testFlakesGivenBackLeaveTheStreak() throws {
        var book = CallItBook().picking(.closed, in: try monday())
            .seen(try input("2027-01-12T12:00:00Z", closings("2027-01-12T11:55:00Z", [("2027-01-12", 0)]), nil))
        XCTAssertEqual(book.streak, 1)
        let tuesday = try input(
            "2027-01-13T01:20:00Z",
            closings("2027-01-13T01:15:00Z", [("2027-01-12", 0)]),
            predictions("2027-01-13T01:00:00Z", ["2027-01-12", "2027-01-13"], [0.9, 0.5]),
            season("2027-01-11", closed: 2)
        )
        book = book.picking(.closed, in: tuesday)
        XCTAssertEqual(book.flakes, 956)
        book = book.seen(try input("2027-01-16T18:00:00Z", closings("2027-01-16T17:55:00Z"), nil, season("2027-01-15", closed: 4)))
        XCTAssertEqual(book.past.first?.end, .returned)
        XCTAssertEqual(book.flakes, 1_056)
        XCTAssertEqual(book.streak, 1)
        XCTAssertEqual(book.past.map { $0.day }, ["2027-01-13", "2027-01-12"])
    }

    /// Friday's pick, opened next on Monday: the weekend is no school day of the count.
    /// "Skip a day and it stays": only a pick that settles changes the streak. A week of evenings without a pick, the
    /// app opened each day or not at all, leaves it, and the next right one goes on from there.
    func testASkippedWeekLeavesTheStreak() throws {
        let right = try CallItBook().picking(.open, in: monday()).seen(tuesday())
        XCTAssertEqual(right.streak, 1)
        var opened = right
        for day in 13...18 {
            // The day after is posted closed at times: with no pick for it, that says nothing.
            let rows = day % 2 == 0 ? [("2027-01-\(day)", 0)] : []
            let look = try input(
                "2027-01-\(day)T22:00:00Z", closings("2027-01-\(day)T21:55:00Z", rows), nil, season("2027-01-\(day - 1)", closed: 2 + (day - 12) / 2)
            )
            opened = opened.seen(look)
            XCTAssertEqual(opened, right, "January \(day)")
            XCTAssertEqual(callItModel(opened, look).streak?.number.drawnString, "1")
        }
        let evening = try input(
            "2027-01-20T01:20:00Z",
            closings("2027-01-20T01:15:00Z"),
            predictions("2027-01-20T01:00:00Z", ["2027-01-19", "2027-01-20"], [0.05, 0.64]),
            season("2027-01-18", closed: 5)
        )
        let after = try input("2027-01-20T22:00:00Z", closings("2027-01-20T21:55:00Z"), nil, season("2027-01-19", closed: 5))
        for book in [right, opened] {
            let next = book.seen(evening).picking(.open, in: evening)
            XCTAssertEqual(next.streak, 1)
            XCTAssertEqual(next.seen(after).streak, 2)
        }
    }

    /// The same over the winter break: a right pick for Thursday, December 17, and the next for Monday, January 4.
    func testTheWinterBreakLeavesTheStreak() throws {
        let wednesday = try input(
            "2026-12-17T01:20:00Z",
            closings("2026-12-17T01:15:00Z"),
            predictions("2026-12-17T01:00:00Z", ["2026-12-16", "2026-12-17"], [0.05, 0.64]),
            season("2026-12-15", closed: 2)
        )
        let thursday = try input("2026-12-17T22:00:00Z", closings("2026-12-17T21:55:00Z"), nil, season("2026-12-16", closed: 2))
        var book = try streak(3).picking(.open, in: wednesday).seen(thursday)
        XCTAssertEqual(book.streak, 4)
        let left = book
        for (now, days) in [("2026-12-24T18:00:00Z", ["2026-12-24", "2026-12-25"]), ("2026-12-31T18:00:00Z", ["2026-12-31", "2027-01-01"])] {
            book = book.seen(try input(now, closings(now), predictions(now, days, [nil, nil]), season("2026-12-17", closed: 2)))
            XCTAssertEqual(book, left, now)
        }
        let sunday = try input(
            "2027-01-04T01:20:00Z",
            closings("2027-01-04T01:15:00Z"),
            predictions("2027-01-04T01:00:00Z", ["2027-01-03", "2027-01-04"], [nil, 0.64]),
            season("2026-12-17", closed: 2)
        )
        let next = book.seen(sunday).picking(.open, in: sunday)
        XCTAssertEqual(next.open.first?.day, "2027-01-04")
        XCTAssertEqual(callItModel(next, sunday).streak?.number.drawnString, "4")
        XCTAssertEqual(next.seen(try input("2027-01-04T22:00:00Z", closings("2027-01-04T21:55:00Z"), nil, season("2027-01-03", closed: 2))).streak, 5)
    }

    func testAWeekendIsNotCounted() throws {
        let thursday = try input(
            "2027-01-15T01:20:00Z",
            closings("2027-01-15T01:15:00Z"),
            predictions("2027-01-15T01:00:00Z", ["2027-01-14", "2027-01-15"], [0.05, 0.4]),
            season("2027-01-13", closed: 2)
        )
        let picked = CallItBook().picking(.closed, in: thursday)
        let monday = try input("2027-01-18T18:00:00Z", closings("2027-01-18T17:55:00Z"), nil, season("2027-01-17", closed: 3))
        XCTAssertEqual(picked.seen(monday).past.first?.end, .won)
        XCTAssertEqual(picked.seen(monday).flakes, 1_150)
    }

    /// The season file read on the morning of the day is the closer one to count from.
    func testTheNewestCountBeforeTheDayIsKept() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        let dawn = try input("2027-01-12T12:00:00Z", closings("2027-01-12T11:55:00Z"), nil, season("2027-01-11", closed: 3))
        XCTAssertEqual(picked.seen(dawn).open.first?.before?.noSchool, 3)
        let later = try input("2027-01-13T18:00:00Z", closings("2027-01-13T17:55:00Z"), nil, season("2027-01-12", closed: 3))
        XCTAssertEqual(picked.seen(dawn).seen(later).past.first?.end, .lost)
        // An older file read after it changes nothing.
        let old = try input("2027-01-12T12:30:00Z", closings("2027-01-12T12:25:00Z"), nil, season("2027-01-10", closed: 2))
        XCTAssertEqual(picked.seen(dawn).seen(old).open.first?.before?.noSchool, 3)
        // Monday evening's file emptied on purpose, the season file emptied with it, does not
        // say that Monday was a school day: seen Wednesday, one new day of two tells nothing.
        let stopped = try CallItBook().picking(.closed, in: input(
            "2027-01-12T01:20:00Z",
            closings("2027-01-12T01:15:00Z"),
            predictions("2027-01-12T01:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.64]),
            season("2027-01-10", closed: 0, blank: true)
        ))
        XCTAssertEqual(stopped.open.count, 1)
        XCTAssertNil(stopped.open.first?.eve)
        let counted = try stopped.seen(input("2027-01-12T01:30:00Z", nil, nil, season("2027-01-10", closed: 2)))
        XCTAssertEqual(counted.seen(later).past.first?.end, .returned)
    }

    /// A day nothing can tell (its directory gone, no season file) waits a week, by the files'
    /// time, then gives the flakes back.
    func testAnUntoldDayGivesTheFlakesBackAfterAWeek() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        let other = DirectoryStamp(generatedOn: "2027-01-13", schools: 7, districts: 2)
        // Another school of the new directory is shown, so the pick's own place is not known in it.
        let shown = try record(3, directory: other)
        func seen(_ made: String) throws -> CallItBook {
            return picked.seen(MySchoolInput(
                closings: try closings(made, directory: other), predictions: nil, season: nil, school: 3, record: shown, schoolZone: zone, viewerZone: nil, now: try at(made)
            ))
        }
        XCTAssertEqual(try seen("2027-01-19T05:59:00Z").open.count, 1)
        let back = try seen("2027-01-19T06:00:00Z")
        XCTAssertEqual(back.open, [])
        XCTAssertEqual(back.flakes, 1_000)
        XCTAssertEqual(back.past.first?.end, .returned)
    }

    // Schools --------------------------------------------------------------------------------

    /// A pick belongs to its school: another school is shown, its own picks are its own, and the
    /// first one's pick is settled by its own row.
    func testAPickIsSettledWhileAnotherSchoolIsShown() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        let other = try monday(school: 3)
        XCTAssertFalse(try XCTUnwrap(callItModel(picked, other).question).tiles.contains { $0.isPicked })
        let both = picked.picking(.open, in: other)
        XCTAssertEqual(both.flakes, 800)
        XCTAssertEqual(both.open.count, 2)
        // Tuesday, 4 PM, school 3 shown: school 1 closed, nothing for school 3.
        let day = try input("2027-01-12T22:00:00Z", closings("2027-01-12T21:55:00Z", [("2027-01-12", 0)], school: 1), nil, season("2027-01-11", closed: 2), school: 3)
        let settled = both.seen(day)
        XCTAssertEqual(settled.open, [])
        XCTAssertEqual(settled.flakes, 800 + 156 + 278)
        XCTAssertEqual(settled.streak, 2)
        XCTAssertEqual(callItModel(settled, day).rows.map { $0.word.drawnString }, ["Open"], "the rows are the shown school's")
    }

    /// A new directory while the pick's school is shown: its place is the record's.
    func testANewDirectoryMovesThePick() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        let other = DirectoryStamp(generatedOn: "2027-01-12", schools: 9, districts: 2)
        let row: [Any] = ["000000000002", "Synthetic School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA", NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any]()]
        let moved = try XCTUnwrap(recordOf(json(row), index: 5, directory: other, shown: nil, districtShown: nil))
        let day = MySchoolInput(
            closings: try closings("2027-01-12T12:00:00Z", [("2027-01-12", 0)], school: 5, directory: other),
            predictions: nil, season: nil, school: 5, record: moved, schoolZone: zone, viewerZone: nil, now: try at("2027-01-12T12:05:00Z")
        )
        XCTAssertEqual(picked.seen(day).past.first?.end, .won)
    }

    // Flakes and what is kept -----------------------------------------------------------------

    func testNobodyRunsOut() throws {
        let spent = try XCTUnwrap(CallItBook.decode(Data(#"{"version":1,"flakes":120,"streak":0,"open":[],"past":[]}"#.utf8)))
        let picked = spent.picking(.open, in: try monday())
        XCTAssertEqual(picked.flakes, 20)
        XCTAssertEqual(picked.seen(try monday()).flakes, 20, "not while a pick waits")
        XCTAssertEqual(picked.picking(.closed, in: try monday(school: 3)), picked, "20 flakes do not reach for another")
        XCTAssertEqual(callItModel(picked, try monday(school: 3)).question?.canPick, false)
        XCTAssertEqual(callItModel(picked, try monday()).question?.canPick, true, "the side can still change")
        let day = try input("2027-01-12T12:00:00Z", closings("2027-01-12T11:55:00Z", [("2027-01-12", 0)]), nil)
        XCTAssertEqual(picked.seen(day).flakes, 100)
    }

    func testTheGameIsKeptAndReadBack() throws {
        var book = CallItBook().picking(.closed, in: try monday())
            .seen(try input("2027-01-12T12:00:00Z", closings("2027-01-12T11:55:00Z", [("2027-01-12", 0)]), nil))
        book = book.picking(.open, in: try input(
            "2027-01-13T01:20:00Z",
            closings("2027-01-13T01:15:00Z", [("2027-01-12", 0)]),
            predictions("2027-01-13T01:00:00Z", ["2027-01-12", "2027-01-13"], [0.9, 0.5]),
            season("2027-01-11", closed: 2)
        ))
        XCTAssertEqual(book.open.count, 1)
        XCTAssertEqual(book.past.count, 1)
        XCTAssertEqual(CallItBook.decode(try XCTUnwrap(book.stored())), book)
        let suite = "snowlight.tests.callit"
        let store = try XCTUnwrap(UserDefaults(suiteName: suite))
        store.removePersistentDomain(forName: suite)
        defer { store.removePersistentDomain(forName: suite) }
        XCTAssertEqual(CallItBook.kept(in: store), CallItBook())
        book.keep(in: store)
        XCTAssertEqual(CallItBook.kept(in: store), book)
        store.set(Data("not a book".utf8), forKey: CallItBook.storeKey)
        XCTAssertEqual(CallItBook.kept(in: store), CallItBook())
        // A stored form out of range or of another version is not read.
        let stored = try XCTUnwrap(String(data: XCTUnwrap(book.stored()), encoding: .utf8))
        XCTAssertTrue(stored.contains(#""noSchool":2"#), "the count kept with the waiting pick")
        for text in [
            #"{"version":2,"flakes":120,"streak":0,"open":[],"past":[]}"#,
            #"{"version":1,"flakes":-1,"streak":0,"open":[],"past":[]}"#,
            #"{"version":1,"flakes":120,"streak":-1,"open":[],"past":[]}"#,
            #"{"version":1,"flakes":120,"streak":0,"open":[],"past":{}}"#,
        ] {
            XCTAssertNil(CallItBook.decode(Data(text.utf8)), text)
        }
        // A count no season reaches is a pick that is not one of ours: left out alone.
        let wild = try XCTUnwrap(CallItBook.decode(Data(stored.replacingOccurrences(of: #""noSchool":2"#, with: #""noSchool":-9223372036854775808"#).utf8)))
        XCTAssertEqual(wild.open, [])
        XCTAssertEqual(wild.past, book.past)
        XCTAssertEqual(wild.flakes, book.flakes)
    }

    /// One waiting pick or one row that does not read is left out, and the rest of the game stays: the flakes,
    /// the streak and every other pick.
    func testOneBadPickLeavesTheRest() throws {
        let pick = #"{"school":"000000000002","day":"2027-01-13","closed":true,"percent":64,"zone":"America/Chicago","index":1,"directory":{"generatedOn":"2026-09-24","schools":6,"districts":2}}"#
        let row = #"{"school":"000000000002","day":"2027-01-12","closed":true,"percent":40,"right":false,"ended":4}"#
        let last = #"{"school":"000000000002","day":"2027-01-11","closed":false,"percent":12,"right":true}"#
        func book(_ open: [String], _ past: [String]) -> CallItBook? {
            return CallItBook.decode(Data(#"{"version":1,"flakes":1240,"streak":3,"open":[\#(open.joined(separator: ","))],"past":[\#(past.joined(separator: ","))]}"#.utf8))
        }
        let whole = try XCTUnwrap(book([pick], [row, last]))
        XCTAssertEqual(whole.flakes, 1_240)
        XCTAssertEqual(whole.streak, 3)
        XCTAssertEqual(whole.open.map { $0.day }, ["2027-01-13"])
        XCTAssertEqual(whole.past.map { $0.day }, ["2027-01-12", "2027-01-11"])
        func changed(_ text: String, _ from: String, _ to: String) -> String {
            XCTAssertTrue(text.contains(from), from)
            return text.replacingOccurrences(of: from, with: to)
        }
        let badPicks = [
            changed(pick, "000000000002", "x"), changed(pick, "2027-01-13", "2027-13-13"), changed(pick, "America/Chicago", "Nowhere/Here"),
            changed(pick, #""index":1"#, #""index":-1"#), changed(pick, #""percent":64"#, #""percent":100"#), changed(pick, #""percent":64"#, #""percent":"64""#),
            changed(pick, #","index":1"#, ""), changed(pick, #""districts":2"#, #""districts":2.5"#), "{}", "7", "[]",
        ]
        for bad in badPicks {
            XCTAssertEqual(book([bad, pick], [row, last]), whole, bad)
            XCTAssertEqual(book([pick, bad], [row, last]), whole, bad)
        }
        let badRows = [
            changed(row, "000000000002", "x"), changed(row, "2027-01-12", "Tuesday"), changed(row, #""percent":40"#, #""percent":0"#),
            changed(row, #""closed":true,"#, ""), changed(row, #""right":false"#, #""right":"no""#), changed(row, #""ended":4"#, #""ended":-1"#), "{}", "7", "[]",
        ]
        for bad in badRows {
            XCTAssertEqual(book([pick], [bad, row, last]), whole, bad)
            XCTAssertEqual(book([pick], [row, bad, last]), whole, bad)
        }
        XCTAssertNil(CallItBook.decode(Data(#"{"version":1,"flakes":1240,"streak":-3,"open":[],"past":[\#(last)]}"#.utf8)), "the streak is not one of ours")
    }

    /// A game in the very text the app wrote before a result was told: it reads whole, and its wrong Closed can
    /// be set aside. The streak that pick ended was not kept then, so only the flakes come back.
    func testTheTextKeptBeforeStillReads() throws {
        let text = #"""
        {"streak":0,"version":1,"flakes":1240,"past":[{"percent":40,"right":false,"school":"000000000002","closed":true,"day":"2027-01-12"},{"percent":12,"right":true,"school":"000000000004","closed":false,"day":"2027-01-12"},{"percent":55,"school":"000000000002","closed":true,"day":"2027-01-11"}],"open":[{"directory":{"districts":2,"generatedOn":"2026-09-24","schools":6},"day":"2027-01-13","eve":false,"before":{"noSchool":2,"season":"2026-2027","since":"2026-10-27","through":"2027-01-11"},"index":3,"percent":64,"zone":"America\/Chicago","school":"000000000004","closed":true}]}
        """#
        let book = try XCTUnwrap(CallItBook.decode(Data(text.utf8)))
        XCTAssertEqual(book.flakes, 1_240)
        XCTAssertEqual(book.streak, 0)
        XCTAssertEqual(book.past.map { $0.end }, [.lost, .won, .returned])
        XCTAssertEqual(book.past.map { $0.ended }, [nil, nil, nil])
        let pick = try XCTUnwrap(book.open.first)
        XCTAssertEqual(book.open.count, 1)
        XCTAssertEqual(pick.before, CallItCount(season: "2026-2027", since: "2026-10-27", through: "2027-01-11", noSchool: 2))
        XCTAssertEqual(pick.eve, false)
        XCTAssertNil(pick.posted)
        let evening = try input("2027-01-13T01:20:00Z", closings("2027-01-13T01:15:00Z"), nil, season("2027-01-11", closed: 2))
        XCTAssertEqual(callItModel(book, evening).result?.words.drawnString, "No closing was up for Tuesday when we checked, so Open wins.")
        let back = book.sayingClosed(in: evening)
        XCTAssertEqual(back.flakes, 1_340)
        XCTAssertEqual(back.streak, 0)
        XCTAssertEqual(back.past.map { $0.end }, [.returned, .won, .returned])
        // What it is kept as now reads back the same, the two new marks included.
        XCTAssertEqual(CallItBook.decode(try XCTUnwrap(book.stored())), book)
        let eve = try input("2027-01-13T04:00:00Z", closings("2027-01-13T03:55:00Z", [("2027-01-13", 0)], school: 3), nil)
        let marked = book.seen(eve)
        XCTAssertEqual(marked.open.first?.posted, true)
        let lost = try streak(2).picking(.closed, in: monday())
            .seen(input("2027-01-12T22:00:00Z", closings("2027-01-12T21:55:00Z"), nil, season("2027-01-11", closed: 2)))
        XCTAssertEqual(lost.past.first?.ended, 2)
        for (kept, mark) in [(marked, #""posted":true"#), (lost, #""ended":2"#)] {
            let stored = try XCTUnwrap(kept.stored())
            XCTAssertTrue(String(decoding: stored, as: UTF8.self).contains(mark), mark)
            XCTAssertEqual(CallItBook.decode(stored), kept)
        }
    }

    /// A pick kept from before the rules left its day out, in the stored text the app wrote then: Closed at
    /// 1% for the third Monday of January. It still shows, still settles by what was posted, and brings what
    /// the rules bring now.
    func testAPickWaitingFromBeforeStillSettles() throws {
        let text = #"""
        {"version":1,"flakes":900,"streak":2,"open":[{"school":"000000000002","day":"2027-01-18","closed":true,"percent":1,"zone":"America/Chicago","index":1,
        "directory":{"generatedOn":"2026-09-24","schools":6,"districts":2},"before":{"season":"2026-2027","since":"2026-10-27","through":"2027-01-16","noSchool":2}}],
        "past":[{"school":"000000000002","day":"2027-01-15","closed":false,"percent":1,"right":true}]}
        """#
        let book = try XCTUnwrap(CallItBook.decode(Data(text.utf8)))
        let evening = try input(
            "2027-01-18T01:20:00Z",
            closings("2027-01-18T01:15:00Z"),
            predictions("2027-01-18T01:00:00Z", ["2027-01-17", "2027-01-18"], [nil, 0.12])
        )
        XCTAssertNil(callItOffer(evening))
        XCTAssertEqual(book.picking(.open, in: evening), book, "nor does it change sides")
        let shown = callItModel(book.seen(evening), evening)
        XCTAssertEqual(shown.question?.asks.drawnString, "Closed or open Monday?")
        XCTAssertEqual(shown.question?.canPick, false)
        XCTAssertEqual(shown.question?.tiles.map { $0.pays.drawnString }, ["Win 1,000 flakes", "Win 101 flakes"])
        let closed = try input("2027-01-18T13:00:00Z", closings("2027-01-18T12:55:00Z", [("2027-01-18", 0)]), nil)
        XCTAssertEqual(book.seen(evening).seen(closed).flakes, 1_900)
        XCTAssertEqual(book.seen(closed).streak, 3)
        let open = try input("2027-01-18T21:30:00Z", closings("2027-01-18T21:30:00Z"), nil, season("2027-01-17", closed: 2))
        XCTAssertEqual(book.seen(open).past.first?.end, .lost)
    }

    // The result -----------------------------------------------------------------------------

    /// A book of 1,000 flakes with a streak and nothing else.
    private func streak(_ streak: Int) throws -> CallItBook {
        return try XCTUnwrap(CallItBook.decode(Data(#"{"version":1,"flakes":1000,"streak":\#(streak),"open":[],"past":[]}"#.utf8)))
    }

    /// Tuesday January 12 at 4 PM at the school, with the rows posted for it.
    private func tuesday(_ rows: [(day: String, status: Int)] = [], school: Int = 1) throws -> MySchoolInput {
        return try input("2027-01-12T22:00:00Z", closings("2027-01-12T21:55:00Z", rows), nil, season("2027-01-11", closed: 2), school: school)
    }

    private func said(_ book: CallItBook, _ input: MySchoolInput) -> String? {
        return callItModel(book, input).result?.words.drawnString
    }

    /// Each way a pick can end, in one sentence, from when it settles. Its row says it too, as before.
    func testTheResultIsSaidInOneSentence() throws {
        let evening = try monday()
        let closed = CallItBook().picking(.closed, in: evening)
        let open = CallItBook().picking(.open, in: evening)
        XCTAssertNil(callItModel(CallItBook(), evening).result)
        XCTAssertNil(callItModel(closed, evening).result, "a pick that waits has none")
        func check(_ book: CallItBook, _ input: MySchoolInput, _ words: String, _ row: String, button: Bool = false, line: UInt = #line) {
            let model = callItModel(book.seen(input), input)
            XCTAssertEqual(model.result?.words.drawnString, words, line: line)
            XCTAssertEqual(model.result?.side, book.open.first?.side, line: line)
            XCTAssertEqual(model.result?.saysClosed?.drawnString, button ? "My school was closed" : nil, line: line)
            XCTAssertEqual(model.rows.first?.end?.drawnString, row, line: line)
        }
        for status in [0, 2] {
            let dawn = try input("2027-01-12T11:00:00Z", closings("2027-01-12T10:55:00Z", [("2027-01-12", status)]), nil)
            check(closed, dawn, "You got Tuesday right. Won 156 flakes.", "Won 156")
            check(open, dawn, "Tuesday was posted closed or remote, so Closed wins.", "Lost 100")
        }
        // Nothing posted, a delay or an early dismissal: no closing was found.
        for rows in [[], [("2027-01-12", 1)], [("2027-01-12", 3)]] as [[(day: String, status: Int)]] {
            check(closed, try tuesday(rows), "No closing was up for Tuesday when we checked, so Open wins.", "Lost 100", button: rows.isEmpty)
            check(open, try tuesday(rows), "Your pick for Tuesday won 278 flakes.", "Won 278")
        }
        // Opened again on Friday, two days of three closed: which of them Tuesday was cannot be told.
        let friday = try input("2027-01-15T18:00:00Z", closings("2027-01-15T17:55:00Z"), nil, season("2027-01-14", closed: 4))
        check(closed, friday, "Tuesday doesn’t count. Your 100 flakes are back.", "100 back")
        // A thousand is written as everywhere.
        let calm = try input(
            "2027-01-12T01:20:00Z", closings("2027-01-12T01:15:00Z"), predictions("2027-01-12T01:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.02])
        )
        check(CallItBook().picking(.closed, in: calm), try tuesday([("2027-01-12", 0)]), "You got Tuesday right. Won 1,000 flakes.", "Won 1,000")
    }

    /// It shows until a pick for a later day is made at that school, one the person can still set aside until picks
    /// for that day have closed, and for 7 days after its day at most, told by the weekday for 6 of them, on the
    /// reader's clock.
    func testTheResultShowsUntilTheNextPickAndForAWeek() throws {
        let evening = try input(
            "2027-01-13T01:20:00Z",
            closings("2027-01-13T01:15:00Z"),
            predictions("2027-01-13T01:00:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3]),
            season("2027-01-11", closed: 2)
        )
        let settled = CallItBook().picking(.closed, in: try monday()).seen(evening)
        XCTAssertEqual(said(settled, evening), "No closing was up for Tuesday when we checked, so Open wins.")
        XCTAssertEqual(callItModel(settled, evening).question?.asks.drawnString, "Closed or open Wednesday?")
        // Another school has its own: none here, and its next pick leaves the first one's result.
        var other = evening
        other = MySchoolInput(
            closings: evening.closings, predictions: evening.predictions, season: evening.season, school: 3, record: try record(3),
            schoolZone: evening.schoolZone, viewerZone: evening.viewerZone, now: evening.now
        )
        XCTAssertNil(callItModel(settled, other).result)
        let elsewhere = settled.picking(.open, in: other)
        XCTAssertEqual(elsewhere.open.count, 1)
        XCTAssertEqual(said(elsewhere, evening), "No closing was up for Tuesday when we checked, so Open wins.")
        // The next pick here: the result goes, its row stays. One with the button stays until picks have closed.
        let right = CallItBook().picking(.open, in: try monday()).seen(evening)
        let on = right.picking(.open, in: evening)
        XCTAssertEqual(on.open.count, 1)
        XCTAssertEqual(said(right, evening), "Your pick for Tuesday won 278 flakes.")
        XCTAssertNil(callItModel(on, evening).result)
        XCTAssertEqual(words(callItModel(on, evening).rows), ["Tue, Jan 12", "Picked ", "Open", "Won 278"])
        let next = settled.picking(.open, in: evening)
        let nine = try at("2027-01-13T03:00:00Z")
        XCTAssertEqual(said(next, evening), "No closing was up for Tuesday when we checked, so Open wins.")
        XCTAssertEqual(said(next, at(nine - 1, evening)), "No closing was up for Tuesday when we checked, so Open wins.")
        XCTAssertNil(said(next, at(nine, evening)))
        XCTAssertEqual(words(callItModel(next, at(nine, evening)).rows), ["Tue, Jan 12", "Picked ", "Closed", "Lost 100"])
        // A screen that showed it when the tile was tapped keeps it as long, so nothing moves under the finger.
        for book in [on, next] {
            XCTAssertEqual(callItModel(book, evening, keepsResult: true).result?.words, callItModel(book == on ? right : settled, evening).result?.words)
            XCTAssertNil(callItModel(book, at(nine, evening), keepsResult: true).result)
        }
        // With no next pick, on New York's days: Monday the 18th, Tuesday the 19th, Wednesday the 20th.
        let near = "No closing was up for Tuesday when we checked, so Open wins."
        let dated = "No closing was up for Tue, Jan 12 when we checked, so Open wins."
        for (now, words) in [
            ("2027-01-13T05:00:00Z", near), ("2027-01-19T04:59:00Z", near), ("2027-01-19T05:00:00Z", dated), ("2027-01-20T04:59:00Z", dated), ("2027-01-20T05:00:00Z", nil),
        ] {
            let later = at(try at(now), evening)
            XCTAssertEqual(said(settled, later), words, now)
            XCTAssertEqual(callItModel(settled, later).rows.count, 1, now)
            if now.hasSuffix("04:59:00Z") {
                XCTAssertEqual(callItModel(settled, later).nextLook, minuteMs + 250, "looked at again at that midnight")
            }
        }
        // A phone with no clock the app knows, before the school's own is read: told all the same.
        let bare = MySchoolInput(
            closings: nil, predictions: nil, season: nil, school: 1, record: evening.record, schoolZone: nil, viewerZone: nil, now: evening.now
        )
        XCTAssertEqual(said(settled, bare), near)
        // The other sentences with a date.
        let week = try at("2027-01-19T18:00:00Z")
        let dawn = try input("2027-01-12T11:00:00Z", closings("2027-01-12T10:55:00Z", [("2027-01-12", 0)]), nil)
        XCTAssertEqual(said(CallItBook().picking(.closed, in: try monday()).seen(dawn), at(week, evening)), "You got Tue, Jan 12 right. Won 156 flakes.")
        XCTAssertEqual(
            said(CallItBook().picking(.open, in: try monday()).seen(dawn), at(week, evening)), "Tue, Jan 12 was posted closed or remote, so Closed wins."
        )
    }

    /// A row can leave the file before its day is over. A closing seen the evening before with nothing in its place
    /// at 3:30 PM, or with no new day in the season's count, leaves the day untold: the flakes come back and the
    /// streak stays, whichever side was picked.
    func testAClosingSeenTheEveningBeforeAndGoneIsNotCalledOpen() throws {
        for (side, pays) in [(CallSide.closed, 156), (.open, 278)] {
            let picked = try streak(2).picking(side, in: monday())
            for status in [0, 2] {
                let eve = try input("2027-01-12T04:00:00Z", closings("2027-01-12T03:55:00Z", [("2027-01-12", status)]), nil)
                let seen = picked.seen(eve)
                XCTAssertEqual(seen.open.first?.posted, true)
                let waiting = try XCTUnwrap(CallItBook.decode(XCTUnwrap(seen.stored())))
                let noon = try input("2027-01-12T18:00:00Z", closings("2027-01-12T17:55:00Z"), nil, season("2027-01-11", closed: 2))
                XCTAssertEqual(waiting.seen(noon).open.count, 1, "gone at noon: it can come back")
                // At 4 PM, or the next day by the count alone.
                let after = try tuesday()
                let counted = try input("2027-01-13T18:00:00Z", closings("2027-01-13T17:55:00Z"), nil, season("2027-01-12", closed: 2))
                for later in [after, counted] {
                    let back = waiting.seen(noon).seen(later)
                    XCTAssertEqual(back.open, [])
                    XCTAssertEqual(back.past.first?.end, .returned)
                    XCTAssertEqual(back.flakes, 1_000)
                    XCTAssertEqual(back.streak, 2)
                    let result = callItModel(back, later).result
                    XCTAssertEqual(result?.words.drawnString, "Tuesday doesn’t count. Your 100 flakes are back.")
                    XCTAssertNil(result?.saysClosed)
                }
                // The day is still told where something tells it: its row is up, a delay took its place, or the count
                // has a new day.
                let up = waiting.seen(try input("2027-01-12T12:00:00Z", closings("2027-01-12T11:55:00Z", [("2027-01-12", status)]), nil))
                let newDay = waiting.seen(try input("2027-01-13T18:00:00Z", closings("2027-01-13T17:55:00Z"), nil, season("2027-01-12", closed: 3)))
                for told in [up, newDay] {
                    XCTAssertEqual(told.past.first?.end, side == .closed ? .won : .lost)
                    XCTAssertEqual(told.flakes, side == .closed ? 900 + pays : 900)
                }
                let delayed = waiting.seen(try tuesday([("2027-01-12", 1)]))
                XCTAssertEqual(delayed.past.first?.end, side == .open ? .won : .lost)
            }
            // What is no closing of this day at this school the evening before says nothing.
            for (rows, school) in [([("2027-01-12", 1)], 1), ([("2027-01-12", 3)], 1), ([("2027-01-11", 0)], 1), ([("2027-01-12", 0)], 3)] as [([(day: String, status: Int)], Int)] {
                let eve = try input("2027-01-12T04:00:00Z", closings("2027-01-12T03:55:00Z", rows, school: school), nil)
                XCTAssertNil(picked.seen(eve).open.first?.posted)
                XCTAssertEqual(picked.seen(eve).seen(try tuesday()).past.first?.end, side == .open ? .won : .lost)
            }
        }
    }

    /// A Closed called wrong can be set aside by the person: the 100 flakes and the streak it ended come back, and
    /// nothing is won. Once, and only while its result shows, which the next evening's pick does not end.
    func testAPersonCanSayTheirSchoolWasClosed() throws {
        let after = try tuesday()
        let lost = try streak(2).picking(.closed, in: monday()).seen(after)
        XCTAssertEqual(lost.flakes, 900)
        XCTAssertEqual(lost.streak, 0)
        XCTAssertEqual(callItModel(lost, after).result?.saysClosed?.drawnString, "My school was closed")
        let back = lost.sayingClosed(in: after)
        XCTAssertEqual(back.flakes, 1_000)
        XCTAssertEqual(back.streak, 2)
        XCTAssertEqual(back.past.map { $0.end }, [.returned])
        let model = callItModel(back, after)
        XCTAssertEqual(model.result?.words.drawnString, "Tuesday doesn’t count. Your 100 flakes are back.")
        XCTAssertNil(model.result?.saysClosed)
        XCTAssertEqual(words(model.rows), ["Tue, Jan 12", "Picked ", "Closed", "100 back"])
        XCTAssertEqual(back.sayingClosed(in: after), back, "a second tap does nothing")
        XCTAssertEqual(back.seen(after), back)
        XCTAssertEqual(try XCTUnwrap(CallItBook.decode(XCTUnwrap(lost.stored()))).sayingClosed(in: after), back, "the same after the app was closed")
        // Another school shown.
        XCTAssertEqual(lost.sayingClosed(in: try tuesday(school: 3)), lost)
        // Wednesday picked first: the button is there until those picks close. A week on it is gone.
        let evening = try input(
            "2027-01-13T01:20:00Z",
            closings("2027-01-13T01:15:00Z"),
            predictions("2027-01-13T01:00:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3]),
            season("2027-01-11", closed: 2)
        )
        XCTAssertEqual(lost.sayingClosed(in: evening), back)
        let next = lost.picking(.closed, in: evening)
        XCTAssertEqual(next.open.count, 1)
        XCTAssertEqual(next.flakes, 800)
        XCTAssertEqual(callItModel(next, evening).result?.saysClosed?.drawnString, "My school was closed")
        let both = next.sayingClosed(in: evening)
        XCTAssertEqual(both.flakes, 900)
        XCTAssertEqual(both.streak, 2)
        XCTAssertEqual(both.open, next.open)
        XCTAssertEqual(both.past, back.past)
        XCTAssertNil(callItModel(both, evening).result)
        XCTAssertEqual(callItModel(both, evening, keepsResult: true).result?.words.drawnString, "Tuesday doesn’t count. Your 100 flakes are back.")
        let locked = at(try at("2027-01-13T03:00:00Z"), evening)
        XCTAssertEqual(next.sayingClosed(in: locked), next)
        let late = at(try at("2027-01-20T05:00:00Z"), after)
        XCTAssertEqual(lost.sayingClosed(in: late), lost)
        // A pick that waits, a right one and a wrong Open have no button, nor has a Closed that a late start or an
        // early dismissal told: the school was on. The game kept says so too.
        let posted = try tuesday([("2027-01-12", 0)])
        let waiting = try streak(2).picking(.closed, in: monday())
        for (book, input) in [(waiting, try monday()), (waiting.seen(posted), posted), (try streak(2).picking(.open, in: monday()).seen(posted), posted)] {
            XCTAssertNil(callItModel(book, input).result?.saysClosed)
            XCTAssertEqual(book.sayingClosed(in: input), book)
        }
        for status in [1, 3] {
            let shifted = try tuesday([("2027-01-12", status)])
            let told = waiting.seen(shifted)
            XCTAssertEqual(told.past.first?.end, .lost)
            let kept = try XCTUnwrap(CallItBook.decode(XCTUnwrap(told.stored())))
            XCTAssertEqual(kept, told)
            XCTAssertEqual(said(kept, shifted), "No closing was up for Tuesday when we checked, so Open wins.")
            XCTAssertNil(callItModel(kept, shifted).result?.saysClosed)
            XCTAssertEqual(kept.sayingClosed(in: shifted), kept)
        }
    }

    /// Two schools, both Closed for Tuesday after a streak of 2, neither found: each can be set aside, in either
    /// order, and the streak comes back with the second.
    func testTwoSchoolsCalledWrongOnOneDayCanBothBeSetAside() throws {
        let first = try tuesday()
        let second = try tuesday(school: 3)
        let both = try streak(2).picking(.closed, in: monday()).picking(.closed, in: monday(school: 3)).seen(first)
        XCTAssertEqual(both.past.map { $0.school }, ["000000000004", "000000000002"])
        XCTAssertEqual(both.past.map { $0.ended }, [0, 2])
        for (one, other) in [(first, second), (second, first)] {
            XCTAssertEqual(callItModel(both, one).result?.saysClosed?.drawnString, "My school was closed")
            let half = both.sayingClosed(in: one)
            XCTAssertEqual(half.flakes, 900)
            XCTAssertEqual(half.streak, 0, "the other one's loss stands")
            let whole = try XCTUnwrap(CallItBook.decode(XCTUnwrap(half.stored()))).sayingClosed(in: other)
            XCTAssertEqual(whole.flakes, 1_000)
            XCTAssertEqual(whole.streak, 2)
            XCTAssertEqual(whole.past.map { $0.end }, [.returned, .returned])
        }
        // One right between two wrong, three schools' worth: a streak of 1 came after the first loss.
        let text = #"""
        {"version":1,"flakes":800,"streak":0,"open":[],"past":[{"school":"000000000004","day":"2027-01-12","closed":true,"percent":64,"right":false,"ended":1},
        {"school":"000000000006","day":"2027-01-12","closed":false,"percent":64,"right":true},
        {"school":"000000000002","day":"2027-01-12","closed":true,"percent":64,"right":false,"ended":2}]}
        """#
        let three = try XCTUnwrap(CallItBook.decode(Data(text.utf8)))
        XCTAssertEqual(three.sayingClosed(in: first).sayingClosed(in: second).streak, 3)
        XCTAssertEqual(three.sayingClosed(in: second).streak, 1)
        XCTAssertEqual(three.sayingClosed(in: second).sayingClosed(in: first).streak, 3)
    }

    /// Only the picks of the newest settled day of the whole book can be set aside, so the streak that comes back is
    /// the one they ended, whatever settled around them.
    func testOnlyTheNewestSettledDayCanBeSetAside() throws {
        // Tuesday lost at one school, Wednesday at the other: Tuesday's result shows, without the button.
        let evening = try input(
            "2027-01-13T01:20:00Z", closings("2027-01-13T01:15:00Z"), predictions("2027-01-13T01:00:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3]), school: 3
        )
        let after = try input("2027-01-13T22:00:00Z", closings("2027-01-13T21:55:00Z"), nil, season("2027-01-12", closed: 2))
        let two = try streak(2).picking(.closed, in: monday()).seen(tuesday()).picking(.closed, in: evening).seen(after)
        XCTAssertEqual(two.past.map { $0.ended }, [0, nil])
        XCTAssertEqual(said(two, after), "No closing was up for Tuesday when we checked, so Open wins.")
        XCTAssertNil(callItModel(two, after).result?.saysClosed)
        XCTAssertEqual(two.sayingClosed(in: after), two)

        // Monday's pick of the other school is told only after Tuesday's was lost: right, it counts on; wrong, it
        // ends the streak that Tuesday's would have given back.
        let text = #"""
        {"version":1,"flakes":800,"streak":0,"open":[{"school":"000000000004","day":"2027-01-11","closed":true,"percent":50,"zone":"America/Chicago","index":3,
        "directory":{"generatedOn":"2026-09-24","schools":6,"districts":2},"before":{"season":"2026-2027","since":"2026-10-27","through":"2027-01-10","noSchool":2}}],
        "past":[{"school":"000000000002","day":"2027-01-12","closed":true,"percent":64,"right":false,"ended":2}]}
        """#
        let late = try XCTUnwrap(CallItBook.decode(Data(text.utf8)))
        for (closed, end, streak) in [(3, CallItEnd.won, 3), (2, .lost, 0)] {
            let morning = try input("2027-01-13T12:00:00Z", closings("2027-01-13T11:55:00Z"), nil, season("2027-01-11", closed: closed, school: 3))
            let told = late.seen(morning)
            XCTAssertEqual(told.past.map { $0.end }, [.lost, end])
            XCTAssertEqual(told.sayingClosed(in: morning).past.map { $0.end }, [.returned, end])
            XCTAssertEqual(told.sayingClosed(in: morning).streak, streak)
        }
    }

    // How it works ---------------------------------------------------------------------------

    /// What a person reads until their first pick has settled: a title and four lines.
    static let howItWorks = [
        "How it works",
        "The evening before a school day, call Closed or Open.",
        "A pick costs 100 flakes. A right one wins them back and more, up to 1,000.",
        "Closed wins if we find your school closed or remote that day. If not, Open wins, even with a late start or an early dismissal.",
        "The flame is your streak of right picks in a row. Skip a day and it stays.",
    ]

    /// The words of a screen from its question's last on: the rows and what else its foot has.
    private func foot(_ book: CallItBook, _ input: MySchoolInput) -> [String] {
        let all = words(callItModel(book, input))
        let from = all.lastIndex { text in
            return ["Each pick is 100 flakes.", "Picks for", "Your next pick", "Snowlight can"].contains { text.hasPrefix($0) }
        }
        return Array(all.suffix(from: from.map { $0 + 1 } ?? all.endIndex))
    }

    /// The four lines stand in the empty list's place before the first pick and while it waits; under its row once
    /// its day is over with nothing told; and go for good when it has settled, whichever way it did.
    func testHowItWorksStandsUntilTheFirstPickSettles() throws {
        let evening = try monday()
        XCTAssertEqual(foot(CallItBook(), evening), CallItTests.howItWorks)
        for side in CallSide.allCases {
            let picked = CallItBook().picking(side, in: evening)
            let word = side == CallSide.closed ? "Closed" : "Open"
            XCTAssertEqual(foot(picked, evening), ["Send to a friend"] + CallItTests.howItWorks, "the first pick waits")
            // Its day has passed and nothing told it: the pick is a row, over the four lines.
            let later = try input("2027-01-13T18:00:00Z", closings("2027-01-12T18:00:00Z"), nil)
            XCTAssertEqual(foot(picked.seen(later), later), ["Your picks", "Tue, Jan 12", "Picked ", word, "Waiting"] + CallItTests.howItWorks)
            // From 3:30 PM on its own day tomorrow's question is up, and where the file can't tell it, one emptied on
            // purpose, it is a row too.
            let next = try input(
                "2027-01-12T21:30:00Z", closings("2027-01-12T21:30:00Z"), predictions("2027-01-12T21:00:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3])
            )
            XCTAssertEqual(callItModel(picked.seen(next), next).question?.asks.drawnString, "Closed or open Wednesday?")
            XCTAssertEqual(foot(picked.seen(next), next), ["Your picks", "Tue, Jan 12", "Picked ", word, "Waiting"] + CallItTests.howItWorks)

            // Right, wrong or given back: its row and the record alone, then and, read back from the phone, two weeks on.
            let gone = try input("2027-01-15T18:00:00Z", closings("2027-01-15T17:55:00Z"), nil, season("2027-01-14", closed: 4))
            let calm = try tuesday()
            let right = ["Right this year: you 1 of 1, the forecast 0 of 1."]
            let wrong = ["Right this year: you 0 of 1, the forecast 0 of 1."]
            for (told, end, record) in [(calm, side == CallSide.closed ? "Lost 100" : "Won 278", side == CallSide.closed ? wrong : right), (gone, "100 back", [])] {
                let settled = picked.seen(told)
                let row = ["Your picks"] + record + ["Tue, Jan 12", "Picked ", word, end]
                XCTAssertEqual(foot(settled, told), row)
                let kept = try XCTUnwrap(CallItBook.decode(XCTUnwrap(settled.stored())))
                let end = try input("2027-01-29T18:00:00Z", closings("2027-01-29T17:55:00Z"), nil, season("2027-01-28", closed: 4))
                XCTAssertEqual(foot(kept.seen(end), end), row)
            }
        }
    }

    /// The four lines are the person's, not a school's: with another school shown they stand while the first pick
    /// waits, and are gone there too once it has settled. The record is the person's as well, so it stands there.
    func testHowItWorksGoesForEverySchool() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        let other = try monday(school: 3)
        XCTAssertEqual(foot(picked, other), CallItTests.howItWorks)
        let settled = picked.seen(try tuesday())
        XCTAssertEqual(settled.past.count, 1)
        let record = ["Your picks", "Right this year: you 0 of 1, the forecast 0 of 1."]
        XCTAssertEqual(foot(settled, try tuesday(school: 3)), record)
        XCTAssertEqual(words(callItModel(settled, CallItReads(closings: nil, predictions: nil, season: nil, record: nil, settled: false, chanceIsOver: false, days: DayWords()))), [
            "My School", "Map", "Call it", "Settings", "Call it", "900", "900 flakes", "0", "Streak 0",
        ])
        // The other school's own first pick is its question, and brings no lines again.
        let evening = try input(
            "2027-01-13T01:20:00Z",
            closings("2027-01-13T01:15:00Z"),
            predictions("2027-01-13T01:00:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3]),
            school: 3
        )
        let second = settled.picking(.open, in: evening)
        XCTAssertEqual(second.open.first?.school, "000000000004")
        XCTAssertEqual(foot(second, evening), ["Send to a friend"] + record)
    }

    /// The lines are held to the game: what a pick costs and what a right one brings at each chance, and which side
    /// each status of the map is.
    func testHowItWorksIsWhatTheGameDoes() throws {
        XCTAssertEqual(CallItTests.howItWorks[2], "A pick costs \(CallIt.stake) flakes. A right one wins them back and more, up to \(try CallItLines.number(CallIt.paysMost).drawnString).")
        let pays = (1...99).flatMap { percent in CallSide.allCases.map { CallIt.pays($0, percent: percent) } }
        XCTAssertGreaterThan(try XCTUnwrap(pays.min()), CallIt.stake)
        XCTAssertEqual(pays.max(), CallIt.paysMost)
        let evening = try monday()
        for (status, wins) in [(ClosingStatus.closed, CallSide.closed), (.remote, .closed), (.delayed, .open), (.earlyDismissal, .open)] {
            for side in CallSide.allCases {
                let settled = CallItBook().picking(side, in: evening).seen(try tuesday([("2027-01-12", status.rawValue)]))
                XCTAssertEqual(settled.past.first?.end, side == wins ? .won : .lost, "\(status), \(side) picked")
            }
        }
    }

    // The screen -----------------------------------------------------------------------------

    func testTheScreensWords() throws {
        let evening = try monday()
        let fresh = callItModel(CallItBook(), evening)
        XCTAssertEqual(words(fresh), [
            "My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "64%", "Call it", "1,000", "1,000 flakes", "0", "Streak 0",
            "Synthetic Middle School B · Tuesday", "Closed or open Tuesday?", "64% chance of no school", "36% open", "Closed", "Win 156 flakes", "Open",
            "Win 278 flakes",
            "Each pick is 100 flakes. Payouts follow the 64% forecast. Flakes have no cash value. Settled by the closings we find. Picks close at 10:00\u{00A0}PM.",
        ] + CallItTests.howItWorks)
        XCTAssertEqual(fresh.question?.canPick, true)
        XCTAssertEqual(fresh.nextLook, 100 * minuteMs + 250, "to 9 PM at the school")
        let picked = CallItBook().picking(.closed, in: evening)
        XCTAssertEqual(callItModel(picked, evening).question?.tiles.map { $0.isPicked }, [true, false])

        // 9 PM has struck, the chance is still the site's: the tiles are closed, the bar stays.
        let night = try input(
            "2027-01-12T03:05:00Z",
            closings("2027-01-12T03:00:00Z"),
            predictions("2027-01-12T03:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.7])
        )
        let locked = callItModel(picked, night)
        XCTAssertEqual(locked.question?.canPick, false)
        XCTAssertEqual(locked.question?.split?.closed.drawnString, "70% chance of no school")
        XCTAssertEqual(locked.question?.tiles.map { $0.pays.drawnString }, ["Win 156 flakes", "Win 278 flakes"], "as it was picked")
        XCTAssertEqual(locked.question?.fine.drawnString, "Picks for Tuesday are locked. You’ll know by Tuesday afternoon. Flakes have no cash value.")
        XCTAssertNil(locked.line)
        // Without a pick, one line says that they have closed and when the next shows.
        let none = callItModel(CallItBook(), night)
        XCTAssertNil(none.question)
        XCTAssertEqual(none.line?.drawnString, "Picks for Tuesday are locked. Your next pick shows up here on Tuesday.")
        XCTAssertEqual(none.school?.drawnString, "Synthetic Middle School B")

        // Posted: the site gives no chance, so there is no bar.
        let posted = callItModel(picked, try input("2027-01-12T04:00:00Z", closings("2027-01-12T03:55:00Z", [("2027-01-12", 0)]), nil))
        XCTAssertNotNil(posted.question)
        XCTAssertNil(posted.question?.split)
    }

    /// The fine print names the most a pick brings on the evenings when a tile is held to it, and keeps the
    /// drawn sentence on every other.
    func testTheFinePrintSaysWhereAPayoutStops() throws {
        func payouts(_ chance: Double, _ book: CallItBook = CallItBook()) throws -> [String] {
            let evening = try input(
                "2027-01-12T01:20:00Z",
                closings("2027-01-12T01:15:00Z"),
                predictions("2027-01-12T01:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, chance])
            )
            let question = try XCTUnwrap(callItModel(book, evening).question)
            let fine = question.fine.drawnString
            let from = try XCTUnwrap(fine.range(of: "Payouts"))
            let to = try XCTUnwrap(fine.range(of: " Flakes have"))
            return question.tiles.map { $0.pays.drawnString } + [String(fine[from.lowerBound..<to.lowerBound])]
        }
        XCTAssertEqual(try payouts(0.01), ["Win 1,000 flakes", "Win 101 flakes", "Payouts follow the 1% forecast, up to 1,000."])
        XCTAssertEqual(try payouts(0.09), ["Win 1,000 flakes", "Win 110 flakes", "Payouts follow the 9% forecast, up to 1,000."])
        XCTAssertEqual(try payouts(0.1), ["Win 1,000 flakes", "Win 111 flakes", "Payouts follow the 10% forecast."])
        XCTAssertEqual(try payouts(0.9), ["Win 111 flakes", "Win 1,000 flakes", "Payouts follow the 90% forecast."])
        XCTAssertEqual(try payouts(0.91), ["Win 110 flakes", "Win 1,000 flakes", "Payouts follow the 91% forecast, up to 1,000."])
        // A pick held to it at 5% keeps its tile, and the words, once the chance has risen, and says what it was made
        // at; the other side then does not.
        let early = try input(
            "2027-01-12T00:20:00Z",
            closings("2027-01-12T00:15:00Z"),
            predictions("2027-01-12T00:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.05])
        )
        let closed = CallItBook().picking(.closed, in: early)
        XCTAssertEqual(try payouts(0.4, closed), ["Win 1,000 flakes", "Win 167 flakes", "Payouts follow the 40% forecast, up to 1,000. You picked at 5%."])
        XCTAssertEqual(try payouts(0.4, CallItBook().picking(.open, in: early)), [
            "Win 250 flakes", "Win 105 flakes", "Payouts follow the 40% forecast. You picked at 5%.",
        ])
        // Past 9 PM both tiles stand as they were at the pick, and nothing is said of payouts any more.
        let locked = try input(
            "2027-01-12T03:05:00Z",
            closings("2027-01-12T03:00:00Z"),
            predictions("2027-01-12T03:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.4])
        )
        let night = callItModel(closed, locked).question
        XCTAssertEqual(night?.tiles.map { $0.pays.drawnString }, ["Win 1,000 flakes", "Win 105 flakes"])
        XCTAssertEqual(night?.fine.drawnString, "Picks for Tuesday are locked. You’ll know by Tuesday afternoon. Flakes have no cash value.")
    }

    /// The callout and the marker under it are My School's own, each posted status's in its own form
    /// (lead R39), while the day it is posted for is still the map's: until the picks for tomorrow open.
    func testTheCalloutIsMySchoolsOwn() throws {
        let file = try predictions("2027-01-11T20:00:00Z", ["2027-01-11", "2027-01-12"], [nil, 0.64])
        let forms: [(ClosingStatus, StatusKey)] = [(.closed, .closed), (.delayed, .delayed), (.remote, .remote), (.earlyDismissal, .earlyDismissal)]
        for (status, key) in forms {
            let posted = try closings("2027-01-11T20:00:00Z", [("2027-01-11", status.rawValue)])
            let model = callItModel(CallItBook(), try input("2027-01-11T20:30:00Z", posted, file))
            XCTAssertEqual(model.callout?.form, .status(key), "\(status)")
            XCTAssertEqual(model.callout?.chip, SiteWords.status(status), "\(status)")
            XCTAssertEqual(model.line?.drawnString, "Your next pick shows up here later today.", "\(status)")
        }
    }

    /// The pick waiting for today is the question, its tiles closed, until a closings file made at 3:30 PM or later:
    /// that one tells it, and it goes under the question for tomorrow with what it brought.
    func testTheRows() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        let noon = try input(
            "2027-01-12T20:30:00Z",
            closings("2027-01-12T20:25:00Z"),
            predictions("2027-01-12T20:00:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3])
        )
        let opens = try at("2027-01-12T21:30:00Z")
        for moment in [noon.now, opens - 1, opens, opens + 4 * minuteMs] {
            let waits = callItModel(picked.seen(noon), at(moment, noon))
            XCTAssertEqual(waits.question?.asks.drawnString, "Closed or open Tuesday?")
            XCTAssertEqual(waits.question?.canPick, false)
            XCTAssertEqual(waits.rows, [])
        }
        // One that can't tell it, emptied on purpose: the pick waits in its row.
        let stopped = try input(
            "2027-01-12T21:32:00Z", closings("2027-01-12T21:30:00Z"), predictions("2027-01-12T21:30:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3])
        )
        let model = callItModel(picked.seen(stopped), stopped)
        XCTAssertEqual(model.question?.asks.drawnString, "Closed or open Wednesday?")
        XCTAssertEqual(model.question?.canPick, true)
        XCTAssertEqual(words(model.rows), ["Tue, Jan 12", "Picked ", "Closed", "Waiting"])
        let evening = try input(
            "2027-01-12T22:00:00Z",
            closings("2027-01-12T21:55:00Z"),
            predictions("2027-01-12T21:30:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3]),
            season("2027-01-11", closed: 2)
        )
        let after = callItModel(picked.seen(evening), evening)
        XCTAssertEqual(words(after.rows), ["Tue, Jan 12", "Picked ", "Closed", "Lost 100"])
        XCTAssertEqual(after.listTitle?.drawnString, "Your picks")
        XCTAssertEqual(words(callItModel(picked.seen(noon).seen(evening), evening)), words(after))
    }

    /// The question for tomorrow never comes before today's pick can be told: at 3:31 PM with a file from 3:29 there
    /// is no offer, the pick still waits as the question and no tile can be tapped; the 3:34 file tells it and
    /// brings the question.
    func testTheResultComesBeforeTheNextQuestion() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        let chances = try predictions("2027-01-12T21:20:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3])
        let counts = try season("2027-01-11", closed: 2)
        let early = try input("2027-01-12T21:31:00Z", closings("2027-01-12T21:29:00Z"), chances, counts)
        XCTAssertNil(callItOffer(early))
        let waiting = callItModel(picked.seen(early), early)
        XCTAssertNil(waiting.result)
        XCTAssertEqual(waiting.question?.asks.drawnString, "Closed or open Tuesday?")
        XCTAssertEqual(waiting.question?.canPick, false)
        XCTAssertEqual(picked.seen(early).picking(.open, in: early), picked.seen(early))
        let told = try input("2027-01-12T21:35:00Z", closings("2027-01-12T21:34:00Z"), chances, counts)
        XCTAssertEqual(callItOffer(told)?.day, "2027-01-13")
        let after = callItModel(picked.seen(early).seen(told), told)
        XCTAssertEqual(after.result?.words.drawnString, "No closing was up for Tuesday when we checked, so Open wins.")
        XCTAssertEqual(after.question?.asks.drawnString, "Closed or open Wednesday?")
        XCTAssertEqual(after.question?.canPick, true)
        // With no pick waiting there is no question either, and the line says when it shows.
        XCTAssertEqual(callItModel(CallItBook(), early).line?.drawnString, "Your next pick shows up here later today.")
    }

    /// A pick whose day is over and not told yet asks nothing any more: it waits in the rows.
    func testAPickOfADayGoneWaitsInTheRows() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        for (now, asks) in [("2027-01-13T05:59:00Z", true), ("2027-01-13T06:00:00Z", false)] {
            let later = try input(now, closings("2027-01-12T18:00:00Z"), nil)
            let model = callItModel(picked.seen(later), later)
            XCTAssertEqual(model.question != nil, asks, now)
            XCTAssertEqual(words(model.rows), asks ? [] : ["Tue, Jan 12", "Picked ", "Closed", "Waiting"])
            XCTAssertEqual(model.line == nil, asks)
        }
    }

    /// The tour's pictures (Tour/TourCallIt.swift; tools/tour-words/): the books it keeps, on the fixtures it
    /// names.
    func testTheTourPicturesWords() throws {
        func book(_ start: String, _ past: String) throws -> CallItBook {
            return try XCTUnwrap(CallItBook.decode(Data((start + past).utf8)))
        }
        let four = #"""
        {"school":"000000000002","day":"2027-01-08","closed":false,"percent":12,"right":true},
        {"school":"000000000002","day":"2027-01-07","closed":true,"percent":71,"right":true},
        {"school":"000000000002","day":"2027-01-06","closed":true,"percent":55},
        {"school":"000000000002","day":"2027-01-05","closed":true,"percent":40,"right":false}]}
        """#
        let rows = [
            "Fri, Jan 8", "Picked ", "Open", "Won 114", "Thu, Jan 7", "Picked ", "Closed", "Won 141", "Wed, Jan 6", "Picked ", "Closed",
            "100 back", "Tue, Jan 5", "Picked ", "Closed", "Lost 100",
        ]
        // The forecast called all three told right: Open at 12% and 40%, Closed at 71%.
        let list = ["Your picks", "Right this year: you 2 of 3, the forecast 3 of 3."]
        let question = [
            "Synthetic Middle School B · Tuesday", "Closed or open Tuesday?", "64% chance of no school", "36% open", "Closed", "Win 156 flakes", "Open",
            "Win 278 flakes",
            "Each pick is 100 flakes. Payouts follow the 64% forecast. Flakes have no cash value. Settled by the closings we find. Picks close at 10:00\u{00A0}PM.",
        ]
        let evening = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-callit.json"), viewerZone: nil))
        let picked = try book(#"{"version":1,"flakes":1340,"streak":2,"open":[],"past":["#, four)
        let own = ["My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "64%", "Call it", "1,240", "1,240 flakes", "2", "Streak 2"]
        let tapped = picked.seen(evening).picking(.closed, in: evening)
        XCTAssertEqual(
            words(callItModel(tapped, evening)),
            own + question.dropLast() + [try XCTUnwrap(question.last) + " You’ll know by Tuesday afternoon.", "Send to a friend"] + list + rows
        )

        // The same game at 9:05 PM at the school, on that moment's files.
        let night = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-callit-night.json"), viewerZone: nil))
        XCTAssertEqual(night.now, try at("2027-01-12T03:05:00Z"))
        let closed = callItModel(tapped.seen(night), night)
        XCTAssertEqual(closed.question?.canPick, false)
        XCTAssertEqual(
            words(closed),
            own + question.dropLast() + ["Picks for Tuesday are locked. You’ll know by Tuesday afternoon. Flakes have no cash value.", "Send to a friend"] + list
                + rows
        )

        let fresh = try book(#"{"version":1,"flakes":1000,"streak":0,"open":[],"past":["#, "]}")
        XCTAssertEqual(fresh, CallItBook(), "a person who has not played yet")
        XCTAssertEqual(words(callItModel(fresh.seen(evening), evening)), [
            "My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "64%", "Call it", "1,000", "1,000 flakes", "0", "Streak 0",
        ] + question + CallItTests.howItWorks)

        let monday = #"{"school":"000000000002","day":"2027-01-11","closed":true,"percent":58,"right":false,"ended":2},"#
        let told = try book(#"{"version":1,"flakes":1240,"streak":0,"open":[],"past":["#, monday + four)
        XCTAssertEqual(words(callItModel(told.seen(evening), evening)), [
            "My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "64%", "Call it", "1,240", "1,240 flakes", "0", "Streak 0",
            "No closing was up for Monday when we checked, so Open wins.", "My school was closed", "Send to a friend",
        ] + question + [
            "Your picks", "Right this year: you 2 of 4, the forecast 3 of 4.", "Best streak 2", "Mon, Jan 11", "Picked ", "Closed", "Lost 100",
        ] + rows)

        // The fixture stands on January 12, so the last pick of this book is one from before the winter break: a
        // result shows for a week.
        let before = try book(#"{"version":1,"flakes":1340,"streak":2,"open":[],"past":["#, #"""
        {"school":"000000000002","day":"2026-12-17","closed":false,"percent":12,"right":true},
        {"school":"000000000002","day":"2026-12-16","closed":true,"percent":71,"right":true},
        {"school":"000000000002","day":"2026-12-15","closed":true,"percent":55},
        {"school":"000000000002","day":"2026-12-14","closed":true,"percent":40,"right":false}]}
        """#)
        let waits = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        XCTAssertEqual(words(callItModel(before.seen(waits), waits)), [
            "My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "Closed", "Call it", "1,340", "1,340 flakes", "2", "Streak 2",
            "Synthetic Middle School B", "Your next pick shows up here the day before school.",
        ] + list + [
            "Thu, Dec 17", "Picked ", "Open", "Won 114", "Wed, Dec 16", "Picked ", "Closed", "Won 141", "Tue, Dec 15", "Picked ", "Closed",
            "100 back", "Mon, Dec 14", "Picked ", "Closed", "Lost 100",
        ])
    }

    /// The live school's reads as the game is told them: with no record yet the flakes, the streak and, for a new
    /// player, how it works; then the input the screens have, the phone's zone as its bytes.
    func testTheLiveSchoolsReads() throws {
        let evening = try monday()
        let book = CallItBook().picking(.closed, in: evening)
        func reads(_ record: SchoolRecord?, settled: Bool = true) -> CallItReads {
            return CallItReads(closings: evening.closings, predictions: evening.predictions, season: evening.season, record: record, settled: settled, chanceIsOver: false, days: DayWords())
        }
        let newYork = Data("America/New_York".utf8)
        XCTAssertNil(reads(nil).input(phoneZone: newYork, now: evening.now))
        let own = ["My School", "Map", "Call it", "Settings", "Call it", "900", "900 flakes", "0", "Streak 0"]
        XCTAssertEqual(words(callItModel(book, reads(nil, settled: false))), own + CallItTests.howItWorks)
        XCTAssertEqual(words(callItModel(book, reads(nil))), own + ["Snowlight can’t reach its data right now."] + CallItTests.howItWorks)
        let input = try XCTUnwrap(reads(evening.record).input(phoneZone: newYork, now: evening.now))
        XCTAssertEqual(callItModel(book, input), callItModel(book, evening.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0))))
        XCTAssertNil(callItOffer(try XCTUnwrap(reads(evening.record, settled: false).input(phoneZone: newYork, now: evening.now))))
        // A phone set to a zone the app has no clock for: the hour picks close is left out.
        let nowhere = try XCTUnwrap(reads(evening.record).input(phoneZone: Data("Nowhere/Here".utf8), now: evening.now))
        XCTAssertEqual(callItModel(book, nowhere).question?.fine.drawnString.hasSuffix("Settled by the closings we find. You’ll know by Tuesday afternoon."), true)
    }

    /// Where the run says that the file's chances are over, as a clock set back while the app runs has it by the
    /// clock that only moves forward alone, My School has none and the game asks at none: no question, no bar over a
    /// pick that waits. The school's clock still comes from the file.
    func testNoQuestionAtAChanceThatIsOver() throws {
        let evening = try monday()
        func input(isOver: Bool) throws -> MySchoolInput {
            let reads = CallItReads(
                closings: evening.closings, predictions: evening.predictions, season: evening.season, record: evening.record, settled: true, chanceIsOver: isOver, days: DayWords()
            )
            return try XCTUnwrap(reads.input(phoneZone: Data("America/New_York".utf8), now: evening.now))
        }
        let told = try input(isOver: false)
        let over = try input(isOver: true)
        XCTAssertNotNil(callItModel(CallItBook(), told).question)
        XCTAssertNotNil(mySchoolModel(told).chance)
        XCTAssertNil(callItOffer(over))
        XCTAssertNil(callItModel(CallItBook(), over).question)
        XCTAssertEqual(callItModel(CallItBook(), over).line, CallItLines.waits(nil))
        XCTAssertNil(mySchoolModel(over).chance)
        XCTAssertNotNil(told.schoolZone)
        XCTAssertEqual(over.schoolZone, told.schoolZone)
        let picked = CallItBook().picking(.closed, in: told)
        XCTAssertNotNil(callItModel(picked, told).question?.split)
        XCTAssertNotNil(callItModel(picked, over).question)
        XCTAssertNil(callItModel(picked, over).question?.split)
        XCTAssertEqual(CallItBook().picking(.closed, in: over), CallItBook())
    }

    /// Before the first reads end the game shows its own part alone, how it works with it for a new player; with no
    /// file, the owner's line over that.
    func testLoadingAndCantReach() throws {
        let evening = try monday()
        let loading = callItModel(CallItBook(), evening.withNoLiveFile().reading(LiveReads(settled: false, online: true, closingsHeldMs: 0)))
        XCTAssertNil(loading.question)
        XCTAssertNil(loading.line)
        let own = ["My School", "Map", "Call it", "Settings", "Call it", "1,000", "1,000 flakes", "0", "Streak 0", "Synthetic Middle School B"]
        XCTAssertEqual(words(loading), own + CallItTests.howItWorks)
        let gone = callItModel(CallItBook(), evening.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
        XCTAssertEqual(words(gone), own + ["Snowlight can’t reach its data right now."] + CallItTests.howItWorks)
        // A pick waiting is the phone's own: it shows whatever the reads bring.
        let picked = CallItBook().picking(.closed, in: evening)
        XCTAssertNotNil(callItModel(picked, evening.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0))).question)
    }
}
