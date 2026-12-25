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
//   above the number's, "Chance of no school" and, where the site gives one, the late start. (The
//   approved card's "Why", its reason and its night wait for their own pages.)
//   At the accessibility text sizes, which no draft draws, the words go under the number, so none
//   is broken in the narrow room beside it (LEAD-RULINGS R24).
// - A line a day under the school's name where the chance leads (D4c:
//   d4c-evening-after-closed-light.html): the shape, 9 across, and 6 beside it the site's line,
//   semibold in the status's ink, and what the site says of it in `ink2` after a dot.
//
// VoiceOver reads each as one element; the chance's number and sign as "41%", the site's own
// reading. Every word is the model's (MySchoolModel's DayCard, ChanceCard and DayBand).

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

    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: CGFloat(Bands.length(Band.keyGap))) {
                ChancePie(fraction: chance.fraction)
                    .frame(width: CGFloat(Bands.length(Band.keyMark)), height: CGFloat(Bands.length(Band.keyMark)))
                CardKey(word: card.weekday)
            }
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
        }
        .modifier(PanelCard())
    }

    /// The words of the number: the line, and the late start under it.
    private var says: some View {
        VStack(alignment: .leading, spacing: 0) {
            ShownLabel(card.line)
                .typeStyle(.cardLine)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
            if let delay = chance.delay {
                ShownLabel(delay)
                    .typeStyle(.cardNote)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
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

/// A card's key, drawn in capitals and read as the word is written (as SeasonCard's).
private struct CardKey: View {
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
