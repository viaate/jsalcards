// The app's root view: the system's tab bar with the four tabs, then the search tab.
//
// The system draws the bar, its glass and the search button; none of that is drawn here.
// Only the four tab icons are ours: approved draft 3's glyphs (Shell/Names.swift). The My
// School tab shows the school's panel over the map (MySchool/MySchoolScreen.swift) when it
// is handed a model, and the plain tab otherwise.
//
// The one map view (M3 2.4, Map/MapHost.swift) lies behind the TabView, in a ZStack, held
// here, so a tab switch never makes it again: the Map tab's page is clear over it
// (Map/MapScreen.swift, which measures the tab's window and insets for it) and every other
// tab covers it with its page color. In M3 the app has no data, so only a launch of the
// debug tour that asks for a map makes it (-tour.camera, or -tour.thenTab map); on every
// other launch, and always in a release build, there is no map view and the Map tab is the
// plain one (rule map.host).
//
// Every word on screen is a field of the shell's model: a view never names a word table
// (they are not public, so the compiler refuses) and holds no text in quotes.

import SnowlightCore
import SwiftUI

/// The root of the app.
public struct RootView: View {
    @StateObject private var appearance: AppearanceStore
    @StateObject private var outside: OutsideScreenStore
    @State private var selection: ScreenID
    /// The Map tab's window and insets, once its page has measured them (Map/MapScreen.swift).
    @State private var mapLayout: MapLayout?

    public init() {
        #if DEBUG
        // A launch of the picture tour first puts the look it asks for where the app
        // keeps its own choice, so that the app then reads it as it would on any launch.
        Tour.prepare()
        #endif
        _appearance = StateObject(wrappedValue: AppearanceStore())
        _outside = StateObject(wrappedValue: OutsideScreenStore())
        _selection = State(initialValue: RootView.firstScreen())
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

    /// The My School screen's model, when there is one to draw. In M1 the app reads no data
    /// yet, so only a launch of the debug tour that names a fixture hands one (Tour/Tour.swift);
    /// on every other launch, and always in a release build, the tab is the plain one.
    private static var school: MySchoolModel? {
        #if DEBUG
        if let school = Tour.school {
            return school
        }
        #endif
        return nil
    }

    /// True when this launch makes the map view: in M3 only a launch of the debug tour that
    /// asks for a map (Tour/Tour.swift); never in a release build.
    private static var makesMap: Bool {
        #if DEBUG
        return Tour.makesMap
        #else
        return false
        #endif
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
        ZStack {
            #if DEBUG
            if RootView.makesMap {
                MapHost(layout: mapLayout, sources: Tour.mapSources)
                    .ignoresSafeArea()
            }
            #endif
            tabs
        }
    }

    private var tabs: some View {
        TabView(selection: $selection) {
            Tab(value: ScreenID.mySchool) {
                if let school = RootView.school {
                    MySchoolScreen(model: school, plain: model.mySchool)
                } else {
                    EmptyTab(model: model.mySchool)
                }
            } label: {
                tabLabel(model.tabs.mySchool, ScreenID.mySchool, GlyphName.schoolFill, GlyphName.schoolLine)
            }
            Tab(value: ScreenID.map) {
                if RootView.makesMap {
                    MapScreen(measured: { layout in
                        mapLayout = layout
                    })
                } else {
                    EmptyTab(model: model.map)
                }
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
