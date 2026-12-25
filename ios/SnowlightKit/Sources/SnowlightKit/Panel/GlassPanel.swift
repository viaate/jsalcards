// The panel that floats over the map on a wide window: the open iPhone Duo on its side, in Apple
// Maps' own layout and dimensions (the owner's ruling; the drawings are
// design/app/duo/html/land-*.html, the numbers SnowlightCore's FloatingPlace).
//
// Its ground is the system's own Liquid Glass, with the map showing through it. It is as tall
// as what it holds, so no empty glass is ever under the last band, up to the window's foot; a
// longer content scrolls inside it, under the grabber, which stays where it is. A finger lets the
// panel down (Panel/PanelDrag.swift): it goes to the window's foot as it is, and there gets shorter,
// until only its first rows stand there and the map is free; and it comes up again the same way. Where
// the panel has one height, as on Pick and Search, whose map is framed by it, it has no grabber.
// What it holds is the page's own content, band for band. Only the colors a card or a control
// draws on change (`onGlass`): a card is a denser layer over the glass, and where a drawing cuts
// a line behind a dot, it cuts it in the glass's own color.
//
// A page on this panel and the same page on a closed Duo are two layouts of one view, so a fold
// makes the scroll view anew. `KeptScroll` holds how far the page was scrolled over it.
//
// The page of any school (Schools/SchoolPageSheet.swift) opens in the panel, whichever screen's it is, in
// place of what that screen has in it, and goes back to it. The panel says when it is shown, so that the
// page is in the system's sheet where there is none.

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
    /// How much farther than its own room what is scrolled reaches; 0 where all of it is shown.
    var more: CGFloat = 0
    /// Whether a finger has the panel, or has only just let it go: the grabber under it is not tapped.
    var isHeld = false
}

/// The two, as the scroll view tells them.
private struct ScrollPlace: Equatable {
    let offset: CGFloat
    let more: CGFloat
}

private struct PageStartKey: EnvironmentKey {
    static let defaultValue = 0
}

extension EnvironmentValues {
    /// Counts the times a page asks to be seen from its beginning, for the scroll view of its panel.
    var pageStart: Int {
        get { self[PageStartKey.self] }
        set { self[PageStartKey.self] = newValue }
    }
}

/// Starts a scroll view where the page was left, and keeps where it goes. Each new `toTop` takes it
/// back to its beginning, and so does the page itself (`pageStart`).
struct KeepsScroll: ViewModifier {
    private let kept: KeptScroll
    private let toTop: Int
    @Environment(\.pageStart) private var pageStart
    @State private var position: ScrollPosition

    init(_ kept: KeptScroll, toTop: Int = 0) {
        self.kept = kept
        self.toTop = toTop
        let start: ScrollPosition = kept.offset > 0 ? ScrollPosition(y: kept.offset) : ScrollPosition()
        _position = State(initialValue: start)
    }

    func body(content: Content) -> some View {
        content
            .scrollPosition($position)
            .onScrollGeometryChange(for: ScrollPlace.self) { room in
                ScrollPlace(
                    offset: room.contentOffset.y + room.contentInsets.top,
                    more: room.contentInsets.top + room.contentSize.height + room.contentInsets.bottom - room.bounds.height
                )
            } action: { _, now in
                kept.offset = max(0, now.offset)
                kept.more = max(0, now.more)
            }
            .onChange(of: toTop) {
                position.scrollTo(edge: Edge.top)
            }
            .onChange(of: pageStart) {
                position.scrollTo(edge: Edge.top)
            }
    }
}

/// The panel, with the screen's own content or the open page of a school in it.
struct GlassPanel<Content: View>: View {
    private let floating: FloatingPlace
    private let kept: KeptScroll
    private let moves: Bool
    private let holds: (CGFloat) -> Void
    private let content: Content

    @Environment(\.schoolPages) private var pages

    /// `moves` is whether the panel may be let down; false for a page whose map is framed by the panel.
    /// `holds` is called with the height of what the panel holds, each time it changes: for a page whose map
    /// takes the room under a short panel (Pick/CountryMap.swift).
    init(
        floating: FloatingPlace,
        kept: KeptScroll,
        moves: Bool = true,
        holds: @escaping (CGFloat) -> Void = { _ in },
        @ViewBuilder content: () -> Content
    ) {
        self.floating = floating
        self.kept = kept
        self.moves = moves
        self.holds = holds
        self.content = content()
    }

    var body: some View {
        if let pages = pages {
            PagedPanel(days: pages.days, pages: pages, floating: floating, kept: kept, moves: moves, holds: holds, content: content)
        } else {
            FloatingPanel(floating: floating, kept: kept, moves: moves, holds: holds) {
                content
            }
        }
    }
}

/// The panel of a screen on which the page of a school may open.
private struct PagedPanel<Content: View>: View {
    @ObservedObject var days: SchoolDays
    let pages: SchoolPages
    let floating: FloatingPlace
    let kept: KeptScroll
    let moves: Bool
    let holds: (CGFloat) -> Void
    let content: Content

    var body: some View {
        let isOpen: Bool = days.isOpen
        FloatingPanel(
            floating: floating,
            kept: isOpen ? (days.why == nil ? days.kept : days.keptWhy) : kept,
            moves: moves,
            // The map stays framed as the screen's own content has it.
            holds: { tall in
                if !isOpen {
                    holds(tall)
                }
            }
        ) {
            if isOpen {
                SchoolPagePanel(days: days, pages: pages)
            } else {
                content
            }
        }
        .onAppear {
            days.panel(isShown: true)
        }
        .onDisappear {
            days.panel(isShown: false)
        }
    }
}

private struct FloatingPanel<Content: View>: View {
    let floating: FloatingPlace
    let kept: KeptScroll
    /// Whether the panel may be let down; false for a page whose map is framed by the panel.
    let moves: Bool
    /// Called with the height of what the panel holds, each time it changes: for a page whose map
    /// takes the room under a short panel (Pick/CountryMap.swift).
    let holds: (CGFloat) -> Void
    let content: Content

    /// The height of what the panel holds; 0 until it is laid out once.
    @State private var tall: CGFloat = 0
    /// Whether the panel is let down, and where a finger has its top edge; nil while none does.
    @State private var isLow = false
    @State private var dragged: CGFloat?
    /// Counts the times the page is taken back to its top.
    @State private var toTop = 0
    /// What a panel let down shows; it grows with the text.
    @ScaledMetric(relativeTo: .title2) private var peek: CGFloat = CGFloat(PanelHeights.peek)

    init(
        floating: FloatingPlace,
        kept: KeptScroll,
        moves: Bool,
        holds: @escaping (CGFloat) -> Void,
        @ViewBuilder content: () -> Content
    ) {
        self.floating = floating
        self.kept = kept
        self.moves = moves
        self.holds = holds
        self.content = content()
    }

    var body: some View {
        let outline = RoundedRectangle(cornerRadius: CGFloat(FloatingPlace.corner), style: RoundedCornerStyle.continuous)
        let width = CGFloat(floating.width)
        let most = CGFloat(floating.most)
        let heights = PanelHeights.floating(floating, holds: moves ? Double(tall) : 0, peek: Double(peek))
        let standing = CGFloat(isLow ? heights.lowest : heights.highest)
        let top: CGFloat = dragged ?? standing
        // Down to its lowest foot, and no farther.
        let room: CGFloat = CGFloat(floating.y) + most - top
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
        // Inside a navigation stack (Pick's, whose bar holds Continue) the panel's top lies under the stack's
        // empty bar, and iOS faded the title there as it does what scrolls under a bar: the panel has none.
        .scrollEdgeEffectHidden(true, for: Edge.Set.all)
        .modifier(KeepsScroll(kept, toTop: toTop))
        // Another page on the panel (Why over My School) has a scroll view of its own.
        .id(ObjectIdentifier(kept))
        .frame(width: width, height: tall > 0 ? min(tall, room) : most)
        .clipShape(outline)
        .background {
            Color.clear
                .glassEffect(Glass.regular, in: outline)
                .accessibilityHidden(true)
        }
        .overlay(alignment: .top) {
            if heights.moves {
                PanelGripButton(lowers: !isLow, kept: kept, turn: { stand(heights.turned(from: Double(standing)), in: heights) }) {
                    Capsule()
                        .fill(
                            Color.following(
                                light: Shadows.glassGrabber(in: ResolvedAppearance.light),
                                dark: Shadows.glassGrabber(in: ResolvedAppearance.dark)
                            )
                        )
                        .frame(width: CGFloat(FloatingPlace.grabberWidth), height: CGFloat(FloatingPlace.grabberHeight))
                        .padding(.top, CGFloat(FloatingPlace.grabberTop))
                }
            }
        }
        .modifier(
            MovesPanel(
                heights: heights,
                standing: standing,
                kept: kept,
                holdsGrabber: true,
                dragged: $dragged,
                settle: { height in stand(height, in: heights) }
            )
        )
        // Another page comes up whole.
        .onChange(of: ObjectIdentifier(kept)) {
            isLow = false
        }
        .environment(\.onGlass, true)
        .padding(.leading, CGFloat(floating.x))
        .padding(.top, top)
        #if DEBUG
        .onChange(of: heights, initial: true) {
            Tour.noteHeights(heights)
        }
        #endif
    }

    /// Stands the panel at a height. Let down, it shows its first rows, wherever its page was.
    private func stand(_ height: Double, in heights: PanelHeights) {
        isLow = heights.moves && height >= heights.lowest
        if isLow && kept.offset > 0 {
            toTop += 1
        }
    }
}
