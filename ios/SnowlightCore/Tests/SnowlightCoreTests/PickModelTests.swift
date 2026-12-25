import Foundation
import XCTest
@testable import SnowlightCore

/// The Pick screen's rows and states (Screens/PickModel.swift): schools alone are rows; a place
/// typed, or the phone's, gives the schools nearest it; an answer to an older question never
/// takes a newer one's place; and each state draws the line the lead approved or nothing. Which
/// schools a text finds is SchoolFinderTests'.
final class PickModelTests: XCTestCase {
    private func query(_ text: String) -> SearchQuery {
        var query = SearchQuery()
        query.typed = text
        return query
    }

    private func names(_ rows: [PickRow]) -> [String] {
        return rows.map { $0.whole.drawnString }
    }

    private func row(_ id: String, _ name: String) -> PickRow {
        return PickRow(school: HomeSchool(id: id), name: [NameRun(text: ShownText(name), strong: false)], place: nil)
    }

    /// An answer that is all there is.
    private func whole(_ rows: PickRow...) -> PickList {
        return PickList(rows: rows, isWhole: true)
    }

    /// "Use my location" where the phone does not let the app have it (lead R37): one line and the
    /// button to the app's page in iOS Settings, until anything else is asked or the phone allows it.
    func testAPhoneThatKeepsItsPlaceToItselfIsSaid() {
        var state = PickState()
        let place = state.ask()
        XCTAssertEqual(PickResults(state), .line(ShownText("Finding your school\u{2026}")))
        XCTAssertEqual(state.refuse(), ShownText("Location is off for Snowlight."), "what VoiceOver says")
        XCTAssertTrue(state.isRefused)
        XCTAssertEqual(PickResults(state), .refused(ShownText("Location is off for Snowlight."), open: ShownText("Open Settings")))
        // No answer to the question withdrawn takes the line's place.
        state.answer(whole(row("999999000001", "Synthetic School")), to: place)
        XCTAssertTrue(state.isRefused)
        XCTAssertNil(state.chosen)
        // Another tap asks the phone again, and says so again.
        _ = state.ask()
        XCTAssertFalse(state.isRefused)
        XCTAssertEqual(PickResults(state), .line(ShownText("Finding your school\u{2026}")))
        XCTAssertEqual(state.refuse(), ShownText("Location is off for Snowlight."), "at the second tap too")
        // Allowed meanwhile in iOS Settings: the line would not be true any more.
        state.allowed()
        XCTAssertEqual(PickResults(state), .nothing)
        // A name typed is answered as ever.
        _ = state.refuse()
        let name = state.ask()
        state.answer(whole(row("999999000001", "Synthetic School")), to: name)
        XCTAssertFalse(state.isRefused)
        guard case .found(_, _, let rows) = PickResults(state) else {
            return XCTFail("the schools found are shown")
        }
        XCTAssertEqual(rows.count, 1)
        _ = state.refuse()
        state.withdraw()
        XCTAssertEqual(PickResults(state), .nothing)
    }

    func testOnlySchoolsAreRows() throws {
        let finder = SchoolFinder(try SearchTests.engine())
        for text in ["wrenwood", "wrenwood sd", "tarnby school district 12", "00001", "hollin", "s", "foxmere", "quillmarsh public schools"] {
            let rows = finder.schools(for: query(text)).rows
            XCTAssertFalse(rows.isEmpty, text)
            XCTAssertLessThanOrEqual(rows.count, SchoolFinder.mostRows)
            XCTAssertEqual(Set(rows.map { $0.school }).count, rows.count, text)
            for one in rows {
                XCTAssertTrue(isSchoolId(one.school.id), "\(text): \(one.school.id)")
            }
        }
        XCTAssertEqual(finder.schools(for: query("")).rows, [])
        XCTAssertEqual(finder.schools(for: query("  ,")).rows, [])
        XCTAssertEqual(finder.schools(for: query("zzzz")).rows, [])
    }

    func testASchoolsNameIsShownAsTheSiteShowsIt() throws {
        let finder = SchoolFinder(try SearchTests.engine())
        let first = try XCTUnwrap(finder.schools(for: query("wrenwood el")).rows.first)
        XCTAssertEqual(first.name, [
            NameRun(text: ShownText("Wrenwood"), strong: true),
            NameRun(text: ShownText(" "), strong: false),
            NameRun(text: ShownText("Elementary"), strong: true),
            NameRun(text: ShownText(" School"), strong: false),
        ])
        XCTAssertEqual(first.place, ShownText("Wrenwood, PA"))
        // The one school of the two that share a name and a place, its run of spaces one space.
        let twice = finder.schools(for: query("hollin middle")).rows
        XCTAssertEqual(names(twice).filter { $0 == "Hollin Middle School" }.count, 1)
        XCTAssertEqual(names(twice).first, "Hollin Middle School")
    }

    func testAPlaceGivesTheSchoolsNearestIt() throws {
        let finder = SchoolFinder(try SearchTests.engine())
        // A ZIP code: the schools around it, nearest first.
        let zip = finder.schools(for: query("00001")).rows
        XCTAssertEqual(names(zip).prefix(3), ["St Ann School", "St. Anne Catholic School", "Tarnby Central High"].prefix(3))
        // A city: the schools there whose own name has it, then the other schools of the name, then
        // the ones nearest it.
        let city = names(finder.schools(for: query("tarnby")).rows)
        XCTAssertEqual(city.first, "Tarnby Central High")
        XCTAssertTrue(city.contains("Brackenfell Elementary"))
        // A district alone: the schools nearest it.
        XCTAssertEqual(names(finder.schools(for: query("tarnby school district 12")).rows).first, "Tarnby Central High")
        // A school's own name stays first, whatever place shares a word of it.
        XCTAssertEqual(names(finder.schools(for: query("wrenwood high")).rows).first, "Wrenwood High School")
    }

    func testThePhonesPlaceGivesTheSchoolsNearestIt() throws {
        let finder = SchoolFinder(try SearchTests.engine())
        let place = try XCTUnwrap(PhonePlace(latitude: 42.89, longitude: -77.2))
        let rows = finder.schools(near: place).rows
        // Every school of the list but the second of the two that share a name and a place.
        XCTAssertEqual(rows.count, try SearchTests.engine().index.groups[SearchGroupName.schools.rawValue].kindState.filter { $0 >> 6 == 0 }.count - 1)
        XCTAssertEqual(names(rows).prefix(2), ["PS 12 Tarn and Hollin", "St. Anne's Academy"].prefix(2))
        XCTAssertTrue(rows.allSatisfy { row in row.name.allSatisfy { !$0.strong } })
        XCTAssertNil(PhonePlace(latitude: 91, longitude: 0))
        XCTAssertNil(PhonePlace(latitude: 0, longitude: -181))
        XCTAssertNil(PhonePlace(latitude: Double.nan, longitude: 0))
    }

    func testAnOlderAnswerNeverReplacesANewerOne() throws {
        var state = PickState()
        let first = state.ask()
        let second = state.ask()
        let third = state.ask()
        state.answer(whole(row("A0000002", "Two")), to: second)
        XCTAssertEqual(state.found, .rows(whole(row("A0000002", "Two"))))
        state.answer(whole(row("A0000001", "One")), to: first)
        XCTAssertEqual(state.found, .rows(whole(row("A0000002", "Two"))))
        state.answer(whole(row("A0000003", "Three")), to: third)
        XCTAssertEqual(state.found, .rows(whole(row("A0000003", "Three"))))
        state.answer(whole(row("A0000003", "Four")), to: third + 1)
        XCTAssertEqual(state.found, .rows(whole(row("A0000003", "Three"))))
        // The field emptied: nothing is shown, and an answer still on its way is not.
        let late = state.ask()
        state.withdraw()
        state.answer(whole(row("A0000005", "Late")), to: late)
        XCTAssertEqual(state.found, .nothing)
        // "Use my location" after a name: what the name found goes at once, with the school tapped.
        state.answer(whole(row("A0000006", "Six")), to: state.ask())
        state.choose(row("A0000006", "Six"))
        state.withdraw()
        let place = state.ask()
        XCTAssertEqual(state.found, .looking)
        XCTAssertNil(state.chosen)
        state.answer(whole(row("A0000007", "Near")), to: place)
        XCTAssertEqual(state.found, .rows(whole(row("A0000007", "Near"))))
    }

    /// "Use my location" has a line under it only where something stands under that.
    func testTheLastRowHasNoLineUnderIt() {
        XCTAssertFalse(PickResults.nothing.isDrawn, "Pick as it opens")
        XCTAssertFalse(PickResults.unseen(ShownText("Loading schools")).isDrawn, "read by VoiceOver, and drawn by nothing")
        for results in [
            PickResults.line(ShownText("No schools found")), .refused(ShownText("Off"), open: ShownText("Open")),
            .found(heading: ShownText("Results"), count: ShownText("1 school"), rows: []),
        ] {
            XCTAssertTrue(results.isDrawn, "\(results)")
        }
    }

    func testTheLinesUnderTheField() throws {
        var state = PickState()
        XCTAssertEqual(PickResults(state), .nothing)
        // The list on its way with nothing typed: no line is drawn, and VoiceOver reads one.
        state.opened()
        XCTAssertEqual(PickResults(state), .unseen(ShownText("Loading schools")))
        // A try that failed is said before anything is typed, through every later one.
        let cannot = PickResults.line(ShownText("Couldn’t load schools. Trying again."))
        state.failedToLoad()
        XCTAssertEqual(PickResults(state), cannot)
        state.failedToLoad()
        XCTAssertEqual(PickResults(state), cannot)
        // Emptying the field says nothing else.
        _ = state.ask()
        XCTAssertEqual(PickResults(state), cannot)
        state.withdraw()
        XCTAssertEqual(PickResults(state), cannot)
        // The phone's own no is said in its place, until it is taken back.
        _ = state.refuse()
        XCTAssertEqual(PickResults(state), .refused(ShownText("Location is off for Snowlight."), open: ShownText("Open Settings")))
        state.allowed()
        XCTAssertEqual(PickResults(state), cannot)
        // The list is there: gone, with nothing in its place.
        state.loaded()
        XCTAssertEqual(PickResults(state), .nothing)
        // Closed while it had failed, and opened again: its first try is on its way.
        state.failedToLoad()
        state.withdraw()
        state.opened()
        XCTAssertEqual(PickResults(state), .unseen(ShownText("Loading schools")))
        state.loaded()
        state.opened()
        let first = state.ask()
        XCTAssertEqual(PickResults(state), .line(ShownText("Finding your school…")))
        state.failedToLoad()
        XCTAssertEqual(PickResults(state), .line(ShownText("Couldn’t load schools. Trying again.")))
        state.loaded()
        XCTAssertEqual(PickResults(state), .line(ShownText("Finding your school…")))
        state.answer(whole(), to: first)
        XCTAssertEqual(PickResults(state), .line(ShownText("No schools found")))
        let second = state.ask()
        state.answer(whole(row("A0000001", "One")), to: second)
        XCTAssertEqual(PickResults(state), .found(heading: ShownText("Results"), count: ShownText("1 school"), rows: [row("A0000001", "One")]))
        let third = state.ask()
        state.answer(whole(row("A0000001", "One"), row("A0000002", "Two")), to: third)
        guard case .found(_, let count, _) = PickResults(state) else {
            return XCTFail("no rows")
        }
        XCTAssertEqual(count, ShownText("2 schools"))
        // A list that is not all there is says no count, and draws nothing in its place.
        state.answer(PickList(rows: [row("A0000001", "One"), row("A0000002", "Two")], isWhole: false), to: state.ask())
        guard case .found(_, let none, let rows) = PickResults(state) else {
            return XCTFail("no rows")
        }
        XCTAssertNil(none)
        XCTAssertEqual(rows.count, 2)
        XCTAssertEqual(shownTexts(in: PickResults(state)).map { $0.drawnString }, ["Results", "One", "Two"])
    }

    func testTheTappedSchoolStaysWhileItIsListed() throws {
        var state = PickState()
        XCTAssertNil(state.chosen)
        state.answer(whole(row("A0000001", "One"), row("A0000002", "Two")), to: state.ask())
        state.choose(row("A0000002", "Two"))
        XCTAssertEqual(state.chosen?.school.id, "A0000002")
        state.answer(whole(row("A0000002", "Two")), to: state.ask())
        XCTAssertEqual(state.chosen?.school.id, "A0000002")
        state.answer(whole(row("A0000001", "One")), to: state.ask())
        XCTAssertNil(state.chosen)
    }

    func testTheScreensWords() throws {
        XCTAssertEqual(shownTexts(in: PickModel(PickState())).map { $0.drawnString }, [
            "Snowlight", "Pick your school", "Not now", "Snowlight opens to it every time.", "Search a school, city, or ZIP",
            "Use my location", "Never sent to us", "Continue",
        ])
        // Back because the picked school left the directory: the line under the title says so.
        XCTAssertEqual(shownTexts(in: PickModel(PickState(), gone: true)).map { $0.drawnString }, [
            "Snowlight", "Pick your school", "Not now", "Your school isn’t in the list any more. Pick it again.", "Search a school, city, or ZIP",
            "Use my location", "Never sent to us", "Continue",
        ])
        XCTAssertEqual(PickModel.clear.drawnString, "Clear search")
    }

    func testTheSheetRestsWhereTheDraftDrawsIt() {
        XCTAssertEqual(PickPlace.rest(windowHeight: 874, topInset: 62, outside: false, typing: false), 302)
        XCTAssertEqual(PickPlace.rest(windowHeight: 678, topInset: 0, outside: true, typing: false), 200)
        // A shorter window keeps the wordmark's room; typing gives the results the keyboard's.
        XCTAssertEqual(PickPlace.rest(windowHeight: 640, topInset: 60, outside: false, typing: false), 110)
        XCTAssertEqual(PickPlace.rest(windowHeight: 874, topInset: 62, outside: false, typing: true), 68)
    }

    /// The picture tour's list of schools (Fixtures/tour/tour-search.bin, which the kit's
    /// Tour/TourPick.swift reads) is search.json's made-up index, and the picture's words are
    /// those of ios/tools/tour-words/light-pick.txt: the model's, for the name it types.
    func testTheToursListIsTheMadeUpIndex() throws {
        let bytes = try FixtureFile.data("tour/tour-search.bin")
        XCTAssertEqual(bytes, try SearchTests.index())
        var state = PickState()
        state.answer(try XCTUnwrap(SchoolFinder(index: bytes)).schools(for: query("brackenfell")), to: state.ask())
        XCTAssertEqual(shownTexts(in: PickModel(state)).map { $0.drawnString }, [
            "Snowlight", "Pick your school", "Not now", "Snowlight opens to it every time.", "Search a school, city, or ZIP",
            "Use my location", "Never sent to us", "Results", "4 schools",
            "Brackenfell", " Middle", "Tarnby, MO",
            "Brackenfell", " Elementary", "Tarnby, MO",
            "Brackenfell", " East Elementary", "Tarnby, MO",
            "Brackenfell", " Elementary", "Tarnby, KS",
            "Continue",
        ])
    }

    /// The tour's picture of Settings with two schools saved (the kit's Tour/TourSchools.swift: the
    /// first two of the same name typed): its words are those of ios/tools/tour-words/
    /// light-settings-saved.txt, and the UI tests tap these rows (ios/UITests/SchoolsTapTests.swift).
    func testTheToursSavedSchools() throws {
        let finder = SchoolFinder(try SearchTests.engine())
        let rows = finder.schools(for: query("brackenfell")).rows
        XCTAssertEqual(names(rows), ["Brackenfell Middle", "Brackenfell Elementary", "Brackenfell East Elementary", "Brackenfell Elementary"])
        // Search looks around the home school first: here it lists the same.
        XCTAssertEqual(finder.schools(for: query("brackenfell"), near: finder.place(of: rows[0].school)).rows, rows)
        var schools = ChosenSchools()
        for row in rows.prefix(2) {
            schools.add(row.school)
            schools.learn(row)
        }
        let model = ShellModel(appearance: .system, schools: schools).screen(.settings)
        XCTAssertEqual(shownTexts(in: model).map { $0.drawnString }, [
            "My School", "Map", "Call it", "Settings", "Settings",
            "Saved schools", "2 of 5", "Brackenfell Middle", "Home school, opens first", "Brackenfell Elementary", "Tarnby, MO",
            "Add a school", "3 left", "Appearance", "Follows your iPhone", "System", "Light", "Dark",
        ])
    }
}
