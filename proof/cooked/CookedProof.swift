import XCTest

/// "How cooked are you", photographed from its page's top to its foot on the smallest phone and on a usual one, by the picture tour's
/// own launches on made-up schools, with the share sheet each picture opens. Nothing is read or sent.
final class CookedProof: XCTestCase {
    private let app = XCUIApplication()
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")
    private let mark = ProcessInfo.processInfo.environment["MARK"] ?? ""

    override func setUp() {
        continueAfterFailure = true
    }

    private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent(mark + name + ".png"))
    }

    private func tour(_ name: String, _ words: [String]) {
        app.launchArguments = ["-tour.name", "ui-" + name] + words
        app.launch()
        sleep(3)
    }

    private func drag(_ share: Double) {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.8))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.8 - share)), withVelocity: .slow, thenHoldForDuration: 0.1)
        sleep(1)
    }

    private static let night = ["-tour.screen", "myschool", "-tour.fixture", "tour-night", "-tour.read", "live"]
    private static let closed = ["-tour.screen", "myschool", "-tour.fixture", "tour-closed-next", "-tour.read", "live"]

    private func pages(_ all: [(String, [String])], steps: Int) {
        for (name, words) in all {
            tour(name, words)
            for step in 0..<steps {
                shot("\(name)-\(step)")
                drag(step == 0 ? 0.15 : 0.4)
            }
        }
    }

    func testTheBlock() {
        pages([1, 3, 5].map { ("night-\($0)", Self.night + ["-tour.habit", String($0)]) } + [("closed-1", Self.closed + ["-tour.habit", "1"])], steps: 3)
    }

    /// The other places, the open button, another school's page and the why.
    func testTheRest() {
        pages([
            ("night-2", Self.night + ["-tour.habit", "2"]), ("night-4", Self.night + ["-tour.habit", "4"]),
            ("shapes", Self.night + ["-tour.habit", "1", "-tour.habitShow", "open"]),
            ("page", ["-tour.screen", "settings", "-tour.page", "tour-night", "-tour.habit", "2"]),
            ("why", ["-tour.screen", "myschool", "-tour.fixture", "tour-before", "-tour.read", "live", "-tour.habit", "5", "-tour.why", "rows"]),
        ], steps: 3)
    }

    /// The largest text of all, whose page is long.
    func testLargest() {
        pages([("largest", Self.night + ["-tour.habit", "1"]), ("largest-shapes", Self.night + ["-tour.habit", "3", "-tour.habitShow", "open"])], steps: 11)
    }

    /// iOS's own sheet, over each picture.
    func testTheSheet() {
        for name in ["Story", "Group chat"] {
            tour("sheet", Self.night + ["-tour.habit", "1"])
            let show = app.buttons["Show a friend"].firstMatch
            XCTAssertTrue(show.waitForExistence(timeout: 20))
            for _ in 0..<8 where !show.isHittable || show.frame.maxY > app.frame.maxY - 110 { drag(0.2) }
            show.tap()
            let shape = app.buttons[name].firstMatch
            XCTAssertTrue(shape.waitForExistence(timeout: 20))
            shape.tap()
            sleep(4)
            shot("sheet-\(name == "Story" ? "story" : "chat")")
        }
    }
}
