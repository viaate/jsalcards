import Foundation
import XCTest
@testable import SnowlightCore

/// What the switch for alerts says in each of its states (Screens/AlertsModel.swift).
final class AlertsModelTests: XCTestCase {
    private func stage(_ book: PhoneBook, asking: Bool = false, allowed: Bool? = nil, asked: Bool = false, age: AgeAnswer = .unknown) -> AlertsModel.Stage {
        return AlertsModel.Stage(book, isAsking: asking, isAllowed: allowed, asked: asked, age: age)
    }

    private var on: PhoneBook {
        var book = PhoneBook()
        book.turnOn()
        book.hear(address: Data(repeating: 1, count: 32))
        guard let call = ServerCall.phoneNew(Data()) else {
            return book
        }
        let answer = #"{"id":"\#(String(repeating: "a", count: 22))","secret":"\#(String(repeating: "b", count: 43))"}"#
        _ = book.hear(.done(Data(answer.utf8)), to: call, at: 1)
        return book
    }

    func testEachStateIsReadFromWhatIsSo() {
        var failed = PhoneBook()
        failed.turnOn()
        XCTAssertEqual(stage(failed), .asking)
        failed.giveUp()
        XCTAssertEqual(stage(PhoneBook()), .off)
        XCTAssertEqual(stage(PhoneBook(), allowed: false), .off, "said no to the snow notice, not to these")
        XCTAssertEqual(stage(PhoneBook(), asking: true), .asking)
        XCTAssertEqual(stage(failed, asked: true), .cannot)
        XCTAssertEqual(stage(failed, allowed: false, asked: true), .blocked)
        XCTAssertEqual(stage(PhoneBook(), age: .young), .young)
        XCTAssertEqual(stage(on, allowed: true, age: .old), .on)
        XCTAssertEqual(stage(on, allowed: false, age: .old), .blocked)
    }

    func testWhatEachStateSays() {
        let off = AlertsModel(.off, book: PhoneBook())
        XCTAssertEqual(off.title.drawnString, "Alerts")
        XCTAssertEqual(off.turnOn?.drawnString, "Turn on alerts")
        XCTAssertEqual(off.note?.drawnString, "We keep your schools, not your name.")
        XCTAssertEqual(off.more.map { $0.drawnString }, ["We keep an address for your iPhone and your schools on our server to send these. No name, no account."])
        XCTAssertNil(off.line)
        XCTAssertNil(off.rows)
        XCTAssertNotNil(AlertsModel(.asking, book: PhoneBook()).note, "it stands under iOS's own question")

        let cannot = AlertsModel(.cannot, book: PhoneBook())
        XCTAssertEqual(cannot.line?.drawnString, "Alerts can’t be turned on right now. Try again later.")
        XCTAssertNil(cannot.note, "one line, not two")
        XCTAssertNotNil(cannot.turnOn)

        let young = AlertsModel(.young, book: PhoneBook())
        XCTAssertEqual(young.line?.drawnString, "Alerts are for people 13 and older.")
        XCTAssertNil(young.turnOn)
        XCTAssertEqual(young.notNow.drawnString, "Done", "there is nothing to put off")
        XCTAssertEqual(AlertsModel(.off, book: PhoneBook()).notNow.drawnString, "Not now")
        XCTAssertEqual(young.more, [])

        let blocked = AlertsModel(.blocked, book: on)
        XCTAssertEqual(blocked.line?.drawnString, "Off in iPhone Settings.")
        XCTAssertEqual(blocked.openSettings?.drawnString, "Open Settings")
        XCTAssertNotNil(blocked.rows, "they can still be turned off here")
        XCTAssertNil(AlertsModel(.blocked, book: PhoneBook()).rows)
        XCTAssertEqual(AlertsModel(.on, book: on).more.count, 3)

        var owes = on
        owes.turnOff()
        _ = owes.hear(.silent, to: ServerCall.phoneGone(key: Data((String(repeating: "a", count: 22) + "." + String(repeating: "b", count: 43)).utf8))!, at: 1)
        let still = AlertsModel(.off, book: owes)
        XCTAssertEqual(still.line, AppWords.alertsNotGone)
        XCTAssertNil(still.note)
        XCTAssertEqual(still.more, [AppWords.alertsNotGoneMore], "what the server still has is said, behind the ?")
    }

    /// Nobody reads a paragraph: at most one line stands on the page in each state, short enough for the narrowest iPhone.
    func testNoStateHasMoreThanOneShortLine() {
        for stage in [AlertsModel.Stage.off, .asking, .on, .blocked, .cannot, .young] {
            for book in [PhoneBook(), on] {
                let model = AlertsModel(stage, book: book)
                let lines = [model.line, model.note].compactMap { $0 }
                XCTAssertLessThanOrEqual(lines.count, 1)
                XCTAssertLessThanOrEqual(lines.first?.drawnString.count ?? 0, 53)
            }
        }
        XCTAssertLessThanOrEqual(AppWords.alertsStormNote.drawnString.count, 40)
    }

    func testTheChoicesAreTheOnesTheServerTakes() throws {
        let rows = try XCTUnwrap(AlertsModel(.on, book: on).rows)
        XCTAssertEqual(rows.steps.map { $0.text.drawnString }, ["30%", "50%", "70%"])
        XCTAssertEqual(rows.evenings.first?.text.drawnString, "5:00\u{00A0}PM")
        XCTAssertEqual(rows.evenings.last?.text.drawnString, "9:30\u{00A0}PM")
        XCTAssertEqual(rows.evenings.count, 10)
        XCTAssertEqual(rows.hours.count, 24)
        XCTAssertEqual(rows.hours.first?.text.drawnString, "12:00\u{00A0}AM")
        XCTAssertEqual(AlertsModel.hidden.drawnString, "School alert")
    }
}
