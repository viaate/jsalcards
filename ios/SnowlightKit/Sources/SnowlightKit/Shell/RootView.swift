// The app's root view: the system's tab bar with the four tabs, then the search tab.
//
// The system draws the bar, its glass and the search button; none of that is drawn here.
// Only the four tab icons are ours: approved draft 3's glyphs (Shell/Names.swift). The My
// School tab shows the school's panel over the map (MySchool/MySchoolScreen.swift) when it
// is handed a model, and the plain tab otherwise; so does the Call it tab with the game
// (CallIt/CallItPage.swift).
//
// The school is the home school the phone keeps (Shell/SchoolStore.swift), and its model the
// live one (Net/LiveSchool.swift), made once here with the one reader of the site's files
// (Net/SiteFetcher.swift). The live school is told which school to show and whether the scene
// is active, and reads only then (route step 11). A launch of the picture tour or of a UI test
// shows the live school none, so such a launch makes no request and its pictures are its own
// fixtures' (`readsLive`, rule net.caller).
//
// On the open iPhone Duo on its side every tab but Search is its page in a glass panel over the map
// (Panel/GlassPanel.swift). That is asked of the window's size and width class alone, by each page
// for itself, so a fold changes no tab, no school and no store here.
//
// The map (R36) is two map views, each made once and kept, so a tab switch never makes one
// again: the Map tab's (Map/MapScreen.swift, which places it under the tab bar and measures the
// tab's window and insets for it) and the one behind My School's panel, Call it's and, on the open
// Duo, Settings', handed
// down through the environment (Map/SchoolMap.swift). The map feed held here
// (Map/MapFeed.swift) makes both and gives them what the live school's files put on them. It is
// started once a school is chosen, and never on a launch of the picture tour, whose own
// launches make a map of their own only when they ask for one (-tour.camera, or -tour.thenTab
// map; rule map.host).
//
// Until a school is picked on this phone (Shell/SchoolStore.swift), the Pick screen lies over
// the whole window, tab bar included (Pick/PickScreen.swift); Continue makes the picked school
// the home school and takes it away. It comes back where the site's directory, read whole, no
// longer has the home school (it closed, or its id changed): nothing could ever be shown of it,
// and My School would say for good that it cannot reach its data. The screen then says so, and
// the school picked takes the lost one's place among the saved. A launch of the picture tour
// shows it only where it asks (-tour.pick, or -tour.schools with none saved), and never makes a
// request.
//
// Every word on screen is a field of the shell's model: a view never names a word table
// (they are not public, so the compiler refuses) and holds no text in quotes.

import SnowlightCore
import SwiftUI

/// The root of the app.
public struct RootView: View {
    @StateObject private var appearance: AppearanceStore
    @StateObject private var outside: OutsideScreenStore
    @StateObject private var callIt: CallItStore
    /// The schools picked on this phone.
    @StateObject private var schools: SchoolStore
    /// The home school's day, live (Net/LiveSchool.swift).
    @StateObject private var live: LiveSchool
    /// The Map tab's map and the one behind My School, and what the live files put on them.
    @StateObject private var maps: MapFeed
    /// The one reader of the site's own files, for every screen that reads one.
    @State private var site: SiteFetcher
    /// The Pick screen's search and the Search tab's, over the one list of schools.
    @StateObject private var pick: SchoolSearch
    @StateObject private var find: SchoolSearch
    @State private var selection: ScreenID
    @Environment(\.scenePhase) private var scenePhase
    #if DEBUG
    /// The debug tour's own map, on a launch of it that asks for one; nil on every other launch.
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
        _callIt = StateObject(wrappedValue: RootView.game())
        let reader = SiteFetcher()
        let list = SchoolList(site: reader)
        _site = State(initialValue: reader)
        _schools = StateObject(wrappedValue: RootView.savedSchools())
        _live = StateObject(wrappedValue: LiveSchool(site: reader))
        _maps = StateObject(wrappedValue: MapFeed())
        #if DEBUG
        // A launch of the picture tour, or of a UI test, searches nothing and reads nothing, but
        // for the UI tests on the schools, which search a made-up list (Tour/TourSchools.swift).
        if let madeUp = TourSchools.list {
            _pick = StateObject(wrappedValue: SchoolSearch(list: madeUp))
            _find = StateObject(wrappedValue: SchoolSearch(list: madeUp))
        } else if TourPlan.ofThisLaunch != nil {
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
        let host: MapHost? = Tour.makesMap ? MapHost(sources: Tour.mapSources) : nil
        if let lights = Tour.mapLights {
            host?.show(lights)
        }
        _mapHost = State(initialValue: host)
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

    /// The pages, and what the app tells the live school, the maps and the game. Here and not on the
    /// tabs, which are not always there: Pick may be back on an iPhone Duo with a school still kept.
    private var window: some View {
        pages
            // The live school: which school, and whether the app is in front (it reads only then).
            .onChange(of: schools.chosen, initial: true) {
                showSchool()
            }
            .onChange(of: scenePhase, initial: true) {
                noteFront()
            }
            // The game hears every read, whichever tab is shown, so a pick settles.
            .onChange(of: gameReads, initial: true) {
                callIt.see(gameReads)
            }
    }

    /// The tabs, and over them the Pick screen while no school is picked. On an iPhone Duo the
    /// tabs wait until one is: the system stands the tab bar and a screen's own buttons in one
    /// column at the side, and Pick's Continue has it to itself, as drawn.
    private var pages: some View {
        ZStack {
            if !showsPick || outsideScreen == nil {
                shell
            }
            if showsPick {
                PickScreen(search: pick, query: firstQuery, isBack: live.schoolGone) { row in
                    take(row)
                }
                .environment(\.outsideScreen, outsideScreen)
                // VoiceOver stays on this screen, and off the tabs it covers.
                .accessibilityElement(children: .contain)
                .accessibilityAddTraits(.isModal)
                .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.25), value: showsPick)
        .background {
            WindowStyle(choice: appearance.choice)
                .frame(width: 0, height: 0)
                .accessibilityHidden(true)
        }
    }

    /// True while no school is picked, or the one picked is no longer in the site's directory; on
    /// a launch of the picture tour, only where it asks, or none of its own is saved.
    private var showsPick: Bool {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil && TourSchools.store == nil {
            return Tour.showsPick
        }
        #endif
        return schools.chosen.home == nil || live.schoolGone
    }

    /// Pick's Continue: the picked school is the home school, and My School shows it.
    private func take(_ row: PickRow) {
        let isBack: Bool = live.schoolGone
        if isBack, let gone = schools.chosen.home {
            // Nothing can be shown of it any more: it leaves the saved schools too.
            schools.remove(gone)
        }
        schools.choose(row)
        selection = ScreenID.mySchool
        if isBack {
            // Also where it is the very same school, which is no change of the saved ones: the
            // live school then looks for it anew (LiveRun.show).
            showSchool()
        }
    }

    /// What the Pick screen's field holds at first: nothing, but for a picture of the tour.
    private var firstQuery: SearchQuery {
        #if DEBUG
        return Tour.pickQuery
        #else
        return SearchQuery()
        #endif
    }

    /// What the live school's reads have brought, as the game is told it; nil with no school.
    private var gameReads: CallItReads? {
        guard let shown = live.model else {
            return nil
        }
        return CallItReads(
            closings: live.closings,
            predictions: live.predictions,
            season: live.season,
            record: live.record,
            settled: shown.lead != MySchoolModel.Lead.loading
        )
    }

    /// The schools kept on the phone, or those a UI test keeps apart from them.
    private static func savedSchools() -> SchoolStore {
        #if DEBUG
        if let apart = TourSchools.store {
            return SchoolStore(store: apart)
        }
        #endif
        return SchoolStore()
    }

    /// The Call it game kept on the phone, or the one a tour launch asks for.
    private static func game() -> CallItStore {
        #if DEBUG
        if let game = TourCallIt.game {
            return game
        }
        #endif
        return CallItStore()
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
        if RootView.readsLive, schools.chosen.home != nil {
            maps.start(site: site, school: live)
        }
    }

    /// Tells it whether the app is in front.
    private func noteFront() {
        live.front(scenePhase == ScenePhase.active)
        maps.front(scenePhase == ScenePhase.active)
    }

    /// What the shell shows, for the appearance now chosen and, on an iPhone Duo, the
    /// Outside screen layout now chosen.
    private var model: ShellModel {
        ShellModel(appearance: appearance.choice, outsideScreen: outsideScreen, schools: listedSchools)
    }

    /// The schools Settings lists: those picked on this phone, and none on a launch of the
    /// picture tour, whose pictures are of a phone's first day, but where it names its own.
    private var listedSchools: ChosenSchools? {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil && TourSchools.store == nil {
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
                CallItPage(game: callIt, plain: model.callIt)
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
                    schools: savedActions,
                    behind: school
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

    /// What the rows of the saved schools ask for: Settings', and the Map tab's on the open Duo.
    private var savedActions: SavedSchoolsActions {
        SavedSchoolsActions(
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
    }

    /// The tabs, with what every one of them reads. Apart from the tab view itself, so that the
    /// compiler reads each on its own.
    private var shell: some View {
        tabs
        .tint(Color.token(.ink))
        // Every screen reads the Outside screen layout from here (Layout/SideControls.swift).
        .environment(\.outsideScreen, outsideScreen)
        // The map behind My School's panel and Call it's, once the school's place on it is known.
        .environment(\.mapBehind, maps.live.school == nil ? nil : maps.panel)
        #if DEBUG
        // The tab shown, for a map picture's facts (Tour/Tour.swift).
        .onChange(of: selection, initial: true) {
            Tour.noteTab(selection)
        }
        #endif
    }

    /// The Map tab's page: the live map (Map/MapScreen.swift), or its plain ground for the
    /// moment before its first style can be made; the plain tab with no school chosen. On a
    /// launch of the picture tour that makes a map, the tour's own, with its own lights or bare;
    /// on its other launches, the plain tab.
    @ViewBuilder private var mapPage: some View {
        #if DEBUG
        if let host = mapHost {
            MapScreen(host: host, live: Tour.mapLights)
        } else {
            liveMap
        }
        #else
        liveMap
        #endif
    }

    @ViewBuilder private var liveMap: some View {
        if let host = maps.tab {
            MapScreen(host: host, live: maps.live, saved: model.settings.savedSchools, schools: savedActions)
        } else if RootView.readsLive && schools.chosen.home != nil {
            Color.token(.mapBg)
                .ignoresSafeArea()
        } else {
            EmptyTab(model: model.map)
        }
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
