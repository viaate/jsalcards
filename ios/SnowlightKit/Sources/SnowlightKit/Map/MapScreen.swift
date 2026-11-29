// The Map tab's page (M3 2.4), in part 1 a clear page over the map and nothing else: the map
// itself is the one map view behind the tab bar (Map/MapHost.swift), which the root view
// holds and draws behind the system's TabView. The key, the pill, the buttons and the credit
// over it are M3 part 2's.
//
// What the page does is measure: the window and the Map tab's content insets, the frame the
// site's viewLimits would take its padding from (2.2, map-windows.json). On the iPhone 17 Pro
// they are 402 x 874 pt with 62 at the top and 83 at the bottom, the tab bar's. They are
// handed to the root view, which hands them to the map view for its home view, zoom limits
// and area (SnowlightCore's mapModel(_:)). A view laid out over the whole window sees no safe
// area (M1's run 43656288039), so, as My School does, the insets come from the frame of a view
// that keeps to the safe area, and the window from one that does not; nothing is handed on
// until the first is measured. In debug builds the same measure goes to the picture tour.

import SnowlightCore
import SwiftUI

struct MapScreen: View {
    /// Called with the window and its insets whenever they change, once measured.
    let measured: (MapLayout) -> Void

    /// The safe area, in the window's points: measured by a view that keeps to it.
    @State private var safe = CGRect.zero
    /// The window, in points: measured by a view that fills it.
    @State private var window = CGSize.zero

    var body: some View {
        ZStack {
            Color.clear
                .accessibilityHidden(true)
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
        }
        // The map behind takes the touches.
        .allowsHitTesting(false)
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
        measured(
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
