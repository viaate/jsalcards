import XCTest

/// A try, on one branch only. The row under an open card: what XCTest finds, what VoiceOver is handed, what its double tap does and what a
/// finger beside the card does, as it was and as it is now. And the page's end over the tab bar in several ways, pictured.
final class BarProof: XCTestCase {
    private let app = XCUIApplication()
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")
    private let mark = ProcessInfo.processInfo.environment["MARK"] ?? ""
    private let ways = (ProcessInfo.processInfo.environment["WAYS"] ?? "-16,16").split(separator: " ").map(String.init)

    private static let light = CGVector(dx: 329.1, dy: 79.2)
    private static let other = CGVector(dx: 236.1, dy: 173.2)
    private static let empty = CGVector(dx: 60, dy: 190)

    override func setUp() {
        continueAfterFailure = true
    }

    private var ear: String { out.appendingPathComponent("ear.txt").path }

    @MainActor private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent(mark + name + ".png"))
    }

    @MainActor private func start(_ words: [String]) {
        app.launchArguments = ["-tour.name", "ui-try"] + words
        app.launchEnvironment["SPEAK_OUT"] = ear
        app.launch()
        _ = app.windows.firstMatch.waitForExistence(timeout: 60)
        sleep(3)
    }

    @MainActor private func spot(_ place: CGVector) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(place)
    }

    @MainActor private func say(_ words: String...) {
        print("bar-proof\t" + words.joined(separator: "\t"))
    }

    @MainActor private func row(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
    }

    @MainActor private func isUp() -> String {
        app.buttons["Lower the panel"].firstMatch.exists ? "the page is up" : app.buttons["Raise the panel"].firstMatch.exists ? "the panel is down" : "no grabber"
    }

    @MainActor private func heard() -> [String] {
        try? FileManager.default.removeItem(atPath: ear)
        sleep(2)
        return ((try? String(contentsOfFile: ear, encoding: .utf8)) ?? "nothing").split(separator: "\n").map(String.init)
    }

    /// Everything about what stands under an open card.
    @MainActor private func tell(_ way: String, _ state: String, _ label: String) -> CGRect? {
        let one = row(label)
        var place: CGRect?
        if one.exists {
            place = one.frame
            say(way, state, "XCTest finds the row", "tappable \(one.isHittable)", "at \(one.frame)")
        } else {
            say(way, state, "XCTest finds no row")
        }
        for button in app.buttons.allElementsBoundByIndex where button.exists {
            say(way, state, "button", button.label, "tappable \(button.isHittable)", "\(button.frame)")
        }
        for line in heard() {
            say(way, state, "handed to VoiceOver", line)
        }
        return place
    }

    /// Does what VoiceOver's double tap does to the button whose label starts so.
    @MainActor private func act(_ way: String, _ state: String, _ label: String) {
        let done = ear + ".done"
        try? FileManager.default.removeItem(atPath: done)
        try? label.write(toFile: ear + ".go", atomically: true, encoding: .utf8)
        sleep(3)
        let what = (try? String(contentsOfFile: done, encoding: .utf8)) ?? "no answer"
        say(way, state, "VoiceOver's double tap on '\(label)'", what, isUp(), "a card is open \(app.buttons["Close"].firstMatch.exists)")
    }

    @MainActor func testTheRow() {
        let town = ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-next", "-tour.lights", "town"]
        let name = "Synthetic Middle School B"
        XCUIDevice.shared.appearance = .light
        for way in ["old", "new"] {
            let words = town + ["-try.row", way]
            for state in ["from the page", "from the row"] {
                func open() {
                    start(words)
                    if state == "from the row" {
                        spot(BarProof.empty).tap()
                        sleep(3)
                        say(way, state, "before the card", isUp(), "the row is there \(row(name).exists), tappable \(row(name).exists && row(name).isHittable)")
                    }
                    spot(BarProof.light).tap()
                    sleep(4)
                    say(way, state, "a card is open \(app.buttons["Close"].firstMatch.exists)", isUp())
                }
                open()
                let place = tell(way, state, name)
                shot("row-\(way)-\(state == "from the row" ? "row" : "page")")
                let line = place ?? CGRect(x: 0, y: 716, width: 402, height: 66)
                for x in [3.0, Double(line.maxX) - 3] {
                    spot(CGVector(dx: x, dy: line.midY)).tap()
                    sleep(3)
                    say(way, state, "a finger at \(x), \(line.midY)", isUp(), "a card is open \(app.buttons["Close"].firstMatch.exists)")
                }
                open()
                act(way, state, name)
            }
            // From the saved schools' list, whose rows were there before the card.
            start(["-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "storm", "-tour.schools", "storm", "-tour.stands", "list", "-try.row", way])
            shot("list-\(way)-before")
            for place in [CGVector(dx: 151, dy: 340), CGVector(dx: 200, dy: 300), CGVector(dx: 230, dy: 280), CGVector(dx: 170, dy: 320)] where !app.buttons["Close"].firstMatch.exists {
                spot(place).tap()
                sleep(3)
            }
            say(way, "from the list", "a card is open \(app.buttons["Close"].firstMatch.exists)", isUp())
            _ = tell(way, "from the list", name)
            shot("list-\(way)")
        }
        app.terminate()
    }

    private static let night = ["-tour.screen", "myschool", "-tour.fixture", "tour-night", "-tour.read", "live"]
    private static let next = ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-next"]
    private static let large = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryXXXL"]
    private static let largest = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    /// The look, the picture's name, the words of the launch, and whether the page is pulled up too.
    private static let screens: [(look: XCUIDevice.Appearance, name: String, words: [String], pulls: Bool)] = [
        (.dark, "dark-next", next, true),
        (.dark, "dark-friday", ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-friday"], false),
        (.dark, "dark-cooked-1", night + ["-tour.habit", "1"], true),
        (.dark, "dark-cooked-5", night + ["-tour.habit", "5"], false),
        (.dark, "dark-cooked-closed", next + ["-tour.read", "live", "-tour.habit", "1"], false),
        (.dark, "dark-callit-detail", ["-tour.screen", "callit", "-tour.callit", "detail"], true),
        (.light, "light-next", next, false),
        (.light, "light-cooked-1", night + ["-tour.habit", "1"], true),
        (.light, "light-cooked-1-xxxl", night + ["-tour.habit", "1"] + large, true),
        (.light, "light-cooked-3", night + ["-tour.habit", "3"], false),
        (.light, "light-cooked-5-xxxl", night + ["-tour.habit", "5"] + large, false),
        (.light, "light-cooked-1-ax5", night + ["-tour.habit", "1"] + largest, true),
        (.light, "light-callit-detail", ["-tour.screen", "callit", "-tour.callit", "detail"], false),
    ]

    @MainActor private func pull(_ way: CGFloat) {
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.75))
        from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -way)), withVelocity: .slow, thenHoldForDuration: 0.2)
        sleep(2)
    }

    @MainActor func testTheBar() {
        for way in ways {
            for one in BarProof.screens {
                XCUIDevice.shared.appearance = one.look
                start(one.words + (way == "none" ? [] : ["-try.bar", way]))
                shot("\(one.name)_\(way)")
                if one.pulls {
                    for turn in 1...3 {
                        pull(turn == 1 ? 260 : 120)
                        shot("\(one.name)-up\(turn)_\(way)")
                    }
                }
                if one.name == "light-cooked-1-xxxl" || one.name == "dark-cooked-1" {
                    app.buttons["Settings"].firstMatch.tap()
                    sleep(2)
                    app.buttons["My School"].firstMatch.tap()
                    sleep(4)
                    shot("\(one.name)-back_\(way)")
                }
            }
        }
        app.terminate()
    }
}
