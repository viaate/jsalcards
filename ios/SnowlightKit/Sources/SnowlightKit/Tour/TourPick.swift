// The Pick screen's picture (-tour.pick found): a name typed, the schools found for it and the
// first of them picked, as approved draft 3 draws the screen. The schools are those of the
// made-up index the search's golden family is made over (Fixtures/tour/tour-search.bin, held to
// it by PickModelTests), found by the app's own search; nothing is read and nothing is asked.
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
        guard state == "found" else {
            Tour.note("there is no tour pick named " + state)
            return false
        }
        return true
    }()

    /// What is typed in the picture; nothing on every other launch.
    static let pickQuery: SearchQuery = {
        var query = SearchQuery()
        if Tour.showsPick {
            query.typed = "brackenfell"
        }
        return query
    }()

    /// The search's state in the picture: its answer there, and the first school picked.
    static let pickState: PickState = {
        var state = PickState()
        guard Tour.showsPick else {
            return state
        }
        guard let bytes = TourFixtures.bytes(named: "tour-search.bin"), let engine = SearchEngine(index: bytes) else {
            Tour.note("the tour's list of schools does not read")
            return state
        }
        let rows = engine.schools(for: Tour.pickQuery)
        let number = state.ask()
        state.answer(rows, to: number)
        if let first = rows.first {
            state.choose(first)
        }
        return state
    }()
}

#endif
