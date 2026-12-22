// The Call it tiles, tapped (R36, lane CALLIT). The picture tour makes its pick through the
// store's own call; this test makes one with a finger's tap, as a person does.
//
// It starts the app once with light-callit-picked's launch arguments (Tour/TourCallIt.swift: a
// made-up book, Closed picked for Tuesday), taps the other tile and reads off the screen that
// the pick moved there, that the first tile let it go and that the flakes are as they were: a
// side changes for nothing more. Which tile is picked is its "selected" trait, as VoiceOver
// says it. What it finds is printed, starting "ui-read".

import XCTest

final class CallItTapTests: XCTestCase {
    /// How many times the screen is read before the test gives up on a tile: once a second.
    private static let tries = 60

    @MainActor
    func testATapMovesThePick() throws {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", "callit", "-tour.name", "light-callit-picked", "-tour.callit", "picked"]
        app.launch()

        let closed = CallItTapTests.tile("Closed", in: app)
        let open = CallItTapTests.tile("Open", in: app)
        for _ in 1...CallItTapTests.tries {
            if open.exists && closed.exists {
                break
            }
            Thread.sleep(forTimeInterval: 1)
        }
        XCTAssertTrue(open.exists && closed.exists, "the two tiles are not buttons on the screen")
        XCTAssertTrue(closed.isSelected, "Closed is the tour's pick")
        XCTAssertFalse(open.isSelected)

        open.tap()
        for _ in 1...CallItTapTests.tries {
            if open.isSelected {
                break
            }
            Thread.sleep(forTimeInterval: 1)
        }
        print("ui-read\tcallit tapped\tOpen selected \(open.isSelected)\tClosed selected \(closed.isSelected)")
        XCTAssertTrue(open.isSelected, "a tap on Open picks it")
        XCTAssertFalse(closed.isSelected, "and lets Closed go")
        let flakes = app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label == %@", "1,240 flakes"))
        XCTAssertGreaterThan(flakes.count, 0, "for no more flakes")
        app.terminate()
    }

    /// A side's tile: the button whose label starts with the side's word ("Open, Win 278 flakes").
    @MainActor
    private static func tile(_ side: String, in app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", side)).firstMatch
    }
}
