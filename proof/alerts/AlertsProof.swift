import XCTest

/// Alerts and the storm card on a simulator: every state photographed, by the picture tour's own launches, and the switch turned
/// on for real against a server on this Mac. A step that does not come off is said ("PROOF not ...").
final class AlertsProof: XCTestCase {
    private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let app = XCUIApplication()
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")

    override func setUp() {
        continueAfterFailure = true
    }

    private func say(_ words: String) {
        print("PROOF " + words)
    }

    private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent(name + ".png"))
    }

    private func ask(_ path: String) {
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: URL(string: "http://127.0.0.1:8124/" + path)!) { body, answer, error in
            print("PROOF asked \(path): \((answer as? HTTPURLResponse)?.statusCode ?? 0) \(String(decoding: body ?? Data(), as: UTF8.self)) \(error.map { String(describing: $0) } ?? "")")
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 90)
    }

    /// The simulator's side button. It has no public name.
    private func side() {
        let button = NSSelectorFromString("pressLockButton")
        if XCUIDevice.shared.responds(to: button) {
            XCUIDevice.shared.perform(button)
        } else {
            say("not locked: there is no side button")
        }
        sleep(2)
    }

    private func lock() {
        side()
        XCUIDevice.shared.press(.home)
        sleep(2)
    }

    private func unlock() {
        XCUIDevice.shared.press(.home)
        sleep(1)
        board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)).press(forDuration: 0.05, thenDragTo: board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)))
        sleep(2)
    }

    private func allow() {
        for name in ["Allow", "Always Allow"] {
            let button = board.buttons[name].firstMatch
            if button.waitForExistence(timeout: 3) {
                button.tap()
                say("tapped \(name)")
                sleep(1)
            }
        }
    }

    private func tour(_ name: String, _ words: [String], _ seconds: UInt32 = 3) {
        // By simctl: a busy Mac may leave the test's own word to end it without an answer.
        ask("stop")
        app.launchArguments = ["-tour.name", "ui-" + name] + words
        app.launch()
        sleep(seconds)
    }

    /// Drags the page up, slowly and with a stop at the end, until the words stand clear of the tab bar.
    private func scroll(to words: String) {
        let there = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", words)).firstMatch
        for _ in 0..<24 where !(there.exists && there.frame.maxY < app.frame.maxY - 120) {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.7))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5)), withVelocity: .slow, thenHoldForDuration: 0.1)
        }
        if !there.exists { say("not found: \(words)") }
    }

    // The switch --------------------------------------------------------------------------------------

    func testTheSwitch() {
        for look in ["light", "dark"] {
            for state in ["off", "asking", "on", "blocked", "cannot", "young"] {
                tour("settings-\(state)-\(look)", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", look, "-tour.alerts", state])
                if state == "on" {
                    scroll(to: "Closings and delays")
                    shot("settings-on-top-\(look)")
                    scroll(to: "Turn off alerts")
                } else {
                    scroll(to: "Alerts")
                    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)))
                }
                sleep(1)
                shot("settings-\(state)-\(look)")
            }
        }
        for (state, page, look) in [("off", "tour-chance-no-delay", "light"), ("off", "tour-chance-no-delay", "dark"), ("off", "tour-closed", "light"), ("cannot", "tour-chance-no-delay", "light"), ("asking", "tour-closed", "light")] {
            let name = "offer-\(state)-\(page.dropFirst(5))-\(look)"
            tour(name, ["-tour.screen", "myschool", "-tour.fixture", page, "-tour.read", "live", "-tour.appearance", look, "-tour.alerts", state])
            scroll(to: "Not now")
            sleep(1)
            shot(name)
        }
        tour("menu", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", "light", "-tour.alerts", "on"])
        scroll(to: "Send at")
        let menu = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Send at'")).firstMatch
        if menu.exists { menu.tap(); sleep(1); shot("settings-menu") } else { say("not there: the menu"); shot("settings-menu"); print(app.debugDescription) }
    }

    /// The app's own question of age, which every launch of the picture tour asks in place of iOS's.
    private func age(_ name: String, _ look: String) {
        tour("age-\(name)", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", look, "-tour.alerts", "off"])
        scroll(to: "We keep")
        app.buttons["Turn on alerts"].firstMatch.tap()
        let there = app.pickerWheels.firstMatch.waitForExistence(timeout: 10)
        say("the app's own question of age, \(name): \(there ? "there" : "NOT there")")
        sleep(1)
        shot("age-\(name)")
        if there {
            pick()
            shot("age-\(name)-picked")
        }
    }

    private func pick() {
        let wheels = app.pickerWheels
        wheels.element(boundBy: 0).adjust(toPickerWheelValue: "March")
        wheels.element(boundBy: 1).adjust(toPickerWheelValue: "1990")
        sleep(1)
    }

    func testTheAge() {
        age("light", "light")
        age("dark", "dark")
    }

    func testTheSwitchLarge() {
        age("large", "light")
        for state in ["off", "on"] {
            tour("large-\(state)", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", "light", "-tour.alerts", state])
            scroll(to: state == "on" ? "Chance alerts" : "We keep")
            sleep(1)
            shot("large-\(state)")
            if state == "on" { scroll(to: "Quiet hours end"); sleep(1); shot("large-on-2"); scroll(to: "Turn off alerts"); sleep(1); shot("large-on-3") }
        }
        card("chance", "largest-chance")
        card("delayed", "largest-delayed")
        end()
    }

    // The storm card ----------------------------------------------------------------------------------

    /// Starts one and photographs the Lock Screen.
    private func card(_ state: String, _ name: String) {
        tour("storm-\(state)", ["-tour.screen", "settings", "-tour.storm", state], 5)
        lock()
        if state == "stale" { sleep(75) }
        allow()
        sleep(1)
        shot("lock-\(name)")
        unlock()
    }

    private func end() {
        tour("storm-gone", ["-tour.screen", "settings", "-tour.storm", "gone"], 4)
        ask("stop")
    }

    func testTheCard() {
        for state in ["chance", "low", "closed", "delayed", "remote", "early", "open", "none", "stale", "empty"] {
            card(state, state)
        }
        end()
    }

    func testTheCardDark() {
        card("chance", "dark-chance")
        card("closed", "dark-closed")
        end()
    }

    func testTheIsland() {
        for state in ["chance", "closed", "delayed", "none", "stale"] {
            tour("island-\(state)", ["-tour.screen", "settings", "-tour.storm", state], 5)
            XCUIDevice.shared.press(.home)
            sleep(state == "stale" ? 75 : 4)
            shot("island-\(state)")
            board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: 32)).press(forDuration: 1.2)
            sleep(2)
            shot("island-open-\(state)")
            XCUIDevice.shared.press(.home)
            sleep(1)
        }
        // A tap opens the school.
        tour("island-tap", ["-tour.screen", "settings", "-tour.storm", "chance"], 5)
        XCUIDevice.shared.press(.home)
        sleep(3)
        board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: 32)).tap()
        sleep(4)
        shot("island-tapped")
        say("a tap on the island: the app is \(app.state == .runningForeground ? "in front" : "not in front")")
        end()
    }

    // The alert ---------------------------------------------------------------------------------------

    func testTheNotice() {
        // The first is for iOS's own question: its notice comes and goes while that is answered.
        tour("notice-leave", ["-tour.screen", "settings", "-tour.notice", "plain"], 2)
        allow()
        for kind in ["plain", "picture"] {
            tour("notice-\(kind)", ["-tour.screen", "settings", "-tour.notice", kind], 2)
            XCUIDevice.shared.press(.home)
            sleep(1)
            let banner = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Buses run snow routes'")).firstMatch
            if !banner.waitForExistence(timeout: 25) { say("not seen: the banner, \(kind)") }
            shot("notice-\(kind)")
        }
    }

    /// The switch, turned on by hand, with the server on this Mac; then an alert as the server's sender writes one, handed over by simctl.
    func testTurningItOn() {
        app.launchArguments = ["-schools", "(\"000000000002\")", "-schools.said", "{\"000000000002\"=(\"Maple Street School\",\"Wrenwood, GA\");}"]
        app.launch()
        sleep(6)
        app.tabBars.buttons["Settings"].firstMatch.tap()
        sleep(1)
        scroll(to: "Turn on alerts")
        app.buttons["Turn on alerts"].firstMatch.tap()
        let tapped = Date()
        sleep(2)
        shot("flow-0-waits")
        let wheels = app.pickerWheels
        let isAsked = wheels.firstMatch.waitForExistence(timeout: 60)
        say("the question of age \(isAsked ? "came" : "did NOT come") \(Int(Date().timeIntervalSince(tapped))) s after the tap")
        shot("flow-1-age")
        if isAsked {
            pick()
            shot("flow-2-age-picked")
            app.buttons["Continue"].firstMatch.tap()
            sleep(2)
        } else {
            print(app.debugDescription.prefix(6000))
        }
        shot("flow-3-asks")
        allow()
        sleep(18)
        shot("flow-4-after")
        say("rows there after turning on: \(app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Closings and delays'")).firstMatch.exists)")
        ask("said")
        XCUIDevice.shared.press(.home)
        sleep(2)
        ask("push")
        let banner = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Buses run snow routes'")).firstMatch
        if banner.waitForExistence(timeout: 12) {
            shot("flow-5-alert")
            banner.tap()
            sleep(4)
            shot("flow-6-opened")
            say("the tapped alert opened: \(app.state == .runningForeground), the school there: \(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Maple Street School'")).firstMatch.exists)")
        } else {
            say("not seen: the alert simctl handed over")
            shot("flow-5-alert")
        }
        // While the app is open.
        app.activate()
        sleep(1)
        ask("push")
        sleep(3)
        shot("flow-7-in-front")
        app.tabBars.buttons["Settings"].firstMatch.tap()
        sleep(1)
        let off = app.buttons["Turn off alerts"].firstMatch
        if app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Closings and delays'")).firstMatch.exists || off.exists {
            scroll(to: "Turn off alerts")
            off.tap()
            sleep(3)
            shot("flow-8-off")
            ask("said")
        }
    }
}
