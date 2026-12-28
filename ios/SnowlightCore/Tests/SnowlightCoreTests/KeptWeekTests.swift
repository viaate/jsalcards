import Foundation
import XCTest
@testable import SnowlightCore

/// A whole made-up week, walked by the minute (lead ruling R39): a school's closings posted, changed and
/// taken back, a new directory in the middle of it, which the site's files are of one after the other, the
/// pipeline's files as they stood at each minute, and
/// a phone whose app is opened, put away and ended at any step, on a good network, a slow one, a silent one
/// and none, with its clock set back for a while. At every step of the app and at every minute, the page of My School is
/// compared with an oracle.
///
/// The oracle (`Oracle.page`) is written from the rules alone, in this file, and calls none of the app's: what
/// the phone was given and when, the two clocks, and the days of a school in Chicago by plain arithmetic. It
/// shares the names of the fake network's reads with the app, and nothing that decides.
final class KeptWeekTests: XCTestCase {
    typealias World = LiveRunTests.World
    typealias Reply = LiveRunTests.Reply
    typealias Object = LiveRunTests.Object

    /// How many phones' weeks are walked: one, which comes by every kind of page and takes a few seconds, since every
    /// Mac job runs it too. Raise it by hand for a longer walk after a change of the rules.
    private static let weeks: UInt64 = 1
    private static let minute: Int64 = 60_000
    private static let hour: Int64 = 3_600_000
    private static let day: Int64 = 86_400_000
    /// Monday, January 11, 2027, 6:00 AM in Chicago.
    private static let monday: Int64 = parseInstant("2027-01-11T12:00:00Z") ?? 0

    // The week as it was ------------------------------------------------------------------------------

    /// What the site's data hosts have at a true moment.
    private struct Week {
        let files = RunFiles()

        /// A moment by its day (0 for Monday the 11th) and its time in Chicago.
        static func at(_ day: Int64, _ hour: Int64, _ minute: Int64 = 0) -> Int64 {
            return KeptWeekTests.monday + day * KeptWeekTests.day + (hour - 6) * KeptWeekTests.hour + minute * KeptWeekTests.minute
        }

        static func date(_ day: Int64) -> String {
            return "2027-01-\(11 + day)"
        }

        /// The posts for the school shown: from when, until when, for which day and which status.
        private static let posts: [(from: Int64, until: Int64, day: Int64, status: Int)] = [
            (at(0, 20, 50), at(9, 0), 1, 0), // Tuesday closed, posted on Monday evening
            (at(1, 19, 10), at(2, 5, 10), 2, 1), // Wednesday delayed, on Tuesday evening
            (at(2, 5, 10), at(2, 6, 20), 2, 0), // then closed, before dawn
            // and at 6:20 AM taken back.
            (at(2, 13, 40), at(9, 0), 3, 0), // Thursday closed, posted in Wednesday's early afternoon
            (at(4, 5, 40), at(4, 8, 50), 4, 2), // Friday remote; at 8:50 AM an emptied file takes everything back
            (at(4, 14, 0), at(9, 0), 7, 0), // the Monday after, on Friday afternoon
        ]

        /// The site's new directory, in which the school has another place: from Wednesday night on the closings file is
        /// of it, from Thursday before dawn what the site has of the school, and from the middle of the morning the
        /// predictions file. In life these are minutes apart; here a phone is opened at every hour between them.
        static let edition = at(2, 21, 0)
        static let siteEdition = at(3, 6, 0)
        static let chancesEdition = at(3, 10, 0)

        static func directory(_ now: Int64, since: Int64 = edition) -> Object {
            return now < since ? LiveRunTests.edition : LiveRunTests.nextEdition
        }

        static func place(_ now: Int64) -> Int {
            return now < edition ? 1 : 2
        }

        /// The closings file made in the last ten minutes: the school's posts, and one of the school that has its
        /// place in the other directory, whose status is never this school's.
        func closings(_ now: Int64) -> (tag: Data, body: Data) {
            let made = now - (now - KeptWeekTests.monday) % (10 * KeptWeekTests.minute)
            var days: [Object] = []
            if made < Week.at(4, 8, 50) || made >= Week.at(4, 14, 0) {
                let today = Day.of(made, offset: Day.chicago)
                for day in today...today + 2 {
                    let own = Week.posts.first { $0.day == day && $0.from <= made && made < $0.until }
                    var rows: [(place: Int, status: Int)] = [(place: 3 - Week.place(made), status: 3)]
                    if let post = own {
                        rows.append((place: Week.place(made), status: post.status))
                    }
                    rows.sort { $0.place < $1.place }
                    let gaps = rows.enumerated().map { $0.offset == 0 ? $0.element.place : $0.element.place - rows[$0.offset - 1].place - 1 }
                    let shifted = rows.filter { $0.status == 1 || $0.status == 3 }
                    days.append([
                        "day": Week.date(day), "gaps": gaps, "statuses": rows.map { $0.status }, "announced": rows.map { _ in 3 },
                        "reasons": rows.map { _ in NSNull() }, "shifts": shifted.map { _ in 120 }, "clocks": shifted.map { _ in NSNull() },
                    ])
                }
            }
            let stamp = World.instant(made)
            return (Data("c\(stamp)".utf8), files.bytes(["schema_version": 1, "generated_at": stamp, "directory": Week.directory(made), "days": days]))
        }

        /// The chance of no school of each day, in hundredths; none on the weekend.
        static let chances: [Int64: Int] = [0: 12, 1: 62, 2: 34, 3: 71, 4: 55, 7: 21]

        /// The predictions file made in the last half hour: the school's today and tomorrow then.
        func predictions(_ now: Int64) -> (tag: Data, body: Data) {
            let made = now - (now - KeptWeekTests.monday) % (30 * KeptWeekTests.minute)
            let first = Day.of(made, offset: Day.chicago)
            let days = [first, first + 1]
            let told: [Object] = days.map { day in
                guard let chance = Week.chances[day] else {
                    return ["state": "no_threat"]
                }
                return ["state": "forecast", "p_no_school": Double(chance) / 100, "p_delay": 0, "reasons": [Any]()]
            }
            let stamp = World.instant(made)
            return (Data("p\(stamp)".utf8), files.bytes([
                "schema_version": 1, "generated_at": stamp, "directory": Week.directory(made, since: Week.chancesEdition), "days": days.map { Week.date($0) },
                "districts": [["district": 0, "time_zone": "America/Chicago", "neighbors": [Any](), "days": told] as Object],
            ]))
        }

        /// The site's own directory at a moment, which its list, its index and its shards are of.
        static func site(_ now: Int64) -> Object {
            return directory(now, since: siteEdition)
        }

        func shard(_ now: Int64) -> Data {
            let ids = now < Week.siteEdition ? ["000000000001", "000000000002"] : ["000000000000", "000000000001", "000000000002"]
            return files.shard(Week.site(now), ids: ids)
        }
    }

    /// Days by plain arithmetic: numbered from Monday the 11th, winter time all week.
    private enum Day {
        static let chicago: Int64 = -6
        static let contiguous: [Int64] = [-5, -6, -7, -7, -8]

        static func clock(_ now: Int64, offset: Int64) -> (day: Int64, minute: Int64) {
            let local = now + offset * KeptWeekTests.hour - (parseInstant("2027-01-11T00:00:00Z") ?? 0)
            let day = local >= 0 ? local / KeptWeekTests.day : (local + 1) / KeptWeekTests.day - 1
            return (day, (local - day * KeptWeekTests.day) / KeptWeekTests.minute)
        }

        static func of(_ now: Int64, offset: Int64) -> Int64 {
            return clock(now, offset: offset).day
        }

        /// The day the map is about on a clock: tomorrow from 3:30 PM.
        static func map(_ now: Int64, offset: Int64) -> Int64 {
            let local = clock(now, offset: offset)
            return local.minute >= 15 * 60 + 30 ? local.day + 1 : local.day
        }

        /// The day that is today on every clock of the contiguous US, summer time or not; nil overnight.
        static func everywhere(_ now: Int64) -> Int64? {
            let east = of(now, offset: -4)
            return east == of(now, offset: -8) ? east : nil
        }
    }

    // The oracle ----------------------------------------------------------------------------------------

    /// A page, as far as it says anything of the school's day.
    private enum Page: Equatable {
        case posted(Int, Int64)
        case chance(Int)
        /// The other of today and tomorrow, by its day.
        case other(Int64)
        case nothing
        case unsaid
        case waiting
        case cantReach
    }

    /// What the phone was given of a file, as its own notebook has it.
    private struct Given {
        var made: Int64
        var edition: Int64
        /// Status by day, for closings; chance by day, for predictions.
        var says: [Int64: Int]
        var days: [Int64] = []
        /// When it was first had, by the wall clock and by this launch's own.
        var wall: Int64
        var forward: Int64
        /// Whether this launch's network brought it, or said it is the newest.
        var isFresh: Bool
        var isWritten: Bool
    }

    /// The rules, over what the phone was given.
    private struct Oracle {
        var closings: Given?
        var predictions: Given?
        /// The last closings file held of each other edition before the newest one's, by its edition.
        var closingsBefore: [Int64: Given] = [:]
        /// The editions this launch has had a predictions file of, each of which has the school's clock.
        var clocks: Set<Int64> = []
        /// The editions this launch has had the school's record of: its place in each is known.
        var places: Set<Int64> = []
        /// The edition the school's record is of, and whether the phone has written it.
        var record: Int64?
        var isRecordWritten = false
        /// What is on the phone, which the next launch begins with.
        var kept: (closings: Given?, predictions: Given?, record: Int64?)
        // This launch.
        var hasOpened = false
        var isOnline = true
        var closingsAsked: Int64?
        var closingsEnded: Int64?
        var predictionsAsked: Int64?
        var predictionsEnded: Int64?
        var isRecordTried = false
        /// When a read for the record is over at the latest.
        var recordOver: Int64?
        /// The other directories this launch's live files have told of.
        var toldOf: Set<Int64> = []
        /// Whether a read for the record of a new directory has failed since the live files told of it.
        var hasRecordFailed = false
        /// Back after more than twenty minutes: the first read since of each file held, and when it is over at
        /// the latest.
        var waitsFor: [String: Int64] = [:]

        init() {
            kept = (nil, nil, nil)
        }

        private func ended(_ ended: Int64?, _ asked: Int64?, _ most: Int64, _ now: LiveMoment) -> Bool {
            return ended != nil || asked.map { now.monotonic - $0 >= most } ?? false
        }

        func isSettled(_ now: LiveMoment) -> Bool {
            return ended(closingsEnded, closingsAsked, 20_000, now) && ended(predictionsEnded, predictionsAsked, 60_000, now)
        }

        /// A copy speaks once the first read of the closings file has ended or gone on for 4 s, and says
        /// nothing where it is from later than now.
        private func maySpeak(_ file: Given, _ now: LiveMoment) -> Bool {
            if file.isFresh {
                return true
            }
            return ended(closingsEnded, closingsAsked, 4_000, now) && max(file.made, file.wall) <= now.wall + 2 * minute
        }

        private var minute: Int64 {
            return KeptWeekTests.minute
        }

        func isLive(_ file: Given, _ now: LiveMoment) -> Bool {
            let held = max(0, now.wall - file.wall, now.monotonic - file.forward)
            let age = now.wall - file.made
            return isOnline && file.isFresh && age >= -2 * minute && age <= 20 * minute && held <= 20 * minute
        }

        /// The page at a moment, whether its line may say "Live", and which closings file the line is of.
        func page(_ now: LiveMoment) -> (page: Page, isLive: Bool, line: Given?) {
            let isSettled = self.isSettled(now)
            // Where the data cannot be reached, how old the phone's copy is, until a file has come.
            let last = self.closings.flatMap { !$0.isFresh && maySpeak($0, now) ? $0 : nil }
            guard let edition = record else {
                let isTried = isRecordTried || recordOver.map { now.monotonic >= $0 } ?? false
                return isTried && isSettled ? (.cantReach, false, last) : (.waiting, false, nil)
            }
            var closings = self.closings.flatMap { maySpeak($0, now) ? $0 : nil }
            // While the directory changes, the last file that has the school's place, told as a copy is.
            var isLast = false
            if let newest = closings, newest.edition != edition {
                closings = closingsBefore[edition] ?? (places.contains(newest.edition) ? newest : nil)
                closings?.isFresh = false
                isLast = closings != nil
            }
            let isStale = (self.closings.map { $0.isFresh && $0.edition != edition } ?? false)
                || (self.predictions.map { $0.isFresh && $0.edition != edition } ?? false)
            // The school's own clock is known by any predictions file of a directory its place in is known.
            let hasClock = !clocks.isDisjoint(with: places)
            var today: Int64?
            var mapDay: Int64?
            if hasClock {
                today = Day.of(now.wall, offset: Day.chicago)
                mapDay = Day.map(now.wall, offset: Day.chicago)
            } else {
                today = Day.everywhere(now.wall)
                if let day = today, Day.contiguous.allSatisfy({ Day.map(now.wall, offset: $0) == day }) {
                    mapDay = day
                }
            }
            func status(_ day: Int64?) -> Int? {
                return day.flatMap { closings?.says[$0] }
            }
            // With nothing posted for the school in it, that file is as none.
            if isLast, [mapDay, today, today.map { $0 + 1 }].allSatisfy({ status($0) == nil }) {
                closings = nil
            }
            // The chance: by a file at most 90 minutes old on either clock and no more than 15 ahead, for the first of
            // today and tomorrow with no post that is not under way by 7:30 AM.
            var chance: Int?
            if let file = self.predictions, file.edition == edition, maySpeak(file, now) {
                let age = now.wall - file.made
                let counted = max(0, file.wall - file.made) + now.monotonic - file.forward
                let clock = Day.clock(now.wall, offset: Day.chicago)
                if age <= 90 * minute, counted <= 90 * minute, age >= -15 * minute, file.days.contains(clock.day) {
                    for day in [clock.day, clock.day + 1] where chance == nil && status(day) == nil && file.days.contains(day) {
                        let isAhead = day > clock.day || clock.minute < 7 * 60 + 30
                        if let told = file.says[day], isAhead {
                            chance = told
                        }
                    }
                }
            }
            if let day = mapDay, let posted = status(day), let file = closings {
                return (.posted(posted, day), isLive(file, now), file)
            }
            if let told = chance, let of = self.predictions {
                if let file = closings {
                    // From a copy or beside one the page is not live.
                    return (.chance(told), isLive(file, now) && of.isFresh, file)
                }
                if of.isFresh, isSettled {
                    return (.chance(told), false, nil)
                }
            }
            if let file = closings {
                let near: [Int64] = today.map { [$0, $0 + 1] } ?? []
                if isSettled, let other = near.first(where: { status($0) != nil }) {
                    return (.other(other), isLive(file, now), file)
                }
                // A copy never says that nothing is posted.
                if !file.isFresh {
                    closings = nil
                } else if !isSettled {
                    return (.waiting, isLive(file, now), file)
                } else if mapDay == nil {
                    return (.unsaid, isLive(file, now), file)
                } else {
                    return waitsFor.values.allSatisfy { now.monotonic >= $0 } ? (.nothing, isLive(file, now), file) : (.waiting, isLive(file, now), file)
                }
            }
            if !isSettled || (isStale && !hasRecordFailed) {
                return (.waiting, false, nil)
            }
            return (.cantReach, false, last)
        }
    }

    // The walk ------------------------------------------------------------------------------------------

    private enum Net: CaseIterable {
        case good
        case slow
        case silent
        case none
    }

    /// Chance by arithmetic: the same walk every time.
    private struct Dice {
        var state: UInt64

        mutating func roll(_ sides: Int) -> Int {
            state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
            return Int((state >> 33) % UInt64(sides))
        }
    }

    /// One phone's week.
    private final class Walk {
        let week = Week()
        let phone = LiveRunTests.Phone()
        var oracle = Oracle()
        var dice: Dice
        var net = Net.good
        /// How far the phone's clock is behind the true one.
        var behind: Int64 = 0
        /// The true moment the launch began.
        var began: Int64 = 0
        var world: World?
        private(set) var launches = 0
        private(set) var steps = 0
        private(set) var faults: [String] = []
        /// How often each page was right, by its name and whether a copy told it.
        private(set) var seen: [String: Int] = [:]
        private var pending: [KeptItem: (Given?, Int64?)] = [:]

        init(seed: UInt64) {
            dice = Dice(state: seed)
            phone.writes = 40
        }

        func truth(_ world: World) -> Int64 {
            return began + world.now
        }

        /// Opens the app at a true moment.
        func launch(at now: Int64) throws {
            let world = World()
            self.world = world
            launches += 1
            began = now
            world.phone = phone
            world.wallFrom = now - behind
            pending = [:]
            // What is on the phone is what a launch begins with, none of it this launch's own.
            let kept = oracle.kept
            oracle = Oracle()
            oracle.kept = kept
            world.network = { [unowned self, unowned world] name, tag in self.answer(name, tag, world) }
            world.heard = { [unowned self, unowned world] name, end in self.hear(name, end, world) }
            world.wrote = { [unowned self] item in self.wrote(item) }
            world.watch = { [unowned self] world in self.look(world, isStep: true) }
            setNet(net)
            world.show(try week.files.school("000000000002"))
            world.run.front(true)
        }

        func setNet(_ next: Net) {
            let isOnline = next != .none
            net = next
            if oracle.isOnline != isOnline {
                oracle.isOnline = isOnline
                world?.run.online(isOnline)
            }
        }

        /// The network's answer to a read, by the state it is in as the read begins.
        private func answer(_ name: String, _ tag: Data?, _ world: World) -> Reply {
            let now = truth(world)
            if name == "closings", oracle.closingsAsked == nil {
                oracle.closingsAsked = world.now
            }
            if name == "predictions", oracle.predictionsAsked == nil {
                oracle.predictionsAsked = world.now
            }
            if name.hasPrefix("list") || name.hasPrefix("index") || name.hasPrefix("shard") {
                oracle.recordOver = oracle.recordOver ?? world.now + 20_000
            }
            switch net {
            case .none:
                return Reply(after: 30, says: .nothing)
            case .silent:
                return Reply(says: .never)
            case .good, .slow:
                break
            }
            let isSlow = net == .slow
            switch name {
            case "closings", "predictions":
                let file = name == "closings" ? week.closings(now) : week.predictions(now)
                let after: Int64 = name == "closings" ? (isSlow ? 9_000 : 120) : (isSlow ? 40_000 : 700)
                return Reply(after: after, says: tag == file.tag ? .unchanged : .file(file.body), tag: file.tag)
            case "list", "list again":
                return Reply(after: isSlow ? 5_000 : 90, says: .file(week.files.list(Week.site(now))))
            case "index":
                return Reply(after: isSlow ? 5_000 : 90, says: .file(week.files.index(Week.site(now))))
            case "season":
                return Reply(after: 100, says: .nothing)
            default:
                return Reply(after: isSlow ? 5_000 : 90, says: .file(week.shard(now)))
            }
        }

        private func edition(_ directory: DirectoryStamp) -> Int64 {
            return directory.generatedOn == "2026-09-24" ? 0 : 1
        }

        /// What the oracle is told as the phone puts its copies in the app's hands.
        private func open(_ world: World) {
            guard !oracle.hasOpened, world.now >= phone.opens else {
                return
            }
            oracle.hasOpened = true
            for (path, file) in [(\Oracle.closings, oracle.kept.closings), (\Oracle.predictions, oracle.kept.predictions)] {
                if var copy = file, oracle[keyPath: path] == nil {
                    copy.isFresh = false
                    copy.forward = world.now - max(0, world.moment.wall - copy.wall)
                    oracle[keyPath: path] = copy
                    if path == \Oracle.predictions {
                        oracle.clocks.insert(copy.edition)
                    }
                }
            }
            oracle.record = oracle.record ?? oracle.kept.record
            oracle.places.formUnion([oracle.record].compactMap { $0 })
        }

        private func hear(_ name: String, _ end: LiveEnd, _ world: World) {
            open(world)
            let now = world.moment
            switch name {
            case "closings":
                oracle.closingsEnded = oracle.closingsEnded ?? world.now
                oracle.waitsFor[name] = nil
                take(\Oracle.closings, end, now)
            case "predictions":
                oracle.predictionsEnded = oracle.predictionsEnded ?? world.now
                oracle.waitsFor[name] = nil
                take(\Oracle.predictions, end, now)
            case "season":
                break
            default:
                if end == .failed || end == .wrong {
                    oracle.isRecordTried = true
                    oracle.hasRecordFailed = true
                }
                if case .brought(let brought) = end, case .list(let files) = brought.what, let live = oracle.closings, live.isFresh,
                   live.edition != oracle.record, edition(files.directory) == oracle.record {
                    // The site has not the new directory yet: that look brought nothing.
                    oracle.hasRecordFailed = true
                }
                if case .brought(let brought) = end, case .shard(let directory, _) = brought.what {
                    oracle.record = edition(directory)
                    oracle.places.insert(edition(directory))
                    oracle.isRecordTried = true
                    oracle.hasRecordFailed = false
                    pending[.record(world.phoneSchool)] = (nil, oracle.record)
                }
            }
        }

        /// A file, or the word that it has not changed. The newest by its own stamp is held, a copy the network has
        /// shown to be the newest from when the phone first had it.
        private func take(_ path: WritableKeyPath<Oracle, Given?>, _ end: LiveEnd, _ now: LiveMoment) {
            switch end {
            case .unchanged:
                oracle[keyPath: path]?.isFresh = true
            case .brought(let brought):
                var next = Given(made: 0, edition: 0, says: [:], wall: now.wall, forward: now.monotonic, isFresh: true, isWritten: false)
                switch brought.what {
                case .closings(let file):
                    next.made = file.generatedAtMs
                    next.edition = edition(file.directory)
                    let place = Week.place(next.edition == 0 ? Week.edition - 1 : Week.edition)
                    for group in file.days {
                        var at = -1
                        for (gap, status) in zip(group.gaps, group.statuses) {
                            at += gap + 1
                            if at == place {
                                next.says[KeptWeekTests.number(group.day)] = status.rawValue
                            }
                        }
                    }
                case .predictions(let file):
                    next.made = file.generatedAtMs
                    next.edition = edition(file.directory)
                    next.days = file.days.map { KeptWeekTests.number($0) }
                    for (day, told) in zip(next.days, file.districts.first?.days ?? []) {
                        if case .forecast(let forecast) = told {
                            next.says[day] = Int((forecast.noSchool * 100).rounded())
                        }
                    }
                default:
                    return
                }
                let had = oracle[keyPath: path]
                let isAhead = had.map { !$0.isFresh && max($0.made, $0.wall) > now.wall + 2 * KeptWeekTests.minute } ?? false
                if let held = had, held.made >= next.made, !isAhead {
                    oracle[keyPath: path]?.isFresh = true
                    next.wall = held.wall
                } else {
                    if path == \Oracle.predictions {
                        // One of another edition that was from later than now was never held.
                        oracle.clocks = isAhead ? [next.edition] : oracle.clocks.union([next.edition])
                    } else {
                        oracle.closingsBefore[next.edition] = nil
                        if let last = had, last.edition != next.edition, !isAhead {
                            oracle.closingsBefore[last.edition] = last
                        }
                    }
                    oracle[keyPath: path] = next
                }
                if let record = oracle.record, let told = oracle[keyPath: path]?.edition, told != record, oracle.toldOf.insert(told).inserted {
                    oracle.hasRecordFailed = false
                }
                if oracle[keyPath: path]?.made == next.made {
                    pending[path == \Oracle.closings ? .live(.closings) : .live(.predictions)] = (next, nil)
                }
            case .tooMany, .failed, .wrong:
                break
            }
        }

        private func wrote(_ item: KeptItem) {
            switch item {
            case .live(.closings):
                oracle.kept.closings = pending[item]?.0
            case .live(.predictions):
                oracle.kept.predictions = pending[item]?.0
            case .record:
                oracle.kept.record = pending[item]?.1
            case .live(.season), .live(.day), .live(.part), .live(.opens), .live(.weatherNow), .live(.busHour), .live(.habits), .live(.standing):
                break
            }
        }

        /// The app's page beside the oracle's.
        func look(_ world: World, isStep: Bool) {
            steps += isStep ? 1 : 0
            open(world)
            guard let model = world.step.model else {
                faults.append("no page")
                return
            }
            let should = oracle.page(world.moment)
            var page = Page.unsaid
            switch model.lead {
            case .posted(let posted):
                let codes: [StatusKey] = [.closed, .delayed, .remote, .earlyDismissal]
                page = .posted(codes.firstIndex(of: posted.status) ?? -1, KeptWeekTests.day(posted.day.drawnString))
            case .chance:
                page = .chance(Int(model.chance?.number.drawnString ?? "") ?? -1)
            case .other(let other):
                page = .other(KeptWeekTests.day(other.day.drawnString))
            case .nothing:
                page = .nothing
            case .held:
                page = .unsaid
            case .loading:
                page = .waiting
            case .cantReach:
                page = .cantReach
            }
            let line = model.update?.drawnString
            var wrong: [String] = []
            if page != should.page {
                wrong.append("the page is \(page), not \(should.page)")
            }
            if (model.header?.name != nil) != (oracle.record != nil) {
                wrong.append("named: \(model.header != nil)")
            }
            if let file = should.line {
                let start = should.isLive ? "Live" : oracle.isOnline ? "Updated" : "Offline"
                if page == .waiting, line == nil, !oracle.waitsFor.isEmpty {
                    // Back in the app, before the closings file was read again.
                } else if line?.hasPrefix(start) != true || line?.contains(KeptWeekTests.clock(file.made)) != true {
                    wrong.append("the line is \(line ?? "none"), not \(start) \(KeptWeekTests.clock(file.made))")
                }
            } else if line != nil {
                wrong.append("a line, \(line ?? "")")
            }
            // What the map and the game are given is this launch's own.
            if world.run.closings != nil, oracle.closings?.isFresh != true {
                wrong.append("a copy was handed on")
            }
            // Another school's page is told by the same rules (State/KeptPages.swift): this very school's, made as one,
            // says what My School says, and where My School says nothing of the day neither does it. Looked at wherever a
            // copy may speak, and at every fourth of the other steps: the Mac jobs have little time.
            if isStep, world.run.keptPages != nil || steps % 4 == 0, let record = world.run.record {
                let twin = schoolPage(world.phoneSchool, row: nil, record: record, isMissing: false, isOut: true, in: ChosenSchools(), world.fed(online: oracle.isOnline)).model
                switch page {
                case .waiting, .cantReach, .unsaid:
                    if twin?.posted != nil || twin?.leadsWithADay != false {
                        wrong.append("as another school's the page tells a day")
                    }
                case .posted, .chance, .other, .nothing:
                    if twin?.lead != model.lead || twin?.update != model.update || twin?.chance != model.chance || twin?.posting != model.posting {
                        wrong.append("as another school's the page is not the same")
                    }
                }
            }
            if !wrong.isEmpty, faults.count < 12 {
                faults.append("launch \(launches), \(World.instant(truth(world))) (\(world.now) ms in, \(net)): " + wrong.joined(separator: "; "))
            }
            var what = "\(page)"
            what = String(what.prefix(while: { $0 != "(" }))
            let isCopy = (page != .cantReach && should.line.map { !$0.isFresh } ?? false) || (page == .chance(-1))
            // Told by the last file that has the school's place, while the newest one is of another directory.
            let isBetween = isCopy && oracle.closings?.isFresh == true && oracle.closings?.edition != oracle.record
            seen[what + (isBetween ? " between" : isCopy ? " copy" : ""), default: 0] += 1
        }

        /// The app runs until a true moment, looked at every minute on the way, a little after it.
        func run(until end: Int64) {
            guard let world = world else {
                return
            }
            while truth(world) < end {
                world.run(until: min(end - began, world.now + KeptWeekTests.minute))
                // A turn of the day is drawn a quarter second after it, as on the site.
                if world.moment.wall % (30 * KeptWeekTests.minute) >= 300 {
                    look(world, isStep: false)
                }
            }
        }

        /// The app is ended, as iOS ends one: what was on its way to the phone's disk is not on it.
        func end() {
            world = nil
        }

        /// The app is put away, and back in front.
        func away(_ ms: Int64) {
            guard let world = world else {
                return
            }
            world.run.front(false)
            world.sleep(ms, forward: false)
            began += ms
            if ms > 20 * KeptWeekTests.minute {
                oracle.waitsFor = [:]
                if oracle.closings?.isFresh == true {
                    oracle.waitsFor["closings"] = world.now + 20_000
                }
                if oracle.predictions?.isFresh == true {
                    oracle.waitsFor["predictions"] = world.now + 60_000
                }
            }
            world.run.front(true)
        }
    }

    private static func number(_ date: String) -> Int64 {
        return (Int64(date.suffix(2)) ?? 0) - 11
    }

    /// The day a day line is of, "Tuesday, January 12".
    private static func day(_ line: String) -> Int64 {
        return (Int64(line.split(separator: " ").last.map(String.init) ?? "") ?? 0) - 11
    }

    /// A moment's clock time in New York, "6:50", as the update line writes it.
    private static func clock(_ made: Int64) -> String {
        let minute = Day.clock(made, offset: -5).minute
        let hour = (minute / 60 + 11) % 12 + 1
        let rest = minute % 60
        return "\(hour):\(rest < 10 ? "0" : "")\(rest)"
    }

    /// The week over and over, each time another phone's: when its app is opened, for how long, how it is
    /// ended and what its network is are the dice's.
    func testAWholeWeekByTheMinute() throws {
        var seen: [String: Int] = [:]
        var launches = 0
        for seed: UInt64 in 1...KeptWeekTests.weeks {
            let walk = Walk(seed: seed)
            var now = KeptWeekTests.monday
            let end = now + 7 * KeptWeekTests.day
            while now < end {
                // Two days in the week the clock is set back, by three hours or by a day.
                let isBack = [2, 5].contains((now - KeptWeekTests.monday) / KeptWeekTests.day) && walk.dice.roll(3) == 0
                walk.behind = isBack ? (walk.dice.roll(2) == 0 ? 3 * KeptWeekTests.hour : KeptWeekTests.day) : 0
                walk.net = Net.allCases[[0, 0, 0, 1, 1, 2, 3, 3][walk.dice.roll(8)]]
                try walk.launch(at: now)
                // From an app ended at any step of its first seconds to one left open for hours.
                let length: Int64
                switch walk.dice.roll(4) {
                case 0:
                    length = Int64(walk.dice.roll(1_500))
                case 1:
                    length = Int64(walk.dice.roll(60_000))
                case 2:
                    length = Int64(walk.dice.roll(40)) * KeptWeekTests.minute
                default:
                    length = Int64(60 + walk.dice.roll(200)) * KeptWeekTests.minute
                }
                walk.run(until: now + length)
                now += length
                if length > 3 * KeptWeekTests.minute, walk.dice.roll(2) == 0 {
                    // Another network, and then a while in the background.
                    walk.setNet(Net.allCases[walk.dice.roll(4)])
                    walk.run(until: now + 5 * KeptWeekTests.minute)
                    now += 5 * KeptWeekTests.minute
                    // Twenty minutes to the minute may count as more: the app counts from its last step.
                    let minutes = walk.dice.roll(90)
                    let away = Int64(minutes == 20 ? 21 : minutes) * KeptWeekTests.minute
                    walk.away(away)
                    now += away
                    walk.run(until: now + 10 * KeptWeekTests.minute)
                    now += 10 * KeptWeekTests.minute
                }
                walk.end()
                // The next launch: at once, or minutes or hours later.
                now += [0, 2_000, Int64(walk.dice.roll(30)) * KeptWeekTests.minute, Int64(walk.dice.roll(200)) * KeptWeekTests.minute][walk.dice.roll(4)]
            }
            XCTAssertEqual(walk.faults, [], "week \(seed)")
            launches += walk.launches
            seen.merge(walk.seen) { $0 + $1 }
        }
        XCTAssertGreaterThan(launches, 100)
        // The walk came by every kind of page, told by the network and told by a copy.
        for page in ["posted", "posted copy", "posted between", "chance", "chance copy", "other", "nothing", "waiting", "cantReach"] {
            XCTAssertGreaterThan(seen[page] ?? 0, 20, "\(page): \(seen)")
        }
        XCTAssertNil(seen["nothing copy"])
    }
}

extension LiveRunTests.World {
    /// The school every walk is of.
    fileprivate var phoneSchool: HomeSchool {
        return HomeSchool(id: "000000000002")
    }
}

extension MySchoolModel {
    /// Whether the page tells anything of a day.
    fileprivate var leadsWithADay: Bool {
        switch lead {
        case .posted, .chance, .other, .nothing:
            return true
        case .held, .loading, .cantReach:
            return false
        }
    }
}
