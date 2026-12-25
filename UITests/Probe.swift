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
                tree("lock-custom")
                let spot = board.buttons["grouped-widgets-reticle-view"].firstMatch
                if spot.waitForExistence(timeout: 5) {
                    spot.tap(); sleep(4); shot("lock-add"); tree("lock-add")
                    func mock() -> XCUIElement? {
                        board.descendants(matching: .any).matching(NSPredicate(format: "label == 'Mock'")).allElementsBoundByIndex.last { $0.isHittable }
                    }
                    var m = mock(); var k = 0
                    while m == nil && k < 5 {
                        board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9)).press(forDuration: 0.05, thenDragTo: board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)))
                        sleep(2); k += 1; m = mock()
                    }
                    shot("lock-list")
                    if let m {
                        m.tap(); sleep(4); shot("lock-ours"); tree("lock-ours")
                        // Both of ours: the round one on the first page, the wide one on the next.
                        let mid = board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72))
                        mid.tap(); sleep(2); shot("lock-one"); tree("lock-one")
                        board.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.72)).press(forDuration: 0.05, thenDragTo: board.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.72)))
                        sleep(2); shot("lock-page"); mid.tap(); sleep(2); shot("lock-two"); tree("lock-two")
                    } else { tree("lock-list"); print("PROBE no Mock in the list") }
                    for _ in 0..<2 {
                        if let x = board.buttons.matching(NSPredicate(format: "label ==[c] 'Close'")).allElementsBoundByIndex.last(where: { $0.isHittable }) { x.tap(); sleep(2) }
                    }
                    shot("lock-closed-sheet")
                    let done = board.buttons["editing-done"].firstMatch
                    if done.exists && done.isHittable { done.tap(); sleep(4); shot("lock-done"); tree("lock-done") }
                    if tap("Set as Wallpaper Pair") || tap("Wallpaper Pair") { sleep(3) }
                    board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).tap(); sleep(3); shot("lock-real"); tree("lock-real")
                } else { print("PROBE no place for widgets") }
            }
        } else { print("PROBE no pressLockButton") }
    }
}
