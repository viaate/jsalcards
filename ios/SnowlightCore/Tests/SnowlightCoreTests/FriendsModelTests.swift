import Foundation
import XCTest
@testable import SnowlightCore

/// What the page says of a group of friends (Screens/FriendsModel.swift), over the tour's made-up school, its evenings and its
/// made-up groups (Fixtures/tour/tour-friends-*.json): the order, the shared places, the gray streaks, how many picked a side,
/// and what a look changes in every state a pick can have.
final class FriendsModelTests: XCTestCase {
    private let school = HomeSchool(id: "000000000002")
    private let key = Data(String(repeating: "k", count: 43).utf8)

    private func input(_ name: String) throws -> MySchoolInput {
        return try XCTUnwrap(MySchoolInput.decode(try FixtureFile.data("tour/\(name).json"), viewerZone: nil), name)
    }

    private func friends(_ name: String) throws -> FriendsBook {
        return try XCTUnwrap(FriendsBook.decode(try FixtureFile.data("tour/tour-friends-\(name).json")), name)
    }

    /// The game of a person with a streak of 3 and 13 right picks this school year.
    private func start() throws -> CallItBook {
        let text = #"{"version":1,"flakes":1240,"streak":3,"best":6,"year":{"from":2026,"told":16,"yours":13,"forecasts":14},"open":[],"past":[]}"#
        return try XCTUnwrap(CallItBook.decode(Data(text.utf8)))
    }

    private func saved(_ schools: HomeSchool...) -> ChosenSchools {
        var chosen = ChosenSchools()
        for one in schools {
            chosen.add(one)
        }
        return chosen
    }

    private func model(_ book: FriendsBook, _ game: CallItBook, _ at: MySchoolInput, offline: Bool = false) throws -> FriendsModel {
        var state = FriendsNow(now: at.now)
        state.isOffline = offline
        return try XCTUnwrap(friendsModel(book, FriendsGame(game, at), saved(school), state))
    }

    /// A group with the counts and picks given, on the storm's evening, which the person has looked at.
    private func group(_ others: [(streak: Int?, right: Int?, side: CallSide?)], looked: Bool = true) throws -> FriendsBook {
        let refs = ["m4tb9w", "h8rn3c", "t5vz8g", "b2cd3f"]
        let names = ["Zoë B", "Goalie 31", "Captain Snow", "DJ Frost"]
        let list = others.enumerated().map { at, one in
            let counts = one.streak.map { #","streak":\#($0)"# } ?? ""
            let right = one.right.map { #","right":\#($0)"# } ?? ""
            let side = one.side.map { #","closed":\#($0 == .closed)"# } ?? ""
            return #"{"ref":"\#(refs[at])","name":"\#(names[at])","color":1,"picked":\#(one.side != nil),"fresh":\#(one.side != nil)\#(counts)\#(right)\#(side)}"#
        }
        let me = #"{"ref":"q7x2kd","name":"Happy Robin","color":2,"picked":true,"closed":true,"fresh":true}"#
        let text = #"{"version":1,"school":"000000000002","zone":"America/Chicago","keeper":false,"day":"2027-01-05","looked":\#(looked),"me":\#(me),"others":[\#(list.joined(separator: ","))],"readAt":5}"#
        return try XCTUnwrap(FriendsBook.decode(Data(text.utf8)))
    }

    /// A group of the storm's Monday with its picks a week later.
    private func tuesdays(_ book: FriendsBook) throws -> FriendsBook {
        let text = String(decoding: try XCTUnwrap(book.stored()), as: UTF8.self).replacingOccurrences(of: "2027-01-05", with: "2027-01-12")
        return try XCTUnwrap(FriendsBook.decode(Data(text.utf8)))
    }

    // The rows ----------------------------------------------------------------------------------

    func testTheOrderIsByStreakThenByRightPicksAndEqualsShareAPlace() throws {
        let storm = try input("tour-callit-storm")
        let mine = try start().picking(.closed, in: storm)
        let page = try model(group([(3, 13, .open), (3, 20, .closed), (9, 1, .closed), (nil, nil, nil)]), mine, storm)
        // The place is heard and not drawn.
        XCTAssertEqual(page.rows.map { String($0.said.words.drawnString.prefix(2)) }, ["1.", "2.", "3.", "3.", "5."])
        XCTAssertEqual(page.rows.map { $0.face.isMe }, [false, false, true, false, false], "the person first among equals")
        XCTAssertEqual(page.rows.map { $0.streak?.drawnString }, ["9", "3", "3", "3", nil])
        XCTAssertEqual(page.rows.last?.pick.drawnString, "No pick yet")
    }

    func testAStreakIsGrayUntilItsOwnerPicked() throws {
        let storm = try input("tour-callit-storm")
        let before = try model(friends("before"), start(), storm)
        XCTAssertEqual(before.rows.map { $0.isFresh }, [true, false, true, false])
        XCTAssertEqual(before.rows.map { $0.name.drawnString }, ["Zoë B", "You", "Goalie 31", "Sam"])
        XCTAssertEqual(try model(friends("before"), start().picking(.closed, in: storm), storm).rows.map { $0.isFresh }, [true, true, true, false])
        // The next day nobody has picked.
        let next = try model(friends("before"), start(), input("tour-callit"))
        XCTAssertEqual(next.rows.map { $0.isFresh }, [false, false, false, false])
        XCTAssertEqual(next.rows.map { $0.pick.drawnString }, ["No pick yet", "No pick yet", "No pick yet", "No pick yet"])
        XCTAssertNil(next.line)
    }

    func testHowManyPickedCountsThoseWhoseSideIsSeen() throws {
        let storm = try input("tour-callit-storm")
        let mine = try start().picking(.closed, in: storm)
        func count(_ sides: [CallSide?]) throws -> String? {
            return try model(group(sides.map { (1, 1, $0) }), mine, storm).count?.drawnString
        }
        XCTAssertEqual(try count([.closed, .closed, .open]), "3 of 4 picked Closed")
        XCTAssertEqual(try count([.open, .open, nil]), "2 of 3 picked Open")
        XCTAssertEqual(try count([.open]), "1 of 2 picked Closed", "as many of both: Closed is named")
        XCTAssertNil(try count([nil, nil]), "from two on")
        XCTAssertNil(try model(friends("before"), mine, storm).count, "not before a look")
    }

    // A look, in every state of a pick ----------------------------------------------------------

    func testBeforeAndAfterALook() throws {
        let storm = try input("tour-callit-storm")
        let before = try model(friends("before"), start(), storm)
        XCTAssertNil(before.line, "the rows say it")
        XCTAssertEqual(before.rows.map { $0.pick.drawnString }, ["Picked", "No pick yet", "Picked", "No pick yet"])
        XCTAssertEqual(before.look, .none, "you pick first")
        XCTAssertEqual(before.ring.compactMap { $0.side }, [])
        let picked = try start().picking(.closed, in: storm)
        let mine = try model(friends("before"), picked, storm)
        XCTAssertNil(mine.line)
        XCTAssertEqual(mine.rows.map { $0.pick.drawnString }, ["Picked", "Closed", "Picked", "No pick yet"])
        guard case .offered(let button, let under) = mine.look else {
            return XCTFail("no look is offered")
        }
        XCTAssertEqual(button.drawnString, "See their picks")
        XCTAssertEqual(under.shown.drawnString, "This locks your pick")
        XCTAssertEqual(under.spoken.drawnString, "This locks your pick. Everybody’s picks show at 9:00\u{00A0}PM.")
        XCTAssertEqual(mine.ring.compactMap { $0.side }, [.closed], "the person's own")
        let looked = try model(friends("looked"), picked, storm)
        XCTAssertEqual(looked.look, .none)
        XCTAssertNil(looked.line)
        XCTAssertEqual(looked.rows.map { $0.pick.drawnString }, ["Closed", "Closed", "Open", "No pick yet"])
        XCTAssertEqual(looked.rows.map { $0.flakes?.drawnString }, ["2,480 flakes", nil, "1,130 flakes", "960 flakes"], "on a held row")
        XCTAssertEqual(looked.count?.drawnString, "2 of 3 picked Closed")
        XCTAssertEqual(looked.rows.first?.said.words.drawnString, "1. Zoë B. Picked Closed. 2,480 flakes. Streak 7.")
    }

    /// No flakes, flakes on it, and flakes sold: the side stays in each, and flakes come and go as ever.
    func testAfterALookTheSideStays() throws {
        let storm = try input("tour-callit-storm")
        let rise = try input("tour-callit-rise")
        let looked = try friends("looked")
        let free = try start().picking(.closed, in: storm).hearing(looked)
        XCTAssertEqual(free.picking(.open, in: storm), free)
        XCTAssertEqual(callItModel(free, storm).question?.tiles.map { $0.canTap }, [false, false])
        XCTAssertNotNil(callItModel(free, storm).question?.card, "flakes can still go on")
        // One line says why, after a lock.
        XCTAssertEqual(callItModel(free, storm).question?.fine?.shown.drawnString, "Your pick is locked")
        XCTAssertEqual(callItModel(free, storm).question?.fine?.spoken.drawnString.hasPrefix("Your pick is locked. Picks close at"), true)
        XCTAssertEqual(callItModel(free, storm).question?.isLocked, true)
        let on = free.putting(100, for: 156, in: storm)
        XCTAssertEqual(on.flakes, free.flakes - 100)
        let sale = callItModel(on.seen(rise), rise)
        XCTAssertNotNil(sale.question?.card?.sale)
        XCTAssertEqual(sale.question?.tiles.map { $0.spoken?.drawnString.contains("Sell to switch") ?? false }, [false, false], "selling switches nothing now")
        let free2 = try start().picking(.closed, in: storm).putting(100, for: 156, in: storm).seen(rise)
        XCTAssertEqual(callItModel(free2, rise).question?.tiles.map { $0.spoken?.drawnString.contains("Sell to switch") ?? false }, [false, true], "without a look it does")
        let sold = on.seen(rise).selling(for: 123, in: rise)
        XCTAssertEqual(sold.picking(.open, in: rise), sold)
        XCTAssertEqual(callItModel(sold, rise).question?.tiles.map { $0.canTap }, [false, false])
        // Without a look the same pick changes.
        XCTAssertEqual(try start().picking(.closed, in: storm).picking(.open, in: storm).open.first?.side, .open)
    }

    /// 9 PM is the school's, in Chicago, not the reader's in New York: there it is 10 PM, and so it is said.
    func testFromNinePMAllPicksShow() throws {
        let evening = try input("tour-callit")
        let night = try input("tour-callit-night")
        let picked = try start().picking(.closed, in: evening)
        let game = try XCTUnwrap(FriendsGame(picked, night))
        XCTAssertTrue(game.isTold)
        XCTAssertFalse(game.isTaken)
        XCTAssertEqual(game.day, "2027-01-12")
        let page = try model(friends("told"), picked, night)
        XCTAssertEqual(page.count?.drawnString, "3 of 4 picked Closed")
        XCTAssertEqual(page.look, .none)
        XCTAssertNil(page.line)
        // One second before, in Chicago; at 9 PM in New York, where the reader is, nothing shows.
        for (moment, told) in [("2027-01-12T02:59:59Z", false), ("2027-01-12T03:00:00Z", true), ("2027-01-12T02:00:00Z", false)] {
            let at = MySchoolInput(
                closings: evening.closings, predictions: evening.predictions, season: evening.season, school: evening.school, record: evening.record,
                schoolZone: evening.schoolZone, viewerZone: "America/New_York", now: try XCTUnwrap(parseInstant(moment))
            )
            XCTAssertEqual(FriendsGame(picked, at)?.isTold, told, moment)
            XCTAssertEqual(FriendsGame(picked, at)?.day, "2027-01-12", moment)
            if !told, case .offered(_, let under) = try model(tuesdays(friends("before")), picked, at).look {
                XCTAssertTrue(under.spoken.drawnString.hasSuffix("at 10:00\u{00A0}PM."))
            } else {
                XCTAssertTrue(told)
            }
        }
    }

    // No server, no group -------------------------------------------------------------------------

    func testWithNoNetworkTheRowsStay() throws {
        let storm = try input("tour-callit-storm")
        let picked = try start().picking(.closed, in: storm)
        let page = try model(friends("before"), picked, storm, offline: true)
        XCTAssertEqual(page.line?.drawnString, "Your friends can’t see your pick yet.")
        XCTAssertEqual(page.rows.count, 4)
        XCTAssertNotNil(page.updated)
        let late = try model(friends("told").missing(XCTUnwrap(FriendsGame(picked, storm))), picked, storm)
        XCTAssertEqual(late.look, .none)
    }

    /// Before the page has its own files the rows are the server's, the person's own too, in the same seats on the map.
    func testBeforeTheGameIsReadTheRowsAreTheServers() throws {
        let storm = try input("tour-callit-storm")
        let page = try XCTUnwrap(friendsModel(friends("looked"), nil, saved(school), FriendsNow(now: storm.now)))
        XCTAssertEqual(page.rows.map { $0.name.drawnString }, ["Zoë B", "You", "Goalie 31", "Sam"])
        XCTAssertEqual(page.ring.map { $0.isMe }, [true, false, false, false])
        XCTAssertNil(page.elsewhere)
        XCTAssertNotNil(friendsModel(try friends("looked"), nil, saved(HomeSchool(id: "000000000004")), FriendsNow(now: storm.now))?.elsewhere)
        XCTAssertEqual(callItModel(try start(), storm).over(page.count).callout?.name.drawnString, "2 of 3 picked Closed")
        XCTAssertNil(callItModel(try start(), storm).over(page.count).callout?.chip)
        XCTAssertEqual(callItModel(try start(), storm).over(nil), callItModel(try start(), storm))
    }

    func testWithNoGroupThereIsOneRow() throws {
        let storm = try input("tour-callit-storm")
        let page = try model(FriendsBook(), start(), storm)
        XCTAssertEqual(shownTexts(in: page).map { $0.drawnString }, ["Play with friends"])
        XCTAssertNil(friendsModel(FriendsBook(), nil, ChosenSchools(), FriendsNow(now: 0)))
        var state = FriendsNow(now: storm.now)
        state.isTooYoung = true
        let young = friendsModel(FriendsBook(), FriendsGame(try start(), storm), saved(school), state)
        XCTAssertEqual(young?.note?.drawnString, "Friends is for people 13 and older.")
        state.isTooYoung = false
        state.isOver = true
        XCTAssertEqual(friendsModel(FriendsBook(), FriendsGame(try start(), storm), saved(school), state)?.note?.drawnString, "You’re not in a group anymore.")
    }

    /// Another home school than the group's: no pick of it is shown or sent, and the way back is one tap.
    func testAnotherSchoolIsNotTheGroups() throws {
        let storm = try input("tour-callit-storm")
        let text = String(decoding: try FixtureFile.data("tour/tour-friends-looked.json"), as: UTF8.self).replacingOccurrences(of: "000000000002", with: "000000000004")
        let book = try XCTUnwrap(FriendsBook.decode(Data(text.utf8)))
        let game = try XCTUnwrap(FriendsGame(start().picking(.closed, in: storm), storm))
        XCTAssertNil(book.telling(game, key: key))
        let page = try XCTUnwrap(friendsModel(book, game, saved(school, HomeSchool(id: "000000000004")), FriendsNow(now: storm.now)))
        XCTAssertEqual(page.elsewhere?.text.drawnString, "Your group calls another school.")
        XCTAssertEqual(page.elsewhere?.button?.drawnString, "Make this my home school")
        XCTAssertEqual(page.ring, [])
        XCTAssertEqual(page.rows, [])
        XCTAssertNil(page.count)
        XCTAssertNotNil(page.leave)
    }

    func testTenIsTheMost() throws {
        let storm = try input("tour-callit-storm")
        let page = try model(friends("ten"), start().picking(.closed, in: storm), storm)
        XCTAssertEqual(page.rows.count, 10)
        XCTAssertEqual(page.ring.count, 10)
        XCTAssertNil(page.invite)
        XCTAssertNotNil(page.remove, "this one made the group")
        XCTAssertNil(try model(group([(1, 1, nil)]), start(), storm).remove)
        XCTAssertNil(try model(group([(1, 1, nil)]), start(), storm).link, "a new code has to be asked for")
        XCTAssertEqual(try model(group([(1, 1, nil)]), start(), storm).newLink?.drawnString, "A new link ends the old one.", "which is said before it is")
        XCTAssertNil(try model(friends("looked"), start(), storm).newLink)
        XCTAssertNil(page.newLink)
        let link = try XCTUnwrap(model(friends("looked"), start(), storm).link)
        XCTAssertEqual(link.text.drawnString.hasSuffix("#K7QM2XWD9FTR.000000000002"), true)
    }

    // The sheets -------------------------------------------------------------------------------

    func testWhatASheetSaysBeforeAnythingIsSent() throws {
        let face = FriendFace(name: try XCTUnwrap(FriendName(number: 0)), color: 9)
        XCTAssertEqual(face.color, 7)
        let making = FriendsForm(making: face, problem: nil)
        XCTAssertTrue(making.canGo)
        XCTAssertEqual(making.name?.drawnString, "Frosty Penguin")
        XCTAssertEqual(making.face.letter.drawnString, "F")
        // One line, and all of it behind the "?", which no page draws before.
        XCTAssertEqual(making.see?.drawnString, "Friends see your pick, streak and flakes.")
        let more = try XCTUnwrap(making.more).words
        XCTAssertEqual(more.count, 2)
        XCTAssertTrue(more[0].drawnString.hasPrefix("Your friends will see your name, your pick, your streak and your flakes."))
        XCTAssertTrue(more[1].drawnString.contains("The link you send does name it."))
        XCTAssertFalse(shownTexts(in: making).contains(more[0]))
        XCTAssertEqual(making.nickname.drawnString, "Use a nickname, not your full name.")
        XCTAssertEqual(FriendsForm(making: face, problem: .fullHouse).problem?.drawnString, "Friends is full right now.")
        let link = try XCTUnwrap(JoinLink(opened: "snowlight:" + "//join/K7QM2XWD9FTR.000000000002"))
        let record = try input("tour-callit").record
        let joining = FriendsForm(joining: link, record, isLost: false, isIn: false, as: face, ChosenSchools(), problem: nil)
        XCTAssertEqual(joining.school?.drawnString, "Synthetic Middle School B")
        XCTAssertTrue(joining.canGo)
        XCTAssertFalse(FriendsForm(joining: link, nil, isLost: false, isIn: false, as: face, ChosenSchools(), problem: nil).canGo, "not before its school is named")
        XCTAssertNotNil(FriendsForm(joining: link, nil, isLost: true, isIn: false, as: face, ChosenSchools(), problem: nil).problem)
        let five = saved(HomeSchool(id: "000000000011"), HomeSchool(id: "000000000012"), HomeSchool(id: "000000000013"), HomeSchool(id: "000000000014"), HomeSchool(id: "000000000015"))
        let full = FriendsForm(joining: link, record, isLost: false, isIn: false, as: face, five, problem: nil)
        XCTAssertEqual(full.problem?.drawnString, "You have five schools. Take one out first.")
        XCTAssertFalse(full.canGo)
        let storm = try input("tour-callit-storm")
        let already = FriendsForm(joining: link, record, isLost: false, isIn: true, as: face, ChosenSchools(), problem: nil)
        XCTAssertEqual(already.problem?.drawnString, "Leave your own group first.")
        XCTAssertFalse(already.canGo)
        let ready = try XCTUnwrap(FriendsReady(friends("looked"), at: storm.now))
        XCTAssertEqual(ready.text.drawnString, "Send it only to people you know.")
        for problem in [FriendsProblem.noAnswer, .notNow, .noCode, .full, .fullHouse, .nameLength, .nameChars, .nameBlocked, .nameTaken(nil), .inGroup, .removed, .slowDown(1), .gone, .looked, .pickFirst, .closedNow] {
            XCTAssertNotNil(FriendsAsks().problem(problem))
        }
    }

    /// The letter and the button follow each key; the color is the person's and stays.
    func testTheFieldsLetterAndButton() throws {
        var face = FriendFace(name: try XCTUnwrap(FriendName(number: 0)), color: 3)
        let ground = FriendsForm(making: face, problem: nil).face.color
        let said: [(String, String, String?, Bool)] = [
            ("Zoë B", "Z", "Zoë B", true), ("é", "É", "é", false), ("", "F", nil, false), ("  ", "F", nil, false), ("...", "F", nil, false), ("7", "7", "7", false),
            ("31 Go", "3", "31 Go", true), ("_mo_", "M", "mo", true), ("\u{1F98A} fox", "F", "\u{1F98A} fox", true), ("ß7a", "S", "ß7a", true),
        ]
        for (typed, letter, name, canGo) in said {
            face.field.typed = typed
            let form = FriendsForm(making: face, problem: nil)
            XCTAssertEqual(form.face.letter.drawnString, letter, typed)
            XCTAssertEqual(form.name?.drawnString, name, typed)
            XCTAssertEqual(form.canGo, canGo, typed)
            XCTAssertEqual(form.face.color, ground, typed)
            XCTAssertEqual(form.given.words.drawnString, "Frosty Penguin")
        }
    }

    func testANameIsChangedOnASheetOfItsOwn() throws {
        let face = try XCTUnwrap(FriendFace(of: friends("before")))
        let form = FriendsForm(changing: face, problem: nil)
        XCTAssertEqual(
            shownTexts(in: form).map { $0.drawnString },
            ["Change name", "Your name", "M", "Merry Badger", "Pick another", "Use a nickname, not your full name.", "Save", "Not now"]
        )
        XCTAssertTrue(form.canGo)
        let said: [(FriendsProblem, String)] = [
            (.nameLength, "2 to 20 letters."), (.nameChars, "Use letters and up to 4 numbers."), (.nameBlocked, "Try another name."),
            (.nameTaken(FriendName(number: 1)), "Somebody has that name."), (.slowDown(86_340_000), "Too many tries. Try again later."),
        ]
        for (problem, words) in said {
            XCTAssertEqual(FriendsForm(changing: face, problem: problem).problem?.drawnString, words)
        }
        XCTAssertEqual(FriendsAsks().changeName.drawnString, "Change name")
    }

    /// The white letter is easy to read on every color, and none is a color that says something on the map.
    func testTheColors() {
        func part(_ value: Int) -> Double {
            let one = Double(value) / 255
            return one <= 0.04045 ? one / 12.92 : pow((one + 0.055) / 1.055, 2.4)
        }
        for at in 0..<FriendColors.count {
            let color = FriendColors.color(at)
            let light = 0.2126 * part(color.red) + 0.7152 * part(color.green) + 0.0722 * part(color.blue)
            XCTAssertGreaterThanOrEqual(1.05 / (light + 0.05), 4, "\(at)")
        }
        XCTAssertEqual(Set((0..<FriendColors.count).map { FriendColors.color($0) }).count, 8)
        XCTAssertEqual(FriendColors.color(8), FriendColors.color(0))
    }
}
