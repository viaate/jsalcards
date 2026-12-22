// My School: the school's panel over the map, as approved draft 3 draws "My School, closed"
// (design/app/premium/d3t/myschool-closed-light.html and its details form), band for band.
// Each length is a band of SnowlightCore's Bands.swift, each color a token or a line of its
// Shadows.swift, each word a ShownText of the screen's model (MySchoolModel). The parts the
// app cannot draw yet are left out, each as the lead ruled it (M1 section 3): the map
// picture, the snowfall, the weather, the crests, the share button, the chance card and the
// season card's strip.
//
// The screen is laid out from the room the window gives and nothing about the device
// (README rule 10). From that room, the kept Outside screen choice and the width class,
// SnowlightCore's PanelPlace gives the panel's rest, the marker's place, the margins, the
// grabber and the callout's limits (M1 2.0). Behind everything is the map's window, the
// one full-bleed surface; over it the system's own scroll view holds the panel, which
// rests where the draft draws it and runs on to the window's bottom edge under the tab
// bar. The content never fills the room at the standard text size, so the scroll view does
// not move (`.scrollBounceBehavior(.basedOnSize)`); at larger sizes it scrolls (RD-22).
// Between the map and the scroll view lies the panel's ground once more, `sheet` in the
// panel's own outline from its top edge to the window's bottom edge (lead ruling R21, B2):
// the system's scroll edge effect under the tab bar (RD-16) dissolves the panel onto what
// lies behind the scroll view, and so onto the sheet's color, as the draft draws it (rows 8
// and 16d), never onto the map's ground.
//
// The places are from the window's top leading corner, so the screen lays itself out over
// the whole window and sets the safe area's insets itself: the content keeps inside the
// safe area, and its bottom keeps clear of the tab bar when it scrolls. A view laid out over
// the whole window sees no safe area (run 43656288039: its reader gave insets of 0, and the
// panel rested 83 points low), so the insets come from the frame of a view that keeps to
// the safe area: on the iPhone 17 Pro, 62 at the top and 83 at the bottom, the tab bar's.
//
// In M1 the screen is shown only when the debug tour hands it a model (Shell/RootView.swift);
// where the draft draws no place for the panel (Under the controls with details known,
// RD-19) the tab is the plain one, as on every other launch.
//
// What it draws is what leads (route-to-phone LR-5): a posted status (M1's drawing of a closing;
// from route step 9 a delay, remote learning and an early dismissal, sheet D's D2, with no marker
// over the map, as it draws none), the line that nothing is posted (step 9, D3:
// MySchool/NothingBlock.swift), the other of today and tomorrow where only it is posted (step 12,
// D4d: MySchool/OtherDayBlock.swift), or the chance (route step 6, sheet D's D1 and D1b: ChanceBlock, under the chance's own marker and
// chip, with no season card, as the approved chance page draws none, R27 Q2 (b): the model
// hands none there). The other days stand in cards under what leads, tomorrow's chance first
// (step 12, D1c, D4a and D4b), or as lines under the name where the chance leads (D4c:
// MySchool/DayCards.swift). From route
// step 8 it also draws the first read on its way and the line that says the data cannot be
// reached (sheet D's D5: MySchool/FirstRead.swift; no name, no marker, no callout, at the
// status page's rest), and the update line at the foot of the panel, where D6 draws it, on
// every page that draws the school. A held lead (a day nothing can be said of) shows the plain
// tab, never a look nobody approved (LR-5 rule 1).

import SnowlightCore
import SwiftUI

struct MySchoolScreen: View {
    let model: MySchoolModel
    /// The plain tab, shown where the draft draws no place for the panel.
    let plain: PlainScreenModel

    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass
    /// The safe area, in the window's points: measured by a view that keeps to it.
    @State private var safe = CGRect.zero

    var body: some View {
        ZStack(alignment: .topLeading) {
            // A view of no look that keeps to the safe area, so its frame in the window is
            // the safe area's: the screen below lays itself out over the whole window, where
            // no safe area is seen, and takes its insets from this.
            Color.clear
                .accessibilityHidden(true)
                .onGeometryChange(for: CGRect.self) { room in
                    room.frame(in: .global)
                } action: { rect in
                    safe = rect
                }
            GeometryReader { window in
                let insets = MySchoolScreen.insets(of: safe, in: window.size)
                let shape = panelShape(outsideScreen: outsideScreen, widthClass: widthClass)
                if drawsALead, let place = panelPlace(
                    shape: shape,
                    rest: model.rest,
                    windowHeight: Double(window.size.height),
                    bottomInset: Double(insets.bottom),
                    safeWidth: Double(window.size.width - insets.leading - insets.trailing)
                ) {
                    drawn(place: place, shape: shape, size: window.size, insets: insets)
                    #if DEBUG
                        .onChange(of: place, initial: true) {
                            Tour.notePanel(window: window.size, insets: insets, shape: shape, place: place)
                        }
                    #endif
                } else {
                    // The plain tab, given back the safe area this screen lays itself out over.
                    EmptyTab(model: plain)
                        .safeAreaPadding(insets)
                }
            }
            .ignoresSafeArea()
        }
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

    private var widthClass: WidthClass {
        sizeClass == .regular ? WidthClass.regular : WidthClass.compact
    }

    /// The posted status the panel draws, or nil.
    private var posted: MySchoolModel.Posted? {
        if case .posted(let shown) = model.lead {
            return shown
        }
        return nil
    }

    /// The other of today and tomorrow where it leads (route step 12), or nil.
    private var other: MySchoolModel.OtherDay? {
        if case .other(let shown) = model.lead {
            return shown
        }
        return nil
    }

    /// What the panel says where nothing is posted (route step 9), or nil.
    private var nothing: MySchoolModel.Nothing? {
        if case .nothing(let shown) = model.lead {
            return shown
        }
        return nil
    }

    /// The chance the panel draws where it leads (route step 6), or nil.
    private var leadingChance: MySchoolModel.Chance? {
        model.lead == MySchoolModel.Lead.chance ? model.chance : nil
    }

    /// The line that says the data cannot be reached, where it leads (route step 8), or nil.
    private var cantReach: ShownText? {
        if case .cantReach(let line) = model.lead {
            return line
        }
        return nil
    }

    /// True while the first reads are on their way (route step 8).
    private var loading: Bool {
        model.lead == MySchoolModel.Lead.loading
    }

    /// True when what leads has a drawing: a posted status, the other day's, nothing posted, the
    /// chance, the first read on its way or the line that says the data cannot be reached (LR-5
    /// rule 1).
    private var drawsALead: Bool {
        let status = posted != nil || other != nil || nothing != nil
        return status || leadingChance != nil || loading || cantReach != nil
    }

    /// The school's marker over the map: the closing's, the chance's, or the plain one where
    /// nothing lights the school (nothing is posted for the map's day). A delay, remote learning and an early dismissal have none in the draft
    /// (sheet D's D2; LEAD-RULINGS R27 Q5).
    private var marker: MySchoolModel.CalloutForm? {
        if let shown = posted {
            return shown.status == StatusKey.closed ? MySchoolModel.CalloutForm.status : nil
        }
        if nothing != nil || other != nil {
            return MySchoolModel.CalloutForm.unlit
        }
        if let chance = leadingChance {
            return MySchoolModel.CalloutForm.chance(chance.fraction)
        }
        return nil
    }

    private func drawn(place: PanelPlace, shape: PanelShape, size: CGSize, insets: EdgeInsets) -> some View {
        let rest = CGFloat(place.rest)
        // The panel's ground stops at the side column Beside the map, and runs on under it
        // everywhere else (M1 2.5, D8); its content keeps inside the safe area either way.
        let width = shape == PanelShape.outsideBeside ? size.width - insets.trailing : size.width
        let trailing = width - (size.width - insets.trailing) + CGFloat(place.trailing)
        return ZStack(alignment: .topLeading) {
            MapWindow(place: place, callout: model.callout, marker: marker)
            MySchoolScreen.panelBacking()
                .frame(width: width, height: max(0, size.height - rest))
                .padding(.top, rest)
            ScrollView(.vertical) {
                // Leading: the panel starts at the window's leading edge on every shape. Beside
                // the map it is narrower than the window and would sit centred otherwise.
                VStack(alignment: .leading, spacing: 0) {
                    Color.clear
                        .frame(height: rest)
                        .accessibilityHidden(true)
                    Panel(width: width, minHeight: size.height - rest, grabberCentre: CGFloat(place.grabberCentre)) {
                        content
                            .padding(.top, CGFloat(Bands.length(Band.contentTop)))
                            .padding(.leading, insets.leading + CGFloat(place.margin))
                            .padding(.trailing, trailing)
                            .padding(.bottom, insets.bottom)
                    }
                }
                .frame(width: size.width, alignment: .topLeading)
            }
            .scrollBounceBehavior(.basedOnSize)
            .ignoresSafeArea()
        }
    }

    /// The panel's ground behind the scroll view (R21, B2): `sheet` in the panel's outline,
    /// its two top corners rounded (CSS:220, border-radius: 38px 38px 0 0). A drawing only.
    private static func panelBacking() -> some View {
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

    /// The panel's content, top to bottom (M1 2.6; route step 8).
    private var content: some View {
        VStack(alignment: .leading, spacing: 0) {
            if loading {
                LoadingBones()
            } else if let line = cantReach {
                CantReachLine(line: line)
            } else {
                if let header = model.header {
                    SchoolHeader(header: header)
                }
                ForEach(model.bands.indices, id: \.self) { index in
                    OtherDayBand(band: model.bands[index])
                }
                if let shown = posted {
                    StatusBlock(posted: shown)
                } else if let shown = other {
                    OtherDayBlock(other: shown)
                } else if let shown = nothing {
                    NothingBlock(nothing: shown)
                } else if let chance = leadingChance {
                    ChanceBlock(chance: chance)
                }
                if hasCards {
                    cards
                        .padding(.top, CGFloat(Bands.length(cardGap)))
                }
                if let update = model.update {
                    UpdateLine(line: update)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }

    /// True where the panel has a card under what leads.
    private var hasCards: Bool {
        model.chanceCard != nil || !model.cards.isEmpty || model.season != nil
    }

    /// The panel's cards, 10 apart (H:37): tomorrow's chance, the other posted days, the season.
    private var cards: some View {
        VStack(alignment: .leading, spacing: CGFloat(Bands.length(Band.draftCardToCard))) {
            if let card = model.chanceCard, let chance = model.chance {
                OtherChanceCard(card: card, chance: chance)
            }
            ForEach(model.cards.indices, id: \.self) { index in
                OtherDayCard(card: model.cards[index])
            }
            if let season = model.season {
                SeasonCard(season: season)
            }
        }
    }

    /// The gap above the cards: 17 under the day row, 14 under a grey line below it.
    private var cardGap: Band {
        let underALine = posted?.details != nil || other?.note != nil || other?.details != nil || nothing?.wait != nil
        return underALine ? Band.cardGapAfterDetails : Band.cardGap
    }
}
