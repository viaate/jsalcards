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
        ("dark", "dark-cooked-1", night + ["-tour.habit", "1"], true, false),
        ("light", "light-cooked-1-xxxl", night + ["-tour.habit", "1"] + large, true, false),
        ("light", "light-cooked-1-ax5", night + ["-tour.habit", "1"] + largest, false, false),
    ]
    private static let list = [
        "-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "storm", "-tour.schools", "storm", "-tour.stands", "list",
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
        // The list of the saved schools, the one row and the page, one after another, with the list still in the window.
        for made in [false, true] {
            let name = look + (made ? "-pictured" : "-saved")
            start(BarProof.list + (made ? ["-tour.picture", "made"] : []) + ["-tour.appearance", look])
            sleep(2)
            shot(name + "-list")
            note(name + " under the list, beside the bar: " + asked(CGPoint(x: 6, y: app.frame.maxY - 14)))
            button("Lower the panel").tap()
            sleep(3)
            shot(name + "-row")
            button("Raise the panel").tap()
            sleep(3)
            shot(name + "-page")
            note(name + " under the page, beside the bar: " + asked(CGPoint(x: 6, y: app.frame.maxY - 14)))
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

    /// The elements that are no button but say what a button says, in its place.
    @MainActor private func twins(_ words: String) -> Int {
        guard let root = try? app.snapshot() else {
            return -1
        }
        var count = 0
        func look(_ node: any XCUIElementSnapshot, _ over: (any XCUIElementSnapshot)?) {
            if let over = over, over.elementType == .button, node.elementType != .button, over.label.hasPrefix(words), node.label == over.label, node.frame == over.frame {
                count += 1
            }
            for child in node.children {
                look(child, node)
            }
        }
        look(root, nil)
        return count
    }

    /// My School's page let down, brought back by a tap on its row and swiped up: whether the card of the schools around is found in reach,
    /// with its words joined once more inside the button, as they were, and without.
    @MainActor func testTheCardAround() {
        XCUIDevice.shared.appearance = .light
        let turns = Int(ProcessInfo.processInfo.environment["TURNS"] ?? "10") ?? 10
        let row = button("Synthetic Middle School B"), around = button("Nearby"), raise = button("Raise the panel"), lower = button("Lower the panel")
        var told: [String: Int] = [:]
        for turn in 0..<turns {
            let way = turn % 2 == 0 ? "joined" : "plain"
            app.launchArguments = ["-tour.name", "ui-try", "-try.way", way] + BarProof.next
            app.launchEnvironment = ["SPEAK_OUT": ear]
            app.launch()
            _ = app.windows.firstMatch.waitForExistence(timeout: 60)
            _ = comes(lower)
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 50, dy: 200)).tap()
            guard comes(raise), comes(row) else {
                note("\(way) \(turn): the panel did not go down")
                continue
            }
            Thread.sleep(forTimeInterval: 1)
            row.tap()
            guard comes(lower) else {
                note("\(way) \(turn): the panel did not come up")
                continue
            }
            Thread.sleep(forTimeInterval: 1)
            app.swipeUp()
            let isFound = comes(around, 6)
            guard around.exists else {
                note("\(way) \(turn): the card is not there")
                shot("around-\(turn)-none")
                continue
            }
            let middle = CGPoint(x: around.frame.midX, y: around.frame.midY)
            let twin = twins("Nearby")
            note("\(way) \(turn): \(isFound ? "in reach" : "NOT IN REACH"), twins \(twin), '\(around.label)' at \(around.frame)")
            let kind = "\(way) \(isFound) \(twin)"
            told[kind, default: 0] += 1
            if (told[kind] ?? 0) <= 2 {
                note(asked(middle))
                note(seen(middle))
            }
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: middle.x, dy: middle.y)).tap()
            note("    a finger on its middle let the panel down: \(comes(raise, 10))")
        }
        app.terminate()
        note("all: \(told)")
    }

    /// The rows of the saved schools' list, the same two ways.
    @MainActor func testTheRows() {
        XCUIDevice.shared.appearance = .light
        let turns = Int(ProcessInfo.processInfo.environment["TURNS"] ?? "10") ?? 10
        for turn in 0..<turns {
            let way = turn % 2 == 0 ? "joined" : "plain"
            app.launchArguments = ["-tour.name", "ui-try", "-try.way", way] + BarProof.list
            app.launchEnvironment = ["SPEAK_OUT": ear]
            app.launch()
            _ = app.windows.firstMatch.waitForExistence(timeout: 60)
            let lower = button("Lower the panel"), raise = button("Raise the panel")
            for part in ["list", "again"] {
                for name in ["Synthetic Middle School B", "Synthetic Middle School 49", "Synthetic Middle School 10"] {
                    let row = button(name)
                    let isFound = comes(row, 10)
                    note("\(way) \(turn) \(part): \(isFound ? "in reach" : "NOT IN REACH"), twins \(twins(name)), '\(row.exists ? row.label : "not there")'")
                }
                guard part == "list", comes(lower) else {
                    break
                }
                lower.tap()
                _ = comes(raise)
                Thread.sleep(forTimeInterval: 1)
                // From the one row up to the list, held at the end.
                let grabber = raise.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                grabber.press(forDuration: 0.1, thenDragTo: grabber.withOffset(CGVector(dx: 0, dy: -236)), withVelocity: XCUIGestureVelocity(150), thenHoldForDuration: 0.5)
                Thread.sleep(forTimeInterval: 1)
            }
        }
        app.terminate()
    }
}
