import Foundation
import XCTest
@testable import SnowlightCore

/// The field a person types their name in (State/FriendFace.swift): what each key and each paste leaves in it, when it is the
/// made-up name that is still there, and what is asked for in its place when the server turns that one down.
final class FriendFaceTests: XCTestCase {
    private func field(_ text: String) -> SearchQuery {
        var query = SearchQuery()
        query.typed = text
        return query
    }

    /// What is in the field after a change from one text to another.
    private func after(_ now: String, _ old: String) -> String {
        return field(now).asName(after: field(old)).typed
    }

    private func made(_ number: Int = 0) throws -> FriendFace {
        return FriendFace(name: try XCTUnwrap(FriendName(number: number)), color: 2)
    }

    // What the field takes -----------------------------------------------------------------------

    func testKeysAreTakenUpToTwentyLetters() {
        var typed = ""
        for key in "Captain Snow of the North" {
            typed = after(typed + String(key), typed)
        }
        XCTAssertEqual(typed, "Captain Snow of the ", "a letter too many is not taken")
        XCTAssertEqual(after("Captain Snow of the North", "Captain Snow of the "), "Captain Snow of the ")
        XCTAssertEqual(after("Captain XSnow of the ", "Captain Snow of the "), "Captain Snow of the ", "in the middle too, and nothing falls off the end")
        XCTAssertEqual(after("Captain Snow of the", "Captain Snow of the "), "Captain Snow of the")
        XCTAssertEqual(after("", "C"), "")
        XCTAssertEqual(after(" ", ""), " ")
    }

    func testOfALongTextTheStartStays() {
        XCTAssertEqual(after(String(repeating: "Snow day ", count: 60), "Frosty Penguin"), "Snow day Snow day Sn")
        XCTAssertEqual(after(String(repeating: "a", count: 500), ""), String(repeating: "a", count: 20))
        XCTAssertEqual(after("   " + String(repeating: "b", count: 500), ""), String(repeating: "b", count: 20))
        XCTAssertEqual(after("Zoë\nand\tthe others from down the road", ""), "Zoë and\tthe others f")
        // A letter of two parts is taken whole or not at all.
        XCTAssertEqual(after(String(repeating: "a", count: 19) + "\u{1F98A}\u{1F98A}", ""), String(repeating: "a", count: 19))
        XCTAssertEqual(after(String(repeating: "\u{1F98A}", count: 500), "").count, 10)
        XCTAssertEqual(after(String(repeating: "e\u{308}", count: 25), "").count, 20, "an accent of its own is no letter more")
        XCTAssertEqual(after("\u{1F98A}", ""), "\u{1F98A}", "the server says of an emoji what is wrong with it")
    }

    /// The keyboard's Done comes as a line's end in a field that can be of two lines.
    func testDoneIsNoLetter() {
        for (now, old) in [("Zoë\n", "Zoë"), ("Zo\në", "Zoë"), ("\nZoë", "Zoë"), ("\n", ""), ("\n", "Zoë"), ("Z\n", "Zoë"), ("W\u{2028}", "W")] {
            XCTAssertTrue(field(now).isDone(after: field(old)), now)
            XCTAssertEqual(after(now, old), old, "nothing is lost with it, a chosen word neither")
            XCTAssertFalse(field(old).isDone(after: field(now)), "a field that has its text back is no Done")
        }
        for (now, old) in [("Zoë", "Zo"), ("Zoë\nBell", ""), ("Zoë\nBell", "Zoë"), ("Goalie\n31", "Zoë B")] {
            XCTAssertFalse(field(now).isDone(after: field(old)), now)
        }
        XCTAssertEqual(after("Zoë\nBell", ""), "Zoë Bell", "a text of two lines is one")
        XCTAssertEqual(after("Zoë\r\nBell", ""), "Zoë  Bell")
        XCTAssertEqual(tidyName(after("Zoë\r\nBell", "")), "Zoë Bell")
    }

    /// The spaces and marks are put in order as the server does it, against its own examples.
    func testANameIsTidiedAsTheServerDoesIt() {
        for (typed, name) in [
            ("  Zoë   B. ", "Zoë B"), ("Zoë O’Neil", "Zoë O'Neil"), ("Zoe\u{308}", "Zoë"), ("J.", "J"), ("_mo_", "mo"), ("...", ""), ("", ""), ("   ", ""),
            ("D.J. Frost!", "D.J. Frost!"), ("- Sam -", "Sam"), ("a\u{A0}b", "a b"),
        ] {
            XCTAssertEqual(tidyName(typed), name, typed)
        }
    }

    // The made-up name ---------------------------------------------------------------------------

    func testTheMadeUpNameIsThereUntilItIsTouched() throws {
        var face = try made()
        XCTAssertEqual(face.field.typed, "Frosty Penguin")
        XCTAssertTrue(face.isUntouched)
        XCTAssertTrue(face.isEnough)
        face.field.typed = ""
        XCTAssertFalse(face.isUntouched)
        XCTAssertFalse(face.isEnough)
        XCTAssertEqual(face.settled, try made(), "an empty field has it again")
        face.field.typed = "  "
        XCTAssertEqual(face.settled, try made())
        face.field.typed = "Zo"
        XCTAssertEqual(face.settled, face)
        XCTAssertTrue(face.isEnough)
        let other = face.named(try XCTUnwrap(FriendName(number: 41)))
        XCTAssertEqual(other.field.typed, FriendNames.whole(41))
        XCTAssertTrue(other.isUntouched)
        XCTAssertEqual(other.color, 2, "the color stays with the person")
        for name in ["7", "J.", "1234", "Z 9", "\u{1F98A}\u{1F98A}"] {
            face.field.typed = name
            XCTAssertFalse(face.isEnough, name)
        }
    }

    /// Nobody is told of a made-up name they did not choose: the next is asked for, three times at most.
    func testATurnedDownMadeUpNameGoesOnByItself() throws {
        let free = try XCTUnwrap(FriendName(number: 87))
        let other = try XCTUnwrap(FriendName(number: 640))
        let next = try XCTUnwrap(made().next(after: .nameTaken(free), or: other))
        XCTAssertEqual(next.field.typed, FriendNames.whole(87), "the one the server says is free")
        XCTAssertEqual(next.color, 2)
        XCTAssertTrue(next.isUntouched)
        let third = try XCTUnwrap(next.next(after: .nameBlocked, or: other))
        XCTAssertEqual(third.field.typed, FriendNames.whole(640), "any other")
        let last = try XCTUnwrap(third.next(after: .nameTaken(free), or: other))
        XCTAssertNil(last.next(after: .nameTaken(free), or: other), "then the person is told")
        XCTAssertNil(try made().next(after: .nameTaken(nil), or: other), "and where the server knows no free one")
        XCTAssertNil(try made().next(after: .nameBlocked, or: nil))
        for problem in [FriendsProblem.noAnswer, .notNow, .nameLength, .nameChars, .slowDown(1), .full] {
            XCTAssertNil(try made().next(after: problem, or: other))
        }
        var typed = try made()
        typed.field.typed = "Zoë B"
        XCTAssertNil(typed.next(after: .nameTaken(free), or: other), "what a person typed is never changed for them")
        XCTAssertNil(typed.next(after: .nameBlocked, or: other))
        XCTAssertNotNil(last.named(other).next(after: .nameTaken(free), or: other), "\"Pick another\" starts anew")
    }
}
