import Foundation
import XCTest
@testable import SnowlightCore

/// When the next chance shows (Days/SchoolCalendar.swift, `ChanceLines.waitLine` and
/// `SiteFormat.waiting`) against the site's own calendar and words, for every case of
/// next-chance.json; the same rules by hand; and My School's line turning at the school's own
/// midnight, on clocks from Guam's to Honolulu's, by the model and by the run that draws it.
final class NextChanceTests: XCTestCase {
    /// The closing before a day right after one: over a weekend and over a holiday Monday it was on the
    /// Friday, and on every other day the day before (`schoolDayBefore`).
    func testTheSchoolDayBefore() {
        let asked = [
            ("2027-01-11", "2027-01-08"), ("2027-01-12", "2027-01-11"), ("2027-01-15", "2027-01-14"), ("2027-01-18", "2027-01-15"),
            ("2027-01-19", "2027-01-15"), ("2027-01-20", "2027-01-19"), ("2027-01-26", "2027-01-25"), ("2027-02-09", "2027-02-08"),
            ("2027-02-16", "2027-02-12"), ("2027-02-23", "2027-02-22"), ("2028-02-22", "2028-02-18"), ("2028-01-18", "2028-01-14"),
            ("2027-03-01", "2027-02-26"), ("2027-03-16", "2027-03-15"), ("2027-01-01", "2026-12-31"),
        ]
        for (day, before) in asked {
            XCTAssertEqual(schoolDayBefore(day), before, day)
        }
        XCTAssertNil(schoolDayBefore("Tuesday"))
    }

    /// The cases of one kind.
    private func cases(_ kind: String) throws -> [[GoldenValue]] {
        let found = try GoldenFile.family("next-chance").cases.compactMap { kindOf($0) }.filter { $0.kind == kind }.map { $0.entries }
        XCTAssertFalse(found.isEmpty, "next-chance.json holds no \(kind) case.")
        return found
    }

    /// The site's name of a break.
    private func named(_ rest: LongBreak?) -> GoldenValue {
        switch rest {
        case .none:
            return .null
        case .some(.winter):
            return .string("winter")
        case .some(.summer):
            return .string("summer")
        }
    }

    func testTheSchoolDaysOfTwentyEightYears() throws {
        let differences = Differences()
        for entries in try cases("days") {
            // ["days", year, "1" for a school day and "0" for none, day by day]
            guard let year = entries[1].numeric.flatMap({ Int64(exactly: $0) }), let theirs = entries[2].text else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            var day = "\(year)-01-01"
            for mark in theirs {
                differences.compared()
                if isSchoolDay(day) != (String(mark) == "1") {
                    differences.note("\(day): the site \(mark)")
                }
                day = try XCTUnwrap(siteNextDay(day))
            }
            XCTAssertEqual(day, "\(year + 1)-01-01", "every day of the year is there")
        }
        differences.report("next-chance, the school days")
        XCTAssertGreaterThan(differences.checked, 10_000)
    }

    func testTheNextChanceAfterEachDay() throws {
        let differences = Differences()
        var breaks: Set<String> = []
        for entries in try cases("next") {
            // ["next", from, to, day, shows, after]
            guard let from = entries[1].text, let to = entries[2].text, from <= to else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            var today = from
            while today <= to {
                differences.compared()
                let mine = nextChance(today)
                if golden(mine?.day) != entries[3] || golden(mine?.shows) != entries[4] || named(mine?.after) != entries[5] {
                    differences.note("\(today): the site \(entries[3...]), the app \(String(describing: mine))")
                }
                today = try XCTUnwrap(siteNextDay(today))
            }
            breaks.insert(entries[5].text ?? "")
        }
        differences.report("next-chance, the next chance")
        XCTAssertEqual(breaks, ["", "winter", "summer"])
    }

    func testTheLineAsTheSite() throws {
        var lines: [Int: GoldenValue] = [:]
        for entries in try cases("answer") {
            lines[try XCTUnwrap(entries[1].numeric.flatMap { Int(exactly: $0) })] = entries[2]
        }
        let differences = Differences()
        for entries in try cases("line") {
            // ["line", zone, now, fileDay, tomorrow, answer]
            guard let now = inputInstant(entries[2]), let fileDay = entries[3].numeric.flatMap({ Int(exactly: $0) }),
                  let theirs = entries[5].numeric.flatMap({ Int(exactly: $0) }).flatMap({ lines[$0] }) else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            var tomorrow: DayOutlook?
            switch entries[4] {
            case .string("no_threat"):
                tomorrow = .noThreat
            case .string("forecast"):
                tomorrow = .forecast(ForecastDay(noSchool: 0.12, delay: 0, reasons: [], day: "", busesAt: nil))
            default:
                XCTAssertEqual(entries[4], .null)
            }
            let outlook = entries[1].text.map { Outlook(today: .noThreat, tomorrow: tomorrow, timeZone: $0, generatedAt: now, fileDay: fileDay) }
            differences.compared()
            let mine = ChanceLines.waitLine(outlook, now: now)
            if GoldenValue.string(mine.drawnString) != theirs {
                differences.note("\(entries[1]) at \(now), day \(fileDay), tomorrow \(entries[4]): the site \(theirs), the app '\(mine.drawnString)'")
            }
        }
        differences.report("next-chance, the line")
        XCTAssertGreaterThan(differences.checked, 1_000)
    }

    /// The calendar and the words by hand, so that a golden file made from a wrong calendar is seen
    /// here too.
    func testByHand() {
        // The weekdays off of the school year 2026-2027 between its first and its last day.
        var off: [String] = []
        var day = "2026-08-15"
        while day <= "2027-06-15" {
            let weekday = weekdayIndex(floorDivide(siteDayStart(day) ?? 0, 86_400_000))
            if weekday != 0, weekday != 6, !isSchoolDay(day) {
                off.append(day)
            }
            day = siteNextDay(day) ?? "9"
        }
        XCTAssertEqual(off, ["2026-11-26", "2026-11-27", "2026-12-24", "2026-12-25", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"])
        for (first, second) in [("2024-11-28", "2024-11-29"), ("2029-11-22", "2029-11-23")] {
            XCTAssertFalse(isSchoolDay(first) || isSchoolDay(second), "Thanksgiving at its latest and at its earliest")
        }
        XCTAssertTrue(isSchoolDay("2024-11-22"), "the fourth Friday, before the fourth Thursday")
        XCTAssertTrue(isSchoolDay("2027-06-15") && isSchoolDay("2028-08-15"))
        XCTAssertFalse(isSchoolDay("2027-06-16") || isSchoolDay("2028-08-14"))
        XCTAssertEqual(nextChance("2027-01-02"), NextChance(day: "2027-01-04", shows: "2027-01-03", after: .winter))
        XCTAssertEqual(nextChance("2027-01-08"), NextChance(day: "2027-01-11", shows: "2027-01-10", after: nil))
        // A text that names no day has none.
        XCTAssertNil(nextChance("2027-13-01"))
        XCTAssertFalse(isSchoolDay("tomorrow"))
        XCTAssertThrowsError(try SiteFormat.waiting(today: "", schoolToday: false, next: NextChance(day: "2027-02-30", shows: "2027-03-01", after: nil)))
        XCTAssertThrowsError(try SiteFormat.waiting(today: "", schoolToday: false, next: NextChance(day: "2027-03-02", shows: "2027-02-30", after: .winter)))
    }

    // My School's line --------------------------------------------------------------------------

    /// My School with nothing posted, by a predictions file made at `made` that holds `days`, none a
    /// school day of its own, for a district on `zone`'s clock.
    private func nothing(_ days: [String], zone: String, made: Int64) throws -> MySchoolInput {
        let changes = GoldenValue.array([
            .array([.array([.string("predictions"), .string("days")]), .array(days.map { .string($0) })]),
            .array([.array([.string("predictions"), .string("generated_at")]), .string(LiveRunTests.World.instant(made))]),
            .array([.array([.string("predictions"), .string("districts"), .number(0), .string("time_zone")]), .string(zone)]),
        ])
        let file = try XCTUnwrap(withChanges(try FixtureFile.json("tour/tour-nothing.json"), changes))
        return try XCTUnwrap(MySchoolInput.decode(read: file, viewerZone: nil), "the changed file does not decode")
    }

    private func model(_ input: MySchoolInput, now: Int64) -> MySchoolModel {
        return mySchoolModel(MySchoolInput(
            closings: input.closings, predictions: input.predictions, season: input.season, school: input.school, record: input.record,
            schoolZone: toldSchoolZone(input.predictions, record: input.record), viewerZone: input.viewerZone, now: now
        ))
    }

    private func wait(_ model: MySchoolModel) -> String? {
        guard case .nothing(let shown) = model.lead else {
            return nil
        }
        return shown.wait?.drawnString.replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ")
    }

    /// The line stands under "No closing or delay on file" alone, so it takes a closings file of the
    /// school's own directory. With none, My School says that it cannot reach its data; with another
    /// directory's, it says nothing of the day. The site's panel says the line in both.
    func testTheLineTakesTheSchoolsOwnClosingsFile() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-nothing.json"), viewerZone: nil))
        let own = try XCTUnwrap(input.closings)
        func shown(_ closings: ClosingsFile?) -> MySchoolModel {
            return model(MySchoolInput(
                closings: closings, predictions: input.predictions, season: input.season, school: input.school, record: input.record,
                schoolZone: input.schoolZone, viewerZone: input.viewerZone, now: input.now
            ), now: input.now)
        }
        XCTAssertEqual(wait(shown(own)), "Monday’s chance of no school shows up here on Sunday.")
        XCTAssertEqual(shown(nil).lead, .cantReach(AppWords.cantReach))
        let stamp = DirectoryStamp(generatedOn: own.directory.generatedOn, schools: own.directory.schools + 1, districts: own.directory.districts)
        let other = ClosingsFile(generatedAt: own.generatedAt, generatedAtMs: own.generatedAtMs, directory: stamp, days: own.days)
        XCTAssertEqual(shown(other).lead, .held(.unsaid))
    }

    /// The night before each day, on each clock: the line stays as it is to the last millisecond, the
    /// model says it changes at that very midnight, and from then it says the new day's.
    func testTheLineTurnsAtTheSchoolsOwnMidnight() throws {
        let turns: [(eve: String, day: String, before: String, after: String)] = [
            ("2026-12-23", "2026-12-24", "Snow day chances are back Sunday, Jan 3, after winter break.", "Most schools are on winter break. Snow day chances are back Sunday, Jan 3."),
            ("2027-01-02", "2027-01-03", "Most schools are on winter break. Snow day chances are back Sunday, Jan 3.", "Most schools are on winter break. Snow day chances are back later today."),
            ("2027-01-09", "2027-01-10", "Monday’s chance of no school shows up here on Sunday.", "Monday’s chance of no school shows up here later today."),
            ("2027-08-14", "2027-08-15", "Most schools are out for the summer. Chances of no school are back Sunday, Aug 15.", "Most schools are out for the summer. Chances of no school are back later today."),
        ]
        for zone in ["Pacific/Guam", "America/New_York", "America/Phoenix", "America/Los_Angeles", "Pacific/Honolulu"] {
            for turn in turns {
                let here = "\(zone), \(turn.day)"
                let midnight = try XCTUnwrap(atWall(turn.day, 0, zone))
                let input = try nothing([turn.eve, turn.day], zone: zone, made: midnight - 30 * 60_000)
                for now in [midnight - 20 * 60_000, midnight - 1] {
                    let shown = model(input, now: now)
                    XCTAssertEqual(wait(shown), turn.before, here)
                    XCTAssertEqual(shown.nextChange, midnight, "\(here): shown again at the school's midnight")
                }
                for now in [midnight, midnight + 30 * 60_000] {
                    XCTAssertEqual(wait(model(input, now: now)), turn.after, here)
                }
            }
        }
    }

    /// The same by the run the app draws from: at midnight the line turns by the clock alone, with
    /// every read saying nothing has changed.
    func testTheRunTurnsTheLineAtMidnightByTheClockAlone() throws {
        let files = RunFiles()
        let world = try files.closedWorld()
        // Saturday, January 2, 11:30 PM in New York, with nothing posted.
        let midnight = try XCTUnwrap(parseInstant("2027-01-03T05:00:00Z"))
        world.wallFrom = midnight - 30 * 60_000
        var predictions = try files.tour("tour-nothing", "predictions")
        predictions["days"] = ["2027-01-02", "2027-01-03"]
        world.replies["closings"] = LiveRunTests.Reply(says: .fresh(try files.tour("tour-nothing", "closings")))
        world.replies["predictions"] = LiveRunTests.Reply(says: .fresh(predictions))
        world.show(try files.school("000000000002"))
        world.run.front(true)
        world.run(until: 1_000)
        let saturday = "Most schools are on winter break. Snow day chances are back Sunday, Jan 3."
        XCTAssertEqual(world.step.model.flatMap { wait($0) }, saturday)
        world.replies["closings"] = LiveRunTests.Reply(says: .unchanged)
        world.replies["predictions"] = LiveRunTests.Reply(says: .unchanged)
        world.run(until: 30 * 60_000 - 1)
        XCTAssertEqual(world.step.model.flatMap { wait($0) }, saturday)
        world.run(until: 30 * 60_000 + 250)
        XCTAssertEqual(world.step.model.flatMap { wait($0) }, "Most schools are on winter break. Snow day chances are back later today.")
    }

    // Beside a posted status --------------------------------------------------------------------

    /// The app's own rule for its card beside a status (`waitsBeside`): today decided, tomorrow not,
    /// and no school day ahead in the file.
    func testTheWaitBesideAStatus() throws {
        let now = try XCTUnwrap(parseInstant("2027-01-22T11:55:00Z"))
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed-friday.json"), viewerZone: nil))
        func outlook(_ input: MySchoolInput) -> Outlook? {
            return schoolOutlook(
                district: input.record.district?.index, school: nil, directory: input.record.directory, shipped: true,
                predictions: input.predictions, now: input.now
            )
        }
        let friday = try XCTUnwrap(outlook(input))
        func waits(_ outlook: Outlook?, _ today: Bool = true, _ tomorrow: Bool = false) -> Bool {
            return waitsBeside(outlook, decidedToday: today, decidedTomorrow: tomorrow, now: now)
        }
        XCTAssertTrue(waits(friday))
        XCTAssertFalse(waits(nil), "no file, no card")
        XCTAssertFalse(waits(friday, false), "the site's own line stands there")
        XCTAssertFalse(waits(friday, true, true), "tomorrow has its own card")
        let ahead = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed-first.json"), viewerZone: nil))
        XCTAssertFalse(waitsBeside(outlook(ahead), decidedToday: true, decidedTomorrow: false, now: ahead.now), "a chance is there")
    }

    /// The card in the place of the next day's chance: the site's line, for a closed Friday and for the
    /// last day before a break; none beside a status that has a chance or another posted day after it.
    func testTheWaitCard() throws {
        func words(_ model: MySchoolModel) -> [String]? {
            return model.waitCard.map { card in
                [card.key, card.line].map { $0.drawnString.replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ") }
            }
        }
        func shown(_ name: String, _ changes: [([GoldenValue], GoldenValue)] = []) throws -> MySchoolModel {
            let list = GoldenValue.array(changes.map { .array([.array($0.0), $0.1]) })
            let file = try XCTUnwrap(withChanges(try FixtureFile.json("tour/\(name).json"), list), name)
            return mySchoolModel(try XCTUnwrap(MySchoolInput.decode(read: file, viewerZone: nil), name))
        }
        let friday = try shown("tour-closed-friday")
        XCTAssertEqual(words(friday), ["Chance of no school", "Monday’s chance of no school shows up here on Sunday."])
        XCTAssertNil(friday.chance)
        XCTAssertNil(friday.chanceCard)
        // Wednesday, December 23, 2026, the last school day before the winter break.
        let last = try shown("tour-closed-friday", [
            ([.string("now")], .string("2026-12-23T11:55:00Z")),
            ([.string("closings"), .string("generated_at")], .string("2026-12-23T11:50:00Z")),
            ([.string("closings"), .string("days"), .number(0), .string("day")], .string("2026-12-23")),
            ([.string("season")], .null),
            ([.string("predictions"), .string("generated_at")], .string("2026-12-23T11:45:00Z")),
            ([.string("predictions"), .string("days")], .array([.string("2026-12-23"), .string("2026-12-24")])),
        ])
        XCTAssertEqual(words(last), ["Chance of no school", "Snow day chances are back Sunday, Jan 3, after winter break."])
        for name in ["tour-closed", "tour-closed-next", "tour-closed-first", "tour-closed-cold", "tour-beside", "tour-days", "tour-tomorrow", "tour-nothing", "tour-chance"] {
            XCTAssertNil(try shown(name).waitCard, name)
        }
        // An old predictions file names no day.
        XCTAssertNil(try shown("tour-closed-friday", [([.string("predictions"), .string("generated_at")], .string("2027-01-22T09:00:00Z"))]).waitCard)
    }
}
