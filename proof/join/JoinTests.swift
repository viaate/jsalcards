import XCTest

/// A try, on one branch only: a finger on the map behind My School and on the Map tab, on the site as it is (SCHOOL, an id) or in the tour's
/// made-up country; the app writes what the engine said of each move, and the pace it was asked for, beside JOIN_OUT. Two seconds and more
/// lie between one move and the next.
final class JoinTests: XCTestCase {
    private let out = ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof"
    private let mark = ProcessInfo.processInfo.environment["MARK"] ?? ""
    private let school = ProcessInfo.processInfo.environment["SCHOOL"] ?? ""
    private let more = (ProcessInfo.processInfo.environment["MORE"] ?? "").split(separator: " ").map(String.init)

    override func setUp() {
        continueAfterFailure = true
    }

    @MainActor
    private func start(_ name: String, _ words: [String], wait: UInt32) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = words + more
        app.launchEnvironment["JOIN_OUT"] = "\(out)/\(mark)-\(name).txt"
        app.launchAndDraw()
        sleep(wait)
        return app
    }

    @MainActor
    private func real(_ name: String) -> XCUIApplication {
        start(name, ["-schools", "(\"\(school)\")"], wait: 14)
    }

    @MainActor
    private func stroke(_ app: XCUIApplication, from: CGVector, by: CGVector, speed: CGFloat, hold: TimeInterval) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(from)
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(by), withVelocity: XCUIGestureVelocity(speed), thenHoldForDuration: hold)
    }

    @MainActor
    private func keep(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(out)/\(mark)-\(name).png"))
    }

    /// Slow drags, one that stands before it lets go; throws; one throw caught by the next; and the way back.
    @MainActor
    func testMySchool() {
        let app = real("myschool")
        stroke(app, from: CGVector(dx: 60, dy: 100), by: CGVector(dx: 120, dy: 90), speed: 90, hold: 0)
        sleep(3)
        stroke(app, from: CGVector(dx: 180, dy: 190), by: CGVector(dx: -120, dy: -90), speed: 90, hold: 1.5)
        sleep(3)
        stroke(app, from: CGVector(dx: 100, dy: 90), by: CGVector(dx: 60, dy: 100), speed: 900, hold: 0)
        sleep(4)
        stroke(app, from: CGVector(dx: 300, dy: 220), by: CGVector(dx: -60, dy: -100), speed: 900, hold: 0)
        stroke(app, from: CGVector(dx: 300, dy: 220), by: CGVector(dx: -60, dy: -100), speed: 900, hold: 0)
        sleep(4)
        app.buttons["Back to your school"].firstMatch.tap()
        sleep(4)
        keep("back")
        app.terminate()
    }

    /// The whole country, dragged; and pinched in and out.
    @MainActor
    func testCountry() {
        let app = start("country", ["-tour.screen", "map", "-tour.name", "ui-pace", "-tour.camera", "national", "-tour.dots", "shown"], wait: 9)
        stroke(app, from: CGVector(dx: 120, dy: 460), by: CGVector(dx: 160, dy: 60), speed: 60, hold: 0)
        sleep(4)
        app.pinch(withScale: 2.4, velocity: 1.2)
        sleep(4)
        stroke(app, from: CGVector(dx: 280, dy: 460), by: CGVector(dx: -160, dy: -60), speed: 90, hold: 0)
        sleep(4)
        keep("moved")
        app.terminate()
    }

    /// In and out with two fingers, the panel let down; and a double tap.
    @MainActor
    func testPinch() {
        let app = real("pinch")
        app.buttons["Lower the panel"].firstMatch.tap()
        sleep(3)
        for _ in 0..<2 {
            app.pinch(withScale: 0.4, velocity: -0.8)
            sleep(3)
            app.pinch(withScale: 2.2, velocity: 1.2)
            sleep(3)
        }
        app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(CGVector(dx: 201, dy: 330)).doubleTap()
        sleep(3)
        keep("pinched")
        app.terminate()
    }

    /// The map is taken from under the finger; and another drag after that.
    @MainActor
    func testTorn() {
        let app = real("torn")
        stroke(app, from: CGVector(dx: 60, dy: 100), by: CGVector(dx: 150, dy: 100), speed: 60, hold: 1)
        sleep(4)
        app.buttons["My School"].firstMatch.tap()
        sleep(3)
        stroke(app, from: CGVector(dx: 60, dy: 100), by: CGVector(dx: 120, dy: 90), speed: 90, hold: 0)
        sleep(3)
        keep("after")
        app.terminate()
    }
}
