import Foundation
import XCTest
@testable import SnowlightCore

/// Call it's line on when the next pick shows (`callItNext`, `CallItLines.waits`), on a fake clock
/// and on files made as the pipeline makes them: the closings file every five minutes, the
/// chance file every half hour, with today and tomorrow in Los Angeles' time and a chance on each
/// school day of the one calendar. The line is held to what then happens: a pick is made on the day
/// it names, and on none before.
final class CallItNextTests: XCTestCase {
    private let directory = DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)
    private let minute: Int64 = 60_000
    private let halfHour: Int64 = 30 * 60_000
    /// The chance files made so far, by their clock and moment.
    private var made: [String: PredictionsFile] = [:]

    /// A school's clock, the reader's, and the days a row is posted for: at most three, as the file
    /// holds, and in it all along.
    private struct Place {
        var zone = "America/New_York"
        var viewer: String?
        var posted: [String] = []
    }

    private func json(_ value: Any) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(JSONSerialization.data(withJSONObject: value)))
    }

    private func stamp(_ directory: DirectoryStamp) -> [String: Any] {
        return ["generated_on": directory.generatedOn, "schools": directory.schools, "districts": directory.districts]
    }

    override func tearDown() {
        made = [:]
        super.tearDown()
    }

    private func closings(_ made: Int64, _ posted: [String], directory: DirectoryStamp? = nil) throws -> ClosingsFile {
        // The statuses in turn: closed, delayed, remote.
        let days: [[String: Any]] = posted.enumerated().map { index, day in
            let status = index
            let isShifted = status == 1
            return [
                "day": day, "gaps": [1], "statuses": [status], "announced": [NSNull()], "reasons": [NSNull()],
                "shifts": isShifted ? [120] : [], "clocks": isShifted ? [NSNull()] : [],
            ]
        }
        let file: [String: Any] = [
            "schema_version": 1, "generated_at": LiveRunTests.World.instant(made), "directory": stamp(directory ?? self.directory), "days": days,
        ]
        return try XCTUnwrap(parseClosings(json(file)), "the closings file does not read")
    }

    /// The chance file made at a moment; `days` in place of the pipeline's own, true with a chance.
    private func predictions(_ made: Int64, zone: String, district: Int = 0, days: [(day: String, isOn: Bool)]? = nil, directory: DirectoryStamp? = nil) throws -> PredictionsFile {
        let first = try XCTUnwrap(localDay(made, "America/Los_Angeles"))
        let own = [first, try XCTUnwrap(siteNextDay(first))].map { (day: $0, isOn: isSchoolDay($0)) }
        let held = days ?? own
        let entries: [[String: Any]] = held.map { day in
            return day.isOn ? ["state": "forecast", "p_no_school": 0.3, "p_delay": 0.0, "reasons": [0]] : ["state": "no_threat"]
        }
        let entry: [String: Any] = ["district": district, "time_zone": zone, "neighbors": [], "days": entries]
        let file: [String: Any] = [
            "schema_version": 1, "generated_at": LiveRunTests.World.instant(made), "directory": stamp(directory ?? self.directory), "days": held.map { $0.day },
            "districts": [entry],
        ]
        return try XCTUnwrap(parsePredictions(json(file)), "the chance file does not read")
    }

    private func record() throws -> SchoolRecord {
        let row: [Any] = [
            "000000000002", "Synthetic School", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA", NSNull(), NSNull(), "06", "08", NSNull(),
            NSNull(), [Any](),
        ]
        return try XCTUnwrap(recordOf(json(row), index: 1, directory: directory, shown: "Synthetic Middle School B", districtShown: "Synthetic District One"))
    }

    private func input(_ place: Place, _ closings: ClosingsFile?, _ predictions: PredictionsFile?, now: Int64) throws -> MySchoolInput {
        let school = try record()
        return MySchoolInput(
            closings: closings, predictions: predictions, season: nil, school: 1, record: school, schoolZone: toldSchoolZone(predictions, record: school),
            viewerZone: place.viewer ?? place.zone, now: now
        )
    }

    /// The screen's input at a moment, on the newest files there would be.
    private func newest(_ place: Place, now: Int64) throws -> MySchoolInput {
        let half = now / halfHour * halfHour
        let key = "\(place.zone) \(half)"
        if made[key] == nil {
            made[key] = try predictions(half, zone: place.zone)
        }
        return try input(place, closings(now / (5 * minute) * (5 * minute), place.posted), made[key], now: now)
    }

    private func model(_ place: Place, now: Int64) throws -> CallItModel {
        return callItModel(CallItBook(), try newest(place, now: now))
    }

    /// The screen of the same files at a later moment.
    private func model(_ input: MySchoolInput, at now: Int64) -> CallItModel {
        return callItModel(CallItBook(), MySchoolInput(
            closings: input.closings, predictions: input.predictions, season: nil, school: 1, record: input.record, schoolZone: input.schoolZone,
            viewerZone: input.viewerZone, now: now
        ))
    }

    /// What stands in the tab's one place: the question's words, or the line without the part that
    /// never changes.
    private func said(_ model: CallItModel) -> String {
        if let question = model.question {
            return question.canPick ? question.asks.drawnString : "a question that cannot be answered"
        }
        let line = (model.line?.drawnString ?? "nothing").replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ")
        let always = "Your next pick shows up here "
        return line.hasPrefix(always) ? String(line.dropFirst(always.count)) : line
    }

    private func moment(_ day: String, _ hour: Int64, _ minutes: Int64 = 0, _ zone: String = "America/New_York") throws -> Int64 {
        return try XCTUnwrap(atWall(day, hour * 60 + minutes, zone))
    }

    /// Every change of what the tab says, looked at each half hour and at the last millisecond
    /// before it: "Sun, Jan 10, 9:00 PM: on Monday.", on the school's clock.
    private func changes(_ place: Place, _ from: String, _ to: String) throws -> [String] {
        var told: [String] = []
        var last = ""
        var tick = try moment(from, 0, 0, place.zone)
        let end = try moment(to, 0, 0, place.zone)
        while tick <= end {
            for now in told.isEmpty ? [tick] : [tick - 1, tick] {
                let words = said(try model(place, now: now))
                if words != last {
                    let day = try SiteFormat.day(XCTUnwrap(localDay(now, place.zone))).drawnString
                    let time = try SiteFormat.time(now, zone: place.zone).drawnString
                    told.append("\(day), \(time): \(words)".replacingOccurrences(of: SiteFormat.noBreakSpace, with: " "))
                    last = words
                }
            }
            tick += halfHour
        }
        return told
    }

    // What it says, hour by hour ---------------------------------------------------------------

    /// A whole week at a school in New York. On Sunday the chance file holds Monday from 3 AM there,
    /// midnight in Los Angeles; on a school day today's own chance leads until 7:30 AM.
    func testAWeek() throws {
        XCTAssertEqual(try changes(Place(), "2027-01-10", "2027-01-18"), [
            "Sun, Jan 10, 12:00 AM: later today.", "Sun, Jan 10, 3:00 AM: Closed or open Monday?", "Sun, Jan 10, 9:00 PM: on Monday.",
            "Mon, Jan 11, 12:00 AM: later today.", "Mon, Jan 11, 7:30 AM: Closed or open Tuesday?", "Mon, Jan 11, 9:00 PM: on Tuesday.",
            "Tue, Jan 12, 12:00 AM: later today.", "Tue, Jan 12, 7:30 AM: Closed or open Wednesday?", "Tue, Jan 12, 9:00 PM: on Wednesday.",
            "Wed, Jan 13, 12:00 AM: later today.", "Wed, Jan 13, 7:30 AM: Closed or open Thursday?", "Wed, Jan 13, 9:00 PM: on Thursday.",
            "Thu, Jan 14, 12:00 AM: later today.", "Thu, Jan 14, 7:30 AM: Closed or open Friday?", "Thu, Jan 14, 9:00 PM: on Sunday.",
            "Sun, Jan 17, 12:00 AM: later today.", "Sun, Jan 17, 3:00 AM: Closed or open Monday?", "Sun, Jan 17, 9:00 PM: on Monday.",
            "Mon, Jan 18, 12:00 AM: later today.",
        ])
        // In Los Angeles the file turns with the school's own day: no wait on Sunday.
        let west = try changes(Place(zone: "America/Los_Angeles"), "2027-01-15", "2027-01-18")
        XCTAssertEqual(west, [
            "Fri, Jan 15, 12:00 AM: on Sunday.", "Sun, Jan 17, 12:00 AM: Closed or open Monday?", "Sun, Jan 17, 9:00 PM: on Monday.",
            "Mon, Jan 18, 12:00 AM: later today.",
        ])
    }

    /// Tuesday posted since Monday began: Monday has no pick to make, and Tuesday's own row leaves
    /// Wednesday's chance to lead all of Tuesday.
    func testADayPosted() throws {
        XCTAssertEqual(try changes(Place(posted: ["2027-01-12"]), "2027-01-11", "2027-01-13"), [
            "Mon, Jan 11, 12:00 AM: on Tuesday.", "Tue, Jan 12, 12:00 AM: later today.", "Tue, Jan 12, 3:00 AM: Closed or open Wednesday?",
            "Tue, Jan 12, 9:00 PM: on Wednesday.", "Wed, Jan 13, 12:00 AM: later today.",
        ])
        // A Friday posted, seen on Thursday: Monday's pick is the next.
        XCTAssertEqual(try changes(Place(posted: ["2027-01-15"]), "2027-01-14", "2027-01-16"), ["Thu, Jan 14, 12:00 AM: on Sunday."])
        // Three days in a row, a closing, a delay and a day of remote learning: the first pick after them all.
        let west = Place(zone: "America/Los_Angeles", posted: ["2027-01-13", "2027-01-14", "2027-01-15"])
        XCTAssertEqual(said(try model(west, now: moment("2027-01-12", 12, 0, west.zone))), "on Sunday.")
        XCTAssertEqual(said(try model(west, now: moment("2027-01-12", 22, 0, west.zone))), "on Sunday.")
    }

    func testThanksgiving() throws {
        XCTAssertEqual(try changes(Place(), "2026-11-24", "2026-11-30"), [
            "Tue, Nov 24, 12:00 AM: later today.", "Tue, Nov 24, 7:30 AM: Closed or open Wednesday?", "Tue, Nov 24, 9:00 PM: on Sunday.",
            "Sun, Nov 29, 12:00 AM: later today.", "Sun, Nov 29, 3:00 AM: Closed or open Monday?", "Sun, Nov 29, 9:00 PM: on Monday.",
            "Mon, Nov 30, 12:00 AM: later today.",
        ])
    }

    /// Both ends of the winter break: the date comes with the weekday as soon as the break is what
    /// lies before the pick, the evening of the last day but one, and until the break is over.
    func testTheWinterBreak() throws {
        XCTAssertEqual(try changes(Place(), "2026-12-22", "2027-01-05"), [
            "Tue, Dec 22, 12:00 AM: later today.", "Tue, Dec 22, 7:30 AM: Closed or open Wednesday?", "Tue, Dec 22, 9:00 PM: Sunday, Jan 3.",
            "Sun, Jan 3, 12:00 AM: later today.", "Sun, Jan 3, 3:00 AM: Closed or open Monday?", "Sun, Jan 3, 9:00 PM: Monday, Jan 4.",
            "Mon, Jan 4, 12:00 AM: later today.", "Mon, Jan 4, 7:30 AM: Closed or open Tuesday?", "Mon, Jan 4, 9:00 PM: on Tuesday.",
            "Tue, Jan 5, 12:00 AM: later today.",
        ])
        // A school that posts one more day off: its pick is Tuesday's, still told by its date.
        XCTAssertEqual(try changes(Place(posted: ["2027-01-04"]), "2027-01-01", "2027-01-04"), [
            "Fri, Jan 1, 12:00 AM: Monday, Jan 4.", "Mon, Jan 4, 12:00 AM: later today.",
        ])
    }

    func testTheSummer() throws {
        XCTAssertEqual(try changes(Place(), "2027-06-14", "2027-06-20"), [
            "Mon, Jun 14, 12:00 AM: later today.", "Mon, Jun 14, 7:30 AM: Closed or open Tuesday?", "Mon, Jun 14, 9:00 PM: Sunday, Aug 15.",
        ])
        XCTAssertEqual(try changes(Place(), "2027-08-13", "2027-08-16"), [
            "Fri, Aug 13, 12:00 AM: Sunday, Aug 15.", "Sun, Aug 15, 12:00 AM: later today.", "Sun, Aug 15, 3:00 AM: Closed or open Monday?",
            "Sun, Aug 15, 9:00 PM: Monday, Aug 16.", "Mon, Aug 16, 12:00 AM: later today.",
        ])
    }

    /// Picks open and close on the school's clock; "today" is the reader's. One west of the school who
    /// is still on the day before reads the weekday until their own midnight, and one ahead of it reads
    /// "later today" from theirs.
    func testAReaderOnAnotherClock() throws {
        XCTAssertEqual(try changes(Place(viewer: "America/Los_Angeles"), "2027-01-16", "2027-01-18"), [
            "Sat, Jan 16, 12:00 AM: on Sunday.", "Sun, Jan 17, 3:00 AM: Closed or open Monday?", "Sun, Jan 17, 9:00 PM: on Monday.",
        ])
        XCTAssertEqual(try changes(Place(viewer: "Pacific/Honolulu"), "2027-01-17", "2027-01-19"), [
            "Sun, Jan 17, 12:00 AM: on Sunday.", "Sun, Jan 17, 3:00 AM: Closed or open Monday?", "Sun, Jan 17, 9:00 PM: on Monday.",
            "Mon, Jan 18, 5:00 AM: later today.", "Mon, Jan 18, 7:30 AM: Closed or open Tuesday?", "Mon, Jan 18, 9:00 PM: on Tuesday.",
        ])
        // Three hours ahead: picks close as the reader's own Monday begins.
        XCTAssertEqual(try changes(Place(zone: "America/Los_Angeles", viewer: "America/New_York"), "2027-01-14", "2027-01-19"), [
            "Thu, Jan 14, 12:00 AM: later today.", "Thu, Jan 14, 7:30 AM: Closed or open Friday?", "Thu, Jan 14, 9:00 PM: on Sunday.",
            "Sat, Jan 16, 9:00 PM: later today.", "Sun, Jan 17, 12:00 AM: Closed or open Monday?", "Sun, Jan 17, 9:00 PM: later today.",
            "Mon, Jan 18, 7:30 AM: Closed or open Tuesday?", "Mon, Jan 18, 9:00 PM: later today.",
        ])
        // One hour ahead, over the end of the winter break.
        XCTAssertEqual(try changes(Place(zone: "America/Chicago", viewer: "America/New_York"), "2027-01-02", "2027-01-04"), [
            "Sat, Jan 2, 12:00 AM: Sunday, Jan 3.", "Sat, Jan 2, 11:00 PM: later today.", "Sun, Jan 3, 2:00 AM: Closed or open Monday?",
            "Sun, Jan 3, 9:00 PM: Monday, Jan 4.", "Sun, Jan 3, 11:00 PM: later today.",
        ])
        // Eighteen hours ahead, 7:30 AM at the school is 1:30 AM on the reader's next day, so that day is the
        // one named; a day off has its pick from its midnight, 6 PM there.
        XCTAssertEqual(try changes(Place(zone: "America/Los_Angeles", viewer: "Pacific/Guam"), "2027-01-14", "2027-01-19"), [
            "Thu, Jan 14, 12:00 AM: on Friday.", "Thu, Jan 14, 6:00 AM: later today.", "Thu, Jan 14, 7:30 AM: Closed or open Friday?",
            "Thu, Jan 14, 9:00 PM: on Sunday.", "Sat, Jan 16, 6:00 AM: later today.", "Sun, Jan 17, 12:00 AM: Closed or open Monday?",
            "Sun, Jan 17, 9:00 PM: on Tuesday.", "Mon, Jan 18, 6:00 AM: later today.", "Mon, Jan 18, 7:30 AM: Closed or open Tuesday?",
            "Mon, Jan 18, 9:00 PM: on Wednesday.",
        ])
        // A phone set to a zone the app has no clock for is told the school's own day.
        let now = try moment("2027-01-18", 6)
        var nowhere = try input(Place(), closings(now, []), predictions(now, zone: "America/New_York"), now: now)
        nowhere = MySchoolInput(
            closings: nowhere.closings, predictions: nowhere.predictions, season: nil, school: 1, record: nowhere.record, schoolZone: nowhere.schoolZone,
            viewerZone: nil, now: now
        )
        XCTAssertEqual(said(callItModel(CallItBook(), nowhere)), "later today.")
    }

    // Whether it comes true ----------------------------------------------------------------------

    /// Whatever the line says, on five clocks and for readers on others, through an ordinary week,
    /// posted days, Thanksgiving, both ends of the long breaks and both clock changes: the next pick
    /// that can be made is made on the very day named, the reader's own or, where that is still the day
    /// before, the school's; and it is "later today" on that day of the reader's and on no other.
    func testTheDayNamedIsTheDayOfTheNextPick() throws {
        let weeks: [(from: String, to: String, posted: [String])] = [
            ("2027-01-10", "2027-01-19", []),
            ("2027-01-10", "2027-01-19", ["2027-01-12", "2027-01-13", "2027-01-15"]),
            ("2026-11-23", "2026-12-01", []),
            ("2026-12-21", "2027-01-06", ["2027-01-04"]),
            ("2027-08-12", "2027-08-18", []),
            ("2026-10-31", "2026-11-04", []),
            ("2027-03-12", "2027-03-17", []),
        ]
        let clocks = [
            ("America/New_York", ["America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Pacific/Auckland"]), ("America/Chicago", ["America/New_York"]),
            ("America/Denver", ["America/Denver", "Europe/London"]), ("America/Phoenix", ["America/Chicago"]),
            ("America/Los_Angeles", ["America/Los_Angeles", "America/New_York", "Asia/Tokyo", "Pacific/Kiritimati"]),
        ]
        var lines = 0
        for week in weeks {
            for (zone, viewers) in clocks {
                for viewer in viewers {
                    let place = Place(zone: zone, viewer: viewer, posted: week.posted)
                    let start = try moment(week.from, 0, 0, zone)
                    var tick = try moment(week.to, 12, 0, zone)
                    var pick: Int64?
                    // Backwards, so that the next pick is known at every moment. Each hour and a half meets
                    // midnight, 3 AM, 7:30 AM and 9 PM.
                    while tick >= start {
                        for now in [tick, tick - 1] {
                            let shown = try model(place, now: now)
                            if shown.question?.canPick == true {
                                pick = now
                            } else if let at = pick {
                                lines += 1
                                let day = max(try XCTUnwrap(localDay(at, zone)), try XCTUnwrap(localDay(at, viewer)))
                                let words = said(shown)
                                let here = "\(zone) in \(viewer), \(LiveRunTests.World.instant(now)): \(words) The pick is on \(day)."
                                if localDay(now, viewer) == day {
                                    XCTAssertEqual(words, "later today.", here)
                                    continue
                                }
                                let date = try SiteFormat.weekdayAndDay(day).drawnString.replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ")
                                XCTAssertTrue(["on \(try SiteFormat.weekday(day).drawnString).", "\(date)."].contains(words), here)
                            }
                        }
                        tick -= 3 * halfHour
                    }
                }
            }
        }
        XCTAssertGreaterThan(lines, 4_000)
    }

    /// Beside My School's own line, for a reader on the school's clock: the two tabs never name two days.
    func testItNamesTheDayMySchoolNames() throws {
        var both = 0
        for (from, to) in [("2027-01-14", "2027-01-19"), ("2026-12-22", "2027-01-05"), ("2027-06-14", "2027-06-18")] {
            var now = try moment(from, 0)
            let end = try moment(to, 0)
            while now < end {
                let input = try input(Place(), closings(now, []), predictions(now, zone: "America/New_York"), now: now)
                if case .nothing(let nothing) = mySchoolModel(input).lead, let wait = nothing.wait?.drawnString {
                    both += 1
                    let when = try XCTUnwrap(["later today", "on Sunday", "Sunday, Jan\u{A0}3", "Sunday, Aug\u{A0}15"].first { wait.contains($0) }, wait)
                    XCTAssertEqual(callItModel(CallItBook(), input).line?.drawnString, "Your next pick shows up here \(when).", wait)
                }
                now += halfHour
            }
        }
        XCTAssertGreaterThan(both, 500)
    }

    // Where no day is sure -------------------------------------------------------------------------

    func testNoDayIsNamedWhereItIsNotSure() throws {
        // Monday, 10 PM: with the files whole the next pick is Wednesday's.
        let place = Place()
        let now = try moment("2027-01-11", 22)
        let other = DirectoryStamp(generatedOn: "2027-01-11", schools: 7, districts: 2)
        func line(_ closings: ClosingsFile?, _ predictions: PredictionsFile?) throws -> String? {
            return callItModel(CallItBook(), try input(place, closings, predictions, now: now)).line?.drawnString
        }
        let rows = try closings(now, [])
        let chances = try predictions(now, zone: place.zone)
        let unsure = "Your next pick shows up here the day before school."
        XCTAssertEqual(try line(rows, chances), "Your next pick shows up here on Tuesday.")
        XCTAssertEqual(try line(rows, nil), unsure, "no chance file")
        XCTAssertEqual(try line(rows, predictions(now - 90 * minute, zone: place.zone)), "Your next pick shows up here on Tuesday.")
        XCTAssertEqual(try line(rows, predictions(now - 90 * minute - 1_000, zone: place.zone)), unsure, "one too old")
        XCTAssertEqual(try line(rows, predictions(now, zone: place.zone, directory: other)), unsure, "one of another edition")
        XCTAssertEqual(try line(rows, predictions(now, zone: place.zone, district: 1)), unsure, "one without the school")
        XCTAssertEqual(try line(closings(now, [], directory: other), chances), unsure, "a closings file of another edition")
        XCTAssertEqual(try line(nil, chances), "Snowlight can\u{2019}t reach its data right now.")
        // The file and the calendar differ on tomorrow, either way, or the file has no tomorrow on its first day.
        for days in [
            [(day: "2027-01-11", isOn: true), (day: "2027-01-12", isOn: false)], [(day: "2027-01-11", isOn: true)],
            [(day: "2027-01-10", isOn: false), (day: "2027-01-11", isOn: true), (day: "2027-01-12", isOn: false)],
        ] {
            XCTAssertEqual(try line(rows, predictions(now, zone: place.zone, days: days)), unsure, "\(days)")
        }
        let saturday = try moment("2027-01-15", 22)
        let odd = try predictions(saturday, zone: place.zone, days: [(day: "2027-01-15", isOn: true), (day: "2027-01-16", isOn: true)])
        XCTAssertEqual(callItModel(CallItBook(), try input(place, closings(saturday, []), odd, now: saturday)).line?.drawnString, unsure)
    }

    /// A phone whose clock is slow: a file made after 9 PM says that picks for tomorrow are over.
    func testAFileMadeAfterNineClosesThePicksOfASlowPhone() throws {
        let slow = try moment("2027-01-11", 20, 50)
        let late = try moment("2027-01-11", 21, 1)
        let place = Place()
        for (rows, chances) in [(late, slow), (slow, late)] {
            let shown = callItModel(CallItBook(), try input(place, closings(rows, []), predictions(chances, zone: place.zone), now: slow))
            XCTAssertEqual(said(shown), "on Tuesday.")
        }
    }

    // The turn ---------------------------------------------------------------------------------------

    /// With the tab left open and no new file: the screen is looked at again by the time its words
    /// change, whatever they change to and from.
    func testTheScreenIsLookedAtAgainWhenItsWordsChange() throws {
        var turns = 0
        let places = [
            (Place(), "2027-01-09"), (Place(viewer: "Pacific/Honolulu"), "2027-01-09"), (Place(viewer: "America/Los_Angeles"), "2027-01-10"),
            (Place(zone: "America/Los_Angeles", viewer: "America/New_York"), "2027-01-10"), (Place(zone: "America/Chicago", posted: ["2027-01-12"]), "2027-01-10"),
            (Place(posted: ["2027-01-04"]), "2027-01-02"), (Place(zone: "America/Chicago", viewer: "America/New_York"), "2027-01-10"),
            (Place(zone: "America/Los_Angeles", viewer: "Pacific/Guam"), "2027-01-13"),
        ]
        for (place, from) in places {
            var tick = try moment(from, 0, 0, place.zone)
            let end = tick + 3 * 24 * 60 * minute
            while tick < end {
                // Files a quarter of an hour old, so that every turn is met by a look from before it.
                let looked = tick - 15 * minute
                let input = try newest(place, now: looked)
                let shown = said(model(input, at: looked))
                let again = looked + (try XCTUnwrap(model(input, at: looked).nextLook))
                for later in stride(from: looked + 5 * minute, through: looked + 60 * minute, by: 5 * 60_000) {
                    let then = said(model(input, at: later))
                    if then != shown {
                        turns += 1
                        XCTAssertLessThanOrEqual(again, later + 250, "\(place) at \(LiveRunTests.World.instant(looked)): \(shown), then \(then)")
                        break
                    }
                }
                tick += halfHour
            }
        }
        XCTAssertGreaterThan(turns, 30)
    }

    /// The same as the tab runs it: each look says when to look again, and at the reader's midnight the line
    /// turns, whether the school's is past, is the same or is still to come.
    func testTheLineTurnsAtMidnightWithTheTabLeftOpen() throws {
        for (zone, viewer) in [
            ("America/New_York", "America/New_York"), ("America/New_York", "America/Los_Angeles"), ("America/Los_Angeles", "America/New_York"),
        ] {
            let midnight = try moment("2027-01-10", 0, 0, viewer)
            let input = try newest(Place(zone: zone, viewer: viewer), now: midnight - 20 * minute)
            var now = input.now
            var told: [String] = []
            while now < midnight + minute {
                let shown = model(input, at: now)
                if told.last != said(shown) {
                    told.append(said(shown))
                }
                if said(shown) == "later today." {
                    XCTAssertLessThanOrEqual(now, midnight + 250, viewer)
                    break
                }
                now += try XCTUnwrap(shown.nextLook)
            }
            XCTAssertEqual(told, ["on Sunday.", "later today."], viewer)
        }
    }
}
