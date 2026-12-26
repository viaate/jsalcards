import Foundation
import XCTest
@testable import SnowlightCore

/// "Open today": the file that holds the schools that said so (Files/OpensFile.swift), when it is read
/// (State/OpensRun.swift) and what My School makes of it. Every school is made up.
final class OpensTests: XCTestCase {
    private typealias World = LiveRunTests.World
    private typealias Reply = LiveRunTests.Reply
    private typealias Object = [String: Any]

    private static let made = "2027-01-12T11:50:00Z"
    private static let day = "2027-01-12"
    private static let edition: Object = ["generated_on": "2026-09-24", "schools": 6, "districts": 2]

    private func json(_ object: Object) throws -> JSONValue {
        return try XCTUnwrap(JSONValue.read(try JSONSerialization.data(withJSONObject: object)))
    }

    private func opens(_ made: String = OpensTests.made, school: Any = 1, day: String = OpensTests.day, directory: Object = OpensTests.edition, _ change: Object = [:]) -> Object {
        let row: Object = ["at": "2027-01-12T10:20:00Z", "confidence": 0.9, "day": day, "kind": "open", "school": school]
        return ["schema_version": 1, "generated_at": made, "directory": directory, "opens": [row.merging(change) { $1 }]]
    }

    // The file -----------------------------------------------------------------------------------

    func testTheFile() throws {
        let file = try XCTUnwrap(OpensFile(json(opens())))
        XCTAssertTrue(file.holds(1, on: OpensTests.day))
        XCTAssertFalse(file.holds(2, on: OpensTests.day))
        XCTAssertFalse(file.holds(1, on: "2027-01-13"))
        XCTAssertNotNil(OpensFile(try json(opens(["confidence": NSNull()]))))
        var none = opens()
        none["opens"] = [Any]()
        XCTAssertNotNil(OpensFile(try json(none)), "a day on which no school said so")
    }

    /// One row or one field that is not the schema's, and the file is not read at all.
    func testAFileThatIsNotOne() throws {
        let bad: [(String, Object)] = [
            ("another word", ["kind": "closed"]), ("no such school", ["school": 6]), ("half a school", ["school": 1.5]),
            ("no such day", ["day": "2027-02-30"]), ("seen after it was made", ["at": "2027-01-12T11:50:01Z"]),
            ("too sure", ["confidence": 1.1]), ("no confidence at all", ["confidence": "0.9"]),
        ]
        for (name, change) in bad {
            XCTAssertNil(OpensFile(try json(opens(change))), name)
        }
        for (key, value) in [("schema_version", 2 as Any), ("generated_at", "today"), ("directory", NSNull()), ("opens", NSNull())] {
            var file = opens()
            file[key] = value
            XCTAssertNil(OpensFile(try json(file)), key)
        }
        var twice = opens()
        let row = try XCTUnwrap((twice["opens"] as? [Any])?.first)
        twice["opens"] = [row, row]
        XCTAssertNil(OpensFile(try json(twice)), "a school twice on one day")
        XCTAssertNil(OpensFile.decode(Data("<html>".utf8)))
    }

    private func opens(_ change: Object) -> Object {
        return opens(OpensTests.made, change)
    }

    // The page -----------------------------------------------------------------------------------

    /// The tour's school on a morning with nothing posted for it, with the opens file given.
    private func page(_ file: Object?, isRenewing: Bool = false, chance: Bool = false, now: String = "2027-01-12T12:40:00Z", made: String = "2027-01-12T12:30:00Z", posted: Bool = false) throws -> MySchoolModel {
        let name = posted ? "tour-closed" : "tour-nothing"
        var tour = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("tour/\(name).json")) as? Object)
        tour["now"] = now
        if !posted {
            tour["closings"] = try closingsOfTheMorning(tour, made)
        }
        if chance {
            let other = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("tour/tour-chance.json")) as? Object)
            var file = try XCTUnwrap(other["predictions"] as? Object)
            file["generated_at"] = made
            tour["predictions"] = file
            tour["school_zone"] = other["school_zone"]
        }
        var input = try XCTUnwrap(MySchoolInput.decode(try JSONSerialization.data(withJSONObject: tour), viewerZone: nil))
        XCTAssertNil(input.opens)
        if let one = file {
            input.opens = OpensWord(file: try XCTUnwrap(OpensFile(json(one))), isRenewing: isRenewing)
        }
        return mySchoolModel(input)
    }

    /// The tour's own is of a Saturday: here it is one of the Tuesday's morning.
    private func closingsOfTheMorning(_ tour: Object, _ made: String = "2027-01-12T12:30:00Z") throws -> Object {
        var closings = try XCTUnwrap(tour["closings"] as? Object)
        closings["generated_at"] = made
        return closings
    }

    private func line(_ model: MySchoolModel) -> String? {
        guard case .nothing(let shown) = model.lead else {
            return nil
        }
        return shown.line.drawnString
    }

    /// What the tour's file says of itself, which a true opens file says too.
    private func stamp() throws -> (made: String, school: Int, directory: Object, day: String) {
        let tour = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("tour/tour-nothing.json")) as? Object)
        let closings = try closingsOfTheMorning(tour)
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-nothing.json"), viewerZone: nil))
        return (
            made: try XCTUnwrap(closings["generated_at"] as? String), school: input.school, directory: try XCTUnwrap(closings["directory"] as? Object),
            day: try XCTUnwrap(schoolToday(try XCTUnwrap(parseInstant(.string("2027-01-12T12:40:00Z"))), input.schoolZone))
        )
    }

    /// Only for the school and the day in the file, and only beside the closings file it was written with. With no
    /// file, or any other, the page says what it says today: that nothing is posted.
    func testOpenTodayIsTheSchoolsOwnWord() throws {
        let own = try stamp()
        let plain = try page(nil)
        XCTAssertEqual(line(plain), "No closing or delay on file")
        let open = try page(opens(own.made, school: own.school, day: own.day, directory: own.directory))
        XCTAssertEqual(line(open), "Open today")
        XCTAssertEqual(open.season, plain.season)
        XCTAssertEqual(open.callout, plain.callout, "an open school is no light on the map")

        var other = own.directory
        other["schools"] = (other["schools"] as? Int).map { $0 + 1 }
        let not: [(String, Object)] = [
            ("another school", opens(own.made, school: own.school == 0 ? 1 : 0, day: own.day, directory: own.directory)),
            ("another day", opens(own.made, school: own.school, day: "2027-01-13", directory: own.directory)),
            ("a file made before", opens("2027-01-12T10:30:00Z", school: own.school, day: own.day, directory: own.directory)),
            ("a file made after", opens("2027-01-12T12:39:00Z", school: own.school, day: own.day, directory: own.directory)),
            ("another directory", opens(own.made, school: own.school, day: own.day, directory: other)),
        ]
        for (name, file) in not {
            XCTAssertEqual(try page(file), plain, name)
        }
    }

    /// No chance of no school stands against the school's own word for the same day; with tomorrow's chance leading, the
    /// line over it says "Open today" where it said that nothing is posted today.
    func testOpenTodayAndTheChance() throws {
        let own = try stamp()
        let file: (String) -> Object = { self.opens($0, school: own.school, day: own.day, directory: own.directory) }
        // At 6:55 AM the chance is today's; the school says that it is open.
        let early = "2027-01-12T11:55:00Z"
        let before = "2027-01-12T11:50:00Z"
        let today = try page(nil, chance: true, now: early, made: before)
        XCTAssertEqual(today.lead, .chance)
        XCTAssertEqual(today.chance?.day, own.day)
        let open = try page(file(before), chance: true, now: early, made: before)
        XCTAssertEqual(line(open), "Open today")
        XCTAssertNil(open.chance)
        // Later that morning school is on, and the chance is tomorrow's.
        let now = "2027-01-12T14:20:00Z"
        let made = "2027-01-12T14:15:00Z"
        let later = try page(nil, chance: true, now: now, made: made)
        XCTAssertEqual(later.chance?.day, "2027-01-13")
        XCTAssertNotEqual(later.unposted?.drawnString, "Open today")
        let tomorrow = try page(file(made), chance: true, now: now, made: made)
        XCTAssertEqual(tomorrow.unposted?.drawnString, "Open today")
        XCTAssertEqual(tomorrow.lead, .chance)
        XCTAssertEqual(tomorrow.chance, later.chance)
    }

    /// While the file written with a newer closings file is on its way, the word of the one before stands; that of a
    /// file from after the closings file does not.
    func testWhileTheNextFileIsOnItsWay() throws {
        let own = try stamp()
        let before = opens("2027-01-12T10:30:00Z", school: own.school, day: own.day, directory: own.directory)
        XCTAssertEqual(line(try page(before, isRenewing: true)), "Open today")
        let after = opens("2027-01-12T12:39:00Z", school: own.school, day: own.day, directory: own.directory)
        XCTAssertEqual(line(try page(after, isRenewing: true)), "No closing or delay on file")
    }

    /// A status posted for the day is never open, whatever the file says.
    func testAPostedDayIsNotOpen() throws {
        let tour = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("tour/tour-closed.json")) as? Object)
        let closings = try XCTUnwrap(tour["closings"] as? Object)
        let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))
        let file = opens(
            try XCTUnwrap(closings["generated_at"] as? String), school: input.school, day: OpensTests.day, directory: try XCTUnwrap(closings["directory"] as? Object)
        )
        XCTAssertEqual(try page(file, posted: true), try page(nil, posted: true))
        XCTAssertEqual(try page(file, posted: true).posted?.status, .closed)
    }

    // The reads ----------------------------------------------------------------------------------

    private static let ticks: Int64 = 20 * 60_000

    private func world() throws -> World {
        let world = World()
        let index: Object = ["schema_version": 1, "directory": OpensTests.edition, "shards": 1, "first_ids": ["000000000001"], "files": ["0.0123456789.json"]]
        let tour = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("tour/tour-closed.json")) as? Object)
        let shard = try JSONSerialization.data(withJSONObject: [
            "schema_version": 1, "directory": OpensTests.edition, "shard": 0, "first_school": 1, "schools": [try XCTUnwrap((tour["record"] as? Object)?["row"])],
        ] as Object)
        let list: Object = ["schema_version": 1, "directory": OpensTests.edition, "files": ["schools/details/index.json": "schools/details/index.0123456789.json"]]
        world.replies = [
            "list": Reply(says: .file(try JSONSerialization.data(withJSONObject: list))),
            "index": Reply(says: .file(try JSONSerialization.data(withJSONObject: index))),
            "shard 000000000002": Reply(says: .file(shard)),
            "closings": Reply(says: .file(try closings(OpensTests.made))),
        ]
        world.run.show(try XCTUnwrap(HomeSchool.from(Data("000000000002".utf8))))
        world.run.front(true)
        return world
    }

    private func closings(_ made: String) throws -> Data {
        return try JSONSerialization.data(withJSONObject: ["schema_version": 1, "generated_at": made, "directory": OpensTests.edition, "days": [Any]()] as Object)
    }

    private func reply(_ made: String) throws -> Reply {
        return Reply(after: 200, says: .file(try JSONSerialization.data(withJSONObject: opens(made))))
    }

    /// Read at once beside the closings file, and not again while that one stays; again with the next one.
    func testItIsReadWithTheClosingsFile() throws {
        let world = try self.world()
        world.replies["opens"] = try reply(OpensTests.made)
        world.run(until: 8 * 60_000)
        XCTAssertEqual(world.times("opens").count, 1)
        XCTAssertEqual(world.times("opens").first.map { $0 < 1_000 }, true)
        XCTAssertEqual(world.run.opens?.file.holds(1, on: OpensTests.day), true)
        XCTAssertEqual(world.run.opens?.isRenewing, false)

        let next = "2027-01-12T11:58:00Z"
        world.replies["closings"] = Reply(says: .file(try closings(next)))
        world.replies["opens"] = Reply(after: 200, says: .nothing)
        world.run(until: 8 * 60_000 + 90_000)
        XCTAssertEqual(world.times("opens").count, 2)
        XCTAssertEqual(world.run.opens?.isRenewing, false, "a read for the new one has ended, and brought nothing")
    }

    /// A copy of another publish, a host with no such file, none at all, and one that says "too many": one more read
    /// after a minute, then one every five minutes, and never more.
    func testAReadThatDoesNotBringIt() throws {
        for (name, says) in [("old", try reply("2027-01-12T11:40:00Z")), ("none", Reply(says: .error(404))), ("lost", Reply(after: 50, says: .nothing))] {
            let world = try self.world()
            world.replies["opens"] = says
            world.run(until: OpensTests.ticks)
            let times = world.times("opens")
            XCTAssertEqual(times.count, 5, name)
            XCTAssertEqual(times.dropFirst().first.map { (59_000...62_000).contains($0) }, true, name)
            XCTAssertTrue(zip(times.dropFirst(), times.dropFirst(2)).allSatisfy { $1 - $0 >= 5 * 60_000 }, name)
        }
        let world = try self.world()
        world.replies["opens"] = Reply(says: .tooMany)
        world.run(until: OpensTests.ticks)
        XCTAssertEqual(world.times("opens").count, 2)
    }

    /// A host that lacks this one file, or cannot send it, turns none of the other reads to the second root.
    func testItTurnsNoOtherReadToTheOtherRoot() throws {
        for says in [Reply(after: 50, says: .nothing), Reply(says: .error(404))] {
            let world = try self.world()
            world.run = RootedRun()
            world.run.show(try XCTUnwrap(HomeSchool.from(Data("000000000002".utf8))))
            world.run.front(true)
            world.replies["opens"] = says
            world.run(until: OpensTests.ticks)
            XCTAssertFalse(world.times("opens").isEmpty)
            XCTAssertEqual(world.times("closings").count, 21)
            XCTAssertEqual(world.times("second closings"), [])
        }
    }

    /// With the app away, with no school, and for a widget or a card, it is not read; nor before a closings file is had.
    func testWhenItIsNotRead() throws {
        let away = try world()
        away.run.front(false)
        away.run(until: OpensTests.ticks)
        XCTAssertEqual(away.times("opens"), [])
        let none = try world()
        none.run.show(nil)
        none.run.country(true)
        none.run(until: OpensTests.ticks)
        XCTAssertEqual(none.times("opens"), [])
        XCTAssertFalse(none.times("closings").isEmpty)
        let early = try world()
        early.replies["closings"] = Reply(says: .nothing)
        early.run(until: OpensTests.ticks)
        XCTAssertEqual(early.times("opens"), [])
        for reader in [LiveReader.widget, .card] {
            let world = try self.world()
            world.run = RootedRun(for: reader)
            world.run.show(try XCTUnwrap(HomeSchool.from(Data("000000000002".utf8))))
            world.run.front(true)
            world.run(until: 120_000)
            XCTAssertEqual(world.times("opens") + world.times("second opens"), [])
        }
    }
}
