// The app on an iPad, held each way. It is an iPhone app that stands upright alone, and an iPad can install
// it: iPadOS runs it in a window of a phone's size. The picture tour has every screen there with the iPad
// upright (tools/tour.sh, TOUR_SET=ipad), but no script can turn a simulator; a UI test can.
//
// Each test holds the iPad one way and starts five screens from made-up data, each with the launch arguments
// of its iPhone picture: Pick your school, My School, the map, Call it and Settings. On each it waits for
// the screen's title, and holds the title and the tab bar's buttons to the window: all of each inside it,
// and each button to be tapped. The second test then turns the iPad back with the app open. The frames are
// the app's own, in its window, whatever size the iPad draws it at. What it finds is printed, starting
// "ui-read", and a picture of the iPad's whole screen is kept for each, which tools/ui-test.sh takes out
// of the result bundle (the artifact ios-shots-ipad).

import UIKit
import XCTest

/// A screen of the tour: its name in the pictures, its launch arguments, the start of what its title says, and
/// the buttons that must be there to tap.
private struct TourScreen {
    let name: String
    let arguments: [String]
    let title: String
    let buttons: [String]
}

final class IPadTests: XCTestCase {
    private static let patience: TimeInterval = 20
    private static let tabs: [String] = ["My School", "Map", "Call it", "Settings", "Search"]
    private static let screens: [TourScreen] = [
        TourScreen(name: "pick-first", arguments: ["-tour.screen", "myschool", "-tour.pick", "first"], title: "Pick your school", buttons: ["Use my location"]),
        TourScreen(name: "my-school", arguments: ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-next"], title: "Closed today", buttons: tabs),
        TourScreen(
            name: "map", arguments: ["-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "storm"],
            title: "Tuesday, January 12", buttons: tabs + ["Show my area"]
        ),
        TourScreen(name: "settings", arguments: ["-tour.screen", "settings"], title: "Settings", buttons: tabs),
        TourScreen(name: "call-it", arguments: ["-tour.screen", "callit", "-tour.callit", "picked"], title: "Closed or open Tuesday?", buttons: tabs),
    ]

    @MainActor
    func testEveryScreenOnAnIPadHeldUpright() throws {
        for screen in IPadTests.screens {
            let app = start(screen, held: UIDeviceOrientation.portrait, way: "upright")
            check(screen, in: app, way: "upright")
            app.terminate()
        }
    }

    @MainActor
    func testEveryScreenOnAnIPadHeldSideways() throws {
        // The next group's iPad, or a person's next test, starts upright again.
        defer {
            XCUIDevice.shared.orientation = UIDeviceOrientation.portrait
        }
        for screen in IPadTests.screens {
            let app = start(screen, held: UIDeviceOrientation.landscapeLeft, way: "sideways")
            check(screen, in: app, way: "sideways")
            if screen.name == "call-it" {
                XCUIDevice.shared.orientation = UIDeviceOrientation.portrait
                check(screen, in: app, way: "turned")
            }
            app.terminate()
        }
    }

    /// Holds the iPad so, and starts the app on the screen.
    @MainActor
    private func start(_ screen: TourScreen, held orientation: UIDeviceOrientation, way: String) -> XCUIApplication {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        XCUIDevice.shared.orientation = orientation
        let app = XCUIApplication()
        app.launchArguments = ["-tour.name", "ui-ipad-\(way)-\(screen.name)"] + screen.arguments
        app.launchAndDraw()
        return app
    }

    /// Waits for the title, keeps a picture, and holds the title and the buttons to the window.
    @MainActor
    private func check(_ screen: TourScreen, in app: XCUIApplication, way: String) {
        let what = "ipad-\(way)-\(screen.name)"
        let title = app.descendants(matching: XCUIElement.ElementType.any)
            .matching(NSPredicate(format: "label BEGINSWITH %@", screen.title)).firstMatch
        let isThere = title.waitForExistence(timeout: IPadTests.patience)
        // The turn, and the screen's own first movement, are over by then.
        Thread.sleep(forTimeInterval: 2)

        let picture = XCUIScreen.main.screenshot()
        let kept = XCTAttachment(screenshot: picture)
        kept.name = what
        kept.lifetime = XCTAttachment.Lifetime.keepAlways
        add(kept)

        // Half a point for the rounding of a window drawn larger or smaller.
        let window: CGRect = app.windows.firstMatch.frame
        let room: CGRect = window.insetBy(dx: -0.5, dy: -0.5)
        print("ui-read\t\(what)\tthe iPad's screen \(picture.image.size)\tthe window \(window)")
        guard isThere else {
            app.tell(what, [("the title \(screen.title)", title)])
            XCTFail("\(what): no title '\(screen.title)'")
            return
        }
        let place: CGRect = title.frame
        print("ui-read\t\(what)\t\(screen.title) at \(place)")
        XCTAssertTrue(room.contains(place), "\(what): the title at \(place) is not all inside the window \(window)")
        for said in screen.buttons {
            // Whole, or with a second line after it, which iOS joins with a comma.
            let button = app.buttons.matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@", said, said + ", ")).firstMatch
            guard button.exists else {
                app.tell(what, [(said, button)])
                XCTFail("\(what): no button '\(said)'")
                continue
            }
            let spot: CGRect = button.frame
            print("ui-read\t\(what)\t\(said) at \(spot), tappable \(button.isHittable)")
            XCTAssertTrue(room.contains(spot), "\(what): \(said) at \(spot) is not all inside the window \(window)")
            XCTAssertTrue(button.isHittable, "\(what): \(said) cannot be tapped")
        }
    }
}
