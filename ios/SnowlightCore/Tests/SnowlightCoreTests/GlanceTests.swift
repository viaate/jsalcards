import Foundation
import XCTest
@testable import SnowlightCore

/// The widgets' faces (Screens/Glance.swift) of a made-up school at made-up moments: each state's words, that no old
/// number stands, that only a posted closing fills the ring, the turns of the day on the school's own clock, and when
/// iOS is asked again. The reads behind them are GlanceReadsTests'.
final class GlanceTests: XCTestCase {
    private let eastern = "America/New_York"
    private let monday = "2027-01-11"
    private let tuesday = "2027-01-12"
    private let school = HomeSchool(id: "000000000002")

    private func at(_ instant: String) throws -> Int64 {
        return try XCTUnwrap(parseInstant(instant), instant)
    }

    /// An instant as a file writes it.
    private func instant(_ moment: Int64) throws -> String {
        let day = try XCTUnwrap(isoDay(moment))
        let seconds = (moment - floorDivide(moment, dayMs) * dayMs) / 1000
        return day + String(format: "T%02d:%02d:%02dZ", Int(seconds / 3600), Int(seconds / 60 % 60), Int(seconds % 60))
    }

    private func json(_ text: String) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(Data(text.utf8)), "the test's own file does not read: \(text)")
    }

    private func stamp(_ schools: Int = 6) -> String {
        return #""directory": {"generated_on": "2026-09-24", "schools": \#(schools), "districts": 2}"#
    }

    private func record(_ name: String = "Maple Street School", state: String = "GA") throws -> SchoolRecord {
        let row = try json(#"["000000000002", "\#(name)", 0, 0, "0000001", "Synthetic District One", null, null, "\#(state)", null, null, "06", "08", null, null, []]"#)
        let directory = DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)
        return try XCTUnwrap(recordOf(row, index: 1, directory: directory, shown: name, districtShown: "Synthetic District One"))
    }

    /// A closings file with one row of the school; `status` 0 closed, 1 delayed, 2 remote, 3 early, nil for no row.
    private func closings(_ made: String, _ day: String = "2027-01-12", _ status: Int? = nil, ago: Int = 10, clock: Bool = true, schools: Int = 6) throws -> ClosingsFile {
        var days = ""
        if let code = status {
            let shift = code == 1 ? "120" : code == 3 ? "null" : ""
            let time = code == 1 ? (clock ? "600" : "null") : code == 3 ? "750" : ""
            days = #"{"day": "\#(day)", "gaps": [1], "statuses": [\#(code)], "announced": [\#(ago)], "reasons": [0], "shifts": [\#(shift)], "clocks": [\#(time)], "manual": [], "details": []}"#
        }
        return try XCTUnwrap(parseClosings(try json(#"{"schema_version": 1, "generated_at": "\#(made)", \#(stamp(schools)), "days": [\#(days)]}"#)))
    }

    /// The school's part of the chances: its first and its second day; nil for a day with no school.
    private func chances(_ made: String, _ first: String, _ one: Double?, _ two: Double?, zone: String = "America/New_York") throws -> PredictionsFile {
        let days = [one, two].map { chance in
            chance.map { #"{"state": "forecast", "p_no_school": \#($0), "p_delay": 0, "reasons": [0]}"# } ?? #"{"state": "no_threat"}"#
        }
        let second = try XCTUnwrap(siteNextDay(first))
        return try XCTUnwrap(parsePredictions(try json(
            #"{"schema_version": 1, "generated_at": "\#(made)", \#(stamp()), "days": ["\#(first)", "\#(second)"], "part": 1, "parts": 127, "school_rows": 0, "districts": [{"district": 0, "time_zone": "\#(zone)", "neighbors": [], "days": [\#(days.joined(separator: ", "))]}]}"#
        )))
    }

    private func input(_ closings: ClosingsFile?, _ chances: PredictionsFile?, viewer: String? = "America/New_York", online: Bool = true, name: String = "Maple Street School", state: String = "GA", postedAlone: Bool = false) throws -> GlanceInput {
        let own = try record(name, state: state)
        return GlanceInput(school: school, isGone: false, page: MySchoolInput(
            closings: closings, predictions: chances, season: nil, school: own.index, record: own,
            schoolZone: toldSchoolZone(chances, record: own), viewerZone: viewer, now: 0
        ), postedAlone: postedAlone, online: online)
    }

    private func plain(_ text: ShownText?) -> String {
        return (text?.drawnString ?? "-").replacingOccurrences(of: "\u{a0}", with: " ")
    }

    /// A face as "ring|word|tag|line|line|line", each line in its longest form.
    private func said(_ glance: Glance) -> String {
        let ring = glance.round.ring.map { String(Int(($0 * 100).rounded())) } ?? "-"
        return ([ring, plain(glance.round.word), plain(glance.round.tag)] + [glance.lines.first, glance.lines.second, glance.lines.third].map { plain($0.first) }).joined(separator: "|")
    }

    private func first(_ now: String, _ input: GlanceInput) throws -> String {
        return said(try XCTUnwrap(glancePlan(input, now: try at(now)).entries.first?.glance))
    }

    private func clock(_ moment: Int64, _ zone: String = "America/New_York") throws -> String {
        let wall = try XCTUnwrap(wallTime(moment, zone))
        return "\(wall.day) \(plain(SiteFormat.clockText(Int(wall.minute) / 60, Int(wall.minute) % 60)))"
    }

    private func turns(_ plan: GlancePlan, _ zone: String = "America/New_York") throws -> [String] {
        return try plan.entries.map { try clock($0.from, zone) + " " + said($0.glance) }
    }

    // The chance ------------------------------------------------------------------------------------

    func testTheChanceOfTomorrow() throws {
        let plan = glancePlan(try input(closings("2027-01-11T23:00:00Z"), chances("2027-01-11T22:55:00Z", monday, nil, 0.41)), now: try at("2027-01-11T23:02:00Z"))
        XCTAssertEqual(try turns(plan), [
            "2027-01-11 6:02 PM 41|41%|TUE|41% tomorrow|Chance of no school|Maple Street School",
            // 90 minutes after the older of the two files: no number any more, but since when there is none.
            "2027-01-11 7:25 PM -|-|TUE|Nothing posted tomorrow|Updated 6:00 PM|Maple Street School",
            "2027-01-11 7:30 PM -|-|No data|No update|since 6:00 PM|Maple Street School",
            "2027-01-12 12:00 AM -|-|No data|No update|since Mon 6:00 PM|Maple Street School",
        ])
        let glance = plan.entries[0].glance
        XCTAssertEqual(plain(glance.spoken), "41 percent chance of no school Tuesday, Maple Street School")
        XCTAssertEqual(plain(glance.day), "Tuesday, January 12")
        XCTAssertEqual(glance.made, try at("2027-01-11T22:55:00Z"))
        XCTAssertEqual(glance.opens, school)
        XCTAssertEqual(glance.kind, .chance(0.41))
    }

    /// The day's word turns at the school's own midnight, and the number is of the same day before and after.
    func testAroundMidnight() throws {
        let plan = glancePlan(try input(closings("2027-01-12T04:30:00Z"), chances("2027-01-12T04:30:00Z", monday, nil, 0.41)), now: try at("2027-01-12T04:40:00Z"))
        XCTAssertEqual(Array(try turns(plan).prefix(3)), [
            "2027-01-11 11:40 PM 41|41%|TUE|41% tomorrow|Chance of no school|Maple Street School",
            "2027-01-12 12:00 AM 41|41%|TUE|41% today|Chance of no school|Maple Street School",
            "2027-01-12 1:00 AM -|-|No data|No update|since 12:00 AM|Maple Street School".replacingOccurrences(of: "since 12:00 AM", with: "since Mon 11:30 PM"),
        ])
    }

    /// Once the day is under way its chance is gone, and the next one's stands there.
    func testWhenSchoolBegins() throws {
        let plan = glancePlan(try input(closings("2027-01-12T12:10:00Z"), chances("2027-01-12T12:10:00Z", tuesday, 0.41, 0.07)), now: try at("2027-01-12T12:20:00Z"))
        XCTAssertEqual(Array(try turns(plan).prefix(2)), [
            "2027-01-12 7:20 AM 41|41%|TUE|41% today|Chance of no school|Maple Street School",
            "2027-01-12 7:30 AM 7|7%|WED|7% tomorrow|Chance of no school|Maple Street School",
        ])
    }

    /// A chance never fills the ring, however high, and the ends are said in the app's own way.
    func testAChanceNeverFillsTheRing() throws {
        for (chance, face, words) in [(0.99, "95|99%", "99 percent"), (0.01, "1|1%", "1 percent"), (0.96, "95|96%", "96 percent")] {
            let made = try input(closings("2027-01-11T23:00:00Z"), chances("2027-01-11T22:55:00Z", monday, nil, chance))
            XCTAssertTrue(try first("2027-01-11T23:02:00Z", made).hasPrefix(face + "|TUE|"))
            let spoken = try XCTUnwrap(glancePlan(made, now: try at("2027-01-11T23:02:00Z")).entries.first?.glance.spoken)
            XCTAssertTrue(plain(spoken).hasPrefix(words + " chance of no school Tuesday"), plain(spoken))
        }
    }

    /// A chance is not said as new beside a closings file that is old, or none: a closing may have been posted since.
    func testNoChanceBesideOldClosings() throws {
        let read = try chances("2027-01-11T22:55:00Z", monday, nil, 0.41)
        XCTAssertEqual(try first("2027-01-11T23:02:00Z", input(closings("2027-01-11T20:00:00Z"), read)), "-|-|No data|No update|since 3:00 PM|Maple Street School")
        XCTAssertEqual(try first("2027-01-11T23:02:00Z", input(nil, read)), "-|-|No data|No update|Tap to open|Maple Street School")
        // Nor one of a file from later than now: the phone's clock was set back.
        XCTAssertEqual(try first("2027-01-11T23:02:00Z", input(closings("2027-01-12T02:00:00Z"), read)), "-|-|No data|No update|Tap to open|Maple Street School")
    }

    // The posted statuses --------------------------------------------------------------------------

    func testAPostedClosing() throws {
        let plan = glancePlan(try input(closings("2027-01-12T10:52:00Z", tuesday, 0), chances("2027-01-12T10:50:00Z", tuesday, 0.41, 0.07)), now: try at("2027-01-12T10:55:00Z"))
        XCTAssertEqual(try turns(plan), [
            // Tomorrow has a chance: it stands in the second line, while both files are young enough for one.
            "2027-01-12 5:55 AM 100|Closed|TUE|Closed today|Tomorrow 7%|Maple Street School",
            "2027-01-12 7:20 AM 100|Closed|TUE|Closed today|Posted 5:42 AM|Maple Street School",
            // No file has said it again for 90 minutes: it stands, with the time it was last known and no ring.
            "2027-01-12 7:22 AM -|Closed|TUE|Closed today|Updated 5:52 AM|Maple Street School",
            // It stands for its own day, as on My School, and nothing of it stays after that.
            "2027-01-13 12:00 AM -|-|No data|No update|since Tue 5:52 AM|Maple Street School",
        ])
        XCTAssertEqual(plain(plan.entries[0].glance.spoken), "Closed today, 7 percent chance of no school tomorrow, Maple Street School")
        XCTAssertEqual(plain(plan.entries[1].glance.spoken), "Closed today, Posted 5:42 AM, Maple Street School")
        XCTAssertEqual(plan.entries[0].glance.kind, .posted(.closed, isOld: false))
        XCTAssertEqual(plan.entries[2].glance.kind, .posted(.closed, isOld: true))
    }

    /// The second line beside a status: tomorrow's chance where there is one, at each length it can have; else as before.
    /// A late start keeps the hour it begins at, and a status of tomorrow has no chance beside it.
    func testTomorrowsChanceBesideAStatus() throws {
        let now = "2027-01-12T10:55:00Z"
        for (chance, line) in [(0.41, "Tomorrow 41%"), (0.01, "Tomorrow 1%"), (0.99, "Tomorrow 99%")] {
            let read = try chances("2027-01-12T10:50:00Z", tuesday, 0.9, chance)
            XCTAssertEqual(try first(now, input(closings("2027-01-12T10:52:00Z", tuesday, 0), read)), "100|Closed|TUE|Closed today|\(line)|Maple Street School")
            XCTAssertEqual(try first(now, input(closings("2027-01-12T10:52:00Z", tuesday, 2), read)), "-|Remote|TUE|Remote learning today|\(line)|Maple Street School")
            XCTAssertEqual(try first(now, input(closings("2027-01-12T10:52:00Z", tuesday, 1), read)), "-|Delayed|TUE|Delayed start|Today, 10:00 AM|Maple Street School")
        }
        // No chance for tomorrow, and one of a file too old to tell a chance from.
        let none = try chances("2027-01-12T10:50:00Z", tuesday, 0.9, nil)
        let old = try chances("2027-01-12T09:20:00Z", tuesday, 0.9, 0.41)
        for read in [none, old] {
            XCTAssertEqual(try first(now, input(closings("2027-01-12T10:52:00Z", tuesday, 0), read)), "100|Closed|TUE|Closed today|Posted 5:42 AM|Maple Street School")
        }
        XCTAssertEqual(
            try first("2027-01-12T03:00:00Z", input(closings("2027-01-12T02:55:00Z", tuesday, 0), chances("2027-01-12T02:50:00Z", monday, nil, 0.88))).hasPrefix("100|Closed|TUE|Closed tomorrow|Posted "), true
        )
    }

    /// Posted the evening before: "tomorrow", then "today" from the school's midnight on, with the evening's day beside
    /// its time.
    func testAClosingPostedTheEveningBefore() throws {
        let plan = glancePlan(try input(closings("2027-01-12T04:00:00Z", tuesday, 0, ago: 150), chances("2027-01-12T04:00:00Z", monday, nil, 0.88)), now: try at("2027-01-12T04:10:00Z"))
        XCTAssertEqual(Array(try turns(plan).prefix(3)), [
            "2027-01-11 11:10 PM 100|Closed|TUE|Closed tomorrow|Posted 8:30 PM|Maple Street School",
            "2027-01-12 12:00 AM 100|Closed|TUE|Closed today|Posted Mon 8:30 PM|Maple Street School",
            "2027-01-12 12:30 AM -|Closed|TUE|Closed today|Updated Mon 11:00 PM|Maple Street School",
        ])
    }

    /// The other statuses say so in the app's own words, and none fills the ring.
    func testTheOtherStatuses() throws {
        let want = [
            1: "-|Delayed|TUE|Delayed start|Today, 10:00 AM|Maple Street School",
            2: "-|Remote|TUE|Remote learning today|Posted 5:42 AM|Maple Street School",
            3: "-|Early|TUE|Early dismissal|Today, 12:30 PM|Maple Street School",
        ]
        for (code, face) in want {
            XCTAssertEqual(try first("2027-01-12T10:55:00Z", input(closings("2027-01-12T10:52:00Z", tuesday, code), nil)), face)
        }
        XCTAssertEqual(
            try first("2027-01-12T10:55:00Z", input(closings("2027-01-12T10:52:00Z", tuesday, 1, clock: false), nil)),
            "-|Delayed|TUE|Delayed start|Today, 2-hour delay|Maple Street School"
        )
        let shorter = try XCTUnwrap(glancePlan(try input(closings("2027-01-12T10:52:00Z", tuesday, 2), nil), now: try at("2027-01-12T10:55:00Z")).entries.first)
        XCTAssertEqual(shorter.glance.lines.first.map(plain), ["Remote learning today", "Remote today", "Remote Tue"])
    }

    /// A closing of another day never stands as this one's.
    func testAClosingIsOfItsOwnDay() throws {
        // Monday is closed; from 3:30 PM the widget is of Tuesday, whose chance is given.
        let made = try input(closings("2027-01-11T20:00:00Z", monday, 0), chances("2027-01-11T20:00:00Z", monday, 0.9, 0.41))
        XCTAssertEqual(Array(try turns(glancePlan(made, now: try at("2027-01-11T20:20:00Z"))).prefix(2)), [
            "2027-01-11 3:20 PM 100|Closed|MON|Closed today|Tomorrow 41%|Maple Street School",
            "2027-01-11 3:30 PM 41|41%|TUE|41% tomorrow|Chance of no school|Maple Street School",
        ])
        // Wednesday closed, on Tuesday morning before its own call: Tuesday's chance leads.
        XCTAssertEqual(
            try first("2027-01-12T11:00:00Z", input(closings("2027-01-12T10:52:00Z", "2027-01-13", 0), chances("2027-01-12T10:50:00Z", tuesday, 0.2, 0.9))),
            "20|20%|TUE|20% today|Chance of no school|Maple Street School"
        )
        // Once Tuesday is under way, Wednesday's closing is what there is to say.
        XCTAssertEqual(
            try first("2027-01-12T13:00:00Z", input(closings("2027-01-12T12:52:00Z", "2027-01-13", 0), chances("2027-01-12T12:50:00Z", tuesday, 0.2, 0.9))),
            "100|Closed|WED|Closed tomorrow|Posted 7:42 AM|Maple Street School"
        )
    }

    // Nothing to say ------------------------------------------------------------------------------

    /// A Friday: nothing posted while school is on, no school from 3:30 PM, and Sunday the next chance.
    func testAFriday() throws {
        let made = try input(closings("2027-01-15T19:30:00Z"), chances("2027-01-15T19:30:00Z", "2027-01-15", 0.02, nil))
        XCTAssertEqual(try turns(glancePlan(made, now: try at("2027-01-15T19:40:00Z"))), [
            "2027-01-15 2:40 PM -|-|FRI|Nothing posted today|Updated 2:30 PM|Maple Street School",
            "2027-01-15 3:30 PM -|-|SAT|No school tomorrow|Next chance Sunday|Maple Street School",
            "2027-01-16 12:00 AM -|-|SAT|No school today|Next chance Sunday|Maple Street School",
            "2027-01-16 3:30 PM -|-|SUN|No school tomorrow|Next chance Sunday|Maple Street School",
            // If iOS does not come back at all: no "tomorrow" stands past its day.
            "2027-01-17 12:00 AM -|-|No data|No update|since Fri, Jan 15|Maple Street School",
        ])
    }

    /// On Sunday the chance of Monday is due: with no new file, it is not said that there is none.
    func testASunday() throws {
        let sunday = "2027-01-17"
        let read = try input(closings("2027-01-17T14:00:00Z"), chances("2027-01-17T14:00:00Z", sunday, nil, 0.41))
        XCTAssertEqual(try first("2027-01-17T14:10:00Z", read), "41|41%|MON|41% tomorrow|Chance of no school|Maple Street School")
        XCTAssertEqual(try first("2027-01-17T17:10:00Z", read), "-|-|No data|No update|since 9:00 AM|Maple Street School")
        let none = try input(closings("2027-01-17T14:00:00Z"), chances("2027-01-17T14:00:00Z", sunday, nil, nil))
        // Beside new closings it is the chances that are late: since when they are, and never since a minute ago.
        let late = try input(closings("2027-01-17T14:58:00Z"), chances("2027-01-17T13:00:00Z", sunday, nil, 0.41))
        XCTAssertEqual(try first("2027-01-17T15:00:00Z", late), "-|-|No data|No update|since 8:00 AM|Maple Street School")
        XCTAssertEqual(try first("2027-01-17T15:00:00Z", input(closings("2027-01-17T14:58:00Z"), nil)), "-|-|No data|No update|Tap to open|Maple Street School")
        XCTAssertEqual(try first("2027-01-17T14:10:00Z", none), "-|-|SUN|No school today|Sunday, January 17|Maple Street School")
    }

    /// Holidays: the calendar is no school's own, so it says "Most schools".
    func testHolidays() throws {
        let winter = try input(closings("2026-12-28T15:00:00Z"), chances("2026-12-28T15:00:00Z", "2026-12-28", nil, nil))
        XCTAssertEqual(try first("2026-12-28T15:10:00Z", winter), "-|-|MON|Most schools off Mon|Next chance Sun, Jan 3|Maple Street School")
        // The Saturday of a break is a Saturday, when no school is on.
        XCTAssertEqual(try first("2027-01-02T15:10:00Z", input(nil, nil)), "-|-|SAT|No school today|Next chance Sun, Jan 3|Maple Street School")
        let feast = try input(closings("2026-11-26T15:00:00Z"), nil)
        XCTAssertEqual(try first("2026-11-26T15:10:00Z", feast), "-|-|THU|Most schools off Thu|Next chance Sun, Nov 29|Maple Street School")
        // A closing posted for such a day all the same is said.
        XCTAssertEqual(try first("2026-12-28T15:10:00Z", input(closings("2026-12-28T15:00:00Z", "2026-12-28", 0), nil)), "100|Closed|MON|Closed today|Posted 9:50 AM|Maple Street School")
    }

    func testOfflineAndOld() throws {
        let read = try chances("2027-01-11T22:55:00Z", monday, nil, 0.41)
        let old = try input(closings("2027-01-11T23:12:00Z"), read, online: false)
        let plan = glancePlan(old, now: try at("2027-01-12T01:00:00Z"))
        XCTAssertEqual(try turns(plan).first, "2027-01-11 8:00 PM -|-|No data|Offline|since 6:12 PM|Maple Street School")
        // Whether it still is, later, nobody knows.
        XCTAssertEqual(try turns(plan).dropFirst().first, "2027-01-12 12:00 AM -|-|No data|No update|since Mon 6:12 PM|Maple Street School")
        // What is young enough is said offline too.
        XCTAssertTrue(try first("2027-01-11T23:20:00Z", old).hasPrefix("41|41%|TUE|"))
    }

    func testNoSchoolAndNoRecord() throws {
        let now = try at("2027-01-11T23:02:00Z")
        for nobody in [GlanceInput(school: nil, isGone: false, page: nil, postedAlone: false, online: true), GlanceInput(school: school, isGone: true, page: nil, postedAlone: false, online: true)] {
            let plan = glancePlan(nobody, now: now)
            XCTAssertEqual(plan.entries.map { said($0.glance) }, ["-|-|Pick|Pick a school|in Snowlight|-"])
            XCTAssertNil(plan.askAgain)
            XCTAssertNil(plan.entries[0].glance.opens)
            XCTAssertEqual(plain(plan.entries[0].glance.spoken), "Pick a school in Snowlight")
        }
        let unread = glancePlan(GlanceInput(school: school, isGone: false, page: nil, postedAlone: false, online: true), now: now)
        XCTAssertEqual(unread.entries.map { said($0.glance) }, ["-|-|No data|No update|Tap to open|Your school"])
        XCTAssertEqual(unread.askAgain, now + 20 * minuteMs)
    }

    /// While the directory changes, the closings file before says what it has posted and nothing else.
    func testAFileOfTheDirectoryBefore() throws {
        let read = try chances("2027-01-12T10:50:00Z", tuesday, 0.41, 0.07)
        XCTAssertEqual(try first("2027-01-12T10:55:00Z", input(closings("2027-01-12T10:52:00Z", tuesday, 0), read, postedAlone: true)), "100|Closed|TUE|Closed today|Posted 5:42 AM|Maple Street School")
        XCTAssertEqual(try first("2027-01-12T10:55:00Z", input(closings("2027-01-12T10:52:00Z"), read, postedAlone: true)), "-|-|No data|No update|Tap to open|Maple Street School")
        // A file that is of another directory says nothing of the school at all.
        XCTAssertTrue(try first("2027-01-12T10:55:00Z", input(closings("2027-01-12T10:52:00Z", tuesday, 0, schools: 7), nil)).hasPrefix("-|-|No data|No update|"))
    }

    /// A name too long for its line has the date after it.
    func testALongName() throws {
        let made = try input(closings("2027-01-11T23:00:00Z"), chances("2027-01-11T22:55:00Z", monday, nil, 0.41), name: "Maple Street Science and Middle School")
        let glance = try XCTUnwrap(glancePlan(made, now: try at("2027-01-11T23:02:00Z")).entries.first?.glance)
        XCTAssertEqual(glance.lines.third.map(plain), ["Maple Street Science and Middle School", "Tue, Jan 12"])
    }

    // Clocks ---------------------------------------------------------------------------------------

    /// A school three hours west of the phone, and one far ahead: its day turns at its own hour, and a time a person
    /// reads is on their own clock.
    func testAnotherClockThanThePhones() throws {
        let pacific = "America/Los_Angeles"
        // 12:40 AM in New York: still Monday at the school.
        let west = try input(closings("2027-01-12T05:30:00Z"), chances("2027-01-12T05:30:00Z", monday, nil, 0.41, zone: pacific), state: "CA")
        let plan = glancePlan(west, now: try at("2027-01-12T05:40:00Z"))
        XCTAssertEqual(try turns(plan, pacific).first, "2027-01-11 9:40 PM 41|41%|TUE|41% tomorrow|Chance of no school|Maple Street School")
        let late = try input(closings("2027-01-12T07:50:00Z"), chances("2027-01-12T07:50:00Z", monday, nil, 0.41, zone: pacific), state: "CA")
        XCTAssertEqual(try turns(glancePlan(late, now: try at("2027-01-12T07:55:00Z")), pacific).prefix(2).map { $0.prefix(30) }, ["2027-01-11 11:55 PM 41|41%|TUE", "2027-01-12 12:00 AM 41|41%|TUE"])
        // Posted at 5:42 AM in California reads 8:42 AM on a phone in New York.
        let posted = try input(closings("2027-01-12T13:52:00Z", tuesday, 0), chances("2027-01-12T13:50:00Z", tuesday, 0.4, 0.1, zone: pacific), state: "CA")
        XCTAssertEqual(try first("2027-01-12T13:55:00Z", posted), "100|Closed|TUE|Closed today|Tomorrow 10%|Maple Street School")
        for viewer in ["America/St_Johns", "Pacific/Kiritimati", nil] {
            let there = try input(closings("2027-01-11T23:00:00Z"), chances("2027-01-11T22:55:00Z", monday, nil, 0.41), viewer: viewer)
            // The day is the school's wherever the phone is.
            XCTAssertEqual(try first("2027-01-11T23:02:00Z", there), "41|41%|TUE|41% tomorrow|Chance of no school|Maple Street School")
        }
        // With no clock to tell a time by, none is told, and that nothing is posted neither.
        let clockless = try input(closings("2027-01-15T19:30:00Z"), nil, viewer: nil)
        XCTAssertEqual(try first("2027-01-15T18:00:00Z", clockless).prefix(23), "-|-|No data|No update|T")
    }

    /// Whatever is had, at every quarter of an hour of eight days: a number is of the day it names and of files at most
    /// 90 minutes old, a full ring is a posted closing's, and what a plan says of a later moment is what is said then.
    func testEveryQuarterOfAnHour() throws {
        let start = try at("2027-01-09T05:00:00Z")
        for hour in stride(from: 0, to: 8 * 24, by: 5) {
            let made = start + Int64(hour) * hourMs
            let text = try instant(made)
            let day = try XCTUnwrap(localDay(made, eastern))
            let next = try XCTUnwrap(siteNextDay(day))
            for status in [nil, 0, 1] {
                let files = try input(closings(text, day, status), chances(text, day, isSchoolDay(day) ? 0.41 : nil, isSchoolDay(next) ? 0.99 : nil))
                let plan = glancePlan(files, now: made)
                XCTAssertEqual(plan.entries.last?.glance.kind, .old)
                for quarter in 0..<(4 * 24) {
                    let now = made + Int64(quarter) * 15 * minuteMs
                    let glance = try XCTUnwrap(plan.entries.last { $0.from <= now }?.glance)
                    if now > made {
                        XCTAssertEqual(glance, glanceFace(files, now: now), "\(text) +\(quarter)")
                    }
                    let own = try XCTUnwrap(localDay(now, eastern))
                    if case .chance(let value) = glance.kind {
                        XCTAssertLessThanOrEqual(now - made, predictionsFreshMs)
                        XCTAssertLessThanOrEqual(try XCTUnwrap(glance.round.ring), mostOfAChance)
                        let of = value == 0.41 ? day : next
                        XCTAssertEqual(glance.day, try AppFormat.dayLine(of))
                        XCTAssertEqual(plain(glance.lines.first[0]).hasSuffix("today"), of == own)
                    }
                    if glance.round.ring == 1 {
                        XCTAssertEqual(glance.kind, .posted(.closed, isOld: false))
                        XCTAssertEqual(status, 0)
                        XCTAssertLessThanOrEqual(now - made, predictionsFreshMs)
                    }
                }
            }
        }
    }

    // When to ask again -----------------------------------------------------------------------------

    /// iOS asks many times as a phone is locked: a plan just made will do, and no other.
    func testAPlanJustMadeAnswers() throws {
        let now = try at("2027-01-11T23:02:00Z")
        let made = glancePlan(try input(closings("2027-01-11T23:00:00Z"), chances("2027-01-11T22:55:00Z", monday, nil, 0.41)), now: now)
        XCTAssertTrue(made.answers(at: now))
        XCTAssertTrue(made.answers(at: now + 2_999))
        XCTAssertFalse(made.answers(at: now + 3_000))
        XCTAssertFalse(made.answers(at: now + 60 * minuteMs))
        // The clock was set back.
        XCTAssertFalse(made.answers(at: now - 1))
        // One that had nothing to say is asked again at once.
        XCTAssertFalse(glancePlan(GlanceInput(school: school, isGone: false, page: nil, postedAlone: false, online: true), now: now).answers(at: now))
        XCTAssertFalse(GlancePlan.none.answers(at: now))
    }

    /// How often iOS is asked for new faces over a day, each time as soon as it was asked to: within what it gives.
    func testHowOftenItAsks() throws {
        func asks(_ day: String, zone: String = "America/New_York") throws -> [Int64] {
            let start = try XCTUnwrap(atWall(day, 0, zone))
            var now = start
            var all: [Int64] = []
            while now < start + dayMs {
                all.append(now)
                let text = try instant(now - 20 * minuteMs)
                let own = try XCTUnwrap(localDay(now, zone))
                let next = try XCTUnwrap(glancePlan(try input(closings(text), chances(text, own, 0.4, 0.4, zone: zone)), now: now).askAgain)
                XCTAssertGreaterThanOrEqual(next - now, 5 * minuteMs)
                now = next
            }
            return all
        }
        let schoolDay = try asks(tuesday)
        XCTAssertTrue((40...60).contains(schoolDay.count), "\(schoolDay.count)")
        let gaps = zip(schoolDay, schoolDay.dropFirst()).map { ($0, $1 - $0) }
        for (from, gap) in gaps {
            let minute = try XCTUnwrap(wallTime(from, eastern)).minute
            if minute >= 17 * 60, minute < 23 * 60 {
                XCTAssertEqual(gap, 20 * minuteMs)
            } else if minute >= 4 * 60 + 30, minute < 8 * 60 {
                XCTAssertEqual(gap, 15 * minuteMs)
            } else {
                XCTAssertLessThanOrEqual(gap, 60 * minuteMs)
            }
        }
        // Friday's evening and Saturday decide nothing.
        XCTAssertLessThan(try asks("2027-01-16").count, 8)
        XCTAssertLessThan(try asks("2026-12-28").count, 8)
        // The hours are the school's.
        let west = try asks(tuesday, zone: "America/Los_Angeles")
        XCTAssertEqual(west.count, schoolDay.count)
    }
}
