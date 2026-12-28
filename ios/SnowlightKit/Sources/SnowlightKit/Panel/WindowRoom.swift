// The window a screen lays itself out over, and the safe area inside it.
//
// A view laid out over the whole window sees no safe area (run 43656288039: its reader gave
// insets of 0, and My School's panel rested 83 points low), so the insets come from the frame of
// a view that keeps to the safe area: on the iPhone 17 Pro, 62 at the top and 83 at the bottom,
// the tab bar's.

import SnowlightCore
import SwiftUI

/// Lays its content out over the whole window, and tells it the window's size and the safe
/// area's insets in it.
struct WindowRoom<Content: View>: View {
    private let content: (CGSize, EdgeInsets) -> Content

    /// The safe area, in the window's points: measured by a view that keeps to it.
    @State private var safe = CGRect.zero
    @Environment(\.windowDots) private var dots
    @Environment(\.horizontalSizeClass) private var sizeClass

    init(@ViewBuilder content: @escaping (CGSize, EdgeInsets) -> Content) {
        self.content = content
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            // A view of no look that keeps to the safe area, so its frame in the window is
            // the safe area's.
            Color.clear
                .accessibilityHidden(true)
                .onGeometryChange(for: CGRect.self) { room in
                    room.frame(in: .global)
                } action: { rect in
                    safe = rect
                }
            GeometryReader { window in
                content(window.size, beside(WindowRoom.insets(of: safe, in: window.size)))
            }
            .ignoresSafeArea()
        }
    }

    /// In a wide window what floats at its leading edge stands beside an iPad's three dots.
    private func beside(_ insets: EdgeInsets) -> EdgeInsets {
        var room = insets
        if sizeClass == .regular {
            room.leading = max(insets.leading, dots)
        }
        return room
    }

    /// The safe area's insets in a window of this size, from the safe area's frame in it;
    /// none until that frame is measured.
    private static func insets(of safe: CGRect, in window: CGSize) -> EdgeInsets {
        if safe.width <= 0 || safe.height <= 0 {
            return EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0)
        }
        return EdgeInsets(
            top: safe.minY,
            leading: safe.minX,
            bottom: max(0, window.height - safe.maxY),
            trailing: max(0, window.width - safe.maxX)
        )
    }
}

/// Where a panel floats in such a window; nil where the window is not a wide one, as on every
/// iPhone and on the closed Duo (SnowlightCore's FloatingPlace).
func floatingPanel(sizeClass: UserInterfaceSizeClass?, window: CGSize, insets: EdgeInsets) -> PanelPlace? {
    let floating: FloatingPlace? = floatingPlace(
        widthClass: sizeClass == .regular ? WidthClass.regular : WidthClass.compact,
        windowWidth: Double(window.width),
        windowHeight: Double(window.height),
        top: Double(insets.top),
        leading: Double(insets.leading),
        trailing: Double(insets.trailing)
    )
    return floating.map { place in
        PanelPlace(
            floating: place,
            windowWidth: Double(window.width),
            windowHeight: Double(window.height),
            trailing: Double(insets.trailing)
        )
    }
}
