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
            #"{"version":1,"flakes":120,"streak":0,"open":[],"past":[{"school":"x","day":"2027-01-12","closed":true,"percent":64}]}"#,
            #"{"version":1,"flakes":120,"streak":0,"open":[],"past":[{"school":"000000000002","day":"2027-01-12","closed":true,"percent":0}]}"#,
            stored.replacingOccurrences(of: #""noSchool":2"#, with: #""noSchool":-9223372036854775808"#),
        ] {
            XCTAssertNil(CallItBook.decode(Data(text.utf8)), text)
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

    // The screen -----------------------------------------------------------------------------

    func testTheScreensWords() throws {
        let evening = try monday()
        let fresh = callItModel(CallItBook(), evening)
        XCTAssertEqual(words(fresh), [
            "My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "64%", "Call it", "1,000", "1,000 flakes", "0", "Streak 0",
            "Synthetic Middle School B · Tuesday", "Closed or open Tuesday?", "64% chance of no school", "36% open", "Closed", "Win 156 flakes", "Open",
            "Win 278 flakes",
            "Each pick is 100 flakes. Payouts follow the 64% forecast. Flakes have no cash value. Settled by what your school posts. Picks close at 10:00\u{00A0}PM.",
        ])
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
        XCTAssertEqual(locked.question?.fine.drawnString, "Each pick is 100 flakes. Payouts follow the 64% forecast. Flakes have no cash value. Settled by what your school posts.")
        XCTAssertNil(locked.line)
        // Without a pick, one line says when the next shows.
        let none = callItModel(CallItBook(), night)
        XCTAssertNil(none.question)
        XCTAssertEqual(none.line?.drawnString, "Your next pick shows up here on Tuesday.")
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
        // A pick held to it at 5% keeps its tile, and the words, once the chance has risen; the other side then does not.
        let early = try input(
            "2027-01-12T00:20:00Z",
            closings("2027-01-12T00:15:00Z"),
            predictions("2027-01-12T00:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.05])
        )
        let closed = CallItBook().picking(.closed, in: early)
        XCTAssertEqual(try payouts(0.4, closed), ["Win 1,000 flakes", "Win 167 flakes", "Payouts follow the 40% forecast, up to 1,000."])
        XCTAssertEqual(try payouts(0.4, CallItBook().picking(.open, in: early)), ["Win 250 flakes", "Win 105 flakes", "Payouts follow the 40% forecast."])
        // Past 9 PM both tiles stand as they were at the pick.
        let locked = try input(
            "2027-01-12T03:05:00Z",
            closings("2027-01-12T03:00:00Z"),
            predictions("2027-01-12T03:00:00Z", ["2027-01-11", "2027-01-12"], [0.05, 0.4])
        )
        XCTAssertEqual(
            callItModel(closed, locked).question?.fine.drawnString,
            "Each pick is 100 flakes. Payouts follow the 5% forecast, up to 1,000. Flakes have no cash value. Settled by what your school posts."
        )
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

    /// The pick waiting for today is the question, its tiles closed, until 3:30 PM; then it goes under the
    /// question for tomorrow, and once settled says what it brought.
    func testTheRows() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        let noon = try input(
            "2027-01-12T20:30:00Z",
            closings("2027-01-12T20:25:00Z"),
            predictions("2027-01-12T20:00:00Z", ["2027-01-12", "2027-01-13"], [0.64, 0.3])
        )
        let opens = try at("2027-01-12T21:30:00Z")
        for moment in [noon.now, opens - 1] {
            let waits = callItModel(picked.seen(noon), at(moment, noon))
            XCTAssertEqual(waits.question?.asks.drawnString, "Closed or open Tuesday?")
            XCTAssertEqual(waits.question?.canPick, false)
            XCTAssertEqual(waits.rows, [])
        }
        let model = callItModel(picked.seen(noon), at(opens, noon))
        XCTAssertEqual(model.question?.asks.drawnString, "Closed or open Wednesday?")
        XCTAssertEqual(model.question?.canPick, true)
        XCTAssertEqual(words(model.rows), ["Tue, Jan 12", "Picked ", "Closed"])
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

    /// A pick whose day is over and not told yet asks nothing any more: it waits in the rows.
    func testAPickOfADayGoneWaitsInTheRows() throws {
        let picked = CallItBook().picking(.closed, in: try monday())
        for (now, asks) in [("2027-01-13T05:59:00Z", true), ("2027-01-13T06:00:00Z", false)] {
            let later = try input(now, closings("2027-01-12T18:00:00Z"), nil)
            let model = callItModel(picked.seen(later), later)
            XCTAssertEqual(model.question != nil, asks, now)
            XCTAssertEqual(words(model.rows), asks ? [] : ["Tue, Jan 12", "Picked ", "Closed"])
            XCTAssertEqual(model.line == nil, asks)
        }
    }

    /// The tour's two pictures (Tour/TourCallIt.swift; tools/tour-words/): the book it keeps, on
    /// the fixtures it names.
    func testTheTourPicturesWords() throws {
        let text = #"""
        {"version":1,"flakes":1340,"streak":2,"open":[],"past":[
        {"school":"000000000002","day":"2027-01-08","closed":false,"percent":12,"right":true},
        {"school":"000000000002","day":"2027-01-07","closed":true,"percent":71,"right":true},
        {"school":"000000000002","day":"2027-01-06","closed":true,"percent":55},
        {"school":"000000000002","day":"2027-01-05","closed":true,"percent":40,"right":false}]}
        """#
        let book = try XCTUnwrap(CallItBook.decode(Data(text.utf8)))
        let rows = [
            "Your picks", "Fri, Jan 8", "Picked ", "Open", "Won 114", "Thu, Jan 7", "Picked ", "Closed", "Won 141", "Wed, Jan 6", "Picked ", "Closed",
            "100 back", "Tue, Jan 5", "Picked ", "Closed", "Lost 100",
        ]
        let picked = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-callit.json"), viewerZone: nil))
        let game = book.seen(picked).picking(.closed, in: picked)
        XCTAssertEqual(words(callItModel(game, picked)), [
            "My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "64%", "Call it", "1,240", "1,240 flakes", "2", "Streak 2",
            "Synthetic Middle School B · Tuesday", "Closed or open Tuesday?", "64% chance of no school", "36% open", "Closed", "Win 156 flakes", "Open",
            "Win 278 flakes",
            "Each pick is 100 flakes. Payouts follow the 64% forecast. Flakes have no cash value. Settled by what your school posts. Picks close at 10:00\u{00A0}PM.",
        ] + rows)
        let waits = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        XCTAssertEqual(words(callItModel(book.seen(waits), waits)), [
            "My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "Closed", "Call it", "1,340", "1,340 flakes", "2", "Streak 2",
            "Synthetic Middle School B", "Your next pick shows up here the day before school.",
        ] + rows)
    }

    /// The live school's reads as the game is told them: with no record yet the flakes and the
    /// streak alone, then the input the screens have, the phone's zone as its bytes.
    func testTheLiveSchoolsReads() throws {
        let evening = try monday()
        let book = CallItBook().picking(.closed, in: evening)
        func reads(_ record: SchoolRecord?, settled: Bool = true) -> CallItReads {
            return CallItReads(closings: evening.closings, predictions: evening.predictions, season: evening.season, record: record, settled: settled, chanceIsOver: false)
        }
        let newYork = Data("America/New_York".utf8)
        XCTAssertNil(reads(nil).input(phoneZone: newYork, now: evening.now))
        XCTAssertEqual(words(callItModel(book, reads(nil, settled: false))), ["My School", "Map", "Call it", "Settings", "Call it", "900", "900 flakes", "0", "Streak 0"])
        XCTAssertEqual(callItModel(book, reads(nil)).line?.drawnString, "Snowlight can’t reach its data right now.")
        let input = try XCTUnwrap(reads(evening.record).input(phoneZone: newYork, now: evening.now))
        XCTAssertEqual(callItModel(book, input), callItModel(book, evening.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0))))
        XCTAssertNil(callItOffer(try XCTUnwrap(reads(evening.record, settled: false).input(phoneZone: newYork, now: evening.now))))
        // A phone set to a zone the app has no clock for: the hour picks close is left out.
        let nowhere = try XCTUnwrap(reads(evening.record).input(phoneZone: Data("Nowhere/Here".utf8), now: evening.now))
        XCTAssertEqual(callItModel(book, nowhere).question?.fine.drawnString.hasSuffix("Settled by what your school posts."), true)
    }

    /// Where the run says that the file's chances are over, as a clock set back while the app runs has it by the
    /// clock that only moves forward alone, My School has none and the game asks at none: no question, no bar over a
    /// pick that waits. The school's clock still comes from the file.
    func testNoQuestionAtAChanceThatIsOver() throws {
        let evening = try monday()
        func input(isOver: Bool) throws -> MySchoolInput {
            let reads = CallItReads(
                closings: evening.closings, predictions: evening.predictions, season: evening.season, record: evening.record, settled: true, chanceIsOver: isOver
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

    /// Before the first reads end the game shows its own part alone; with no file, the owner's line.
    func testLoadingAndCantReach() throws {
        let evening = try monday()
        let loading = callItModel(CallItBook(), evening.withNoLiveFile().reading(LiveReads(settled: false, online: true, closingsHeldMs: 0)))
        XCTAssertNil(loading.question)
        XCTAssertNil(loading.line)
        XCTAssertEqual(loading.flakes?.number.drawnString, "1,000")
        let gone = callItModel(CallItBook(), evening.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
        XCTAssertEqual(gone.line?.drawnString, "Snowlight can’t reach its data right now.")
        // A pick waiting is the phone's own: it shows whatever the reads bring.
        let picked = CallItBook().picking(.closed, in: evening)
        XCTAssertNotNil(callItModel(picked, evening.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0))).question)
    }
}
