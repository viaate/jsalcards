// The real thing: our widgets put by hand on the simulator's own Home Screen and Lock Screen, and told
// what to show. Every step is a picture; a step that does not come off is said and is no failure.
// tools/probe.sh runs the steps in this order and sets the phone's time before each.
import XCTest

final class Probe: XCTestCase {
    let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/probe")
    let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    override func setUp() { continueAfterFailure = true; try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true) }

    func shot(_ name: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent(name + ".png")) }
    func tree(_ name: String) { try? board.debugDescription.write(to: out.appendingPathComponent("tree-\(name).txt"), atomically: true, encoding: .utf8) }
    func at(_ x: Double, _ y: Double) -> XCUICoordinate { board.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }
    func home() { XCUIDevice.shared.press(.home); sleep(2) }
    /// Tells the widgets what to show, waits for them, and takes the Home Screen.
    func show(_ what: String, _ name: String) {
        let app = XCUIApplication(bundleIdentifier: "com.snowlightmap.mock")
        app.launchArguments = ["-put", what]; app.launch(); sleep(4); app.terminate(); home(); sleep(2); shot(name)
    }
    func ours() -> [XCUIElement] {
        board.icons.matching(NSPredicate(format: "label == 'Snowlight' AND value BEGINSWITH 'Widget'")).allElementsBoundByIndex.filter { $0.isHittable }
    }
    func menu() -> Bool {
        at(0.5, 0.72).press(forDuration: 2); sleep(1)
        let edit = board.buttons["Edit"].firstMatch
        guard edit.waitForExistence(timeout: 5) else { print("PROBE no Edit"); return false }
        edit.tap(); sleep(1); return true
    }
    func add(wide: Bool) {
        guard menu() else { return }
        board.buttons["Add Widget"].firstMatch.tap(); sleep(3)
        let search = board.searchFields.firstMatch
        guard search.waitForExistence(timeout: 8) else { print("PROBE no search"); shot("fail-search"); return }
        search.tap(); search.typeText("Snowlight"); sleep(2)
        let mine = board.cells["Snowlight"].firstMatch
        guard mine.waitForExistence(timeout: 5) else { print("PROBE not listed"); shot("fail-list"); tree("fail-list"); return }
        mine.tap(); sleep(3)
        if wide { at(0.85, 0.57).press(forDuration: 0.05, thenDragTo: at(0.1, 0.57)); sleep(2) }
        shot("gallery-" + (wide ? "wide" : "small"))
        // The button's name starts with a space on some versions.
        guard let put = board.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).allElementsBoundByIndex.last(where: { $0.isHittable }) else { print("PROBE no add button"); return }
        put.tap(); sleep(2); home(); sleep(1)
        print("PROBE widgets on the page: \(ours().map { $0.frame })")
    }
    func removeWide() {
        guard let w = ours().first(where: { $0.frame.width > 250 }) else { print("PROBE no wide one"); return }
        w.press(forDuration: 1.5); sleep(1)
        let b = board.buttons["Remove Widget"].firstMatch
        guard b.waitForExistence(timeout: 4) else { print("PROBE no Remove Widget"); shot("fail-remove"); tree("fail-remove"); home(); return }
        b.tap(); sleep(1)
        let sure = board.buttons["Remove"].firstMatch
        if sure.waitForExistence(timeout: 4) { sure.tap() } else { print("PROBE no Remove"); shot("fail-sure"); tree("fail-sure") }
        sleep(2); print("PROBE widgets on the page: \(ours().map { $0.frame })")
    }

    func test1() { home(); shot("empty"); add(wide: true); show("map:s41", "map-wide-s41") }
    func test2() { show("map:closed-today", "map-wide-closed"); add(wide: false); show("ring:closed-today", "ring-both-closed") }
    func test3() {
        show("ring:s41", "ring-both-s41"); removeWide()
        show("color:s41", "color-small-s41"); show("ring:s41", "ring-small-s41")
    }
    func test4() { show("color:closed-today", "color-small-closed"); show("color:delayed", "color-small-delayed") }

    /// The clear and tinted looks of the Home Screen: the system takes the ground away.
    func test5() {
        show("ring:s41", "looks-before")
        for look in ["Clear", "Tinted"] {
            guard menu() else { return }
            let c = board.buttons["Customize"].firstMatch
            guard c.waitForExistence(timeout: 4) else { print("PROBE no Customize"); return }
            c.tap(); sleep(2); if look == "Clear" { shot("looks-sheet"); tree("looks-sheet") }
            let q = board.descendants(matching: .any).matching(NSPredicate(format: "label == %@", look))
            guard let e = q.allElementsBoundByIndex.last(where: { $0.isHittable }) else { print("PROBE no \(look)"); home(); return }
            e.tap(); sleep(2); at(0.5, 0.05).tap(); sleep(1); home(); home(); shot("looks-ring-\(look)")
            show("color:s41", "looks-color-\(look)"); show("ring:s41", "looks-ring-\(look)")
        }
    }

    /// The Lock Screen's own editor: the round one and the wide one, then the screen itself, lit and dimmed.
    func test6() {
        let lock = NSSelectorFromString("pressLockButton")
        guard XCUIDevice.shared.responds(to: lock) else { print("PROBE no pressLockButton"); return }
        func press() { XCUIDevice.shared.perform(lock); sleep(3) }
        // Once locked and opened, what the system had to say is out of the way the next time.
        for _ in 0..<2 { press(); home(); at(0.5, 0.97).press(forDuration: 0.05, thenDragTo: at(0.5, 0.3)); sleep(2); home() }
        press(); home(); shot("lock-first")
        at(0.5, 0.4).press(forDuration: 2); sleep(3)
        let c = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] 'Customize'"))
        guard let e = c.allElementsBoundByIndex.last(where: { $0.exists && $0.isHittable }) else { print("PROBE no Customize"); shot("fail-lock"); return }
        e.tap(); sleep(3)
        let spot = board.buttons["grouped-widgets-reticle-view"].firstMatch
        guard spot.waitForExistence(timeout: 5) else { print("PROBE no place for widgets"); return }
        spot.tap(); sleep(3)
        func mock() -> XCUIElement? {
            board.descendants(matching: .any).matching(NSPredicate(format: "label == 'Snowlight'")).allElementsBoundByIndex.last { $0.isHittable }
        }
        var m = mock(), k = 0
        while m == nil && k < 5 { at(0.5, 0.9).press(forDuration: 0.05, thenDragTo: at(0.5, 0.45)); sleep(2); k += 1; m = mock() }
        guard let m else { print("PROBE not in the list"); shot("fail-lock-list"); return }
        m.tap(); sleep(6)
        for kind in ["Rectangular", "Circular"] {
            let b = board.buttons.matching(NSPredicate(format: "value CONTAINS %@", kind)).firstMatch
            if b.exists { b.tap() } else { print("PROBE no \(kind)") }
            sleep(4)
        }
        shot("lock-editor")
        if let x = board.buttons.matching(NSPredicate(format: "label ==[c] 'Close'")).allElementsBoundByIndex.last(where: { $0.isHittable }) { x.tap(); sleep(2) }
        at(0.5, 0.2).tap(); sleep(2)
        let done = board.buttons["editing-done"].firstMatch
        if done.exists { done.tap(); sleep(4) }
        at(0.5, 0.45).tap(); sleep(4); home(); home()
        press(); shot("lock-dimmed"); home(); shot("lock-real"); tree("lock-real")
    }
}
