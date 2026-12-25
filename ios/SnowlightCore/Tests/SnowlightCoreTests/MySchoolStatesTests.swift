import Foundation
import XCTest
@testable import SnowlightCore

/// My School's other states (route steps 9 and 12 to 14: sheet D's D1c, D2, D3, D4, D7 and D8)
/// against the site's own school panel, for every case of school-states.json: the tour fixtures
/// that draw them, each at its own moment and over a sweep of two days, and changed copies of the
/// one with nothing posted, for the line that says when the next chance shows, round a weekend and
/// round each break. For each case:
///   (1) the school's zone, its map day and its light are the site's;
///   (2) every site line is drawn once, whole (its headline, its fact, its note and its
///       details), by what leads, by a card or by a line under the name, and nothing else is;
///   (3) the chance is the site's, and the season card, in the form D7 draws, its season line; the
///       line of the next chance is drawn exactly where the site gives it, in its words, and only
///       where nothing is posted (every day's words: NextChanceTests).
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

    func testEveryCaseAsTheSite() throws {
        let read = try family()
        let differences = Differences()
        var waits = 0
        var facts = 0
        var others = 0
        var cards = 0
        var bands = 0
        var chanceCards = 0
        var siteSeasons = 0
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

            // (2) The lines: each of the site's drawn once, whole, and nothing else.
            var mine = drawnLines(in: model)
            for entry in siteLines {
                // [tone, headline, detail, note, said, day, dated]
                guard let line = entry.entries, line.count == 7 else {
                    differences.note("\(here): a site line this test cannot read")
                    continue
                }
                if let at = mine.firstIndex(where: { isTheSites($0, tone: line[0].text, headline: line[1].text, detail: line[2].text, note: line[3].text, said: line[4].text) }) {
                    mine.remove(at: at)
                } else {
                    differences.note("\(here): the site's line \(line) is not drawn")
                }
            }
            if !mine.isEmpty {
                differences.note("\(here): lines the site does not have: \(mine)")
            }
            if !model.bands.isEmpty, model.lead != .chance || !model.cards.isEmpty {
                differences.note("\(here): lines under the name where the chance does not lead, or beside cards")
            }
            if case .posted(let shown) = model.lead {
                if shown.day.drawnString != answer[5].text.flatMap({ try? AppFormat.dayLine($0).drawnString }) {
                    differences.note("\(here): the big status is for \(shown.day.drawnString), the map's day is \(answer[5])")
                }
                if shown.fact != nil {
                    facts += 1
                }
            }
            if case .other(let shown) = model.lead {
                others += 1
                let day = siteLines.compactMap { $0.entries }.first { $0.count == 7 && $0[1].text == shown.line.drawnString }?[5].text
                if light != nil || shown.day.drawnString != day.flatMap({ try? AppFormat.dayLine($0).drawnString }) {
                    differences.note("\(here): the other day leads as \(shown), its own day \(String(describing: day)), the map's light \(String(describing: light))")
                }
            }
            for card in model.cards {
                let day = siteLines.compactMap { $0.entries }.first { $0.count == 7 && $0[1].text == card.line.drawnString }?[5].text
                if card.weekday.drawnString != day.flatMap({ try? SiteFormat.weekday($0).drawnString }) {
                    differences.note("\(here): the card of \(String(describing: day)) is keyed \(card.weekday.drawnString)")
                }
            }
            cards += model.cards.count
            bands += model.bands.count

            // (3) The chance, and the line of the next one.
            let chance: GoldenValue = model.chance.map { .array([.string($0.day), .string($0.number.drawnString), .string($0.meaning.drawnString), golden($0.delay?.drawnString)]) } ?? .null
            if chance != answer[2] {
                differences.note("\(here): the site's chance \(answer[2]), the app's \(chance)")
            }
            // A chance leads, or stands in its card, keyed by its weekday (D1c).
            if let shown = model.chance, model.lead != .chance {
                chanceCards += 1
                if model.chanceCard?.weekday.drawnString != (try? SiteFormat.weekday(shown.day).drawnString) || model.chanceCard?.line != SiteWords.chanceNoSchool {
                    differences.note("\(here): the chance's card is \(String(describing: model.chanceCard))")
                }
            } else if model.chanceCard != nil {
                differences.note("\(here): a chance's card with no chance beside a status")
            }
            // The season card: where the site has a season line, but under a leading chance (held);
            // in its other form (D7) the site's own line, cut after its key.
            if (model.season != nil || model.held.contains(.season)) != (answer[4] != .null) {
                differences.note("\(here): the site's season line \(answer[4]), the app's card \(String(describing: model.season))")
            }
            if case .site(let key, let rest) = model.season {
                siteSeasons += 1
                let line = answer[4].text
                if line != key.drawnString + ", " + rest.drawnString, line != key.drawnString + ": " + rest.drawnString {
                    differences.note("\(here): the season card says '\(key.drawnString)' and '\(rest.drawnString)', the site \(answer[4])")
                }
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
        XCTAssertGreaterThanOrEqual(waits, 18, "the line of the next chance is drawn in many cases")
        XCTAssertGreaterThan(facts, 0, "a late start's fact is drawn somewhere")
        XCTAssertGreaterThan(others, 0, "the other day leads somewhere (D4d)")
        XCTAssertGreaterThan(cards, 0, "another day has a card somewhere (D4a, D4b)")
        XCTAssertGreaterThan(bands, 0, "another day has a line under the name somewhere (D4c)")
        XCTAssertGreaterThan(chanceCards, 0, "a chance stands in its card somewhere (D1c)")
        XCTAssertGreaterThan(siteSeasons, 0, "the season card takes the site's own line somewhere (D7)")
    }

    private func words(_ name: String) throws -> [String] {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), "tour/\(name).json does not decode.")
        XCTAssertEqual(input.schoolZone, input.predictions == nil ? "America/New_York" : toldSchoolZone(input.predictions, record: input.record), "\(name): the fixture's zone is the one the panel tells")
        return shownTexts(in: mySchoolModel(input)).map { $0.drawnString }
    }

    private let tabs = ["My School", "Map", "Call it", "Settings"]
    private let school = "Synthetic Middle School B"
    private let district = "Synthetic District One · Grades\u{00A0}6–8"
    private let season = ["This school year", "2 closed · 1 delayed ", "since Oct 27"]

    /// Step 9's fixtures (sheet D's D2 and D3), word for word.
    func testStepNinesFixturesWords() throws {
        XCTAssertEqual(try words("tour-delayed"), tabs + [school, "Delayed", district, school, "Delayed", "2-hour delay · Starts at 10:00\u{00A0}AM", "Tuesday, January 12", "Posted 5:31\u{00A0}AM", "Delayed start today"] + season)
        XCTAssertEqual(try words("tour-remote"), tabs + [school, "Remote", district, school, "Remote", "Tuesday, January 12", "Posted 6:05\u{00A0}AM", "Remote learning today"] + season)
        XCTAssertEqual(try words("tour-early"), tabs + [school, "Early dismissal", district, school, "Early dismissal", "Dismissal at 12:30\u{00A0}PM · 2 hours early", "Tuesday, January 12", "Posted 9:48\u{00A0}AM", "Early dismissal today"] + season)
        XCTAssertEqual(try words("tour-nothing"), tabs + [school, district, school, "No closing or delay on file", "Saturday, January 16", "Monday\u{2019}s chance of no school shows up here on Sunday."] + season)
    }

    /// Step 12's fixtures (sheet D's D1c and D4), word for word.
    func testStepTwelvesFixturesWords() throws {
        let closed = tabs + [school, "Closed", district, school, "Closed", "Tuesday, January 12", "Posted 5:42\u{00A0}AM", "Closed today"]
        // Its file has the closed day's snow, and the next day's cold and the run before; its sum is not
        // the chance's, so there is no why, and no reason in the card.
        let weather = ["6 to 9\u{00A0}in", "Snow forecast", "6 to 9 inches"]
        XCTAssertEqual(try words("tour-beside"), Array(closed[..<9]) + weather + Array(closed[9...]) + [
            "41", "%", "Chance of no school Wednesday", "23% chance of a late start instead", "41%",
            "\u{2212}8°", "Cold at the bus stop", "8 degrees below zero", "Up from 30% last night", "Wednesday", "Chance of no school",
        ] + season)
        XCTAssertEqual(try words("tour-days"), closed + ["Wednesday", "Closed tomorrow", "Posted 6:02\u{00A0}AM", "Thursday", "Delayed start Thu, Jan 14", "2-hour delay · Starts at 10:00\u{00A0}AM", "Winter storm · Posted 6:02\u{00A0}AM"] + season)
        XCTAssertEqual(try words("tour-evening"), tabs + [school, "64%", district, school, "Closed today", " · Posted 5:42\u{00A0}AM", "64", "%", "Chance of no school Wednesday", "64%", "High chance", "−8°", "Cold at the bus stop", "8 degrees below zero", "Up from 30% last night"])
        XCTAssertEqual(try words("tour-early-posted"), tabs + [school, district, school, "Closed tomorrow", "Wednesday, January 13", "Posted 12:58\u{00A0}PM"] + season)
    }

    /// Step 13's fixture (sheet D's D8: the whole note, and a campus), word for word.
    func testStepThirteensFixtureWords() throws {
        XCTAssertEqual(try words("tour-note"), tabs + [school, "Closed", district, school, "North Campus", "Closed", "Tuesday, January 12", "Posted 7:50\u{00A0}AM", "Confirmed by our team · Winter storm", "Closed today"] + season)
        let model = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-note.json"), viewerZone: nil)))
        XCTAssertEqual(model.rest, .details, "the approved details page's rest")
        XCTAssertEqual(model.callout?.name.drawnString, school, "the callout has the name alone")
        XCTAssertEqual(model.held, [])
    }

    /// Step 14's fixture (sheet D's D7: the season card's other form), word for word.
    func testStepFourteensFixtureWords() throws {
        XCTAssertEqual(try words("tour-season"), tabs + [school, "Closed", district, school, "Closed", "Tuesday, January 12", "Posted 5:42\u{00A0}AM", "Closed today", "This school year", "since Oct 27: closed 2 days, delayed 1, remote 1."])
    }
}
