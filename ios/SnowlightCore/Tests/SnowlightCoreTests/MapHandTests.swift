import XCTest
@testable import SnowlightCore

/// Whether a hand has moved the map with no school (State/MapHand.swift).
final class MapHandTests: XCTestCase {
    func testAGestureMovesItAndHomeIsHome() {
        let hand = MapHand()
        XCTAssertFalse(hand.hasMoved)
        hand.moved()
        XCTAssertTrue(hand.hasMoved)
        var went = 0
        hand.goesHome { went += 1 }
        XCTAssertEqual(went, 1)
        XCTAssertFalse(hand.hasMoved)
    }

    /// The map is sent home while it still glides: the engine tells of the glide's end from within the call
    /// that moves it, and the map is at home all the same.
    func testTheEndOfAGlideOnTheWayHomeIsNoNewMove() {
        let hand = MapHand()
        hand.moved()
        hand.goesHome {
            hand.moved()
        }
        XCTAssertFalse(hand.hasMoved)
        // A hand that then moves the map does.
        hand.moved()
        XCTAssertTrue(hand.hasMoved)
    }
}
