// Picking, saving and removing a school, by hand (R36d): the Pick screen, the Search tab and
// Settings' Saved schools, each tapped and typed in as a person does.
//
// Each test starts the app once with -tour.schools (Tour/TourSchools.swift): the schools are kept
// in a settings store of the tour's own, emptied at each launch, and Pick and Search search the
// made-up list of the search's golden family, so no test reads or sends anything. The schools
// typed for are that list's: "brackenfell" finds Brackenfell Middle, Brackenfell Elementary and
// Brackenfell East Elementary (all of Tarnby, MO) and one more; with -tour.schools two the first
// two are saved, Brackenfell Middle the home school, with -tour.schools lost the same two, the
// first of which the site's directory no longer has, and with -tour.schools five three more after them,
// the last of them Hollin Middle School. With -tour.schools storm three of a made-up storm's schools are
// saved, whose days are known: Synthetic Middle School B, the home school, closed; Synthetic Middle School
// 49, delayed; and Synthetic Middle School 10.
//
// A school's page (lead R39) is known by its button: "Close" in the system's sheet, "Back" in the panel of
// the open iPhone Duo. For a school of the made-up list no record is had, so its page has shapes in the
// day's place, as with no network, and the same offers.
//
// Every step waits for the element's own state (there, to be tapped, chosen, gone) and goes on as
// soon as it holds; no step waits a set time, and none taps a place on the screen. A school taken,
// saved or home has the "selected" trait, as VoiceOver says it. What each step found is printed,
// starting "ui-read", and where one never came true, what is on the screen instead (Telling.swift).

import XCTest

final class SchoolsTapTests: XCTestCase {
    /// How long a step waits before the test gives up. The slow start of a cold simulator is waited
    /// for before the first one (`launchAndDraw`).
    private static let patience: TimeInterval = 20
    /// An iPhone Duo that is folded and opened by turns, its open room at its own size from the screen's top
    /// corner, so that the panel is touched where it is drawn, as in PanelDragTests. What stands beside the
    /// panel is past the screen's edge there: such a thing can be read and not tapped.
    private static let foldingRoom = ["-tour.room", "folds", "-tour.roomSize", "whole", "-tour.row", "shown"]

    override func setUp() {
        super.setUp()
        // Each step stands on the one before it.
        continueAfterFailure = false
    }

    /// Pick: a name typed, its school tapped, Continue, and My School is there with it.
    @MainActor
    func testPickASchool() throws {
        // My School's fixture stands at the first reads on their way, as after a real Continue.
        let app = start("ui-schools-pick", screen: "myschool", schools: "none", more: ["-tour.fixture", "tour-closed", "-tour.read", "loading"])
        let title = saying("Pick your school", in: app)
        let goOn = button("Continue", in: app)
        expect(title, State.there, "with no school saved the app opens to Pick")
        expect(goOn, State.there, "Continue is there")
        XCTAssertFalse(goOn.isEnabled, "Continue waits until a school is tapped")

        fill(app.textFields.firstMatch, with: "brackenfell", in: app)
        let school = row("Brackenfell Middle", in: app)
        expect(school, State.tappable, "the name typed finds its school")
        school.tap()
        expect(school, State.chosen, "a tap takes it")
        expect(app.keyboards.firstMatch, State.gone, "and puts the keyboard away")
        expect(goOn, State.tappable, "Continue can be tapped")

        goOn.tap()
        expect(title, State.gone, "Continue leaves Pick")
        expect(button("My School", in: app), State.chosen, "for the My School tab")
        expect(saying("Loading", in: app), State.there, "which shows its shapes, read as Loading")
        press("Settings", in: app)
        expect(row("Brackenfell Middle", in: app), State.chosen, "Settings lists it as the home school")
        app.terminate()
    }

    /// "Use my location" on a phone that does not let the app have it (-tour.location refused, which
    /// asks the phone nothing): it is said, with the way to its settings, and the search goes on.
    @MainActor
    func testUseMyLocationWhereItIsRefused() throws {
        let app = start("ui-schools-location", screen: "myschool", schools: "none", more: ["-tour.location", "refused"])
        let ask = row("Use my location", in: app)
        let refused = saying("Location is off for Snowlight.", in: app)
        let settings = button("Open Settings", in: app)
        expect(ask, State.tappable, "Pick offers the phone's location")
        XCTAssertFalse(refused.exists, "nothing is said of it before a tap")

        ask.tap()
        expect(refused, State.there, "a refused location is said")
        expect(settings, State.tappable, "with the button to the app's page in Settings")
        ask.tap()
        expect(refused, State.there, "a second tap says the same")

        fill(app.textFields.firstMatch, with: "brackenfell", in: app)
        expect(row("Brackenfell Middle", in: app), State.tappable, "a name typed finds its school as ever")
        expect(refused, State.gone, "and the line is gone")
        app.terminate()
    }

    /// Search: a tap on a school opens its page, which offers to save it or to make it the home school, and
    /// changes nothing by itself.
    ///
    /// iOS has a button of its own named "Close" beside the search field while it is in use, and it is still in
    /// use once the page over it is closed. So here a page is known by what it offers, never by that name; while
    /// one is open, its own is the only "Close" there is.
    @MainActor
    func testSearchOffersHomeOrSaved() throws {
        let app = start("ui-schools-search", screen: "search", schools: "two")
        fill(app.searchFields.firstMatch, with: "brackenfell", in: app)
        let school = row("Brackenfell East Elementary", in: app)
        let asHome = button("Make this my home school", in: app)
        let asSaved = button("Save this school", in: app)
        let close = button("Close", in: app)
        expect(school, State.tappable, "the name typed finds a school that is not saved")
        XCTAssertFalse(school.isSelected, "its ring is empty")

        school.tap()
        expect(asHome, State.tappable, "a tap opens its page, which offers it as the home school")
        expect(asSaved, State.tappable, "and as a saved one")
        expect(saying("Loading", in: app), State.there, "its day is on its way")
        expect(close, State.tappable, "it can be closed")
        close.tap()
        expect(asHome, State.gone, "the page closes")
        expect(school, State.tappable, "back in the search, with what was found")
        XCTAssertFalse(school.isSelected, "and nothing is saved by looking")

        school.tap()
        expect(asSaved, State.tappable, "opened again, it offers the same")
        asSaved.tap()
        expect(asSaved, State.gone, "the offer is taken")
        expect(asHome, State.tappable, "a saved school is still offered as the home school")
        expect(close, State.tappable, "the page is still open")
        close.tap()
        expect(asHome, State.gone, "and closes")
        expect(school, State.chosen, "and the school is saved")

        school.tap()
        expect(asHome, State.tappable, "a saved school is offered as the home school")
        XCTAssertFalse(asSaved.exists, "and no more as a saved one")
        asHome.tap()
        expect(button("My School", in: app), State.chosen, "a new home school opens My School")
        expect(asHome, State.gone, "with its page closed")
        press("Settings", in: app)
        expect(row("Brackenfell East Elementary", in: app), State.chosen, "Settings lists it as the home school")
        app.terminate()
    }

    /// Search with nothing typed: the saved schools, and the one last opened from what was found, which opens
    /// its page again until it is cleared.
    @MainActor
    func testSearchKeepsWhatWasOpened() throws {
        let app = start("ui-schools-recent", screen: "search", schools: "two")
        let heading = saying("Recently searched", in: app)
        let school = row("Brackenfell East Elementary", in: app)
        let asHome = button("Make this my home school", in: app)
        let close = button("Close", in: app)
        expect(row("Brackenfell Middle", in: app), State.tappable, "with nothing typed the saved schools are there")
        expect(row("Schools near you", in: app), State.tappable, "and the row that asks where the phone is")
        XCTAssertFalse(heading.exists, "no school was opened from here yet")

        fill(app.searchFields.firstMatch, with: "brackenfell", in: app)
        expect(school, State.tappable, "the name typed finds a school that is not saved")
        expect(row("Schools near you", in: app), State.gone, "and has the page to itself")
        school.tap()
        expect(asHome, State.tappable, "a tap opens its page")
        close.tap()
        expect(asHome, State.gone, "which closes")

        let field = app.searchFields.firstMatch
        field.tap()
        app.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: "brackenfell".count))
        expect(heading, State.there, "with the field emptied, the school opened is listed")
        expect(school, State.tappable, "by its name")
        school.tap()
        expect(asHome, State.tappable, "a tap opens its page again")
        close.tap()
        expect(asHome, State.gone, "which closes")

        let clear = button("Clear Recently searched", in: app)
        expect(clear, State.tappable, "the list can be cleared")
        clear.tap()
        expect(heading, State.gone, "and is gone")
        XCTAssertFalse(school.exists, "with its school")
        expect(row("Brackenfell Middle", in: app), State.there, "the saved ones stay")
        app.terminate()
    }

    /// Five schools saved, and a sixth made the home school: the last one makes room for it, and My School
    /// says which until it is left. Only to be saved, the sixth is not offered. The app opens to My School,
    /// for the fixture that page is drawn from here (the tour reads one with no other screen), and Search
    /// is a tap away.
    @MainActor
    func testASixthHomeSchoolTakesOneOff() throws {
        let app = start("ui-schools-sixth", screen: "myschool", schools: "five", more: ["-tour.fixture", "tour-closed"])
        press("Search", in: app)
        fill(app.searchFields.firstMatch, with: "brackenfell", in: app)
        let school = row("Brackenfell East Elementary", in: app)
        let asHome = button("Make this my home school", in: app)
        expect(school, State.tappable, "the name typed finds a sixth school")
        school.tap()
        expect(asHome, State.tappable, "its page offers it as the home school")
        XCTAssertFalse(button("Save this school", in: app).exists, "and not as a saved one: five are")

        asHome.tap()
        let line = saying("You can save 5 schools, so Hollin Middle School was taken off.", in: app)
        expect(button("My School", in: app), State.chosen, "the new home school opens My School")
        expect(line, State.there, "which names the school that made room")

        press("Settings", in: app)
        expect(row("Brackenfell East Elementary", in: app), State.chosen, "Settings lists the new home school")
        expect(saying("5 of 5", in: app), State.there, "five are saved, as before")
        XCTAssertFalse(row("Hollin Middle School", in: app).exists, "and the one named is not among them")
        press("My School", in: app)
        expect(line, State.gone, "back on My School the line is gone")
        app.terminate()
    }

    /// The share button of a page that says the school's day: one tap opens iOS's own sheet, over the card's picture made
    /// there and then. What each app does with it is the system's and the app's own.
    @MainActor
    func testOneTapOpensTheShareSheet() throws {
        let app = start("ui-schools-share", screen: "myschool", schools: "two", more: ["-tour.fixture", "tour-closed"])
        let share = button("Share", in: app)
        expect(share, State.tappable, "the page can be shared")
        share.tap()
        let sheet = app.descendants(matching: XCUIElement.ElementType.any)
            .matching(NSPredicate(format: "identifier == 'ActivityListView' OR label == 'Copy' OR label == 'Save Image'")).firstMatch
        expect(sheet, State.there, "one tap opens iOS's share sheet")
        app.terminate()
    }

    /// Settings: the saved schools are listed; a tap opens one's page and leaves the home school alone, the
    /// page's own button makes it home, a swipe removes one.
    @MainActor
    func testSavedSchoolsInSettings() throws {
        let app = start("ui-schools-saved", screen: "settings", schools: "storm")
        let first = row("Synthetic Middle School B", in: app)
        let second = row("Synthetic Middle School 49", in: app)
        let close = button("Close", in: app)
        expect(first, State.chosen, "the home school is listed")
        expect(second, State.tappable, "and the other saved one")
        XCTAssertFalse(second.isSelected, "which is not the home school")

        second.tap()
        expect(close, State.tappable, "a tap opens its page")
        expect(saying(startingWith: "Delayed start today", in: app), State.there, "which says its day")
        let share = button("Share", in: app)
        expect(share, State.tappable, "and shares it")
        XCTAssertEqual(share.frame.midY, close.frame.midY, accuracy: 1, "Share and Close stand on one line")
        XCTAssertEqual(share.frame.height, close.frame.height, accuracy: 1, "at one size")
        XCTAssertLessThan(share.frame.midX, close.frame.midX, "Close at the outer place")
        close.tap()
        expect(close, State.gone, "the page closes")
        expect(first, State.chosen, "and the home school is the one it was")
        XCTAssertFalse(second.isSelected)

        second.tap()
        expect(button("Make this my home school", in: app), State.tappable, "its page offers it as the home school")
        button("Make this my home school", in: app).tap()
        expect(button("My School", in: app), State.chosen, "which opens My School")
        press("Settings", in: app)
        expect(second, State.chosen, "and Settings lists it as the home school")
        expect(first, State.tappable, "the first is still listed")
        XCTAssertFalse(first.isSelected, "and is home no more")

        uncover(first, in: app).tap()
        expect(first, State.gone, "a swipe and Delete remove it")
        expect(saying("2 of 5", in: app), State.there, "two schools are saved now")
        expect(second, State.chosen, "the home school")
        app.terminate()
    }

    /// The foot of Settings: "Licenses" opens the map engine's license as it came, in iOS's own preview.
    @MainActor
    func testTheLicensesOpen() throws {
        let app = start("ui-schools-licenses", screen: "settings", schools: "two")
        let licenses = button("Licenses", in: app)
        expect(licenses, State.there, "Settings has the licenses at its foot")
        for _ in 1...4 where !licenses.isHittable || licenses.frame.maxY > button("My School", in: app).frame.minY {
            app.swipeUp()
        }
        expect(licenses, State.tappable, "they can be tapped")
        licenses.tap()
        expect(saying(startingWith: "MapLibre-LICENSE", in: app), State.there, "and the map engine's opens")
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.lifetime = .keepAlways
        add(shot)
        app.terminate()
    }

    /// A home school that is no longer listed: the next saved one is the home school, with a line that
    /// names the lost one, which Settings keeps. A tap on it has it looked for again and makes it no home
    /// school; the line goes once the person takes it off the list.
    @MainActor
    func testASchoolThatIsNoLongerListed() throws {
        let app = start("ui-schools-lost", screen: "myschool", schools: "lost", more: ["-tour.fixture", "tour-closed"])
        let line = saying("Brackenfell Middle is no longer listed.", in: app)
        expect(line, State.there, "My School names the school that is lost")
        XCTAssertFalse(saying("Pick your school", in: app).exists, "and Pick does not cover the app")

        press("Settings", in: app)
        let lost = row("Brackenfell Middle", in: app)
        let home = row("Brackenfell Elementary", in: app)
        expect(lost, State.tappable, "Settings keeps it")
        XCTAssertTrue(lost.label.hasSuffix("No longer listed"), "and says so under its name")
        XCTAssertFalse(lost.isSelected)
        expect(home, State.chosen, "the next one is the home school")

        lost.tap()
        let close = button("Close", in: app)
        expect(close, State.tappable, "a tap on it opens its page, where it is looked for")
        close.tap()
        expect(close, State.gone, "the page closes")
        expect(home, State.chosen, "and the home school is the one it was")
        XCTAssertTrue(lost.label.hasSuffix("No longer listed"))

        home.tap()
        expect(button("My School", in: app), State.chosen, "the home school's row opens My School")
        expect(line, State.there, "which still names the lost one")

        press("Settings", in: app)
        expect(lost, State.tappable, "back in Settings")
        uncover(lost, in: app).tap()
        expect(lost, State.gone, "a swipe and Delete take it off")
        press("My School", in: app)
        expect(line, State.gone, "and My School needs no word about it")
        app.terminate()
    }

    /// A person flicks: a finger down for a tenth of a second, up while it still moves. In Settings that draws a saved school's row
    /// aside as far as its Delete button and no farther, and takes nothing off by itself; the button does.
    @MainActor
    func testAFlickUncoversDelete() throws {
        let app = start("ui-schools-flick", screen: "settings", schools: "lost")
        let lost = row("Brackenfell Middle", in: app)
        let home = row("Brackenfell Elementary", in: app)
        expect(lost, State.tappable, "Settings lists both schools")
        let stood: CGRect = lost.frame
        let delete = draw(aside: lost, in: app, "the flick uncovers the row's Delete button") {
            lost.swipeLeft()
        }
        XCTAssertTrue(lost.exists, "and takes nothing off")
        XCTAssertGreaterThan(delete.frame.midX, app.frame.midX, "the button is at the row's end")
        XCTAssertEqual(delete.frame.midY, stood.midY, accuracy: stood.height / 2, "of this row")
        delete.tap()
        expect(lost, State.gone, "Delete takes it off")
        XCTAssertTrue(home.exists, "and the other stays")
        app.terminate()
    }

    /// A school's page open while an iPhone Duo is folded, and opened again: it is in the panel, then in the
    /// sheet, then in the panel, one page at every moment, and the home school is the one it was.
    @MainActor
    func testAFoldWithAPageOpenKeepsIt() throws {
        let app = start("ui-fold-page", screen: "settings", schools: "storm", more: SchoolsTapTests.foldingRoom)
        let second = row("Synthetic Middle School 49", in: app)
        let back = button("Back", in: app)
        let close = button("Close", in: app)
        let day = saying(startingWith: "Delayed start today", in: app)
        expect(second, State.tappable, "open, Settings lists the schools in the panel")
        second.tap()
        expect(back, State.tappable, "a tap opens the page in the panel")
        expect(day, State.there, "which says the school's day")
        XCTAssertFalse(close.exists, "and no sheet is over it")

        fold(app)
        expect(close, State.tappable, "folded, the page is in the sheet")
        expect(day, State.there, "with the same day")
        XCTAssertFalse(back.exists)

        fold(app)
        expect(back, State.tappable, "and opened again, in the panel")
        expect(close, State.gone, "with no sheet over it")
        back.tap()
        expect(back, State.gone, "Back leaves the page")
        expect(row("Synthetic Middle School B", in: app), State.chosen, "for the list, with the home school as it was")
        app.terminate()
    }

    /// The home school's Why open on an iPhone Duo, and another school's page opened over it, as from its
    /// card on the map beside the panel: the Why makes way, with its alert on the map, which would be read
    /// as the other school's; and folded, the screen has that page, not the Why, and under it My School.
    /// The tour opens the page as the app comes back (Tour/TourDays.swift): that map is not drawn here.
    @MainActor
    func testAPageOverTheHomeSchoolsWhy() throws {
        let more = ["-tour.fixture", "tour-night", "-tour.page", "tour-details"] + SchoolsTapTests.foldingRoom
        let app = start("ui-page-over-why", screen: "myschool", schools: "two", more: more)
        let why = row("Why 64%", in: app)
        let alert = saying(containing: "Counts toward", in: app)
        let day = saying(startingWith: "Closed today", in: app)
        let close = button("Close", in: app)
        expect(why, State.tappable, "open, My School is in the panel")
        why.tap()
        expect(alert, State.there, "its Why has the day's alert beside it")
        XCTAssertFalse(day.exists)

        goAwayAndBack(app)
        expect(day, State.there, "another school's page opens in the panel")
        expect(alert, State.gone, "and the home school's alert is not beside it")

        fold(app)
        expect(close, State.tappable, "folded, that page is in the sheet")
        expect(day, State.there, "with its day")
        XCTAssertFalse(alert.exists, "and the Why does not cover it")
        close.tap()
        expect(close, State.gone, "the page closes")
        expect(why, State.there, "for My School")
        XCTAssertFalse(alert.exists, "with its Why closed")
        app.terminate()
    }

    /// The next day's Why, from its card under a closed day: the card is one element, and the link is over it.
    @MainActor
    func testTheWhyInTheNextDaysCard() throws {
        let app = start("ui-why-in-card", screen: "myschool", schools: "two", more: ["-tour.fixture", "tour-closed-next"])
        let why = button("Why 41%", in: app)
        let sentence = saying(containing: "School was off the day before", in: app)
        let back = button("Back", in: app)
        expect(saying(startingWith: "Closed today", in: app), State.there, "a closed day leads")
        expect(why, State.tappable, "and the next day's card has its Why")
        why.tap()
        expect(sentence, State.there, "a tap opens it")
        expect(back, State.tappable, "with the way back")
        // A part's row is its title and its number, and a tap opens its sentence: the total's row goes down by it. VoiceOver
        // has the sentence with the row all the time.
        let part = app.buttons.matching(NSPredicate(format: "label CONTAINS %@ AND value CONTAINS %@", "Right after a day with no school", "This chance comes from")).firstMatch
        let total = saying(startingWith: "All together", in: app)
        expect(part, State.there, "a part of the sum is a row that opens")
        expect(total, State.there, "over the total")
        let gap: CGFloat = total.frame.minY - part.frame.minY
        part.tap()
        var tries = 20
        while total.frame.minY - part.frame.minY < gap + 30 && tries > 0 {
            Thread.sleep(forTimeInterval: 0.5)
            tries -= 1
        }
        XCTAssertGreaterThan(total.frame.minY - part.frame.minY, gap + 30, "a tap opens its sentence")
        back.tap()
        expect(sentence, State.gone, "which closes it")
        expect(why, State.tappable, "and the card is there again")
        app.terminate()
    }

    /// Search open while an iPhone Duo is folded, and opened again: one search field at every
    /// moment, with what was typed still in it, and the schools found under it. The Duo is this
    /// phone given its two rooms by turns (Tour/TourOpen.swift): no simulator can be folded by a
    /// command.
    @MainActor
    func testAFoldWithSearchOpenLeavesOneField() throws {
        let app = start("ui-fold-search", screen: "search", schools: "two", more: ["-tour.room", "folds", "-tour.row", "shown"])
        let field = app.textFields.firstMatch
        fill(field, with: "brackenfell", in: app)
        let found = row("Brackenfell East Elementary", in: app)
        expect(found, State.there, "open, the name typed finds a school")
        holdsOneField(app, "open")
        XCTAssertLessThan(field.frame.width, 200, "the open room is drawn small on this phone")

        fold(app)
        expect(found, State.tappable, "folded, the schools are still there")
        holdsOneField(app, "folded")
        XCTAssertGreaterThan(stillWidth(field), 200, "the page is the closed phone's")

        fold(app)
        expect(found, State.there, "and opened again")
        holdsOneField(app, "opened again")
        XCTAssertLessThan(stillWidth(field), 200, "the page is the open phone's")
        app.terminate()
    }
}

/// What a step waits for an element to be, in the words of the element's own attributes. Each asks
/// first that it is there: the others cannot be read off an element that is not.
private enum State: String {
    case there = "exists == true"
    case gone = "exists == false"
    case tappable = "exists == true AND enabled == true AND hittable == true"
    case chosen = "exists == true AND selected == true"

    /// Whether an element is so now.
    @MainActor
    func holds(for element: XCUIElement) -> Bool {
        switch self {
        case .there:
            return element.exists
        case .gone:
            return !element.exists
        case .tappable:
            return element.exists && element.isEnabled && element.isHittable
        case .chosen:
            return element.exists && element.isSelected
        }
    }
}

extension SchoolsTapTests {
    @MainActor
    private func start(_ name: String, screen: String, schools: String, more: [String] = []) -> XCUIApplication {
        // The tour refuses any other launch that names a fixture, and a refused launch is an ordinary one,
        // with the phone's own schools and the site's files, which no test may read.
        XCTAssertTrue(screen == "myschool" || !more.contains("-tour.fixture"), "a fixture goes with My School alone")
        XCUIDevice.shared.appearance = XCUIDevice.Appearance.light
        let app = XCUIApplication()
        app.launchArguments = ["-tour.screen", screen, "-tour.name", name, "-tour.schools", schools, "-tour.finger", "told"] + more
        app.launchAndDraw()
        return app
    }

    /// The phone is folded, or opened: the tour does it as the app comes back.
    @MainActor
    private func fold(_ app: XCUIApplication) {
        goAwayAndBack(app)
    }

    /// The app is put away, and is in front again.
    @MainActor
    private func goAwayAndBack(_ app: XCUIApplication) {
        XCUIDevice.shared.press(XCUIDevice.Button.home)
        XCTAssertTrue(app.wait(for: XCUIApplication.State.runningBackground, timeout: SchoolsTapTests.patience)
            || app.state == XCUIApplication.State.runningBackgroundSuspended)
        app.activate()
        XCTAssertTrue(app.wait(for: XCUIApplication.State.runningForeground, timeout: SchoolsTapTests.patience))
    }

    /// How wide a field is once it stands still. As the phone is opened again it passes, for less than half a second,
    /// through widths that neither page has (115, 267, 115 on a busy Mac).
    @MainActor
    private func stillWidth(_ field: XCUIElement) -> CGFloat {
        var last: CGFloat = -1
        for _ in 1...30 {
            let now: CGFloat = field.exists ? field.frame.width : -1
            if now >= 0 && abs(now - last) < 0.5 {
                return now
            }
            last = now
            Thread.sleep(forTimeInterval: 0.5)
        }
        return last
    }

    /// One search field, the system's or ours, with the name typed in it.
    @MainActor
    private func holdsOneField(_ app: XCUIApplication, _ pose: String) {
        let ours = app.textFields.count
        let systems = app.searchFields.count
        print("ui-read\tschools\t\(pose): \(ours) of our fields, \(systems) of the system's")
        XCTAssertEqual(ours + systems, 1, "one search field, \(pose)")
        XCTAssertEqual(app.textFields.firstMatch.value as? String, "brackenfell", "what was typed, \(pose)")
    }

    /// Waits until an element is as said, and stops the test where it never is.
    @MainActor
    private func expect(_ element: XCUIElement, _ state: State, _ what: String) {
        // Read at once, and only where it is not so yet waited for: the wait looks once a second.
        var holds = state.holds(for: element)
        if !holds {
            let held = XCTNSPredicateExpectation(predicate: NSPredicate(format: state.rawValue), object: element)
            holds = XCTWaiter().wait(for: [held], timeout: SchoolsTapTests.patience) == XCTWaiter.Result.completed
        }
        print("ui-read\tschools\t\(what): \(holds ? "yes" : "no")")
        if !holds {
            // The app every test here starts, whichever test this is.
            let app = XCUIApplication()
            app.tell(what, [
                ("what was waited for", element),
                ("the system's search field", app.searchFields.firstMatch),
                ("our own field", app.textFields.firstMatch),
                ("Pick", saying("Pick your school", in: app)),
            ])
        }
        XCTAssertTrue(holds, "not so: \(what)")
    }

    /// Taps a tab once it can be tapped: the tab bar is covered by Pick, and folded away while
    /// Search is shown, and comes back a moment after either.
    @MainActor
    private func press(_ tab: String, in app: XCUIApplication) {
        let one = button(tab, in: app)
        expect(one, State.tappable, "the tab \(tab) can be tapped")
        one.tap()
    }

    /// The Delete button of a row, once a slow finger has drawn the row aside and rested at the end. A flick has a test of its own
    /// (`testAFlickUncoversDelete`).
    @MainActor
    private func uncover(_ row: XCUIElement, in app: XCUIApplication) -> XCUIElement {
        draw(aside: row, in: app, "the row drawn aside has its Delete button") {
            let from = row.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.5))
            from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: -120, dy: 0)), withVelocity: XCUIGestureVelocity.slow, thenHoldForDuration: 0.3)
        }
    }

    /// Draws a row aside by the finger given, and gives its Delete button. The app tells how long it took to hear that the finger was on its
    /// way, and whether iOS let the app have it (Tour/TourFinger.swift). A finger it heard of in time, and that was let go, must do it, the
    /// first time. One it heard of only after 0.3 seconds or more was no such finger to the app: it had rested on the row, and that holds a
    /// row that can be dragged to its place, in Apple's own list too. And one that iOS kept for a gesture of its own no list ever gets. Both
    /// are a busy Mac's doing, and the finger is made again; ten times, and the test fails.
    @MainActor
    private func draw(aside row: XCUIElement, in app: XCUIApplication, _ what: String, by finger: () -> Void) -> XCUIElement {
        let delete = button("Delete", in: app)
        for turn in 1...10 {
            let before = lastFinger(in: app)
            finger()
            var heard = lastFinger(in: app)
            for _ in 1...20 where heard.count == before.count {
                Thread.sleep(forTimeInterval: 0.5)
                heard = lastFinger(in: app)
            }
            let isThere = delete.waitForExistence(timeout: 3)
            // Once more: iOS may have let go of the finger only after it was up.
            heard = lastFinger(in: app)
            print("ui-read\tschools\tfinger \(turn): the app heard \(heard.count) in all, of this one after \(heard.seconds) s; iOS: \(heard.way)")
            XCTAssertGreaterThan(heard.count, before.count, "the app tells how late it heard the finger")
            let isTheApps = heard.count == before.count || (heard.seconds < 0.3 && heard.way == "free")
            if isThere || isTheApps {
                break
            }
            XCTAssertTrue(row.exists, "a finger that rested, or that iOS kept, takes nothing off")
        }
        expect(delete, State.tappable, what)
        return delete
    }

    /// How many fingers the app has heard, how long it took to hear that the last was on its way, and what iOS did with it.
    @MainActor
    private func lastFinger(in app: XCUIApplication) -> (count: Int, seconds: Double, way: String) {
        let point = app.descendants(matching: XCUIElement.ElementType.any)["tour-finger"].firstMatch
        let said = (point.exists ? point.value as? String ?? "" : "").split(separator: " ")
        guard said.count == 3, let count = Int(said[0]), let seconds = Double(said[1]) else {
            return (0, 0, "")
        }
        return (count, seconds, String(said[2]))
    }

    /// Taps a field and types into it.
    @MainActor
    private func fill(_ field: XCUIElement, with text: String, in app: XCUIApplication) {
        expect(field, State.tappable, "the field is there")
        field.tap()
        // The keyboard says that the field has the focus. Not required: a simulator with a
        // keyboard of its own attached shows none.
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 10)
        // Into whatever has the focus: the system may draw the search field in use as another.
        app.typeText(text)
    }

    /// A school's row: the button whose label starts with its name.
    @MainActor
    private func row(_ name: String, in app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
    }

    @MainActor
    private func button(_ label: String, in app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    /// Whatever begins to say this: the day on a school's page is one element, and a row's label starts with
    /// its school's name.
    @MainActor
    private func saying(startingWith words: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label BEGINSWITH %@", words)).firstMatch
    }

    /// Whatever says this among other words.
    @MainActor
    private func saying(containing words: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }

    /// Whatever has this label.
    @MainActor
    private func saying(_ label: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: XCUIElement.ElementType.any).matching(NSPredicate(format: "label == %@", label)).firstMatch
    }
}
