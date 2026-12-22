// The panel that floats over the map on a wide window: the open iPhone Duo on its side, in Apple
// Maps' own layout and dimensions (the owner's ruling; the drawings are
// design/app/duo/html/land-*.html, the numbers SnowlightCore's FloatingPlace).
//
// Its ground is the system's own Liquid Glass, with the map showing through it. It is as tall
// as what it holds, so no empty glass is ever under the last band, up to the window's foot; a
// longer content scrolls inside it, under the grabber, which is a drawing and stays where it is.
// What it holds is the page's own content, band for band. Only the colors a card or a control
// draws on change (`onGlass`): a card is a denser layer over the glass, and where a drawing cuts
// a line behind a dot, it cuts it in the glass's own color.
//
// A page on this panel and the same page on a closed Duo are two layouts of one view, so a fold
// makes the scroll view anew. `KeptScroll` holds how far the page was scrolled over it.

import SnowlightCore
import SwiftUI

private struct OnGlassKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    /// True inside the panel that floats over the map.
    var onGlass: Bool {
        get { self[OnGlassKey.self] }
        set { self[OnGlassKey.self] = newValue }
    }
}

extension Color {
    /// What a card, or a control drawn on a card's color, is filled with in a panel.
    static func panelFill(onGlass: Bool) -> Color {
        if onGlass {
            return Color.following(
                light: Shadows.glassCard(in: ResolvedAppearance.light),
                dark: Shadows.glassCard(in: ResolvedAppearance.dark)
            )
        }
        return Color.token(.fill)
    }

    /// The panel's own color, where a drawing cuts a line behind a dot or a ring.
    static func panelGround(onGlass: Bool) -> Color {
        if onGlass {
            return Color.following(
                light: Shadows.glassGround(in: ResolvedAppearance.light),
                dark: Shadows.glassGround(in: ResolvedAppearance.dark)
            )
        }
        return Color.token(.sheet)
    }
}

/// How far a page is scrolled, held for the next scroll view that shows it. Not a published
/// value: a scroll draws nothing again.
final class KeptScroll {
    var offset: CGFloat = 0
}

/// Starts a scroll view where the page was left, and keeps where it goes.
struct KeepsScroll: ViewModifier {
    private let kept: KeptScroll
    @State private var position: ScrollPosition

    init(_ kept: KeptScroll) {
        self.kept = kept
        let start: ScrollPosition = kept.offset > 0 ? ScrollPosition(y: kept.offset) : ScrollPosition()
        _position = State(initialValue: start)
    }

    func body(content: Content) -> some View {
        content
            .scrollPosition($position)
            .onScrollGeometryChange(for: CGFloat.self) { room in
                room.contentOffset.y + room.contentInsets.top
            } action: { _, now in
                kept.offset = max(0, now)
            }
    }
}

struct GlassPanel<Content: View>: View {
    let floating: FloatingPlace
    let kept: KeptScroll
    /// Called with the height of what the panel holds, each time it changes: for a page whose map
    /// takes the room under a short panel (Pick/CountryMap.swift).
    let holds: (CGFloat) -> Void
    let content: Content

    /// The height of what the panel holds; 0 until it is laid out once.
    @State private var tall: CGFloat = 0

    init(
        floating: FloatingPlace,
        kept: KeptScroll,
        holds: @escaping (CGFloat) -> Void = { _ in },
        @ViewBuilder content: () -> Content
    ) {
        self.floating = floating
        self.kept = kept
        self.holds = holds
        self.content = content()
    }

    var body: some View {
        let outline = RoundedRectangle(cornerRadius: CGFloat(FloatingPlace.corner), style: RoundedCornerStyle.continuous)
        let width = CGFloat(floating.width)
        let most = CGFloat(floating.most)
        ScrollView(.vertical) {
            content
                .frame(width: width, alignment: .topLeading)
                .onGeometryChange(for: CGFloat.self) { part in
                    part.size.height
                } action: { height in
                    tall = height
                    holds(height)
                }
        }
        .scrollBounceBehavior(.basedOnSize)
        .modifier(KeepsScroll(kept))
        // Another page on the panel (Why over My School) has a scroll view of its own.
        .id(ObjectIdentifier(kept))
        .frame(width: width, height: tall > 0 ? min(tall, most) : most)
        .clipShape(outline)
        .background {
            Color.clear
                .glassEffect(Glass.regular, in: outline)
                .accessibilityHidden(true)
        }
        .overlay(alignment: .top) {
            Capsule()
                .fill(
                    Color.following(
                        light: Shadows.glassGrabber(in: ResolvedAppearance.light),
                        dark: Shadows.glassGrabber(in: ResolvedAppearance.dark)
                    )
                )
                .frame(width: CGFloat(FloatingPlace.grabberWidth), height: CGFloat(FloatingPlace.grabberHeight))
                .padding(.top, CGFloat(FloatingPlace.grabberTop))
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
        .environment(\.onGlass, true)
        .padding(.leading, CGFloat(floating.x))
        .padding(.top, CGFloat(floating.y))
    }
}
