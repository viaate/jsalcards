import Foundation
import XCTest
@testable import SnowlightCore

/// The run of the reads with the phone's own copies (State/LiveRun.swift, State/KeptRules.swift), over
/// several runs of the app: the world of LiveRunTests, one for each launch, with the phone's copies
/// handed on from one to the next.
final class KeptRunTests: XCTestCase {
    typealias World = LiveRunTests.World
    typealias Reply = LiveRunTests.Reply
    private let fixtures = RunFiles()

    private func school(_ id: String = "000000000002") throws -> HomeSchool {
        return try fixtures.school(id)
    }

    /// A launch with these copies on the phone, `later` after the usual start.
    private func launch(_ phone: LiveRunTests.Phone, later: Int64 = 0, _ id: String = "000000000002") throws -> World {
        let world = try fixtures.closedWorld()
        world.phone = phone
        world.wallFrom += later
        world.show(try school(id))
        world.run.front(true)
        return world
    }

    /// The phone after a day of the app.
    private func usedPhone() throws -> LiveRunTests.Phone {
        let phone = LiveRunTests.Phone()
        try launch(phone).run(until: 1_000)
        return phone
    }

    private func name(_ world: World) -> String? {
        return world.step.model?.header?.name?.drawnString
    }

    private func isCantReach(_ model: MySchoolModel?) -> Bool {
        if case .cantReach = model?.lead {
            return true
        }
        return false
    }

    private func asked(_ world: World) -> [String] {
        return world.asked.map { $0.name }
    }

    // The records -------------------------------------------------------------------------------

    /// With the school's record on the phone its name is there at once, and "Closed" waits for the
    /// closings file alone: no list, no index, no shard.
    func testARecordOnThePhoneNamesTheSchoolAtOnce() throws {
        let phone = try usedPhone()
        XCTAssertNotNil(phone.files[.record(try school())])
        let world = try launch(phone, later: 60_000)
        world.run(until: 10)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertNil(world.step.model?.callout)
        XCTAssertNil(world.step.model?.season)
        XCTAssertNil(world.step.model?.update)
        world.run(until: 200)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        world.run(until: 300_000)
        XCTAssertTrue(asked(world).allSatisfy { ["closings", "predictions", "season"].contains($0) }, "\(asked(world))")
        XCTAssertFalse(world.run.schoolGone)
    }

    /// The network's list is not asked for before the phone has said whether it has the record; a phone
    /// that does not say is waited for two seconds.
    func testTheListWaitsForThePhonesOwnWord() throws {
        let empty = LiveRunTests.Phone()
        empty.opens = 500
        let world = try launch(empty)
        world.run(until: 499)
        XCTAssertFalse(asked(world).contains("list"))
        world.run(until: 500)
        XCTAssertTrue(asked(world).contains("list"))
        let slow = try usedPhone()
        slow.opens = 9_000
        let other = try launch(slow, later: 60_000)
        other.run(until: 1_999)
        XCTAssertFalse(asked(other).contains("list"))
        other.run(until: 8_000)
        XCTAssertEqual(other.times("list"), [2_000])
        XCTAssertEqual(other.step.model?.posted?.status, .closed)
        // The copy comes after the record was read: it changes nothing.
        other.run(until: 10_000)
        XCTAssertEqual(other.step.model?.posted?.status, .closed)
        XCTAssertEqual(other.run.directory.found, [try school()])
    }

    /// No network at all: the school's name, and under it that the data cannot be reached.
    func testWithNoNetworkTheNameStandsOverTheLine() throws {
        let world = try launch(try usedPhone(), later: 60_000)
        world.replies = [:]
        world.run(until: 5_000)
        XCTAssertTrue(isCantReach(world.step.model))
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        XCTAssertNil(world.step.model?.update)
        XCTAssertNil(world.step.model?.callout)
    }

    /// A live file of another directory has the record read again, as one read this launch is; the copy is
    /// then the new one. Until it comes the name stands over the shapes.
    func testANewDirectoryReplacesTheRecordKept() throws {
        let phone = try usedPhone()
        let before = phone.files[.record(try school())]
        let world = try launch(phone, later: 60_000)
        var closings = try fixtures.tour("tour-closed", "closings")
        closings["directory"] = LiveRunTests.nextEdition
        world.replies["closings"] = Reply(says: .file(fixtures.bytes(closings)))
        world.replies["predictions"] = Reply(says: .nothing)
        world.replies["list"] = Reply(says: .file(fixtures.list(LiveRunTests.nextEdition)))
        world.replies["index"] = Reply(says: .file(fixtures.index(LiveRunTests.nextEdition)))
        world.replies["shard 000000000002"] = Reply(after: 2_000, says: .file(fixtures.shard(LiveRunTests.nextEdition)))
        world.run(until: 1_000)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        world.run(until: 4_000)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertNotEqual(phone.files[.record(try school())], before)
        XCTAssertEqual(world.run.record?.directory.generatedOn, "2026-12-01")
    }

    /// A record had for a week is shown, and read again; the site's own edition being the same, it is the
    /// same record with a new week before it.
    func testAWeekOldRecordIsReadAgain() throws {
        let phone = try usedPhone()
        let week: Int64 = 7 * 86_400_000 + 60_000
        let world = try launch(phone, later: week)
        world.run(until: 10)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        world.run(until: 1_000)
        XCTAssertEqual(asked(world).filter { !["closings", "predictions", "season"].contains($0) }, ["list", "index", "shard 000000000002"])
        let next = try launch(phone, later: week + 60_000)
        next.run(until: 1_000)
        XCTAssertFalse(asked(next).contains("list"))
        // The week over again with no list to be had: the record stands, and the tries are a minute or more apart.
        let alone = try launch(phone, later: 2 * week + 120_000)
        alone.replies["list"] = Reply(says: .nothing)
        alone.run(until: 200_000)
        XCTAssertEqual(alone.times("list") + alone.times("list again"), [10, 60_110, 120_210])
        XCTAssertNotNil(name(alone))
    }

    /// A copy is no word of the directory's: a school marked as lost is not called found by it. And a
    /// school the directory is found not to have is lost for all its copy.
    func testACopyDoesNotBringALostSchoolBack() throws {
        let phone = try usedPhone()
        let world = try launch(phone, later: 60_000)
        world.run(until: 200)
        XCTAssertEqual(world.run.directory, DirectoryWord())
        let gone = try launch(phone, later: 8 * 86_400_000)
        gone.replies["shard 000000000002"] = Reply(says: .file(fixtures.shard(ids: ["000000000001"])))
        gone.run(until: 5_000)
        XCTAssertEqual(gone.run.directory.lost, try school())
        XCTAssertTrue(gone.run.schoolGone)
        XCTAssertNil(name(gone))
    }

    /// A copy that does not read is deleted, and the app starts as one that has none.
    func testARecordThatDoesNotReadIsAsNone() throws {
        let phone = try usedPhone()
        let item = KeptItem.record(try school())
        let whole = try XCTUnwrap(phone.files[item])
        phone.files[item] = whole.prefix(whole.count / 2)
        let world = try launch(phone, later: 60_000)
        world.run(until: 10)
        XCTAssertNil(phone.files[item])
        XCTAssertNil(name(world))
        world.run(until: 1_000)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(phone.read(item)?.what, KeptCopy.open(whole, as: item)?.decode()?.what)
    }

    /// Another saved school shown: its own copy, and none of the one before.
    func testAnotherSchoolHasItsOwnRecord() throws {
        let phone = try usedPhone()
        let world = try launch(phone, later: 60_000)
        world.run(until: 1_000)
        world.show(try school("000000000001"))
        world.look()
        XCTAssertNil(name(world))
        world.run(until: 2_000)
        XCTAssertEqual(name(world), "Synthetic Elementary School A")
        XCTAssertNotNil(phone.files[.record(try school("000000000001"))])
        world.show(try school())
        world.run(until: 2_010)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        // Its copy asked for, and the school changed before it came: it says nothing of the next one.
        phone.opens = 50
        world.show(try school("000000000001"))
        world.show(try school())
        world.look()
        world.run(until: 2_060)
        XCTAssertEqual(name(world), "Synthetic Middle School B")
    }
}
