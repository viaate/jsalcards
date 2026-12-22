import Foundation
import XCTest
@testable import SnowlightCore

/// The schools picked on the phone (State/ChosenSchools.swift): the home school first, five at
/// most, kept in the settings store it is handed with each one's name and place, and Settings'
/// Saved schools section made from them.
final class ChosenSchoolsTests: XCTestCase {
    private let ids = ["170993000713", "A1B2C3D4", "010000500870", "K9100314", "999999999999", "ZZZZZZZZ"]

    private func school(_ at: Int) -> HomeSchool {
        return HomeSchool(id: ids[at])
    }

    private func row(_ at: Int) -> PickRow {
        return PickRow(
            school: school(at),
            name: [NameRun(text: ShownText("Synthetic"), strong: true), NameRun(text: ShownText(" School \(at)"), strong: false)],
            place: at == 3 ? nil : ShownText("Tarnby, MO")
        )
    }

    /// A settings store of its own, emptied before it is handed out.
    private func store(_ name: String = #function) throws -> UserDefaults {
        let suite = "snowlight.tests." + name.filter { $0 != "(" && $0 != ")" }
        let store = try XCTUnwrap(UserDefaults(suiteName: suite))
        store.removePersistentDomain(forName: suite)
        return store
    }

    func testChoosingMakesHome() throws {
        var schools = ChosenSchools()
        XCTAssertNil(schools.home)
        XCTAssertEqual(schools.all, [])
        for at in 0..<5 {
            schools.choose(school(at))
            XCTAssertEqual(schools.home, school(at))
        }
        XCTAssertEqual(schools.all, [4, 3, 2, 1, 0].map { school($0) })
        XCTAssertTrue(schools.isFull)
        // A sixth: the last one leaves.
        schools.choose(school(5))
        XCTAssertEqual(schools.all, [5, 4, 3, 2, 1].map { school($0) })
        // One already saved moves to the front, and nobody leaves.
        schools.choose(school(2))
        XCTAssertEqual(schools.all, [2, 5, 4, 3, 1].map { school($0) })
        XCTAssertFalse(schools.add(school(0)))
        schools.remove(school(2))
        XCTAssertEqual(schools.home, school(5))
        XCTAssertTrue(schools.add(school(0)))
        XCTAssertFalse(schools.add(school(0)))
        schools.makeHome(school(0))
        XCTAssertEqual(schools.all, [0, 5, 4, 3, 1].map { school($0) })
        XCTAssertTrue(schools.holds(school(1)))
        XCTAssertFalse(schools.holds(school(2)))
    }

    func testMovingAsTheSystemsListHandsItOver() throws {
        var schools = ChosenSchools()
        for at in 0..<4 {
            schools.add(school(at))
        }
        schools.move(from: IndexSet(integer: 3), to: 0)
        XCTAssertEqual(schools.all, [3, 0, 1, 2].map { school($0) })
        schools.move(from: IndexSet(integer: 0), to: 4)
        XCTAssertEqual(schools.all, [0, 1, 2, 3].map { school($0) })
        schools.move(from: IndexSet(integer: 1), to: 2)
        XCTAssertEqual(schools.all, [0, 1, 2, 3].map { school($0) })
        schools.move(from: IndexSet(integer: 7), to: 0)
        schools.move(from: IndexSet(integer: 0), to: 5)
        XCTAssertEqual(schools.all, [0, 1, 2, 3].map { school($0) })
    }

    func testKeptInTheStoreItIsHanded() throws {
        let store = try self.store()
        XCTAssertEqual(ChosenSchools.kept(in: store), ChosenSchools())
        var schools = ChosenSchools()
        for at in [1, 0, 3] {
            schools.choose(school(at))
            schools.learn(row(at))
        }
        // A school that is not saved lends no name.
        schools.learn(row(2))
        schools.keep(in: store)
        XCTAssertEqual(store.stringArray(forKey: "schools"), [ids[3], ids[0], ids[1]])
        let read = ChosenSchools.kept(in: store)
        XCTAssertEqual(read, schools)
        XCTAssertEqual(read.said(of: school(0)), ChosenSchools.Said(name: "Synthetic School 0", place: "Tarnby, MO"))
        XCTAssertNil(read.said(of: school(2)))
        // Forgetting a school forgets its name too.
        schools.remove(school(0))
        schools.keep(in: store)
        XCTAssertNil(ChosenSchools.kept(in: store).said(of: school(0)))
        // Anything kept that is not a school is left out.
        store.set(["nonsense", ids[4], ids[4]], forKey: "schools")
        store.set([ids[4]: ["one"], ids[0]: ["a", "b"], "x": 3], forKey: "schools.said")
        XCTAssertEqual(ChosenSchools.kept(in: store).all, [school(4)])
        XCTAssertNil(ChosenSchools.kept(in: store).said(of: school(4)))
        store.set(3, forKey: "schools")
        store.set("text", forKey: "schools.said")
        XCTAssertEqual(ChosenSchools.kept(in: store), ChosenSchools())
    }

    func testSettingsListsThem() throws {
        XCTAssertNil(ShellModel(appearance: .system).settings.savedSchools)
        XCTAssertNil(ShellModel(appearance: .system, schools: ChosenSchools()).settings.savedSchools)
        var schools = ChosenSchools()
        for at in [2, 1, 0] {
            schools.choose(school(at))
            schools.learn(row(at))
        }
        schools.add(school(3))
        let section = try XCTUnwrap(ShellModel(appearance: .system, schools: schools).settings.savedSchools)
        XCTAssertEqual(shownTexts(in: section).map { $0.drawnString }, [
            "Saved schools", "4 of 5", "Synthetic School 0", "Home school, opens first", "Synthetic School 1", "Tarnby, MO",
            "Synthetic School 2", "Tarnby, MO", "Add a school", "1 left",
        ])
        XCTAssertEqual(section.rows.map { $0.isHome }, [true, false, false, false])
        XCTAssertNil(section.rows[3].name)
        schools.add(school(4))
        let full = try XCTUnwrap(ShellModel(appearance: .system, schools: schools).settings.savedSchools)
        XCTAssertNil(full.add)
        XCTAssertNil(full.left)
        XCTAssertEqual(full.aside, ShownText("5 of 5"))
    }
}
