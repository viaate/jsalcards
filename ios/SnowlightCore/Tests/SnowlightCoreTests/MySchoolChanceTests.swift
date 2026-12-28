import Foundation
import XCTest
@testable import SnowlightCore

/// My School with the chances file (route-to-phone step 1b) against the site's own school
/// panel as watchSchool shows it, for every case of school-chance.json: the four tour fixtures
/// by the examples predictions file, by none read yet, and by the file stamped at 7:00 AM in
/// Chicago, over a sweep of moments; tour-chance by the examples file with Tuesday's chance of
/// a late start at 0 (D1's file, tour-chance-no-delay's); a private school; the tour's school
/// with two nearby schools; three viewer zones. For each case:
///   (1) the school's zone the model's input takes (`toldSchoolZone`) is the one the panel
///       tells;
///   (2) the chance is the site's (its day, number and line), with the site's late start, in
///       the site's words; a chance that does not lead stands in a card keyed by its weekday
///       (route step 12, D1c), and one that leads has none;
///   (3) which days the posted rows decide (`SchoolLines.decided`), and the school's map day,
///       are the site's;
///   (4) the drawn lines are exactly the site's, and the lead is the first of the big status, the chance, the other posted day, nothing posted; where
///       the chance leads it is drawn (route step 6): the panel's chance rest, the chance's
///       chip over the map, and the season card held and not handed;
///   (5) the model's next change is the panel's next turn, or the chance's details' where that
///       comes first;
///   (6) the model's words are those of the same input with no predictions file, and the
///       chance's (its number, sign, line, late start, its reading "62%" and its details; where it
///       leads, its chip over the map, named as the header names the school; and beside a status,
///       its card's two), but for the season card's where the chance leads, the words that nothing
///       is posted, and the other days' lines, which take the form of what leads.
final class MySchoolChanceTests: XCTestCase {
    /// The family, read.
    private struct Family {
        var fixtures: [String: JSONValue] = [:]
        var predictions: [String: PredictionsFile?] = [:]
        /// Each predictions file as read or made, before it is parsed.
        var rawPredictions: [String: JSONValue] = [:]
        var records: [String: JSONValue?] = [:]
        var latest: [[GoldenValue]] = []
        var answers: [Int: GoldenValue] = [:]
        var cases: [[GoldenValue]] = []
    }

    private func family() throws -> Family {
        let golden = try GoldenFile.family("school-chance")
        var read = Family()
        var raw: [String: JSONValue] = [:]
        for value in golden.cases {
            guard let found = kindOf(value) else {
                XCTFail("school-chance: a case this test cannot read: \(value)")
                continue
            }
            let entries = found.entries
            switch found.kind {
            case "fixture":
                guard entries.count == 3, let key = entries[1].text, let path = entries[2].text else {
                    XCTFail("school-chance: a fixture this test cannot read: \(value)")
                    continue
                }
                read.fixtures[key] = try FixtureFile.json(path)
            case "predictions":
                // ["predictions", key, path, base, changes]
                guard entries.count == 5, let key = entries[1].text else {
                    XCTFail("school-chance: a predictions file this test cannot read: \(value)")
                    continue
                }
                if let path = entries[2].text {
                    let file = try SiteFixture.json(path)
                    raw[key] = file
                    read.predictions[key] = .some(parsePredictions(file))
                } else if let base = entries[3].text {
                    let file = try XCTUnwrap(raw[base].flatMap { withChanges($0, entries[4]) }, "school-chance: \(value)")
                    raw[key] = file
                    read.predictions[key] = .some(parsePredictions(file))
                } else {
                    read.predictions[key] = .some(nil)
                }
            case "record":
                guard entries.count == 3, let key = entries[1].text else {
                    XCTFail("school-chance: a record this test cannot read: \(value)")
                    continue
                }
                read.records[key] = .some(entries[2] == .null ? nil : entries[2].json)
            case "latest":
                read.latest.append(entries)
            case "answer":
                guard entries.count == 3, let number = entries[1].numeric, let index = Int(exactly: number) else {
                    XCTFail("school-chance: an answer this test cannot read: \(value)")
                    continue
                }
                read.answers[index] = entries[2]
            case "case":
                read.cases.append(entries)
            default:
                XCTFail("school-chance: a case of a kind this test does not know: \(found.kind)")
            }
        }
        read.rawPredictions = raw
        return read
    }

    /// One case's input, as the app will make it: the fixture's files and record (or the
    /// case's row), the predictions file, and the zone the panel tells from it.
    private struct Made {
        let input: MySchoolInput
        let record: SchoolRecord
        let outlook: Outlook?
    }

    private func made(_ entries: [GoldenValue], _ read: Family) -> Made? {
        // ["case", fixture, predictions, record, school, now, viewer, turn, answer]
        guard entries.count == 9, let fixtureKey = entries[1].text, let fields = read.fixtures[fixtureKey]?.fields,
              let predictionsKey = entries[2].text, let file = read.predictions[predictionsKey],
              let recordKey = entries[3].text, let row = read.records[recordKey],
              let position = entries[4].numeric, let school = Int(exactly: position),
              let now = inputInstant(entries[5]), let viewer = entries[6].text,
              let closings = parseClosings(fields["closings"]),
              let ownRow = fields["record"]?.fields?["row"] else {
            return nil
        }
        let items = (row ?? ownRow).items ?? []
        guard let record = recordOf(row ?? ownRow, index: school, directory: closings.directory, shown: element(items, 1)?.text, districtShown: element(items, 5)?.text) else {
            return nil
        }
        var season: SeasonFile?
        if let json = fields["season"], json != JSONValue.null {
            season = parseSeason(json)
        }
        let zone = toldSchoolZone(file, record: record)
        let input = MySchoolInput(closings: closings, predictions: file, season: season, school: school, record: record, schoolZone: zone, viewerZone: viewer, now: now)
        let outlook = schoolOutlook(district: record.district?.index, school: record.district == nil ? record.index : nil, directory: record.directory, shipped: true, predictions: file, now: now)
        return Made(input: input, record: record, outlook: outlook)
    }

    func testEveryCaseAsTheSite() throws {
        let read = try family()
        let differences = Differences()
        var chances = 0
        var chanceLeads = 0
        var delays = 0
        // A chance beside a status (D1c's case), and a leading chance with its late
        // start (D1b's) and with none (D1's).
        var besides = 0
        var drawnDelays = 0
        var drawnWithout = 0
        for entries in read.cases {
            differences.compared()
            guard let found = made(entries, read), let number = entries[8].numeric, let index = Int(exactly: number),
                  let answer = read.answers[index]?.entries, answer.count == 6,
                  let siteLines = answer[1].entries, let siteDecided = answer[2].entries, siteDecided.count == 2 else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            let here = "\(entries)"
            let input = found.input
            let model = mySchoolModel(input)

            // (1) The zone.
            if golden(input.schoolZone) != answer[0] {
                differences.note("\(here): the panel's zone \(answer[0]), the app's \(String(describing: input.schoolZone))")
            }

            // (2) The chance, and its late start.
            var mine: GoldenValue = .null
            if let chance = model.chance {
                chances += 1
                let siteDelay = answer[3].entries.flatMap { element($0, 3) } ?? .null
                mine = .array([.string(chance.day), .string(chance.number.drawnString), .string(chance.meaning.drawnString), siteDelay])
            }
            if mine != answer[3] {
                differences.note("\(here): the site's chance \(answer[3]), the app's \(mine)")
            }
            let status = schoolStatus(school: input.school, directory: found.record.directory, closings: input.closings, now: input.now, zone: input.schoolZone)
            let lines = (try? SchoolLines.statusLines(status, now: input.now, zone: input.viewerZone, today: schoolToday(input.now, input.schoolZone), shown: mapDay(input.now, input.schoolZone))) ?? []
            let decided = SchoolLines.decided(status, lines: lines)
            let headline = ChanceLines.headline(found.outlook, decidedToday: decided.today, decidedTomorrow: decided.tomorrow, now: input.now)
            let siteDelay = answer[3].entries.flatMap { element($0, 3) } ?? .null
            if golden(headline?.delay?.drawnString) != siteDelay {
                differences.note("\(here): the site's late start \(siteDelay), the app's \(String(describing: headline?.delay?.drawnString))")
            }
            if golden(model.chance?.delay?.drawnString) != siteDelay {
                differences.note("\(here): the site's late start \(siteDelay), the model's \(String(describing: model.chance?.delay?.drawnString))")
            }
            if let chance = model.chance, chance.spoken.drawnString != chance.number.drawnString + chance.percent.drawnString || chance.percent.drawnString != "%" {
                differences.note("\(here): the chance is read as \(chance.spoken.drawnString), not its number and its sign")
            }
            let leads = model.lead == MySchoolModel.Lead.chance
            var card: MySchoolModel.ChanceCard?
            if let chance = model.chance, !leads {
                // Its reason and its night are held by ChanceDetailsTests.
                card = MySchoolModel.ChanceCard(
                    weekday: ShownText((try? SiteFormat.weekday(chance.day).drawnString) ?? "none"), line: SiteWords.chanceNoSchool,
                    reason: model.chanceCard?.reason, night: model.chanceCard?.night
                )
            }
            if model.chanceCard != card {
                differences.note("\(here): the chance's card is \(String(describing: model.chanceCard)), the model has a chance \(model.chance != nil), it leads \(leads)")
            }
            if model.chance != nil && !leads {
                besides += 1
            }
            if siteDelay != .null {
                delays += 1
                if leads {
                    drawnDelays += 1
                }
            } else if leads {
                drawnWithout += 1
            }

            // (3) The days the posted rows decide, and the map day they are told by.
            if GoldenValue.array([.bool(decided.today), .bool(decided.tomorrow)]) != answer[2] {
                differences.note("\(here): the site decides \(answer[2]), the app (\(decided.today), \(decided.tomorrow))")
            }
            if golden(mapDay(input.now, input.schoolZone)) != answer[4] {
                differences.note("\(here): the site's map day \(answer[4]), the app's \(String(describing: mapDay(input.now, input.schoolZone)))")
            }

            // (4) The lines, and the lead.
            var theirs: [String] = []
            for entry in siteLines {
                guard let line = entry.entries, line.count == 2, let tone = line[0].text, let dated = line[1].flag else {
                    differences.note("\(here): a site line this test cannot read")
                    continue
                }
                theirs.append(tone + (dated ? " later" : " today-or-tomorrow"))
            }
            var drawn: [String] = []
            var bigStatus = false
            switch model.lead {
            case .posted(let posted):
                drawn.append(toneWord(posted.status) + " today-or-tomorrow")
                bigStatus = true
            case .chance:
                chanceLeads += 1
                if model.chance == nil {
                    differences.note("\(here): the chance leads, and there is none")
                }
            case .other(let shown):
                drawn.append(toneWord(shown.status) + " today-or-tomorrow")
                if model.chance != nil {
                    differences.note("\(here): the other day leads before the chance")
                }
            case .nothing(let shown):
                if model.chance != nil || theirs.contains(where: { $0.hasSuffix("today-or-tomorrow") }) {
                    differences.note("\(here): nothing posted, where the site has a line or a chance")
                }
                if golden(shown.day.drawnString) != golden(answer[4].text.flatMap { try? AppFormat.dayLine($0).drawnString }) {
                    differences.note("\(here): nothing posted for \(shown.day.drawnString), the map's day is \(answer[4])")
                }
            case .held(.unsaid):
                if model.chance != nil || (answer[4] != .null && schoolToday(input.now, input.schoolZone) != nil) {
                    differences.note("\(here): nothing is said of a day the site tells")
                }
            case .loading, .cantReach:
                differences.note("\(here): \(model.lead), with a closings file the site reads and every first read ended")
            }
            if bigStatus, let light = answer[5].numeric, let lit = ClosingStatus(rawValue: Int(light)) {
                if drawn.first != toneWord(statusKeyOf(lit)) + " today-or-tomorrow" {
                    differences.note("\(here): the big status is not the map's light \(lit)")
                }
            } else if bigStatus {
                differences.note("\(here): a big status where the map lights nothing")
            }
            // A dated line names its own day ("Closed Fri, Nov 13"): never today's or tomorrow's.
            for (status, line) in model.cards.map({ ($0.status, $0.line) }) + model.bands.map({ ($0.status, $0.line) }) {
                let words = SiteWords.statusLine(status == .closed ? .closed : status == .delayed ? .delayed : status == .remote ? .remote : .earlyDismissal)
                drawn.append(toneWord(status) + ([words.today, words.tomorrow].contains(line) ? " today-or-tomorrow" : " later"))
            }
            if drawn.sorted() != theirs.sorted() {
                differences.note("\(here): the app's lines \(drawn), the site's \(theirs)")
            }

            // (5) The next change: the panel's next turn, or the details' own where it comes first
            // (ChanceDetailsTests holds it).
            let own = model.chance?.details?.nextChange
            let turn = entries[7].numeric.map { Int64($0) }
            if model.nextChange != [own, turn].compactMap({ $0 }).min() {
                differences.note("\(here): the panel's next turn \(entries[7]), the app's \(String(describing: model.nextChange))")
            }

            // (6) The words: the same as with no predictions file, and those of its chance and its weather.
            let without = MySchoolInput(closings: input.closings, predictions: nil, season: input.season, school: input.school, record: input.record, schoolZone: input.schoolZone, viewerZone: input.viewerZone, now: input.now)
            let withoutModel = mySchoolModel(without)
            var words = shownTexts(in: model).map { $0.drawnString }
            // Each part's words stand together, and are taken out as one run: a name in the chance's
            // Why page is the header's too.
            var runs: [[ShownText]] = []
            if let chance = model.chance {
                // The details' words are held to the site's by ChanceDetailsTests.
                runs.append([chance.number, chance.percent, chance.meaning] + (chance.delay.map { [$0] } ?? []) + [chance.spoken]
                    + (chance.details.map { shownTexts(in: $0) } ?? []))
                if let card = model.chanceCard {
                    runs.append(shownTexts(in: card))
                }
                if model.lead == MySchoolModel.Lead.chance, let callout = model.callout {
                    runs.append([callout.name] + (callout.chip.map { [$0] } ?? []))
                }
            }
            // The predictions file's other words beside a status: that day's own weather
            // (DayWeatherTests) and when the next chance shows (NextChanceTests).
            if case .posted(let posted) = model.lead, let weather = posted.weather {
                runs.append(shownTexts(in: weather))
            }
            if let wait = model.waitCard {
                runs.append(shownTexts(in: wait))
            }
            for run in runs.map({ $0.map { $0.drawnString } }) {
                if let at = words.indices.first(where: { words[$0...].starts(with: run) }) {
                    words.removeSubrange(at..<(at + run.count))
                } else {
                    differences.note("\(here): \(run) is not among the model's words")
                }
            }
            var withoutWords = shownTexts(in: withoutModel).map { $0.drawnString }
            // Under a leading chance the season card is held, not handed (R27 Q2 (b)).
            if leads, let card = withoutModel.season {
                for word in shownTexts(in: card).map({ $0.drawnString }) {
                    if let at = withoutWords.firstIndex(of: word) {
                        withoutWords.remove(at: at)
                    }
                }
            }
            // Where nothing is posted the model says so (D3), under the name with no chip over the
            // map, but not over a leading chance; the site's line of the next chance is the
            // predictions file's (MySchoolStatesTests holds it).
            // The other days' lines are the site's either way (above), each in the form of what
            // leads: under the name, in cards, or in the big word's place.
            for (one, taken) in [(withoutModel, true), (model, false)] {
                var apart = one.cards.flatMap { shownTexts(in: $0) } + one.bands.flatMap { shownTexts(in: $0) }
                switch one.lead {
                case .nothing(let shown):
                    apart += shownTexts(in: shown) + (one.callout.map { [$0.name] } ?? [])
                case .other(let shown):
                    apart += shownTexts(in: shown) + (one.callout.map { [$0.name] } ?? [])
                case .posted, .chance, .loading, .cantReach, .held:
                    break
                }
                for word in apart.map({ $0.drawnString }) {
                    if taken, let at = withoutWords.firstIndex(of: word) {
                        withoutWords.remove(at: at)
                    } else if !taken, let at = words.firstIndex(of: word) {
                        words.remove(at: at)
                    }
                }
            }
            if words != withoutWords {
                differences.note("\(here): the model's words differ from those with no predictions file but for the chance's")
            }
        }
        differences.report("school-chance, the My School model")
        XCTAssertGreaterThanOrEqual(chances, 40, "the model gives a chance in many cases")
        XCTAssertGreaterThan(chanceLeads, 0, "the chance leads somewhere")
        XCTAssertGreaterThan(delays, 0, "a late start is given somewhere")
        XCTAssertGreaterThan(besides, 0, "a chance stands beside a status somewhere, in its card")
        XCTAssertGreaterThan(drawnDelays, 0, "a leading chance has a late start somewhere (D1b)")
        XCTAssertGreaterThan(drawnWithout, 0, "a leading chance has no late start somewhere (D1)")
    }

    /// Where the chance leads it is drawn (route step 6, sheet D's D1 and D1b), and nowhere
    /// else: the panel takes the chance's rest; the callout over the map, where the school has
    /// a shown name, is the chance's, its chip the site's `format.chance` and its fraction the
    /// file's chance; the season card is held (the approved chance page draws none, R27 Q2
    /// (b)) and the late start is drawn, not held. Where it does not lead, no chance chip,
    /// no chance rest and no season card held.
    func testTheChanceIsDrawnWhereItLeads() throws {
        let read = try family()
        let differences = Differences()
        var leading = 0
        var chips = 0
        for entries in read.cases {
            differences.compared()
            guard let found = made(entries, read) else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            let here = "\(entries)"
            let model = mySchoolModel(found.input)
            let chanceChip: Bool
            if case .chance = model.callout?.form {
                chanceChip = true
            } else {
                chanceChip = false
            }
            guard model.lead == MySchoolModel.Lead.chance, let chance = model.chance else {
                if chanceChip || model.rest == MySchoolModel.PanelRest.chance || model.held.contains(.season) {
                    differences.note("\(here): the chance is drawn where it does not lead")
                }
                continue
            }
            leading += 1
            if model.rest != MySchoolModel.PanelRest.chance {
                differences.note("\(here): the chance leads, and the panel rests at \(model.rest)")
            }
            // The season card the site gives beside the chance: the one the same input gives
            // with no predictions file (MySchoolModelTests holds that to the site's line).
            let siteCard = mySchoolModel(MySchoolInput(closings: found.input.closings, predictions: nil, season: found.input.season, school: found.input.school, record: found.input.record, schoolZone: found.input.schoolZone, viewerZone: found.input.viewerZone, now: found.input.now)).season
            if model.season != nil || model.held.contains(.season) != (siteCard != nil) || model.chanceCard != nil || !model.cards.isEmpty {
                differences.note("\(here): the held parts under the chance: \(model.held), the season card handed: \(String(describing: model.season))")
            }
            if let name = model.header?.name {
                guard let callout = model.callout else {
                    differences.note("\(here): the chance leads, the school has a name, and there is no callout")
                    continue
                }
                chips += 1
                if callout.form != MySchoolModel.CalloutForm.chance(chance.fraction) || callout.chip != chance.spoken || callout.name != name {
                    differences.note("\(here): the callout under the chance is \(callout)")
                }
                guard let outlook = found.outlook else {
                    differences.note("\(here): a chance with no outlook")
                    continue
                }
                if case .forecast(let day) = outlook.today, day.day == chance.day, day.noSchool != chance.fraction {
                    differences.note("\(here): the chip's fraction is not the file's chance")
                }
                if case .forecast(let day)? = outlook.tomorrow, day.day == chance.day, day.noSchool != chance.fraction {
                    differences.note("\(here): the chip's fraction is not the file's chance")
                }
            } else if model.callout != nil {
                differences.note("\(here): a callout with no name")
            }
        }
        differences.report("school-chance, the chance drawn where it leads")
        XCTAssertGreaterThan(leading, 0, "the chance leads somewhere")
        XCTAssertGreaterThan(chips, 0, "the chance's chip is drawn somewhere")
    }

    private func statusKeyOf(_ status: ClosingStatus) -> StatusKey {
        switch status {
        case .closed:
            return .closed
        case .delayed:
            return .delayed
        case .remote:
            return .remote
        case .earlyDismissal:
            return .earlyDismissal
        }
    }

    /// A chance never stands beside a status posted for its own day (PLAN section 4): for
    /// every case, the chance's day is neither the school's today when today is decided nor
    /// its tomorrow when tomorrow is.
    func testNoChanceBesideAPostedStatusForItsDay() throws {
        let read = try family()
        var checked = 0
        for entries in read.cases {
            guard let found = made(entries, read) else {
                XCTFail("school-chance: a case this test cannot read: \(entries)")
                continue
            }
            let input = found.input
            guard let chance = mySchoolModel(input).chance else {
                continue
            }
            checked += 1
            let status = schoolStatus(school: input.school, directory: found.record.directory, closings: input.closings, now: input.now, zone: input.schoolZone)
            let today = schoolToday(input.now, input.schoolZone)
            if status.today != nil {
                XCTAssertNotEqual(chance.day, today, "\(entries): a chance for a day posted today")
            }
            if status.tomorrow != nil, let day = today {
                XCTAssertNotEqual(chance.day, siteNextDay(day), "\(entries): a chance for a day posted tomorrow")
            }
        }
        XCTAssertGreaterThan(checked, 0)
    }

    /// The chance's clock with no outlook (chance.ts `latestZone`) and its turn, for every
    /// state and territory, a state not known and the traps.
    func testLatestZoneAsTheSite() throws {
        let read = try family()
        let at = try XCTUnwrap(parseInstant("2027-01-12T11:00:00Z"))
        XCTAssertGreaterThanOrEqual(read.latest.count, 56)
        for entries in read.latest {
            // ["latest", state, zone, turn]
            guard entries.count == 4, let state = entries[1].text else {
                XCTFail("school-chance: a latest case this test cannot read: \(entries)")
                continue
            }
            let zone = latestZone(state)
            XCTAssertEqual(golden(zone), entries[2], "latestZone('\(state)')")
            XCTAssertEqual(golden(nextTurn(nil, zone: zone, now: at)), entries[3], "the turn of '\(state)'")
        }
    }

    /// tour-closed's words at 6:55 AM in New York are the same told by the unread zone (no
    /// predictions file read yet) as by its own zone (the tour feed answers the predictions
    /// file with nothing, route step 4).
    func testTourClosedUnderTheUnreadZone() throws {
        let data = try FixtureFile.data("tour/tour-closed.json")
        let own = try XCTUnwrap(MySchoolInput.decode(data, viewerZone: nil))
        XCTAssertNil(own.predictions)
        XCTAssertEqual(own.schoolZone, "America/New_York")
        let unread = MySchoolInput(closings: own.closings, predictions: nil, season: own.season, school: own.school, record: own.record, schoolZone: toldSchoolZone(nil, record: own.record), viewerZone: own.viewerZone, now: own.now)
        XCTAssertEqual(unread.schoolZone, unreadZone)
        let words = shownTexts(in: mySchoolModel(own)).map { $0.drawnString }
        XCTAssertEqual(shownTexts(in: mySchoolModel(unread)).map { $0.drawnString }, words)
        XCTAssertEqual(mySchoolModel(unread).lead, mySchoolModel(own).lead)
    }

    /// A chance beside a status, with no late start (step 6's verifier, LEAD-RULINGS R31; D1c,
    /// route step 12): tour-closed (closed on Tuesday) by the examples predictions file with the district's
    /// chance of a delay on Wednesday at 0, at 6:55 AM in New York. The status leads; the chance
    /// is Wednesday's 22%, with no late start, as the site gives it; it does not lead, so it stands
    /// in its card. Every word but the chance's and the weather's is tour-closed's own, under the zone
    /// the file tells.
    func testAChanceBesideAStatusStandsInItsCard() throws {
        var fields = try XCTUnwrap(FixtureFile.json("tour/tour-closed.json").fields)
        let examples = try XCTUnwrap(FixtureFile.json("tour/tour-chance.json").fields?["predictions"])
        // ["districts", 0, "days", 1, "p_delay"]: the district's Wednesday, 0.31 in the examples file.
        let path = GoldenValue.array([.string("districts"), .number(0), .string("days"), .number(1), .string("p_delay")])
        let file = try XCTUnwrap(withChanges(examples, .array([.array([path, .number(0)])])))
        fields["predictions"] = file
        fields["school_zone"] = .string("America/Chicago")
        let data = try JSONEncoder().encode(EncodableJSON(.object(fields)))
        let input = try XCTUnwrap(MySchoolInput.decode(data, viewerZone: nil), "tour-closed with the changed predictions file does not decode")
        XCTAssertEqual(input.schoolZone, toldSchoolZone(input.predictions, record: input.record), "the fixture's zone is the one the panel tells from the file")
        let model = mySchoolModel(input)
        guard case .posted(let posted) = model.lead else {
            XCTFail("the status leads: \(model.lead)")
            return
        }
        XCTAssertEqual(posted.status, .closed)
        let chance = try XCTUnwrap(model.chance, "the site gives Wednesday's chance beside Tuesday's status")
        XCTAssertEqual(chance.day, "2027-01-13")
        XCTAssertEqual(chance.number.drawnString, "22")
        XCTAssertEqual(chance.meaning.drawnString, "Chance of no school Wednesday")
        XCTAssertNil(chance.delay, "a chance of a delay of 0 gives no late start")
        XCTAssertEqual(model.held, [], "nothing of it is held")
        XCTAssertEqual(model.chanceCard, MySchoolModel.ChanceCard(
            weekday: ShownText("Wednesday"), line: ShownText("Chance of no school"), reason: ShownText("Right after a day with no school"), night: nil
        ))
        // Its details are the ones it has where it leads, for the Why page its card opens.
        let details = try XCTUnwrap(chance.details)
        XCTAssertEqual(details.why?.link.drawnString, "Why 22%")
        XCTAssertEqual(details.why?.total.value.drawnString, "22%")
        // Tuesday's own forecast stands beside its status.
        XCTAssertEqual(posted.weather, MySchoolModel.Weather(
            kind: .snow, value: ShownText("6 to 9\u{00A0}in"), title: ShownText("Snow forecast"), spoken: ShownText("6 to 9 inches")
        ))
        XCTAssertEqual(model.cards, [], "no other day is posted")
        XCTAssertEqual(model.rest, .statusOnly)
        XCTAssertEqual(model.callout?.form, .status(.closed))
        // With the late start the examples file gives (31%), the same card draws it.
        fields["predictions"] = examples
        let withDelay = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(try JSONEncoder().encode(EncodableJSON(.object(fields))), viewerZone: nil)))
        XCTAssertEqual(withDelay.chance?.delay?.drawnString, "31% chance of a late start instead")
        XCTAssertEqual(withDelay.held, [])
        XCTAssertEqual(withDelay.chanceCard, model.chanceCard)
        let ownWords = shownTexts(in: mySchoolModel(try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil)))).map { $0.drawnString }
        // The chance's words come before the season card's, in the model's order.
        XCTAssertEqual(ownWords.suffix(3), ["This school year", "2 closed · 1 delayed ", "since Oct 27"])
        // The weather's stand after the big word, and the details between the chance's own and its card's.
        let weather = ["6 to 9\u{00A0}in", "Snow forecast", "6 to 9 inches"]
        let head = ownWords.dropLast(3)
        XCTAssertEqual(head[8], "Closed")
        var words: [String] = Array(head[..<9])
        words += weather
        words += head[9...]
        words += ["22", "%", "Chance of no school Wednesday", "22%"]
        words += shownTexts(in: details).map { $0.drawnString }
        words += ["Wednesday", "Chance of no school", "Right after a day with no school"]
        words += ownWords.suffix(3)
        XCTAssertEqual(shownTexts(in: model).map { $0.drawnString }, words)
    }

    /// That nothing is posted yet is said exactly where it is known (lead R39): over every case the
    /// site gives an answer for, its files just read, the closings file made at the case's own moment
    /// or as the fixture has it. Where it is said the chance leads, the line calls the file live and
    /// the file has no row for the chance's day; where the chance leads and a file so new can say the
    /// day, it is said; and the Why page says it in the very same cases, and beside a status, where the
    /// file is live.
    func testNotPostedYetIsSaidExactlyWhereItIsKnown() throws {
        let read = try family()
        let differences = Differences()
        var said = 0
        var unsaid = 0
        for entries in read.cases {
            guard let found = made(entries, read), let closings = found.input.closings else {
                XCTFail("school-chance: a case this test cannot read: \(entries)")
                continue
            }
            let input = found.input
            let new = ClosingsFile(generatedAt: ISO8601DateFormatter().string(from: Date(timeIntervalSince1970: Double(input.now) / 1_000)), generatedAtMs: input.now, directory: closings.directory, days: closings.days)
            for file in [closings, new] {
                differences.compared()
                let model = mySchoolModel(MySchoolInput(
                    closings: file, predictions: input.predictions, season: input.season, school: input.school, record: input.record,
                    schoolZone: input.schoolZone, viewerZone: input.viewerZone, now: input.now
                ).reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
                let calls = model.chance?.details?.why.map { $0.moments.contains { $0.kind == ChanceDetails.MomentKind.call } }
                let live = model.update?.drawnString.hasPrefix("Live · ") == true
                // Beside a status the screen has the status and no such line; the Why page is of the
                // chance's own day, which has no row, and says so of it.
                let expected = model.lead == MySchoolModel.Lead.chance ? model.posting != nil : live
                if let onTheWhyPage = calls, onTheWhyPage != expected {
                    differences.note("\(entries): My School and its Why page do not say the same of the day")
                }
                guard model.posting != nil else {
                    unsaid += 1
                    if model.lead == MySchoolModel.Lead.chance, live, schoolToday(input.now, input.schoolZone) != nil {
                        differences.note("\(entries): the chance leads over a live file, and it is not said")
                    }
                    continue
                }
                said += 1
                XCTAssertEqual(model.posting, AppWords.notPostedYet)
                let status = schoolStatus(school: input.school, directory: found.record.directory, closings: file, now: input.now, zone: input.schoolZone)
                let today = try XCTUnwrap(schoolToday(input.now, input.schoolZone))
                let row = model.chance?.day == today ? status.today : status.tomorrow
                if model.lead != MySchoolModel.Lead.chance || !live || row != nil {
                    differences.note("\(entries): said, with \(model.lead), \(String(describing: model.update)) and the row \(String(describing: row))")
                }
            }
        }
        differences.report("school-chance, that nothing is posted yet")
        XCTAssertGreaterThan(said, 30)
        XCTAssertGreaterThan(unsaid, 40)
    }

    /// The tour's chance fixture (D1b's pictures), its files just read: its zone is the one its
    /// predictions file gives, the chance leads, drawn with its late start, under its own chip, with
    /// the line that says nothing is posted yet, and the season card is held.
    func testTourChance() throws {
        let data = try FixtureFile.data("tour/tour-chance.json")
        let input = try XCTUnwrap(MySchoolInput.decode(data, viewerZone: nil), "tour/tour-chance.json does not decode.")
        XCTAssertNotNil(input.predictions)
        XCTAssertEqual(input.schoolZone, toldSchoolZone(input.predictions, record: input.record))
        XCTAssertEqual(input.schoolZone, "America/Chicago")
        let model = mySchoolModel(input.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
        XCTAssertEqual(model.lead, .chance)
        XCTAssertEqual(model.held, [.season])
        XCTAssertNil(model.season, "the season card is held, not handed (R27 Q2 (b))")
        XCTAssertEqual(model.rest, .chance)
        XCTAssertEqual(model.callout?.form, .chance(0.62), "nothing lights the school: the chance's chip")
        XCTAssertEqual(model.chance?.day, "2027-01-12")
        XCTAssertEqual(model.chance?.fraction, 0.62)
        XCTAssertEqual(
            shownTexts(in: model).map { $0.drawnString.replacingOccurrences(of: "\u{00A0}", with: " ") },
            ["My School", "Map", "Call it", "Settings", "Synthetic Middle School B", "62%", "Synthetic District One · Grades 6–8", "Synthetic Middle School B", "62", "%", "Chance of no school Tuesday", "21% chance of a late start instead", "62%",
             "High chance", "−4°", "Wind chill at the bus stop", "4 degrees below zero", "Up from 41% last night",
             "Snow", "6 to 9 in", "Winter storm warning", "National Weather Service", "Active",
             "Why 62%", "Why 62%?", "Synthetic Middle School B", "Tuesday", "Back", "Winter storm warning", "National Weather Service", "Counts toward Tuesday’s 62%",
             "A winter storm warning is out.", "Schools here sometimes close on days like this.",
             "Wind chill at the bus stop", "4 degrees below zero", "7 AM CT", "Tuesday’s call", "Synthetic District One", "Not posted yet",
             "Winter storm warning", "This chance comes from Synthetic District One’s own past days like this. 3 in 10 of them had no school.", "30%",
             "Snow", "The forecast has 6 to 9 inches of snow overnight. That is more than most storms bring. We looked at its last 5 days with 6 inches of snow or more. It closed on 4 of them. So the chance goes up.", "+14",
             "Districts next door", "A district next door closed. So the chance goes up.", "+9",
             "Heaviest snow", "The heaviest snow falls from 2 to 5 AM CT. That is just before the buses go out. So the chance goes up.", "+7",
             "Wind chill at the bus stop", "It will feel like 4 degrees below zero at the bus stop. So the chance goes up.", "+5",
             "When the snow ends", "The snow ends at 7 AM CT, as the buses go out. So the chance goes down.", "−3",
             "All together", "62%", "Not posted yet", "Live · 6:50 AM"]
        )
        XCTAssertEqual(model.freshness?.drawnString, "Not posted yet · Live · 6:50\u{00A0}AM")
        // The file is no longer called live twenty minutes after it was made, and then nothing is
        // said of the day: the panel shows again at that moment.
        XCTAssertEqual(model.nextChange, (parseInstant("2027-01-12T12:10:00Z") ?? 0) + 1)
        // As the fixture is, with no reads: the buses run at 7:00 AM in Chicago.
        let plain = mySchoolModel(input)
        XCTAssertEqual(plain.nextChange, parseInstant("2027-01-12T13:00:00Z"))
        XCTAssertNil(plain.freshness)
        XCTAssertFalse(shownTexts(in: plain).contains(AppWords.notPostedYet))
    }

    /// The tour's chance fixture with no late start (D1's pictures): tour-chance with the
    /// district's chance of a delay on Tuesday at 0, so the site shows no late start; every
    /// other word, the zone, the rest and the next change are tour-chance's. Its predictions
    /// file is school-chance's "no-delay" file, whose cases hold its words to the site's own.
    func testTourChanceNoDelay() throws {
        let data = try FixtureFile.data("tour/tour-chance-no-delay.json")
        let input = try XCTUnwrap(MySchoolInput.decode(data, viewerZone: nil), "tour/tour-chance-no-delay.json does not decode.")
        let justRead = LiveReads(settled: true, online: true, closingsHeldMs: 0)
        let model = mySchoolModel(input.reading(justRead))
        let withDelay = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-chance.json"), viewerZone: nil)).reading(justRead))
        XCTAssertEqual(input.schoolZone, "America/Chicago")
        XCTAssertEqual(model.lead, .chance)
        XCTAssertEqual(model.held, [.season])
        XCTAssertEqual(model.rest, .chance)
        XCTAssertNil(model.chance?.delay)
        XCTAssertEqual(model.callout, withDelay.callout)
        XCTAssertEqual(model.nextChange, withDelay.nextChange)
        XCTAssertEqual(
            shownTexts(in: model).map { $0.drawnString },
            shownTexts(in: withDelay).map { $0.drawnString }.filter { $0 != "21% chance of a late start instead" }
        )
        let fixture = try XCTUnwrap(FixtureFile.json("tour/tour-chance-no-delay.json").fields?["predictions"])
        let read = try family()
        XCTAssertEqual(read.rawPredictions["no-delay"], fixture, "the fixture's predictions file is school-chance's no-delay file")
        XCTAssertEqual(read.rawPredictions["examples"], try XCTUnwrap(FixtureFile.json("tour/tour-chance.json").fields?["predictions"]), "tour-chance's is the examples file")
    }
}
