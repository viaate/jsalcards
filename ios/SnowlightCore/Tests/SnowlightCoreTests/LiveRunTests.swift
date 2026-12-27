import Foundation
import XCTest
@testable import SnowlightCore

/// The run of My School's reads (route steps 7 and 11, State/LiveRun.swift), on a fake clock
/// and a fake network: what is read and when, what an answer changes, what the screen shows and
/// when it looks again. Every file is a made-up one, read from bytes by the reads' own readers.
final class LiveRunTests: XCTestCase {
    typealias Object = [String: Any]

    // The made-up files -------------------------------------------------------------------------

    static let edition: Object = ["generated_on": "2026-09-24", "schools": 6, "districts": 2]
    static let nextEdition: Object = ["generated_on": "2026-12-01", "schools": 6, "districts": 2]
    static let newYork = Data("America/New_York".utf8)
    /// 2027-01-12T11:55:00Z: 6:55 AM in New York, 5:55 AM in Chicago.
    static let start: Int64 = parseInstant("2027-01-12T11:55:00Z") ?? 0

    private let files = RunFiles()
    private var isOnline = true

    private func tour(_ name: String, _ part: String) throws -> Object {
        return try files.tour(name, part)
    }

    private func bytes(_ file: Object) -> Data {
        return files.bytes(file)
    }

    private func list(_ edition: Object = edition) -> Data {
        return files.list(edition)
    }

    private func index(_ edition: Object = edition) -> Data {
        return files.index(edition)
    }

    private func shard(_ edition: Object = edition, ids: [String] = ["000000000001", "000000000002"]) -> Data {
        return files.shard(edition, ids: ids)
    }

    // The world the run is driven in ------------------------------------------------------------

    // Also the world WholePathTests and RootedRunTests run in. The run is driven as the kit drives
    // it, through State/RootedRun.swift; here with the live host's root alone, where every read is
    // one request. RootedRunTests gives it both.

    /// What the fake network says to a read: after how long, and with what.
    struct Reply {
        var after: Int64 = 100
        /// When the host begins its answer, where that is before its end.
        var begins: Int64?
        var says: Says = .nothing
        /// The tag the host gives with it.
        var tag: Data?

        init(after: Int64 = 100, begins: Int64? = nil, says: Says = .nothing, tag: Data? = nil) {
            self.after = after
            self.begins = begins
            self.says = says
            self.tag = tag
        }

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
            /// A web page in the file's place: a captive portal's, or a filter's.
            case page
            /// A filter's own page, by an error.
            case blocked
            /// The live host's own error.
            case error(Int)
            /// The file begins to come, and the connection breaks.
            case half
            /// The file begins to come, and the rest of it never does.
            case stalls

            /// What the answer begins with, as the root at `place` sends it; nil for none.
            func head(at place: RootPlace) -> LiveHead? {
                let leave = place == .first ? Data("*".utf8) : nil
                switch self {
                case .file, .fresh, .half, .stalls:
                    return LiveHead(status: 200, type: Data("application/json; charset=utf-8".utf8), leave: leave)
                case .unchanged:
                    return LiveHead(status: 304, type: nil, leave: leave)
                case .tooMany:
                    return LiveHead(status: 429, type: nil, leave: leave)
                case .page:
                    return LiveHead(status: 200, type: Data("text/html".utf8), leave: nil)
                case .blocked:
                    return LiveHead(status: 403, type: Data("text/html".utf8), leave: nil)
                case .error(let status):
                    // The live host sends its page with it, the second root the status alone.
                    return LiveHead(status: status, type: place == .first ? Data("text/html".utf8) : nil, leave: leave)
                case .nothing, .never:
                    return nil
                }
            }
        }
    }

    /// The phone's copies, which outlive a run of the app (KeptRunTests), as the kit's one keeper of
    /// them does: each whole or not there at all.
    final class Phone {
        var files: [KeptItem: Data] = [:]
        /// How long the phone takes to read one, and to write one: a copy whose app is ended before it is
        /// written is not there.
        var opens: Int64 = 10
        var writes: Int64 = 0

        func read(_ item: KeptItem) -> KeptBrought? {
            guard let data = files[item] else {
                return nil
            }
            guard let brought = KeptCopy.open(data, as: item)?.decode() else {
                files[item] = nil
                return nil
            }
            return brought
        }
    }

    /// A run with its clock, its network and a note of every read it asked for.
    final class World {
        /// The copies kept on the phone; none where nothing is kept.
        var phone: Phone?
        private var opening: [(at: Int64, item: KeptItem)] = []
        private var shown: HomeSchool?
        private var hasSeen = false
        /// The zone the phone is set to.
        var zone = LiveRunTests.newYork
        /// The tag each file's host gives it, by the file's name.
        var tags: [String: Data] = [:]
        /// A network of its own, in the place of `replies`: what it says to a read, by its name and the tag it
        /// went with.
        var network: ((_ name: String, _ tag: Data?) -> Reply)?
        /// Told of every answer the run is given, right after it, and of every copy written.
        var heard: ((_ name: String, _ end: LiveEnd) -> Void)?
        var wrote: ((_ item: KeptItem) -> Void)?
        /// The tag of each live file held, as the kit keeps it.
        private var held: [LiveFile: Data] = [:]
        private var writing: [(at: Int64, copy: KeptCopy)] = []
        /// Told of every step, right after it.
        var watch: ((World) -> Void)?
        var run = RootedRun(pair: LiveRootPair(first: LiveRoot.first, second: nil))
        /// The clock that only moves forward, from 0, and how far the wall clock is from it.
        private(set) var now: Int64 = 0
        var wallFrom = LiveRunTests.start
        /// The network's answers by the read's name (`name(of:)`).
        var replies: [String: Reply] = [:]
        /// The second root's, by the file's name.
        var second: [String: Reply] = [:]
        /// Every read asked for: its name and when. One of the second root is "second " and its name.
        /// Those of the open schools' file, which a run of its own reads beside the rest, are in `askedOpens` (OpensTests).
        private(set) var asked: [(name: String, at: Int64)] = []
        private(set) var askedOpens: [(name: String, at: Int64)] = []
        /// The reads of the weather outside, by the same names (WeatherRunTests).
        private(set) var weather: [(name: String, at: Int64)] = []
        /// The reads of the past (PastRunTests).
        private(set) var past: [(name: String, at: Int64)] = []
        /// The requests stopped, by the same names, and when.
        private(set) var stopped: [(name: String, at: Int64)] = []
        /// The hosts each live file was asked of, each named once, in order.
        private(set) var hosts: [String: [String]] = [:]
        /// The requests that went with the tag of the file held.
        private(set) var tagged: [(name: String, at: Int64)] = []
        private(set) var step = RootedStep(requests: [], stops: [], model: nil, wake: nil)
        /// The answers on their way: how each begins, and how it ends.
        private var coming: [(at: Int64, request: LiveRequest, head: LiveHead?, end: LiveEnd?, body: Data?, tag: Data?)] = []
        /// The requests with no end yet.
        private var open: [Int: String] = [:]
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
            case .live(.opens):
                return "opens"
            case .live(.weatherNow):
                return "weather now"
            case .live(.busHour):
                return "bus hour"
            case .live(.habits(let part)):
                return "habits " + String(part.number)
            case .live(.standing(let stamp)):
                return "standing " + stamp.text
            case .live(.day(let day)):
                return "day " + day.text
            case .live(.part(let part)):
                return "part " + String(part.number)
            case .list:
                return ask.source == LiveSource.files(again: true) ? "list again" : "list"
            case .index:
                return "index"
            case .shard(let id):
                return "shard " + id
            case .missing(let id):
                return "missing " + id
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
            return (asked + askedOpens).filter { $0.name == name }.map { $0.at }
        }

        /// Shows a school as the kit does, with the record the app has of it from elsewhere, if any, and the phone's
        /// copies of it read first.
        func show(_ school: HomeSchool?, handed: SchoolRecord? = nil) {
            run.show(school)
            if let record = handed {
                run.handed(record)
            }
            if let next = school, next != shown, let phone = phone {
                let items = [KeptItem.record(next)] + (shown == nil ? run.copies : [])
                run.opens(items, at: moment)
                opening += items.map { (now + phone.opens, $0) }
            }
            shown = school
        }

        /// Shows the country's map with no school, as the kit does: the phone's copies of the live files are read first.
        func country(_ seen: Bool, page: Bool = false) {
            run.country(seen, page: page)
            if seen, !hasSeen, shown == nil, phone != nil {
                run.opens(KeptItem.files, at: moment)
                opening += KeptItem.files.map { (now + (phone?.opens ?? 0), $0) }
            }
            hasSeen = hasSeen || seen
        }

        func look() {
            steps += 1
            step = run.step(at: moment, zone: zone)
            if case .cantReach = step.model?.lead {
                cantReach += 1
            }
            watch?(self)
            opening += step.opens.map { (now + (phone?.opens ?? 0), $0) }
            for id in step.stops {
                XCTAssertNotNil(open[id], "a request stopped was on its way")
                stopped.append((open.removeValue(forKey: id) ?? "", now))
                coming.removeAll { $0.request.id == id }
            }
            for request in step.requests {
                let ask = request.ask
                let file = World.name(of: ask)
                let name = request.place == .second ? "second " + file : file
                if file == "opens" {
                    askedOpens.append((name, now))
                } else if case .live(let of) = ask.part, WeatherRun.files.contains(of) {
                    weather.append((name, now))
                } else if file.hasPrefix("habits ") || file.hasPrefix("standing ") {
                    past.append((name, now))
                } else {
                    asked.append((name, now))
                }
                XCTAssertNil(open[request.id], "no two requests have the same number")
                open[request.id] = name
                if request.sendsTag {
                    tagged.append((name, now))
                }
                if case .live(_, let address) = request.source, let host = address.address.host, hosts[name]?.contains(host) != true {
                    hosts[name, default: []].append(host)
                }
                var sent: Data?
                if request.sendsTag, case .live(let of, _) = request.source {
                    sent = held[of]
                }
                let reply = network.map { $0(name, sent) } ?? (request.place == .second ? second[file] : replies[name] ?? replies[name.replacingOccurrences(of: " again", with: "")]) ?? Reply()
                if let place = request.place, let head = reply.says.head(at: place) {
                    coming.append((now + (reply.begins ?? reply.after), request, head, nil, nil, nil))
                }
                var end = LiveEnd.failed
                var body: Data?
                switch reply.says {
                case .file(let data):
                    body = data
                    end = request.end(of: data)
                case .fresh(var object):
                    object["generated_at"] = World.instant(moment.wall - 60_000)
                    let data = (try? JSONSerialization.data(withJSONObject: object)) ?? Data()
                    body = data
                    end = request.end(of: data)
                case .unchanged:
                    end = LiveEnd.unchanged
                case .tooMany:
                    end = LiveEnd.tooMany
                case .nothing, .page, .blocked, .error, .half:
                    break
                case .never, .stalls:
                    continue
                }
                coming.append((now + reply.after, request, nil, end, body, reply.tag ?? tags[file]))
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
                guard let next = [answer, wake, opening.map { $0.at }.min(), writing.map { $0.at }.min()].compactMap({ $0 }).min(), next <= end else {
                    break
                }
                now = max(now, next)
                for (_, copy) in writing.filter({ $0.at <= now }) {
                    phone?.files[copy.item] = copy.sealed()
                    wrote?(copy.item)
                }
                writing.removeAll { $0.at <= now }
                for (_, item) in opening.filter({ $0.at <= now }) {
                    let brought = phone?.read(item)
                    if run.opened(item, brought, at: moment), case .live(let file) = item {
                        held[file] = brought?.tag
                    }
                }
                opening.removeAll { $0.at <= now }
                for (_, request, head, end, body, tag) in coming.filter({ $0.at <= now }) where open[request.id] != nil {
                    // As the kit does: the beginning of an answer is a step only where it decides one.
                    if let begun = head, run.answered(request, begun, at: moment) {
                        look()
                    }
                    if let how = end, open[request.id] != nil {
                        open[request.id] = nil
                        let isHeld = run.ended(request, how, at: moment)
                        stands[World.name(of: request.ask)] = isHeld
                        if isHeld, case .live(let file, _) = request.source {
                            held[file] = tag
                        }
                        if let phone = phone, let data = body, let copy = run.copy(of: data, tag: tag, from: request, at: moment) {
                            if phone.writes == 0 {
                                phone.files[copy.item] = copy.sealed()
                                wrote?(copy.item)
                            } else {
                                writing.append((now + phone.writes, copy))
                            }
                        }
                        heard?(World.name(of: request.ask), how)
                    }
                }
                coming.removeAll { $0.at <= now }
                look()
                // Each read made beside the pages' own (the open schools', the weather's) has one step more, that of its answer:
                // one that goes round without end makes two for each, and is past this all the same.
                if steps > 5_000 + askedOpens.count + weather.count {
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

    /// The copies the kit reads as a school is shown.
    static func kept(_ school: HomeSchool, isFirst: Bool) -> [KeptItem] {
        return [KeptItem.record(school)] + (isFirst ? KeptItem.files : [])
    }

    /// A world where every file answers: Synthetic Middle School B closed today.
    private func closedWorld() throws -> World {
        return try files.closedWorld()
    }

    private func school(_ id: String) throws -> HomeSchool {
        return try files.school(id)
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

    /// The whole country's map behind Pick on the open Duo (R36f): the two files it draws, at their
    /// pace, and nothing of a school; none in the background, and none once it is not seen.
    func testTheCountrysMapHasItsTwoFilesWithNoSchool() throws {
        let world = try closedWorld()
        world.replies["closings"] = Reply(says: .nothing)
        world.run.country(true)
        world.run(until: 1_000)
        XCTAssertEqual(world.asked.count, 0, "the app is not in front")
        XCTAssertNil(world.step.wake)
        world.run.front(true)
        world.run(until: 1_099)
        XCTAssertEqual(world.asked.map { $0.name }, ["closings", "predictions"])
        // One not had is read again soon, as for a school.
        world.replies["closings"] = try closedWorld().replies["closings"]
        world.run(until: 601_000)
        XCTAssertEqual(world.times("closings").prefix(2), [1_000, 2_100])
        XCTAssertEqual(world.times("closings").count, 11)
        XCTAssertEqual(world.times("predictions"), [1_000, 301_000, 601_000])
        XCTAssertEqual(Set(world.asked.map { $0.name }), ["closings", "predictions"])
        XCTAssertNotNil(world.run.closings)
        XCTAssertNotNil(world.run.predictions)
        XCTAssertNil(world.step.model)
        // Folded, Pick has no map behind it: nothing more is read.
        let before = world.asked.count
        world.run.country(false)
        world.run(until: 7_200_000)
        XCTAssertEqual(world.asked.count, before)
        XCTAssertNil(world.step.wake)
    }

    /// A school picked over that map: what the map had is not read again, and the day shows as soon as
    /// the school's record is there.
    func testASchoolPickedOverTheCountrysMap() throws {
        let world = try closedWorld()
        world.run.front(true)
        world.run.country(true)
        world.run(until: 30_000)
        XCTAssertEqual(world.asked.map { $0.name }, ["closings", "predictions"])
        world.run.show(try school("000000000002"))
        world.look()
        XCTAssertEqual(world.step.model?.lead, .loading)
        world.run.country(false)
        world.run(until: 30_300)
        XCTAssertEqual(world.asked.map { $0.name }, ["closings", "predictions", "season", "list", "index", "shard 000000000002"])
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        world.run(until: 60_000)
        XCTAssertEqual(world.times("closings"), [0, 60_000])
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
        XCTAssertEqual(world.weather.map { $0.name }, ["weather now"], "beside them, and no chance is known yet")
        XCTAssertEqual(world.step.requests.map { $0.seconds }, [20, 60, 20, 20, 20])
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

    /// In Low Data Mode each live file is read half as often, from the word on and for as long as it holds; the first
    /// reads, a read made again after a failure and one a person asks for come as soon as ever.
    func testInLowDataModeTheFilesAreReadHalfAsOften() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.saves(true)
        world.run.front(true)
        world.run(until: 300)
        XCTAssertEqual(world.asked.map { $0.name }, ["closings", "predictions", "season", "list", "index", "shard 000000000002"])
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        for name in ["closings", "predictions", "season"] {
            world.replies[name] = Reply(says: .unchanged)
        }
        world.run(until: 1_200_000)
        XCTAssertEqual(world.times("closings"), (0...10).map { $0 * 120_000 })
        XCTAssertEqual(world.times("predictions"), [0, 600_000, 1_200_000])
        XCTAssertEqual(world.times("season"), [0, 1_200_000])
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        // A person's own tap is a read at once.
        world.run(until: 1_230_000)
        XCTAssertTrue(world.run.again(at: world.moment))
        world.run(until: 1_230_100)
        XCTAssertEqual(world.times("closings").last, 1_230_000)
        // Off again, the pace is the site's, counted from the last read.
        world.run(until: 1_260_000)
        world.run.saves(false)
        world.run(until: 1_360_000)
        XCTAssertEqual(world.times("closings").suffix(2), [1_290_000, 1_350_000])

        // A host that says "too many" still stretches it, and a first read that fails is made again within the second.
        var schedule = LiveSchedule()
        schedule.isSaving = true
        XCTAssertEqual([LiveFile.closings, .predictions, .season].map { schedule.period($0) }, [120_000, 600_000, 1_200_000])
        schedule.end(.closings, .tooMany)
        XCTAssertEqual(schedule.period(.closings), 240_000)
        let slow = try closedWorld()
        slow.replies["closings"] = Reply(after: 0, says: .nothing)
        slow.run.saves(true)
        slow.run.show(try school("000000000002"))
        slow.run.front(true)
        slow.run(until: 8_000)
        XCTAssertEqual(slow.times("closings"), [0, 1_000, 3_000, 7_000])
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
            XCTAssertEqual(world.step.model?.lead, .loading, "last night's files say nothing of today")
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

    /// Offline with files held: they stay, the update line says so, and coming back online reads every one of them
    /// at once (lead, Dec 25, 2026).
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
        XCTAssertEqual(world.times("predictions"), [0, 130_000], "the chance comes back with the closings")
        XCTAssertEqual(world.times("season"), [0, 130_000])
    }

    // The chance comes back with the closings (lead, Dec 25, 2026) ---------------------------------

    /// A phone that has read everything: Synthetic Middle School B, with no other request on its way.
    private func readWorld() throws -> World {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        return world
    }

    private func breaks(_ world: World) {
        for name in ["closings", "predictions", "season"] {
            world.replies[name] = Reply(says: .nothing)
        }
    }

    /// Every read of a file ends before the next of it begins, and what is asked for at one moment is asked for once.
    private func isOneAtATime(_ world: World, takes: Int64, _ message: String) {
        for name in ["closings", "predictions", "season"] {
            let times = world.times(name)
            for (one, next) in zip(times, times.dropFirst()) {
                let wasStopped: Bool = world.stopped.contains { $0.name == name && $0.at > one && $0.at <= next }
                XCTAssertTrue(next - one >= takes || wasStopped, "\(message): \(name) at \(one) and \(next)")
            }
        }
    }

    /// The connection lost for longer than the chance's own five minutes: its read in between has failed, and the next
    /// would come up to five minutes after the phone is back. It comes with the closings.
    func testBackOnlineEveryLiveFileIsAskedForAtOnce() throws {
        for away: Int64 in [70_000, 310_000, 3_000_000] {
            let world = try readWorld()
            world.run(until: 10_000)
            let whole = try closedWorld().replies
            breaks(world)
            world.run.online(false)
            world.run(until: 10_000 + away)
            world.replies.merge(whole) { $1 }
            let back = world.now
            world.run.online(true)
            world.look()
            for name in ["closings", "predictions", "season"] {
                XCTAssertEqual(world.times(name).last, back, "\(name), \(away)")
                XCTAssertEqual(world.times(name).filter { $0 == back }.count, 1, "\(name), \(away)")
            }
            let count = world.asked.count
            world.run(until: back + 59_000)
            XCTAssertEqual(world.asked.count, count, "each once, and then at its own pace")
            world.run(until: back + 301_000)
            XCTAssertEqual(world.times("predictions").last, back + 300_000)
            isOneAtATime(world, takes: 100, "\(away)")
        }
    }

    /// A line that comes and goes on a train: a read on its way as it goes is given up, and there are never two of one
    /// file; when it stays, all is there.
    func testAFlappingConnection() throws {
        let world = try readWorld()
        for name in world.replies.keys {
            world.replies[name]?.after = 2_000
        }
        world.run(until: 20_000)
        for turn in 0..<12 {
            world.run.online(false)
            world.run(until: world.now + 700)
            world.run.online(true)
            world.run(until: world.now + 700 + Int64(turn) * 300)
        }
        world.run(until: world.now + 2_100)
        isOneAtATime(world, takes: 2_000, "flapping")
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(world.step.model?.update?.drawnString.hasPrefix("Offline"), false)
        let back = world.now
        XCTAssertGreaterThan(try XCTUnwrap(world.times("predictions").last), back - 9_000)
    }

    /// To the front again: a file whose last answer is older than its usual wait is asked for at once, however lately a
    /// read of it failed; one that is not, is not.
    func testToTheFrontWithOldFiles() throws {
        let world = try readWorld()
        world.run(until: 10_000)
        let whole = try closedWorld().replies
        breaks(world)
        // The chance's own read at 300 s fails, and its next would be at 600 s.
        world.run(until: 310_000)
        XCTAssertEqual(world.times("predictions"), [0, 300_000])
        world.replies.merge(whole) { $1 }
        world.run.front(false)
        world.run(until: 312_000)
        world.run.front(true)
        world.look()
        XCTAssertEqual(world.times("predictions"), [0, 300_000, 312_000])
        XCTAssertEqual(world.times("closings").last, 312_000)
        XCTAssertEqual(world.times("season"), [0], "read ten minutes ago at most: not old")
        // Away for a moment with all of them new: nothing is asked for.
        world.run(until: 320_000)
        let count = world.asked.count
        world.run.front(false)
        world.run(until: 322_000)
        world.run.front(true)
        world.look()
        XCTAssertEqual(world.asked.count, count)
    }

    /// A read of an old file still on its way as the app comes back, cut off by the system meanwhile, is made again at once,
    /// and not at the file's next turn.
    func testAReadCutOffWhileAwayIsMadeAgain() throws {
        let world = try readWorld()
        world.run(until: 10_000)
        let whole = try closedWorld().replies
        world.replies["predictions"] = Reply(after: 31_000, says: .nothing)
        world.run(until: 305_000)
        XCTAssertEqual(world.times("predictions"), [0, 300_000])
        world.replies.merge(whole) { $1 }
        world.run.front(false)
        world.run(until: 330_000)
        world.run.front(true)
        world.look()
        XCTAssertEqual(world.times("predictions"), [0, 300_000], "it is on its way")
        world.run(until: 332_000)
        XCTAssertEqual(world.times("predictions"), [0, 300_000, 331_000])
    }

    /// Back online, a host that says "too many" for the files held is given its time: no quick tries follow.
    func testAHostThatIsBusyAsTheNetworkReturnsIsGivenItsTime() throws {
        let world = try readWorld()
        world.run(until: 40_000)
        world.run.online(false)
        world.run(until: 41_000)
        for file in ["closings", "predictions", "season"] {
            world.replies[file] = Reply(says: .tooMany)
        }
        world.run.online(true)
        world.run(until: 90_000)
        for file in ["closings", "predictions", "season"] {
            XCTAssertEqual(world.times(file).filter { $0 >= 41_000 }, [41_000], file)
        }
    }

    /// "Try again" asks for the files held too, each once, and none that is on its way.
    func testTryAgainAsksForTheFilesHeld() throws {
        let world = try readWorld()
        world.run(until: 10_000)
        breaks(world)
        world.run(until: 310_000)
        world.replies["closings"] = Reply(after: 30_000, says: .nothing)
        world.run(until: 361_000)
        XCTAssertEqual(world.times("closings").last, 360_000)
        XCTAssertTrue(world.run.again(at: world.moment))
        world.look()
        XCTAssertEqual(world.times("closings").last, 360_000, "it is on its way")
        XCTAssertEqual(world.times("predictions").last, 361_000)
        XCTAssertEqual(world.times("season").last, 361_000)
        XCTAssertFalse(world.run.again(at: world.moment))
        isOneAtATime(world, takes: 100, "again")
    }

    /// The server down for a while with the phone online: once a read of the closings brings something again, the chance
    /// whose read had failed is asked for with it, and not up to five minutes later.
    func testTheChanceComesBackWithTheClosings() throws {
        let world = try readWorld()
        world.run(until: 10_000)
        let whole = try closedWorld().replies
        breaks(world)
        world.run(until: 330_000)
        XCTAssertEqual(world.times("predictions"), [0, 300_000])
        world.replies.merge(whole) { $1 }
        world.run(until: 361_000)
        XCTAssertEqual(world.times("closings").last, 360_000)
        XCTAssertEqual(world.times("predictions"), [0, 300_000, 360_100])
        isOneAtATime(world, takes: 100, "server")
        world.run(until: 660_200)
        XCTAssertEqual(world.times("predictions").last, 660_100)
    }

    /// The same with the chance's own read hanging as the closings are back: as it fails it is made again soon.
    func testTheChanceComesBackThoughItsReadHung() throws {
        let world = try readWorld()
        world.run(until: 10_000)
        let whole = try closedWorld().replies
        breaks(world)
        world.run(until: 590_000)
        XCTAssertEqual(world.times("predictions"), [0, 300_000])
        world.replies.merge(whole) { $1 }
        world.replies["predictions"] = Reply(after: 25_000, says: .nothing)
        world.run(until: 601_000)
        XCTAssertEqual(world.times("closings").last, 600_000)
        XCTAssertEqual(world.times("predictions").last, 600_000, "it hangs as the closings are back")
        world.replies.merge(whole) { $1 }
        world.run(until: 720_000)
        XCTAssertEqual(world.times("predictions"), [0, 300_000, 600_000, 626_000])
        isOneAtATime(world, takes: 100, "hung")
    }

    /// What is asked for on coming back and fails is tried again after waits that grow as ever, and a host that said "too
    /// many" is given its time.
    func testTheWaitsAfterAFailureAreTheUsualOnes() throws {
        let world = try readWorld()
        world.replies["predictions"] = Reply(says: .nothing)
        world.replies["season"] = Reply(says: .tooMany)
        world.run(until: 40_000)
        world.run.online(false)
        world.run(until: 41_000)
        let season = world.times("season").count
        world.run.online(true)
        world.run(until: 100_000)
        XCTAssertEqual(world.times("season").count, season, "it is given its time")
        let after = world.times("predictions").filter { $0 >= 41_000 }
        XCTAssertEqual(after.first, 41_000)
        var waits: [Int64] = []
        for (one, next) in zip(after, after.dropFirst()) {
            waits.append(next - one)
        }
        XCTAssertGreaterThan(waits.count, 2)
        XCTAssertEqual(waits, waits.sorted(), "each wait at least the last")
    }

    // The country with no school ---------------------------------------------------------------------

    /// After "Not now": whether the first reads have ended is known with no school, and whether the closings could be
    /// read; the season file is read while a school's page is open over the map, and at no other time.
    func testTheCountrysMapKnowsWhatItHasRead() throws {
        let world = try closedWorld()
        let whole = world.replies
        breaks(world)
        world.run.country(true)
        world.run.front(true)
        XCTAssertFalse(world.run.filesSettled)
        world.run(until: 200)
        XCTAssertTrue(world.run.filesSettled)
        XCTAssertFalse(world.run.isCut, "lost at once with the phone online: the read a second later is waited for")
        world.run(until: 1_500)
        XCTAssertTrue(world.run.isCut)
        // The network goes and comes back: until a read since has failed too, nothing says that the data is out of reach.
        world.run.online(false)
        world.look()
        world.run.online(true)
        world.look()
        XCTAssertFalse(world.run.isCut)
        world.run(until: 3_000)
        XCTAssertTrue(world.run.isCut)
        // The closings alone come: with no predictions ever had, a light may still be missing.
        world.replies["closings"] = whole["closings"]
        world.run(until: 20_000)
        XCTAssertNotNil(world.run.closings)
        XCTAssertTrue(world.run.isCut)
        world.replies.merge(whole) { $1 }
        world.run(until: 60_000)
        XCTAssertFalse(world.run.isCut)
        XCTAssertNotNil(world.run.closings)
        XCTAssertEqual(world.times("season"), [])
        world.run.country(true, page: true)
        world.look()
        XCTAssertEqual(world.times("season"), [60_000])
        world.run.country(true)
        world.run(until: 3_600_000)
        XCTAssertEqual(world.times("season"), [60_000])
        XCTAssertTrue(world.run.again(at: world.moment))
        XCTAssertEqual(Set(world.asked.map { $0.name }), ["closings", "predictions", "season"])
    }

    /// The map as the kit makes it of a run, with every school's place had.
    private func map(_ world: World) -> MapLive {
        return mapLive(MapLiveInput(closings: world.run.closings, predictions: world.run.predictions, points: nil, record: nil, zone: LiveRunTests.newYork,
                                    now: world.moment.wall, online: isOnline, heldMs: 0, settled: world.run.filesSettled, isCut: world.run.isCut))
    }

    /// A start after "Not now" with no connection: the line says so, and nothing else; and it goes by itself, with the files.
    func testAStartOfflineAfterNotNow() throws {
        let phone = Phone()
        let first = try closedWorld()
        first.phone = phone
        first.tags = ["closings": Data("\"one\"".utf8)]
        first.country(true)
        first.run.front(true)
        first.run(until: 1_000)
        XCTAssertNotNil(phone.files[.live(.closings)], "kept with no school too")

        let world = try closedWorld()
        let whole = world.replies
        world.phone = phone
        world.wallFrom += 60_000
        world.replies = [:]
        world.country(true)
        world.run.front(true)
        world.run.online(false)
        isOnline = false
        world.look()
        XCTAssertEqual(map(world).pill?.day?.drawnString, "You’re offline", "in the first moment")
        world.run(until: 1_000)
        XCTAssertEqual(map(world).pill?.day?.drawnString, "You’re offline", "alone, with the phone's copy read")
        XCTAssertEqual(map(world).lights, [])
        world.replies = whole
        world.run.online(true)
        isOnline = true
        world.run(until: 1_200)
        XCTAssertNotNil(world.run.closings)
        XCTAssertNotEqual(map(world).pill?.day?.drawnString, "You’re offline")
        XCTAssertFalse(world.run.isCut)
        XCTAssertEqual(world.tagged.map { $0.name }.contains("closings"), true, "what the phone has is not sent again whole")
    }

    /// The closings file with no row for the day it is asked about: nothing is on file for it.
    private func nothingPosted(_ made: String) throws -> Data {
        var file = try tour("tour-closed", "closings")
        file["generated_at"] = made
        file["days"] = [Any]()
        return bytes(file)
    }

    private func isNothing(_ model: MySchoolModel?) -> Bool {
        if case .nothing = model?.lead {
            return true
        }
        return false
    }

    /// The line under "No closing or delay on file"; nil for none.
    private func waits(_ model: MySchoolModel?) -> String? {
        guard case .nothing(let said)? = model?.lead else {
            return nil
        }
        return said.wait?.drawnString
    }

    /// A status posted for the day is on the screen as soon as the closings file and the record
    /// are, however long the predictions file takes; what that one brings is put beside it and under it. Every
    /// other lead waits for both, and so does a posted status in the hours when the day is not
    /// the same on every clock of the contiguous US.
    func testAPostedStatusDoesNotWaitForThePredictions() throws {
        let world = try closedWorld()
        world.replies["predictions"] = Reply(after: 45_000, says: .file(bytes(try tour("tour-chance", "predictions"))))
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 299)
        XCTAssertEqual(world.step.model?.lead, .loading, "the record is on its way")
        world.run(until: 300)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(world.step.model?.header?.name?.drawnString, "Synthetic Middle School B")
        XCTAssertNil(world.step.model?.chance)
        XCTAssertEqual(world.step.model?.update?.drawnString.hasPrefix("Live"), true)
        let early = world.step.model?.posted
        world.run(until: 45_000)
        // The status is the same word for word; the day's weather comes to stand beside it.
        XCTAssertNil(early?.weather)
        let late = try XCTUnwrap(world.step.model?.posted)
        let weather = try XCTUnwrap(late.weather)
        XCTAssertEqual(weather.title.drawnString, "Snow forecast")
        XCTAssertEqual(shownTexts(in: late).filter { !shownTexts(in: weather).contains($0) }, early.map { shownTexts(in: $0) })
        XCTAssertEqual(late.status, early?.status)
        XCTAssertNotNil(world.step.model?.chanceCard, "tomorrow's chance, when it comes")

        // Nothing on file: that waits for the chance, and is said when its minute is up.
        let nothing = try closedWorld()
        nothing.replies["closings"] = Reply(says: .file(try nothingPosted("2027-01-12T11:50:00Z")))
        nothing.replies["predictions"] = Reply(says: .never)
        nothing.run.show(try school("000000000002"))
        nothing.run.front(true)
        nothing.run(until: 59_999)
        XCTAssertEqual(nothing.step.model?.lead, .loading)
        nothing.run(until: 60_000)
        XCTAssertTrue(isNothing(nothing.step.model))
        // The chance is not had: the page does not look like that of a school with none.
        XCTAssertEqual(waits(nothing.step.model), "Still loading. This is taking longer than usual.")
        nothing.replies["predictions"] = Reply(says: .file(bytes(try tour("tour-chance", "predictions"))))
        nothing.run(until: 420_000)
        XCTAssertNotEqual(waits(nothing.step.model), "Still loading. This is taking longer than usual.")

        // 4 PM in New York and 3 PM in Chicago: whose day it is waits for the school's clock.
        let afternoon = try closedWorld()
        afternoon.wallFrom = try XCTUnwrap(parseInstant("2027-01-12T21:00:00Z"))
        afternoon.replies["predictions"] = Reply(after: 45_000, says: .file(bytes(try tour("tour-chance", "predictions"))))
        afternoon.run.show(try school("000000000002"))
        afternoon.run.front(true)
        afternoon.run(until: 44_999)
        XCTAssertEqual(afternoon.step.model?.lead, .loading)
        afternoon.run(until: 45_000)
        XCTAssertEqual(afternoon.step.model?.posted?.status, .closed)
    }

    /// Back in the morning, whichever clock counted the night: what was read the evening before
    /// never says that nothing is on file for today. The shapes stand until the first reads have
    /// ended; what was posted for today the evening before is there at once.
    func testBackInTheMorningNothingIsSaidFromTheNightBefore() throws {
        for forward in [true, false] {
            // 10 PM in New York on January 11, and 6 AM the next morning.
            let evening = try XCTUnwrap(parseInstant("2027-01-12T03:00:00Z"))
            for way in ["quiet", "closed", "posted before", "no network", "lost once", "never answered"] {
                let world = try closedWorld()
                world.wallFrom = evening
                let before = try nothingPosted("2027-01-12T02:58:00Z")
                world.replies["closings"] = Reply(says: .file(before))
                if way == "posted before" {
                    var file = try tour("tour-closed", "closings")
                    file["generated_at"] = "2027-01-12T02:58:00Z"
                    world.replies["closings"] = Reply(says: .file(bytes(file)))
                }
                world.replies["predictions"] = Reply(says: .unchanged)
                world.run.show(try school("000000000002"))
                world.run.front(true)
                world.run(until: 70_000)
                world.run.front(false)
                world.look()
                let left = world.step.model
                world.sleep(8 * 3_600_000, forward: forward)
                // The moment before the app is in front again draws the page anew too.
                world.look()
                let isPosted = way == "posted before"
                if isPosted {
                    XCTAssertEqual(world.step.model?.posted?.status, .closed)
                } else {
                    XCTAssertNotEqual(world.step.model?.lead, left?.lead)
                    XCTAssertEqual(world.step.model?.lead, .loading, way)
                }
                switch way {
                case "quiet":
                    world.replies["closings"] = Reply(after: 700, says: .file(try nothingPosted("2027-01-12T10:58:00Z")))
                case "closed":
                    world.replies["closings"] = Reply(after: 700, says: .file(bytes(try tour("tour-closed", "closings"))))
                case "posted before":
                    world.replies["closings"] = Reply(after: 700, says: .unchanged)
                case "never answered":
                    world.replies["closings"] = Reply(says: .never)
                default:
                    world.replies["closings"] = Reply(after: 50, says: .nothing)
                    world.replies["predictions"] = Reply(after: 50, says: .nothing)
                }
                if way == "no network" {
                    world.run.online(false)
                }
                let back = world.now
                world.run.front(true)
                world.look()
                XCTAssertEqual(world.times("closings").last, back)
                XCTAssertEqual(world.step.model?.lead == .loading, !isPosted, way)
                switch way {
                case "quiet", "closed":
                    world.run(until: back + 699)
                    XCTAssertEqual(world.step.model?.lead, .loading, way)
                    world.run(until: back + 700)
                    XCTAssertEqual(isNothing(world.step.model), way == "quiet", way)
                    XCTAssertEqual(world.step.model?.posted?.status, way == "closed" ? .closed : nil)
                case "posted before":
                    world.run(until: back + 5_000)
                    XCTAssertEqual(world.step.model?.posted?.status, .closed)
                case "no network":
                    // The phone itself says there is none: what is held is all there is, by its age.
                    world.run(until: back + 50)
                    XCTAssertTrue(isNothing(world.step.model))
                    XCTAssertEqual(world.step.model?.update?.drawnString.hasPrefix("Offline"), true)
                case "lost once":
                    world.run(until: back + 60)
                    XCTAssertEqual(world.step.model?.lead, .loading, "the read a second later is waited for")
                    world.replies["closings"] = Reply(says: .file(bytes(try tour("tour-closed", "closings"))))
                    world.replies["predictions"] = Reply(says: .unchanged)
                    world.run(until: back + 1_150)
                    XCTAssertEqual(world.step.model?.posted?.status, .closed)
                default:
                    world.run(until: back + 19_999)
                    XCTAssertEqual(world.step.model?.lead, .loading)
                    world.run(until: back + 20_000)
                    XCTAssertTrue(isNothing(world.step.model), "its time is up: what is held, by its age")
                }
            }
        }
    }

    /// A read made on coming back that brings nothing is tried again 1, 2, 4, 8 and 16 s after,
    /// then at its own pace; one answered, or never made since, is not.
    func testAReadLostOnComingBackIsTriedAgainSoon() throws {
        let world = try closedWorld()
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 10_000)
        world.run.front(false)
        world.look()
        world.sleep(290_000, forward: true)
        world.replies["closings"] = Reply(after: 0, says: .nothing)
        world.replies["predictions"] = Reply(says: .unchanged)
        world.run.front(true)
        world.run(until: 455_000)
        XCTAssertEqual(world.times("closings"), [0, 300_000, 301_000, 303_000, 307_000, 315_000, 331_000, 391_000, 451_000])
        XCTAssertEqual(world.times("predictions"), [0, 300_000])
        XCTAssertEqual(world.times("season"), [0], "not due when the app came back")
        XCTAssertEqual(world.step.model?.posted?.status, .closed, "what is held stays")
        // Put away while a read is on its way, and back: that one was no try, and it starts over.
        world.replies["closings"] = Reply(after: 400, says: .nothing)
        world.run(until: 511_100)
        world.run.front(false)
        world.run(until: 512_000)
        world.replies["closings"] = Reply(says: .unchanged)
        world.run.front(true)
        world.look()
        XCTAssertEqual(world.times("closings").suffix(2), [511_000, 512_000])
        world.run(until: 600_000)
        XCTAssertEqual(world.times("closings").last, 572_000, "answered: its own pace again")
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

    /// The school changed after a deploy: the index read for the one before names a shard that is
    /// gone, or one that has not the new school. The list is read anew at once, and the screen
    /// shows what is coming until the record is there.
    func testAnotherSchoolAfterADeployIsLookedForAnew() throws {
        for isGone in [true, false] {
            let world = try closedWorld()
            world.run.show(try school("000000000002"))
            world.run.front(true)
            world.run(until: 10_000)
            XCTAssertNotNil(world.run.record)
            let all = ["000000000001", "000000000002", "000000000003"]
            world.replies["shard 000000000003"] = isGone ? Reply(says: .nothing) : Reply(says: .file(shard()))
            world.run.show(try school("000000000003"))
            world.run(until: 10_100)
            XCTAssertEqual(world.times("shard 000000000003"), [10_000])
            XCTAssertEqual(world.times("list again"), [10_100])
            world.replies["shard 000000000003"] = Reply(says: .file(shard(ids: all)))
            world.run(until: 10_399)
            XCTAssertEqual(world.step.model?.lead, .loading)
            XCTAssertFalse(world.run.schoolGone)
            world.run(until: 10_400)
            XCTAssertEqual(world.run.record?.index, 2)
            XCTAssertEqual(world.cantReach, 0)
            world.run(until: 60_000)
            XCTAssertEqual(world.times("list again").count, 1)
        }
    }

    /// The directory has no school with the id, by a list read anew: `schoolGone` says so, for
    /// the Pick screen to come back, and it is looked for again ten minutes on.
    func testASchoolTheDirectoryDoesNotHave() throws {
        let world = try closedWorld()
        world.replies["shard 000000000003"] = Reply(says: .file(shard()))
        world.run.show(try school("000000000003"))
        world.run.front(true)
        world.run(until: 599_000)
        XCTAssertTrue(world.run.schoolGone)
        XCTAssertTrue(isCantReach(world.step.model))
        XCTAssertEqual(world.times("list again"), [300], "looked for once more, from a list read anew")
        world.replies["shard 000000000003"] = Reply(says: .file(shard(ids: ["000000000001", "000000000002", "000000000003"])))
        world.run(until: 601_000)
        XCTAssertEqual(world.times("list again"), [300, 600_600])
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

    /// A world whose directory has the first two schools alone, for the saved ones after them.
    private func worldWithoutTheThird() throws -> World {
        let world = try closedWorld()
        world.replies["shard 000000000003"] = Reply(says: .file(shard()))
        world.replies["shard 000000000004"] = Reply(says: .file(shard()))
        world.replies["missing 000000000003"] = Reply(says: .file(shard()))
        world.replies["missing 000000000004"] = Reply(says: .file(shard()))
        return world
    }

    /// The saved schools and the run, joined as the root view joins them: what the run hears of the
    /// directory goes to the saved schools, and which school they show goes to the run.
    private func follow(_ schools: inout ChosenSchools, _ world: World, until end: Int64) {
        var shown: HomeSchool?
        var told: [HomeSchool] = []
        var at = world.now
        while at <= end {
            schools.hear(world.run.directory)
            if schools.lost != told {
                told = schools.lost
                world.run.look(for: told)
            }
            if schools.home != shown {
                shown = schools.home
                world.run.show(shown)
            }
            // In short steps while the first reads come, and in long ones once they have.
            at += at < 30_000 ? 50 : 20_000
            world.run(until: min(at, end))
        }
    }

    /// The home school leaves the directory: the next saved one that is there is shown, and no
    /// other read is made for the lost one in this directory.
    func testALostHomeSchoolMakesWayForTheNextSavedOne() throws {
        let world = try worldWithoutTheThird()
        world.run.front(true)
        var schools = ChosenSchools()
        for id in ["000000000003", "000000000004", "000000000002"] {
            schools.add(try school(id))
        }
        follow(&schools, world, until: 20_000)
        XCTAssertEqual(schools.home?.id, "000000000002", "the first that exists, past two that do not")
        XCTAssertEqual(schools.all.map { $0.id }, ["000000000003", "000000000004", "000000000002"], "and none is forgotten")
        XCTAssertEqual(schools.lost.map { $0.id }, ["000000000003", "000000000004"])
        XCTAssertEqual(schools.noLongerListed.count, 2)
        XCTAssertFalse(schools.allLost)
        XCTAssertEqual(world.step.model?.header?.name?.drawnString, "Synthetic Middle School B")
        XCTAssertFalse(world.asked.contains { $0.name.hasPrefix("missing") })
        // It stays so, with nothing asked for them again.
        let asked = world.asked.filter { $0.name.hasPrefix("shard") || $0.name.hasPrefix("list") }.count
        follow(&schools, world, until: 1_300_000)
        XCTAssertEqual(world.asked.filter { $0.name.hasPrefix("shard") || $0.name.hasPrefix("list") }.count, asked)
        XCTAssertFalse(world.asked.contains { $0.name.hasPrefix("missing") })
    }

    /// No saved school is left: all are kept, Pick is back, and the first is looked for as ever: in the
    /// next edition it is there, and is the home school again.
    func testEverySavedSchoolLost() throws {
        let world = try worldWithoutTheThird()
        world.run.front(true)
        var schools = ChosenSchools()
        for id in ["000000000003", "000000000004"] {
            schools.add(try school(id))
        }
        follow(&schools, world, until: 20_000)
        XCTAssertTrue(schools.allLost)
        XCTAssertEqual(schools.home?.id, "000000000003")
        XCTAssertEqual(schools.noLongerListed, [], "Pick says it")
        world.replies["shard 000000000003"] = Reply(says: .file(shard(ids: ["000000000001", "000000000002", "000000000003"])))
        follow(&schools, world, until: 700_000)
        XCTAssertEqual(world.run.record?.index, 2)
        XCTAssertEqual(schools.home?.id, "000000000003")
        XCTAssertEqual(schools.lost.map { $0.id }, ["000000000004"])
        XCTAssertFalse(schools.allLost)
    }

    /// A lost school that is in the next directory is home again, by one shard read more; one that is
    /// not is looked for that once, and one whose shard does not come is not said to be there.
    func testALostSchoolIsLookedForInTheNextDirectory() throws {
        for (reply, isBack) in [(Reply(says: .file(shard(ids: ["000000000001", "000000000002", "000000000003"]))), true),
                                (Reply(says: .file(shard())), false), (Reply(says: .nothing), false)] {
            let world = try worldWithoutTheThird()
            world.replies["missing 000000000003"] = reply
            world.replies["shard 000000000003"] = reply
            world.run.front(true)
            // Kept so from an earlier run of the app: the home school before, and one after the one
            // shown.
            var schools = ChosenSchools()
            for id in ["000000000003", "000000000002", "000000000004"] {
                schools.add(try school(id))
            }
            schools.hear(DirectoryWord(lost: try school("000000000003")))
            schools.hear(DirectoryWord(lost: try school("000000000004")))
            follow(&schools, world, until: 30_000)
            XCTAssertEqual(world.times("missing 000000000003").count, 1)
            XCTAssertEqual(schools.home?.id, isBack ? "000000000003" : "000000000002")
            XCTAssertEqual(schools.isLost(try school("000000000003")), !isBack)
            XCTAssertTrue(schools.isLost(try school("000000000004")))
            // Asked for once more where the school come back took the reads over from it.
            XCTAssertEqual(world.times("missing 000000000004").count, isBack ? 2 : 1)
            XCTAssertEqual(world.cantReach, 0)
        }
    }

    /// A lost school's shard is looked for after the shown school's record and never in its way: a
    /// newer directory, or another school, gives the look up.
    func testALookForALostSchoolStandsInNothingsWay() throws {
        let world = try worldWithoutTheThird()
        world.replies["missing 000000000003"] = Reply(says: .never)
        world.run.look(for: [try school("000000000003")])
        world.run.show(try school("000000000002"))
        world.run.front(true)
        world.run(until: 5_000)
        XCTAssertNotNil(world.run.record)
        XCTAssertEqual(world.times("missing 000000000003"), [300])
        world.run.show(try school("000000000001"))
        world.run(until: 5_500)
        XCTAssertEqual(world.run.record?.index, 0)
        XCTAssertEqual(world.run.directory, DirectoryWord(found: [try school("000000000001")]))
        // Never answered: given up at its timeout, and not asked for again.
        world.run(until: 400_000)
        XCTAssertLessThanOrEqual(world.times("missing 000000000003").count, 2)
        XCTAssertEqual(world.times("shard 000000000001").count, 1)
    }

    /// A directory that does not load is no lost school: whatever part of it fails, nothing changes in
    /// the saved schools, however long it lasts.
    func testADirectoryThatDoesNotLoadChangesNothing() throws {
        for broken in ["list", "index", "shard 000000000003", "shard 000000000002"] {
            for how in [Reply(says: .nothing), Reply(says: .page), Reply(says: .half), Reply(says: .never)] {
                let world = try worldWithoutTheThird()
                let wanted = broken == "shard 000000000003" ? "000000000003" : "000000000002"
                world.replies[broken] = how
                world.run.front(true)
                var schools = ChosenSchools()
                for id in [wanted, "000000000001"] {
                    schools.add(try school(id))
                }
                let before = schools
                follow(&schools, world, until: 90_000)
                XCTAssertEqual(schools, before, "\(broken)")
                XCTAssertEqual(world.run.directory, DirectoryWord(), "\(broken)")
            }
        }
        // Nor with a mark kept from before: it stays as it was.
        let world = try worldWithoutTheThird()
        world.replies["list"] = Reply(says: .nothing)
        world.run.front(true)
        var schools = ChosenSchools()
        for id in ["000000000003", "000000000002"] {
            schools.add(try school(id))
        }
        schools.hear(DirectoryWord(lost: try school("000000000003")))
        let before = schools
        follow(&schools, world, until: 90_000)
        XCTAssertEqual(schools, before)
        XCTAssertEqual(schools.home?.id, "000000000002")
    }

    /// Pick back for a lost school stands over the country's map on the open Duo: that map coming and
    /// going says nothing of the school, so Pick stays, and the school is looked for no sooner.
    func testTheCountrysMapDoesNotBringALostSchoolBack() throws {
        let world = try closedWorld()
        world.replies["shard 000000000003"] = Reply(says: .file(shard()))
        world.run.show(try school("000000000003"))
        world.run.front(true)
        world.run(until: 1_000)
        XCTAssertTrue(world.run.schoolGone)
        let looks = world.asked.filter { $0.name.hasPrefix("list") }.count
        for seen in [true, false, true] {
            world.run.country(seen)
            world.look()
            XCTAssertTrue(world.run.schoolGone)
        }
        world.run(until: 300_000)
        XCTAssertTrue(world.run.schoolGone)
        XCTAssertEqual(world.asked.filter { $0.name.hasPrefix("list") }.count, looks)
        XCTAssertNotNil(world.run.closings, "the map has its lights")
    }

    /// The very school the directory did not have, picked again on the Pick screen (a list of
    /// schools older or newer than the directory may offer it): the shapes at once, and it is looked
    /// for anew, not ten minutes on; it is there, or Pick comes back.
    func testASchoolTheDirectoryDidNotHavePickedAgain() throws {
        let world = try closedWorld()
        let picked = try school("000000000003")
        world.replies["shard 000000000003"] = Reply(says: .file(shard()))
        world.run.show(picked)
        world.run.front(true)
        world.run(until: 5_000)
        XCTAssertTrue(world.run.schoolGone)
        // Still not there: never said of it before a list read anew has said it.
        world.run.show(picked)
        XCTAssertFalse(world.run.schoolGone)
        world.look()
        XCTAssertEqual(world.step.model?.lead, .loading)
        let before = world.times("list again").count
        world.run(until: 10_000)
        XCTAssertTrue(world.run.schoolGone)
        XCTAssertEqual(world.times("list again").count, before + 1)
        // There again: its day shows.
        world.replies["shard 000000000003"] = Reply(says: .file(shard(ids: ["000000000001", "000000000002", "000000000003"])))
        world.run.show(picked)
        world.run(until: 15_000)
        XCTAssertFalse(world.run.schoolGone)
        XCTAssertEqual(world.run.record?.index, 2)
        // One that is there is not read again for being shown again.
        let asked = world.asked.count
        world.run.show(picked)
        world.look()
        XCTAssertEqual(world.asked.count, asked)
    }

    // An edition change -------------------------------------------------------------------------

    /// The closings file comes from a new directory: it says nothing of the school (never that
    /// nothing is posted), and the last file of the record's own directory goes on telling what it has posted, with its
    /// age. The list and the record are read again at once, and the day shows by the new record.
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
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(world.step.model?.update?.drawnString, "Updated 6:50\u{A0}AM")
        world.run(until: 61_400)
        XCTAssertEqual(world.run.record?.index, 0)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
        XCTAssertEqual(world.step.model?.update?.drawnString, "Live \u{b7} 6:55\u{A0}AM")
        // The predictions file is still of the old directory: one look more at once, which finds
        // the record's own edition, then less and less often.
        world.run(until: 280_000)
        XCTAssertEqual(world.times("list again").count, 4)
        XCTAssertEqual(world.times("index").count, 2)
        XCTAssertEqual(world.step.model?.posted?.status, .closed)
    }

    /// The live files both of a new directory: while its record is read for the first time a school with nothing
    /// posted before has what is coming, and that the data cannot be reached only once that brought none. One that was
    /// posted closed goes on being closed, whatever that read brings.
    func testAnEditionChangeShowsTheShapesWhileItsRecordIsRead() throws {
        for (isServed, wasPosted) in [(true, false), (false, false), (true, true), (false, true)] {
            let world = try closedWorld()
            if !wasPosted {
                var first = try tour("tour-closed", "closings")
                first["days"] = [Any]()
                world.replies["closings"] = Reply(says: .file(bytes(first)))
            }
            world.run.show(try school("000000000002"))
            world.run.front(true)
            world.run(until: 299_000)
            var next = try tour("tour-closed", "closings")
            next["generated_at"] = "2027-01-12T11:59:40Z"
            next["directory"] = LiveRunTests.nextEdition
            var chances = try tour("tour-chance", "predictions")
            chances["generated_at"] = "2027-01-12T11:59:30Z"
            chances["directory"] = LiveRunTests.nextEdition
            world.replies["closings"] = Reply(says: .file(bytes(next)))
            world.replies["predictions"] = Reply(says: .file(bytes(chances)))
            if isServed {
                world.replies["list"] = Reply(says: .file(list(LiveRunTests.nextEdition)))
                world.replies["index"] = Reply(says: .file(index(LiveRunTests.nextEdition)))
                world.replies["shard 000000000002"] = Reply(after: 1_000, says: .file(shard(LiveRunTests.nextEdition)))
            }
            world.run(until: 300_150)
            XCTAssertEqual(world.times("list again"), [300_100])
            if wasPosted {
                XCTAssertEqual(world.step.model?.posted?.status, .closed)
                XCTAssertEqual(world.step.model?.update?.drawnString, "Updated 6:50\u{A0}AM")
            } else {
                XCTAssertEqual(world.step.model?.lead, .loading)
            }
            world.run(until: 302_000)
            XCTAssertEqual(world.step.model?.posted?.status, isServed || wasPosted ? .closed : nil)
            XCTAssertEqual(isCantReach(world.step.model), !isServed && !wasPosted)
        }
    }

    /// While the site still serves the old directory, the list is read again a minute later and
    /// then twice as long each time, at most every ten minutes; what is held stays. The closings file says nothing of
    /// the school's place: where the app read one of the old directory before it, the school is still closed by that one,
    /// and where it read none, the predictions file is of the record's own directory, so the chance leads.
    func testTheSiteStillOnTheOldEdition() throws {
        for wasRead in [false, true] {
            let world = try closedWorld()
            var next = try tour("tour-closed", "closings")
            next["generated_at"] = "2027-01-12T11:55:30Z"
            next["directory"] = LiveRunTests.nextEdition
            for name in ["closings", "list", "index", "shard 000000000002"] {
                world.replies[name]?.after = 0
            }
            world.replies["predictions"] = Reply(after: 0, says: .fresh(try tour("tour-chance", "predictions")))
            world.run.show(try school("000000000002"))
            world.run.front(true)
            if wasRead {
                world.run(until: 59_000)
            }
            world.replies["closings"] = Reply(after: 0, says: .file(bytes(next)))
            var leads: Set<String> = []
            world.watch = { leads.insert($0.step.model?.posted?.word.drawnString ?? ($0.step.model?.lead == .chance ? "chance" : "none")) }
            let first: Int64 = wasRead ? 60_000 : 0
            world.run(until: first + 3_600_000)
            let times: [Int64] = [0, 60_000, 180_000, 420_000, 900_000, 1_500_000, 2_100_000, 2_700_000, 3_300_000]
            XCTAssertEqual(world.times("list again"), times.map { $0 + first })
            XCTAssertNotNil(world.run.record)
            if wasRead {
                XCTAssertEqual(leads, ["Closed"])
                XCTAssertEqual(world.step.model?.update?.drawnString, "Updated 6:50\u{A0}AM")
            } else {
                XCTAssertFalse(leads.contains("Closed"))
                XCTAssertEqual(world.step.model?.lead, .chance)
            }
        }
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

/// The made-up files a run is driven with, and the world where every one of them answers.
struct RunFiles {
    func tour(_ name: String, _ part: String) throws -> LiveRunTests.Object {
        let file = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("tour/\(name).json")) as? LiveRunTests.Object)
        return try XCTUnwrap(file[part] as? LiveRunTests.Object)
    }

    func bytes(_ file: LiveRunTests.Object) -> Data {
        return (try? JSONSerialization.data(withJSONObject: file)) ?? Data()
    }

    /// The site's list for a directory.
    func list(_ edition: LiveRunTests.Object = LiveRunTests.edition) -> Data {
        return bytes(["schema_version": 1, "directory": edition, "files": ["schools/details/index.json": "schools/details/index.0123456789.json"]])
    }

    func index(_ edition: LiveRunTests.Object = LiveRunTests.edition) -> Data {
        return bytes(["schema_version": 1, "directory": edition, "shards": 1, "first_ids": ["000000000001"], "files": ["0.0123456789.json"]])
    }

    /// The shard of the first `count` schools: each closed or not by the closings file's places.
    func shard(_ edition: LiveRunTests.Object = LiveRunTests.edition, ids: [String] = ["000000000001", "000000000002"]) -> Data {
        let names = ["000000000001": "Synthetic Elementary School A", "000000000002": "Synthetic Middle School B"]
        let rows: [[Any]] = ids.map { id in
            [id, names[id] ?? "Synthetic Academy D", 0, 0, "0000001", "Synthetic District One", NSNull(), NSNull(), "GA", NSNull(), NSNull(), "06", "08", NSNull(), NSNull(), [Any]()]
        }
        let shown: [[Any]] = ids.map { [names[$0] ?? "Synthetic Academy D", "Synthetic District One"] }
        return bytes(["schema_version": 1, "directory": edition, "first": 0, "rows": rows, "shown": shown])
    }

    /// A world where every file answers: Synthetic Middle School B closed today.
    func closedWorld() throws -> LiveRunTests.World {
        let world = LiveRunTests.World()
        world.replies = [
            "closings": LiveRunTests.Reply(says: .file(bytes(try tour("tour-closed", "closings")))),
            "predictions": LiveRunTests.Reply(after: 300, says: .file(bytes(try tour("tour-chance", "predictions")))),
            "season": LiveRunTests.Reply(says: .file(bytes(try tour("tour-closed", "season")))),
            "list": LiveRunTests.Reply(says: .file(list())),
            "index": LiveRunTests.Reply(says: .file(index())),
            "shard 000000000001": LiveRunTests.Reply(says: .file(shard())),
            "shard 000000000002": LiveRunTests.Reply(says: .file(shard())),
        ]
        return world
    }

    func school(_ id: String) throws -> HomeSchool {
        return try XCTUnwrap(HomeSchool.from(Data(id.utf8)))
    }
}
