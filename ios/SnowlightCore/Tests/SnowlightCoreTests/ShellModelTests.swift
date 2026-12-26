import XCTest
@testable import SnowlightCore

/// The shell's model: tab order and titles; "Follows your device" only on System; and the
/// words of each of the five screens, read off the model, in order. Written cases.
final class ShellModelTests: XCTestCase {
    private let bar = ["My School", "Map", "Call it", "Settings"]

    private func words(of screen: ScreenID, appearance: AppearanceChoice) -> [String] {
        shownTexts(in: ShellModel(appearance: appearance).screen(screen)).map { $0.drawnString }
    }

    func testTheFiveScreensInOrder() {
        XCTAssertEqual(ScreenID.allCases, [.mySchool, .map, .callIt, .settings, .search])
    }

    func testTabOrderAndTitles() {
        for appearance in AppearanceChoice.allCases {
            let tabs = ShellModel(appearance: appearance).tabs.inOrder
            XCTAssertEqual(tabs.map { $0.id }, [.mySchool, .map, .callIt, .settings])
            XCTAssertEqual(tabs.map { $0.title.drawnString }, bar)
        }
    }

    func testTheTabTitlesAreTheApprovedAppWords() {
        let tabs = ShellModel(appearance: .system).tabs
        XCTAssertEqual(tabs.mySchool.title, AppWords.mySchool)
        XCTAssertEqual(tabs.map.title, AppWords.map)
        XCTAssertEqual(tabs.callIt.title, AppWords.callIt)
        XCTAssertEqual(tabs.settings.title, AppWords.settings)
    }

    func testFollowsYourPhoneShowsOnlyOnSystem() {
        XCTAssertEqual(ShellModel(appearance: .system).settings.followsPhone, AppWords.followsYourPhone)
        XCTAssertEqual(ShellModel(appearance: .system).settings.followsPhone?.drawnString, "Follows your device")
        XCTAssertNil(ShellModel(appearance: .light).settings.followsPhone)
        XCTAssertNil(ShellModel(appearance: .dark).settings.followsPhone)
    }

    func testTheThreeOptionsAndTheChosenOne() {
        for appearance in AppearanceChoice.allCases {
            let settings = ShellModel(appearance: appearance).settings
            XCTAssertEqual(settings.chosen, appearance)
            XCTAssertEqual(settings.options.map { $0.choice }, [.system, .light, .dark])
            XCTAssertEqual(settings.options.map { $0.label.drawnString }, ["System", "Light", "Dark"])
            XCTAssertEqual(settings.options.filter { $0.isChosen }.map { $0.choice }, [appearance])
        }
    }

    func testTheSearchPromptIsTheSites() {
        XCTAssertEqual(ShellModel(appearance: .system).search.prompt, SiteWords.searchPlaceholder)
    }

    func testTheWordsOfTheThreePlainScreens() {
        for appearance in AppearanceChoice.allCases {
            XCTAssertEqual(words(of: .mySchool, appearance: appearance), bar + ["My School", "See if your school is closed, and the chance of no school.", "Pick your school"])
            XCTAssertEqual(words(of: .map, appearance: appearance), bar + ["Map", "See schools closing across the country, live.", "Pick your school"])
            XCTAssertEqual(words(of: .callIt, appearance: appearance), bar + ["Call it", "Guess if your school will close, and see if you’re right.", "Pick your school"])
        }
    }

    func testTheWordsOfSettings() {
        XCTAssertEqual(
            words(of: .settings, appearance: .system),
            bar + ["Settings", "Appearance", "Follows your device", "System", "Light", "Dark"]
        )
        XCTAssertEqual(
            words(of: .settings, appearance: .light),
            bar + ["Settings", "Appearance", "System", "Light", "Dark"]
        )
        XCTAssertEqual(
            words(of: .settings, appearance: .dark),
            bar + ["Settings", "Appearance", "System", "Light", "Dark"]
        )
    }

    /// With no school picked Settings offers Pick, by the words of its title, in the place the saved schools take
    /// once there is one.
    func testSettingsOffersPickWithNoSchool() {
        var schools = ChosenSchools()
        let none = ShellModel(appearance: .light, schools: schools)
        XCTAssertNil(none.settings.savedSchools)
        XCTAssertEqual(shownTexts(in: none.screen(.settings)).map { $0.drawnString }, bar + ["Settings", "Pick your school", "Appearance", "System", "Light", "Dark"])
        schools.add(HomeSchool(id: "999999000001"))
        let one = ShellModel(appearance: .light, schools: schools)
        XCTAssertNil(one.settings.pick)
        XCTAssertNotNil(one.settings.savedSchools)
        XCTAssertNil(ShellModel(appearance: .light).settings.pick, "where the schools are not told, nothing is offered")
    }

    func testNoOutsideScreenRowOffTheDuo() {
        for appearance in AppearanceChoice.allCases {
            XCTAssertNil(ShellModel(appearance: appearance).settings.outsideScreen)
            XCTAssertNil(ShellModel(appearance: appearance, outsideScreen: nil).settings.outsideScreen)
            XCTAssertEqual(ShellModel(appearance: appearance, outsideScreen: nil), ShellModel(appearance: appearance))
        }
    }

    func testTheOutsideScreenRowOnTheDuoAndTheChosenTile() {
        for appearance in AppearanceChoice.allCases {
            for kept in OutsideScreenChoice.allCases {
                let row = ShellModel(appearance: appearance, outsideScreen: kept).settings.outsideScreen
                XCTAssertEqual(row?.heading, AppWords.outsideScreen)
                XCTAssertEqual(row?.aside, AppWords.whenYourIPhoneIsClosed)
                XCTAssertEqual(row?.chosen, kept)
                XCTAssertEqual(row?.options.map { $0.choice }, [.besideTheMap, .underTheControls])
                XCTAssertEqual(row?.options.map { $0.label.drawnString }, ["Beside the map", "Under the controls"])
                XCTAssertEqual(row?.options.filter { $0.isChosen }.map { $0.choice }, [kept])
            }
        }
    }

    func testTheWordsOfSettingsOnTheDuo() {
        let row = ["Outside screen", "When your iPhone is closed", "Beside the map", "Under the controls"]
        for kept in OutsideScreenChoice.allCases {
            XCTAssertEqual(
                shownTexts(in: ShellModel(appearance: .system, outsideScreen: kept).screen(.settings)).map { $0.drawnString },
                bar + ["Settings", "Appearance", "Follows your device", "System", "Light", "Dark"] + row
            )
            XCTAssertEqual(
                shownTexts(in: ShellModel(appearance: .dark, outsideScreen: kept).screen(.settings)).map { $0.drawnString },
                bar + ["Settings", "Appearance", "System", "Light", "Dark"] + row
            )
            // The other screens are the same on the Duo.
            for screen in [ScreenID.mySchool, .map, .callIt, .search] {
                XCTAssertEqual(
                    ShellModel(appearance: .system, outsideScreen: kept).screen(screen),
                    ShellModel(appearance: .system).screen(screen)
                )
            }
        }
    }

    func testTheWordsOfSearch() {
        for appearance in AppearanceChoice.allCases {
            XCTAssertEqual(words(of: .search, appearance: appearance), bar + ["Search a school, city, or ZIP"])
        }
    }

    func testWhatWasTypedIntoSearchIsNeverOneOfTheScreensWords() {
        var query = SearchQuery()
        XCTAssertEqual(query.typed, "")
        XCTAssertTrue(query.isBlank)
        query.typed = " \u{00A0} "
        XCTAssertTrue(query.isBlank, "spaces alone ask nothing, so no line says that nothing was found")
        query.typed = "typed by a person"
        XCTAssertFalse(query.isBlank)
        XCTAssertEqual(shownTexts(in: query), [])
    }
}
