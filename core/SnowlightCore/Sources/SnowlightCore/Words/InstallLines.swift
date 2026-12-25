// When this copy of the app stops opening, in words (lead R39): the line in Settings, and over My
// School in its last two days, "This copy works until Monday, December 28 at 11:19 PM.", with the day
// and the time on the phone's own clock.
//
// The day is the app's day line (AppFormat.dayLine), and the time the site's (SiteFormat.time), or
// 0 to 23 hours where the phone is set to them. No-break spaces hold the date and the time together, "December
// 28 at 11:19 PM.", so neither ever stands alone on a line: a line breaks after the weekday or before it.
//
// Not public: no code outside SnowlightCore can name this table.

enum InstallLines {
    /// The line for a moment on a zone's clock; nil for a clock not known, on which no time is told.
    static func worksUntil(_ at: Int64, zone: String, hours24: Bool) -> ShownText? {
        guard let wall = wallTime(at, zone), let day = try? AppFormat.dayLine(wall.day) else {
            return nil
        }
        let time = hours24 ? clock24(wall.minute) : SiteFormat.clockText(wall.minute / 60, wall.minute % 60)
        let words = day.words
        let held = words.dropFirst() + [AppWords.at, ShownText(time.drawnString + AppWords.callItStop.drawnString)]
        let last = held.map { $0.drawnString }.joined(separator: SiteFormat.noBreakSpace)
        return ShownText(([AppWords.thisCopyWorksUntil] + words.prefix(1)).map { $0.drawnString + AppWords.space.drawnString }.joined() + last)
    }

    /// A time of day as a phone set to 24 hours writes it: "23:19", "00:05".
    private static func clock24(_ minuteOfDay: Int) -> ShownText {
        return ShownText(twoDigits(minuteOfDay / 60) + ":" + twoDigits(minuteOfDay % 60))
    }

    private static func twoDigits(_ number: Int) -> String {
        return number < 10 ? "0\(number)" : "\(number)"
    }
}
