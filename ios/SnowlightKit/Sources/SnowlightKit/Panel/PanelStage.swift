// A page's panel over the map: My School's and Call it's, one form of both.
//
// Behind everything is the map's window, the one full-bleed surface (MySchool/MapWindow.swift).
// Over it the panel rests where SnowlightCore's PanelPlace puts it. On a phone, in the system's own
// scroll view: it runs on to the window's bottom edge (under iOS 26's tab bar the ground alone does, below), and the content, which
// never fills the room at the standard text size, scrolls at larger ones (RD-22;
// `.scrollBounceBehavior(.basedOnSize)`): that scroll lifts the panel to the top of the screen, and
// stops there or back at the rest, never between. From the rest a finger lets the panel down until
// only its first rows stand over the tab bar, and the map is free (Panel/PanelDrag.swift). On a
// wide window, the open iPhone Duo on its side, it floats at the left (Panel/GlassPanel.swift). The
// map's window is one view in both, so a fold never takes the one map from it, and the page's
// scroll is kept over it. Over the panel at the window's foot lies the empty top of that scroll view, which
// takes the touches there. Over the live map they are the map's (Map/MapPad.swift): a hand moves the map, a tap opens the
// school under it, and one where none is is the page's to use. On My School all three let the panel down to its one row
// (Panel/PanelStand.swift); on Call it they leave it where it is. Over the plain ground, with no map, a drag is the panel's or the scroll's, and every tap the page's.
// The card of a school tapped there stands over the panel's own foot.
//
// Between the map and the scroll view lies the panel's ground once more, `sheet` in the
// panel's own outline from its top edge to the window's bottom edge (lead ruling R21, B2):
// the system's scroll edge effect at the foot of the scroll view (RD-16) dissolves the panel onto what
// lies behind the scroll view, and so onto the sheet's color, as the draft draws it (rows 8
// and 16d), never onto the map's ground. Where the page springs back below its rest, that ground goes down with it,
// out of sight under the panel's own: it never stays behind as a second panel.
//
// My School's page and Call it's end at the bar's top edge (`endsAtBar`), as Call it's pictures with flakes have it: no word,
// number or button is half read behind the bar's glass, and the glass has one ground, on which the chosen tab is read. On iOS 26
// their scroll view itself ends there (`end`), since that system's glass goes by what lies in it, out of sight too.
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
    /// What the page has over the map besides itself, once its panel is let down; nil for a page that has nothing.
    let one: OneScreen?
    let content: Content

    /// Where the panel of a page with nothing more stands.
    @StateObject private var own = PanelStand()
    @Environment(\.mapBehind) private var mapBehind
    @Environment(\.mapKnowsSchool) private var mapKnowsSchool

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
        one: OneScreen? = nil,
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
        self.one = one
        self.content = content()
    }

    var body: some View {
        // While the school's place is not known, the country is for the page alone that lets its panel down over it.
        let map: MapHost? = mapKnowsSchool || place.floating != nil || one != nil ? mapBehind : nil
        StandingStage(
            stand: one?.stand ?? own,
            place: place,
            shape: shape,
            size: size,
            insets: insets,
            callout: callout,
            marker: marker,
            kept: kept,
            foot: foot,
            endsAtBar: endsAtBar,
            one: one,
            content: content
        )
        .environment(\.mapBehind, map)
        .onChange(of: map.map { host in ObjectIdentifier(host) }, initial: true) {
            one?.stand.host = map
        }
        .onChange(of: place.floating != nil, initial: true) {
            one?.stand.floats = place.floating != nil
        }
    }
}

/// The stage, for a panel that stands where its stand says.
private struct StandingStage<Content: View>: View {
    @ObservedObject var stand: PanelStand
    let place: PanelPlace
    let shape: PanelShape
    let size: CGSize
    let insets: EdgeInsets
    let callout: MySchoolModel.Callout?
    let marker: MySchoolModel.CalloutForm?
    let kept: KeptScroll
    let foot: CGFloat
    let endsAtBar: Bool
    let one: OneScreen?
    let content: Content

    @Environment(\.mapBehind) private var mapBehind
    @Environment(\.mapKnowsSchool) private var mapKnowsSchool
    /// How tall the day's pill over a floating panel's map is.
    @State private var pillTall: CGFloat = 0

    var body: some View {
        ZStack(alignment: .topLeading) {
            MapWindow(
                place: held,
                callout: callout,
                marker: marker,
                isFree: stand.isFree,
                isOpen: one != nil && (place.floating != nil || stand.stop != PanelStop.page),
                hasMore: one != nil,
                insets: insets,
                cardUnder: place.floating != nil && one != nil ? chrome.arrowFoot : 0
            )
            if let floating = place.floating {
                GlassPanel(floating: floating, kept: kept) {
                    content
                        .padding(.top, CGFloat(Bands.length(Band.contentTop)))
                        .padding(.leading, CGFloat(place.margin))
                        .padding(.trailing, CGFloat(place.trailing))
                        .padding(.bottom, CGFloat(FloatingPlace.foot))
                }
                .environment(\.panelAsk, stand.ask)
                if let one = one, let host = mapBehind, let live = one.live {
                    MapChrome(
                        host: host,
                        live: live,
                        place: chrome,
                        panel: size.height,
                        isOn: true,
                        hasSchool: mapKnowsSchool,
                        layer: one.layer,
                        hasRoads: one.hasRoads,
                        goBack: { host.goBack() },
                        measures: { tall in pillTall = tall }
                    )
                }
            } else {
                RestingPanel(
                    stand: stand,
                    place: place,
                    shape: shape,
                    size: size,
                    insets: insets,
                    kept: kept,
                    foot: foot,
                    endsAtBar: endsAtBar,
                    one: one,
                    content: content
                )
            }
        }
    }

    /// Where the map and the marker on it stand: as the page has them, and while the panel is down as the page had them that
    /// it was let down from.
    private var held: PanelPlace {
        guard place.floating == nil, let rest = stand.rest else {
            return place
        }
        return panelPlace(
            shape: shape,
            rest: rest,
            windowHeight: Double(size.height),
            bottomInset: Double(insets.bottom),
            safeWidth: Double(size.width - insets.leading - insets.trailing)
        )?.clear(ofTop: Double(insets.top)) ?? place
    }

    private var chrome: MapChromePlace {
        mapChromePlace(
            windowWidth: Double(size.width),
            windowHeight: Double(size.height),
            top: Double(insets.top),
            leading: Double(insets.leading),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            pill: Double(pillTall),
            panelEnd: place.floating?.end
        )
    }
}

/// The panel at the window's foot, in the system's scroll view. A view of its own, so that a drag
/// draws it again and not the map behind it.
private struct RestingPanel<Content: View>: View {
    @ObservedObject var stand: PanelStand
    let place: PanelPlace
    let shape: PanelShape
    let size: CGSize
    let insets: EdgeInsets
    let kept: KeptScroll
    let foot: CGFloat
    let endsAtBar: Bool
    let one: OneScreen?
    let content: Content

    /// Where a finger has the panel's top edge; nil while none does.
    @State private var dragged: CGFloat?
    /// How far the page is pulled, or springs, below its own top; 0 where it is not.
    @State private var under: CGFloat = 0
    /// What a panel let down shows; it grows with the text.
    @ScaledMetric(relativeTo: .title2) private var peek: CGFloat = CGFloat(PanelHeights.peek)
    /// The heights of the words of the one row, of the day's pill, and of the parts of the saved schools' list, once they are
    /// laid out; and of that list's title and rows as they are drawn, which grow with the text.
    @State private var rowTall: CGFloat = 0
    @State private var pillTall: CGFloat = 0
    @State private var parts: [SavedDaysPart: CGFloat] = [:]
    @ScaledMetric(relativeTo: .largeTitle) private var head: CGFloat = CGFloat(MapSheetPlace.head)
    @ScaledMetric(relativeTo: .headline) private var line: CGFloat = CGFloat(MapSheetPlace.row)

    @Environment(\.mapBehind) private var mapBehind
    @Environment(\.mapKnowsSchool) private var mapKnowsSchool

    /// Whether the panel is let down.
    private var isLow: Bool {
        stand.stop != PanelStop.page
    }

    var body: some View {
        let list: MapSheetPlace? = savedPlace
        let heights: PanelHeights = heights(list: list)
        let standing = CGFloat(heights.top(of: stand.stop))
        let top: CGFloat = dragged ?? standing
        ZStack(alignment: .topLeading) {
            panel(heights, list: list, standing: standing, top: top)
            if let one = one, let host = mapBehind, let live = one.live {
                MapChrome(
                    host: host,
                    live: live,
                    place: chrome,
                    panel: top,
                    isOn: isLow,
                    hasSchool: mapKnowsSchool,
                    layer: one.layer,
                    hasRoads: one.hasRoads,
                    goBack: { stand.raise() },
                    measures: { tall in pillTall = tall }
                )
            }
            if let host = mapBehind {
                MapCardLayer(place: card) { edge in
                    // Over a panel at its rest the card is clear of the map, and the map stays.
                    if isLow {
                        host.keepClear(above: edge)
                    }
                }
            }
        }
    }

    /// The panel's places: My School's, or a page's rest and its first rows.
    private func heights(list: MapSheetPlace?) -> PanelHeights {
        guard one != nil else {
            return PanelHeights.resting(
                at: place.rest,
                windowHeight: Double(size.height),
                bottomInset: Double(insets.bottom),
                peek: Double(peek)
            )
        }
        return PanelHeights.onMap(
            rest: place.rest,
            list: list?.heights.highest,
            row: PanelRow.height(box: Double(rowTall)),
            windowHeight: Double(size.height),
            bottomInset: Double(insets.bottom)
        )
    }

    /// Where the saved schools stand, from two of them on.
    private var savedPlace: MapSheetPlace? {
        guard let saved = one?.saved, saved.hasSheet else {
            return nil
        }
        var rows: [CGFloat] = saved.rows.map { shown in parts[SavedDaysPart.school(shown.school)] ?? line }
        if saved.add != nil {
            rows.append(parts[SavedDaysPart.add] ?? line)
        }
        return mapSheetPlace(
            shape: shape,
            windowWidth: Double(size.width),
            windowHeight: Double(size.height),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            head: Double(parts[SavedDaysPart.title] ?? head),
            rows: rows.map { height in Double(height) },
            buttonsFoot: chrome.arrowFoot,
            low: PanelHeights.lowered(
                row: PanelRow.height(box: Double(rowTall)),
                windowHeight: Double(size.height),
                bottomInset: Double(insets.bottom)
            )
        )
    }

    private var chrome: MapChromePlace {
        mapChromePlace(
            windowWidth: Double(size.width),
            windowHeight: Double(size.height),
            top: Double(insets.top),
            leading: Double(insets.leading),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            pill: Double(pillTall),
            panelEnd: nil
        )
    }

    /// Where the card of a school tapped on the map stands: over the tab bar, and never higher than the panel at
    /// its rest; over My School's map, clear of the buttons.
    private var card: MapCardPlace {
        mapCardPlace(
            windowWidth: Double(size.width),
            windowHeight: Double(size.height),
            leading: Double(insets.leading),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            panelEnd: nil,
            under: one == nil ? place.rest : chrome.arrowFoot
        )
    }

    private func panel(_ heights: PanelHeights, list: MapSheetPlace?, standing: CGFloat, top: CGFloat) -> some View {
        ZStack(alignment: .topLeading) {
            // Whose streets these are, over the panel's top edge wherever that stands, and under the page's
            // scroll: where the page goes up, it covers this with the map.
            if mapBehind != nil && mapKnowsSchool && !(one != nil && isLow) {
                UnderMapCard(gives: isLow) {
                    PanelCredit(place: place)
                }
                .frame(
                    width: CGFloat(place.calloutTo),
                    height: max(0, top - CGFloat(PanelPlace.creditGap)),
                    alignment: .bottomTrailing
                )
                .transition(.opacity)
            }
            PanelBacking()
                .frame(width: width, height: max(0, size.height - ground(top)))
                .padding(.top, ground(top))
            scroll(top: top, heights: heights)
            if endsAtBar {
                underBar
                    .frame(width: width, height: size.height, alignment: .bottom)
            }
            if let one = one {
                if let place = list, let saved = one.saved {
                    UnderMapCard {
                        savedSchools(saved, at: place, one: one)
                            .frame(width: CGFloat(place.width), height: max(0, end - top))
                            .padding(.top, top)
                    }
                    .modifier(PanelPart(heights: heights, part: PanelStop.list, top: top))
                }
                UnderMapCard {
                    SchoolRowView(
                        row: one.row,
                        leading: insets.leading + CGFloat(place.margin),
                        trailing: trailing,
                        tapped: { stand.raise() },
                        measures: { tall in rowTall = tall }
                    )
                    .frame(width: width)
                    .geometryGroup()
                    .padding(.top, top)
                }
                .modifier(PanelPart(heights: heights, part: PanelStop.row, top: top))
                if stand.stop == PanelStop.list {
                    // Over the list, which begins at the panel's top edge.
                    PanelGripButton(lowers: true, kept: stand.list, turn: { stand.settle(PanelStop.row) }) {
                        Grabber()
                            .padding(.top, CGFloat(Bands.length(Band.grabberTop)))
                    }
                    .padding(.leading, CGFloat(place.grabberCentre) - PanelGripButton<Grabber>.width / 2)
                    .padding(.top, top)
                }
            }
        }
        .modifier(
            MovesPanel(
                heights: heights,
                standing: standing,
                kept: stand.stop == PanelStop.list ? stand.list : kept,
                // The grabber goes up with the page: by then the scroll alone moves it.
                holdsGrabber: stand.stop == PanelStop.list,
                dragged: $dragged,
                settle: { height in stand.settle(heights.stop(at: height)) }
            )
        )
        .onChange(of: Double(top) > heights.highest) {
            stand.free()
        }
        .onChange(of: ObjectIdentifier(kept), initial: true) {
            stand.page = kept
        }
        #if DEBUG
        .onChange(of: list, initial: true) {
            Tour.noteMapSheet(list)
        }
        #endif
    }

    /// The saved schools and their days. What is in view ends a little over the tab bar, whole; from there down lies the panel's
    /// own color, so that no row shows through the bar's glass, and a row that is not seen is not tapped.
    /// Its scroll view ends where the page's does (`end`), and the ground under the bar goes on from there: the bar's glass is one shade
    /// at each of the panel's places.
    private func savedSchools(_ saved: SavedDays, at place: MapSheetPlace, one: OneScreen) -> some View {
        let cover: CGFloat = CGFloat(place.cover) - (size.height - end)
        return ScrollView(.vertical) {
            SavedDaysColumn(days: saved, open: one.open, add: one.add, measures: { part, height in parts[part] = height })
                .readableColumn()
                .padding(.leading, insets.leading + CGFloat(place.margin))
                .padding(.trailing, CGFloat(place.trailing))
                .padding(.bottom, cover)
        }
        .scrollBounceBehavior(.basedOnSize)
        .modifier(KeepsScroll(stand.list, toTop: stand.listToTop))
        .overlay(alignment: .bottom) {
            VStack(spacing: 0) {
                LinearGradient(
                    colors: [Color.token(.sheet).opacity(0), Color.token(.sheet)],
                    startPoint: UnitPoint.top,
                    endPoint: UnitPoint.bottom
                )
                .frame(height: CGFloat(MapSheetPlace.fade))
                .allowsHitTesting(false)
                Color.token(.sheet)
                    .frame(height: cover)
            }
            .accessibilityHidden(true)
        }
        .clipShape(PanelBacking.outline)
        .accessibilityElement(children: .contain)
    }

    /// Where the ground behind the scroll view begins: at the panel's top edge, and well under it while the page is
    /// below its top, so that not even a frame that comes late shows it.
    private func ground(_ top: CGFloat) -> CGFloat {
        under > 0 ? top + under + CGFloat(Bands.length(Band.panelCorner)) : top
    }

    private var width: CGFloat {
        PanelBacking.width(shape: shape, window: size, insets: insets)
    }

    /// From the ground's trailing edge to what it holds.
    private var trailing: CGFloat {
        width - (size.width - insets.trailing) + CGFloat(place.trailing)
    }

    /// What a finger on the map does to the panel, and a tap on it where no school is; nothing on a page that has no more
    /// over the map than itself.
    private var lowers: (() -> Void)? {
        guard one != nil else {
            return nil
        }
        return { [stand] in stand.lower() }
    }

    private func scroll(top: CGFloat, heights: PanelHeights) -> some View {
        // How far the page lifts the panel to the top of the screen.
        let reach: CGFloat = top - insets.top - CGFloat(PickPlace.typingGap)
        return ScrollView(.vertical) {
            // Leading: the panel starts at the window's leading edge on every shape. Beside
            // the map it is narrower than the window and would sit centred otherwise.
            VStack(alignment: .leading, spacing: 0) {
                // The map shows through here; VoiceOver finds it itself, once the panel is down.
                if let host = mapBehind {
                    MapPad(host: host, tapped: lowers, letsDown: lowers, opens: one == nil || stand.isFree ? nil : { [stand] in stand.free() })
                        .accessibilityHidden(true)
                        .frame(height: top)
                        .overlay(alignment: .topLeading) {
                            if one == nil {
                                UnderMapCard(gives: isLow) {
                                    MapBackButton(host: host, place: place, creditFoot: top - CGFloat(PanelPlace.creditGap), top: insets.top)
                                }
                            }
                        }
                } else {
                    Color.clear
                        .frame(height: top)
                        .contentShape(Rectangle())
                        .onTapGesture {
                            // The end of a drag that began on the map is no tap on it.
                            if !kept.isHeld {
                                lowers?()
                            }
                        }
                        .allowsHitTesting(one != nil)
                        .accessibilityHidden(true)
                }
                Panel(width: width, minHeight: end - top, grip: grip(heights)) {
                    page(heights, top: top)
                        .readableColumn()
                        .padding(.top, CGFloat(Bands.length(Band.contentTop)))
                        .padding(.leading, insets.leading + CGFloat(place.margin))
                        .padding(.trailing, trailing)
                        .padding(.bottom, max(foot, overBar) + end - (size.height - insets.bottom))
                }
                // The panel and all it holds go as one: else a line that is laid out anew on the way is at its end before the rest.
                .geometryGroup()
            }
            .frame(width: size.width, alignment: .topLeading)
            .coordinateSpace(.named(PanelPage.whole))
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(height: overBar > 0 ? end : nil)
        .scrollTargetBehavior(SettlesPanel(kept: kept, reach: reach))
        .modifier(KeepsScroll(kept, toTop: stand.pageToTop, room: size.height - insets.bottom, top: reach))
        .onScrollGeometryChange(for: CGFloat.self) { room in
            max(0, -(room.contentOffset.y + room.contentInsets.top))
        } action: { _, now in
            under = now
            if now > 0 {
                // A hard throw springs farther than the map reaches under a panel at rest.
                stand.free()
            }
        }
        // From where the panel's top edge comes up to the clock until it has left the screen.
        .modifier(ClockVeil(.sheet, start: top - insets.top, inset: insets.top, width: width, comes: insets.top))
        .ignoresSafeArea()
    }

    /// What the page holds, which makes way for what a panel let down shows.
    @ViewBuilder private func page(_ heights: PanelHeights, top: CGFloat) -> some View {
        if one == nil {
            content
        } else {
            content
                .modifier(PanelPart(heights: heights, part: PanelStop.page, top: top))
        }
    }

    /// How far down the window the page's scroll view reaches: to its foot. On iOS 26 to the tab bar's top edge, a point clear of the bar's
    /// own box: that system's glass takes its tone, and whether it is dark or light, from the scroll view that lies behind it, and goes
    /// by what that view holds, not by the ground drawn over it. So a black card under that ground turned the bar gray over a white
    /// page, with white tabs, and a hill of snow turned it light over a dark one.
    private var end: CGFloat {
        overBar > 0 ? size.height - insets.bottom - 1 : size.height
    }

    /// How far over that edge the page then begins to fade, so that it is gone where the bar begins. iOS 27's glass goes by what is
    /// seen: there the page runs on, and fades behind the bar's first points.
    private var overBar: CGFloat {
        guard endsAtBar else {
            return 0
        }
        if #available(iOS 27, *) {
            return 0
        }
        return CGFloat(MapSheetPlace.fade)
    }

    /// The panel's ground again under the tab bar, over the page, which fades into it.
    private var underBar: some View {
        VStack(spacing: 0) {
            LinearGradient(
                colors: [Color.token(.sheet).opacity(0), Color.token(.sheet)],
                startPoint: UnitPoint.top,
                endPoint: UnitPoint.bottom
            )
            .frame(height: overBar > 0 ? overBar : min(16, insets.bottom))
            Color.token(.sheet)
        }
        .frame(height: insets.bottom + overBar)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// The grabber, where the panel has another height to go to.
    private func grip(_ heights: PanelHeights) -> PanelGripPlace? {
        guard heights.moves, stand.stop != PanelStop.list else {
            return nil
        }
        return PanelGripPlace(
            centre: CGFloat(place.grabberCentre),
            lowers: !isLow,
            kept: kept,
            turn: { stand.settle(isLow ? PanelStop.page : PanelStop.row) }
        )
    }
}

/// The panel's ground at the window's foot, behind what it shows (R21, B2): `sheet` in the panel's outline,
/// its two top corners rounded (CSS:220, border-radius: 38px 38px 0 0). A drawing only.
struct PanelBacking: View {
    var body: some View {
        PanelBacking.outline
            .fill(Color.token(.sheet))
            .accessibilityHidden(true)
    }

    /// It stops at the side column Beside the map, and runs on under it
    /// everywhere else (M1 2.5, D8); its content keeps inside the safe area either way.
    static func width(shape: PanelShape, window: CGSize, insets: EdgeInsets) -> CGFloat {
        shape == PanelShape.outsideBeside ? window.width - insets.trailing : window.width
    }

    static var outline: UnevenRoundedRectangle {
        let corner = CGFloat(Bands.length(Band.panelCorner))
        return UnevenRoundedRectangle(
            topLeadingRadius: corner,
            bottomLeadingRadius: 0,
            bottomTrailingRadius: 0,
            topTrailingRadius: corner,
            style: RoundedCornerStyle.circular
        )
    }
}
