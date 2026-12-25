import XCTest

/// Drives the simulator's own Messages: puts the live card in a chat once, sends it, and photographs the same bubble as
/// the served files change, on both sides.
final class CardProof: XCTestCase {
    private let messages = XCUIApplication(bundleIdentifier: "com.apple.MobileSMS")

    override func setUp() {
        continueAfterFailure = true
    }

    private func ask(_ path: String) {
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: URL(string: "http://127.0.0.1:8123/" + path)!) { _, _, error in
            if let error { print("PROOF ask \(path): \(error)") }
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 90)
    }

    private func dump(_ name: String) {
        print("PROOF ---- \(name)\n\(messages.debugDescription)\nPROOF ---- end \(name)")
        ask("shot/\(name)")
    }

    private func firstOf(_ elements: [XCUIElement], _ seconds: TimeInterval = 5) -> XCUIElement? {
        let until = ProcessInfo.processInfo.systemUptime + seconds
        repeat {
            if let found = elements.first(where: { $0.exists }) { return found }
            usleep(300_000)
        } while ProcessInfo.processInfo.systemUptime < until
        return nil
    }

    @discardableResult private func tap(_ what: String, _ elements: [XCUIElement], _ seconds: TimeInterval = 6) -> Bool {
        guard let found = firstOf(elements, seconds) else {
            print("PROOF not found: \(what)")
            return false
        }
        if found.isHittable { found.tap() } else { found.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        print("PROOF tapped: \(what)")
        return true
    }

    private func openChat(_ name: String) {
        let named = NSPredicate(format: "label CONTAINS[c] %@", name)
        tap(name, [messages.cells.matching(named).firstMatch, messages.staticTexts.matching(named).firstMatch, messages.buttons.matching(named).firstMatch])
        sleep(2)
    }

    private func back() {
        tap("back", [messages.navigationBars.buttons["BackButton"], messages.buttons["BackButton"], messages.navigationBars.buttons.element(boundBy: 0)])
        sleep(2)
    }

    private func openOurs() {
        tap("plus", [messages.buttons["add"], messages.buttons["Add"], messages.buttons["plusButton"], messages.buttons["Apps"], messages.buttons["entryViewPlusButton"]])
        sleep(2)
        dump("probe-plus")
        let ours = NSPredicate(format: "label BEGINSWITH 'Snowlight'")
        if firstOf([messages.descendants(matching: .any).matching(ours).firstMatch], 3) == nil {
            tap("more", [messages.buttons["More"], messages.cells["More"], messages.staticTexts["More"]])
            sleep(1)
            messages.swipeUp()
            sleep(1)
            dump("probe-more")
        }
        tap("Snowlight", [messages.buttons.matching(ours).firstMatch, messages.cells.matching(ours).firstMatch, messages.descendants(matching: .any).matching(ours).firstMatch])
        sleep(6)
        dump("probe-ours")
    }

    private func send() {
        sleep(2)
        dump("probe-staged")
        tap("send", [messages.buttons["sendButton"], messages.buttons["Send"], messages.buttons["send"]])
        sleep(3)
    }

    /// Why a bubble stays empty: one message sent plainly, one with a session, both sides looked at.
    func testWhy() throws {
        ask("stage/41")
        messages.activate()
        if !messages.wait(for: .runningForeground, timeout: 60) { messages.activate() }
        sleep(4)
        for label in ["Continue", "OK", "Not Now", "Allow", "Get Started", "Done"] {
            if messages.buttons[label].exists { tap(label, [messages.buttons[label]], 1); sleep(1) }
        }
        openChat("564-8583")
        openOurs()
        for (at, how) in ["insert-live", "insert-nopicture", "insert-bare"].enumerated() {
            tap(how, [messages.buttons[how]], 25)
            sleep(5)
            send()
            sleep(9)
            ask("shot/why-\(at + 1)-\(how)")
        }
        back()
        openChat("555-1212")
        sleep(12)
        dump("why-4-received")
    }

    /// Opens what was sent: the card over the chat, which changes there by itself.
    func testTheOpenedCardChanges() throws {
        ask("stage/41")
        messages.activate()
        sleep(3)
        if !messages.cells.firstMatch.exists { openChat("555-1212") }
        sleep(8)
        ask("shot/open-1-bubble")
        for (at, down) in [0.55, 0.7, 0.4].enumerated() {
            messages.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: down)).tap()
            sleep(6)
            dump("open-2-tapped-\(at)")
            if messages.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS '41%'")).firstMatch.exists { break }
        }
        for stage in ["53", "64", "closed"] {
            ask("stage/" + stage)
            sleep(74)
            ask("shot/open-3-" + stage)
        }
        dump("open-4-end")
    }

    func testTheSameBubbleChanges() throws {
        ask("stage/41")
        messages.activate()
        if !messages.wait(for: .runningForeground, timeout: 60) { messages.activate() }
        sleep(4)
        for label in ["Continue", "OK", "Not Now", "Allow", "Get Started", "Done"] {
            if messages.buttons[label].exists { tap(label, [messages.buttons[label]], 1); sleep(1) }
        }
        dump("probe-list")
        openChat("564-8583")
        dump("probe-chat")
        openOurs()
        guard tap("insert", [messages.buttons[ProcessInfo.processInfo.environment["HOW"] ?? "insert-live"], messages.buttons["insert-live"]], 25) else {
            dump("probe-no-button")
            return XCTFail("the button is not there")
        }
        send()
        ask("shot/text-1-sent-41")
        dump("probe-sent")
        ask("stage/53")
        sleep(75)
        ask("shot/text-2-sent-53")
        back()
        openChat("555-1212")
        sleep(8)
        dump("probe-received")
        ask("shot/text-3-received-53")
        ask("stage/64")
        sleep(75)
        ask("shot/text-4-received-64")
        ask("stage/closed")
        sleep(76)
        ask("shot/text-5-received-closed")
        back()
        openChat("564-8583")
        sleep(6)
        ask("shot/text-6-sent-closed")
        ask("ui/appearance/dark")
        sleep(4)
        ask("shot/text-7-sent-closed-dark")
        // Taken back: the ring falls to the chance there is.
        ask("stage/64")
        sleep(75)
        ask("shot/text-8-taken-back-dark")
        ask("ui/appearance/light")
        dump("probe-end")
        ask("ui/content_size/accessibility-extra-large")
        sleep(3)
        back()
        openChat("564-8583")
        sleep(8)
        ask("shot/text-9-large")
        ask("ui/content_size/large")
        sleep(2)
        // The still picture, as a phone without the app has it.
        openOurs()
        if tap("still", [messages.buttons["insert-still"]], 25) {
            send()
            back()
            openChat("555-1212")
            sleep(5)
            ask("shot/text-10-still")
        }
        // A tap on the live card.
        let bubble = messages.cells.matching(NSPredicate(format: "label CONTAINS 'iMessage' OR label CONTAINS 'Snowlight'")).firstMatch
        if bubble.exists { bubble.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5)).tap() }
        sleep(5)
        dump("probe-tapped")
    }

    /// The app's page with its button. The simulator says it cannot send messages, so the copy under test passes over
    /// that one question; the button is not tapped.
    func testZTheAppsButton() throws {
        ask("stage/64")
        let app = XCUIApplication()
        app.launchArguments = ["-schools", "(\"000000000002\")"]
        app.launch()
        sleep(20)
        print("PROOF ---- app\n\(app.debugDescription)")
        ask("shot/app-my-school-64")
    }
}
