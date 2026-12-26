import XCTest

/// Puts the Home Screen widget's three looks, small, medium and large, on the simulator's own Home Screen, by hand, photographs
/// them as the clock and the served files change, and changes a look by the widget's own editor. A step that does not come off is
/// said ("PROOF not ...").
final class LooksProof: XCTestCase {
    private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")
    /// The three made-up schools: in a small town, in a city with a long name, by the sea.
    private static let town = "000000000002", city = "000000000003", sea = "000000000004"
    /// Their names, as a pick in the app keeps them: the widget's editor lists the schools by them.
    private static let names = [town: "Maple Street School", city: "Foxmere County Public Schools Virtual School K-12", sea: "Lakeside Elementary School"]
    private static let looks = ["night", "hill", "beams"], sizes = ["Small", "Medium", "Large"]
    private var frames: [String: [[String: Any]]] = [:]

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

    private func any(_ form: String, _ what: String) -> XCUIElementQuery {
        board.descendants(matching: .any).matching(NSPredicate(format: form, what))
    }

    /// The app, opened with these schools saved (the first is home), and long enough there to read its files.
    private func open(_ schools: [String], _ seconds: UInt32 = 12) {
        let app = XCUIApplication()
        app.launchArguments = ["-schools", "(" + schools.map { "\"\($0)\"" }.joined(separator: ",") + ")",
                               "-schools.said", "{" + schools.map { "\"\($0)\"=(\"\(LooksProof.names[$0] ?? "")\",\"Wrenwood, GA\");" }.joined() + "}"]
        app.launch()
        sleep(seconds)
    }

    // The Home Screen ------------------------------------------------------------------------------

    private func ours() -> [XCUIElement] {
        board.icons.matching(NSPredicate(format: "label == 'Snowlight' AND value BEGINSWITH 'Widget'")).allElementsBoundByIndex.filter { $0.isHittable }
    }

    /// Which look it has, by the mark run.sh gives each, and what VoiceOver says of it. iOS says of what is inside a widget that it is
    /// there, but not where: that is only known of the widget's icon.
    private func mark(_ icon: XCUIElement) -> (look: String, says: String) {
        for look in LooksProof.looks {
            let one = icon.descendants(matching: .any).matching(identifier: "look-" + look).firstMatch
            if one.exists { return (look: look, says: one.label) }
        }
        return (look: "none", says: "")
    }

    /// The widget itself: its icon has its name under it, and a little room around it.
    private func tile(_ icon: XCUIElement) -> CGRect {
        let whole = icon.frame, wide = whole.width - 4
        // A frame that is not on the screen is no number at all, which no file can hold.
        guard whole.width.isFinite, whole.minX.isFinite, whole.minY.isFinite else { return .zero }
        return CGRect(x: whole.minX + 2, y: whole.minY + 2, width: wide, height: whole.height - 26.7)
    }

    /// Where it says it is, "page 2 of 4"; 0 where it says nothing.
    private func here() -> (page: Int, of: Int) {
        let said = (board.pageIndicators.firstMatch.exists ? board.pageIndicators.firstMatch.value as? String : nil) ?? ""
        let numbers = said.split { !$0.isNumber }.compactMap { Int($0) }
        return numbers.count > 1 ? (page: numbers[0], of: numbers[1]) : (page: 0, of: 0)
    }

    /// The first page. Home alone does not always lead there: from the App Library it leads to the last page.
    private func first() {
        XCUIDevice.shared.press(.home)
        sleep(1)
        for _ in 0..<12 {
            let page = here().page
            if page == 1 { return }
            if page == 0 { XCUIDevice.shared.press(.home) } else { board.swipeRight() }
            sleep(1)
        }
        print("PROOF not on the first page: \(here())")
    }

    /// That page, or the last one where there are not so many.
    private func go(_ page: Int) {
        first()
        turn(to: page)
    }

    private func turn(to page: Int) {
        for _ in 0..<12 {
            let now = here()
            if now.page == min(page, now.of) || now.page == 0 { return }
            if now.page < page { board.swipeLeft() } else { board.swipeRight() }
            sleep(1)
        }
    }

    /// Every page with one of ours on it, as it is now, once the widgets say this; and which look stands where.
    private func show(_ name: String, _ words: String) {
        first()
        let said = any("label CONTAINS[c] %@", words)
        var count = 0
        for page in 1...max(here().of, 1) {
            turn(to: page)
            sleep(1)
            guard !ours().isEmpty else { continue }
            count += 1
            let says = said.firstMatch.waitForExistence(timeout: count == 1 ? 25 : 8)
            sleep(1)
            shot("\(name)-p\(page)")
            var found: [[String: Any]] = []
            for one in ours() {
                let (which, words) = mark(one)
                let tile = tile(one)
                found.append(["look": which, "x": tile.minX, "y": tile.minY, "w": tile.width, "h": tile.height, "says": words])
            }
            frames["\(name)-p\(page)"] = found
            print("PROOF \(name) page \(page): \(says ? "says" : "not said:") \(words); \(found.map { "\($0["look"] ?? "") \(Int($0["w"] as? CGFloat ?? 0))x\(Int($0["h"] as? CGFloat ?? 0)): \($0["says"] ?? "")" })")
        }
        if count == 0 {
            print("PROOF not found: any widget, \(name)")
            shot("fail-\(name)")
        }
        try? JSONSerialization.data(withJSONObject: frames, options: [.prettyPrinted, .sortedKeys]).write(to: out.appendingPathComponent("frames-\(ProcessInfo.processInfo.environment["PART"] ?? "all").json"))
    }

    /// The Home Screen's own Edit menu, from an icon or a widget: a full page has no empty place to hold.
    private func menu() -> Bool {
        let edit = board.buttons["Edit"].firstMatch
        if !edit.exists {
            let held: XCUIElement? = ours().first ?? board.icons.allElementsBoundByIndex.first { $0.isHittable && $0.frame.maxY < board.frame.height * 0.8 }
            held?.press(forDuration: 1.3)
            sleep(1)
            let change = board.buttons["Edit Home Screen"].firstMatch
            if change.waitForExistence(timeout: 4) {
                change.tap()
            } else {
                print("PROOF second way to Edit")
                at(0.5, 0.05).tap()
                sleep(1)
                at(0.5, 0.75).press(forDuration: 2)
            }
            sleep(1)
        }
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

    /// Puts one on that page by the gallery, where the night map's three sizes come first, then the snow hill's, then the light beams'.
    private func add(_ look: String, _ size: String, on page: Int, take: Bool = false) -> Bool {
        go(page)
        guard menu() else { return false }
        board.buttons["Add Widget"].firstMatch.tap()
        sleep(2)
        let search = board.searchFields.firstMatch
        guard search.waitForExistence(timeout: 10) else {
            print("PROOF not there: the gallery's search")
            shot("fail-search")
            return false
        }
        // A slow Mac needs a while to bring the keyboard, and a first tap can be lost while the gallery still slides in.
        for _ in 1...4 {
            search.tap()
            if board.keyboards.firstMatch.waitForExistence(timeout: 15) { break }
        }
        search.typeText("Snowlight")
        sleep(2)
        let mine = board.cells["Snowlight"].firstMatch
        guard mine.waitForExistence(timeout: 10) else {
            print("PROOF not listed in the gallery")
            shot("fail-list")
            tree("fail-list")
            return false
        }
        mine.tap()
        sleep(3)
        let want = (LooksProof.looks.firstIndex(of: look) ?? 0) * 3 + (LooksProof.sizes.firstIndex(of: size) ?? 0) + 1
        // Before there were looks the gallery had the night map's three alone.
        let dots = board.pageIndicators.allElementsBoundByIndex.last { $0.isHittable } ?? board.pageIndicators.firstMatch
        func now() -> Int { ((dots.value as? String) ?? "").split { !$0.isNumber }.compactMap { Int($0) }.first ?? 0 }
        print("PROOF gallery: \(dots.value ?? "says no page"), wants \(want)")
        for step in 1...14 {
            if now() == want { break }
            if take {
                shot("gallery-\(step)")
            }
            let before = now()
            // On the iPad the gallery is a narrow sheet: half the way there is one page too.
            let wide = board.frame.width > 700, from = wide ? 0.6 : 0.8, to = wide ? 0.4 : 0.1
            let (one, other) = before < want ? (from, to) : (to, from)
            at(one, 0.45).press(forDuration: 0.02, thenDragTo: at(other, 0.45), withVelocity: wide ? .default : .fast, thenHoldForDuration: 0)
            sleep(1)
            if now() == before {
                dots.coordinate(withNormalizedOffset: CGVector(dx: before < want ? 0.9 : 0.1, dy: 0.5)).tap()
                sleep(1)
            }
        }
        sleep(1)
        print("PROOF gallery \(look) \(size): page \(now()), \(now() == want ? "shown" : "not shown")")
        if take {
            shot("gallery-\(want)")
        }
        shot("gallery-\(look)-\(size.lowercased())")
        if size == "Small" { tree("gallery-\(look)") }
        guard let put = board.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).allElementsBoundByIndex.last(where: { $0.isHittable }) else {
            print("PROOF not there: the gallery's Add")
            return false
        }
        put.tap()
        sleep(2)
        XCUIDevice.shared.press(.home)
        sleep(1)
        print("PROOF on page \(here()): \(ours().map { $0.frame })")
        return true
    }

    /// Default, Dark, Clear or Tinted, by the Home Screen's own Customize.
    private func dress(_ which: String) {
        go(2)
        guard menu() else { return }
        let customize = board.buttons["Customize"].firstMatch
        guard customize.waitForExistence(timeout: 5) else {
            print("PROOF not there: Customize")
            return
        }
        customize.tap()
        sleep(2)
        if let one = any("label == %@", which).allElementsBoundByIndex.last(where: { $0.isHittable }) {
            one.tap()
            sleep(2)
        } else {
            print("PROOF not there: \(which)")
        }
        at(0.5, 0.05).tap()
        sleep(1)
        XCUIDevice.shared.press(.home)
        sleep(2)
    }

    private func widget(_ look: String, on page: Int, wide: Bool) -> XCUIElement? {
        go(page)
        return ours().first { ($0.frame.width > 250) == wide && $0.frame.height < 250 && mark($0).look == look }
    }

    /// The medium ones of the second page, from its top: a widget stays in its place, whatever look it takes.
    private func row(_ at: Int) -> XCUIElement? {
        go(2)
        let all = ours().filter { $0.frame.width > 250 && $0.frame.height < 250 }.sorted { $0.frame.minY < $1.frame.minY }
        return at < all.count ? all[at] : nil
    }

    /// The widget's own editor: what it shows as it opens, then another value for one of its two questions.
    /// It is left by the Home button, or by a tap beside it.
    private func edit(_ one: XCUIElement?, _ name: String, _ changes: [(ask: String, now: String, next: String)], aside: Bool = false) {
        guard let one else {
            print("PROOF not found: the widget to edit, \(name)")
            shot("fail-editor-\(name)")
            return
        }
        one.press(forDuration: 1.5)
        sleep(1)
        let edit = board.buttons.matching(NSPredicate(format: "label CONTAINS 'Edit Widget'")).firstMatch
        guard edit.waitForExistence(timeout: 6) else {
            print("PROOF not there: Edit Widget")
            shot("fail-editor-\(name)")
            tree("fail-editor-\(name)")
            return
        }
        edit.tap()
        // iOS asks the app's widget first what it can be asked.
        print("PROOF editor \(name): \(any("label == %@", "School").firstMatch.waitForExistence(timeout: 30) ? "open" : "still empty")")
        sleep(2)
        shot("editor-\(name)")
        tree("editor-\(name)")
        for (ask, now, next) in changes {
            print("PROOF editor \(name): \(ask) \(any("label CONTAINS %@", ask).firstMatch.exists ? "asked" : "not asked"), \(now) \(board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", now, now)).count > 0 ? "shown" : "not shown")")
            guard next != now else { continue }
            let row = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", now, now)).allElementsBoundByIndex.last { $0.isHittable }
            guard let row else {
                print("PROOF not there: the editor's row for \(ask)")
                continue
            }
            row.tap()
            sleep(3)
            shot("editor-\(name)-\(ask.lowercased())")
            tree("editor-\(name)-\(ask.lowercased())")
            if let value = any("label CONTAINS %@", next).allElementsBoundByIndex.last(where: { $0.isHittable }) {
                value.tap()
                sleep(2)
            } else {
                print("PROOF not in the editor's list: \(next)")
            }
            shot("editor-\(name)-\(ask.lowercased())-chosen")
        }
        if aside {
            at(0.5, 0.09).tap()
            sleep(2)
            print("PROOF editor \(name): \(any("label == %@", "School").firstMatch.exists ? "still open" : "closed") by a tap beside it")
        }
        XCUIDevice.shared.press(.home)
        sleep(2)
    }

    // The proofs ------------------------------------------------------------------------------------

    private let all = [LooksProof.town, LooksProof.city, LooksProof.sea]

    /// The second page has room. A widget goes to the top of its page: the last is the first. All three looks in all three sizes (or in
    /// one of them); the night map's large one has the last page to itself. Each takes a Mac about three minutes.
    private func putAll(_ only: String? = nil, take: Bool = false) {
        let widgets: [(look: String, size: String, page: Int)] = [
            ("beams", "Medium", 2), ("hill", "Medium", 2), ("night", "Medium", 2), ("hill", "Large", 3), ("beams", "Small", 3), ("hill", "Small", 3),
            ("beams", "Large", 4), ("night", "Small", 4), ("night", "Large", 5),
        ]
        var there: [Bool] = []
        for one in widgets where only == nil || only == one.size {
            there.append(add(one.look, one.size, on: one.page, take: take && there.isEmpty))
        }
        XCTAssertFalse(there.contains(false), "all are on the Home Screen")
    }

    /// Seven moments, one after another, for the clock and the files only go forward: no school picked, nothing ever read, a chance in the
    /// evening, closed in the morning, a late start, closed tomorrow, a Saturday. `each` photographs one of them.
    private func theDays(_ each: (_ name: String, _ words: String) -> Void) {
        each("01-pick", "Pick a school")
        ask("say/up=false")
        open(all)
        each("02-no-data", "data")
        ask("say/up=true/points=true/chance=0.82")
        open(all, 75)
        each("06-chance-82", "82 percent")
        ask("say/posted=[0+0+8]/around=7")
        ask("clock/01120550")
        open(all)
        each("09-closed-today", "Closed today")
        ask("say/posted=[1+0+3]/around=4")
        ask("clock/01120620")
        open(all)
        each("11-delayed", "Delayed")
        ask("say/posted=[0+1+20]/around=8")
        ask("clock/01122115")
        open(all)
        each("19-closed-tomorrow", "Closed tomorrow")
        ask("say/posted=null/chance=null/around=0")
        ask("clock/01161000")
        open(all)
        each("22-saturday", "No school")
    }

    /// No school picked yet, and widgets nobody ever told anything.
    private func begin(take: Bool = false) {
        ask("say/up=true/posted=null/chance=0.41/points=false")
        open([], 6)
        putAll(take: take)
    }

    /// In color, in the light look and in the dark one.
    func testInColor() throws {
        begin(take: true)
        theDays { name, words in
            show(name + "-light", words)
            ask("ui/appearance/dark")
            sleep(4)
            show(name + "-dark", words)
            ask("ui/appearance/light")
            sleep(3)
        }
    }

    /// Tinted and clear. Each moment begins with the one the last ended with, so that the Home Screen changes its dress once a moment.
    func testTheDress() throws {
        begin()
        var now = "Tinted"
        dress(now)
        theDays { name, words in
            show(name + "-" + now.lowercased(), words)
            now = now == "Tinted" ? "Clear" : "Tinted"
            dress(now)
            show(name + "-" + now.lowercased(), words)
        }
        dress("Default")
    }

    /// The tap and the editor. The School list begins with the school that is home in the app, by the name of its tab.
    func testThePicking() throws {
        let home = "My School"
        ask("say/up=true/posted=null/chance=0.82/points=true")
        open(all, 40)
        putAll("Medium")
        open(all, 60)
        // The tap opens the school in the app.
        for look in LooksProof.looks {
            guard let one = widget(look, on: 2, wide: true) else {
                print("PROOF not found: the one to tap, \(look)")
                continue
            }
            one.tap()
            sleep(6)
            shot("05-tapped-\(look)")
            print("PROOF tap \(look): the app is in front: \(XCUIApplication().state == .runningForeground)")
        }
        // The editor: each opens with the look it was added with; another school, then another look, which keeps it.
        // Each is opened again to read what it kept.
        edit(row(0), "night", [("School", home, "Lakeside"), ("Look", "Night map", "Snow hill")], aside: true)
        show("30-look-changed", "Lakeside")
        edit(row(0), "night-kept", [("School", "Lakeside", "Lakeside"), ("Look", "Snow hill", "Snow hill")], aside: true)
        edit(row(2), "beams-to-night", [("Look", "Light beams", "Night map")])
        show("31-look-changed-again", "Lakeside")
        edit(row(2), "beams-kept", [("School", home, home), ("Look", "Night map", "Night map")])
        edit(row(0), "and-beams", [("Look", "Snow hill", "Light beams")], aside: true)
        // And back to the school that is home in the app, by the list's first line.
        edit(row(0), "home-again", [("School", "Lakeside", home)])
        open(all, 40)
        edit(row(0), "home-kept", [("School", home, home), ("Look", "Light beams", "Light beams")])
        show("32-home-again", "Maple Street")
    }
}
