// The app's root view: the system's tab bar with the four tabs, then the search tab.
//
// The system draws the bar, its glass and the search button; none of that is drawn here.
// Only the four tab icons are ours: approved draft 3's glyphs (Shell/Names.swift). The My
// School tab shows the school's panel over the map (MySchool/MySchoolScreen.swift) when it
// is handed a model, and the plain tab otherwise.
//
// The school is the home school the phone keeps (Shell/SchoolStore.swift), and its model the
// live one (Net/LiveSchool.swift), made once here with the one reader of the site's files
// (Net/SiteFetcher.swift). The live school is told which school to show and whether the scene
// is active, and reads only then (route step 11). A launch of the picture tour or of a UI test
// shows the live school none, so such a launch makes no request and its pictures are its own
// fixtures' (`readsLive`, rule net.caller).
//
// The one map view (M3 2.4, lead ruling MV-1) is made once by the MapHost held here
// (Map/MapHost.swift), so a tab switch never makes it again, and it is shown inside the Map
// tab's page (Map/MapScreen.swift, which places it under the tab bar and measures the tab's
// window and insets for it); every other tab's page is as it was. In M3 the app has no data,
// so only a launch of the debug tour that asks for a map makes the host (-tour.camera, or
// -tour.thenTab map); on every other launch, and always in a release build, there is no map
// view and the Map tab is the plain one (rule map.host).
//
// Until a school is picked on this phone (Shell/SchoolStore.swift), the Pick screen lies over
// the whole window, tab bar included (Pick/PickScreen.swift); Continue makes the picked school
// the home school and takes it away. It comes back where the site's directory, read whole, no
// longer has the home school (it closed, or its id changed): nothing could ever be shown of it,
// and My School would say for good that it cannot reach its data. A launch of the picture tour
// shows it only where it asks
// (-tour.pick), and never makes a request.
//
// Every word on screen is a field of the shell's model: a view never names a word table
// (they are not public, so the compiler refuses) and holds no text in quotes.

import SnowlightCore
import SwiftUI

/// The root of the app.
public struct RootView: View {
    @StateObject private var appearance: AppearanceStore
    @StateObject private var outside: OutsideScreenStore
    /// The schools picked on this phone.
    @StateObject private var schools: SchoolStore
    /// The home school's day, live (Net/LiveSchool.swift).
    @StateObject private var live: LiveSchool
    /// The one reader of the site's own files, for every screen that reads one.
    @State private var site: SiteFetcher
    /// The Pick screen's search and the Search tab's, over the one list of schools.
    @StateObject private var pick: SchoolSearch
    @StateObject private var find: SchoolSearch
    @State private var selection: ScreenID
    @Environment(\.scenePhase) private var scenePhase
    #if DEBUG
    /// The one map view's host, on a launch of the debug tour that asks for a map; nil on
    /// every other launch.
    @State private var mapHost: MapHost?
    #endif

    public init() {
        #if DEBUG
        // A launch of the picture tour first puts the look it asks for where the app
        // keeps its own choice, so that the app then reads it as it would on any launch.
        Tour.prepare()
        #endif
        _appearance = StateObject(wrappedValue: AppearanceStore())
        _outside = StateObject(wrappedValue: OutsideScreenStore())
        let reader = SiteFetcher()
        let list = SchoolList(site: reader)
        _site = State(initialValue: reader)
        _schools = StateObject(wrappedValue: SchoolStore())
        _live = StateObject(wrappedValue: LiveSchool(site: reader))
        #if DEBUG
        // A launch of the picture tour, or of a UI test, searches nothing and reads nothing.
        if TourPlan.ofThisLaunch != nil {
            _pick = StateObject(wrappedValue: SchoolSearch(standing: Tour.pickState))
            _find = StateObject(wrappedValue: SchoolSearch(standing: PickState()))
        } else {
            _pick = StateObject(wrappedValue: SchoolSearch(list: list))
            _find = StateObject(wrappedValue: SchoolSearch(list: list))
        }
        #else
        _pick = StateObject(wrappedValue: SchoolSearch(list: list))
        _find = StateObject(wrappedValue: SchoolSearch(list: list))
        #endif
        _selection = State(initialValue: RootView.firstScreen())
        #if DEBUG
        _mapHost = State(initialValue: Tour.makesMap ? MapHost(sources: Tour.mapSources) : nil)
        #endif
    }

    public var body: some View {
        // In debug builds the picture tour (Tour/) watches the shell appear, so that it
        // can write the words of the screen's model for the picture being taken; on the
        // one tour launch that asks for the machine probe, it shows the probe in place
        // of the shell; on a launch that asks to switch to the Map tab, it makes the switch
        // through the tab's own selection. A release build holds none of it.
        #if DEBUG
        window.modifier(TourStage(appearance: appearance, outside: outside, selection: $selection))
        #else
        window
        #endif
    }

    /// The tabs, and over them the Pick screen while no school is picked.
    private var window: some View {
        ZStack {
            shell
            if showsPick {
                PickScreen(search: pick, query: firstQuery) { row in
                    schools.choose(row)
                    selection = ScreenID.mySchool
                }
                .environment(\.outsideScreen, outsideScreen)
                // VoiceOver stays on this screen, and off the tabs it covers.
                .accessibilityElement(children: .contain)
                .accessibilityAddTraits(.isModal)
                .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.25), value: showsPick)
    }

    /// True while no school is picked, or the one picked is no longer in the site's directory; on
    /// a launch of the picture tour, only where it asks.
    private var showsPick: Bool {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil {
            return Tour.showsPick
        }
        #endif
        return schools.chosen.home == nil || live.schoolGone
    }

    /// What the Pick screen's field holds at first: nothing, but for a picture of the tour.
    private var firstQuery: SearchQuery {
        #if DEBUG
        return Tour.pickQuery
        #else
        return SearchQuery()
        #endif
    }

    /// The screen the app opens to: My School, or the screen a tour launch names.
    private static func firstScreen() -> ScreenID {
        #if DEBUG
        if let screen = TourPlan.ofThisLaunch?.screen {
            return screen
        }
        #endif
        return ScreenID.mySchool
    }

    /// The My School screen's model, when there is one to draw: the live school's, or on a
    /// launch of the debug tour that names a fixture, the fixture's (Tour/Tour.swift); nil with
    /// no school chosen.
    private var school: MySchoolModel? {
        #if DEBUG
        if let school = Tour.school {
            return school
        }
        #endif
        return live.model
    }

    /// Whether this launch reads the live files: every launch but the picture tour's and a UI
    /// test's, which draw their own fixtures and make no request.
    private static var readsLive: Bool {
        #if DEBUG
        return TourPlan.ofThisLaunch == nil
        #else
        return true
        #endif
    }

    /// Tells the live school which school to show.
    private func showSchool() {
        live.show(RootView.readsLive ? schools.chosen.home : nil)
    }

    /// Tells it whether the app is in front.
    private func noteFront() {
        live.front(scenePhase == ScenePhase.active)
    }

    /// What the shell shows, for the appearance now chosen and, on an iPhone Duo, the
    /// Outside screen layout now chosen.
    private var model: ShellModel {
        ShellModel(appearance: appearance.choice, outsideScreen: outsideScreen, schools: listedSchools)
    }

    /// The schools Settings lists: those picked on this phone, and none on a launch of the
    /// picture tour, whose pictures are of a phone's first day.
    private var listedSchools: ChosenSchools? {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil {
            return nil
        }
        #endif
        return schools.chosen
    }

    /// The kept Outside screen choice on a phone with an outside screen (Shell/ThisPhone.swift),
    /// and nil on any other phone: there the row does not exist and the layout is as it was.
    private var outsideScreen: OutsideScreenChoice? {
        RootView.showsOutsideScreenRow ? outside.choice : nil
    }

    /// True on a phone with an outside screen. In debug builds the picture tour may also
    /// show the row on another phone, for one picture that its pixel check must find wrong.
    private static var showsOutsideScreenRow: Bool {
        #if DEBUG
        return Tour.showsOutsideScreenRow
        #else
        return ThisPhone.hasOuterScreen
        #endif
    }

    /// The system's tab view: the four tabs and the search tab.
    private var tabs: some View {
        TabView(selection: $selection) {
            Tab(value: ScreenID.mySchool) {
                if let shown = school {
                    MySchoolScreen(model: shown, plain: model.mySchool)
                } else {
                    EmptyTab(model: model.mySchool)
                }
            } label: {
                tabLabel(model.tabs.mySchool, ScreenID.mySchool, GlyphName.schoolFill, GlyphName.schoolLine)
            }
            Tab(value: ScreenID.map) {
                mapPage
            } label: {
                tabLabel(model.tabs.map, ScreenID.map, GlyphName.mapFill, GlyphName.mapLine)
            }
            Tab(value: ScreenID.callIt) {
                EmptyTab(model: model.callIt)
            } label: {
                tabLabel(model.tabs.callIt, ScreenID.callIt, GlyphName.pickFill, GlyphName.pickLine)
            }
            Tab(value: ScreenID.settings) {
                SettingsScreen(
                    model: model.settings,
                    choose: { choice in
                        appearance.choose(choice)
                    },
                    chooseOutsideScreen: { choice in
                        outside.choose(choice)
                    },
                    schools: SavedSchoolsActions(
                        makeHome: { school in
                            schools.makeHome(school)
                        },
                        remove: { school in
                            schools.remove(school)
                        },
                        move: { places, target in
                            schools.move(from: places, to: target)
                        },
                        add: {
                            selection = ScreenID.search
                        }
                    )
                )
            } label: {
                tabLabel(model.tabs.settings, ScreenID.settings, GlyphName.gearFill, GlyphName.gearLine)
            }
            // The system gives this tab its own place beside the bar, and its symbol.
            Tab(value: ScreenID.search, role: .search) {
                SearchTab(
                    model: model.search,
                    search: find,
                    schools: schools.chosen,
                    makeHome: { row in
                        // Its day is what was asked for, as after Pick's Continue; the search
                        // itself would show no change for a school already saved.
                        schools.choose(row)
                        selection = ScreenID.mySchool
                    },
                    save: { row in
                        schools.add(row)
                    }
                )
            }
        }
    }

    /// The tabs, with what every one of them reads and what the app tells the live school. Apart
    /// from the tab view itself, so that the compiler reads each on its own.
    private var shell: some View {
        tabs
        .tint(Color.token(.ink))
        // Every screen reads the Outside screen layout from here (Layout/SideControls.swift).
        .environment(\.outsideScreen, outsideScreen)
        // The live school: which school, and whether the app is in front (it reads only then).
        .onChange(of: schools.chosen, initial: true) {
            showSchool()
        }
        .onChange(of: scenePhase, initial: true) {
            noteFront()
        }
        .background {
            WindowStyle(choice: appearance.choice)
                .frame(width: 0, height: 0)
                .accessibilityHidden(true)
        }
        #if DEBUG
        // The tab shown, for a map picture's facts (Tour/Tour.swift).
        .onChange(of: selection, initial: true) {
            Tour.noteTab(selection)
        }
        #endif
    }

    /// The Map tab's page: the map, shown through the host, on a launch that makes it
    /// (Map/MapScreen.swift); the plain tab otherwise, and always in a release build.
    @ViewBuilder private var mapPage: some View {
        #if DEBUG
        if let host = mapHost {
            MapScreen(host: host)
        } else {
            EmptyTab(model: model.map)
        }
        #else
        EmptyTab(model: model.map)
        #endif
    }

    /// A tab's label: its name from the model, and its glyph: the filled one while the
    /// tab is chosen, the line one when it is not.
    private func tabLabel(_ tab: TabModel, _ screen: ScreenID, _ chosen: GlyphName, _ other: GlyphName) -> some View {
        Label {
            ShownLabel(tab.title)
        } icon: {
            (selection == screen ? chosen : other).tabImage
        }
    }
}
