// A try, on one branch only: a finger on the map as soon as the app stands there, again and again, with the light's programs
// compiled in one way and another (Tour/TouchWatch.swift writes down what the main thread did). It judges nothing.

import XCTest

final class FirstTouchTests: XCTestCase {
    @MainActor
    func testTheFirstFinger() throws {
        let load = ProcessInfo.processInfo.environment["TOUCH_LOAD"] ?? "calm"
        for round in 1...(load == "sampled" ? 2 : 4) {
            for how in load == "sampled" ? ["app", "never"] : ["app", "user", "never"] {
                for anew in [false, true] {
                    let app = XCUIApplication()
                    let name = "\(load)-\(how)-\(anew ? "at-touch" : "at-start")-\(round)"
                    app.launchArguments = ["-tour.screen", "myschool", "-tour.name", "touch", "-tour.fixture", "tour-closed-next", "-tour.lights", "town",
                                           "-tour.touches", name, "-tour.programs", how, "-tour.anew", anew ? "YES" : "NO"]
                    app.launch()
                    let from = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 60, dy: 190))
                    if anew {
                        // The start's own programs are long made by then.
                        Thread.sleep(forTimeInterval: 3)
                    }
                    from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: -20, dy: 60)), withVelocity: XCUIGestureVelocity.default, thenHoldForDuration: 0.1)
                    Thread.sleep(forTimeInterval: 5)
                    app.terminate()
                }
            }
        }
    }
}
