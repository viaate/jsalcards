// A tap on the map, by hand (lead R37, R38): a school's light opens its card, which makes the school the
// home school, saves it, or closes; a tap between several zooms the map in and opens none; a tap on
// empty map closes a card; and a drag opens nothing. And the list of saved schools in the panel over the same map (lead
// R39): it says each one's day, the panel goes down and up, and a tap on a row opens that school's page and changes
// no school. And My School over the map's plain ground, with no live map to move: a tap there, or on the card of the
// schools around, lets its panel down. The live map there is moved in MapMoveTests.
//
// Two tests start with no school saved, on Pick, and tap "Not now"; each starts the app a second time with what the
// first start kept (-tour.schools kept: Tour/TourSchools.swift). Each other test but the last starts the app once with the made-up storm on My School's map, the panel down, at the site's home view
// (-tour.camera national, -tour.lights storm: Tour/TourMap.swift), and with two made-up schools
// saved in a settings store of the tour's own (-tour.schools two), so nothing is read or sent. No day is
// known of those two, so the panel has no list there but the one with -tour.schools storm: three of the
// storm's own schools (Tour/TourDays.swift). The last starts on My School with a made-up closed day
// (-tour.fixture tour-closed-next), over the map's plain ground.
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
    /// Where a finger that starts there drags the map to: past how far the map may go, so one side of the country leaves its room.
    private static let moved = CGVector(dx: 190, dy: 560)
    /// The ground over My School's panel, left of the school's marker and under its callout.
    private static let behind = CGVector(dx: 50, dy: 200)

    override func setUp() {
        super.setUp()
        // Each step stands on the one before it.
        continueAfterFailure = false
    }

    @MainActor
    func testATapOnALightOpensItsSchool() throws {
        let app = start("ui-map-tap")
        let card = openCard(in: app)
        let asHome = button("Make this my home school", in: app)
        let asSaved = button("Save this school", in: app)
        XCTAssertFalse(card.exists, "no card before a tap")

        tap(MapTapTests.light, in: app)
        expect(card, "a tap on a light opens its school")
        for said in ["Synthetic District One", "Delayed start today", "Tuesday, January 12"] {
            XCTAssertTrue(card.label.contains(said), "the card says \(said): \(card.label)")
        }
        expect(asHome, "it offers it as the home school")
        expect(asSaved, "and as a saved one")
        XCTAssertFalse(asHome.frame.intersects(button("Back to your school", in: app).frame), "clear of the map's own buttons")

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

    /// "Not now" on Pick (lead, Dec 25, 2026): the whole country's map with its lights and no school, its row and
    /// Call it's button back to Pick, a tapped school's card, that school as the home school, and a second
    /// start with it, which opens to My School as ever.
    @MainActor
    func testNotNowOpensTheCountryAndASchoolIsPickedThere() throws {
        let app = notNow("ui-map-not-now", lights: "country")
        let title = saying("Pick your school", in: app)
        expect(saying("Map of weather school closings", in: app), "the map is there")
        expect(saying(startingWith: "Tuesday, January 12", in: app), "with its day")
        let back = button("Show the whole country", in: app)
        XCTAssertFalse(back.exists, "and no button back to the whole country, which is in view")
        XCTAssertFalse(app.buttons["Back to your school"].exists, "nor to a school")
        spot(MapTapTests.empty, in: app).press(forDuration: 0.05, thenDragTo: spot(MapTapTests.moved, in: app))
        expect(back, "the map moved, the button is there")
        XCTAssertTrue(back.isHittable, "and can be tapped")
        back.tap()
        expectGone(back, "it goes back to the whole country, and is gone")
        let mySchool = button("My School", in: app)
        XCTAssertTrue(mySchool.isSelected, "it is My School")

        for tab in ["My School", "Call it"] {
            button(tab, in: app).tap()
            expect(button("Pick your school", in: app), "\(tab) offers Pick")
        }
        button("Pick your school", in: app).tap()
        expect(button("Continue", in: app), "which opens it again")
        button("Not now", in: app).tap()
        expectGone(button("Continue", in: app), "and is left")
        button("Settings", in: app).tap()
        let pick = button("Pick your school", in: app)
        expect(pick, "Settings offers Pick too")
        XCTAssertTrue(pick.isHittable, "where it can be tapped")
        pick.tap()
        expect(button("Continue", in: app), "which opens it from there")
        button("Not now", in: app).tap()
        expectGone(button("Continue", in: app), "and is left again")
        // From Settings it is left for the map.
        XCTAssertTrue(mySchool.isSelected, "for the map")

        let card = openCard(in: app)
        tap(MapTapTests.light, in: app)
        expect(card, "a tap on a light opens its school")
        button("Make this my home school", in: app).tap()
        expectGone(card, "as the home school the card is done")
        expect(mySchool, "and the app goes on")
        XCTAssertTrue(mySchool.isSelected, "on My School")
        XCTAssertFalse(title.exists, "which has its school")
        app.terminate()

        let again = startAgain("ui-map-not-now-again", lights: "storm")
        expect(button("My School", in: again), "a second start")
        XCTAssertTrue(button("My School", in: again).isSelected, "opens to My School")
        XCTAssertFalse(button("Continue", in: again).exists, "and Pick is not there")
        XCTAssertFalse(saying("Pick your school", in: again).exists, "nor asked for")
        again.terminate()
    }

    /// The start after "Not now", with no network: the map at once, no Pick, and the line that says why no school
    /// is on it.
    @MainActor
    func testAStartOfflineAfterNotNow() throws {
        notNow("ui-map-later", lights: "country").terminate()
        let app = startAgain("ui-map-later-offline", lights: "offline")
        expect(saying("You\u{2019}re offline", in: app), "the map says that the phone is offline")
        XCTAssertTrue(button("My School", in: app).isSelected, "the app opens on My School")
        XCTAssertTrue(button("Pick your school", in: app).isHittable, "whose row asks for a school")
        XCTAssertFalse(button("Continue", in: app).exists, "Pick does not come back")
        tap(MapTapTests.light, in: app)
        XCTAssertFalse(button("Close", in: app).waitForExistence(timeout: 3), "no school is lit, and none opens")
        app.terminate()
    }

    /// The layers button: its menu has the two maps, the closings' ticked, and the roads. Tomorrow's chances change the day
    /// over the map and the key under it; the roads go off and on; and the map's credit stays where it is.
    @MainActor
    func testTheLayersMenu() throws {
        let app = start("ui-map-layers")
        let layers = button("Map layers", in: app)
        let credit = button("Map attribution", in: app)
        expect(layers, "the layers button is there")
        expect(credit, "and the map's credit")
        expect(saying(startingWith: "Delayed", in: app), "the key says the closings' statuses")
        XCTAssertLessThan(layers.frame.maxY, button("Back to your school", in: app).frame.minY, "the layers button stands over the one back to the school")

        layers.tap()
        let chance = button("Chance for tomorrow", in: app)
        expect(chance, "its menu has tomorrow's chances")
        XCTAssertTrue(button("Closings today", in: app).exists, "the closings")
        XCTAssertTrue(button("Roads", in: app).exists, "and the roads")
        chance.tap()
        expect(saying(startingWith: "Wednesday, January 13", in: app), "the day is tomorrow")
        expect(saying("30%+", in: app), "and the key says the chances' steps")
        expectGone(saying(startingWith: "Delayed", in: app), "in the statuses' place")
        XCTAssertTrue(credit.exists, "the credit is still there")

        layers.tap()
        let roads = button("Roads", in: app)
        expect(roads, "the menu opens again")
        roads.tap()
        expect(layers, "with the roads off the map is there")
        layers.tap()
        expect(button("Closings today", in: app), "and the menu again")
        button("Closings today", in: app).tap()
        expect(saying(startingWith: "Delayed", in: app), "the closings are back")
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

    /// Every saved school's day at a glance, over the tab bar; the panel let down to its one row, up to the page and
    /// back to the list; a row opens its school's page, with the home school as it was; and the home school's row brings its page up.
    @MainActor
    func testTheSavedSchoolsAndOneOfTheirPages() throws {
        let app = start("ui-map-saved", schools: "storm", ["-tour.stands", "list"])
        let home = button(startingWith: "Synthetic Middle School B", in: app)
        let second = button(startingWith: "Synthetic Middle School 49", in: app)
        let third = button(startingWith: "Synthetic Middle School 10", in: app)
        let bar = button("Settings", in: app)
        expect(home, "the first saved school is listed")
        for (row, said) in [(home, "Closed today"), (second, "Delayed start today"), (third, "No closing or delay on file")] {
            XCTAssertTrue(row.label.contains(said), "its row says \(said): \(row.label)")
            XCTAssertTrue(row.isHittable)
            XCTAssertLessThanOrEqual(row.frame.maxY, bar.frame.minY + 1, "clear of the tab bar")
        }
        let add = button(startingWith: "Add a school", in: app)
        XCTAssertTrue(add.isHittable, "Add a school is in view")
        XCTAssertLessThanOrEqual(add.frame.maxY, bar.frame.minY + 1, "whole, and clear of the tab bar as they are")
        XCTAssertTrue(second.label.contains("2-hour delay"), "with what is known of the late start: \(second.label)")
        XCTAssertTrue(home.isSelected, "it is the home school")
        XCTAssertFalse(second.isSelected)

        let top: CGFloat = home.frame.minY
        let lower = button("Lower the panel", in: app)
        lower.tap()
        let raise = button("Raise the panel", in: app)
        expect(raise, "a tap on the grabber lets the panel down")
        comes("to its one row, under where the first saved school was, with the list away") {
            raise.frame.minY > top && !second.exists
        }
        raise.tap()
        comes("and a tap brings the page up") { lower.exists && lower.isHittable && lower.frame.minY < top }
        // Slowly, and held at the end, so that it goes to the nearest place and not where a throw would send it.
        Thread.sleep(forTimeInterval: 1)
        let grabber: XCUICoordinate = lower.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        grabber.press(
            forDuration: 0.1, thenDragTo: grabber.withOffset(CGVector(dx: 0, dy: top - 60 - lower.frame.minY)),
            withVelocity: XCUIGestureVelocity(150), thenHoldForDuration: 0.5
        )
        comes("a pull takes it to the list again, where it was") {
            second.exists && abs(home.frame.minY - top) < 1 && second.isHittable
        }

        second.tap()
        let close = button("Close", in: app)
        expect(close, "a tap on a row opens the school's page")
        let asHome = button("Make this my home school", in: app)
        expect(asHome, "which offers it as the home school")
        XCTAssertFalse(button("Save this school", in: app).exists, "and not to be saved: it is")
        expect(saying(startingWith: "Delayed start today", in: app), "it says the school's day")
        close.tap()
        expectGone(close, "and closes")
        XCTAssertTrue(second.isHittable, "with the list as before")
        XCTAssertTrue(home.isSelected, "with the home school as it was")

        home.tap()
        let mySchool = button("My School", in: app)
        expect(mySchool, "the home school's row")
        XCTAssertTrue(mySchool.isSelected, "is My School's")
        comes("whose page it brings up") { lower.exists && lower.isHittable && lower.frame.minY < top }
        XCTAssertFalse(close.exists, "and no page over it")
        app.terminate()
    }

    /// The whole map is one tap away from My School, on the ground over its panel or on the card of the schools
    /// around: the panel goes down to its one row, and a tap on that brings the page back.
    @MainActor
    func testTheGroundAndTheNearbyCardLetThePanelDown() throws {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", "myschool", "-tour.name", "ui-map-behind", "-tour.fixture", "tour-closed-next"]
        app.launchAndDraw()
        let mySchool = button("My School", in: app)
        let raise = button("Raise the panel", in: app)
        let lower = button("Lower the panel", in: app)
        expect(lower, "the page is up")

        tap(MapTapTests.behind, in: app)
        comes("a tap on the ground behind My School lets the panel down") { raise.exists && raise.isHittable }
        let row = button(startingWith: "Synthetic Middle School B", in: app)
        comes("to the school's row") { row.exists && row.isHittable }
        // Once the panel stands: tapped on its way, XCTest went on taking the card below for covered, which a finger reaches.
        Thread.sleep(forTimeInterval: 1)
        row.tap()
        comes("and a tap on that brings the page back") { lower.exists && lower.isHittable }

        let around = button(startingWith: "Nearby", in: app)
        // And stands again: a swipe that catches it on its way moves the panel, and not the page.
        Thread.sleep(forTimeInterval: 1)
        app.swipeUp()
        comes("its page goes up to the schools around") { around.exists && around.isHittable }
        XCTAssertTrue(around.label.contains("11 closed"), "which it counts: \(around.label)")
        around.tap()
        comes("and a tap on their card lets the panel down too") { raise.exists && raise.isHittable }
        XCTAssertTrue(mySchool.isSelected, "all of it on My School")
        app.terminate()
    }
}

extension MapTapTests {
    @MainActor
    private func start(_ name: String, schools: String = "two", _ more: [String] = []) -> XCUIApplication {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = [
            "-tour.screen", "map", "-tour.name", name, "-tour.camera", "national", "-tour.lights", "storm", "-tour.schools", schools,
        ] + more
        app.launchAndDraw()
        // The map's one element has its label from the moment the map stands at its home view.
        let map = app.descendants(matching: XCUIElement.ElementType.any)
            .matching(NSPredicate(format: "label == %@", "Map of weather school closings")).firstMatch
        expect(map, "the map is there")
        return app
    }

    /// The app started on Pick with no school saved and the map's lights as named, and "Not now" tapped.
    @MainActor
    @discardableResult
    private func notNow(_ name: String, lights: String) -> XCUIApplication {
        let app = launch(name, schools: "none", lights: lights)
        let leave = button("Not now", in: app)
        expect(leave, "with no school saved the app opens to Pick, which can be left")
        expectTappable(leave, "Not now can be tapped")
        leave.tap()
        expectGone(button("Continue", in: app), "Not now closes Pick")
        return app
    }

    /// The app started again on what the last start kept.
    @MainActor
    private func startAgain(_ name: String, lights: String) -> XCUIApplication {
        launch(name, schools: "kept", lights: lights)
    }

    @MainActor
    private func launch(_ name: String, schools: String, lights: String) -> XCUIApplication {
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = [
            "-tour.screen", "myschool", "-tour.name", name, "-tour.camera", "national", "-tour.lights", lights, "-tour.schools", schools,
        ]
        app.launchAndDraw()
        return app
    }

    @MainActor
    private func saying(_ label: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label == %@", label)).firstMatch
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

    /// A row: the button whose label starts with its school's name.
    @MainActor
    private func button(startingWith name: String, in app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
    }

    /// Whatever begins to say this: a page's day is one element, and a row's starts with its school's name.
    @MainActor
    private func saying(startingWith words: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label BEGINSWITH %@", words)).firstMatch
    }

    /// Waits until something that moves is as said: it looks every half second, for under half a minute with
    /// the looks themselves.
    @MainActor
    private func comes(_ what: String, _ isSo: () -> Bool) {
        var holds: Bool = isSo()
        var tries = 30
        while !holds && tries > 0 {
            Thread.sleep(forTimeInterval: 0.5)
            holds = isSo()
            tries -= 1
        }
        print("ui-read\tmap-tap\t\(what): \(holds ? "yes" : "no")")
        if !holds {
            let app = XCUIApplication()
            app.tell(what, [("Lower the panel", button("Lower the panel", in: app)), ("Raise the panel", button("Raise the panel", in: app))])
        }
        XCTAssertTrue(holds, "not so: \(what)")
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

    /// XCTest asks the app what lies under the button's middle and takes a slow answer for a no, so one no is not the end: it
    /// is asked again within the time every other step has. A button that something covers stays a no, and fails.
    @MainActor
    private func expectTappable(_ element: XCUIElement, _ what: String) {
        let free = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isHittable == true"), object: element)
        let holds = element.isHittable || XCTWaiter().wait(for: [free], timeout: MapTapTests.patience) == XCTWaiter.Result.completed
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
