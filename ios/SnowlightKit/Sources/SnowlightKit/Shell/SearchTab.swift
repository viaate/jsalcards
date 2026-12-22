// The search tab: the system's search field with the site's prompt, and the schools found under
// it in the Pick screen's own rows (Pick/PickRows.swift). The ring of a saved school is filled.
// A tap on a school offers what the app can do with it tonight: make it the home school, or save
// it while there is room (Settings' own words for the same). A school's own page comes later.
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
    /// The school tapped, while what can be done with it is offered.
    @State private var tapped: PickRow?
    @State private var offers = false

    var body: some View {
        NavigationStack {
            Color.token(.page)
                .ignoresSafeArea()
                .overlay(alignment: .top) {
                    found
                }
                .searchable(text: $query.typed, prompt: model.prompt.text)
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
                    tap: { row in
                        // The home school is all it can be already.
                        if row.school != schools.home {
                            tapped = row
                            offers = true
                        }
                    }
                )
                .padding(.horizontal, 20)
                .padding(.bottom, 20)
                .readableColumn()
            }
            .scrollDismissesKeyboard(.immediately)
            .confirmationDialog(title, isPresented: $offers, titleVisibility: Visibility.visible, presenting: tapped) { row in
                Button {
                    makeHome(row)
                } label: {
                    ShownLabel(SearchModel.asHome)
                }
                if !schools.holds(row.school) && !schools.isFull {
                    Button {
                        save(row)
                    } label: {
                        ShownLabel(SearchModel.asSaved)
                    }
                }
            }
        }
    }

    /// The tapped school's name, over what is offered.
    private var title: Text {
        (tapped?.whole ?? model.prompt).text
    }
}
