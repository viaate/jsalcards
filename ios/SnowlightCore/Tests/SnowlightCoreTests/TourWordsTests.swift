import XCTest
@testable import SnowlightCore

/// The word files of the tour's pictures of the first screen, of a town typed there, of a day with a late
/// winter alert, of a slow network and of none, of the Why page on the closed Duo, of a closed day that is only cold and
/// of Search with nothing typed. On the Mac the tour holds what the app wrote to these files, letter for letter; here each is held to the same model on the same fixture, so that a wrong file fails
/// before a Mac runs. What is read is Fixtures/tour-words/, the copies ios/tools/sync-fixtures.mjs makes
/// of ios/tools/tour-words/ and its `--check` holds to them.
final class TourWordsTests: XCTestCase {
    private static let first = ["light-pick-first.txt", "dark-pick-first.txt", "duo/light-myschool-pick-first.txt"]
    private static let town = ["light-pick-town.txt"]
    private static let openTown = ["light-myschool-open-town.txt"]
    private static let late = ["light-myschool-late.txt", "dark-myschool-late.txt", "light-myschool-why-late.txt"]
    private static let why = ["duo/light-myschool-why.txt"]
    private static let cold = ["light-myschool-closed-cold.txt"]
    private static let slow = ["light-myschool-slow.txt"]
    private static let cantReach = ["light-myschool-cant-reach.txt", "dark-myschool-cant-reach.txt"]
    private static let cut = ["light-myschool-cant-reach-named.txt"]
    private static let search = ["light-search.txt"]
    private static let searchSaved = ["light-search-saved.txt"]

    /// Each file is the models' words, one to a line, and nothing else.
    private func hold(_ files: [String], to models: Any..., line: UInt = #line) throws {
        let words = models.flatMap { shownTexts(in: $0) }.map { $0.drawnString + "\n" }.joined()
        XCTAssertFalse(words.isEmpty, line: line)
        for file in files {
            XCTAssertEqual(String(decoding: try FixtureFile.data("tour-words/" + file), as: UTF8.self), words, file, line: line)
        }
    }

    /// My School on a tour fixture as `-tour.read live` shows it: its files just read, the phone online.
    private func live(_ name: String) throws -> MySchoolModel {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), name)
        return mySchoolModel(input.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
    }

    /// `-tour.pick first`: Pick as a new user meets it, with nothing typed.
    func testTheFirstScreen() throws {
        try hold(Self.first, to: PickModel(PickState()))
    }

    /// `-tour.pick town`: a town typed in the tour's made-up list, whose first school is picked. The list goes
    /// on to the schools near the town, so its heading has no count, and it is far longer than the panel of
    /// the open Duo, where the same screen stands over the made-up storm's map, whose words are in the file too.
    func testTheTownTyped() throws {
        var query = SearchQuery()
        query.typed = "foxmere"
        let found = try XCTUnwrap(SchoolFinder(index: try FixtureFile.data("tour/tour-search.bin"))).schools(for: query)
        XCTAssertFalse(found.isWhole)
        XCTAssertEqual(found.rows.count, 28)
        XCTAssertEqual(found.rows.first?.whole.drawnString, "Foxmere County Public Schools Virtual School K-12")
        var state = PickState()
        state.answer(found, to: state.ask())
        state.choose(try XCTUnwrap(found.rows.first))
        try hold(Self.town, to: PickModel(state))
        let storm = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        try hold(Self.openTown, to: PickModel(state), mapLive(storm))
    }

    /// tour-late: 6:55 on a school morning, with a winter advisory from 10 AM on the school's clock. The
    /// chance leads and has a why for `-tour.why open`; the sentence is one the site itself gives in
    /// late-alert.json; and the page says nothing of an alert that counts.
    func testTheDayWithALateAlert() throws {
        let model = try live("tour-late")
        XCTAssertEqual(model.lead, MySchoolModel.Lead.chance)
        XCTAssertEqual(model.chance?.number.drawnString, "1")
        let details = try XCTUnwrap(model.chance?.details)
        XCTAssertEqual(details.rows.map { $0.title.drawnString }, ["No winter alert before school"])
        XCTAssertNil(details.badge)
        let page = try XCTUnwrap(details.why)
        XCTAssertNil(page.alert)
        XCTAssertEqual(page.parts.map { $0.title.drawnString }, ["No winter alert before school"])
        let sentence = try XCTUnwrap(page.sentence?.drawnString)
        XCTAssertEqual(sentence, "A winter advisory starts at 10\u{00A0}AM. Most schools decide before then, so it does not raise this chance.")
        let said = try GoldenFile.family("late-alert").cases.compactMap { kindOf($0) }.filter { $0.kind == "said" }
        XCTAssertTrue(said.contains { $0.entries.last?.text == sentence }, "the site never says it")
        try hold(Self.late, to: model)
    }

    /// The Why page on tour-chance: the words the model offers, with the alert's card over the panel.
    func testTheClosedDuosWhyPage() throws {
        let model = try live("tour-chance")
        XCTAssertEqual(model.lead, MySchoolModel.Lead.chance)
        XCTAssertEqual(model.chance?.details?.why?.alert?.title.drawnString, "Winter storm warning")
        try hold(Self.why, to: model)
    }

    /// tour-closed-cold: a closed day with no snow and no ice in its forecast, only how cold it feels at 7 AM.
    /// The words of the schools around come after the page's own, as the tour writes them.
    func testTheClosedDayThatIsOnlyCold() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed-cold.json"), viewerZone: nil))
        let model = mySchoolModel(input)
        guard case .posted(let posted) = model.lead else {
            return XCTFail("no status leads")
        }
        let weather = try XCTUnwrap(posted.weather)
        XCTAssertEqual([weather.value, weather.title, weather.spoken].map { $0.drawnString }, ["\u{2212}8\u{00B0}", "Feels like at 7\u{00A0}AM", "8 degrees below zero"])
        let live = try XCTUnwrap(MapLiveInput.around(input, town: try FixtureFile.data("tour/tour-map-town.json")))
        try hold(Self.cold, to: model, try XCTUnwrap(nearby(mapLive(live), under: model)))
    }

    /// `-tour.read` slow, unreached and cut, by the models Tour/Tour.swift makes of them.
    func testTheSlowNetworkAndNone() throws {
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        func reads(settled: Bool, online: Bool) -> MySchoolInput {
            return input.reading(LiveReads(settled: settled, online: online, closingsHeldMs: 0))
        }
        try hold(Self.slow, to: waitingModel(reads(settled: false, online: true), named: false, settled: false, isSlow: true))
        try hold(Self.cantReach, to: waitingModel(input.withNoLiveFile().reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)), named: false, settled: true))
        try hold(Self.cut, to: waitingModel(reads(settled: true, online: false), settled: true))
    }

    /// Search with nothing typed: a new user's; and `-tour.schools storm -tour.recent shown`, the storm's three
    /// schools saved with their days, and the first three schools of a made-up name opened before.
    func testSearchWithNothingTyped() throws {
        let page = ShellModel(appearance: .system).screen(.search)
        try hold(Self.search, to: page, SearchStart(schools: nil, days: nil, recent: RecentSchools()))
        let storm = try XCTUnwrap(MapLiveInput.decode(try FixtureFile.data("tour/tour-map-lights.json")))
        var schools = ChosenSchools()
        var records: [HomeSchool: SchoolRecord] = [:]
        for one in SchoolRecord.made(in: try FixtureFile.data("tour/tour-map-shard.json"), at: [0, 49, 10]) {
            schools.add(one.row.school)
            schools.learn(one.row)
            records[one.row.school] = one.record
        }
        XCTAssertEqual(records.count, 3)
        let days = try XCTUnwrap(savedDays(schools, records: records, isOut: { _ in false }, storm.forCard))
        var query = SearchQuery()
        query.typed = "brackenfell"
        let found = try XCTUnwrap(SchoolFinder(index: try FixtureFile.data("tour/tour-search.bin"))).schools(for: query).rows
        var recent = RecentSchools()
        for row in found.prefix(3).reversed() {
            recent.note(row)
        }
        try hold(Self.searchSaved, to: page, SearchStart(schools: schools, days: days, recent: recent))
    }

    /// Every copy is held by a test above, so a file added to the copies needs one too.
    func testEveryCopyIsHeld() throws {
        let folder = try XCTUnwrap(GoldenFile.folder()).deletingLastPathComponent().appendingPathComponent("tour-words", isDirectory: true)
        let found = try XCTUnwrap(FileManager.default.enumerator(atPath: folder.path)).compactMap { $0 as? String }
        XCTAssertEqual(found.filter { $0.hasSuffix(".txt") }.sorted(), (Self.first + Self.town + Self.openTown + Self.late + Self.why + Self.cold + Self.slow + Self.cantReach + Self.cut + Self.search + Self.searchSaved).sorted())
    }
}
