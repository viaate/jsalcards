import Foundation
import XCTest
@testable import SnowlightCore

/// The one row of My School's panel once it is let down over the map (Screens/SchoolRow.swift): for each thing the page
/// can lead with, its line, its big word and the clock's glyph, on the pictures' made-up school.
final class SchoolRowTests: XCTestCase {
    private let middle = "Synthetic Middle School B"

    /// The school as it was picked: its town with it.
    private let kept = PickRow(
        school: HomeSchool(id: "000000000002"), name: [NameRun(text: ShownText("Synthetic Middle School B"), strong: false)],
        place: PickLines.kept("Sampleton, MI"), spot: nil
    )

    private func input(_ fixture: String, change: ((inout [String: JSONValue]) -> Void)? = nil) throws -> MySchoolInput {
        var fields = try XCTUnwrap(try FixtureFile.json("tour/\(fixture).json").fields)
        change?(&fields)
        return try XCTUnwrap(MySchoolInput.decode(read: .object(fields), viewerZone: nil), "\(fixture) does not decode")
    }

    /// The row as it is drawn: its line, "(clock) " before it where the glyph stands, then its word.
    private func said(_ row: SchoolRow, line: UInt = #line) -> [String?] {
        XCTAssertEqual(row.name.drawnString, middle, line: line)
        return [row.line.map { (row.clock ? "(clock) " : "") + $0.drawnString }, row.word?.drawnString]
    }

    private func row(_ fixture: String, change: ((inout [String: JSONValue]) -> Void)? = nil) throws -> SchoolRow {
        return schoolRow(mySchoolModel(try input(fixture, change: change)), kept: kept, offline: nil)
    }

    func testClosedToday() throws {
        let row = try row("tour-closed")
        XCTAssertEqual(said(row), ["(clock) Posted 5:42\u{00A0}AM", "Closed"])
        XCTAssertEqual(row.status, StatusKey.closed)
        XCTAssertEqual(row.spoken.drawnString, "Synthetic Middle School B · Posted 5:42\u{00A0}AM · Closed")
        XCTAssertEqual(shownTexts(in: row).map { $0.drawnString }, [middle, "Posted 5:42\u{00A0}AM", "Closed"], "what is read out is drawn once")
        // A closing nobody has told the time of: its day.
        let untold = try self.row("tour-closed") { fields in
            fields["closings"] = Self.setting("announced", of: 0, to: [83, nil, nil, 710, 5], in: fields["closings"])
        }
        XCTAssertEqual(said(untold), ["Tuesday, January 12", "Closed"])
    }

    /// Its hours come before when it was posted, and no clock's glyph with them.
    func testDelayedRemoteAndEarlyToday() throws {
        let delayed = try row("tour-delayed")
        XCTAssertEqual(said(delayed), ["2-hour delay · Starts at 10:00\u{00A0}AM", "Delayed"])
        XCTAssertEqual(delayed.status, StatusKey.delayed)
        let early = try row("tour-early")
        XCTAssertEqual(said(early), ["Dismissal at 12:30\u{00A0}PM · 2 hours early", "Early"])
        XCTAssertEqual(early.status, StatusKey.earlyDismissal)
        let remote = try row("tour-remote")
        XCTAssertEqual(said(remote), ["(clock) Posted 6:05\u{00A0}AM", "Remote"])
        XCTAssertEqual(remote.status, StatusKey.remote)
    }

    /// From 3:30 PM on the page's own day is tomorrow: what was posted for today then has its day's name before it, and after it
    /// how late, when it ends or when it was posted, as tomorrow's has.
    func testTodayOnceThePagesOwnDayIsTomorrow() throws {
        let turn = "2027-01-12T20:30:00Z"
        for (fixture, before, after) in [
            ("tour-closed", ["(clock) Posted 5:42\u{00A0}AM", "Closed"], ["Today · Posted 5:42\u{00A0}AM", "Closed"]),
            ("tour-remote", ["(clock) Posted 6:05\u{00A0}AM", "Remote"], ["Today · Posted 6:05\u{00A0}AM", "Remote"]),
            ("tour-delayed", ["2-hour delay · Starts at 10:00\u{00A0}AM", "Delayed"], ["Today · 2-hour delay", "Delayed"]),
            ("tour-early", ["Dismissal at 12:30\u{00A0}PM · 2 hours early", "Early"], ["Today · Dismissal at 12:30\u{00A0}PM", "Early"]),
        ] {
            let morning = mySchoolModel(try seen(fixture, at: "2027-01-12T20:29:59Z"))
            guard case .posted(let own) = morning.lead else {
                XCTFail("\(fixture): \(morning.lead)")
                continue
            }
            XCTAssertEqual(own.which, PostedDay.today, fixture)
            XCTAssertEqual(said(schoolRow(morning, kept: kept, offline: nil)), before, fixture)
            let model = mySchoolModel(try seen(fixture, at: turn))
            guard case .other(let shown) = model.lead else {
                XCTFail("\(fixture): \(model.lead)")
                continue
            }
            XCTAssertEqual(shown.which, PostedDay.today, fixture)
            let row = schoolRow(model, kept: kept, offline: nil)
            XCTAssertEqual(said(row), after, fixture)
            XCTAssertEqual(row.status, shown.status, fixture)
            XCTAssertFalse(row.clock, fixture)
        }
        // Posted the evening before, as most are: the time names its own day, and has no room after another.
        func evening(_ now: String) throws -> SchoolRow {
            return schoolRow(mySchoolModel(try seen("tour-closed", at: now, posted: [83, 680, nil, 710, 5])), kept: kept, offline: nil)
        }
        XCTAssertEqual(said(try evening("2027-01-12T20:29:59Z")), ["(clock) Posted Mon, Jan 11, 7:30\u{00A0}PM", "Closed"])
        XCTAssertEqual(said(try evening(turn)), ["Today", "Closed"])
    }

    /// Posted at 7 in the evening for tomorrow, which is the page's own day by then: "Closed" alone would be read as today.
    func testClosedTomorrowAsThePagesOwnDay() throws {
        let model = mySchoolModel(try input("tour-tomorrow"))
        guard case .posted(let shown) = model.lead else {
            return XCTFail("\(model.lead)")
        }
        XCTAssertEqual(shown.which, PostedDay.tomorrow)
        XCTAssertEqual(said(schoolRow(model, kept: kept, offline: nil)), ["Tomorrow · Posted 4:10\u{00A0}PM", "Closed"])
        let evening = try row("tour-tomorrow") { fields in
            fields["now"] = .string("2027-01-13T00:15:00Z")
            fields["closings"] = Self.made("2027-01-13T00:12:00Z", fields["closings"])
        }
        XCTAssertEqual(said(evening), ["Tomorrow · Posted 7:10\u{00A0}PM", "Closed"])
        XCTAssertFalse(evening.clock)
    }

    /// The same posted before the page's own day turns, at 3:30 PM: the other lead, and the same words.
    func testClosedTomorrowAsTheOtherDay() throws {
        let model = mySchoolModel(try input("tour-early-posted"))
        guard case .other(let shown) = model.lead else {
            return XCTFail("\(model.lead)")
        }
        XCTAssertEqual(shown.which, PostedDay.tomorrow)
        XCTAssertEqual(said(schoolRow(model, kept: kept, offline: nil)), ["Tomorrow · Posted 12:58\u{00A0}PM", "Closed"])
    }

    /// Posted before today began, for tomorrow: "Posted Fri, Jan 15, 7:12 PM" has no room after the day's name, so that stands
    /// alone; how late a late start is still follows it.
    func testTomorrowPostedOnAnEarlierDay() throws {
        for (fixture, isOwn) in [("tour-tomorrow", true), ("tour-early-posted", false)] {
            let input = try self.input(fixture)
            let made = try XCTUnwrap(input.closings).generatedAtMs
            let midnight = try XCTUnwrap(parseInstant("2027-01-12T05:00:00Z"))
            let since = Double((made - midnight) / 60_000)
            var seen: Set<String> = []
            for (ago, line) in [
                (since - 1, "Tomorrow · Posted 12:01\u{00A0}AM"), (since, "Tomorrow · Posted 12:00\u{00A0}AM"), (since + 1, "Tomorrow"),
                (since + 288, "Tomorrow"), (since + 3 * 1_440, "Tomorrow"),
            ] {
                let model = mySchoolModel(try self.input(fixture) { fields in
                    fields["closings"] = Self.postedAll(ago, of: "2027-01-13", in: fields["closings"])
                })
                let what = "\(fixture), \(ago) minutes before"
                switch model.lead {
                case .posted(let shown):
                    XCTAssertTrue(isOwn, what)
                    XCTAssertEqual(shown.which, PostedDay.tomorrow, what)
                    seen.insert(shown.posted?.drawnString ?? "none")
                case .other(let shown):
                    XCTAssertFalse(isOwn, what)
                    XCTAssertEqual(shown.which, PostedDay.tomorrow, what)
                    seen.insert(shown.posted?.drawnString ?? "none")
                default:
                    XCTFail("\(what): \(model.lead)")
                }
                XCTAssertEqual(said(schoolRow(model, kept: kept, offline: nil)), [line, "Closed"], what)
            }
            // The page itself says all of it.
            XCTAssertTrue(seen.contains("Posted Mon, Jan 11, 11:59\u{00A0}PM"), "\(seen)")
            XCTAssertEqual(seen.count, 5, "\(seen)")
        }
        // The day is the one of the clock the time is told by, the viewer's: midnight in New York is the evening before in Honolulu.
        let far = try row("tour-early-posted") { fields in
            fields["viewer_zone"] = .string("Pacific/Honolulu")
            fields["closings"] = Self.postedAll(780, of: "2027-01-13", in: fields["closings"])
        }
        XCTAssertEqual(said(far), ["Tomorrow", "Closed"])
        let late = try row("tour-tomorrow") { fields in
            fields["closings"] = Self.setting("statuses", of: 1, to: [0, 1, 0], in: fields["closings"])
            fields["closings"] = Self.setting("shifts", of: 1, to: [120], in: fields["closings"])
            fields["closings"] = Self.setting("clocks", of: 1, to: [600], in: fields["closings"])
            fields["closings"] = Self.postedAll(3_000, of: "2027-01-13", in: fields["closings"])
        }
        XCTAssertEqual(said(late), ["Tomorrow · 2-hour delay", "Delayed"])
    }

    /// A late start tomorrow: the day and how late. When it starts has no room after them, and is on the page.
    func testDelayedTomorrow() throws {
        let row = try row("tour-tomorrow") { fields in
            fields["closings"] = Self.setting("statuses", of: 1, to: [0, 1, 0], in: fields["closings"])
            fields["closings"] = Self.setting("shifts", of: 1, to: [120], in: fields["closings"])
            fields["closings"] = Self.setting("clocks", of: 1, to: [600], in: fields["closings"])
        }
        XCTAssertEqual(said(row), ["Tomorrow · 2-hour delay", "Delayed"])
        XCTAssertEqual(row.status, StatusKey.delayed)
        // And with neither its hours nor its time told, the day alone.
        let bare = try self.row("tour-tomorrow") { fields in
            fields["closings"] = Self.setting("announced", of: 1, to: [15, nil, 7], in: fields["closings"])
        }
        XCTAssertEqual(said(bare), ["Tomorrow", "Closed"])
    }

    /// A day that is not known to be today or tomorrow keeps its own line: never "Tomorrow" of it, nor a time alone.
    func testADayThatIsNeither() throws {
        for fixture in ["tour-closed", "tour-delayed", "tour-early-posted"] {
            var model = mySchoolModel(try input(fixture))
            var day: ShownText?
            switch model.lead {
            case .posted(var shown):
                shown.which = nil
                day = shown.day
                model.lead = .posted(shown)
            case .other(var shown):
                shown.which = nil
                day = shown.day
                model.lead = .other(shown)
            default:
                XCTFail("\(fixture): \(model.lead)")
            }
            let row = schoolRow(model, kept: kept, offline: nil)
            XCTAssertEqual(row.line, day, fixture)
            XCTAssertEqual(row.word?.drawnString, fixture == "tour-delayed" ? "Delayed" : "Closed", fixture)
            XCTAssertFalse(row.clock, fixture)
        }
    }

    /// A chance has no status' ink.
    func testAChance() throws {
        let model = mySchoolModel(try input("tour-chance"))
        let chance = try XCTUnwrap(model.chance)
        let row = schoolRow(model, kept: kept, offline: nil)
        XCTAssertEqual(said(row), [chance.meaning.drawnString, chance.spoken.drawnString])
        XCTAssertEqual(said(row), ["Chance of no school Tuesday", "62%"])
        XCTAssertNil(row.status)
        // The calm evening leads with one too.
        XCTAssertEqual(said(try self.row("tour-calm")), ["Chance of no school Tuesday", "2%"])
    }

    /// In these very words, each as the list of saved schools says it.
    func testNothingPosted() throws {
        let weekend = try row("tour-nothing")
        XCTAssertEqual(said(weekend), ["No school today", nil])
        XCTAssertEqual(weekend.spoken.drawnString, "Synthetic Middle School B · No school today")
        let school = try input("tour-open")
        // The same school day with no word of the school's own that it is open.
        let unsaid = try input("tour-open") { $0["opens"] = nil }
        for (what, input, words) in [
            ("tour-nothing", try input("tour-nothing"), "No school today"), ("tour-now-nothing", try input("tour-now-nothing"), "No school today"),
            ("tour-open", school, "Open today"), ("tour-open, unsaid", unsaid, "No closing or delay on file"),
        ] {
            let model = mySchoolModel(input)
            guard case .nothing(let shown) = model.lead else {
                XCTFail("\(what): \(model.lead)")
                continue
            }
            let row = schoolRow(model, kept: kept, offline: nil)
            XCTAssertEqual(said(row), [words, nil], what)
            XCTAssertEqual(row.line, CardLines.nothing(shown.line, off: shown.off), what)
            XCTAssertNil(row.status, what)
            XCTAssertFalse(row.clock, what)
        }
    }

    /// A page with nothing to say yet has no name either: the school as it was picked, and its town. No word about waiting.
    func testOnItsWayOrUnsaid() throws {
        let read = try input("tour-closed").reading(LiveReads(settled: false, online: true, closingsHeldMs: 0))
        let model = mySchoolModel(read)
        XCTAssertEqual(model.lead, .loading)
        XCTAssertNil(model.header)
        XCTAssertEqual(said(schoolRow(model, kept: kept, offline: nil)), ["Sampleton, MI", nil])
        XCTAssertEqual(schoolRow(nil, kept: kept, offline: nil), schoolRow(model, kept: kept, offline: nil), "before its page is made")
        // Files of another directory than the school's: the day can't be said.
        let other = try input("tour-closed") { fields in
            fields["closings"] = Self.stamp(schools: 7, in: fields["closings"])
        }
        let own = try input("tour-closed")
        let unsaid = mySchoolModel(MySchoolInput(
            closings: other.closings, predictions: own.predictions, season: own.season, school: own.school, record: own.record,
            schoolZone: own.schoolZone, viewerZone: own.viewerZone, now: own.now
        ))
        guard case .held = unsaid.lead else {
            return XCTFail("\(unsaid.lead)")
        }
        XCTAssertEqual(said(schoolRow(unsaid, kept: kept, offline: nil)), ["Sampleton, MI", nil])
        // A school nothing was kept of has no line at all.
        XCTAssertNil(schoolRow(unsaid, kept: nil, offline: nil).line)
        XCTAssertEqual(schoolRow(model, kept: nil, offline: nil).name, AppWords.yourSchool)
    }

    /// Out of reach it says the page's own line; where the pill over the map tells of the connection, in whatever words, the
    /// town: never a second sentence about it.
    func testNothingIsSaidTwice() throws {
        let model = mySchoolModel(try input("tour-closed").reading(LiveReads(settled: true, online: false, closingsHeldMs: 0)).withNoLiveFile())
        guard case .cantReach(let line) = model.lead else {
            return XCTFail("\(model.lead)")
        }
        XCTAssertEqual(said(schoolRow(model, kept: kept, offline: nil)), [line.drawnString, nil])
        XCTAssertEqual(line.drawnString, "Snowlight can\u{2019}t reach its data right now.")
        for pill in [AppWords.youreOffline, AppWords.cantReach, line] {
            XCTAssertEqual(said(schoolRow(model, kept: kept, offline: pill)), ["Sampleton, MI", nil], pill.drawnString)
            XCTAssertNil(schoolRow(model, kept: nil, offline: pill).line, "no town is known, and it is not said twice for that")
            // What the pill says changes no other row: none of them is about the connection.
            for fixture in ["tour-closed", "tour-delayed", "tour-tomorrow", "tour-early-posted", "tour-chance", "tour-nothing", "tour-open"] {
                let other = mySchoolModel(try input(fixture))
                XCTAssertEqual(schoolRow(other, kept: kept, offline: pill), schoolRow(other, kept: kept, offline: nil), fixture)
            }
        }
    }

    func testNoSchool() {
        let row = schoolRow(nil, kept: nil, offline: nil)
        XCTAssertEqual(row, SchoolRow(name: AppWords.pickYourSchool, line: nil, clock: false, word: nil, status: nil))
        XCTAssertEqual(row.spoken, AppWords.pickYourSchool)
    }

    // The closings file of a fixture with one thing of it changed ------------------------------------------------

    /// A fixture as it is seen at another moment, its file as old as that makes it; `posted`: how long before the file each closing of its first day was posted.
    private func seen(_ fixture: String, at now: String, posted: [Double?]? = nil) throws -> MySchoolInput {
        return try input(fixture) { fields in
            fields["now"] = .string(now)
            if let minutes = posted {
                fields["closings"] = Self.setting("announced", of: 0, to: minutes, in: fields["closings"])
            }
        }
    }

    /// Every closing of a day posted so many minutes before the file was made.
    private static func postedAll(_ ago: Double, of day: String, in file: JSONValue?) -> JSONValue? {
        guard let days = file?.fields?["days"]?.items, let at = days.firstIndex(where: { $0.fields?["day"]?.text == day }),
              let count = days[at].fields?["statuses"]?.items?.count else {
            return nil
        }
        return setting("announced", of: at, to: Array(repeating: ago, count: count), in: file)
    }

    private static func changing(_ day: Int, in file: JSONValue?, _ change: (inout [String: JSONValue]) -> Void) -> JSONValue? {
        guard var fields = file?.fields, var days = fields["days"]?.items, days.indices.contains(day), var one = days[day].fields else {
            return nil
        }
        change(&one)
        days[day] = .object(one)
        fields["days"] = .array(days)
        return .object(fields)
    }

    private static func setting(_ part: String, of day: Int, to values: [Double?], in file: JSONValue?) -> JSONValue? {
        return changing(day, in: file) { $0[part] = .array(values.map { $0.map { .number($0) } ?? .null }) }
    }

    /// The file made at another moment, each closing in it posted as long before that as before.
    private static func made(_ moment: String, _ file: JSONValue?) -> JSONValue? {
        guard var fields = file?.fields else {
            return nil
        }
        fields["generated_at"] = .string(moment)
        return .object(fields)
    }

    private static func stamp(schools: Double, in file: JSONValue?) -> JSONValue? {
        guard var fields = file?.fields, var stamp = fields["directory"]?.fields else {
            return nil
        }
        stamp["schools"] = .number(schools)
        fields["directory"] = .object(stamp)
        return .object(fields)
    }
}
