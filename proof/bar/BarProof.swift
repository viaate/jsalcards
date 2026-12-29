import XCTest

/// A try, on one branch only: the tab bar over the page as the app has it, pictured; and two steps of the UI tests over and over, with what the
/// app itself finds where XCTest found nothing.
final class BarProof: XCTestCase {
    private let app = XCUIApplication()
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")
    private let mark = ProcessInfo.processInfo.environment["MARK"] ?? ""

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

    private static let night = ["-tour.screen", "myschool", "-tour.fixture", "tour-night", "-tour.read", "live"]
    private static let next = ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-next"]
    private static let large = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryXXXL"]
    private static let largest = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    /// The look, the picture's name, the words of the launch, whether Settings is looked at first, and whether the page is pulled up too.
    private static let screens: [(look: String, name: String, words: [String], visits: Bool, pulls: Bool)] = [
        ("dark", "dark-next", next, false, true),
        ("dark", "dark-cooked-1", night + ["-tour.habit", "1"], true, true),
        ("dark", "dark-friday", ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-friday"], false, false),
        ("dark", "dark-cooked-closed", next + ["-tour.read", "live", "-tour.habit", "1"], false, false),
        ("dark", "dark-cooked-5", night + ["-tour.habit", "5"], false, false),
        ("dark", "dark-callit-detail", ["-tour.screen", "callit", "-tour.callit", "detail"], false, false),
        ("light", "light-cooked-1-xxxl", night + ["-tour.habit", "1"] + large, true, true),
        ("light", "light-cooked-1", night + ["-tour.habit", "1"], false, true),
        ("light", "light-cooked-3", night + ["-tour.habit", "3"], false, false),
        ("light", "light-cooked-1-ax5", night + ["-tour.habit", "1"] + largest, false, false),
        ("light", "light-next", next, false, false),
    ]

    @MainActor private func pull(_ way: CGFloat) {
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.75))
        from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -way)), withVelocity: .slow, thenHoldForDuration: 0.2)
        sleep(3)
    }

    /// The bar as the app has it.
    @MainActor func testTheBar() {
        let look = ProcessInfo.processInfo.environment["LOOK"] ?? "light"
        XCUIDevice.shared.appearance = look == "dark" ? .dark : .light
        for one in BarProof.screens where one.look == look {
            start(one.words + ["-tour.appearance", look])
            sleep(1)
            shot(one.name)
            if one.visits {
                app.buttons["Settings"].firstMatch.tap()
                sleep(2)
                app.buttons["My School"].firstMatch.tap()
                sleep(4)
                shot("\(one.name)-back")
            }
            if one.pulls {
                for turn in 1...3 {
                    pull(turn == 1 ? 260 : 120)
                    shot("\(one.name)-up\(turn)")
                }
            }
        }
        app.terminate()
    }

    private func note(_ words: String) {
        let line = words + "\n"
        let file = out.appendingPathComponent(mark + "notes.txt")
        if let handle = try? FileHandle(forWritingTo: file) {
            handle.seekToEndOfFile()
            handle.write(Data(line.utf8))
            try? handle.close()
        } else {
            try? line.write(to: file, atomically: true, encoding: .utf8)
        }
    }

    /// What the app itself finds at a place, for VoiceOver and for a finger.
    private func asked(_ place: CGPoint) -> String {
        try? FileManager.default.removeItem(atPath: ear + ".hit")
        try? "\(place.x) \(place.y)".write(toFile: ear + ".at", atomically: true, encoding: .utf8)
        for _ in 0..<60 {
            Thread.sleep(forTimeInterval: 0.1)
            if let said = try? String(contentsOfFile: ear + ".hit", encoding: .utf8) {
                return said
            }
        }
        return "the app does not say"
    }

    @MainActor private func button(_ words: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", words)).firstMatch
    }

    @MainActor private func comes(_ one: XCUIElement, _ tries: Int = 30) -> Bool {
        for turn in 0...tries {
            if one.exists && one.isHittable {
                return true
            }
            if turn < tries {
                Thread.sleep(forTimeInterval: 0.5)
            }
        }
        return false
    }

    /// All that XCTest finds at a place.
    @MainActor private func seen(_ place: CGPoint) -> String {
        guard let root = try? app.snapshot() else {
            return "the screen does not read"
        }
        var lines: [String] = []
        func look(_ node: any XCUIElementSnapshot, _ depth: Int) {
            if node.frame.contains(place) {
                lines.append("    seen \(depth) type \(node.elementType.rawValue) '\(node.label.prefix(50))' at \(node.frame)")
            }
            for child in node.children {
                look(child, depth + 1)
            }
        }
        look(root, 0)
        return lines.joined(separator: "\n")
    }

    /// My School's page let down, brought back by a tap on its row and swiped up: whether the card of the schools around is found in reach.
    @MainActor func testTheCardAround() {
        XCUIDevice.shared.appearance = .light
        let turns = Int(ProcessInfo.processInfo.environment["TURNS"] ?? "10") ?? 10
        let waits: [TimeInterval] = [1, 0, 1, 0.3, 1, 0.6]
        let row = button("Synthetic Middle School B"), around = button("Nearby"), raise = button("Raise the panel"), lower = button("Lower the panel")
        for turn in 0..<turns {
            app.launchArguments = ["-tour.name", "ui-try"] + BarProof.next
            app.launchEnvironment = ["SPEAK_OUT": ear]
            app.launch()
            _ = app.windows.firstMatch.waitForExistence(timeout: 60)
            _ = comes(lower)
            let ground = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 50, dy: 200))
            for cycle in 0..<3 {
                let wait = waits[(turn + cycle) % waits.count]
                let mine = "turn \(turn) cycle \(cycle) wait \(wait)"
                if cycle == 0 {
                    ground.tap()
                }
                guard comes(raise), comes(row) else {
                    note("\(mine): the panel did not go down")
                    shot("around-\(turn)-\(cycle)-down")
                    break
                }
                Thread.sleep(forTimeInterval: wait)
                row.tap()
                guard comes(lower) else {
                    note("\(mine): the panel did not come up")
                    shot("around-\(turn)-\(cycle)-up")
                    break
                }
                Thread.sleep(forTimeInterval: 1)
                app.swipeUp()
                let isFound = comes(around, 6)
                guard around.exists else {
                    note("\(mine): the card is not there")
                    shot("around-\(turn)-\(cycle)-none")
                    break
                }
                let middle = CGPoint(x: around.frame.midX, y: around.frame.midY)
                note("\(mine): \(isFound ? "in reach" : "NOT IN REACH") at \(around.frame)")
                if !isFound || (turn < 2 && cycle == 0) {
                    note(asked(middle))
                    note(seen(middle))
                    shot("around-\(turn)-\(cycle)")
                }
                if !isFound {
                    note("    asked again: \(around.isHittable), its words \(around.staticTexts.firstMatch.isHittable)")
                    for part in [0.1, 0.3, 0.7, 0.9] as [CGFloat] {
                        let place = CGPoint(x: middle.x, y: around.frame.minY + around.frame.height * part)
                        note("    at \(place): " + (asked(place).split(separator: "\n").first.map(String.init) ?? ""))
                    }
                }
                if !isFound && turn % 2 == 1 {
                    XCTExpectFailure("what XCTest says of it", options: XCTExpectedFailure.Options.nonStrict()) {
                        around.tap()
                    }
                } else {
                    app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: middle.x, dy: middle.y)).tap()
                }
                let isDown = comes(raise, 10)
                if !isFound || !isDown {
                    note("    a finger on its middle let the panel down: \(isDown)")
                }
                guard isDown else {
                    break
                }
            }
        }
        app.terminate()
    }

    /// A quick flick to the left on a saved school's row in Settings, as a test's: whether Delete comes.
    @MainActor func testTheFlick() {
        XCUIDevice.shared.appearance = .light
        let turns = Int(ProcessInfo.processInfo.environment["TURNS"] ?? "10") ?? 10
        for turn in 0..<turns {
            app.launchArguments = ["-tour.name", "ui-try", "-tour.screen", "settings", "-tour.schools", "lost"]
            app.launchEnvironment = ["SPEAK_OUT": ear, "SPEAK_PULSE": "1"]
            app.launch()
            _ = app.windows.firstMatch.waitForExistence(timeout: 60)
            let lost = button("Brackenfell Middle"), delete = app.buttons.matching(NSPredicate(format: "label == %@", "Delete")).firstMatch
            guard comes(lost) else {
                note("flick \(turn): no row")
                continue
            }
            let middle = CGPoint(x: lost.frame.midX, y: lost.frame.midY)
            for again in 0..<3 {
                let from = Date()
                lost.swipeLeft()
                let took = Date().timeIntervalSince(from)
                let isThere = comes(delete, 8)
                note(String(format: "flick %d.%d: %@ (%.2f s)", turn, again, isThere ? "Delete" : "NOTHING", took))
                if !isThere || turn < 2 {
                    note(asked(middle))
                    shot("flick-\(turn)-\(again)")
                }
                if isThere {
                    break
                }
            }
        }
        app.terminate()
    }
}
