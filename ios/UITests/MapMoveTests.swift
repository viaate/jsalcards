// The map behind My School's panel and Call it's, moved by a finger: who moves, and who does not. One finger on the
// map moves the map and never the panel, however near the panel's edge it starts; one on the panel's grabber moves
// the panel and never the map. The school's marker is no element, but its callout is, and it stands right over
// the marker: where the callout is says where the map is. The round button "Back to your school" is there only
// while the map is moved. And what a tap there does: a school's light opens its card, empty map the Map tab at the
// same place.
//
// Each test starts the app once on My School with a made-up closed day over the made-up town (-tour.fixture
// tour-closed-next, -tour.lights town: Tour/TourMap.swift), the one that goes to Call it with the tour's game too.
// Nothing is read or sent. On such a launch the way back is a cut, as for a person who asked for less motion. A
// light is no element: the two tapped stand at 329, 79 and 236, 173 behind My School on the iPhone 17 Pro this job
// runs, which the pictures' check reads too (tools/pixels.swift, townPoints). What each step found is printed,
// starting "ui-read", and where one never came true, what is on the screen instead (Telling.swift).

import XCTest

final class MapMoveTests: XCTestCase {
    /// A light with no other near it, and another, behind My School.
    private static let light = CGVector(dx: 329.1, dy: 79.2)
    private static let other = CGVector(dx: 236.1, dy: 173.2)
    /// Empty map under the callout, left of the marker; and by the trailing edge.
    private static let empty = CGVector(dx: 60, dy: 190)

    override func setUp() {
        super.setUp()
        // Each step stands on the one before it.
        continueAfterFailure = false
    }

    /// A drag down on the map, which on the panel would let it down; the button; and the way back.
    @MainActor
    func testAFingerOnTheMapMovesTheMapAndTheButtonTakesItBack() throws {
        let app = start("ui-move-back")
        let start = stands(app, "the map stands at the school")
        let panel: CGFloat = grabber(app).frame.minY
        XCTAssertFalse(back(app).exists, "no button before the map is moved")

        drag(from: MapMoveTests.empty, by: CGVector(dx: -20, dy: 60), in: app)
        let down = moves(app, from: start, "a finger on the map moves it, and the callout with it") { now in now.midY - start.midY > 35 }
        XCTAssertLessThan(down.midY - start.midY, 65, "no farther than the finger")
        XCTAssertLessThan(down.midX, start.midX - 5, "and as far across")
        XCTAssertEqual(grabber(app).frame.minY, panel, accuracy: 0.5, "the panel stays")
        XCTAssertTrue(back(app).waitForExistence(timeout: 10), "the button back is there")
        XCTAssertTrue(back(app).isHittable, "and can be tapped")
        XCTAssertLessThanOrEqual(back(app).frame.maxY, panel, "over the panel")
        XCTAssertFalse(back(app).frame.intersects(down), "clear of the callout")

        // The callout and the lights are one map: a light has gone exactly as far as the callout.
        let light = CGVector(dx: MapMoveTests.light.dx + down.midX - start.midX, dy: MapMoveTests.light.dy + down.midY - start.midY)
        spot(light, in: app).tap()
        XCTAssertTrue(saying("Synthetic Town School 2", in: app).waitForExistence(timeout: 20), "a light is as far from the callout as before")
        let close = app.buttons["Close"].firstMatch
        close.tap()
        goes(close, "its card is closed again")

        back(app).tap()
        let again = moves(app, from: down, "a tap on it takes the map back to the school") { now in abs(now.midY - start.midY) < 1 }
        XCTAssertEqual(again.midX, start.midX, accuracy: 1)
        goes(back(app), "and the button is gone")
        XCTAssertEqual(grabber(app).frame.minY, panel, accuracy: 0.5)
        app.terminate()
    }

    /// Right at the panel's edge: over it the finger is the map's, up and down; on the grabber the panel's. Let
    /// down, the panel leaves the map as it was moved, and a finger moves that map too where the panel was.
    @MainActor
    func testTheEdgeIsBetweenTheMapAndThePanel() throws {
        let app = start("ui-move-edge")
        let start = stands(app, "the map stands at the school")
        let panel: CGFloat = grabber(app).frame.minY

        let edge = CGVector(dx: 201, dy: panel - 6)
        drag(from: edge, by: CGVector(dx: 0, dy: 70), in: app)
        let down = moves(app, from: start, "a finger just over the panel's edge moves the map down") { now in now.midY - start.midY > 40 }
        XCTAssertEqual(grabber(app).frame.minY, panel, accuracy: 0.5, "and not the panel")
        drag(from: edge, by: CGVector(dx: 0, dy: -70), in: app)
        let up = moves(app, from: down, "and up") { now in now.midY - down.midY < -40 }
        XCTAssertEqual(grabber(app).frame.minY, panel, accuracy: 0.5, "and not the page")

        let grip = grabber(app).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        grip.press(forDuration: 0.1, thenDragTo: grip.withOffset(CGVector(dx: 0, dy: 330)), withVelocity: XCUIGestureVelocity.default, thenHoldForDuration: 0.5)
        let raise = app.buttons["Raise the panel"].firstMatch
        XCTAssertTrue(raise.waitForExistence(timeout: 20), "a finger on the grabber moves the panel")
        let kept = stands(app, "with the panel down")
        XCTAssertEqual(kept.midY, up.midY, accuracy: 1, "and not the map")
        XCTAssertEqual(kept.midX, up.midX, accuracy: 1)

        let low: CGFloat = raise.frame.minY
        drag(from: CGVector(dx: 201, dy: 520), by: CGVector(dx: 0, dy: 80), in: app)
        _ = moves(app, from: kept, "where the panel was, a finger moves the map") { now in now.midY - kept.midY > 50 }
        XCTAssertEqual(raise.frame.minY, low, accuracy: 0.5, "and not the panel let down")
        back(app).tap()
        _ = moves(app, from: kept, "and the button takes it back") { now in abs(now.midY - start.midY) < 1 }
        app.terminate()
    }

    /// Two fingers, and a double tap, over a panel let down. The pinch is made on the callout, which lets touches
    /// through to the map: one made on the whole app can put a finger on the tab bar. The school stands under the
    /// callout, so it comes up to the fingers.
    @MainActor
    func testAPinchAndADoubleTapZoomTheMap() throws {
        let app = start("ui-move-pinch")
        let start = stands(app, "the map stands at the school")
        grabber(app).tap()
        let raise = app.buttons["Raise the panel"].firstMatch
        XCTAssertTrue(raise.waitForExistence(timeout: 20), "the panel is let down")
        let low: CGFloat = stillTop(raise)

        callout(app).pinch(withScale: 0.5, velocity: -0.7)
        let far = moves(app, from: start, "a pinch zooms the map out, and the school comes nearer the fingers") { now in now != .zero && start.midY - now.midY > 20 }
        XCTAssertTrue(back(app).waitForExistence(timeout: 10), "the button back is there")
        XCTAssertEqual(raise.frame.minY, low, accuracy: 0.5, "the panel stays")
        back(app).tap()
        _ = moves(app, from: far, "the button takes it back to the usual distance") { now in abs(now.midY - start.midY) < 1 }

        spot(CGVector(dx: 201, dy: 330), in: app).doubleTap()
        _ = moves(app, from: start, "a double tap zooms in: the school goes from it") { now in now.midY - start.midY < -20 || now == .zero }
        back(app).tap()
        _ = moves(app, from: .zero, "and the button takes it back") { now in abs(now.midY - start.midY) < 1 }
        XCTAssertTrue(app.buttons["My School"].firstMatch.isSelected, "neither tap of a double opened the Map tab")
        app.terminate()
    }

    /// A light opens its school's card here, and empty map the Map tab, whose map shows the same place.
    @MainActor
    func testATapOpensTheSchoolOrTheMapTabAtTheSamePlace() throws {
        let app = start("ui-move-tap")
        let map = app.buttons["Map"].firstMatch
        let mySchool = app.buttons["My School"].firstMatch
        let close = app.buttons["Close"].firstMatch
        let first = saying("Synthetic Town School 2", in: app)
        _ = stands(app, "the map stands at the school")

        spot(MapMoveTests.light, in: app).tap()
        XCTAssertTrue(first.waitForExistence(timeout: 20), "a tap on a light opens its school")
        XCTAssertTrue(mySchool.isSelected, "over My School")
        XCTAssertGreaterThanOrEqual(close.frame.minY, grabber(app).frame.minY, "its card leaves the map free, over the panel")
        XCTAssertLessThanOrEqual(first.frame.maxY, map.frame.minY, "and clear of the tab bar")
        XCTAssertFalse(back(app).exists, "and moves no map")
        spot(MapMoveTests.empty, in: app).tap()
        goes(close, "a tap on empty map closes the card")
        XCTAssertTrue(mySchool.isSelected, "and no more")
        // The next tap in the same place is one of its own, not the second of a double.
        Thread.sleep(forTimeInterval: 1)

        spot(MapMoveTests.empty, in: app).tap()
        let opened = NSPredicate(format: "isSelected == true")
        XCTAssertEqual(XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: opened, object: map)], timeout: 20), XCTWaiter.Result.completed, "with none open it opens the Map tab")
        // The middle of what was seen of the map, half way down to the panel at 260, is in the middle of the Map
        // tab's free room now, from 62 to 791.
        let there = CGVector(dx: MapMoveTests.other.dx, dy: MapMoveTests.other.dy - 130 + 426.5)
        spot(there, in: app).tap()
        XCTAssertTrue(saying("Synthetic Town School 3", in: app).waitForExistence(timeout: 20), "at the same place: the other school's light is where it then is")
        app.terminate()
    }

    /// The open iPhone Duo, whose map fills the window beside the panel, drawn small on this phone, with no tabs:
    /// once a finger has moved it, a tap on empty map opens the Map tab there too.
    @MainActor
    func testATapOnTheOpenDuosMovedMapOpensTheMapTab() throws {
        let app = start("ui-move-open", ["-tour.room", "open", "-tour.row", "shown"])
        let start = stands(app, "open, the map stands at the school")
        let place = emptyWhenOpen(start)
        drag(from: place, by: CGVector(dx: -20, dy: 60), in: app)
        _ = moves(app, from: start, "open, a finger moves the map") { now in now.midY - start.midY > 35 }
        XCTAssertTrue(back(app).waitForExistence(timeout: 10), "open, the button back is there")
        XCTAssertTrue(grabber(app).exists, "open, beside My School's panel")

        spot(place, in: app).tap()
        goes(back(app), "open, a tap on empty map leaves My School")
        XCTAssertTrue(app.buttons["Map layers"].firstMatch.waitForExistence(timeout: 20), "open, for the Map tab")
        app.terminate()
    }

    /// Behind Call it on the open Duo a tap on empty map does nothing, as on every phone.
    @MainActor
    func testATapOnTheOpenDuosMapBehindCallItDoesNothing() throws {
        let app = start("ui-move-open-callit", ["-tour.screen", "callit", "-tour.callit", "picked", "-tour.room", "open", "-tour.row", "shown"])
        let callout = saying("Synthetic Middle School B, 64%", in: app)
        XCTAssertTrue(callout.waitForExistence(timeout: 20), "open, the map stands at the school behind Call it")
        let start: CGFloat = stillTop(callout)
        let place = emptyWhenOpen(callout.frame)
        drag(from: place, by: CGVector(dx: -20, dy: 60), in: app)
        XCTAssertTrue(back(app).waitForExistence(timeout: 20), "open, a finger moves the map behind Call it")
        let moved: CGFloat = stillTop(callout)
        XCTAssertGreaterThan(moved - start, 35, "as far as it goes")

        spot(place, in: app).tap()
        Thread.sleep(forTimeInterval: 2)
        XCTAssertTrue(app.buttons["Call it"].firstMatch.isSelected, "open, a tap on empty map leaves Call it there")
        XCTAssertEqual(stillTop(callout), moved, accuracy: 0.5, "open, and its map where it was")
        XCTAssertTrue(back(app).exists)
        app.terminate()
    }

    /// Kept over the tabs, and one map with Call it's: moved there by the same finger, and back by the same button.
    @MainActor
    func testTheMovedMapStaysOverTheTabsAndMovesBehindCallIt() throws {
        let app = start("ui-move-tabs", ["-tour.callit", "picked"])
        let start = stands(app, "the map stands at the school")
        drag(from: MapMoveTests.empty, by: CGVector(dx: -20, dy: 60), in: app)
        let moved = moves(app, from: start, "the map is moved") { now in now.midY - start.midY > 35 }

        app.buttons["Settings"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Settings"].firstMatch.isSelected)
        app.buttons["My School"].firstMatch.tap()
        let kept = stands(app, "back from Settings")
        XCTAssertEqual(kept.midY, moved.midY, accuracy: 1, "the map is as it was moved")
        XCTAssertEqual(kept.midX, moved.midX, accuracy: 1)

        app.buttons["Call it"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Send to a friend"].firstMatch.waitForExistence(timeout: 20) || grabber(app).exists, "Call it is there")
        XCTAssertTrue(back(app).waitForExistence(timeout: 20), "behind Call it the map is moved too")
        let panel: CGFloat = stillTop(grabber(app))
        XCTAssertLessThanOrEqual(back(app).frame.maxY, panel)
        back(app).tap()
        goes(back(app), "the same button takes it back there")
        drag(from: CGVector(dx: 60, dy: panel - 40), by: CGVector(dx: -20, dy: 60), in: app)
        XCTAssertTrue(back(app).waitForExistence(timeout: 20), "and a finger moves it there")
        XCTAssertEqual(grabber(app).frame.minY, panel, accuracy: 0.5, "and not the panel")
        app.buttons["My School"].firstMatch.tap()
        XCTAssertTrue(back(app).waitForExistence(timeout: 20), "one map: it is moved behind My School again")
        app.terminate()
    }
}

extension MapMoveTests {
    @MainActor
    private func start(_ name: String, _ more: [String] = []) -> XCUIApplication {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", "myschool", "-tour.name", name, "-tour.fixture", "tour-closed-next", "-tour.lights", "town"] + more
        app.launchAndDraw()
        return app
    }

    @MainActor
    private func back(_ app: XCUIApplication) -> XCUIElement {
        app.buttons["Back to your school"].firstMatch
    }

    @MainActor
    private func grabber(_ app: XCUIApplication) -> XCUIElement {
        app.buttons["Lower the panel"].firstMatch
    }

    /// Empty map in the open Duo's small room, clear of the callout and of the marker under it.
    private func emptyWhenOpen(_ callout: CGRect) -> CGVector {
        CGVector(dx: callout.midX, dy: callout.maxY + 90)
    }

    /// The callout: the school's name with what is posted, in one element.
    @MainActor
    private func callout(_ app: XCUIApplication) -> XCUIElement {
        saying("Synthetic Middle School B, Closed", in: app)
    }

    @MainActor
    private func saying(_ words: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label BEGINSWITH %@", words)).firstMatch
    }

    @MainActor
    private func spot(_ place: CGVector, in app: XCUIApplication) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(place)
    }

    /// Slower than the 100 points a second from which the map glides on after the finger has gone, as the Map tab's
    /// does: so it goes as far as the finger and no farther. That XCTest holds the finger before letting go does
    /// not take its speed away.
    @MainActor
    private func drag(from place: CGVector, by way: CGVector, in app: XCUIApplication) {
        let start = spot(place, in: app)
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(way), withVelocity: XCUIGestureVelocity(80), thenHoldForDuration: 0.5)
    }

    /// The callout's frame; none where VoiceOver would not find it.
    @MainActor
    private func place(_ app: XCUIApplication) -> CGRect {
        let one = callout(app)
        guard one.exists, let seen = try? one.snapshot() else {
            return .zero
        }
        return seen.frame
    }

    @MainActor
    private func stands(_ app: XCUIApplication, _ what: String) -> CGRect {
        XCTAssertTrue(callout(app).waitForExistence(timeout: 20), "not so: \(what)")
        return moves(app, from: .zero, what) { now in now != .zero }
    }

    /// Waits until the callout stands still where it is asked to be, and gives its frame.
    @MainActor
    private func moves(_ app: XCUIApplication, from before: CGRect, _ what: String, _ isThere: (CGRect) -> Bool) -> CGRect {
        var last = CGRect.null
        for _ in 1...30 {
            let now: CGRect = place(app)
            if now == last && isThere(now) {
                print("ui-read\tmap-move\t\(what): from \(before) to \(now)")
                return now
            }
            last = now
            Thread.sleep(forTimeInterval: 0.5)
        }
        app.tell(what, [("the callout", callout(app)), ("the button back", back(app)), ("the grabber", grabber(app))])
        XCTFail("not so: \(what): from \(before) to \(last)")
        return last
    }

    /// The top edge of something that may still be on its way.
    @MainActor
    private func stillTop(_ element: XCUIElement) -> CGFloat {
        var last: CGFloat = -1
        for _ in 1...30 {
            let now: CGFloat = element.exists ? element.frame.minY : -1
            if now >= 0 && abs(now - last) < 0.5 {
                return now
            }
            last = now
            Thread.sleep(forTimeInterval: 0.5)
        }
        return last
    }

    @MainActor
    private func goes(_ element: XCUIElement, _ what: String) {
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
        let holds = XCTWaiter().wait(for: [gone], timeout: 20) == XCTWaiter.Result.completed
        print("ui-read\tmap-move\t\(what): \(holds ? "yes" : "no")")
        XCTAssertTrue(holds, "not so: \(what)")
    }
}
