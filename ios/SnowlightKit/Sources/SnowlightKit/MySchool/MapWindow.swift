// The map behind My School's panel: the live map where there is one (Map/SchoolMap.swift), else
// the map's plain ground, under the fade at the window's top and the school's marker, stem and
// callout. The picture tour's pages have no live map, but for the one over a made-up town
// (Tour/TourMap.swift), so they show the plain ground, as PLAN M1 drew them ("the panel over a plain
// map-colored ground with the school's marker and pill"). Approved draft 3 draws them at d3t/app.css:119, :218-219, :224-245 and
// app.js:157-186.
//
// It is the one full-bleed surface (R15 rule 2): it runs to every edge of the window,
// under the status bar, the system's bars and, on the closed iPhone Duo, its side column
// (M1 2.5, D2). A hand moves the live map as it does the Map tab's (Map/MapHost.swift): on the open Duo right
// here, and over a panel at the window's foot through that page's scroll (Map/MapPad.swift). The school's marker,
// its stem and its callout then go with the map, frame by frame, and one round button takes it back. All
// but that button and the callout is hidden from VoiceOver (M1 6.1).
//
// The map's look follows the app's look through the pairing the app ships with (State/
// MapLook.swift: matched, the pale map in the light look and the dark map in the dark). The
// places are SnowlightCore's PanelPlace, from the window's top leading corner: this view
// is laid out over the whole window.

import SnowlightCore
import SwiftUI

extension MySchoolModel {
    /// The school's marker over the map: the posted status's, each in its own color (lead R39), the
    /// chance's, or the plain one where nothing lights the school (nothing is posted for the map's
    /// day, or the day can't be told). A first read has none.
    var marker: CalloutForm? {
        switch lead {
        case .posted(let shown):
            return CalloutForm.status(shown.status)
        case .nothing, .other, .held:
            return CalloutForm.unlit
        case .chance:
            return chance.map { shown in CalloutForm.chance(shown.fraction) }
        case .loading, .cantReach:
            return nil
        }
    }
}

struct MapWindow: View {
    let place: PanelPlace
    /// The callout, drawn only over a drawn marker.
    let callout: MySchoolModel.Callout?
    /// The school's marker: the status's where one is posted (M1; lead R39 for all but a closing),
    /// the chance's where the chance leads (route step 6), the plain one where nothing is posted
    /// (route step 9), and none otherwise.
    let marker: MySchoolModel.CalloutForm?
    /// Whether the panel at the window's foot has been taken off its rest, so that the map shows
    /// under where it stood (Panel/PanelStage.swift).
    var isFree: Bool = false
    /// What a tap on the open iPhone Duo's map where no school is does; nil for nothing.
    var tapped: (() -> Void)?

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.mapBehind) private var mapBehind
    @Environment(\.mapKnowsSchool) private var mapKnowsSchool
    /// The friends round the school, behind Call it's panel (Friends/FriendsPart.swift).
    @Environment(\.friendsRing) private var friendsRing

    var body: some View {
        let look = colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light
        let map = mapLook(for: look, pairing: Pairing.standard)
        ZStack(alignment: .topLeading) {
            Color.token(.mapBg, in: MapWindow.look(of: map))
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            // The live map, once the school's place on it is known, and on the open Duo from the
            // start (Map/SchoolMap.swift).
            if let host = mapBehind {
                SchoolMap(host: host, place: place, isFree: isFree, tapped: tapped)
            }
            // Under the system's time at the top; on the open Duo, whose time stands at the side
            // and whose panel floats, there is none (duo/NOTES.md, round 6b, change 9).
            if place.floating == nil {
                LinearGradient(
                    colors: [Color.token(.mapFade, in: MapWindow.look(of: map)), Color.token(.mapFade0, in: MapWindow.look(of: map))],
                    startPoint: UnitPoint.top,
                    endPoint: UnitPoint.bottom
                )
                .frame(height: CGFloat(Bands.length(Band.topFade)))
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
            if let form = marker, mapKnowsSchool {
                if let host = mapBehind {
                    // A hand may have moved the map: the marker goes with it.
                    OverMovedMap(track: host.track, from: place.calloutFrom, to: place.calloutTo) { isMoved, marker in
                        if !isMoved || marker != nil {
                            school(form, on: marker)
                        }
                    }
                } else {
                    school(form, on: nil)
                }
            }
            if place.floating != nil && mapBehind != nil {
                GeometryReader { window in
                    // Whose streets these are, also over the country, before the school's place is known: a tap
                    // can zoom it in to them.
                    UnderMapCard(page: MapHost.Place.panel) {
                        MapCreditLines()
                    }
                    .frame(
                        width: CGFloat(place.calloutTo),
                        height: max(0, window.size.height - CGFloat(CountryPlace.keyFoot)),
                        alignment: .bottomTrailing
                    )
                    .allowsHitTesting(false)
                    if let host = mapBehind {
                        // The panel floats at the map's side: its lower edge is the window's own.
                        UnderMapCard(page: MapHost.Place.panel) {
                            MapBackButton(
                                host: host,
                                place: place,
                                creditFoot: window.size.height - CGFloat(CountryPlace.keyFoot),
                                top: CGFloat(CountryPlace.lineTop)
                            )
                        }
                    }
                    MapCardLayer(page: MapHost.Place.panel, place: card(in: window.size))
                }
            }
        }
    }

    /// The school's marker: at the panel's own point for it or, over a map that a hand has moved, where the
    /// school has gone. There it slides under the panel and out of the window as the map does, and VoiceOver
    /// passes over it once it is out of sight.
    private func school(_ form: MySchoolModel.CalloutForm, on moved: MovedMarker?) -> some View {
        let point = CGPoint(x: moved?.x ?? place.markerX, y: moved?.y ?? place.markerY)
        return ZStack(alignment: .topLeading) {
            if !friendsRing.isEmpty {
                FriendsRing(ring: friendsRing, at: point, room: place.floating == nil ? CGFloat(place.rest) - point.y : CGFloat.infinity)
            }
            SchoolOnMap(
                form: form,
                callout: callout,
                at: point,
                from: CGFloat(moved?.calloutFrom ?? place.calloutFrom),
                to: CGFloat(moved?.calloutTo ?? place.calloutTo)
            )
        }
        .allowsHitTesting(false)
        .accessibilityHidden(moved.map { at in !isSeen(at) } ?? false)
    }

    /// Whether a marker is on the part of the map that no panel covers.
    private func isSeen(_ marker: MovedMarker) -> Bool {
        let edge = Bands.length(Band.calloutEdge)
        let foot = place.floating == nil && !isFree ? place.rest : Double.infinity
        return marker.x >= (place.floating?.end ?? 0) && marker.isSeen(width: place.calloutTo + edge, foot: foot)
    }

    /// Where the card of a school tapped on the open Duo's map stands: beside the panel, under the
    /// home school's marker.
    private func card(in window: CGSize) -> MapCardPlace {
        mapCardPlace(
            windowWidth: Double(window.width),
            windowHeight: Double(window.height),
            leading: 0,
            bottom: 0,
            trailing: Double(window.width) - place.calloutTo - Bands.length(Band.calloutEdge),
            panelEnd: place.floating?.end,
            under: place.markerY + MapCardPlace.clear
        )
    }

    /// The look whose map colors a map look takes: the pale map's are the light look's
    /// tokens and the dark map's the dark look's (CSS:50-54, :102-106).
    private static func look(of map: MapLook) -> ResolvedAppearance {
        switch map {
        case .pale:
            return ResolvedAppearance.light
        case .dark:
            return ResolvedAppearance.dark
        }
    }
}

/// What a page draws over a map that a hand may have moved: the one view that hears of the map's frames, so
/// that none of the page is made again for them. Handed whether the map is away from the page's own point for the
/// school, and where the marker then stands, nil once it has left the map.
private struct OverMovedMap<Content: View>: View {
    @ObservedObject var track: MapTrack
    let from: Double
    let to: Double
    @ViewBuilder let content: (Bool, MovedMarker?) -> Content

    var body: some View {
        content(track.sight != nil, track.marker(from: from, to: to))
    }
}

/// A school on the map: its marker, the stem over it and its name in the callout. It fills the
/// window it is laid out over, and its points are the window's.
struct SchoolOnMap: View {
    let form: MySchoolModel.CalloutForm
    /// The callout; nil for the marker and its stem alone.
    let callout: MySchoolModel.Callout?
    /// The marker's middle.
    let at: CGPoint
    /// What the callout is kept between, from the window's leading edge.
    let from: CGFloat
    let to: CGFloat

    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let look = colorScheme == .dark ? ResolvedAppearance.dark : ResolvedAppearance.light
        let lift = CGFloat(Bands.length(Band.calloutLift))
        let chance: Bool = isChance
        ZStack(alignment: .topLeading) {
            switch form {
            case .status(let status):
                SchoolMarker(look: look, status: status)
                    .position(x: at.x, y: at.y)
            case .chance(let fraction):
                ChanceMarker(look: look, fraction: fraction)
                    .position(x: at.x, y: at.y)
            case .unlit:
                SchoolMarker(look: look, status: nil)
                    .position(x: at.x, y: at.y)
            }
            SchoolStem(look: look, chance: chance)
                .position(x: at.x, y: at.y - lift + SchoolStem.height(in: look, chance: chance) / 2)
            if let callout = callout {
                CalloutPlacement(centreX: at.x, bottomY: at.y - lift, from: from, to: to) {
                    SchoolCallout(callout: callout)
                }
            }
        }
    }

    /// True for the chance's marker, whose stem stops at its ring.
    private var isChance: Bool {
        if case .chance = form {
            return true
        }
        return false
    }
}
