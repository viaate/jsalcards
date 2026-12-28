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

    /// What is in the field once `letters` came, at its end or in the place of `chosen`.
    private func after(_ letters: String, in old: String, over chosen: Range<Int>? = nil) -> String {
        let place = chosen ?? old.utf16.count..<old.utf16.count
        switch field(old).key(letters, at: place) {
        case .taken:
            let units = Array(old.utf16)
            return String(decoding: Array(units[..<place.lowerBound]) + Array(letters.utf16) + Array(units[place.upperBound...]), as: UTF16.self)
        case .part(let now, _):
            return now.typed
        case .refused, .done:
            return old
        }
    }

    private func made(_ number: Int = 0) throws -> FriendFace {
        return FriendFace(name: try XCTUnwrap(FriendName(number: number)), color: 2)
    }

    // What the field takes -----------------------------------------------------------------------

    func testKeysAreTakenUpToTwentyLetters() {
        var typed = ""
        for key in "Captain Snow of the North" {
            typed = after(String(key), in: typed)
        }
        XCTAssertEqual(typed, "Captain Snow of the ", "a letter too many is not taken")
        XCTAssertEqual(field(typed).key("N", at: 20..<20), NameKey.refused)
        XCTAssertEqual(field(typed).key("X", at: 8..<8), NameKey.refused, "in the middle too, and nothing falls off the end")
        XCTAssertEqual(field(typed).key("X", at: 8..<9), NameKey.taken, "but in another letter's place")
        XCTAssertEqual(field(typed).key("", at: 19..<20), NameKey.taken, "a letter can always go")
        XCTAssertEqual(field("C").key("", at: 0..<1), NameKey.taken)
        XCTAssertEqual(field("").key("", at: 0..<0), NameKey.taken)
        XCTAssertEqual(field("").key(" ", at: 0..<0), NameKey.taken)
        XCTAssertEqual(field("Frosty Penguin").key("Z", at: 0..<14), NameKey.taken, "the first key in a chosen name's place")
        XCTAssertEqual(field(String(repeating: "a", count: 40)).key("", at: 39..<40), NameKey.taken)
        XCTAssertEqual(field("Zoë").key(Array("B".utf16), at: 3..<3), NameKey.taken)
        XCTAssertEqual(field("Zoë").key("B", at: 2..<9), NameKey.taken, "a place that is not in the field is iOS's own matter")
    }

    func testOfALongTextTheStartStays() {
        let long = String(repeating: "Snow day ", count: 60)
        XCTAssertEqual(after(long, in: "Frosty Penguin", over: 0..<14), "Snow day Snow day Sn")
        XCTAssertEqual(field("Merry Badger").key(long, at: 6..<12), NameKey.part(field("Merry Snow day Snow "), end: 20))
        XCTAssertEqual(field("Merry Badger").key(long, at: 0..<5), NameKey.part(field("Snow day Snow Badger"), end: 13), "what stood after it stays")
        XCTAssertEqual(after(long, in: "Captain Snow of the "), "Captain Snow of the ")
        XCTAssertEqual(after(String(repeating: "a", count: 500), in: ""), String(repeating: "a", count: 20))
        XCTAssertEqual(after("   " + String(repeating: "b", count: 500), in: ""), String(repeating: "b", count: 20))
        XCTAssertEqual(after("Zoë\nand\tthe others from down the road", in: ""), "Zoë and\tthe others f")
        // A letter of two parts is taken whole or not at all.
        XCTAssertEqual(after("\u{1F98A}\u{1F98A}", in: String(repeating: "a", count: 19)), String(repeating: "a", count: 19))
        XCTAssertEqual(after("\u{1F98A}\u{1F98A}", in: String(repeating: "a", count: 17)), String(repeating: "a", count: 17) + "\u{1F98A}")
        XCTAssertEqual(after(String(repeating: "\u{1F98A}", count: 500), in: "").count, 10)
        XCTAssertEqual(after(String(repeating: "e\u{308}", count: 25), in: "").count, 20, "an accent of its own is no letter more")
        XCTAssertEqual(field("").key("\u{1F98A}", at: 0..<0), NameKey.taken, "the server says of an emoji what is wrong with it")
        XCTAssertEqual(field("\u{1F98A}B").key("Z", at: 1..<2), NameKey.taken, "half a letter is iOS's own matter")
    }

    /// The keyboard's Done comes as a line's end in a field that can be of two lines.
    func testDoneIsNoLetter() {
        for end in ["\n", "\r", "\r\n", "\u{2028}"] {
            XCTAssertEqual(field("Zoë").key(end, at: 3..<3), NameKey.done)
            XCTAssertEqual(field("Zoë").key(end, at: 0..<3), NameKey.done, "nothing is lost with it, a chosen word neither")
            XCTAssertEqual(field("").key(end, at: 0..<0), NameKey.done)
        }
        XCTAssertEqual(field("").key("Zoë\nBell", at: 0..<0), NameKey.part(field("Zoë Bell"), end: 8), "a text of two lines is one")
        XCTAssertEqual(after("\nBell\n", in: "Zoë"), "Zoë Bell ")
        XCTAssertEqual(tidyName(after("Zoë\r\nBell", in: "")), "Zoë Bell")
    }

    /// What came into the field past the keys is held to the same.
    func testWhatIsInTheFieldIsHeldToTheSame() {
        for name in ["", " ", "Zoë B", "Captain Snow of the "] {
            XCTAssertEqual(field(name).asName, field(name))
        }
        XCTAssertEqual(field("Captain Snow of the North").asName.typed, "Captain Snow of the ")
        XCTAssertEqual(field("Zoë\nBell").asName.typed, "Zoë Bell")
        XCTAssertEqual(field("\n\n").asName.typed, "")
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
