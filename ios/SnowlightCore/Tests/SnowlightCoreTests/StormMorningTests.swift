import Foundation
import XCTest
@testable import SnowlightCore

/// The storm card: read from the sender's own messages (pipeline/tests/notify/test_card.py), what it says, and which card goes
/// (State/StormMorning.swift, Screens/StormFace.swift).
final class StormMorningTests: XCTestCase {
    private let card = #"{"school":"130000000001","name":"Lincoln High","day":"2027-01-12","zone":"America/New_York"}"#
    private let first = #"{"v":1,"at":1799748000,"evening":64,"midnight":79,"now":88,"near":3,"call":null,"posted":null,"shift":null,"clock":null,"others":[]}"#
    private let later = #"{"v":1,"at":1799750820,"evening":64,"midnight":79,"now":88,"near":3,"call":null,"posted":null,"shift":null,"clock":null,"others":[{"s":"130000000009","call":"closed","posted":1799750400,"shift":null,"clock":null}]}"#

    private func morning(_ school: String = "130000000001") throws -> StormMorning {
        return try JSONDecoder().decode(StormMorning.self, from: Data(card.replacingOccurrences(of: "130000000001", with: school).utf8))
    }

    private func state(_ text: String) throws -> StormMorning.ContentState {
        return try JSONDecoder().decode(StormMorning.ContentState.self, from: Data(text.utf8))
    }

    /// The first message with some of its fields changed.
    private func face(_ changes: [(String, String)] = [], stale: Bool = false) throws -> StormFace {
        var text = first
        for (old, new) in changes {
            XCTAssertTrue(text.contains(old), old)
            text = text.replacingOccurrences(of: old, with: new)
        }
        return StormFace(try morning(), try state(text), isStale: stale)
    }

    private func called(_ call: String, _ rest: [(String, String)] = [], stale: Bool = false) throws -> StormFace {
        return try face([(#""call":null"#, "\"call\":\"\(call)\"")] + rest, stale: stale)
    }

    func testAChanceIsSaidWithItsNightAndNeverFillsTheSnowflake() throws {
        let one = try face()
        XCTAssertEqual(one.name.drawnString, "Lincoln High")
        XCTAssertEqual(one.line.drawnString, "Storm morning · 5:00\u{00A0}AM")
        XCTAssertEqual(one.number?.drawnString, "88")
        XCTAssertEqual(one.meaning.drawnString, "no school")
        XCTAssertNil(one.word)
        XCTAssertNil(one.short)
        XCTAssertEqual(one.note?.drawnString, "Nearby districts are posting closings.")
        XCTAssertEqual(one.light, .chance(0.88))
        XCTAssertEqual(one.level, 0.88)
        XCTAssertEqual(one.stops.map { $0.name.drawnString }, ["Evening", "Midnight", "Now", "School’s call"])
        XCTAssertEqual(one.stops.map { $0.value?.drawnString }, ["64%", "79%", "88%", nil])
        XCTAssertEqual(one.stops.map(\.isNow), [false, false, true, false])
        XCTAssertEqual(one.spoken.drawnString, "Snowlight. Lincoln High. Storm morning · 5:00\u{00A0}AM. 88 percent chance of no school. Nearby districts are posting closings.")
        XCTAssertEqual(try face([(#""now":88"#, #""now":100"#)]).level, mostOfAChance)
        XCTAssertEqual(try face([(#""now":88"#, #""now":100"#)]).number?.drawnString, ">99")
    }

    func testOneDistrictNearbyIsNotDistricts() throws {
        XCTAssertNil(try face([(#""near":3"#, #""near":1"#)]).note)
        XCTAssertNil(try face([(#""near":3"#, #""near":null"#)]).note)
        XCTAssertNotNil(try face([(#""near":3"#, #""near":2"#)]).note)
    }

    func testWhatTheSchoolSaid() throws {
        let closed = try called("closed", [(#""posted":null"#, #""posted":1799751720"#)])
        XCTAssertEqual(closed.word?.drawnString, "Closed today")
        XCTAssertEqual(closed.note?.drawnString, "Posted 6:02\u{00A0}AM")
        XCTAssertEqual(closed.short?.drawnString, "Closed")
        XCTAssertNil(closed.number)
        XCTAssertEqual(closed.light, .posted(.closed, isNew: true))
        XCTAssertEqual(closed.level, 1)
        XCTAssertEqual(closed.stops.map(\.isNow), [false, false, false, true])
        XCTAssertEqual(closed.stops[3].value?.drawnString, "Closed")

        let late = try called("delayed", [(#""shift":null"#, #""shift":120"#), (#""clock":null"#, #""clock":600"#)])
        XCTAssertEqual(late.word?.drawnString, "Delayed today")
        XCTAssertEqual(late.light, .posted(.delayed, isNew: true))
        XCTAssertEqual(late.level, 0, "only a closing fills it")
        XCTAssertNotNil(late.note)
        XCTAssertEqual(try called("remote").word?.drawnString, "Remote today")
        XCTAssertEqual(try called("early_dismissal").word?.drawnString, "Early dismissal today")
        XCTAssertEqual(try called("open").word?.drawnString, "Open today")
        XCTAssertEqual(try called("open").light, .plain)
    }

    func testNothingPostedIsNotOpen() throws {
        let none = try called("none")
        XCTAssertEqual(none.word?.drawnString, "Nothing posted")
        XCTAssertNil(none.stops[3].value)
        XCTAssertFalse(none.spoken.drawnString.contains("pen"))
    }

    func testACardLooksItsOwnSchoolUpFirst() throws {
        let nine = StormFace(try morning("130000000009"), try state(later), isStale: false)
        XCTAssertEqual(nine.word?.drawnString, "Closed today")
        XCTAssertEqual(StormFace(try morning(), try state(later), isStale: false).number?.drawnString, "88")
        // And one that has made no call where its district has.
        let district = later.replacingOccurrences(of: #""near":3,"call":null"#, with: #""near":3,"call":"closed""#)
            .replacingOccurrences(of: #""call":"closed","posted":1799750400"#, with: #""call":null,"posted":null"#)
        XCTAssertEqual(StormFace(try morning("130000000009"), try state(district), isStale: false).number?.drawnString, "88")
        XCTAssertEqual(StormFace(try morning(), try state(district), isStale: false).word?.drawnString, "Closed today")
    }

    func testWhatNobodyHasSaidAgainLosesItsLight() throws {
        let old = try face(stale: true)
        XCTAssertEqual(old.line.drawnString, "No update since 5:00\u{00A0}AM")
        XCTAssertEqual(old.light, .out)
        XCTAssertEqual(old.number?.drawnString, "88")
        XCTAssertNil(old.note)
        XCTAssertEqual(try called("closed", stale: true).light, .posted(.closed, isNew: false))
    }

    func testWhatIsNotKnownIsNotMadeUp() throws {
        let bare = try face([(#""evening":64"#, #""evening":null"#), (#""midnight":79"#, #""midnight":null"#), (#""now":88"#, #""now":null"#)])
        XCTAssertNil(bare.number)
        XCTAssertEqual(bare.word?.drawnString, "No data")
        XCTAssertEqual(bare.stops.map { $0.value?.drawnString }, [nil, nil, nil, nil])
        XCTAssertEqual(try face([(#""now":88"#, #""now":-4"#)]).word?.drawnString, "No data")
        XCTAssertEqual(try face([(#""at":1799748000"#, #""at":0"#)]).line.drawnString, "Storm morning")
        XCTAssertEqual(try called("something").number?.drawnString, "88", "a call of a newer sender")
    }

    func testATapOpensItsSchool() throws {
        XCTAssertEqual(try morning().page, CardLink.page(of: try XCTUnwrap(HomeSchool.from(Data("130000000001".utf8)))))
        XCTAssertNil(try morning("nope").page)
    }

    func testOfTwoCardsForASchoolAndADayTheOlderGoes() throws {
        let old = StormMorning.Shown(try morning(), try state(first), isThere: true)
        let new = StormMorning.Shown(try morning(), try state(later), isThere: true)
        let other = StormMorning.Shown(try morning("130000000002"), try state(first), isThere: true)
        let over = StormMorning.Shown(try morning(), try state(later), isThere: false)
        XCTAssertEqual(StormMorning.extra([new, old, other], isOn: true), [1])
        XCTAssertEqual(StormMorning.extra([old, new], isOn: true), [0])
        XCTAssertEqual(StormMorning.extra([old, old], isOn: true), [0], "never both")
        XCTAssertEqual(StormMorning.extra([old, over], isOn: true), [])
        XCTAssertEqual(StormMorning.extra([old, over, other], isOn: false), [0, 2])
    }
}
