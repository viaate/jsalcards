import Foundation
import XCTest
@testable import SnowlightCore

/// Friends in Call it, against the server's own examples (Fixtures/friends/golden.json, a copy of api/test/friends-golden.json):
/// what the phone sends is what the server takes there, and what it answers there is what the phone makes a group of. The
/// examples are for Tuesday, January 12, 2027 in New York; every person in them is made up, and so is every name they typed.
final class FriendsBookTests: XCTestCase {
    private let key = Data(String(repeating: "k", count: 43).utf8)
    private let school = "130000000001"
    private let zone = "America/New_York"

    private func examples() throws -> [String: JSONValue] {
        return try XCTUnwrap(FixtureFile.json("friends/golden.json").fields)
    }

    private func answer(_ name: String) throws -> Data {
        let all = try XCTUnwrap(JSONSerialization.jsonObject(with: FixtureFile.data("friends/golden.json")) as? [String: [String: Any]])
        return try JSONSerialization.data(withJSONObject: XCTUnwrap(XCTUnwrap(all[name], name)["answer"]))
    }

    private func at(_ text: String) throws -> Int64 {
        return try XCTUnwrap(parseInstant(text), text)
    }

    /// The game of the examples' person at 7 PM on Monday, January 11, in New York.
    private func game(
        _ side: CallSide? = .closed, day: String = "2027-01-12", at now: String = "2027-01-12T00:00:00Z", streak: Int = 6, isTaken: Bool = true,
        isTold: Bool = false, school: String? = nil
    ) throws -> FriendsGame {
        return FriendsGame(
            school: school ?? self.school, zone: zone, day: day, side: side, canPick: isTaken, isTaken: isTaken, isTold: isTold,
            tellsAt: isTaken ? try at("2027-01-12T02:00:00Z") : nil, turnsAt: try at("2027-01-12T05:00:00Z"), streak: streak, right: 41, told: 60, flakes: 1_240,
            viewer: zone, now: try at(now)
        )
    }

    /// A person who typed a name over the made-up one.
    private func typed(_ name: String, color: Int) throws -> FriendFace {
        var face = FriendFace(name: try XCTUnwrap(FriendName(number: 0)), color: color)
        face.field.typed = name
        return face
    }

    private func made() throws -> FriendsBook {
        return try XCTUnwrap(FriendsBook.made(answer("make"), for: game(), at: 1_000))
    }

    private func check(_ call: ServerCall?, is name: String, line: UInt = #line) throws {
        let example = try XCTUnwrap(examples()[name]?.fields, name, line: line)
        let call = try XCTUnwrap(call, name, line: line)
        let methods: [ServerCall.Method: String] = [.get: "GET", .post: "POST", .put: "PUT", .delete: "DELETE"]
        XCTAssertEqual(methods[call.method].map { JSONValue.string($0) }, example["method"], name, line: line)
        guard case .string(let path)? = example["path"] else {
            return XCTFail(name, line: line)
        }
        XCTAssertTrue(call.address.absoluteString.hasSuffix(path), "\(call.address) is not \(path)", line: line)
        XCTAssertEqual(call.body.flatMap { JSONValue.read($0) } ?? .null, example["send"], name, line: line)
        XCTAssertEqual(call.key, key, line: line)
    }

    // What is sent -------------------------------------------------------------------------------

    func testWhatIsSentIsWhatTheServerTakes() throws {
        let face = FriendFace(name: try XCTUnwrap(FriendName(number: 523)), color: 2)
        try check(FriendsBook.making(game(), as: face, key: key), is: "make")
        try check(FriendsBook.making(game(), as: typed("J.", color: 2), key: key), is: "make_name_length")
        let link = try XCTUnwrap(JoinLink(opened: "snowlight:" + "//join/K7QM2XWD9FTR.130000000001"))
        try check(FriendsBook.joining(link, as: typed("  Zoë   B. ", color: 5), key: key), is: "join")
        try check(FriendsBook.joining(link, as: typed("Zoë 🦊", color: 5), key: key), is: "join_name_chars")
        try check(FriendsBook.renaming(typed("Zoë O’Neil", color: 5), key: key), is: "name")
        let book = try made()
        try check(book.reading(game(), key: key), is: "nobody_picked")
        try check(book.telling(game(), key: key), is: "pick")
        try check(book.looking(game(), key: key), is: "look")
        try check(FriendsBook.inviting(key: key), is: "code")
        try check(book.removing(FriendRef(ref: "m4tb9w"), key: key), is: "remove")
        try check(FriendsBook.leaving(key: key), is: "leave")
        let sent = try book.hearing(answer("pick"), of: game(), at: 2_000)
        try check(sent.telling(game(streak: 7), key: key), is: "counts_alone")
    }

    /// The school is in no body, and nothing is asked without a group.
    func testTheSchoolIsNeverSent() throws {
        let face = FriendFace(name: try XCTUnwrap(FriendName(number: 0)), color: 0)
        let link = try XCTUnwrap(JoinLink(opened: "snowlight:" + "//join/K7QM2XWD9FTR.130000000001"))
        let book = try made()
        let calls = try [
            FriendsBook.making(game(), as: face, key: key), FriendsBook.joining(link, as: face, key: key), book.reading(game(), key: key),
            book.telling(game(), key: key), book.looking(game(), key: key),
        ]
        for call in calls {
            let call = try XCTUnwrap(call)
            XCTAssertFalse((call.address.absoluteString + String(decoding: call.body ?? Data(), as: UTF8.self)).contains(school))
        }
        XCTAssertNil(try FriendsBook().telling(game(), key: key))
        XCTAssertNil(try FriendsBook().reading(game(), key: key))
        XCTAssertNil(try book.telling(game(school: "130000000002"), key: key), "another school's pick is nobody's to see")
    }

    func testAPickIsSentOnceAndTheCountsAloneWhenItIsLate() throws {
        let book = try made()
        let sent = try book.hearing(answer("pick"), of: game(), at: 2_000)
        XCTAssertNil(try sent.telling(game(), key: key), "nothing new")
        XCTAssertNotNil(try sent.telling(game(.open), key: key), "the other side")
        let late = try XCTUnwrap(book.telling(game(isTaken: false, isTold: true), key: key)?.body)
        XCTAssertNil(JSONValue.read(late)?.fields?["day"])
        let missed = try book.missing(game())
        XCTAssertNil(try JSONValue.read(XCTUnwrap(missed.telling(game(), key: key)?.body))?.fields?["side"], "too late once is too late")
        // The counts told alone do not forget the pick told before.
        let counts = try sent.hearing(answer("counts_alone"), of: game(streak: 7, isTaken: false), at: 3_000)
        XCTAssertTrue(try counts.hasPick(game(streak: 7)))
    }

    // What it answers ----------------------------------------------------------------------------

    func testEachAnswerIsRead() throws {
        for (name, others) in [("nobody_picked", 2), ("one_friend_picked", 2), ("look", 2), ("nine_pm", 2), ("next_day", 2), ("remove", 1), ("ten_people", 9)] {
            let book = try made().hearing(answer(name), at: 5_000)
            XCTAssertEqual(book.readAt, 5_000, name)
            XCTAssertEqual(book.group?.others.count, others, name)
        }
        let look = try made().hearing(answer("look"), at: 5_000)
        XCTAssertEqual(look.group?.looked, true)
        XCTAssertEqual(look.group?.others.first?.side, .open)
        XCTAssertNil(try made().hearing(answer("one_friend_picked"), at: 5_000).group?.others.first?.side)
        for other in [Data(), Data("{}".utf8), Data(#"{"group":{}}"#.utf8), Data("<html></html>".utf8)] {
            XCTAssertEqual(try made().hearing(other, at: 9), try made())
        }
    }

    func testEachRefusalIsRead() throws {
        let free = try XCTUnwrap(FriendName("Wintry Eagle"))
        let said: [(String, FriendsProblem)] = [
            ("join_no_code", .noCode), ("join_name_taken", .nameTaken(free)), ("make_name_length", .nameLength), ("join_name_chars", .nameChars),
            ("join_name_blocked", .nameBlocked), ("name_taken", .nameTaken(free)), ("name_blocked", .nameBlocked), ("name_no_group", .gone),
            ("name_slow_down", .slowDown(86_340_000)), ("name_bad", .notNow), ("make_in_group", .inGroup), ("look_pick_first", .pickFirst), ("pick_looked", .looked),
            ("pick_closed_now", .closedNow), ("join_removed", .removed), ("join_full", .full), ("leave_again", .gone), ("join_slow_down", .slowDown(840_000)),
            ("full_house", .fullHouse), ("make_bad", .notNow),
        ]
        for (name, problem) in said {
            XCTAssertEqual(FriendsProblem(try answer(name)), problem, name)
        }
        XCTAssertEqual(FriendsProblem(Data(#"{"error":"not_found"}"#.utf8)), .notNow, "friends are switched off, and the group is not gone")
        XCTAssertEqual(FriendsProblem(Data("<html></html>".utf8)), .noAnswer)
        XCTAssertEqual(FriendsProblem(Data(#"{"error":"name_taken","free":[]}"#.utf8)), .nameTaken(nil))
        XCTAssertEqual(FriendsProblem(Data(#"{"error":"name_taken","free":[7,"","Lucky Penguin"]}"#.utf8)), .nameTaken(FriendName("Lucky Penguin")))
    }

    /// A name asked for is the person's once the server says so, as the server wrote it.
    func testAnotherNameIsTheServersAnswer() throws {
        let link = try XCTUnwrap(JoinLink(opened: "snowlight:" + "//join/K7QM2XWD9FTR.130000000001"))
        let book = try XCTUnwrap(FriendsBook.joined(answer("join"), by: link, at: at("2027-01-12T00:00:00Z")))
        let face = try XCTUnwrap(FriendFace(of: book))
        XCTAssertEqual(face.field.typed, "Zoë B")
        XCTAssertEqual(face.color, 5)
        XCTAssertFalse(face.isUntouched, "the name is theirs, and not a made-up one to go on from")
        XCTAssertTrue(book.hasName(face), "nothing is asked for the name they have")
        XCTAssertTrue(try book.hasName(typed(" Zoe\u{308}  B. ", color: 5)), "nor for the same with more spaces")
        XCTAssertFalse(try book.hasName(typed("zoë b", color: 5)), "small letters are another way to write it")
        let named = try book.hearing(answer("name"), at: 9)
        XCTAssertEqual(named.seenAs?.drawnString, "Your friends see you as Zoë O'Neil.")
        XCTAssertEqual(named.group?.others.first, book.group?.others.first)
        XCTAssertEqual(named.inviteCode(at: try at("2027-01-12T04:00:00Z")), "K7QM2XWD9FTR", "the group and its link are the same")
        XCTAssertNil(FriendFace(of: FriendsBook()))
        XCTAssertFalse(FriendsBook().hasName(face))
    }

    /// A name that is no line of a name's length is no answer of the server's: nothing of it is drawn.
    func testANameIsALineOfTwentyLetters() throws {
        for name in ["Zoë B", "Goalie 31", "WWWWWWWWWWWWWWWWWWWW", "7"] {
            XCTAssertEqual(FriendName(name)?.text, name)
        }
        for name in ["", "WWWWWWWWWWWWWWWWWWWWW", "Zoë\nB", "Zoë\u{202E}B", "Zoë\u{200D}B", "\u{7}"] {
            XCTAssertNil(FriendName(name), name)
        }
        let long = String(decoding: try answer("join"), as: UTF8.self).replacingOccurrences(of: "Zoë B", with: "Zoë B and all of the others")
        XCTAssertEqual(try made().hearing(Data(long.utf8), at: 9), try made())
    }

    /// An answer of the day before says who is there and nothing of today's picks.
    func testAnotherDaysPicksAreNotTodays() throws {
        let group = try XCTUnwrap(made().hearing(answer("look"), at: 5).group)
        XCTAssertEqual(group.on("2027-01-12"), group)
        let next = group.on("2027-01-13")
        XCTAssertFalse(next.looked)
        XCTAssertEqual(next.others.map { $0.picked }, [false, false])
        XCTAssertEqual(next.others.compactMap { $0.side }, [])
        XCTAssertEqual(next.others.first?.streak, 2)
        XCTAssertEqual(next.others.map { $0.fresh }, [false, false])
    }

    // What is kept -------------------------------------------------------------------------------

    func testTheGroupIsKeptWithItsNames() throws {
        var typed = SearchQuery()
        typed.typed = "  Best\n friend of mine since forever "
        let friend = FriendRef(ref: "m4tb9w")
        let book = try made().hearing(answer("look"), of: game(), at: 7).naming(friend, typed).missing(game(day: "2027-01-11"))
        XCTAssertEqual(book.names["m4tb9w"], "Best friend of mine ")
        XCTAssertEqual(try FriendsBook.decode(XCTUnwrap(book.stored())), try XCTUnwrap(FriendsBook.decode(XCTUnwrap(book.stored()))))
        let kept = try XCTUnwrap(FriendsBook.decode(XCTUnwrap(book.stored())))
        XCTAssertEqual(kept.group, book.group)
        XCTAssertEqual(kept.school, HomeSchool(id: school))
        XCTAssertEqual(kept.code, "K7QM2XWD9FTR")
        XCTAssertEqual(kept.missed, "2027-01-11")
        XCTAssertNil(try kept.telling(game(), key: key), "what was sent is kept too")
        XCTAssertEqual(kept.ownName(of: friend), kept.ownName(of: friend))
        XCTAssertFalse(try String(decoding: XCTUnwrap(book.telling(game(streak: 9), key: key)?.body), as: UTF8.self).contains("Best"), "a name of one's own is never sent")
        XCTAssertEqual(kept.group?.others.map { $0.name.text }, book.group?.others.map { $0.name.text })
        XCTAssertNil(try made().naming(friend, SearchQuery()).names["m4tb9w"])
        XCTAssertNil(try book.hearing(answer("remove"), at: 9).names["m4tb9w"], "gone with the friend")
        XCTAssertNil(FriendsBook().stored())
        for other in ["", "{}", "[]", #"{"version":2}"#] {
            XCTAssertNil(FriendsBook.decode(Data(other.utf8)))
        }
    }

    func testTheCodeIsSentWhileItWorks() throws {
        let book = try made()
        XCTAssertEqual(book.inviteCode(at: try at("2027-01-19T23:00:00Z")), "K7QM2XWD9FTR", "the evening of January 19 in New York")
        XCTAssertNil(book.inviteCode(at: try at("2027-01-20T05:30:00Z")))
        XCTAssertEqual(try book.hearingCode(answer("code")).code, "P4HB8NZT3CVG")
        XCTAssertNil(try book.removed(answer("remove"), at: 9).code, "taking somebody out ends it")
        let link = try XCTUnwrap(JoinLink(opened: "snowlight:" + "//join/K7QM2XWD9FTR.130000000001"))
        let joined = try XCTUnwrap(FriendsBook.joined(answer("join"), by: link, at: at("2027-01-12T00:00:00Z")))
        XCTAssertEqual(joined.school, HomeSchool(id: school))
        XCTAssertEqual(joined.inviteCode(at: try at("2027-01-12T04:00:00Z")), "K7QM2XWD9FTR")
        XCTAssertNil(joined.inviteCode(at: try at("2027-01-12T06:00:00Z")))
        XCTAssertEqual(InviteLink(code: "K7QM2XWD9FTR", school: school)?.text, "https:" + "//snowlightmap.com/join/#K7QM2XWD9FTR.130000000001")
        XCTAssertNil(InviteLink(code: "K7QM", school: school))
        XCTAssertNil(InviteLink(code: "K7QM2XWD9FTR", school: "1"))
        XCTAssertEqual(FriendReport(ref: "m4tb9w")?.address.absoluteString.hasSuffix("body=Code%3A%20m4tb9w"), true)
        XCTAssertNil(FriendReport(ref: "Maya"))
    }

    func testTheNamesAreTheServersList() throws {
        let list = try XCTUnwrap(FixtureFile.json("friends/names.json").fields)
        XCTAssertEqual(list["first"]?.items, FriendNames.first.map { .string($0) })
        XCTAssertEqual(list["second"]?.items, FriendNames.second.map { .string($0) })
        XCTAssertEqual(FriendName.count, 1_600)
        XCTAssertNil(FriendName(number: 1_600))
        XCTAssertNil(FriendName(number: -1))
        XCTAssertEqual(FriendsLines.name(try XCTUnwrap(FriendName(number: 41))).drawnString, FriendNames.first[1] + " " + FriendNames.second[1])
    }

    // When it is asked ---------------------------------------------------------------------------

    func testItIsAskedOnceAMinuteAndThenSeldom() throws {
        let now = try game()
        let opened = now.now
        XCTAssertEqual(FriendsBook.wait(openedAt: opened, askedAt: nil, now), 0)
        XCTAssertEqual(FriendsBook.wait(openedAt: opened, askedAt: opened, now), 60_000)
        XCTAssertEqual(FriendsBook.wait(openedAt: opened, askedAt: opened - 50_000, now), 10_000, "opening the page again asks no sooner")
        XCTAssertEqual(FriendsBook.wait(openedAt: opened, askedAt: opened - 90_000, now), 0)
        XCTAssertEqual(FriendsBook.wait(openedAt: opened - 300_000, askedAt: opened, now), 300_000)
        // 9 PM is in the middle of a long wait: it is asked then.
        let near = try game(at: "2027-01-12T01:58:00Z")
        XCTAssertEqual(FriendsBook.wait(openedAt: near.now - 900_000, askedAt: near.now, near), 120_000)
        let nearer = try game(at: "2027-01-12T01:59:50Z")
        XCTAssertEqual(FriendsBook.wait(openedAt: nearer.now - 900_000, askedAt: nearer.now, nearer), 60_000, "and never twice in a minute")
    }

    // A look and the pick ------------------------------------------------------------------------

    private func picked(_ side: CallSide, flakes: Int = 0) throws -> CallItBook {
        let pick = #"{"school":"\#(school)","day":"2027-01-12","closed":\#(side == .closed),"percent":64,"zone":"\#(zone)","index":1,"directory":{"generatedOn":"2026-09-24","schools":6,"districts":2},"flakes":\#(flakes)}"#
        return try XCTUnwrap(CallItBook.decode(Data(#"{"version":1,"flakes":1240,"streak":2,"open":[\#(pick)],"past":[]}"#.utf8)))
    }

    /// The server's side is the one that counts for the friends; flakes on the other stand.
    func testALookKeepsThePick() throws {
        let looked = try made().hearing(answer("look"), at: 5)
        XCTAssertEqual(try picked(.closed).hearing(looked).open.first?.looked, true)
        XCTAssertEqual(try picked(.open).hearing(looked).open.first?.side, .closed)
        XCTAssertEqual(try picked(.open, flakes: 50).hearing(looked).open.first?.side, .open)
        XCTAssertEqual(try picked(.open, flakes: 50).hearing(looked).open.first?.looked, true)
        XCTAssertNil(try picked(.closed).hearing(made().hearing(answer("picked_not_looked"), at: 5)).open.first?.looked)
        XCTAssertNil(try picked(.closed).hearing(FriendsBook()).open.first?.looked)
        XCTAssertEqual(CallItBook().hearing(looked), CallItBook())
        // The mark is kept, and a game kept before there were friends has none (CallItTests, testTheTextKeptBeforeStillReads).
        let kept = try XCTUnwrap(CallItBook.decode(XCTUnwrap(picked(.closed).hearing(looked).stored())))
        XCTAssertEqual(kept.open.first?.looked, true)
        XCTAssertNil(try picked(.closed).open.first?.looked)
    }
}
