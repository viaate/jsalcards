// The Call it tab's buttons, tapped (R36, lane CALLIT). The picture tour makes its pick through the
// store's own call; these tests tap with a finger, as a person does.
//
// One starts the app with light-callit-picked's launch arguments (Tour/TourCallIt.swift: a
// made-up book, Closed picked for Tuesday), taps the other tile and reads off the screen that
// the pick moved there, that the first tile let it go and that the flakes are as they were: a
// side changes for nothing more. Which tile is picked is its "selected" trait, as VoiceOver
// says it. The other starts it with light-callit-told's (Monday's Closed called wrong, 1,240
// flakes), picks for Tuesday, which must leave Monday's card with its button where it is, and taps
// "My school was closed": the 100 come back and Monday's row says so. The last starts on the tab with no school
// picked, as light-callit, and taps the button there: Pick opens. What they find is printed, starting "ui-read".

import XCTest

final class CallItTapTests: XCTestCase {
    /// How many times the screen is read before a test gives up on what it waits for: once a second.
    private static let tries = 60

    @MainActor
    func testATapMovesThePick() throws {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", "callit", "-tour.name", "light-callit-picked", "-tour.callit", "picked"]
        app.launch()

        let closed = CallItTapTests.tile("Closed", in: app)
        let open = CallItTapTests.tile("Open", in: app)
        CallItTapTests.wait { open.exists && closed.exists }
        XCTAssertTrue(open.exists && closed.exists, "the two tiles are not buttons on the screen")
        XCTAssertTrue(closed.isSelected, "Closed is the tour's pick")
        XCTAssertFalse(open.isSelected)

        open.tap()
        CallItTapTests.wait { open.isSelected }
        print("ui-read\tcallit tapped\tOpen selected \(open.isSelected)\tClosed selected \(closed.isSelected)")
        XCTAssertTrue(open.isSelected, "a tap on Open picks it")
        XCTAssertFalse(closed.isSelected, "and lets Closed go")
        XCTAssertTrue(CallItTapTests.says("1,240 flakes", in: app), "for no more flakes")
        app.terminate()
    }

    @MainActor
    func testMySchoolWasClosedGivesTheFlakesBack() throws {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", "callit", "-tour.name", "light-callit-told", "-tour.callit", "told"]
        app.launch()

        let closed = app.buttons["My school was closed"]
        let open = CallItTapTests.tile("Open", in: app)
        CallItTapTests.wait { closed.exists && open.exists }
        XCTAssertTrue(closed.exists, "the button under Monday's result is not on the screen")
        XCTAssertTrue(open.exists, "the Open tile is not on the screen")
        XCTAssertTrue(CallItTapTests.says("1,240 flakes", in: app))
        XCTAssertTrue(CallItTapTests.monday("Lost 100", in: app).exists, "Monday's row says Lost 100")

        // Tuesday's pick first: the card stays, and the tile under the finger with it.
        let place = open.frame
        open.tap()
        CallItTapTests.wait { open.isSelected }
        XCTAssertTrue(open.isSelected, "a tap on Open picks it")
        XCTAssertTrue(CallItTapTests.says("1,140 flakes", in: app))
        XCTAssertTrue(closed.exists, "the pick took the button away")
        XCTAssertEqual(Double(open.frame.minY), Double(place.minY), accuracy: 1, "the pick moved the tiles")

        closed.tap()
        CallItTapTests.wait { !closed.exists }
        let isBack = CallItTapTests.monday("100 back", in: app).exists
        print("ui-read\tcallit set aside\tbutton left \(closed.exists)\t100 back in Monday's row \(isBack)")
        XCTAssertFalse(closed.exists, "tapped once, the button is gone")
        XCTAssertTrue(CallItTapTests.says("1,240 flakes", in: app), "the 100 flakes are back")
        XCTAssertTrue(isBack, "and Monday's row says so")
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

    /// The row of Monday, January 11, with what it brought: one element, its words joined.
    @MainActor
    private static func monday(_ end: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: XCUIElement.ElementType.any)
            .matching(NSPredicate(format: "label BEGINSWITH %@ AND label ENDSWITH %@", "Mon, Jan 11", end))
            .firstMatch
    }

    /// A side's tile: the button whose label starts with the side's word ("Open, Win 278 flakes").
    @MainActor
    private static func tile(_ side: String, in app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", side)).firstMatch
    }
}
