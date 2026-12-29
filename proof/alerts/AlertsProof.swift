import XCTest

/// Alerts and the storm card on a simulator: every state photographed, by the picture tour's own launches, and the switch turned
/// on for real against a server on this Mac.
final class AlertsProof: XCTestCase {
    private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let app = XCUIApplication()
    private let isSmall = ProcessInfo.processInfo.environment["PART"] == "small"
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
            if path.hasPrefix("said") { XCTAssertEqual((answer as? HTTPURLResponse)?.statusCode, 200, "the server heard what it should: \(path)") }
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
        // Nobody was asked for an age before, whatever a step before this one kept.
        app.launchArguments = ["-tour.name", "ui-" + name, "-age13", "unasked"] + words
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

    private func thing(_ start: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    /// Opens the "?" and closes it again by a tap beside it.
    private func more(_ name: String) {
        let button = app.buttons["More about alerts"].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 10), "the ? of \(name)")
        guard button.exists else { return }
        button.tap()
        sleep(2)
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'We keep an address for your iPhone'")).firstMatch.exists, "says the whole of it, \(name)")
        shot(name)
    }

    // The switch --------------------------------------------------------------------------------------

    func testTheSwitch() {
        for look in ["light", "dark"] {
            for state in isSmall ? ["off", "on"] : ["off", "asking", "on", "blocked", "cannot", "young"] {
                tour("settings-\(state)-\(look)", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", look, "-tour.alerts", state])
                if state == "on" {
                    scroll(to: "Closings and delays")
                    shot("settings-on-top-\(look)")
                    scroll(to: "Turn off alerts")
                } else {
                    scroll(to: "Alerts")
                    app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.7)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5)))
                }
                sleep(1)
                shot("settings-\(state)-\(look)")
                if state == "off" { more("settings-more-\(look)") }
            }
        }
        tour("on-more", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", "light", "-tour.alerts", "on"])
        scroll(to: "Closings and delays")
        more("settings-on-more")
        let offers = [("off", "tour-chance-no-delay", "light"), ("off", "tour-chance-no-delay", "dark"), ("off", "tour-closed", "light"), ("cannot", "tour-chance-no-delay", "light")]
        for (state, page, look) in isSmall ? Array(offers.prefix(1)) : offers {
            let name = "offer-\(state)-\(page.dropFirst(5))-\(look)"
            tour(name, ["-tour.screen", "myschool", "-tour.fixture", page, "-tour.read", "live", "-tour.appearance", look, "-tour.alerts", state])
            scroll(to: "Not now")
            sleep(1)
            shot(name)
            if name == "offer-off-chance-no-delay-light" { more("offer-more") }
        }
        tour("menu", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", "light", "-tour.alerts", "on"])
        scroll(to: "Send at")
        let menu = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Send at'")).firstMatch
        XCTAssertTrue(menu.exists, "the menu of times")
        if menu.exists { menu.tap(); sleep(1); shot("settings-menu") }
    }

    /// The app's own question of age, which every launch of the picture tour asks in place of iOS's.
    private func age(_ name: String, _ look: String) {
        tour("age-\(name)", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", look, "-tour.alerts", "off"])
        turnOn()
        XCTAssertTrue(app.pickerWheels.firstMatch.waitForExistence(timeout: 20), "the app's own question of age, \(name)")
        sleep(1)
        shot("age-\(name)")
        if name != "large" {
            let notNow = app.buttons["Not now"].firstMatch
            XCTAssertTrue(notNow.exists && notNow.frame.maxY <= app.frame.maxY, "the whole of Not now is on the screen, \(name): \(notNow.frame) in \(app.frame)")
        }
        pick("1990")
        shot("age-\(name)-picked")
    }

    private func turnOn() {
        scroll(to: "Turn on alerts")
        app.buttons["Turn on alerts"].firstMatch.tap()
    }

    private func pick(_ year: String) {
        let wheels = app.pickerWheels
        guard wheels.firstMatch.exists else { return }
        let month = wheels.element(boundBy: 0)
        let years = wheels.element(boundBy: 1)
        // The wheels come with a sheet that slides up over the map: they are turned once they stand still.
        var last = CGRect.zero
        for _ in 0..<20 {
            let now = month.frame
            if now == last && !now.isEmpty { break }
            last = now
            sleep(1)
        }
        say("the wheels stand at \(last), say \(String(describing: month.value)) and \(String(describing: years.value)), can be touched: \(month.isHittable)")
        // Each wheel opens on a row of its own over the first month and over the newest year, which names what it is.
        let months = ["Month", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
        let newest = Calendar(identifier: .gregorian).component(.year, from: Date())
        roll(month, to: "March") { said in months.firstIndex(of: said) }
        roll(years, to: year) { said in said == "Year" ? -newest - 1 : Int(said).map { -$0 } }
        say("after a finger they say \(String(describing: month.value)) and \(String(describing: years.value))")
        sleep(1)
    }

    /// A wheel turned as a finger turns it, three rows at most at a time, until it says what is wanted. (XCTest's own way asks for all of a
    /// wheel's rows first, and twice on My School got none: run 52476355972.) A wheel that a finger does not turn is a failure; XCTest's own
    /// way is then taken all the same, so that the rest of the test is still seen.
    private func roll(_ wheel: XCUIElement, to wanted: String, _ place: (String) -> Int?) {
        var way: [String] = []
        for _ in 0..<40 {
            let said = wheel.value as? String ?? "nothing"
            way.append(said)
            guard let now = place(said), let goal = place(wanted) else { break }
            if now == goal {
                say("a finger turned the wheel: \(way.joined(separator: ", "))")
                return
            }
            let rows = max(-3, min(3, goal - now))
            let from = wheel.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -32 * Double(rows))), withVelocity: .slow, thenHoldForDuration: 0.3)
            usleep(500_000)
        }
        XCTFail("a finger did not turn the wheel to \(wanted): \(way.joined(separator: ", "))")
        wheel.adjust(toPickerWheelValue: wanted)
    }

    func testTheAge() {
        age("light", "light")
        age("dark", "dark")
    }

    func testLarge() {
        age("large", "light")
        for state in ["off", "on"] {
            tour("large-\(state)", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", "light", "-tour.alerts", state])
            scroll(to: state == "on" ? "Chance alerts" : "We keep")
            sleep(1)
            shot("large-\(state)")
            if state == "off" { more("large-more") }
            if state == "on" { scroll(to: "Storm mornings"); sleep(1); shot("large-on-2"); scroll(to: "Turn off alerts"); sleep(1); shot("large-on-3") }
        }
        tour("large-offer", ["-tour.screen", "myschool", "-tour.fixture", "tour-chance-no-delay", "-tour.read", "live", "-tour.appearance", "light", "-tour.alerts", "off"])
        scroll(to: "We keep")
        sleep(1)
        shot("large-offer")
    }

    // The answer about age, by a stand-in for iOS (Tour/TourAge.swift) ----------------------------------

    func testTheStandInsForThePhonesAnswer() {
        for (tool, comes, stays) in [("never", 6.0, true), ("closed", 0.0, true), ("young", 6.0, false), ("old", 6.0, true)] {
            tour("tool-\(tool)", ["-tour.screen", "settings", "-tour.schools", "two", "-tour.appearance", "light", "-tour.alerts", "off", "-tour.age", tool])
            turnOn()
            let tapped = Date()
            let wheel = app.pickerWheels.firstMatch
            XCTAssertTrue(wheel.waitForExistence(timeout: 30), "\(tool): the app asks itself")
            let after = Date().timeIntervalSince(tapped)
            say("stand-in \(tool): the app asked \(Int(after)) s after the tap")
            XCTAssertGreaterThan(after, comes - 1.5, "\(tool): not before that")
            sleep(12)
            XCTAssertEqual(wheel.exists, stays, "\(tool): \(stays ? "its question stays" : "its question is closed by iOS's own answer")")
            shot("tool-\(tool)")
        }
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
        for state in ["chance", "closed", "delayed", "early", "none", "stale"] {
            card(state, state)
        }
        end()
    }

    /// One morning: the card starts, turns into closed and goes, on the Lock Screen and with the app not in front.
    func testTheMorning() {
        // iOS asks once whether the app may show cards; the first is for that.
        card("chance", "first")
        tour("storm-morning", ["-tour.screen", "settings", "-tour.storm", "morning"], 5)
        side()
        XCUIDevice.shared.press(.home)
        let chance = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS '88 percent chance of no school'")).firstMatch
        let closed = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Lincoln High' AND label CONTAINS 'Closed today'")).firstMatch
        let isStarted = chance.waitForExistence(timeout: 6)
        shot("morning-1-start")
        let isChanged = closed.waitForExistence(timeout: 30)
        shot("morning-2-closed")
        let hasGone = closed.waitForNonExistence(timeout: 90)
        shot("morning-3-gone")
        say("one morning: started \(isStarted), changed \(isChanged), gone \(hasGone)")
        XCTAssertTrue(isStarted && isChanged && hasGone, "the card starts, changes and goes")
        unlock()
        // The sender's own three pushes, handed over by simctl: whether a simulator takes them is only said.
        ask("stop")
        ask("storm-start")
        side()
        XCUIDevice.shared.press(.home)
        say("a card started by simctl's push: \(chance.waitForExistence(timeout: 10))")
        shot("push-1-start")
        ask("storm-update")
        say("changed by simctl's push: \(closed.waitForExistence(timeout: 10))")
        shot("push-2-update")
        ask("storm-end")
        sleep(3)
        shot("push-3-end")
        unlock()
    }

    func testTheCardLarge() {
        card("chance", "largest-chance")
        card("delayed", "largest-delayed")
        end()
    }

    func testTheCardDark() {
        card("chance", "dark-chance")
        card("closed", "dark-closed")
        end()
    }

    func testTheIsland() {
        for state in ["chance", "closed", "none"] {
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

    private func banner() -> XCUIElement {
        board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Buses run snow routes'")).firstMatch
    }

    func testTheNotice() {
        // The first is for iOS's own question: its notice comes and goes while that is answered.
        tour("notice-leave", ["-tour.screen", "settings", "-tour.notice", "plain"], 2)
        allow()
        sleep(15)
        for (kind, name) in [("plain", "Lincoln High")] {
            tour("notice-\(kind)", ["-tour.screen", "settings", "-tour.notice", kind], 2)
            XCUIDevice.shared.press(.home)
            let own = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Buses run snow routes' AND label CONTAINS %@", name)).firstMatch
            XCTAssertTrue(own.waitForExistence(timeout: 30), "the alert, \(kind)")
            sleep(1)
            shot("notice-\(kind)")
            say("the alert \(kind): \(own.exists ? own.label : "none"), pictures in it \(own.exists ? own.descendants(matching: .image).count : -1)")
            // Held, it opens, with its picture large.
            if own.exists {
                own.press(forDuration: 1.2)
                sleep(3)
                shot("notice-\(kind)-held")
                say("held, \(kind): pictures on the screen \(board.images.count)")
                print("PROOF tree " + board.debugDescription.replacingOccurrences(of: "\n", with: " / ").suffix(7000))
                board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95)).tap()
                sleep(1)
                XCUIDevice.shared.press(.home)
            }
            sleep(6)
        }
        // On the Lock Screen, all of them.
        lock()
        shot("notice-lock")
        unlock()
        tour("notice-after", ["-tour.screen", "settings", "-tour.notice", "plain"], 3)
    }

    // The pages, scrolled as a person scrolls them -----------------------------------------------------

    /// The two tiles are equally high at every size of the text, also where one has more lines than the other.
    func testTheTiles() {
        tour("tiles", ["-tour.screen", "callit", "-tour.callit", "picked"])
        let tiles = ["Closed", "Open"].map { side in app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", side)).firstMatch }
        XCTAssertTrue(tiles[0].exists && tiles[1].exists, "the two tiles")
        say("the tiles: \(tiles.map { $0.frame })")
        XCTAssertEqual(tiles[0].frame.height, tiles[1].frame.height, accuracy: 0.6, "equally high")
        shot("tiles")
    }

    private func pages(_ look: String) {
        let all: [(String, [String])] = [
            ("myschool", ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-next", "-tour.schools", "two"]),
            ("chance", ["-tour.screen", "myschool", "-tour.fixture", "tour-now-chance", "-tour.read", "live"]),
            ("why", ["-tour.screen", "myschool", "-tour.fixture", "tour-now-chance", "-tour.read", "live", "-tour.why", "rows"]),
            ("callit", ["-tour.screen", "callit", "-tour.callit", "sure", "-tour.friends", "looked"]),
            ("settings", ["-tour.screen", "settings", "-tour.schools", "two"]),
        ]
        for (name, words) in all {
            tour("page-\(name)", words + ["-tour.appearance", look])
            for step in 0..<4 {
                shot("page-\(name)-\(look)-\(step)")
                app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.8))
                    .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: step == 0 ? 0.65 : 0.4)), withVelocity: .slow, thenHoldForDuration: 0.1)
                sleep(1)
            }
        }
    }

    func testThePages() { pages("light") }
    func testThePagesDark() { pages("dark") }

    private enum Way: String { case old, young, no }

    func testSettingsOld() { turnItOn("settings", .old) }
    func testSettingsYoung() { turnItOn("settings", .young) }
    func testSettingsNo() { turnItOn("settings", .no) }
    func testMySchoolOld() { turnItOn("school", .old) }
    func testMySchoolYoung() { turnItOn("school", .young) }
    func testMySchoolNo() { turnItOn("school", .no) }

    /// The switch, turned on by hand on a phone that never had the app, with the server on this Mac.
    private func turnItOn(_ place: String, _ way: Way) {
        let name = "\(place)-\(way.rawValue)"
        ask("fresh")
        app.launchArguments = ["-schools", "(\"000000000002\")", "-schools.said", "{\"000000000002\"=(\"Maple Street School\",\"Wrenwood, GA\");}"]
        app.launch()
        XCTAssertTrue(app.tabBars.buttons["Settings"].firstMatch.waitForExistence(timeout: 30))
        if place == "settings" {
            app.tabBars.buttons["Settings"].firstMatch.tap()
        }
        XCTAssertTrue(app.buttons["Turn on alerts"].firstMatch.waitForExistence(timeout: 30), "\(name): it is offered")
        turnOn()
        let tapped = Date()
        sleep(1)
        shot("\(name)-1-waits")
        let isAsked = app.pickerWheels.firstMatch.waitForExistence(timeout: 60)
        say("\(name): the question of age \(isAsked ? "came" : "did NOT come") \(Int(Date().timeIntervalSince(tapped))) s after the tap")
        XCTAssertTrue(isAsked, "\(name): the question of age")
        guard isAsked else { print(app.debugDescription.prefix(6000)); return }
        pick(way == .young ? "2020" : "1990")
        shot("\(name)-2-age")
        app.buttons["Next"].firstMatch.tap()
        if way == .young {
            sleep(4)
            XCTAssertFalse(board.buttons["Allow"].exists, "\(name): iOS asks nothing")
        } else {
            let answer = board.buttons.matching(NSPredicate(format: "label == %@ OR label == %@", way == .old ? "Allow" : "Don\u{2019}t Allow", way == .old ? "Allow" : "Don't Allow")).firstMatch
            XCTAssertTrue(answer.waitForExistence(timeout: 20), "\(name): iOS asks whether alerts may be shown")
            shot("\(name)-3-asks")
            if answer.exists { answer.tap() }
        }
        let line = thing(way == .young ? "Alerts are for people 13" : "Off in iPhone Settings")
        if way == .old {
            // Until the server has the phone.
            let on = thing("Closings and delays")
            if place == "school" {
                let gone = app.buttons["Turn on alerts"].firstMatch.waitForNonExistence(timeout: 40)
                XCTAssertTrue(gone, "\(name): it is offered no more")
                shot("\(name)-4-after")
                app.tabBars.buttons["Settings"].firstMatch.tap()
            }
            XCTAssertTrue(on.waitForExistence(timeout: 40), "\(name): alerts are on, with what can be chosen")
        } else {
            XCTAssertTrue(line.waitForExistence(timeout: 20), "\(name): why not is said")
            XCTAssertFalse(app.buttons["Turn on alerts"].exists, "\(name): and it is not offered")
        }
        sleep(1)
        shot("\(name)-5-after")
        ask(way == .old ? "said-new" : "said-nothing")
        if way == .old, place == "settings" { alerts() }
    }

    /// Alerts as the server's sender writes one, handed over by simctl, first without a picture and then with one.
    private func alerts() {
        for kind in ["plain", "picture"] {
            XCUIDevice.shared.press(.home)
            sleep(2)
            if kind == "picture" { ask("picture") }
            ask("push")
            let there = banner().waitForExistence(timeout: 15)
            XCTAssertTrue(there, "the server's alert, \(kind)")
            shot("alert-\(kind)")
            if kind == "plain", there {
                banner().tap()
                XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "a tap opens the app")
                sleep(4)
                XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Maple Street School'")).firstMatch.exists, "at its school")
                shot("alert-opened")
            } else {
                sleep(8)
            }
        }
        app.activate()
        sleep(1)
        ask("push")
        XCTAssertTrue(banner().waitForExistence(timeout: 10), "it shows with the app open too")
        shot("alert-in-front")
        sleep(6)
        // The alert's tap may have left the school's page open.
        if app.buttons["Close"].firstMatch.exists { app.buttons["Close"].firstMatch.tap(); sleep(1) }
        app.tabBars.buttons["Settings"].firstMatch.tap()
        sleep(1)
        scroll(to: "Turn off alerts")
        app.buttons["Turn off alerts"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Turn on alerts"].firstMatch.waitForExistence(timeout: 20), "off again")
        sleep(3)
        shot("settings-old-6-off")
        ask("said-gone")
    }
}
