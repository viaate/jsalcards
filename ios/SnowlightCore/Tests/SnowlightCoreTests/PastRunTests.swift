import Foundation
import XCTest
@testable import SnowlightCore

/// The reads of what is known of the past (State/PastRun.swift), in the world of LiveRunTests: when each file is asked for, what
/// the phone keeps of them, and that nothing is asked or said where the predictions file names none.
final class PastRunTests: XCTestCase {
    private typealias World = LiveRunTests.World
    private typealias Reply = LiveRunTests.Reply
    private typealias Object = LiveRunTests.Object
    private let fixtures = RunFiles()
    private let stamp = "0123456789ab"
    private let habits = "habits 1"
    private let standing = "standing 6d437a2cf989"

    /// The file of the made-up district's part, called `name`: it had no school on 6 of 12 storm days, and those nearby on 9.
    private func file(_ name: String, none: Int = 6, part: Int = 1) -> Data {
        return fixtures.bytes([
            "schema_version": 1, "part": part, "parts": 127, "rule": "1", "stamp": name, "schools": [Any](),
            "districts": [["0000001", 2, 12, none, 0, 9, 9, 5, 0] as [Any]],
        ] as Object)
    }

    /// The day's chances with these named beside them; `why` in the place of the day's own.
    private func chances(habits: String?, standing: String? = nil, why: Object? = nil, chance: Double = 0.5, made: String = "2027-01-12T11:00:00Z") throws -> Data {
        var file = try fixtures.tour("tour-chance", "predictions")
        file["generated_at"] = made
        file["habits"] = habits
        file["standing"] = standing
        if let sum = why {
            var districts = try XCTUnwrap(file["districts"] as? [Object])
            var days = try XCTUnwrap(districts[0]["days"] as? [Object])
            days[0] = ["state": "forecast", "p_no_school": chance, "p_delay": 0.1, "reasons": [0], "why": sum]
            districts[0]["days"] = days
            file["districts"] = districts
        }
        return fixtures.bytes(file)
    }

    /// The school is closed today, and nothing is listed for a flood near it.
    private func world(
        _ named: String?, phone: LiveRunTests.Phone? = nil, later: Int64 = 0, made: String = "2027-01-12T11:00:00Z", second: LiveRoot? = nil
    ) throws -> World {
        let world = try fixtures.closedWorld()
        world.run = RootedRun(pair: LiveRootPair(first: LiveRoot.first, second: second))
        world.replies["predictions"] = Reply(after: 300, says: .file(try chances(habits: named, made: made)))
        var closings = try fixtures.tour("tour-closed", "closings")
        var days = try XCTUnwrap(closings["days"] as? [Object])
        days[0]["reasons"] = [0, NSNull(), NSNull(), 2, NSNull()] as [Any]
        closings["days"] = days
        world.replies["closings"] = Reply(says: .file(fixtures.bytes(closings)))
        world.replies[habits] = Reply(says: .file(file(stamp)))
        world.phone = phone
        world.wallFrom += later
        world.show(try fixtures.school("000000000002"))
        world.run.front(true)
        return world
    }

    private func reads(_ world: World, _ name: String) -> [Int64] {
        return world.past.filter { $0.name == name }.map { $0.at }
    }

    func testNothingIsAskedOrSaidWhereNoneAreNamed() throws {
        for named in [nil, ""] {
            let world = try self.world(named)
            world.run(until: 200_000)
            XCTAssertEqual(world.past.count, 0)
            XCTAssertNotNil(world.step.model?.posted)
            XCTAssertNil(world.step.model?.habit)
            XCTAssertEqual(world.step.model?.past, PastWants())
        }
    }

    /// Read once, as soon as the predictions file has named it, and then not again.
    func testReadOnceForMySchool() throws {
        let world = try self.world(stamp)
        world.run(until: 299)
        XCTAssertEqual(world.past.count, 0)
        world.run(until: 2_000_000)
        XCTAssertEqual(reads(world, habits), [300])
        let block = try XCTUnwrap(world.step.model?.habit)
        XCTAssertEqual(block.phrase.drawnString, "Look who closed")
        XCTAssertEqual(block.proof.map { $0.filter { $0.isCount }.map { $0.text.drawnString } }, [["6\u{A0}of\u{A0}12"], ["9 of the same 12"]])
        XCTAssertEqual(
            block.spoken.drawnString,
            "Look who closed. Its district had no school on 6 of 12 storm days. Districts nearby: about 9 of the same 12. Closes a bit less than districts nearby."
        )
        XCTAssertTrue(block.share.text.drawnString.hasPrefix("Lowkey cooked at Synthetic Middle School B. "))
        XCTAssertTrue(block.share.text.drawnString.contains("000000000002"))
    }

    /// The same page without a row, or with a file that is not the school's, has no block, no gap and no word of it.
    func testASchoolWithoutARowHasNothingSaidOfIt() throws {
        let plain = try self.world(nil)
        plain.run(until: 5_000)
        for says in [Reply.Says.file(fixtures.bytes(["schema_version": 1, "part": 1, "parts": 127, "stamp": stamp, "districts": [Any](), "schools": [Any]()] as Object)),
                     .file(file(stamp, none: 12)), .file(file(stamp, part: 2)), .file(Data("{}".utf8)), .error(404), .page, .never] {
            let world = try self.world(stamp)
            world.replies[habits] = Reply(says: says)
            world.run(until: 5_000)
            var model = try XCTUnwrap(world.step.model)
            model.past = PastWants()
            XCTAssertEqual(model, plain.step.model, "\(says)")
            XCTAssertEqual(world.asked.map { $0.name }, plain.asked.map { $0.name })
        }
    }

    /// One more try after a minute, then none until the phone is on a network again.
    func testTheOneMoreTry() throws {
        for says in [Reply.Says.nothing, .error(404), .error(503), .file(Data("{}".utf8)), .tooMany] {
            let world = try self.world(stamp)
            world.replies[habits] = Reply(after: 0, says: says)
            world.run(until: 1_000_000)
            XCTAssertEqual(reads(world, habits), [300, 60_300], "\(says)")
            world.replies[habits] = Reply(says: .file(file(stamp)))
            world.run.online(false)
            world.run.online(true)
            world.run(until: 1_100_000)
            XCTAssertEqual(reads(world, habits).count, 3)
            XCTAssertNotNil(world.step.model?.habit)
        }
    }

    /// The phone's copy speaks at once and with no network, and the newest is not read again.
    func testTheCopyOnThePhone() throws {
        let phone = LiveRunTests.Phone()
        let first = try self.world(stamp, phone: phone)
        first.run(until: 10_000)
        let part = try XCTUnwrap(LivePart(number: 1))
        XCTAssertNotNil(phone.files[.live(.habits(part))])
        let second = try self.world(stamp, phone: phone, later: 600_000)
        second.run(until: 100_000)
        XCTAssertEqual(second.past.count, 0)
        XCTAssertNotNil(second.step.model?.habit)
        let offline = try self.world(stamp, phone: phone, later: 600_000)
        offline.replies = offline.replies.mapValues { _ in Reply(after: 0, says: .nothing) }
        offline.run(until: 30_000)
        XCTAssertNotNil(offline.step.model?.habit)
        XCTAssertEqual(offline.past.count, 0)
        // A copy that does not read is none.
        phone.files[.live(.habits(part))] = Data("snowlight copy 1\n".utf8)
        let torn = try self.world(stamp, phone: phone)
        torn.run(until: 10_000)
        XCTAssertEqual(torn.past.count, 1)
        XCTAssertNotNil(torn.step.model?.habit)
    }

    /// The predictions file calls the newest something else: the copy goes on speaking, and the file is read again, by its tag.
    func testANewerOne() throws {
        let phone = LiveRunTests.Phone()
        let first = try self.world(stamp, phone: phone)
        first.replies[habits] = Reply(says: .file(file(stamp)), tag: Data("\"one\"".utf8))
        first.run(until: 10_000)
        let next = try self.world("ba9876543210", phone: phone, made: "2027-01-12T11:10:00Z")
        next.replies[habits] = Reply(after: 5_000, says: .file(file("ba9876543210", none: 5)))
        next.run(until: 1_000)
        XCTAssertEqual(next.past.count, 1)
        XCTAssertEqual(next.tagged.filter { $0.name == habits }.count, 1)
        XCTAssertEqual(next.step.model?.habit?.proof.first?[1].text.drawnString, "6\u{A0}of\u{A0}12")
        next.run(until: 1_000_000)
        XCTAssertEqual(next.past.count, 1)
        XCTAssertEqual(next.step.model?.habit?.proof.first?[1].text.drawnString, "5\u{A0}of\u{A0}12")
        // The host's word that it has not changed is an answer too.
        let same = try self.world("cccccccccccc", phone: phone, made: "2027-01-12T11:20:00Z")
        same.replies[habits] = Reply(says: .unchanged)
        same.run(until: 1_000_000)
        XCTAssertEqual(same.past.count, 1)
        XCTAssertNotNil(same.step.model?.habit)
    }

    /// The copy of a school no longer saved goes with its record.
    func testTheCopyOfASchoolNoLongerSaved() throws {
        let (one, two) = (try XCTUnwrap(LivePart(number: 1)), try XCTUnwrap(LivePart(number: 2)))
        let items = [KeptItem.live(.habits(one)), .live(.habits(two))]
        for item in items {
            XCTAssertEqual(KeptItem(file: item.file(in: URL(fileURLWithPath: "Kept", isDirectory: true))), item)
        }
        XCTAssertEqual(keptLeftOver(items, saved: [try fixtures.school("000000100002")]), [items[1]])
    }

    /// The page of another school asks for its own.
    func testThePageOfAnotherSchool() throws {
        let world = try self.world(stamp)
        world.run(until: 5_000)
        var wants = PastWants()
        wants.habits = (part: try XCTUnwrap(LivePart(number: 40)), stamp: stamp)
        XCTAssertTrue(world.run.past(onPage: wants))
        XCTAssertFalse(world.run.past(onPage: wants))
        world.run(until: 10_000)
        XCTAssertEqual(reads(world, "habits 40"), [5_000])
        XCTAssertFalse(world.run.past(onPage: PastWants()))
        world.run(until: 200_000)
        XCTAssertEqual(reads(world, "habits 40"), [5_000], "no page asks for it any more")
    }

    /// The live host does not answer: the second root is asked, and which root the live files are read from is not changed by it.
    func testTheSecondRoot() throws {
        let world = try self.world(stamp, second: LiveRoot.second)
        world.replies[habits] = Reply(says: .page)
        world.second[habits] = Reply(says: .file(file(stamp)))
        world.run(until: 100_000)
        XCTAssertEqual(world.past.map { $0.name }, [habits, "second " + habits])
        XCTAssertNotNil(world.run.past.habits[try XCTUnwrap(LivePart(number: 1))])
        XCTAssertFalse(world.asked.contains { $0.name.hasPrefix("second ") })
    }

    /// The standing file is read on a storm day alone, and its row then stands in the sum.
    func testTheStandingFile() throws {
        var file = try XCTUnwrap(JSONSerialization.jsonObject(with: SiteFixture.data("schemas/examples/synthetic-standing.json")) as? Object)
        file["directory"] = LiveRunTests.edition
        file["flags"] = [0, 0]
        file["winter"] = [[5, 1.4, 0], [5, 1.4, 0]]
        file["usual"] = ["advisory": [178, 144], "warning": [356, 365]]
        file["alone"] = ["advisory": [NSNull(), NSNull()], "warning": [NSNull(), NSNull()]]
        file["history"] = [[0, 3, 4, 5, 5, 5, 5, 10, 45]]
        let whole = fixtures.bytes(file)
        func world(_ why: Object?) throws -> World {
            let world = try fixtures.closedWorld()
            world.replies["closings"] = Reply(says: .file(fixtures.bytes(try fixtures.tour("tour-chance", "closings"))))
            world.replies["predictions"] = Reply(after: 300, says: .file(try chances(habits: stamp, standing: "6d437a2cf989", why: why)))
            world.replies[habits] = Reply(says: .file(self.file(stamp)))
            world.replies[standing] = Reply(after: 1_000, says: .file(whole))
            world.show(try fixtures.school("000000000002"))
            world.run.front(true)
            return world
        }
        let calm = try world(nil)
        calm.run(until: 100_000)
        XCTAssertEqual(reads(calm, standing), [])
        let storm = try world(["base": ["kind": "class", "points": 50, "alert": "winter_storm_warning"]])
        storm.run(until: 1_200)
        XCTAssertEqual(reads(storm, standing), [300])
        let before = try XCTUnwrap(storm.step.model?.chance?.details?.why)
        storm.run(until: 100_000)
        XCTAssertEqual(reads(storm, standing), [300])
        let after = try XCTUnwrap(storm.step.model?.chance?.details?.why)
        XCTAssertFalse(before.parts.contains { $0.title.drawnString == "What Synthetic District One did before" })
        XCTAssertTrue(after.parts.contains { $0.title.drawnString == "What Synthetic District One did before" }, "\(after.parts.map { $0.title.drawnString })")
    }
}
