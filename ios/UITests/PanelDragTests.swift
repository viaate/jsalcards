// The panels over the map, dragged by a finger (R37): My School's on a phone, Pick's sheet, and the glass
// panel of the open iPhone Duo. The arithmetic of where a panel settles is SnowlightCore's and has
// its own tests (PanelHeightsTests); what is seen here is that the finger moves the panel at all, that it
// stays on the screen, and that the page in it and the buttons on it still answer.
//
// The panel's grabber is a button whose label says what a tap does: "Lower the panel", or "Raise the
// panel" once it is down. So its label is where the panel stands, and its frame how high. Every drag
// starts on an element, and every step waits for the panel to be as said. What each found is
// printed, starting "ui-read", and where one never came true, what is on the screen instead
// (Telling.swift). The launches are the picture tour's: no test reads or sends anything.
//
// The open Duo's room stands at its own size (-tour.roomSize whole, Tour/TourOpen.swift), so that the
// panel is touched where it is drawn, as on every phone. Drawn small to fit this phone's screen, as the
// pictures and the Search test have it, it is a window as only the tour makes one, and its grabber was
// not found to be tapped there (iOS app run 51200440789).

import XCTest

final class PanelDragTests: XCTestCase {
    /// How often a step looks before the test gives up, half a second apart: under half a minute with
    /// the looks themselves, so that a group whose every test fails still ends inside its limit.
    private static let tries = 30
    /// The open iPhone Duo's room at its own size.
    private static let openRoom = ["-tour.room", "open", "-tour.roomSize", "whole", "-tour.row", "shown"]

    override func setUp() {
        super.setUp()
        // Each step stands on the one before it.
        continueAfterFailure = false
    }

    /// My School's panel: let down by its grabber and by a pull on its page, and up again.
    @MainActor
    func testMySchoolsPanelGoesDownAndUp() throws {
        let app = start("ui-panel-myschool", ["-tour.screen", "myschool", "-tour.fixture", "tour-closed"])
        let rest = stands(app, low: false, "the panel is as drawn")
        let name = app.staticTexts["Synthetic Middle School B"].firstMatch

        drag(grabber(app, low: false), by: 330)
        let low = stands(app, low: true, "a drag down lets it down")
        XCTAssertGreaterThan(low, rest + 200)
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Synthetic Middle School B")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20) && row.isHittable, "the school's name is still there, in its row")
        let settings = app.buttons["Settings"].firstMatch
        XCTAssertTrue(settings.isHittable, "over the tab bar")
        XCTAssertLessThanOrEqual(row.frame.maxY, settings.frame.minY)

        drag(grabber(app, low: true), by: -60)
        XCTAssertEqual(stands(app, low: true, "a short drag up goes back to the nearest"), low, accuracy: 1)
        drag(grabber(app, low: true), by: 90)
        XCTAssertEqual(stands(app, low: true, "it never leaves the screen"), low, accuracy: 1)

        drag(grabber(app, low: true), by: -330)
        XCTAssertEqual(stands(app, low: false, "a drag up brings it back"), rest, accuracy: 1)

        throwIt(name, by: 120)
        XCTAssertEqual(stands(app, low: true, "a pull on the page does the same"), low, accuracy: 1)
        throwIt(row, by: -120)
        XCTAssertEqual(stands(app, low: false, "and a throw up"), rest, accuracy: 1)
        app.terminate()
    }

    /// The grabber tapped, as VoiceOver's double tap does it.
    @MainActor
    func testATapOnTheGrabberTurnsItOver() throws {
        let app = start("ui-panel-tap", ["-tour.screen", "myschool", "-tour.fixture", "tour-closed"])
        let rest = stands(app, low: false, "the panel is as drawn")
        grabber(app, low: false).tap()
        XCTAssertGreaterThan(stands(app, low: true, "a tap lets it down"), rest + 200)
        grabber(app, low: true).tap()
        XCTAssertEqual(stands(app, low: false, "and another brings it back"), rest, accuracy: 1)
        app.terminate()
    }

    /// The open iPhone Duo's glass panel, in its room on this phone; and that Pick's there, which has one
    /// height, has no grabber.
    @MainActor
    func testTheOpenDuosPanelGoesDownAndUp() throws {
        let app = start("ui-panel-open", ["-tour.screen", "myschool", "-tour.fixture", "tour-closed"] + PanelDragTests.openRoom)
        let rest = stands(app, low: false, "open, the panel is as drawn")
        // The way down is some 480 points.
        drag(grabber(app, low: false), by: 330)
        let low = stands(app, low: true, "open, a drag down lets it down")
        XCTAssertGreaterThan(low, rest + 400)
        drag(grabber(app, low: true), by: -60)
        XCTAssertEqual(stands(app, low: true, "open, a short drag up goes back to the nearest"), low, accuracy: 1)
        drag(grabber(app, low: true), by: -330)
        XCTAssertEqual(stands(app, low: false, "open, a drag up brings it back"), rest, accuracy: 1)

        grabber(app, low: false).tap()
        XCTAssertEqual(stands(app, low: true, "open, a tap lets it down"), low, accuracy: 1)
        grabber(app, low: true).tap()
        XCTAssertEqual(stands(app, low: false, "open, and another brings it back"), rest, accuracy: 1)
        app.terminate()

        let pick = start("ui-panel-open-pick", ["-tour.screen", "myschool", "-tour.pick", "first"] + PanelDragTests.openRoom)
        let title = pick.staticTexts["Pick your school"].firstMatch
        let isThere = title.waitForExistence(timeout: 20)
        if !isThere {
            pick.tell("open, Pick is there", [("its title", title)])
        }
        XCTAssertTrue(isThere, "not so: open, Pick is there")
        XCTAssertFalse(grabber(pick, low: false).exists)
        XCTAssertFalse(grabber(pick, low: true).exists)
        pick.terminate()
    }

    /// An iPhone Duo folded while a finger holds its panel (-tour.room folds: the phone is folded under
    /// a finger that stays two seconds): the closed phone's panel stands as drawn, with nothing left of
    /// the drag, and its grabber answers the next tap.
    @MainActor
    func testAFoldUnderAFingerLeavesNoHold() throws {
        let app = start("ui-panel-fold", ["-tour.screen", "myschool", "-tour.fixture", "tour-closed", "-tour.room", "folds", "-tour.roomSize", "whole", "-tour.row", "shown"])
        let open = stands(app, low: false, "to be folded, the panel is as drawn")
        let from = grabber(app, low: false).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        from.press(
            forDuration: 0.1,
            thenDragTo: from.withOffset(CGVector(dx: 0, dy: 100)),
            withVelocity: XCUIGestureVelocity.default,
            thenHoldForDuration: 4
        )
        let rest = stands(app, low: false, "folded under the finger, the panel is as drawn")
        XCTAssertGreaterThan(rest, open + 150, "it is the closed phone's, which rests lower than the open one's")

        grabber(app, low: false).tap()
        XCTAssertGreaterThan(stands(app, low: true, "the next tap lets it down"), rest + 200)
        grabber(app, low: true).tap()
        XCTAssertEqual(stands(app, low: false, "and another brings it back"), rest, accuracy: 1)
        app.terminate()
    }
}

extension PanelDragTests {
    @MainActor
    private func start(_ name: String, _ arguments: [String]) -> XCUIApplication {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.name", name] + arguments
        app.launchAndDraw()
        return app
    }

    /// The grabber of a panel that is let down, or is not.
    @MainActor
    private func grabber(_ app: XCUIApplication, low: Bool) -> XCUIElement {
        app.buttons[low ? "Raise the panel" : "Lower the panel"].firstMatch
    }

    /// Waits until the panel stands still, let down or not, and gives its grabber's top edge.
    @MainActor
    private func stands(_ app: XCUIApplication, low: Bool, _ what: String) -> CGFloat {
        let grip = grabber(app, low: low)
        var last: CGFloat = -1
        for _ in 1...PanelDragTests.tries {
            if grip.exists && grip.isHittable {
                let now: CGFloat = grip.frame.minY
                if abs(now - last) < 0.5 {
                    print("ui-read\tpanel\t\(what): at \(now)")
                    return now
                }
                last = now
            }
            Thread.sleep(forTimeInterval: 0.5)
        }
        app.tell(what, [("Lower the panel", grabber(app, low: false)), ("Raise the panel", grabber(app, low: true))])
        XCTFail("not so: \(what)")
        return last
    }

    /// Drags an element straight down, or up below 0, slowly, and holds before letting go, so that
    /// it is a drag and no throw.
    @MainActor
    private func drag(_ element: XCUIElement, by way: CGFloat) {
        let start = element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        start.press(
            forDuration: 0.1,
            thenDragTo: start.withOffset(CGVector(dx: 0, dy: way)),
            withVelocity: XCUIGestureVelocity.default,
            thenHoldForDuration: 0.5
        )
    }

    /// Throws an element down, or up below 0: a short way, fast, and let go in the middle of it.
    @MainActor
    private func throwIt(_ element: XCUIElement, by way: CGFloat) {
        let start = element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        start.press(
            forDuration: 0.05,
            thenDragTo: start.withOffset(CGVector(dx: 0, dy: way)),
            withVelocity: XCUIGestureVelocity.fast,
            thenHoldForDuration: 0
        )
    }
}
