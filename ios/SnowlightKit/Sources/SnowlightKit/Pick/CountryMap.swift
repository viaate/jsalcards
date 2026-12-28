// The whole country behind "Pick your school" and Search on the open iPhone Duo (lead ruling
// R36f): the app's second map view (Map/MapHost.swift), the one that stands behind My School's
// panel, over the whole display with today's lights, and over it the day pill, the key and the pins
// of the schools found, all in free room, never under the panel or the system's side controls
// (SnowlightCore's CountryPlace and PickMap). On Pick the wordmark stands over the pill.
//
// While nothing is found the panel is short, and the country takes the width of the display under
// it; as the schools found, or in Search with nothing typed the saved ones, make the panel longer, it
// moves beside it. While a name is typed it
// stands above the keyboard, so the pins of what is found are seen as they come. It flies from the
// one place to the other.
//
// It is a picture there: no hand moves it, but a tap on a school's light opens its card beside the
// panel (Map/MapCardView.swift), and one that could mean several zooms the map in toward them, the pins
// with it, until something else is found or picked; and VoiceOver reads its words, the pill and the key and
// passes over the rest. Whose streets it zooms in to is said under the key at every distance, as the Map tab's
// credit is there at every distance. The map stands at the country until the next page takes the view, and flies
// from there to the school (Map/MapHost.swift).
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
    /// The panel over the map, and the height of what it holds; nil until it is laid out once, and
    /// the map is not set before.
    let floating: FloatingPlace
    let holds: CGFloat?
    /// The safe area's top and trailing insets.
    let top: CGFloat
    let trailing: CGFloat
    /// Where the page's room ends, from the window's top: its foot, or the keyboard's top edge while
    /// that is up.
    let foot: CGFloat
    /// The wordmark, on Pick; nil on Search.
    let brand: ShownText?

    /// How many times the page has been shown: each time, it takes the one view (MapSlotView).
    @State private var shows = 0

    var body: some View {
        GeometryReader { window in
            let place = countryPlace(
                beside: floating,
                panelFoot: holds.map { tall in floating.foot(of: Double(tall)) } ?? Double(window.size.height),
                windowWidth: Double(window.size.width),
                windowHeight: Double(window.size.height),
                top: Double(top),
                bottom: Double(max(0, window.size.height - foot)),
                trailing: Double(trailing),
                wordmark: brand != nil
            )
            let stand: MapStand? = holds == nil ? nil : MapStand(layout: place.layout, marker: nil)
            ZStack(alignment: .topLeading) {
                Color.token(.mapBg)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
                if let host = host {
                    MapSlot(host: host, stand: stand, shows: shows)
                        .accessibilityHidden(true)
                }
                OverZoomedMap { zoomed in
                    CountryPins(map: PickMap(state, on: place, zoomed: zoomed), place: place)
                }
                .allowsHitTesting(false)
                over(place)
                    .allowsHitTesting(false)
                if host != nil {
                    MapCardLayer(page: MapHost.Place.panel, place: card(in: window.size))
                }
            }
            // Another answer, or another school picked: the country again, with every pin on it.
            .onChange(of: PickMap(state, on: place)) {
                host?.standAgain()
            }
            #if DEBUG
            .onChange(of: place, initial: true) {
                Tour.noteCountry(place)
            }
            #endif
        }
        .ignoresSafeArea()
        .onAppear {
            shows += 1
        }
    }

    /// Where the card of a school tapped on the country stands: beside the panel, over the keyboard
    /// while that is up, and under the lines at the top.
    private func card(in window: CGSize) -> MapCardPlace {
        mapCardPlace(
            windowWidth: Double(window.width),
            windowHeight: Double(window.height),
            leading: 0,
            bottom: Double(max(0, window.height - foot)),
            trailing: Double(trailing),
            panelEnd: floating.end,
            under: Double(top) + CountryPlace.lineTop + CountryPlace.wordmark + CountryPlace.wordmarkGap + MapBands.length(MapBand.pillHeight)
        )
    }

    /// The words over the map: the wordmark and the pill at the top of the room beside the panel, the
    /// key at the foot of the country's own room, each on its room's middle; and the map's credit in the
    /// corner under the key.
    private func over(_ place: CountryPlace) -> some View {
        ZStack(alignment: .topLeading) {
            lines
                .frame(width: CGFloat(place.linesWidth))
                .padding(.leading, CGFloat(place.linesLeading))
            UnderMapCard(page: MapHost.Place.panel) {
                MapKey(key: live.key)
            }
            .frame(width: CGFloat(place.width), height: max(0, CGFloat(place.foot - place.top)), alignment: .bottom)
            .padding(.leading, CGFloat(place.leading))
            if host != nil {
                UnderMapCard(page: MapHost.Place.panel) {
                    MapCreditLines(onOneLine: true)
                }
                .frame(width: CGFloat(place.linesWidth), height: CGFloat(CountryPlace.creditHeight), alignment: .bottomTrailing)
                .padding(.leading, CGFloat(place.linesLeading))
                .padding(.top, CGFloat(place.creditTop - place.top))
            }
        }
        .padding(.top, CGFloat(place.top))
    }

    private var lines: some View {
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
        }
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
