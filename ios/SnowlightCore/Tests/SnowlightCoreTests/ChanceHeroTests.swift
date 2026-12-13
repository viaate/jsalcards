import Foundation
import XCTest
@testable import SnowlightCore

/// The chance section's headline (Words/ChanceLines.swift) is the site's
/// (web/src/app/chance.ts `chanceView`'s day, number, meaning and late start), string for
/// string, for every case of chance-view.json: the pipeline's examples predictions file around
/// its generated_at and its two gates, the same file stamped at 7:00 AM in Chicago (across the
/// buses and 7:30 AM), the golden file of another directory, and the bounds of the number and
/// of the late start's line; each for the two districts and the two private schools, three
/// units with no outlook, the ways today and tomorrow can be decided, and two viewer zones.
final class ChanceHeroTests: XCTestCase {
    /// The family, read: the school's directory, its files by key, its answers by index, its
    /// cases.
    private struct Family {
        var directory: DirectoryStamp?
        var files: [String: PredictionsFile?] = [:]
        var answers: [Int: GoldenValue] = [:]
        var cases: [[GoldenValue]] = []
    }

    private func family() throws -> Family {
        let golden = try GoldenFile.family("chance-view")
        var read = Family()
        var raw: [String: JSONValue] = [:]
        for value in golden.cases {
            guard let found = kindOf(value) else {
                XCTFail("chance-view: a case this test cannot read: \(value)")
                continue
            }
            let entries = found.entries
            switch found.kind {
            case "directory":
                XCTAssertEqual(entries.count, 2, "chance-view: \(value)")
                read.directory = parseStamp(element(entries, 1)?.json)
            case "file":
                // ["file", key, path, base, changes]
                guard entries.count == 5, let key = entries[1].text else {
                    XCTFail("chance-view: a file this test cannot read: \(value)")
                    continue
                }
                var json: JSONValue?
                if let path = entries[2].text {
                    json = try SiteFixture.json(path)
                } else if let base = entries[3].text, let from = raw[base] {
                    json = withChanges(from, entries[4])
                }
                guard let file = json else {
                    XCTFail("chance-view: a file this test cannot make: \(value)")
                    continue
                }
                raw[key] = file
                read.files[key] = .some(parsePredictions(file))
            case "answer":
                guard entries.count == 3, let number = entries[1].numeric, let index = Int(exactly: number) else {
                    XCTFail("chance-view: an answer this test cannot read: \(value)")
                    continue
                }
                read.answers[index] = entries[2]
            case "case":
                guard entries.count == 9 else {
                    XCTFail("chance-view: a case of \(entries.count) entries: \(value)")
                    continue
                }
                read.cases.append(entries)
            default:
                XCTFail("chance-view: a case of a kind this test does not know: \(found.kind)")
            }
        }
        return read
    }

    /// The app's headline in the family's encoding: null, or [day, number, meaning, delay].
    private func encoded(_ headline: ChanceHeadline?) -> GoldenValue {
        guard let found = headline else {
            return .null
        }
        return .array([.string(found.day), .string(found.number.drawnString), .string(found.meaning.drawnString), golden(found.delay?.drawnString)])
    }

    func testEveryCaseAsTheSite() throws {
        let read = try family()
        let directory = try XCTUnwrap(read.directory, "chance-view names no directory.")
        let differences = Differences()
        // ["case", file, district, school, now, decidedToday, decidedTomorrow, viewer, answer]
        for entries in read.cases {
            differences.compared()
            guard let key = entries[1].text, let file = read.files[key],
                  let now = inputInstant(entries[4]),
                  let decidedToday = entries[5].flag, let decidedTomorrow = entries[6].flag,
                  entries[7].text != nil,
                  let number = entries[8].numeric, let index = Int(exactly: number),
                  let want = read.answers[index] else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            let district = entries[2].numeric.flatMap { Int(exactly: $0) }
            let school = entries[3].numeric.flatMap { Int(exactly: $0) }
            if (district == nil && entries[2] != .null) || (school == nil && entries[3] != .null) {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            let outlook = schoolOutlook(district: district, school: school, directory: directory, shipped: true, predictions: file, now: now)
            let mine = encoded(ChanceLines.headline(outlook, decidedToday: decidedToday, decidedTomorrow: decidedTomorrow, now: now))
            if mine != want {
                differences.note("\(entries): the site \(want), the app \(mine)")
            }
        }
        differences.report("chance-view")
    }

    /// Every headline of the family is read as the site's page reads it, its number and its
    /// sign as one, "62%" (ui/ChanceSection.svelte:133, `{chance.number}%`), which is
    /// `format.chance` (copy-format.ts:274-283, the chance family's own answers), and carries
    /// the file's chance for the drawings: the number is that chance, rounded as the site
    /// rounds it, at both ends included.
    func testTheSpokenChanceIsTheNumberAndItsSign() throws {
        let read = try family()
        let directory = try XCTUnwrap(read.directory, "chance-view names no directory.")
        var given = 0
        for entries in read.cases {
            guard let key = entries[1].text, let file = read.files[key], let now = inputInstant(entries[4]),
                  let decidedToday = entries[5].flag, let decidedTomorrow = entries[6].flag else {
                continue
            }
            let district = entries[2].numeric.flatMap { Int(exactly: $0) }
            let school = entries[3].numeric.flatMap { Int(exactly: $0) }
            let outlook = schoolOutlook(district: district, school: school, directory: directory, shipped: true, predictions: file, now: now)
            guard let headline = ChanceLines.headline(outlook, decidedToday: decidedToday, decidedTomorrow: decidedTomorrow, now: now) else {
                continue
            }
            given += 1
            XCTAssertEqual(headline.spoken.drawnString, headline.number.drawnString + "%", "\(entries)")
            XCTAssertEqual(headline.spoken, try SiteFormat.chance(headline.noSchool), "\(entries)")
            XCTAssertTrue(headline.noSchool >= 0 && headline.noSchool <= 1, "\(entries)")
        }
        XCTAssertGreaterThanOrEqual(given, 300)
    }

    /// The family holds what it is for: at least 300 cases that give a chance, some with the
    /// late start's line and some without, each of the four decided pairs, and both viewer
    /// zones giving the same answer for every input.
    func testTheFamilyHoldsItsCases() throws {
        let read = try family()
        XCTAssertGreaterThanOrEqual(read.cases.count, 600, "chance-view: fewer than 600 cases.")
        var said = 0
        var withDelay = 0
        var withoutDelay = 0
        var pairs: Set<String> = []
        var byInput: [String: GoldenValue] = [:]
        for entries in read.cases {
            guard let number = entries[8].numeric, let index = Int(exactly: number), let answer = read.answers[index] else {
                XCTFail("chance-view: a case names no answer: \(entries)")
                continue
            }
            pairs.insert("\(entries[5]) \(entries[6])")
            if let parts = answer.entries, parts.count == 4 {
                said += 1
                if parts[3] == .null {
                    withoutDelay += 1
                } else {
                    withDelay += 1
                }
            }
            let input = "\(entries[1]) \(entries[2]) \(entries[3]) \(entries[4]) \(entries[5]) \(entries[6])"
            if let other = byInput[input] {
                XCTAssertEqual(other, answer, "chance-view: the viewer's zone changed the answer for \(input)")
            } else {
                byInput[input] = answer
            }
        }
        XCTAssertGreaterThanOrEqual(said, 300, "chance-view: fewer than 300 cases give a chance.")
        XCTAssertGreaterThan(withDelay, 0, "chance-view: no case gives the late start's line.")
        XCTAssertGreaterThan(withoutDelay, 0, "chance-view: every case gives the late start's line.")
        XCTAssertEqual(pairs.count, 4, "chance-view: not every way today and tomorrow can be decided.")
        XCTAssertEqual(byInput.count * 2, read.cases.count, "chance-view: each input once for each of two viewer zones.")
    }

    /// The school panel's `decided` (school.ts `schoolLines`): a posted day decides only where
    /// the panel shows a line at all.
    func testDecidedNeedsALine() throws {
        let row = StatusRow(status: .closed, reason: nil, announcedAt: nil, shiftMinutes: nil, clockMinute: nil, manual: false, details: [])
        let both = SchoolStatus(today: row, tomorrow: row, later: [])
        let line = try SchoolLines.statusLine(row, on: .today, now: 0, zone: "America/Chicago", date: nil)
        XCTAssertTrue(SchoolLines.decided(both, lines: [line]) == (today: true, tomorrow: true))
        XCTAssertTrue(SchoolLines.decided(both, lines: []) == (today: false, tomorrow: false), "no line shows: nothing is decided")
        let tomorrowOnly = SchoolStatus(today: nil, tomorrow: row, later: [])
        XCTAssertTrue(SchoolLines.decided(tomorrowOnly, lines: [line]) == (today: false, tomorrow: true))
        let none = SchoolStatus(today: nil, tomorrow: nil, later: [LaterRow(day: "2027-01-15", row: row)])
        XCTAssertTrue(SchoolLines.decided(none, lines: [line]) == (today: false, tomorrow: false), "a later day decides neither")
    }
}
