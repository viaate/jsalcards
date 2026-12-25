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
                    let mine = board.cells["Mock"].firstMatch
                    if mine.exists {
                        mine.tap(); sleep(4); shot("ours"); tree("ours")
                        // The button's name starts with a space on some versions.
                        let put = board.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).allElementsBoundByIndex.last { $0.isHittable }
                        if let put { put.tap(); sleep(3); shot("placed"); XCUIDevice.shared.press(.home); sleep(3); shot("placed-done"); tree("placed") }
                        else { print("PROBE no add button") }
                    }
                }
            }
        }
        let lock = NSSelectorFromString("pressLockButton")
        if XCUIDevice.shared.responds(to: lock) {
            XCUIDevice.shared.press(.home); sleep(1); XCUIDevice.shared.press(.home); sleep(1)
            XCUIDevice.shared.perform(lock); sleep(3); XCUIDevice.shared.press(.home); sleep(3); shot("lock"); tree("lock")
            // The Lock Screen's own editor, to see our widgets under a real clock.
            board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).press(forDuration: 2); sleep(3); shot("lock-held"); tree("lock-held")
            func tap(_ words: String) -> Bool {
                let q = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", words))
                guard let e = q.allElementsBoundByIndex.last(where: { $0.exists && $0.isHittable }) else { print("PROBE no \(words)"); return false }
                e.tap(); sleep(3); shot("lock-" + words.lowercased().replacingOccurrences(of: " ", with: "-")); return true
            }
            if tap("Customize") {
                _ = tap("Lock Screen"); tree("lock-custom")
                if tap("Add Widgets") { tree("lock-add"); _ = tap("Mock"); tree("lock-mock") }
            }
        } else { print("PROBE no pressLockButton") }
    }
}
