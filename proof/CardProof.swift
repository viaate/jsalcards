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

    private func welcome() {
        for label in ["Continue", "OK", "Not Now", "Allow", "Get Started", "Done"] where messages.buttons[label].exists {
            tap(label, [messages.buttons[label]], 1)
            sleep(2)
        }
    }

    private var plus: [XCUIElement] {
        [messages.buttons["add"], messages.buttons["Add"], messages.buttons["plusButton"], messages.buttons["Apps"], messages.buttons["entryViewPlusButton"]]
    }

    /// A simulator's first taps can go nowhere, so the chat is asked for until it is there.
    private func openChat(_ name: String) {
        let named = NSPredicate(format: "label CONTAINS[c] %@", name)
        for _ in 1...5 {
            welcome()
            tap(name, [messages.cells.matching(named).firstMatch, messages.staticTexts.matching(named).firstMatch, messages.buttons.matching(named).firstMatch], 20)
            if firstOf(plus, 15) != nil { return }
        }
    }

    private func back() {
        tap("back", [messages.navigationBars.buttons["BackButton"], messages.buttons["BackButton"], messages.navigationBars.buttons.element(boundBy: 0)])
        sleep(2)
    }

    private func openOurs() {
        tap("plus", plus)
        sleep(2)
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
    }

    private func send() {
        sleep(2)
        tap("send", [messages.buttons["sendButton"], messages.buttons["Send"], messages.buttons["send"]])
        sleep(3)
    }

    private var isOpen: Bool {
        messages.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Maple Street'")).firstMatch.exists
    }

    /// One message, sent once. First what Messages does by itself: the bubble says to tap it, and the tap opens the card
    /// over the chat. Then the one step the simulator leaves out is made by the test (`tell`: the bubble hears which message
    /// it is), and the same bubble is photographed as the served files change.
    func testTheSameBubbleChanges() throws {
        ask("stage/41")
        messages.activate()
        if !messages.wait(for: .runningForeground, timeout: 60) { messages.activate() }
        sleep(4)
        openChat("564-8583")
        openOurs()
        guard tap("insert-live", [messages.buttons["insert-live"]], 40) else {
            dump("no-button")
            return XCTFail("the button is not there")
        }
        sleep(4)
        send()
        sleep(7)
        ask("shot/text-0-not-told")
        messages.coordinate(withNormalizedOffset: CGVector(dx: 0.66, dy: 0.32)).tap()
        sleep(9)
        dump("text-1-opened-41")
        print("PROOF open after the tap: \(isOpen)")
        ask("stage/53")
        sleep(68)
        ask("shot/text-2-opened-53")
        messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.085)).press(forDuration: 0.1, thenDragTo: messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
        sleep(4)
        ask("shot/text-3-after-the-tap")
        if firstOf(plus, 2) == nil {
            tap("close", [messages.buttons["Close"], messages.buttons["close"], messages.buttons["Done"]], 2)
            sleep(3)
        }
        if firstOf(plus, 2) == nil {
            messages.terminate()
            sleep(2)
            messages.activate()
            sleep(5)
            openChat("564-8583")
        }
        ask("shot/text-4-chat")
        ask("tell/now")
        sleep(12)
        ask("shot/text-5-sent-53")
        ask("stage/64")
        sleep(66)
        ask("shot/text-6-sent-64")
        ask("stage/closed")
        sleep(68)
        ask("shot/text-7-sent-closed")
        ask("ui/appearance/dark")
        sleep(3)
        ask("shot/text-8-sent-closed-dark")
        back()
        openChat("555-1212")
        sleep(10)
        ask("shot/text-9-received-closed-dark")
        ask("ui/appearance/light")
        sleep(3)
        ask("shot/text-10-received-closed")
        // Taken back: the ring falls to the chance there is.
        ask("stage/41")
        sleep(70)
        ask("shot/text-11-received-taken-back")
        ask("ui/content_size/accessibility-extra-large")
        sleep(6)
        ask("shot/text-12-large")
        dump("text-13-end")
        ask("ui/content_size/large")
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
