import XCTest

/// Drives the simulator's own Messages: sends pictures that measure what Messages shows of them, and the text of the app as a phone
/// without the app gets it, and photographs both sides of the chat.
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
    private func openChat(_ who: (String, String)) {
        let name = who.0
        let named = NSPredicate(format: "label CONTAINS[c] %@ OR label CONTAINS %@", who.0, who.1)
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
        let ours = NSPredicate(format: "label BEGINSWITH 'Snowlight' AND NOT label BEGINSWITH 'Snowlight.'")
        let own = messages.descendants(matching: .any).matching(ours).firstMatch
        // The list is not among the elements until it is moved, and the app is at its end.
        for _ in 1...2 {
            tap("plus", plus)
            sleep(2)
            if firstOf([own], 3) != nil { break }
            messages.swipeUp()
            sleep(1)
            if firstOf([own], 4) != nil { break }
            dump("probe-more")
        }
        tap("Snowlight", [messages.buttons.matching(ours).firstMatch, messages.cells.matching(ours).firstMatch, own])
        sleep(5)
    }

    /// A button of Messages', and where it stands on this phone's screen for when the list of elements does not have it.
    private func tapAt(_ x: Double, _ y: Double, _ what: String) {
        messages.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)).tap()
        print("PROOF tapped by its place: \(what)")
    }

    private func isSent() -> Bool {
        !messages.buttons["sendButton"].exists
    }

    @discardableResult private func send() -> Bool {
        for turn in 1...3 {
            if turn % 2 == 1 {
                tap("send", [messages.buttons["sendButton"], messages.buttons["Send"]], 12)
            } else {
                tapAt(0.894, 0.517, "send")
            }
            sleep(2)
            if isSent() { return true }
        }
        print("PROOF not sent")
        return false
    }

    /// One of the buttons of the part of the app that stands under the chat, and then Messages' own Send.
    @discardableResult private func put(_ key: String, _ picture: String? = nil) -> Bool {
        if !messages.buttons[key].exists { openOurs() }
        guard tap(key, [messages.buttons[key]], 20) else {
            dump("no-\(key)")
            return false
        }
        sleep(3)
        if let name = picture { ask("shot/\(name)") }
        return send()
    }

    private func drag(_ from: Double, _ to: Double) {
        messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: from)).press(forDuration: 0.1, thenDragTo: messages.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: to)))
    }

    /// The chat by itself, with no part of an app open under it.
    private func closeOurs() {
        for _ in 1...4 {
            if !messages.buttons["ruler-0"].exists { return }
            drag(0.578, 0.98)
            sleep(3)
        }
    }

    /// The chat from its end up, a picture at each stop.
    private func roll(_ name: String, _ stops: Int) {
        for at in 0 ..< stops {
            ask("shot/\(name)-\(at)")
            if at < stops - 1 {
                messages.coordinate(withNormalizedOffset: CGVector(dx: 0.06, dy: 0.32)).press(forDuration: 0.05, thenDragTo: messages.coordinate(withNormalizedOffset: CGVector(dx: 0.06, dy: 0.72)))
                sleep(2)
            }
        }
    }

    /// Words typed and sent by hand.
    private func write(_ words: String) {
        tap("field", [messages.textFields["messageBodyField"], messages.textViews["messageBodyField"], messages.textFields.firstMatch, messages.textViews.firstMatch])
        sleep(3)
        welcome()
        messages.typeText(words)
        sleep(1)
        send()
        sleep(2)
    }

    private func begin() {
        ask("stop/messages")
        sleep(2)
        messages.activate()
        if !messages.wait(for: .runningForeground, timeout: 60) { messages.activate() }
        sleep(4)
    }

    /// The chat of who sends, and of who gets it: the number, and the name in the contacts.
    private let sender = ("564-8583", "Alex")
    private let receiver = ("555-1212", "Sam")

    /// The rulers, sent, on both sides.
    func testARulers() throws {
        begin()
        openChat(sender)
        put("ruler-0", "ruler-in-the-field")
        for at in 1 ... 8 {
            put("ruler-\(at)")
            ask("shot/ruler-sent-\(at)")
        }
        closeOurs()
        roll("ruler-sender", 8)
        back()
        openChat(receiver)
        sleep(6)
        roll("ruler-receiver", 8)
        dump("ruler-receiver-end")
    }

    /// Both sides have written, so that neither is a stranger to the other.
    private func greet() {
        openChat(sender)
        write("is there school tomorrow")
        back()
        openChat(receiver)
        write("not sure yet")
        back()
        openChat(sender)
    }

    /// The text of the app as its stand-in alone, on both sides, in the light and in the dark.
    func testBTheStandIn() throws {
        begin()
        greet()
        put("still-delayed", "still-in-the-field")
        put("still-closed")
        put("still-chance")
        closeOurs()
        ask("shot/chat-three")
        for one in ["early", "remote", "nothing", "long", "longchance", "morning", "most", "least"] { put("still-\(one)") }
        closeOurs()
        roll("still-sender", 9)
        back()
        sleep(2)
        dump("still-chats")
        openChat(receiver)
        sleep(6)
        roll("still-receiver", 5)
        dump("still-receiver-end")
    }

    /// The same in the dark and with larger text.
    func testDSizes() throws {
        begin()
        openChat(sender)
        for one in ["long", "nothing", "delayed", "chance", "closed"] { put("still-\(one)") }
        closeOurs()
        ask("ui/appearance/dark")
        sleep(4)
        roll("dark", 2)
        ask("ui/appearance/light")
        for size in ["extra-large", "extra-extra-large", "extra-extra-extra-large", "accessibility-large", "accessibility-extra-extra-extra-large"] {
            ask("ui/content_size/\(size)")
            sleep(3)
            back()
            sleep(1)
            openChat(sender)
            sleep(5)
            roll("size-\(size)", 5)
        }
        ask("ui/content_size/large")
        sleep(3)
    }

    /// The text of the app as it is sent, live card and stand-in, on a phone that does not have the app: the chat that got it is not
    /// opened before the app is off the phone. Then a tap on the bubble there.
    func testCWithoutTheApp() throws {
        begin()
        openChat(sender)
        put("live-chance")
        put("live-delayed", "live-in-the-field")
        put("live-closed")
        closeOurs()
        ask("shot/live-sender")
        back()
        sleep(2)
        ask("without/now")
        sleep(6)
        ask("shot/without-at-once")
        messages.activate()
        sleep(4)
        dump("without-chats")
        openChat(receiver)
        sleep(6)
        ask("shot/without-receiver")
        dump("without-receiver")
        roll("without-receiver", 3)
        back()
        openChat(sender)
        sleep(5)
        roll("without-sender", 2)
        back()
        openChat(receiver)
        sleep(4)
        let offer = messages.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] 'Get Snowlight' AND NOT label CONTAINS 'live updates'"))
        print("PROOF not balloons but offers: \(offer.count)")
        let balloons = messages.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] 'Snowlight' OR label CONTAINS 'Maple Street'"))
        print("PROOF balloons: \(balloons.count)")
        if balloons.count > 0 {
            balloons.element(boundBy: balloons.count - 1).tap()
        } else {
            messages.coordinate(withNormalizedOffset: CGVector(dx: 0.35, dy: 0.45)).tap()
        }
        sleep(8)
        ask("shot/without-tapped")
        for name in ["com.apple.mobilesafari", "com.apple.AppStore", "com.apple.springboard", "com.apple.MobileSMS"] {
            print("PROOF after the tap, \(name): \(XCUIApplication(bundleIdentifier: name).state.rawValue)")
        }
        dump("without-after-the-tap")
    }
}
