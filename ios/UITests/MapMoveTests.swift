// The map behind My School's panel and Call it's, moved by a finger: who moves, and who does not. One finger on My
// School's map moves the map and lets the panel down to one row, however near the panel's edge it starts; one on the panel's
// grabber moves the panel and never the map. Behind Call it the panel stays. While the page is up, the school's callout
// says where the map is: it stands right over the marker, which is no element. With the panel down there is none, and a light
// says it: it must be tappable exactly where the finger took it. The round button "Back to your school" is there only while
// the panel is down, or behind Call it the map moved; on the open iPhone Duo always.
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
    /// How far My School's panel goes down.
    private static let wayDown: CGFloat = 437

    override func setUp() {
        super.setUp()
        // Each step stands on the one before it.
        continueAfterFailure = false
    }

    /// A drag on the map moves it and lets the panel down to its one row; the arrow brings both back.
    @MainActor
    func testAFingerOnTheMapMovesTheMapAndTheButtonTakesItBack() throws {
        let app = start("ui-move-back")
        let start = stands(app, "the map stands at the school")
        let panel: CGFloat = grabber(app).frame.minY
        XCTAssertFalse(back(app).exists, "no button before the map is moved")

        drag(from: MapMoveTests.empty, by: CGVector(dx: -20, dy: 60), in: app)
        let low = lowered(app, "a finger on the map lets the panel down")
        XCTAssertEqual(low - panel, MapMoveTests.wayDown, accuracy: 4, "to one row")
        goes(callout(app), "the row says the name, and the callout no more")
        XCTAssertTrue(back(app).waitForExistence(timeout: 10), "the button back is there")
        XCTAssertTrue(back(app).isHittable, "and can be tapped")
        XCTAssertLessThanOrEqual(back(app).frame.maxY, low, "over the panel")

        // The map has gone exactly as far as the finger: a light is where that took it.
        spot(CGVector(dx: MapMoveTests.light.dx - 20, dy: MapMoveTests.light.dy + 60), in: app).tap()
        XCTAssertTrue(saying("Synthetic Town School 2", in: app).waitForExistence(timeout: 20), "a light is as far as the finger went")
        let close = app.buttons["Close"].firstMatch
        close.tap()
        goes(close, "its card is closed again")
        XCTAssertEqual(lowered(app, "over the row"), low, accuracy: 0.5)

        back(app).tap()
        let again = moves(app, from: .zero, "a tap on it takes the map back to the school") { now in abs(now.midY - start.midY) < 1 }
        XCTAssertEqual(again.midX, start.midX, accuracy: 1)
        goes(back(app), "and the button is gone")
        XCTAssertEqual(stillTop(grabber(app)), panel, accuracy: 0.5, "with the page up")
        Thread.sleep(forTimeInterval: 3)
        XCTAssertEqual(place(app).midY, start.midY, accuracy: 1, "and there it stays")
        XCTAssertEqual(grabber(app).frame.minY, panel, accuracy: 0.5)
        app.terminate()
    }

    /// Right at the panel's edge: over it the finger is the map's; on the grabber the panel's. Let
    /// down, the panel leaves the map as it was, and a finger moves that map too where the panel was.
    @MainActor
    func testTheEdgeIsBetweenTheMapAndThePanel() throws {
        let app = start("ui-move-edge")
        let start = stands(app, "the map stands at the school")
        let panel: CGFloat = grabber(app).frame.minY

        drag(from: CGVector(dx: 201, dy: panel - 6), by: CGVector(dx: 0, dy: 70), in: app)
        let low = lowered(app, "a finger just over the panel's edge is the map's")
        back(app).tap()
        _ = moves(app, from: .zero, "and the button takes it back") { now in abs(now.midY - start.midY) < 1 }

        let grip = grabber(app).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        grip.press(forDuration: 0.1, thenDragTo: grip.withOffset(CGVector(dx: 0, dy: 330)), withVelocity: XCUIGestureVelocity.default, thenHoldForDuration: 0.5)
        XCTAssertEqual(lowered(app, "a finger on the grabber moves the panel"), low, accuracy: 0.5)
        let close = app.buttons["Close"].firstMatch
        spot(MapMoveTests.light, in: app).tap()
        XCTAssertTrue(saying("Synthetic Town School 2", in: app).waitForExistence(timeout: 20), "and not the map: a light is where it was")
        close.tap()
        goes(close, "its card is closed again")

        drag(from: CGVector(dx: 201, dy: 520), by: CGVector(dx: 0, dy: 80), in: app)
        spot(CGVector(dx: MapMoveTests.light.dx, dy: MapMoveTests.light.dy + 80), in: app).tap()
        XCTAssertTrue(saying("Synthetic Town School 2", in: app).waitForExistence(timeout: 20), "where the panel was, a finger moves the map")
        close.tap()
        goes(close, "its card is closed again")
        XCTAssertEqual(lowered(app, "and not the panel let down"), low, accuracy: 0.5)
        back(app).tap()
        _ = moves(app, from: .zero, "and the button takes both back") { now in abs(now.midY - start.midY) < 1 }
        XCTAssertEqual(stillTop(grabber(app)), panel, accuracy: 0.5)
        app.terminate()
    }

    /// Two fingers, and a double tap. The pinch is made on the callout, and with the panel down on the key, which both let
    /// touches through to the map: one made on the whole app or map can put a finger on the tab bar.
    @MainActor
    func testAPinchAndADoubleTapZoomTheMap() throws {
        let app = start("ui-move-pinch")
        let start = stands(app, "the map stands at the school")
        let first = saying("Synthetic Town School 2", in: app)
        let close = app.buttons["Close"].firstMatch
        /// The light is not where it was; a card that the look for it has opened is closed.
        func away(_ what: String) {
            spot(MapMoveTests.light, in: app).tap()
            Thread.sleep(forTimeInterval: 2)
            XCTAssertFalse(first.exists, "\(what): the light is not where it was")
            if close.exists {
                close.tap()
                goes(close, "what else was tapped there is closed")
            }
        }

        callout(app).pinch(withScale: 0.5, velocity: -0.7)
        let low = lowered(app, "a pinch lets the panel down")
        away("and zooms the map out")
        back(app).tap()
        _ = moves(app, from: .zero, "the button takes the map back") { now in abs(now.midY - start.midY) < 1 }

        spot(CGVector(dx: 201, dy: 210), in: app).doubleTap()
        XCTAssertEqual(lowered(app, "a double tap lets the panel down"), low, accuracy: 0.5)
        away("and zooms in")
        back(app).tap()
        _ = moves(app, from: .zero, "the button takes the map back again") { now in abs(now.midY - start.midY) < 1 }

        grabber(app).tap()
        XCTAssertEqual(lowered(app, "the panel is let down"), low, accuracy: 0.5)
        saying("Legend", in: app).pinch(withScale: 0.5, velocity: -0.7)
        away("a pinch zooms that map out")
        XCTAssertEqual(lowered(app, "the panel stays"), low, accuracy: 0.5)
        back(app).tap()
        _ = moves(app, from: .zero, "the button takes it back to the usual distance") { now in abs(now.midY - start.midY) < 1 }
        spot(MapMoveTests.light, in: app).tap()
        XCTAssertTrue(first.waitForExistence(timeout: 20), "where the light is where it was")
        XCTAssertTrue(app.buttons["My School"].firstMatch.isSelected, "and all of it on My School")
        app.terminate()
    }

    /// A light opens its school's card in the row's place, and a tap on empty map lets the panel down, with the map still.
    @MainActor
    func testATapOpensTheSchoolOrLetsThePanelDown() throws {
        let app = start("ui-move-tap")
        let settings = app.buttons["Settings"].firstMatch
        let mySchool = app.buttons["My School"].firstMatch
        let close = app.buttons["Close"].firstMatch
        let first = saying("Synthetic Town School 2", in: app)
        let start = stands(app, "the map stands at the school")
        let panel: CGFloat = grabber(app).frame.minY

        spot(MapMoveTests.light, in: app).tap()
        XCTAssertTrue(first.waitForExistence(timeout: 20), "a tap on a light opens its school")
        XCTAssertTrue(mySchool.isSelected, "over My School")
        XCTAssertGreaterThan(stillTop(close), panel, "its card leaves the map free")
        XCTAssertLessThanOrEqual(first.frame.maxY, settings.frame.minY, "and clear of the tab bar")
        XCTAssertFalse(row(app).isHittable, "in the row's place")
        XCTAssertFalse(row(app).exists, "and the row is out of the page while the card covers it")
        spot(MapMoveTests.empty, in: app).tap()
        goes(close, "a tap on empty map closes the card")
        let low = lowered(app, "and the row is there")
        XCTAssertTrue(row(app).isHittable)
        back(app).tap()
        _ = moves(app, from: .zero, "the button brings the page back") { now in abs(now.midY - start.midY) < 1 }
        // The next tap in the same place is one of its own, not the second of a double.
        Thread.sleep(forTimeInterval: 1)

        spot(MapMoveTests.empty, in: app).tap()
        XCTAssertEqual(lowered(app, "with none open it lets the panel down"), low, accuracy: 0.5)
        spot(MapMoveTests.other, in: app).tap()
        XCTAssertTrue(saying("Synthetic Town School 3", in: app).waitForExistence(timeout: 20), "and moves no map: the other school's light is where it was")
        XCTAssertTrue(mySchool.isSelected)
        XCTAssertFalse(row(app).exists, "and the row that was there is out of the page under that card too")
        app.terminate()
    }

    /// The open iPhone Duo, whose map fills the window beside the panel, drawn small on this phone, with no tabs:
    /// the button is always there, and a tap on empty map does nothing.
    @MainActor
    func testATapOnTheOpenDuosMovedMapDoesNothing() throws {
        let app = start("ui-move-open", ["-tour.room", "open", "-tour.row", "shown"])
        let start = stands(app, "open, the map stands at the school")
        XCTAssertTrue(back(app).waitForExistence(timeout: 10), "open, the button back is there")
        XCTAssertTrue(app.buttons["Map layers"].firstMatch.exists, "open, and the layers")
        let place = emptyWhenOpen(start)
        drag(from: place, by: CGVector(dx: -20, dy: 60), in: app)
        let moved = moves(app, from: start, "open, a finger moves the map") { now in now.midY - start.midY > 35 }
        let panel: CGFloat = stillTop(grabber(app))

        spot(place, in: app).tap()
        Thread.sleep(forTimeInterval: 2)
        XCTAssertEqual(stands(app, "open, after a tap on empty map").midY, moved.midY, accuracy: 0.5, "open, it leaves the map as it is")
        XCTAssertEqual(grabber(app).frame.minY, panel, accuracy: 0.5, "open, and the panel")
        back(app).tap()
        _ = moves(app, from: moved, "open, the button takes the map back") { now in abs(now.midY - start.midY) < 1 }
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

    /// On the open Duo the app may take the map from a finger that is still on it, as a second finger does that opens Search. Once
    /// the engine's gestures were switched off under a finger it never told of a move again: so the map is taken, given back,
    /// and then moves and comes back as ever. My School starts anew, and its button back is always there; behind Call it the
    /// map stays where it was left, and the button comes and goes.
    @MainActor
    func testTheMapTakenFromAFingerMovesAgain() throws {
        for (screen, more, says) in [("myschool", [], nil), ("callit", ["-tour.callit", "picked"], "Synthetic Middle School B, 64%")] as [(String, [String], String?)] {
            let app = start("ui-move-taken-" + screen, ["-tour.screen", screen, "-tour.room", "open", "-tour.row", "shown", "-tour.takes", "search"] + more)
            let comes: Bool = says != nil
            let callout = says.map { words in saying(words, in: app) } ?? self.callout(app)
            XCTAssertTrue(callout.waitForExistence(timeout: 20), "\(screen): the map stands at the school")
            let start: CGFloat = stillTop(callout)
            let place = emptyWhenOpen(callout.frame)
            let finger = spot(place, in: app)
            finger.press(forDuration: 0.1, thenDragTo: finger.withOffset(CGVector(dx: -20, dy: 60)), withVelocity: XCUIGestureVelocity(40), thenHoldForDuration: 3)
            XCTAssertTrue(callout.waitForExistence(timeout: 20), "\(screen): back there, the finger gone")
            if comes {
                XCTAssertGreaterThan(stillTop(callout) - start, 10, "\(screen): the map is where the finger left it")
                back(app).tap()
                goes(back(app), "\(screen): the button took it back, and is gone")
            }
            XCTAssertEqual(stillTop(callout), start, accuracy: 1, "\(screen): the map is at the school")

            for turn in ["once", "twice"] {
                drag(from: place, by: CGVector(dx: -20, dy: 60), in: app)
                XCTAssertTrue(back(app).waitForExistence(timeout: 20), "\(screen): the button back is there, \(turn)")
                XCTAssertGreaterThan(stillTop(callout) - start, 35, "\(screen): a finger moves it, \(turn)")
                back(app).tap()
                if comes {
                    goes(back(app), "\(screen): and is gone, \(turn)")
                }
                XCTAssertEqual(stillTop(callout), start, accuracy: 1, "\(screen): and takes it back, \(turn)")
            }
            app.terminate()
        }
    }

    /// Whoever leaves My School finds its page up again and the map at the school. Behind Call it the same map is moved
    /// by the same finger, past a panel that stays, and is back by the same button.
    @MainActor
    func testLeavingBringsThePageBackAndTheMapMovesBehindCallIt() throws {
        let app = start("ui-move-tabs", ["-tour.callit", "picked"])
        let start = stands(app, "the map stands at the school")
        let page: CGFloat = grabber(app).frame.minY
        drag(from: MapMoveTests.empty, by: CGVector(dx: -20, dy: 60), in: app)
        _ = lowered(app, "the map is moved and the panel down")

        app.buttons["Settings"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Settings"].firstMatch.isSelected)
        app.buttons["My School"].firstMatch.tap()
        let kept = stands(app, "back from Settings")
        XCTAssertEqual(kept.midY, start.midY, accuracy: 1, "the map is at the school again")
        XCTAssertEqual(kept.midX, start.midX, accuracy: 1)
        XCTAssertEqual(stillTop(grabber(app)), page, accuracy: 0.5, "and the page up")
        XCTAssertFalse(back(app).exists)

        app.buttons["Call it"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Send to a friend"].firstMatch.waitForExistence(timeout: 20) || grabber(app).exists, "Call it is there")
        let panel: CGFloat = stillTop(grabber(app))
        XCTAssertFalse(back(app).exists, "behind Call it the map is at the school too")
        drag(from: CGVector(dx: 60, dy: panel - 40), by: CGVector(dx: -20, dy: 60), in: app)
        XCTAssertTrue(back(app).waitForExistence(timeout: 20), "a finger moves it there")
        XCTAssertLessThanOrEqual(back(app).frame.maxY, panel)
        XCTAssertEqual(grabber(app).frame.minY, panel, accuracy: 0.5, "and not the panel")
        back(app).tap()
        goes(back(app), "the same button takes it back there")
        drag(from: CGVector(dx: 60, dy: panel - 40), by: CGVector(dx: -20, dy: 60), in: app)
        XCTAssertTrue(back(app).waitForExistence(timeout: 20), "moved once more")

        app.buttons["My School"].firstMatch.tap()
        let last = stands(app, "back from Call it")
        XCTAssertEqual(last.midY, start.midY, accuracy: 1, "one map: at the school behind My School")
        XCTAssertFalse(back(app).exists)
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

    /// The one row of a panel let down.
    @MainActor
    private func row(_ app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Synthetic Middle School B")).firstMatch
    }

    /// Waits until the panel is let down and still, and gives its grabber's top edge.
    @MainActor
    private func lowered(_ app: XCUIApplication, _ what: String) -> CGFloat {
        let raise = app.buttons["Raise the panel"].firstMatch
        let isThere = raise.waitForExistence(timeout: 20)
        if !isThere {
            app.tell(what, [("the callout", callout(app)), ("the button back", back(app)), ("the grabber", grabber(app))])
        }
        XCTAssertTrue(isThere, "not so: \(what)")
        let top: CGFloat = stillTop(raise)
        print("ui-read\tmap-move\t\(what): at \(top)")
        return top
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

    /// Slower than the 100 points a second from which the map glides on after the finger has gone:
    /// so it goes as far as the finger and no farther. That XCTest holds the finger before letting go does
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
