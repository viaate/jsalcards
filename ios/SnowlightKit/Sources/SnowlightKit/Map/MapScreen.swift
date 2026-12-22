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

import SnowlightCore
import SwiftUI

struct MapScreen: View {
    /// The one map view's host.
    let host: MapHost
    /// What the live files put on the map; nil on a tour launch that shows the bare map.
    let live: MapLive?

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// The safe area, in the window's points: measured by a view that keeps to it.
    @State private var safe = CGRect.zero
    /// The window, in points: measured by a view that fills it.
    @State private var window = CGSize.zero

    var body: some View {
        ZStack {
            MapSlot(host: host)
                .ignoresSafeArea()
            if live != nil {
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
            if let live = live {
                controls(live)
            }
        }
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
            LinearGradient(colors: [none, ground], startPoint: UnitPoint.top, endPoint: UnitPoint.bottom)
                .frame(height: CGFloat(MapBands.length(MapBand.bottomFade)))
                .opacity(colorScheme == ColorScheme.dark ? MapBands.bottomFadeDark : 1)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// The pill, the buttons and the key, inside the safe area.
    private func controls(_ live: MapLive) -> some View {
        let edge = CGFloat(MapBands.length(MapBand.edge))
        // The pill starts a little above the safe area, level with where the drawing has it.
        let top = CGFloat(MapBands.pillTop(safeTop: Double(safe.minY))) - safe.minY
        // The buttons stand where the drawing has them under a pill of one line, or under none,
        // and as far below a pill that needs two.
        let line = MapBands.length(MapBand.pillHeight)
        let below = CGFloat(MapBands.length(MapBand.buttonsBelowPill) - line)
        return ZStack(alignment: Alignment.top) {
            VStack(spacing: below) {
                ZStack {
                    if let pill = live.pill {
                        DayPill(pill: pill)
                    }
                }
                .frame(minHeight: CGFloat(line))
                .padding(.horizontal, edge)
                HStack(spacing: 0) {
                    Spacer(minLength: 0)
                    MapButtons(words: MapControls.standard) {
                        host.goHome(animated: !reduceMotion)
                    }
                }
                .padding(.trailing, edge)
            }
            VStack(spacing: 0) {
                Spacer(minLength: 0)
                MapKey(key: live.key)
            }
            .padding(.horizontal, edge)
            .padding(.bottom, CGFloat(MapBands.length(MapBand.keyAboveBar)))
        }
        .padding(.top, top)
    }

    /// Hands on the window and its insets, once both are measured.
    private func report() {
        if safe.width <= 0 || safe.height <= 0 || window.width <= 0 || window.height <= 0 {
            return
        }
        let insets = EdgeInsets(
            top: safe.minY,
            leading: safe.minX,
            bottom: max(0, window.height - safe.maxY),
            trailing: max(0, window.width - safe.maxX)
        )
        host.measured(
            MapLayout(
                width: Double(window.width),
                height: Double(window.height),
                top: Double(insets.top),
                leading: Double(insets.leading),
                bottom: Double(insets.bottom),
                trailing: Double(insets.trailing)
            )
        )
        #if DEBUG
        Tour.noteMapWindow(window: window, insets: insets)
        #endif
    }
}

