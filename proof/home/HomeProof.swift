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

    /// The Home Screen as it is this moment: one look, so that nothing asked of it can have gone meanwhile.
    private func seen() -> [XCUIElementSnapshot] {
        guard let whole = try? board.snapshot() else { return [] }
        var all: [XCUIElementSnapshot] = [], left: [XCUIElementSnapshot] = [whole]
        while let one = left.popLast() {
            all.append(one)
            left.append(contentsOf: one.children)
        }
        return all
    }

    /// The frames of our widgets on the page in front.
    private func ours() -> [CGRect] {
        let screen = board.frame
        return seen().filter { $0.elementType == .icon && $0.label == "Snowlight" && ("\($0.value ?? "")").hasPrefix("Widget") }
            .map { $0.frame }.filter { screen.contains(CGPoint(x: $0.midX, y: $0.midY)) }
    }

    /// The large one's page has the medium one too; the small one is on the next.
    private func isHere(large: Bool) -> Bool {
        ours().contains { large ? $0.height > 300 : $0.width < 250 }
    }

    private func says(_ words: String, within seconds: Int) -> Bool {
        for _ in 0..<seconds {
            if seen().contains(where: { $0.label.localizedCaseInsensitiveContains(words) }) { return true }
            sleep(1)
        }
        return false
    }

    /// The smallest thing on the screen that says this.
    private func place(_ words: String, whole: Bool = false) -> XCUICoordinate? {
        let screen = board.frame
        let all = seen().filter { one in
            let value = "\(one.value ?? "")"
            return (whole ? one.label == words : one.label.contains(words) || value.contains(words))
                && one.frame.width > 1 && one.frame.height > 1 && screen.contains(CGPoint(x: one.frame.midX, y: one.frame.midY))
        }
        guard let one = all.min(by: { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height }) else { return nil }
        return board.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: one.frame.midX, dy: one.frame.midY))
    }

    private func middle(_ frame: CGRect) -> XCUICoordinate {
        board.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: frame.midX, dy: frame.midY - 10))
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
            print("PROOF \(name) \(large ? "large" : "small"): \(says(words, within: 25) ? "says" : "not said:") \(words)")
            sleep(2)
            shot(name + (large ? "-large" : ""))
        }
        let labels = seen().map { $0.label }.filter { $0.contains(", ") || $0.localizedCaseInsensitiveContains("school") }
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
        print("PROOF on the page: \(ours())")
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
        if let one = place(which, whole: true) {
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
        guard let small = ours().first(where: { $0.width < 250 }) else { return }
        middle(small).press(forDuration: 1.5)
        sleep(2)
        let edit = board.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Edit ' AND NOT label CONTAINS 'Home Screen'")).firstMatch
        guard edit.waitForExistence(timeout: 6) else {
            print("PROOF not there: Edit Widget")
            shot("fail-editor")
            tree("fail-editor")
            return
        }
        edit.tap()
        // A busy Mac takes a while to fill it.
        for _ in 0 ..< 8 {
            sleep(4)
            if place("Home school") != nil { break }
        }
        shot("editor")
        tree("editor")
        guard let row = place("Home school") ?? place("School", whole: true) else {
            print("PROOF not there: the editor's row")
            return
        }
        row.tap()
        sleep(4)
        shot("editor-list")
        tree("editor-list")
        if let one = place(name) {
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
        putAll()
        show("01-pick", "Pick a school")
        // A school picked on a phone with no network: nothing was ever read of it.
        ask("say/up=false")
        open(all)
        show("02-no-data", "data")
        ask("say/up=true")
        // Read, before the app could draw its map.
        open(all)
        show("02-no-map", "41 percent")
        ask("say/points=true")
        open(all, 60)
        show("03-chance-41", "41 percent")
        tree("03-chance-41")
        ask("say/chance=0.82")
        open(all)
        show("06-chance-82", "82 percent")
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
        ask("say/posted=null/around=0/chance=null")
        ask("clock/01120805")
        open(all)
        show("14-waiting", "Nothing posted today")
        ask("say/chance=0.02")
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
        // The same two hours later, with no network since.
        ask("say/up=false")
        ask("clock/01122320")
        sleep(8)
        show("20-closed-old", "Closed")
        ask("say/up=true")
        // A Saturday.
        ask("say/posted=null/chance=null/around=0")
        ask("clock/01161000")
        open(all)
        show("21-saturday", "No school")
        // The winter break.
        ask("clock/12241000")
        open(all)
        show("22-break", "break")
    }

    /// The other looks of the Home Screen, the tap, and the editor.
    func testTheLooks() throws {
        let all = [HomeProof.town, HomeProof.city, HomeProof.sea]
        ask("say/up=true/posted=null/chance=0.82/points=true")
        open(all, 60)
        XCUIDevice.shared.press(.home)
        sleep(3)
        putAll()
        ask("ui/appearance/dark")
        sleep(4)
        show("22-chance-82-dark", "82 percent")
        ask("ui/appearance/light")
        // The tap opens the school in the app.
        page(large: false)
        if let one = ours().first(where: { $0.width < 250 }) {
            middle(one).tap()
            sleep(7)
            shot("tapped")
            print("PROOF tap: the app is in front: \(XCUIApplication().state == .runningForeground)")
        }
        for which in ["Tinted", "Clear"] {
            look(which)
            show("23-chance-82-" + which.lowercased(), "82 percent")
        }
        ask("say/posted=[0+0+8]/around=7")
        ask("clock/01120550")
        open(all)
        for which in ["Clear", "Tinted"] {
            look(which)
            show("24-closed-today-" + which.lowercased(), "Closed today")
        }
        look("Default")
        choose("Lakeside")
        show("25-other-school", "Lakeside")
        if let one = ours().first(where: { $0.width < 250 }) {
            middle(one).tap()
            sleep(7)
            shot("tapped-other")
        }
    }

    private func putAll() {
        let there = ["Small", "Medium", "Large"].map { add($0) }
        XCTAssertEqual(there, [true, true, true], "all three are on the Home Screen")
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
