import Foundation
import XCTest
@testable import SnowlightCore

/// A winter alert that starts too late to count for the day (`why.alert_from`): read by
/// Files/ChanceDetailFile.swift and said by Words/ChanceDetailWhy.swift as the site reads and says
/// it, for every case of late-alert.json; the same rules and words by hand; the model's turns at the
/// school's midnights and at the alert's own minute; and My School's page saying it, by the model
/// and by the run that draws it.
final class LateAlertTests: XCTestCase {
    private struct Family {
        var files: [String: PredictionsFile] = [:]
        var raw: [String: JSONValue] = [:]
        var said: [Int: GoldenValue] = [:]
        var sums: [Int: GoldenValue] = [:]
        var cases: [[GoldenValue]] = []
    }

    private func family() throws -> Family {
        var read = Family()
        for value in try GoldenFile.family("late-alert").cases {
            guard let found = kindOf(value) else {
                XCTFail("late-alert: a case this test cannot read: \(value)")
                continue
            }
            let entries = found.entries
            switch found.kind {
            case "file":
                let key = try XCTUnwrap(entries[1].text)
                var json: JSONValue?
                if let path = entries[2].text {
                    json = try SiteFixture.json(path)
                } else if let base = entries[3].text, let from = read.raw[base] {
                    json = withChanges(from, entries[4])
                }
                let file = try XCTUnwrap(json, "late-alert: a file this test cannot make: \(key)")
                read.raw[key] = file
                read.files[key] = try XCTUnwrap(parsePredictions(file), "late-alert: the app refuses \(key)")
            case "said", "sum":
                let index = try XCTUnwrap(entries[1].numeric.flatMap { Int(exactly: $0) })
                if found.kind == "said" {
                    read.said[index] = entries[2]
                } else {
                    read.sums[index] = entries[2]
                }
            case "case":
                read.cases.append(entries)
            default:
                XCTFail("late-alert: a case of a kind this test does not know: \(found.kind)")
            }
        }
        return read
    }

    /// The headline a file's day has, at whatever moment it is asked for: the chance and its number,
    /// as the panel would say them while it shows the day.
    private func headline(_ file: PredictionsFile, district: Int?, school: Int?, day: String) throws -> (headline: ChanceHeadline, zone: String) {
        let outlook = try XCTUnwrap(schoolOutlook(district: district, school: school, directory: file.directory, shipped: true, predictions: file, now: file.generatedAtMs))
        for found in [outlook.today, outlook.tomorrow] {
            if case .some(.forecast(let forecast)) = found, forecast.day == day {
                let shown = ChanceHeadline(
                    day: day, number: try SiteFormat.chanceNumber(forecast.noSchool), meaning: try SiteFormat.chanceOn(day), delay: nil,
                    spoken: try SiteFormat.chance(forecast.noSchool), noSchool: forecast.noSchool
                )
                return (shown, outlook.timeZone)
            }
        }
        throw GoldenError.noFixtures
    }

    /// One case, read: ["case", file, district, school, day, now, viewer, said, sum].
    private struct Case {
        let headline: ChanceHeadline
        let detail: ForecastDetail
        let district: String
        let zones: ChanceZones
        let now: Int64

        var why: PlainWhy? {
            return ChanceSum.why(chance: headline.noSchool, ChanceWords.LineContext(
                detail: detail, day: headline.day, district: district, state: "GA", now: now, zones: zones, night: false, moved: nil
            ))
        }

        /// The details as the screen gets them, at `now`.
        func model(_ now: Int64) -> ChanceDetails {
            return ChanceDetailLines.details(headline, detail, school: nil, district: ShownText(district), state: "GA", zones: zones, now: now, notPosted: true)
        }
    }

    private func read(_ entries: [GoldenValue], _ family: Family) throws -> Case {
        let file = try XCTUnwrap(family.files[try XCTUnwrap(entries[1].text)])
        let district = entries[2].numeric.flatMap { Int(exactly: $0) }
        let school = entries[3].numeric.flatMap { Int(exactly: $0) }
        let day = try XCTUnwrap(entries[4].text)
        let found = try headline(file, district: district, school: school, day: day)
        return Case(
            headline: found.headline,
            detail: try XCTUnwrap(forecastDetail(district: district, school: school, day: day, zone: found.zone, file: file)),
            district: district == nil ? "Synthetic Private School" : "Synthetic District",
            zones: ChanceZones(school: found.zone, viewer: try XCTUnwrap(entries[6].text)),
            now: try XCTUnwrap(inputInstant(entries[5]))
        )
    }

    func testEveryCaseAsTheSite() throws {
        let family = try family()
        let differences = Differences()
        for entries in family.cases {
            differences.compared()
            let said = try XCTUnwrap(entries[7].numeric.flatMap { Int(exactly: $0) }.flatMap { family.said[$0] })
            let sum = try XCTUnwrap(entries[8].numeric.flatMap { Int(exactly: $0) }.flatMap { family.sums[$0] })
            let mine = try read(entries, family).why
            let rest = mine.map { GoldenValue.array([.string($0.title), goldenRows($0.rows), golden($0.still), .string($0.totalLabel), .string($0.totalNumber)]) } ?? .null
            if golden(mine?.headline) != said || rest != sum {
                differences.note("\(entries): the site \(said) \(sum), the app \(golden(mine?.headline)) \(rest)")
            }
        }
        differences.report("late-alert")
        XCTAssertGreaterThan(differences.checked, 400)
        XCTAssertEqual(LateAlert.allCases.count, 6)
        // Every alert the app reads is one the site names, in a case of its own.
        for alert in LateAlert.allCases {
            XCTAssertNotNil(family.files[alert.rawValue], alert.rawValue)
        }
    }

    // By hand, so that a golden file made from a wrong rule is seen here too ----------------------

    private static let why = "Most schools decide before then, so it does not raise this chance."
    private static let out = "Most schools are out by then, so it does not raise this chance."

    /// Tuesday, January 12 for a district on `zone`'s clock, in a file made at 5 AM that morning in
    /// Chicago: its chance `points` out of 100, and its why.
    private func detail(_ why: String, zone: String = "America/Chicago", day: String = "2027-01-12") throws -> ForecastDetail {
        let forecast = try XCTUnwrap(JSONValue.read(Data(#"{"state":"forecast","p_no_school":0.01,"p_delay":0,"reasons":[],"why":\#(why)}"#.utf8)))
        return try XCTUnwrap(forecastDetail(forecast, DetailContext(
            day: day, districts: 2, generatedAt: XCTUnwrap(parseInstant("2027-01-12T11:00:00Z")), neighbors: [], timeZone: zone, nightAt: nil
        )))
    }

    private func at(_ instant: String) throws -> Int64 {
        return try XCTUnwrap(parseInstant(instant), instant)
    }

    func testWhichStartsAreReadByHand() throws {
        func from(_ late: String, zone: String = "America/Chicago", day: String = "2027-01-12", rest: String = #""alert_out":true,"base":{"kind":"similar_days","points":1}"#) throws -> LateStart? {
            let why = try XCTUnwrap(try detail(#"{\#(rest),"alert_from":\#(late)}"#, zone: zone, day: day).why, "the rest of the why stands: \(late)")
            return why.alertFrom
        }
        func start(_ instant: String) -> String {
            return #"{"alert":"advisory","at":"\#(instant)"}"#
        }
        // Kansas City's Tuesday counts an alert that starts before 9 AM, 15:00 UTC, and ends at 06:00.
        for instant in ["2027-01-12T15:00:00Z", "2027-01-12T18:00:00Z", "2027-01-13T05:59:59Z"] {
            XCTAssertEqual(try from(start(instant)), LateStart(alert: .advisory, at: try at(instant)), instant)
        }
        for instant in ["2027-01-12T14:59:59Z", "2027-01-12T06:00:00Z", "2027-01-12T05:59:59Z", "2027-01-11T16:00:00Z", "2027-01-13T06:00:00Z", "2027-01-13T16:00:00Z", "ten in the morning"] {
            XCTAssertNil(try from(start(instant)), instant)
        }
        // The same instant by the school's own clock: 7 AM in Los Angeles counts, and 1 AM on Guam is Wednesday's.
        XCTAssertNil(try from(start("2027-01-12T15:00:00Z"), zone: "America/Los_Angeles"))
        XCTAssertNil(try from(start("2027-01-12T15:00:00Z"), zone: "Pacific/Guam"))
        XCTAssertNotNil(try from(start("2027-01-12T15:00:00Z"), zone: "America/New_York"))
        // The two Sundays whose clocks change: 9 AM is ten hours after midnight on one and eight on the other.
        XCTAssertNil(try from(start("2026-11-01T14:59:00Z"), day: "2026-11-01"))
        XCTAssertNotNil(try from(start("2026-11-01T15:00:00Z"), day: "2026-11-01"))
        XCTAssertNil(try from(start("2027-03-14T13:59:00Z"), day: "2027-03-14"))
        XCTAssertNotNil(try from(start("2027-03-14T14:00:00Z"), day: "2027-03-14"))
        // Alerts it does not know, and what is no alert at all.
        for wrong in [#"{"alert":"tropical","at":"2027-01-12T16:00:00Z"}"#, #"{"alert":"winter_storm_watch","at":"2027-01-12T16:00:00Z"}"#, #"{"alert":"advisory"}"#, #"{"at":"2027-01-12T16:00:00Z"}"#, #""advisory""#, "true", "[]", "null"] {
            XCTAssertNil(try from(wrong), wrong)
        }
        // Only beside an alert that is out, on a day whose base names none.
        let ten = start("2027-01-12T16:00:00Z")
        for rest in [
            #""base":{"kind":"similar_days","points":1}"#,
            #""alert_out":true,"base":{"kind":"similar_days","points":1,"weather":"advisory"}"#,
            #""alert_over":true,"base":{"kind":"similar_days","points":1,"weather":"advisory"}"#,
        ] {
            XCTAssertNil(try from(ten, rest: rest), rest)
        }
    }

    func testTheWordsByHand() throws {
        let space = SiteFormat.noBreakSpace
        let here = ChanceZones(school: "America/Chicago", viewer: "America/Chicago")
        func said(_ alert: LateAlert, _ start: String, _ now: String, _ zones: ChanceZones, snowy: Bool = false) throws -> String {
            return try ChanceWords.late(LateStart(alert: alert, at: at(start)), now: at(now), zones, snowy: snowy).replacingOccurrences(of: space, with: " ")
        }
        let ten = "2027-01-12T16:00:00Z"
        let eve = "2027-01-12T01:00:00Z"
        // Monday evening to its last second; Tuesday to the last second before the hour; from the
        // hour on; and the day after.
        for (now, words) in [
            (eve, "A winter advisory starts at 10 AM on Tuesday."), ("2027-01-12T05:59:59Z", "A winter advisory starts at 10 AM on Tuesday."),
            ("2027-01-12T06:00:00Z", "A winter advisory starts at 10 AM."), ("2027-01-12T15:59:59Z", "A winter advisory starts at 10 AM."),
            (ten, "A winter advisory started at 10 AM."), ("2027-01-13T05:59:59Z", "A winter advisory started at 10 AM."),
            ("2027-01-13T06:00:00Z", "A winter advisory started at 10 AM on Tuesday."),
        ] {
            XCTAssertEqual(try said(.advisory, ten, now, here), "\(words) \(Self.why)", now)
        }
        // Every alert by its name.
        XCTAssertEqual(try LateAlert.allCases.map { try said($0, ten, eve, here).components(separatedBy: " starts")[0] }, [
            "A winter storm warning", "An ice storm warning", "A blizzard warning", "A winter advisory", "A cold warning", "A lake effect snow warning",
        ])
        // Noon, half hours, and which reason: school is out by 4 PM on the school's clock.
        let away = ChanceZones(school: "America/Chicago", viewer: "America/New_York")
        let unknown = ChanceZones(school: "America/Chicago", viewer: nil)
        for (start, zones, words) in [
            ("2027-01-12T16:30:00Z", here, "A winter advisory starts at 10:30 AM on Tuesday. \(Self.why)"),
            ("2027-01-12T18:00:00Z", here, "A winter advisory starts at noon on Tuesday. \(Self.why)"),
            ("2027-01-12T21:59:00Z", here, "A winter advisory starts at 3:59 PM on Tuesday. \(Self.why)"),
            ("2027-01-12T22:00:00Z", here, "A winter advisory starts at 4 PM on Tuesday. \(Self.out)"),
            ("2027-01-13T03:00:00Z", here, "A winter advisory starts at 9 PM on Tuesday. \(Self.out)"),
            // 4:30 PM in New York is 3:30 PM at the school; its 11 PM is New York's Wednesday.
            ("2027-01-12T21:30:00Z", away, "A winter advisory starts at 3:30 PM CT on Tuesday. \(Self.why)"),
            ("2027-01-13T05:00:00Z", away, "A winter advisory starts at 11 PM CT on Tuesday. \(Self.out)"),
            // A phone whose zone has no clock here: the school's is always named.
            ("2027-01-12T18:00:00Z", unknown, "A winter advisory starts at noon CT on Tuesday. \(Self.why)"),
        ] {
            XCTAssertEqual(try said(.advisory, start, eve, zones), words, start)
        }
        XCTAssertEqual(try said(.blizzardWarning, ten, eve, here, snowy: true), "A blizzard warning starts at 10 AM on Tuesday. \(Self.why) The snow or ice in the forecast does raise it.")
        XCTAssertThrowsError(try said(.advisory, ten, eve, ChanceZones(school: "Not/A_Zone", viewer: nil)))
    }

    // The screen's model --------------------------------------------------------------------------

    /// The page of a day with a late alert: its one row says there is none before school (or that it
    /// is the day after a day off), nothing says that one is out or active, and no card of an alert
    /// stands over it. Without the alert named, the same page says what it said before.
    func testThePageOfADayWithALateAlert() throws {
        let family = try family()
        var titles: Set<String> = []
        for entries in family.cases {
            let one = try read(entries, family)
            guard let whole = one.detail.why, whole.alertFrom != nil else {
                continue
            }
            let model = one.model(one.now)
            let page = try XCTUnwrap(model.why, "\(entries)")
            XCTAssertEqual(page.sentence?.drawnString, one.why?.headline, "\(entries)")
            XCTAssertNil(page.alert, "\(entries)")
            XCTAssertFalse(model.rows.contains { $0.icon == ChanceDetails.Icon.alert }, "\(entries)")
            let row = try XCTUnwrap(model.rows.first { $0.icon == ChanceDetails.Icon.calm }, "\(entries)")
            XCTAssertEqual(row.title, page.parts.first?.title, "\(entries)")
            titles.insert(row.title.drawnString)
            for text in shownTexts(in: model).map({ $0.drawnString }) {
                for wrong in ["is out", "No winter warning", "No winter alert for this day", "days with no winter alert"] {
                    XCTAssertFalse(text.contains(wrong), "\(entries): \(text)")
                }
            }
            // The alert's day is named by its weekday or not at all, never by where the reader stands.
            for wrong in ["today", "tomorrow", "yesterday"] {
                XCTAssertFalse(page.sentence?.drawnString.contains(wrong) ?? true, "\(entries)")
            }
        }
        XCTAssertEqual(titles, ["No winter alert before school", "Right after a day with no school", "First day back after a storm"])
    }

    /// The model changes by itself at each turn of the words, to the millisecond, and no word changes
    /// between two of its changes: from the evening before the day to an hour into the day after, read
    /// each ten minutes, on every file that names a late alert. Where the district said school is on,
    /// the page says that alone, so there the alert's times turn nothing.
    func testTheModelTurnsWithTheWords() throws {
        let family = try family()
        var seen: Set<String> = []
        var on = 0
        for entries in family.cases {
            let key = "\(try XCTUnwrap(entries[1].text)) \(entries[2]) \(entries[3]) \(try XCTUnwrap(entries[4].text))"
            let one = try read(entries, family)
            guard let start = one.detail.why?.alertFrom?.at, !seen.contains(key) else {
                continue
            }
            seen.insert(key)
            let midnight = try XCTUnwrap(atWall(one.headline.day, 0, one.zones.school))
            let next = try XCTUnwrap(atWall(one.headline.day, 24 * 60, one.zones.school))
            func said(_ now: Int64) -> String? {
                return one.model(now).why?.sentence?.drawnString
            }
            let open = one.detail.why?.reasons.contains { $0.reason.kind == "said_open" } ?? false
            on += open ? 1 : 0
            for turn in [midnight, start, next] where open {
                XCTAssertNotEqual(one.model(turn - 1).nextChange, turn, "\(key): shown again at \(turn)")
                XCTAssertEqual(said(turn - 1), "Synthetic District said school is on, so the chance is low.", key)
                XCTAssertEqual(said(turn), said(turn - 1), key)
            }
            for turn in [midnight, start, next] where !open {
                XCTAssertEqual(one.model(turn - 1).nextChange, turn, "\(key): shown again at \(turn)")
                XCTAssertNotEqual(said(turn - 1), said(turn), "\(key): the words turn at \(turn)")
            }
            var now = midnight - 5 * hourMs
            while now < next + hourMs {
                let shown = one.model(now)
                let until = min(shown.nextChange ?? Int64.max, next + hourMs)
                XCTAssertGreaterThan(until, now, key)
                for probe in stride(from: now, to: until, by: Int(10 * minuteMs)) where shownTexts(in: one.model(probe)) != shownTexts(in: shown) {
                    XCTFail("\(key): what is said at \(now) is not said at \(probe), before its change at \(until)")
                    break
                }
                now = until
            }
        }
        XCTAssertGreaterThan(seen.count, 70)
        XCTAssertGreaterThan(on, 0)
    }

    // My School -----------------------------------------------------------------------------------

    /// The sentence of My School's Why page, its spaces plain.
    private func sentence(_ model: MySchoolModel?) -> String? {
        return model?.chance?.details?.why?.sentence?.drawnString.replacingOccurrences(of: SiteFormat.noBreakSpace, with: " ")
    }

    /// On each clock: the page says the alert's day until the school's midnight, and the hour alone from
    /// then on. As on the site, the panel leaves the day at 7:30 AM, so before any late alert starts.
    func testMySchoolSaysItFromTheEveningBeforeUntilTheDayIsUnderWay() throws {
        for zone in ["Pacific/Guam", "America/New_York", "America/Chicago", "America/Phoenix", "America/Los_Angeles", "Pacific/Honolulu"] {
            let midnight = try XCTUnwrap(atWall("2027-01-12", 0, zone))
            let start = try XCTUnwrap(atWall("2027-01-12", 10 * 60, zone))
            func model(_ now: Int64, days: [String], place: Double, made: Int64) throws -> MySchoolModel {
                let forecast: GoldenValue = .object([
                    "state": .string("forecast"), "p_no_school": .number(0.02), "p_delay": .number(0), "reasons": .array([]),
                    "why": .object([
                        "base": .object(["kind": .string("pooled"), "scope": .string("state"), "points": .number(2)]), "alert_out": .bool(true),
                        "alert_from": .object(["alert": .string("winter_storm_warning"), "at": .string(LiveRunTests.World.instant(start))]),
                    ]),
                ])
                let changes = GoldenValue.array([
                    .array([.array([.string("predictions"), .string("days")]), .array(days.map { .string($0) })]),
                    .array([.array([.string("predictions"), .string("generated_at")]), .string(LiveRunTests.World.instant(made))]),
                    .array([.array([.string("predictions"), .string("districts"), .number(0), .string("time_zone")]), .string(zone)]),
                    .array([.array([.string("predictions"), .string("districts"), .number(0), .string("days"), .number(place)]), forecast]),
                ])
                let file = try XCTUnwrap(withChanges(try FixtureFile.json("tour/tour-calm.json"), changes))
                let input = try XCTUnwrap(MySchoolInput.decode(read: file, viewerZone: nil), "the changed file does not decode")
                return mySchoolModel(MySchoolInput(
                    closings: input.closings, predictions: input.predictions, season: input.season, school: input.school, record: input.record,
                    schoolZone: toldSchoolZone(input.predictions, record: input.record), viewerZone: zone, now: now
                ))
            }
            func evening(_ now: Int64) throws -> MySchoolModel {
                return try model(now, days: ["2027-01-11", "2027-01-12"], place: 1, made: midnight - 30 * minuteMs)
            }
            func morning(_ now: Int64) throws -> MySchoolModel {
                return try model(now, days: ["2027-01-12", "2027-01-13"], place: 0, made: midnight + 7 * hourMs)
            }
            for now in [midnight - 20 * minuteMs, midnight - 1] {
                let shown = try evening(now)
                XCTAssertEqual(sentence(shown), "A winter storm warning starts at 10 AM on Tuesday. \(Self.why)", zone)
                XCTAssertEqual(shown.chance?.details?.rows.map { $0.title.drawnString }, ["No winter alert before school"], zone)
                XCTAssertEqual(shown.nextChange, midnight, zone)
                XCTAssertEqual(shown.chance?.details?.nextChange, midnight, "\(zone): the page itself turns then")
            }
            let hour = "A winter storm warning starts at 10 AM. \(Self.why)"
            XCTAssertEqual(sentence(try evening(midnight)), hour, zone)
            let leaves = midnight + 7 * hourMs + 30 * minuteMs
            XCTAssertEqual(sentence(try morning(leaves - 1)), hour, zone)
            XCTAssertEqual(try morning(leaves - 1).nextChange, leaves, "\(zone): the day is under way before the alert starts")
            let after = try morning(leaves)
            XCTAssertNotEqual(after.chance?.day, "2027-01-12", zone)
            XCTAssertFalse(shownTexts(in: after).contains { $0.drawnString.contains("winter storm warning starts") }, zone)
        }
    }

    /// The same by the run the app draws from: at midnight the weekday goes by the clock alone, with
    /// every read saying nothing has changed.
    func testTheRunTurnsTheWordsAtMidnightByTheClockAlone() throws {
        let files = RunFiles()
        let world = try files.closedWorld()
        // Monday, January 11, 11:30 PM in Chicago, with nothing posted.
        let midnight = try at("2027-01-12T06:00:00Z")
        world.wallFrom = midnight - 30 * minuteMs
        var predictions = try files.tour("tour-calm", "predictions")
        var districts = try XCTUnwrap(predictions["districts"] as? [LiveRunTests.Object])
        var days = try XCTUnwrap(districts[0]["days"] as? [LiveRunTests.Object])
        var why = try XCTUnwrap(days[1]["why"] as? LiveRunTests.Object)
        why["alert_out"] = true
        why["alert_from"] = ["alert": "advisory", "at": "2027-01-13T00:30:00Z"]
        days[1]["why"] = why
        districts[0]["days"] = days
        predictions["districts"] = districts
        world.replies["closings"] = LiveRunTests.Reply(says: .fresh(try files.tour("tour-calm", "closings")))
        world.replies["predictions"] = LiveRunTests.Reply(says: .fresh(predictions))
        world.show(try files.school("000000000002"))
        world.run.front(true)
        world.run(until: 1_000)
        // The phone keeps New York's time, so the school's zone is named.
        XCTAssertEqual(sentence(world.step.model), "A winter advisory starts at 6:30 PM CT on Tuesday. \(Self.out)")
        world.replies["closings"] = LiveRunTests.Reply(says: .unchanged)
        world.replies["predictions"] = LiveRunTests.Reply(says: .unchanged)
        world.run(until: 30 * minuteMs - 1)
        XCTAssertEqual(sentence(world.step.model), "A winter advisory starts at 6:30 PM CT on Tuesday. \(Self.out)")
        world.run(until: 30 * minuteMs + 250)
        XCTAssertEqual(sentence(world.step.model), "A winter advisory starts at 6:30 PM CT. \(Self.out)")
    }

    /// The pipeline's own morning, as the site's test reads it (predictions.contract.test.ts): which
    /// days name one, and what the panel says at 7:05 AM, at 7:30 AM and once a day is posted.
    func testThePipelinesOwnMorning() throws {
        let file = try XCTUnwrap(parsePredictions(try SiteFixture.json("predict/golden/late_alert_predictions.json")))
        var named: [String] = []
        for entry in file.districts {
            for day in file.days {
                let detail = try XCTUnwrap(forecastDetail(district: entry.district, school: nil, day: day, zone: entry.timeZone, file: file))
                if let late = try XCTUnwrap(detail.why).alertFrom {
                    named.append("\(entry.district) \(day) \(late.alert.rawValue)")
                }
            }
        }
        XCTAssertEqual(named, ["1 2026-01-07 advisory", "2 2026-01-07 advisory", "3 2026-01-07 advisory", "4 2026-01-08 winter_storm_warning"])
        func shown(district: Int? = nil, school: Int? = nil, _ now: String, posted: Bool = false) throws -> PlainWhy? {
            let moment = try at(now)
            let outlook = try XCTUnwrap(schoolOutlook(district: district, school: school, directory: file.directory, shipped: true, predictions: file, now: moment))
            guard let headline = ChanceLines.headline(outlook, decidedToday: posted, decidedTomorrow: false, now: moment) else {
                return nil
            }
            return ChanceSum.why(chance: headline.noSchool, ChanceWords.LineContext(
                detail: try XCTUnwrap(forecastDetail(district: district, school: school, day: headline.day, zone: outlook.timeZone, file: file)),
                day: headline.day, district: "Riverside", state: "GA", now: moment, zones: ChanceZones(school: outlook.timeZone, viewer: outlook.timeZone), night: false, moved: nil
            ))
        }
        let morning = "2026-01-07T13:05:00Z"
        for why in [try shown(district: 1, morning), try shown(district: 3, morning), try shown(school: 7, morning)] {
            XCTAssertEqual(why?.headline, "A winter advisory starts at 10\u{00A0}AM. \(Self.why)")
            XCTAssertEqual(why?.rows.first?.title, "No winter alert before school")
        }
        // The 7th is under way, or posted: the 8th says only that an alert is out.
        for next in [try shown(district: 1, "2026-01-07T13:35:00Z"), try shown(district: 1, morning, posted: true)] {
            XCTAssertNotNil(next)
            XCTAssertNil(next?.headline)
            XCTAssertEqual(next?.rows.first?.title, "No winter alert for this day")
        }
        // In Denver the warning is the 8th's: from 7:30 AM on the 7th it is named, with its day.
        for (district, school) in [(4, nil), (nil, 9)] as [(Int?, Int?)] {
            XCTAssertNil(try shown(district: district, school: school, "2026-01-07T14:29:00Z")?.headline)
            let why = try shown(district: district, school: school, "2026-01-07T14:30:00Z")
            XCTAssertEqual(why?.headline, "A winter storm warning starts at noon on Thursday. \(Self.why)")
            XCTAssertEqual(why?.rows.first?.title, "No winter alert before school")
        }
    }
}
