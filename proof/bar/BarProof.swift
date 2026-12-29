import XCTest

/// A try, on one branch only: the page's end over the tab bar in several ways, pictured, with what the bar is made of.
final class BarProof: XCTestCase {
    private let app = XCUIApplication()
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")
    private let mark = ProcessInfo.processInfo.environment["MARK"] ?? ""
    private let ways = (ProcessInfo.processInfo.environment["WAYS"] ?? "-16,16").split(separator: " ").map(String.init)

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

    @MainActor func testTheBar() {
        let look = ProcessInfo.processInfo.environment["LOOK"] ?? "light"
        XCUIDevice.shared.appearance = look == "dark" ? .dark : .light
        for way in ways {
            for one in BarProof.screens where one.look == look {
                start(one.words + ["-tour.appearance", look, "-try.way", way])
                sleep(1)
                shot("\(one.name)_\(way)")
                try? FileManager.default.copyItem(atPath: ear + ".tree", toPath: out.appendingPathComponent("\(mark)\(one.name)_\(way).txt").path)
                if one.visits {
                    app.buttons["Settings"].firstMatch.tap()
                    sleep(2)
                    app.buttons["My School"].firstMatch.tap()
                    sleep(4)
                    shot("\(one.name)-back_\(way)")
                }
                if one.pulls {
                    for turn in 1...3 {
                        pull(turn == 1 ? 260 : 120)
                        shot("\(one.name)-up\(turn)_\(way)")
                    }
                }
            }
        }
        app.terminate()
    }
}
