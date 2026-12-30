// The Call it tab's buttons, tapped (R36, lane CALLIT). The picture tour makes its taps through the
// store's own calls; these tests tap with a finger, as a person does, on the tour's own states
// (Tour/TourCallIt.swift: made-up books at made-up moments).
//
//   - A tap on the other tile moves the pick there, lets the first one go and costs no flakes. Which tile is picked is
//     its "selected" trait, as VoiceOver says it.
//   - The "?": it opens How it works, with "no cash value" on its first page, and "All rules" behind that.
//   - Flakes: an amount chosen brings the button that puts it on, by its name; put on, they leave the number at the top,
//     the other tile is no button any more, and the price is; sold, they are back, and so is the tile.
//     Two quick taps on the button that puts them on sell nothing, though the second lands on the one that sells.
//   - Monday's Closed called wrong (1,240 flakes): a pick for Tuesday leaves Monday's card with its button and the tiles
//     where they are, and "My school was closed", in the card once it is opened, brings the 100 back and says so.
//   - The question where nothing was found for a day with flakes on it: "Yes" settles it, in the same place.
//   - With Monday's card still there, the card with the flakes stands lower than drawn: an amount chosen, its button is
//     seen whole over the tab bar.
//   - The tab with no school picked: its button opens Pick.
//   - Friends, on the tour's made-up groups (Tour/TourFriends.swift): a group is made, with a name typed once the first one was
//     turned down, and left again; the name is changed in Settings; their picks are seen, and the person's own stays from then
//     on; a held row has a name of one's own and takes a friend out.
//   - Every button of the page at the largest text size: inside the window, a finger high, over none of the others.
//
// On the way they read where "Send to a friend" stands: beside the question once a pick is made, and on a card until its
// pick counts for nothing. None opens the share sheet, whose parts are iOS's own. What they find is
// printed, starting "ui-read".

import XCTest

final class CallItTapTests: XCTestCase {
    /// How many times the screen is read before a test gives up on what it waits for: once a second.
    private static let tries = 60

    @MainActor
    func testATapMovesThePick() throws {
        let app = CallItTapTests.start("picked")
        let closed = CallItTapTests.tile("Closed", in: app)
        let open = CallItTapTests.tile("Open", in: app)
        CallItTapTests.wait { open.exists && closed.exists }
        XCTAssertTrue(open.exists && closed.exists, "the two tiles are not buttons on the screen")
        XCTAssertTrue(closed.isSelected, "Closed is the tour's pick")
        XCTAssertFalse(open.isSelected)
        XCTAssertEqual(CallItTapTests.sends(in: app).count, 1, "a pick is made: the share mark beside the question")

        open.tap()
        CallItTapTests.wait { open.isSelected }
        print("ui-read\tcallit tapped\tOpen selected \(open.isSelected)\tClosed selected \(closed.isSelected)")
        XCTAssertTrue(open.isSelected, "a tap on Open picks it")
        XCTAssertFalse(closed.isSelected, "and lets Closed go")
        XCTAssertTrue(CallItTapTests.says("1,240 flakes", in: app), "for no flakes")
        app.terminate()
    }

    @MainActor
    func testTheQuestionMarkOpensHowItWorks() throws {
        let app = CallItTapTests.start("picked")
        let help = app.buttons["How it works"]
        let cash = app.staticTexts["Flakes have no cash value."]
        CallItTapTests.wait { help.exists }
        XCTAssertTrue(help.exists, "the \"?\" is not a button on the screen")
        XCTAssertFalse(cash.exists, "it never opens by itself")

        help.tap()
        let rules = app.buttons["All rules"]
        CallItTapTests.wait { cash.exists && rules.exists && rules.isHittable }
        let window = app.windows.firstMatch.frame
        print("ui-read\tcallit how\tits last line at \(cash.frame), All rules at \(rules.frame), in a window of \(window)")
        XCTAssertTrue(cash.exists && window.contains(cash.frame), "one tap from the page, with nothing to scroll")
        XCTAssertTrue(rules.isHittable)

        rules.tap()
        let whole = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "20% to 80%")).firstMatch
        CallItTapTests.wait { whole.exists }
        XCTAssertTrue(whole.exists, "all rules are behind it")
        app.terminate()
    }

    @MainActor
    func testFlakesGoOnAndAreSoldAgain() throws {
        let app = CallItTapTests.start("picked")
        let amount = app.buttons["100 flakes"]
        CallItTapTests.wait { amount.exists }
        XCTAssertTrue(amount.exists, "the amounts are not buttons on the screen")
        XCTAssertFalse(amount.isSelected, "none is chosen for the person")

        let put = CallItTapTests.button("Put 100", in: app)
        XCTAssertFalse(put.exists, "no button before an amount is chosen")
        amount.tap()
        CallItTapTests.wait { put.exists }
        XCTAssertTrue(put.exists, "an amount chosen has its button")
        XCTAssertTrue(amount.isSelected)
        XCTAssertTrue(put.label.contains("156"), "and it says what a right pick wins: " + put.label)
        XCTAssertTrue(CallItTapTests.says("Lose 100 if you\u{2019}re wrong", in: app), "and what a wrong one loses is under it")
        XCTAssertTrue(CallItTapTests.says("1,240 flakes", in: app), "nothing is put on yet")

        put.tap()
        let sell = app.buttons["Sell for 100"]
        CallItTapTests.wait { sell.exists }
        XCTAssertTrue(sell.exists, "the chance has not moved: they sell for as many")
        XCTAssertFalse(put.exists)
        XCTAssertFalse(amount.exists, "once an evening")
        XCTAssertTrue(CallItTapTests.says("1,140 flakes", in: app))
        XCTAssertFalse(CallItTapTests.tile("Open", in: app).exists, "the side stands while flakes are on it")
        XCTAssertTrue(CallItTapTests.hears("Sell to switch", in: app), "and VoiceOver says what lets it go")

        // Within a second of the first button's tap this one does nothing.
        Thread.sleep(forTimeInterval: 1)
        sell.tap()
        CallItTapTests.wait { !sell.exists }
        let isFree = CallItTapTests.tile("Open", in: app).exists
        print("ui-read\tcallit sold\tthe button left \(sell.exists)\tthe other tile is a button \(isFree)")
        XCTAssertFalse(sell.exists, "sold once")
        XCTAssertTrue(CallItTapTests.says("1,240 flakes", in: app), "the flakes are back")
        XCTAssertTrue(CallItTapTests.says("Sold for 100. Your pick still counts.", in: app))
        XCTAssertTrue(isFree, "and the side can change again")
        XCTAssertFalse(amount.exists, "none go on a second time")
        app.terminate()
    }

    @MainActor
    func testTwoQuickTapsOnPutSellNothing() throws {
        let app = CallItTapTests.start("picked")
        let amount = app.buttons["100 flakes"]
        CallItTapTests.wait { amount.exists }
        amount.tap()
        let put = CallItTapTests.button("Put 100", in: app)
        CallItTapTests.wait { put.exists && put.isHittable }
        XCTAssertTrue(put.exists, "an amount chosen has its button")
        let finger = CGPoint(x: put.frame.midX, y: put.frame.midY)

        put.doubleTap()
        let sell = app.buttons["Sell for 100"]
        CallItTapTests.wait { sell.exists }
        XCTAssertTrue(sell.exists, "the second tap sold what the first put on")
        print("ui-read\tcallit two taps\tat \(finger), the button that sells at \(sell.frame)")
        XCTAssertTrue(sell.frame.contains(finger), "the second tap was to land on the button that sells")
        XCTAssertTrue(CallItTapTests.says("1,140 flakes", in: app), "the 100 stay on")

        Thread.sleep(forTimeInterval: 1)
        XCTAssertTrue(sell.exists, "and nothing sells them later")
        sell.tap()
        CallItTapTests.wait { !sell.exists }
        XCTAssertTrue(CallItTapTests.says("1,240 flakes", in: app), "a tap of its own does")
        app.terminate()
    }

    @MainActor
    func testMySchoolWasClosedGivesTheFlakesBack() throws {
        let app = CallItTapTests.start("told")
        let closed = app.buttons["My school was closed"]
        let card = CallItTapTests.button("No closing was up for Monday", in: app)
        let open = CallItTapTests.tile("Open", in: app)
        CallItTapTests.wait { card.exists && open.exists }
        XCTAssertTrue(card.exists, "Monday's result is not a button on the screen")
        XCTAssertFalse(closed.exists, "its other button is in the card, which is closed")
        card.tap()
        CallItTapTests.wait { closed.exists }
        XCTAssertTrue(closed.exists, "a tap on the card opens it")
        XCTAssertTrue(open.exists, "the Open tile is not on the screen")
        XCTAssertTrue(CallItTapTests.says("1,240 flakes", in: app))
        let sends = CallItTapTests.sends(in: app)
        XCTAssertEqual(sends.count, 1, "Monday's card sends how it went; no pick is made for Tuesday")

        // Tuesday's pick first: the card stays, and the tiles keep their place under it.
        let under = Double(open.frame.minY - closed.frame.minY)
        open.tap()
        CallItTapTests.wait { open.isSelected }
        XCTAssertTrue(open.isSelected, "a tap on Open picks it")
        XCTAssertTrue(CallItTapTests.says("1,240 flakes", in: app), "a pick is free")
        XCTAssertTrue(closed.exists, "the pick took the button away")
        CallItTapTests.wait { sends.count == 2 }
        XCTAssertEqual(sends.count, 2, "Tuesday's pick has its share mark too")
        XCTAssertEqual(Double(open.frame.minY - closed.frame.minY), under, accuracy: 1, "the pick moved the tiles")

        closed.tap()
        CallItTapTests.wait { !closed.exists }
        let isBack = CallItTapTests.button("Monday doesn\u{2019}t count. Your 100 flakes are back.", in: app).exists
        print("ui-read\tcallit set aside\tbutton left \(closed.exists)\tMonday's card says they are back \(isBack)")
        XCTAssertFalse(closed.exists, "tapped once, the button is gone")
        XCTAssertEqual(sends.count, 1, "a pick that does not count is not sent: Tuesday's alone")
        XCTAssertTrue(CallItTapTests.says("1,340 flakes", in: app), "the 100 flakes are back")
        XCTAssertTrue(isBack, "and Monday's card says so")
        app.terminate()
    }

    @MainActor
    func testWithNoSchoolTheButtonOpensPick() throws {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", "callit", "-tour.name", "light-callit"]
        app.launch()

        let pick = app.buttons["Pick your school"]
        // Pick's own button and field, which no tab has.
        let goOn = app.buttons["Continue"]
        CallItTapTests.wait { pick.exists && pick.isHittable }
        XCTAssertTrue(pick.exists, "the button is not on the screen")
        XCTAssertTrue(CallItTapTests.says("Guess if your school will close, and see if you\u{2019}re right.", in: app), "over it, what the tab will show")
        XCTAssertFalse(goOn.exists, "Pick is not open yet")

        pick.tap()
        CallItTapTests.wait { goOn.exists && app.textFields.count > 0 }
        print("ui-read\tcallit no school\tPick open \(goOn.exists)")
        XCTAssertTrue(goOn.exists, "the button opens Pick")
        XCTAssertTrue(app.textFields.firstMatch.exists, "with its field")
        app.terminate()
    }

    @MainActor
    func testTheQuestionIsAnswered() throws {
        let app = CallItTapTests.start("asks")
        let yes = app.buttons["Yes"]
        CallItTapTests.wait { yes.exists }
        XCTAssertTrue(yes.exists && app.buttons["No"].exists, "the question's two buttons are not on the screen")
        XCTAssertTrue(CallItTapTests.says("No closing was up for Monday when we checked. Was your school closed or remote?", in: app))

        yes.tap()
        CallItTapTests.wait { !yes.exists }
        let isWon = CallItTapTests.button("You got Monday right. You got 172 back, 72 more than you put in.", in: app).exists
        print("ui-read\tcallit answered\tbutton left \(yes.exists)\tWon 172 on Monday's card \(isWon)")
        XCTAssertFalse(yes.exists || app.buttons["No"].exists, "it is asked once")
        XCTAssertTrue(CallItTapTests.says("1,412 flakes", in: app))
        XCTAssertTrue(isWon, "how it went stands in its place")
        app.terminate()
    }

    @MainActor
    func testTheCardIsSeenWholeOverTheTabBar() throws {
        let app = CallItTapTests.start("told")
        let closed = CallItTapTests.tile("Closed", in: app)
        CallItTapTests.wait { closed.exists }
        XCTAssertTrue(closed.exists, "the Closed tile is not on the screen")
        let bar = app.buttons["Settings"].firstMatch.frame
        closed.tap()
        let amount = app.buttons["250 flakes"]
        CallItTapTests.wait { amount.exists && amount.frame.maxY <= bar.minY }
        XCTAssertTrue(amount.exists, "a pick on this evening brings the amounts")
        XCTAssertLessThanOrEqual(Double(amount.frame.maxY), Double(bar.minY), "the amounts stand over the tab bar")

        amount.tap()
        let put = CallItTapTests.button("Put 250", in: app)
        let under = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Lose 250")).firstMatch
        CallItTapTests.wait { put.exists && under.exists && under.frame.maxY <= bar.minY }
        XCTAssertTrue(put.exists && under.exists, "the amount has its button and the line under it")
        print("ui-read\tcallit card\tthe button at \(put.frame), its line at \(under.frame), the tab bar's buttons at \(bar)")
        XCTAssertLessThanOrEqual(Double(put.frame.maxY), Double(bar.minY), "the button is under the tab bar")
        XCTAssertLessThanOrEqual(Double(under.frame.maxY), Double(bar.minY), "the line under it is under the tab bar")
        XCTAssertTrue(put.isHittable)
        XCTAssertTrue(closed.exists && app.frame.contains(closed.frame), "the tiles are still on the screen")
        app.terminate()
    }

    /// "Play with friends", what is sent, a name typed, a group made, and "Leave the group": the row is back.
    @MainActor
    func testAGroupIsMadeAndLeft() throws {
        let app = CallItTapTests.start("sure", ["-age13", "yes"])
        let play = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Play with friends")).firstMatch
        CallItTapTests.wait { play.exists }
        XCTAssertTrue(play.exists, "the row that starts a group is not on the screen")
        CallItTapTests.bring(play, in: app)
        play.tap()

        let make = app.buttons["Make a group"]
        CallItTapTests.wait { make.exists && make.isHittable }
        XCTAssertTrue(make.exists, "no sheet came up")
        XCTAssertEqual(CallItTapTests.starting("Friends see your pick, streak and flakes.", in: app).count, 1, "what is sent is said first")
        let help = app.buttons["What friends see"].firstMatch
        let ground = CGVector(dx: help.frame.midX, dy: help.frame.midY - 34)
        help.tap()
        let whole = CallItTapTests.starting("Your friends will see your name, your pick, your streak and your flakes.", in: app)
        CallItTapTests.wait { whole.count > 0 }
        XCTAssertGreaterThan(whole.count, 0, "all of it is one tap away")
        // On the sheet's own ground, over the question mark. A tap on the page behind it closes the sheet as well, where the
        // finger is still down as the words go.
        app.coordinate(withNormalizedOffset: .zero).withOffset(ground).tap()
        CallItTapTests.wait { whole.count == 0 && make.isHittable }
        // The made-up name is chosen whole at the first tap, so what is typed takes its place.
        app.buttons["Pick another"].tap()
        let name = CallItTapTests.nameField(in: app)
        name.tap()
        name.typeText("Goalie 31")
        CallItTapTests.wait { name.value as? String == "Goalie 31" }
        XCTAssertEqual(name.value as? String, "Goalie 31", "in place of the made-up name")
        make.tap()
        CallItTapTests.wait { CallItTapTests.says("Somebody has that name.", in: app) }
        XCTAssertTrue(CallItTapTests.says("Somebody has that name.", in: app), "why it was not taken")
        XCTAssertEqual(name.value as? String, "Goalie 31", "and what was typed is still there")
        // A key is in the field at once, and what the page makes of it is on the screen a moment later. Only another name takes this away.
        name.typeText(XCUIKeyboardKey.delete.rawValue)
        CallItTapTests.wait { !CallItTapTests.says("Somebody has that name.", in: app) }
        XCTAssertFalse(CallItTapTests.says("Somebody has that name.", in: app), "gone with the first key")
        name.typeText(XCUIKeyboardKey.delete.rawValue + "7")
        name.typeText("\n")
        XCTAssertEqual(name.value as? String, "Goalie 7", "Done is no part of a name")
        CallItTapTests.wait { make.isHittable }
        make.tap()

        let done = app.buttons["Done"]
        CallItTapTests.wait { done.exists && done.isHittable }
        XCTAssertTrue(CallItTapTests.says("Your group is ready", in: app))
        XCTAssertTrue(app.buttons["Invite a friend"].exists, "the link can be sent from here")
        done.tap()

        let leave = app.buttons["Leave the group"].firstMatch
        CallItTapTests.wait { leave.exists && !done.exists }
        XCTAssertEqual(CallItTapTests.starting("1. You. ", in: app).count, 1, "the person's own row alone")
        XCTAssertFalse(play.exists, "in a group the row is gone")
        CallItTapTests.bring(leave, in: app)
        leave.tap()
        let sure = app.buttons.matching(NSPredicate(format: "label == %@", "Leave the group"))
        CallItTapTests.wait { sure.count > 1 }
        XCTAssertEqual(CallItTapTests.starting("We delete your picks, streak and flakes.", in: app).count, 1, "what leaving does is said")
        // The page's own button has the same name and stands under the question.
        let answer = sure.allElementsBoundByIndex.last { button in button.isHittable }
        XCTAssertNotNil(answer, "the question has no button that can be tapped")
        answer?.tap()
        CallItTapTests.wait { play.exists }
        print("ui-read\tcallit friends\tleft, the first row back \(play.exists)")
        XCTAssertTrue(play.exists, "out of the group the row is back")
        app.terminate()
    }

    /// "Change name" in Settings: another name on a sheet of its own, and Settings says it.
    @MainActor
    func testTheNameIsChangedInSettings() throws {
        let app = CallItTapTests.start("sure", ["-tour.friends", "before"])
        let settings = app.buttons["Settings"].firstMatch
        CallItTapTests.wait { settings.exists }
        settings.tap()
        let change = app.buttons["Change name"].firstMatch
        CallItTapTests.wait { change.exists }
        XCTAssertEqual(CallItTapTests.starting("Your friends see you as Merry Badger.", in: app).count, 1)
        CallItTapTests.bring(change, in: app)
        change.tap()

        let name = CallItTapTests.nameField(in: app)
        let save = app.buttons["Save"]
        CallItTapTests.wait { name.exists && save.isHittable }
        XCTAssertEqual(name.value as? String, "Merry Badger")
        XCTAssertTrue(save.isEnabled)
        // As fast as keys can come: none of these is lost, and none goes in past the twentieth.
        name.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: "Merry Badger".count) + "Captain Snow of the North")
        XCTAssertEqual(name.value as? String, "Captain Snow of the ", "twenty letters, however fast they come")
        name.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 20) + "Z")
        CallItTapTests.wait { !save.isEnabled }
        XCTAssertFalse(save.isEnabled, "one letter is no name")
        name.typeText("oë B")
        CallItTapTests.wait { save.isEnabled }
        save.tap()
        let now = CallItTapTests.starting("Your friends see you as Zoë B.", in: app)
        CallItTapTests.wait { !save.exists && now.count == 1 }
        print("ui-read\tcallit friends\tnamed anew \(now.count)")
        XCTAssertFalse(save.exists, "the sheet goes")
        XCTAssertEqual(now.count, 1, "and the group knows the person by it")
        app.terminate()
    }

    /// "See their picks": what each picked is there, and the person's own tile can't be left any more.
    @MainActor
    func testTheirPicksAreSeenAndYoursStays() throws {
        let app = CallItTapTests.start("sure", ["-tour.friends", "before"])
        let see = app.buttons["See their picks"]
        CallItTapTests.wait { see.exists }
        XCTAssertTrue(see.exists, "the button is not on the screen")
        XCTAssertTrue(CallItTapTests.tile("Open", in: app).exists, "until then the pick can change")
        XCTAssertEqual(CallItTapTests.starting("1. Zoë B. Picked. ", in: app).count, 1, "that they picked, and not what")

        CallItTapTests.bring(see, in: app)
        see.tap()
        CallItTapTests.wait { !see.exists }
        XCTAssertFalse(see.exists, "looked at once")
        XCTAssertEqual(CallItTapTests.starting("1. Zoë B. Picked Closed. ", in: app).count, 1)
        XCTAssertEqual(CallItTapTests.starting("3. Goalie 31. Picked Open. ", in: app).count, 1)
        XCTAssertGreaterThan(CallItTapTests.starting("Your pick is locked", in: app).count, 0)
        let canChange = CallItTapTests.tile("Open", in: app).exists
        print("ui-read\tcallit friends\tlooked, the other tile is a button \(canChange)")
        XCTAssertFalse(canChange, "the side stays")
        app.terminate()
    }

    /// A held row: a name only the person sees, and out of the group.
    @MainActor
    func testAFriendsRowIsHeld() throws {
        let app = CallItTapTests.start("sure", ["-tour.friends", "looked"])
        let goalie = CallItTapTests.starting("3. Goalie 31", in: app).firstMatch
        CallItTapTests.wait { goalie.exists }
        XCTAssertTrue(goalie.exists, "the friend's row is not on the screen")
        CallItTapTests.bring(goalie, in: app)
        goalie.press(forDuration: 1.5)
        let rename = app.buttons["Name only you see"]
        CallItTapTests.wait { rename.exists && rename.isHittable }
        XCTAssertTrue(rename.exists && app.buttons["Report"].exists && app.buttons["Remove from group"].exists, "the row's three are not there")
        rename.tap()
        let field = app.alerts.textFields.firstMatch
        CallItTapTests.wait { field.exists }
        XCTAssertTrue(field.exists, "no field for the name")
        field.tap()
        field.typeText("Rio")
        app.alerts.buttons["Save"].tap()
        let named = CallItTapTests.starting("3. Rio. Picked Open", in: app)
        CallItTapTests.wait { named.count == 1 }
        print("ui-read\tcallit friends\tnamed \(named.count)")
        XCTAssertEqual(named.count, 1, "the row has the person's own name for them")
        app.terminate()
    }

    @MainActor
    func testTheButtonsAtTheLargestText() throws {
        let states = [
            ("picked", ["Send to a friend"]),
            ("chosen", ["50 flakes", "100 flakes", "250 flakes", "Put 100"]),
            ("on", ["Sell for 123"]),
            ("detail", ["Send to a friend", "My school was closed"]),
            ("free", ["How it works", "Closed", "Open"]),
            ("asks", ["Yes", "No"]),
        ]
        for (state, labels) in states {
            let app = CallItTapTests.start(state, [
                "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL",
            ])
            let first = CallItTapTests.button(labels[0], in: app)
            CallItTapTests.wait { first.exists }
            let window = app.windows.firstMatch.frame
            var places: [CGRect] = []
            for label in labels {
                let button = CallItTapTests.button(label, in: app)
                XCTAssertTrue(button.exists, label + " is not a button on the screen, " + state)
                guard button.exists else {
                    continue
                }
                let place = button.frame
                print("ui-read\tcallit largest\t\(state)\t\(label)\t\(place) in a window of \(window)")
                XCTAssertGreaterThanOrEqual(Double(place.height), 44, "a finger high: " + label)
                XCTAssertGreaterThanOrEqual(Double(place.minX), Double(window.minX), "cut on the left: " + label)
                XCTAssertLessThanOrEqual(Double(place.maxX), Double(window.maxX), "cut on the right: " + label)
                XCTAssertFalse(places.contains { other in other.intersects(place) }, "lies over another button: " + label)
                places.append(place)
            }
            app.terminate()
        }
    }

    /// The app on a state of the tour's Call it, in the light look.
    @MainActor
    private static func start(_ state: String, _ more: [String] = []) -> XCUIApplication {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", "callit", "-tour.name", "light-callit-" + state, "-tour.callit", state] + more
        app.launch()
        return app
    }

    /// The buttons "Send to a friend" on the screen: the share mark beside the question, the one on the result's card.
    @MainActor
    private static func sends(in app: XCUIApplication) -> XCUIElementQuery {
        app.buttons.matching(NSPredicate(format: "label == %@", "Send to a friend"))
    }

    /// The field with the person's name on a friends sheet. One that can be of two lines is a text view to a UI test.
    @MainActor
    private static func nameField(in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: XCUIElement.ElementType.any)
            .matching(NSPredicate(format: "label == %@ AND (elementType == %d OR elementType == %d)", "Nickname", XCUIElement.ElementType.textField.rawValue, XCUIElement.ElementType.textView.rawValue))
            .firstMatch
    }

    /// What on the screen has a label that starts so.
    @MainActor
    private static func starting(_ label: String, in app: XCUIApplication) -> XCUIElementQuery {
        app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label BEGINSWITH %@", label))
    }

    /// Takes the page up until all of something stands over the tab bar.
    @MainActor
    private static func bring(_ element: XCUIElement, in app: XCUIApplication) {
        let bar = app.buttons["Settings"].firstMatch.frame.minY
        for _ in 0..<8 where element.frame.maxY > bar - 8 {
            app.swipeUp(velocity: XCUIGestureVelocity.slow)
        }
    }

    /// Reads the screen once a second until something holds, or the tries are up.
    @MainActor
    private static func wait(until holds: () -> Bool) {
        for _ in 1...tries {
            if holds() {
                return
            }
            Thread.sleep(forTimeInterval: 1)
        }
    }

    /// Whether an element of the screen has this label.
    @MainActor
    private static func says(_ label: String, in app: XCUIApplication) -> Bool {
        app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label == %@", label)).count > 0
    }

    /// Whether an element of the screen has this for the value VoiceOver reads after its label, or in it.
    @MainActor
    private static func hears(_ value: String, in app: XCUIApplication) -> Bool {
        app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "value CONTAINS %@", value)).count > 0
    }

    /// The first button whose label starts so.
    @MainActor
    private static func button(_ start: String, in app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    /// A side's tile: the button with the side's word for its label.
    @MainActor
    private static func tile(_ side: String, in app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", side)).firstMatch
    }
}
