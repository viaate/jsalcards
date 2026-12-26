import Foundation
import XCTest
@testable import SnowlightCore

/// What the server gets of a phone and when (State/PhoneBook.swift), held to the server's own examples
/// (api/test/phones-golden.json), and what a person can choose (State/AlertChoices.swift).
final class PhoneBookTests: XCTestCase {
    private let now: Int64 = 1_799_748_000_000
    private let address = Data([UInt8](repeating: 0, count: 32).indices.map { [0x0A, 0x1B, 0x2C, 0x3D][$0 % 4] })
    private let start = Data([UInt8](repeating: 0, count: 32).indices.map { [0x4E, 0x5F, 0x6A, 0x7B][$0 % 4] })
    private let lincoln = AlertSchool(id: "130000000001", name: "Lincoln High")
    private let grove = AlertSchool(id: "130000000002", name: "Maple Grove Middle")

    /// One of the server's examples.
    private struct Example: Decodable {
        let send: GoldenValue
        let method: String
        let status: Int
        let answer: Answer?
    }

    private struct Answer: Codable {
        let id: String?
        let secret: String?
        let error: String?
        let retry_after: Int?
        let ok: Bool?

        var data: Data {
            return (try? JSONEncoder().encode(self)) ?? Data()
        }
    }

    private func example(_ name: String) throws -> Example {
        let folder = try XCTUnwrap(GoldenFile.folder()).deletingLastPathComponent().appendingPathComponent("phones")
        let data = try Data(contentsOf: folder.appendingPathComponent("phones-golden.json"))
        return try XCTUnwrap(try JSONDecoder().decode([String: Example].self, from: data)[name])
    }

    private func reply(_ one: Example) -> PhoneBook.Reply {
        return one.status < 300 ? .done(one.answer?.data ?? Data()) : .refused(one.status, one.answer.flatMap { ServerRefusal($0.data) })
    }

    private func same(_ call: ServerCall?, _ one: Example, line: UInt = #line) throws {
        let body = try XCTUnwrap(call?.body, line: line)
        XCTAssertEqual(try JSONDecoder().decode(GoldenValue.self, from: body), one.send, line: line)
    }

    private func turnedOn() -> PhoneBook {
        var book = PhoneBook()
        book.turnOn()
        book.hear(address: address)
        book.hear(start: start)
        return book
    }

    private func next(_ book: PhoneBook, at time: Int64? = nil, key: Data? = nil, schools: [AlertSchool]? = nil, choices: AlertChoices = AlertChoices(), service: PhoneBook.Service = .production) -> ServerCall? {
        return book.next(at: time ?? now, key: key, schools: schools ?? [lincoln], choices: choices, service: service)
    }

    /// A phone the server has, and its key.
    private func known() throws -> (PhoneBook, Data) {
        var book = turnedOn()
        let call = try XCTUnwrap(next(book))
        guard case .isNow(let key) = book.hear(reply(try example("add")), to: call, at: now) else {
            throw GoldenError.noFixtures
        }
        return (book, key)
    }

    func testANewPhoneIsSentAsTheServersExampleAndItsKeyIsKept() throws {
        var book = turnedOn()
        XCTAssertTrue(book.isNew)
        let call = try XCTUnwrap(next(book))
        XCTAssertEqual(call.method, .post)
        XCTAssertNil(call.key)
        let one = try example("add")
        try same(call, one)
        let key = book.hear(reply(one), to: call, at: now)
        XCTAssertEqual(key, .isNow(Data("Zk3vQ8sT1nYb6RwXe0LmPg.u2Jf9KcVx7Ha4TqLz0WmBn5RsYd8GpEo1Ni6XbQv3Mk".utf8)))
        XCTAssertTrue(book.isOn)
        XCTAssertFalse(book.isNew)
        XCTAssertFalse(book.hasFailed)
    }

    func testNothingIsEverSentWithAlertsOffAndNoKey() {
        var calls = 0
        var book = PhoneBook()
        for step in 0..<400 {
            // Schools, choices, addresses and days come and go; nobody turned alerts on.
            var choices = AlertChoices()
            choices.chance = step % 2 == 0
            choices.storm = step % 3 == 0
            if step % 5 == 0 {
                book.hear(address: address)
                book.hear(start: step % 10 == 0 ? start : nil)
            }
            calls += next(book, at: now + Int64(step) * dayMs, schools: step % 7 == 0 ? [] : [lincoln, grove], choices: choices) == nil ? 0 : 1
        }
        XCTAssertEqual(calls, 0)
    }

    func testNothingGoesBeforeAppleGaveAnAddress() {
        var book = PhoneBook()
        book.turnOn()
        XCTAssertNil(next(book))
        XCTAssertFalse(book.hasAddress)
        book.hear(address: Data([1, 2, 3]))
        XCTAssertNil(next(book), "an address of another form is none")
        book.hear(address: address)
        XCTAssertNotNil(next(book))
    }

    func testAfterThatNothingGoesUntilSomethingIsNewOrSevenDaysHavePassed() throws {
        let (book, key) = try known()
        XCTAssertNil(next(book, key: key))
        XCTAssertNil(next(book, at: now + 7 * dayMs - 1, key: key))
        let still = try XCTUnwrap(next(book, at: now + 7 * dayMs, key: key))
        XCTAssertEqual(still.method, .put)
        XCTAssertEqual(still.key, key)
        try same(still, try example("still_here"))
        XCTAssertNotNil(next(book, at: now - dayMs, key: key), "a clock that was set back")

        var moved = book
        moved.hear(address: Data(repeating: 7, count: 32))
        XCTAssertEqual(next(moved, key: key)?.method, .put)
        var again = book
        again.hear(start: Data(repeating: 7, count: 64))
        XCTAssertEqual(next(again, key: key)?.method, .put)
        XCTAssertEqual(next(book, key: key, schools: [grove, lincoln])?.method, .put)
    }

    func testAChangeIsSentWholeAsTheServersExample() throws {
        var (book, key) = try known()
        var choices = AlertChoices()
        choices.step = .thirty
        choices.evening = true
        choices.setEvening(19 * 60 + 30)
        choices.storm = false
        let one = try example("change")
        let call = try XCTUnwrap(next(book, key: key, schools: [lincoln, grove], choices: choices, service: .sandbox))
        XCTAssertEqual(one.method, "PUT")
        XCTAssertEqual(call.method, .put)
        try same(call, one)
        XCTAssertEqual(book.hear(reply(one), to: call, at: now), .stays)
        XCTAssertNil(next(book, key: key, schools: [lincoln, grove], choices: choices, service: .sandbox))
    }

    func testOffOrNoSchoolLeftMakesTheServerForgetThePhone() throws {
        let (book, key) = try known()
        XCTAssertEqual(next(book, key: key, schools: [])?.method, .delete)
        var off = book
        off.turnOff()
        let call = try XCTUnwrap(next(off, key: key))
        XCTAssertEqual(call.method, .delete)
        XCTAssertNil(call.body)

        // No network: the key stays, that is said, and it is tried at each opening.
        XCTAssertEqual(off.hear(.silent, to: call, at: now), .stays)
        XCTAssertTrue(off.owes)
        XCTAssertEqual(next(off, key: key)?.method, .delete)
        // A server that is switched off does not lose it either.
        XCTAssertEqual(off.hear(.refused(404, ServerRefusal(Data(#"{"error":"not_found"}"#.utf8))), to: call, at: now), .stays)
        XCTAssertTrue(off.owes)

        for name in ["delete", "delete_again"] {
            var gone = off
            XCTAssertEqual(gone.hear(reply(try example(name)), to: call, at: now), .goes, name)
            XCTAssertFalse(gone.owes)
            XCTAssertNil(next(gone), "and then nothing more")
        }
    }

    func testAPhoneTheServerNoLongerKnowsIsMadeAnew() throws {
        var (book, key) = try known()
        let call = try XCTUnwrap(next(book, key: key, schools: [grove]))
        XCTAssertEqual(book.hear(reply(try example("no_phone")), to: call, at: now), .goes)
        XCTAssertTrue(book.isOn)
        XCTAssertEqual(next(book, schools: [grove])?.method, .post)
    }

    func testAServerThatAsksToBeLeftAloneIs() throws {
        // The first time: off again, and that is said.
        for name in ["add_slow_down", "add_full", "add_bad"] {
            var book = turnedOn()
            let call = try XCTUnwrap(next(book))
            XCTAssertEqual(book.hear(reply(try example(name)), to: call, at: now), .stays)
            XCTAssertFalse(book.isOn, name)
            XCTAssertTrue(book.hasFailed, name)
            XCTAssertNil(next(book))
        }
        var silent = turnedOn()
        let first = try XCTUnwrap(next(silent))
        _ = silent.hear(.silent, to: first, at: now)
        XCTAssertFalse(silent.isOn)

        // Later: on, not saved yet, and sent again once the wait is over.
        var (book, key) = try known()
        let call = try XCTUnwrap(next(book, key: key, schools: [grove]))
        XCTAssertEqual(book.hear(reply(try example("add_slow_down")), to: call, at: now), .stays)
        XCTAssertTrue(book.isOn)
        XCTAssertTrue(book.hasFailed)
        XCTAssertNil(next(book, at: now + 7_139_000, key: key, schools: [grove]))
        XCTAssertNotNil(next(book, at: now + 7_140_000, key: key, schools: [grove]))
        // Off is never held back.
        book.turnOff()
        XCTAssertEqual(next(book, key: key)?.method, .delete)
        // Asked for again within the wait, it is said again, and nothing goes.
        _ = book.hear(.done(Data()), to: try XCTUnwrap(ServerCall.phoneGone(key: key)), at: now)
        book.turnOn()
        book.hear(address: address)
        XCTAssertNil(next(book))
        book.settle()
        XCTAssertFalse(book.isOn)
        XCTAssertTrue(book.hasFailed)
    }

    func testAnAnswerWithNoKeyInItTurnsNothingOn() throws {
        for answer in ["", "{}", #"{"id":"a","secret":"b"}"#, #"{"id":1,"secret":2}"#] {
            var book = turnedOn()
            let call = try XCTUnwrap(next(book))
            XCTAssertEqual(book.hear(.done(Data(answer.utf8)), to: call, at: now), .stays)
            XCTAssertFalse(book.isOn)
        }
    }

    func testWhatIsKeptComesBackAndAQuestionLeftOpenDoesNot() throws {
        let suite = "PhoneBookTests"
        let store = try XCTUnwrap(UserDefaults(suiteName: suite))
        store.removePersistentDomain(forName: suite)
        XCTAssertEqual(PhoneBook.kept(in: store), PhoneBook())
        let (book, _) = try known()
        book.keep(in: store)
        XCTAssertEqual(PhoneBook.kept(in: store), book)
        turnedOn().keep(in: store)
        XCTAssertFalse(PhoneBook.kept(in: store).isOn)

        XCTAssertEqual(AlertChoices.kept(in: store), AlertChoices())
        var choices = AlertChoices()
        choices.setQuiet(from: 21 * 60)
        choices.setQuiet(from: 21 * 60 + 30)
        choices.setQuiet(to: 24 * 60)
        choices.setEvening(16 * 60)
        choices.step = .seventy
        choices.keep(in: store)
        let found = AlertChoices.kept(in: store)
        XCTAssertEqual(found, choices)
        XCTAssertEqual([found.quietFrom, found.quietTo, found.eveningAt], [21 * 60, 5 * 60, 20 * 60], "only the times the server takes")
        store.set(Data("{}".utf8), forKey: AlertChoices.storeKey)
        XCTAssertEqual(AlertChoices.kept(in: store), AlertChoices())
        store.removePersistentDomain(forName: suite)
    }

    func testAnOfferPutOffStaysPutOff() throws {
        let suite = "alerts-offer-tests"
        let store = try XCTUnwrap(UserDefaults(suiteName: suite))
        store.removePersistentDomain(forName: suite)
        var book = PhoneBook()
        XCTAssertFalse(book.isPutOff)
        book.putOff()
        XCTAssertFalse(book.isOn)
        book.keep(in: store)
        XCTAssertTrue(PhoneBook.kept(in: store).isPutOff)
        // Tried in Settings and not come off, and turned off again: My School still offers nothing.
        book.turnOn()
        book.giveUp()
        XCTAssertTrue(book.isPutOff)
        book.turnOn()
        book.turnOff()
        XCTAssertTrue(book.isPutOff)
        store.removePersistentDomain(forName: suite)
    }

    func testAnAlertNamesItsSchool() {
        // The sender's own (docs/notify.md, "iPhones").
        let body = #"{"aps":{"alert":{"title":"Lincoln High","body":"2-hour delay today. Buses run snow routes. No breakfast."},"sound":"default","thread-id":"130000000001","category":"SCHOOL","interruption-level":"time-sensitive","relevance-score":1,"mutable-content":1},"v":1,"school":"130000000001","name":"Lincoln High","day":"2027-01-12","zone":"America/New_York","kind":"status","status":"delayed"}"#
        XCTAssertEqual(PhoneAlert(Data(body.utf8))?.school, HomeSchool.from(Data("130000000001".utf8)))
        XCTAssertNil(PhoneAlert(Data(body.replacingOccurrences(of: #""v":1"#, with: #""v":2"#).utf8)))
        XCTAssertNil(PhoneAlert(Data(body.replacingOccurrences(of: #""school":"130000000001""#, with: #""school":"../../x""#).utf8)))
        XCTAssertNil(PhoneAlert(Data("{}".utf8)))
    }
}
