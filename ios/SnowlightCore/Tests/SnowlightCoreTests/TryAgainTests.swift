import Foundation
import XCTest
@testable import SnowlightCore

/// What a person sees of a slow network and of none, and what "Try again" does (State/LiveRun.swift `again`,
/// Screens/WaitingModel.swift), in the world of LiveRunTests: its fake clock and its fake network.
final class TryAgainTests: XCTestCase {
    private typealias World = LiveRunTests.World
    private typealias Reply = LiveRunTests.Reply
    private let fixtures = RunFiles()

    /// A phone in front of Synthetic Middle School B, closed today, with these answers, or with none at all.
    private func world(_ replies: [String: Reply]? = nil, isOff: Bool = false) throws -> World {
        let world = try fixtures.closedWorld()
        if let all = replies {
            world.replies.merge(all) { $1 }
        }
        if isOff {
            world.replies = [:]
        }
        world.show(try fixtures.school("000000000002"))
        world.run.front(true)
        return world
    }

    private func good() throws -> [String: Reply] {
        return try fixtures.closedWorld().replies
    }

    private func isCantReach(_ world: World) -> Bool {
        if case .cantReach? = world.step.model?.lead {
            return true
        }
        return false
    }

    private func isClosed(_ world: World) -> Bool {
        return world.step.model?.posted?.status == .closed
    }

    // It comes back by itself -------------------------------------------------------------------------

    /// The server down as the app is opened, and back after a while: the page says so and has its button, and the day
    /// is there within a minute of the server's return, with no tap.
    func testTheDayComesByItselfOnceTheServerIsBack() throws {
        for off: Int64 in [5_000, 40_000, 200_000] {
            let world = try self.world(isOff: true)
            world.run(until: off)
            XCTAssertTrue(isCantReach(world), "\(off)")
            let retry = try XCTUnwrap(world.step.model?.retry)
            XCTAssertEqual(retry.next.drawnString, "It tries again by itself.")
            XCTAssertEqual(retry.again.drawnString, "Try again")
            XCTAssertFalse(retry.isTrying)
            XCTAssertNil(world.step.model?.slow)
            XCTAssertNil(world.step.model?.update, "nothing was ever read")
            world.replies = try good()
            world.run(until: off + 61_000)
            XCTAssertTrue(isClosed(world), "\(off)")
            XCTAssertNil(world.step.model?.retry)
        }
    }

    /// The same with a closing kept from the launch before: it stands with its age, with no line and no button, and is
    /// live again by itself.
    func testAKeptClosingThenLive() throws {
        let phone = LiveRunTests.Phone()
        let first = try world()
        first.phone = phone
        first.show(nil)
        first.show(try fixtures.school("000000000002"))
        first.run(until: 1_000)
        XCTAssertNotNil(phone.files[.live(.closings)])
        let world = try fixtures.closedWorld()
        world.phone = phone
        world.wallFrom += 60_000
        world.replies = [:]
        world.show(try fixtures.school("000000000002"))
        world.run.front(true)
        world.run.online(false)
        world.run(until: 100_000)
        XCTAssertTrue(isClosed(world))
        XCTAssertTrue(world.step.model?.update?.drawnString.hasPrefix("Offline \u{B7} Updated ") ?? false)
        XCTAssertNil(world.step.model?.retry)
        XCTAssertEqual(world.cantReach, 0)
        world.replies = try good()
        world.replies["closings"] = Reply(says: .fresh(try fixtures.tour("tour-closed", "closings")))
        world.run.online(true)
        world.run(until: 101_000)
        XCTAssertTrue(isClosed(world))
        XCTAssertTrue(world.step.model?.update?.drawnString.hasPrefix("Live \u{B7} ") ?? false)
    }

    /// With no network by iOS's own word the page says that, and has its day the moment the phone is online again.
    func testAPhoneOfflineAndOnlineAgain() throws {
        let world = try self.world(isOff: true)
        world.run.online(false)
        world.run(until: 100_000)
        XCTAssertTrue(isCantReach(world))
        XCTAssertEqual(world.step.model?.retry?.next.drawnString, "Your iPhone is offline. This page comes back by itself.")
        world.replies = try good()
        world.run.online(true)
        world.run(until: 101_000)
        XCTAssertTrue(isClosed(world))
    }

    // Slow --------------------------------------------------------------------------------------------

    /// Every answer takes 15 s: the shapes, from 8 s on with the line that it is still loading, then the day. The
    /// line comes once and goes once, and the page never says that the data cannot be reached.
    func testASlowServer() throws {
        var replies = try good()
        for name in replies.keys {
            replies[name]?.after = 15_000
        }
        let world = try self.world(replies)
        var lines: [String?] = []
        world.watch = { world in
            let line = world.step.model?.slow?.drawnString
            if lines.isEmpty || lines[lines.count - 1] != line {
                lines.append(line)
            }
            XCTAssertNil(world.step.model?.retry)
        }
        world.run(until: 7_999)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertNil(world.step.model?.slow)
        world.run(until: 8_000)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertEqual(world.step.model?.slow?.drawnString, "Still loading. This is taking longer than usual.")
        world.run(until: 44_999)
        XCTAssertEqual(world.step.model?.lead, .loading, "the list, the index and the shard, one after the other")
        world.run(until: 45_000)
        XCTAssertTrue(isClosed(world))
        XCTAssertEqual(lines, [nil, "Still loading. This is taking longer than usual.", nil])
        XCTAssertEqual(world.cantReach, 0)
    }

    /// Every read hangs: the shapes with that line until the last read's time is over, then the line that the data
    /// cannot be reached; and the day by itself once the server answers.
    func testAServerThatHangs() throws {
        var replies = try good()
        for name in replies.keys {
            replies[name] = Reply(says: .never)
        }
        let world = try self.world(replies)
        world.run(until: 59_999)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertNotNil(world.step.model?.slow)
        world.run(until: 60_000)
        XCTAssertTrue(isCantReach(world))
        XCTAssertNil(world.step.model?.slow)
        XCTAssertNotNil(world.step.model?.retry)
        world.replies = try good()
        world.run(until: 72_000)
        XCTAssertTrue(isClosed(world))
    }

    /// The app put away while the shapes stand: back in it they have only begun.
    func testTheShapesAreCountedAfreshOnComingBack() throws {
        let world = try self.world(["closings": Reply(says: .never), "list": Reply(says: .never)])
        world.run(until: 6_000)
        world.run.front(false)
        world.run(until: 9_000)
        world.run.front(true)
        world.run(until: 16_999)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertNil(world.step.model?.slow)
        world.run(until: 17_000)
        XCTAssertNotNil(world.step.model?.slow)
    }

    // Try again ---------------------------------------------------------------------------------------

    /// The server back, long before the run's own next try: a tap has the closings file and the record asked for at
    /// that moment, and the day is there with their answers.
    func testATapBringsTheDayAtOnce() throws {
        let world = try self.world(isOff: true)
        world.run(until: 40_000)
        world.replies = try good()
        XCTAssertTrue(world.run.again(at: world.moment))
        world.run(until: 40_050)
        XCTAssertEqual(world.times("closings").last, 40_000)
        XCTAssertEqual(world.times("list again").last, 40_000)
        XCTAssertTrue(isCantReach(world), "the line stands until there is something to say")
        XCTAssertEqual(world.step.model?.retry?.isTrying, true)
        world.run(until: 40_300)
        XCTAssertTrue(isClosed(world))
    }

    /// The button waits until what a page needs has been answered for, and for two seconds at the least.
    func testHowLongTheButtonWaits() throws {
        let off = try self.world(isOff: true)
        off.run(until: 40_000)
        XCTAssertTrue(off.run.again(at: off.moment))
        off.run(until: 41_999)
        XCTAssertEqual(off.step.model?.retry?.isTrying, true)
        off.run(until: 42_000)
        XCTAssertEqual(off.step.model?.retry?.isTrying, false)
        XCTAssertTrue(isCantReach(off))
        // Hanging: a read's own time limit, 20 s, with no second request meanwhile, however often it is tapped.
        var replies = try good()
        for name in replies.keys {
            replies[name] = Reply(says: .never)
        }
        let hung = try self.world(isOff: true)
        hung.run(until: 40_000)
        hung.replies = replies
        XCTAssertTrue(hung.run.again(at: hung.moment))
        for at in stride(from: Int64(40_500), to: 60_000, by: 500) {
            hung.run(until: at)
            XCTAssertEqual(hung.step.model?.retry?.isTrying, true, "\(at)")
            XCTAssertFalse(hung.run.again(at: hung.moment))
        }
        XCTAssertEqual(hung.times("closings").filter { $0 >= 40_000 }, [40_000])
        XCTAssertEqual(hung.times("list again").filter { $0 >= 40_000 }, [40_000])
        hung.run(until: 60_000)
        XCTAssertEqual(hung.step.model?.retry?.isTrying, false)
    }

    /// Ten taps a second for a minute, with no server: one try every two seconds and no more, and once they stop the
    /// run is at its own pace again.
    func testManyTaps() throws {
        let world = try self.world(isOff: true)
        world.run(until: 40_000)
        for at in stride(from: Int64(40_000), to: 100_000, by: 100) {
            world.run(until: at)
            world.run.again(at: world.moment)
        }
        world.run(until: 100_000)
        for name in ["closings", "predictions", "list again"] {
            let times = world.times(name).filter { $0 >= 40_000 }
            XCTAssertLessThanOrEqual(times.count, 30, name)
            for (one, next) in zip(times, times.dropFirst()) {
                XCTAssertGreaterThanOrEqual(next - one, 2_000, name)
            }
        }
        let count = world.times("closings").count
        XCTAssertEqual(world.times("closings").last, 98_000)
        world.run(until: 157_999)
        XCTAssertEqual(world.times("closings").count, count)
        world.run(until: 158_000)
        XCTAssertEqual(world.times("closings").last, 158_000)
    }

    /// A host that said "too many" is given its time, tapped or not.
    func testAHostThatSaidTooManyIsNotAskedSooner() throws {
        let world = try self.world(["closings": Reply(says: .tooMany), "predictions": Reply(says: .nothing)])
        world.run(until: 40_000)
        XCTAssertTrue(isCantReach(world))
        let count = world.times("closings").count
        XCTAssertTrue(world.run.again(at: world.moment))
        world.run(until: 45_000)
        XCTAssertEqual(world.times("closings").count, count)
        XCTAssertEqual(world.times("predictions").last, 40_000)
        XCTAssertEqual(world.step.model?.retry?.isTrying, false)
    }

    /// Nothing to ask for: with no school, or in the background.
    func testATapWithNothingToRead() throws {
        let world = try fixtures.closedWorld()
        world.run.front(true)
        XCTAssertFalse(world.run.again(at: world.moment))
        let behind = try self.world(isOff: true)
        behind.run(until: 5_000)
        behind.run.front(false)
        XCTAssertFalse(behind.run.again(at: behind.moment))
    }

    // Another school's page ---------------------------------------------------------------------------

    /// Any school's page says the same of a slow network and of none, and asks to be looked at again when its line
    /// is due.
    func testAnotherSchoolsPage() throws {
        let now = LiveRunTests.start
        func page(isOut: Bool, shapesFor: Int64 = 0, online: Bool = true, isTrying: Bool = false) -> SchoolPage {
            let files = MapCardInput(closings: nil, predictions: nil, viewerZone: "America/New_York", now: now, settled: isOut)
            return schoolPage(HomeSchool(id: "000000000001"), row: nil, record: nil, isMissing: false, isOut: isOut, in: ChosenSchools(), shapesFor: shapesFor,
                              SchoolPageInput(files: files, season: nil, online: online, heldMs: 0, isTrying: isTrying))
        }
        XCTAssertNil(page(isOut: false, shapesFor: 7_999).model?.slow)
        XCTAssertEqual(page(isOut: false, shapesFor: 3_000).nextChange, now + 5_000)
        XCTAssertEqual(page(isOut: false, shapesFor: 8_000).model?.slow, AppWords.stillLoading)
        XCTAssertNil(page(isOut: false, shapesFor: 8_000).nextChange)
        let out = page(isOut: true)
        XCTAssertEqual(out.model?.retry, MySchoolModel.Retry(next: AppWords.triesByItself, again: AppWords.tryAgain, isTrying: false))
        XCTAssertNil(out.model?.slow)
        XCTAssertNil(out.nextChange)
        XCTAssertEqual(page(isOut: true, online: false).model?.retry?.next, AppWords.phoneOffline)
        XCTAssertEqual(page(isOut: true, isTrying: true).model?.retry?.isTrying, true)
    }
}
