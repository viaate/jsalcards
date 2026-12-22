// The search tab: a search field with the site's prompt, and the schools found under
// it in the Pick screen's own rows (Pick/PickRows.swift). The ring of a saved school is filled.
// A tap on a school offers, at its row, what the app can do with it: make it the home school, or
// save it while there is room (Settings' own words for the same); a tap on the home school opens
// My School. A school's own page comes later.
//
// Whose field it is, is a matter of the phone and never of how it is held (`ownsField`), so that no
// fold can ever leave two on the screen. On every iPhone but the Duo the system draws it, with its
// glass and its button, and there is no other. An iPhone Duo has none of the system's, open or
// closed: the system keeps its field in the bar, beside the page it belongs to, and a fold that
// took that page away for the panel could leave it standing there. The Duo's one field is Pick's
// own (`field`), closed at the top of the page and open in the panel, and a fold keeps what is
// typed in it.
//
// The prompt reaches this view as a field of the screen's model, never from a word table.
//
// On the open iPhone Duo the page is Pick's (lead ruling R36f): the field and the schools found are in
// the panel that floats over the map, and the map behind it is the whole country with a pin at each
// school found (Pick/CountryMap.swift).

import SnowlightCore
import SwiftUI

struct SearchTab: View {
    let model: SearchModel
    @ObservedObject var search: SchoolSearch
    let schools: ChosenSchools
    /// The country's map behind the panel on the open iPhone Duo, once there is one, and what the
    /// live files put on it.
    let country: MapHost?
    let live: MapLive
    /// Called with a school to make the home school.
    let makeHome: (PickRow) -> Void
    /// Called with a school to save.
    let save: (PickRow) -> Void

    /// What has been typed.
    @State private var query: SearchQuery
    /// Whether our own field has the keyboard.
    @FocusState private var typing: Bool
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.outsideScreen) private var outsideScreen
    /// How far what is found is scrolled, kept over a fold, and the height of what it holds, once
    /// it is laid out.
    @State private var kept = KeptScroll()
    @State private var holds: CGFloat?

    /// `query` is what the field holds at first: nothing, but for a picture of the tour.
    init(
        model: SearchModel,
        search: SchoolSearch,
        query: SearchQuery = SearchQuery(),
        schools: ChosenSchools,
        country: MapHost?,
        live: MapLive,
        makeHome: @escaping (PickRow) -> Void,
        save: @escaping (PickRow) -> Void
    ) {
        self.model = model
        self.search = search
        self.schools = schools
        self.country = country
        self.live = live
        self.makeHome = makeHome
        self.save = save
        _query = State(initialValue: query)
    }

    var body: some View {
        page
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

    /// The page with our own field, over the map where the window is wide enough for the panel; or the
    /// page with the system's.
    @ViewBuilder private var page: some View {
        if ownsField {
            GeometryReader { room in
                if sizeClass == .regular, let floating = SearchTab.floats(in: room.size, insets: room.safeAreaInsets, typing: typing) {
                    floats(floating, room: room.size, insets: room.safeAreaInsets)
                } else {
                    own
                }
            }
        } else {
            system
        }
    }

    /// Whether the search field is our own: on an iPhone Duo, which is known by its outside screen
    /// (Shell/ThisPhone.swift) and stays one through every fold. No other iPhone has a window of the
    /// regular width; the picture tour gives one the open Duo's.
    private var ownsField: Bool {
        outsideScreen != nil || sizeClass == .regular
    }

    /// The one field of our own, wherever the page has it.
    private var field: some View {
        PickField(query: $query, typing: $typing, prompt: model.prompt)
    }

    // The panel over the map --------------------------------------------------------------------

    /// Where the panel floats in a room that keeps to the safe area: down to the window's foot or,
    /// while a name is typed, to the keyboard; nil where the window is not wide enough for it.
    private static func floats(in room: CGSize, insets: EdgeInsets, typing: Bool) -> FloatingPlace? {
        floatingPlace(
            widthClass: WidthClass.regular,
            windowWidth: Double(insets.leading + room.width + insets.trailing),
            windowHeight: Double(insets.top + room.height + (typing ? 0 : insets.bottom)),
            top: Double(insets.top),
            leading: Double(insets.leading),
            trailing: Double(insets.trailing)
        )
    }

    private func floats(_ floating: FloatingPlace, room: CGSize, insets: EdgeInsets) -> some View {
        ZStack(alignment: .topLeading) {
            CountryMap(
                host: country,
                live: live,
                state: search.state,
                floating: floating,
                holds: holds,
                top: insets.top,
                trailing: insets.trailing,
                foot: insets.top + room.height,
                brand: nil
            )
            GlassPanel(floating: floating, kept: kept, moves: false, holds: { tall in holds = tall }) {
                VStack(alignment: .leading, spacing: 0) {
                    field
                    results
                }
                .padding(.horizontal, 20)
                .padding(.top, 24)
                .padding(.bottom, CGFloat(FloatingPlace.foot))
            }
            .scrollDismissesKeyboard(.interactively)
            // The panel's place is the window's, and this room starts at the safe area's corner.
            .offset(x: -insets.leading, y: -insets.top)
        }
        .animation(.easeOut(duration: 0.25), value: typing)
    }

    private var results: some View {
        PickResultsList(
            results: PickResults(search.state),
            isOn: { row in
                schools.holds(row.school)
            },
            tap: PickTap.offers(PickOffers(schools: schools, makeHome: makeHome, save: save))
        )
    }

    // The closed iPhone Duo's page --------------------------------------------------------------

    /// The field stays at the top, on the closed Duo's own margin, and what is found scrolls under it.
    private var own: some View {
        VStack(alignment: .leading, spacing: 0) {
            field
                .padding(.top, 14)
                .padding(.bottom, 6)
            ScrollView(.vertical) {
                results
                    .padding(.bottom, 20)
                    // The taken row's ground runs 12 past the column on each side.
                    .padding(.horizontal, 12)
            }
            .scrollBounceBehavior(.basedOnSize)
            .modifier(KeepsScroll(kept))
            .scrollDismissesKeyboard(.immediately)
            .padding(.horizontal, -12)
        }
        .padding(.horizontal, 16)
        .readableColumn()
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background {
            Color.token(.page)
                .ignoresSafeArea()
        }
    }

    // The page as on any other phone ------------------------------------------------------------

    private var system: some View {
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
    }

    /// The schools found, or the one line; nothing at all while nothing is asked.
    @ViewBuilder private var found: some View {
        if PickResults(search.state) != PickResults.nothing {
            ScrollView(.vertical) {
                results
                    .padding(.horizontal, 20)
                    .padding(.bottom, 20)
                    .readableColumn()
            }
            .scrollDismissesKeyboard(.immediately)
        }
    }
}
