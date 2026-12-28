// What floats over the Map tab's map, as the approved draft-3 map draws it
// (design/app/premium/d3t/map-full-light.html, in both looks by its tokens): the day pill at
// the top, the round buttons under it at the trailing edge, and the key above the tab bar, each
// in the system's own glass. Each length is SnowlightCore's (State/MapBands.swift), each color a
// token, each word the model's (Screens/MapLive.swift).
//
// Its first round button opens the menu of the map's layers, iOS's own: what the lights are of, and whether the roads are
// drawn. The locate button stands under it, and under that one the credit's.
// The credit is the site's (its "i" on the map), which the drawing leaves out and the map
// data's owners ask for: a tap opens whose data it is, each a link. Over a page's panel, where the map has no
// buttons, two of its lines stand in sight (`MapCreditLines`).
//
// At the largest text sizes the words stop growing at the largest size that is not an
// accessibility size, as the system's own map and bar controls do and My School's callout does.

import SnowlightCore
import SwiftUI

/// One line of words over the map: 15 or 13 points, growing with the reader's text size. The
/// system sets the tracking, which at these sizes draws the draft's own widths (R21, B1: the
/// callout's name, 15 points, measured 0).
private struct MapWordsStyle: ViewModifier {
    private let weight: Font.Weight
    @ScaledMetric private var size: CGFloat

    init(size: CGFloat, weight: Font.Weight, growsWith style: Font.TextStyle) {
        self.weight = weight
        _size = ScaledMetric(wrappedValue: size, relativeTo: style)
    }

    func body(content: Content) -> some View {
        content
            .font(.system(size: size, weight: weight))
            .lineLimit(1)
    }
}

/// The day pill: the live dot, the day the lights are for and when the file was made; on two
/// lines where one has no room for them.
struct DayPill: View {
    let pill: MapLive.Pill

    var body: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            oneLine
            twoLines
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityElement(children: .combine)
    }

    private var oneLine: some View {
        HStack(spacing: CGFloat(MapBands.length(MapBand.pillGap))) {
            if pill.live {
                LiveDot()
            }
            HStack(spacing: 0) {
                if let day = pill.day {
                    dayWords(day)
                }
                if let update = pill.updateAfterDay ?? pill.update {
                    updateWords(update)
                }
            }
            .fixedSize()
        }
        .padding(.leading, CGFloat(MapBands.length(MapBand.pillLeading)))
        .padding(.trailing, CGFloat(MapBands.length(MapBand.pillTrailing)))
        .frame(minHeight: CGFloat(MapBands.length(MapBand.pillHeight)))
        .glassEffect(Glass.regular, in: DayPill.outline)
    }

    private var twoLines: some View {
        VStack(spacing: 2) {
            if let day = pill.day {
                ShownLabel(day)
                    .modifier(MapWordsStyle(size: 15, weight: Font.Weight.semibold, growsWith: Font.TextStyle.subheadline))
                    .minimumScaleFactor(0.7)
                    .foregroundStyle(Color.token(.mapInk))
            }
            if let update = pill.update {
                HStack(spacing: CGFloat(MapBands.length(MapBand.pillGap))) {
                    if pill.live {
                        LiveDot()
                    }
                    updateWords(update)
                }
            }
        }
        .padding(.leading, CGFloat(MapBands.length(MapBand.pillLeading)))
        .padding(.trailing, CGFloat(MapBands.length(MapBand.pillTrailing)))
        .padding(.vertical, CGFloat(MapBands.length(MapBand.pillTwoLinePadding)))
        .glassEffect(Glass.regular, in: DayPill.outline)
    }

    private static var outline: RoundedRectangle {
        RoundedRectangle(cornerRadius: CGFloat(MapBands.length(MapBand.pillCorner)), style: RoundedCornerStyle.circular)
    }

    private func dayWords(_ words: ShownText) -> some View {
        ShownLabel(words)
            .modifier(MapWordsStyle(size: 15, weight: Font.Weight.semibold, growsWith: Font.TextStyle.subheadline))
            .foregroundStyle(Color.token(.mapInk))
    }

    private func updateWords(_ words: ShownText) -> some View {
        ShownLabel(words)
            .modifier(MapWordsStyle(size: 15, weight: Font.Weight.medium, growsWith: Font.TextStyle.subheadline))
            .foregroundStyle(Color.token(.mapInk2))
    }
}

/// The dot that says the file is live: a round of the closed color in a ring of the same. The
/// ring takes no room of its own, as in the drawing. Hidden from VoiceOver: the words say it.
private struct LiveDot: View {
    var body: some View {
        let dot = CGFloat(MapBands.length(MapBand.liveDot))
        let ring = CGFloat(MapBands.length(MapBand.liveRing))
        Circle()
            .fill(Color.token(.closed))
            .frame(width: dot, height: dot)
            .overlay {
                Circle()
                    .strokeBorder(Color.token(.closed), lineWidth: CGFloat(MapBands.length(MapBand.liveRingLine)))
                    .frame(width: ring, height: ring)
                    .opacity(MapBands.liveRing)
            }
            .accessibilityHidden(true)
    }
}

/// A line on the map's own glass, in the pill's place while the lights wait for their files.
struct MapNote: View {
    let line: ShownText

    var body: some View {
        ShownLabel(line)
            .modifier(MapWordsStyle(size: 15, weight: Font.Weight.medium, growsWith: Font.TextStyle.subheadline))
            .foregroundStyle(Color.token(.mapInk2))
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, CGFloat(MapBands.length(MapBand.pillTrailing)))
            .padding(.vertical, CGFloat(MapBands.length(MapBand.pillTwoLinePadding)))
            .frame(minHeight: CGFloat(MapBands.length(MapBand.pillHeight)))
            .glassEffect(Glass.regular, in: RoundedRectangle(cornerRadius: CGFloat(MapBands.length(MapBand.pillCorner)), style: RoundedCornerStyle.circular))
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
}

/// The key of the map of tomorrow's chances: what the lights are, each step's mark with the chance it begins at, and the
/// statuses that were posted for tomorrow already; on one line where it fits, else on two.
private struct ChanceKeyLines: View {
    let chances: MapLive.Key.Chances
    let items: [MapLive.Key.Item]

    var body: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(spacing: CGFloat(MapBands.length(MapBand.keyGap))) {
                title
                steps
                posted
            }
            .fixedSize()
            .frame(minHeight: CGFloat(MapBands.length(MapBand.keyHeight)))
            VStack(alignment: .leading, spacing: CGFloat(MapBands.length(MapBand.keyLineGap))) {
                title
                HStack(spacing: CGFloat(MapBands.length(MapBand.keyGap))) {
                    steps
                }
                if !items.isEmpty {
                    HStack(spacing: CGFloat(MapBands.length(MapBand.keyGap))) {
                        posted
                    }
                }
            }
            .fixedSize()
            .padding(.vertical, CGFloat(MapBands.length(MapBand.pillTwoLinePadding)))
        }
    }

    private var title: some View {
        ShownLabel(chances.title)
            .modifier(MapWordsStyle(size: 13, weight: Font.Weight.semibold, growsWith: Font.TextStyle.footnote))
            .foregroundStyle(Color.token(.mapInk))
    }

    private var steps: some View {
        ForEach(chances.steps, id: \.step) { one in
            HStack(spacing: CGFloat(MapBands.length(MapBand.keyItemGap))) {
                Circle()
                    .fill(Color.token(ChanceKeyLines.color(one.step)))
                    .frame(width: CGFloat(MapBands.length(MapBand.mark)), height: CGFloat(MapBands.length(MapBand.mark)))
                    .accessibilityHidden(true)
                ShownLabel(one.name)
                    .modifier(MapWordsStyle(size: 13, weight: Font.Weight.semibold, growsWith: Font.TextStyle.footnote))
                    .foregroundStyle(Color.token(.mapInk))
            }
            .accessibilityElement(children: .combine)
        }
    }

    private var posted: some View {
        ForEach(items.indices, id: \.self) { index in
            MapKeyItem(item: items[index])
        }
    }

    /// The color of a step's lights, as the styles have it (ios/tools/export-style.mjs row 6).
    private static func color(_ step: ChanceStep) -> Token {
        switch step {
        case .some:
            return Token.chanceLo
        case .more:
            return Token.chance
        case .most:
            return Token.chanceInk
        }
    }
}

/// The key: the four statuses, each with its mark and how many schools the map lights in it, on
/// one line where it fits, else on two of two; on a quiet day, one line that says that no school is lit.
struct MapKey: View {
    let key: MapLive.Key

    var body: some View {
        let outline = RoundedRectangle(cornerRadius: CGFloat(MapBands.length(MapBand.keyCorner)), style: RoundedCornerStyle.circular)
        Group {
            if let none = key.none {
                ShownLabel(none)
                    .modifier(MapWordsStyle(size: 13, weight: Font.Weight.semibold, growsWith: Font.TextStyle.footnote))
                    .foregroundStyle(Color.token(.mapInk))
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(minHeight: CGFloat(MapBands.length(MapBand.keyHeight)))
            } else if let chances = key.chances {
                ChanceKeyLines(chances: chances, items: key.items)
            } else {
                statuses
            }
        }
        .padding(.horizontal, CGFloat(MapBands.length(MapBand.keySide)))
        .glassEffect(Glass.regular, in: outline)
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(key.label.text)
    }

    /// The statuses on one line where it fits, else on two of two.
    private var statuses: some View {
        ViewThatFits(in: Axis.Set.horizontal) {
            HStack(spacing: CGFloat(MapBands.length(MapBand.keyGap))) {
                items(key.items.indices)
            }
            .fixedSize()
            .frame(minHeight: CGFloat(MapBands.length(MapBand.keyHeight)))
            Grid(
                alignment: Alignment.leading,
                horizontalSpacing: CGFloat(MapBands.length(MapBand.keyGap)),
                verticalSpacing: CGFloat(MapBands.length(MapBand.keyLineGap))
            ) {
                GridRow {
                    items(0..<2)
                }
                GridRow {
                    items(2..<4)
                }
            }
            .fixedSize()
            .padding(.vertical, CGFloat(MapBands.length(MapBand.pillTwoLinePadding)))
        }
    }

    private func items(_ range: Range<Int>) -> some View {
        ForEach(range.clamped(to: key.items.indices), id: \.self) { index in
            MapKeyItem(item: key.items[index])
        }
    }
}

/// One status of the key.
private struct MapKeyItem: View {
    let item: MapLive.Key.Item

    var body: some View {
        HStack(spacing: CGFloat(MapBands.length(MapBand.keyItemGap))) {
            StatusMark(status: item.status)
                .frame(width: CGFloat(MapBands.length(MapBand.mark)), height: CGFloat(MapBands.length(MapBand.mark)))
                .opacity(item.quiet ? MapBands.quiet : 1)
            ShownLabel(item.name)
                .modifier(MapWordsStyle(size: 13, weight: Font.Weight.semibold, growsWith: Font.TextStyle.footnote))
                .foregroundStyle(Color.token(item.quiet ? Token.mapInk2 : Token.mapInk))
            if let count = item.count {
                ShownLabel(count)
                    .modifier(MapWordsStyle(size: 13, weight: item.quiet ? Font.Weight.semibold : Font.Weight.bold, growsWith: Font.TextStyle.footnote))
                    .foregroundStyle(Color.token(item.quiet ? Token.mapInk2 : MapKeyItem.ink(item.status)))
                    .opacity(item.quiet ? MapBands.quiet : 1)
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// The color of a status's count.
    private static func ink(_ status: StatusKey) -> Token {
        switch status {
        case .closed:
            return Token.closedInk
        case .delayed:
            return Token.delayedInk
        case .remote:
            return Token.remoteInk
        case .earlyDismissal:
            return Token.earlyInk
        }
    }
}

/// A status's mark, as the drawing's script draws it in a box of 12 (d3t/app.js `sClosed`,
/// `sDelayed`, `sRemote`, `sEarly`): a disc, a ring, a diamond, a ring half filled. Hidden from
/// VoiceOver: the status's name stands beside it.
struct StatusMark: View {
    let status: StatusKey

    var body: some View {
        GeometryReader { box in
            let unit = min(box.size.width, box.size.height) / 12
            ZStack {
                switch status {
                case .closed:
                    Circle()
                        .fill(Color.token(.closed))
                        .frame(width: 10 * unit, height: 10 * unit)
                case .delayed:
                    ring(Color.token(.delayed), unit: unit)
                case .remote:
                    Rectangle()
                        .fill(Color.token(.remote))
                        .frame(width: 7.35 * unit, height: 7.35 * unit)
                        .rotationEffect(Angle.degrees(45))
                case .earlyDismissal:
                    ring(Color.token(.early), unit: unit)
                    Circle()
                        .trim(from: 0, to: 0.5)
                        .fill(Color.token(.early))
                        .rotationEffect(Angle.degrees(-90))
                        .frame(width: 8.2 * unit, height: 8.2 * unit)
                }
            }
            .frame(width: box.size.width, height: box.size.height)
        }
        .accessibilityHidden(true)
    }

    private func ring(_ color: Color, unit: CGFloat) -> some View {
        Circle()
            .strokeBorder(color, lineWidth: 1.9 * unit)
            .frame(width: 10.1 * unit, height: 10.1 * unit)
    }
}

/// The menu of the layers button: one of the two maps, ticked, and under a line whether the roads are drawn.
struct MapLayersMenu: View {
    let words: MapControls
    @Binding var layer: MapLayer
    @Binding var hasRoads: Bool

    var body: some View {
        Menu {
            Picker(selection: $layer) {
                ForEach(MapLayer.allCases, id: \.self) { one in
                    ShownLabel(words.layer(one))
                        .tag(one)
                }
            } label: {
                ShownLabel(words.layers)
            }
            .pickerStyle(.inline)
            .labelsHidden()
            Section {
                Toggle(isOn: $hasRoads) {
                    ShownLabel(words.roads)
                }
            }
        } label: {
            MapButtonFace(symbol: SymbolName.layers)
        }
        .menuOrder(.fixed)
        .buttonStyle(.plain)
        .accessibilityLabel(words.layers.text)
    }
}

/// The round buttons: the map's layers, back to the school's own area, or to the whole country with none, and whose map
/// data is drawn.
struct MapButtons: View {
    @Binding var layer: MapLayer
    @Binding var hasRoads: Bool
    /// Whether the map has a school to go back to.
    let hasSchool: Bool
    /// Whether the whole country is in view.
    let country: WholeCountry
    let goHome: () -> Void

    @State private var showsCredit = false

    var body: some View {
        let words: MapControls = hasSchool ? MapControls.standard : MapControls.country
        VStack(spacing: CGFloat(MapBands.length(MapBand.buttonGap))) {
            MapLayersMenu(words: words, layer: $layer, hasRoads: $hasRoads)
            if hasSchool {
                Button(action: goHome) {
                    MapButtonFace(symbol: SymbolName.locate)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(words.locate.text)
            }
            Button {
                showsCredit = true
            } label: {
                MapButtonFace(symbol: SymbolName.credit)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(words.creditButton.text)
            .popover(isPresented: $showsCredit) {
                MapCreditList(credit: words.credit)
                    .presentationCompactAdaptation(.popover)
            }
            if !hasSchool {
                CountryButton(words: words, country: country, goHome: goHome)
            }
        }
    }
}

/// Back to the school from where a hand has moved the map behind a panel (SnowlightCore's MapBack), there only once
/// one has: over the credit at the map's trailing edge, and over the school's callout where that has come to rest there; it
/// stays while the map moves. Laid out over the map, whose leading and top edges are its own.
struct MapBackButton: View {
    let host: MapHost
    @ObservedObject var track: MapTrack
    let place: PanelPlace
    /// Where the map's credit ends, from the window's top, and how wide it may be.
    let creditFoot: CGFloat
    /// The least room over the button: the safe area's top.
    let top: CGFloat

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// How tall the credit is, which grows with the text.
    @State private var creditTall: CGFloat = 0

    init(host: MapHost, place: PanelPlace, creditFoot: CGFloat, top: CGFloat) {
        self.host = host
        self.track = host.track
        self.place = place
        self.creditFoot = creditFoot
        self.top = top
    }

    var body: some View {
        if track.isMoved {
            let side = CGFloat(MapBands.length(MapBand.button))
            let back: MapBack = stands(side: Double(side))
            ZStack(alignment: .bottomTrailing) {
                Color.clear
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
                // The credit again, not seen, for its height.
                MapCreditLines()
                    .frame(maxWidth: CGFloat(place.creditRoom), alignment: .trailing)
                    .fixedSize(horizontal: false, vertical: true)
                    .onGeometryChange(for: CGFloat.self) { lines in
                        lines.size.height
                    } action: { tall in
                        creditTall = tall
                    }
                    .hidden()
                Button {
                    host.goBack()
                } label: {
                    MapButtonFace(symbol: SymbolName.locate)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(MapControls.behind.locate.text)
                // No padding: VoiceOver would take that for the button too, and a test taps its middle.
                .offset(y: -max(0, creditFoot - CGFloat(back.foot)))
                .animation(reduceMotion ? nil : Animation.easeOut(duration: 0.2), value: back.isAside)
            }
            .frame(width: CGFloat(place.calloutTo), height: max(0, creditFoot))
            // Without this the card it lies in gives its one button the whole room as its frame.
            .accessibilityElement(children: .contain)
        }
    }

    private func stands(side: Double) -> MapBack {
        MapBack(
            rest: Double(creditFoot - creditTall) - MapBands.length(MapBand.buttonGap),
            top: Double(top),
            leading: place.calloutTo - side,
            marker: track.marker
        )
    }
}

/// Back to the whole country, on a map with no school. While all of it is in view there is nothing to go back
/// to and no button. It stands under the credit's, so none is missed there and none moves, and its place stays. The one view that hears of
/// it, so the map's page is not made again.
struct CountryButton: View {
    let words: MapControls
    @ObservedObject var country: WholeCountry
    let goHome: () -> Void

    var body: some View {
        let side = CGFloat(MapBands.length(MapBand.button))
        if country.isInView {
            Color.clear
                .frame(width: side, height: side)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        } else {
            Button(action: goHome) {
                MapButtonFace(symbol: SymbolName.country)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(words.locate.text)
        }
    }
}

/// A round button's face: its glyph in a round of the system's glass.
struct MapButtonFace: View {
    let symbol: SymbolName

    var body: some View {
        let side = CGFloat(MapBands.length(MapBand.button))
        let glyph = CGFloat(MapBands.length(MapBand.buttonGlyph))
        symbol.image
            .resizable()
            .scaledToFit()
            .frame(width: glyph, height: glyph)
            .foregroundStyle(Color.token(.mapInk))
            .frame(width: side, height: side)
            .contentShape(Circle())
            .glassEffect(Glass.regular.interactive(), in: Circle())
    }
}

/// Whose streets are drawn behind a page's panel, in sight with no tap: the two names the owners of the
/// street map ask for (README, "The map behind My School"), one under the other or on one line. It takes no
/// touch: a tap there is the page's, and the links are behind the Map tab's credit button.
struct MapCreditLines: View {
    var onOneLine: Bool = false

    var body: some View {
        let credit: MapCredit = MapControls.standard.credit
        Group {
            if onOneLine {
                HStack(spacing: 4) {
                    line(credit.openMapTiles)
                    line(credit.openStreetMap)
                }
            } else {
                VStack(alignment: .trailing, spacing: 0) {
                    line(credit.openMapTiles)
                    line(credit.openStreetMap)
                }
            }
        }
        .padding(.horizontal, 4)
        .padding(.vertical, 2)
        .background(Color.token(.mapBg).opacity(0.8), in: RoundedRectangle(cornerRadius: 5))
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .allowsHitTesting(false)
        .accessibilityElement(children: .combine)
    }

    private func line(_ words: ShownText) -> some View {
        ShownLabel(words)
            .modifier(MapWordsStyle(size: 10, weight: .medium, growsWith: .caption2))
            .minimumScaleFactor(0.65)
            .foregroundStyle(Color.token(.mapInk))
    }
}

/// Whose map data is drawn, one link a line.
struct MapCreditList: View {
    let credit: MapCredit

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            line(credit.openFreeMap, MapNames.openFreeMap)
            line(credit.openMapTiles, MapNames.openMapTiles)
            line(credit.openStreetMap, MapNames.openStreetMap)
            line(credit.terrain, MapNames.terrain)
        }
        .padding(16)
        .frame(width: 280, alignment: .leading)
        // The popover does not scroll, so its words stop growing where all four still fit a phone.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    @ViewBuilder private func line(_ words: ShownText, _ link: String) -> some View {
        if let address = MapResources.link(link) {
            Link(destination: address) {
                ShownLabel(words)
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.closedInk))
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
