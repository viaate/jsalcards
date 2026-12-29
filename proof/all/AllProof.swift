import XCTest

/// A try, on one branch only: every tab and the friends' and alerts' screens of the joined app, pictured on one phone after the other by the
/// picture tour's own launches. The script that runs it (run.sh) takes the pictures, so that the iPhone Duo's outer screen is had too.
final class AllProof: XCTestCase {
    private let app = XCUIApplication()
    private let world = ProcessInfo.processInfo.environment
    private var out: URL { URL(fileURLWithPath: world["OUT"] ?? "/tmp/proof") }
    private var phone: String { world["MARK"] ?? "" }
    private var look: String { world["LOOK"] ?? "light" }
    private var isOpen: Bool { phone == "open" }

    override func setUp() {
        continueAfterFailure = true
    }

    private func say(_ words: String) {
        print("PROOF \(phone) \(look) " + words)
    }

    /// Asks the script for a picture, and waits until it is there.
    private func shot(_ name: String) {
        let want = out.appendingPathComponent("want/\(phone)-\(look)-\(name)")
        try? Data().write(to: want)
        for _ in 0..<150 where FileManager.default.fileExists(atPath: want.path) {
            Thread.sleep(forTimeInterval: 0.2)
        }
        if FileManager.default.fileExists(atPath: want.path) { say("NO PICTURE \(name)") }
    }

    @MainActor private func tour(_ name: String, _ words: [String]) {
        app.terminate()
        app.launchArguments = ["-tour.name", "ui-\(name)", "-age13", "unasked", "-tour.appearance", look] + words
            + (isOpen ? ["-tour.room", "open", "-tour.row", "shown"] : phone == "duo" ? ["-tour.outside", "beside"] : [])
        app.launch()
        _ = app.windows.firstMatch.waitForExistence(timeout: 90)
        sleep(4)
    }

    @MainActor private func thing(_ start: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    @MainActor private func button(_ start: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    @MainActor private func pull(_ from: Double, _ to: Double) {
        // In the open room, drawn small, the panel stands at the left of the screen's middle.
        let x = isOpen ? 0.12 : 0.03
        app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: from))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: to)), withVelocity: .slow, thenHoldForDuration: 0.1)
    }

    /// Drags the page up until the words stand clear of what is at the screen's foot.
    @MainActor private func scroll(to words: String) {
        let one = thing(words)
        let foot: CGFloat = phone == "duo" ? 24 : 110
        for _ in 0..<(isOpen ? 4 : 18) where !(one.exists && one.frame.maxY < app.frame.maxY - foot) {
            pull(0.72, 0.52)
        }
        sleep(1)
        if one.exists { say("\"\(words)\" stands at \(one.frame) of \(app.frame)") } else { say("NOT FOUND \"\(words)\"") }
    }

    /// The names of the tab bar's buttons and where they stand, and whether anything of the page stands over them.
    @MainActor private func bar(_ name: String) {
        let bar = app.tabBars.firstMatch
        say("\(name): the tab bar \(bar.exists ? "\(bar.frame) with \(bar.buttons.allElementsBoundByIndex.map { $0.label })" : "is not there")")
    }

    @MainActor func testMySchool() {
        tour("next", ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-next", "-tour.lights", "town"])
        shot("school-closed")
        bar("school-closed")
        let lower = button("Lower the panel")
        if lower.exists, !isOpen {
            lower.tap()
            sleep(3)
            shot("school-row")
        }
        for (state, page) in [("off", "tour-chance-no-delay"), ("cannot", "tour-chance-no-delay"), ("off", "tour-closed")] {
            tour("offer-\(state)", ["-tour.screen", "myschool", "-tour.fixture", page, "-tour.alerts", state] + (page == "tour-closed" ? [] : ["-tour.read", "live"]))
            let name = "offer-\(state)-\(page.dropFirst(5))"
            shot(name + "-top")
            scroll(to: "Not now")
            shot(name)
            if state == "off", page != "tour-closed" {
                let more = app.buttons["More about alerts"].firstMatch
                if more.exists, more.isHittable {
                    more.tap()
                    sleep(2)
                    shot(name + "-more")
                } else {
                    say("the ? of the offer: there \(more.exists)")
                }
            }
        }
        tour("saved", ["-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "storm", "-tour.schools", "storm", "-tour.stands", "list"])
        shot("map-saved")
        for every in ["1", "2", "5"] {
            tour("chance-\(every)", ["-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "chance", "-tour.few", every])
            sleep(2)
            shot("tomorrow-one-of-\(every)")
        }
    }

    @MainActor func testCallIt() {
        for (name, words) in [
            ("picked", ["-tour.callit", "picked"]),
            ("friends-unpicked", ["-tour.callit", "unpicked", "-tour.friends", "before"]),
            ("friends-before", ["-tour.callit", "sure", "-tour.friends", "before"]),
            ("friends-looked", ["-tour.callit", "sure", "-tour.friends", "looked"]),
            ("friends-ten", ["-tour.callit", "sure", "-tour.friends", "ten"]),
            ("friends-told", ["-tour.callit", "closed", "-tour.friends", "told"]),
            ("friends-ready", ["-tour.callit", "sure", "-tour.friends", "ready"]),
        ] {
            tour(name, ["-tour.screen", "callit"] + words)
            shot("callit-\(name)")
            if ["picked", "friends-looked"].contains(name) { bar("callit-\(name)") }
            if name.hasPrefix("friends"), name != "friends-ready" {
                scroll(to: "Leave the group")
                shot("callit-\(name)-low")
            }
        }
        for state in ["make", "join", "refused"] {
            tour(state, ["-tour.screen", "callit", "-tour.callit", "sure", "-tour.friends", state])
            shot("callit-friends-\(state)")
            typed("callit-friends-\(state)")
        }
    }

    /// The field for the name with the keyboard up: what is seen of the sheet then.
    @MainActor private func typed(_ name: String) {
        let field = app.descendants(matching: .any)
            .matching(NSPredicate(format: "(elementType == %d OR elementType == %d) AND label BEGINSWITH 'Nickname'", XCUIElement.ElementType.textField.rawValue, XCUIElement.ElementType.textView.rawValue)).firstMatch
        guard field.waitForExistence(timeout: 10) else {
            XCTFail("\(phone) \(look) \(name): there is no field that is called Nickname")
            return
        }
        say("\(name): the field \"\(field.label)\" with \"\(String(describing: field.value ?? "nothing"))\" at \(field.frame)")
        field.tap()
        let keys = app.keyboards.firstMatch
        let isUp = keys.waitForExistence(timeout: 10)
        sleep(2)
        app.typeText("Goalie 7")
        sleep(1)
        say("\(name): the keyboard is up \(isUp) from \(isUp ? keys.frame.minY : 0); the field at \(field.frame) holds \"\(String(describing: field.value ?? "nothing"))\"")
        if isUp, !isOpen {
            XCTAssertLessThanOrEqual(field.frame.maxY, keys.frame.minY, "\(phone) \(look) \(name): the field stands over the keyboard")
        }
        shot(name + "-typed")
    }

    @MainActor func testSettings() {
        tour("settings", ["-tour.screen", "settings", "-tour.schools", "two"])
        shot("settings")
        bar("settings")
        XCTAssertFalse(thing("Turn on alerts").exists, "no switch without alerts")
        for state in ["off", "asking", "on", "blocked", "cannot", "young"] {
            tour("settings-\(state)", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.alerts", state])
            scroll(to: ["off": "Turn on alerts", "asking": "Turn on alerts", "on": "Turn off alerts"][state] ?? "Alerts")
            if ["blocked", "cannot", "young"].contains(state) { pull(0.72, 0.56); sleep(1) }
            shot("settings-alerts-\(state)")
        }
        tour("settings-friends", ["-tour.screen", "settings", "-tour.friends", "before", "-tour.alerts", "on"])
        scroll(to: "Leave the group")
        shot("settings-friends")
        tour("rename", ["-tour.screen", "settings", "-tour.friends", "rename"])
        shot("settings-rename")
        typed("settings-rename")
    }

    @MainActor func testSearch() {
        tour("search", ["-tour.screen", "search", "-tour.schools", "storm", "-tour.recent", "shown"] + (isOpen ? ["-tour.lights", "storm"] : []))
        shot("search")
        bar("search")
        tour("pick", ["-tour.screen", "myschool", "-tour.pick", "found"] + (isOpen ? ["-tour.lights", "storm"] : []))
        shot("pick")
        tour("page", ["-tour.screen", "settings", "-tour.page", "tour-details"])
        shot("page-of-a-school")
    }
}
