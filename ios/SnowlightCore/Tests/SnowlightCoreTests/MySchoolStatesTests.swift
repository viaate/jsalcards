import Foundation
import XCTest
@testable import SnowlightCore

/// My School's other states (route steps 9 and 12 to 14: sheet D's D1c, D2, D3, D4, D7 and D8)
/// against the site's own school panel, for every case of school-states.json: the tour fixtures
/// that draw them, each at its own moment and over a sweep of two days, and changed copies of the
/// one with nothing posted, for the line that says when the next chance shows. For each case:
///   (1) the school's zone, its map day and its light are the site's;
///   (2) every part of every site line (its headline, its fact, its note's parts and its
///       details) is drawn once, by the big status or by a held part, and nothing else is;
///   (3) the chance is the site's; the line of the next chance is drawn exactly where the site
///       gives it, and only where nothing is posted.
/// And each fixture's words, as the picture tour's words files hold them.
final class MySchoolStatesTests: XCTestCase {
    private struct Family {
        /// Each variant's fixture, as the app reads it.
        var variants: [String: JSONValue] = [:]
        var answers: [Int: [GoldenValue]] = [:]
        var cases: [(variant: String, now: Int64, answer: Int)] = []
    }

    private func family() throws -> Family {
        let golden = try GoldenFile.family("school-states")
        var read = Family()
        for value in golden.cases {
            guard let found = kindOf(value) else {
                XCTFail("school-states: a case this test cannot read: \(value)")
                continue
            }
            let entries = found.entries
            switch found.kind {
            case "variant":
                let key = try XCTUnwrap(entries[1].text)
                let base = try FixtureFile.json(try XCTUnwrap(entries[2].text))
                read.variants[key] = try XCTUnwrap(withChanges(base, entries[3]), "school-states: \(key)'s changes")
            case "answer":
                let number = try XCTUnwrap(entries[1].numeric.flatMap { Int(exactly: $0) })
                read.answers[number] = try XCTUnwrap(entries[2].entries)
            case "case":
                let key = try XCTUnwrap(entries[1].text)
                let now = try XCTUnwrap(inputInstant(entries[2]))
                let number = try XCTUnwrap(entries[3].numeric.flatMap { Int(exactly: $0) })
                read.cases.append((variant: key, now: now, answer: number))
            default:
                XCTFail("school-states: a case of a kind this test does not know: \(found.kind)")
            }
        }
        return read
    }

    /// A variant's input at a moment, its zone the one the panel tells from its predictions file.
    private func input(_ fixture: JSONValue, now: Int64) throws -> MySchoolInput {
        let read = try XCTUnwrap(MySchoolInput.decode(read: fixture, viewerZone: nil), "a variant does not decode")
        return MySchoolInput(
            closings: read.closings, predictions: read.predictions, season: read.season, school: read.school, record: read.record,
            schoolZone: toldSchoolZone(read.predictions, record: read.record), viewerZone: read.viewerZone, now: now
        )
    }

    /// The word of a tone as the site's lines name it.
    private func tone(_ status: StatusKey) -> String {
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
        var waits = 0
        var facts = 0
        for (variant, now, number) in read.cases {
            differences.compared()
            let here = "\(variant) at \(now)"
            // [zone, lines, chance, waitLine, season, mapDay, light]
            guard let fixture = read.variants[variant], let answer = read.answers[number], answer.count == 7, let siteLines = answer[1].entries else {
                differences.note("\(here): a case this test cannot read")
                continue
            }
            let input = try self.input(fixture, now: now)
            let model = mySchoolModel(input)

            // (1) The zone, the map's day and the school's light.
            if golden(input.schoolZone) != answer[0] {
                differences.note("\(here): the site's zone \(answer[0]), the app's \(String(describing: input.schoolZone))")
            }
            if golden(mapDay(now, input.schoolZone)) != answer[5] {
                differences.note("\(here): the site's map day \(answer[5])")
            }
            let light = litStatus(input.closings, directory: input.record.directory, school: input.school, zone: input.schoolZone, now: now)
            if golden(light?.rawValue) != answer[6] {
                differences.note("\(here): the site's light \(answer[6]), the app's \(String(describing: light))")
            }

            // (2) The lines.
            var theirs: [String] = []
            for entry in siteLines {
                // [tone, headline, detail, note, said, day, dated]
                guard let line = entry.entries, line.count == 7, let lineTone = line[0].text else {
                    differences.note("\(here): a site line this test cannot read")
                    continue
                }
                theirs.append("\(lineTone) \(line[6] == .bool(true) ? "later" : "near")")
            }
            var mine: [String] = []
            if case .posted(let shown) = model.lead {
                mine.append("\(tone(shown.status)) near")
                let own = siteLines.compactMap { $0.entries }.first { $0.count == 7 && $0[1].text == shown.spoken.drawnString }
                if own?[2].text != shown.fact?.drawnString || own?[4].text != shown.details?.drawnString || own?[5].text != answer[5].text {
                    differences.note("\(here): the big status \(shown), the site's line \(String(describing: own))")
                }
                if shown.fact != nil {
                    facts += 1
                }
                let note = [shown.posted?.drawnString].compactMap { $0 }.joined(separator: SiteFormat.dot)
                if own?[3].text != note {
                    differences.note("\(here): the big status's note '\(note)', the site's \(String(describing: own?[3]))")
                }
            }
            for part in model.held {
                switch part {
                case .otherDay(let status):
                    mine.append("\(tone(status)) near")
                case .laterDay(let status):
                    mine.append("\(tone(status)) later")
                case .reason, .confirmed, .campus, .name, .otherDayChance, .delay, .season:
                    break
                }
            }
            if mine.sorted() != theirs.sorted() {
                differences.note("\(here): the app's lines \(mine), the site's \(theirs)")
            }

            // (3) The chance, and the line of the next one.
            let chance: GoldenValue = model.chance.map { .array([.string($0.day), .string($0.number.drawnString), .string($0.meaning.drawnString), golden($0.delay?.drawnString)]) } ?? .null
            if chance != answer[2] {
                differences.note("\(here): the site's chance \(answer[2]), the app's \(chance)")
            }
            var wait: ShownText?
            if case .nothing(let shown) = model.lead {
                wait = shown.wait
                if !siteLines.isEmpty, siteLines.contains(where: { element($0.entries ?? [], 6) == .bool(false) }) {
                    differences.note("\(here): nothing posted, where the site has a line for today or tomorrow")
                }
            }
            if golden(wait?.drawnString) != answer[3] {
                differences.note("\(here): the site's line of the next chance \(answer[3]), the app's \(String(describing: wait))")
            }
            if wait != nil {
                waits += 1
            }
            if case .held(.unsaid) = model.lead, mapDay(now, input.schoolZone) != nil, schoolToday(now, input.schoolZone) != nil {
                differences.note("\(here): nothing is said of a day the site tells")
            }
        }
        differences.report("school-states, the My School model")
        XCTAssertGreaterThanOrEqual(waits, 8, "the line of the next chance is drawn in many cases")
        XCTAssertGreaterThan(facts, 0, "a late start's fact is drawn somewhere")
    }

    private func words(_ name: String) throws -> [String] {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), "tour/\(name).json does not decode.")
        XCTAssertEqual(input.schoolZone, input.predictions == nil ? "America/New_York" : toldSchoolZone(input.predictions, record: input.record), "\(name): the fixture's zone is the one the panel tells")
        return shownTexts(in: mySchoolModel(input)).map { $0.drawnString }
    }

    private let tabs = ["My School", "Map", "Call it", "Settings"]
    private let school = "Synthetic Middle School B"
    private let district = "Synthetic District One · Grades 6–8"
    private let season = ["This school year", "2 closed · 1 delayed ", "since Oct 27"]

    /// Step 9's fixtures (sheet D's D2 and D3), word for word.
    func testStepNinesFixturesWords() throws {
        XCTAssertEqual(try words("tour-delayed"), tabs + [school, "Delayed", district, school, "Delayed", "2-hour delay · Starts at 10:00\u{00A0}AM", "Tuesday, January 12", "Posted 5:31\u{00A0}AM", "Delayed start today"] + season)
        XCTAssertEqual(try words("tour-remote"), tabs + [school, "Remote", district, school, "Remote", "Tuesday, January 12", "Posted 6:05\u{00A0}AM", "Remote learning today"] + season)
        XCTAssertEqual(try words("tour-early"), tabs + [school, "Early dismissal", district, school, "Early dismissal", "Dismissal at 12:30\u{00A0}PM · 2 hours early", "Tuesday, January 12", "Posted 9:48\u{00A0}AM", "Early dismissal today"] + season)
        XCTAssertEqual(try words("tour-nothing"), tabs + [school, district, school, "No closing or delay on file", "Saturday, January 16", "The next chance of no school shows here the day before the day it is for."] + season)
    }
}
