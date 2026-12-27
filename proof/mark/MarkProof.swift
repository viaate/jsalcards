import XCTest

/// A try, on one branch only: the map behind My School, and the Map tab's, under a finger for some seconds each; the app writes what
/// each frame had to MARK_OUT.
final class MarkProof: XCTestCase {
    private let out = ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof"
    private let mark = ProcessInfo.processInfo.environment["MARK"] ?? ""

    override func setUp() {
        continueAfterFailure = true
    }

    @MainActor
    private func start(_ name: String, _ words: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-tour.name", "ui-\(name)"] + words
        app.launchEnvironment["MARK_OUT"] = "\(out)/\(mark)-\(name).txt"
        app.launchAndDraw()
        sleep(6)
        return app
    }

    private static let town = ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-next", "-tour.lights", "town"]

    @MainActor
    private func stroke(_ app: XCUIApplication, from: CGVector, by: CGVector, speed: CGFloat, hold: TimeInterval) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(from)
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(by), withVelocity: XCUIGestureVelocity(speed), thenHoldForDuration: hold)
    }

    /// Slow: at the pace of a hand that looks.
    @MainActor
    func testDrag() {
        let app = start("drag", Self.town)
        for _ in 0..<2 {
            stroke(app, from: CGVector(dx: 60, dy: 100), by: CGVector(dx: 120, dy: 90), speed: 120, hold: 0.2)
            stroke(app, from: CGVector(dx: 180, dy: 190), by: CGVector(dx: -120, dy: -90), speed: 120, hold: 0.2)
        }
        sleep(2)
        app.terminate()
    }

    /// Fast, and let go: the map glides on.
    @MainActor
    func testThrow() {
        let app = start("throw", Self.town)
        for _ in 0..<3 {
            stroke(app, from: CGVector(dx: 100, dy: 90), by: CGVector(dx: 60, dy: 100), speed: 900, hold: 0)
            sleep(1)
            stroke(app, from: CGVector(dx: 300, dy: 220), by: CGVector(dx: -60, dy: -100), speed: 900, hold: 0)
            sleep(1)
        }
        app.terminate()
    }

    @MainActor
    func testPinch() {
        let app = start("pinch", Self.town)
        app.buttons["Lower the panel"].firstMatch.tap()
        sleep(2)
        for _ in 0..<2 {
            app.pinch(withScale: 0.6, velocity: -0.8)
            app.pinch(withScale: 1.7, velocity: 1.2)
        }
        sleep(2)
        app.terminate()
    }

    /// The way back flies, on a launch whose tour is told to (dressed in run.sh only where it can be).
    @MainActor
    func testTab() {
        let app = start("tab", ["-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "storm"])
        for _ in 0..<2 {
            stroke(app, from: CGVector(dx: 200, dy: 330), by: CGVector(dx: 60, dy: 90), speed: 200, hold: 0.1)
            stroke(app, from: CGVector(dx: 260, dy: 420), by: CGVector(dx: -60, dy: -90), speed: 900, hold: 0)
            sleep(1)
        }
        sleep(1)
        app.terminate()
    }

    /// For the film: slow, then thrown, then slow.
    @MainActor
    func testFilm() {
        let app = start("film", Self.town)
        stroke(app, from: CGVector(dx: 60, dy: 100), by: CGVector(dx: 110, dy: 80), speed: 250, hold: 0)
        stroke(app, from: CGVector(dx: 180, dy: 190), by: CGVector(dx: -110, dy: -80), speed: 250, hold: 0)
        stroke(app, from: CGVector(dx: 100, dy: 90), by: CGVector(dx: 50, dy: 100), speed: 900, hold: 0)
        sleep(1)
        stroke(app, from: CGVector(dx: 300, dy: 220), by: CGVector(dx: -50, dy: -100), speed: 900, hold: 0)
        sleep(2)
        app.terminate()
    }
}
