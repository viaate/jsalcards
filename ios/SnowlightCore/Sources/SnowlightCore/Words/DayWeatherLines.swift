// The weather beside a posted status: what the predictions file forecast for the status's own day,
// as an amount and the words under it, "5 to 8 in" and "Snow forecast". No file the app reads has a
// temperature, so none is said.
//
// Each amount is one the site itself says of that day in its chance section, read by the same
// reader (Files/ChanceDetailFile.swift):
// - the snow, the range that holds the forecast of every deciding school of the district through
//   18:00 UTC on the day (docs/predict.md): its low end is rounded down to a whole inch and its high
//   end up, so the range stays true; a day whose high end is under 1 inch has no snow to say;
// - else the ice, with the file's own amount;
// - else how cold it feels at the bus stop, under the site's own title for it.
// The first that holds is said. A day the file has no forecast of, a file that is old or for
// another edition of the directory (`schoolOutlook`), and a day with none of the three say nothing.
//
// Not public: no code outside SnowlightCore can name this table.

enum DayWeatherLines {
    /// The weather of `day`, YYYY-MM-DD, for the input's school. `outlook` is the school's own, nil
    /// where the predictions file does not speak for now.
    static func weather(_ day: String, outlook: Outlook?, input: MySchoolInput) -> MySchoolModel.Weather? {
        guard let found = outlook, let file = input.predictions else {
            return nil
        }
        let holds = [found.today, found.tomorrow].contains { one in
            if case .some(.forecast(let forecast)) = one {
                return forecast.day == day
            }
            return false
        }
        guard holds, let detail = ChanceDetailLines.detail(day, zone: found.timeZone, input: input, file: file) else {
            return nil
        }
        return weather(detail)
    }

    /// The same from a forecast already read.
    static func weather(_ detail: ForecastDetail) -> MySchoolModel.Weather? {
        let reasons = detail.why?.reasons.map { $0.reason } ?? []
        for reason in reasons {
            if case .snowTotal(let low, let high, _, _, _) = reason, let least = low, let most = high, most >= 1 {
                let from = least.rounded(.down)
                let to = most.rounded(.up)
                return MySchoolModel.Weather(
                    kind: MySchoolModel.WeatherKind.snow,
                    value: ShownText(ChanceWords.inches(from, to)),
                    title: AppWords.snowForecast,
                    spoken: ShownText(ChanceWords.inchWords(from, to))
                )
            }
        }
        for reason in reasons {
            if case .ice(let inches, _) = reason, let amount = inches, amount > 0 {
                return MySchoolModel.Weather(
                    kind: MySchoolModel.WeatherKind.ice,
                    value: ShownText(ChanceWords.inches(amount, amount)),
                    title: AppWords.iceForecast,
                    spoken: ShownText(ChanceWords.inchWords(amount, amount))
                )
            }
        }
        guard let cold = ChanceDetailLines.cold(detail) else {
            return nil
        }
        return MySchoolModel.Weather(kind: MySchoolModel.WeatherKind.cold, value: cold.value, title: cold.title, spoken: cold.spoken)
    }
}
