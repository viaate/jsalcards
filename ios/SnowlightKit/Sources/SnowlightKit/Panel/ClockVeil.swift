// The page's own color under the clock and the battery, once the page is scrolled: what goes up there fades out before it
// reaches them, as in Apple's own apps. Under the Why page's bar iOS fades by itself, but leaves enough to run into the small words of its title.
//
// It is drawn over the scroll view and takes no touch. At rest nothing of it is there, so the map over a panel stays clear.

import SnowlightCore
import SwiftUI

struct ClockVeil: ViewModifier {
    private let ground: Token
    private let start: CGFloat
    private let inset: CGFloat?
    private let width: CGFloat?
    private let comes: CGFloat
    private let whole: CGFloat
    /// How much of it is drawn, none to all.
    @State private var drawn: CGFloat = 0

    /// `ground` is what the page is drawn on, and `start` how far it is scrolled before anything of it can lie under the clock.
    /// `inset` is the clock's room for a scroll view that fills the window; one that keeps to the safe area gives none, since
    /// what it scrolls goes on over its top edge. `width` is the panel's, where that is narrower than the
    /// window, `comes` in how much of the scroll it comes, and `whole` the part of its height that lets nothing through.
    init(_ ground: Token, start: CGFloat = 0, inset: CGFloat? = nil, width: CGFloat? = nil, comes: CGFloat = 12, whole: CGFloat = 0.65) {
        self.ground = ground
        self.start = start
        self.inset = inset
        self.width = width
        self.comes = max(1, comes)
        self.whole = whole
    }

    func body(content: Content) -> some View {
        content
            .onScrollGeometryChange(for: CGFloat.self) { room in
                min(1, max(0, (room.contentOffset.y + room.contentInsets.top - start) / comes))
            } action: { _, now in
                drawn = now
            }
            .overlay(alignment: .topLeading) {
                GeometryReader { room in
                    let height: CGFloat = inset ?? room.safeAreaInsets.top
                    // On the closed Duo the clock stands at the side, and nothing is over the page.
                    if height > 0 {
                        fade
                            .frame(width: width ?? room.size.width, height: height + ClockVeil.under)
                            .offset(y: inset == nil ? -height : 0)
                    }
                }
                .opacity(drawn)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
    }

    /// The whole color behind the clock, and none of it a little under the clock's room.
    private var fade: some View {
        LinearGradient(
            stops: [
                Gradient.Stop(color: Color.token(ground), location: 0),
                Gradient.Stop(color: Color.token(ground), location: whole),
                Gradient.Stop(color: Color.token(ground).opacity(0), location: 1),
            ],
            startPoint: UnitPoint.top,
            endPoint: UnitPoint.bottom
        )
    }

    /// How far it reaches under the clock's room.
    private static let under: CGFloat = 8
}
