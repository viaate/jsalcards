// The three dots of an iPad's window, which close it and make it larger or smaller. iPadOS draws them over the window's
// top leading corner, and on iPadOS 27 they hang under its safe area, over the first words of a page. The system says how
// much of the corner they take; a page's title starts beside them, and so does a panel that floats over the map.
//
// Measured on iOS 27.2's simulators: 66 on an iPad; on an iPhone, whose corner lies outside the safe area, a third of a point
// at most, less than any page's margin. The closed iPhone Duo's safe area starts at the window's top edge, so the corner there is
// the screen's own, 8, with no dots in it, and is not asked.

import SwiftUI

private struct WindowDotsKey: EnvironmentKey {
    static let defaultValue: CGFloat = 0
}

extension EnvironmentValues {
    /// How far from the window's leading edge its dots reach; 0 where it has none.
    var windowDots: CGFloat {
        get { self[WindowDotsKey.self] }
        set { self[WindowDotsKey.self] = newValue }
    }
}

/// Measures the dots and hands them to the page.
struct ReadsWindowDots: ViewModifier {
    @State private var dots: CGFloat = 0

    func body(content: Content) -> some View {
        content
            .environment(\.windowDots, dots)
            .background {
                // A view of no look that keeps to the safe area.
                Color.clear
                    .accessibilityHidden(true)
                    .onGeometryChange(for: CGFloat.self) { room in
                        ReadsWindowDots.reach(in: room)
                    } action: { now in
                        dots = now
                    }
            }
    }

    private static func reach(in room: GeometryProxy) -> CGFloat {
        room.frame(in: .global).minY > 0 ? room.containerCornerInsets.topLeading.width : 0
    }
}
