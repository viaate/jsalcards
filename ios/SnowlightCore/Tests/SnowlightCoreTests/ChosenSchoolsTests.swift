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

    /// Schools saved in the order of `ids` from the first, each with its name.
    private func saved(_ count: Int) -> ChosenSchools {
        var schools = ChosenSchools()
        for at in 0..<count {
            schools.add(school(at))
            schools.learn(row(at))
        }
        return schools
    }

    /// Five saved, all of them listed: a sixth made home takes the last one's place, and a line says so.
    func testASixthHomeSchoolTakesTheLastOnesPlace() throws {
        var schools = saved(5)
        let line = schools.choose(school(5))
        XCTAssertEqual(line?.drawnString, "You can save 5 schools, so Synthetic School 4 was taken off.")
        XCTAssertEqual(schools.all, [5, 0, 1, 2, 3].map { school($0) })
        XCTAssertNil(schools.said(of: school(4)), "nothing is kept of it")
        // The number in the words is the most that can be saved.
        XCTAssertEqual(SavedSchools.most, 5)
        // Only saved, and not made home, a sixth takes nobody's place.
        var full = saved(5)
        XCTAssertFalse(full.add(school(5)))
        XCTAssertEqual(full, saved(5))
    }

    /// One that is no longer listed goes first, wherever it stands; of two, the later one.
    func testASixthHomeSchoolTakesALostOnesPlaceFirst() throws {
        for lost in 0..<5 {
            var schools = saved(5)
            schools.hear(DirectoryWord(lost: school(lost)))
            XCTAssertEqual(schools.choose(school(5))?.drawnString, "You can save 5 schools, so Synthetic School \(lost) was taken off.")
            XCTAssertEqual(schools.all, ([5] + (0..<5).filter { $0 != lost }).map { school($0) })
            XCTAssertEqual(schools.lost, [], "\(lost)")
            XCTAssertEqual(schools.noLongerListed, [])
        }
        var two = saved(5)
        two.hear(DirectoryWord(lost: school(0)))
        two.hear(DirectoryWord(lost: school(3)))
        XCTAssertEqual(two.choose(school(5))?.drawnString, "You can save 5 schools, so Synthetic School 3 was taken off.")
        XCTAssertEqual(two.lost, [school(0)])
        // With no name kept the line still stands.
        var bare = ChosenSchools()
        for at in 0..<5 {
            bare.add(school(at))
        }
        XCTAssertEqual(bare.choose(school(5))?.drawnString, "You can save 5 schools, so one was taken off.")
    }

    /// Nobody leaves, and nothing is said, where the school is one of the five, a lost one too, as every
    /// school Settings can make home is; nor where there is room.
    func testNobodyLeavesWhereThereIsRoom() throws {
        for at in 0..<5 {
            var schools = saved(5)
            schools.hear(DirectoryWord(lost: school(2)))
            var byHand = schools
            XCTAssertNil(schools.choose(school(at)), "\(at)")
            XCTAssertEqual(schools.all.first, school(at))
            XCTAssertEqual(schools.all.count, 5)
            byHand.makeHome(school(at))
            XCTAssertEqual(byHand, schools, "a tap in Settings does the same")
        }
        for count in 0..<5 {
            var schools = saved(count)
            XCTAssertNil(schools.choose(school(5)), "\(count) saved")
            XCTAssertEqual(schools.all, ([5] + Array(0..<count)).map { school($0) })
        }
        // Four, one of them lost: it stays, there is room.
        var four = saved(4)
        four.hear(DirectoryWord(lost: school(1)))
        XCTAssertNil(four.choose(school(5)))
        XCTAssertEqual(four.lost, [school(1)])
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

    /// Where a saved school stands: from the row it was picked by, and from the map that has found it.
    func testWhereEachStandsIsKept() throws {
        let store = try self.store()
        let first = MapPlace(lat: 42.5, lon: -84.25)
        let moved = MapPlace(lat: 42.625, lon: -84.5)
        func found(_ at: Int, _ place: MapPlace) -> MapLive.School {
            return MapLive.School(id: ids[at], index: at, place: place, status: nil)
        }
        var schools = saved(2)
        XCTAssertNil(schools.spot(of: school(0)), "its row told none")
        schools.learn(PickRow(school: school(0), name: row(0).name, place: nil, spot: first))
        schools.learn(found(1, first))
        XCTAssertEqual(schools.spot(of: school(0)), first)
        XCTAssertEqual(schools.spot(of: school(1)), first)
        // A row that tells no place takes none away; the map's own word is the newest.
        schools.learn(row(0))
        XCTAssertEqual(schools.spot(of: school(0)), first)
        schools.learn(found(0, moved))
        XCTAssertEqual(schools.spot(of: school(0)), moved)
        // One that is not saved, and a place that is none, are not kept.
        schools.learn(found(2, first))
        XCTAssertNil(schools.spot(of: school(2)))
        for none in [MapPlace(lat: .nan, lon: 0), MapPlace(lat: 90.5, lon: 0), MapPlace(lat: 0, lon: -.infinity)] {
            schools.learn(found(0, none))
            XCTAssertEqual(schools.spot(of: school(0)), moved)
        }
        // Kept with the schools, whatever their order, and forgotten with them.
        schools.keep(in: store)
        XCTAssertEqual(ChosenSchools.kept(in: store), schools)
        schools.makeHome(school(1))
        XCTAssertEqual(schools.spot(of: school(0)), moved)
        schools.remove(school(0))
        XCTAssertNil(schools.spot(of: school(0)))
        schools.keep(in: store)
        XCTAssertNil(ChosenSchools.kept(in: store).spot(of: school(0)))
        // The one that makes room for a sixth goes with its place.
        var full = saved(5)
        full.learn(found(4, first))
        full.choose(school(5))
        XCTAssertNil(full.spot(of: school(4)))
        // What is kept and is no place, or no saved school's, is left out.
        store.set([ids[1]: [42.5], ids[0]: [42.5, -84.25], "x": 3], forKey: "schools.spot")
        XCTAssertNil(ChosenSchools.kept(in: store).spot(of: school(1)))
        XCTAssertNil(ChosenSchools.kept(in: store).spot(of: school(0)))
        store.set("text", forKey: "schools.spot")
        XCTAssertEqual(ChosenSchools.kept(in: store).all, [school(1)])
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

    /// A lost school keeps its place, its name and a mark, over a launch too; the first with no mark is
    /// home, and a line names each school passed over for it.
    func testALostSchoolIsPassedOverAndKept() throws {
        let store = try self.store()
        var schools = ChosenSchools()
        for at in [2, 1, 0] {
            schools.choose(school(at))
            schools.learn(row(at))
        }
        XCTAssertEqual(schools.noLongerListed, [])
        schools.hear(DirectoryWord())
        XCTAssertEqual(schools.lost, [])
        schools.hear(DirectoryWord(lost: school(0)))
        XCTAssertEqual(schools.home, school(1))
        XCTAssertEqual(schools.all, [0, 1, 2].map { school($0) })
        XCTAssertEqual(schools.noLongerListed.map { $0.drawnString }, ["Synthetic School 0 is no longer listed."])
        schools.keep(in: store)
        XCTAssertEqual(store.stringArray(forKey: "schools"), [ids[0], ids[1], ids[2]])
        XCTAssertEqual(store.stringArray(forKey: "schools.gone"), [ids[0]])
        XCTAssertEqual(ChosenSchools.kept(in: store), schools)
        let section = try XCTUnwrap(ShellModel(appearance: .system, schools: schools).settings.savedSchools)
        XCTAssertEqual(section.rows.map { $0.isHome }, [false, true, false])
        XCTAssertEqual(section.rows.map { $0.line?.drawnString }, ["No longer listed", "Home school, opens first", "Tarnby, MO"])
        XCTAssertEqual(section.aside, ShownText("3 of 5"))
        // The next one lost too: two lines, one a school.
        schools.hear(DirectoryWord(lost: school(1)))
        XCTAssertEqual(schools.home, school(2))
        XCTAssertEqual(schools.noLongerListed.count, 2)
        // The directory has the first again: it is home again, and no line is left.
        schools.hear(DirectoryWord(found: [school(2), school(0), school(5)]))
        XCTAssertEqual(schools.home, school(0))
        XCTAssertEqual(schools.noLongerListed, [])
        XCTAssertEqual(schools.lost, [school(1)])
        // A school that is not saved is no saved school lost.
        schools.hear(DirectoryWord(lost: school(5)))
        XCTAssertEqual(schools.lost, [school(1)])
    }

    /// What a person does with a lost school, or with the one shown in its place.
    func testTheLineGoesByThePersonsOwnHand() throws {
        var lost = ChosenSchools()
        for at in 0..<3 {
            lost.add(school(at))
        }
        lost.hear(DirectoryWord(lost: school(0)))
        XCTAssertEqual(lost.noLongerListed.map { $0.drawnString }, ["Your school is no longer listed."], "no name was kept with it")
        // The one shown is made home: it is first, and the lost one is kept after it.
        var kept = lost
        kept.makeHome(school(1))
        XCTAssertEqual(kept.all, [1, 0, 2].map { school($0) })
        XCTAssertEqual(kept.noLongerListed, [])
        XCTAssertTrue(kept.isLost(school(0)))
        // The lost one is dragged down: the same.
        var moved = lost
        moved.move(from: IndexSet(integer: 0), to: 3)
        XCTAssertEqual(moved.home, school(1))
        XCTAssertEqual(moved.noLongerListed, [])
        XCTAssertTrue(moved.isLost(school(0)))
        // It is removed.
        var removed = lost
        removed.remove(school(0))
        XCTAssertEqual(removed.lost, [])
        XCTAssertEqual(removed.home, school(1))
        XCTAssertTrue(removed.add(school(0)))
        XCTAssertFalse(removed.isLost(school(0)))
        // It is asked for again: home, until the directory says once more that it is not there.
        var again = lost
        again.makeHome(school(0))
        XCTAssertEqual(again.home, school(0))
        XCTAssertEqual(again.lost, [])
        again.hear(DirectoryWord(lost: school(0)))
        XCTAssertEqual(again.home, school(1))
    }

    /// With none of them left the first stays home, to be looked for, and Pick's school takes its place
    /// in front; the lost ones are kept as far as there is room.
    func testEverySavedSchoolLost() throws {
        XCTAssertFalse(ChosenSchools().allLost)
        var schools = ChosenSchools()
        for at in 0..<5 {
            schools.add(school(at))
            schools.hear(DirectoryWord(lost: school(at)))
        }
        XCTAssertTrue(schools.allLost)
        XCTAssertEqual(schools.home, school(0))
        XCTAssertEqual(schools.noLongerListed, [])
        schools.choose(school(5))
        XCTAssertFalse(schools.allLost)
        XCTAssertEqual(schools.home, school(5))
        XCTAssertEqual(schools.all, [5, 0, 1, 2, 3].map { school($0) })
        XCTAssertEqual(schools.lost, [0, 1, 2, 3].map { school($0) })
        XCTAssertEqual(schools.noLongerListed, [], "nothing stands before the one picked")
    }

    // "Not now" on Pick ------------------------------------------------------------------------------

    /// Pick put off is remembered over a start, until a school is picked, however it is; and with the last school taken
    /// off again, Pick is back.
    func testPickPutOffIsRememberedUntilASchoolIsPicked() throws {
        let ways: [(String, (inout ChosenSchools) -> Void)] = [
            ("choose", { $0.choose(self.school(1)) }),
            ("add", { $0.add(self.school(1)) }),
        ]
        for (way, pick) in ways {
            let store = try store("later " + way)
            XCTAssertTrue(ChosenSchools.kept(in: store).hasNone)
            XCTAssertFalse(ChosenSchools.kept(in: store).isLater, "a first start opens on Pick")
            var schools = ChosenSchools.kept(in: store)
            schools.notNow()
            XCTAssertTrue(schools.isLater)
            schools.keep(in: store)
            schools = ChosenSchools.kept(in: store)
            XCTAssertTrue(schools.isLater, "the next start does not")
            pick(&schools)
            XCTAssertFalse(schools.hasNone, way)
            XCTAssertFalse(schools.isLater, way)
            schools.keep(in: store)
            XCTAssertFalse(ChosenSchools.kept(in: store).isLater, way)
            schools.remove(school(1))
            XCTAssertTrue(schools.hasNone, way)
            XCTAssertFalse(schools.isLater, "with none again it is asked anew, " + way)
            store.removePersistentDomain(forName: "snowlight.tests.later " + way)
        }
    }

    /// With every saved school gone from the directory it is the same: put off, until the directory has one again.
    func testPickPutOffWithEverySchoolLost() throws {
        let store = try store()
        var schools = ChosenSchools()
        schools.add(school(1))
        schools.add(school(2))
        schools.notNow()
        XCTAssertFalse(schools.isLater, "there is a school to show")
        schools.hear(DirectoryWord(lost: school(1)))
        XCTAssertFalse(schools.hasNone)
        schools.hear(DirectoryWord(lost: school(2)))
        XCTAssertTrue(schools.hasNone)
        XCTAssertFalse(schools.isLater, "what was tapped before says nothing of this")
        schools.notNow()
        schools.keep(in: store)
        schools = ChosenSchools.kept(in: store)
        XCTAssertTrue(schools.isLater)
        XCTAssertEqual(schools.home, school(1), "it is still looked for")
        schools.hear(DirectoryWord(found: [school(2)]))
        XCTAssertEqual(schools.home, school(2))
        XCTAssertFalse(schools.isLater)
    }
}
