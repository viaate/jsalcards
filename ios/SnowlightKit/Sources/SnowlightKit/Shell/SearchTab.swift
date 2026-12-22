// The search tab: the system's search field with the site's prompt, and the schools found under
// it in the Pick screen's own rows (Pick/PickRows.swift). The ring of a saved school is filled.
// A tap on a school offers, at its row, what the app can do with it: make it the home school, or
// save it while there is room (Settings' own words for the same); a tap on the home school opens
// My School. A school's own page comes later.
//
// The system draws the field, its glass and its button. The prompt reaches this view as a
// field of the screen's model, never from a word table.

import SnowlightCore
import SwiftUI

struct SearchTab: View {
    let model: SearchModel
    @ObservedObject var search: SchoolSearch
    let schools: ChosenSchools
    /// Called with a school to make the home school.
    let makeHome: (PickRow) -> Void
    /// Called with a school to save.
    let save: (PickRow) -> Void

    /// What has been typed.
    @State private var query = SearchQuery()

    var body: some View {
        NavigationStack {
            Color.token(.page)
                .ignoresSafeArea()
                .overlay(alignment: .top) {
                    found
                }
                .searchable(text: $query.typed, prompt: model.prompt.text)
                // A school's name is no word of the dictionary's: it is searched as typed, as on Pick.
                .autocorrectionDisabled()
        }
        .onChange(of: query) {
            search.ask(query)
        }
        .onAppear {
            search.open()
            search.ask(query)
        }
        .onDisappear {
            search.close()
        }
    }

    /// The schools found, or the one line; nothing at all while nothing is asked.
    @ViewBuilder private var found: some View {
        let results = PickResults(search.state)
        if results != PickResults.nothing {
            ScrollView(.vertical) {
                PickResultsList(
                    results: results,
                    isOn: { row in
                        schools.holds(row.school)
                    },
                    tap: PickTap.offers(PickOffers(schools: schools, makeHome: makeHome, save: save))
                )
                .padding(.horizontal, 20)
                .padding(.bottom, 20)
                .readableColumn()
            }
            .scrollDismissesKeyboard(.immediately)
        }
    }
}
