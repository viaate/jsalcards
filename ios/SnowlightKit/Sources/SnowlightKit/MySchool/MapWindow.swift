// The map behind My School's panel: the live map where there is one (Map/SchoolMap.swift), else
// the map's plain ground, under the fade at the window's top and the school's marker, stem and
// callout. The picture tour's pages have no live map, but for the one over a made-up town
// (Tour/TourMap.swift), so they show the plain ground, as PLAN M1 drew them ("the panel over a plain
// map-colored ground with the school's marker and pill"). Approved draft 3 draws them at d3t/app.css:119, :218-219, :224-245 and
// app.js:157-186.
//
// It is the one full-bleed surface (R15 rule 2): it runs to every edge of the window,
// under the status bar, the system's bars and, on the closed iPhone Duo, its side column
// (M1 2.5, D2). A hand moves the live map (Map/MapHost.swift): on the open Duo right
// here, and over a panel at the window's foot through that page's scroll (Map/MapPad.swift). The map then carries the
// school's marker, its stem and its callout as they are drawn here, in the very frame (Map/MapCarried.swift), and one
// round button takes it back. All but that button and the callout is hidden from VoiceOver (M1 6.1).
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
    /// Whether the map is more than the strip over the page: the panel is let down over it, or floats at its side.
    var isOpen = false
    /// Whether the page has more over the map than its marker (Map/MapChrome.swift): the credit is then there, and the
    /// country where the school's place is not known.
    var hasMore = false
    var insets = EdgeInsets()
    /// What a card on the open iPhone Duo stands clear of, besides the marker.
    var cardUnder: Double = 0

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
                let isCountry: Bool = hasMore && !mapKnowsSchool
                SchoolMap(
                    host: host,
                    place: place,
                    isFree: isFree || isCountry,
                    isOpen: isOpen,
                    hand: isCountry ? MapHandMode.country : MapHandMode.school,
                    insets: insets
                )
                // Over the page of a school just picked it would flash by before the school's own streets.
                .opacity(isCountry && !isOpen ? 0 : 1)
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
            if let form = marker ?? plain, mapKnowsSchool {
                if let host = mapBehind {
                    // Under a hand it goes with the map: under the panel and out of the window, as the map does, and VoiceOver
                    // passes over it once it is out of sight.
                    MapCarried(by: host, place: place, isFree: isFree) {
                        school(form)
                    }
                    .allowsHitTesting(false)
                } else {
                    school(form)
                }
            }
            if place.floating != nil && mapBehind != nil {
                GeometryReader { window in
                    // Whose streets these are, also over the country, before the school's place is known: a tap
                    // can zoom it in to them.
                    if !hasMore {
                        UnderMapCard {
                            PanelCredit(place: place)
                        }
                        .frame(
                            width: CGFloat(place.calloutTo),
                            height: max(0, window.size.height - CGFloat(CountryPlace.keyFoot)),
                            alignment: .bottomTrailing
                        )
                        .allowsHitTesting(false)
                    }
                    if let host = mapBehind, !hasMore {
                        // The panel floats at the map's side: its lower edge is the window's own.
                        UnderMapCard {
                            MapBackButton(
                                host: host,
                                place: place,
                                creditFoot: window.size.height - CGFloat(CountryPlace.keyFoot),
                                top: CGFloat(CountryPlace.lineTop)
                            )
                        }
                    }
                    MapCardLayer(place: card(in: window.size))
                }
            }
        }
    }

    /// The marker of a page that says nothing of its day yet, or can't: only where the map is more than the strip over it.
    private var plain: MySchoolModel.CalloutForm? {
        isOpen && mapBehind != nil ? MySchoolModel.CalloutForm.unlit : nil
    }

    /// The school's marker, at the panel's own point for it, with the friends round it.
    private func school(_ form: MySchoolModel.CalloutForm) -> some View {
        let point = CGPoint(x: place.markerX, y: place.markerY)
        return ZStack(alignment: .topLeading) {
            if !friendsRing.isEmpty {
                FriendsRing(ring: friendsRing, at: point, room: place.floating == nil ? CGFloat(place.rest) - point.y : CGFloat.infinity)
            }
            SchoolOnMap(
                form: form,
                callout: marker == nil ? nil : callout,
                // The one row says it, once the panel is let down to it.
                hidesName: isOpen && place.floating == nil,
                at: point,
                from: CGFloat(place.calloutFrom),
                to: CGFloat(place.calloutTo)
            )
        }
        .allowsHitTesting(false)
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
            under: max(place.markerY + MapCardPlace.clear, cardUnder)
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

/// A school on the map: its marker, the stem over it and its name in the callout. It fills the
/// window it is laid out over, and its points are the window's.
struct SchoolOnMap: View {
    let form: MySchoolModel.CalloutForm
    /// The callout; nil for the marker and its stem alone.
    let callout: MySchoolModel.Callout?
    /// Whether the marker stands alone, as over a panel let down.
    var hidesName = false
    /// The marker's middle.
    let at: CGPoint
    /// What the callout is kept between, from the window's leading edge.
    let from: CGFloat
    let to: CGFloat

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.markerFar) private var far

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
            // Far out the name is gone; the row or the card says it.
            if !hidesName && far.name > 0 {
                SchoolStem(look: look, chance: chance, far: far)
                    .position(x: at.x, y: at.y - lift + SchoolStem.height(in: look, chance: chance, far: far) / 2)
                    .opacity(far.name)
                    .transition(.opacity)
                if let callout = callout {
                    CalloutPlacement(centreX: at.x, bottomY: at.y - lift, from: from, to: to) {
                        SchoolCallout(callout: callout)
                    }
                    .opacity(far.name)
                    .transition(.opacity)
                }
            }
        }
        // Here, since the motion of the page does not reach into a drawing the map carries.
        .animation(MovesPanel.settling(reduceMotion), value: hidesName)
    }

    /// True for the chance's marker, whose stem stops at its ring.
    private var isChance: Bool {
        if case .chance = form {
            return true
        }
        return false
    }
}
