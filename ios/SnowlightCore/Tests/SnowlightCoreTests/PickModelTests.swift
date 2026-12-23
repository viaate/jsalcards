import Foundation
import XCTest
@testable import SnowlightCore

/// The Pick screen's rows and states (Screens/PickModel.swift): schools alone are rows; a place
/// typed, or the phone's, gives the schools nearest it; an answer to an older question never
/// takes a newer one's place; and each state draws the line the lead approved or nothing.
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
        state.answer([row("999999000001", "Synthetic School")], to: place)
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
        state.answer([row("999999000001", "Synthetic School")], to: name)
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
        let engine = try SearchTests.engine()
        for text in ["wrenwood", "wrenwood sd", "tarnby school district 12", "00001", "hollin", "s", "foxmere", "quillmarsh public schools"] {
            let rows = engine.schools(for: query(text))
            XCTAssertFalse(rows.isEmpty, text)
            XCTAssertLessThanOrEqual(rows.count, SearchEngine.mostRows)
            XCTAssertEqual(Set(rows.map { $0.school }).count, rows.count, text)
            for one in rows {
                XCTAssertTrue(isSchoolId(one.school.id), "\(text): \(one.school.id)")
            }
        }
        XCTAssertEqual(engine.schools(for: query("")), [])
        XCTAssertEqual(engine.schools(for: query("  ,")), [])
        XCTAssertEqual(engine.schools(for: query("zzzz")), [])
    }

    func testASchoolsNameIsShownAsTheSiteShowsIt() throws {
        let engine = try SearchTests.engine()
        let first = try XCTUnwrap(engine.schools(for: query("wrenwood el")).first)
        XCTAssertEqual(first.name, [
            NameRun(text: ShownText("Wrenwood"), strong: true),
            NameRun(text: ShownText(" "), strong: false),
            NameRun(text: ShownText("Elementary"), strong: true),
            NameRun(text: ShownText(" School"), strong: false),
        ])
        XCTAssertEqual(first.place, ShownText("Wrenwood, PA"))
        // The one school of the two that share a name and a place, its run of spaces one space.
        let twice = engine.schools(for: query("hollin middle"))
        XCTAssertEqual(names(twice), ["Hollin Middle School"])
    }

    func testAPlaceGivesTheSchoolsNearestIt() throws {
        let engine = try SearchTests.engine()
        // A ZIP code: the schools around it, nearest first.
        let zip = engine.schools(for: query("00001"))
        XCTAssertEqual(names(zip).prefix(3), ["St Ann School", "St. Anne Catholic School", "Tarnby Central High"].prefix(3))
        // A city: the schools there whose own name has it, then the ones nearest it, then the
        // other schools of the name.
        let city = names(engine.schools(for: query("tarnby")))
        XCTAssertEqual(city.first, "Tarnby Central High")
        XCTAssertTrue(city.contains("Brackenfell Elementary"))
        // A district alone: the schools nearest it.
        XCTAssertEqual(names(engine.schools(for: query("tarnby school district 12"))).first, "Tarnby Central High")
        // A school's own name stays first, whatever place shares a word of it.
        XCTAssertEqual(names(engine.schools(for: query("wrenwood high"))).first, "Wrenwood High School")
    }

    func testThePhonesPlaceGivesTheSchoolsNearestIt() throws {
        let engine = try SearchTests.engine()
        let place = try XCTUnwrap(PhonePlace(latitude: 42.89, longitude: -77.2))
        let rows = engine.schools(near: place)
        XCTAssertEqual(rows.count, SearchEngine.mostRows)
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
        state.answer([row("A0000002", "Two")], to: second)
        XCTAssertEqual(state.found, .rows([row("A0000002", "Two")]))
        state.answer([row("A0000001", "One")], to: first)
        XCTAssertEqual(state.found, .rows([row("A0000002", "Two")]))
        state.answer([row("A0000003", "Three")], to: third)
        XCTAssertEqual(state.found, .rows([row("A0000003", "Three")]))
        state.answer([row("A0000003", "Four")], to: third + 1)
        XCTAssertEqual(state.found, .rows([row("A0000003", "Three")]))
        // The field emptied: nothing is shown, and an answer still on its way is not.
        let late = state.ask()
        state.withdraw()
        state.answer([row("A0000005", "Late")], to: late)
        XCTAssertEqual(state.found, .nothing)
        // "Use my location" after a name: what the name found goes at once, with the school tapped.
        state.answer([row("A0000006", "Six")], to: state.ask())
        state.choose(row("A0000006", "Six"))
        state.withdraw()
        let place = state.ask()
        XCTAssertEqual(state.found, .looking)
        XCTAssertNil(state.chosen)
        state.answer([row("A0000007", "Near")], to: place)
        XCTAssertEqual(state.found, .rows([row("A0000007", "Near")]))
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
        state.failedToLoad()
        XCTAssertEqual(PickResults(state), .unseen(ShownText("Loading schools")))
        state.loaded()
        XCTAssertEqual(PickResults(state), .nothing)
        state.opened()
        let first = state.ask()
        XCTAssertEqual(PickResults(state), .line(ShownText("Finding your school…")))
        state.failedToLoad()
        XCTAssertEqual(PickResults(state), .line(ShownText("Couldn’t load schools. Trying again.")))
        state.loaded()
        XCTAssertEqual(PickResults(state), .line(ShownText("Finding your school…")))
        state.answer([], to: first)
        XCTAssertEqual(PickResults(state), .line(ShownText("No schools found")))
        let second = state.ask()
        state.answer([row("A0000001", "One")], to: second)
        XCTAssertEqual(PickResults(state), .found(heading: ShownText("Results"), count: ShownText("1 school"), rows: [row("A0000001", "One")]))
        let third = state.ask()
        state.answer([row("A0000001", "One"), row("A0000002", "Two")], to: third)
        guard case .found(_, let count, _) = PickResults(state) else {
            return XCTFail("no rows")
        }
        XCTAssertEqual(count, ShownText("2 schools"))
    }

    func testTheTappedSchoolStaysWhileItIsListed() throws {
        var state = PickState()
        XCTAssertNil(state.chosen)
        state.answer([row("A0000001", "One"), row("A0000002", "Two")], to: state.ask())
        state.choose(row("A0000002", "Two"))
        XCTAssertEqual(state.chosen?.school.id, "A0000002")
        state.answer([row("A0000002", "Two")], to: state.ask())
        XCTAssertEqual(state.chosen?.school.id, "A0000002")
        state.answer([row("A0000001", "One")], to: state.ask())
        XCTAssertNil(state.chosen)
    }

    func testTheScreensWords() throws {
        XCTAssertEqual(shownTexts(in: PickModel(PickState())).map { $0.drawnString }, [
            "Snowlight", "Pick your school", "Snowlight opens to it every time.", "Search a school, city, or ZIP",
            "Use my location", "Never sent to us", "Continue",
        ])
        // Back because the picked school left the directory: the line under the title says so.
        XCTAssertEqual(shownTexts(in: PickModel(PickState(), gone: true)).map { $0.drawnString }, [
            "Snowlight", "Pick your school", "Your school isn’t in the list any more. Pick it again.", "Search a school, city, or ZIP",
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
        let rows = try XCTUnwrap(SearchEngine(index: bytes)).schools(for: query("brackenfell"))
        state.answer(rows, to: state.ask())
        XCTAssertEqual(shownTexts(in: PickModel(state)).map { $0.drawnString }, [
            "Snowlight", "Pick your school", "Snowlight opens to it every time.", "Search a school, city, or ZIP",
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
        let rows = try SearchTests.engine().schools(for: query("brackenfell"))
        XCTAssertEqual(names(rows), ["Brackenfell Middle", "Brackenfell Elementary", "Brackenfell East Elementary", "Brackenfell Elementary"])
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
