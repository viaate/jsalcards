import Foundation
import XCTest
@testable import SnowlightCore

/// Every call the app can make to its server, and what it reads of a refusal (Files/ServerAddress.swift), and the address a
/// friend's invitation opens the app with (Files/JoinLink.swift).
final class ServerCallTests: XCTestCase {
    private let phone = Data((String(repeating: "a", count: 22) + "." + String(repeating: "B", count: 43)).utf8)
    private let friend = Data((String(repeating: "x", count: 41) + "-_").utf8)
    private let body = Data("{}".utf8)

    private func check(_ call: ServerCall?, _ method: ServerCall.Method, _ path: String, body: Data?, key: Data?, line: UInt = #line) {
        XCTAssertEqual(call?.method, method, line: line)
        XCTAssertEqual(call?.address.scheme, "https", line: line)
        XCTAssertEqual(call?.address.host, "snowlight-api.claudette-speaking.workers.dev", line: line)
        XCTAssertEqual(call?.address.absoluteString.hasSuffix(".workers.dev/v1/" + path), true, line: line)
        XCTAssertEqual(call?.body, body, line: line)
        XCTAssertEqual(call?.key, key, line: line)
    }

    func testEachCallHasItsMethodItsAddressAndItsKey() throws {
        let day = try XCTUnwrap(LiveDay("2027-01-12"))
        check(.phoneNew(body), .post, "phones", body: body, key: nil)
        check(.phoneChange(body, key: phone), .put, "phones/me", body: body, key: phone)
        check(.phoneGone(key: phone), .delete, "phones/me", body: nil, key: phone)
        check(.friendsNew(body, key: friend), .post, "friends", body: body, key: friend)
        check(.friendsJoin(body, key: friend), .post, "friends/join", body: body, key: friend)
        check(.friends(on: day, key: friend), .get, "friends?day=2027-01-12", body: nil, key: friend)
        check(.friendsMe(body, key: friend), .put, "friends/me", body: body, key: friend)
        check(.friendsName(body, key: friend), .put, "friends/name", body: body, key: friend)
        check(.friendsLook(body, key: friend), .post, "friends/look", body: body, key: friend)
        check(.friendsCode(key: friend), .post, "friends/code", body: nil, key: friend)
        check(.friendsRemove("m4tb9w", key: friend), .delete, "friends/members/m4tb9w", body: nil, key: friend)
        check(.friendsLeave(key: friend), .delete, "friends/me", body: nil, key: friend)
    }

    func testAKeyOfAnotherFormMakesNoCall() {
        for key in ["", "a.b", String(repeating: "a", count: 66), String(repeating: "a", count: 22) + "." + String(repeating: "b", count: 42) + "\n"] {
            XCTAssertNil(ServerCall.phoneChange(body, key: Data(key.utf8)), key)
            XCTAssertNil(ServerCall.phoneGone(key: Data(key.utf8)), key)
        }
        XCTAssertNil(ServerCall.phoneGone(key: friend))
        XCTAssertNil(ServerCall.friendsLeave(key: phone))
        XCTAssertNil(ServerCall.friendsLeave(key: Data((String(repeating: "x", count: 42) + "é").utf8)))
        XCTAssertNil(ServerCall.friendsLeave(key: Data((String(repeating: "x", count: 42) + " ").utf8)))
    }

    func testAKeyMadeHereIsInTheLettersTheServerTakes() {
        XCTAssertEqual(String(decoding: ServerKey.letters(of: Data([0xFB, 0xFF, 0xFE, 0x00])), as: UTF8.self), "-__-AA")
        XCTAssertTrue(isFriendKey(ServerKey.letters(of: Data(repeating: 0xFF, count: 32))))
    }

    func testAnotherPersonIsNamedOnlyAsTheServerNamesThem() {
        for ref in ["", "me", "../../x", "m4tb9", "m4tb9ww", "M4TB9W", "m4tb9a", "m4tb9%"] {
            XCTAssertNil(ServerCall.friendsRemove(ref, key: friend), ref)
        }
    }

    func testARefusalIsReadWithItsWaitAndItsFreeNames() {
        let slow = ServerRefusal(Data(#"{"error":"slow_down","retry_after":7140}"#.utf8))
        XCTAssertEqual(slow?.error, "slow_down")
        XCTAssertEqual(slow?.retryAfter, 7_140)
        XCTAssertEqual(slow?.free, [])
        let taken = ServerRefusal(Data(#"{"error":"name_taken","free":["Wintry Eagle",640,"Lucky Penguin"]}"#.utf8))
        XCTAssertEqual(taken?.free, ["Wintry Eagle", "Lucky Penguin"])
        XCTAssertNil(taken?.retryAfter)
        XCTAssertNil(ServerRefusal(Data(#"{"error":"slow_down","retry_after":-1}"#.utf8))?.retryAfter)
        XCTAssertNil(ServerRefusal(Data(#"{"error":"slow_down","retry_after":1e300}"#.utf8))?.retryAfter)
        for other in ["", "<html></html>", "[]", "{}", #"{"error":4}"#] {
            XCTAssertNil(ServerRefusal(Data(other.utf8)), other)
        }
    }

    func testAnInvitationIsTakenInItsOneFormOnly() throws {
        let scheme = "snowlight:" + "//"
        let link = try XCTUnwrap(JoinLink(opened: scheme + "join/K7QM2XWD9FTR.130000000001"))
        XCTAssertEqual(link.code, "K7QM2XWD9FTR")
        XCTAssertEqual(link.school, HomeSchool(id: "130000000001"))
        XCTAssertNil(CardLink.school(opened: scheme + "join/K7QM2XWD9FTR.130000000001"))
        let page = try XCTUnwrap(CardLink.page(of: HomeSchool(id: "130000000001")))
        XCTAssertNil(JoinLink(opened: page))
        for other in [
            "join/", "join/K7QM2XWD9FTR", "join/K7QM2XWD9FTR.", "join/K7QM2XWD9FT.130000000001", "join/k7qm2xwd9ftr.130000000001",
            "join/K7QM2XWD9FTA.130000000001", "join/K7QM2XWD9FTR.13", "join/K7QM2XWD9FTR.130000000001.", "join/K7QM2XWD9FTR.130000000001?x",
            "school/130000000001", "joins/K7QM2XWD9FTR.130000000001",
        ] {
            XCTAssertNil(JoinLink(opened: scheme + other), other)
        }
        XCTAssertNil(JoinLink(opened: "https:" + "//snowlightmap.com/join/#K7QM2XWD9FTR.130000000001"))
    }

    func testTheAppReadsThreeMoreLiveFiles() {
        for (file, path) in [(LiveFile.opens, "live/opens.json"), (.weatherNow, "weather/now.json"), (.busHour, "weather/bus-hour.json")] {
            XCTAssertEqual(LiveAddress(file, at: .first)?.address.absoluteString, LiveRoot.first.text + path)
            XCTAssertEqual(LiveAddress(file, at: .second)?.address.absoluteString, LiveRoot.second.text + path)
            XCTAssertEqual(LiveSchedule.every(file), 300_000)
            XCTAssertEqual(LiveSchedule.timeout(file), 20_000)
            // No screen waits for one, and the run of a school's reads asks for none.
            XCTAssertFalse(LiveFile.always.contains(file))
        }
    }

    func testASchoolsPictureHasItsPlaceInTheSharedFolder() {
        let folder = URL(fileURLWithPath: "shared", isDirectory: true)
        XCTAssertTrue(SharedPictures.file(of: HomeSchool(id: "130000000001"), in: folder).path.hasSuffix("shared/pictures/130000000001.png"))
        XCTAssertTrue(SharedPictures.folder(in: folder).path.hasSuffix("shared/pictures"))
        XCTAssertEqual(SharedPictures.side, 256)
    }
}
