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
}
