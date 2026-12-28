// "How cooked are you" under a finger and as VoiceOver reads it: the block is one element, its phrase, its counts and its place on
// the scale; then "Show a friend", which turns into "Story" and "Group chat", each of which opens iOS's own share sheet over its
// picture. And of a school with no row the page says nothing at all.
//
// Each test starts the app once on My School with a made-up storm night (-tour.fixture tour-night), one with the school at the
// scale's first place (-tour.habit 1: Tour/TourHabit.swift). Nothing is read or sent, and no app of the share sheet is picked.
// What a step that never came true found instead is printed, starting "ui-read" (Telling.swift).

import XCTest

final class HabitTapTests: XCTestCase {
    /// How long a step may take on a slow Mac.
    private static let patience: TimeInterval = 20
    private static let spoken = "Final boss of snow days. Its district had no school on 2 of 14 storm days. "
        + "Districts nearby: about 8 of the same 14. Closes clearly less than districts nearby."

    override func setUp() {
        super.setUp()
        // Each step stands on the one before it.
        continueAfterFailure = false
    }

    @MainActor
    func testShowAFriendOffersTwoPicturesAndOpensTheShareSheet() throws {
        let app = start("ui-habit-share", more: ["-tour.habit", "1"])
        let block = app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label == %@", HabitTapTests.spoken))
        comes(block.firstMatch, "the block is on the page, read as one", in: app)
        XCTAssertEqual(block.count, 1, "and once")
        XCTAssertFalse(app.staticTexts["Closes less"].exists, "the scale's ends are not read again")

        let show = app.buttons["Show a friend"].firstMatch
        let story = app.buttons["Story"].firstMatch
        let chat = app.buttons["Group chat"].firstMatch
        comes(show, "its button is under it", in: app)
        XCTAssertFalse(story.exists, "the shapes come with the tap")
        raise(show, in: app)
        show.tap()
        comes(story, "a tap offers a story", in: app)
        comes(chat, "and a picture for a group chat", in: app)
        XCTAssertFalse(show.exists, "in the button's place")
        XCTAssertEqual(story.frame.midY, chat.frame.midY, accuracy: 1, "side by side")

        story.tap()
        let sheet = app.descendants(matching: XCUIElement.ElementType.any)
            .matching(NSPredicate(format: "identifier == 'ActivityListView' OR label == 'Copy' OR label == 'Save Image'")).firstMatch
        comes(sheet, "a tap on one opens iOS's share sheet", in: app)
        app.terminate()
    }

    @MainActor
    func testNothingIsSaidOfASchoolWithNoRow() throws {
        let app = start("ui-habit-none", more: [])
        comes(app.buttons["Why 64%"].firstMatch, "the day's chance is on the page", in: app)
        XCTAssertFalse(app.buttons["Show a friend"].exists, "with no button")
        for words in ["Closes", "storm days", "nearby"] {
            let found = app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label CONTAINS %@", words))
            XCTAssertEqual(found.count, 0, "and no word of it: \(words)")
        }
        app.terminate()
    }

    @MainActor
    private func start(_ name: String, more: [String]) -> XCUIApplication {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", "myschool", "-tour.name", name, "-tour.fixture", "tour-night"] + more
        app.launchAndDraw()
        return app
    }

    @MainActor
    private func comes(_ element: XCUIElement, _ what: String, in app: XCUIApplication) {
        if !element.waitForExistence(timeout: HabitTapTests.patience) {
            app.tell(what, [(name: "it", element: element)])
            XCTFail(what)
        }
    }

    /// Scrolls the page until the element is clear of the tab bar.
    @MainActor
    private func raise(_ element: XCUIElement, in app: XCUIApplication) {
        let foot: CGFloat = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame.minY : app.frame.maxY
        for _ in 0..<8 where !(element.isHittable && element.frame.maxY < foot) {
            let side = app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.75))
            side.press(forDuration: 0.05, thenDragTo: side.withOffset(CGVector(dx: 0, dy: -160)), withVelocity: XCUIGestureVelocity.slow, thenHoldForDuration: 0.1)
        }
    }
}
