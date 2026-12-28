import Foundation
import XCTest
@testable import SnowlightCore

/// Every saved school's day at a glance (Screens/SavedDays.swift), what may be said while the files held
/// are of before the app was away (State/FilesFromBefore.swift), and the whole page of any school
/// (Screens/SchoolPage.swift), over the tour's made-up fixtures.
final class SavedDaysTests: XCTestCase {
    private let somewhere = MapPlace(lat: 41, lon: -84)
    private static let newYork = Data("America/New_York".utf8)

    /// The tour's My School fixtures, each with the school it is of.
    private func fixtures() throws -> [(path: String, input: MySchoolInput)] {
        return try FixtureFiles.paths(under: "tour").filter { !$0.hasPrefix("tour/tour-map-") && !$0.hasPrefix("tour/tour-friends-") && $0 != "tour/tour-habits.json" && $0.hasSuffix(".json") }.map { path in
            (path: path, input: try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data(path), viewerZone: nil), path))
        }
    }

    private func files(_ input: MySchoolInput, settled: Bool = true, saysNothing: Bool = true, now: Int64? = nil) -> MapCardInput {
        return MapCardInput(closings: input.closings, predictions: input.predictions, viewerZone: input.viewerZone, now: now ?? input.now,
                            settled: settled, saysNothing: saysNothing)
    }

    private func school(_ record: SchoolRecord) -> HomeSchool {
        return HomeSchool(id: record.id)
    }

    /// A list of schools with the names and towns the search showed.
    private func saved(_ schools: [(HomeSchool, String)]) -> ChosenSchools {
        var all = ChosenSchools()
        for (school, name) in schools {
            all.add(school)
            all.learn(PickRow(school: school, name: [NameRun(text: ShownText(name), strong: false)], place: ShownText("Wrenwood, PA")))
        }
        return all
    }

    /// What a row draws, in order.
    private func words(_ row: SavedDayRow?) -> [String] {
        return row.map { shownTexts(in: $0).map { $0.drawnString } } ?? []
    }

    private func row(_ input: MySchoolInput, _ files: MapCardInput) throws -> SavedDayRow {
        let days = savedDays(saved([(school(input.record), "Synthetic School")]), records: [school(input.record): input.record], isOut: { _ in false }, files)
        return try XCTUnwrap(days?.rows.first)
    }

    // The rows --------------------------------------------------------------------------------

    /// A row says what the card of the same school says and what its page leads with, for every fixture:
    /// every status, a late start, the chance, the evening before, a day the school is posted ahead.
    func testARowSaysWhatTheCardAndThePageDo() throws {
        var kinds: Set<String> = []
        for (path, input) in try fixtures() {
            let shown = try row(input, files(input))
            let card = mapCard(input.record, at: somewhere, files(input))
            switch (shown.day, card.says) {
            case (.posted(let status, let line, let rest), .posted(let cardStatus, let cardLine, let fact, let day)):
                XCTAssertEqual(status, cardStatus, path)
                XCTAssertEqual(line, cardLine, path)
                let said = rest?.drawnString ?? ""
                if let fact = fact {
                    XCTAssertTrue(said.contains(fact.drawnString), path)
                }
                let at = day.drawnString.components(separatedBy: " \u{00B7} ").dropFirst().joined()
                XCTAssertTrue(said.hasSuffix(at), path)
                kinds.insert(String(describing: status))
            case (.chance(let fraction, let line, let rest), .chance(let chance, _)):
                XCTAssertEqual(fraction, chance.fraction, path)
                XCTAssertEqual(line, chance.spoken, path)
                XCTAssertEqual(rest?.drawnString, " \u{00B7} " + chance.meaning.drawnString, path)
                kinds.insert("chance")
            case (.line(let line), .nothing(let cardLine, let day)):
                // The card has its day under the line; a row, which has none, says which day has no school.
                let isOff = cardLine == AppWords.noSchool
                XCTAssertEqual(line.drawnString, isOff ? "No school today" : cardLine.drawnString, path)
                XCTAssertEqual(isOff, day.drawnString.hasPrefix("Saturday") || day.drawnString.hasPrefix("Sunday"), path)
                kinds.insert("nothing")
            default:
                XCTFail("\(path): the row says \(shown.day), the card \(card.says)")
            }
            XCTAssertEqual(savedDays(saved([(school(input.record), "S")]), records: [school(input.record): input.record], isOut: { _ in false }, files(input))?.nextChange, card.nextChange, path)
        }
        XCTAssertTrue(kinds.isSuperset(of: ["closed", "delayed", "remote", "earlyDismissal", "chance", "nothing"]), "\(kinds)")
    }

    func testTheWordsOfARow() throws {
        func said(_ name: String) throws -> [String] {
            let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: SavedDaysTests.newYork))
            return Array(words(try row(input, files(input))).dropFirst())
        }
        XCTAssertEqual(try said("tour-closed"), ["Closed today", " \u{00B7} Posted 5:42\u{00A0}AM"])
        XCTAssertEqual(try said("tour-nothing"), ["No school today"], "a Saturday")
        XCTAssertEqual(try said("tour-chance").count, 2)
        XCTAssertTrue(try said("tour-delayed").joined().contains("2-hour delay"))
        XCTAssertEqual(try said("tour-tomorrow").first, "Closed tomorrow", "after 3:30 PM the day is tomorrow")
    }

    /// Every day of a school year, in the morning and once the afternoon has turned to tomorrow, with nothing posted:
    /// the page, the card and the row say "No school" of a Saturday or a Sunday that no break holds, as the widgets
    /// do, and of no other day, a school day least of all; a row says whether that is today or tomorrow.
    func testNoSchoolIsSaidOfAWeekendAloneAllYear() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-nothing.json"), viewerZone: SavedDaysTests.newYork))
        let zone = "America/New_York"
        var said: [String: [String]] = [:]
        var weekends = 0
        var day = "2026-08-01"
        while day < "2027-08-01" {
            let next = try XCTUnwrap(siteNextDay(day))
            for (minute, told) in [(Int64(9 * 60), day), (Int64(16 * 60), next)] {
                let now = try XCTUnwrap(atWall(day, minute, zone))
                let files = self.files(input, now: now)
                let here = "\(day) at minute \(minute)"
                let model = files.model(of: input.record)
                // A row left open turns by itself: "tomorrow" to "today" at midnight, and on to the next day at 3:30 PM.
                let turn = try XCTUnwrap(minute < 720 ? atWall(day, 15 * 60 + 30, zone) : atWall(next, 0, zone), here)
                XCTAssertTrue(try XCTUnwrap(model.nextChange, here) <= turn, here)
                guard case .nothing(let page) = model.lead, case .nothing(let card, _) = mapCard(input.record, at: MapPlace(lat: 41.9, lon: -87.6), files).says else {
                    XCTFail("\(here): not told as a day with nothing posted")
                    continue
                }
                let isOff = isNoSchoolWeekend(told)
                XCTAssertFalse(isOff && isSchoolDay(told), here)
                XCTAssertEqual(page.day, try AppFormat.dayLine(told), here)
                XCTAssertEqual(page.line.drawnString, isOff ? "No school" : "No closing or delay on file", here)
                XCTAssertEqual(card, page.line, here)
                let row = Array(words(try self.row(input, files)).dropFirst())
                XCTAssertEqual(row, [isOff ? (told == day ? "No school today" : "No school tomorrow") : "No closing or delay on file"], here)
                XCTAssertEqual(CardLines.nothing(on: told), page.line, "\(here): the live card's")
                weekends += isOff ? 1 : 0
                said[here] = row
            }
            day = next
        }
        XCTAssertGreaterThan(weekends, 120)
        // By name: a Friday, which is a school day until its afternoon tells of Saturday; the Sunday evening that
        // tells of Monday; Thanksgiving; the Saturday of winter break and its Monday; and a
        // Saturday in July.
        XCTAssertEqual(said["2027-01-15 at minute 540"], ["No closing or delay on file"])
        XCTAssertEqual(said["2027-01-15 at minute 960"], ["No school tomorrow"])
        XCTAssertEqual(said["2027-01-16 at minute 540"], ["No school today"])
        XCTAssertEqual(said["2027-01-17 at minute 960"], ["No closing or delay on file"])
        XCTAssertEqual(said["2026-11-26 at minute 540"], ["No closing or delay on file"])
        XCTAssertEqual(said["2026-12-26 at minute 540"], ["No school today"])
        XCTAssertEqual(said["2026-12-28 at minute 540"], ["No closing or delay on file"])
        XCTAssertEqual(said["2027-07-10 at minute 540"], ["No school today"])
        XCTAssertFalse(isNoSchoolWeekend("no day"))
    }

    /// The live card's words of such a day, and of a text to somebody else; and the widget's rule is the same one.
    func testTheWidgetAndTheTextSayTheSameOfAWeekend() throws {
        XCTAssertEqual(CardLines.said(.nothing, on: "2027-01-16").drawnString, "No school \u{00B7} Sat, Jan 16")
        XCTAssertEqual(CardLines.said(.nothing, on: "2027-01-15").drawnString, "No closing or delay on file \u{00B7} Fri, Jan 15")
        for (day, line) in [("2027-01-16", "No school today"), ("2026-12-26", "No school today"), ("2026-12-28", "Most schools off Mon"), ("2026-11-26", "Most schools off Thu")] {
            let off = try XCTUnwrap(GlanceLines.off(day: day, which: .today, next: nextChance(day), school: HomeSchool(id: "999999000001"), name: nil))
            XCTAssertEqual(off.lines.first.first?.drawnString, line)
            XCTAssertEqual(isNoSchoolWeekend(day), line.hasPrefix("No school"), day)
        }
    }

    /// The storm's schools, two of them and one that is no longer listed, as the tour's picture has them.
    func testAListOfSchools() throws {
        let map = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let shard = try XCTUnwrap(parseShard(JSONValue.read(try FixtureFile.data("tour/tour-map-shard.json"))))
        let first = try XCTUnwrap(shard.record(at: 0))
        let second = try XCTUnwrap(shard.record(at: 49))
        let lost = HomeSchool(id: "999999000999")
        var schools = saved([(school(first), "Synthetic Middle School B"), (school(second), "An older name"), (lost, "Synthetic School Z")])
        schools.hear(DirectoryWord(lost: lost))
        let days = try XCTUnwrap(savedDays(schools, records: [school(first): first, school(second): second], isOut: { _ in false }, map.forCard))
        XCTAssertEqual(days.heading.drawnString, "Saved schools")
        XCTAssertEqual(days.aside.drawnString, "3 of 5")
        XCTAssertEqual(days.left?.drawnString, "2 left")
        XCTAssertTrue(days.hasSheet)
        XCTAssertEqual(days.rows.map { words($0) }, [
            ["Synthetic Middle School B", "Closed today"],
            ["Synthetic Middle School 49", "Delayed start today", " \u{00B7} 2-hour delay"],
            ["Synthetic School Z", "No longer listed"],
        ])
        XCTAssertEqual(days.rows.map { $0.isHome }, [true, false, false])
        XCTAssertEqual(days.others.map { $0.school }, [school(second)], "My School's foot has neither its own school nor a lost one")
        XCTAssertEqual(days.othersTold, days.others)
        // Under My School's own line that the data cannot be reached stand only those that say something of the day.
        for (records, isOut) in [([school(first): first], true), ([school(first): first], false)] {
            let some = try XCTUnwrap(savedDays(schools, records: records, isOut: { _ in isOut }, map.forCard))
            XCTAssertEqual(some.others.count, 1)
            XCTAssertEqual(some.othersTold, [])
        }
        let none = MapCardInput(closings: nil, predictions: nil, viewerZone: map.forCard.viewerZone, now: map.now, settled: true)
        XCTAssertEqual(savedDays(schools, records: [school(first): first, school(second): second], isOut: { _ in false }, none)?.othersTold, [])
        XCTAssertNil(savedDays(ChosenSchools(), records: [:], isOut: { _ in false }, map.forCard))
        XCTAssertEqual(savedDays(saved([(school(first), "A")]), records: [:], isOut: { _ in false }, map.forCard)?.hasSheet, false)
    }

    /// With no record yet, or before the first reads have ended: the name and the town, never that nothing
    /// is on file; and where the record cannot be reached, that.
    func testWhatIsNotKnownIsNotSaid() throws {
        for (path, input) in try fixtures() {
            let schools = saved([(school(input.record), "Synthetic School")])
            func day(_ records: [HomeSchool: SchoolRecord], isOut: Bool, _ files: MapCardInput) -> SavedDayRow.Day? {
                return savedDays(schools, records: records, isOut: { _ in isOut }, files)?.rows.first?.day
            }
            let town = SavedDayRow.Day.line(ShownText("Wrenwood, PA"))
            XCTAssertEqual(day([:], isOut: false, files(input)), town, path)
            XCTAssertEqual(day([:], isOut: true, files(input)), .line(AppWords.cantReach), path)
            let records = [school(input.record): input.record]
            let early = day(records, isOut: false, files(input, settled: false))
            let lead = files(input).model(of: input.record).lead
            if case .posted = lead {
                XCTAssertEqual(early, day(records, isOut: false, files(input)), path)
            } else {
                XCTAssertEqual(early, town, path)
            }
            // The files are of last night: what is posted is said, and that nothing is on file is not.
            let old = day(records, isOut: false, files(input, saysNothing: false))
            if case .nothing = lead {
                XCTAssertEqual(old, town, path)
                XCTAssertEqual(mapCard(input.record, at: somewhere, files(input, saysNothing: false)).says, .loading, path)
            } else {
                XCTAssertEqual(old, day(records, isOut: false, files(input)), path)
            }
        }
    }

    /// Closings of another edition of the directory say nothing of the school, not even by its place.
    func testClosingsOfAnotherDirectory() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        let map = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let other = MapCardInput(closings: map.closings, predictions: nil, viewerZone: input.viewerZone, now: map.now, settled: true)
        XCTAssertEqual(try row(input, other).day, .line(ShownText("Wrenwood, PA")))
        let none = MapCardInput(closings: nil, predictions: nil, viewerZone: input.viewerZone, now: map.now, settled: true)
        XCTAssertEqual(try row(input, none).day, .line(AppWords.cantReach))
    }

    // Files from before the app was away -------------------------------------------------------

    func testANightAway() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-chance.json"), viewerZone: nil))
        let closings = try XCTUnwrap(input.closings)
        let predictions = try XCTUnwrap(input.predictions)
        var held = FilesFromBefore()
        func at(_ ms: Int64) -> LiveMoment {
            return LiveMoment(wall: 1_000_000 + ms, monotonic: ms)
        }
        held.front(true, at: at(0))
        XCTAssertEqual(held.untilSaid(at: at(0)), FilesFromBefore.longest, "opened, both files are waited for")
        held.hold(closings: closings, predictions: nil)
        XCTAssertEqual(held.untilSaid(at: at(1_000)), FilesFromBefore.longest - 1_000, "the chance may still be on its way")
        held.hold(closings: closings, predictions: predictions)
        XCTAssertEqual(held.untilSaid(at: at(1_000)), 0)
        // Nineteen minutes away: the file still counts as live.
        held.front(false, at: at(1_000))
        held.front(true, at: at(1_000 + 19 * minuteMs))
        XCTAssertEqual(held.untilSaid(at: at(1_000 + 19 * minuteMs)), 0)
        // A night: not until both files are newer, or both reads have had their time.
        let morning = 9 * hourMs
        held.front(false, at: at(19 * minuteMs + 2_000))
        held.front(true, at: at(morning))
        XCTAssertEqual(held.untilSaid(at: at(morning)), FilesFromBefore.longest)
        XCTAssertEqual(held.untilSaid(at: at(morning + 10_000)), FilesFromBefore.longest - 10_000)
        XCTAssertEqual(held.untilSaid(at: at(morning + FilesFromBefore.longest)), 0)
        // Put away for a moment meanwhile: the reads start over, and so does this.
        held.front(false, at: at(morning + 10_000))
        held.front(true, at: at(morning + 12_000))
        XCTAssertEqual(held.untilSaid(at: at(morning + 12_000)), FilesFromBefore.longest)
        let newer = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json"))?.closings)
        XCTAssertNotEqual(newer.generatedAtMs, closings.generatedAtMs)
        held.hold(closings: newer, predictions: predictions)
        XCTAssertGreaterThan(held.untilSaid(at: at(morning + 13_000)), 0, "the chance may still be on its way")
        held.hold(closings: newer, predictions: nil)
        XCTAssertEqual(held.untilSaid(at: at(morning + 13_000)), 0)
    }

    // The page ----------------------------------------------------------------------------------

    /// The page of a school is My School's model of it: for every fixture, with the season and how fresh
    /// the file is; and it moves no school.
    func testThePageIsMySchools() throws {
        for (path, input) in try fixtures() {
            let id = school(input.record)
            let home = HomeSchool(id: "999999000777")
            let schools = saved([(home, "Synthetic School H"), (id, "Synthetic School")])
            func page(_ files: MapCardInput, record: SchoolRecord?, isOut: Bool = false) -> SchoolPage {
                return schoolPage(id, row: nil, record: record, isMissing: false, isOut: isOut, in: schools,
                                  SchoolPageInput(files: files, season: input.season, online: true, heldMs: 5_000))
            }
            let shown = page(files(input), record: input.record)
            let expected = mySchoolModel(MySchoolInput(
                closings: input.closings, predictions: input.predictions, season: input.season, school: input.record.index, record: input.record,
                schoolZone: toldSchoolZone(input.predictions, record: input.record), viewerZone: input.viewerZone, now: input.now
            ).reading(LiveReads(settled: true, online: true, closingsHeldMs: 5_000)))
            XCTAssertEqual(shown.model, expected, path)
            XCTAssertEqual(shown.nextChange, expected.nextChange, path)
            XCTAssertNotNil(shown.model?.update, path)
            XCTAssertTrue(shown.lost.isEmpty, path)
            XCTAssertEqual(shown.offers.asHome?.drawnString, "Make this my home school", path)
            XCTAssertNil(shown.offers.asSaved, "it is saved already")
            XCTAssertNil(shown.offers.opens)
            XCTAssertEqual(schools.home, home)
            // Until the first reads have ended, only a posted status; and never that nothing is on file
            // from files of before the app was away.
            let early = page(files(input, settled: false), record: input.record)
            let old = page(files(input, saysNothing: false), record: input.record)
            if case .posted = expected.lead {
                XCTAssertEqual(early.model?.lead, expected.lead, path)
            } else {
                XCTAssertEqual(early.model?.lead, .loading, path)
            }
            if case .nothing = expected.lead {
                XCTAssertEqual(old.model?.lead, .loading, path)
            } else {
                XCTAssertEqual(old.model, expected, path)
            }
            // With no record: its shapes, then that it cannot be reached.
            XCTAssertEqual(page(files(input), record: nil).model?.lead, .loading, path)
            XCTAssertEqual(page(files(input), record: nil, isOut: true).model?.lead, .cantReach(AppWords.cantReach), path)
        }
    }

    /// A school found by a name typed can be made home or saved before its record is read; five saved, it
    /// can only be made home; as the home school neither.
    func testWhatThePageOffers() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        let found = PickRow(school: school(input.record), name: [NameRun(text: ShownText("Synthetic School"), strong: true)], place: nil, spot: somewhere)
        func offers(_ schools: ChosenSchools, record: SchoolRecord? = nil) -> [String?] {
            let page = schoolPage(found.school, row: found, record: record, isMissing: false, isOut: false, in: schools,
                                  SchoolPageInput(files: files(input), season: nil, online: true, heldMs: 0))
            XCTAssertEqual(page.row?.school, found.school)
            XCTAssertEqual(page.row?.spot, somewhere, "its place on the map goes with it")
            return [page.offers.opens, page.offers.asHome, page.offers.asSaved].map { $0?.drawnString }
        }
        let others = (1...5).map { (HomeSchool(id: "99999900070\($0)"), "Synthetic School \($0)") }
        XCTAssertEqual(offers(saved(Array(others.prefix(1)))), [nil, "Make this my home school", "Save this school"])
        XCTAssertEqual(offers(saved(Array(others.prefix(1))), record: input.record), [nil, "Make this my home school", "Save this school"])
        XCTAssertEqual(offers(saved(others)), [nil, "Make this my home school", nil])
        XCTAssertEqual(offers(saved([(found.school, "Synthetic School")])), ["My School", nil, nil])
        // A saved school opened from the list, before its record is read: by what was kept of it.
        let two = saved([others[0], (found.school, "Synthetic School")])
        let page = schoolPage(found.school, row: nil, record: nil, isMissing: false, isOut: false, in: two,
                              SchoolPageInput(files: files(input), season: nil, online: true, heldMs: 0))
        XCTAssertEqual(page.row?.whole.drawnString, "Synthetic School")
        XCTAssertEqual(page.offers.asHome?.drawnString, "Make this my home school")
    }

    /// One the directory does not have: one line with its name, and nothing to do with it.
    func testAPageOfASchoolThatIsNoLongerListed() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        let id = school(input.record)
        let page = schoolPage(id, row: nil, record: nil, isMissing: true, isOut: false, in: saved([(id, "Synthetic School")]),
                              SchoolPageInput(files: files(input), season: nil, online: true, heldMs: 0))
        XCTAssertNil(page.model)
        XCTAssertEqual(page.lost.map { $0.drawnString }, ["Synthetic School is no longer listed."])
        XCTAssertNil(page.offers.asHome)
        XCTAssertNil(page.offers.asSaved)
        XCTAssertEqual(SchoolPage.close.drawnString, "Close")
        XCTAssertEqual(SchoolPage.back.drawnString, "Back")
    }

    /// Closings of a newer directory: the record is on its way, and until it is here nothing is said.
    func testAPageBetweenTwoEditions() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        let map = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        let other = MapCardInput(closings: map.closings, predictions: nil, viewerZone: input.viewerZone, now: map.now, settled: true)
        let id = school(input.record)
        func lead(isOut: Bool) -> MySchoolModel.Lead? {
            return schoolPage(id, row: nil, record: input.record, isMissing: false, isOut: isOut, in: saved([(id, "S")]),
                              SchoolPageInput(files: other, season: nil, online: true, heldMs: 0)).model?.lead
        }
        XCTAssertEqual(lead(isOut: false), .loading)
        XCTAssertEqual(lead(isOut: true), .cantReach(AppWords.cantReach))
        // As the run of the reads itself says it: shapes until the first look for the newer record has ended,
        // then as My School, which counts the same looks (LiveRun.shown), that it cannot be reached.
        var run = RecordRun()
        var now = LiveMoment(wall: map.now, monotonic: 0)
        run.took(input.record)
        run.want([id])
        run.front(true)
        run.hold(closings: map.closings, predictions: nil)
        XCTAssertEqual(lead(isOut: run.isOut(id)), .loading)
        let ask = try XCTUnwrap(run.step(at: now).ask)
        XCTAssertEqual(lead(isOut: run.isOut(id)), .loading, "it is on its way")
        run.ended(ask, nil, at: now)
        XCTAssertEqual(lead(isOut: run.isOut(id)), .cantReach(AppWords.cantReach))
        now = LiveMoment(wall: map.now + 60_000, monotonic: 60_000)
        XCTAssertNotNil(run.step(at: now).ask, "looked for again")
        XCTAssertEqual(lead(isOut: run.isOut(id)), .cantReach(AppWords.cantReach), "and said until it is had")
    }
}
