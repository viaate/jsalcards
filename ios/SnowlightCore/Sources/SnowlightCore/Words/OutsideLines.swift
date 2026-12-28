// The weather outside a school, in words: "28°" and "Snow in Sampleton" while snow is seen falling there, else "In
// Sampleton now"; and "19°" and "Bus hour, 7 AM", the temperature forecast for that morning. What is known, and for how
// long it is said, is Files/WeatherFiles.swift's to say.
//
// Snow is said only where it is seen. Where it is not seen nothing is said of it, never that none falls. Where a school's
// town is not in the directory, or leaves no room beside a big word, the short words stand in its place ("Snow outside",
// "Outside now"): which of the two fits is the view's to see.
//
// The degrees are whole and Fahrenheit, as in every forecast of the site.
//
// Not public: no code outside SnowlightCore can name this table.

extension MySchoolModel.Weather {
    /// Its amount in words and what it is, "28 degrees, Snow in Sampleton": for VoiceOver, where only the amount is drawn.
    public var said: ShownText {
        return ShownText(spoken.drawnString + AppWords.dayComma.drawnString + title.drawnString)
    }
}

enum OutsideLines {
    /// What is outside now, for the place beside a word of the day.
    static func now(_ seen: OutsideWeather.Seen, _ record: SchoolRecord) -> MySchoolModel.Weather {
        let short = seen.isSnowing ? AppWords.snowOutside : AppWords.outsideNow
        let long = SchoolLines.townAlone(record).map { town in
            seen.isSnowing ? AppFormat.oneAfterOther([AppWords.snowIn, town]) : AppFormat.oneAfterOther([AppWords.inTown, town, AppWords.now])
        }
        return MySchoolModel.Weather(
            kind: seen.isSnowing ? MySchoolModel.WeatherKind.snow : MySchoolModel.WeatherKind.mild,
            value: ChanceDetailLines.degrees(seen.degrees),
            title: long ?? short,
            short: long == nil ? nil : short,
            spoken: ShownText(ChanceWords.degreesSaid(seen.degrees))
        )
    }

    /// The day's own snow or ice in a line, where what is outside now has the amount's place: "5 to 8 in of snow forecast
    /// today." Nil where the day's forecast is of neither: how cold it feels is not said beside the temperature.
    static func forecast(_ day: MySchoolModel.Weather?) -> ShownText? {
        guard let found = day else {
            return nil
        }
        switch found.kind {
        case .snow:
            return AppFormat.oneAfterOther([found.value, AppWords.ofSnowForecastToday])
        case .ice:
            return AppFormat.oneAfterOther([found.value, AppWords.ofIceForecastToday])
        case .cold, .mild:
            return nil
        }
    }

    /// The temperature at the bus hour beside a chance: `seven` is "7 AM", as the night's chart writes it.
    static func busHour(_ degrees: Int, seven: String, snows: Bool) -> ChanceDetails.BusHour {
        return ChanceDetails.BusHour(
            value: ChanceDetailLines.degrees(degrees),
            title: ShownText(AppWords.busHour.drawnString + AppWords.dayComma.drawnString + seven),
            spoken: ShownText(ChanceWords.degreesSaid(degrees)),
            snows: snows
        )
    }
}
