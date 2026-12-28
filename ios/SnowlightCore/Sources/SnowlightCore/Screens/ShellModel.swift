// The model of the app's shell: everything the shell may show, as values.
//
// A screen model arranges words; it cannot type one. This folder holds no text in
// quotes: every word here is a `ShownText` handed over by `Words/`. SwiftUI draws the
// model and nothing else, and the words of a screen are read off its model with
// `shownTexts(in:)`, in declaration order: the four tab titles, then the screen's own
// fields. Nobody keeps that list by hand, so it cannot fall behind the model.
//
// Rule for every later screen model, stated now: a model that shows a time or a day takes
// the school's zone and the viewer's zone as two parameters. Times a person reads are
// told on the viewer's clock, days on the school's. The shell shows neither.

/// The five screens of the shell: the four tabs in the order the owner ruled, then search.
public enum ScreenID: Equatable, Hashable, Sendable, CaseIterable {
    case mySchool
    case map
    case callIt
    case settings
    case search
}

/// One tab of the bar: which screen it opens, and its name.
public struct TabModel: Equatable, Sendable {
    public let id: ScreenID
    public let title: ShownText
}

/// The four tabs of the bar, declared in the order they are shown. The search button
/// beside them is the system's and has no word of ours.
public struct TabsModel: Equatable, Sendable {
    public let mySchool: TabModel
    public let map: TabModel
    public let callIt: TabModel
    public let settings: TabModel

    /// The four tabs, first to last.
    public var inOrder: [TabModel] {
        [mySchool, map, callIt, settings]
    }
}

/// My School, Map or Call it with no school picked: its name, one line on what it will show, and the
/// button that opens Pick. In a window with no room for its panel the tab shows the name alone.
public struct PlainScreenModel: Equatable, Sendable {
    public let title: ShownText
    public let line: ShownText
    public let pick: ShownText
}

/// The search screen: the prompt in its empty field, and the words of what makes a school the home
/// school, on its page and on its card (Settings' own words for the same: the drawing has no other). What
/// is found is its own value (PickResults), since it changes as one types.
public struct SearchModel: Equatable, Sendable {
    public let prompt: ShownText
}

extension SearchModel {
    /// Offered for a school that is not the home school: it becomes the home school.
    public static var asHome: ShownText {
        return AppWords.makeThisMyHomeSchool
    }
}

/// What a person has typed into the search field. It starts empty. It is input, not one
/// of the app's words: no screen model shows it, and `shownTexts(in:)` never reports it.
public struct SearchQuery: Equatable, Sendable {
    public var typed: String

    public init() {
        typed = String()
    }

    /// Whether it asks nothing: nothing typed, or spaces alone.
    public var isBlank: Bool {
        return typed.utf16.allSatisfy(isSiteSpace)
    }
}

/// One of the three appearance tiles.
public struct AppearanceOption: Equatable, Sendable {
    public let choice: AppearanceChoice
    public let label: ShownText
    public let isChosen: Bool
}

/// One of the two Outside screen tiles.
public struct OutsideScreenOption: Equatable, Sendable {
    public let choice: OutsideScreenChoice
    public let label: ShownText
    public let isChosen: Bool
}

/// The Outside screen section of Settings, which only a phone with an outside screen (the
/// iPhone Duo) shows: its heading, the grey line beside it, and its two tiles.
public struct OutsideScreenSection: Equatable, Sendable {
    public let heading: ShownText
    /// The line beside the heading, always shown.
    public let aside: ShownText
    /// Beside the map, Under the controls, in that order.
    public let options: [OutsideScreenOption]
    public let chosen: OutsideScreenChoice
}

/// One saved school as Settings lists it.
public struct SavedSchoolRow: Equatable, Sendable {
    public let school: HomeSchool
    /// Its name as the search showed it when it was picked; nil where none was kept.
    public let name: ShownText?
    /// The home school's line, or where the school is; that it is no longer listed, where the site's
    /// directory has lost it.
    public let line: ShownText?
    public let isHome: Bool
}

/// The Saved schools section of Settings, shown once a school is picked: its heading, how many
/// are saved, the schools in the person's own order, and the row that adds one while there is room.
public struct SavedSchoolsSection: Equatable, Sendable {
    public let heading: ShownText
    public let aside: ShownText
    public let rows: [SavedSchoolRow]
    public let add: ShownText?
    public let left: ShownText?

    /// Nil with no school picked.
    init?(_ schools: ChosenSchools) {
        let all = schools.all
        guard let home = schools.home else {
            return nil
        }
        heading = AppWords.savedSchools
        aside = PickLines.saved(all.count)
        rows = all.map { school in
            let said = schools.said(of: school)
            let isLost = schools.isLost(school)
            let line = school == home ? AppWords.homeSchoolOpensFirst : said.flatMap { PickLines.kept($0.place) }
            return SavedSchoolRow(
                school: school,
                name: said.flatMap { PickLines.kept($0.name) },
                line: isLost ? AppWords.noLongerListed : line,
                isHome: school == home && !isLost
            )
        }
        add = schools.isFull ? nil : AppWords.addASchool
        left = schools.isFull ? nil : PickLines.left(SavedSchools.most - all.count)
    }
}

/// The Settings screen: its title, the Saved schools section once a school is picked or the row that opens
/// Pick before that, the Appearance section, and on an iPhone Duo the Outside screen section under it.
public struct SettingsModel: Equatable, Sendable {
    public let title: ShownText
    /// The saved schools; nil until a school is picked.
    public let savedSchools: SavedSchoolsSection?
    /// "Pick your school", in that section's place while none is picked; nil once one is, and where the schools
    /// are not told (a launch of the picture tour that names none).
    public let pick: ShownText?
    public let heading: ShownText
    /// The line beside the heading. Present only while System is chosen.
    public let followsPhone: ShownText?
    /// System, Light, Dark, in that order.
    public let options: [AppearanceOption]
    public let chosen: AppearanceChoice
    /// The Outside screen section, on a phone with an outside screen; nil on any other.
    public let outsideScreen: OutsideScreenSection?
}

/// What one screen shows below the bar.
public enum ScreenContent: Equatable, Sendable {
    case plain(PlainScreenModel)
    case settings(SettingsModel)
    case search(SearchModel)
}

/// Everything one screen shows: the bar's four tabs, then the screen's own fields.
public struct ScreenModel: Equatable, Sendable {
    public let tabs: TabsModel
    public let content: ScreenContent
}

/// What the app's shell shows, for one appearance choice and, on a phone with an outside
/// screen, the Outside screen choice.
public struct ShellModel: Equatable, Sendable {
    public let tabs: TabsModel
    public let mySchool: PlainScreenModel
    public let map: PlainScreenModel
    public let callIt: PlainScreenModel
    public let settings: SettingsModel
    public let search: SearchModel

    /// `outsideScreen` is the kept Outside screen choice on a phone with an outside screen
    /// (the iPhone Duo), and nil on any other phone, whose Settings has no such row. `schools`
    /// are the schools picked on the phone, empty before the first is picked; nil where they are not told, and
    /// Settings then says nothing of schools.
    public init(appearance: AppearanceChoice, outsideScreen: OutsideScreenChoice? = nil, schools: ChosenSchools? = nil) {
        tabs = TabsModel(
            mySchool: TabModel(id: .mySchool, title: AppWords.mySchool),
            map: TabModel(id: .map, title: AppWords.map),
            callIt: TabModel(id: .callIt, title: AppWords.callIt),
            settings: TabModel(id: .settings, title: AppWords.settings)
        )
        mySchool = PlainScreenModel(title: AppWords.mySchool, line: AppWords.mySchoolShows, pick: AppWords.pickYourSchool)
        map = PlainScreenModel(title: AppWords.map, line: AppWords.mapShows, pick: AppWords.pickYourSchool)
        callIt = PlainScreenModel(title: AppWords.callIt, line: AppWords.callItShows, pick: AppWords.pickYourSchool)
        var options: [AppearanceOption] = []
        for choice in AppearanceChoice.allCases {
            options.append(
                AppearanceOption(
                    choice: choice,
                    label: ShellModel.label(of: choice),
                    isChosen: choice == appearance
                )
            )
        }
        settings = SettingsModel(
            title: AppWords.settings,
            savedSchools: schools.flatMap { SavedSchoolsSection($0) },
            pick: schools.flatMap { $0.home == nil ? AppWords.pickYourSchool : nil },
            heading: AppWords.appearance,
            followsPhone: appearance == .system ? AppWords.followsYourPhone : nil,
            options: options,
            chosen: appearance,
            outsideScreen: ShellModel.outsideScreenSection(outsideScreen)
        )
        search = SearchModel(prompt: SiteWords.searchPlaceholder)
    }

    /// One screen of the shell, as it is shown: the bar and the screen's own fields.
    public func screen(_ id: ScreenID) -> ScreenModel {
        switch id {
        case .mySchool:
            return ScreenModel(tabs: tabs, content: .plain(mySchool))
        case .map:
            return ScreenModel(tabs: tabs, content: .plain(map))
        case .callIt:
            return ScreenModel(tabs: tabs, content: .plain(callIt))
        case .settings:
            return ScreenModel(tabs: tabs, content: .settings(settings))
        case .search:
            return ScreenModel(tabs: tabs, content: .search(search))
        }
    }

    /// The Outside screen section for the kept choice, or nil off the Duo.
    private static func outsideScreenSection(_ kept: OutsideScreenChoice?) -> OutsideScreenSection? {
        guard let chosen = kept else {
            return nil
        }
        var options: [OutsideScreenOption] = []
        for choice in OutsideScreenChoice.allCases {
            options.append(
                OutsideScreenOption(
                    choice: choice,
                    label: ShellModel.label(of: choice),
                    isChosen: choice == chosen
                )
            )
        }
        return OutsideScreenSection(
            heading: AppWords.outsideScreen,
            aside: AppWords.whenYourIPhoneIsClosed,
            options: options,
            chosen: chosen
        )
    }

    private static func label(of choice: OutsideScreenChoice) -> ShownText {
        switch choice {
        case .besideTheMap:
            return AppWords.besideTheMap
        case .underTheControls:
            return AppWords.underTheControls
        }
    }

    private static func label(of choice: AppearanceChoice) -> ShownText {
        switch choice {
        case .system:
            return AppWords.system
        case .light:
            return AppWords.light
        case .dark:
            return AppWords.dark
        }
    }
}
