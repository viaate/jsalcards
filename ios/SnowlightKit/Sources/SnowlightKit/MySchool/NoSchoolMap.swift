// My School while no school is picked: the map of the whole country, with its lights, and over the tab bar one row that asks for a
// school. It is the page a person meets after "Not now" on Pick (lead, Dec 25, 2026), and where the app opens until there is a school.
//
// It is My School with its panel let down (Panel/PanelStage.swift), less all that a school brings: the same map, moved by the same
// hand, under the same pill, buttons and key, and the panel's ground as high as its one row. That row opens Pick; there is no page to
// bring back, so the panel has no grabber and no other height. In the arrow's place stands the button back to the whole country, once a
// hand has moved it. On the open iPhone Duo the row alone is in the panel that floats at the map's side.
//
// Where there is no map, as on a launch of the picture tour that makes none, it lies over the map's plain ground.

import SnowlightCore
import SwiftUI

struct NoSchoolMap: View {
    let row: SchoolRow
    /// What the lights on the map are, for the pill and the key; nil where there are none to tell of.
    let live: MapLive?
    @Binding var layer: MapLayer
    @Binding var hasRoads: Bool
    /// Opens Pick.
    let pick: () -> Void

    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.mapBehind) private var mapBehind
    /// How far the floating panel's row is scrolled: at the largest text it may not fit.
    @State private var kept = KeptScroll()
    /// The heights of the row's words and of the day's pill, once they are laid out.
    @State private var rowTall: CGFloat = 0
    @State private var pillTall: CGFloat = 0

    var body: some View {
        WindowRoom { size, insets in
            let shape = panelShape(outsideScreen: outsideScreen, widthClass: sizeClass == .regular ? WidthClass.regular : WidthClass.compact)
            if let place = placed(shape: shape, size: size, insets: insets) {
                drawn(place: place, shape: shape, size: size, insets: insets)
                #if DEBUG
                    .onChange(of: insets, initial: true) {
                        Tour.noteMapWindow(window: size, insets: insets)
                    }
                    .onChange(of: size) {
                        Tour.noteMapWindow(window: size, insets: insets)
                    }
                #endif
            }
        }
    }

    /// Where the panel is in the window: floating where there is room for it, else at the window's foot.
    private func placed(shape: PanelShape, size: CGSize, insets: EdgeInsets) -> PanelPlace? {
        if let floating = floatingPanel(sizeClass: sizeClass, window: size, insets: insets) {
            return floating
        }
        return panelPlace(
            shape: shape,
            rest: MySchoolModel.PanelRest.statusOnly,
            windowHeight: Double(size.height),
            bottomInset: Double(insets.bottom),
            safeWidth: Double(size.width - insets.leading - insets.trailing)
        )
    }

    private func drawn(place: PanelPlace, shape: PanelShape, size: CGSize, insets: EdgeInsets) -> some View {
        let chrome = mapChromePlace(
            windowWidth: Double(size.width),
            windowHeight: Double(size.height),
            top: Double(insets.top),
            leading: Double(insets.leading),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            pill: Double(pillTall),
            panelEnd: place.floating?.end
        )
        let top = CGFloat(
            PanelHeights.lowered(
                row: PanelRow.height(box: Double(rowTall)),
                windowHeight: Double(size.height),
                bottomInset: Double(insets.bottom)
            )
        )
        return ZStack(alignment: .topLeading) {
            MapWindow(
                place: place,
                callout: nil,
                marker: nil,
                isFree: true,
                isOpen: true,
                hasMore: true,
                insets: insets,
                cardUnder: chrome.arrowFoot
            )
            if let floating = place.floating {
                GlassPanel(floating: floating, kept: kept, moves: false) {
                    asked(leading: CGFloat(place.margin), trailing: CGFloat(place.trailing))
                        .padding(.bottom, CGFloat(PanelRow.below))
                }
            } else if let host = mapBehind {
                MapPad(host: host, tapped: nil)
                    .accessibilityHidden(true)
            }
            if let host = mapBehind, let live = live {
                MapChrome(
                    host: host,
                    live: live,
                    place: chrome,
                    panel: place.floating == nil ? top : size.height,
                    isOn: true,
                    hasSchool: false,
                    layer: $layer,
                    hasRoads: $hasRoads,
                    goBack: {},
                    measures: { tall in pillTall = tall }
                )
            }
            if place.floating == nil {
                let width: CGFloat = PanelBacking.width(shape: shape, window: size, insets: insets)
                PanelBacking()
                    .frame(width: width, height: max(0, size.height - top))
                    .padding(.top, top)
                UnderMapCard {
                    asked(
                        leading: insets.leading + CGFloat(place.margin),
                        trailing: width - (size.width - insets.trailing) + CGFloat(place.trailing)
                    )
                    .frame(width: width)
                    .padding(.top, top)
                }
                if let host = mapBehind {
                    MapCardLayer(place: card(in: size, insets: insets, under: chrome.arrowFoot)) { edge in
                        host.keepClear(above: edge)
                    }
                }
            }
        }
    }

    private func asked(leading: CGFloat, trailing: CGFloat) -> some View {
        SchoolRowView(row: row, hasGrabber: false, goesOnward: true, leading: leading, trailing: trailing, tapped: pick) { tall in
            rowTall = tall
        }
    }

    /// Where the card of a school tapped on the map stands: over the tab bar, in the row's place.
    private func card(in window: CGSize, insets: EdgeInsets, under: Double) -> MapCardPlace {
        mapCardPlace(
            windowWidth: Double(window.width),
            windowHeight: Double(window.height),
            leading: Double(insets.leading),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            panelEnd: nil,
            under: under
        )
    }
}
