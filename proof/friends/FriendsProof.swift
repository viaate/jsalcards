// Friends in Call it, played with a finger on two simulators against the server's own code on this Mac (run.sh starts one test at
// a time, on one phone or the other), and pictures of what the tour does not take. The school is the tour's made-up one.
//
// Every picture is written to the folder OUT of this Mac, which a simulator can reach.

import XCTest

final class FriendsProof: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    /// The first phone makes a group. Its pick is Closed.
    @MainActor
    func testMake() throws {
        let app = FriendsProof.start("sure", server: true)
        tap(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Play with friends")).firstMatch, in: app)
        let make = app.buttons["Make a group"]
        XCTAssertTrue(make.waitForExistence(timeout: 60))
        picture("server-1-make")
        make.tap()
        XCTAssertTrue(app.staticTexts["Your group is ready"].waitForExistence(timeout: 60), "the server made no group")
        picture("server-2-ready")
        app.buttons["Done"].tap()
        XCTAssertTrue(starting("Your friends see you as", in: app).waitForExistence(timeout: 60))
        settle()
    }

    /// The second phone, with nothing picked, is opened by the link, which run.sh opens once this test waits for it. It joins, and
    /// picks Open.
    @MainActor
    func testJoin() throws {
        let app = FriendsProof.start("unpicked", server: true)
        XCTAssertTrue(app.buttons["Open"].firstMatch.waitForExistence(timeout: 90))
        try Data().write(to: FriendsProof.out.appendingPathComponent("waiting"))
        let join = app.buttons["Join"]
        let ask = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Open"]
        for _ in 0..<60 where !join.exists {
            if ask.exists && ask.isHittable {
                print("PROOF iOS asked whether to open the app")
                ask.tap()
            }
            Thread.sleep(forTimeInterval: 1)
        }
        XCTAssertTrue(join.exists, "the link brought no invitation")
        XCTAssertTrue(starting("It calls Synthetic Middle School B.", in: app).exists, "the invitation names no school")
        settle()
        picture("server-3-join")
        join.tap()
        let line = starting("1 friend has picked. Pick to see what they said.", in: app)
        XCTAssertTrue(line.waitForExistence(timeout: 90), "it did not join, or the first phone's pick is not there")
        picture("server-4-joined")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Open")).firstMatch.tap()
        XCTAssertTrue(app.buttons["See their picks"].waitForExistence(timeout: 60))
        settle()
    }

    /// The first phone looks: it sees Open, and its own pick stays.
    @MainActor
    func testLook() throws {
        let app = FriendsProof.start("sure", server: true)
        let see = app.buttons["See their picks"]
        XCTAssertTrue(see.waitForExistence(timeout: 120), "the second phone's pick did not come")
        tap(see, in: app)
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Picked Open")).firstMatch.waitForExistence(timeout: 60))
        XCTAssertTrue(starting("You saw their picks, so yours stays.", in: app).exists)
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Open")).firstMatch.exists, "the side can still change")
        XCTAssertTrue(starting("1 of 2 picked Closed", in: app).exists, "the map does not count")
        settle()
        picture("server-5-looked")
    }

    /// The server is not there: the last rows stay, with their time.
    @MainActor
    func testOffline() throws {
        let app = FriendsProof.start("sure", server: true)
        XCTAssertTrue(starting("Updated", in: app).waitForExistence(timeout: 120), "no word of how old the rows are")
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Picked Open")).firstMatch.exists, "the rows went")
        settle()
        app.swipeUp()
        settle()
        picture("server-6-offline")
    }

    /// The second phone leaves in Settings.
    @MainActor
    func testLeaveInSettings() throws {
        let app = FriendsProof.start(nil, server: true)
        leave(in: app, picture: "server-7-leave")
        XCTAssertFalse(app.buttons["Leave the group"].exists, "Settings still has the group")
    }

    /// The first phone leaves in the game.
    @MainActor
    func testLeave() throws {
        let app = FriendsProof.start("sure", server: true)
        leave(in: app, picture: "server-8-leave")
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Play with friends")).firstMatch.waitForExistence(timeout: 60))
    }

    /// The whole of the friends, scrolled to, and what a held row and a tap bring up. Each is taken in both looks.
    @MainActor
    func testPictures() throws {
        for look in [XCUIDevice.Appearance.light, XCUIDevice.Appearance.dark] {
            XCUIDevice.shared.appearance = look
            let name = look == .light ? "light" : "dark"
            for (game, friends) in [("unpicked", "before"), ("sure", "before"), ("sure", "looked"), ("closed", "told"), ("sure", "ten"), ("sure", "none")] {
                let app = FriendsProof.start(game, friends: friends, more: ["-tour.appearance", name])
                let last = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", friends == "none" ? "Play with friends" : "Leave the group")).firstMatch
                XCTAssertTrue(last.waitForExistence(timeout: 60))
                settle()
                picture(name + "-" + game + "-" + friends + "-top")
                bring(last, in: app)
                settle()
                picture(name + "-" + game + "-" + friends + "-foot")
                if friends == "looked" {
                    starting("1. Snowy Llama", in: app).press(forDuration: 1.5)
                    XCTAssertTrue(app.buttons["Report"].waitForExistence(timeout: 20))
                    settle()
                    picture(name + "-held")
                    app.buttons["Name only you see"].tap()
                    XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout: 20))
                    settle()
                    picture(name + "-rename")
                    app.alerts.buttons["Not now"].tap()
                }
                app.terminate()
            }
            let settings = FriendsProof.start(nil, friends: "looked", more: ["-tour.appearance", name])
            let leave = settings.buttons["Leave the group"].firstMatch
            XCTAssertTrue(leave.waitForExistence(timeout: 60))
            bring(leave, in: settings)
            settle()
            picture(name + "-settings")
            settings.terminate()
        }
        XCUIDevice.shared.appearance = .light
        let largest = ["-tour.appearance", "light", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        for friends in ["looked", "make", "ready", "join"] {
            let app = FriendsProof.start("sure", friends: friends, more: largest)
            settle()
            settle()
            for page in 1...(friends == "looked" ? 6 : 3) {
                picture("largest-" + friends + "-" + String(page))
                app.swipeUp()
                settle()
            }
            app.terminate()
        }
    }

    // -----------------------------------------------------------------------------------------------

    private static let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp", isDirectory: true)

    @MainActor
    private static func start(_ game: String?, friends: String = "none", server: Bool = false, more: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", game == nil ? "settings" : "callit", "-tour.name", "proof", "-age13", "yes", "-tour.friends.server", server ? "YES" : "NO"]
            + (game.map { ["-tour.callit", $0] } ?? []) + (friends == "none" ? [] : ["-tour.friends", friends]) + more
        app.launch()
        return app
    }

    @MainActor
    private func leave(in app: XCUIApplication, picture name: String) {
        let leave = app.buttons.matching(NSPredicate(format: "label == %@", "Leave the group"))
        XCTAssertTrue(leave.firstMatch.waitForExistence(timeout: 90), "there is no group")
        tap(leave.firstMatch, in: app)
        XCTAssertTrue(starting("This deletes your picks", in: app).waitForExistence(timeout: 30))
        settle()
        picture(name)
        let answer = leave.allElementsBoundByIndex.last { button in button.isHittable }
        XCTAssertNotNil(answer, "the question has no button that can be tapped")
        answer?.tap()
        for _ in 0..<30 where leave.count > 0 {
            Thread.sleep(forTimeInterval: 1)
        }
    }

    @MainActor
    private func starting(_ label: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
    }

    @MainActor
    private func tap(_ element: XCUIElement, in app: XCUIApplication) {
        XCTAssertTrue(element.waitForExistence(timeout: 90))
        bring(element, in: app)
        element.tap()
    }

    @MainActor
    private func bring(_ element: XCUIElement, in app: XCUIApplication) {
        let bar = app.buttons["Map"].firstMatch.frame.minY
        for _ in 0..<10 where element.frame.maxY > bar - 8 {
            app.swipeUp(velocity: .slow)
        }
    }

    private func settle() {
        Thread.sleep(forTimeInterval: 1.5)
    }

    @MainActor
    private func picture(_ name: String) {
        do {
            try XCUIScreen.main.screenshot().pngRepresentation.write(to: FriendsProof.out.appendingPathComponent(name + ".png"))
        } catch {
            print("PROOF not written: " + name + " \(error)")
        }
    }
}
