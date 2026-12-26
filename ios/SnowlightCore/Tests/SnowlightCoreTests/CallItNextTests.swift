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
    private func model(_ input: MySchoolInput, at now: Int64, _ book: CallItBook = CallItBook()) -> CallItModel {
        return callItModel(book, MySchoolInput(
            closings: input.closings, predictions: input.predictions, season: nil, school: 1, record: input.record, schoolZone: input.schoolZone,
            viewerZone: input.viewerZone, now: now
        ))
    }

    /// What stands in the tab's one place: the question's words, or the day of the two lines: "on Monday.", and with "Picks for Monday are locked." before it "[Monday closed] on Monday."
    private func said(_ model: CallItModel) -> String {
        if let question = model.question {
            return question.tiles.allSatisfy { $0.canTap } ? question.asks.drawnString : "a question that cannot be answered"
        }
        // As the days are told in the tables below: "on Monday." for "No pick tonight. Come back Monday."
        let line = Heard.rest(model) ?? "nothing"
        let parts = line.components(separatedBy: "Come back ")
        guard parts.count == 2 else {
            return line
        }
        let days = ["Sunday.", "Monday.", "Tuesday.", "Wednesday.", "Thursday.", "Friday.", "Saturday."]
        let when = days.contains(parts[1]) ? "on " + parts[1] : parts[1]
        guard parts[0].hasPrefix("Picks for ") else {
            XCTAssertEqual(parts[0], ["later today.", "the night before school."].contains(when) ? "No pick yet. " : "No pick tonight. ")
            return when
        }
        return "[" + parts[0].dropFirst(10).replacingOccurrences(of: " are locked. ", with: " closed] ") + when
    }

    /// The day alone that the line names, whatever has closed.
    private func when(_ model: CallItModel) -> String {
        return said(model).components(separatedBy: " closed] ").last ?? ""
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

    // When picks open and close ------------------------------------------------------------------

    /// From 3:30 PM to 9 PM on the school's clock the day before, on seven clocks, on a school day, a Sunday and
    /// the Sundays both clock changes fall on (neither Phoenix nor Honolulu has them): nothing a minute or a
    /// millisecond sooner, and nothing in the morning.
    func testPicksOpenAtHalfPastThreeOnTheSchoolsClock() throws {
        let zones = [
            "America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu",
        ]
        for zone in zones {
            for (eve, day) in [("2027-01-11", "2027-01-12"), ("2027-01-10", "2027-01-11"), ("2026-11-01", "2026-11-02"), ("2027-03-14", "2027-03-15")] {
                func offered(_ hour: Int64, _ minutes: Int64, less: Int64 = 0) throws -> String? {
                    return callItOffer(try newest(Place(zone: zone), now: moment(eve, hour, minutes, zone) - less))?.day
                }
                let here = "\(zone), \(eve)"
                for (hour, minutes) in [(0, 0), (4, 0), (7, 30), (12, 0), (15, 29)] as [(Int64, Int64)] {
                    XCTAssertNil(try offered(hour, minutes), "\(here) at \(hour):\(minutes)")
                }
                XCTAssertNil(try offered(15, 30, less: 1), here)
                XCTAssertEqual(try offered(15, 30), day, here)
                XCTAssertEqual(try offered(21, 0, less: 1), day, here)
                XCTAssertNil(try offered(21, 0), here)
                // The same hours by the count itself: nothing in the clock changes moves them.
                let opens = try moment(eve, 15, 30, zone)
                XCTAssertEqual(callItOpens(try newest(Place(zone: zone), now: opens - 1)), opens, here)
                XCTAssertNil(callItOpens(try newest(Place(zone: zone), now: opens)), here)
                XCTAssertEqual(try moment(eve, 21, 0, zone) - opens, 330 * minute, here)
            }
        }
        // With no chance file that speaks for the school no hour opens them.
        let early = try moment("2027-01-11", 12)
        XCTAssertNil(callItOpens(try input(Place(), closings(early, []), nil, now: early)))
    }

    /// Each evening of a whole school year at 7 PM: a pick for every school day of the calendar but the
    /// thirteen many schools take off, though the site has a chance for those too.
    func testTheEveningsOfASchoolYear() throws {
        var none: [String] = []
        var picks = 0
        var eve = "2026-08-16"
        while eve < "2027-06-15" {
            let day = try XCTUnwrap(siteNextDay(eve))
            let input = try newest(Place(), now: moment(eve, 19))
            let offer = callItOffer(input)
            XCTAssertEqual(callItChance(input)?.headline.day, isSchoolDay(day) ? day : nil, eve)
            if let found = offer {
                XCTAssertEqual(found.day, day)
                picks += 1
            } else if isSchoolDay(day) {
                none.append(day)
            }
            eve = day
        }
        XCTAssertEqual(none, [
            "2026-10-12", "2026-11-03", "2026-11-11", "2026-11-23", "2026-11-24", "2026-11-25", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23",
            "2027-01-18", "2027-02-15", "2027-03-26",
        ])
        XCTAssertEqual(picks, 195)
    }

    // What it says, hour by hour ---------------------------------------------------------------

    /// A whole week at a school in New York: from 9 PM to midnight the line says which day's picks have closed.
    func testAWeek() throws {
        XCTAssertEqual(try changes(Place(), "2027-01-24", "2027-02-01"), [
            "Sun, Jan 24, 12:00 AM: later today.", "Sun, Jan 24, 3:30 PM: Closed or open Monday?", "Sun, Jan 24, 9:00 PM: [Monday closed] on Monday.",
            "Mon, Jan 25, 12:00 AM: later today.", "Mon, Jan 25, 3:30 PM: Closed or open Tuesday?",
            "Mon, Jan 25, 9:00 PM: [Tuesday closed] on Tuesday.", "Tue, Jan 26, 12:00 AM: later today.",
            "Tue, Jan 26, 3:30 PM: Closed or open Wednesday?", "Tue, Jan 26, 9:00 PM: [Wednesday closed] on Wednesday.",
            "Wed, Jan 27, 12:00 AM: later today.", "Wed, Jan 27, 3:30 PM: Closed or open Thursday?",
            "Wed, Jan 27, 9:00 PM: [Thursday closed] on Thursday.", "Thu, Jan 28, 12:00 AM: later today.",
            "Thu, Jan 28, 3:30 PM: Closed or open Friday?", "Thu, Jan 28, 9:00 PM: [Friday closed] on Sunday.", "Fri, Jan 29, 12:00 AM: on Sunday.",
            "Sun, Jan 31, 12:00 AM: later today.", "Sun, Jan 31, 3:30 PM: Closed or open Monday?", "Sun, Jan 31, 9:00 PM: [Monday closed] on Monday.",
            "Mon, Feb 1, 12:00 AM: later today.",
        ])
        // Whenever its chance file turns: in Los Angeles that is with the school's own day.
        let west = try changes(Place(zone: "America/Los_Angeles"), "2027-01-22", "2027-01-25")
        XCTAssertEqual(west, [
            "Fri, Jan 22, 12:00 AM: on Sunday.", "Sun, Jan 24, 12:00 AM: later today.", "Sun, Jan 24, 3:30 PM: Closed or open Monday?",
            "Sun, Jan 24, 9:00 PM: [Monday closed] on Monday.", "Mon, Jan 25, 12:00 AM: later today.",
        ])
    }

    /// Tuesday posted since Monday began: Monday has no pick to make, and Wednesday's opens on Tuesday at the
    /// same hour as on any day.
    func testADayPosted() throws {
        XCTAssertEqual(try changes(Place(posted: ["2027-01-12"]), "2027-01-11", "2027-01-13"), [
            "Mon, Jan 11, 12:00 AM: on Tuesday.", "Tue, Jan 12, 12:00 AM: later today.", "Tue, Jan 12, 3:30 PM: Closed or open Wednesday?",
            "Tue, Jan 12, 9:00 PM: [Wednesday closed] on Wednesday.", "Wed, Jan 13, 12:00 AM: later today.",
        ])
        // A Friday posted, seen on Thursday: Monday's pick is the next.
        XCTAssertEqual(try changes(Place(posted: ["2027-01-22"]), "2027-01-21", "2027-01-23"), ["Thu, Jan 21, 12:00 AM: on Sunday."])
        // Three days in a row, a closing, a delay and a day of remote learning: the first pick after them all.
        let west = Place(zone: "America/Los_Angeles", posted: ["2027-01-20", "2027-01-21", "2027-01-22"])
        XCTAssertEqual(said(try model(west, now: moment("2027-01-19", 12, 0, west.zone))), "on Sunday.")
        XCTAssertEqual(said(try model(west, now: moment("2027-01-19", 22, 0, west.zone))), "on Sunday.")
    }

    /// The Mondays, and the Friday, many schools take off: the pick before one is made for the day before it,
    /// and the next on the day off itself, for the day after it.
    func testTheDaysManySchoolsTakeOff() throws {
        XCTAssertEqual(try changes(Place(), "2027-01-14", "2027-01-20"), [
            "Thu, Jan 14, 12:00 AM: later today.", "Thu, Jan 14, 3:30 PM: Closed or open Friday?", "Thu, Jan 14, 9:00 PM: [Friday closed] on Monday.",
            "Fri, Jan 15, 12:00 AM: on Monday.", "Mon, Jan 18, 12:00 AM: later today.", "Mon, Jan 18, 3:30 PM: Closed or open Tuesday?",
            "Mon, Jan 18, 9:00 PM: [Tuesday closed] on Tuesday.", "Tue, Jan 19, 12:00 AM: later today.",
            "Tue, Jan 19, 3:30 PM: Closed or open Wednesday?", "Tue, Jan 19, 9:00 PM: [Wednesday closed] on Wednesday.",
            "Wed, Jan 20, 12:00 AM: later today.",
        ])
        // Good Friday, then the weekend.
        XCTAssertEqual(try changes(Place(), "2027-03-24", "2027-03-29"), [
            "Wed, Mar 24, 12:00 AM: later today.", "Wed, Mar 24, 3:30 PM: Closed or open Thursday?",
            "Wed, Mar 24, 9:00 PM: [Thursday closed] on Sunday.", "Thu, Mar 25, 12:00 AM: on Sunday.", "Sun, Mar 28, 12:00 AM: later today.",
            "Sun, Mar 28, 3:30 PM: Closed or open Monday?", "Sun, Mar 28, 9:00 PM: [Monday closed] on Monday.", "Mon, Mar 29, 12:00 AM: later today.",
        ])
        // Election Day, a Tuesday: Monday has no pick.
        XCTAssertEqual(try changes(Place(), "2026-11-01", "2026-11-04"), [
            "Sun, Nov 1, 12:00 AM: later today.", "Sun, Nov 1, 3:30 PM: Closed or open Monday?", "Sun, Nov 1, 9:00 PM: [Monday closed] on Tuesday.",
            "Mon, Nov 2, 12:00 AM: on Tuesday.", "Tue, Nov 3, 12:00 AM: later today.", "Tue, Nov 3, 3:30 PM: Closed or open Wednesday?",
            "Tue, Nov 3, 9:00 PM: [Wednesday closed] on Wednesday.", "Wed, Nov 4, 12:00 AM: later today.",
        ])
    }

    /// The week of Thanksgiving has no pick: the Sunday after it is ten days off when the last closes, so it is
    /// told by its date until it is less than a week ahead. "On Sunday" alone would be the 22nd.
    func testThanksgiving() throws {
        XCTAssertEqual(try changes(Place(), "2026-11-19", "2026-11-30"), [
            "Thu, Nov 19, 12:00 AM: later today.", "Thu, Nov 19, 3:30 PM: Closed or open Friday?",
            "Thu, Nov 19, 9:00 PM: [Friday closed] Sunday, Nov 29.", "Fri, Nov 20, 12:00 AM: Sunday, Nov 29.", "Mon, Nov 23, 12:00 AM: on Sunday.",
            "Sun, Nov 29, 12:00 AM: later today.", "Sun, Nov 29, 3:30 PM: Closed or open Monday?", "Sun, Nov 29, 9:00 PM: [Monday closed] on Monday.",
            "Mon, Nov 30, 12:00 AM: later today.",
        ])
        // By the reader's own day: for one in Honolulu Sunday the 22nd lasts until 5 AM on Monday in New York.
        XCTAssertEqual(try changes(Place(viewer: "Pacific/Honolulu"), "2026-11-20", "2026-11-28"), [
            "Fri, Nov 20, 12:00 AM: Sunday, Nov 29.", "Mon, Nov 23, 5:00 AM: on Sunday.",
        ])
    }

    /// Both ends of the winter break, from the last day before the week and a half many schools take off: the
    /// date comes with the weekday as soon as the break is what lies before the pick, and until it is over.
    func testTheWinterBreak() throws {
        XCTAssertEqual(try changes(Place(), "2026-12-16", "2027-01-05"), [
            "Wed, Dec 16, 12:00 AM: later today.", "Wed, Dec 16, 3:30 PM: Closed or open Thursday?",
            "Wed, Dec 16, 9:00 PM: [Thursday closed] Sunday, Jan 3.", "Thu, Dec 17, 12:00 AM: Sunday, Jan 3.", "Sun, Jan 3, 12:00 AM: later today.",
            "Sun, Jan 3, 3:30 PM: Closed or open Monday?", "Sun, Jan 3, 9:00 PM: [Monday closed] Monday, Jan 4.",
            "Mon, Jan 4, 12:00 AM: later today.", "Mon, Jan 4, 3:30 PM: Closed or open Tuesday?", "Mon, Jan 4, 9:00 PM: [Tuesday closed] on Tuesday.",
            "Tue, Jan 5, 12:00 AM: later today.",
        ])
        // A school that posts one more day off: its pick is Tuesday's, still told by its date.
        XCTAssertEqual(try changes(Place(posted: ["2027-01-04"]), "2027-01-01", "2027-01-04"), [
            "Fri, Jan 1, 12:00 AM: Monday, Jan 4.", "Mon, Jan 4, 12:00 AM: later today.",
        ])
        // A Monday, January 3, is one of those days: Tuesday's pick is the first.
        XCTAssertEqual(try changes(Place(), "2028-01-01", "2028-01-04"), [
            "Sat, Jan 1, 12:00 AM: Monday, Jan 3.", "Mon, Jan 3, 12:00 AM: later today.", "Mon, Jan 3, 3:30 PM: Closed or open Tuesday?",
            "Mon, Jan 3, 9:00 PM: [Tuesday closed] on Tuesday.", "Tue, Jan 4, 12:00 AM: later today.",
        ])
    }

    /// Every word of the tab for a person who has never picked, where no pick can be made: in the winter break, on
    /// its last day and on a Friday, down to how it works, which stands there as on a first evening.
    func testAFreshScreenWithNoPickToMake() throws {
        for (now, callout, line) in [
            (try moment("2026-12-24", 10), ["Synthetic Middle School B"], ["No pick tonight", "No pick tonight", "Come back Sunday, Jan\u{00A0}3", "Come back Sunday, Jan\u{00A0}3"]),
            (try moment("2027-01-03", 9), ["Synthetic Middle School B", "30%"], ["No pick yet", "No pick yet", "Come back later today", "Come back later today"]),
            (try moment("2027-01-08", 19), ["Synthetic Middle School B"], ["No pick tonight", "No pick tonight", "Come back Sunday", "Come back Sunday"]),
        ] {
            XCTAssertEqual(shownTexts(in: try model(Place(), now: now)).map { $0.drawnString }, [
                "My School", "Map", "Call it", "Settings",
            ] + callout + ["Call it", "How it works", "1,000", "1,000 flakes", "0", "Streak 0", "Synthetic Middle School B"] + line)
        }
    }

    func testTheSummer() throws {
        XCTAssertEqual(try changes(Place(), "2027-06-14", "2027-06-20"), [
            "Mon, Jun 14, 12:00 AM: later today.", "Mon, Jun 14, 3:30 PM: Closed or open Tuesday?",
            "Mon, Jun 14, 9:00 PM: [Tuesday closed] Sunday, Aug 15.", "Tue, Jun 15, 12:00 AM: Sunday, Aug 15.",
        ])
        XCTAssertEqual(try changes(Place(), "2027-08-13", "2027-08-16"), [
            "Fri, Aug 13, 12:00 AM: Sunday, Aug 15.", "Sun, Aug 15, 12:00 AM: later today.", "Sun, Aug 15, 3:30 PM: Closed or open Monday?",
            "Sun, Aug 15, 9:00 PM: [Monday closed] Monday, Aug 16.", "Mon, Aug 16, 12:00 AM: later today.",
        ])
    }

    /// Picks open and close on the school's clock; "today" is the reader's. One west of the school who
    /// is still on the day before reads the weekday until their own midnight, and one ahead of it reads
    /// "later today" from theirs.
    func testAReaderOnAnotherClock() throws {
        XCTAssertEqual(try changes(Place(viewer: "America/Los_Angeles"), "2027-01-23", "2027-01-25"), [
            "Sat, Jan 23, 12:00 AM: on Sunday.", "Sun, Jan 24, 3:00 AM: later today.", "Sun, Jan 24, 3:30 PM: Closed or open Monday?",
            "Sun, Jan 24, 9:00 PM: [Monday closed] on Monday.", "Mon, Jan 25, 12:00 AM: on Monday.",
        ])
        XCTAssertEqual(try changes(Place(viewer: "Pacific/Honolulu"), "2027-01-24", "2027-01-26"), [
            "Sun, Jan 24, 12:00 AM: on Sunday.", "Sun, Jan 24, 5:00 AM: later today.", "Sun, Jan 24, 3:30 PM: Closed or open Monday?",
            "Sun, Jan 24, 9:00 PM: [Monday closed] on Monday.", "Mon, Jan 25, 12:00 AM: on Monday.", "Mon, Jan 25, 5:00 AM: later today.",
            "Mon, Jan 25, 3:30 PM: Closed or open Tuesday?", "Mon, Jan 25, 9:00 PM: [Tuesday closed] on Tuesday.",
            "Tue, Jan 26, 12:00 AM: on Tuesday.",
        ])
        // Three hours ahead: picks close as the reader's own Monday begins.
        XCTAssertEqual(try changes(Place(zone: "America/Los_Angeles", viewer: "America/New_York"), "2027-01-21", "2027-01-26"), [
            "Thu, Jan 21, 12:00 AM: later today.", "Thu, Jan 21, 3:30 PM: Closed or open Friday?", "Thu, Jan 21, 9:00 PM: [Friday closed] on Sunday.",
            "Fri, Jan 22, 12:00 AM: on Sunday.", "Sat, Jan 23, 9:00 PM: later today.", "Sun, Jan 24, 3:30 PM: Closed or open Monday?",
            "Sun, Jan 24, 9:00 PM: [Monday closed] later today.", "Mon, Jan 25, 12:00 AM: later today.",
            "Mon, Jan 25, 3:30 PM: Closed or open Tuesday?", "Mon, Jan 25, 9:00 PM: [Tuesday closed] later today.",
            "Tue, Jan 26, 12:00 AM: later today.",
        ])
        // One hour ahead, over the end of the winter break.
        XCTAssertEqual(try changes(Place(zone: "America/Chicago", viewer: "America/New_York"), "2027-01-02", "2027-01-04"), [
            "Sat, Jan 2, 12:00 AM: Sunday, Jan 3.", "Sat, Jan 2, 11:00 PM: later today.", "Sun, Jan 3, 3:30 PM: Closed or open Monday?",
            "Sun, Jan 3, 9:00 PM: [Monday closed] Monday, Jan 4.", "Sun, Jan 3, 11:00 PM: [Monday closed] later today.",
            "Mon, Jan 4, 12:00 AM: later today.",
        ])
        // Eighteen hours ahead, 3:30 PM at the school is 9:30 AM on the reader's next day, so that day is the
        // one named, on a day off as on any other.
        XCTAssertEqual(try changes(Place(zone: "America/Los_Angeles", viewer: "Pacific/Guam"), "2027-01-21", "2027-01-26"), [
            "Thu, Jan 21, 12:00 AM: on Friday.", "Thu, Jan 21, 6:00 AM: later today.", "Thu, Jan 21, 3:30 PM: Closed or open Friday?",
            "Thu, Jan 21, 9:00 PM: [Friday closed] on Monday.", "Fri, Jan 22, 12:00 AM: on Monday.", "Sun, Jan 24, 6:00 AM: later today.",
            "Sun, Jan 24, 3:30 PM: Closed or open Monday?", "Sun, Jan 24, 9:00 PM: [Monday closed] on Tuesday.", "Mon, Jan 25, 12:00 AM: on Tuesday.",
            "Mon, Jan 25, 6:00 AM: later today.", "Mon, Jan 25, 3:30 PM: Closed or open Tuesday?",
            "Mon, Jan 25, 9:00 PM: [Tuesday closed] on Wednesday.", "Tue, Jan 26, 12:00 AM: on Wednesday.",
        ])
        // Nine hours ahead it is half past midnight there, on their next day too; eight hours ahead it is not.
        XCTAssertEqual(try changes(Place(zone: "America/Los_Angeles", viewer: "Europe/Paris"), "2027-01-25", "2027-01-26"), [
            "Mon, Jan 25, 12:00 AM: on Tuesday.", "Mon, Jan 25, 3:00 PM: later today.", "Mon, Jan 25, 3:30 PM: Closed or open Tuesday?",
            "Mon, Jan 25, 9:00 PM: [Tuesday closed] on Wednesday.", "Tue, Jan 26, 12:00 AM: on Wednesday.",
        ])
        XCTAssertEqual(try changes(Place(zone: "America/Los_Angeles", viewer: "Europe/London"), "2027-01-25", "2027-01-26"), [
            "Mon, Jan 25, 12:00 AM: later today.", "Mon, Jan 25, 3:30 PM: Closed or open Tuesday?",
            "Mon, Jan 25, 9:00 PM: [Tuesday closed] later today.", "Tue, Jan 26, 12:00 AM: later today.",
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

    /// Whatever the line says, on six clocks and for readers on others, through ordinary weeks, posted
    /// days, the days many schools take off, both ends of the long breaks and both clock changes: the next
    /// pick that can be made is made on the very day named, the reader's own or, where that is still the day
    /// before, the school's; it is "later today" on that day of the reader's and on no other; and a weekday
    /// alone is one of the reader's next six days.
    func testTheDayNamedIsTheDayOfTheNextPick() throws {
        let weeks: [(from: String, to: String, posted: [String])] = [
            ("2027-01-10", "2027-01-20", []),
            ("2027-01-10", "2027-01-20", ["2027-01-12", "2027-01-13", "2027-01-15"]),
            ("2026-11-18", "2026-12-01", []),
            ("2026-12-16", "2027-01-06", ["2027-01-04"]),
            ("2027-03-24", "2027-03-30", []),
            ("2027-08-12", "2027-08-18", []),
            ("2026-10-30", "2026-11-05", []),
            ("2027-03-12", "2027-03-17", []),
        ]
        let clocks = [
            ("America/New_York", ["America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Pacific/Auckland"]), ("America/Chicago", ["America/New_York"]),
            ("America/Denver", ["America/Denver", "Europe/London"]), ("America/Phoenix", ["America/Chicago"]),
            ("America/Los_Angeles", ["America/Los_Angeles", "America/New_York", "Asia/Tokyo", "Pacific/Kiritimati"]), ("Pacific/Honolulu", ["Pacific/Honolulu", "Europe/Paris"]),
        ]
        var lines = 0
        var dated = 0
        for week in weeks {
            for (zone, viewers) in clocks {
                for viewer in viewers {
                    let place = Place(zone: zone, viewer: viewer, posted: week.posted)
                    // The hours anything can turn at, on the school's clock and at the reader's own midnight.
                    let start = try moment(week.from, 0, 0, zone)
                    var ticks: Set<Int64> = []
                    var day = week.from
                    while day <= week.to {
                        for tick in try [0, 180, 450, 720, 930, 1_260].map({ try moment(day, 0, $0, zone) }) + [moment(day, 0, 0, viewer)] where tick >= start {
                            ticks.insert(tick)
                        }
                        day = try XCTUnwrap(siteNextDay(day))
                    }
                    var pick: Int64?
                    // Backwards, so that the next pick is known at every moment.
                    for tick in ticks.sorted(by: >) {
                        for now in [tick, tick - 1] {
                            let shown = try model(place, now: now)
                            if shown.question?.tiles.allSatisfy({ $0.canTap }) == true {
                                pick = now
                            } else if let at = pick {
                                lines += 1
                                let day = max(try XCTUnwrap(localDay(at, zone)), try XCTUnwrap(localDay(at, viewer)))
                                let words = when(shown)
                                if words == "the night before school." {
                                    // In Honolulu from 10 PM: the file made since Los Angeles' midnight has no today for it.
                                    XCTAssertLessThan(try XCTUnwrap(localDay(now, zone)), try XCTUnwrap(localDay(now, "America/Los_Angeles")), "\(zone), \(now)")
                                    continue
                                }
                                let here = "\(zone) in \(viewer), \(LiveRunTests.World.instant(now)): \(words) The pick is on \(day)."
                                let today = try XCTUnwrap(localDay(now, viewer))
                                if today == day {
                                    XCTAssertEqual(words, "later today.", here)
                                    continue
                                }
                                if words == "on \(try SiteFormat.weekday(day).drawnString)." {
                                    XCTAssertLessThan(try XCTUnwrap(siteDayStart(day)) - XCTUnwrap(siteDayStart(today)), 7 * dayMs, here)
                                    continue
                                }
                                dated += 1
                                let date = try SiteFormat.weekdayAndDay(day).drawnString.replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ")
                                XCTAssertEqual(words, "\(date).", here)
                            }
                        }
                    }
                }
            }
        }
        XCTAssertGreaterThan(lines, 10_000)
        XCTAssertGreaterThan(dated, 3_000)
    }

    /// Beside My School's own line, for a reader on the school's clock, over whole weeks. My School names the day
    /// the site's next chance shows, and the site gives one to every school day of its calendar; the game has no
    /// pick for a day many schools take off. So the two name one day, but where My School's is for such a day:
    /// there the game names the next one's that has a pick.
    func testItNamesTheDayMySchoolNames() throws {
        var same = 0
        var apart: [String] = []
        for (from, to) in [
            ("2026-10-08", "2026-10-13"), ("2026-11-19", "2026-12-01"), ("2026-12-16", "2027-01-05"), ("2027-01-14", "2027-01-26"), ("2027-02-11", "2027-02-17"),
            ("2027-03-24", "2027-03-30"), ("2027-06-14", "2027-06-18"),
        ] {
            var now = try moment(from, 0)
            let end = try moment(to, 0)
            while now < end {
                let input = try newest(Place(), now: now)
                if case .nothing(let nothing) = mySchoolModel(input).lead, let wait = nothing.wait?.drawnString {
                    let days = ["later today", "on Sunday", "Sunday, Jan\u{A0}3", "Sunday, Aug\u{A0}15"]
                    let when = try XCTUnwrap(days.first { wait.contains($0) }, wait)
                    let game = said(callItModel(CallItBook(), input))
                    let today = try XCTUnwrap(localDay(now, "America/New_York"))
                    if game == "\(when).".replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ") {
                        same += 1
                        XCTAssertFalse(isOffForMany(try XCTUnwrap(nextChance(today)).day), "\(today): \(wait)")
                    } else {
                        let line = "\(try SiteFormat.day(today).drawnString): My School \(when), Call it \(game)".replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ")
                        if apart.last != line {
                            apart.append(line)
                        }
                    }
                }
                now += halfHour
            }
        }
        XCTAssertGreaterThan(same, 1_000)
        XCTAssertEqual(apart, [
            // Columbus Day: Tuesday's pick is made on the Monday.
            "Fri, Oct 9: My School on Sunday, Call it on Monday.", "Sat, Oct 10: My School on Sunday, Call it on Monday.",
            "Sun, Oct 11: My School later today, Call it on Monday.",
            // The week of Thanksgiving. From Wednesday on the two name one Sunday again.
            "Fri, Nov 20: My School on Sunday, Call it Sunday, Nov 29.", "Sat, Nov 21: My School on Sunday, Call it Sunday, Nov 29.",
            "Sun, Nov 22: My School later today, Call it Sunday, Nov 29.",
            // The days before the winter break. From Wednesday on, the two name January 3.
            "Fri, Dec 18: My School on Sunday, Call it Sunday, Jan 3.", "Sat, Dec 19: My School on Sunday, Call it Sunday, Jan 3.",
            "Sun, Dec 20: My School later today, Call it Sunday, Jan 3.",
            // The third Mondays of January and February.
            "Fri, Jan 15: My School on Sunday, Call it on Monday.", "Sat, Jan 16: My School on Sunday, Call it on Monday.",
            "Sun, Jan 17: My School later today, Call it on Monday.",
            "Fri, Feb 12: My School on Sunday, Call it on Monday.", "Sat, Feb 13: My School on Sunday, Call it on Monday.",
            "Sun, Feb 14: My School later today, Call it on Monday.",
        ])
    }

    // Where no day is sure -------------------------------------------------------------------------

    func testNoDayIsNamedWhereItIsNotSure() throws {
        // Monday, 10 PM: with the files whole the next pick is Wednesday's.
        let place = Place()
        let now = try moment("2027-01-11", 22)
        let other = DirectoryStamp(generatedOn: "2027-01-11", schools: 7, districts: 2)
        func line(_ closings: ClosingsFile?, _ predictions: PredictionsFile?) throws -> String? {
            return Heard.rest(callItModel(CallItBook(), try input(place, closings, predictions, now: now)))
        }
        let rows = try closings(now, [])
        let chances = try predictions(now, zone: place.zone)
        let unsure = "No pick yet. Come back the night before school."
        let sure = "Picks for Tuesday are locked. Come back Tuesday."
        XCTAssertEqual(try line(rows, chances), sure)
        XCTAssertEqual(try line(rows, nil), unsure, "no chance file")
        XCTAssertEqual(try line(rows, predictions(now - 90 * minute, zone: place.zone)), sure)
        XCTAssertEqual(try line(rows, predictions(now - 90 * minute - 1_000, zone: place.zone)), unsure, "one too old")
        XCTAssertEqual(try line(rows, predictions(now, zone: place.zone, directory: other)), unsure, "one of another edition")
        XCTAssertEqual(try line(rows, predictions(now, zone: place.zone, district: 1)), unsure, "one without the school")
        XCTAssertEqual(try line(closings(now, [], directory: other), chances), unsure, "a closings file of another edition")
        XCTAssertEqual(try line(nil, chances), "Can’t get the closings. Still trying.")
        // The file and the calendar differ on tomorrow, either way, or the file has no tomorrow on its first day.
        for days in [
            [(day: "2027-01-11", isOn: true), (day: "2027-01-12", isOn: false)], [(day: "2027-01-11", isOn: true)],
            [(day: "2027-01-10", isOn: false), (day: "2027-01-11", isOn: true), (day: "2027-01-12", isOn: false)],
        ] {
            XCTAssertEqual(try line(rows, predictions(now, zone: place.zone, days: days)), unsure, "\(days)")
        }
        let saturday = try moment("2027-01-15", 22)
        let odd = try predictions(saturday, zone: place.zone, days: [(day: "2027-01-15", isOn: true), (day: "2027-01-16", isOn: true)])
        XCTAssertEqual(Heard.rest(callItModel(CallItBook(), try input(place, closings(saturday, []), odd, now: saturday))), unsure)
    }

    /// A phone whose clock is slow: a file made after 9 PM says that picks for tomorrow are over.
    func testAFileMadeAfterNineClosesThePicksOfASlowPhone() throws {
        let slow = try moment("2027-01-11", 20, 50)
        let late = try moment("2027-01-11", 21, 1)
        let place = Place()
        for (rows, chances) in [(late, slow), (slow, late)] {
            let shown = callItModel(CallItBook(), try input(place, closings(rows, []), predictions(chances, zone: place.zone), now: slow))
            XCTAssertEqual(said(shown), "[Tuesday closed] on Tuesday.")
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

    /// Tomorrow's question takes the place of the line, and of the question of a pick that waits for today, with the
    /// first closings file made from 3:30 PM on, on the school's clock and whatever the reader's: with the tab left
    /// open on the file of 3:29 nothing turns at 3:30.
    func testTheQuestionComesWithTheFirstFileFromHalfPastThree() throws {
        for viewer in ["America/New_York", "Pacific/Honolulu", "Asia/Tokyo"] {
            let place = Place(viewer: viewer)
            let eve = try newest(place, now: moment("2027-01-10", 19))
            let opens = try moment("2027-01-11", 15, 30)
            func files(_ made: Int64) throws -> MySchoolInput {
                return try input(place, closings(made, []), predictions(opens - 5 * minute, zone: place.zone), now: opens)
            }
            for (book, before) in [(CallItBook(), "later today."), (CallItBook().picking(.open, in: eve), "a question that cannot be answered")] {
                let old = try files(opens - minute)
                for late in [-minute, 0, 1, 4 * minute] {
                    XCTAssertEqual(said(model(old, at: opens + late, book)), before, viewer)
                    XCTAssertNil(callItOffer(MySchoolInput(
                        closings: old.closings, predictions: old.predictions, season: nil, school: 1, record: old.record, schoolZone: old.schoolZone,
                        viewerZone: old.viewerZone, now: opens + late
                    )))
                }
                for made in [opens, opens + 4 * minute] {
                    XCTAssertEqual(said(model(try files(made), at: opens + 5 * minute, book)), "Closed or open Tuesday?", viewer)
                }
            }
        }
    }

    /// A phone whose clock is slow has that file before its own 3:30 PM: the question comes then, by the clock alone.
    func testTheQuestionTurnsAtHalfPastThreeOnASlowPhone() throws {
        for viewer in ["America/New_York", "Pacific/Honolulu", "Asia/Tokyo"] {
            let place = Place(viewer: viewer)
            let eve = try newest(place, now: moment("2027-01-10", 19))
            let opens = try moment("2027-01-11", 15, 30)
            let input = try input(place, closings(opens, []), predictions(opens - halfHour, zone: place.zone), now: opens - 20 * minute)
            for (book, before) in [(CallItBook(), "later today."), (CallItBook().picking(.open, in: eve), "a question that cannot be answered")] {
                var now = input.now
                var told: [String] = []
                while told.last != "Closed or open Tuesday?" {
                    let shown = model(input, at: now, book)
                    if told.last != said(shown) {
                        told.append(said(shown))
                    }
                    guard now < opens + minute else {
                        break
                    }
                    if told.last == "Closed or open Tuesday?" {
                        XCTAssertGreaterThanOrEqual(now, opens, viewer)
                        XCTAssertLessThanOrEqual(now, opens + 250, viewer)
                    }
                    now += try XCTUnwrap(shown.nextLook)
                }
                XCTAssertEqual(told, [before, "Closed or open Tuesday?"], viewer)
            }
        }
    }
}
