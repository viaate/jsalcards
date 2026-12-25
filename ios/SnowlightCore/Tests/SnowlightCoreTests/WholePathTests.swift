import Foundation
import XCTest
@testable import SnowlightCore

/// The whole path of a person who installs the app, on fake clocks and made-up files, in the
/// pieces the kit joins (Shell/RootView.swift): nothing picked, so the app opens to Pick and reads
/// no live file; the site's list of its files names the search index; a name typed finds a
/// school; the school picked is kept on the phone, and My School runs from the first shapes to its
/// real day, reads again every minute, and is there again after the app was closed, through a
/// night and with no network; and another school chosen in Settings takes its place. At no moment
/// is a screen without a school's page, the shapes of what is coming or the line that says why.
final class WholePathTests: XCTestCase {
    private typealias World = LiveRunTests.World
    private typealias Reply = LiveRunTests.Reply
    private typealias Object = LiveRunTests.Object

    // The made-up files -------------------------------------------------------------------------

    /// Three schools of the search's made-up index, by their places in the directory: the
    /// closings file has the first two closed on January 12 and the third two hours late.
    private static let schools: [(id: String, name: String)] = [
        ("200000000501", "Brackenfell Elementary"), ("290000000403", "Brackenfell Middle"), ("290000000404", "Brackenfell East Elementary"),
    ]
    private static let edition: Object = ["generated_on": "2026-09-24", "schools": 6, "districts": 2]
    private static let tabs = ["My School", "Map", "Call it", "Settings"]
    private static let cantReach = [
        "Snowlight can’t reach its data right now.", "Your iPhone is offline. This page comes back by itself.", "Try again",
    ]

    private func bytes(_ file: Object) throws -> Data {
        return try JSONSerialization.data(withJSONObject: file)
    }

    private func tour(_ name: String, _ part: String) throws -> Object {
        let file = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("tour/\(name).json")) as? Object)
        return try XCTUnwrap(file[part] as? Object)
    }

    /// The site's plain-named list, in the form the site's build writes it.
    private func list() throws -> Data {
        return try bytes([
            "schema_version": 1, "directory": WholePathTests.edition,
            "files": [
                "search-index.bin": "search-index.0123456789.bin",
                "schools/points.bin": "schools/points.0123456789.bin",
                "schools/schools.pmtiles": "schools/schools.0123456789.pmtiles",
                "schools/details/index.json": "schools/details/index.0123456789.json",
            ],
            "live": ["root": "live", "fallback": NSNull()],
        ])
    }

    /// A phone's network with every file on it, the closings file made a minute before each read.
    private func network() throws -> [String: Reply] {
        let index: Object = [
            "schema_version": 1, "directory": WholePathTests.edition, "shards": 1,
            "first_ids": [WholePathTests.schools[0].id], "files": ["0.0123456789.json"],
        ]
        let rows: [[Any]] = WholePathTests.schools.map { school in
            [school.id, school.name.uppercased(), 0, 0, "0000001", "SYNTHETIC DISTRICT ONE", NSNull(), "TARNBY", "MO", NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any]()]
        }
        let shard: Object = [
            "schema_version": 1, "directory": WholePathTests.edition, "first": 0, "rows": rows,
            "shown": WholePathTests.schools.map { [$0.name, "Synthetic District One"] },
        ]
        var replies: [String: Reply] = [
            "closings": Reply(says: .fresh(try tour("tour-closed", "closings"))),
            "predictions": Reply(after: 300, says: .fresh(try tour("tour-chance", "predictions"))),
            "season": Reply(says: .file(try bytes(try tour("tour-closed", "season")))),
            "list": Reply(says: .file(try list())),
            "index": Reply(says: .file(try bytes(index))),
        ]
        for school in WholePathTests.schools {
            replies["shard " + school.id] = Reply(says: .file(try bytes(shard)))
        }
        return replies
    }

    // The phone ---------------------------------------------------------------------------------

    /// A settings store of its own, emptied before it is handed out.
    private func store(_ name: String = #function) throws -> UserDefaults {
        let suite = "snowlight.tests.whole." + name.filter { $0 != "(" && $0 != ")" }
        let store = try XCTUnwrap(UserDefaults(suiteName: suite))
        store.removePersistentDomain(forName: suite)
        return store
    }

    /// The app opened on a phone: the schools kept there, and My School told the home one, in front.
    private func opened(_ store: UserDefaults, _ replies: [String: Reply], wall: Int64 = LiveRunTests.start) -> (schools: ChosenSchools, world: World) {
        let schools = ChosenSchools.kept(in: store)
        let world = World()
        world.wallFrom = wall
        world.replies = replies
        world.run.show(schools.home)
        world.run.front(true)
        world.look()
        return (schools, world)
    }

    /// A school picked as the Pick screen picks one: typed letter by letter, each letter a question
    /// whose answer comes, the row tapped and Continue pressed; kept on the phone.
    private func pick(_ typed: String, _ name: String, in store: UserDefaults) throws -> PickRow {
        // The list names the index's file, whose bytes the search reads.
        let files = try XCTUnwrap(SiteFiles.decode(try list()))
        XCTAssertEqual(files.searchIndex?.address.lastPathComponent, "search-index.0123456789.bin")
        let finder = try XCTUnwrap(SchoolFinder(index: try FixtureFile.data("tour/tour-search.bin")))
        var state = PickState()
        for length in 1...typed.count {
            var query = SearchQuery()
            query.typed = String(typed.prefix(length))
            let number = state.ask()
            state.answer(finder.schools(for: query), to: number)
        }
        guard case .found(_, _, let rows) = PickResults(state) else {
            throw NoRow()
        }
        let row = try XCTUnwrap(rows.first { $0.whole.drawnString == name }, "\(name) is not found for \(typed)")
        XCTAssertNil(state.chosen, "Continue waits for a tap")
        state.choose(row)
        let chosen = try XCTUnwrap(state.chosen)
        var schools = ChosenSchools.kept(in: store)
        schools.choose(chosen.school)
        schools.learn(chosen)
        schools.keep(in: store)
        return chosen
    }

    private struct NoRow: Error {}

    private func words(_ model: MySchoolModel?) -> [String] {
        return model.map { shownTexts(in: $0).map { $0.drawnString } } ?? []
    }

    /// Runs to `end`, looking at the screen at least once a minute (every second in the first of
    /// them): it is always the shapes of what is coming, the line that the data cannot be
    /// reached, or the school's page by its name.
    private func run(_ world: World, until end: Int64, name: String, _ check: (MySchoolModel) throws -> Void = { _ in }) throws {
        var at = world.now
        while at < end {
            at = min(end, at + (at < 60_000 ? 1_000 : 60_000))
            world.run(until: at)
            let model = try XCTUnwrap(world.step.model, "a phone with a school shows its screen")
            switch model.lead {
            case .loading:
                XCTAssertEqual(words(model), WholePathTests.tabs)
            case .cantReach:
                XCTAssertEqual(words(model), WholePathTests.tabs + WholePathTests.cantReach)
            case .posted, .other, .nothing, .chance, .held:
                XCTAssertEqual(model.header?.name?.drawnString, name, "at \(at) ms")
                XCTAssertNotNil(model.update, "at \(at) ms")
            }
            try check(model)
        }
    }

    // The path ----------------------------------------------------------------------------------

    func testFromTheFirstLaunchToTheSchoolsDay() throws {
        let store = try self.store()
        let first = opened(store, try network())
        XCTAssertNil(first.schools.home, "nothing is picked, so the app opens to Pick")
        first.world.run(until: 600_000)
        XCTAssertEqual(first.world.asked.count, 0, "and My School reads nothing")
        XCTAssertNil(first.world.step.model)

        let row = try pick("brackenfell mid", "Brackenfell Middle", in: store)
        XCTAssertEqual(row.place, ShownText("Tarnby, MO"))
        XCTAssertEqual(ChosenSchools.kept(in: store).home, row.school)

        // Continue: the shapes of what is coming, then the school's day under the name picked.
        let (_, world) = opened(store, try network())
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertEqual(words(world.step.model), WholePathTests.tabs)
        try run(world, until: 1_000, name: "Brackenfell Middle")
        // The chance's details, whose Why page (its words are ChanceDetailsTests') opens from the card.
        let details = shownTexts(in: try XCTUnwrap(world.step.model?.chance?.details)).map { $0.drawnString }
        XCTAssertEqual(Array(details.prefix(6)), [
            "\u{2212}8°", "Cold at the bus stop", "8 degrees below zero", "Down from 30% last night", "Right after a day with no school", "Why 22%",
        ])
        let top = [
            "Brackenfell Middle", "Closed",
            "Synthetic District One · Grades\u{00A0}6–8", "Brackenfell Middle",
            "Closed", "6 to 9\u{00A0}in", "Snow forecast", "6 to 9 inches", "Tuesday, January 12", "Posted 5:46\u{00A0}AM", "Closed today",
            "22", "%", "Chance of no school Wednesday", "31% chance of a late start instead", "22%",
        ]
        let rest = [
            "Wednesday", "Chance of no school", "Right after a day with no school",
            "This school year", "2 closed · 1 delayed ", "since Oct 27",
            "Address", "Tarnby, MO",
            "Live · 6:54\u{00A0}AM",
        ]
        XCTAssertEqual(words(world.step.model), WholePathTests.tabs + top + details + rest)
        // The record's reads came one after the other, each named by the one before.
        XCTAssertEqual(world.asked.map { $0.name }, ["closings", "predictions", "season", "list", "index", "shard 290000000403"])
    }

    /// Every minute the closings file is read again, and what it says then is what the screen says.
    func testEveryMinuteTheScreenIsRightAgain() throws {
        let store = try self.store()
        _ = try pick("brackenfell mid", "Brackenfell Middle", in: store)
        let (_, world) = opened(store, try network())
        try run(world, until: 150_000, name: "Brackenfell Middle")
        XCTAssertEqual(world.times("closings"), [0, 60_000, 120_000])
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        // The district opens late instead: the next read says so, with nobody touching the phone.
        var changed = try tour("tour-closed", "closings")
        changed["days"] = [[
            "day": "2027-01-12", "gaps": [0, 0, 0], "statuses": [0, 1, 1], "announced": [83, 5, 5], "reasons": [0, NSNull(), NSNull()],
            "shifts": [120, 120], "clocks": [NSNull(), NSNull()], "manual": [Any](), "details": [Any](),
        ] as Object]
        world.replies["closings"] = Reply(says: .fresh(changed))
        try run(world, until: 181_000, name: "Brackenfell Middle")
        XCTAssertEqual(world.step.model?.posted?.status, .delayed)
        XCTAssertEqual(world.step.model?.posted?.fact, ShownText("2-hour delay"))
        XCTAssertEqual(world.step.model?.update?.drawnString, "Live · 6:57\u{00A0}AM")
    }

    /// The app closed and opened again with no network: the school is kept, so Pick does not come
    /// back, and the screen says it cannot reach its data; the moment the network is back it reads.
    func testTheAppClosedAndOpenedWithNoNetwork() throws {
        let store = try self.store()
        _ = try pick("brackenfell mid", "Brackenfell Middle", in: store)
        let (schools, world) = opened(store, [:])
        XCTAssertEqual(schools.home?.id, "290000000403")
        XCTAssertEqual(world.step.model?.lead, .loading)
        world.run.online(false)
        try run(world, until: 600_000, name: "Brackenfell Middle") { model in
            XCTAssertNil(model.header)
        }
        XCTAssertEqual(words(world.step.model), WholePathTests.tabs + WholePathTests.cantReach)
        world.replies = try network()
        world.run.online(true)
        try run(world, until: 601_000, name: "Brackenfell Middle")
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        // And lost again: what was read stays, and says how old it is.
        world.replies = [:]
        world.run.online(false)
        try run(world, until: 3_600_000, name: "Brackenfell Middle") { model in
            XCTAssertEqual(model.posted?.status, .closed)
            XCTAssertEqual(model.update?.drawnString, "Offline · Updated 7:04\u{00A0}AM")
        }
    }

    /// The app left open from the afternoon to the next morning: today's closing until 3:30 PM on
    /// the school's clock, then tomorrow's chance with today's closing under the name until
    /// midnight, then the chance alone, and from the morning's turn that nothing is on file for
    /// the day; never a day gone by, and never a page with nothing on it.
    func testANightWithTheAppOpen() throws {
        let store = try self.store()
        _ = try pick("brackenfell mid", "Brackenfell Middle", in: store)
        // 2 PM to 8 AM in Chicago.
        let start = try XCTUnwrap(parseInstant("2027-01-12T20:00:00Z"))
        var files = try network()
        var closings = try tour("tour-closed", "closings")
        closings["days"] = [try XCTUnwrap((closings["days"] as? [Object])?.first)]
        files["closings"] = Reply(says: .fresh(closings))
        let (_, world) = opened(store, files, wall: start)
        var leads: [String] = []
        try run(world, until: 18 * 3_600_000, name: "Brackenfell Middle") { model in
            var lead = "\(model.lead)".components(separatedBy: "(")[0]
            if let today = model.bands.first {
                lead += " under " + today.line.drawnString
            }
            if leads.last != lead {
                leads.append(lead)
            }
        }
        XCTAssertEqual(leads, ["posted", "chance under Closed today", "chance", "nothing"])
        guard case .nothing(let shown) = world.step.model?.lead else {
            return XCTFail("nothing is posted for Wednesday: \(String(describing: world.step.model?.lead))")
        }
        XCTAssertEqual(shown.line, ShownText("No closing or delay on file"))
        XCTAssertEqual(shown.day, ShownText("Wednesday, January 13"))
        XCTAssertEqual(world.times("closings").count, 18 * 60 + 1, "a read a minute, and none more")
    }

    /// Another school made home in Settings: its own shapes, then its own day, and nothing of the
    /// first from the moment it is chosen; the first stays saved.
    func testAnotherSchoolChosenInSettings() throws {
        let store = try self.store()
        _ = try pick("brackenfell e", "Brackenfell East Elementary", in: store)
        _ = try pick("brackenfell mid", "Brackenfell Middle", in: store)
        var (schools, world) = opened(store, try network())
        try run(world, until: 5_000, name: "Brackenfell Middle")
        let saved = try XCTUnwrap(ShellModel(appearance: .system, schools: schools).settings.savedSchools)
        XCTAssertEqual(saved.rows.map { $0.name?.drawnString }, ["Brackenfell Middle", "Brackenfell East Elementary"])
        schools.makeHome(saved.rows[1].school)
        schools.keep(in: store)
        world.run.show(schools.home)
        world.look()
        XCTAssertEqual(words(world.step.model), WholePathTests.tabs, "nothing of the first school")
        try run(world, until: 6_000, name: "Brackenfell East Elementary")
        XCTAssertEqual(world.step.model?.posted?.status, .delayed)
        XCTAssertEqual(world.times("closings"), [0], "the live files are every school's, so they are not read again")
        XCTAssertEqual(ChosenSchools.kept(in: store).all.map { $0.id }, ["290000000404", "290000000403"])
    }
}
