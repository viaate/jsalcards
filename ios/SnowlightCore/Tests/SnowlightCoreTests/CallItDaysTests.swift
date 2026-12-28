import Foundation
import XCTest
@testable import SnowlightCore

/// The days Call it has no pick for (`isOffForMany`), held to the pipeline's own function over ten school
/// years. The evenings around them are read in CallItNextTests.
final class CallItDaysTests: XCTestCase {
    /// The school days of 2026-27 to 2035-36 the pipeline says many districts take off, a school year a line.
    /// Made in the folder pipeline/ by the pipeline itself:
    ///
    ///     .venv/bin/python -c "from datetime import date
    ///     from snowlight.predict.calendar import likely_break, school_days
    ///     print(*(d for d in school_days(date(2026, 8, 15), date(2036, 6, 15)) if likely_break(d)))"
    private let pipelines = """
    2026-10-12 2026-11-03 2026-11-11 2026-11-23 2026-11-24 2026-11-25 2026-12-18 2026-12-21 2026-12-22 2026-12-23 2027-01-18 2027-02-15 2027-03-26
    2027-10-11 2027-11-02 2027-11-11 2027-11-22 2027-11-23 2027-11-24 2027-12-20 2027-12-21 2027-12-22 2027-12-23 2028-01-03 2028-01-17 2028-02-21 2028-04-14
    2028-10-09 2028-11-07 2028-11-10 2028-11-20 2028-11-21 2028-11-22 2028-12-18 2028-12-19 2028-12-20 2028-12-21 2028-12-22 2029-01-02 2029-01-03 2029-01-15 2029-02-19 2029-03-30
    2029-10-08 2029-11-06 2029-11-12 2029-11-19 2029-11-20 2029-11-21 2029-12-18 2029-12-19 2029-12-20 2029-12-21 2030-01-02 2030-01-03 2030-01-21 2030-02-18 2030-04-19
    2030-10-14 2030-11-05 2030-11-11 2030-11-25 2030-11-26 2030-11-27 2030-12-18 2030-12-19 2030-12-20 2030-12-23 2031-01-02 2031-01-03 2031-01-20 2031-02-17 2031-04-11
    2031-10-13 2031-11-04 2031-11-11 2031-11-24 2031-11-25 2031-11-26 2031-12-18 2031-12-19 2031-12-22 2031-12-23 2032-01-02 2032-01-19 2032-02-16 2032-03-26
    2032-10-11 2032-11-02 2032-11-11 2032-11-22 2032-11-23 2032-11-24 2032-12-20 2032-12-21 2032-12-22 2032-12-23 2033-01-03 2033-01-17 2033-02-21 2033-04-15
    2033-10-10 2033-11-08 2033-11-11 2033-11-21 2033-11-22 2033-11-23 2033-12-19 2033-12-20 2033-12-21 2033-12-22 2033-12-23 2034-01-02 2034-01-03 2034-01-16 2034-02-20 2034-04-07
    2034-10-09 2034-11-07 2034-11-10 2034-11-20 2034-11-21 2034-11-22 2034-12-18 2034-12-19 2034-12-20 2034-12-21 2034-12-22 2035-01-02 2035-01-03 2035-01-15 2035-02-19 2035-03-23
    2035-10-08 2035-11-06 2035-11-12 2035-11-19 2035-11-20 2035-11-21 2035-12-18 2035-12-19 2035-12-20 2035-12-21 2036-01-02 2036-01-03 2036-01-21 2036-02-18 2036-04-11
    """

    func testTheDaysArePipelinesOwn() throws {
        let want = pipelines.split { $0 == " " || $0 == "\n" }.map { String($0) }
        XCTAssertEqual(want.count, 148)
        XCTAssertEqual(want.filter { $0 < "2027-08" }.count, 13)
        var found: [String] = []
        var day = "2026-08-15"
        while day <= "2036-06-15" {
            if isSchoolDay(day) && isOffForMany(day) {
                found.append(day)
            }
            day = try XCTUnwrap(siteNextDay(day))
        }
        XCTAssertEqual(found, want)
        XCTAssertFalse(isOffForMany("a day"))
    }
}
