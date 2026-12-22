// The whole country behind "Pick your school" and Search on the open iPhone Duo (lead ruling
// R36f): the app's second map view (Map/MapHost.swift), the one that stands behind My School's
// panel, over the whole display with today's lights, and over it the day pill, the key and the pins
// of the schools found, all in the free room between the panel and the system's side controls
// (SnowlightCore's CountryPlace and PickMap). On Pick the wordmark stands over the pill.
//
// It is a picture there: it takes no touch, and VoiceOver reads its words, the pill and the key and
// passes over the rest. While a name is typed the country stands above the keyboard, so the pins of
// what is found are seen as they come. The map stands at the country until the next page takes the
// view, and flies from there to the school (Map/MapHost.swift).
//
// Until there is a map view, and on a launch of the picture tour that makes none, the map's plain
// ground is drawn, which is the map's own color.

import SnowlightCore
import SwiftUI

struct CountryMap: View {
    /// The map behind the panels; nil until it can be made.
    let host: MapHost?
    /// What the live files put on it.
    let live: MapLive
    /// What is found and picked in the panel.
    let state: PickState
    /// The panel over the map.
    let floating: FloatingPlace
    /// The window's safe area, with the keyboard while it is up.
    let insets: EdgeInsets
    /// The wordmark, on Pick; nil on Search.
    let brand: ShownText?

    /// How many times the page has been shown: each time, it takes the one view (MapSlotView).
    @State private var shows = 0

    var body: some View {
        GeometryReader { window in
            let place = countryPlace(
                beside: floating,
                windowWidth: Double(window.size.width),
                windowHeight: Double(window.size.height),
                top: Double(insets.top),
                bottom: Double(insets.bottom),
                trailing: Double(insets.trailing),
                wordmark: brand != nil
            )
            ZStack(alignment: .topLeading) {
                Color.token(.mapBg)
                    .accessibilityHidden(true)
                if let host = host {
                    MapSlot(host: host, stand: MapStand(layout: place.layout, marker: nil), shows: shows)
                        .accessibilityHidden(true)
                }
                CountryPins(map: PickMap(state, on: place), place: place)
                over(place)
            }
            #if DEBUG
            .onChange(of: place, initial: true) {
                Tour.noteCountry(place)
            }
            #endif
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .onAppear {
            shows += 1
        }
    }

    /// The words over the map, on the free room's middle: the wordmark and the pill at its top, the
    /// key at its foot.
    private func over(_ place: CountryPlace) -> some View {
        VStack(spacing: 0) {
            if let brand = brand {
                ShownLabel(brand)
                    .typeStyle(.wordmark)
                    .foregroundStyle(Color.token(.mapInk))
                    .lineLimit(1)
                    .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                    .frame(minHeight: CGFloat(CountryPlace.wordmark))
                    .padding(.bottom, CGFloat(CountryPlace.wordmarkGap))
            }
            if let pill = live.pill {
                DayPill(pill: pill)
            }
            Spacer(minLength: 0)
            MapKey(key: live.key)
        }
        .frame(width: CGFloat(place.width), height: max(0, CGFloat(place.foot - place.top)))
        .padding(.top, CGFloat(place.top))
        .padding(.leading, CGFloat(place.leading))
    }
}

/// The schools found on the country's map: a pin each, and the one picked with its name. A drawing:
/// the rows in the panel say the same.
private struct CountryPins: View {
    let map: PickMap
    let place: CountryPlace

    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(map.pins, id: \.self) { pin in
                CountryPin()
                    .position(x: CGFloat(pin.x), y: CGFloat(pin.y))
            }
            if let picked = map.picked {
                SchoolOnMap(
                    form: MySchoolModel.CalloutForm.unlit,
                    callout: map.callout,
                    at: CGPoint(x: picked.x, y: picked.y),
                    from: CGFloat(place.leading),
                    to: CGFloat(place.trailing)
                )
            }
        }
        .accessibilityHidden(true)
    }
}

/// The drawing's pin (closed-pick-light.html `.rpin`): a round of the ground's color in a ring of
/// ink, white in black by day and the other way round at night.
private struct CountryPin: View {
    var body: some View {
        let side = CGFloat(PickMap.pin)
        let ring = CGFloat(PickMap.pinRing)
        Circle()
            .fill(Color.token(.solid))
            .frame(width: side + 2 * ring, height: side + 2 * ring)
            .overlay {
                Circle()
                    .fill(Color.token(.onSolid))
                    .frame(width: side, height: side)
            }
    }
}
