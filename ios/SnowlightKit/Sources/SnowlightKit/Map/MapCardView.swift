// The card of a school tapped on the map (lead R37), over the map's foot in the place of the key: no
// drawing has one, so it is made of the app's own parts. Its ground is the glass of the panel that
// floats on the open iPhone Duo, its texts are My School's (the school's name, a card's line and its
// grey lines), its shapes the statuses' and the chance's own, and its two actions Pick's buttons.
//
// Top to bottom: the name, its campus and its town and district, with the close button at the
// trailing corner; what is known of its day; and what can be done with it, side by side where both
// fit. A tap on its words opens the school's whole page (Schools/SchoolPageSheet.swift), which the mark
// after its town says; the home school's opens My School. Until the school's record is read there are My School's grey shapes, read as "Loading".
// Where it stands and how tall it may be are SnowlightCore's (State/MapCardPlace.swift): it never
// covers the map's round buttons, and longer words, as at the largest text sizes, scroll inside it.
//
// VoiceOver goes to the card when it opens and says its words once they are had, and once more where
// what is known of its day comes after its name (SnowlightCore's `aloud`); it has a close button, and
// the two-finger scrub closes it too.
//
// The pages hand it down what it asks for through the environment (Shell/RootView.swift). On a page
// with none, as on every launch of the picture tour that shows no lights, no tap opens anything.

import SnowlightCore
import SwiftUI

/// The open card, the schools picked, and what its buttons do.
struct MapCardDesk {
    let cards: MapCards
    let schools: ChosenSchools
    /// Opens My School.
    let openHome: () -> Void
    /// Makes a school the home school, which opens My School.
    let makeHome: (PickRow) -> Void
    /// Saves a school.
    let save: (PickRow) -> Void
    /// Opens a school's whole page; nil on Pick, where no page opens.
    var openPage: ((PickRow) -> Void)? = nil
}

private struct MapCardDeskKey: EnvironmentKey {
    static let defaultValue: MapCardDesk? = nil
}

extension EnvironmentValues {
    /// What a card on the map needs; nil where a tap on the map opens none.
    var mapCardDesk: MapCardDesk? {
        get { self[MapCardDeskKey.self] }
        set { self[MapCardDeskKey.self] = newValue }
    }
}

/// The card over a page's map, while one is open there.
struct MapCardLayer: View {
    let page: MapHost.Place
    let place: MapCardPlace
    /// Called with the card's top edge, from the window's top, as it is laid out.
    let above: (CGFloat) -> Void

    @Environment(\.mapCardDesk) private var desk

    init(page: MapHost.Place, place: MapCardPlace, above: @escaping (CGFloat) -> Void = { _ in }) {
        self.page = page
        self.place = place
        self.above = above
    }

    var body: some View {
        if let desk = desk {
            MapCardStage(cards: desk.cards, desk: desk, page: page, place: place, above: above)
        }
    }
}

/// Something of the map that makes way for the card, as the key does: handed whether one is open. Not where it
/// stands clear of the card (`gives`).
struct UnderMapCard<Content: View>: View {
    let page: MapHost.Place
    let gives: Bool
    let content: Content

    @Environment(\.mapCardDesk) private var desk

    init(page: MapHost.Place, gives: Bool = true, @ViewBuilder content: () -> Content) {
        self.page = page
        self.gives = gives
        self.content = content()
    }

    var body: some View {
        if let desk = desk {
            MapCardGap(cards: desk.cards, page: page, gives: gives, content: content)
        } else {
            content
        }
    }
}

/// Something a page draws over the map behind its panel: handed where a tap has zoomed the map in to
/// (nil while it stands where the page has it), and drawn anew there, with a short fade.
struct OverZoomedMap<Content: View>: View {
    let content: (MapZoomed?) -> Content

    @Environment(\.mapCardDesk) private var desk

    init(@ViewBuilder content: @escaping (MapZoomed?) -> Content) {
        self.content = content
    }

    var body: some View {
        if let desk = desk {
            ZoomedMapWatch(cards: desk.cards, content: content)
        } else {
            content(nil)
        }
    }
}

private struct ZoomedMapWatch<Content: View>: View {
    @ObservedObject var cards: MapCards
    let content: (MapZoomed?) -> Content

    var body: some View {
        ZStack(alignment: .topLeading) {
            content(cards.zoomed)
                .id(cards.zoomed)
                .transition(.opacity)
        }
        .animation(.easeOut(duration: 0.2), value: cards.zoomed)
    }
}

private struct MapCardGap<Content: View>: View {
    @ObservedObject var cards: MapCards
    let page: MapHost.Place
    let gives: Bool
    let content: Content

    @Environment(\.partIsAway) private var isAway

    var body: some View {
        let isUnder: Bool = gives && cards.open?.page == page
        content
            .opacity(isUnder ? 0 : 1)
            .allowsHitTesting(!isUnder)
            // Said here, it would bring back what a part that is out of sight has hidden.
            .accessibilityHidden(true, isEnabled: isUnder || isAway)
    }
}

private struct MapCardStage: View {
    @ObservedObject var cards: MapCards
    let desk: MapCardDesk
    let page: MapHost.Place
    let place: MapCardPlace
    let above: (CGFloat) -> Void

    var body: some View {
        ZStack(alignment: .topLeading) {
            if let open = cards.open, open.page == page {
                MapCardView(card: open.card, desk: desk)
                    .onGeometryChange(for: CGFloat.self) { card in
                        card.frame(in: .global).minY
                    } action: { top in
                        above(top)
                    }
                    .frame(width: CGFloat(place.width))
                    .frame(maxHeight: CGFloat(place.most), alignment: .bottom)
                    .frame(width: CGFloat(place.room), height: CGFloat(place.foot), alignment: .bottom)
                    .padding(.leading, CGFloat(place.leading))
                    .transition(.opacity)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .animation(.easeOut(duration: 0.2), value: cards.open?.school)
        .onDisappear {
            // The page is left, or folded away: its card with it.
            if cards.open?.page == page {
                cards.close()
            }
        }
    }
}

private struct MapCardView: View {
    let card: MapCard
    let desk: MapCardDesk

    @Environment(\.dynamicTypeSize) private var textSize
    /// Whether VoiceOver stands on the card's words.
    @AccessibilityFocusState private var isRead: Bool

    var body: some View {
        let outline = RoundedRectangle(cornerRadius: CGFloat(MapCardPlace.corner), style: RoundedCornerStyle.continuous)
        ViewThatFits(in: Axis.Set.vertical) {
            inside
            ScrollView(.vertical) {
                inside
            }
        }
        .clipShape(outline)
        .background {
            Color.clear
                .glassEffect(Glass.regular, in: outline)
                .accessibilityHidden(true)
        }
        .environment(\.onGlass, true)
        .contentShape(outline)
        .accessibilityElement(children: .contain)
        .accessibilityAction(.escape) {
            desk.cards.close()
        }
        .onAppear {
            isRead = true
        }
        .onChange(of: card) { last, now in
            if let words = now.aloud(after: last) {
                sayAloud(words)
            }
        }
    }

    private var inside: some View {
        let offers = MapCardOffers(card, in: desk.schools)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 8) {
                // One view whether they can be tapped yet or not: VoiceOver, which stands on them from
                // before the record is had, stays there.
                words(opens: opens)
                    .accessibilityAddTraits(opens ? .isButton : [])
                    .accessibilityFocused($isRead)
                    .onTapGesture {
                        openPage()
                    }
                    .accessibilityAction {
                        openPage()
                    }
                RoundCloseButton(label: MapCard.close) {
                    desk.cards.close()
                }
                // The room for a finger reaches into the card's own padding.
                .padding(.top, RoundCloseButton.reach)
                .padding(.trailing, RoundCloseButton.reach)
            }
            if let row = card.row {
                SchoolActions(
                    offers: offers,
                    openHome: {
                        desk.cards.close()
                        desk.openHome()
                    },
                    makeHome: {
                        desk.cards.close()
                        desk.makeHome(row)
                    },
                    save: {
                        desk.save(row)
                    }
                )
                .padding(.top, CGFloat(MapCardPlace.section))
            }
        }
        .padding(CGFloat(MapCardPlace.padding))
    }

    /// Whether a tap on the words opens the school's page.
    private var opens: Bool {
        card.row != nil && desk.openPage != nil
    }

    private func openPage() {
        guard let row = card.row, let open = desk.openPage else {
            return
        }
        desk.cards.close()
        open(row)
    }

    // The words -------------------------------------------------------------------------------

    /// The card's words, one element for VoiceOver; `opens` where a tap on them opens the school's page.
    private func words(opens: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if let name = card.name {
                ShownLabel(name)
                    .typeStyle(.schoolName)
                    .foregroundStyle(Color.token(.ink))
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let campus = card.campus {
                grey(campus)
            }
            if let place = card.place {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    grey(place)
                    if opens {
                        SymbolName.onward.image
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(Color.token(.ink3))
                            .accessibilityHidden(true)
                    }
                }
            }
            says
                .padding(.top, card.place == nil ? 0 : CGFloat(MapCardPlace.section))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var says: some View {
        switch card.says {
        case .loading:
            if card.name == nil {
                LoadingBones()
            } else {
                // The live files are on their way: nothing is drawn, and nothing said that is not so.
                EmptyView()
            }
        case .cantReach(let line):
            strong(line)
        case .posted(let status, let line, let fact, let day):
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .center, spacing: CGFloat(Bands.length(Band.keyGap))) {
                    StatusShape(status: status, side: CGFloat(Bands.length(Band.keyMark)))
                    ShownLabel(line)
                        .typeStyle(.cardLine)
                        .foregroundStyle(Color.token(status.inkToken))
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let fact = fact {
                    grey(fact)
                }
                grey(day)
            }
        case .chance(let chance, let day):
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .center, spacing: CGFloat(Bands.length(Band.keyGap))) {
                    ChancePie(fraction: chance.fraction)
                        .frame(width: CGFloat(Bands.length(Band.keyMark)), height: CGFloat(Bands.length(Band.keyMark)))
                    ShownLabel(chance.spoken)
                        .typeStyle(.schoolName)
                        .foregroundStyle(Color.token(.ink))
                        .fixedSize()
                    if !textSize.isAccessibilitySize {
                        strong(chance.meaning)
                    }
                }
                // Beside the number its line would have room for half a word at the accessibility text sizes.
                if textSize.isAccessibilitySize {
                    strong(chance.meaning)
                }
                if let delay = chance.delay {
                    grey(delay)
                }
                if let day = day {
                    grey(day)
                }
            }
        case .nothing(let line, let day):
            VStack(alignment: .leading, spacing: 2) {
                strong(line)
                grey(day)
            }
        case .unsaid:
            EmptyView()
        }
    }

    private func strong(_ line: ShownText) -> some View {
        ShownLabel(line)
            .typeStyle(.cardLine)
            .foregroundStyle(Color.token(.ink))
            .fixedSize(horizontal: false, vertical: true)
    }

    private func grey(_ line: ShownText) -> some View {
        ShownLabel(line)
            .typeStyle(.panelLine)
            .foregroundStyle(Color.token(.ink2))
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// The round button that closes a card: a round of a card's color, with room for a finger around it.
struct RoundCloseButton: View {
    let label: ShownText
    let act: () -> Void

    @Environment(\.onGlass) private var onGlass

    /// How far the room for a finger reaches past the round, below zero: for a padding that takes it back.
    static var reach: CGFloat {
        CGFloat(MapCardPlace.closeRound - MapCardPlace.close) / 2
    }

    var body: some View {
        let side = CGFloat(MapCardPlace.close)
        let round = CGFloat(MapCardPlace.closeRound)
        Button(action: act) {
            SymbolName.close.image
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(Color.token(.ink2))
                .frame(width: round, height: round)
                .background {
                    Circle()
                        .fill(Color.panelFill(onGlass: onGlass))
                }
                .frame(width: side, height: side)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label.text)
    }
}

/// What can be done with a school, on its card and at the foot of its page: side by side where both fit on
/// a line, else one under the other.
struct SchoolActions: View {
    let offers: MapCardOffers
    let openHome: () -> Void
    let makeHome: () -> Void
    let save: () -> Void

    var body: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(spacing: 8) {
                buttons(onOneLine: true)
            }
            VStack(spacing: 8) {
                buttons(onOneLine: false)
            }
        }
    }

    @ViewBuilder private func buttons(onOneLine: Bool) -> some View {
        if let word = offers.opens {
            SchoolActionButton(word: word, isFirst: true, onOneLine: onOneLine, act: openHome)
        }
        if let word = offers.asHome {
            SchoolActionButton(word: word, isFirst: true, onOneLine: onOneLine, act: makeHome)
        }
        if let word = offers.asSaved {
            SchoolActionButton(word: word, isFirst: false, onOneLine: onOneLine, act: save)
        }
    }
}

/// One action: Pick's Continue for the first, a card's color for the other.
private struct SchoolActionButton: View {
    let word: ShownText
    let isFirst: Bool
    /// Beside the other one: its words keep to one line, and it is never narrower than they are.
    let onOneLine: Bool
    let act: () -> Void

    @Environment(\.onGlass) private var onGlass

    var body: some View {
        Button(action: act) {
            ShownLabel(word)
                .typeStyle(.subStrong)
                .foregroundStyle(Color.token(isFirst ? Token.onSolid : Token.ink))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: onOneLine, vertical: true)
                // As close to the ends as lets both stand on one line on an iPhone 17 Pro, whose card has 338 for
                // them: 180 and 110 of words, the gap of 8 and four of these.
                .padding(.horizontal, 9)
                .padding(.vertical, 6)
                .frame(maxWidth: .infinity, minHeight: CGFloat(MapCardPlace.action))
                .background {
                    Capsule()
                        .fill(isFirst ? Color.token(.solid) : Color.panelFill(onGlass: onGlass))
                }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}
