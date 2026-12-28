// The other days on My School's panel (route step 12), as sheet D draws them; the owner approved
// each (LEAD-RULINGS R28). They are the approved closed page's own card and texts (approved draft
// 3: myschool-closed-light.html:36-48) and its saved-school line (map-light.html:31-33):
//
// - A card a day under the big status (D4a, D4b: d4a-today-and-tomorrow-light.html,
//   d4b-later-day-light.html): the status's shape, 13 across, and 6 beside it the weekday, the
//   card's key, in capitals in `ink3`; 6 below, the site's line, semibold in `ink`; and under it,
//   in `ink2`, what the site says of it, a line each: the late start or early dismissal, the note,
//   the details.
// - The card of tomorrow's chance (D1c: d1c-closed-with-chance-card-light.html): the chance's pie
//   and the weekday; then the number, 44 points, and its sign, and 12 beside them, their foot 3
//   above the number's, "Chance of no school", under it the one thing to say of why, and, where the
//   site gives one, the late start. At the key's end stands "Why 41%", which opens the page the leading
//   chance's opens, and 12 under the words the night in bars, while the site shows its chart
//   (MySchool/CardNightChart.swift; both as the Closed screen's renders draw them).
//   At the accessibility text sizes, which no draft draws, the words go under the number, so none
//   is broken in the narrow room beside it (LEAD-RULINGS R24), and Why under the words.
// - In that card's place, where the file holds no school day ahead (a Friday, the days before a break):
//   the clock and "Chance of no school" as the key, and the site's own line of when the next one shows.
// - A line a day under the school's name where the chance leads (D4c:
//   d4c-evening-after-closed-light.html): the shape, 9 across, and 6 beside it the site's line,
//   semibold in the status's ink, and what the site says of it in `ink2` after a dot.
//
// VoiceOver reads each as one element; the chance's number and sign as "41%", the site's own
// reading, and Why, a button, as one of its own after the card. Every word is the model's
// (MySchoolModel's DayCard, ChanceCard, WaitCard and DayBand).

import SnowlightCore
import SwiftUI

/// Another posted day's card.
struct OtherDayCard: View {
    let card: MySchoolModel.DayCard

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: CGFloat(Bands.length(Band.keyGap))) {
                StatusShape(status: card.status, side: CGFloat(Bands.length(Band.keyMark)))
                CardKey(word: card.weekday)
            }
            ShownLabel(card.line)
                .typeStyle(.cardLine)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, CGFloat(Bands.length(Band.cardLineGap)))
            ForEach(under.indices, id: \.self) { index in
                ShownLabel(under[index])
                    .typeStyle(.cardNote)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .modifier(PanelCard())
    }

    /// What the site says under its line, in its order.
    private var under: [ShownText] {
        let parts: [ShownText?] = [card.fact, card.note, card.details]
        return parts.compactMap { part in part }
    }
}

/// The card of a chance that does not lead.
struct OtherChanceCard: View {
    let card: MySchoolModel.ChanceCard
    let chance: MySchoolModel.Chance
    /// Asks for the chance's Why page.
    let openWhy: () -> Void

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            told
            if let why = chance.details?.why, textSize.isAccessibilitySize {
                WhyLink(why: why, open: openWhy)
                    .padding(.top, CGFloat(ClosedBands.nightGap))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // Over the words and not among them: they are one element, and it is a button.
        .overlay(alignment: Alignment(horizontal: HorizontalAlignment.trailing, vertical: VerticalAlignment.cardKey)) {
            if let why = chance.details?.why, !textSize.isAccessibilitySize {
                WhyLink(why: why, open: openWhy)
                    .alignmentGuide(VerticalAlignment.cardKey) { link in link[VerticalAlignment.center] }
            }
        }
        .modifier(PanelCard(joins: false))
    }

    /// All the card says, read as one.
    private var told: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: CGFloat(Bands.length(Band.keyGap))) {
                ChancePie(fraction: chance.fraction)
                    .frame(width: CGFloat(Bands.length(Band.keyMark)), height: CGFloat(Bands.length(Band.keyMark)))
                CardKey(word: card.weekday)
            }
            .alignmentGuide(VerticalAlignment.cardKey) { row in row[VerticalAlignment.center] }
            if textSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 0) {
                    number
                    says
                }
                .padding(.top, CGFloat(Bands.length(Band.cardLineGap)))
            } else {
                HStack(alignment: .bottom, spacing: 0) {
                    number
                    says
                        .padding(.leading, CGFloat(Bands.length(Band.cardTextGap)))
                        .padding(.bottom, CGFloat(Bands.length(Band.cardTextBottom)))
                }
                .padding(.top, CGFloat(Bands.length(Band.cardLineGap)))
            }
            if let night = card.night {
                CardNightChart(night: night)
                    .padding(.top, CGFloat(ClosedBands.nightGap))
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// The words of the number: the line, and under it the reason and the late start.
    private var says: some View {
        VStack(alignment: .leading, spacing: 0) {
            ShownLabel(card.line)
                .typeStyle(.cardLine)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
            ForEach(under.indices, id: \.self) { index in
                ShownLabel(under[index])
                    .typeStyle(.cardNote)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityLabel(under[index].aloud.text)
            }
        }
    }

    private var under: [ShownText] {
        let parts: [ShownText?] = [card.reason, chance.delay]
        return parts.compactMap { part in part }
    }

    /// The number and its sign, read as "41%" (the site's reading), as the leading chance's are.
    private var number: some View {
        HStack(alignment: .top, spacing: 0) {
            ShownLabel(chance.number)
                .typeStyle(.cardNumber)
                .fixedSize()
                .accessibilityLabel(chance.spoken.text)
            ShownLabel(chance.percent)
                .typeStyle(.cardPercent)
                .fixedSize()
                .padding(.top, CGFloat(Bands.length(Band.cardPercentTop)))
                .padding(.leading, CGFloat(Bands.length(Band.cardPercentGap)))
                .accessibilityHidden(true)
        }
        .foregroundStyle(Color.token(.ink))
    }
}

/// When the next chance shows, in the place of its card.
struct WaitingChanceCard: View {
    let card: MySchoolModel.WaitCard

    /// The clock's side, growing with the key beside it.
    @ScaledMetric(relativeTo: .footnote) private var clock = CGFloat(Bands.length(Band.keyMark))

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: CGFloat(Bands.length(Band.keyGap))) {
                GlyphName.clock.decorative
                    .resizable()
                    .frame(width: clock, height: clock)
                    .foregroundStyle(Color.token(.ink3))
                    .accessibilityHidden(true)
                CardKey(word: card.key)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ShownLabel(card.line)
                .typeStyle(.panelLine)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, CGFloat(Bands.length(Band.cardLineGap)))
        }
        .modifier(PanelCard())
    }
}

extension VerticalAlignment {
    /// The middle of a card's first row, its key: what stands at the row's end is laid on it.
    private enum CardKeyRow: AlignmentID {
        static func defaultValue(in context: ViewDimensions) -> CGFloat {
            context[VerticalAlignment.top]
        }
    }

    static let cardKey = VerticalAlignment(CardKeyRow.self)
}

/// A card's key, drawn in capitals and read as the word is written.
struct CardKey: View {
    let word: ShownText

    var body: some View {
        ShownLabel(word)
            .typeStyle(.cardKey)
            .textCase(.uppercase)
            .foregroundStyle(Color.token(.ink3))
            .accessibilityLabel(word.text)
    }
}

/// Another posted day's line under the school's name.
struct OtherDayBand: View {
    let band: MySchoolModel.DayBand
    /// The line box of the words' first line, which the shape is centred on.
    @ScaledMetric private var lineBox: CGFloat

    init(band: MySchoolModel.DayBand) {
        self.band = band
        _lineBox = ScaledMetric(wrappedValue: CGFloat(Bands.length(Band.bandLine)), relativeTo: TypeStyle.dayBand.growsWith)
    }

    var body: some View {
        HStack(alignment: .top, spacing: CGFloat(Bands.length(Band.bandGap))) {
            StatusShape(status: band.status, side: CGFloat(Bands.length(Band.bandMark)))
                .frame(height: lineBox)
            words
                .typeStyle(.dayBand)
                .foregroundStyle(Color.token(band.status.inkToken))
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    /// The site's line, and what it says of it, as two runs of one text.
    private var words: Text {
        guard let rest = band.rest else {
            return band.line.text
        }
        return band.line.text + rest.text.fontWeight(.regular).foregroundStyle(Color.token(.ink2))
    }
}
