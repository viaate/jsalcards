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

    /// What the server reads off the screen itself: "is/sheet", "is/lit".
    private func says(_ path: String) -> Bool {
        var found = false
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: URL(string: "http://127.0.0.1:8123/" + path)!) { _, answer, _ in
            found = (answer as? HTTPURLResponse)?.statusCode == 200
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 90)
        print("PROOF ask \(path): \(found)")
        return found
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
        // The app in the list, and not a card in the chat that says "Snowlight. Tap to see this."
        let ours = NSPredicate(format: "label BEGINSWITH 'Snowlight' AND NOT label BEGINSWITH 'Snowlight.'")
        let own = messages.descendants(matching: .any).matching(ours).firstMatch
        // The list is not among the elements until it is moved, and the app is at its end. A second tap on the plus would open what lies there by
        // then, so there is one to a try. On an iPad the list is small, and a swipe beside it closes it.
        for at in isPad ? [0.52, 0.48, 0.58] : [0] {
            tap("plus", plus)
            sleep(2)
            if firstOf([own], 3) != nil { break }
            if isPad {
                let foot = messages.coordinate(withNormalizedOffset: CGVector(dx: at, dy: 0.88))
                foot.press(forDuration: 0.05, thenDragTo: messages.coordinate(withNormalizedOffset: CGVector(dx: at, dy: 0.5)))
            } else {
                messages.swipeUp()
            }
            sleep(1)
            if firstOf([own], 4) != nil { break }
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

    /// The chat by itself, with no part of an app open under it. Messages is never ended: this simulator's chats are gone
    /// when it starts again.
    private func closeOurs() {
        for _ in 1...3 {
            messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.578)).press(forDuration: 0.1, thenDragTo: messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
            sleep(3)
            if !messages.buttons["insert-live"].exists { return }
        }
    }

    private func again(_ name: String) {
        // The chat is always there beside the list; a tap next to a small opened part puts that away.
        if isPad {
            messages.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.5)).tap()
            sleep(4)
            return
        }
        back()
        openChat(name)
        sleep(6)
    }

    /// Taps the sent card, which opens it over the chat, photographs that, and closes it. From then on the bubble itself is
    /// live by the app's own doing; where it is not, the test tells it its message, and says so.
    private func tapAndClose(_ name: String, at spot: Double = 0.42) {
        for spot in isPad ? [0.25, 0.3, 0.2, 0.36] : [spot, spot] where !says("is/sheet") {
            tapTheCard(spot)
            sleep(6)
        }
        ask("shot/\(name)")
        close()
    }

    /// Whether a tap brought the app to the front.
    private func opened(_ what: String, _ picture: String, after seconds: UInt32 = 0) {
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        if board.buttons["Open"].waitForExistence(timeout: 3) { board.buttons["Open"].tap() }
        let app = XCUIApplication()
        print("PROOF tap on \(what): the app is in front: \(app.wait(for: .runningForeground, timeout: 12))")
        sleep(seconds)
        ask("shot/\(picture)")
    }

    /// Puts away the card that is over the chat.
    private func close() {
        for turn in 1...5 where says("is/sheet") {
            let from = isPad ? [0.09, 0.2, 0.26, 0.14, 0.32][turn - 1] : turn % 2 == 1 ? 0.0905 : 0.12
            messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: from)).press(forDuration: 0.1, thenDragTo: messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
            sleep(3)
        }
        sleep(3)
    }

    private func tellIfNeeded(_ side: String) {
        if says("is/lit") {
            print("PROOF not told by the test: \(side)")
        } else {
            print("PROOF not live by itself, told by the test: \(side)")
            ask("shot/told-before-\(side)")
            ask("tell/now")
            sleep(12)
        }
    }

    /// The list of chats stands beside the chat there, and the card at its right edge.
    private var isPad: Bool {
        messages.frame.width > 700
    }

    /// Whether the chat that is open is the one that got the card, where it stands at the chat's left.
    private var isReceived = false

    /// The middle of the card.
    private func tapTheCard(_ height: Double = 0.42) {
        messages.coordinate(withNormalizedOffset: CGVector(dx: isPad ? (isReceived ? 0.56 : 0.83) : 0.55, dy: height)).tap()
    }

    /// Words typed and sent by hand, over the card.
    private func write(_ words: String) {
        tap("field", [messages.textFields["messageBodyField"], messages.textViews["messageBodyField"], messages.textFields.firstMatch, messages.textViews.firstMatch])
        sleep(3)
        welcome()
        messages.typeText(words)
        sleep(1)
        tap("send", [messages.buttons["sendButton"], messages.buttons["Send"]], 10)
        sleep(4)
    }

    private func begin() {
        // The app was put on the phone again for this test: a Messages already running knows only the extension that is gone.
        messages.terminate()
        sleep(2)
        messages.activate()
        if !messages.wait(for: .runningForeground, timeout: 60) { messages.activate() }
        sleep(4)
    }

    private func putCard() -> Bool {
        openOurs()
        guard tap("insert-live", [messages.buttons["insert-live"]], 40) else {
            dump("no-button")
            return false
        }
        sleep(4)
        send()
        sleep(3)
        return true
    }

    /// The next stage of the served files, and what the same bubble says of it once its next read has ended.
    private func turn(_ stage: String, _ picture: String, wait: UInt32 = 21) {
        ask("stage/\(stage)")
        sleep(wait)
        ask("shot/\(picture)")
    }

    /// One message, sent once on a Monday at 5:02 PM. The sent bubble says to tap it; it is tapped, and closed again; and then the same
    /// sent bubble is photographed as the served files and the clock change, to Tuesday morning. Then the tap on the live
    /// card, the side that got it, the largest type, and the picture alone.
    func testTheSameBubbleChanges() throws {
        ask("stage/41")
        begin()
        openChat("564-8583")
        write("is there school tomorrow")
        guard putCard() else { return XCTFail("the button is not there") }
        ask("shot/text-01-not-told-at-once")
        closeOurs()
        ask("shot/text-02-not-told")
        tapAndClose("text-03-opened-over-the-chat")
        tellIfNeeded("sender")
        ask("shot/text-04-41")
        ask("film/start-to-closed")
        turn("64", "text-05-64")
        turn("91", "text-06-91")
        turn("closed", "text-07-closed-tomorrow")
        ask("film/end")
        ask("ui/appearance/dark")
        sleep(3)
        ask("shot/text-08-closed-dark")
        turn("41", "text-09-taken-back-dark")
        ask("ui/appearance/light")
        ask("untell/now")
        // The side that got it.
        back()
        openChat("555-1212")
        ask("shot/text-23-received-at-once")
        sleep(8)
        ask("shot/text-24-received")
        tapAndClose("text-25-received-opened", at: 0.42)
        tellIfNeeded("received")
        ask("shot/text-26-received-live")
        turn("closed", "text-27-received-closed")
        ask("ui/appearance/dark")
        turn("41", "text-28-received-dark")
        ask("ui/appearance/light")
        // And back to the side that sent it. The clock only goes forward from here: a card keeps the newer of two files.
        again("564-8583")
        ask("tell/now")
        sleep(12)
        // No network, and then the clock goes past what the card may still say as new.
        ask("down")
        sleep(30)
        ask("shot/text-10-no-network")
        ask("clock/01111904")
        sleep(25)
        ask("shot/text-11-no-update")
        ask("ui/appearance/dark")
        sleep(3)
        ask("shot/text-12-no-update-dark")
        ask("ui/appearance/light")
        ask("clock/01112010")
        ask("up")
        turn("82", "text-13-later-that-night", wait: 30)
        ask("clock/01120550")
        turn("closed/8", "text-14-in-the-morning", wait: 40)
        turn("delayed/8", "text-15-delayed")
        turn("remote/8", "text-16-remote")
        turn("early/8", "text-17-early")
        ask("ui/appearance/dark")
        sleep(3)
        ask("shot/text-18-early-dark")
        ask("ui/appearance/light")
        // The tap on the live card opens the school in the app.
        tapTheCard()
        opened("the live card in the chat", "text-20-tapped")
        if says("is/sheet") {
            // iOS left that tap without an answer: the card is over the chat now, and is tapped there.
            tapTheCard()
            opened("the card over the chat", "text-21-tapped-over-the-chat", after: 6)
        }
        messages.activate()
        sleep(5)
        ask("shot/text-22-back-in-the-chat")
        close()
        // The largest type, in a chat opened with it.
        ask("ui/content_size/accessibility-extra-extra-extra-large")
        sleep(4)
        again("564-8583")
        ask("shot/text-29-largest")
        sleep(12)
        ask("shot/text-30-largest-live")
        ask("ui/content_size/large")
    }

    /// The same card on another phone or an iPad, sent once: its first words, a chance, a closing, dark; the side that got it, before it is
    /// told anything and after; no network; the largest type.
    func testAnotherPhone() throws {
        ask("stage/41")
        begin()
        openChat("564-8583")
        guard putCard() else { return XCTFail("the button is not there") }
        closeOurs()
        ask("shot/other-1-not-told")
        tapAndClose("other-2-opened-over-the-chat")
        tellIfNeeded("sender")
        ask("shot/other-3-41")
        turn("91", "other-4-91")
        turn("closed", "other-5-closed")
        ask("ui/appearance/dark")
        sleep(3)
        ask("shot/other-5-closed-dark")
        turn("41", "other-5-taken-back-dark")
        ask("ui/appearance/light")
        ask("untell/now")
        // The side that got it.
        if !isPad { back() }
        openChat("555-1212")
        isReceived = true
        sleep(8)
        ask("shot/other-16-received")
        tapAndClose("other-17-received-opened")
        tellIfNeeded("received")
        ask("shot/other-18-received-live")
        turn("closed", "other-19-received-closed")
        ask("ui/appearance/dark")
        turn("41", "other-20-received-dark")
        ask("ui/appearance/light")
        isReceived = false
        if !isPad { back() }
        openChat("564-8583")
        ask("tell/now")
        sleep(16)
        // No network, and then the clock goes past what the card may still say as new.
        ask("down")
        sleep(30)
        ask("shot/other-21-no-network")
        ask("clock/01111904")
        sleep(25)
        ask("shot/other-22-no-update")
        ask("ui/appearance/dark")
        sleep(3)
        ask("shot/other-23-no-update-dark")
        ask("ui/appearance/light")
        ask("up")
        turn("41", "other-24-back-online", wait: 30)
        ask("ui/content_size/accessibility-extra-extra-extra-large")
        sleep(4)
        turn("41", "other-6-same-bubble-largest")
        again("564-8583")
        sleep(14)
        ask("shot/other-7-largest")
        // Messages keeps the height a bubble once had: a card sent with the largest type has its own.
        if putCard() {
            closeOurs()
            ask("shot/other-9-sent-with-the-largest")
            tapAndClose("other-10-largest-over-the-chat", at: 0.6)
            tellIfNeeded("largest")
            ask("shot/other-11-sent-with-the-largest-live")
            turn("closed", "other-12-sent-with-the-largest-closed")
            turn("41", "other-13-taken-back")
        }
        ask("ui/content_size/large")
        sleep(3)
        // The part of the message that a phone without the app draws, sent by itself; then a school with a long name.
        openOurs()
        if tap("insert-still", [messages.buttons["insert-still"]], 40) {
            sleep(4)
            send()
            sleep(3)
            closeOurs()
        }
        ask("shot/other-14-the-picture-alone")
        ask("tell/now")
        ask("name/Foxmere%20County%20Public%20Schools%20Virtual%20School%20K-12")
        again("564-8583")
        if putCard() {
            closeOurs()
            sleep(16)
        }
        ask("shot/other-15-long-name")
        dump("other-8-end")
    }

    /// The same chats on a phone that does not have the app.
    func testYWithoutTheApp() throws {
        ask("without/now")
        sleep(4)
        messages.activate()
        sleep(5)
        ask("shot/without-1-as-it-was")
        again("564-8583")
        dump("without-2-the-sender")
        again("555-1212")
        dump("without-3-received")
        messages.swipeDown()
        sleep(2)
        ask("shot/without-4-received-first")
        tap("field", [messages.textFields["messageBodyField"], messages.textViews["messageBodyField"], messages.textFields.firstMatch, messages.textViews.firstMatch])
        sleep(3)
        ask("shot/without-5-received-last")
    }

    /// The app's page with its button, and the app opened at a school by the address a tap on a card hands iOS. The
    /// simulator says it cannot send messages, so the copy under test passes over that one question; the button is not
    /// tapped. The phone's own school is another than the card's.
    func testATheAppsButton() throws {
        ask("stage/64")
        let app = XCUIApplication()
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        func opens(_ name: String) {
            ask("opens/0")
            if board.buttons["Open"].waitForExistence(timeout: 4) { board.buttons["Open"].tap() }
            sleep(10)
            ask("shot/\(name)")
            print("PROOF ---- \(name)\n\(app.debugDescription)")
        }
        app.launchArguments = ["-schools", "(\"000000000002\")"]
        app.launch()
        sleep(18)
        ask("shot/app-1-button")
        app.terminate()
        app.launchArguments = ["-schools", "(\"000000000011\")"]
        app.launch()
        sleep(10)
        ask("shot/app-2-own-school")
        opens("app-3-opened-over-the-own-school")
        app.terminate()
        app.launchArguments = []
        app.launch()
        sleep(8)
        opens("app-4-opened-with-no-school-picked")
        app.terminate()
        sleep(1)
        opens("app-5-opened-from-nothing")
        app.terminate()
    }
}
