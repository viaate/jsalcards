import XCTest

/// A try, on one branch only: the chosen tab over the black card, over light ground and back, in each way of Tour/BarTry.swift, with
/// what the bar says of itself; then the pages, whose own controls must stay as they are.
final class CookedProof: XCTestCase {
    private let app = XCUIApplication()
    private let out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/proof")
    private let mark = ProcessInfo.processInfo.environment["MARK"] ?? ""
    private let ways = (ProcessInfo.processInfo.environment["WAYS"] ?? "now,proxy,live,primary,label,style,scheme,shown,look,none").split(separator: ",").map(String.init)

    override func setUp() {
        continueAfterFailure = true
    }

    private var told: URL { out.appendingPathComponent("bar-now.txt") }

    private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent(mark + name + ".png"))
        try? FileManager.default.removeItem(at: out.appendingPathComponent(mark + name + ".txt"))
        try? FileManager.default.copyItem(at: told, to: out.appendingPathComponent(mark + name + ".txt"))
    }

    private func tour(_ way: String, _ words: [String]) {
        app.launchArguments = ["-tour.name", "ui-try", "-tour.bar", way] + words
        app.launchEnvironment["BAR_OUT"] = told.path
        app.launch()
        sleep(2)
    }

    private func drag(_ share: Double) {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: share > 0 ? 0.8 : 0.4))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: (share > 0 ? 0.8 : 0.4) - share)), withVelocity: .slow, thenHoldForDuration: 0.1)
        sleep(1)
    }

    private static let night = ["-tour.screen", "myschool", "-tour.fixture", "tour-night", "-tour.read", "live", "-tour.habit", "2"]
    private static let large = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryXXXL"]

    func testTheBar() {
        for way in ways {
            tour(way, Self.night)
            if way == ways.first {
                let bar = app.tabBars.firstMatch
                if bar.exists {
                    let all = bar.buttons.allElementsBoundByIndex.map { "\($0.label) \($0.frame)" }
                    try? (["bar \(bar.frame)", "app \(app.frame)"] + all).joined(separator: "\n").write(to: out.appendingPathComponent(mark + "frames.txt"), atomically: true, encoding: .utf8)
                }
            }
            shot("\(way)-rest")
            drag(0.38)
            shot("\(way)-up")
            drag(-0.38)
            shot("\(way)-back")
            tour(way, Self.night + Self.large)
            shot("\(way)-large")
            drag(0.38)
            shot("\(way)-largeup")
        }
    }

    /// Another tab and back over the black card, and a look switched with the bar on the screen.
    func testTheSwitch() {
        for way in ways {
            tour(way, Self.night + Self.large)
            for tab in ["Map", "My School"] {
                app.tabBars.buttons[tab].firstMatch.tap()
                sleep(2)
                shot("\(way)-switch-\(tab == "Map" ? "map" : "again")")
                sleep(8)
                shot("\(way)-switch-\(tab == "Map" ? "map" : "again")-later")
            }
            tour(way, ["-tour.screen", "settings"])
            for look in ["Dark", "Light"] {
                app.buttons[look].firstMatch.tap()
                sleep(3)
                shot("\(way)-switch-\(look.lowercased())")
            }
        }
    }

    /// One way after the other through every turn of the glass: launched over the night, another tab and back three times, the night
    /// scrolled away and back, the snow under the bar and gone and back, another tab from the snow, and Search and back.
    func testTheWays() {
        for way in ways {
            tour(way, Self.night + Self.large)
            shot("\(way)-1-large")
            for turn in 1...3 {
                app.tabBars.buttons["Map"].firstMatch.tap()
                sleep(2)
                if turn == 1 {
                    shot("\(way)-2-map")
                }
                app.tabBars.buttons["My School"].firstMatch.tap()
                sleep(2)
                shot("\(way)-3-again\(turn)")
            }
            sleep(4)
            shot("\(way)-4-later")
            drag(0.38)
            shot("\(way)-5-up")
            drag(-0.38)
            sleep(1)
            shot("\(way)-6-back")
            tour(way, Self.night)
            shot("\(way)-7-rest")
            drag(0.38)
            shot("\(way)-8-restup")
            drag(-0.38)
            sleep(1)
            shot("\(way)-9-restback")
            app.tabBars.buttons["Call it"].firstMatch.tap()
            sleep(2)
            shot("\(way)-a-callit")
            app.tabBars.buttons["My School"].firstMatch.tap()
            sleep(2)
            shot("\(way)-b-restagain")
        }
    }

    /// The look switched with the bar on the screen, and Search and back over the night.
    func testTheRest() {
        for way in ways {
            tour(way, ["-tour.screen", "settings"])
            for look in ["Dark", "Light"] {
                app.buttons[look].firstMatch.tap()
                sleep(2)
                shot("\(way)-c-\(look.lowercased())")
            }
            tour(way, Self.night + Self.large)
            for tab in ["Search", "My School"] {
                let one = app.buttons[tab].firstMatch
                if one.waitForExistence(timeout: 5) {
                    one.tap()
                    sleep(2)
                    shot("\(way)-d-\(tab == "Search" ? "search" : "searched")")
                }
            }
        }
    }

    /// The search field's own clear button, soon after the letters and long after.
    func testTheSearch() {
        for way in ways {
            tour(way, ["-tour.screen", "search", "-tour.schools", "two", "-tour.recent", "shown"])
            let field = app.searchFields.firstMatch
            guard field.waitForExistence(timeout: 5) else {
                XCTFail("no search field, \(way)")
                continue
            }
            field.tap()
            sleep(1)
            field.typeText("syn")
            sleep(1)
            shot("\(way)-clear-soon")
            sleep(6)
            shot("\(way)-clear-later")
            print("clear button, \(way): \(field.buttons.count) in the field")
        }
    }

    /// The counts of all five places, none of them over two lines.
    func testTheCounts() {
        for place in 1...5 {
            for (size, words) in [("", []), ("-xxxl", Self.large)] {
                tour("now", ["-tour.screen", "myschool", "-tour.fixture", "tour-night", "-tour.read", "live", "-tour.habit", String(place)] + words)
                drag(0.38)
                shot("counts-\(place)\(size)")
            }
        }
    }

    /// The pages, as they are now and with the tint on each of them.
    func testThePages() {
        for way in ways {
            tour(way, ["-tour.screen", "settings", "-tour.schools", "two"])
            shot("page-settings-\(way)")
            drag(0.4)
            shot("page-settings2-\(way)")
            tour(way, ["-tour.screen", "callit", "-tour.callit", "picked"])
            shot("page-callit-\(way)")
            tour(way, ["-tour.screen", "settings", "-tour.page", "tour-night", "-tour.habit", "2"])
            shot("page-school-\(way)")
            tour(way, ["-tour.screen", "myschool", "-tour.fixture", "tour-before", "-tour.read", "live", "-tour.habit", "5", "-tour.why", "rows"])
            shot("page-why-\(way)")
            tour(way, ["-tour.screen", "search", "-tour.schools", "two", "-tour.recent", "shown"])
            shot("page-search-\(way)")
            let field = app.searchFields.firstMatch
            if field.waitForExistence(timeout: 5) {
                field.tap()
                sleep(1)
                field.typeText("syn")
                sleep(1)
                shot("page-searched-\(way)")
            }
            tour(way, ["-tour.screen", "map", "-tour.camera", "national", "-tour.lights", "storm"])
            sleep(4)
            shot("page-map-\(way)")
            for menu in app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'map' OR label CONTAINS[c] 'layer'")).allElementsBoundByIndex where menu.isHittable && menu.frame.minX > app.frame.width / 2 && menu.frame.maxY < app.frame.height * 0.85 {
                menu.tap()
                sleep(1)
                shot("page-mapmenu-\(way)")
                break
            }
        }
    }
}
