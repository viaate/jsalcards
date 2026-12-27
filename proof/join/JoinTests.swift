import XCTest

/// A try, on one branch only: the map behind My School under a finger for some seconds, on the site as it is (SCHOOL, an id) or in the
/// tour's made-up town with every school's dot; the app writes what each frame had to JOIN_OUT.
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

    /// Slow, at the pace of a hand that looks; then fast, and let go.
    @MainActor
    func testMove() {
        let app = real("move")
        keep("rest")
        stroke(app, from: CGVector(dx: 60, dy: 100), by: CGVector(dx: 120, dy: 90), speed: 120, hold: 0.2)
        stroke(app, from: CGVector(dx: 180, dy: 190), by: CGVector(dx: -120, dy: -90), speed: 120, hold: 0.2)
        sleep(1)
        for _ in 0..<2 {
            stroke(app, from: CGVector(dx: 100, dy: 90), by: CGVector(dx: 60, dy: 100), speed: 900, hold: 0)
            sleep(1)
            stroke(app, from: CGVector(dx: 300, dy: 220), by: CGVector(dx: -60, dy: -100), speed: 900, hold: 0)
            sleep(1)
        }
        sleep(2)
        keep("moved")
        app.terminate()
    }

    /// In and out with two fingers, the panel let down.
    @MainActor
    func testPinch() {
        let app = real("pinch")
        app.buttons["Lower the panel"].firstMatch.tap()
        sleep(2)
        for _ in 0..<2 {
            app.pinch(withScale: 0.4, velocity: -0.8)
            app.pinch(withScale: 2.2, velocity: 1.2)
        }
        sleep(2)
        keep("pinched")
        app.terminate()
    }

    @MainActor
    private func forTheFilm(_ app: XCUIApplication) {
        stroke(app, from: CGVector(dx: 60, dy: 100), by: CGVector(dx: 110, dy: 80), speed: 250, hold: 0)
        stroke(app, from: CGVector(dx: 180, dy: 190), by: CGVector(dx: -110, dy: -80), speed: 250, hold: 0)
        stroke(app, from: CGVector(dx: 100, dy: 90), by: CGVector(dx: 50, dy: 100), speed: 900, hold: 0)
        sleep(1)
        stroke(app, from: CGVector(dx: 300, dy: 220), by: CGVector(dx: -50, dy: -100), speed: 900, hold: 0)
        sleep(2)
        app.terminate()
    }

    @MainActor
    func testFilmOfTheRealSite() {
        forTheFilm(real("film"))
    }

    @MainActor
    func testFilmOfTheTown() {
        forTheFilm(start("town", ["-tour.name", "ui-town", "-tour.screen", "myschool", "-tour.fixture", "tour-closed-next", "-tour.lights", "town", "-tour.dots", "shown"], wait: 8))
    }
}
