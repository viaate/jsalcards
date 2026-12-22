import Foundation
import XCTest
@testable import SnowlightCore

/// The run of My School's reads (route steps 7 and 11, State/LiveRun.swift), on a fake clock
/// and a fake network: what is read and when, what an answer changes, what the screen shows and
/// when it looks again. Every file is a made-up one, read from bytes by the reads' own readers.
final class LiveRunTests: XCTestCase {
    typealias Object = [String: Any]

    // The made-up files -------------------------------------------------------------------------

    private static let edition: Object = ["generated_on": "2026-09-24", "schools": 6, "districts": 2]
    private static let nextEdition: Object = ["generated_on": "2026-12-01", "schools": 6, "districts": 2]
    static let newYork = Data("America/New_York".utf8)
    /// 2027-01-12T11:55:00Z: 6:55 AM in New York, 5:55 AM in Chicago.
    static let start: Int64 = parseInstant("2027-01-12T11:55:00Z") ?? 0

    private func tour(_ name: String, _ part: String) throws -> Object {
        let file = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("tour/\(name).json")) as? Object)
        return try XCTUnwrap(file[part] as? Object)
    }

    private func bytes(_ file: Object) -> Data {
        return (try? JSONSerialization.data(withJSONObject: file)) ?? Data()
    }

    /// The site's list for a directory.
    private func list(_ edition: Object = edition) -> Data {
        return bytes(["schema_version": 1, "directory": edition, "files": ["schools/details/index.json": "schools/details/index.0123456789.json"]])
    }

    private func index(_ edition: Object = edition) -> Data {
        return bytes(["schema_version": 1, "directory": edition, "shards": 1, "first_ids": ["000000000001"], "files": ["0.0123456789.json"]])
    }

    /// The shard of the first `count` schools: each closed or not by the closings file's places.
    private func shard(_ edition: Object = edition, ids: [String] = ["000000000001", "000000000002"]) -> Data {
        let names = ["000000000001": "Synthetic Elementary School A", "000000000002": "Synthetic Middle School B"]
        let rows: [[Any]] = ids.map { id in
            [id, names[id] ?? "Synthetic Academy D", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA", NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any]()]
        }
        let shown: [[Any]] = ids.map { [names[$0] ?? "Synthetic Academy D", "Synthetic District One"] }
        return bytes(["schema_version": 1, "directory": edition, "first": 0, "rows": rows, "shown": shown])
    }

    // The world the run is driven in ------------------------------------------------------------

    // Also the world WholePathTests runs in.

    /// What the fake network says to a read: after how long, and with what.
    struct Reply {
        var after: Int64 = 100
        var says: Says = .nothing

        enum Says {
            case file(Data)
            /// The file, made a minute before it is asked for.
            case fresh(Object)
            case unchanged
            case tooMany
            /// The read fails.
            case nothing
            /// No answer ever comes.
            case never
        }
    }

    /// A run with its clock, its network and a note of every read it asked for.
    final class World {
        var run = LiveRun()
        /// The clock that only moves forward, from 0, and how far the wall clock is from it.
        private(set) var now: Int64 = 0
        var wallFrom = LiveRunTests.start
        /// The network's answers by the read's name (`name(of:)`).
        var replies: [String: Reply] = [:]
        /// Every read asked for: its name and when.
        private(set) var asked: [(name: String, at: Int64)] = []
        private(set) var step = LiveStep(asks: [], model: nil, wake: nil)
        /// The answers on their way.
        private var coming: [(at: Int64, ask: LiveAsk, end: LiveEnd)] = []
        /// What `ended` said of each file's last answer.
        private(set) var stands: [String: Bool] = [:]
        private(set) var steps = 0
        /// How many steps' screens said the data cannot be reached.
        private(set) var cantReach = 0

        var moment: LiveMoment {
            return LiveMoment(wall: wallFrom + now, monotonic: now)
        }

        static func name(of ask: LiveAsk) -> String {
            switch ask.part {
            case .live(.closings):
                return "closings"
            case .live(.predictions):
                return "predictions"
            case .live(.season):
                return "season"
            case .list:
                return ask.source == LiveSource.files(again: true) ? "list again" : "list"
            case .index:
                return "index"
            case .shard(let id):
                return "shard " + id
            }
        }

        /// An instant as the files write one.
        static func instant(_ ms: Int64) -> String {
            let seconds = (ms % 86_400_000) / 1000
            let parts = [seconds / 3600, (seconds / 60) % 60, seconds % 60].map { $0 < 10 ? "0\($0)" : "\($0)" }
            return "\(isoDay(ms) ?? "")T\(parts.joined(separator: ":"))Z"
        }

        /// The times each read of a name was asked for.
        func times(_ name: String) -> [Int64] {
            return asked.filter { $0.name == name }.map { $0.at }
        }

        func look() {
            steps += 1
            step = run.step(at: moment, zone: LiveRunTests.newYork)
            if case .cantReach = step.model?.lead {
                cantReach += 1
            }
            for ask in step.asks {
                let name = World.name(of: ask)
                asked.append((name, now))
                let reply = replies[name] ?? replies[name.replacingOccurrences(of: " again", with: "")] ?? Reply()
                var end = LiveEnd.failed
                switch reply.says {
                case .file(let data):
                    end = ask.decode(data).map { LiveEnd.brought($0) } ?? LiveEnd.failed
                case .fresh(var object):
                    object["generated_at"] = World.instant(moment.wall - 60_000)
                    let data = (try? JSONSerialization.data(withJSONObject: object)) ?? Data()
                    end = ask.decode(data).map { LiveEnd.brought($0) } ?? LiveEnd.failed
                case .unchanged:
                    end = LiveEnd.unchanged
                case .tooMany:
                    end = LiveEnd.tooMany
                case .nothing:
                    break
                case .never:
                    continue
                }
                coming.append((now + reply.after, ask, end))
            }
            if let wake = step.wake {
                XCTAssertGreaterThan(wake, 0)
            }
        }

        /// Runs until `end` on the forward clock, stepping at each answer and each wake. The app
        /// asleep (`asleep`) runs nothing: only its clocks move.
        func run(until end: Int64) {
            look()
            while true {
                let answer = coming.map { $0.at }.min()
                let wake = step.wake.map { now + $0 }
                guard let next = [answer, wake].compactMap({ $0 }).min(), next <= end else {
                    break
                }
                now = max(now, next)
                for (at, ask, how) in coming.filter({ $0.at <= now }) {
                    _ = at
                    stands[World.name(of: ask)] = run.ended(ask, how, at: moment)
                }
                coming.removeAll { $0.at <= now }
                look()
                if steps > 5_000 {
                    XCTFail("the run spins")
                    return
                }
            }
            now = end
        }

        /// The clocks move and nothing runs: the app is suspended. `forward` false for a phone
        /// asleep, whose forward clock stands still too.
        func sleep(_ ms: Int64, forward: Bool) {
            if forward {
                now += ms
            } else {
                wallFrom += ms
            }
        }
    }

    /// A world where every file answers: Synthetic Middle School B closed today.
    private func closedWorld() throws -> World {
        let world = World()
        world.replies = [
            "closings": Reply(says: .file(bytes(try tour("tour-closed", "closings")))),
            "predictions": Reply(after: 300, says: .file(bytes(try tour("tour-chance", "predictions")))),
            "season": Reply(says: .file(bytes(try tour("tour-closed", "season")))),
            "list": Reply(says: .file(list())),
            "index": Reply(says: .file(index())),
            "shard 000000000001": Reply(says: .file(shard())),
            "shard 000000000002": Reply(says: .file(shard())),
        ]
        return world
    }

    private func school(_ id: String) throws -> HomeSchool {
        return try XCTUnwrap(HomeSchool.from(Data(id.utf8)))
    }

    private func isCantReach(_ model: MySchoolModel?) -> Bool {
        if case .cantReach = model?.lead {
            return true
        }
        return false
    }

    // The first reads ---------------------------------------------------------------------------

    func testNoSchoolReadsNothing() throws {
        let world = try closedWorld()
        world.run.front(true)
        world.run.online(true)
        world.run(until: 86_400_000)
        XCTAssertEqual(world.asked.count, 0)
        XCTAssertNil(world.step.model)
        XCTAssertNil(world.step.wake)
    }

    func testNothingIsReadUntilTheAppIsInFront() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run(until: 3_600_000)
        XCTAssertEqual(world.asked.count, 0)
        XCTAssertEqual(world.step.model?.lead, .loading)
        XCTAssertNil(world.step.wake)
    }

    func testTheFirstReadsAndTheirScreen() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.look()
        XCTAssertEqual(world.asked.map { $0.name }, ["closings", "predictions", "season", "list"])
        XCTAssertEqual(world.step.asks.map { $0.seconds }, [20, 60, 20, 20])
        XCTAssertEqual(world.step.model?.lead, .loading)
        let read = try closedWorld()
        read.run.show(try school("000000000002"))
        read.run.front(true)
        read.run(until: 299)
        XCTAssertEqual(read.asked.map { $0.name }, ["closings", "predictions", "season", "list", "index", "shard 000000000002"])
        XCTAssertEqual(read.step.model?.lead, .loading, "the predictions file is on its way")
        read.run(until: 300)
        XCTAssertEqual(read.step.model?.posted?.status, .closed)
        XCTAssertEqual(read.step.model?.header?.name?.drawnString, "Synthetic Middle School B")
        XCTAssertNotNil(read.step.model?.season)
        XCTAssertEqual(read.run.record?.index, 1)
        XCTAssertNotNil(read.run.closings)
        XCTAssertNotNil(read.run.predictions)
        XCTAssertNotNil(read.run.season)
        XCTAssertFalse(read.run.schoolGone)
        // And from then at the site's pace: the closings file each minute, the predictions file
        // each five, the season file each ten, the record not again.
        for name in ["closings", "predictions", "season"] {
            read.replies[name] = Reply(says: .unchanged)
        }
        read.run(until: 600_000)
        XCTAssertEqual(read.times("closings"), (0...10).map { $0 * 60_000 })
        XCTAssertEqual(read.times("predictions"), [0, 300_000, 600_000])
        XCTAssertEqual(read.times("season"), [0, 600_000])
        XCTAssertEqual(read.times("list").count + read.times("list again").count, 1)
        XCTAssertEqual(read.step.model?.posted?.status, .closed)
    }

    /// The site has no files.json yet (or is out of reach): the screen says it cannot reach its
    /// data once the first reads have ended, the tries go on 1, 2, 4, 8, 16 and then 30 s apart,
    /// and the day shows as soon as one brings the record.
    func testAMissingListReadsAsOutOfReachAndIsTriedAgain() throws {
        let world = try closedWorld()
        world.replies["list"] = Reply(after: 0, says: .nothing)
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 250)
        XCTAssertEqual(world.step.model?.lead, .loading, "the predictions file is still on its way")
        world.run(until: 120_000)
        XCTAssertEqual(world.times("list"), [0])
        XCTAssertEqual(world.times("list again"), [1_000, 3_000, 7_000, 15_000, 31_000, 61_000, 91_000])
        XCTAssertTrue(isCantReach(world.step.model))
        XCTAssertNil(world.step.model?.header)
        world.replies["list"] = Reply(says: .file(list()))
        world.run(until: 122_000)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
    }

    /// A live file whose first read brings nothing is read again 1, 2, 4, 8 and 16 s after each
    /// answer, then at its own pace.
    func testAFirstReadThatFailsIsReadAgainSoon() throws {
        for says in [Reply.Says.nothing, .tooMany, .file(Data("{\"schema_version\": 1, \"gen".utf8)), .unchanged] {
            let world = try closedWorld()
            world.replies["closings"] = Reply(after: 0, says: says)
            world.replies["predictions"] = Reply(after: 0, says: .nothing)
            world.run.show(try school("000000000002"))
            world.run.front(true)
            world.run(until: 40_000)
            XCTAssertEqual(world.times("closings"), [0, 1_000, 3_000, 7_000, 15_000, 31_000], "\(says)")
            XCTAssertEqual(world.times("predictions"), [0, 1_000, 3_000, 7_000, 15_000, 31_000])
            XCTAssertTrue(isCantReach(world.step.model))
            XCTAssertEqual(world.stands["closings"], false)
            world.replies["closings"] = Reply(says: .file(bytes(try tour("tour-closed", "closings"))))
            world.run(until: 31_000 + 360_000 + 1_000)
            // The next read is a minute after the last began, or later after a run of "too many".
            if case .tooMany = says {
                XCTAssertGreaterThan(world.times("closings")[6], 91_000)
            } else {
                XCTAssertEqual(world.times("closings")[6], 91_000)
            }
            XCTAssertEqual(world.step.model?.posted?.status, .closed)
            XCTAssertEqual(world.stands["closings"], true)
        }
    }

    /// A read that never answers is given up at its timeout, and the next is asked for.
    func testAReadThatNeverAnswersIsGivenUp() throws {
        let world = try closedWorld()
        for name in ["closings", "predictions", "list"] {
            world.replies[name] = Reply(says: .never)
        }
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 59_999)
        XCTAssertEqual(world.times("closings"), [0, 21_000, 43_000])
        XCTAssertEqual(world.times("list") + world.times("list again"), [0, 21_000, 43_000])
        XCTAssertEqual(world.times("predictions"), [0])
        XCTAssertEqual(world.step.model?.lead, .loading)
        world.run(until: 60_000)
        XCTAssertTrue(isCantReach(world.step.model), "the predictions file's minute is up")
    }

    // The clock ---------------------------------------------------------------------------------

    /// 3:30 PM on the school's clock: with every read saying nothing has changed, the day the
    /// screen shows turns by the clock alone, within the site's own slack of it.
    func testTheDayTurnsAtHalfPastThreeByTheClockAlone() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 1_000)
        world.replies["closings"] = Reply(says: .unchanged)
        world.replies["predictions"] = Reply(says: .fresh(try tour("tour-chance", "predictions")))
        // 3:30 PM in Chicago, the zone the predictions file gives its district.
        let turn = try XCTUnwrap(parseInstant("2027-01-12T21:30:00Z")) - LiveRunTests.start
        // From 7:30 AM on, the only turn left before 3:30 PM is that one.
        world.run(until: turn - 1)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        world.run(until: turn + 250)
        XCTAssertNil(world.step.model?.posted, "Tuesday is over for the screen")
        XCTAssertEqual(world.step.model?.chance?.day, "2027-01-13")
        XCTAssertEqual(world.step.model?.lead, .chance)
    }

    /// The morning's turn: the chance of a day under way gives way to the next day's by the
    /// clock alone, at a change the model itself told. The update line under the chance has
    /// changes of its own before it (the file stops being called live).
    func testTheChanceTurnsInTheMorningByTheClockAlone() throws {
        let world = try closedWorld()
        world.replies["closings"] = Reply(says: .file(bytes(try tour("tour-chance", "closings"))))
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 1_000)
        XCTAssertEqual(world.step.model?.chance?.day, "2027-01-12")
        world.replies["closings"] = Reply(says: .unchanged)
        world.replies["predictions"] = Reply(says: .fresh(try tour("tour-chance", "predictions")))
        let latest = try XCTUnwrap(parseInstant("2027-01-12T13:30:00Z"))
        while world.step.model?.chance?.day == "2027-01-12" {
            let change = try XCTUnwrap(world.step.model?.nextChange)
            guard change <= latest else {
                XCTFail("the chance turns at 7:30 AM in Chicago at the latest")
                break
            }
            world.run(until: change - LiveRunTests.start - 1)
            XCTAssertEqual(world.step.model?.chance?.day, "2027-01-12")
            world.run(until: change - LiveRunTests.start + 250)
        }
        XCTAssertEqual(world.step.model?.chance?.day, "2027-01-13")
    }

    /// The phone's clock set back an hour holds no read off; one put ahead makes them due.
    func testAClockChangeHoldsNoReadOff() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 30_000)
        world.wallFrom -= 3_600_000
        world.run(until: 200_000)
        XCTAssertEqual(world.times("closings"), [0, 60_000, 120_000, 180_000])
        world.wallFrom += 7_200_000
        world.look()
        XCTAssertEqual(world.times("closings").last, 200_000)
        XCTAssertEqual(world.times("predictions").last, 200_000)
    }

    // Going away and coming back ------------------------------------------------------------------

    /// A night in the background: nothing is read meanwhile, whichever clock slept; on the return every file is
    /// due, a read that was on its way is given up, last night's file is not called live and
    /// yesterday's closing is not said of today.
    func testANightInTheBackground() throws {
        for forward in [true, false] {
            let world = try closedWorld()
            world.wallFrom = try XCTUnwrap(parseInstant("2027-01-12T20:00:00Z"))
            world.run.show(try school("000000000002"))
            world.run.front(true)
            world.run(until: 59_999)
            XCTAssertEqual(world.step.model?.posted?.status, .closed)
            world.replies["closings"] = Reply(says: .never)
            world.run(until: 60_000)
            XCTAssertEqual(world.times("closings"), [0, 60_000])
            world.run.front(false)
            world.look()
            XCTAssertNil(world.step.wake)
            XCTAssertEqual(world.asked.count, 7)
            // To 7 AM in New York the next morning.
            world.sleep(16 * 3_600_000, forward: forward)
            world.replies["closings"] = Reply(after: 500, says: .unchanged)
            world.run.front(true)
            world.look()
            XCTAssertEqual(world.asked.suffix(3).map { $0.name }, ["closings", "predictions", "season"])
            XCTAssertNil(world.step.model?.posted, "Tuesday's closing is not Wednesday's")
            XCTAssertNotEqual(world.step.model?.lead, .loading, "what was read before is shown meanwhile")
            let back = world.now
            world.run(until: back + 61_000)
            XCTAssertEqual(world.times("closings").suffix(2), [back, back + 60_000])
            XCTAssertFalse(world.step.model.map { shownTexts(in: $0).contains { $0.drawnString.hasPrefix("Live") } } ?? true)
        }
    }

    /// A glance away of a few seconds reads nothing more.
    func testAShortTimeAwayReadsNothingMore() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 10_000)
        let before = world.asked.count
        world.run.front(false)
        world.sleep(5_000, forward: true)
        world.run.front(true)
        world.run(until: 59_999)
        XCTAssertEqual(world.asked.count, before)
        world.run(until: 60_000)
        XCTAssertEqual(world.times("closings"), [0, 60_000])
    }

    /// Opened and put away before anything came: the reads cut off while the app was away, ended
    /// by the system or only past their time, are no tries. Back in front everything is asked for
    /// at once, the screen shows what is coming, and never that the data cannot be reached.
    func testReadsCutOffWhileTheAppWasAwayStartOver() throws {
        for (says, forward) in [(Reply.Says.nothing, true), (.nothing, false), (.never, true), (.never, false)] {
            // The live files on their way with the list, the index, or the shard of the record.
            for (left, part) in [(50, "list again"), (150, "list again"), (250, "list again")] as [(Int64, String)] {
                let world = try closedWorld()
                let whole = world.replies
                for name in ["closings", "predictions", "season"] {
                    world.replies[name] = Reply(after: 400, says: says)
                }
                for (name, began) in [("list", 0), ("index", 100), ("shard 000000000002", 200)] as [(String, Int64)] where began <= left && left < began + 100 {
                    world.replies[name] = Reply(after: 400, says: says)
                }
                world.run.show(try school("000000000002"))
                world.run.front(true)
                world.run(until: left)
                world.run.front(false)
                // Awake a moment more, in which the system ends what it ends; then asleep.
                world.run(until: 1_000)
                world.sleep(3_600_000, forward: forward)
                world.replies = whole
                let before = world.asked.count
                world.run.front(true)
                world.look()
                XCTAssertEqual(world.asked.dropFirst(before).map { $0.name }, ["closings", "predictions", "season", part], "\(says) \(left)")
                XCTAssertEqual(world.step.model?.lead, .loading)
                world.run(until: world.now + 1_000)
                XCTAssertEqual(world.step.model?.posted?.status, .closed)
                XCTAssertEqual(world.cantReach, 0)
            }
        }
        // One cut off is let start over once: back in front with no network, the next failure counts.
        let world = try closedWorld()
        world.replies = [:]
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.look()
        world.run.front(false)
        world.run.front(true)
        world.run(until: 99)
        XCTAssertEqual(world.asked.count, 4, "nothing is asked for twice while its read is on its way")
        world.run(until: 100)
        XCTAssertEqual(world.asked.dropFirst(4).map { $0.name }, ["closings", "predictions", "season", "list again"])
        XCTAssertEqual(world.step.model?.lead, .loading)
        world.run(until: 200)
        XCTAssertTrue(isCantReach(world.step.model))
        world.run(until: 1_199)
        XCTAssertEqual(world.asked.count, 8)
    }

    /// The phone back online while the first list is on its way: that read may hang on the lost
    /// connection, so another is asked for that does not wait for it.
    func testBackOnlineTheListIsNotWaitedForOnTheLostConnection() throws {
        let world = try closedWorld()
        world.replies["list"] = Reply(says: .never)
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 500)
        world.run.online(false)
        world.run(until: 1_000)
        XCTAssertEqual(world.times("list"), [0])
        world.replies["list"] = Reply(says: .file(list()))
        world.run.online(true)
        world.run(until: 1_300)
        XCTAssertEqual(world.times("list again"), [1_000])
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(world.cantReach, 0)
    }

    /// Opened with no network: the screen cannot reach its data and says so, and the moment the
    /// phone is online again everything is read; the same when the person comes back to the app.
    func testComingBackOnlineReadsWhatWasNeverHadAtOnce() throws {
        for way in ["online", "front"] {
            let world = try closedWorld()
            let whole = world.replies
            world.replies = [:]
            world.run.online(false)
            world.run.show(try school("000000000002"))
            world.run.front(true)
            world.run(until: 100_000)
            XCTAssertTrue(isCantReach(world.step.model))
            world.replies = whole
            let before = world.asked.count
            if way == "online" {
                world.run.online(true)
            } else {
                world.run.front(false)
                world.run.front(true)
            }
            world.look()
            XCTAssertEqual(world.asked.dropFirst(before).map { $0.name }, ["closings", "predictions", "season", "list again"], way)
            world.run(until: 101_000)
            XCTAssertEqual(world.step.model?.posted?.status, .closed, way)
        }
    }

    /// Offline with a file held: it stays, the update line says so, and coming back online reads
    /// the closings file at once.
    func testOfflineKeepsWhatWasRead() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 10_000)
        XCTAssertEqual(world.step.model?.update?.drawnString.hasPrefix("Live"), true)
        world.run.online(false)
        for name in ["closings", "predictions", "season"] {
            world.replies[name] = Reply(says: .nothing)
        }
        world.run(until: 130_000)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(world.step.model?.update?.drawnString.hasPrefix("Offline"), true)
        XCTAssertEqual(world.times("closings"), [0, 60_000, 120_000], "a file held is read at its own pace, not sooner")
        world.run.online(true)
        world.look()
        XCTAssertEqual(world.times("closings").last, 130_000)
        XCTAssertEqual(world.times("predictions"), [0], "the predictions file keeps its pace")
    }

    // Another school ----------------------------------------------------------------------------

    /// The school changed while the first one's shard is on its way: its late record changes
    /// nothing, the second school's shard is read at once, and no file is read twice for it.
    func testALateAnswerForTheSchoolBeforeChangesNothing() throws {
        let world = try closedWorld()
        world.replies["shard 000000000002"] = Reply(after: 5_000, says: .file(shard()))
        world.replies["shard 000000000001"] = Reply(after: 2_000, says: .file(shard()))
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 1_000)
        XCTAssertEqual(world.step.model?.lead, .loading)
        world.run.show(try school("000000000001"))
        world.look()
        XCTAssertEqual(world.asked.last?.name, "shard 000000000001")
        world.run(until: 3_000)
        XCTAssertEqual(world.run.record?.id, "000000000001")
        XCTAssertEqual(world.step.model?.header?.name?.drawnString, "Synthetic Elementary School A")
        world.run(until: 10_000)
        XCTAssertEqual(world.run.record?.id, "000000000001", "the late record is another school's")
        XCTAssertEqual(world.times("list"), [0])
        XCTAssertEqual(world.times("index").count, 1)
        XCTAssertEqual(world.times("closings"), [0])
        // And back: its shard again, the live files not.
        world.run.show(try school("000000000002"))
        world.look()
        XCTAssertEqual(world.step.model?.lead, .loading, "nothing of the school before is shown as this one's")
        world.run(until: 15_100)
        XCTAssertEqual(world.step.model?.header?.name?.drawnString, "Synthetic Middle School B")
        // No school: nothing shown, nothing read.
        world.run.show(nil)
        let before = world.asked.count
        world.run(until: 700_000)
        XCTAssertNil(world.step.model)
        XCTAssertEqual(world.asked.count, before)
    }

    /// The directory has no school with the id: the screen says no more than that it cannot
    /// reach its data, `schoolGone` says why, and it is looked for again ten minutes on.
    func testASchoolTheDirectoryDoesNotHave() throws {
        let world = try closedWorld()
        world.replies["shard 000000000003"] = Reply(says: .file(shard()))
        world.run.show(try school("000000000003"))
        world.run.front(true)
        world.run(until: 599_000)
        XCTAssertTrue(world.run.schoolGone)
        XCTAssertTrue(isCantReach(world.step.model))
        XCTAssertEqual(world.times("list again"), [])
        world.replies["shard 000000000003"] = Reply(says: .file(shard(ids: ["000000000001", "000000000002", "000000000003"])))
        world.run(until: 601_000)
        XCTAssertEqual(world.times("list again").count, 1)
        XCTAssertFalse(world.run.schoolGone)
        XCTAssertEqual(world.run.record?.index, 2)
        // An id before every shard's first is none either, with no shard read for it.
        let before = try closedWorld()
        before.run.show(try school("000000000000"))
        before.run.front(true)
        before.run(until: 1_000)
        XCTAssertTrue(before.run.schoolGone)
        XCTAssertTrue(isCantReach(before.step.model))
        XCTAssertFalse(before.asked.contains { $0.name.hasPrefix("shard") })
    }

    // An edition change -------------------------------------------------------------------------

    /// The closings file comes from a new directory: it says nothing of the school (never that
    /// nothing is posted), the list and the record are read again at once, and the day shows by
    /// the new record.
    func testAnEditionChangeReadsTheListAndTheRecordAgain() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 30_000)
        var next = try tour("tour-closed", "closings")
        next["generated_at"] = "2027-01-12T11:55:40Z"
        next["directory"] = LiveRunTests.nextEdition
        world.replies["closings"] = Reply(says: .file(bytes(next)))
        // In the new edition the school stands first: a place of the old one is another school's.
        world.replies["list"] = Reply(says: .file(list(LiveRunTests.nextEdition)))
        world.replies["index"] = Reply(says: .file(index(LiveRunTests.nextEdition)))
        world.replies["shard 000000000002"] = Reply(after: 1_000, says: .file(shard(LiveRunTests.nextEdition, ids: ["000000000002"])))
        world.run(until: 60_100)
        XCTAssertEqual(world.times("list again"), [60_100])
        XCTAssertNil(world.step.model?.posted)
        XCTAssertNotEqual(world.step.model?.lead, .loading)
        world.run(until: 61_400)
        XCTAssertEqual(world.run.record?.index, 0)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        // The predictions file is still of the old directory: one look more at once, which finds
        // the record's own edition, then less and less often.
        world.run(until: 280_000)
        XCTAssertEqual(world.times("list again").count, 4)
        XCTAssertEqual(world.times("index").count, 2)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
    }

    /// While the site still serves the old directory, the list is read again a minute later and
    /// then twice as long each time, at most every ten minutes; what is held stays.
    func testTheSiteStillOnTheOldEdition() throws {
        let world = try closedWorld()
        var next = try tour("tour-closed", "closings")
        next["directory"] = LiveRunTests.nextEdition
        world.replies["closings"] = Reply(after: 0, says: .file(bytes(next)))
        for name in ["list", "index", "shard 000000000002"] {
            world.replies[name]?.after = 0
        }
        world.replies["predictions"] = Reply(after: 0, says: .fresh(try tour("tour-chance", "predictions")))
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 3_600_000)
        XCTAssertEqual(world.times("list again"), [0, 60_000, 180_000, 420_000, 900_000, 1_500_000, 2_100_000, 2_700_000, 3_300_000])
        XCTAssertNotNil(world.run.record)
        XCTAssertNil(world.step.model?.posted)
        // The closings file says nothing of its place; the predictions file is of its own
        // directory, so the chance leads.
        XCTAssertEqual(world.step.model?.lead, .chance)
    }

    /// Two servers of the site, one behind the other, answer in turn while the live files are of
    /// both editions: the list is read less and less often all the same, never in a loop.
    func testTwoEditionsServedInTurnAreNotReadInALoop() throws {
        let world = try closedWorld()
        var next = try tour("tour-closed", "closings")
        next["directory"] = LiveRunTests.nextEdition
        world.replies["closings"] = Reply(after: 0, says: .file(bytes(next)))
        world.run.show(try school("000000000002"))
        world.run.front(true)
        var edition = LiveRunTests.edition
        for minute: Int64 in 1...600 {
            edition = minute % 2 == 0 ? LiveRunTests.edition : LiveRunTests.nextEdition
            world.replies["list"] = Reply(after: 10, says: .file(list(edition)))
            world.replies["index"] = Reply(after: 10, says: .file(index(edition)))
            world.replies["shard 000000000002"] = Reply(after: 10, says: .file(shard(edition)))
            world.run(until: minute * 6_000)
        }
        XCTAssertNotNil(world.run.record)
        XCTAssertLessThanOrEqual(world.times("list again").count, 14)
        XCTAssertGreaterThanOrEqual(world.times("list again").count, 6)
    }

    /// The three reads of the record must be of one directory: a deploy between two of them
    /// starts the try again from the list.
    func testADeployBetweenTheRecordsReads() throws {
        for part in ["index", "shard 000000000002"] {
            let world = try closedWorld()
            world.replies["index"]?.after = 0
            world.replies["list"]?.after = 0
            world.replies["shard 000000000002"]?.after = 0
            let good = world.replies[part]
            world.replies[part] = Reply(after: 0, says: .file(part == "index" ? index(LiveRunTests.nextEdition) : shard(LiveRunTests.nextEdition)))
            world.run.show(try school("000000000002"))
            world.run.front(true)
            world.run(until: 999)
            XCTAssertNil(world.run.record, part)
            XCTAssertTrue(isCantReach(world.step.model))
            world.replies[part] = good
            world.run(until: 1_000)
            XCTAssertEqual(world.times("list again"), [1_000])
            XCTAssertEqual(world.run.record?.index, 1)
        }
    }

    // What an answer changes ----------------------------------------------------------------------

    /// A file the host sends again under another tag is not taken, but its tag stands for the
    /// file held; an older copy's does not, and neither changes what is shown.
    func testWhichTagStands() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 1_000)
        XCTAssertEqual(world.stands["closings"], true)
        world.run(until: 61_000)
        XCTAssertEqual(world.stands["closings"], true, "the same file sent again")
        var older = try tour("tour-closed", "closings")
        older["generated_at"] = "2027-01-12T11:40:00Z"
        older["days"] = [Any]()
        world.replies["closings"] = Reply(says: .file(bytes(older)))
        world.run(until: 121_000)
        XCTAssertEqual(world.stands["closings"], false)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        world.replies["closings"] = Reply(says: .unchanged)
        world.run(until: 181_000)
        XCTAssertEqual(world.stands["closings"], false, "a 304 brings no tag")
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
    }

    /// Half a file is no file: what is held stays.
    func testHalfAFileChangesNothing() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 1_000)
        let whole = bytes(try tour("tour-closed", "closings"))
        world.replies["closings"] = Reply(says: .file(whole.prefix(whole.count / 2)))
        world.run(until: 130_000)
        XCTAssertEqual(world.times("closings"), [0, 60_000, 120_000])
        XCTAssertEqual(world.stands["closings"], false)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
    }

    /// An answer after its read was given up: a newer live file is still taken, and it does not
    /// move the pace of the read asked for since.
    func testALateLiveFileIsTakenWhenItIsNewer() throws {
        var run = LiveRun()
        run.show(try school("000000000002"))
        run.front(true)
        func at(_ ms: Int64) -> LiveMoment {
            return LiveMoment(wall: LiveRunTests.start + ms, monotonic: ms)
        }
        let first = try XCTUnwrap(run.step(at: at(0), zone: LiveRunTests.newYork).asks.first)
        XCTAssertEqual(first.source, LiveSource.live(.closings))
        _ = run.step(at: at(20_000), zone: LiveRunTests.newYork)
        let second = run.step(at: at(21_000), zone: LiveRunTests.newYork).asks
        XCTAssertTrue(second.contains { $0.source == LiveSource.live(.closings) })
        let brought = try XCTUnwrap(first.decode(bytes(try tour("tour-closed", "closings"))))
        XCTAssertTrue(run.ended(first, .brought(brought), at: at(21_500)))
        XCTAssertNotNil(run.closings)
        // The second read is still the one on its way: nothing more is asked for.
        XCTAssertFalse(run.step(at: at(21_600), zone: LiveRunTests.newYork).asks.contains { $0.source == LiveSource.live(.closings) })
        // Its own late failure takes nothing away.
        XCTAssertFalse(run.ended(first, .failed, at: at(22_000)))
        XCTAssertNotNil(run.closings)
    }
}
