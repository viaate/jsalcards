// The forecast of a posted status's own day, as the Closed screen's renders have the weather beside the big
// word: a sign and the amount on one line, "5 to 8 in", and what it is under it, "Snow forecast". It is what
// was forecast for that day: its snow, else its ice, else how cold it feels, "19°" and "Feels like at 7 AM"
// (SnowlightCore's Words/DayWeatherLines.swift says which it is, and when there is none).
//
// Beside the word both lines end at the column's edge. Under the day, where the word leaves no room for
// them, they begin at its start, on one line where they fit on one (MySchool/StatusBlock.swift).
//
// For a status of today it is what is outside the school now, where that is known, "28°" and "Snow in Sampleton"
// (SnowlightCore's Words/OutsideLines.swift), and so it is beside a day with nothing posted (`LineBesideNow`, below)
// and at the end of a saved school's row (Schools/SavedDaysList.swift). Where a town leaves too little room beside the
// word, the title is the short one, "Snow outside", before the weather goes under the day.
//
// VoiceOver reads the amount in words, "5 to 8 inches" or "19 degrees", then its title.

import SnowlightCore
import SwiftUI

struct WeatherBlock: View {
    let weather: MySchoolModel.Weather
    /// Whether it stands beside the big word.
    let isBeside: Bool
    /// Whether its title is the short one.
    let isShort: Bool
    /// The sign's side: 29 at the standard size, growing with the amount.
    @ScaledMetric private var sign: CGFloat

    init(weather: MySchoolModel.Weather, isBeside: Bool, isShort: Bool = false) {
        self.weather = weather
        self.isBeside = isBeside
        self.isShort = isShort
        _sign = ScaledMetric(wrappedValue: CGFloat(ClosedBands.weatherSign), relativeTo: TypeStyle.weatherValue.growsWith)
    }

    var body: some View {
        if isBeside {
            VStack(alignment: .trailing, spacing: CGFloat(ClosedBands.weatherTitleGap)) {
                amount
                title
            }
        } else {
            ViewThatFits(in: Axis.Set.horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: CGFloat(ClosedBands.weatherSignGap)) {
                    amount
                    title
                }
                VStack(alignment: .leading, spacing: CGFloat(ClosedBands.weatherTitleGap)) {
                    amount
                    title
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private var amount: some View {
        HStack(alignment: .center, spacing: CGFloat(ClosedBands.weatherSignGap)) {
            weather.symbol.image
                .resizable()
                .scaledToFit()
                .frame(width: weather.signWidth(sign), height: sign)
                .accessibilityHidden(true)
            ShownLabel(weather.value)
                .typeStyle(.weatherValue)
                .fixedSize()
                .accessibilityLabel(weather.spoken.text)
        }
        .foregroundStyle(Color.token(.ink))
    }

    private var title: some View {
        ShownLabel(isShort ? weather.short ?? weather.title : weather.title)
            .typeStyle(.panelLine)
            .foregroundStyle(Color.token(.ink2))
            // VoiceOver has room for the town.
            .accessibilityLabel(weather.title.text)
    }
}

extension MySchoolModel.Weather {
    /// How wide its sign is in a place `side` high: a thermometer is as wide as it is drawn, so that it stands as near
    /// its number as the cloud does.
    func signWidth(_ side: CGFloat) -> CGFloat? {
        kind == .mild ? nil : side
    }

    /// Its sign.
    var symbol: SymbolName {
        switch kind {
        case .snow:
            return SymbolName.snowCloud
        case .ice:
            return SymbolName.ice
        case .cold:
            return SymbolName.cold
        case .mild:
            return SymbolName.thermometer
        }
    }
}

/// A line in the page title's type with what is outside now at its right, for a day with nothing posted
/// (MySchool/NothingBlock.swift) and another posted day (MySchool/OtherDayBlock.swift). The line goes on two lines at
/// most beside it; where that is not enough, for either title, the weather goes under what follows the line.
struct LineBesideNow<Line: View, Under: View>: View {
    let weather: MySchoolModel.Weather?
    @ViewBuilder let line: Line
    /// What stands under the line, at the column's whole width.
    @ViewBuilder let under: Under

    var body: some View {
        if let seen = weather {
            ViewThatFits(in: Axis.Set.horizontal) {
                beside(seen, isShort: false)
                if seen.short != nil {
                    beside(seen, isShort: true)
                }
                VStack(alignment: .leading, spacing: 0) {
                    line
                    under
                    WeatherBlock(weather: seen, isBeside: false)
                        .padding(.top, CGFloat(Bands.length(Band.dayGap)))
                }
            }
        } else {
            line
            under
        }
    }

    private func beside(_ seen: MySchoolModel.Weather, isShort: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            LineAndNow(room: CGFloat(ClosedBands.weatherRoom)) {
                line
                WeatherBlock(weather: seen, isBeside: true, isShort: isShort)
                    .fixedSize()
            }
            VStack(alignment: .leading, spacing: 0) {
                under
            }
            .frame(minWidth: 0, idealWidth: 0, maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// Lays out a line and what stands at the column's end beside it, their middles level. Asked how wide it would be, it
/// says the least width at which the line takes two lines.
private struct LineAndNow: Layout {
    /// The least room between the two.
    let room: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard subviews.count == 2 else {
            return CGSize.zero
        }
        let end = subviews[1].sizeThatFits(ProposedViewSize.unspecified)
        let width = proposal.width ?? narrowest(subviews[0]) + room + end.width
        let line = subviews[0].sizeThatFits(ProposedViewSize(width: max(0, width - room - end.width), height: nil))
        return CGSize(width: width, height: max(line.height, end.height))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard subviews.count == 2 else {
            return
        }
        let end = subviews[1].sizeThatFits(ProposedViewSize.unspecified)
        subviews[0].place(
            at: CGPoint(x: bounds.minX, y: bounds.midY),
            anchor: UnitPoint.leading,
            proposal: ProposedViewSize(width: max(0, bounds.width - room - end.width), height: nil)
        )
        subviews[1].place(
            at: CGPoint(x: bounds.maxX, y: bounds.midY),
            anchor: UnitPoint.trailing,
            proposal: ProposedViewSize(end)
        )
    }

    /// The least width, to a point, at which the line is no taller than two of its lines.
    private func narrowest(_ line: LayoutSubview) -> CGFloat {
        let whole = line.sizeThatFits(ProposedViewSize.unspecified)
        var narrow: CGFloat = 0
        var wide: CGFloat = whole.width.rounded(.up)
        while wide - narrow > 1 {
            let middle = (narrow + wide) / 2
            if line.sizeThatFits(ProposedViewSize(width: middle, height: nil)).height <= whole.height * 2 + 1 {
                wide = middle
            } else {
                narrow = middle
            }
        }
        return wide
    }
}
