import Foundation
import XCTest
@testable import SnowlightCore

/// The run of My School's reads over the two live roots (State/RootedRun.swift), in the world of
/// LiveRunTests with a second root in it: networks that block the live host by name, in every way
/// one does, a captive portal, no network, and the way back to a good one.
final class RootedRunTests: XCTestCase {
    private typealias World = LiveRunTests.World
    private typealias Reply = LiveRunTests.Reply
    private typealias Object = LiveRunTests.Object

    private static let edition: Object = ["generated_on": "2026-09-24", "schools": 6, "districts": 2]
    private static let school = "000000000002"
    private static let live = ["closings", "predictions", "season"]

    private func tour(_ name: String, _ part: String) throws -> Object {
        let file = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("tour/\(name).json")) as? Object)
        return try XCTUnwrap(file[part] as? Object)
    }

    private func bytes(_ file: Object) throws -> Data {
        return try JSONSerialization.data(withJSONObject: file)
    }

    private func list(_ live: Object? = nil) throws -> Data {
        var file: Object = ["schema_version": 1, "directory": RootedRunTests.edition, "files": ["schools/details/index.json": "schools/details/index.0123456789.json"]]
        file["live"] = live
        return try bytes(file)
    }

    /// A phone in front of Synthetic Middle School B, closed today, on a network where the site and
    /// both roots answer, the live files made a minute before each read.
    private func world(front: Bool = true) throws -> World {
        let world = World()
        world.run = RootedRun()
        let index: Object = ["schema_version": 1, "directory": RootedRunTests.edition, "shards": 1, "first_ids": ["000000000001"], "files": ["0.0123456789.json"]]
        let row: [Any] = [RootedRunTests.school, "Synthetic Middle School B", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA", NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any]()]
        let first: [Any] = ["000000000001", "Synthetic Elementary School A"] + row.dropFirst(2)
        let shard: Object = [
            "schema_version": 1, "directory": RootedRunTests.edition, "first": 0, "rows": [first, row],
            "shown": [["Synthetic Elementary School A", "Synthetic District One"], ["Synthetic Middle School B", "Synthetic District One"]],
        ]
        world.replies = [
            "list": Reply(says: .file(try list())),
            "index": Reply(says: .file(try bytes(index))),
            "shard " + RootedRunTests.school: Reply(says: .file(try bytes(shard))),
        ]
        let files = try good()
        world.replies.merge(files) { $1 }
        world.second = files
        world.run.show(try XCTUnwrap(HomeSchool.from(Data(RootedRunTests.school.utf8))))
        world.run.front(front)
        return world
    }

    /// The three live files, as a root that is reached sends them.
    private func good() throws -> [String: Reply] {
        return [
            "closings": Reply(says: .fresh(try tour("tour-closed", "closings"))),
            "predictions": Reply(after: 300, says: .fresh(try tour("tour-chance", "predictions"))),
            "season": Reply(says: .file(try bytes(try tour("tour-closed", "season")))),
        ]
    }

    /// The live files answered so by the first root.
    private func block(_ world: World, _ reply: Reply) {
        for name in RootedRunTests.live {
            world.replies[name] = reply
        }
    }

    private func isClosed(_ world: World) -> Bool {
        return world.step.model?.posted?.status == .closed
    }

    private func isCantReach(_ world: World) -> Bool {
        if case .cantReach? = world.step.model?.lead {
            return true
        }
        return false
    }

    private func seconds(_ world: World) -> [String] {
        return world.asked.map { $0.name }.filter { $0.hasPrefix("second") }
    }

    // A good network -------------------------------------------------------------------------------

    /// While the first root answers, the second is never asked: a day in front costs what it did.
    func testAGoodNetworkIsOneRequestARead() throws {
        let world = try self.world()
        let alone = try self.world()
        alone.run = RootedRun(pair: LiveRootPair(first: LiveRoot.first, second: nil))
        alone.run.show(try XCTUnwrap(HomeSchool.from(Data(RootedRunTests.school.utf8))))
        alone.run.front(true)
        // The predictions file is large: its answer begins at once and may take long to come whole.
        for one in [world, alone] {
            one.replies["predictions"] = Reply(after: 25_000, begins: 400, says: .fresh(try tour("tour-chance", "predictions")))
            one.run(until: 7_200_000)
            XCTAssertTrue(isClosed(one))
        }
        XCTAssertEqual(seconds(world), [])
        XCTAssertEqual(world.stopped.count, 0)
        XCTAssertEqual(world.asked.map { "\($0.name) \($0.at)" }, alone.asked.map { "\($0.name) \($0.at)" })
        XCTAssertEqual(world.times("closings").prefix(4), [0, 60_000, 120_000, 180_000])
    }

    /// The live host's own error is its answer, "too many" among them: the second root reads the
    /// same host.
    func testAnErrorOfTheLiveHostsOwnAsksNoSecondRoot() throws {
        for says in [Reply.Says.error(404), .error(503), .tooMany] {
            let world = try self.world()
            block(world, Reply(says: says))
            world.run(until: 120_000)
            XCTAssertEqual(seconds(world), [])
            XCTAssertTrue(isCantReach(world))
        }
    }

    // A network that blocks the live host -----------------------------------------------------------

    /// The connection closed, the name not found, a block page by a 200 or a 403, a redirect: the
    /// second root is asked at once, and the school's status stands in well under a second.
    func testABlockedHostIsReadThroughTheSecondRoot() throws {
        for (what, says) in [("closed", Reply.Says.nothing), ("page", .page), ("403", .blocked), ("302", .error(302))] {
            let world = try self.world()
            block(world, Reply(after: 40, says: says))
            world.run(until: 1_000)
            XCTAssertEqual(world.times("second closings"), [40], what)
            XCTAssertTrue(isClosed(world), what)
            XCTAssertNotNil(world.run.predictions, what)
            XCTAssertNotNil(world.run.season, what)
            XCTAssertEqual(world.cantReach, 0, what)
            // From then on the second is asked alone, a file of it at most every three minutes: the
            // reads of the minutes between are over with no request, and the file held stands.
            world.run(until: 599_000)
            XCTAssertEqual(world.times("closings"), [0], what)
            XCTAssertEqual(world.times("second closings"), [40, 240_000, 480_000], what)
            XCTAssertEqual(world.times("second predictions"), [40, 300_000], what)
            XCTAssertEqual(world.cantReach, 0, what)
            // On another network, one that lets it through, the first is read again each minute.
            world.replies.merge(try good()) { $1 }
            world.run.online(true)
            world.run(until: 800_000)
            XCTAssertEqual(world.times("closings"), [0, 600_000, 660_000, 720_000, 780_000], what)
            XCTAssertEqual(world.times("second closings"), [40, 240_000, 480_000], what)
            XCTAssertEqual(world.stands["closings"], true, what)
        }
    }

    /// A host that never answers holds the page for four seconds, not for the 20 or the 60 a read may
    /// take, and is let go of once the second has answered.
    func testAHostThatHangsHoldsThePageForFourSeconds() throws {
        let world = try self.world()
        block(world, Reply(says: .never))
        world.run(until: 4_050)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertEqual(world.times("second closings"), [4_000])
        world.run(until: 4_400)
        XCTAssertTrue(isClosed(world))
        XCTAssertNotNil(world.run.predictions)
        XCTAssertEqual(Set(world.stopped.map { $0.name }), Set(RootedRunTests.live))
        XCTAssertEqual(world.cantReach, 0)
        // The next reads wait for nothing.
        world.run(until: 241_000)
        XCTAssertEqual(world.times("closings"), [0])
        XCTAssertEqual(world.times("second closings"), [4_000, 240_000])
    }

    /// A first root that only takes long is let go of when the second is sooner, and read when it is
    /// the sooner one.
    func testTheRootThatAnswersFirstIsRead() throws {
        let slow = try self.world()
        slow.replies["closings"] = Reply(after: 9_000, says: .fresh(try tour("tour-closed", "closings")))
        slow.run(until: 10_000)
        XCTAssertEqual(slow.times("second closings"), [4_000])
        XCTAssertEqual(slow.stopped.map { "\($0.name) \($0.at)" }, ["closings 4100"])
        let late = try self.world()
        late.replies["closings"] = Reply(after: 4_500, begins: 4_050, says: .fresh(try tour("tour-closed", "closings")))
        late.run(until: 10_000)
        XCTAssertEqual(late.stopped.map { "\($0.name) \($0.at)" }, ["second closings 4050"])
        XCTAssertEqual(late.stands["closings"], true)
        late.run(until: 61_000)
        XCTAssertEqual(late.times("closings"), [0, 60_000], "and the first stays the one read")
    }

    // No way through --------------------------------------------------------------------------------

    /// Neither root can be reached: the page says so as soon as with one root, and the tries go on:
    /// the quick ones of both roots, then the first alone for ten minutes.
    func testNeitherRoot() throws {
        let world = try self.world()
        block(world, Reply(says: .nothing))
        world.second = [:]
        world.run(until: 2_000)
        XCTAssertTrue(isCantReach(world))
        world.run(until: 630_000)
        XCTAssertEqual(world.times("closings").prefix(7), [0, 1_200, 3_400, 7_600, 15_800, 32_000, 92_000])
        XCTAssertEqual(world.times("second closings"), [100, 1_300, 3_500, 7_700, 15_900, 32_100])
        world.run(until: 700_000)
        XCTAssertEqual(world.times("second closings").count, 7)
    }

    /// One request of the second root lost, or one error of its own, on a network that blocks the
    /// live host: the page has its day with the quick try a second later, not after ten minutes.
    func testOneFailureOfTheSecondRootDoesNotHoldThePage() throws {
        for says in [Reply.Says.nothing, .error(502)] {
            let world = try self.world()
            let second = world.second
            block(world, Reply(after: 40, says: .nothing))
            for name in RootedRunTests.live {
                world.second[name] = Reply(after: 60, says: says)
            }
            world.run(until: 500)
            XCTAssertNil(world.run.closings)
            world.second = second
            world.run(until: 1_700)
            XCTAssertEqual(world.times("second closings"), [40, 1_140])
            XCTAssertTrue(isClosed(world))
            XCTAssertNotNil(world.run.predictions)
        }
    }

    /// Both hang: the page waits no longer than it did with one root, a read's own time limit.
    func testBothRootsHang() throws {
        let world = try self.world()
        block(world, Reply(says: .never))
        for name in RootedRunTests.live {
            world.second[name] = Reply(says: .never)
        }
        world.run(until: 59_999)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertEqual(world.times("closings").prefix(2), [0, 21_000])
        XCTAssertEqual(world.times("second closings"), [4_000, 25_000, 47_000])
        world.run(until: 60_000)
        XCTAssertTrue(isCantReach(world))
    }

    /// A captive portal: every address answers with its page. Once the person has signed in, which
    /// takes them out of the app and back, all is read at once, also where the network blocks the
    /// live host.
    func testACaptivePortalAndTheWayOut() throws {
        for isBlocked in [false, true] {
            let world = try self.world()
            let (second, list) = (world.second, world.replies["list"])
            block(world, Reply(says: .page))
            world.replies["list"] = Reply(says: .page)
            for name in RootedRunTests.live {
                world.second[name] = Reply(says: .page)
            }
            world.run(until: 30_000)
            XCTAssertTrue(isCantReach(world))
            XCTAssertNil(world.run.closings)
            world.run.front(false)
            world.run(until: 45_000)
            world.replies["list"] = list
            world.second = second
            if isBlocked {
                block(world, Reply(says: .nothing))
            } else {
                world.replies.merge(try good()) { $1 }
            }
            world.run.front(true)
            world.run(until: 46_000)
            XCTAssertTrue(isClosed(world), "blocked: \(isBlocked)")
            XCTAssertEqual(world.times("second closings").filter { $0 >= 45_000 }.count, isBlocked ? 1 : 0)
        }
    }

    /// Airplane mode off again on a network that blocks the live host: the second root, which failed
    /// with everything else, is asked at once.
    func testBackOnlineOnABlockedNetwork() throws {
        let world = try self.world()
        let (second, list) = (world.second, world.replies["list"])
        block(world, Reply(after: 5, says: .nothing))
        world.second = [:]
        world.replies["list"] = Reply(after: 5, says: .nothing)
        world.run.online(false)
        world.run(until: 40_000)
        XCTAssertTrue(isCantReach(world))
        world.second = second
        world.replies["list"] = list
        world.run.online(true)
        world.run(until: 41_000)
        XCTAssertEqual(world.times("second closings").last, 40_005)
        XCTAssertTrue(isClosed(world))
    }

    /// A person's own tap does the same with no word of the system's: the second root, left alone for ten minutes
    /// after its last failure, is asked right after the first one's.
    func testATapAsksTheSecondRootAgain() throws {
        let world = try self.world()
        let second = world.second
        block(world, Reply(says: .nothing))
        world.second = [:]
        world.run(until: 40_000)
        XCTAssertTrue(isCantReach(world))
        world.second = second
        XCTAssertTrue(world.run.again(at: world.moment))
        world.run(until: 41_000)
        XCTAssertEqual(world.times("closings").last, 40_000)
        XCTAssertEqual(world.times("second closings").last, 40_100)
        XCTAssertTrue(isClosed(world))
    }

    /// The app put away in the middle of its first reads, which the system cuts off: on a good
    /// network that sends nothing to the second root.
    func testReadsCutOffWhileAwayDoNotTurnToTheSecondRoot() throws {
        let world = try self.world()
        block(world, Reply(after: 300, says: .nothing))
        world.run(until: 100)
        world.run.front(false)
        world.replies.merge(try good()) { $1 }
        world.run(until: 200)
        world.run.front(true)
        world.run(until: 200_000)
        XCTAssertTrue(isClosed(world))
        XCTAssertEqual(seconds(world), [])
        XCTAssertEqual(world.cantReach, 0)
    }

    // The newest file -------------------------------------------------------------------------------

    /// A file as it was made at an instant, in ms from the start of the world.
    private func made(_ file: Object, at ms: Int64) throws -> Reply {
        var object = file
        object["generated_at"] = World.instant(LiveRunTests.start + ms)
        return Reply(says: .file(try bytes(object)))
    }

    /// The second root keeps a file up to a minute: an older one than the app holds changes nothing,
    /// lends no tag, and gives way to the next.
    func testAnOlderFileOfTheSecondRootIsNotTaken() throws {
        let world = try self.world()
        let closed = try tour("tour-closed", "closings")
        let chances = try tour("tour-chance", "predictions")
        world.replies["closings"] = try made(closed, at: -60_000)
        world.replies["predictions"] = try made(chances, at: -60_000)
        world.run(until: 1_000)
        let held = (world.run.closings, world.run.predictions)
        XCTAssertNotNil(held.0)
        XCTAssertEqual(world.stands["closings"], true)
        // The network changes: the first root is blocked, and the second still has the files of before.
        block(world, Reply(says: .nothing))
        world.second["closings"] = try made(closed, at: -120_000)
        world.second["predictions"] = try made(chances, at: -120_000)
        world.run(until: 301_000)
        XCTAssertEqual(world.times("second closings"), [60_100, 300_000])
        XCTAssertEqual(world.times("second predictions"), [300_000])
        XCTAssertEqual(world.run.closings, held.0)
        XCTAssertEqual(world.run.predictions, held.1)
        XCTAssertEqual(world.stands["closings"], false, "the tag held is still the newer file's")
        XCTAssertEqual(world.stands["predictions"], false)
        // The one after is newer.
        world.second["closings"] = try made(closed, at: 200_000)
        world.run(until: 541_000)
        XCTAssertNotEqual(world.run.closings, held.0)
        XCTAssertEqual(world.stands["closings"], true)
        XCTAssertTrue(isClosed(world))
    }

    /// The season file says no time it was made: one that counts to an earlier day of the same
    /// school year is an older copy.
    func testAnOlderSeasonFileIsNotTaken() throws {
        var hold = LiveHold()
        let object = try tour("tour-closed", "season")
        func file(_ change: (inout Object) -> Void) throws -> SeasonFile {
            var next = object
            change(&next)
            return try XCTUnwrap(SeasonFile.decode(try bytes(next)))
        }
        let held = try file { _ in }
        XCTAssertEqual(held.through, "2027-01-12")
        XCTAssertTrue(hold.take(season: held))
        XCTAssertFalse(hold.take(season: try file { $0["through"] = "2027-01-11" }))
        XCTAssertEqual(hold.season, held)
        // The same day's counts again, a later day's, and a new directory's are taken as they come.
        XCTAssertTrue(hold.take(season: held))
        let next = try file { $0["through"] = "2027-01-13" }
        XCTAssertTrue(hold.take(season: next))
        let other = try file { $0["directory"] = ["generated_on": "2026-12-01", "schools": 6, "districts": 2] as Object }
        XCTAssertTrue(hold.take(season: other))
        XCTAssertEqual(hold.season, other)
    }

    /// The tag of a file goes with the next read of it to either root, which has the live host's own
    /// tags, and never to other roots than those the file came from.
    func testATagGoesOnlyToTheRootsItsFileCameFrom() throws {
        let world = try self.world()
        world.run(until: 61_000)
        XCTAssertEqual(world.tagged.map { "\($0.name) \($0.at)" }, ["closings 60000"])
        block(world, Reply(says: .nothing))
        world.second["closings"] = Reply(says: .unchanged)
        world.run(until: 121_000)
        XCTAssertEqual(world.tagged.map { "\($0.name) \($0.at)" }, ["closings 60000", "closings 120000", "second closings 120100"])
        XCTAssertTrue(isClosed(world))
        XCTAssertEqual(world.stands["closings"], false)

        // The site's list names other roots: they are read from the next read on, with no tag.
        let moved = try self.world()
        moved.replies["list"] = Reply(says: .file(try list(["root": LiveRootsTests.web("live.snow.test/v1/"), "fallback": LiveRootsTests.web("status.snow.test/live/v1/")])))
        moved.run(until: 181_000)
        XCTAssertEqual(moved.tagged.map { "\($0.name) \($0.at)" }, ["closings 120000", "closings 180000"])
        XCTAssertEqual(moved.hosts["closings"], ["viaate.github.io", "live.snow.test"])
        XCTAssertTrue(isClosed(moved))
    }

    /// A file of the second root whose connection breaks half way is no file it gave: the tries after
    /// it ask for it again, not three minutes later.
    func testAFileOfTheSecondRootLostHalfWayIsAskedForAgain() throws {
        let world = try self.world()
        block(world, Reply(says: .nothing))
        world.second["closings"] = Reply(after: 500, begins: 100, says: .half)
        world.run(until: 700)
        XCTAssertNil(world.run.closings)
        world.second["closings"] = Reply(says: .fresh(try tour("tour-closed", "closings")))
        world.run(until: 1_800)
        XCTAssertEqual(world.times("second closings"), [100, 1_600])
        XCTAssertTrue(isClosed(world))
    }

    /// The same where the rest never comes: once the read's own time is over, the file is none the
    /// second root gave, and the try a second after asks it again.
    func testAFileOfTheSecondRootThatStallsIsAskedForAgain() throws {
        for isAway in [false, true] {
            let world = try self.world()
            block(world, Reply(says: .nothing))
            world.second["closings"] = Reply(says: .stalls)
            world.run(until: 1_000)
            if isAway {
                // Put away in the middle of it, and back after its time.
                world.run.front(false)
                world.run(until: 1_100)
                world.sleep(60_000, forward: false)
                world.run.front(true)
            }
            world.second["closings"] = Reply(says: .fresh(try tour("tour-closed", "closings")))
            world.run(until: 22_000)
            XCTAssertEqual(world.times("second closings"), isAway ? [100, 1_100] : [100, 21_000])
            XCTAssertTrue(isClosed(world))
        }
    }

    /// The school was taken off while a read of its waited on a host that hangs: with no school
    /// nothing is asked for, of the second root neither (LR-17).
    func testWithNoSchoolNoSecondRootIsAsked() throws {
        let world = try self.world()
        block(world, Reply(says: .never))
        world.replies["closings"] = Reply(after: 6_000, says: .nothing)
        world.run(until: 1_000)
        world.run.show(nil)
        world.run(until: 30_000)
        XCTAssertNil(world.step.model)
        XCTAssertEqual(seconds(world), [])
        world.run.show(try XCTUnwrap(HomeSchool.from(Data(RootedRunTests.school.utf8))))
        world.run(until: 35_000)
        XCTAssertTrue(isClosed(world))
    }

    /// The country's map behind Pick on the open Duo (R36f) has its two files through the second root
    /// too, with no school picked; and once it is not seen, a read that waits turns to neither.
    func testTheCountrysMapIsReadThroughTheSecondRoot() throws {
        let world = try self.world(front: false)
        world.run.show(nil)
        world.run.front(true)
        block(world, Reply(says: .nothing))
        world.run.country(true)
        world.run(until: 1_000)
        XCTAssertEqual(Set(seconds(world)), ["second closings", "second predictions"])
        XCTAssertEqual(Set(world.asked.map { $0.name }), ["closings", "predictions", "second closings", "second predictions"])
        XCTAssertNotNil(world.run.closings)
        XCTAssertNotNil(world.run.predictions)
        XCTAssertNil(world.step.model)
        let folded = try self.world(front: false)
        folded.run.show(nil)
        folded.run.front(true)
        block(folded, Reply(says: .never))
        folded.run.country(true)
        folded.run(until: 1_000)
        folded.run.country(false)
        folded.run(until: 60_000)
        XCTAssertEqual(seconds(folded), [])
        XCTAssertNil(folded.step.wake)
    }
}
