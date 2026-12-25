import XCTest

/// Puts the night map, small, medium and large, on the simulator's own Home Screen, by hand, and photographs it as the clock
/// and the served files change. A step that does not come off is said ("PROOF not ...").
final class HomeProof: XCTestCase {
    private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")
    /// The three made-up schools: in a small town, in a city with a long name, by the sea.
    private static let town = "000000000002", city = "000000000003", sea = "000000000004"

    override func setUp() {
        continueAfterFailure = true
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

    private func tree(_ name: String) {
        try? board.debugDescription.write(to: out.appendingPathComponent(name + ".txt"), atomically: true, encoding: .utf8)
    }

    private func at(_ x: Double, _ y: Double) -> XCUICoordinate {
        board.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
    }

    /// The app, opened with these schools saved (the first is home), and long enough there to read its files.
    private func open(_ schools: [String], _ seconds: UInt32 = 14) {
        let app = XCUIApplication()
        app.launchArguments = ["-schools", "(" + schools.map { "\"\($0)\"" }.joined(separator: ",") + ")"]
        app.launch()
        sleep(seconds)
    }

    // The Home Screen ------------------------------------------------------------------------------

    private func ours() -> [XCUIElement] {
        board.icons.matching(NSPredicate(format: "label == 'Snowlight' AND value BEGINSWITH 'Widget'")).allElementsBoundByIndex.filter { $0.isHittable }
    }

    private func isHere(large: Bool) -> Bool {
        ours().contains { ($0.frame.height > 300) == large }
    }

    /// The page with the large one, or the one with the other two.
    @discardableResult private func page(large: Bool) -> Bool {
        if board.state == .runningForeground, isHere(large: large) { return true }
        XCUIDevice.shared.press(.home)
        sleep(2)
        if isHere(large: large) { return true }
        XCUIDevice.shared.press(.home)
        sleep(2)
        for _ in 0..<4 {
            if isHere(large: large) { return true }
            if board.searchFields["App Library"].exists { break }
            board.swipeLeft()
            sleep(2)
        }
        print("PROOF not found: the page with the \(large ? "large one" : "small ones")")
        return false
    }

    /// Both pages as they are now, once the widgets say this.
    private func show(_ name: String, _ words: String) {
        for large in [false, true] {
            XCUIDevice.shared.press(.home)
            sleep(1)
            page(large: large)
            let said = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", words)).firstMatch
            print("PROOF \(name) \(large ? "large" : "small and medium"): \(said.waitForExistence(timeout: 25) ? "says" : "not said:") \(words)")
            sleep(2)
            shot(name + (large ? "-large" : ""))
        }
        let labels = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS ', ' OR label CONTAINS[c] 'school'")).allElementsBoundByIndex.map { $0.label }
        print("PROOF face \(name): \(Array(Set(labels)).sorted().prefix(6))")
    }

    private func menu() -> Bool {
        at(0.5, 0.72).press(forDuration: 2)
        sleep(1)
        let edit = board.buttons["Edit"].firstMatch
        guard edit.waitForExistence(timeout: 6) else {
            print("PROOF not there: Edit")
            shot("fail-edit")
            tree("fail-edit")
            return false
        }
        edit.tap()
        sleep(1)
        return true
    }

    /// Puts one on the page by the gallery. size: Small, Medium or Large, as the gallery names them.
    private func add(_ size: String) -> Bool {
        guard menu() else { return false }
        board.buttons["Add Widget"].firstMatch.tap()
        sleep(3)
        let search = board.searchFields.firstMatch
        guard search.waitForExistence(timeout: 10) else {
            print("PROOF not there: the gallery's search")
            shot("fail-search")
            return false
        }
        search.tap()
        search.typeText("Snowlight")
        sleep(3)
        let mine = board.cells["Snowlight"].firstMatch
        guard mine.waitForExistence(timeout: 10) else {
            print("PROOF not listed in the gallery")
            shot("fail-list-\(size)")
            tree("fail-list-\(size)")
            return false
        }
        mine.tap()
        sleep(4)
        let sizes = ["Small", "Medium", "Large"]
        func one(_ which: String) -> XCUIElement { board.buttons.matching(NSPredicate(format: "value CONTAINS %@", which)).firstMatch }
        func isShown(_ which: String) -> Bool {
            let button = one(which)
            return button.exists && button.isHittable && abs(button.frame.midX - board.frame.midX) < board.frame.width / 4
        }
        for step in 0..<(sizes.firstIndex(of: size) ?? 0) {
            let now = one(sizes[step]), next = sizes[step + 1]
            if now.exists { now.swipeLeft(velocity: .fast); sleep(2) }
            if !isShown(next) {
                board.pageIndicators.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
                sleep(2)
            }
            if !isShown(next) {
                at(0.8, 0.45).press(forDuration: 0.02, thenDragTo: at(0.05, 0.45), withVelocity: .fast, thenHoldForDuration: 0)
                sleep(2)
            }
        }
        print("PROOF gallery \(size): \(isShown(size) ? "shown" : "not shown")")
        sleep(2)
        shot("gallery-" + size.lowercased())
        tree("gallery-" + size.lowercased())
        guard let put = board.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).allElementsBoundByIndex.last(where: { $0.isHittable }) else {
            print("PROOF not there: the gallery's Add")
            return false
        }
        put.tap()
        sleep(3)
        XCUIDevice.shared.press(.home)
        sleep(2)
        print("PROOF on the page: \(ours().map { $0.frame })")
        return true
    }

    /// Default, Dark, Clear or Tinted, by the Home Screen's own Customize.
    private func look(_ which: String) {
        page(large: false)
        guard menu() else { return }
        let customize = board.buttons["Customize"].firstMatch
        guard customize.waitForExistence(timeout: 5) else {
            print("PROOF not there: Customize")
            return
        }
        customize.tap()
        sleep(2)
        let named = board.descendants(matching: .any).matching(NSPredicate(format: "label == %@", which))
        if let one = named.allElementsBoundByIndex.last(where: { $0.isHittable }) {
            one.tap()
            sleep(2)
        } else {
            print("PROOF not there: \(which)")
        }
        shot("customize-" + which.lowercased())
        at(0.5, 0.05).tap()
        sleep(1)
        XCUIDevice.shared.press(.home)
        sleep(2)
    }

    /// Another school for the small one, by its own editor.
    private func choose(_ name: String) {
        page(large: false)
        guard let small = ours().first(where: { $0.frame.width < 250 }) else { return }
        small.press(forDuration: 1.5)
        sleep(2)
        let edit = board.buttons.matching(NSPredicate(format: "label CONTAINS 'Edit Widget'")).firstMatch
        guard edit.waitForExistence(timeout: 6) else {
            print("PROOF not there: Edit Widget")
            shot("fail-editor")
            tree("fail-editor")
            return
        }
        edit.tap()
        sleep(4)
        shot("editor")
        tree("editor")
        let row = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Home school' OR value CONTAINS 'Home school'")).allElementsBoundByIndex.last { $0.isHittable }
        guard let row else {
            print("PROOF not there: the editor's row")
            return
        }
        row.tap()
        sleep(4)
        shot("editor-list")
        tree("editor-list")
        if let one = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", name)).allElementsBoundByIndex.last(where: { $0.isHittable }) {
            one.tap()
            sleep(3)
        } else {
            print("PROOF not in the editor's list: \(name)")
        }
        shot("editor-chosen")
        XCUIDevice.shared.press(.home)
        sleep(3)
    }

    // The two proofs --------------------------------------------------------------------------------

    func testTheHomeScreen() throws {
        let all = [HomeProof.town, HomeProof.city, HomeProof.sea]
        // No school picked, and a widget nobody ever told anything.
        ask("say/up=true/posted=null/chance=0.41/points=false")
        open([], 6)
        // The app is left to the page its own icon is on, which has room.
        XCUIDevice.shared.press(.home)
        sleep(3)
        shot("00-page")
        let there = ["Small", "Medium", "Large"].map { add($0) }
        XCTAssertEqual(there, [true, true, true], "all three are on the Home Screen")
        guard there.contains(true) else { return }
        show("01-pick", "Pick a school")
        // A school picked, before the app could draw its map.
        open(all)
        show("02-no-map", "41 percent")
        ask("say/points=true")
        open(all, 60)
        show("03-chance-41", "41 percent")
        tree("03-chance-41")
        ask("ui/appearance/dark")
        sleep(4)
        show("04-chance-41-dark", "41 percent")
        ask("ui/appearance/light")
        // The tap opens the school in the app.
        page(large: false)
        if let one = ours().first {
            one.tap()
            sleep(7)
            shot("05-tapped")
            print("PROOF tap: the app is in front: \(XCUIApplication().state == .runningForeground)")
        }
        ask("say/chance=0.82")
        open(all)
        show("06-chance-82", "82 percent")
        for which in ["Tinted", "Clear"] {
            look(which)
            show("07-chance-82-" + which.lowercased(), "82 percent")
        }
        look("Default")
        // An hour and three quarters later, with no network since, and the app never opened.
        ask("say/up=false")
        ask("clock/01112225")
        sleep(8)
        show("08-old", "Since")
        // The next morning, first closed, then other words for the same day.
        ask("say/up=true/posted=[0+0+8]/around=7")
        ask("clock/01120550")
        open(all)
        show("09-closed-today", "Closed today")
        for which in ["Tinted", "Clear"] {
            look(which)
            show("10-closed-today-" + which.lowercased(), "Closed today")
        }
        look("Default")
        ask("say/posted=[1+0+3]/around=4")
        ask("clock/01120620")
        open(all)
        show("11-delayed", "Delayed")
        ask("say/posted=[2+0+3]/around=6")
        ask("clock/01120640")
        open(all)
        show("12-remote", "Remote")
        ask("say/posted=[3+0+3]/around=3")
        ask("clock/01120700")
        open(all)
        show("13-early", "early")
        ask("say/posted=null/around=0/chance=0.02")
        ask("clock/01120805")
        open(all)
        show("14-waiting", "Nothing posted today")
        ask("clock/01122010")
        open(all)
        show("15-chance-2", "percent")
        // The school with the long name in a city, then in the largest type.
        ask("say/chance=0.97")
        open([HomeProof.city, HomeProof.town, HomeProof.sea])
        show("16-long-name-97", "Northwest")
        ask("ui/content_size/accessibility-extra-extra-extra-large")
        open([HomeProof.city, HomeProof.town, HomeProof.sea])
        show("17-long-name-97-largest", "Northwest")
        ask("say/posted=[1+1+20]/around=5")
        ask("clock/01122035")
        open([HomeProof.city, HomeProof.town, HomeProof.sea])
        show("18-long-name-delayed-largest", "Delayed")
        ask("ui/content_size/large")
        // Closed the next day, said the evening before.
        ask("say/posted=[0+1+20]/around=8")
        ask("clock/01122115")
        open(all)
        show("19-closed-tomorrow", "Closed tomorrow")
        choose("Lakeside")
        show("20-other-school", "Lakeside")
        // A Saturday.
        ask("say/posted=null/chance=null/around=0")
        ask("clock/01161000")
        open(all)
        show("21-saturday", "No school")
    }

    func testTheIPad() throws {
        ask("say/up=true/posted=null/chance=0.41/points=true")
        open([HomeProof.town, HomeProof.sea], 60)
        shot("ipad-app")
        // The app is left to the page its own icon is on, which has room.
        XCUIDevice.shared.press(.home)
        sleep(3)
        shot("00-page")
        let there = ["Small", "Medium", "Large"].map { add($0) }
        print("PROOF iPad: \(there)")
        shot("ipad-chance-41")
        tree("ipad-chance-41")
        ask("say/posted=[0+0+8]/around=7")
        ask("clock/01120550")
        open([HomeProof.town, HomeProof.sea])
        XCUIDevice.shared.press(.home)
        sleep(10)
        shot("ipad-closed-today")
    }
}
