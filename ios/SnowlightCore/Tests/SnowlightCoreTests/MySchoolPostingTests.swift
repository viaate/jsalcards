import Foundation
import XCTest
@testable import SnowlightCore

/// "Not posted yet" and how new that is, under a leading chance (lead R39), on My School and on the
/// Why page alike: said while the closings file is live and of the school's own directory, and never
/// from an old one, one held too long, one had offline, one of another directory, one that has a row
/// for the day, or none. A family that reads it at 5:50 AM must be able to rely on it.
final class MySchoolPostingTests: XCTestCase {
    /// tour-calm: Monday evening, Tuesday's chance leads, its closings file made four minutes before.
    private func calm() throws -> MySchoolInput {
        return try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-calm.json"), viewerZone: nil), "tour-calm does not decode")
    }

    private let made: Int64 = parseInstant("2027-01-12T02:10:00Z") ?? 0

    /// The model of tour-calm with another closings file or moment, and where its reads stand.
    private func model(_ change: (inout [ClosingsDay], inout DirectoryStamp) -> Void = { _, _ in }, minutes: Double = 4, held: Double = 0, online: Bool = true, noFile: Bool = false) throws -> MySchoolModel {
        let input = try calm()
        let closings = try XCTUnwrap(input.closings)
        var days = closings.days
        var stamp = closings.directory
        change(&days, &stamp)
        let file = ClosingsFile(generatedAt: closings.generatedAt, generatedAtMs: closings.generatedAtMs, directory: stamp, days: days)
        XCTAssertEqual(closings.generatedAtMs, made)
        return mySchoolModel(MySchoolInput(
            closings: noFile ? nil : file, predictions: input.predictions, season: input.season, school: input.school, record: input.record,
            schoolZone: input.schoolZone, viewerZone: input.viewerZone, now: made + Int64(minutes * 60_000)
        ).reading(LiveReads(settled: true, online: online, closingsHeldMs: Int64(held * 60_000))))
    }

    /// Whether the Why page says the day's call is not posted yet; nil with no Why page.
    private func onTheWhyPage(_ model: MySchoolModel) -> Bool? {
        return model.chance?.details?.why.map { $0.moments.contains { $0.kind == ChanceDetails.MomentKind.call } }
    }

    /// A day with one row, this school's.
    private func day(_ day: String, _ status: ClosingStatus, shift: Int? = nil) throws -> ClosingsDay {
        let shifted = status == .delayed || status == .earlyDismissal
        return ClosingsDay(
            day: day, gaps: [try calm().school], statuses: [status], announced: [nil], reasons: [nil],
            shifts: shifted ? [shift] : [], clocks: shifted ? [nil] : [], manual: [], details: nil
        )
    }

    func testItIsSaidWhileTheFileIsLive() throws {
        for (minutes, held) in [(0.0, 0.0), (4, 4), (20, 20), (-2, 0)] {
            let shown = try model(minutes: minutes, held: held)
            XCTAssertEqual(shown.lead, .chance)
            XCTAssertEqual(shown.posting?.drawnString, "Not posted yet", "\(minutes) minutes old, held \(held)")
            XCTAssertEqual(shown.freshness?.drawnString, "Not posted yet · Live · 8:10\u{00A0}PM", "\(minutes) minutes old, held \(held)")
            XCTAssertEqual(onTheWhyPage(shown), true)
        }
    }

    /// Too old, held too long, offline, or from a clock far ahead: the update line stands alone, and the
    /// Why page says nothing of the call either.
    func testAnOldFileSaysNothingOfTheDay() throws {
        let cases: [(minutes: Double, held: Double, online: Bool, line: String)] = [
            (21, 0, true, "Updated 8:10\u{00A0}PM"),
            (4, 21, true, "Updated 8:10\u{00A0}PM"),
            (4, 0, false, "Offline · Updated 8:10\u{00A0}PM"),
            (-3, 0, true, "Updated 8:10\u{00A0}PM"),
        ]
        for one in cases {
            let shown = try model(minutes: one.minutes, held: one.held, online: one.online)
            XCTAssertEqual(shown.lead, .chance)
            XCTAssertNil(shown.posting, "\(one)")
            XCTAssertEqual(shown.freshness?.drawnString, one.line, "\(one)")
            XCTAssertEqual(onTheWhyPage(shown), false, "\(one)")
        }
    }

    /// It ends at the millisecond the line stops calling the file live, and the screen is made again
    /// then: by the file's age, and by how long it was held.
    func testItEndsWithTheLiveLine() throws {
        let last = try model(minutes: 20)
        XCTAssertNotNil(last.posting)
        XCTAssertEqual(last.nextChange, made + 20 * 60_000 + 1)
        XCTAssertNil(try model(minutes: 20 + 1.0 / 60_000).posting)
        XCTAssertEqual(try model(minutes: 5, held: 19).nextChange, made + 6 * 60_000 + 1)
        XCTAssertNil(try model(minutes: 6 + 1.0 / 60_000, held: 20 + 1.0 / 60_000).posting)
    }

    /// A file of another edition of the directory numbers other schools: it says nothing of this one.
    func testAnotherDirectorySaysNothing() throws {
        let shown = try model({ _, stamp in
            stamp = DirectoryStamp(generatedOn: stamp.generatedOn, schools: stamp.schools + 1, districts: stamp.districts)
        })
        XCTAssertNil(shown.posting)
        XCTAssertNotEqual(onTheWhyPage(shown), true)
        let none = try model(noFile: true)
        XCTAssertEqual(none.lead, .chance)
        XCTAssertNil(none.freshness)
        XCTAssertEqual(onTheWhyPage(none), false)
    }

    /// The day posted: the status leads or stands on its own, whatever it is, and nothing says that it
    /// is not posted. Another day posted: the chance's own day is not.
    func testAPostedDayIsNeverSaidNotToBe() throws {
        for status in [ClosingStatus.closed, .delayed, .remote, .earlyDismissal] {
            let row = try day("2027-01-12", status)
            let posted = try model({ days, _ in days = [row] })
            XCTAssertNotEqual(posted.lead, .chance, "\(status)")
            XCTAssertNil(posted.posting, "\(status)")
            XCTAssertNil(posted.chance?.details, "\(status)")
            let friday = try day("2027-01-15", status)
            let later = try model({ days, _ in days = [friday] })
            XCTAssertEqual(later.lead, .chance)
            XCTAssertNotNil(later.posting, "Friday's row says nothing of Tuesday")
        }
    }

    /// A row for the day whose line the site's own formatters refuse: the site then shows no status
    /// line and its chance, and the app does not say that nothing is posted.
    func testARowThatCannotBeToldIsNotSaidNotToBePosted() throws {
        let row = try day("2027-01-12", .delayed, shift: -5)
        let shown = try model({ days, _ in days = [row] })
        XCTAssertEqual(shown.lead, .chance)
        XCTAssertNil(shown.posting)
        XCTAssertEqual(shown.freshness, shown.update)
        XCTAssertNotNil(shown.update)
        XCTAssertEqual(onTheWhyPage(shown), false)
    }

    /// Under a status, and where nothing is posted, the update line keeps its place at the foot and
    /// `posting` is nil: "No closing or delay on file" is said there in its own words.
    func testOnlyTheChancesPageSaysIt() throws {
        for name in ["tour-closed", "tour-delayed", "tour-nothing", "tour-beside", "tour-early-posted"] {
            let input = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), name)
            let shown = mySchoolModel(input.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
            XCTAssertNotEqual(shown.lead, .chance, name)
            XCTAssertNil(shown.posting, name)
            XCTAssertNotNil(shown.update, name)
        }
        // The evening after a closed day: today's line, and tomorrow's chance, not posted yet.
        let evening = try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/tour-evening.json"), viewerZone: nil))
        let shown = mySchoolModel(evening.reading(LiveReads(settled: true, online: true, closingsHeldMs: 0)))
        XCTAssertEqual(shown.lead, .chance)
        XCTAssertFalse(shown.bands.isEmpty)
        XCTAssertEqual(shown.posting, AppWords.notPostedYet)
    }
}
