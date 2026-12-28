// The app on an iPad, held each way. It is an iPhone app that stands upright alone, and an iPad can install
// it: iPadOS runs it in a window of a phone's size. The picture tour has every screen there with the iPad
// upright (tools/tour.sh, TOUR_SET=ipad), but no script can turn a simulator; a UI test can.
//
// Each test holds the iPad one way and starts seven screens from made-up data, each with the launch arguments
// of its iPhone picture: Pick your school, My School, the map with a school, with none and with no data, Call it and Settings. On each it waits for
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
    /// Buttons that must not be there: with the whole country in view there is no button back to it.
    var absent: [String] = []
}

final class IPadTests: XCTestCase {
    private static let patience: TimeInterval = 20
    private static let tabs: [String] = ["My School", "Call it", "Settings", "Search"]
    private static let screens: [TourScreen] = [
        TourScreen(name: "pick-first", arguments: ["-tour.screen", "myschool", "-tour.pick", "first"], title: "Pick your school", buttons: ["Not now", "Use my location"]),
        TourScreen(name: "my-school", arguments: ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-next"], title: "Closed today", buttons: tabs),
        TourScreen(
            name: "map", arguments: ["-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "storm"],
            title: "Tuesday, January 12", buttons: tabs + ["Back to your school", "Map attribution"]
        ),
        TourScreen(
            name: "country", arguments: ["-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "country"],
            title: "Tuesday, January 12", buttons: tabs + ["Map attribution"], absent: ["Show the whole country"]
        ),
        TourScreen(
            name: "map-unreached", arguments: ["-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "unreached"],
            title: "Snowlight can\u{2019}t reach its data right now.", buttons: tabs + ["Map attribution"], absent: ["Show the whole country"]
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
        let said = app.descendants(matching: XCUIElement.ElementType.any)
            .matching(NSPredicate(format: "label BEGINSWITH %@", screen.title))
        let isThere = said.firstMatch.waitForExistence(timeout: IPadTests.patience)
        // The turn, and the screen's own first movement, are over by then.
        Thread.sleep(forTimeInterval: 2)
        // The highest that is no button: Settings' title says what its tab at the foot says, and "Pick your school" what a
        // button of the tab under Pick says. iPadOS 27 lists that button too, and turns the frames with the iPad.
        let all = said.allElementsBoundByIndex
        let titles = all.filter { one in one.elementType != XCUIElement.ElementType.button }
        let title = titles.min { one, other in one.frame.minY < other.frame.minY } ?? said.firstMatch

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
        XCTAssertNotEqual(title.elementType, XCUIElement.ElementType.button, "\(what): '\(screen.title)' is said by a button alone, and by no title")
        XCTAssertTrue(room.contains(place), "\(what): the title at \(place) is not all inside the window \(window)")
        for name in screen.absent {
            XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label == %@", name)).firstMatch.exists, "\(what): a button '\(name)'")
        }
        for name in screen.buttons {
            // Whole, or with a second line after it, which iOS joins with a comma.
            let button = app.buttons.matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@", name, name + ", ")).firstMatch
            guard button.exists else {
                app.tell(what, [(name, button)])
                XCTFail("\(what): no button '\(name)'")
                continue
            }
            let spot: CGRect = button.frame
            print("ui-read\t\(what)\t\(name) at \(spot), tappable \(button.isHittable)")
            XCTAssertTrue(room.contains(spot), "\(what): \(name) at \(spot) is not all inside the window \(window)")
            XCTAssertTrue(button.isHittable, "\(what): \(name) cannot be tapped")
        }
    }
}
