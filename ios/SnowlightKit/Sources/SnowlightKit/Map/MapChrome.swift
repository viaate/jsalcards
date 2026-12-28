// What stands on My School's map once its panel is let down: the day's pill at the top, the layers button and under it the
// arrow back to the school, or with no school on the map the globe; and over the panel's top edge the key and the credit, which go
// with that edge (the lead's picture of the one screen, Dec 27, 2026). Where each stands is SnowlightCore's (State/MapChromePlace.swift).
// On the open iPhone Duo, whose panel floats at the side, all of it stands on the map's free part, and always.
//
// While the page is up none of it is there; it comes and goes with the panel's own motion. The key and
// the credit make way for a tapped school's card. The credit is one line and itself the button to its links.

import SnowlightCore
import SwiftUI

struct MapChrome: View {
    let host: MapHost
    let live: MapLive
    let place: MapChromePlace
    /// The panel's top edge.
    let panel: CGFloat
    /// Whether the map is seen.
    let isOn: Bool
    /// Whether the map has the school on it.
    let hasSchool: Bool
    @Binding var layer: MapLayer
    @Binding var hasRoads: Bool
    /// Back to the school.
    let goBack: () -> Void
    /// Called with the pill's height, 0 for none, each time it changes.
    let measures: (CGFloat) -> Void

    @Environment(\.windowDots) private var dots
    @Environment(\.horizontalSizeClass) private var sizeClass
    /// The lights have waited for 8 s for their files.
    @State private var isSlow = false

    var body: some View {
        ZStack(alignment: .topLeading) {
            // Measured also while it isn't seen: the marker and the arrow stand under it from the first frame.
            pill(said)
                .hidden()
                .onGeometryChange(for: CGFloat.self) { one in
                    one.size.height
                } action: { tall in
                    measures(max(0, tall - CGFloat(place.pillTop)))
                }
            if isOn {
                Group {
                    pill(said)
                    buttons
                }
                .transition(.opacity)
            }
            // Always there, and one with what it holds: what comes into it on the panel's way is at the panel's edge from its
            // first frame, and not where that edge will be. A key that stands by the window's foot stays there.
            ZStack(alignment: .topLeading) {
                if isOn {
                    foot
                        .transition(.opacity)
                }
            }
            .frame(height: MapChrome.edge, alignment: .topLeading)
            .geometryGroup()
            .offset(y: CGFloat(place.keyFoot(over: Double(panel)) - place.keyFoot(over: Double(MapChrome.edge))))
            .frame(height: 0, alignment: .topLeading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .task(id: live.waits) {
            isSlow = false
            guard live.waits, (try? await Task.sleep(for: .seconds(8))) != nil else {
                return
            }
            isSlow = true
        }
        .onChange(of: hasRoads, initial: true) {
            host.roads(hasRoads)
        }
    }

    @ViewBuilder private var said: some View {
        if let pill = live.pill {
            DayPill(pill: pill)
        } else if isSlow, let line = live.slow {
            MapNote(line: line)
        }
    }

    private func pill(_ said: some View) -> some View {
        // Beside an iPad's three dots, where the window is no wider than a phone's.
        let beside: CGFloat = sizeClass == .regular ? 0 : max(0, dots - CGFloat(place.leading))
        return ZStack {
            said
        }
        .frame(width: max(0, CGFloat(place.room) - beside))
        .padding(.leading, CGFloat(place.leading) + beside)
        .padding(.top, CGFloat(place.pillTop))
    }

    private var buttons: some View {
        let words: MapControls = hasSchool ? MapControls.behind : MapControls.country
        return VStack(spacing: CGFloat(place.arrowTop - place.layersTop - MapBands.length(MapBand.button))) {
            MapLayersMenu(words: words, layer: $layer, hasRoads: $hasRoads)
            if hasSchool {
                Button(action: goBack) {
                    MapButtonFace(symbol: SymbolName.locate)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(words.locate.text)
            } else {
                CountryButton(words: words, country: host.wholeCountry) {
                    host.showCountry()
                }
            }
        }
        .padding(.leading, CGFloat(place.buttonLeading))
        .padding(.top, CGFloat(place.layersTop))
    }

    /// Where the panel's edge is in the layer that goes with it: far enough down for the key at the largest text.
    private static let edge: CGFloat = 240

    /// The key and the credit, over an edge at `edge`.
    private var foot: some View {
        let keyFoot = CGFloat(place.keyFoot(over: Double(MapChrome.edge)))
        return UnderMapCard(page: MapHost.Place.panel) {
            ZStack(alignment: .topLeading) {
                MapKey(key: live.key)
                    .allowsHitTesting(false)
                    .frame(width: CGFloat(place.room), height: max(0, keyFoot), alignment: .bottom)
                    .padding(.leading, CGFloat(place.leading))
                MapCreditButton(
                    gap: CGFloat(place.creditTop(over: Double(MapChrome.edge))) - keyFoot,
                    tall: CGFloat(place.creditTap)
                )
                .fixedSize(horizontal: true, vertical: false)
                .frame(width: CGFloat(place.trailing), alignment: .trailing)
                .offset(y: max(0, keyFoot))
            }
            // Said of a group of views, what makes way for a card would else be said of the last of them, in the room of all.
            .accessibilityElement(children: .contain)
        }
    }
}

/// The map's credit on one line, which opens its links.
private struct MapCreditButton: View {
    /// From the button's top edge to the line, and how high the button is.
    let gap: CGFloat
    let tall: CGFloat

    @State private var isOpen = false

    var body: some View {
        let words = MapControls.behind
        Button {
            isOpen = true
        } label: {
            MapCreditLines(onOneLine: true)
                .padding(.top, gap)
                .frame(height: tall, alignment: .top)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(words.creditButton.text)
        .popover(isPresented: $isOpen) {
            MapCreditList(credit: words.credit)
                .presentationCompactAdaptation(.popover)
        }
    }
}
