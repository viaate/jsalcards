// A tap on the map, by hand (lead R37, R38): a school's light opens its card, which makes the school the
// home school, saves it, or closes; a tap between several zooms the map in and opens none; a tap on
// empty map closes a card; and a drag opens nothing.
//
// Each test starts the app once with the made-up storm on the Map tab at the site's home view
// (-tour.camera national, -tour.lights storm: Tour/TourMap.swift), and with two made-up schools
// saved in a settings store of the tour's own (-tour.schools two), so nothing is read or sent.
//
// These tests tap places on the screen, since a light is no element: a school's light is where the
// home view of the phone the job runs, the iPhone 17 Pro, puts it. The school is the storm's fiftieth,
// Synthetic Middle School 49, delayed, whose light stands at 255.6, 392.5 with no other within 7
// points, so the finger is on it alone. A tap at 248, 384 is on no light and near several, and the map
// it zooms to has that same school's light within a finger's reach of 269.8, 542, where the country
// has none (SnowlightCore's MapTapTests makes the same taps, and each a point to every side). Every
// other step taps an element and waits for its state. What each step found is printed, starting "ui-read",
// and where one never came true, what is on the screen instead (Telling.swift).

import XCTest

final class MapTapTests: XCTestCase {
    /// How long a step waits before the test gives up. The slow start of a cold simulator is waited
    /// for before the first one (`launchAndDraw`).
    private static let patience: TimeInterval = 20
    private static let light = CGVector(dx: 255.6, dy: 392.5)
    /// Between several lights, and where the school's light is once the map has zoomed in on them.
    private static let several = CGVector(dx: 248, dy: 384)
    private static let closer = CGVector(dx: 269.8, dy: 542)
    /// The Pacific, far from every light.
    private static let empty = CGVector(dx: 40, dy: 560)

    override func setUp() {
        super.setUp()
        // Each step stands on the one before it.
        continueAfterFailure = false
    }

    @MainActor
    func testATapOnALightOpensItsSchool() throws {
        let app = start("ui-map-tap")
        let card = openCard(in: app)
        let asHome = button("Home school, opens first", in: app)
        let asSaved = button("Save this school", in: app)
        XCTAssertFalse(card.exists, "no card before a tap")

        tap(MapTapTests.light, in: app)
        expect(card, "a tap on a light opens its school")
        for said in ["Synthetic District One", "Delayed start today", "Tuesday, January 12"] {
            XCTAssertTrue(card.label.contains(said), "the card says \(said): \(card.label)")
        }
        expect(asHome, "it offers it as the home school")
        expect(asSaved, "and as a saved one")
        XCTAssertFalse(asHome.frame.intersects(button("Show my area", in: app).frame), "clear of the map's own buttons")

        asSaved.tap()
        expectGone(asSaved, "saved, it is offered no more")
        XCTAssertTrue(card.exists, "and the card stays")
        asHome.tap()
        expectGone(card, "as the home school the card is done")
        let mySchool = button("My School", in: app)
        expect(mySchool, "and the app goes on")
        XCTAssertTrue(mySchool.isSelected, "to My School")
        app.terminate()
    }

    /// As on the site: nothing opens, the map comes closer, and there a tap means one school.
    @MainActor
    func testATapBetweenSeveralSchoolsZoomsIn() throws {
        let app = start("ui-map-several")
        let card = openCard(in: app)
        let close = button("Close", in: app)

        tap(MapTapTests.several, in: app)
        XCTAssertFalse(close.waitForExistence(timeout: 3), "a tap that could mean several schools opens none")
        print("ui-read\tmap-tap\ta tap between several schools opens none: yes")
        tap(MapTapTests.closer, in: app)
        expect(card, "the map has zoomed in: the next tap opens the one school there")
        app.terminate()
    }

    @MainActor
    func testTheCardClosesAndADragOpensNone() throws {
        let app = start("ui-map-close")
        let card = openCard(in: app)
        let close = button("Close", in: app)

        tap(MapTapTests.light, in: app)
        expect(close, "the card has a close button")
        close.tap()
        expectGone(card, "which closes it")

        tap(MapTapTests.light, in: app)
        expect(card, "the same light opens it again")
        tap(MapTapTests.empty, in: app)
        expectGone(card, "a tap on empty map closes it")

        let from = spot(MapTapTests.light, in: app)
        from.press(forDuration: 0.05, thenDragTo: spot(MapTapTests.empty, in: app))
        XCTAssertFalse(card.waitForExistence(timeout: 3), "a drag from a light opens nothing")
        print("ui-read\tmap-tap\ta drag from a light opens nothing: yes")
        app.terminate()
    }
}

extension MapTapTests {
    @MainActor
    private func start(_ name: String) -> XCUIApplication {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = [
            "-tour.screen", "map", "-tour.name", name, "-tour.camera", "national", "-tour.lights", "storm", "-tour.schools", "two",
        ]
        app.launchAndDraw()
        // The map's one element has its label from the moment the map stands at its home view.
        let map = app.descendants(matching: XCUIElement.ElementType.any)
            .matching(NSPredicate(format: "label == %@", "Map of weather school closings")).firstMatch
        expect(map, "the map is there")
        return app
    }

    /// The card: the one element that says the school's name.
    @MainActor
    private func openCard(in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: XCUIElement.ElementType.any)
            .matching(NSPredicate(format: "label BEGINSWITH %@", "Synthetic Middle School 49")).firstMatch
    }

    @MainActor
    private func button(_ label: String, in app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    @MainActor
    private func spot(_ place: CGVector, in app: XCUIApplication) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(place)
    }

    @MainActor
    private func tap(_ place: CGVector, in app: XCUIApplication) {
        spot(place, in: app).tap()
    }

    @MainActor
    private func expect(_ element: XCUIElement, _ what: String) {
        let holds = element.waitForExistence(timeout: MapTapTests.patience)
        print("ui-read\tmap-tap\t\(what): \(holds ? "yes" : "no")")
        if !holds {
            XCUIApplication().tell(what, [("what was waited for", element)])
        }
        XCTAssertTrue(holds, "not so: \(what)")
    }

    @MainActor
    private func expectGone(_ element: XCUIElement, _ what: String) {
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
        let holds = XCTWaiter().wait(for: [gone], timeout: MapTapTests.patience) == XCTWaiter.Result.completed
        print("ui-read\tmap-tap\t\(what): \(holds ? "yes" : "no")")
        if !holds {
            XCUIApplication().tell(what, [("what was waited for", element)])
        }
        XCTAssertTrue(holds, "not so: \(what)")
    }
}
