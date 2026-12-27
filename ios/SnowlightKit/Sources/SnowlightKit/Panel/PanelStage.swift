// A page's panel over the map: My School's and Call it's, one form of both.
//
// Behind everything is the map's window, the one full-bleed surface (MySchool/MapWindow.swift).
// Over it the panel rests where SnowlightCore's PanelPlace puts it. On a phone, in the system's own
// scroll view: it runs on to the window's bottom edge under the tab bar, and the content, which
// never fills the room at the standard text size, scrolls at larger ones (RD-22;
// `.scrollBounceBehavior(.basedOnSize)`): that scroll lifts the panel to the top of the screen, and
// stops there or back at the rest, never between. From the rest a finger lets the panel down until
// only its first rows stand over the tab bar, and the map is free (Panel/PanelDrag.swift). On a
// wide window, the open iPhone Duo on its side, it floats at the left (Panel/GlassPanel.swift). The
// map's window is one view in both, so a fold never takes the one map from it, and the page's
// scroll is kept over it. Over the panel at the window's foot lies the empty top of that scroll view, which
// takes the touches there. Over the live map they are the map's (Map/MapPad.swift): a hand moves the map and not the
// panel, a tap opens the school under it, and one where none is is the page's to use, as My School does to open
// the Map tab. Over the plain ground, with no map, a drag is the panel's or the scroll's, and every tap the page's.
// The card of a school tapped there stands over the panel's own foot, as on the Map tab over its sheet.
//
// Between the map and the scroll view lies the panel's ground once more, `sheet` in the
// panel's own outline from its top edge to the window's bottom edge (lead ruling R21, B2):
// the system's scroll edge effect under the tab bar (RD-16) dissolves the panel onto what
// lies behind the scroll view, and so onto the sheet's color, as the draft draws it (rows 8
// and 16d), never onto the map's ground. Where the page springs back below its rest, that ground goes down with it,
// out of sight under the panel's own: it never stays behind as a second panel.
//
// My School's page and Call it's end at the bar's top edge (`endsAtBar`), as Call it's pictures with flakes have it: no word,
// number or button is half read behind the bar's glass, and the glass has one ground, on which the chosen tab is read.
// On the closed iPhone Duo, whose bar stands at the side, they end over the home indicator, where a line was cut in half.

import SnowlightCore
import SwiftUI

struct PanelStage<Content: View>: View {
    let place: PanelPlace
    let shape: PanelShape
    /// The window, and the safe area's insets in it.
    let size: CGSize
    let insets: EdgeInsets
    /// The callout over the school's marker, and the marker; nil for none.
    let callout: MySchoolModel.Callout?
    let marker: MySchoolModel.CalloutForm?
    /// How far the page is scrolled.
    let kept: KeptScroll
    /// The room under the content where the panel rests at the window's foot, above the tab bar.
    let foot: CGFloat
    /// Whether the page ends at the tab bar's top edge (the home indicator's, where the bar stands at the side) and does not run on behind it.
    let endsAtBar: Bool
    /// Called at a tap on the map where no school is; nil where one does nothing.
    let tapped: (() -> Void)?
    let content: Content

    /// Whether the panel at the window's foot has been taken off its rest: the map then reaches the
    /// window's foot, and stays so, since the panel is still on its way when it is let go.
    @State private var isFree = false

    init(
        place: PanelPlace,
        shape: PanelShape,
        size: CGSize,
        insets: EdgeInsets,
        callout: MySchoolModel.Callout?,
        marker: MySchoolModel.CalloutForm?,
        kept: KeptScroll,
        foot: CGFloat = 0,
        endsAtBar: Bool = false,
        tapped: (() -> Void)? = nil,
        @ViewBuilder content: () -> Content
    ) {
        self.place = place
        self.shape = shape
        self.size = size
        self.insets = insets
        self.callout = callout
        self.marker = marker
        self.kept = kept
        self.foot = foot
        self.endsAtBar = endsAtBar
        self.tapped = tapped
        self.content = content()
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            MapWindow(place: place, callout: callout, marker: marker, isFree: isFree, tapped: tapped)
            if let floating = place.floating {
                GlassPanel(floating: floating, kept: kept) {
                    content
                        .padding(.top, CGFloat(Bands.length(Band.contentTop)))
                        .padding(.leading, CGFloat(place.margin))
                        .padding(.trailing, CGFloat(place.trailing))
                        .padding(.bottom, CGFloat(FloatingPlace.foot))
                }
            } else {
                RestingPanel(
                    place: place,
                    shape: shape,
                    size: size,
                    insets: insets,
                    kept: kept,
                    foot: foot,
                    endsAtBar: endsAtBar,
                    tapped: tapped,
                    leaves: showAll,
                    content: content
                )
            }
        }
    }

    /// The map reaches the window's foot from here on: at once, in no step of the panel's own way down.
    private func showAll() {
        var atOnce = Transaction()
        atOnce.disablesAnimations = true
        withTransaction(atOnce) {
            isFree = true
        }
    }
}

/// The panel at the window's foot, in the system's scroll view. A view of its own, so that a drag
/// draws it again and not the map behind it.
private struct RestingPanel<Content: View>: View {
    let place: PanelPlace
    let shape: PanelShape
    let size: CGSize
    let insets: EdgeInsets
    let kept: KeptScroll
    let foot: CGFloat
    let endsAtBar: Bool
    let tapped: (() -> Void)?
    /// Called as the panel is taken down from its rest.
    let leaves: () -> Void
    let content: Content

    /// Whether the panel is let down, and where a finger has its top edge; nil while none does.
    @State private var isLow = false
    @State private var dragged: CGFloat?
    /// Counts the times the page is taken back to its top.
    @State private var toTop = 0
    /// How far the page is pulled, or springs, below its own top; 0 where it is not.
    @State private var under: CGFloat = 0
    /// What a panel let down shows; it grows with the text.
    @ScaledMetric(relativeTo: .title2) private var peek: CGFloat = CGFloat(PanelHeights.peek)

    @Environment(\.mapBehind) private var mapBehind
    @Environment(\.mapKnowsSchool) private var mapKnowsSchool

    var body: some View {
        let heights = PanelHeights.resting(
            at: place.rest,
            windowHeight: Double(size.height),
            bottomInset: Double(insets.bottom),
            peek: Double(peek)
        )
        let standing = CGFloat(isLow ? heights.lowest : heights.highest)
        let top: CGFloat = dragged ?? standing
        ZStack(alignment: .topLeading) {
            panel(heights, standing: standing, top: top)
            if let host = mapBehind {
                MapCardLayer(page: MapHost.Place.panel, place: card) { edge in
                    // Over a panel at its rest the card is clear of the map, and the map stays.
                    if isLow {
                        host.keepClear(above: edge)
                    }
                }
            }
        }
    }

    /// Where the card of a school tapped on the map stands: over the tab bar, and never higher than the panel at
    /// its rest.
    private var card: MapCardPlace {
        mapCardPlace(
            windowWidth: Double(size.width),
            windowHeight: Double(size.height),
            leading: Double(insets.leading),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            panelEnd: nil,
            under: place.rest
        )
    }

    private func panel(_ heights: PanelHeights, standing: CGFloat, top: CGFloat) -> some View {
        ZStack(alignment: .topLeading) {
            // Whose streets these are, over the panel's top edge wherever that stands, and under the page's
            // scroll: where the page goes up, it covers this with the map.
            if mapBehind != nil && mapKnowsSchool {
                UnderMapCard(page: MapHost.Place.panel, gives: isLow) {
                    MapCreditLines()
                }
                .frame(maxWidth: CGFloat(place.creditRoom), alignment: .trailing)
                .frame(
                    width: CGFloat(place.calloutTo),
                    height: max(0, top - CGFloat(PanelPlace.creditGap)),
                    alignment: .bottomTrailing
                )
            }
            RestingPanel.backing()
                .frame(width: width, height: max(0, size.height - ground(top)))
                .padding(.top, ground(top))
            scroll(top: top, heights: heights)
            if endsAtBar {
                underBar
                    .frame(width: width, height: size.height, alignment: .bottom)
            }
        }
        .modifier(
            MovesPanel(
                heights: heights,
                standing: standing,
                kept: kept,
                // The grabber goes up with the page: by then the scroll alone moves it.
                holdsGrabber: false,
                dragged: $dragged,
                settle: { height in stand(height, in: heights) }
            )
        )
        .onChange(of: Double(top) > heights.highest) {
            leaves()
        }
    }

    /// Where the ground behind the scroll view begins: at the panel's top edge, and well under it while the page is
    /// below its top, so that not even a frame that comes late shows it.
    private func ground(_ top: CGFloat) -> CGFloat {
        under > 0 ? top + under + CGFloat(Bands.length(Band.panelCorner)) : top
    }

    /// Stands the panel at a height. Let down, it shows its first rows, wherever its page was.
    private func stand(_ height: Double, in heights: PanelHeights) {
        isLow = heights.moves && height >= heights.lowest
        if isLow && kept.offset > 0 {
            toTop += 1
        }
    }

    /// The panel's ground stops at the side column Beside the map, and runs on under it
    /// everywhere else (M1 2.5, D8); its content keeps inside the safe area either way.
    private var width: CGFloat {
        shape == PanelShape.outsideBeside ? size.width - insets.trailing : size.width
    }

    private func scroll(top: CGFloat, heights: PanelHeights) -> some View {
        let trailing: CGFloat = width - (size.width - insets.trailing) + CGFloat(place.trailing)
        // How far the page lifts the panel to the top of the screen.
        let reach: CGFloat = top - insets.top - CGFloat(PickPlace.typingGap)
        return ScrollView(.vertical) {
            // Leading: the panel starts at the window's leading edge on every shape. Beside
            // the map it is narrower than the window and would sit centred otherwise.
            VStack(alignment: .leading, spacing: 0) {
                // The map shows through here. What a tap on it opens has its own tab, so VoiceOver passes
                // over this one.
                if let host = mapBehind {
                    MapPad(host: host, tapped: tapped)
                        .accessibilityHidden(true)
                        .frame(height: top)
                        .overlay(alignment: .topLeading) {
                            UnderMapCard(page: MapHost.Place.panel, gives: isLow) {
                                MapBackButton(host: host, place: place, creditFoot: top - CGFloat(PanelPlace.creditGap), top: insets.top)
                            }
                        }
                } else {
                    Color.clear
                        .frame(height: top)
                        .contentShape(Rectangle())
                        .onTapGesture {
                            // The end of a drag that began on the map is no tap on it.
                            if !kept.isHeld {
                                tapped?()
                            }
                        }
                        .allowsHitTesting(tapped != nil)
                        .accessibilityHidden(true)
                }
                Panel(width: width, minHeight: size.height - top, grip: grip(heights)) {
                    content
                        .readableColumn()
                        .padding(.top, CGFloat(Bands.length(Band.contentTop)))
                        .padding(.leading, insets.leading + CGFloat(place.margin))
                        .padding(.trailing, trailing)
                        .padding(.bottom, insets.bottom + foot)
                }
            }
            .frame(width: size.width, alignment: .topLeading)
            .coordinateSpace(.named(PanelPage.whole))
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollTargetBehavior(SettlesPanel(kept: kept, reach: reach))
        .modifier(KeepsScroll(kept, toTop: toTop, room: size.height - insets.bottom, top: reach))
        .onScrollGeometryChange(for: CGFloat.self) { room in
            max(0, -(room.contentOffset.y + room.contentInsets.top))
        } action: { _, now in
            under = now
            if now > 0 {
                // A hard throw springs farther than the map reaches under a panel at rest.
                leaves()
            }
        }
        // From where the panel's top edge comes up to the clock until it has left the screen.
        .modifier(ClockVeil(.sheet, start: top - insets.top, inset: insets.top, width: width, comes: insets.top))
        .ignoresSafeArea()
    }

    /// The panel's ground again under the tab bar, over the page, which fades into it in the first points.
    private var underBar: some View {
        VStack(spacing: 0) {
            LinearGradient(
                colors: [Color.token(.sheet).opacity(0), Color.token(.sheet)],
                startPoint: UnitPoint.top,
                endPoint: UnitPoint.bottom
            )
            .frame(height: min(16, insets.bottom))
            Color.token(.sheet)
        }
        .frame(height: insets.bottom)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// The grabber, where the panel has another height to go to.
    private func grip(_ heights: PanelHeights) -> PanelGripPlace? {
        guard heights.moves else {
            return nil
        }
        return PanelGripPlace(
            centre: CGFloat(place.grabberCentre),
            lowers: !isLow,
            kept: kept,
            turn: { stand(isLow ? heights.highest : heights.lowest, in: heights) }
        )
    }

    /// The panel's ground behind the scroll view (R21, B2): `sheet` in the panel's outline,
    /// its two top corners rounded (CSS:220, border-radius: 38px 38px 0 0). A drawing only.
    private static func backing() -> some View {
        let corner = CGFloat(Bands.length(Band.panelCorner))
        return UnevenRoundedRectangle(
            topLeadingRadius: corner,
            bottomLeadingRadius: 0,
            bottomTrailingRadius: 0,
            topTrailingRadius: corner,
            style: RoundedCornerStyle.circular
        )
        .fill(Color.token(.sheet))
        .accessibilityHidden(true)
    }
}
