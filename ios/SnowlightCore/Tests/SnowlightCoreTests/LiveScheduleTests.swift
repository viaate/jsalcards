import Foundation
import XCTest
@testable import SnowlightCore

/// When the app reads the live files and when My School shows again (State/LiveSchedule.swift,
/// route step 1c): the site's "newer only" rules for both files, its pace and its turn timer's
/// wait, for every case of newer.json; and the schedule driven by fake clocks: what is read
/// next and how long until the screen shows again, from the reads so far and the model's next
/// change; a 429 backs off; a 304 counts as unchanged; a wall clock set back holds no read off,
/// and one that jumped ahead (a sleep) makes the reads due; back online, the closings file is
/// read at once and the other two keep their own pace.
final class LiveScheduleTests: XCTestCase {
    /// `ms` after `start` on both clocks, the forward one started at 0.
    private func moment(_ start: Int64, _ ms: Int64) -> LiveMoment {
        return LiveMoment(wall: start + ms, monotonic: ms)
    }

    private func cases(_ kind: String) throws -> [[GoldenValue]] {
        let golden = try GoldenFile.family("newer")
        var found: [[GoldenValue]] = []
        for value in golden.cases {
            if let read = kindOf(value), read.kind == kind {
                found.append(read.entries)
            }
        }
        XCTAssertFalse(found.isEmpty, "newer.json holds no \(kind) case.")
        return found
    }

    /// A copy of a pipeline file stamped `stamp`, as the generator makes it; nil for none.
    private func stamped(_ path: String, _ stamp: GoldenValue) throws -> JSONValue? {
        guard stamp != .null else {
            return nil
        }
        let change = GoldenValue.array([.array([.array([.string("generated_at")]), stamp])])
        return try XCTUnwrap(withChanges(try SiteFixture.json(path), change), "\(path) stamped \(stamp)")
    }

    /// Which file a rule kept, in the family's words.
    private func which<File: Equatable>(_ kept: File?, prev: File?, next: File?) -> GoldenValue {
        guard let found = kept else {
            return .null
        }
        if found == prev {
            return .string("prev")
        }
        return found == next ? .string("next") : .string("neither")
    }

    func testNewerAsTheSite() throws {
        let differences = Differences()
        // ["closings", prev, next, answer]
        for entries in try cases("closings") {
            differences.compared()
            guard entries.count == 4 else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            let prev = try stamped("schemas/examples/synthetic-closings.json", entries[1]).flatMap { parseClosings($0) }
            let next = try stamped("live/golden/synthetic_closings.json", entries[2]).flatMap { parseClosings($0) }
            if (prev == nil) != (entries[1] == .null) || (next == nil) != (entries[2] == .null) {
                differences.note("\(entries): a file the app's reader refuses")
                continue
            }
            let mine = which(newerClosings(prev, next), prev: prev, next: next)
            if mine != entries[3] {
                differences.note("\(entries): the site keeps \(entries[3]), the app \(mine)")
            }
        }
        // ["predictions", prev, next, answer]
        for entries in try cases("predictions") {
            differences.compared()
            guard entries.count == 4 else {
                differences.note("a case this test cannot read: \(entries)")
                continue
            }
            let prev = try stamped("schemas/examples/synthetic-predictions.json", entries[1]).flatMap { parsePredictions($0) }
            let next = try stamped("predict/golden/synthetic_predictions.json", entries[2]).flatMap { parsePredictions($0) }
            if (prev == nil) != (entries[1] == .null) || (next == nil) != (entries[2] == .null) {
                differences.note("\(entries): a file the app's reader refuses")
                continue
            }
            let mine = which(newerPredictions(prev, next), prev: prev, next: next)
            if mine != entries[3] {
                differences.note("\(entries): the site keeps \(entries[3]), the app \(mine)")
            }
        }
        differences.report("newer")
    }

    func testThePaceIsTheSites() throws {
        let found = try cases("pace")
        XCTAssertEqual(found.count, 1)
        let pace = try XCTUnwrap(found.first.flatMap { element($0, 1) })
        XCTAssertEqual(pace.at(["closingsEvery"]), .number(Double(LivePace.closingsEvery)))
        XCTAssertEqual(pace.at(["closingsTimeout"]), .number(Double(LivePace.closingsTimeout)))
        XCTAssertEqual(pace.at(["chancesEvery"]), .number(Double(LivePace.chancesEvery)))
        XCTAssertEqual(pace.at(["chancesTimeout"]), .number(Double(LivePace.chancesTimeout)))
        XCTAssertEqual(pace.at(["seasonEvery"]), .number(Double(LivePace.seasonEvery)))
        XCTAssertEqual(pace.at(["copyWait"]), .number(Double(KeptRules.wait)))
        XCTAssertEqual(pace.at(["copyAge"]), .number(Double(KeptRules.recordAge)))
        XCTAssertEqual(pace.at(["chanceAge"]), .number(Double(predictionsFreshMs)))
        XCTAssertEqual(LiveSchedule.every(.closings), LivePace.closingsEvery)
        XCTAssertEqual(LiveSchedule.every(.predictions), LivePace.chancesEvery)
        XCTAssertEqual(LiveSchedule.every(.season), LivePace.seasonEvery)
        XCTAssertEqual(LiveSchedule.timeout(.closings), LivePace.closingsTimeout)
        XCTAssertEqual(LiveSchedule.timeout(.predictions), LivePace.chancesTimeout)
    }

    func testTheTurnTimersWait() throws {
        // ["turn", now, at, wait]
        for entries in try cases("turn") {
            guard entries.count == 4, let now = inputInstant(entries[1]) else {
                XCTFail("newer: a turn case this test cannot read: \(entries)")
                continue
            }
            // An instant the site cannot hold ("NaN") is none for the app: no timer either way.
            let at = inputInstant(entries[2])
            XCTAssertEqual(golden(turnWait(at, now: now)), entries[3], "the turn timer's wait for \(entries[2]) at \(now)")
        }
    }

    /// Thirty minutes on fake clocks that agree, the screen woken only when the schedule says:
    /// the closings file every minute, the predictions file every five, the season file every
    /// ten; and the screen shows again at the model's next change, 250 ms after it.
    func testTheReadsAndTheRedraws() throws {
        let start = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z"))
        var schedule = LiveSchedule()
        XCTAssertEqual(schedule.reads(at: moment(start, 0)), [.closings, .predictions, .season], "a screen just opened reads every file")
        XCTAssertEqual(schedule.nextWake(nextChange: nil, now: moment(start, 0)), 0)
        var elapsed: Int64 = 0
        var counts: [LiveFile: Int] = [:]
        var wakes = 0
        while elapsed <= 30 * 60_000 {
            for file in schedule.reads(at: moment(start, elapsed)) {
                schedule.begin(file, at: moment(start, elapsed))
                schedule.end(file, .newer)
                counts[file, default: 0] += 1
            }
            let wait = schedule.nextWake(nextChange: nil, now: moment(start, elapsed))
            XCTAssertGreaterThan(wait, 0, "the schedule wakes the screen again later")
            elapsed += wait
            wakes += 1
        }
        XCTAssertEqual(counts[.closings], 31)
        XCTAssertEqual(counts[.predictions], 7)
        XCTAssertEqual(counts[.season], 4)
        XCTAssertEqual(wakes, 31, "woken once a minute, for the closings file")
        // A turn before the next read: shown again 250 ms after it.
        var fresh = LiveSchedule()
        for file in LiveFile.allCases {
            fresh.begin(file, at: moment(start, 0))
            fresh.end(file, .newer)
        }
        XCTAssertEqual(fresh.nextWake(nextChange: start + 30_000, now: moment(start, 0)), 30_250)
        // A turn after the next read: woken for the read first.
        XCTAssertEqual(fresh.nextWake(nextChange: start + 90_000, now: moment(start, 0)), 60_000)
        // A turn already gone: at once, and the slack.
        XCTAssertEqual(fresh.nextWake(nextChange: start - 1, now: moment(start, 0)), 250)
        XCTAssertEqual(fresh.reads(at: moment(start, 59_999)), [], "nothing is read before its minute")
        XCTAssertEqual(fresh.reads(at: moment(start, 60_000)), [.closings])
        XCTAssertEqual(fresh.reads(at: moment(start, 300_000)), [.closings, .predictions])
        XCTAssertEqual(fresh.reads(at: moment(start, 600_000)), [.closings, .predictions, .season])
    }

    /// A 429 from the host: the next read of that file waits twice its pace, then four times,
    /// then six at most; any other answer brings it back to its pace.
    func testATooManyBacksOff() throws {
        let start = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z"))
        var schedule = LiveSchedule()
        var elapsed: Int64 = 0
        for expected: Int64 in [2, 4, 6, 6] {
            schedule.begin(.closings, at: moment(start, elapsed))
            schedule.end(.closings, .tooMany)
            XCTAssertEqual(schedule.period(.closings), expected * LivePace.closingsEvery)
            XCTAssertEqual(schedule.untilDue(.closings, at: moment(start, elapsed)), expected * LivePace.closingsEvery)
            elapsed += expected * LivePace.closingsEvery
            XCTAssertEqual(schedule.reads(at: moment(start, elapsed - 1)), [.predictions, .season], "held off until its stretched period")
            XCTAssertEqual(schedule.reads(at: moment(start, elapsed)), [.closings, .predictions, .season])
        }
        schedule.begin(.closings, at: moment(start, elapsed))
        schedule.end(.closings, .failed)
        XCTAssertEqual(schedule.period(.closings), LivePace.closingsEvery, "a failed read is no 429")
        schedule.begin(.predictions, at: moment(start, elapsed))
        schedule.end(.predictions, .tooMany)
        XCTAssertEqual(schedule.period(.predictions), 2 * LivePace.chancesEvery)
        XCTAssertEqual(schedule.period(.closings), LivePace.closingsEvery, "each file backs off on its own")
    }

    /// A 304 counts as unchanged: the file held is kept, the pace is the pace, and a run of
    /// 429s ends.
    func testAnUnchangedCountsAsARead() throws {
        let start = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z"))
        var schedule = LiveSchedule()
        schedule.begin(.closings, at: moment(start, 0))
        schedule.end(.closings, .tooMany)
        schedule.begin(.closings, at: moment(start, 120_000))
        schedule.end(.closings, .unchanged)
        XCTAssertEqual(schedule.untilDue(.closings, at: moment(start, 120_000)), 60_000)
        XCTAssertEqual(schedule.reads(at: moment(start, 180_000)), [.closings, .predictions, .season])
        // The file held stays: the same file again is not newer.
        let held = try XCTUnwrap(parseClosings(try SiteFixture.json("schemas/examples/synthetic-closings.json")))
        XCTAssertEqual(newerClosings(held, held), held)
        XCTAssertEqual(newerClosings(held, nil), held, "a failed read keeps what is held")
    }

    /// The wall clock set anew: by a minute or more, either way, against the one that only moves forward.
    func testAClockSetAnew() throws {
        let start = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z"))
        let hour: Int64 = 3_600_000
        let first = moment(start, 0)
        for by: Int64 in [60_000, -60_000, 3 * hour, -hour] {
            XCTAssertTrue(LiveMoment(wall: start + hour + by, monotonic: hour).isSetAnew(since: first), "\(by)")
        }
        for by: Int64 in [59_999, -59_999, 0] {
            XCTAssertFalse(LiveMoment(wall: start + hour + by, monotonic: hour).isSetAnew(since: first), "\(by)")
        }
    }

    /// The phone's wall clock set back an hour just after every file was read (data/live.ts
    /// `elapsed`: "A wall clock set back counts nothing"): each file is still read at its pace,
    /// by the clock that only moves forward, and the screen is woken for it. The wall clock
    /// moved ahead while the forward one stood still (the phone slept): every file whose period
    /// passed on the wall clock is read at once. The model's next change stays on the wall
    /// clock, as the site's turn timer's does.
    func testAClockSetBackHoldsNoReadOff() throws {
        let start = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z"))
        let hour: Int64 = 3_600_000
        var schedule = LiveSchedule()
        for file in LiveFile.allCases {
            schedule.begin(file, at: LiveMoment(wall: start, monotonic: 0))
            schedule.end(file, .newer)
        }
        // Set back an hour, 30 s on.
        let back = LiveMoment(wall: start - hour + 30_000, monotonic: 30_000)
        XCTAssertEqual(schedule.reads(at: back), [])
        XCTAssertEqual(schedule.nextWake(nextChange: nil, now: back), 30_000, "woken by the forward clock, not an hour and a minute on")
        XCTAssertEqual(schedule.reads(at: LiveMoment(wall: start - hour + 60_000, monotonic: 60_000)), [.closings])
        XCTAssertEqual(schedule.reads(at: LiveMoment(wall: start - hour + 300_000, monotonic: 300_000)), [.closings, .predictions])
        XCTAssertEqual(schedule.reads(at: LiveMoment(wall: start - hour + 600_000, monotonic: 600_000)), [.closings, .predictions, .season])
        // The next change, a turn 30 minutes on by the clock the file was read at: now an hour and
        // a half away on the wall clock, so the read comes first.
        XCTAssertEqual(schedule.nextWake(nextChange: start + 30 * 60_000, now: back), 30_000)
        // A turn 10 s away on the wall clock as it now stands: shown again then.
        XCTAssertEqual(schedule.nextWake(nextChange: back.wall + 10_000, now: back), 10_250)
        // The phone slept 6 minutes: the forward clock moved 1 s, the wall clock 6 minutes.
        let slept = LiveMoment(wall: start + 360_000, monotonic: 1_000)
        XCTAssertEqual(schedule.reads(at: slept), [.closings, .predictions])
        XCTAssertEqual(schedule.nextWake(nextChange: nil, now: slept), 0)
        // Read at once on waking: each file's period starts again from then on both clocks.
        for file in schedule.reads(at: slept) {
            schedule.begin(file, at: slept)
            schedule.end(file, .newer)
        }
        XCTAssertEqual(schedule.reads(at: slept), [])
        XCTAssertEqual(schedule.nextWake(nextChange: nil, now: slept), 60_000)
        // The season file, read at the start, is due 10 minutes after it on the wall clock.
        XCTAssertEqual(schedule.untilDue(.season, at: slept), 240_000)
    }

    /// Back online (data/live.ts `pollWhileVisible`'s `online`, :386-392, which renews the page's
    /// one closings reader, `renew`, :574-581): the closings file is read at once, whatever is
    /// left of its period. The predictions file waits for its own five minutes from its last
    /// read (app/school.ts:1256-1272, data/live.ts:715-719), and the season file for its own
    /// ten: the site never reads it again for coming back. A run of 429s is kept, so a 429
    /// again stretches further.
    func testBackOnlineReadsOnlyTheClosingsFileAtOnce() throws {
        let start = try XCTUnwrap(parseInstant("2027-01-12T11:55:00Z"))
        var schedule = LiveSchedule()
        for file in LiveFile.allCases {
            schedule.begin(file, at: moment(start, 0))
            schedule.end(file, file == .closings ? .tooMany : .newer)
        }
        XCTAssertEqual(schedule.reads(at: moment(start, 10_000)), [])
        schedule.online()
        XCTAssertEqual(schedule.reads(at: moment(start, 10_000)), [.closings], "only the closings file is read at once")
        XCTAssertEqual(schedule.untilDue(.predictions, at: moment(start, 10_000)), LivePace.chancesEvery - 10_000, "the predictions file keeps its own pace")
        XCTAssertEqual(schedule.untilDue(.season, at: moment(start, 10_000)), LivePace.seasonEvery - 10_000, "the season file keeps its own pace")
        XCTAssertEqual(schedule.nextWake(nextChange: start + 60_000, now: moment(start, 10_000)), 0)
        for file in schedule.reads(at: moment(start, 10_000)) {
            schedule.begin(file, at: moment(start, 10_000))
            schedule.end(file, .tooMany)
        }
        XCTAssertEqual(schedule.period(.closings), 4 * LivePace.closingsEvery, "the second 429 in a row")
        XCTAssertEqual(schedule.nextWake(nextChange: nil, now: moment(start, 10_000)), 4 * LivePace.closingsEvery)
        // Coming back again before its five minutes reads the closings file again, and still
        // not the other two.
        schedule.online()
        XCTAssertEqual(schedule.reads(at: moment(start, 20_000)), [.closings])
        // Each of the other two is read at its own pace from its last read, not from coming back.
        XCTAssertEqual(schedule.reads(at: moment(start, LivePace.chancesEvery - 1)), [.closings])
        XCTAssertEqual(schedule.reads(at: moment(start, LivePace.chancesEvery)), [.closings, .predictions])
        XCTAssertEqual(schedule.reads(at: moment(start, LivePace.seasonEvery - 1)), [.closings, .predictions])
        XCTAssertEqual(schedule.reads(at: moment(start, LivePace.seasonEvery)), [.closings, .predictions, .season])
    }
}
