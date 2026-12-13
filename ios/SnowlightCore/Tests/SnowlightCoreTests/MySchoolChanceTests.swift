import Foundation
import XCTest
@testable import SnowlightCore

/// My School with the chances file (route-to-phone step 1b) against the site's own school
/// panel as watchSchool shows it, for every case of school-chance.json: the four tour fixtures
/// by the examples predictions file, by none read yet, and by the file stamped at 7:00 AM in
/// Chicago, over a sweep of moments; a private school; the tour's school with two nearby
/// schools; three viewer zones. For each case:
///   (1) the school's zone the model's input takes (`toldSchoolZone`) is the one the panel
///       tells;
///   (2) the chance is the site's (its day, number and line), and the late start is held
///       exactly where the site gives one, in the site's words;
///   (3) which days the posted rows decide (`SchoolLines.decided`), and the school's map day,
///       are the site's;
///   (4) the drawn status and the held parts are exactly the site's lines, and the lead is
///       the first of the big status, the chance, the other posted day, the quiet line;
///   (5) the model's next change is the panel's next turn;
///   (6) the model's words are those of the same input with no predictions file, and the
///       chance's two.
final class MySchoolChanceTests: XCTestCase {
    /// The family, read.
    private struct Family {
        var fixtures: [String: JSONValue] = [:]
        var predictions: [String: PredictionsFile?] = [:]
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

    private func toneKey(_ status: StatusKey) -> String {
        switch status {
        case .closed:
            return "closed"
        case .delayed:
            return "delayed"
        case .remote:
            return "remote"
        case .earlyDismissal:
            return "earlyDismissal"
        }
    }

    func testEveryCaseAsTheSite() throws {
        let read = try family()
        let differences = Differences()
        var chances = 0
        var chanceLeads = 0
        var delays = 0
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
            if model.held.contains(.delay) != (siteDelay != .null) {
                differences.note("\(here): the late start is held \(model.held.contains(.delay)), the site gives \(siteDelay)")
            }
            if siteDelay != .null {
                delays += 1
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
                drawn.append(toneKey(posted.status) + " today-or-tomorrow")
                bigStatus = true
            case .held(.status(let status)):
                drawn.append(toneKey(status) + " today-or-tomorrow")
                bigStatus = true
            case .held(.chance):
                chanceLeads += 1
                if model.chance == nil {
                    differences.note("\(here): the chance leads, and there is none")
                }
            case .held(.otherDayOnly):
                if model.chance != nil {
                    differences.note("\(here): the other day leads before the chance")
                }
            case .held(.quiet):
                if model.chance != nil || theirs.contains(where: { $0.hasSuffix("today-or-tomorrow") }) {
                    differences.note("\(here): quiet, where the site has a line or a chance")
                }
            case .held(.loading):
                differences.note("\(here): loading, with a closings file the site reads")
            }
            if bigStatus, let light = answer[5].numeric, let lit = ClosingStatus(rawValue: Int(light)) {
                if drawn.first != toneKey(statusKeyOf(lit)) + " today-or-tomorrow" {
                    differences.note("\(here): the big status is not the map's light \(lit)")
                }
            } else if bigStatus {
                differences.note("\(here): a big status where the map lights nothing")
            }
            for part in model.held {
                switch part {
                case .otherDay(let status):
                    drawn.append(toneKey(status) + " today-or-tomorrow")
                case .laterDay(let status):
                    drawn.append(toneKey(status) + " later")
                case .reason, .confirmed, .campus, .name, .delay:
                    break
                }
            }
            if drawn.sorted() != theirs.sorted() {
                differences.note("\(here): the app's lines \(drawn), the site's \(theirs)")
            }

            // (5) The next change.
            if golden(model.nextChange) != entries[7] {
                differences.note("\(here): the panel's next turn \(entries[7]), the app's \(String(describing: model.nextChange))")
            }

            // (6) The words: the same as with no predictions file, and the chance's two.
            let without = MySchoolInput(closings: input.closings, predictions: nil, season: input.season, school: input.school, record: input.record, schoolZone: input.schoolZone, viewerZone: input.viewerZone, now: input.now)
            var words = shownTexts(in: model).map { $0.drawnString }
            if let chance = model.chance {
                for word in [chance.number.drawnString, chance.meaning.drawnString] {
                    if let at = words.firstIndex(of: word) {
                        words.remove(at: at)
                    } else {
                        differences.note("\(here): the chance's '\(word)' is not among the model's words")
                    }
                }
            }
            if words != shownTexts(in: mySchoolModel(without)).map({ $0.drawnString }) {
                differences.note("\(here): the model's words differ from those with no predictions file but for the chance's")
            }
        }
        differences.report("school-chance, the My School model")
        XCTAssertGreaterThanOrEqual(chances, 40, "the model gives a chance in many cases")
        XCTAssertGreaterThan(chanceLeads, 0, "the chance leads somewhere")
        XCTAssertGreaterThan(delays, 0, "a late start is held somewhere")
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

    /// The tour's chance fixture: its zone is the one its predictions file gives, the chance
    /// leads, held until its drawing, and its late start is held.
    func testTourChance() throws {
        let data = try FixtureFile.data("tour/tour-chance.json")
        let input = try XCTUnwrap(MySchoolInput.decode(data, viewerZone: nil), "tour/tour-chance.json does not decode.")
        XCTAssertNotNil(input.predictions)
        XCTAssertEqual(input.schoolZone, toldSchoolZone(input.predictions, record: input.record))
        XCTAssertEqual(input.schoolZone, "America/Chicago")
        let model = mySchoolModel(input)
        XCTAssertEqual(model.lead, .held(.chance))
        XCTAssertEqual(model.held, [.delay])
        XCTAssertNil(model.callout, "nothing lights the school")
        XCTAssertEqual(model.chance?.day, "2027-01-12")
        XCTAssertEqual(
            shownTexts(in: model).map { $0.drawnString },
            ["My School", "Map", "Call it", "Settings", "Synthetic District One · Grades 6–8", "Synthetic Middle School B", "62", "Chance of no school Tuesday", "This school year", "2 closed · 1 delayed ", "since Oct 27"]
        )
        // The buses run at 7:00 AM in Chicago: the panel shows again then.
        XCTAssertEqual(model.nextChange, parseInstant("2027-01-12T13:00:00Z"))
    }
}
