// Looks at the real thing on the simulator: its own Lock Screen and Home Screen, and our widgets put on
// it by hand. Every step is a picture; a step that does not come off is said and is no failure.
import XCTest

final class Probe: XCTestCase {
    let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/probe")
    let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    var n = 0
    func shot(_ name: String) {
        n += 1
        let f = out.appendingPathComponent(String(format: "real-%02d-%@.png", n, name))
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: f)
    }
    func tree(_ name: String) { try? board.debugDescription.write(to: out.appendingPathComponent("tree-\(name).txt"), atomically: true, encoding: .utf8) }
    func testReal() throws {
        try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
        continueAfterFailure = true
        XCUIDevice.shared.press(.home); sleep(2); shot("home"); tree("home")
        XCUIDevice.shared.press(.home); sleep(1)
        board.swipeLeft(); sleep(2); shot("home-last")
        let empty = board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62))
        empty.press(forDuration: 2.5); sleep(2); shot("edit"); tree("edit")
        let edit = board.buttons["Edit"].firstMatch
        if edit.waitForExistence(timeout: 5) {
            edit.tap(); sleep(1); shot("menu"); tree("menu")
            let add = board.buttons["Add Widget"].firstMatch
            if add.waitForExistence(timeout: 5) {
                add.tap(); sleep(4); shot("gallery"); tree("gallery")
                let search = board.searchFields.firstMatch
                if search.waitForExistence(timeout: 5) {
                    search.tap(); search.typeText("Mock"); sleep(3); shot("search"); tree("search")
                }
            }
        }
        let lock = NSSelectorFromString("pressLockButton")
        if XCUIDevice.shared.responds(to: lock) {
            XCUIDevice.shared.press(.home); sleep(1); XCUIDevice.shared.press(.home); sleep(1)
            XCUIDevice.shared.perform(lock); sleep(3); XCUIDevice.shared.press(.home); sleep(3); shot("lock"); tree("lock")
        } else { print("PROBE no pressLockButton") }
    }
}
