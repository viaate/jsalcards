import Foundation
import XCTest
@testable import SnowlightCore

/// The schools last opened from Search (State/RecentSchools.swift): five at most, newest first, kept in the
/// settings store they are handed; and the page they are on, Search with nothing typed
/// (Screens/SearchStart.swift), made from them and from the saved schools.
final class RecentSchoolsTests: XCTestCase {
    private let ids = ["170993000713", "A1B2C3D4", "010000500870", "K9100314", "999999999999", "ZZZZZZZZ"]

    private func school(_ at: Int) -> HomeSchool {
        return HomeSchool(id: ids[at])
    }

    /// A school as the search finds it, the letters typed marked; the fourth has no town and no place.
    private func row(_ at: Int) -> PickRow {
        return PickRow(
            school: school(at),
            name: [NameRun(text: ShownText("Synthetic"), strong: true), NameRun(text: ShownText(" School \(at)"), strong: false)],
            place: at == 3 ? nil : ShownText("Tarnby, MO"),
            spot: at == 3 ? nil : MapPlace(lat: 39.5, lon: -94)
        )
    }

    private func recent(_ places: Int...) -> RecentSchools {
        var recent = RecentSchools()
        for at in places {
            recent.note(row(at))
        }
        return recent
    }

    private func schools(in recent: RecentSchools) -> [HomeSchool] {
        return recent.besides(nil).map { $0.school }
    }

    /// A settings store of its own, emptied before it is handed out.
    private func store(_ name: String = #function) throws -> UserDefaults {
        let suite = "snowlight.tests." + name.filter { $0 != "(" && $0 != ")" }
        let store = try XCTUnwrap(UserDefaults(suiteName: suite))
        store.removePersistentDomain(forName: suite)
        return store
    }

    func testTheNewestIsFirstAndTheSixthLeaves() {
        XCTAssertEqual(schools(in: RecentSchools()), [])
        XCTAssertEqual(schools(in: recent(0, 1, 2)), [2, 1, 0].map { school($0) })
        XCTAssertEqual(schools(in: recent(0, 1, 2, 0)), [0, 2, 1].map { school($0) }, "each once")
        XCTAssertEqual(schools(in: recent(0, 1, 2, 3, 4, 5)), [5, 4, 3, 2, 1].map { school($0) })
    }

    func testWhatIsKeptOpensItsPageAgain() throws {
        let store = try self.store()
        let noted = recent(3, 0)
        noted.keep(in: store)
        let kept = RecentSchools.kept(in: store)
        XCTAssertEqual(kept, noted)
        let first = try XCTUnwrap(kept.row(of: school(0)))
        XCTAssertEqual(first.name, [NameRun(text: ShownText("Synthetic School 0"), strong: false)], "what was typed is not kept")
        XCTAssertEqual(first.place?.drawnString, "Tarnby, MO")
        XCTAssertEqual(first.spot, MapPlace(lat: 39.5, lon: -94))
        let second = try XCTUnwrap(kept.row(of: school(3)))
        XCTAssertNil(second.place)
        XCTAssertNil(second.spot)
        XCTAssertNil(kept.row(of: school(1)))
        RecentSchools().keep(in: store)
        XCTAssertNil(store.object(forKey: RecentSchools.storeKey), "cleared, nothing is left")
        XCTAssertEqual(RecentSchools.kept(in: store), RecentSchools())
    }

    /// Whatever else stands under the key is as if it were not there, and the rest is had.
    func testWhatDoesNotReadIsNotThere() throws {
        let store = try self.store()
        for value in ["a", 5, ["id": ids[0], "name": "A"]] as [Any] {
            store.set(value, forKey: RecentSchools.storeKey)
            XCTAssertEqual(RecentSchools.kept(in: store), RecentSchools())
        }
        let good: [String: Any] = ["id": ids[0], "name": "Synthetic School", "place": "Tarnby, MO", "spot": [39.5, -94.0]]
        let bad: [Any] = [
            "a",
            ["name": "No id"],
            ["id": "not an id", "name": "A"],
            ["id": ids[1]],
            ["id": ids[1], "name": ""],
            ["id": ids[1], "name": String(repeating: "A", count: 201)],
            good,
            ["id": ids[0], "name": "The same again"],
            ["id": ids[2], "name": "No such place", "spot": [139.5, -94.0]] as [String: Any],
            ["id": ids[3], "name": "Half a place", "spot": [39.5]] as [String: Any],
        ]
        store.set(bad, forKey: RecentSchools.storeKey)
        let kept = RecentSchools.kept(in: store).besides(nil)
        XCTAssertEqual(kept.map { $0.whole.drawnString }, ["Synthetic School", "No such place", "Half a place"])
        XCTAssertEqual(kept.map { $0.spot }, [MapPlace(lat: 39.5, lon: -94), nil, nil])
        store.set(ids.map { ["id": $0, "name": "A"] }, forKey: RecentSchools.storeKey)
        XCTAssertEqual(RecentSchools.kept(in: store).besides(nil).count, 5)
    }

    func testTheEmptyPage() {
        let start = SearchStart(schools: ChosenSchools(), days: nil, recent: RecentSchools())
        XCTAssertNil(start.saved)
        XCTAssertNil(start.recent)
        XCTAssertEqual(shownTexts(in: start).map { $0.drawnString }, ["Search", "Schools near you", "Never sent to us"])
        XCTAssertEqual(SearchStart.clears(start.near).drawnString, "Clear Schools near you")
    }

    func testSavedSchoolsAreNotAmongTheRecentOnes() {
        var saved = ChosenSchools()
        for at in [0, 1] {
            saved.add(school(at))
            saved.learn(row(at))
        }
        saved.hear(DirectoryWord(lost: school(1)))
        let start = SearchStart(schools: saved, days: nil, recent: recent(3, 0, 2))
        XCTAssertEqual(shownTexts(in: start).map { $0.drawnString }, [
            "Search",
            "Saved schools", "Synthetic School 0", "Tarnby, MO", "Synthetic School 1", "No longer listed",
            "Recently searched", "Clear", "Synthetic School 2", "Tarnby, MO", "Synthetic School 3",
            "Schools near you", "Never sent to us",
        ])
        XCTAssertEqual(start.saved?.rows.map { $0.isHome }, [true, false])
        XCTAssertEqual(start.recent.map { SearchStart.clears($0.heading).drawnString }, "Clear Recently searched")
        XCTAssertNil(SearchStart(schools: saved, days: nil, recent: recent(0, 1)).recent, "no heading over nothing")
        // Days of another list of schools say nothing of these.
        var others = ChosenSchools()
        others.add(school(4))
        let none = MapCardInput(closings: nil, predictions: nil, viewerZone: nil, now: 0, settled: false)
        let days = savedDays(others, records: [:], isOut: { _ in false }, none)
        XCTAssertNotNil(days)
        XCTAssertEqual(SearchStart(schools: saved, days: days, recent: RecentSchools()).saved, start.saved)
    }

    /// When Search has its own page, and when what it shows is of the phone's place.
    func testWhenNothingIsAsked() {
        var state = PickState()
        XCTAssertTrue(state.isAtRest)
        XCTAssertFalse(state.isNear)
        state.opened()
        XCTAssertTrue(state.isAtRest, "the list is on its way")
        state.failedToLoad()
        XCTAssertTrue(state.isAtRest, "or did not come: the line stands over the page")
        state.loaded()
        // Near the phone, and back.
        let near = state.ask(nearPhone: true)
        XCTAssertTrue(state.isNear)
        XCTAssertFalse(state.isAtRest)
        state.answer(PickList(rows: [row(0)], isWhole: false), to: near)
        XCTAssertTrue(state.isNear)
        XCTAssertFalse(state.isAtRest)
        state.withdraw()
        XCTAssertFalse(state.isNear)
        XCTAssertTrue(state.isAtRest)
        // A name typed after it, and taken away again.
        _ = state.ask(nearPhone: true)
        let typed = state.ask()
        XCTAssertFalse(state.isNear)
        state.answer(PickList(rows: [], isWhole: true), to: typed)
        XCTAssertFalse(state.isAtRest, "that there is none is an answer")
        state.withdraw()
        XCTAssertTrue(state.isAtRest)
        // The phone keeps its place to itself, until it does not.
        _ = state.ask(nearPhone: true)
        _ = state.refuse()
        XCTAssertTrue(state.isNear)
        XCTAssertFalse(state.isAtRest)
        state.allowed()
        XCTAssertFalse(state.isNear)
        XCTAssertTrue(state.isAtRest)
    }
}
