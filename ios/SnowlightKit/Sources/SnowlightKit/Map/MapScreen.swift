// The Map tab's page (M3 2.4, lead ruling MV-1): the one map view of its host
// (Map/MapHost.swift), shown here in a slot under .ignoresSafeArea(), so it fills the window
// under the system's tab bar, and over it, once the live files are read, the drawing's two
// fades, the day pill, the round buttons and the key (Map/MapControls.swift). The page takes
// the host it is given and never makes one. A launch of the picture tour that shows the bare
// map hands it no live model, and nothing is drawn over the map.
//
// What the page also does is measure: the window and the Map tab's content insets, the frame
// the site's viewLimits would take its padding from (2.2, map-windows.json). On the iPhone 17
// Pro they are 402 x 874 pt with 62 at the top and 83 at the bottom, the tab bar's. They are
// handed to the host, for the map's home view, zoom limits and area (SnowlightCore's
// mapModel(_:)). A view laid out over the whole window sees no safe area (M1's run
// 43656288039), so, as My School does, the insets come from the frame of a view that keeps
// to the safe area, and the window from one that does not; nothing is handed on until the
// first is measured. The measuring views are clear, hidden from accessibility and take no
// touches, so the map's gestures reach it. In debug builds the same measure goes to the
// picture tour.
//
// Over the home school stands its name, as on My School's own map (Map/MapHomeName.swift).
//
// A tap on a school's light or dot opens its card at the map's foot, in the place of the key
// (Map/MapCardView.swift, Map/MapCards.swift): never taller than the room under the round buttons,
// whose foot this page measures.
//
// From two saved schools on, their days stand in a sheet at the map's foot, with the key on its top edge
// (Schools/MapSheet.swift; premium/d3t/map-light.html). The map's own room ends at the sheet's higher
// place, whichever it is at, and the drawing has no fade at the foot there. A card takes the sheet's place
// while it is open, as it takes the key's.
//
// On the open iPhone Duo, whose window is wide enough for a panel to float over the map, the same
// schools stand in one at the left instead (duo/html/land-map-light.html). It takes that part of the
// window from the map's room: the map opens, and the pill and the key stand, in what is left
// between the panel and the system's side controls; and the drawing's fades are left out there.

import SnowlightCore
import SwiftUI

struct MapScreen: View {
    /// The one map view's host.
    let host: MapHost
    /// What the live files put on the map; nil on a tour launch that shows the bare map.
    let live: MapLive?
    /// The saved schools and their days, for the sheet and the panel of a wide window.
    @ObservedObject var days: SchoolDays
    /// What the lights are of, chosen in the layers button's menu.
    @Binding var layer: MapLayer
    /// The home school's name with its chip, as My School's callout has it; nil while there is none to tell.
    var name: MySchoolModel.Callout?
    /// Opens a school's page, or My School for the home school; and "Add a school".
    let open: (HomeSchool) -> Void
    let add: () -> Void

    @Environment(\.windowDots) private var dots
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// The safe area, in the window's points: measured by a view that keeps to it.
    @State private var safe = CGRect.zero
    /// The window, in points: measured by a view that fills it.
    @State private var window = CGSize.zero
    /// The lights have waited for 8 s for their files.
    @State private var isSlow = false
    /// Whether the roads are drawn.
    @State private var hasRoads = true
    /// How far the list of the panel, or of the sheet, is scrolled.
    @State private var kept = KeptScroll()
    /// The heights of the sheet's title and of a row, as drawn, which grow with the text; and those that the
    /// title and each row really have, once they are laid out.
    @ScaledMetric(relativeTo: .largeTitle) private var head: CGFloat = CGFloat(MapSheetPlace.head)
    @ScaledMetric(relativeTo: .headline) private var row: CGFloat = CGFloat(MapSheetPlace.row)
    @State private var parts: [SavedDaysPart: CGFloat] = [:]
    /// The foot of the round buttons, from the window's top, once they are laid out.
    @State private var buttonsFoot: CGFloat = 0

    var body: some View {
        ZStack {
            MapSlot(host: host)
                .ignoresSafeArea()
            if live != nil && floating == nil {
                fades
                    .ignoresSafeArea()
            }
            Color.clear
                .accessibilityHidden(true)
                .allowsHitTesting(false)
                .onGeometryChange(for: CGRect.self) { room in
                    room.frame(in: .global)
                } action: { rect in
                    safe = rect
                    report()
                }
            // The window: read inside the view that ignores the safe area, as My School reads
            // it (MySchool/MySchoolScreen.swift). Read outside that modifier, the size is the
            // safe area's, not the window's (step 3a2's first run: 402 x 729 on the 17 Pro).
            GeometryReader { room in
                Color.clear
                    .accessibilityHidden(true)
                    .onChange(of: room.size, initial: true) {
                        window = room.size
                        report()
                    }
            }
            .ignoresSafeArea()
            .allowsHitTesting(false)
            if let live = live, live.school != nil, let name = name, let room = nameRoom {
                GeometryReader { _ in
                    MapHomeName(callout: live.name(name), room: room, spot: host.homeSpot)
                }
                .ignoresSafeArea()
            }
            if let live = live {
                controls(live)
                    .task(id: live.waits) {
                        isSlow = false
                        guard live.waits, (try? await Task.sleep(for: .seconds(8))) != nil else {
                            return
                        }
                        isSlow = true
                    }
            }
            if let live = live, let saved = days.days, let place = sheet {
                // In a reader, which takes the room it is given: the sheet's place counts from the window's
                // top, so on its own it is as tall as the window, and this whole screen, whose safe area is
                // measured here, could grow with it (as it did with the card, version 3's first Mac run).
                GeometryReader { _ in
                    UnderMapCard(page: MapHost.Place.tab) {
                        MapSheet(
                            days: saved,
                            place: place,
                            window: window,
                            insets: insets,
                            key: live.key,
                            kept: kept,
                            open: open,
                            add: add,
                            measures: { part, height in parts[part] = height }
                        )
                    }
                }
                .ignoresSafeArea()
            }
            if let place = floating, let saved = days.days {
                GeometryReader { _ in
                    GlassPanel(floating: place, kept: kept) {
                        SavedDaysColumn(days: saved, open: open, add: add)
                            .padding(.horizontal, CGFloat(Bands.length(Band.marginBottomBar)))
                            .padding(.bottom, CGFloat(FloatingPlace.foot))
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                }
                .ignoresSafeArea()
            }
            if live != nil, let place = card {
                // In a reader, which takes the room it is given: the card's place counts from the
                // window's top, so on its own the layer is taller than the safe area, and this whole
                // screen grew with it and slid up under the system's time (version 3's first Mac run).
                GeometryReader { _ in
                    MapCardLayer(page: MapHost.Place.tab, place: place) { top in
                        host.keepClear(above: top)
                    }
                }
                .ignoresSafeArea()
            }
        }
        .onChange(of: hasRoads) {
            host.roads(hasRoads)
        }
        // The panel and the sheet come and go with the window and with the schools: the map's room with
        // them.
        .onChange(of: floating) {
            report()
        }
        .onChange(of: sheet, initial: true) {
            report()
            #if DEBUG
            Tour.noteMapSheet(sheet)
            #endif
        }
    }

    /// The panel's place, where the window is wide enough for one and there is something in it.
    private var floating: FloatingPlace? {
        if days.days == nil || safe.width <= 0 || window.width <= 0 {
            return nil
        }
        return floatingPanel(sizeClass: sizeClass, window: window, insets: insets)?.floating
    }

    /// Whether the saved schools are in a sheet at the map's foot, which then has the key.
    private var hasSheet: Bool {
        live != nil && floating == nil && days.days?.hasSheet == true
    }

    /// The sheet's place, once the window and the buttons are measured.
    private var sheet: MapSheetPlace? {
        guard hasSheet, let saved = days.days, safe.width > 0, window.width > 0, buttonsFoot > 0 else {
            return nil
        }
        let widthClass: WidthClass = sizeClass == .regular ? WidthClass.regular : WidthClass.compact
        var rows: [CGFloat] = saved.rows.map { shown in parts[SavedDaysPart.school(shown.school)] ?? row }
        if saved.add != nil {
            rows.append(parts[SavedDaysPart.add] ?? row)
        }
        return mapSheetPlace(
            shape: panelShape(outsideScreen: outsideScreen, widthClass: widthClass),
            windowWidth: Double(window.width),
            windowHeight: Double(window.height),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            head: Double(parts[SavedDaysPart.title] ?? head),
            rows: rows.map { height in Double(height) },
            buttonsFoot: Double(buttonsFoot)
        )
    }

    /// Where the home school's name may stand, once the window is measured.
    private var nameRoom: MapNameRoom? {
        if safe.width <= 0 || window.width <= 0 || buttonsFoot <= 0 || (hasSheet && sheet == nil) {
            return nil
        }
        return MapNameRoom(
            windowWidth: Double(window.width),
            windowHeight: Double(window.height),
            safeTop: Double(insets.top),
            leading: Double(insets.leading),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            panelEnd: floating?.end,
            sheetTop: sheet?.mapFoot,
            buttonsFoot: Double(buttonsFoot)
        )
    }

    /// Where a card stands, once the window and the buttons are measured.
    private var card: MapCardPlace? {
        if safe.width <= 0 || window.width <= 0 || buttonsFoot <= 0 {
            return nil
        }
        return mapCardPlace(
            windowWidth: Double(window.width),
            windowHeight: Double(window.height),
            leading: Double(insets.leading),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            panelEnd: floating?.end,
            under: Double(buttonsFoot)
        )
    }

    /// The safe area's insets in the window, both measured.
    private var insets: EdgeInsets {
        EdgeInsets(
            top: safe.minY,
            leading: safe.minX,
            bottom: max(0, window.height - safe.maxY),
            trailing: max(0, window.width - safe.maxX)
        )
    }

    /// The drawing's two fades, behind the system's time and pill and behind the key and the
    /// tab bar: the map's own ground, so nothing on the map runs through the words over it.
    private var fades: some View {
        let ground = Color.token(.mapFade)
        let none = Color.token(.mapFade0)
        return VStack(spacing: 0) {
            LinearGradient(colors: [ground, none], startPoint: UnitPoint.top, endPoint: UnitPoint.bottom)
                .frame(height: CGFloat(MapBands.length(MapBand.topFade)))
            Spacer(minLength: 0)
            if !hasSheet {
                LinearGradient(colors: [none, ground], startPoint: UnitPoint.top, endPoint: UnitPoint.bottom)
                    .frame(height: CGFloat(MapBands.length(MapBand.bottomFade)))
                    .opacity(colorScheme == ColorScheme.dark ? MapBands.bottomFadeDark : 1)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// The pill, the buttons and the key, inside the safe area.
    private func controls(_ live: MapLive) -> some View {
        let edge = CGFloat(MapBands.length(MapBand.edge))
        // The pill starts a little above the safe area, level with where the drawing has it; and on
        // the open Duo, whose time stands at the side, where that drawing has it, as its key.
        let isWide: Bool = floating != nil
        let top: CGFloat = isWide
            ? CGFloat(CountryPlace.lineTop)
            : CGFloat(MapBands.pillTop(safeTop: Double(safe.minY))) - safe.minY
        let foot: CGFloat = CGFloat(isWide ? CountryPlace.keyFoot : MapBands.length(MapBand.keyAboveBar))
        // The buttons stand where the drawing has them under a pill of one line, or under none,
        // and as far below a pill that needs two.
        let line = MapBands.length(MapBand.pillHeight)
        let below = CGFloat(MapBands.length(MapBand.buttonsBelowPill) - line)
        return ZStack(alignment: Alignment.top) {
            VStack(spacing: below) {
                ZStack {
                    if let pill = live.pill {
                        DayPill(pill: pill)
                    } else if isSlow, let line = live.slow {
                        MapNote(line: line)
                    }
                }
                .frame(minHeight: CGFloat(line))
                // Beside an iPad's three dots, where the window is no wider than a phone's.
                .padding(.leading, sizeClass == .regular ? edge : max(edge, dots))
                .padding(.trailing, edge)
                HStack(spacing: 0) {
                    Spacer(minLength: 0)
                    MapButtons(layer: $layer, hasRoads: $hasRoads, hasSchool: live.school != nil, country: host.wholeCountry) {
                        host.goHome(animated: !reduceMotion)
                    }
                    .onGeometryChange(for: CGFloat.self) { buttons in
                        buttons.frame(in: .global).maxY
                    } action: { foot in
                        buttonsFoot = foot
                    }
                }
                .padding(.trailing, edge)
            }
            VStack(spacing: 0) {
                Spacer(minLength: 0)
                if !hasSheet {
                    UnderMapCard(page: MapHost.Place.tab) {
                        MapKey(key: live.key)
                    }
                }
            }
            .padding(.horizontal, edge)
            .padding(.bottom, foot)
        }
        .padding(.top, top)
        // Beside the panel, where one floats over the map.
        .padding(.leading, floating.map { place in max(0, CGFloat(place.end) - safe.minX) } ?? 0)
    }

    /// Hands on the window and its insets, once both are measured.
    private func report() {
        if safe.width <= 0 || safe.height <= 0 || window.width <= 0 || window.height <= 0 {
            return
        }
        let insets = self.insets
        host.measured(
            mapTabLayout(
                windowWidth: Double(window.width),
                windowHeight: Double(window.height),
                top: Double(insets.top),
                leading: Double(insets.leading),
                bottom: Double(insets.bottom),
                trailing: Double(insets.trailing),
                panelEnd: floating?.end,
                sheetTop: sheet?.mapFoot
            )
        )
        #if DEBUG
        Tour.noteMapWindow(window: window, insets: insets)
        #endif
    }
}

