import UIKit
import XCTest

/// A typed name in a group of friends, on a simulator, with a finger and the keyboard of the screen: every state photographed,
/// and where the field, the button and the keyboard stand said in the log. Every name in it is made up.
@MainActor
final class NamesProof: XCTestCase {
    private var app: XCUIApplication { XCUIApplication() }
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")
    private var step = ""

    private func say(_ words: String) {
        print("PROOF " + words)
    }

    private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent(name + ".png"))
    }

    private func begin(_ state: String, _ look: String = "light", _ more: [String] = [], callIt: String = "sure", screen: String = "callit") {
        step = state + " " + look
        let app = XCUIApplication()
        app.terminate()
        app.launchArguments = [
            "-tour.screen", screen, "-tour.name", "light-callit-sure", "-tour.callit", callIt, "-tour.appearance", look, "-age13", "yes",
        ] + (state.isEmpty ? [] : ["-tour.friends", state]) + more
        app.launch()
        sleep(3)
    }

    /// The one field there is, whichever of iOS's two kinds it is, and whatever it is called.
    private var field: XCUIElement {
        app.descendants(matching: .any)
            .matching(NSPredicate(format: "elementType == %d OR elementType == %d", XCUIElement.ElementType.textField.rawValue, XCUIElement.ElementType.textView.rawValue))
            .firstMatch
    }

    private func thing(_ start: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    private func value() -> String {
        (field.value as? String) ?? "no value"
    }

    /// Where all of it stands, and whether the keyboard lies over any of it.
    private func places(_ name: String, _ go: String) {
        let keys = app.keyboards.firstMatch
        let up = keys.exists
        let top = up ? keys.frame.minY : app.frame.maxY
        var line = "\(name): the window \(app.frame.size), the keyboard \(up ? "\(keys.frame)" : "down")"
        for (what, one) in [("the field", field), (go, app.buttons[go].firstMatch), ("Pick another", app.buttons["Pick another"].firstMatch), ("the hint", thing("Use a nickname"))] {
            guard one.exists else {
                line += "; \(what) NOT THERE"
                continue
            }
            line += "; \(what) \(one.frame)\(one.frame.maxY > top ? " UNDER THE KEYBOARD" : "")"
        }
        for words in ["Somebody has that name.", "Try another name.", "Use letters and up to 4 numbers.", "2 to 20 letters."] where thing(words).exists {
            line += "; \"\(words)\" \(thing(words).frame)\(thing(words).frame.maxY > top ? " UNDER THE KEYBOARD" : "")"
        }
        say(line)
    }

    private func check(_ holds: Bool, _ what: String) {
        say((holds ? "right: " : "WRONG: ") + step + ": " + what)
    }

    /// The keyboard's own key that ends typing.
    private func done() {
        for label in ["done", "Done"] {
            let key = app.keyboards.buttons[label].firstMatch
            if key.exists {
                key.tap()
                sleep(2)
                return
            }
        }
        say("no Done on the keyboard: \(app.keyboards.buttons.allElementsBoundByIndex.map { $0.label })")
        field.typeText("\n")
        sleep(2)
    }

    private func put(_ text: String, seen: String? = nil) {
        UIPasteboard.general.string = text
        field.press(forDuration: 1.3)
        sleep(1)
        if let seen { shot(seen) }
        let paste = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Paste'")).firstMatch
        if !paste.waitForExistence(timeout: 4) {
            field.doubleTap()
            sleep(1)
        }
        guard paste.exists else {
            say("no Paste in the menu")
            return
        }
        paste.tap()
        sleep(2)
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        if board.buttons["Allow Paste"].firstMatch.exists {
            say("iOS asked about the paste")
            board.buttons["Allow Paste"].firstMatch.tap()
            sleep(2)
        }
    }

    /// Empties the field, from the end of what is in it.
    private func clear() {
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.98, dy: 0.95)).tap()
        sleep(1)
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 24))
        sleep(1)
    }

    private func settings() {
        let tab = app.buttons["Settings"].firstMatch
        if tab.waitForExistence(timeout: 10) {
            tab.tap()
            sleep(2)
        }
    }

    /// Takes the page up until the words stand clear of its foot.
    private func bring(_ words: String) {
        for _ in 0..<14 where !(thing(words).exists && thing(words).frame.maxY < app.frame.maxY - 110) {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.05, dy: 0.7))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.05, dy: 0.45)), withVelocity: .slow, thenHoldForDuration: 0.1)
        }
        sleep(1)
    }

    // The first start on a new phone, which can be slow.
    func testWarm() {
        begin("make")
        _ = app.buttons["Make a group"].waitForExistence(timeout: 90)
        say("the first start: the sheet is there \(app.buttons["Make a group"].exists)")
        if field.exists {
            field.tap()
            sleep(4)
            say("the keyboard is there \(app.keyboards.firstMatch.exists)")
        }
        shot("warm")
    }

    // The field ----------------------------------------------------------------------------------------

    func testTheField() {
        begin("make")
        shot("make-rest")
        places("at rest", "Make a group")
        check(value() == "Merry Badger", "it starts with a made-up name: \(value())")
        field.tap()
        sleep(3)
        shot("make-keyboard")
        places("the keyboard up", "Make a group")
        check(app.keyboards.firstMatch.exists, "the keyboard came")
        field.typeText("Z")
        sleep(1)
        check(value() == "Z", "the first key takes the made-up name's place: \(value())")
        check(app.buttons["Make a group"].isEnabled == false, "one letter is no name")
        shot("make-one-letter")
        field.typeText("oë B")
        sleep(1)
        check(value() == "Zoë B", "typed: \(value())")
        check(app.buttons["Make a group"].isEnabled, "the button waits for two letters and then is there")
        shot("make-typed")
        places("typed", "Make a group")
        done()
        check(!app.keyboards.firstMatch.exists, "Done puts the keyboard away")
        check(value() == "Zoë B", "and leaves the name: \(value())")
        shot("make-done")
        app.buttons["Pick another"].firstMatch.tap()
        sleep(1)
        let other = value()
        check(other != "Zoë B" && !other.isEmpty, "Pick another puts a made-up name in: \(other)")
        check(!app.keyboards.firstMatch.exists, "with no keyboard")
        field.tap()
        sleep(2)
        app.buttons["Pick another"].firstMatch.tap()
        sleep(2)
        check(app.keyboards.firstMatch.exists, "with the keyboard up Pick another leaves it up")
        check(value() != other, "and changes the name: \(value())")
        shot("make-another")
        field.typeText("K")
        sleep(1)
        check(value() == "K", "which the next key replaces: \(value())")
        clear()
        shot("make-empty")
        check(app.buttons["Make a group"].isEnabled == false, "nothing in it, no button: \(value())")
        done()
        check(value().split(separator: " ").count == 2, "an empty field has its name again: \(value())")
        // A tap on the letter or the grey words is one on the name.
        thing("Friends see your pick").tap()
        field.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5)).withOffset(CGVector(dx: -34, dy: 0)).tap()
        sleep(2)
        check(app.keyboards.firstMatch.exists, "a tap on the letter brings the keyboard")
        app.buttons["Make a group"].firstMatch.tap()
        sleep(3)
        check(thing("Your group is ready").exists, "the group is made with the keyboard up")
        shot("made")
    }

    func testTheFieldDark() {
        begin("make", "dark")
        shot("make-rest-dark")
        field.tap()
        sleep(2)
        shot("make-keyboard-dark")
        field.typeText("Goalie 31")
        app.buttons["Make a group"].firstMatch.tap()
        sleep(2)
        shot("make-refused-dark")
    }

    func testTurnedDown() {
        begin("join")
        check(field.exists && field.label == "Your name", "the field's own name")
        shot("join-rest")
        places("at rest", "Join")
        field.tap()
        sleep(2)
        field.typeText("Goalie 31")
        sleep(1)
        places("before", "Join")
        app.buttons["Join"].firstMatch.tap()
        sleep(2)
        check(thing("Somebody has that name.").exists, "somebody has that name")
        check(value() == "Goalie 31", "what was typed is there: \(value())")
        check(app.keyboards.firstMatch.exists, "the keyboard stays")
        shot("join-taken-keyboard")
        places("somebody has it", "Join")
        done()
        check(thing("Somebody has that name.").exists, "Done leaves the line")
        shot("join-taken")
        places("somebody has it, the keyboard down", "Join")
        field.tap()
        sleep(2)
        shot("join-tapped-again")
        field.typeText("2")
        sleep(1)
        check(!thing("Somebody has that name.").exists, "the next key takes it away: \(value())")
        check(value() == "Goalie 312", "and it goes on at the end: \(value())")
        clear()
        field.typeText("Snowlight Staff")
        app.buttons["Join"].firstMatch.tap()
        sleep(2)
        check(thing("Try another name.").exists, "a name nobody can have")
        shot("join-blocked")
        clear()
        put("Zoë \u{1F98A}")
        say("an emoji put in: \(value())")
        app.buttons["Join"].firstMatch.tap()
        sleep(2)
        check(thing("Use letters and up to 4 numbers.").exists, "a sign that is not taken")
        shot("join-letters")
        places("a sign", "Join")
        clear()
        field.typeText("Zoë B")
        app.buttons["Join"].firstMatch.tap()
        sleep(4)
        check(!app.buttons["Join"].firstMatch.exists, "and then the name is taken and the sheet goes")
        shot("joined")
        settings()
        bring("Leave the group")
        check(thing("Your friends see you as Zoë B.").exists, "Settings says it")
    }

    /// A made-up name that somebody has: the next is asked for by itself.
    func testTheMadeUpNameIsTaken() {
        begin("join")
        app.buttons["Join"].firstMatch.tap()
        sleep(4)
        check(!app.buttons["Join"].firstMatch.exists, "the sheet goes without a word")
        settings()
        bring("Leave the group")
        check(thing("Your friends see you as Wintry Eagle.").exists, "in with the next made-up name")
        shot("made-up-taken")
    }

    func testPaste() {
        begin("make")
        field.tap()
        sleep(2)
        // The made-up name is chosen whole: a long press on it, and Paste.
        put(String(repeating: "Snow day ", count: 56), seen: "paste-press")
        check(value().count == 20 && value().contains("Snow day"), "500 letters put in over a chosen name: \(value())")
        shot("paste-over")
        // The next letter goes in behind what was put in: at the end of the name, or before the word that stayed.
        let cut = value()
        let kept = cut.hasSuffix(" Badger") ? " Badger" : ""
        field.typeText(XCUIKeyboardKey.delete.rawValue + "x")
        check(value() == String(cut.dropLast(kept.count + 1)) + "x" + kept, "the mark is behind what was put in: \(value())")
        clear()
        put(String(repeating: "Snow day ", count: 56))
        check(value() == "Snow day Snow day Sn", "500 letters put in: \(value())")
        shot("paste-500")
        places("500 letters", "Make a group")
        clear()
        put("\u{1F98A}\u{1F98A}\u{1F98A}")
        say("three emoji put in: \(value()), the button \(app.buttons["Make a group"].firstMatch.isEnabled)")
        shot("paste-emoji")
        clear()
        put("Zoë\nB")
        check(value() == "Zoë B", "two lines are one: \(value())")
        clear()
        field.typeText("Captain Snow of the North")
        sleep(1)
        check(value() == "Captain Snow of the ", "the letters after the twentieth are not taken: \(value())")
        shot("typed-over-20")
        done()
        app.buttons["Make a group"].firstMatch.tap()
        sleep(3)
        check(thing("Your group is ready").exists, "a space at the end stops nothing")
        // What a tap on the chosen name brings.
        begin("make")
        field.tap()
        sleep(2)
        field.tap()
        sleep(1)
        say("a tap on the chosen name brings Paste: \(app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Paste'")).firstMatch.exists), and the name is \(value())")
        shot("paste-menu")
    }

    /// A long press on the empty field, again and again: the app answers each time.
    func testPressed() {
        begin("make")
        field.tap()
        sleep(2)
        clear()
        for round in 1...6 {
            let start = Date()
            put("Snow day \(round)")
            check(value() == "Snow day \(round)", "round \(round), put into the empty field in \(Int(Date().timeIntervalSince(start))) s: \(value())")
            clear()
        }
        shot("pressed")
    }

    /// As fast as keys can come: none is lost, and none goes in past the twentieth.
    func testFast() {
        begin("make")
        field.tap()
        sleep(2)
        let back = XCUIKeyboardKey.delete.rawValue
        for round in 1...6 {
            clear()
            field.typeText("Goalie 31")
            app.buttons["Make a group"].firstMatch.tap()
            check(thing("Somebody has that name.").waitForExistence(timeout: 8), "round \(round), a no")
            field.typeText(round % 2 == 0 ? back + back + "7" : "2345")
            check(value() == (round % 2 == 0 ? "Goalie 7" : "Goalie 312345"), "round \(round), quick keys after a no: \(value())")
            check(!thing("Somebody has that name.").exists, "round \(round), the line is gone")
        }
        for round in 1...6 {
            clear()
            field.typeText("Captain Snow of the North")
            check(value() == "Captain Snow of the ", "round \(round), quick keys past the twentieth: \(value())")
        }
        shot("fast")
        app.buttons["Make a group"].firstMatch.tap()
        sleep(3)
        check(thing("Your group is ready").exists, "and the group is made under what the field shows")
    }

    /// Twenty of the widest letter.
    func testWide() {
        begin("make")
        field.tap()
        sleep(2)
        field.typeText(String(repeating: "W", count: 20))
        sleep(1)
        check(value().count == 20, "twenty: \(value())")
        shot("wide-keyboard")
        places("twenty wide letters", "Make a group")
        done()
        shot("wide")
        places("twenty wide letters, the keyboard down", "Make a group")
        app.buttons["Make a group"].firstMatch.tap()
        sleep(3)
        if app.buttons["Done"].firstMatch.exists { app.buttons["Done"].firstMatch.tap(); sleep(2) }
        settings()
        bring("Leave the group")
        shot("wide-settings")
    }

    func testLargest() {
        let large = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        begin("make", "light", large)
        shot("largest-rest")
        for _ in 0..<5 where !(field.exists && field.isHittable) { app.swipeUp(velocity: .slow) }
        field.tap()
        sleep(3)
        shot("largest-keyboard")
        places("the largest text", "Make a group")
        field.typeText("Goalie 31")
        sleep(1)
        shot("largest-typed")
        done()
        for _ in 0..<5 where !app.buttons["Make a group"].firstMatch.isHittable { app.swipeUp(velocity: .slow) }
        app.buttons["Make a group"].firstMatch.tap()
        sleep(2)
        shot("largest-refused")
        places("the largest text, turned down", "Make a group")
        check(thing("Somebody has that name.").exists, "the line is there")
    }

    // Settings and the group ---------------------------------------------------------------------------

    func testSettings() {
        for look in ["light", "dark"] {
            begin("before", look)
            settings()
            bring("Leave the group")
            shot("settings-\(look)")
            app.buttons["Change name"].firstMatch.tap()
            sleep(3)
            shot("settings-change-\(look)")
            places("Change name", "Save")
            check(app.keyboards.firstMatch.exists, "the keyboard is up as it opens")
            check(value() == "Merry Badger", "with the name they have: \(value())")
            clear()
            field.typeText("Goalie 31")
            app.buttons["Save"].firstMatch.tap()
            sleep(2)
            check(thing("Somebody has that name.").exists, "turned down here too")
            shot("settings-refused-\(look)")
            places("Change name, turned down", "Save")
            clear()
            field.typeText("Zoë B")
            app.buttons["Save"].firstMatch.tap()
            sleep(3)
            check(!app.buttons["Save"].firstMatch.exists, "the sheet goes")
            check(thing("Your friends see you as Zoë B.").exists, "Settings says the new name")
            shot("settings-changed-\(look)")
        }
        // The same name again asks nothing and closes.
        app.buttons["Change name"].firstMatch.tap()
        sleep(2)
        app.buttons["Save"].firstMatch.tap()
        sleep(2)
        check(!app.buttons["Save"].firstMatch.exists, "the same name again closes the sheet")
        app.buttons["Change name"].firstMatch.tap()
        sleep(2)
        app.buttons["Not now"].firstMatch.tap()
        sleep(2)
        check(!app.buttons["Save"].firstMatch.exists, "Not now closes it")
    }

    func testTheGroup() {
        for (state, look) in [("looked", "light"), ("ten", "light"), ("looked", "dark")] {
            begin(state, look)
            shot("group-\(state)-\(look)")
            bring("Leave the group")
            shot("group-\(state)-\(look)-below")
        }
        begin("", "light", [], callIt: "rules")
        for _ in 0..<6 { app.swipeUp(velocity: .slow) }
        shot("rules-end")
        check(thing("Apple has no part in this game.").exists, "the last rule")
    }

    /// What VoiceOver says of the sheet, in its order, and what Apple's own check finds.
    func testHeard() {
        begin("make")
        check(field.exists && field.label == "Your name", "the field's own name: \"\(field.exists ? field.label : "no field")\", its value \"\(value())\"")
        let kinds: [XCUIElement.ElementType] = [.button, .staticText, .textField, .textView]
        for one in app.descendants(matching: .any).allElementsBoundByIndex where kinds.contains(one.elementType) && !one.label.isEmpty {
            say("heard: \(one.elementType.rawValue) \"\(one.label)\" value \"\(one.value as? String ?? "")\" \(one.frame)")
        }
        for state in ["make", "refused"] {
            begin(state)
            do {
                try app.performAccessibilityAudit { issue in
                    let place = issue.element.map { one in one.label + " " + String(describing: one.frame) } ?? ""
                    print("PROOF audit, " + state + ": " + issue.compactDescription + " " + place)
                    return true
                }
            } catch {
                say("no audit: \(error)")
            }
        }
    }

    /// For the film: a tap, keys, Done, a refusal, a long text, slowly.
    func testFilm() {
        begin("make")
        sleep(1)
        field.tap()
        sleep(2)
        field.typeText("Goalie 31")
        sleep(1)
        done()
        app.buttons["Make a group"].firstMatch.tap()
        sleep(2)
        field.tap()
        sleep(1)
        field.typeText("2")
        sleep(1)
        clear()
        put(String(repeating: "Snow day ", count: 56))
        sleep(1)
        done()
    }
}
