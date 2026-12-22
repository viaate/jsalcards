import Foundation
import XCTest
@testable import SnowlightCore

/// The My School model's two clocks (M1 4.5): the status day turns at 3:30 PM on the school's
/// clock, and not at midnight or 7:30 AM; Posted is told on the viewer's clock; `nextChange` is
/// the panel's next turn (route step 1b): the earlier of the school's next map turn and the
/// chance's turn, 7:30 AM on the latest clock of its state (New York's for Georgia) with no
/// outlook. In five school zones, the viewer in another zone each time, over
/// tour-tomorrow's file (the school closed on Wednesday, January 13, posted at 21:10 UTC on
/// the 12th). And a viewer zone handed to `decode` takes the fixture's place, or refuses it.
final class MySchoolClockTests: XCTestCase {
    /// Each school zone, its offset from UTC in January (hours), the viewer's zone, and the
    /// posted time on the viewer's clock.
    private let pairs: [(school: String, offset: Int64, viewer: String, posted: String)] = [
        ("America/New_York", -5, "America/Chicago", "3:10\u{00A0}PM"),
        ("America/Chicago", -6, "America/Denver", "2:10\u{00A0}PM"),
        ("America/Denver", -7, "America/Phoenix", "2:10\u{00A0}PM"),
        ("America/Phoenix", -7, "America/Los_Angeles", "1:10\u{00A0}PM"),
        ("America/Los_Angeles", -8, "America/Anchorage", "12:10\u{00A0}PM"),
    ]

    private func fixture(_ name: String) throws -> MySchoolInput {
        let data = try FixtureFile.data("tour/\(name).json")
        return try XCTUnwrap(MySchoolInput.decode(data, viewerZone: nil), "tour/\(name).json does not decode.")
    }

    /// The instant of a wall time in January on a clock `offset` hours from UTC: `day` 12 or
    /// 13, `minute` after midnight.
    private func at(_ day: Int64, _ minute: Int64, offset: Int64) throws -> Int64 {
        let midnight = try XCTUnwrap(parseInstant("2027-01-12T00:00:00Z"))
        return midnight + (day - 12) * 86_400_000 + (minute - offset * 60) * 60_000
    }

    private func model(_ base: MySchoolInput, school: String, viewer: String, now: Int64) -> MySchoolModel {
        let input = MySchoolInput(closings: base.closings, predictions: base.predictions, season: base.season, school: base.school, record: base.record, schoolZone: school, viewerZone: viewer, now: now)
        return mySchoolModel(input)
    }

    func testTheStatusDayTurnsAtHalfPastThree() throws {
        let base = try fixture("tour-tomorrow")
        for pair in pairs {
            let before: [(Int64, Int64)] = [(12, 7 * 60 + 29), (12, 7 * 60 + 31), (12, 15 * 60 + 29)]
            for (day, minute) in before {
                let shown = model(base, school: pair.school, viewer: pair.viewer, now: try at(day, minute, offset: pair.offset))
                guard case .other(let other) = shown.lead else {
                    XCTFail("\(pair.school) Jan \(day) minute \(minute): the other day does not lead")
                    continue
                }
                XCTAssertEqual(other.line.drawnString, "Closed tomorrow", "\(pair.school) Jan \(day) minute \(minute)")
                XCTAssertEqual(other.day.drawnString, "Wednesday, January 13", "\(pair.school) Jan \(day) minute \(minute)")
                XCTAssertEqual(shown.callout?.form, .unlit, "\(pair.school) Jan \(day) minute \(minute): nothing lights the school yet")
                XCTAssertEqual(shown.cards, [], "\(pair.school) Jan \(day) minute \(minute)")
                XCTAssertEqual(shown.held, [], "\(pair.school) Jan \(day) minute \(minute)")
            }
            let after: [(Int64, Int64, String)] = [
                (12, 15 * 60 + 30, "Closed tomorrow"),
                (12, 23 * 60 + 59, "Closed tomorrow"),
                (13, 0, "Closed today"),
                (13, 7 * 60 + 29, "Closed today"),
                (13, 7 * 60 + 31, "Closed today"),
                (13, 15 * 60 + 29, "Closed today"),
            ]
            for (day, minute, spoken) in after {
                let shown = model(base, school: pair.school, viewer: pair.viewer, now: try at(day, minute, offset: pair.offset))
                guard case .posted(let status) = shown.lead else {
                    XCTFail("\(pair.school) Jan \(day) minute \(minute): the status is not drawn")
                    continue
                }
                // The status day is Wednesday from 3:30 PM on the 12th, through midnight.
                XCTAssertEqual(status.day.drawnString, "Wednesday, January 13", "\(pair.school) Jan \(day) minute \(minute)")
                XCTAssertEqual(status.spoken.drawnString, spoken, "\(pair.school) Jan \(day) minute \(minute)")
                XCTAssertEqual(shown.held, [], "\(pair.school) Jan \(day) minute \(minute)")
            }
            let next = model(base, school: pair.school, viewer: pair.viewer, now: try at(13, 15 * 60 + 30, offset: pair.offset))
            guard case .other(let past) = next.lead else {
                XCTFail("\(pair.school): Thursday is the status day at 3:30 PM on the 13th, and Wednesday's closing still leads")
                continue
            }
            XCTAssertEqual(past.line.drawnString, "Closed today", pair.school)
            XCTAssertEqual(past.day.drawnString, "Wednesday, January 13", pair.school)
            // Nothing changes at 7:30 AM.
            for day: Int64 in [12, 13] {
                let early = model(base, school: pair.school, viewer: pair.viewer, now: try at(day, 7 * 60 + 29, offset: pair.offset))
                let late = model(base, school: pair.school, viewer: pair.viewer, now: try at(day, 7 * 60 + 31, offset: pair.offset))
                // Only the panel's next turn may differ: the chance's turn is 7:30 AM.
                XCTAssertEqual(shownTexts(in: early), shownTexts(in: late), "\(pair.school) Jan \(day): the words changed at 7:30 AM")
                XCTAssertEqual(early.tabs, late.tabs, "\(pair.school) Jan \(day): the tabs changed at 7:30 AM")
                XCTAssertEqual(early.callout, late.callout, "\(pair.school) Jan \(day): the callout changed at 7:30 AM")
                XCTAssertEqual(early.header, late.header, "\(pair.school) Jan \(day): the header changed at 7:30 AM")
                XCTAssertEqual(early.lead, late.lead, "\(pair.school) Jan \(day): the lead changed at 7:30 AM")
                XCTAssertEqual(early.chance, late.chance, "\(pair.school) Jan \(day): the chance changed at 7:30 AM")
                XCTAssertEqual(early.season, late.season, "\(pair.school) Jan \(day): the season card changed at 7:30 AM")
                XCTAssertEqual(early.rest, late.rest, "\(pair.school) Jan \(day): the panel's rest changed at 7:30 AM")
                XCTAssertEqual(early.held, late.held, "\(pair.school) Jan \(day): the held parts changed at 7:30 AM")
            }
        }
    }

    func testPostedIsToldOnTheViewersClock() throws {
        let base = try fixture("tour-tomorrow")
        for pair in pairs {
            let sameDay = model(base, school: pair.school, viewer: pair.viewer, now: try at(12, 15 * 60 + 30, offset: pair.offset))
            XCTAssertEqual(sameDay.posted?.posted?.drawnString, "Posted " + pair.posted, pair.school)
            let nextDay = model(base, school: pair.school, viewer: pair.viewer, now: try at(13, 7 * 60 + 31, offset: pair.offset))
            XCTAssertEqual(nextDay.posted?.posted?.drawnString, "Posted Tue, Jan 12, " + pair.posted, pair.school)
        }
    }

    func testNextChangeIsTheNextTurn() throws {
        let base = try fixture("tour-tomorrow")
        for pair in pairs {
            let turns: [((Int64, Int64), (Int64, Int64))] = [
                ((12, 7 * 60 + 29), (12, 15 * 60 + 30)),
                ((12, 15 * 60 + 29), (12, 15 * 60 + 30)),
                ((12, 15 * 60 + 30), (13, 0)),
                ((12, 23 * 60 + 59), (13, 0)),
                ((13, 0), (13, 15 * 60 + 30)),
                ((13, 7 * 60 + 31), (13, 15 * 60 + 30)),
            ]
            for (now, next) in turns {
                let instant = try at(now.0, now.1, offset: pair.offset)
                let shown = model(base, school: pair.school, viewer: pair.viewer, now: instant)
                // 7:30 AM in New York (12:30 UTC), the first after now: the chance's turn.
                let chanceTurn = try [Int64(12), 13, 14].map { try at($0, 7 * 60 + 30, offset: -5) }.first { $0 > instant }
                let expected = min(try at(next.0, next.1, offset: pair.offset), try XCTUnwrap(chanceTurn))
                XCTAssertEqual(shown.nextChange, expected, "\(pair.school) Jan \(now.0) minute \(now.1)")
            }
            // New York at 7:29 AM, and every zone at midnight: 7:30 AM in New York comes first.
            if pair.school == "America/New_York" {
                let shown = model(base, school: pair.school, viewer: pair.viewer, now: try at(12, 7 * 60 + 29, offset: pair.offset))
                XCTAssertEqual(shown.nextChange, try at(12, 7 * 60 + 30, offset: -5))
            }
            let midnight = model(base, school: pair.school, viewer: pair.viewer, now: try at(13, 0, offset: pair.offset))
            XCTAssertEqual(midnight.nextChange, try at(13, 7 * 60 + 30, offset: -5), "\(pair.school): 7:30 AM in New York before 3:30 PM")
        }
    }

    /// With the phone's zone off the app's list there is no viewer's clock (route step 1c):
    /// no Posted time, where the site would tell it in UTC, and every other word the same.
    func testNoViewersClock() throws {
        XCTAssertEqual(MySchoolInput.viewerClock(phone: "America/Chicago"), "America/Chicago")
        XCTAssertNil(MySchoolInput.viewerClock(phone: "Mars/Olympus"))
        XCTAssertNil(MySchoolInput.viewerClock(phone: "america/chicago"), "a name off the list, letter for letter")
        XCTAssertNil(MySchoolInput.viewerClock(phone: "*"))
        let base = try fixture("tour-closed")
        let none = MySchoolInput(closings: base.closings, predictions: base.predictions, season: base.season, school: base.school, record: base.record, schoolZone: base.schoolZone, viewerZone: nil, now: base.now)
        let shown = mySchoolModel(base)
        let blind = mySchoolModel(none)
        XCTAssertNotNil(shown.posted?.posted)
        XCTAssertNil(blind.posted?.posted, "no time without the viewer's clock")
        XCTAssertNotEqual(blind.lead, shown.lead, "the posted time is part of the lead")
        XCTAssertEqual(blind.posted?.day, shown.posted?.day)
        XCTAssertEqual(blind.posted?.spoken, shown.posted?.spoken)
        let words = shownTexts(in: shown).map { $0.drawnString }.filter { $0 != shown.posted?.posted?.drawnString }
        XCTAssertEqual(shownTexts(in: blind).map { $0.drawnString }, words)
        XCTAssertEqual(blind.held, shown.held)
        XCTAssertEqual(blind.nextChange, shown.nextChange, "the clocks of the school are not the viewer's")
    }

    func testAViewerZoneGivenToDecode() throws {
        let data = try FixtureFile.data("tour/tour-closed.json")
        let own = try XCTUnwrap(MySchoolInput.decode(data, viewerZone: nil))
        XCTAssertEqual(mySchoolModel(own).posted?.posted?.drawnString, "Posted 5:42\u{00A0}AM")
        let west = try XCTUnwrap(MySchoolInput.decode(data, viewerZone: Data("America/Los_Angeles".utf8)))
        XCTAssertEqual(mySchoolModel(west).posted?.posted?.drawnString, "Posted 2:42\u{00A0}AM")
        // The day is the school's: still Tuesday on its own clock.
        XCTAssertEqual(mySchoolModel(west).posted?.day.drawnString, "Tuesday, January 12")
        XCTAssertNil(MySchoolInput.decode(data, viewerZone: Data("America/Nowhere".utf8)), "a name off the app's list")
        XCTAssertNil(MySchoolInput.decode(data, viewerZone: Data("*".utf8)), "the unread mark is no clock")
        XCTAssertNil(MySchoolInput.decode(data, viewerZone: Data([0xFF, 0xFE])), "bytes that are not UTF-8")
        XCTAssertNil(MySchoolInput.decode(Data("{}".utf8), viewerZone: nil), "a fixture with none of its keys")
    }
}
