import XCTest

/// A try, on one branch only: the pictures of what is new in the app's last join, all of made-up schools: tomorrow's chances where few have
/// one, a storm, the Why page of extreme cold days, and "How cooked are you". It judges nothing.
final class LastProof: XCTestCase {
    private let app = XCUIApplication()
    private let world = ProcessInfo.processInfo.environment
    private var out: URL { URL(fileURLWithPath: world["OUT"] ?? "/tmp/proof") }
    private var phone: String { world["MARK"] ?? "" }
    private var look: String { world["LOOK"] ?? "light" }

    override func setUp() {
        continueAfterFailure = true
    }

    private func say(_ words: String) {
        print("PROOF \(phone) \(look) " + words)
    }

    @MainActor private func shot(_ name: String) {
        do {
            try XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent("\(phone)-\(look)-\(name).png"))
        } catch {
            say("NO PICTURE \(name): \(error)")
        }
    }

    @MainActor private func tour(_ name: String, _ words: [String], wait: TimeInterval = 5) {
        app.terminate()
        app.launchArguments = ["-tour.name", "ui-\(name)", "-tour.appearance", look] + words
        app.launch()
        _ = app.windows.firstMatch.waitForExistence(timeout: 90)
        Thread.sleep(forTimeInterval: wait)
    }

    /// Every word on the screen, once.
    @MainActor private func read(_ name: String) {
        guard let root = try? app.snapshot() else {
            say("\(name): the screen does not read")
            return
        }
        var words: [String] = []
        func look(_ node: any XCUIElementSnapshot) {
            let said: String = node.label + ((node.value as? String).map { " | " + $0 } ?? "")
            if !node.label.isEmpty, !words.contains(said) {
                words.append(said)
            }
            node.children.forEach(look)
        }
        look(root)
        say("\(name) says: " + words.joined(separator: " // "))
    }

    @MainActor private func up() {
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: 0.78))
        from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -app.frame.height * 0.5)), withVelocity: .slow, thenHoldForDuration: 0.2)
        Thread.sleep(forTimeInterval: 1.5)
    }

    @MainActor func testTheMaps() {
        for every in ["1", "5", "20", "60"] {
            for camera in ["national", "state"] {
                tour("chance-\(every)-\(camera)", ["-tour.screen", "map", "-tour.camera", camera, "-tour.lights", "chance", "-tour.few", every], wait: 8)
                shot("map-chance-1of\(every)-\(camera)")
            }
        }
        for camera in ["national", "state"] {
            tour("storm-\(camera)", ["-tour.screen", "map", "-tour.camera", camera, "-tour.lights", "storm"], wait: 8)
            shot("map-storm-\(camera)")
        }
    }

    @MainActor func testTheCold() {
        for name in ["first", "on", "off", "nd"] {
            let page = ["-tour.screen", "myschool", "-tour.fixture", "try-cold-\(name)", "-tour.read", "live"]
            tour("cold-\(name)", page)
            shot("cold-\(name)")
            tour("cold-\(name)-why", page + ["-tour.why", "open"])
            shot("cold-\(name)-why")
            read("cold-\(name)-why")
            tour("cold-\(name)-rows", page + ["-tour.why", "rows"])
            shot("cold-\(name)-why-rows")
            read("cold-\(name)-why-rows")
            up()
            shot("cold-\(name)-why-rows-low")
        }
    }

    @MainActor func testHowCooked() {
        for place in ["1", "3", "5"] {
            tour("cooked-\(place)", ["-tour.screen", "myschool", "-tour.fixture", "tour-night", "-tour.read", "live", "-tour.habit", place])
            shot("cooked-\(place)")
            if place == "1" {
                up()
                shot("cooked-\(place)-low")
            }
        }
        tour("cooked-why", ["-tour.screen", "myschool", "-tour.fixture", "tour-before", "-tour.read", "live", "-tour.habit", "5", "-tour.why", "rows"])
        shot("cooked-why-rows")
        up()
        shot("cooked-why-rows-low")
    }
}
