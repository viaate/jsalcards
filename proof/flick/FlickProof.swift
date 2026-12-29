import XCTest

/// A try, on one branch only: a finger that draws a row aside, quick and slow, straight away and after a rest, a short way and all the way,
/// on a saved school's row in Settings and on a row of two of Apple's own plain lists; with an app that stands still under it, and on a Mac
/// with too much to do. The app writes down what it hears (FlickTry.swift).
final class FlickProof: XCTestCase {
    private let app = XCUIApplication()
    private let world = ProcessInfo.processInfo.environment
    private var out: String { world["OUT"] ?? "/tmp" }
    private var mark: String { world["MARK"] ?? "" }
    private var heard: String { out + "/" + mark + "heard.txt" }

    /// One way of drawing a row aside. No speed: XCTest's own swipe.
    private struct Way {
        let name: String
        var speed: CGFloat?
        var far: CGFloat = 120
        var rest: TimeInterval = 0.05
        var stall: String?
        /// From the row's end, where its picture and its grip are, and not from its words.
        var fromEnd = false
    }

    override func setUp() {
        continueAfterFailure = true
    }

    private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

    @MainActor private func start(_ list: String) {
        app.terminate()
        app.launchArguments = ["-tour.name", "ui-try", "-tour.screen", "settings", "-tour.schools", "lost"] + (list == "app" ? [] : ["-flick.list", list])
        app.launchEnvironment = ["FLICK_OUT": heard]
        app.launch()
        _ = app.windows.firstMatch.waitForExistence(timeout: 90)
        _ = row(list).waitForExistence(timeout: 30)
        Thread.sleep(forTimeInterval: 1.5)
    }

    @MainActor private func row(_ list: String) -> XCUIElement {
        list == "app" ? app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Brackenfell Middle")).firstMatch : app.staticTexts["Plain two"].firstMatch
    }

    @MainActor private var delete: XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", "Delete")).firstMatch
    }

    private func tell(_ words: String) {
        print("PROOF \(mark)\(words)")
    }

    @MainActor private func go(_ way: Way, on list: String) -> String {
        let one = row(list)
        if !one.exists || !one.isHittable || delete.exists {
            start(list)
        }
        guard one.exists else {
            return "no row"
        }
        let stall = heard + ".stall"
        try? FileManager.default.removeItem(atPath: stall)
        let place: CGRect = one.frame
        if let words = way.stall {
            try? words.write(toFile: stall, atomically: true, encoding: .utf8)
        }
        let began: TimeInterval = now
        if let speed = way.speed {
            let words: CGFloat = list == "app" ? place.minX + 0.7 * place.width : 260
            let end: CGFloat = app.frame.width - (way.far > 200 ? 70 : 34)
            let from = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: way.fromEnd || way.far > 200 ? end : words, dy: place.midY))
            from.press(forDuration: way.rest, thenDragTo: from.withOffset(CGVector(dx: -way.far, dy: 0)), withVelocity: XCUIGestureVelocity(speed), thenHoldForDuration: 0)
        } else {
            one.swipeLeft()
        }
        let ended: TimeInterval = now
        try? FileManager.default.removeItem(atPath: stall)
        var said = "NOTHING"
        for _ in 0..<12 {
            if delete.exists, delete.isHittable {
                said = "Delete"
                break
            }
            if !one.exists {
                said = "gone"
                break
            }
            Thread.sleep(forTimeInterval: 0.25)
        }
        tell(String(format: "case\t%@\t%@\t%@\t%.3f\t%.3f\t%.3f", list, way.name, said, began, ended, now))
        if said == "Delete" {
            // Away with it: a tap beside the row.
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 60, dy: place.midY)).tap()
            Thread.sleep(forTimeInterval: 0.8)
            if delete.exists { start(list) }
        } else if said == "gone" {
            start(list)
        }
        return said
    }

    @MainActor private func all(_ ways: [Way], on lists: [String], times: Int) {
        for list in lists {
            start(list)
            for way in ways {
                let said: [String] = (0..<times).map { _ in go(way, on: list) }
                tell("told\t\(list)\t\(way.name)\t\(said.joined(separator: " "))")
            }
        }
        app.terminate()
    }

    /// Quick and slow, after a rest, a short way and all the way.
    @MainActor func testTheSpeeds() {
        var ways: [Way] = [Way(name: "swipeLeft")]
        ways += [20, 40, 80, 160, 320, 640, 1280].map { Way(name: "\($0) points a second", speed: CGFloat($0)) }
        ways += [30, 50, 70, 90].map { Way(name: "only \($0) points, slow", speed: 80, far: CGFloat($0)) }
        ways += [0.2, 0.4, 0.6, 0.9].map { Way(name: "after a rest of \($0)", speed: 160, rest: $0) }
        ways += [80, 640].map { Way(name: "from the row's end at \($0)", speed: CGFloat($0), fromEnd: true) }
        ways += [80, 640].map { Way(name: "all the way at \($0)", speed: CGFloat($0), far: 300) }
        all(ways, on: ["app", "moves", "still"], times: 2)
    }

    /// The app stands still under a quick finger.
    @MainActor func testTheStandstills() {
        var ways: [Way] = [100, 200, 300, 400, 500, 700, 1000, 2000].map { Way(name: "still \($0) once down", stall: "down \($0)") }
        ways += [50, 150, 400].map { Way(name: "still \($0) each time", stall: "each \($0)") }
        ways += [300, 700].map { Way(name: "160 a second, still \($0) once down", speed: 160, stall: "down \($0)") }
        all(ways, on: ["app", "moves", "still"], times: 3)
    }

    /// The same quick finger many times over.
    @MainActor func testMany() {
        let times = Int(world["TURNS"] ?? "10") ?? 10
        for list in ["app", "moves"] {
            var count: [String: Int] = [:]
            for turn in 0..<(list == "app" ? times : times / 2) {
                if turn % 4 == 0 { start(list) }
                count[go(Way(name: "swipeLeft"), on: list), default: 0] += 1
            }
            tell("told\t\(list)\tmany\t\(count)")
        }
        app.terminate()
    }
}
