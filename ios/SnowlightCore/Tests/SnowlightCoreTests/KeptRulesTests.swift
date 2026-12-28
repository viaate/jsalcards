import Foundation
import XCTest
@testable import SnowlightCore

/// Each rule of the phone's copies by itself (State/KeptRules.swift, lead ruling R39).
final class KeptRulesTests: XCTestCase {
    private let day: Int64 = 86_400_000
    private let noon: Int64 = 1_800_000_000_000

    private func school(_ id: String) throws -> HomeSchool {
        return try XCTUnwrap(HomeSchool.from(Data(id.utf8)))
    }

    /// Rule 1: a record is read again once it was had a week, or by a clock since set back.
    func testARecordIsReadAgainAfterAWeek() {
        XCTAssertFalse(KeptRules.renews(held: noon, now: noon))
        XCTAssertFalse(KeptRules.renews(held: noon, now: noon + 7 * day - 1))
        XCTAssertTrue(KeptRules.renews(held: noon, now: noon + 7 * day))
        XCTAssertTrue(KeptRules.renews(held: noon, now: noon - 1))
    }

    /// Rule 2: a school taken off the list takes its record with it, and nothing else.
    func testASchoolTakenOffTakesItsRecordWithIt() throws {
        let a = try school("000000000001")
        let b = try school("000000000002")
        let all: [KeptItem] = KeptItem.files + [.record(a), .record(b)]
        XCTAssertEqual(keptLeftOver(all, saved: [a, b]), [])
        XCTAssertEqual(keptLeftOver(all, saved: [b]), [.record(a)])
        XCTAssertEqual(keptLeftOver(all, saved: []), [.record(a), .record(b)])
        XCTAssertEqual(keptLeftOver([], saved: [a]), [])
    }

    /// Rule 3: not before the first read of the closings file has ended, or 4 s on the clock that only moves
    /// forward, whatever the wall clock is set to.
    func testWhenACopyMaySpeak() {
        let began = LiveMoment(wall: noon, monotonic: 500)
        XCTAssertFalse(KeptRules.maySpeak(ended: false, began: nil, now: began))
        XCTAssertTrue(KeptRules.maySpeak(ended: true, began: nil, now: began))
        for (passed, wall, speaks) in [(Int64(0), Int64(0), false), (3_999, 3_999, false), (4_000, 4_000, true), (3_999, day, false), (4_000, -day, true)] {
            XCTAssertEqual(KeptRules.maySpeak(ended: false, began: began, now: LiveMoment(wall: noon + wall, monotonic: 500 + passed)), speaks)
        }
    }

    /// Rule 4: whatever a copy's age, the line it is told by is not live: by the site's own line.
    func testACopyIsNeverLive() throws {
        for age: Int64 in [0, 60_000, liveFreshMs, day] {
            for online in [true, false] {
                let held = KeptRules.heldMs(0, isCopy: true)
                let state = try updateState(generatedAt: "2027-01-15T08:00:00Z", online: online, zone: "America/New_York", now: noon + age, heldMs: held)
                XCTAssertEqual(state?.live, false)
            }
        }
        XCTAssertEqual(KeptRules.heldMs(5, isCopy: false), 5)
        XCTAssertEqual(KeptRules.heldMs(day, isCopy: true), day)
    }

    /// Rule 5: what a page told from a copy may lead with, by every fixture's own lead.
    func testWhatACopyMayLeadWith() throws {
        var seen: Set<String> = []
        for name in ["tour-closed", "tour-chance", "tour-early-posted", "tour-nothing", "tour-days"] {
            let lead = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil))).lead
            switch lead {
            case .posted:
                seen.insert("posted")
                XCTAssertTrue(KeptRules.mayLead(lead, settled: false, closings: true), name)
            case .chance:
                seen.insert("chance")
                XCTAssertTrue(KeptRules.mayLead(lead, settled: false, closings: true), name)
            case .other:
                seen.insert("other")
                XCTAssertFalse(KeptRules.mayLead(lead, settled: false, closings: true), name)
                XCTAssertTrue(KeptRules.mayLead(lead, settled: true, closings: true), name)
            case .nothing:
                seen.insert("nothing")
                XCTAssertFalse(KeptRules.mayLead(lead, settled: true, closings: true), name)
            case .held, .loading, .cantReach:
                XCTAssertFalse(KeptRules.mayLead(lead, settled: true, closings: true), name)
            }
        }
        XCTAssertEqual(seen, ["posted", "chance", "other", "nothing"])
        for lead in [MySchoolModel.Lead.held(.unsaid), .loading, .cantReach(AppWords.cantReach)] {
            XCTAssertFalse(KeptRules.mayLead(lead, settled: true, closings: true))
        }
    }

    /// Rule 7: a copy first had or made more than two minutes from now on is of a clock that is no more.
    func testACopyFromLaterThanNowIsAsNone() {
        XCTAssertFalse(KeptRules.isAhead(held: noon, made: noon, now: noon))
        XCTAssertFalse(KeptRules.isAhead(held: noon + 120_000, made: nil, now: noon))
        XCTAssertTrue(KeptRules.isAhead(held: noon + 120_001, made: nil, now: noon))
        XCTAssertTrue(KeptRules.isAhead(held: noon, made: noon + 120_001, now: noon))
        XCTAssertFalse(KeptRules.isAhead(held: noon - 30 * day, made: noon - 30 * day, now: noon))
    }

    /// Rule 8: how long a copy was had goes on from when the phone first had it, on both clocks.
    func testHowLongACopyWasHad() {
        let now = LiveMoment(wall: noon, monotonic: 1_000)
        XCTAssertEqual(KeptRules.since(held: noon - 5_000, now: now), LiveMoment(wall: noon - 5_000, monotonic: -4_000))
        XCTAssertEqual(KeptRules.since(held: noon + 60_000, now: now), LiveMoment(wall: noon + 60_000, monotonic: 1_000))
    }

    /// Rule 8: as the file held, none was first had later than now. One a clock ahead dated does not count that
    /// lead as the age of its chance (rule 9), and what has passed since on the clock that only moves forward still counts.
    func testACopyHeldWasHadNoLaterThanNow() {
        let now = LiveMoment(wall: noon, monotonic: 1_000)
        let before = LiveMoment(wall: noon - 5_000, monotonic: -4_000)
        XCTAssertEqual(KeptRules.had(before, now: now), before)
        let ahead = KeptRules.since(held: noon + 2 * 3_600_000, now: now)
        XCTAssertEqual(KeptRules.had(ahead, now: now), now)
        let later = LiveMoment(wall: noon + 9_000, monotonic: 10_000)
        XCTAssertEqual(KeptRules.had(ahead, now: later), now)
        XCTAssertEqual(KeptRules.untilOver(made: noon - 60_000, since: ahead, now: now), 0)
        XCTAssertEqual(KeptRules.untilOver(made: noon - 60_000, since: KeptRules.had(ahead, now: now), now: now), predictionsFreshMs + 1 - 60_000)
        // Set back to before the file was had, 30 minutes after that: those 30 still count, by the other clock.
        let set = LiveMoment(wall: noon - 3_600_000, monotonic: 1_000 + 30 * 60_000)
        XCTAssertEqual(KeptRules.had(now, now: set), LiveMoment(wall: set.wall - 30 * 60_000, monotonic: 1_000))
        XCTAssertEqual(KeptRules.untilOver(made: noon - 60_000, since: KeptRules.had(now, now: set), now: set), predictionsFreshMs + 1 - 30 * 60_000)
    }

    /// Rule 9: 90 minutes after the file was made, by whichever clock says it sooner.
    func testWhenAChanceIsOver() {
        let made = noon - 60_000
        let since = LiveMoment(wall: noon, monotonic: 0)
        let full = predictionsFreshMs + 1 - 60_000
        XCTAssertEqual(KeptRules.untilOver(made: made, since: since, now: since), full)
        XCTAssertEqual(KeptRules.untilOver(made: made, since: since, now: LiveMoment(wall: noon + full - 1, monotonic: 0)), 1)
        XCTAssertEqual(KeptRules.untilOver(made: made, since: since, now: LiveMoment(wall: noon + full, monotonic: 0)), 0)
        XCTAssertEqual(KeptRules.untilOver(made: made, since: since, now: LiveMoment(wall: noon - day, monotonic: full - 1)), 1)
        XCTAssertEqual(KeptRules.untilOver(made: made, since: since, now: LiveMoment(wall: noon - day, monotonic: full)), 0)
        // One stamped ahead of the clock it was had by is counted from that clock.
        XCTAssertEqual(KeptRules.untilOver(made: noon + 60_000, since: since, now: since), predictionsFreshMs + 1)
        XCTAssertEqual(KeptRules.untilOver(made: noon + 60_000, since: since, now: LiveMoment(wall: noon, monotonic: predictionsFreshMs + 1)), 0)
    }

    /// Rule 10: beside a closings file just read, a copy of the predictions file leads with its chance or says
    /// nothing.
    func testWhatACopyOfTheChanceMaySayAlone() throws {
        let closed = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-closed.json"), viewerZone: nil))).lead
        XCTAssertFalse(KeptRules.mayLead(closed, settled: true, closings: false))
        let other = mySchoolModel(try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-early-posted.json"), viewerZone: nil))).lead
        XCTAssertFalse(KeptRules.mayLead(other, settled: true, closings: false))
        XCTAssertTrue(KeptRules.mayLead(.chance, settled: false, closings: false))
    }

    /// Rule 11: a tag goes to the root that gave it alone.
    func testWhereACopysTagGoes() throws {
        XCTAssertTrue(KeptRules.tagGoes(.first, to: .first))
        XCTAssertTrue(KeptRules.tagGoes(.second, to: .second))
        XCTAssertFalse(KeptRules.tagGoes(.first, to: .second))
        XCTAssertFalse(KeptRules.tagGoes(.second, to: .first))
        XCTAssertFalse(KeptRules.tagGoes(nil, to: .first))
    }
}
