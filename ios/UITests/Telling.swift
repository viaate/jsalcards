// What a UI test prints where a step never came true: a run on the Mac takes half an hour, so a step that
// fails says all that could tell why. Every line starts "ui-read", which tools/ui-test.sh prints; it
// prints what the tour said of itself on these launches too (Tour/TourNotes.swift).

import XCTest

extension XCUIApplication {
    /// Prints, of each element named, whether it is there, can be tapped and where it is; the window's
    /// frame; and the first 60 elements of the screen that say anything, in the order of its tree.
    @MainActor
    func tell(_ what: String, _ named: [(name: String, element: XCUIElement)]) {
        print("ui-read\tnot so\t\(what)")
        for one in named {
            // A frame is read off a snapshot: asked of an element that is not there, it ends the test.
            guard one.element.exists, let seen = try? one.element.snapshot() else {
                print("ui-read\tnot so\t\(one.name): not there")
                continue
            }
            let marks = "tappable \(one.element.isHittable), enabled \(seen.isEnabled), selected \(seen.isSelected)"
            print("ui-read\tnot so\t\(one.name): there, \(marks), at \(seen.frame)")
        }
        guard let root = try? snapshot() else {
            print("ui-read\tnot so\tthe screen does not read; the app's state is \(state.rawValue)")
            return
        }
        print("ui-read\tnot so\tthe app's frame \(root.frame), its state \(state.rawValue)")
        var lines: [String] = []
        XCUIApplication.list(root, depth: 0, into: &lines)
        for line in lines.prefix(60) {
            print("ui-read\tnot so\t\(line)")
        }
        print("ui-read\tnot so\t\(lines.count) elements say something, or are windows")
    }

    @MainActor
    private static func list(_ node: any XCUIElementSnapshot, depth: Int, into lines: inout [String]) {
        let value = node.value as? String ?? ""
        let isWindow = node.elementType == XCUIElement.ElementType.window
        if isWindow || !node.label.isEmpty || !value.isEmpty {
            let more = value.isEmpty ? "" : " value \"\(value)\""
            lines.append("depth \(depth) type \(node.elementType.rawValue) \"\(node.label)\"\(more) at \(node.frame)")
        }
        for child in node.children {
            list(child, depth: depth + 1, into: &lines)
        }
    }

    /// Starts the app and waits until it draws: a cold simulator starts it slowly, and no step after
    /// this one has that to wait for. XCTest itself gives a start 60 seconds, which the app's very first on a
    /// simulator just booted can take, so tools/ui-test.sh has that one behind it before the tests.
    @MainActor
    func launchAndDraw() {
        launch()
        XCTAssertTrue(windows.firstMatch.waitForExistence(timeout: 60), "the app has a window")
    }
}
