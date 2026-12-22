// A page's panel over the map: My School's and Call it's, one form of both.
//
// Behind everything is the map's window, the one full-bleed surface (MySchool/MapWindow.swift).
// Over it the panel rests where SnowlightCore's PanelPlace puts it. On a phone, in the system's
// own scroll view: it runs on to the window's bottom edge under the tab bar, and the content,
// which never fills the room at the standard text size, scrolls at larger ones (RD-22;
// `.scrollBounceBehavior(.basedOnSize)`). On a wide window, the open iPhone Duo on its side, it
// floats at the left (Panel/GlassPanel.swift). The map's window is one view in both, so a fold
// never takes the one map from it, and the page's scroll is kept over it.
//
// Between the map and the scroll view lies the panel's ground once more, `sheet` in the
// panel's own outline from its top edge to the window's bottom edge (lead ruling R21, B2):
// the system's scroll edge effect under the tab bar (RD-16) dissolves the panel onto what
// lies behind the scroll view, and so onto the sheet's color, as the draft draws it (rows 8
// and 16d), never onto the map's ground.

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
    let content: Content

    init(
        place: PanelPlace,
        shape: PanelShape,
        size: CGSize,
        insets: EdgeInsets,
        callout: MySchoolModel.Callout?,
        marker: MySchoolModel.CalloutForm?,
        kept: KeptScroll,
        foot: CGFloat = 0,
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
        self.content = content()
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            MapWindow(place: place, callout: callout, marker: marker)
            if let floating = place.floating {
                GlassPanel(floating: floating, kept: kept) {
                    content
                        .padding(.top, CGFloat(Bands.length(Band.contentTop)))
                        .padding(.leading, CGFloat(place.margin))
                        .padding(.trailing, CGFloat(place.trailing))
                        .padding(.bottom, CGFloat(FloatingPlace.foot))
                }
            } else {
                PanelStage.backing()
                    .frame(width: width, height: max(0, size.height - rest))
                    .padding(.top, rest)
                resting
            }
        }
    }

    private var rest: CGFloat {
        CGFloat(place.rest)
    }

    /// The panel's ground stops at the side column Beside the map, and runs on under it
    /// everywhere else (M1 2.5, D8); its content keeps inside the safe area either way.
    private var width: CGFloat {
        shape == PanelShape.outsideBeside ? size.width - insets.trailing : size.width
    }

    /// The panel at the window's foot, in the system's scroll view.
    private var resting: some View {
        let trailing: CGFloat = width - (size.width - insets.trailing) + CGFloat(place.trailing)
        return ScrollView(.vertical) {
            // Leading: the panel starts at the window's leading edge on every shape. Beside
            // the map it is narrower than the window and would sit centred otherwise.
            VStack(alignment: .leading, spacing: 0) {
                Color.clear
                    .frame(height: rest)
                    .accessibilityHidden(true)
                Panel(width: width, minHeight: size.height - rest, grabberCentre: CGFloat(place.grabberCentre)) {
                    content
                        .readableColumn()
                        .padding(.top, CGFloat(Bands.length(Band.contentTop)))
                        .padding(.leading, insets.leading + CGFloat(place.margin))
                        .padding(.trailing, trailing)
                        .padding(.bottom, insets.bottom + foot)
                }
            }
            .frame(width: size.width, alignment: .topLeading)
        }
        .scrollBounceBehavior(.basedOnSize)
        .modifier(KeepsScroll(kept))
        .ignoresSafeArea()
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
