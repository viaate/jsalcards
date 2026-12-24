// The Pick screen's picture (-tour.pick found): a name typed, the schools found for it and the
// first of them picked, as approved draft 3 draws the screen. The schools are those of the
// made-up index the search's golden family is made over (Fixtures/tour/tour-search.bin, held to
// it by PickModelTests), found by the app's own search; nothing is read and nothing is asked. And
// the screen as the app first opens (-tour.pick first): nothing typed, nothing found.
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
        guard state == "found" || state == "first" else {
            Tour.note("there is no tour pick named " + state)
            return false
        }
        return true
    }()

    /// True where that screen has a name typed and its schools found.
    private static let picksFound: Bool = Tour.showsPick && UserDefaults.standard.string(forKey: "tour.pick") == "found"

    /// What is typed in the picture; nothing on every other launch.
    static let pickQuery: SearchQuery = Tour.typed(Tour.picksFound)

    /// The search's state in the picture: its answer there, and the first school picked.
    static let pickState: PickState = {
        guard Tour.picksFound, let found = Tour.found() else {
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
    static let findQuery: SearchQuery = Tour.typed(Tour.showsFind)

    /// The Search tab's state in its picture: the schools found.
    static let findState: PickState = {
        guard Tour.showsFind, let found = Tour.found() else {
            return PickState()
        }
        return Tour.answered(found)
    }()

    private static func typed(_ asked: Bool) -> SearchQuery {
        var query = SearchQuery()
        if asked {
            query.typed = "brackenfell"
        }
        return query
    }

    private static func found() -> PickList? {
        guard let bytes = TourFixtures.bytes(named: "tour-search.bin"), let finder = SchoolFinder(index: bytes) else {
            Tour.note("the tour's list of schools does not read")
            return nil
        }
        return finder.schools(for: Tour.typed(true))
    }

    private static func answered(_ found: PickList) -> PickState {
        var state = PickState()
        let number = state.ask()
        state.answer(found, to: number)
        return state
    }
}

#endif
