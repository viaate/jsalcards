import XCTest
@testable import SnowlightCore

/// The season card's strip (Screens/SeasonStrip.swift) and the days behind it, the season file's
/// `marks` (Files/SeasonFile.swift).
final class SeasonStripTests: XCTestCase {
    private let stamp = DirectoryStamp(generatedOn: "2026-09-24", schools: 6, districts: 2)

    /// A season file of one school, the first, with these days counted for it.
    private func file(since: String = "2026-10-27", through: String, _ days: [(String, Int)], marks: [Int]? = nil) throws -> SeasonFile {
        let first = try XCTUnwrap(siteDayStart(since))
        let list = try marks ?? days.map { day, status in
            Int((try XCTUnwrap(siteDayStart(day)) - first) / dayMs) * 4 + status
        }
        let count: (Int) -> Int = { status in days.filter { $0.1 == status }.count }
        let text = """
        {"schema_version": 1, "season": "2026-2027", "since": "\(since)", "through": "\(through)",
         "directory": {"generated_on": "2026-09-24", "schools": 6, "districts": 2}, "content_sha256": "\(String(repeating: "5", count: 64))",
         "gaps": [0], "closed": [\(count(0))], "delayed": [\(count(1))], "remote": [\(count(2))], "early_dismissal": [\(count(3))], "marks": \(list)}
        """
        return try XCTUnwrap(parseSeason(try XCTUnwrap(JSONValue.read(Data(text.utf8)))), "the made-up season file is refused")
    }

    /// The strip on `today` at noon in New York.
    private func strip(_ file: SeasonFile, today: String, status: StatusKey? = nil) throws -> SeasonStrip? {
        let now = try XCTUnwrap(atWall(today, 12 * 60, "America/New_York"))
        return seasonStrip(try seasonMarks(file, school: 0, directory: stamp, now: now), file: file, today: today, status: status)
    }

    /// Whole days from the strip's first day.
    private func days(_ places: [Double], _ strip: SeasonStrip) -> [Int] {
        return places.map { Int(($0 * Double(strip.length)).rounded()) }
    }

    /// October 27, 2026 is a Tuesday. Monday, November 9 is day 13.
    func testTheDaysStandWhereTheCalendarPutsThem() throws {
        let made = try file(through: "2026-11-08", [("2026-10-29", 0), ("2026-11-04", 1)])
        let shown = try XCTUnwrap(try strip(made, today: "2026-11-09", status: .remote))
        XCTAssertEqual(shown.length, 13)
        XCTAssertEqual(days(shown.ticks, shown), [0, 1, 3, 6, 7, 9, 10], "the weekends are gaps, the pins stand for their days")
        XCTAssertEqual(days(shown.pins.map { $0.place }, shown), [2, 8])
        XCTAssertEqual(shown.pins.map { $0.status }, [.closed, .delayed])
        XCTAssertEqual(shown.today, .remote)
        XCTAssertEqual(shown.end.drawnString, "Today")
        XCTAssertEqual(shown.months.map { $0.name.drawnString }, ["Nov"])
        XCTAssertEqual(days(shown.months.map { $0.place }, shown), [5])
    }

    /// The pins are the counted days: as many of each status as the card's words say, for every school
    /// of the tour's files.
    func testThePinsAreTheCounts() throws {
        for name in ["tour-closed-next", "tour-closed-friday"] {
            let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil))
            let file = try XCTUnwrap(input.season)
            var strips = 0
            for school in 0..<file.directory.schools {
                let counted = try schoolSeason(file, school: school, directory: file.directory, now: input.now)
                let marks = try seasonMarks(file, school: school, directory: file.directory, now: input.now)
                if counted == nil {
                    // A school the file does not list has none, and that is known.
                    XCTAssertEqual(marks, [], "\(name), school \(school)")
                    XCTAssertEqual(try seasonNoneSince(file, school: school, directory: file.directory, now: input.now), file.since)
                }
                guard let season = counted, let found = marks else {
                    continue
                }
                strips += 1
                let count: (ClosingStatus) -> Int = { status in found.filter { $0.status == status }.count }
                XCTAssertEqual([count(.closed), count(.delayed), count(.remote), count(.earlyDismissal)],
                               [season.days.closed, season.days.delayed, season.days.remote, season.days.earlyDismissal], "\(name), school \(school)")
                XCTAssertEqual(found.map { $0.day }, found.map { $0.day }.sorted())
            }
            XCTAssertEqual(strips, 3, name)
            let model = mySchoolModel(input)
            XCTAssertEqual(model.strip?.pins.count, name == "tour-closed-next" ? 3 : 4, name)
            XCTAssertEqual(model.strip?.today, .closed, name)
            XCTAssertNotNil(model.season, name)
        }
    }

    /// A day counted on a weekend is a pin like any other; five days running are five pins.
    func testAWeekendAndDaysRunning() throws {
        let weekend = try XCTUnwrap(try strip(try file(through: "2026-11-08", [("2026-11-07", 0)]), today: "2026-11-09"))
        XCTAssertEqual(days(weekend.pins.map { $0.place }, weekend), [11])
        XCTAssertEqual(weekend.ticks.count, 9)
        let week = (2...6).map { ("2026-11-0\($0)", 0) }
        let running = try XCTUnwrap(try strip(try file(through: "2026-11-08", week), today: "2026-11-09"))
        XCTAssertEqual(days(running.pins.map { $0.place }, running), [6, 7, 8, 9, 10])
        XCTAssertEqual(days(running.ticks, running), [0, 1, 2, 3])
    }

    /// A calendar day is as wide as the next over both turns of the clocks, November 1 and March 14.
    func testTheClocksChange() throws {
        let made = try file(through: "2027-03-15", [("2026-10-30", 0), ("2026-11-02", 0), ("2027-03-12", 0), ("2027-03-15", 0)])
        let shown = try XCTUnwrap(try strip(made, today: "2027-03-16"))
        XCTAssertEqual(shown.length, 140)
        let places = shown.pins.map { $0.place * 140 }
        for (place, day) in zip(places, [3.0, 6, 136, 139]) {
            XCTAssertEqual(place, day, accuracy: 1e-9)
        }
        XCTAssertEqual(shown.months.map { $0.name.drawnString }, ["Nov", "Dec", "Jan", "Feb", "Mar"])
    }

    /// A long year: the ticks grow thin and never touch, and the months thin out until no two names do.
    func testAWholeYear() throws {
        let made = try file(through: "2027-05-14", [("2026-12-09", 0)])
        let shown = try XCTUnwrap(try strip(made, today: "2027-05-15"))
        XCTAssertEqual(shown.length, 200)
        for width in [280.0, 330, 361] {
            let tick = shown.tick(in: width)
            XCTAssertGreaterThan(tick, 0.8)
            XCTAssertLessThan(tick, width / 200)
        }
        let short = try XCTUnwrap(try strip(try file(through: "2026-11-08", [("2026-10-29", 0)]), today: "2026-11-09"))
        XCTAssertEqual(short.tick(in: 330), ClosedBands.stripTick)
        XCTAssertEqual(shown.months(in: 330, apart: 30, clear: 70).map { $0.name.drawnString }, ["Nov", "Dec", "Jan", "Feb", "Mar", "Apr"])
        XCTAssertEqual(shown.months(in: 330, apart: 60, clear: 70).map { $0.name.drawnString }, ["Nov", "Jan", "Mar"])
        XCTAssertEqual(shown.months(in: 330, apart: 60, clear: 200).map { $0.name.drawnString }, ["Nov", "Jan"])
        XCTAssertEqual(shown.months(in: 330, apart: 1_000, clear: 0).map { $0.name.drawnString }, ["Nov"])
        XCTAssertEqual(shown.months(in: 330, apart: 30, clear: 400), [])
    }

    /// A day that is over and that the file has not reached has no tick: what it was is not known.
    func testTheDaysNotReachedYet() throws {
        // Monday, November 9 is over in New York at midnight, and everywhere at 8:00 UTC: at 1 AM the
        // file still ends on Sunday, and Monday is not said to have had school.
        let made = try file(through: "2026-11-08", [("2026-10-29", 0)])
        let night = try XCTUnwrap(atWall("2026-11-10", 60, "America/New_York"))
        let marks = try seasonMarks(made, school: 0, directory: stamp, now: night)
        let shown = try XCTUnwrap(seasonStrip(marks, file: made, today: "2026-11-10", status: nil))
        XCTAssertEqual(shown.length, 14)
        XCTAssertEqual(days(shown.ticks, shown), [0, 1, 3, 6, 7, 8, 9, 10])
        XCTAssertNil(shown.today)
    }

    /// Days that are not the ones counted give no strip, and the counts stay as they are.
    func testDaysThatDoNotHoldAreNone() throws {
        let good = [("2026-10-29", 0), ("2026-11-04", 1)]
        XCTAssertEqual(try file(through: "2026-11-08", good).marks, [8, 33])
        let bad: [(String, [Int])] = [
            ("one too few", [8]), ("one too many", [8, 33, 36]), ("none", []), ("another status", [8, 32]), ("not rising", [33, 8]),
            ("one day twice", [32, 33]), ("after the last day", [8, 53]), ("under zero", [-4, 33]),
        ]
        for (name, marks) in bad {
            let made = try file(through: "2026-11-08", good, marks: marks)
            XCTAssertNil(made.marks, name)
            XCTAssertNil(try strip(made, today: "2026-11-09"), name)
            let now = try XCTUnwrap(atWall("2026-11-09", 12 * 60, "America/New_York"))
            let season = try XCTUnwrap(try schoolSeason(made, school: 0, directory: stamp, now: now), name)
            XCTAssertEqual([season.days.closed, season.days.delayed], [1, 1], name)
        }
    }

    /// A file with no days, today's own, gives the card and no strip; so does a page where the chance
    /// leads, which has no season card.
    func testAPageWithNoStrip() throws {
        for name in ["tour-closed", "tour-beside", "tour-season", "tour-chance"] {
            let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil))
            XCTAssertNil(mySchoolModel(input).strip, name)
        }
        let first = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed-first.json"), viewerZone: nil))
        XCTAssertNil(mySchoolModel(first).season)
        XCTAssertNil(mySchoolModel(first).strip)
    }
}
