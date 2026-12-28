// The map behind My School's panel and Call it's, which draws the same window
// (Panel/PanelStage.swift), and on the open iPhone Duo Settings': the app's second map view
// (Map/MapHost.swift), the same styles and the same lights as the Map tab's, standing with the
// chosen school where the panel's drawing puts its marker (SnowlightCore's PanelPlace). The one view is handed from page to page: the
// page shown holds it and says where it stands (MapSlotView). A hand moves it as it does the Map tab's, and a tap
// on a school's light or dot opens that school's card; VoiceOver passes over it. On the open iPhone Duo, where it
// fills the display, it hears the fingers itself. On a phone the page's scroll lies over it, whose empty top hands
// them on (Map/MapPad.swift). It reaches a little below the panel's top edge, so the
// panel's round corners have map behind them, and no farther: what the panel covers is never
// drawn. In that strip the map stands far enough out to show the towns around the school and their lights
// (`MapStand.columns`). A tap on it over My School where no school is lets the panel down (Panel/PanelStage.swift). Once
// the panel has been let down it runs on to the window's foot (PanelPlace.mapFoot). On the closed iPhone Duo Beside the map, where the panel stops at the system's side controls, it
// runs on under them to the window's foot, as the Duo's drawings have it; and on the open one, where
// the panel floats over it, it fills the window.
//
// The root view hands it down through the environment once the school's place is known; until
// then, and on every launch of the picture tour, both pages keep the map's plain ground
// (MySchool/MapWindow.swift). On the open Duo, where that ground would be an empty field over most of
// the display, the map is handed down from the start: until the place is known it stands at the
// whole country, in the room beside the panel and with no marker on it (`mapKnowsSchool`), and flies
// to the school then (lead ruling R36f). So there it shows with no network at all.

import SnowlightCore
import SwiftUI

struct SchoolMap: View {
    let host: MapHost
    let place: PanelPlace
    /// Whether the panel has been taken off its rest since the page was made.
    let isFree: Bool
    /// Whether it is more than the strip over the page: VoiceOver then finds it.
    var isOpen = false
    /// What a hand may do with it: move it from the school, or the whole country where no school stands on it.
    var hand = MapHandMode.school
    /// The safe area's insets in the window, which the map keeps the country clear of once it has all of it.
    var insets = EdgeInsets()

    @Environment(\.outsideScreen) private var outsideScreen
    @Environment(\.horizontalSizeClass) private var sizeClass
    /// How many times the page has been shown: each time, it takes the one view (MapSlotView).
    @State private var shows = 0

    var body: some View {
        GeometryReader { room in
            MapSlot(host: host, stand: stand(in: room.size), shows: shows)
        }
        .frame(height: height)
        // Under a page's scroll it would hear nothing, and the fingers there are handed to it by the pad.
        .allowsHitTesting(place.floating != nil)
        .accessibilityHidden(!isOpen)
        .onAppear {
            shows += 1
        }
    }

    /// How far down the map reaches; nil for the whole window.
    private var height: CGFloat? {
        let widthClass: WidthClass = sizeClass == .regular ? WidthClass.regular : WidthClass.compact
        let shape: PanelShape = panelShape(outsideScreen: outsideScreen, widthClass: widthClass)
        return place.mapFoot(shape: shape, isFree: isFree).map { foot in CGFloat(foot) }
    }

    /// Where the map stands here, once the room has its size.
    private func stand(in size: CGSize) -> MapStand? {
        if size.width <= 0 || size.height <= 0 {
            return nil
        }
        let width = Double(size.width)
        let height = Double(size.height)
        return MapStand(
            layout: layout(width: width, height: height),
            marker: hand == MapHandMode.country ? nil : CGPoint(x: place.markerX, y: place.markerY),
            hand: hand,
            isOpen: isOpen,
            columns: place.floating == nil ? Columns.one : Columns.two
        )
    }

    private func layout(width: Double, height: Double) -> MapLayout {
        if place.floating != nil {
            return place.countryLayout(windowWidth: width, windowHeight: height)
        }
        guard isFree else {
            return MapLayout(width: width, height: height, top: 0, leading: 0, bottom: 0, trailing: 0)
        }
        return mapTabLayout(
            windowWidth: width,
            windowHeight: height,
            top: Double(insets.top),
            leading: Double(insets.leading),
            bottom: Double(insets.bottom),
            trailing: Double(insets.trailing),
            panelEnd: nil,
            sheetTop: nil
        )
    }
}

private struct MapBehindKey: EnvironmentKey {
    static let defaultValue: MapHost? = nil
}

private struct MapKnowsSchoolKey: EnvironmentKey {
    static let defaultValue = true
}

extension EnvironmentValues {
    /// The map behind My School's panel and Call it's; nil while there is none to show.
    var mapBehind: MapHost? {
        get { self[MapBehindKey.self] }
        set { self[MapBehindKey.self] = newValue }
    }

    /// Whether the map behind the panel stands at the school, whose marker is then drawn over it;
    /// true where there is no map, over whose plain ground the marker says nothing of a place.
    var mapKnowsSchool: Bool {
        get { self[MapKnowsSchoolKey.self] }
        set { self[MapKnowsSchoolKey.self] = newValue }
    }
}
