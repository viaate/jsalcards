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
// Every word on screen is a field of the shell's model: a view never names a word table
// (they are not public, so the compiler refuses) and holds no text in quotes.

import SnowlightCore
import SwiftUI

/// The root of the app.
public struct RootView: View {
    @StateObject private var appearance: AppearanceStore
    @StateObject private var outside: OutsideScreenStore
    @StateObject private var schools: SchoolStore
    @StateObject private var live: LiveSchool
    /// The one reader of the site's own files, for every screen that reads one.
    @State private var site: SiteFetcher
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
        _site = State(initialValue: reader)
        _schools = StateObject(wrappedValue: SchoolStore())
        _live = StateObject(wrappedValue: LiveSchool(site: reader))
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
        shell.modifier(TourStage(appearance: appearance, outside: outside, selection: $selection))
        #else
        shell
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
        ShellModel(appearance: appearance.choice, outsideScreen: outsideScreen)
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

    private var shell: some View {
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
                    }
                )
            } label: {
                tabLabel(model.tabs.settings, ScreenID.settings, GlyphName.gearFill, GlyphName.gearLine)
            }
            // The system gives this tab its own place beside the bar, and its symbol.
            Tab(value: ScreenID.search, role: .search) {
                SearchTab(model: model.search)
            }
        }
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
