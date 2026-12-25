import XCTest

/// Puts both widgets on the simulator's own Lock Screen, by hand, and photographs it as the clock and the served files
/// change. A step that does not come off is said ("PROOF not ...").
final class LockProof: XCTestCase {
    private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")
    private static let lock = NSSelectorFromString("pressLockButton")

    override func setUp() {
        continueAfterFailure = true
        XCTAssertTrue(XCUIDevice.shared.responds(to: LockProof.lock))
    }

    private func ask(_ path: String) {
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: URL(string: "http://127.0.0.1:8123/" + path)!) { _, answer, error in
            if (answer as? HTTPURLResponse)?.statusCode != 200 { print("PROOF not asked: \(path) \(String(describing: error))") }
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 90)
    }

    private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent(name + ".png"))
    }

    private func at(_ x: Double, _ y: Double) -> XCUICoordinate {
        board.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
    }

    private func button() { XCUIDevice.shared.press(.home); sleep(2) }
    private func press() { XCUIDevice.shared.perform(LockProof.lock); sleep(3) }

    /// The app, opened with these schools picked (the first is home), and long enough there to read its files.
    private func open(_ school: String?, _ seconds: UInt32 = 12) {
        let app = XCUIApplication()
        app.launchArguments = ["-schools", school.map { "(\"\($0)\")" } ?? "()"]
        app.launch()
        sleep(seconds)
    }

    /// The Lock Screen, dimmed and lit, and what VoiceOver has of our two.
    private func show(_ name: String, wait: UInt32 = 3) {
        button()
        press()
        sleep(wait)
        shot(name + "-dimmed")
        button()
        sleep(1)
        shot(name)
        let ours = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] 'school' OR label CONTAINS[c] 'Snowlight'"))
        let said = ours.allElementsBoundByIndex.map { $0.label }
        print("PROOF face \(name): \(Array(Set(said)).sorted())")
        try? board.debugDescription.write(to: out.appendingPathComponent(name + ".txt"), atomically: true, encoding: .utf8)
    }

    private func unlock() {
        at(0.5, 0.985).press(forDuration: 0.05, thenDragTo: at(0.5, 0.3))
        sleep(2)
        button()
    }

    private func add() -> Bool {
        for _ in 0..<2 { press(); button(); unlock() }
        press()
        button()
        at(0.5, 0.4).press(forDuration: 2)
        sleep(3)
        // The buttons first: a question about every element there is takes long among all the pictures of this page.
        let named = NSPredicate(format: "label CONTAINS[c] 'Customize'")
        let buttons = board.buttons.matching(named).allElementsBoundByIndex
        let customize = buttons.isEmpty ? board.descendants(matching: .any).matching(named).allElementsBoundByIndex : buttons
        guard let first = customize.last(where: { $0.exists && $0.isHittable }) else {
            print("PROOF not there: Customize")
            shot("fail-customize")
            return false
        }
        first.tap()
        sleep(3)
        let spot = board.buttons["grouped-widgets-reticle-view"].firstMatch
        guard spot.waitForExistence(timeout: 5) else {
            print("PROOF not there: the place for widgets")
            shot("fail-place")
            return false
        }
        spot.tap()
        sleep(3)
        func listed() -> XCUIElement? {
            board.descendants(matching: .any).matching(NSPredicate(format: "label == 'Snowlight'")).allElementsBoundByIndex.last { $0.isHittable }
        }
        var ours = listed(), turns = 0
        while ours == nil && turns < 6 {
            at(0.5, 0.9).press(forDuration: 0.05, thenDragTo: at(0.5, 0.45))
            sleep(2)
            turns += 1
            ours = listed()
        }
        guard let ours else {
            print("PROOF not in the list of widgets")
            shot("fail-list")
            return false
        }
        ours.tap()
        sleep(8)
        shot("picker")
        try? board.debugDescription.write(to: out.appendingPathComponent("picker.txt"), atomically: true, encoding: .utf8)
        var put = 0
        for kind in ["Rectangular", "Circular"] {
            let one = board.buttons.matching(NSPredicate(format: "value CONTAINS %@", kind)).firstMatch
            if one.exists { one.tap(); put += 1 } else { print("PROOF not in the picker: \(kind)") }
            sleep(4)
        }
        shot("editor")
        if let close = board.buttons.matching(NSPredicate(format: "label ==[c] 'Close'")).allElementsBoundByIndex.last(where: { $0.isHittable }) {
            close.tap()
            sleep(2)
        }
        at(0.5, 0.2).tap()
        sleep(2)
        let done = board.buttons["editing-done"].firstMatch
        if done.exists { done.tap(); sleep(4) }
        at(0.5, 0.45).tap()
        sleep(4)
        button()
        button()
        return put == 2
    }

    func testTheLockScreen() throws {
        // No school picked, and a widget nobody ever told anything.
        ask("say/up=true/posted=null/chance=0.41")
        open(nil, 6)
        XCTAssertTrue(add(), "both widgets are on the Lock Screen")
        show("1-pick")
        // A school picked in the app: the widgets hear of it at once.
        unlock()
        open("000000000002")
        show("2-chance-41", wait: 6)
        // The tap opens the school in the app.
        if let face = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'percent chance'")).allElementsBoundByIndex.first(where: { $0.isHittable }) {
            face.tap()
            sleep(6)
            shot("2-tapped")
            print("PROOF tap: the app is in front: \(XCUIApplication().state == .runningForeground)")
        } else {
            print("PROOF not tapped")
        }
        // An hour and three quarters later, with no network since, and the app never opened.
        ask("say/up=false")
        ask("clock/01112225")
        show("3-old", wait: 8)
        // The next morning a closing is posted, 8 minutes ago.
        ask("say/up=true/posted=[0+0+8]")
        ask("clock/01120550")
        unlock()
        open("000000000002")
        show("4-closed-today", wait: 6)
        ask("ui/appearance/dark")
        show("5-closed-today-dark")
        // It is taken back for a late start, and the file is as large as on the worst day.
        ask("say/posted=[1+0+3]/rows=6000")
        ask("clock/01120620")
        unlock()
        open("000000000002")
        show("6-delayed", wait: 6)
        // That evening, at the school with the long name, in the largest type.
        ask("say/posted=null/rows=1/chance=0.97")
        ask("clock/01122010")
        ask("ui/content_size/accessibility-extra-extra-extra-large")
        unlock()
        open("000000000003")
        show("7-long-name-97-largest", wait: 6)
        ask("ui/content_size/large")
        ask("ui/appearance/light")
        // Closed the next day, said the evening before.
        ask("say/posted=[0+1+20]")
        ask("clock/01122115")
        unlock()
        open("000000000002")
        show("8-closed-tomorrow", wait: 6)
        // A Saturday.
        ask("say/posted=null/chance=null")
        ask("clock/01161000")
        unlock()
        open("000000000002")
        show("9-saturday", wait: 6)
        // The school taken away in the app.
        unlock()
        open(nil, 6)
        show("10-pick-again", wait: 4)
    }
}
