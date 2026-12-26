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
    private static let names = [town: "Maple Street School", city: "Northwest Valley Regional Vocational Technical High School", sea: "Lakeside Elementary School"]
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
                               "-schools.said", "{" + schools.map { "\"\($0)\"=(\"\(LooksProof.names[$0] ?? "")\",\"Synthetic, GA\");" }.joined() + "}"]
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

    /// The second page has room. A widget goes to the top of its page: the last is the first.
    private func putAll(_ widgets: [(look: String, size: String, page: Int)], take: Bool = false) {
        var there: [Bool] = []
        for one in widgets {
            there.append(add(one.look, one.size, on: one.page, take: take && there.isEmpty))
        }
        XCTAssertFalse(there.contains(false), "all are on the Home Screen")
    }

    /// The first states, in color.
    func testTheLooks() throws {
        // No school picked, and widgets nobody ever told anything.
        ask("say/up=true/posted=null/chance=0.41/points=false")
        open([], 6)
        putAll([("beams", "Medium", 2), ("hill", "Medium", 2), ("night", "Medium", 2), ("hill", "Large", 3), ("beams", "Small", 3), ("hill", "Small", 3), ("beams", "Large", 4), ("night", "Small", 4)], take: true)
        show("01-pick", "Pick a school")
        // A school picked, with no network yet; then with one, before the app could draw its map.
        ask("say/up=false")
        open(all)
        show("02-no-data", "data")
        ask("say/up=true")
        open(all)
        show("02-no-map", "41 percent")
        ask("say/points=true")
        open(all, 75)
        show("03-chance-41", "41 percent")
        ask("say/chance=0.82")
        open(all)
        show("06-chance-82", "82 percent")
        // Hours later, with no network since, and the app never opened: a chance is said for 90 minutes.
        ask("say/up=false")
        ask("clock/01112325")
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
    }

    /// The other states, in color.
    func testTheRest() throws {
        ask("say/up=true/posted=null/chance=0.41/points=true")
        open(all, 40)
        putAll([("beams", "Medium", 2), ("hill", "Medium", 2), ("night", "Medium", 2), ("hill", "Large", 3), ("beams", "Small", 3), ("hill", "Small", 3), ("beams", "Large", 4)])
        open(all, 60)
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
        // Closed the next day, said the evening before.
        ask("say/posted=[0+1+20]/around=8")
        ask("clock/01122115")
        open(all)
        show("19-closed-tomorrow", "Closed tomorrow")
        // The same hours later, with no network since.
        ask("say/up=false")
        ask("clock/01122335")
        sleep(8)
        show("20-closed-old", "Closed")
        ask("say/up=true")
        // A Saturday.
        ask("say/posted=null/chance=null/around=0")
        ask("clock/01161000")
        open(all)
        show("22-saturday", "No school")
        // The winter break.
        ask("clock/12241000")
        open(all)
        show("23-break", "break")
    }

    private func putNew() {
        ask("say/up=true/posted=null/chance=0.82/points=true")
        open(all, 40)
        putAll([("beams", "Medium", 2), ("hill", "Medium", 2), ("night", "Medium", 2), ("hill", "Large", 3), ("beams", "Small", 3), ("hill", "Small", 3), ("beams", "Large", 4)])
        open(all, 60)
    }

    /// The tap, the editor, and dark.
    func testThePicking() throws {
        putNew()
        // The tap opens the school in the app.
        for look in ["hill", "beams"] {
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
        edit(row(0), "night", [("School", "Home school", "Lakeside"), ("Look", "Night map", "Snow hill")], aside: true)
        show("30-look-changed", "Lakeside")
        edit(row(0), "night-kept", [("School", "Lakeside", "Lakeside"), ("Look", "Snow hill", "Snow hill")], aside: true)
        edit(row(2), "beams-to-night", [("Look", "Light beams", "Night map")])
        show("31-look-changed-again", "Lakeside")
        edit(row(2), "beams-kept", [("School", "Home school", "Home school"), ("Look", "Night map", "Night map")])
        edit(row(0), "and-beams", [("Look", "Snow hill", "Light beams")], aside: true)
        show("32-look-changed-to-beams", "Lakeside")
        open(all, 40)
        ask("ui/appearance/dark")
        sleep(3)
        show("04-chance-82-dark", "82 percent")
        ask("ui/appearance/light")
    }

    /// Tinted and clear, the long name and the largest text.
    func testTheDress() throws {
        putNew()
        dress("Tinted")
        show("07-chance-82-tinted", "82 percent")
        ask("say/posted=[0+0+8]/around=7")
        ask("clock/01120550")
        open(all)
        show("10-closed-today-tinted", "Closed today")
        ask("say/posted=[1+0+3]/around=4")
        ask("clock/01120620")
        open(all)
        show("11-delayed-tinted", "Delayed")
        dress("Clear")
        show("11-delayed-clear", "Delayed")
        ask("say/posted=null/around=0/chance=0.41")
        ask("clock/01122010")
        open(all)
        show("15-chance-41-clear", "41 percent")
        ask("say/posted=[0+1+20]/around=8")
        ask("clock/01122035")
        open(all)
        show("19-closed-tomorrow-clear", "Closed tomorrow")
        dress("Default")
        // The school with the long name in a city, then in the largest type.
        ask("say/posted=null/around=0/chance=0.97")
        ask("clock/01132010")
        open([LooksProof.city, LooksProof.town, LooksProof.sea], 20)
        show("16-long-name-97", "Northwest")
        ask("ui/content_size/accessibility-extra-extra-extra-large")
        open([LooksProof.city, LooksProof.town, LooksProof.sea])
        show("17-long-name-97-largest", "Northwest")
        ask("say/posted=[1+1+20]/around=5")
        ask("clock/01132035")
        open([LooksProof.city, LooksProof.town, LooksProof.sea])
        show("18-long-name-delayed-largest", "Delayed")
        ask("ui/content_size/large")
    }

    /// On the iPad, the app as it was before there were looks: its night map, of the school by the sea.
    func testBefore() throws {
        ask("say/up=true/posted=null/chance=0.41/points=true")
        open([LooksProof.town, LooksProof.sea], 60)
        print("PROOF before: \(add("night", "Medium", on: 2))")
        // The icons stop shaking.
        XCUIDevice.shared.press(.home)
        sleep(2)
        go(2)
        edit(ours().first, "before", [("School", "Home school", "Lakeside")])
        go(2)
        shot("before")
        tree("before")
    }

    /// The same iPad with the new app put over it: that widget first, untouched, and then the two new looks beside it.
    func testTheIPad() throws {
        go(2)
        sleep(15)
        shot("after-untouched")
        ask("say/up=true/posted=null/chance=0.41/points=true")
        open([LooksProof.town, LooksProof.sea], 60)
        show("after", "Lakeside")
        edit(widget("night", on: 2, wide: true), "after", [("Look", "Night map", "Night map")])
        for (look, size, page) in [("hill", "Large", 2), ("beams", "Large", 3), ("beams", "Medium", 3), ("hill", "Medium", 3), ("beams", "Small", 4), ("hill", "Small", 4)] {
            print("PROOF iPad \(look) \(size): \(add(look, size, on: page))")
        }
        open([LooksProof.town, LooksProof.sea], 110)
        show("ipad-chance-41", "41 percent")
        ask("say/posted=[0+0+8]/around=7")
        ask("clock/01120550")
        open([LooksProof.town, LooksProof.sea])
        show("ipad-closed-today", "Closed today")
    }
}
