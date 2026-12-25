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

    /// A button of Messages', and where it stands on this phone's screen for when the list of elements does not have it.
    private func tapAt(_ x: Double, _ y: Double, _ what: String) {
        messages.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)).tap()
        print("PROOF tapped by its place: \(what)")
    }

    private func isSent() -> Bool {
        firstOf([messages.staticTexts["Delivered"], messages.staticTexts["Sent"]], 3) != nil || !messages.buttons["sendButton"].exists
    }

    private func send() {
        for turn in 1...4 {
            if turn % 2 == 1 {
                tap("send", [messages.buttons["sendButton"], messages.buttons["Send"]], 25)
            } else {
                tapAt(0.894, 0.517, "send")
            }
            sleep(4)
            if isSent() { return }
        }
        print("PROOF not sent")
    }

    /// The chat by itself, with no part of an app open under it.
    private func closeOurs() {
        messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.578)).press(forDuration: 0.1, thenDragTo: messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
        sleep(3)
        if messages.buttons["insert-live"].exists { afresh("564-8583") }
    }

    private func afresh(_ name: String) {
        messages.terminate()
        sleep(2)
        messages.activate()
        sleep(5)
        openChat(name)
    }

    /// The middle of the sent card.
    private func tapTheCard() {
        messages.coordinate(withNormalizedOffset: CGVector(dx: 0.66, dy: 0.3)).tap()
    }

    /// One message, sent once. First what Messages does by itself: the sent bubble says to tap it, and it is tapped. Then the
    /// one step the simulator leaves out is made by the test (`tell`: the bubble hears which message it is), and the same sent
    /// bubble is photographed as the served files change: 41, 53, 64, closed, and the closing taken back.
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
        sleep(3)
        ask("shot/text-0-sent")
        closeOurs()
        ask("shot/text-1-not-told")
        tapTheCard()
        sleep(8)
        dump("text-2-not-told-tapped")
        if firstOf(plus, 2) == nil { afresh("564-8583") }
        ask("tell/now")
        sleep(14)
        ask("shot/text-3-41")
        ask("stage/53")
        sleep(66)
        ask("shot/text-4-53")
        ask("stage/64")
        sleep(66)
        ask("shot/text-5-64")
        ask("stage/closed")
        sleep(72)
        ask("shot/text-6-closed")
        ask("ui/appearance/dark")
        sleep(3)
        ask("shot/text-7-closed-dark")
        ask("ui/appearance/light")
        ask("stage/41")
        sleep(68)
        ask("shot/text-8-taken-back")
        ask("ui/content_size/accessibility-extra-extra-extra-large")
        sleep(5)
        ask("shot/text-9-largest")
        afresh("564-8583")
        sleep(12)
        ask("shot/text-10-largest-opened-again")
        ask("ui/content_size/large")
        afresh("564-8583")
        sleep(12)
        dump("text-11-again")
        // The tap on the sent card: it opens the school in the app.
        tapTheCard()
        sleep(12)
        let app = XCUIApplication()
        print("PROOF tap on the sent card: the app is in front: \(app.state == .runningForeground)")
        ask("shot/text-12-tapped")
        afresh("555-1212")
        sleep(8)
        dump("text-13-received")
    }

    /// The same chat on a phone that does not have the app.
    func testYWithoutTheApp() throws {
        ask("without/now")
        sleep(4)
        messages.terminate()
        sleep(1)
        messages.activate()
        sleep(5)
        openChat("564-8583")
        sleep(6)
        dump("without-1-the-sender")
        back()
        ask("shot/without-2-the-chats")
        openChat("555-1212")
        sleep(6)
        dump("without-3-received")
        // An answer, so that the sender is somebody known, as a friend is.
        tap("field", [messages.textFields["messageBodyField"], messages.textViews["messageBodyField"], messages.textFields.firstMatch, messages.textViews.firstMatch])
        sleep(2)
        messages.typeText("ok")
        tap("send", [messages.buttons["sendButton"], messages.buttons["Send"]], 8)
        sleep(4)
        afresh("555-1212")
        sleep(6)
        ask("shot/without-4-received-answered")
    }

    /// The app's page with its button, and the app opened at a school by the address a tap on a card hands iOS. The
    /// simulator says it cannot send messages, so the copy under test passes over that one question; the button is not
    /// tapped. The phone's own school is another than the card's.
    func testATheAppsButton() throws {
        ask("stage/64")
        let app = XCUIApplication()
        app.launchArguments = ["-schools", "(\"000000000002\")"]
        app.launch()
        sleep(18)
        print("PROOF ---- app\n\(app.debugDescription)")
        ask("shot/app-1-button")
        app.terminate()
        app.launchArguments = []
        app.launch()
        sleep(12)
        ask("shot/app-2-own-school")
        ask("opens/0")
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        if board.buttons["Open"].waitForExistence(timeout: 4) { board.buttons["Open"].tap() }
        sleep(10)
        ask("shot/app-3-opened-at-the-cards-school")
        print("PROOF ---- opened\n\(app.debugDescription)")
    }
}
