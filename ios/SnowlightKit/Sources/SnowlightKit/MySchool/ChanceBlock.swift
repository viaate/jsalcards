// The chance on My School's panel, where it leads (route step 6; R36, lane CHANCE): approved
// draft 3's "My School, chance" (premium/d3t/myschool-chance-light.html, "HC"), as far as the
// site has the facts today. Sheet D's D1 and D1b (approved, LEAD-RULINGS R28) are the same page
// with less on it.
//
// Top to bottom:
// - the badge, "High chance" with the chance's pie, from 50% (HC:53). Under 50% there is none and
//   no row kept for one, so a calm day's number sits close under the name;
// - the number and its sign (HC:16-17), and beside them how cold it feels at the bus stop, where
//   the chance's own sum states it (HC:18-21), or else the temperature forecast for the bus hour, "19°" and
//   "Bus hour, 7 AM": never both. Where the two do not fit side by side (the largest text sizes) the cold goes under;
// - the chance's line and, where the site gives one, the chance of a late start (D1B:67);
// - "Not posted yet · Live · 5:50 AM" (lead R39: D6's update line, moved up from the page's foot to
//   where a small phone shows it at once), or the update line alone where the first is not known;
// - "How cooked are you", above all that explains the chance (HabitCard.swift);
// - "Text a live update", in the form of the app that can (Text/TextUpdate.swift);
// - the line with "Why 64%" at its end (HC:63): "Snow forecast in 4h 46m" while the night's
//   snow is ahead, else what the chance was at the run before, else Why alone, leading;
// - the night's chart (ChanceChart.swift) and the rows (ChanceRow).
//
// A calm day has the number, its line, Why and one row; nothing is drawn for what is not there.
//
// Why opens the Why page (WhyPage.swift): My School's screen shows it, over the whole screen or, on
// the open iPhone Duo, inside the panel that floats over the map.
//
// VoiceOver reads the line under the chance as an element of its own, and the hero as one element, "62% chance of no school Tuesday" (`Chance.said`)
// in place of the number, its sign and the line under them, which stand apart when read one by one; then the line, Why, the chart in
// the site's own sentence, and each row as one. Every word is the model's (MySchoolModel.Chance,
// ChanceDetails), every length a band of SnowlightCore's Bands.swift and ChanceBands.swift.

import SnowlightCore
import SwiftUI

struct ChanceBlock: View {
    let chance: MySchoolModel.Chance
    /// "Not posted yet · Live · 5:50 AM", or the update line alone; nil for neither.
    let freshness: ShownText?
    /// "How cooked are you" (MySchool/HabitCard.swift); nil where it is not known.
    var habit: HabitBlock?
    /// The live update that can be texted of it (Text/TextUpdate.swift); nil for none.
    var text: LiveText?
    /// Called when "Why 64%" is tapped.
    let openWhy: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            hero
            if let line = freshness {
                ShownLabel(line)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(chance.delay == nil ? Bands.length(Band.delayGap) : ChanceBands.freshnessGap))
            }
            if let block = habit {
                HabitCard(habit: block)
                    .padding(.top, CGFloat(HabitBands.gap))
            }
            if TextUpdateButton.isOffered(text) {
                TextUpdateButton(text: text)
                    .padding(.top, CGFloat(Bands.length(Band.cardGap)))
            }
            if let details = chance.details {
                status(details)
                if let night = details.night {
                    ChanceChart(night: night)
                        .padding(.top, CGFloat(ChanceBands.chartGap))
                }
                if !details.rows.isEmpty {
                    rows(details.rows)
                }
            }
        }
    }

    // The hero ------------------------------------------------------------------------------

    private var hero: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let cold = beside {
                ViewThatFits(in: Axis.Set.horizontal) {
                    HStack(alignment: .bottom, spacing: 0) {
                        top
                        Spacer(minLength: CGFloat(ChanceBands.coldRoom))
                        coldBlock(cold, alignment: HorizontalAlignment.trailing)
                            .fixedSize()
                            .padding(.bottom, CGFloat(ChanceBands.coldBottom))
                    }
                    VStack(alignment: .leading, spacing: 0) {
                        top
                        coldBlock(cold, alignment: HorizontalAlignment.leading)
                            .padding(.top, CGFloat(Bands.length(Band.chanceLineGap)))
                    }
                }
            } else {
                top
            }
            ShownLabel(chance.meaning)
                .typeStyle(.chanceLine)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, CGFloat(Bands.length(Band.chanceLineGap)))
                // Read with the number.
                .accessibilityHidden(true)
            if let delay = chance.delay {
                ShownLabel(delay)
                    .typeStyle(.panelLine)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, CGFloat(Bands.length(Band.delayGap)))
            }
        }
        .padding(.top, CGFloat(Bands.length(Band.chanceHeroGap)))
        .accessibilityElement(children: .combine)
    }

    /// What stands at the number's right.
    private struct Beside {
        let symbol: SymbolName
        let value: ShownText
        let spoken: ShownText
        let title: ShownText
    }

    /// How cold it feels, where the chance states it, else the bus hour's own temperature; nil for neither.
    private var beside: Beside? {
        if let cold = chance.details?.cold {
            return Beside(symbol: SymbolName.cold, value: cold.value, spoken: cold.spoken, title: cold.title)
        }
        if let bus = chance.details?.busHour {
            return Beside(symbol: bus.snows ? SymbolName.snowCloud : SymbolName.thermometer, value: bus.value, spoken: bus.spoken, title: bus.title)
        }
        return nil
    }

    /// The badge, from 50%, and the number under it.
    private var top: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let badge = chance.details?.badge {
                ChanceBadge(word: badge, fraction: chance.fraction)
                    .frame(minHeight: CGFloat(Bands.length(Band.chancePillRow)))
            }
            HStack(alignment: .top, spacing: 0) {
                // Read with its sign and its line as one, "62% chance of no school Tuesday", as the
                // status word is read as its line (StatusBlock); neither of the two is read again.
                ShownLabel(chance.number)
                    .typeStyle(.chanceNumber)
                    .fixedSize()
                    .accessibilityLabel(chance.said.text)
                ShownLabel(chance.percent)
                    .typeStyle(.chancePercent)
                    .fixedSize()
                    .padding(.top, CGFloat(Bands.length(Band.percentTop)))
                    .padding(.leading, CGFloat(Bands.length(Band.percentGap)))
                    .accessibilityHidden(true)
            }
            .foregroundStyle(Color.token(.ink))
            .padding(.top, CGFloat(Bands.length(Band.chanceNumberGap)))
            .padding(.leading, CGFloat(Bands.length(Band.chanceNumberLeading)))
        }
    }

    /// "−4°" with its drawing, and what it is under it.
    private func coldBlock(_ cold: Beside, alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: CGFloat(ChanceBands.coldCaptionGap)) {
            HStack(alignment: .center, spacing: CGFloat(ChanceBands.badgeGap)) {
                cold.symbol.image
                    .font(.system(size: 22, weight: .semibold))
                    .accessibilityHidden(true)
                ShownLabel(cold.value)
                    .typeStyle(.coldValue)
                    .accessibilityLabel(cold.spoken.text)
            }
            .foregroundStyle(Color.token(.ink))
            ShownLabel(cold.title)
                .typeStyle(.panelLine)
                .foregroundStyle(Color.token(.ink2))
        }
    }

    // The line with Why at its end -----------------------------------------------------------

    @ViewBuilder private func status(_ details: ChanceDetails) -> some View {
        let line: Text? = statusLine(details)
        if line != nil || details.why != nil {
            // Side by side, as drawn; where the two do not fit on one line (the largest text
            // sizes), Why goes under.
            ViewThatFits(in: Axis.Set.horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    if let said = line {
                        quiet(said)
                        Spacer(minLength: CGFloat(ChanceBands.coldRoom))
                    }
                    if let why = details.why {
                        WhyLink(why: why, open: openWhy)
                    }
                }
                VStack(alignment: .leading, spacing: CGFloat(ChanceBands.statusGap)) {
                    if let said = line {
                        quiet(said)
                    }
                    if let why = details.why {
                        WhyLink(why: why, open: openWhy)
                    }
                }
            }
            .padding(.top, CGFloat(ChanceBands.statusGap))
        }
    }

    private func quiet(_ line: Text) -> some View {
        line
            .typeStyle(.panelLine)
            .foregroundStyle(Color.token(.ink2))
            .fixedSize(horizontal: false, vertical: true)
    }

    /// "Snow forecast in 4h 46m", its time in the chance's color, or what the chance was before.
    private func statusLine(_ details: ChanceDetails) -> Text? {
        if let countdown = details.countdown {
            // "4h 46m" is read as "4 hours 46 minutes".
            return countdown.lead.text
                + countdown.time.text.fontWeight(.bold).foregroundStyle(Color.token(.chanceInk))
                .accessibilityLabel(countdown.time.aloud.text)
        }
        return details.moved?.text
    }

    // The rows -------------------------------------------------------------------------------

    private func rows(_ rows: [ChanceDetails.Row]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ChanceRule()
            ForEach(rows.indices, id: \.self) { index in
                if index > 0 {
                    ChanceRule()
                        .padding(.leading, CGFloat(ChanceBands.rowLineStart))
                }
                ChanceRow(row: rows[index])
            }
        }
        .padding(.top, CGFloat(ChanceBands.rowsGap))
    }
}

/// "Why 64%", which opens the Why page: at the end of the line under a chance that leads, and of the key of
/// one in a card (MySchool/DayCards.swift).
struct WhyLink: View {
    let why: ChanceDetails.Why
    let open: () -> Void

    var body: some View {
        Button {
            open()
        } label: {
            Onward(words: why.link)
                .padding(.vertical, CGFloat(ChanceBands.whyReach))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        // The tap reaches past the line's own height; the line keeps its place.
        .padding(.vertical, -CGFloat(ChanceBands.whyReach))
        .fixedSize()
    }
}

/// The words of a way onward and its arrow, in the chance's ink, as the renders draw each.
struct Onward: View {
    let words: ShownText

    var body: some View {
        HStack(alignment: .center, spacing: CGFloat(ChanceBands.whyGap)) {
            words.text
                .fontWeight(.semibold)
                .typeStyle(.panelLine)
            OnwardArrow()
        }
        .foregroundStyle(Color.token(.chanceInk))
    }
}

/// The arrow of what opens a screen.
struct OnwardArrow: View {
    var body: some View {
        SymbolName.onward.image
            .font(.system(size: 12, weight: .bold))
            .foregroundStyle(Color.token(.chanceInk))
            .accessibilityHidden(true)
    }
}

/// The badge of a chance from 50% (CSS:298-301): its pie and its words in capitals, on the
/// chance's tint. VoiceOver reads its words as they are written.
struct ChanceBadge: View {
    let word: ShownText
    let fraction: Double

    var body: some View {
        HStack(alignment: .center, spacing: CGFloat(ChanceBands.badgeGap)) {
            ChancePie(fraction: fraction)
                .frame(width: CGFloat(ChanceBands.badgePie), height: CGFloat(ChanceBands.badgePie))
            ShownLabel(word)
                .typeStyle(.badge)
                .textCase(.uppercase)
                .accessibilityLabel(word.text)
        }
        // It never wraps, so it stops growing where the narrowest phone still has room for it.
        .dynamicTypeSize(...DynamicTypeSize.accessibility3)
        .foregroundStyle(Color.token(.chanceInk))
        .padding(.leading, CGFloat(ChanceBands.badgeLeading))
        .padding(.trailing, CGFloat(ChanceBands.badgeTrailing))
        .frame(minHeight: CGFloat(ChanceBands.badgeHeight))
        .background {
            RoundedRectangle(cornerRadius: CGFloat(ChanceBands.badgeRadius), style: RoundedCornerStyle.circular)
                .fill(Color.token(.chanceTint))
        }
        .fixedSize()
    }
}

/// The draft's hairline (`--line`), half a point high: a drawing only.
struct ChanceRule: View {
    var body: some View {
        Rectangle()
            .fill(Color.token(.line))
            .frame(maxWidth: .infinity)
            .frame(height: CGFloat(ChanceBands.hairline))
            .accessibilityHidden(true)
    }
}

/// A row's words, which wrap where they must, and its value at the row's end, which never does.
/// At the accessibility text sizes the value goes under the words, so neither is broken inside
/// a word.
struct WordsAndValue<Words: View, Value: View>: View {
    private let alignment: VerticalAlignment
    private let words: Words
    private let value: Value

    @Environment(\.dynamicTypeSize) private var textSize

    init(alignment: VerticalAlignment, @ViewBuilder words: () -> Words, @ViewBuilder value: () -> Value) {
        self.alignment = alignment
        self.words = words()
        self.value = value()
    }

    var body: some View {
        if textSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 0) {
                words
                value
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            HStack(alignment: alignment, spacing: CGFloat(ChanceBands.rowRoom)) {
                words
                Spacer(minLength: 0)
                value
                    .fixedSize()
            }
        }
    }
}

/// One row under the chance (CSS:318-325): its drawing, its words, its value at the end.
private struct ChanceRow: View {
    let row: ChanceDetails.Row

    var body: some View {
        HStack(alignment: .center, spacing: CGFloat(ChanceBands.rowGap)) {
            symbol.image
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(row.icon == ChanceDetails.Icon.alert ? Color.token(.alert) : Color.token(.ink))
                .frame(width: CGFloat(ChanceBands.rowIcon))
                .accessibilityHidden(true)
            WordsAndValue(alignment: VerticalAlignment.center) {
                words
            } value: {
                value
            }
        }
        .padding(.vertical, CGFloat(ChanceBands.rowPadding))
        .frame(maxWidth: .infinity, minHeight: CGFloat(ChanceBands.rowHeight), alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 0) {
            ShownLabel(row.title)
                .typeStyle(.counts)
                .foregroundStyle(Color.token(.ink))
                .fixedSize(horizontal: false, vertical: true)
            if let line = row.line {
                ShownLabel(line)
                    .typeStyle(.sub)
                    .foregroundStyle(Color.token(.ink2))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder private var value: some View {
        if let said = row.value {
            said.text
                .fontWeight(.bold)
                .typeStyle(.panelLine)
                .accessibilityLabel(said.aloud.text)
                .foregroundStyle(row.icon == ChanceDetails.Icon.alert ? Color.token(.alertInk) : Color.token(.chanceInk))
        }
    }

    private var symbol: SymbolName {
        switch row.icon {
        case .snow:
            return SymbolName.snow
        case .ice:
            return SymbolName.ice
        case .alert:
            return SymbolName.alert
        case .calm:
            return SymbolName.calm
        case .saidOpen:
            return SymbolName.saidOpen
        }
    }
}
