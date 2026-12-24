import XCTest
@testable import SnowlightCore

/// When the list of schools is asked for again (State/ListTries.swift): the waits, and what cuts one
/// short.
final class ListTriesTests: XCTestCase {
    private func waits(_ tries: inout ListTries, _ count: Int) -> [Double] {
        return (0..<count).map { _ in tries.failed() }
    }

    func testTheWaitsWhileNothingChanges() {
        var tries = ListTries()
        XCTAssertEqual(waits(&tries, 7), [1, 2, 4, 8, 16, 16, 16])
        // The system says the same again, or how things are for the first time: no change.
        for online in [true, true, true] {
            XCTAssertFalse(tries.online(online))
        }
        for front in [true, true] {
            XCTAssertFalse(tries.front(front))
        }
        XCTAssertEqual(tries.failed(), 16)
        // Going away is no reason to ask.
        XCTAssertFalse(tries.online(false))
        XCTAssertFalse(tries.front(false))
        XCTAssertEqual(tries.failed(), 16)
    }

    /// Online again: now, and with short waits after, since a connection just back often fails first.
    func testOnlineAgainAsksAtOnce() {
        var tries = ListTries()
        _ = waits(&tries, 6)
        XCTAssertFalse(tries.online(false), "its first word")
        XCTAssertTrue(tries.online(true))
        XCTAssertEqual(waits(&tries, 3), [1, 2, 4])
        XCTAssertFalse(tries.online(true), "once for each time it comes back")
        XCTAssertEqual(tries.failed(), 8)
    }

    func testInFrontAgainAsksAtOnce() {
        var tries = ListTries()
        _ = waits(&tries, 6)
        XCTAssertFalse(tries.front(false))
        XCTAssertTrue(tries.front(true))
        XCTAssertEqual(waits(&tries, 2), [1, 2])
        XCTAssertFalse(tries.front(true))
    }

    /// The screen opened again: the waits begin anew, and the network's next word is a first one.
    func testEachOpeningBeginsAnew() {
        var tries = ListTries()
        _ = waits(&tries, 6)
        _ = tries.online(false)
        tries.opened()
        XCTAssertFalse(tries.online(true))
        XCTAssertEqual(tries.failed(), 1)
        // Whether the app is in front is known all the while.
        XCTAssertFalse(tries.front(false))
        tries.opened()
        XCTAssertTrue(tries.front(true))
    }
}
