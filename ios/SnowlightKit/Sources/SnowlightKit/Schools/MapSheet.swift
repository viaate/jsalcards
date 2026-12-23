// The Map tab's sheet, "Saved schools", as approved draft 3 draws it over the tab bar
// (premium/d3t/map-light.html) and on the closed iPhone Duo (duo/html/closed-map-light.html): My School's own
// panel, its ground, its corners and its grabber, with the saved schools and their days in it, and the
// map's key on its top edge. SnowlightCore says where it stands (State/MapSheetPlace.swift).
//
// A finger lets it down until only its title stands over the tab bar, and brings it up again, as every
// panel over the map (Panel/PanelDrag.swift); more schools than its room shows scroll inside it. The key
// goes with it. It is a view of its own, so that a drag draws it again and not the map.
//
// What is in view ends a little over the tab bar, whole, at rest. From there down lies the sheet's own color,
// so that no row shows through the bar's glass: in the drawing "Add a school" lies under the bar, and iOS
// showed its words there twice over.
//
// While a tapped school's card is open the sheet makes way for it, as the key does (Map/MapScreen.swift).

import SnowlightCore
import SwiftUI

struct MapSheet: View {
    let days: SavedDays
    let place: MapSheetPlace
    /// The window, and the safe area's insets in it.
    let window: CGSize
    let insets: EdgeInsets
    let key: MapLive.Key
    let kept: KeptScroll
    let open: (HomeSchool) -> Void
    let add: () -> Void
    /// Called with the height of a part of the list each time that changes: the sheet stands by them.
    let measures: (SavedDaysPart, CGFloat) -> Void

    @Environment(\.colorScheme) private var colorScheme
    /// Whether the sheet is let down, and where a finger has its top edge; nil while none does.
    @State private var isLow = false
    @State private var dragged: CGFloat?
    /// Counts the times the rows are taken back to their top.
    @State private var toTop = 0

    var body: some View {
        let heights: PanelHeights = place.heights
        let standing = CGFloat(isLow ? heights.lowest : heights.highest)
        let top: CGFloat = dragged ?? standing
        ZStack(alignment: .topLeading) {
            MapKey(key: key)
                .padding(.horizontal, CGFloat(MapBands.length(MapBand.edge)))
                .frame(width: max(0, window.width - insets.leading - insets.trailing))
                .frame(height: max(0, top - CGFloat(MapSheetPlace.keyAbove)), alignment: .bottom)
                .padding(.leading, insets.leading)
            sheet(heights: heights)
                .frame(width: CGFloat(place.width), height: max(0, window.height - top))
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
                .padding(.top, top)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func sheet(heights: PanelHeights) -> some View {
        ScrollView(.vertical) {
            SavedDaysColumn(days: days, open: open, add: add, measures: measures)
                .readableColumn()
                .padding(.leading, insets.leading + CGFloat(place.margin))
                .padding(.trailing, CGFloat(place.trailing))
                .padding(.bottom, CGFloat(place.cover))
        }
        .scrollBounceBehavior(.basedOnSize)
        .modifier(KeepsScroll(kept, toTop: toTop))
        .overlay(alignment: .bottom) {
            cover
        }
        .clipShape(outline)
        .background(alignment: .top) {
            PanelGround(look: colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light)
        }
        .contentShape(outline)
        .overlay(alignment: .top) {
            if heights.moves {
                PanelGripButton(lowers: !isLow, kept: kept, turn: { stand(isLow ? heights.highest : heights.lowest, in: heights) }) {
                    Grabber()
                        .padding(.top, CGFloat(Bands.length(Band.grabberTop)))
                }
            }
        }
        .accessibilityElement(children: .contain)
    }

    /// The sheet's own color from where the rows end to the window's foot, faded in over the room the last one
    /// leaves under its words. It takes the touches there: a row that is not seen is not tapped.
    private var cover: some View {
        VStack(spacing: 0) {
            LinearGradient(
                colors: [Color.token(.sheet).opacity(0), Color.token(.sheet)],
                startPoint: UnitPoint.top,
                endPoint: UnitPoint.bottom
            )
            .frame(height: CGFloat(MapSheetPlace.fade))
            .allowsHitTesting(false)
            Color.token(.sheet)
                .frame(height: CGFloat(place.cover))
        }
        .accessibilityHidden(true)
    }

    /// Stands the sheet at a height. Let down, it shows its title, wherever its rows were.
    private func stand(_ height: Double, in heights: PanelHeights) {
        isLow = heights.moves && height >= heights.lowest
        if isLow && kept.offset > 0 {
            toTop += 1
        }
    }

    /// The sheet's shape: its two top corners rounded, as My School's panel's.
    private var outline: UnevenRoundedRectangle {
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
