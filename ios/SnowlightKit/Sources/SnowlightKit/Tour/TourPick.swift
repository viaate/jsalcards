// The Pick screen's picture (-tour.pick found): a name typed, the schools found for it and the
// first of them picked, as approved draft 3 draws the screen. The schools are those of the
// made-up index the search's golden family is made over (Fixtures/tour/tour-search.bin, held to
// it by PickModelTests), found by the app's own search; nothing is read and nothing is asked. The
// same with a town typed (-tour.pick town): the list then goes on to the schools near it, so no count
// stands beside its heading, and the first of them, the one picked, has a name of two lines. And the
// screen as the app first opens (-tour.pick first): nothing typed, nothing found.
//
// And the Search tab's (-tour.find found): the same name typed and the same schools found.
//
// Debug builds only, as all of the tour.

#if DEBUG

import Foundation
import SnowlightCore

extension Tour {
    /// True on a launch that asks for the Pick screen.
    static let showsPick: Bool = {
        guard TourPlan.ofThisLaunch != nil, let state = UserDefaults.standard.string(forKey: "tour.pick") else {
            return false
        }
        guard ["found", "town", "first"].contains(state) else {
            Tour.note("there is no tour pick named " + state)
            return false
        }
        return true
    }()

    /// What is typed in the picture: a name or a town; nothing on every other launch.
    static let pickQuery: SearchQuery = {
        guard Tour.showsPick, let state = UserDefaults.standard.string(forKey: "tour.pick") else {
            return SearchQuery()
        }
        if state == "found" {
            return Tour.typing(Tour.someName)
        }
        if state == "town" {
            return Tour.typing(Tour.someTown)
        }
        return SearchQuery()
    }()

    /// The search's state in the picture: its answer there, and the first school picked.
    static let pickState: PickState = {
        guard Tour.pickQuery != SearchQuery(), let found = Tour.found(for: Tour.pickQuery) else {
            return PickState()
        }
        var state = Tour.answered(found)
        if let first = found.rows.first {
            state.choose(first)
        }
        return state
    }()

    /// True on a launch that asks for the schools found in the Search tab.
    static let showsFind: Bool = {
        guard TourPlan.ofThisLaunch?.screen == ScreenID.search, let state = UserDefaults.standard.string(forKey: "tour.find") else {
            return false
        }
        guard state == "found" else {
            Tour.note("there is no tour find named " + state)
            return false
        }
        return true
    }()

    /// What is typed in the Search tab's picture; nothing on every other launch.
    static let findQuery: SearchQuery = Tour.showsFind ? Tour.typing(Tour.someName) : SearchQuery()

    /// The Search tab's state in its picture: the schools found.
    static let findState: PickState = {
        guard Tour.showsFind, let found = Tour.found(for: Tour.findQuery) else {
            return PickState()
        }
        return Tour.answered(found)
    }()

    /// What is typed: a word of four of the made-up schools' names, and one of their towns.
    private static let someName = "brackenfell"
    private static let someTown = "foxmere"

    private static func typing(_ text: String) -> SearchQuery {
        var query = SearchQuery()
        query.typed = text
        return query
    }

    private static func found(for query: SearchQuery) -> PickList? {
        guard let bytes = TourFixtures.bytes(named: "tour-search.bin"), let finder = SchoolFinder(index: bytes) else {
            Tour.note("the tour's list of schools does not read")
            return nil
        }
        return finder.schools(for: query)
    }

    private static func answered(_ found: PickList) -> PickState {
        var state = PickState()
        let number = state.ask()
        state.answer(found, to: number)
        return state
    }
}

#endif
