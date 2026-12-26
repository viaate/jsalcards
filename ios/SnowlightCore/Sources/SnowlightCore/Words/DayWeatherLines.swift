// The weather beside a posted status: what the predictions file forecast for the status's own day,
// as an amount and the words under it, "5 to 8 in" and "Snow forecast".
//
// Each is a value the file has for that day, read by the reader of the chance's own details
// (Files/ChanceDetailFile.swift):
// - the snow, the range that holds the forecast of every deciding school of the district through
//   18:00 UTC on the day (docs/predict.md): its low end is rounded down to a whole inch and its high
//   end up, so the range stays true; a day whose high end is under 1 inch has no snow to say;
// - else the ice, with the file's own amount;
// - else how cold it is forecast to feel at 7 AM on the district's clock (`feels_7am`), which the file
//   gives only for a day a school of the district is closed on (another of its schools may be delayed: it is told too). It is said at 32 degrees or below, where
//   water freezes: the place and its sign are for the cold, so a warmer one is as none;
// - else the wind chill at the bus stop that the day's chance counted, under the site's own title for it.
// The first that holds is said. Where the temperature outside now is known it has this place for a status of today, and the
// snow or the ice goes into the first grey line (Words/OutsideLines.swift). `feels_7am` is said here and nowhere else: no card and no page of the
// chance has it. A day the file has no forecast of, a file that is old or for
// another edition of the directory (`schoolOutlook`), and a day with none of the four say nothing.
//
// Not public: no code outside SnowlightCore can name this table.

enum DayWeatherLines {
    /// The warmest feel that is said, in degrees F: freezing.
    private static let coldFrom = 32
    /// The least snow that is said, in inches.
    private static let leastSnow = 1.0

    /// Whether a day's forecast has snow to say: then the temperature at its bus hour has the snow cloud.
    static func snows(_ detail: ForecastDetail) -> Bool {
        if weather(detail)?.kind == MySchoolModel.WeatherKind.snow {
            return true
        }
        return detail.night.map { $0.high >= leastSnow } ?? false
    }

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
            if case .snowTotal(let low, let high, _, _, _) = reason, let least = low, let most = high, most >= leastSnow {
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
        if let feels = detail.feelsAtSeven, feels <= coldFrom {
            return MySchoolModel.Weather(
                kind: MySchoolModel.WeatherKind.cold,
                value: ChanceDetailLines.degrees(feels),
                title: AppWords.feelsAtSeven,
                spoken: ShownText(ChanceWords.degreesSaid(feels))
            )
        }
        guard let cold = ChanceDetailLines.cold(detail) else {
            return nil
        }
        return MySchoolModel.Weather(kind: MySchoolModel.WeatherKind.cold, value: cold.value, title: cold.title, spoken: cold.spoken)
    }
}
