// The search tab: a search field with the site's prompt, and the schools found under
// it in the Pick screen's own rows (Pick/PickRows.swift). The ring of a saved school is filled.
// A tap on a school opens its page (Schools/SchoolPageSheet.swift), which offers what the app can do with
// it: make it the home school, or save it while there is room; a tap on the home school opens My School.
//
// With nothing typed the page is not empty: it has the saved schools with their days, the schools last opened
// from here, and "Schools near you" (Shell/SearchStartList.swift). A tap on that one asks where the phone is,
// for the first time; what comes of it takes the page's place under the same words, with "Clear" to go back.
// So do a letter typed and taken away again, and leaving the tab. Where the phone cannot say where it is, the
// page is as it was and the field takes the keyboard, as on Pick: the other way to find a school.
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
    /// The saved schools, those last opened from here, and what is known of the saved ones' days.
    let schools: ChosenSchools?
    let recent: RecentSchools
    @ObservedObject var days: SchoolDays
    /// The country's map behind the panel on the open iPhone Duo, once there is one, and what the
    /// live files put on it.
    let country: MapHost?
    let live: MapLive
    /// Called with a school found to open its page, or My School for the home school.
    let open: (PickRow) -> Void
    /// The same with a saved school, or one opened from here before.
    let reopen: (HomeSchool) -> Void
    /// Forgets the schools opened from here before.
    let clearRecent: () -> Void

    /// What has been typed.
    @State private var query: SearchQuery
    /// Whether the field has the keyboard, ours or the system's.
    @FocusState private var typing: Bool
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var textSize
    /// How far what is found is scrolled, kept over a fold, and the height of what it holds, once
    /// it is laid out.
    @State private var kept = KeptScroll()
    @State private var holds: CGFloat?
    /// Counts the times the page is another one, and is seen from its top.
    @State private var starts = 0

    /// `query` is what the field holds at first: nothing, but for a picture of the tour.
    init(
        model: SearchModel,
        search: SchoolSearch,
        query: SearchQuery = SearchQuery(),
        schools: ChosenSchools?,
        recent: RecentSchools,
        days: SchoolDays,
        country: MapHost?,
        live: MapLive,
        open: @escaping (PickRow) -> Void,
        reopen: @escaping (HomeSchool) -> Void,
        clearRecent: @escaping () -> Void
    ) {
        self.model = model
        self.search = search
        self.schools = schools
        self.recent = recent
        self.days = days
        self.country = country
        self.live = live
        self.open = open
        self.reopen = reopen
        self.clearRecent = clearRecent
        _query = State(initialValue: query)
    }

    var body: some View {
        page
            .environment(\.pageStart, starts)
            .onChange(of: query) {
                search.ask(query)
            }
            .onChange(of: search.state.isAtRest) {
                if kept.offset > 0 {
                    starts += 1
                }
            }
            .onChange(of: scenePhase) {
                if scenePhase == ScenePhase.active {
                    search.lookAgain()
                }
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

    // What is under the field, wherever that is --------------------------------------------------

    /// What is found, or the one line; and while nothing is asked, the page's own schools under it.
    private var results: some View {
        VStack(alignment: .leading, spacing: 0) {
            if search.state.isNear {
                ClearHeading(title: start.near, clear: { search.leavePlace() })
            }
            PickResultsList(
                results: PickResults(search.state),
                isOn: { row in
                    schools?.holds(row.school) == true
                },
                tap: PickTap.opens(open),
                hasHeading: !search.state.isNear
            )
            if search.state.isAtRest {
                SearchStartList(start: start, open: reopen, clear: clearRecent, askPlace: { askPlace() })
            }
        }
    }

    private var start: SearchStart {
        SearchStart(schools: schools, days: days.days, recent: recent)
    }

    /// "Schools near you": the one tap that asks where the phone is.
    private func askPlace() {
        typing = false
        search.askPlace {
            typing = true
        }
        query = SearchQuery()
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

    /// Where the system has its field. Left to itself iOS 27 puts it under the large title and hides it until
    /// the page is pulled down, so there it is always shown; iOS 26 has it at the window's foot.
    private var place: SearchFieldPlacement {
        if #available(iOS 27, *) {
            return SearchFieldPlacement.navigationBarDrawer(displayMode: .always)
        }
        return SearchFieldPlacement.automatic
    }

    /// Its title is the system's large one, since only the system can keep it over a field that iOS 26 has at the
    /// window's foot and iOS 27 at the top of the page. It goes while the field is in use, and as the page is scrolled.
    /// Over a field that always shows, iOS 27 draws it small and centred, also when it is asked for the large one.
    private var system: some View {
        NavigationStack {
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 0) {
                    // The system's own margin, 16 or 20 by the phone's width: its title stands on it.
                    results
                        .scenePadding(.horizontal)
                        .padding(.bottom, 20)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .readableColumn()
            }
            .scrollBounceBehavior(.basedOnSize)
            .modifier(KeepsScroll(kept))
            .scrollDismissesKeyboard(.immediately)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background {
                Color.token(.page)
                    .ignoresSafeArea()
            }
            .navigationTitle(start.title.text)
            // The system's field has one line: at the largest sizes of text it asks with the page's own short word.
            .searchable(text: $query.typed, placement: place, prompt: textSize.isAccessibilitySize ? start.title.text : model.prompt.text)
            .searchFocused($typing)
            // A school's name is no word of the dictionary's: it is searched as typed, as on Pick.
            .autocorrectionDisabled()
        }
    }
}
