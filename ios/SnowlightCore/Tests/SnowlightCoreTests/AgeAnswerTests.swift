import Foundation
import XCTest
@testable import SnowlightCore

/// Whether someone is 13 or older: from what iOS says, from a month and a year, and as it is kept (State/AgeAnswer.swift);
/// the question itself (Screens/AgeQuestion.swift); and the mark of an install (State/InstallMark.swift).
final class AgeAnswerTests: XCTestCase {
    /// Jan 12, 2027, 6:47 AM in New York.
    private let now: Int64 = 1_799_754_420_000
    private let zone = Data("America/New_York".utf8)

    private func store(_ name: String = #function) throws -> UserDefaults {
        let suite = "AgeAnswerTests." + name
        let store = try XCTUnwrap(UserDefaults(suiteName: suite))
        store.removePersistentDomain(forName: suite)
        return store
    }

    func testARangeFromThePhoneIsAnAnswerOnlyWhereItLiesOnOneSideOfThirteen() {
        XCTAssertEqual(AgeAnswer(from: 13, to: nil), .old)
        XCTAssertEqual(AgeAnswer(from: 18, to: nil), .old)
        XCTAssertEqual(AgeAnswer(from: 13, to: 16), .old)
        XCTAssertEqual(AgeAnswer(from: nil, to: 12), .young)
        XCTAssertEqual(AgeAnswer(from: nil, to: 13), .young)
        XCTAssertEqual(AgeAnswer(from: 10, to: 12), .young)
        XCTAssertEqual(AgeAnswer(from: nil, to: nil), .unknown)
        XCTAssertEqual(AgeAnswer(from: nil, to: 18), .unknown)
        XCTAssertEqual(AgeAnswer(from: 9, to: 17), .unknown)
    }

    func testAMonthAndAYearAreOldOnceTheThirteenthBirthdayIsSurelyPast() {
        XCTAssertEqual(AgeAnswer(month: 12, year: 2013, at: now, zone: zone), .old)
        XCTAssertEqual(AgeAnswer(month: 1, year: 2014, at: now, zone: zone), .young, "it may be later this month")
        XCTAssertEqual(AgeAnswer(month: 2, year: 2014, at: now, zone: zone), .young)
        XCTAssertEqual(AgeAnswer(month: 1, year: 1950, at: now, zone: zone), .old)
        XCTAssertEqual(AgeAnswer(month: 1, year: 2027, at: now, zone: zone), .young)
    }

    func testWhatIsNoMonthOrStillToComeIsNoAnswer() {
        XCTAssertEqual(AgeAnswer(month: 2, year: 2027, at: now, zone: zone), .unknown)
        XCTAssertEqual(AgeAnswer(month: 0, year: 2000, at: now, zone: zone), .unknown)
        XCTAssertEqual(AgeAnswer(month: 13, year: 2000, at: now, zone: zone), .unknown)
    }

    func testOnlyYesOrNoIsKeptAndAnAnswerNotKnownChangesNothing() throws {
        let store = try store()
        XCTAssertEqual(AgeAnswer.kept(in: store), .unknown)
        AgeAnswer.old.keep(in: store)
        XCTAssertEqual(store.string(forKey: "age13"), "yes")
        XCTAssertEqual(AgeAnswer.kept(in: store), .old)
        AgeAnswer.unknown.keep(in: store)
        XCTAssertEqual(AgeAnswer.kept(in: store), .old)
        AgeAnswer.young.keep(in: store)
        XCTAssertEqual(store.string(forKey: "age13"), "no")
        XCTAssertEqual(AgeAnswer.kept(in: store), .young)
        store.set("2014", forKey: "age13")
        XCTAssertEqual(AgeAnswer.kept(in: store), .unknown)
    }

    func testTheQuestionSaysNothingOfAnAgeAndStartsAtThisYear() throws {
        let question = try XCTUnwrap(AgeQuestion(at: now, zone: zone))
        XCTAssertEqual(question.title.drawnString, "When were you born?")
        XCTAssertEqual(question.months.count, 12)
        XCTAssertEqual(question.months.first?.drawnString, "January")
        XCTAssertEqual(question.years.first?.text.drawnString, "2027")
        XCTAssertEqual(question.years.last?.number, 1_917)
        XCTAssertFalse([question.title, question.note, question.month, question.year, question.go].contains { $0.drawnString.contains("13") })
    }

    /// A phone set to a zone the site's list does not have still asks, and takes the answer.
    func testAZoneThatIsNotOnTheListIsReadAsUTC() throws {
        for name in ["GMT", "Etc/UTC", "GMT-0500", "Asia/Kolkata", "US/Eastern", "Nowhere", ""] {
            let zone = Data(name.utf8)
            let question = try XCTUnwrap(AgeQuestion(at: now, zone: zone), name)
            XCTAssertEqual(question.years.first?.number, 2_027, name)
            XCTAssertEqual(AgeAnswer(month: 12, year: 2013, at: now, zone: zone), .old, name)
            XCTAssertEqual(AgeAnswer(month: 1, year: 2014, at: now, zone: zone), .young, name)
            XCTAssertEqual(AgeAnswer(month: 2, year: 2027, at: now, zone: zone), .unknown, name)
        }
        XCTAssertNotNil(AgeQuestion(at: now, zone: Data([0xFF])))
    }

    func testAStoreWithoutTheMarkIsAFreshInstall() throws {
        let store = try store()
        XCTAssertTrue(InstallMark.isFresh(store))
        InstallMark.set(in: store)
        XCTAssertFalse(InstallMark.isFresh(store))
    }
}
