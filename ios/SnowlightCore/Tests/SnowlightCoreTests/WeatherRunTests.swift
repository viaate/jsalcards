import Foundation
import XCTest
@testable import SnowlightCore

/// The reads of the weather outside (State/WeatherRun.swift), in the world of LiveRunTests: when each file is asked for,
/// that no page waits for it, and that one that cannot be had changes nothing.
final class WeatherRunTests: XCTestCase {
    private typealias World = LiveRunTests.World
    private typealias Reply = LiveRunTests.Reply
    private typealias Object = LiveRunTests.Object
    private let fixtures = RunFiles()

    /// The weather for the six schools of the runs' directory, made at `at`.
    private func now(_ at: String = "2027-01-12T11:45:00Z", snow: String? = "2027-01-12T11:50:00Z", generated: String = "2027-01-12T11:50:30Z", degrees: UInt8 = 128) -> Data {
        return fixtures.bytes([
            "schema_version": 1, "generated_at": generated, "directory": LiveRunTests.edition, "at": at,
            "temp": Data(repeating: degrees, count: 6).base64EncodedString(), "snow_at": snow ?? NSNull(), "snow": snow == nil ? "" : Data([0b10]).base64EncodedString(),
        ] as Object)
    }

    private func bus() -> Data {
        return fixtures.bytes([
            "schema_version": 1, "generated_at": "2027-01-12T11:50:30Z", "directory": LiveRunTests.edition, "run_at": "2027-01-12T11:00:00Z",
            "days": [["day": "2027-01-13", "temp": Data(repeating: 119, count: 6).base64EncodedString()]],
        ] as Object)
    }

    private func world() throws -> World {
        let world = try fixtures.closedWorld()
        world.replies["weather now"] = Reply(says: .file(now()))
        world.replies["bus hour"] = Reply(says: .file(bus()))
        return world
    }

    private func opened(_ world: World) throws {
        world.run.show(try fixtures.school("000000000002"))
        world.run.front(true)
    }

    private func reads(_ world: World, _ name: String) -> [Int64] {
        return world.weather.filter { $0.name == name }.map { $0.at }
    }

    func testReadInFrontAndEveryFiveMinutesAfter() throws {
        let world = try self.world()
        world.run.show(try fixtures.school("000000000002"))
        world.run(until: 60_000)
        XCTAssertEqual(world.weather.count, 0, "not before the app is in front")
        world.run.front(true)
        world.run(until: 60_000 + 700_000)
        XCTAssertEqual(reads(world, "weather now"), [60_000, 360_000, 660_000])
        XCTAssertEqual(world.step.model?.posted?.weather?.value.drawnString, "28\u{B0}")
        XCTAssertEqual(world.step.model?.posted?.weather?.title.drawnString, "Snow outside")
    }

    /// The chance's file is asked for once a chance is shown, and not on a page without one.
    func testTheBusHourOnlyWithAChance() throws {
        let world = try self.world()
        try opened(world)
        world.run(until: 299)
        XCTAssertNil(world.step.model?.chance)
        XCTAssertEqual(reads(world, "bus hour"), [])
        world.run(until: 1_000)
        XCTAssertNotNil(world.step.model?.chance)
        XCTAssertEqual(reads(world, "bus hour").count, 1)
        let calm = try self.world()
        calm.replies["predictions"] = Reply(says: .nothing)
        try opened(calm)
        calm.run(until: 60_000)
        XCTAssertEqual(reads(calm, "bus hour"), [])
        // The page of another school that shows one asks for it too, and is then told of it.
        XCTAssertTrue(calm.run.chance(onPage: true))
        XCTAssertFalse(calm.run.chance(onPage: true))
        calm.run(until: 61_000)
        XCTAssertEqual(reads(calm, "bus hour"), [60_000])
        XCTAssertNotNil(calm.run.outside.busHour)
        XCTAssertFalse(calm.run.chance(onPage: false))
        calm.run(until: 700_000)
        XCTAssertEqual(reads(calm, "bus hour"), [60_000])
    }

    /// A weather file that hangs, fails, is a web page or does not read: the day stands at the same moment, word for word.
    func testNoPageWaitsForIt() throws {
        let plain = try fixtures.closedWorld()
        try opened(plain)
        plain.run(until: 5_000)
        plain.sleep(5_000 - plain.now, forward: true)
        plain.look()
        for says in [Reply.Says.never, .nothing, .page, .error(404), .error(503), .tooMany, .file(Data("{}".utf8)), .stalls, .half] {
            let world = try self.world()
            world.replies["weather now"] = Reply(says: says)
            world.replies["bus hour"] = Reply(says: says)
            var closed: Int64?
            world.watch = { world in
                if closed == nil, world.step.model?.posted != nil {
                    closed = world.now
                }
            }
            try opened(world)
            world.run(until: 5_000)
            XCTAssertEqual(closed, 300)
            world.sleep(5_000 - world.now, forward: true)
            world.look()
            XCTAssertEqual(world.step.model, plain.step.model, "\(says)")
            XCTAssertEqual(world.cantReach, 0)
            XCTAssertEqual(world.asked.map { $0.name }, plain.asked.map { $0.name })
        }
    }

    /// None had: 1, 2, 4, 8 and 16 s after, then every five minutes. A host that says it has none, or too many, has answered.
    func testTheTriesAfterOneThatBroughtNothing() throws {
        let world = try self.world()
        world.replies["weather now"] = Reply(after: 0, says: .nothing)
        try opened(world)
        world.run(until: 400_000)
        XCTAssertEqual(reads(world, "weather now"), [0, 1_000, 3_000, 7_000, 15_000, 31_000, 331_000])
        for says in [Reply.Says.error(404), .file(Data("{}".utf8))] {
            let other = try self.world()
            other.replies["weather now"] = Reply(after: 0, says: says)
            try opened(other)
            other.run(until: 400_000)
            XCTAssertEqual(reads(other, "weather now"), [0, 300_000], "\(says)")
        }
        let busy = try self.world()
        busy.replies["weather now"] = Reply(after: 0, says: .tooMany)
        try opened(busy)
        busy.run(until: 1_000_000)
        XCTAssertEqual(reads(busy, "weather now"), [0, 600_000])
    }

    /// Back in front it is read at once, unless the host answered within the last minute.
    func testBackInFront() throws {
        let world = try self.world()
        try opened(world)
        world.run(until: 10_000)
        world.run.front(false)
        world.look()
        world.sleep(30_000, forward: true)
        world.run.front(true)
        world.run(until: 45_000)
        XCTAssertEqual(reads(world, "weather now"), [0])
        world.run.front(false)
        world.look()
        world.sleep(60_000, forward: false)
        world.run.front(true)
        let back = world.now
        world.run(until: back + 1_000)
        XCTAssertEqual(reads(world, "weather now"), [0, back])
    }

    /// The tag of the file held goes with the next read, and "not changed" leaves what is said.
    func testTheTagGoesBack() throws {
        let world = try self.world()
        world.tags["weather now"] = Data("\"w\"".utf8)
        try opened(world)
        world.run(until: 1_000)
        world.replies["weather now"] = Reply(says: .unchanged)
        world.run(until: 301_000)
        XCTAssertEqual(world.tagged.filter { $0.name == "weather now" }.map { $0.at }, [300_000])
        XCTAssertEqual(world.step.model?.posted?.weather?.value.drawnString, "28\u{B0}")
    }

    /// Too old, it goes with no error: the snow after an hour, the temperature after 100 minutes, also with a wall clock set back.
    func testWhatIsTooOldGoes() throws {
        for isSetBack in [false, true] {
            let world = try self.world()
            try opened(world)
            world.run(until: 1_000)
            world.replies["weather now"] = Reply(says: .unchanged)
            if isSetBack {
                world.wallFrom -= 30 * minuteMs
            }
            // Read at 11:55; the snow is of 11:50 and the temperature of 11:45.
            world.run(until: 54 * minuteMs)
            XCTAssertEqual(world.step.model?.posted?.weather?.kind, .snow)
            world.run(until: 55 * minuteMs + 1_000)
            XCTAssertEqual(world.step.model?.posted?.weather?.kind, .mild)
            world.run(until: 90 * minuteMs + 1_000)
            XCTAssertNil(world.run.outside.now)
            XCTAssertNotEqual(world.step.model?.posted?.weather?.kind, .mild)
            XCTAssertEqual(world.step.model?.posted?.status, .closed)
            XCTAssertEqual(world.cantReach, 0)
        }
    }

    /// An older file is not taken for the one held.
    func testAnOlderFileIsNotTaken() throws {
        let world = try self.world()
        try opened(world)
        world.run(until: 1_000)
        world.replies["weather now"] = Reply(says: .file(now(generated: "2027-01-12T11:40:00Z", degrees: 150)))
        world.run(until: 301_000)
        XCTAssertEqual(world.step.model?.posted?.weather?.value.drawnString, "28\u{B0}")
        XCTAssertEqual(world.stands["weather now"], false)
        world.replies["weather now"] = Reply(says: .file(now(generated: "2027-01-12T11:55:30Z", degrees: 150)))
        world.run(until: 601_000)
        XCTAssertEqual(world.step.model?.posted?.weather?.value.drawnString, "50\u{B0}")
    }

    /// Half as often in Low Data Mode; none with no school, but for a school's page over the country's map.
    func testWhereAndHowOften() throws {
        let slow = try self.world()
        slow.run.saves(true)
        try opened(slow)
        slow.run(until: 650_000)
        XCTAssertEqual(reads(slow, "weather now"), [0, 600_000])
        let country = try self.world()
        country.run.front(true)
        country.country(true)
        country.run(until: 60_000)
        XCTAssertEqual(country.weather.count, 0)
        country.country(true, page: true)
        country.run(until: 61_000)
        XCTAssertEqual(reads(country, "weather now"), [60_000])
        XCTAssertNotNil(country.run.outside.now)
    }

    /// A widget and a card in Messages read neither file, and what a widget says is the same with them.
    func testNoWidgetReadsThem() throws {
        for reader in [LiveReader.widget, .card] {
            let world = try self.world()
            world.run = RootedRun(pair: LiveRootPair.built, for: reader)
            try opened(world)
            world.run(until: 400_000)
            XCTAssertEqual(world.weather.count, 0)
        }
        let world = try self.world()
        try opened(world)
        world.run(until: 5_000)
        let plain = try fixtures.closedWorld()
        try opened(plain)
        plain.run(until: 5_000)
        XCTAssertNotNil(world.run.outside.now)
        let school = try fixtures.school("000000000002")
        XCTAssertEqual(
            world.run.glance(of: school, online: true, at: world.moment, zone: world.zone),
            plain.run.glance(of: school, online: true, at: plain.moment, zone: plain.zone)
        )
    }

    /// How a read of the weather goes is remembered for neither root: with the live host blocked and only the weather
    /// missing at the second, the closings go on from there.
    func testItNeverTurnsTheOtherReadsToAnotherRoot() throws {
        let world = try self.world()
        world.run = RootedRun(pair: LiveRootPair.built)
        for (name, reply) in world.replies where ["closings", "predictions", "season"].contains(name) {
            world.second[name] = reply
        }
        for name in ["closings", "predictions", "season", "weather now", "bus hour"] {
            world.replies[name] = Reply(after: 40, says: .nothing)
        }
        try opened(world)
        world.run(until: 420_000)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(world.times("closings"), [0], "the blocked host is not gone back to")
        XCTAssertEqual(world.times("second closings"), [40, 240_000])
        XCTAssertTrue(world.weather.contains { $0.name == "second weather now" })
    }
}
