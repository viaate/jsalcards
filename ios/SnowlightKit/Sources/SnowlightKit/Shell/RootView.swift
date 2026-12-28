// The app's root view: the system's tab bar with the four tabs, then the search tab.
//
// The system draws the bar, its glass and the search button; none of that is drawn here.
// Only the four tab icons are ours, approved draft 3's glyphs (Shell/Names.swift), and the
// chosen one's ink, which follows the glass (`colorTabs`). The My
// School tab shows the school's panel over the map (MySchool/MySchoolScreen.swift) when it
// is handed a model; so does the Call it tab with the game (CallIt/CallItPage.swift). With no
// school picked My School and Call it say what they will show, with a button that opens Pick
// (Shell/NoSchoolTab.swift), and the Map tab has the map of the whole country.
//
// The school is the home school the phone keeps (Shell/SchoolStore.swift), and its model the
// live one (Net/LiveSchool.swift), made once here with the one reader of the site's files
// (Net/SiteFetcher.swift). The live school is told which school to show and whether the scene
// is active, and reads only then (route step 11). A launch of the picture tour or of a UI test
// shows the live school none, so such a launch makes no request and its pictures are its own
// fixtures' (`readsLive`, rule net.caller).
//
// On the open iPhone Duo on its side every tab is its page in a glass panel over the map
// (Panel/GlassPanel.swift). That is asked of the window's size and width class alone, by each page
// for itself, so a fold changes no tab, no school and no store here.
//
// The map (R36) is two map views, each made once and kept, so a tab switch never makes one
// again: the Map tab's (Map/MapScreen.swift, which places it under the tab bar and measures the
// tab's window and insets for it) and the one behind My School's panel, Call it's and, on the open
// Duo, Settings', handed
// down through the environment (Map/SchoolMap.swift). The map feed held here
// (Map/MapFeed.swift) makes both and gives them what the live school's files put on them. It is
// started once a school is chosen or the country's map is seen with none, and never on a launch of the picture tour, whose own
// launches make a map of their own only when they ask for one (-tour.camera, -tour.thenTab map, or
// -tour.lights in the open Duo's room; rule map.host).
//
// On the open Duo it is started before that, as soon as Pick shows there: the one behind the panels
// then stands at the whole country, with today's lights (Pick/CountryMap.swift; lead ruling R36f),
// and so it does behind Search. Pick says whether that map is seen, and only while it is, or once Pick was
// put off, does the live school read the two files it draws with no school to show, so no other phone, and
// not the closed Duo, asks for anything more on that screen. Continue then changes the page over the map
// with no fade, in one step: My School takes the same view, and the map flies to the school from the
// place its row holds, before the school's record is read (`MapFeed.expect`).
//
// That place is kept with the school (`ChosenSchools.spot`), so on every phone and at every launch the map
// behind My School stands there from the start: it is the strip around one school, and waits neither for
// the site's list of files nor for the places of all its schools. A hand moves it as it does the Map tab's,
// and lets the page's panel down to one row, so that the map is whole. A tap on it opens the school under the finger, or
// else lets the panel down, as the card of the schools around does (Panel/PanelStand.swift). Whoever leaves My School
// finds the page up again, and the map at the school.
//
// Until a school is picked on this phone (Shell/SchoolStore.swift), the Pick screen lies over
// the whole window, tab bar included (Pick/PickScreen.swift); Continue makes the picked school
// the home school and takes it away. Where the site's directory, read whole, no longer has the home
// school (it closed, or its id changed), nothing could ever be shown of it: the next saved school that
// is there is shown in its place, with a line that names the lost one (SnowlightCore's
// ChosenSchools, which keeps it in its place in the list). A sixth school made the home school, on any
// page, takes the place of one of the five, and My School names that one until it is left. Pick comes
// back only where none of the saved schools is there any more, and says so. "Not now" on it closes it and
// opens the Map tab, whose map is then the whole country's, with its lights and its cards, and no school's
// (lead, Dec 25, 2026); My School and Call it say what they will show, with a button back to Pick
// (Shell/NoSchoolTab.swift), and the app opens on the Map tab until there is a school (ChosenSchools). A launch of the picture
// tour shows it only where it asks (-tour.pick, or -tour.schools with none saved), and never makes a
// request.
//
// A tap on a school's light or dot opens its card over the map (Map/MapCardView.swift), which offers
// what a school's page does: the home school, which goes on to My School, or a saved one. One that could
// mean several schools zooms the map in toward them and opens none (SnowlightCore's MapTap).
//
// Any school's whole page (lead ruling R39) opens over the tabs in the system's sheet, or on the open
// iPhone Duo in the panel shown, and changes no saved school and no tab (Schools/SchoolDays.swift). A tap
// on a saved school's row, in the Map tab's sheet and in Settings, on a school found in Search, and on a
// card's words opens it; for the home school each opens My School, whose page that is.
//
// A tap on a live update in Messages opens the app at that school (`CardLink.school(opened:)`), by the same page. While Pick
// still stands, since no school is picked on this phone, the page comes over it, and the live files are read for it. A friend's
// invitation opens the app the same way (`JoinLink(opened:)`) and goes to Friends/JoinPlace.swift, which asks before anything is done.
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
    /// When this copy of the app stops opening (Shell/ThisInstall.swift; lead R39).
    @ObservedObject private var install = ThisInstall.shared
    /// The alerts of this phone (Alerts/AlertsDesk.swift).
    @ObservedObject private var alerts = AlertsDesk.shared
    /// The one reader of the site's own files, for every screen that reads one.
    @State private var site: SiteFetcher
    /// The Pick screen's search and the Search tab's, over the one list of schools.
    @StateObject private var pick: SchoolSearch
    @StateObject private var find: SchoolSearch
    @State private var selection: ScreenID
    /// Whether the country's map is seen behind Pick: on the open iPhone Duo alone.
    @State private var seesCountry = false
    /// Whether this launch was asked for a school's page by a live update in Messages.
    @State private var opensLink = false
    /// The invitation to a group of friends this launch was opened with, until it is answered (Friends/JoinPlace.swift).
    @State private var invitation: JoinLink?

    /// Whether the button of a tab with no school has asked for Pick.
    @State private var asksPick = false
    /// Whether a school's page is open over the tabs.
    @State private var opensPage = false
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.displayScale) private var displayScale
    @Environment(\.horizontalSizeClass) private var sizeClass
    #if DEBUG
    /// The debug tour's own map, on a launch of it that asks for one; nil on every other launch.
    @State private var mapHost: MapHost?
    /// The same behind the panels, on a launch of it that asks for the whole country there.
    @State private var panelHost: MapHost?
    #endif

    public init() {
        #if DEBUG
        // A launch of the picture tour first puts the look it asks for where the app
        // keeps its own choice, so that the app then reads it as it would on any launch.
        Tour.prepare()
        #endif
        RootView.colorTabs()
        _appearance = StateObject(wrappedValue: AppearanceStore())
        _outside = StateObject(wrappedValue: OutsideScreenStore())
        _callIt = StateObject(wrappedValue: RootView.game())
        let reader = SiteFetcher()
        let list = SchoolList(site: reader)
        _site = State(initialValue: reader)
        let saved = RootView.savedSchools()
        _schools = StateObject(wrappedValue: saved)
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
            _find = StateObject(wrappedValue: SchoolSearch(standing: Tour.findState))
        } else {
            _pick = StateObject(wrappedValue: SchoolSearch(list: list))
            _find = StateObject(wrappedValue: SchoolSearch(list: list))
        }
        #else
        _pick = StateObject(wrappedValue: SchoolSearch(list: list))
        _find = StateObject(wrappedValue: SchoolSearch(list: list))
        #endif
        _selection = State(initialValue: RootView.firstScreen(saved.chosen))
        #if DEBUG
        let host: MapHost? = Tour.makesTabMap || Tour.showsTown ? MapHost(sources: Tour.mapSources) : nil
        let behind: MapHost? = Tour.makesPanelMap ? MapHost(sources: Tour.mapSources, place: MapHost.Place.panel) : nil
        if let lights = Tour.mapLights {
            host?.show(lights)
            behind?.show(lights)
            Tour.hearTaps(on: host, behind)
        }
        if let points = Tour.dots {
            host?.know(points)
            behind?.know(points)
        }
        _mapHost = State(initialValue: host)
        _panelHost = State(initialValue: behind)
        #endif
    }

    public var body: some View {
        // In debug builds the picture tour (Tour/) watches the shell appear, so that it
        // can write the words of the screen's model for the picture being taken; on the
        // one tour launch that asks for the machine probe, it shows the probe in place
        // of the shell; on a launch that asks to switch to the Map tab, it makes the switch
        // through the tab's own selection. A release build holds none of it.
        #if DEBUG
        window.modifier(TourStage(appearance: appearance, outside: outside, selection: $selection)).modifier(ReadsWindowDots())
        #else
        window.modifier(ReadsWindowDots())
        #endif
    }

    /// The pages, and what the app tells the live school, the maps and the game. Here and not on the
    /// tabs, which are not always there: Pick may be back on an iPhone Duo with a school still kept.
    private var window: some View {
        pages
            .modifier(JoinPlace(link: $invitation))
            .environment(\.appDesk, desk)
            // Which school, whether the country's map is seen, and whether the app is in front (files
            // are read only then).
            .onChange(of: schools.chosen, initial: true) { before, now in
                // "Not now" changes no school: those lost are not looked for again for it.
                if before.isLater || !now.isLater {
                    showSchool()
                }
            }
            // Never the school with it: Pick may be back because the directory has lost all of them, the
            // first of which the live school would then look for anew, sooner than it should.
            .onChange(of: readsCountry) {
                showCountry()
            }
            // The saved schools hear what the site's directory says of them: one that is lost makes way
            // for the next, one that is back is as it was. A directory that did not come says nothing.
            .onChange(of: live.directory) {
                schools.hear(live.directory)
            }
            .onChange(of: scenePhase, initial: true) {
                noteFront()
            }
            // Where the home school stands is kept with it, for the next launch.
            .onChange(of: maps.live.school) {
                if let found = maps.live.school {
                    schools.learn(found)
                }
            }
            // The Lock Screen's widgets are drawn anew where what they say has changed.
            .onChange(of: live.glance) {
                LockWidgets.hear(live.glance)
            }
            // Another page: the country behind the panels stands where that one has it, not where a tap on the
            // last one had zoomed it in to (a map that a hand has moved stays moved); and an open school's page is left with the tab.
            .onChange(of: selection, initial: true) {
                days.show(selection)
            }
            .onChange(of: selection) { before, now in
                countryMap?.standAgain()
                if before == ScreenID.mySchool || now == ScreenID.mySchool {
                    // The page up, and the map at the school, for whoever comes back.
                    maps.stand.reset()
                }
                if selection != ScreenID.mySchool {
                    schools.forgetTakenOff()
                }
            }
            // The card of a live update was tapped in Messages.
            .onOpenURL { address in
                if let school = CardLink.school(opened: address) {
                    opensLink = true
                    openPage(school)
                } else {
                    // Or the invitation of a friend.
                    invitation = JoinLink(opened: address)
                    // Its school is named from the site's files, also over Pick.
                    opensLink = opensLink || invitation != nil
                }
            }
            // An alert was tapped: its school's page, or My School.
            .onChange(of: alerts.tapped, initial: true) {
                if let school = alerts.tapped {
                    opensLink = true
                    openPage(school)
                    alerts.opened()
                }
            }
            // One came while the app is open: what it is of is read again.
            .onChange(of: alerts.arrived) {
                tryAgain()
            }
            // The game hears every read, whichever tab is shown, so a pick settles.
            .onChange(of: gameReads, initial: true) {
                callIt.see(gameReads, heldMs: { [live = live] in live.closingsHeldMs })
                // And asks for the file of a day that a pick waits for.
                live.want(callIt.days)
            }
    }

    /// The tabs, and over them the Pick screen while no school is picked. On an iPhone Duo the
    /// tabs wait until one is: the system stands the tab bar and a screen's own buttons in one
    /// column at the side, and Pick's Continue has it to itself, as drawn. Over the country's map
    /// the one makes way for the other with no fade: the map is one view, in one of the two.
    private var pages: some View {
        ZStack {
            if !showsPick || outsideScreen == nil {
                shell
            }
            if showsPick {
                pickPage
            }
        }
        .animation(seesCountry ? nil : Animation.easeOut(duration: 0.25), value: showsPick)
        // A school's page over the country's map has the season file read too.
        .onReceive(maps.days.$isOpen) { opens in
            opensPage = opens
        }
        .onChange(of: opensPage) {
            showCountry()
        }
        .background {
            if seesCountry {
                // The map's own color, for a moment between the two pages, should there be one.
                Color.token(.mapBg)
                    .ignoresSafeArea()
                    .accessibilityHidden(true)
            }
            WindowStyle(choice: appearance.choice)
                .frame(width: 0, height: 0)
                .accessibilityHidden(true)
        }
    }

    private var pickPage: some View {
        PickScreen(
            search: pick,
            query: firstQuery,
            isBack: schools.chosen.allLost,
            country: countryMap,
            live: countryLive,
            seesCountry: { seen in
                seesCountry = seen
            },
            notNow: {
                notNow()
            },
            choose: { row in
                take(row)
            }
        )
        .environment(\.outsideScreen, outsideScreen)
        .environment(\.mapCardDesk, cardDesk { row in
            take(row)
        })
        // VoiceOver stays on this screen, and off the tabs it covers.
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isModal)
        .transition(.opacity)
    }

    /// Pick's Continue: the picked school is the home school, and My School shows it. The live
    /// school and the map are told at once, so the first page drawn is the school's, over its own map.
    private func take(_ row: PickRow) {
        schools.choose(row)
        asksPick = false
        // Also where it is the very same school, which is no change of the saved ones: the live
        // school then looks for it anew (LiveRun.show).
        showSchool()
        showHome()
    }

    /// Pick's "Not now": the app goes on with no school, to the map of the whole country, and opens there until one is
    /// picked. The list of schools, the largest file the app reads, is not waited for any more, nor read to its end.
    private func notNow() {
        pick.leave()
        asksPick = false
        schools.notNow()
        selection = ScreenID.map
    }

    /// The map behind Pick's panel and Search's on the open iPhone Duo, and what the live files put
    /// on it; on a launch of the picture tour that asks for them, its own.
    private var countryMap: MapHost? {
        #if DEBUG
        if let host = panelHost {
            return host
        }
        #endif
        return maps.panel
    }

    private var countryLive: MapLive {
        #if DEBUG
        if let lights = Tour.mapLights {
            return lights
        }
        #endif
        return maps.live
    }

    /// The map behind the panels of My School, Call it and Settings: once the school's place on it is
    /// known, and on the open iPhone Duo from the start, over the country until then.
    private var schoolMap: MapHost? {
        #if DEBUG
        // The picture of My School over the tour's made-up town.
        if Tour.showsTown {
            return panelHost
        }
        #endif
        return maps.panel
    }

    /// Whether the home school's place on the map is known: from its record, or as the phone keeps it
    /// since the school was picked.
    private var knowsPlace: Bool {
        #if DEBUG
        if Tour.showsTown {
            return true
        }
        #endif
        let isExpected: Bool = maps.expected != nil && maps.expected == schools.chosen.home
        return maps.live.school != nil || isExpected
    }

    /// The open iPhone Duo, whose every page has the map over the whole display.
    private var isOpen: Bool {
        sizeClass == .regular
    }

    /// True while no school is picked, or none of the saved is in the site's directory any more; on
    /// a launch of the picture tour, only where it asks, or none of its own is saved. Not once it was put off
    /// (`notNow`), but for the button of a tab with no school, until a school is taken or it is put off again.
    private var showsPick: Bool {
        if asksPick {
            return true
        }
        #if DEBUG
        if TourPlan.ofThisLaunch != nil && TourSchools.store == nil {
            return Tour.showsPick
        }
        #endif
        return schools.chosen.hasNone && !schools.chosen.isLater
    }

    /// Whether the live files are read with no school picked: for the whole country's map, behind Pick on the open
    /// iPhone Duo and on every phone once Pick was put off, or for the page a live update opened, which the phone of
    /// somebody who has just got the app has over Pick.
    private var readsCountry: Bool {
        seesCountry || (schools.chosen.hasNone && (opensLink || !showsPick))
    }

    /// What the Pick screen's field holds at first: nothing, but for a picture of the tour.
    private var firstQuery: SearchQuery {
        #if DEBUG
        return Tour.pickQuery
        #else
        return SearchQuery()
        #endif
    }

    /// What Search's field holds at first: the same.
    private var firstFind: SearchQuery {
        #if DEBUG
        return Tour.findQuery
        #else
        return SearchQuery()
        #endif
    }

    /// What the live school's reads have brought, as the game is told it; nil with no school.
    private var gameReads: CallItReads? {
        guard live.model != nil else {
            return nil
        }
        return CallItReads(
            closings: live.closings,
            predictions: live.predictions,
            season: live.season,
            record: live.record,
            settled: live.settled,
            chanceIsOver: live.chanceIsOver,
            days: live.days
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

    /// What a tour launch has chosen or open on the Call it page; nothing on every other launch.
    private static var callItStart: CallItStart {
        #if DEBUG
        return TourCallIt.start
        #else
        return CallItStart()
        #endif
    }

    /// The screen the app opens to: My School, or the map once Pick was put off; or the screen a tour launch names.
    private static func firstScreen(_ chosen: ChosenSchools) -> ScreenID {
        #if DEBUG
        if let screen = TourPlan.ofThisLaunch?.screen, !TourSchools.isSecondStart || !chosen.isLater {
            return screen
        }
        #endif
        return chosen.isLater ? ScreenID.map : ScreenID.mySchool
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

    /// The schools around it, from the lights of the map behind its page.
    private var around: Nearby? {
        #if DEBUG
        if Tour.school != nil {
            return Tour.around
        }
        #endif
        return maps.around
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

    /// Tells the live school which school to show, the saved schools' days which there are, and Search
    /// which is home.
    private func showSchool() {
        days.heard = { word in
            schools.hear(word)
        }
        days.see(schools.chosen)
        find.home = schools.chosen.home
        live.seek(schools.chosen.lost)
        alerts.see(schools.chosen)
        live.tellsWidgets = RootView.readsLive && LockWidgets.isThere
        live.show(RootView.readsLive ? schools.chosen.home : nil)
        if RootView.readsLive {
            live.saved(schools.chosen.all)
            LockWidgets.list(schools.chosen)
            maps.saved(schools.chosen, scale: displayScale)
            LockWidgets.choose(schools.chosen.allLost ? nil : schools.chosen.home)
        }
        showCountry()
    }

    /// Tells it whether the country's files are read with no school picked, and starts the maps once there is something to show.
    private func showCountry() {
        live.country(RootView.readsLive && readsCountry, page: opensPage)
        if RootView.readsLive, schools.chosen.home != nil || readsCountry {
            maps.start(site: site, school: live, atOnce: isOpen || readsCountry)
        }
        if RootView.readsLive {
            let home: HomeSchool? = schools.chosen.home
            maps.expect(home, at: home.flatMap { school in schools.chosen.spot(of: school) })
        }
        noteFront()
    }

    /// The lines over My School: when this copy of the app stops opening, in its last two days, then the
    /// saved schools that are no longer listed.
    private var topLines: [ShownText] {
        [install.lastDays].compactMap { line in line } + (listedSchools?.noLongerListed ?? [])
    }

    /// Tells it whether the app is in front, and the two searches; and the maps, which read only where one
    /// is shown.
    private func noteFront() {
        if scenePhase == ScenePhase.background {
            schools.forgetTakenOff()
        }
        if scenePhase == ScenePhase.active {
            install.look()
        }
        live.front(scenePhase == ScenePhase.active)
        alerts.front(scenePhase == ScenePhase.active)
        if RootView.readsLive {
            LockWidgets.front(scenePhase == ScenePhase.active)
        }
        pick.front(scenePhase == ScenePhase.active)
        find.front(scenePhase == ScenePhase.active)
        maps.front(scenePhase == ScenePhase.active && (schools.chosen.home != nil || readsCountry))
    }

    /// What the shell shows, for the appearance now chosen and, on an iPhone Duo, the
    /// Outside screen layout now chosen.
    private var model: ShellModel {
        ShellModel(appearance: appearance.choice, outsideScreen: outsideScreen, schools: listedSchools)
    }

    /// The schools last opened from Search, for its page with nothing typed; none on a launch of the picture
    /// tour that names no schools of its own.
    private var recentSchools: RecentSchools {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil && TourSchools.store == nil {
            return RecentSchools()
        }
        #endif
        return schools.recent
    }

    /// The schools Settings and Search list: those picked on this phone, and none on a launch of the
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

    /// The chosen tab in the ink of the glass it lies on, on every tab bar made after this. iOS turns the bar's glass over by what is
    /// under it: dark over the night of "How cooked are you" in the light look, light over its snow in the dark one, and the other tabs
    /// with it. The tint of the pages (`shell`) stays in the app's look, so the chosen tab was black on black there. This color is asked
    /// for in the look of the glass.
    private static func colorTabs() {
        let ink = UIColor.token(.ink)
        let look = UITabBarAppearance()
        for layout in [look.stackedLayoutAppearance, look.inlineLayoutAppearance, look.compactInlineLayoutAppearance] {
            layout.selected.iconColor = ink
            layout.selected.titleTextAttributes = [NSAttributedString.Key.foregroundColor: ink]
        }
        UITabBar.appearance().standardAppearance = look
        UITabBar.appearance().scrollEdgeAppearance = look
    }

    /// The system's tab view: the four tabs and the search tab.
    private var tabs: some View {
        TabView(selection: tab) {
            Tab(value: ScreenID.mySchool) {
                if let shown = school, !schools.chosen.allLost {
                    MySchoolScreen(
                        model: shown,
                        plain: model.mySchool,
                        nearby: around,
                        one: oneScreen(shown),
                        days: days,
                        lost: topLines,
                        takenOff: schools.takenOff
                    )
                        #if DEBUG
                        .modifier(TourFreeFoot())
                        #endif
                } else if schools.chosen.hasNone {
                    noSchool(model.mySchool, GlyphName.schoolLine)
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
                if (callIt.model == nil && schools.chosen.hasNone) || schools.chosen.allLost {
                    noSchool(model.callIt, GlyphName.pickLine)
                } else {
                    CallItPage(game: callIt, plain: model.callIt, start: RootView.callItStart)
                }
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
                    query: firstFind,
                    schools: listedSchools,
                    recent: recentSchools,
                    days: days,
                    country: countryMap,
                    live: countryLive,
                    open: { row in
                        schools.note(row)
                        openPage(row.school, row: row)
                    },
                    reopen: { school in
                        openPage(school, row: schools.recent.row(of: school))
                    },
                    clearRecent: {
                        schools.clearRecent()
                    }
                )
            }
        }
    }

    /// The saved schools' days, and the page of any school; on a launch of the picture tour, its own.
    private var days: SchoolDays {
        #if DEBUG
        if let own = Tour.days {
            return own
        }
        #endif
        return maps.days
    }

    /// Opens a school's page; the home school's is My School.
    private func openPage(_ school: HomeSchool, row: PickRow? = nil) {
        if school == schools.chosen.home && !schools.chosen.allLost {
            showHome()
        } else {
            days.open(school, row: row)
        }
    }

    /// The home school's page, up over its own map.
    private func showHome() {
        days.close()
        maps.stand.raise()
        selection = ScreenID.mySchool
    }

    /// The tab shown; My School's, tapped once more with its panel down, brings the page back.
    private var tab: Binding<ScreenID> {
        Binding(
            get: { selection },
            set: { next in
                if next == ScreenID.mySchool && selection == next && maps.stand.stop != PanelStop.page {
                    maps.stand.raise()
                }
                selection = next
            }
        )
    }

    /// What My School has over its map besides the page.
    private func oneScreen(_ shown: MySchoolModel?) -> OneScreen {
        let home: HomeSchool? = schools.chosen.home
        return OneScreen(
            stand: maps.stand,
            row: schoolRow(shown, kept: home.flatMap { school in schools.chosen.row(of: school) }, offline: mapLights?.pill?.connection),
            days: days,
            live: mapLights,
            layer: $maps.layer,
            hasRoads: $maps.hasRoads,
            open: { school in
                openPage(school)
            },
            add: {
                selection = ScreenID.search
            }
        )
    }

    /// What the lights on My School's map are, by what its layers button says.
    private var mapLights: MapLive? {
        #if DEBUG
        if panelHost != nil {
            return Tour.lights(of: maps.layer)
        }
        #endif
        return maps.panel == nil ? nil : maps.shown
    }

    /// A person asks for what is not had: the live files and the records, all in one try.
    private func tryAgain() {
        if live.again() {
            maps.again()
        }
    }

    /// What the parts that stand on several pages need (Shell/AppDesk.swift).
    private var desk: AppDesk {
        AppDesk(
            schools: schools,
            callIt: callIt,
            record: { [days = days] school in
                #if DEBUG
                if let made = TourFriends.record(of: school), TourPlan.ofThisLaunch != nil {
                    return made
                }
                #endif
                return await days.record(of: school)
            },
            open: { school in
                openPage(school)
            }
        )
    }

    /// What opens a school's page, and what the page asks for.
    private var pagesOfSchools: SchoolPages {
        SchoolPages(
            days: days,
            open: { school in
                openPage(school)
            },
            openHome: {
                showHome()
            },
            makeHome: { row in
                makeHome(row)
            },
            save: { row in
                schools.add(row)
            }
        )
    }

    /// A school offered by its page, or by its card on the map, is made the home school. Its day is what
    /// was asked for, as after Pick's Continue; the page itself would show no change.
    private func makeHome(_ row: PickRow) {
        days.close()
        take(row)
    }

    /// What the card of a school tapped on a map needs (Map/MapCardView.swift); on the tabs, a tap on its
    /// words opens the school's page.
    private func cardDesk(opensPage: Bool = false, makeHome: @escaping (PickRow) -> Void) -> MapCardDesk {
        MapCardDesk(
            cards: cards,
            schools: schools.chosen,
            openHome: {
                showHome()
            },
            makeHome: makeHome,
            save: { row in
                schools.add(row)
            },
            openPage: opensPage ? { row in openPage(row.school, row: row) } : nil
        )
    }

    /// The card a tap on a map opens; on a launch of the picture tour, its own.
    private var cards: MapCards {
        #if DEBUG
        if let own = Tour.cards {
            return own
        }
        #endif
        return maps.cards
    }

    /// What the rows of the saved schools in Settings ask for.
    private var savedActions: SavedSchoolsActions {
        SavedSchoolsActions(
            open: { school in
                openPage(school)
            },
            remove: { school in
                schools.remove(school)
            },
            move: { places, target in
                schools.move(from: places, to: target)
            },
            add: {
                selection = ScreenID.search
            },
            pick: {
                asksPick = true
            }
        )
    }

    /// The tabs, with what every one of them reads. Apart from the tab view itself, so that the
    /// compiler reads each on its own.
    private var shell: some View {
        tabs
        .modifier(SchoolPageCover(days: days, pages: pagesOfSchools))
        .environment(\.schoolPages, pagesOfSchools)
        // The button of a page whose data cannot be reached, on My School and on any school's page.
        .environment(\.tryAgain, { tryAgain() })
        .tint(Color.token(.ink))
        // Every screen reads the Outside screen layout from here (Layout/SideControls.swift).
        .environment(\.outsideScreen, outsideScreen)
        // The map behind My School's panel and Call it's, and whether it stands at the school.
        .environment(\.mapBehind, schoolMap)
        .environment(\.mapKnowsSchool, schoolMap == nil || knowsPlace)
        .onChange(of: selection, initial: true) {
            maps.stand.isShown = selection == ScreenID.mySchool
        }
        // The card of a school tapped on a map, on the Map tab and behind the open Duo's panels.
        .environment(\.mapCardDesk, cardDesk(opensPage: true) { row in
            makeHome(row)
        })
        #if DEBUG
        // The tab shown, for a map picture's facts (Tour/Tour.swift).
        .onChange(of: selection, initial: true) {
            Tour.noteTab(selection)
        }
        #endif
    }

    /// The Map tab's page: the live map (Map/MapScreen.swift), with a school or with none, or its plain
    /// ground for the moment before its first style can be made. On a
    /// launch of the picture tour that makes a map, the tour's own, with its own lights or bare;
    /// on its other launches, the page with no school, or the plain tab with one.
    @ViewBuilder private var mapPage: some View {
        #if DEBUG
        if let host = mapHost {
            mapScreen(host, live: Tour.lights(of: maps.layer))
                .onChange(of: maps.layer) {
                    if let lights = Tour.lights(of: maps.layer) {
                        host.show(lights)
                    }
                }
        } else {
            liveMap
        }
        #else
        liveMap
        #endif
    }

    @ViewBuilder private var liveMap: some View {
        if let host = maps.tab {
            mapScreen(host, live: maps.shown)
        } else if RootView.readsLive {
            Color.token(.mapBg)
                .ignoresSafeArea()
        } else if schools.chosen.home == nil {
            noSchool(model.map, GlyphName.mapLine)
        } else {
            EmptyTab(model: model.map)
        }
    }

    /// A tab with no school picked; its button opens Pick.
    private func noSchool(_ page: PlainScreenModel, _ glyph: GlyphName) -> NoSchoolTab {
        NoSchoolTab(model: page, glyph: glyph) {
            asksPick = true
        }
    }

    /// The home school's name on the map: My School's own callout.
    private var homeName: MySchoolModel.Callout? {
        #if DEBUG
        if TourPlan.ofThisLaunch != nil {
            return live.model?.callout ?? Tour.homeName
        }
        #endif
        return live.model?.callout
    }

    private func mapScreen(_ host: MapHost, live: MapLive?) -> some View {
        MapScreen(
            host: host,
            live: live,
            days: days,
            layer: $maps.layer,
            name: homeName,
            open: { school in
                openPage(school)
            },
            add: {
                selection = ScreenID.search
            }
        )
        #if DEBUG
        .modifier(TourFreeFoot())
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
