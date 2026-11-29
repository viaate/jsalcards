// The Map tab's page (M3 2.4, lead ruling MV-1), in part 1 the map and nothing else: the one
// map view, which the root view's MapHost makes once (Map/MapHost.swift), shown here in a
// slot under .ignoresSafeArea(), so it fills the window under the system's tab bar. The page
// takes the host it is given and never makes one. The key, the pill, the buttons and the
// credit over the map are M3 part 2's.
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
// Debug builds only in part 1, as the host is (rule map.host): a release build's Map tab is
// the plain one (Shell/RootView.swift).

#if DEBUG

import SnowlightCore
import SwiftUI

struct MapScreen: View {
    /// The one map view's host, held by the root view.
    let host: MapHost

    /// The safe area, in the window's points: measured by a view that keeps to it.
    @State private var safe = CGRect.zero
    /// The window, in points: measured by a view that fills it.
    @State private var window = CGSize.zero

    var body: some View {
        ZStack {
            MapSlot(host: host)
                .ignoresSafeArea()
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
        }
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
        Tour.noteMapWindow(window: window, insets: insets)
    }
}

#endif
