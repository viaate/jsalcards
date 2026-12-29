import XCTest

/// A try, on one branch only: the pictures of tomorrow's chances near by, where few of the made-up schools have one, and of a made-up
/// storm. It judges nothing.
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

    @MainActor func testTheMaps() {
        for every in ["1", "5", "20", "60"] {
            for camera in ["state"] {
                tour("chance-\(every)-\(camera)", ["-tour.screen", "map", "-tour.camera", camera, "-tour.lights", "chance", "-tour.few", every], wait: 8)
                shot("map-chance-1of\(every)-\(camera)")
            }
        }
        for camera in ["state"] {
            tour("storm-\(camera)", ["-tour.screen", "map", "-tour.camera", camera, "-tour.lights", "storm"], wait: 8)
            shot("map-storm-\(camera)")
        }
    }
}
