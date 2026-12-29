import XCTest

/// A try, on one branch only: XCTest's own quick swipe on a saved school's row, the first finger right after a start of the app, as the app's
/// test makes it (SchoolsTapTests, testAFlickUncoversDelete): after a start with the dark map and after one with the light map, and with
/// the phone's look or the page changed while the finger is down or once Delete is there. The app writes down what it hears (FlickTry.swift).
final class FlickProof: XCTestCase {
    private let app = XCUIApplication()
    private let world = ProcessInfo.processInfo.environment
    private var mark: String { world["MARK"] ?? "" }
    private var heard: String { (world["OUT"] ?? "/tmp") + "/" + mark + "heard.txt" }
    private var turns: Int { Int(world["TURNS"] ?? "4") ?? 4 }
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

    /// The map as MapTextTests starts it, in that look.
    @MainActor private func showMap(_ look: XCUIDevice.Appearance) {
        XCUIDevice.shared.appearance = look
        app.launchArguments = ["-tour.screen", "map", "-tour.name", "dark-map-national-quiet", "-tour.camera", "national"]
        app.launchEnvironment = [:]
        app.launch()
        _ = app.windows.firstMatch.waitForExistence(timeout: 60)
        for _ in 0..<30 where !app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "Map of weather school closings")).firstMatch.exists {
            Thread.sleep(forTimeInterval: 1)
        }
        app.terminate()
    }

    /// Settings as that test starts it, in the light look, until its row can be tapped.
    @MainActor private func showSettings(isHeldEqual: Bool = false) {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        app.launchArguments = ["-tour.screen", "settings", "-tour.name", "ui-schools-flick", "-tour.schools", "lost", "-tour.finger", "told"]
        app.launchEnvironment = ["FLICK_OUT": heard, "FLICK_EQUAL": isHeldEqual ? "1" : "0"]
        app.launch()
        _ = app.windows.firstMatch.waitForExistence(timeout: 60)
        for _ in 0..<60 where !(row.exists && row.isHittable) {
            Thread.sleep(forTimeInterval: 0.5)
        }
    }

    /// One flick, and what came of it: at once, and three seconds on.
    @MainActor private func flick(_ way: String, asks: String? = nil, before: (() -> Void)? = nil, after: (() -> Void)? = nil) {
        let ask = heard + ".ask"
        try? FileManager.default.removeItem(atPath: ask)
        if let words = asks {
            try? words.write(toFile: ask, atomically: true, encoding: .utf8)
        }
        before?()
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
        after?()
        Thread.sleep(forTimeInterval: 3)
        let then: String = delete.exists ? "Delete" : "NOTHING"
        try? FileManager.default.removeItem(atPath: ask)
        let said: String = first == then ? first : first + ">" + then
        count[way, default: []].append(said)
        tell(String(format: "case\t%@\t%@\t%.3f\t%.3f\t%.3f\t%.3f", way, said, began, ended, seen, now))
    }

    /// The app's own test, after a start with the dark map, which it follows in the job, and after one with the light map.
    @MainActor func testAfterAMap() {
        for _ in 0..<turns {
            for look in [XCUIDevice.Appearance.dark, XCUIDevice.Appearance.light] {
                showMap(look)
                showSettings()
                flick(look == .dark ? "after the dark map" : "after the light map")
                app.terminate()
            }
        }
        sum()
    }

    /// The look or the page changed under a finger, and over an open Delete.
    @MainActor func testChanges() {
        for isHeldEqual in [false, true] {
            for words in ["page 40", "page 150", "page 700", "pages 100", "pages 16", "look 40", "look 150", "look 700"] {
                for _ in 0..<turns {
                    showSettings(isHeldEqual: isHeldEqual)
                    flick((isHeldEqual ? "held equal, " : "as it is, ") + words, asks: words)
                    app.terminate()
                }
            }
        }
        for _ in 0..<turns {
            showSettings()
            flick("the phone goes dark just before", before: { XCUIDevice.shared.appearance = XCUIDevice.Appearance.dark })
            app.terminate()
            showSettings()
            flick("the phone goes dark over an open Delete", after: { XCUIDevice.shared.appearance = XCUIDevice.Appearance.dark })
            app.terminate()
        }
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        sum()
    }
}
