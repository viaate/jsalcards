import Foundation
import XCTest
@testable import SnowlightCore

/// The chance's details (Files/ChanceDetailFile.swift, Words/ChanceDetail*.swift) are the site's
/// (web/src/app/chance.ts `movedView`, `chartView`'s night, `whyView`; web/src/app/steps.ts),
/// string for string, for every case of chance-details.json; and the screen's model
/// (Screens/ChanceDetails.swift) says only what they hold.
final class ChanceDetailsTests: XCTestCase {
    private struct Family {
        var directory: DirectoryStamp?
        var files: [String: PredictionsFile] = [:]
        var raw: [String: JSONValue] = [:]
        var answers: [Int: GoldenValue] = [:]
        var cases: [[GoldenValue]] = []
        /// The readers' zones, which a case names by their place in the list.
        var viewers: [String] = []
        var standing: [String: JSONValue] = [:]
        /// What is known of the district's own past, which a case names by its place in the list.
        var pasts: [Past] = []
    }

    private struct Past {
        let standing: String?
        let habit: Habit?
        let told: Bool
    }

    private func family() throws -> Family {
        let golden = try GoldenFile.family("chance-details")
        var read = Family()
        for value in golden.cases {
            guard let found = kindOf(value) else {
                XCTFail("chance-details: a case this test cannot read: \(value)")
                continue
            }
            let entries = found.entries
            switch found.kind {
            case "directory":
                read.directory = parseStamp(element(entries, 1)?.json)
            case "viewers":
                read.viewers = try entries.dropFirst().map { try XCTUnwrap($0.text) }
            case "file":
                let key = try XCTUnwrap(entries[1].text)
                var json: JSONValue?
                if let path = entries[2].text {
                    json = try SiteFixture.json(path)
                } else if let base = entries[3].text, let from = read.raw[base] {
                    json = withChanges(from, entries[4])
                }
                let file = try XCTUnwrap(json, "chance-details: a file this test cannot make: \(key)")
                read.raw[key] = file
                read.files[key] = try XCTUnwrap(parsePredictions(file), "chance-details: the app refuses \(key)")
            case "standing":
                var from: JSONValue?
                if let path = entries[2].text {
                    from = try SiteFixture.json(path)
                } else if let base = entries[3].text, let known = read.standing[base] {
                    from = withChanges(known, entries[4])
                }
                read.standing[try XCTUnwrap(entries[1].text)] = try XCTUnwrap(from, "chance-details: a standing file this test cannot make: \(entries)")
            case "past":
                var habit: Habit?
                if case .array(let row) = entries[3] {
                    habit = Habit(part: 0, tier: 3, days: number(row, 0), none: number(row, 1), home: number(row, 2), near: number(row, 3), storms: 6, winters: 2)
                }
                read.pasts.append(try Past(standing: entries[2].text, habit: habit, told: XCTUnwrap(entries[4].flag)))
            case "answer":
                let index = try XCTUnwrap(entries[1].numeric.flatMap { Int(exactly: $0) })
                read.answers[index] = entries[2]
            case "case":
                read.cases.append(entries)
            default:
                XCTFail("chance-details: a case of a kind this test does not know: \(found.kind)")
            }
        }
        return read
    }

    /// One case, read: its headline, its detail, its zones and its moment.
    private struct Case {
        let headline: ChanceHeadline
        let detail: ForecastDetail
        let district: String
        let state: String
        let zones: ChanceZones
        let now: Int64
        let past: ChanceWords.PastSource
    }

    private func number(_ row: [GoldenValue], _ at: Int) -> Int {
        return element(row, at)?.numeric.flatMap { Int(exactly: $0) } ?? -1
    }

    /// The case's standing file as the page hands it to the why.
    private func past(_ entry: GoldenValue, district: Int?, _ family: Family) throws -> ChanceWords.PastSource {
        let known = try XCTUnwrap(entry.numeric.flatMap { Int(exactly: $0) }.flatMap { element(family.pasts, $0) })
        guard let key = known.standing else {
            return ChanceWords.PastSource.unread
        }
        let raw = try XCTUnwrap(family.standing[key])
        let file = try XCTUnwrap(StandingFile(raw, stamp: raw.fields?["stamp"]?.text ?? ""), "chance-details: the app refuses the standing file \(key)")
        return ChanceWords.PastSource(file, district: district, habit: known.habit, told: known.told)
    }

    private func read(_ entries: [GoldenValue], _ family: Family) throws -> Case? {
        let key = try XCTUnwrap(entries[1].text)
        let file = try XCTUnwrap(family.files[key])
        let district = entries[2].numeric.flatMap { Int(exactly: $0) }
        let school = entries[3].numeric.flatMap { Int(exactly: $0) }
        let now = try XCTUnwrap(inputInstant(entries[4]))
        let decided = try XCTUnwrap(entries[5].flag)
        let viewer = try XCTUnwrap(entries[6].numeric.flatMap { Int(exactly: $0) }.flatMap { element(family.viewers, $0) })
        let directory = try XCTUnwrap(family.directory)
        guard let outlook = schoolOutlook(district: district, school: school, directory: directory, shipped: true, predictions: file, now: now),
              let headline = ChanceLines.headline(outlook, decidedToday: decided, decidedTomorrow: false, now: now) else {
            return nil
        }
        let detail = try XCTUnwrap(forecastDetail(district: district, school: school, day: headline.day, zone: outlook.timeZone, file: file))
        let names = ["Synthetic District One", "Synthetic District Two"]
        return Case(
            headline: headline, detail: detail, district: district.flatMap { element(names, $0) } ?? "Synthetic Private School",
            state: try XCTUnwrap(entries[8].text), zones: ChanceZones(school: outlook.timeZone, viewer: viewer), now: now,
            past: try past(entries[9], district: district, family)
        )
    }

    /// The whole of the site's one plain reason, by the sum's own code, which testEveryCaseAsTheSite holds to the site.
    private func reason(of one: Case) throws -> String? {
        let night = one.detail.night.flatMap { nightShows($0, now: one.now) ? $0 : nil }
        let moved = try one.detail.previous.flatMap { try ChanceWords.moved($0, current: one.headline.noSchool, now: one.now, one.zones) }
        return ChanceSum.why(chance: one.headline.noSchool, ChanceWords.LineContext(
            detail: one.detail, day: one.headline.day, district: one.district, state: one.state, now: one.now, zones: one.zones, night: night != nil,
            moved: moved == nil ? nil : one.detail.previous.flatMap { ChanceWords.way($0, current: one.headline.noSchool) },
            past: one.past
        ))?.headline
    }

    /// The app's answer in the family's encoding.
    private func encoded(_ one: Case) throws -> GoldenValue {
        let moved = try one.detail.previous.flatMap { try ChanceWords.moved($0, current: one.headline.noSchool, now: one.now, one.zones) }
        let night = one.detail.night.flatMap { nightShows($0, now: one.now) ? $0 : nil }
        var chart = GoldenValue.null
        if let shown = night {
            var keys: [GoldenValue] = []
            if let first = shown.heavyFirst, let last = shown.heavyLast {
                keys.append(.string(try ChanceWords.heaviestKey(shown.start + Int64(first) * hourMs, shown.start + Int64(last) * hourMs, one.zones)))
            }
            keys.append(.string(try ChanceWords.endKey(shown.low, shown.high, shown.end, one.zones)))
            chart = .array([
                .number(Double(shown.start)), .number(Double(shown.end)), .array(shown.least.map { .number($0) }),
                .number(shown.low), .number(shown.high),
                shown.heavyFirst.map { .number(Double($0)) } ?? .null, shown.heavyLast.map { .number(Double($0)) } ?? .null,
                .string(try ChanceWords.nightSummary(shown, one.zones)), .array(keys), .number(Double(nightUntil(shown))),
                golden(try ChanceWords.countdown(shown.end, now: one.now, one.zones)),
            ])
        }
        let why = ChanceSum.why(chance: one.headline.noSchool, ChanceWords.LineContext(
            detail: one.detail, day: one.headline.day, district: one.district, state: one.state, now: one.now, zones: one.zones, night: night != nil,
            moved: moved == nil ? nil : one.detail.previous.flatMap { ChanceWords.way($0, current: one.headline.noSchool) },
            past: one.past
        ))
        let sum: GoldenValue = why.map { found in
            .array([
                .string(found.title), golden(found.headline),
                goldenRows(found.rows), golden(found.still), .string(found.totalLabel), .string(found.totalNumber),
            ])
        } ?? .null
        return .array([golden(moved), chart, sum])
    }

    /// The day right after a winter closing by its forecast high, a watch and the first day back after a
    /// storm: the row under the chance is the sum's own first line, and an alert has its card only where
    /// one counts for the day. A watch is no alert that counts, and is only ever said on the Why page.
    /// An extreme cold warning day names the cold warning, whatever stronger alert is out beside it.
    func testTheRowsOfADayAfterAClosingAndOfAWatch() throws {
        let family = try family()
        var seen: [String: Int] = [:]
        for entries in family.cases {
            guard let one = try read(entries, family), let why = one.detail.why else {
                continue
            }
            var kind = why.watch == nil ? nil : "watch"
            switch why.base.kind {
            case .afterHigh:
                kind = "high"
            case .daysOff:
                kind = "days off"
            case .coldStart:
                kind = "cold"
            case .alert, .dayAfter, .similarDays, .pooled, .stateRecord, .stateLevel, .stormClass:
                break
            }
            guard let of = kind else {
                continue
            }
            let model = ChanceDetailLines.details(one.headline, one.detail, school: nil, district: ShownText(one.district), state: one.state, zones: one.zones, now: one.now, notPosted: true, past: one.past)
            let page = try XCTUnwrap(model.why, "\(entries): this day has no why")
            let first = try XCTUnwrap(page.parts.first?.title, "\(entries)")
            XCTAssertNotNil(page.sentence, "\(entries)")
            if of == "cold" {
                XCTAssertEqual(first.drawnString, "Cold warning", "\(entries)")
                XCTAssertFalse(page.whole?.contains("storm") ?? true, "\(entries)")
            }
            if why.base.alert != nil || why.base.weather != nil {
                XCTAssertEqual(model.rows.first { $0.icon == ChanceDetails.Icon.alert }?.title, first, "\(entries)")
                XCTAssertEqual(page.alert == nil, why.alertOver, "\(entries)")
            } else {
                XCTAssertEqual(model.rows.first { $0.icon == ChanceDetails.Icon.calm }?.title, first, "\(entries)")
                XCTAssertNil(page.alert, "\(entries)")
                XCTAssertFalse(model.rows.contains { $0.icon == ChanceDetails.Icon.alert }, "\(entries)")
            }
            seen[of, default: 0] += 1
        }
        for kind in ["high", "watch", "days off", "cold"] {
            XCTAssertGreaterThan(seen[kind] ?? 0, 5, kind)
        }
    }

    func testEveryCaseAsTheSite() throws {
        let family = try family()
        let differences = Differences()
        for entries in family.cases {
            differences.compared()
            let index = try XCTUnwrap(entries[7].numeric.flatMap { Int(exactly: $0) })
            let want = try XCTUnwrap(family.answers[index])
            let mine = try read(entries, family).map { try encoded($0) } ?? .null
            if mine != want {
                differences.note("\(entries): the site \(want), the app \(mine)")
            }
        }
        differences.report("chance-details")
    }

    /// The model of every case: its parts add up to its number, its badge is there from 50%, its
    /// bars and marks lie on the chart, and it changes by itself no later than the site's chart
    /// stops showing.
    func testTheModelOfEveryCase() throws {
        let family = try family()
        var nights = 0
        var whys = 0
        var firsts: Set<String> = []
        for entries in family.cases {
            guard let one = try read(entries, family) else {
                continue
            }
            let model = ChanceDetailLines.details(one.headline, one.detail, school: ShownText("Synthetic Middle School B"), district: ShownText(one.district), state: one.state, zones: one.zones, now: one.now, notPosted: true, past: one.past)
            XCTAssertEqual(model.badge?.drawnString, one.headline.noSchool >= 0.5 ? "High chance" : nil, "\(entries)")
            if let why = model.why {
                whys += 1
                XCTAssertEqual(why.total.value, one.headline.spoken, "\(entries)")
                XCTAssertEqual(why.title.drawnString, why.link.drawnString + "?", "\(entries)")
                XCTAssertEqual(why.moments.last?.kind, ChanceDetails.MomentKind.call, "\(entries)")
                // Counted over other days than its own, a day claims no alert, and so has no row.
                XCTAssertTrue(!model.rows.isEmpty || one.detail.why?.base.borrowed == true, "\(entries)")
                XCTAssertFalse(why.parts.isEmpty, "\(entries)")
                // The reason is all there, its first sentence on the page and the others behind a tap on it.
                XCTAssertEqual(why.whole, try reason(of: one), "\(entries)")
                if let first = why.sentence?.drawnString {
                    firsts.insert(first)
                    XCTAssertTrue(first.hasSuffix(".") && first.count <= 130 && !first.dropLast().contains(". "), first)
                }
            }
            if let night = model.night {
                nights += 1
                let shown = try XCTUnwrap(one.detail.night)
                XCTAssertFalse(night.bars.isEmpty, "\(entries)")
                XCTAssertEqual(night.bars.map { $0.height }.max(), 1, "\(entries)")
                for bar in night.bars {
                    XCTAssertTrue(bar.from >= 0 && bar.from < bar.to && bar.to <= 1 && bar.height > 0, "\(entries)")
                }
                let turn = try XCTUnwrap(model.nextChange)
                XCTAssertTrue(turn > one.now && turn <= nightUntil(shown) && turn - one.now <= minuteMs, "\(entries)")
            } else {
                XCTAssertNil(model.countdown, "\(entries)")
                XCTAssertFalse(model.why?.moments.contains { $0.kind == ChanceDetails.MomentKind.present } ?? false, "\(entries)")
            }
        }
        XCTAssertGreaterThanOrEqual(nights, 20)
        XCTAssertGreaterThanOrEqual(whys, 300)
        XCTAssertGreaterThan(firsts.count, 5)
    }

    /// The Home Screen's widget says the night's snow by the same row, without its hour.
    func testTheWidgetsSnowOfEveryCase() throws {
        let family = try family()
        var said = 0
        for entries in family.cases {
            guard let one = try read(entries, family) else {
                continue
            }
            let model = ChanceDetailLines.details(one.headline, one.detail, school: nil, district: ShownText(one.district), state: one.state, zones: one.zones, now: one.now, notPosted: true, past: one.past)
            let value = model.rows.first { $0.icon == ChanceDetails.Icon.snow && $0.value != nil }?.value?.drawnString
            guard let snow = NightLines.snow(model)?.drawnString else {
                XCTAssertNil(value, "\(entries)")
                continue
            }
            said += 1
            let words = snow.replacingOccurrences(of: "\u{a0}", with: " ")
            XCTAssertNotNil(words.range(of: #"^[0-9.]+( to [0-9.]+)? in of snow$"#, options: .regularExpression), words)
            XCTAssertEqual(value?.hasPrefix(String(snow.dropLast(" of snow".count))), true, words)
        }
        XCTAssertGreaterThan(said, 0)
    }

    /// The approved drawing's storm night in the app's words, from the family's own file: the
    /// countdown, the rows, the page and its timeline.
    func testAStormNight() throws {
        let family = try family()
        let model = try model("night 0", family)
        XCTAssertEqual(shownTexts(in: model).map { $0.drawnString.replacingOccurrences(of: "\u{00A0}", with: " ") }, [
            "High chance", "Snow forecast in ", "46m", "Up from 41% at 5 PM",
            "8:14 PM", "9 PM", "7 AM", "From 8 PM to 7 AM, the forecast has 4 to 6 inches of new snow at the district’s public schools.",
            "Heavy snow overnight", "Heaviest snow 10 PM to 2 AM", "4 to 6 in by 7 AM",
            "Winter storm warning", "National Weather Service", "Active",
            "Why 57%", "Why 57%?", "Synthetic Middle School B", "Tuesday", "Back",
            "Winter storm warning", "National Weather Service", "Counts toward Tuesday’s 57%",
            "The forecast has more snow than usual here, so the chance goes up.",
            "Now, 8:14 PM", "Snow forecast to start", "In 46m", "9 PM", "Heaviest snow", "4 to 6 in by 7 AM", "10 PM to 2 AM",
            "Tuesday’s call", "Synthetic District One", "Not posted yet",
            "Winter storm warning",
            "A winter storm warning is out for Tuesday. For Synthetic District One, days like that start at 45%.",
            "45%",
            "About 5.6 inches of snow by noon", "The forecast has more snow than usual here, so the chance goes up.", "+12",
            "All together", "57%",
        ])
        XCTAssertEqual(model.night?.bars.count, 9)
    }

    /// A day whose alert is over (`alert_over`): its row says "Over" where it said "Active", its
    /// words say the alert was out and never that it is, its Why page has no card of an alert that
    /// is out, and nothing else moves. The site's own
    /// words for it are the family's "over" files; here every day of the family takes the flag,
    /// the test step's among them, and one whose base names no alert, or that has an alert out,
    /// is not read with it.
    func testAnAlertThatIsOverIsNeverSaidToBeOut() throws {
        let family = try family()
        func texts(_ made: ChanceDetails) -> [String] {
            return shownTexts(in: made).map { $0.drawnString }
        }
        func chip(_ made: ChanceDetails) -> String? {
            return made.rows.first { $0.icon == ChanceDetails.Icon.alert }?.value?.drawnString
        }
        func flagged(_ key: String, _ value: GoldenValue) throws -> PredictionsFile {
            let path: [GoldenValue] = [.string("districts"), .number(0), .string("days"), .number(0), .string("why"), .string("alert_over")]
            let raw = try XCTUnwrap(family.raw[key])
            let file = try XCTUnwrap(withChanges(raw, .array([.array([.array(path), value])])), key)
            return try XCTUnwrap(parsePredictions(file), key)
        }
        var over = 0
        var cards = 0
        var steps = 0
        var refused = 0
        for entries in family.cases {
            guard let key = entries[1].text, key.hasPrefix("today "), let one = try read(entries, family), let why = one.detail.why else {
                continue
            }
            func detail(_ value: GoldenValue) throws -> ForecastDetail {
                return try XCTUnwrap(forecastDetail(district: 0, school: nil, day: one.headline.day, zone: one.zones.school, file: flagged(key, value)))
            }
            func model(_ detail: ForecastDetail) -> ChanceDetails {
                return ChanceDetailLines.details(one.headline, detail, school: nil, district: ShownText(one.district), state: one.state, zones: one.zones, now: one.now, notPosted: true, past: one.past)
            }
            XCTAssertFalse(why.alertOver, key)
            XCTAssertEqual(try detail(.bool(false)), one.detail, key)
            XCTAssertNil(try detail(.string("yes")).why, key)
            let named = why.base.alert != nil || why.base.weather != nil
            guard named, !why.alertOut else {
                refused += 1
                XCTAssertNil(try detail(.bool(true)).why, key)
                continue
            }
            let flag = try detail(.bool(true))
            XCTAssertEqual(flag.why?.alertOver, true, key)
            let was = model(one.detail)
            let now = model(flag)
            XCTAssertFalse(texts(now).contains { $0.contains(" is out") }, key)
            XCTAssertEqual(now.why == nil, was.why == nil, key)
            XCTAssertEqual(now.why?.parts.map { $0.value }, was.why?.parts.map { $0.value }, key)
            XCTAssertEqual(now.why?.total, was.why?.total, key)
            XCTAssertEqual(chip(now), chip(was) == nil ? nil : "Over", key)
            XCTAssertEqual(chip(was), chip(was) == nil ? nil : "Active", key)
            // The page's card of the alert stands exactly where the row says "Active".
            if let page = was.why {
                XCTAssertEqual(page.alert == nil, chip(was) == nil, key)
                cards += page.alert == nil ? 0 : 1
            }
            XCTAssertNil(now.why?.alert, key)
            if texts(was).contains(where: { $0.contains(" is out") }) {
                over += 1
                // The page's reason says it in two sentences, the second behind the tap; a part's words are one text.
                let whole = texts(now) + [now.why?.whole].compactMap { $0 }
                XCTAssertTrue(whole.contains { $0.contains(" was out for ") && $0.contains("It is over now") }, key)
            }
            if case .some(.trial) = why.reasons.last?.reason {
                steps += 1
            }
        }
        XCTAssertGreaterThan(over, 60)
        XCTAssertGreaterThan(cards, 60)
        XCTAssertGreaterThan(steps, 3)
        XCTAssertGreaterThan(refused, 15)
    }

    /// Most days: a small chance, no alert and no snow. One row, one plain reason, one part.
    func testACalmDay() throws {
        let family = try family()
        // The keys in their order, so that each run asks the same; and none that has too few cases for `model`.
        let key = try XCTUnwrap(family.files.keys.sorted().first(where: { key in
            guard family.cases.filter({ $0[1].text == key }).count > (key.hasPrefix("night") ? 1 : 0), let made = try? model(key, family) else {
                return false
            }
            return made.rows.map { $0.title.drawnString } == ["No winter alert"] && made.why?.parts.count == 1
        }))
        let calm = try model(key, family)
        XCTAssertNil(calm.badge)
        XCTAssertNil(calm.night)
        XCTAssertNil(calm.cold)
        XCTAssertNil(calm.countdown)
        XCTAssertNil(calm.why?.alert)
        XCTAssertEqual(calm.why?.moments.count, 1)
        XCTAssertEqual(calm.why?.parts.first?.title.drawnString, "No winter alert")
    }

    /// The two tour fixtures of the pictures (tour-night, tour-calm): the chance leads, and the
    /// screen's model carries the details, the storm's with its night and a wake each minute,
    /// the calm day's with neither.
    func testTheTourFixtures() throws {
        func model(_ name: String) throws -> MySchoolModel {
            return mySchoolModel(try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), name))
        }
        let night = try model("tour-night")
        XCTAssertEqual(night.lead, MySchoolModel.Lead.chance)
        XCTAssertEqual(night.chance?.number.drawnString, "64")
        XCTAssertEqual(night.nextChange, parseInstant("2027-01-12T02:15:00Z"))
        let details = try XCTUnwrap(night.chance?.details)
        XCTAssertEqual(details.countdown?.time.drawnString, "4h\u{00A0}46m")
        XCTAssertEqual(details.rows.map { $0.icon }, [ChanceDetails.Icon.snow, ChanceDetails.Icon.alert])
        XCTAssertEqual(details.night?.bars.count, 6)
        XCTAssertEqual(details.why?.link.drawnString, "Why 64%")
        let calm = try model("tour-calm")
        XCTAssertEqual(calm.lead, MySchoolModel.Lead.chance)
        XCTAssertEqual(calm.chance?.details?.rows.map { $0.icon }, [ChanceDetails.Icon.calm])
        XCTAssertNil(calm.chance?.details?.night)
        XCTAssertNil(calm.chance?.details?.badge)
        XCTAssertEqual(calm.chance?.details?.why?.sentence?.drawnString, "No winter warning or advisory is out, so the chance is low.")
        XCTAssertEqual(calm.chance?.details?.why?.rest?.drawnString, "Floods, thunderstorms, wind and fog do not change it.")
    }

    // The card beside a status --------------------------------------------------------------------

    /// The card's shorter night, for every night of the family that shows: it begins two hours before the
    /// snow or now, its bars are the chart's own hours, its marks stand on it in order, and it is there
    /// exactly where the chart is.
    func testTheCardsNightOfEveryCase() throws {
        let family = try family()
        var nights = 0
        var middles = 0
        for entries in family.cases {
            guard let one = try read(entries, family), let night = one.detail.night, nightShows(night, now: one.now) else {
                continue
            }
            let chart = ChanceDetailLines.details(one.headline, one.detail, school: nil, district: ShownText(one.district), state: one.state, zones: one.zones, now: one.now, notPosted: true, past: one.past).night
            guard let card = try ChanceDetailLines.cardNight(night, now: one.now, one.zones) else {
                XCTAssertTrue(chart?.bars.isEmpty ?? true, "\(entries)")
                continue
            }
            nights += 1
            XCTAssertEqual(card.bars.map { $0.height }, chart?.bars.map { $0.height }, "\(entries)")
            XCTAssertEqual(card.end, chart?.end, "\(entries)")
            XCTAssertEqual(card.spoken, chart?.spoken, "\(entries)")
            XCTAssertEqual(card.snow?.label, chart?.snow?.label, "\(entries)")
            for bar in card.bars {
                XCTAssertTrue(bar.from >= 0 && bar.from < bar.to && bar.to <= 1, "\(entries)")
            }
            // Never longer than the chart, so its bars are never thinner.
            let widest = card.bars.map { $0.to - $0.from }.max() ?? 0
            XCTAssertGreaterThanOrEqual(widest, (chart?.bars.map { $0.to - $0.from }.max() ?? 1) - 1e-9, "\(entries)")
            if let middle = card.middle {
                middles += 1
                XCTAssertTrue(middle.place > (card.snow?.place ?? 0) && middle.place < 1, "\(entries)")
            }
        }
        XCTAssertGreaterThanOrEqual(nights, 20)
        XCTAssertGreaterThan(middles, 10)
    }

    /// The Closed picture's next day (tour-closed-next): 41%, the reason of a night that shows, bars from
    /// 7 PM, two hours before the snow, to 7 AM, and the Why page of a leading chance.
    func testTheNextDaysCard() throws {
        let model = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed-next.json"), viewerZone: nil)))
        guard case .posted(let posted) = model.lead else {
            XCTFail("no status leads")
            return
        }
        XCTAssertEqual(posted.status, .closed)
        let card = try XCTUnwrap(model.chanceCard)
        XCTAssertEqual([card.weekday, card.line, card.reason ?? ShownText("")].map { $0.drawnString }, ["Wednesday", "Chance of no school", "Snow forecast overnight"])
        XCTAssertEqual(model.chance?.number.drawnString, "41")
        XCTAssertEqual(model.chance?.details?.why?.link.drawnString, "Why 41%")
        let night = try XCTUnwrap(card.night)
        XCTAssertEqual(night.bars.count, 10)
        XCTAssertEqual(night.snow?.label.drawnString, "9\u{00A0}PM")
        XCTAssertEqual(night.snow?.place ?? 0, 2.0 / 12, accuracy: 1e-9)
        XCTAssertEqual(night.middle?.label.drawnString, "2\u{00A0}AM")
        XCTAssertEqual(night.middle?.place ?? 0, 7.0 / 12, accuracy: 1e-9)
        XCTAssertEqual(night.end.drawnString, "7\u{00A0}AM")
        XCTAssertNil(model.waitCard)
        // Its words turn with the clock, so the screen is made again at the next minute.
        XCTAssertEqual(model.nextChange, parseInstant("2027-01-12T13:15:00Z"))
    }

    /// The reason in the card where no night shows: the first row that gives one, with its amount.
    func testTheCardsReason() throws {
        func reason(_ name: String, _ changes: String = "[]") throws -> String? {
            let list = try JSONDecoder().decode(GoldenValue.self, from: Data(changes.utf8))
            let file = try XCTUnwrap(withChanges(try FixtureFile.json("tour/\(name).json"), list), name)
            let model = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(read: file, viewerZone: nil), name))
            XCTAssertNil(model.chanceCard?.night)
            return model.chanceCard?.reason?.drawnString.replacingOccurrences(of: "\u{00A0}", with: " ")
        }
        let day = "\"predictions\", \"districts\", 0, \"days\", 1"
        XCTAssertEqual(try reason("tour-closed-first"), "No winter alert")
        // With the night's forecast gone, the next day's own snow, then what the day before was. A
        // chance is explained only where its parts make it, so each is the sum of its own.
        func chance(_ sum: Double) -> String {
            return "[[\(day), \"p_no_school\"], \(sum)]"
        }
        let none = "[[\(day), \"night\"], null]"
        XCTAssertEqual(try reason("tour-closed-next", "[\(none)]"), "Snow 2 to 4 in")
        XCTAssertEqual(try reason("tour-closed-next", "[\(none), \(chance(0.25)), [[\(day), \"why\", \"reasons\"], []]]"), "Right after a day with no school")
        // A warning, by its name; the snow with no amount is passed over.
        let bare = "{\"kind\": \"snow_total\", \"points\": 13, \"overnight\": false, \"against\": \"storms\", \"at\": \"2027-01-12T12:00:00Z\"}"
        let alert = "[[\(day), \"why\", \"base\"], {\"kind\": \"class\", \"points\": 25, \"alert\": \"winter_weather_advisory\"}]"
        XCTAssertEqual(try reason("tour-closed-next", "[\(none), \(chance(0.38)), \(alert), [[\(day), \"why\", \"reasons\"], [\(bare)]]]"), "Winter advisory")
        XCTAssertEqual(
            try reason("tour-closed-next", "[\(none), \(chance(0.38)), \(alert), [[\(day), \"why\", \"reasons\"], [\(bare)]], [[\(day), \"why\", \"alert_over\"], true]]"),
            "Winter advisory \u{00B7} Over"
        )
    }

    /// Where the district said school is on, that is the card's reason, whatever moved the chance more, with the
    /// night beside it and without.
    func testTheCardOfADaySaidToBeOn() throws {
        let day = "\"predictions\", \"districts\", 0, \"days\", 1"
        let snow = "{\"kind\": \"snow_total\", \"points\": 13, \"overnight\": false, \"against\": \"storms\", \"at\": \"2027-01-12T12:00:00Z\"}"
        let said = "[[\(day), \"p_no_school\"], 0.24], [[\(day), \"why\", \"reasons\"], [\(snow), {\"kind\": \"said_open\", \"points\": -14}]]"
        for (changes, showsNight) in [("[\(said)]", true), ("[\(said), [[\(day), \"night\"], null]]", false)] {
            let list = try JSONDecoder().decode(GoldenValue.self, from: Data(changes.utf8))
            let file = try XCTUnwrap(withChanges(try FixtureFile.json("tour/tour-closed-next.json"), list))
            let model = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(read: file, viewerZone: nil)))
            let card = try XCTUnwrap(model.chanceCard)
            XCTAssertEqual(card.night != nil, showsNight)
            XCTAssertEqual(card.reason?.drawnString, "Synthetic District One said school is on")
        }
    }

    /// The model says the same, word for word, until its next change, and the screen is made again
    /// at it: read every ten minutes over fourteen hours, and a moment before each change, for
    /// every file of the family, each line of the why the contract has among them (the snow that
    /// has stopped since, the sun, "at 5 PM" that is "last night" from midnight on).
    func testNoWordChangesBeforeItsTurn() throws {
        let family = try family()
        var seen: Set<String> = []
        var turns = 0
        for entries in family.cases {
            let key = try XCTUnwrap(entries[1].text)
            guard !seen.contains(key), let one = try read(entries, family) else {
                continue
            }
            seen.insert(key)
            func made(_ now: Int64) -> (words: [ShownText], turn: Int64) {
                let model = ChanceDetailLines.details(one.headline, one.detail, school: nil, district: ShownText(one.district), state: one.state, zones: one.zones, now: now, notPosted: true)
                return (shownTexts(in: model), model.nextChange ?? Int64.max)
            }
            let end = one.now + 14 * hourMs
            var from = one.now
            while from < end {
                let said = made(from)
                XCTAssertGreaterThan(said.turn, from, key)
                let until = min(said.turn, end)
                let probes = stride(from: from, to: until, by: Int(10 * minuteMs)).dropFirst() + [until - 1]
                if let late = probes.first(where: { made($0).words != said.words }) {
                    XCTFail("\(key): what is said at \(from) is not said at \(late), before its change at \(said.turn)")
                    break
                }
                turns += 1
                from = until
            }
        }
        XCTAssertGreaterThan(seen.count, 150)
        XCTAssertGreaterThan(turns, 600)
    }

    /// With no closings file had, or one of another directory, the day's call is not said to be unposted; with no name for the
    /// district, no sentence is made without it.
    func testWhatIsNotKnownIsNotSaid() throws {
        let family = try family()
        let entries = try XCTUnwrap(family.cases.first(where: { $0[1].text == "night 0" }))
        let one = try XCTUnwrap(read(entries, family))
        let bare = ChanceDetailLines.details(one.headline, one.detail, school: ShownText("Synthetic Middle School B"), district: ShownText(one.district), state: one.state, zones: one.zones, now: one.now, notPosted: false)
        XCTAssertFalse(try XCTUnwrap(bare.why).moments.contains { $0.kind == ChanceDetails.MomentKind.call })
        let unnamed = ChanceDetailLines.details(one.headline, one.detail, school: nil, district: nil, state: one.state, zones: one.zones, now: one.now, notPosted: true, past: one.past)
        XCTAssertNil(unnamed.why)
        XCTAssertNotNil(unnamed.night)

        // The closings file of another directory says nothing of the school, so nor is its day's
        // call said not to be posted.
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-calm.json"), viewerZone: nil))
        let closings = try XCTUnwrap(input.closings)
        let calls: (ClosingsFile?) -> Int? = { file in
            let model = mySchoolModel(MySchoolInput(
                closings: file, predictions: input.predictions, season: nil, school: input.school, record: input.record,
                schoolZone: input.schoolZone, viewerZone: input.viewerZone, now: input.now
            ).reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
            return model.chance?.details?.why?.moments.filter { $0.kind == ChanceDetails.MomentKind.call }.count
        }
        let stamp = DirectoryStamp(generatedOn: closings.directory.generatedOn, schools: closings.directory.schools + 1, districts: closings.directory.districts)
        XCTAssertEqual(calls(closings), 1)
        XCTAssertEqual(calls(ClosingsFile(generatedAt: closings.generatedAt, generatedAtMs: closings.generatedAtMs, directory: stamp, days: closings.days)), 0)
        XCTAssertEqual(calls(nil), 0)
    }

    /// The model of a family file's second case (the first where it has one), its call unposted.
    private func model(_ key: String, _ family: Family) throws -> ChanceDetails {
        let cases = family.cases.filter { $0[1].text == key }
        let entries = try XCTUnwrap(element(cases, key.hasPrefix("night") ? 1 : 0), "no case of \(key)")
        let one = try XCTUnwrap(read(entries, family))
        return ChanceDetailLines.details(one.headline, one.detail, school: ShownText("Synthetic Middle School B"), district: ShownText(one.district), state: one.state, zones: one.zones, now: one.now, notPosted: true, past: one.past)
    }
}

extension ChanceDetails.Why {
    /// The whole of the page's reason, as the site says it in one text; nil where it has none.
    var whole: String? {
        guard let first = sentence?.drawnString else {
            return nil
        }
        return rest.map { first + " " + $0.drawnString } ?? first
    }
}
