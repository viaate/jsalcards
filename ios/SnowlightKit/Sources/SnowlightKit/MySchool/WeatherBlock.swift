// The forecast of a posted status's own day, as the Closed screen's renders have the weather beside the big
// word: a sign and the amount on one line, "5 to 8 in", and what it is under it, "Snow forecast". It is what
// was forecast for that day: its snow, else its ice, else how cold it feels, "19°" and "Feels like at 7 AM"
// (SnowlightCore's Words/DayWeatherLines.swift says which it is, and when there is none).
//
// Beside the word both lines end at the column's edge. Under the day, where the word leaves no room for
// them, they begin at its start, on one line where they fit on one (MySchool/StatusBlock.swift).
//
// VoiceOver reads the amount in words, "5 to 8 inches" or "19 degrees", then its title.

import SnowlightCore
import SwiftUI

struct WeatherBlock: View {
    let weather: MySchoolModel.Weather
    /// Whether it stands beside the big word.
    let isBeside: Bool
    /// The sign's side: 29 at the standard size, growing with the amount.
    @ScaledMetric private var sign: CGFloat

    init(weather: MySchoolModel.Weather, isBeside: Bool) {
        self.weather = weather
        self.isBeside = isBeside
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
            symbol.image
                .resizable()
                .scaledToFit()
                .frame(width: sign, height: sign)
                .accessibilityHidden(true)
            ShownLabel(weather.value)
                .typeStyle(.weatherValue)
                .fixedSize()
                .accessibilityLabel(weather.spoken.text)
        }
        .foregroundStyle(Color.token(.ink))
    }

    private var title: some View {
        ShownLabel(weather.title)
            .typeStyle(.panelLine)
            .foregroundStyle(Color.token(.ink2))
    }

    private var symbol: SymbolName {
        switch weather.kind {
        case .snow:
            return SymbolName.snowCloud
        case .ice:
            return SymbolName.ice
        case .cold:
            return SymbolName.cold
        }
    }
}
