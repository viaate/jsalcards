// Search with nothing typed, as the search pages of Apple's own apps are: the saved schools, each with its
// day (Screens/SavedDays.swift), the schools last opened from what was found (State/RecentSchools.swift),
// and the row that finds the schools near the phone. No drawing has it.
//
// It is the page while nothing is asked (`PickState.isAtRest`). What a tap on "Schools near you" brings
// takes its place, under that row's own words as a heading (`PickState.isNear`), and "Clear" beside them
// goes back.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// What the Search tab shows with nothing typed.
public struct SearchStart: Equatable, Sendable {
    /// The page's title, where the search field is not at its top.
    public let title: ShownText
    /// The saved schools; nil with none.
    public let saved: Section?
    /// The schools last opened from Search that are not saved; nil with none.
    public let recent: Section?
    /// The row that asks where the phone is, and that it is never sent.
    public let near: ShownText
    public let neverSent: ShownText

    /// A heading and its schools.
    public struct Section: Equatable, Sendable {
        public let heading: ShownText
        /// The button beside the heading that empties the list; nil where it has none.
        public let clear: ShownText?
        public let rows: [SavedDayRow]
    }

    /// `days` are the saved schools' days as the other pages list them; the rows have the schools' towns where
    /// there are none, or they are not of these very schools.
    public init(schools: ChosenSchools?, days: SavedDays?, recent: RecentSchools) {
        title = AppWords.search
        let own: [SavedDayRow] = schools.map { SearchStart.rows(of: $0, days) } ?? []
        saved = own.isEmpty ? nil : Section(heading: AppWords.savedSchools, clear: nil, rows: own)
        let others: [SavedDayRow] = recent.besides(schools).map { row -> SavedDayRow in
            SavedDayRow(
                school: row.school,
                name: row.whole,
                day: row.place.map { SavedDayRow.Day.line($0) } ?? SavedDayRow.Day.none,
                isHome: false
            )
        }
        self.recent = others.isEmpty ? nil : Section(heading: AppWords.recentlySearched, clear: AppWords.clear, rows: others)
        near = AppWords.schoolsNearYou
        neverSent = AppWords.neverSentToUs
    }

    private static func rows(of schools: ChosenSchools, _ days: SavedDays?) -> [SavedDayRow] {
        if let known = days?.rows, known.map({ $0.school }) == schools.all {
            return known
        }
        return savedRows(schools)
    }

    /// The button beside the schools near the phone, which goes back to this page.
    public static var clear: ShownText {
        return AppWords.clear
    }

    /// What VoiceOver says of a button that is only "Clear" beside its heading.
    public static func clears(_ heading: ShownText) -> ShownText {
        return PickLines.clears(heading)
    }
}
