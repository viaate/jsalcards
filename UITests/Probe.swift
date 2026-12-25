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
    /// Asks the Mac (tools/probe.sh) for what only it can do: "time 6:12", "look dark". Gone when done.
    func ask(_ what: String) {
        let f = out.appendingPathComponent("ask"); try? what.write(to: f, atomically: true, encoding: .utf8)
        for _ in 0..<40 where FileManager.default.fileExists(atPath: f.path) { usleep(200_000) }
    }
    /// Light or dark, and only on when the wallpaper itself shows it: the system can take many seconds.
    func look(_ dark: Bool) {
        for _ in 0..<3 {
            ask("look \(dark ? "dark" : "light")")
            for _ in 0..<10 { sleep(1); if (brightness() < 60) == dark { sleep(1); return } }
        }
        print("PROBE the look never came: \(dark ? "dark" : "light")")
    }
    /// How bright the wallpaper is at the left edge, two thirds down, 0 to 255.
    func brightness() -> Int {
        guard let all = XCUIScreen.main.screenshot().image.cgImage, let spot = all.cropping(to: CGRect(x: 30, y: 1700, width: 1, height: 1)) else { return -1 }
        var dot = [UInt8](repeating: 0, count: 4)
        guard let c = CGContext(data: &dot, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return -1 }
        c.draw(spot, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        return (Int(dot[0]) + Int(dot[1]) + Int(dot[2])) / 3
    }
    /// The second page of the Home Screen, where no Calendar shows the day the picture was taken on; with big, the page the large one went to.
    func home() {
        XCUIDevice.shared.press(.home); sleep(2)
        guard Self.big else { if !board.icons["Fitness"].firstMatch.isHittable { board.swipeLeft(); sleep(2) }; return }
        func here() -> Bool { ours().contains { $0.frame.height > 300 } }
        if here() { return }
        XCUIDevice.shared.press(.home); sleep(2)
        for _ in 0..<4 where !here() { board.swipeLeft(); sleep(2) }
        if !here() { print("PROBE the large one is on no page") }
    }
    static let times = ["s41": "8:41", "s82": "8:41", "long-name": "8:41", "s9": "8:41", "s2": "8:41", "closed-tomorrow": "8:55", "closed-today": "6:12", "delayed": "6:12",
                        "waiting": "8:05", "no-school": "9:20", "old": "10:41"]
    /// The page with the large widget is meant.
    static var big = false
    /// Whether the widgets say what they were told (their own mark in the tree); nil until it is known if the system passes it on.
    static var marked: Bool?
    /// Tells the widgets what to show, waits for them, and takes the Home Screen.
    func show(_ way: String, _ state: String, _ name: String) {
        ask("time \(Self.times[state] ?? "9:41")")
        let app = XCUIApplication(bundleIdentifier: "com.snowlightmap.mock")
        app.launchArguments = ["-put", "\(way):\(state)"]; app.launch(); sleep(2); home()
        if Self.marked != false {
            let mark = board.descendants(matching: .any)["told-\(way)-\(state)"].firstMatch, there = mark.waitForExistence(timeout: 8)
            if Self.marked == nil { Self.marked = there; print("PROBE marks in the tree: \(there)") } else if !there { print("PROBE \(way) \(state) not seen in time") }
            sleep(1)
        } else { sleep(3) }
        shot(name)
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
    /// Puts one on the page. size: Small, Medium or Large, as the gallery names them.
    func add(_ size: String) {
        guard menu() else { return }
        board.buttons["Add Widget"].firstMatch.tap(); sleep(3)
        let search = board.searchFields.firstMatch
        guard search.waitForExistence(timeout: 8) else { print("PROBE no search"); shot("fail-search"); return }
        search.tap(); search.typeText("Snowlight"); sleep(2)
        let mine = board.cells["Snowlight"].firstMatch
        guard mine.waitForExistence(timeout: 5) else { print("PROBE not listed"); shot("fail-list"); tree("fail-list"); return }
        mine.tap(); sleep(3)
        let sizes = ["Small", "Medium", "Large"]
        func page(_ s: String) -> XCUIElement { board.buttons.matching(NSPredicate(format: "value CONTAINS %@", s)).firstMatch }
        func there(_ s: String) -> Bool { let b = page(s); return b.exists && b.isHittable && b.frame.midX > 100 && b.frame.midX < 300 }
        for k in 0..<(sizes.firstIndex(of: size) ?? 0) {
            let now = page(sizes[k]), next = sizes[k + 1]
            if now.exists { now.swipeLeft(velocity: .fast); sleep(2) }
            if !there(next) { print("PROBE second try"); board.pageIndicators.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap(); sleep(2) }
            if !there(next) { print("PROBE third try"); at(0.8, 0.45).press(forDuration: 0.02, thenDragTo: at(0.05, 0.45), withVelocity: .fast, thenHoldForDuration: 0); sleep(2) }
        }
        print("PROBE \(size) shown: \(there(size))")
        shot("gallery-" + size.lowercased())
        // The button's name starts with a space on some versions.
        guard let put = board.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).allElementsBoundByIndex.last(where: { $0.isHittable }) else { print("PROBE no add button"); return }
        put.tap(); sleep(2); home(); sleep(1)
        print("PROBE widgets on the page: \(ours().map { $0.frame })")
    }
    static let ways = ["night", "hill", "beams"]
    /// Set (STATES="waiting old"), only these are taken by test3, and test1 takes each picture on one wallpaper only.
    static let few = ProcessInfo.processInfo.environment["STATES"].flatMap { $0.isEmpty ? nil : $0.split(separator: " ").map(String.init) }

    /// The empty page on both wallpapers, the wide one over the small one, then the evening before and the closed morning on both.
    func test1() {
        home(); shot("empty-light"); look(true); shot("empty-dark"); look(false)
        add("Small"); add("Medium")
        for way in Self.ways { for state in Self.few == nil ? ["s41", "closed-today"] : ["closed-today"] { show(way, state, "\(way)-\(state)-light") } }
        tree("page")
        look(true)
        for way in Self.ways { for state in Self.few == nil ? ["s41", "closed-today"] : ["s41"] { show(way, state, "\(way)-\(state)-dark") } }
        look(false)
    }
    /// The clear and tinted looks of the Home Screen: the system takes the ground away.
    func test2() {
        for look in ["Tinted", "Clear"] {
            home()
            guard menu() else { return }
            let c = board.buttons["Customize"].firstMatch
            guard c.waitForExistence(timeout: 4) else { print("PROBE no Customize"); return }
            c.tap(); sleep(2)
            let q = board.descendants(matching: .any).matching(NSPredicate(format: "label == %@", look))
            guard let e = q.allElementsBoundByIndex.last(where: { $0.isHittable }) else { print("PROBE no \(look)"); home(); return }
            e.tap(); sleep(2); at(0.5, 0.05).tap(); sleep(1); home(); home()
            for way in Self.ways { for state in ["s41", "closed-today"] { show(way, state, "\(way)-\(state)-\(look.lowercased())") } }
        }
        guard menu() else { return }
        board.buttons["Customize"].firstMatch.tap(); sleep(2)
        board.descendants(matching: .any).matching(NSPredicate(format: "label == 'Default'")).allElementsBoundByIndex.last { $0.isHittable }?.tap()
        sleep(2); at(0.5, 0.05).tap(); sleep(1); home(); home()
    }
    /// Every other state, on the light wallpaper.
    func test3() {
        for state in Self.few ?? ["s82", "delayed", "s9", "s2", "no-school", "old", "waiting", "closed-tomorrow", "long-name"] { for way in Self.ways { show(way, state, "\(way)-\(state)-light") } }
    }
    /// The large one, which only the night map has.
    func test4() {
        add("Large"); Self.big = true
        for state in ["s41", "closed-today", "s82"] { show("night", state, "large-\(state)-light") }
        tree("large")
    }

    /// The Lock Screen's own editor: the round one and the wide one, then the screen itself, lit and dimmed.
    func lock() {
        let lock = NSSelectorFromString("pressLockButton")
        guard XCUIDevice.shared.responds(to: lock) else { print("PROBE no pressLockButton"); return }
        func button() { XCUIDevice.shared.press(.home); sleep(2) }
        func press() { XCUIDevice.shared.perform(lock); sleep(3) }
        // Once locked and opened, what the system had to say is out of the way the next time.
        for _ in 0..<2 { press(); button(); at(0.5, 0.97).press(forDuration: 0.05, thenDragTo: at(0.5, 0.3)); sleep(2); button() }
        press(); button(); shot("lock-first")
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
        at(0.5, 0.45).tap(); sleep(4); button(); button()
        press(); shot("lock-dimmed"); button(); shot("lock-real"); tree("lock-real")
    }
}
