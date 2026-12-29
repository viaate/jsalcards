import XCTest

/// A try, on one branch only: whether the app's ear (Tour/TourFinger.swift) says free of a flick in the middle of the page and kept of a
/// finger that iOS takes for a gesture of its own. The app writes down what it hears and does as well (FlickTry.swift).
final class FlickProof: XCTestCase {
    private let app = XCUIApplication()
    private let world = ProcessInfo.processInfo.environment
    private var mark: String { world["MARK"] ?? "" }
    private var heard: String { (world["OUT"] ?? "/tmp") + "/" + mark + "heard.txt" }
    private var turns: Int { Int(world["TURNS"] ?? "5") ?? 5 }
    private var count: [String: [String]] = [:]

    override func setUp() {
        continueAfterFailure = true
    }

    private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

    private func tell(_ words: String) {
        print("PROOF \(mark)\(words)")
    }

    private func sum() {
        for (way, said) in count.sorted(by: { $0.key < $1.key }) {
            tell("told\t\(way)\t\(said.joined(separator: " "))")
        }
    }

    @MainActor private var row: XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Brackenfell Middle")).firstMatch
    }

    @MainActor private var delete: XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", "Delete")).firstMatch
    }

    @MainActor private func showSettings() {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        app.launchArguments = ["-tour.screen", "settings", "-tour.name", "ui-schools-flick", "-tour.schools", "lost", "-tour.finger", "told"]
        app.launchEnvironment = ["FLICK_OUT": heard]
        app.launch()
        _ = app.windows.firstMatch.waitForExistence(timeout: 60)
        for _ in 0..<60 where !(row.exists && row.isHittable) {
            Thread.sleep(forTimeInterval: 0.5)
        }
    }

    @MainActor private var ear: String {
        let point = app.descendants(matching: XCUIElement.ElementType.any)["tour-finger"].firstMatch
        return (point.exists ? point.value as? String : nil) ?? "-"
    }

    /// One flick, and what came of it; the row is put back after it.
    @MainActor private func flick(_ way: String) {
        let began: TimeInterval = now
        row.swipeLeft()
        let ended: TimeInterval = now
        var first = "NOTHING"
        for _ in 0..<8 {
            if delete.exists {
                first = "Delete"
                break
            }
            Thread.sleep(forTimeInterval: 0.25)
        }
        let seen: TimeInterval = now
        let value: String = ear
        let then: String = delete.exists ? "Delete" : "NOTHING"
        let words = value.split(separator: " ")
        let said: String = (first == then ? first : first + ">" + then) + " (iOS: " + (words.count > 2 ? String(words[2]) : "?") + ")"
        count[way, default: []].append(said)
        tell(String(format: "case\t%@\t%@\t%.3f\t%.3f\t%.3f\t%.3f", way, said, began, ended, seen, now))
        tell("ear\t\(way)\t\(value)")
        guard delete.exists else {
            return
        }
        row.swipeRight()
        for _ in 0..<12 where delete.exists {
            Thread.sleep(forTimeInterval: 0.25)
        }
    }

    /// What the app's ear says iOS did with a finger: with a flick on a row in the middle of the page, and with fingers at the edges of the
    /// screen, which are iOS's own there: up from the bottom, along it, and down from the top.
    @MainActor func testTheGate() {
        showSettings()
        for _ in 0..<turns {
            flick("a flick on a row")
        }
        let edges: [(String, CGVector, CGVector)] = [
            ("up from the bottom edge", CGVector(dx: 0.5, dy: 0.998), CGVector(dx: 0.5, dy: 0.7)),
            ("along the bottom edge", CGVector(dx: 0.8, dy: 0.99), CGVector(dx: 0.2, dy: 0.99)),
            ("down from the top edge", CGVector(dx: 0.2, dy: 0.001), CGVector(dx: 0.2, dy: 0.4)),
        ]
        for (way, from, to) in edges {
            for _ in 0..<2 {
                let start = app.coordinate(withNormalizedOffset: from)
                start.press(forDuration: 0.02, thenDragTo: app.coordinate(withNormalizedOffset: to), withVelocity: XCUIGestureVelocity.fast, thenHoldForDuration: 0)
                Thread.sleep(forTimeInterval: 2)
                let state: UInt = app.state.rawValue
                XCUIDevice.shared.press(XCUIDevice.Button.home)
                Thread.sleep(forTimeInterval: 2)
                app.activate()
                _ = row.waitForExistence(timeout: 20)
                tell("ear\t\(way)\t\(ear)\tthe app's state after it: \(state)")
            }
        }
        for _ in 0..<turns {
            flick("a flick on a row, after them")
        }
        app.terminate()
        sum()
    }
}
