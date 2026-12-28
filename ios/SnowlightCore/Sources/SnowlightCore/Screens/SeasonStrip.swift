// The season card's strip: this school year day by day, from the first day the season file counts
// to the school's own today, as the approved renders draw it. A short tick is a weekday, a tall
// pin a day the file counts for the school, in its status's color, and today stands at the end.
//
// Every place is a number from 0, the first day, to 1, today, and every calendar day is as wide as
// the next, so the weekends are the gaps between the weeks. The pins are the counted days and
// nothing else: they are as many of each status as the card's words say (Files/SeasonFile.swift).
// The file counts a day once it is over everywhere, so today is no pin. It is a mark of its own, in
// the color of what is posted for it, named "Today". A day that is over and that the file has not
// reached yet has no tick, since what it was is not known.
//
// This file holds no text in quotes: its words are the site's.

/// The strip of days under the season card's counts.
public struct SeasonStrip: Equatable, Sendable {
    /// The weekdays with nothing counted, first to last, each at its place, 0 to 1.
    public let ticks: [Double]
    /// The days counted, first to last.
    public let pins: [Pin]
    /// What is posted for today, for the color of the mark at the strip's end; nil for nothing.
    public let today: StatusKey?
    /// Each first of a month the strip holds, first to last. `months(in:apart:clear:)` says which to draw.
    public let months: [Month]
    /// "Today", under the end.
    public let end: ShownText
    /// How many days the strip is long: one less than it holds.
    let length: Int

    public struct Pin: Equatable, Sendable {
        public let place: Double
        public let status: StatusKey
    }

    public struct Month: Equatable, Sendable {
        /// "Nov", at the first of the month.
        public let name: ShownText
        public let place: Double
    }

    /// The width of a tick in a strip `width` points wide: the drawing's own, and less where a long
    /// school year brings the days closer than it has room for, so that no two ticks touch.
    public func tick(in width: Double) -> Double {
        let day = width / Double(length)
        return min(ClosedBands.stripTick, day * ClosedBands.stripTickShare)
    }

    /// The months to name in a strip `width` points wide: every one, or every second, third and so on
    /// where names would be less than `apart` points from one start to the next, and none that starts
    /// less than `clear` points before the end, where "Today" stands.
    public func months(in width: Double, apart: Double, clear: Double) -> [Month] {
        let free = months.filter { width - $0.place * width >= clear }
        for step in 1...max(1, free.count) {
            let named = free.enumerated().filter { $0.offset % step == 0 }.map { $0.element }
            if zip(named, named.dropFirst()).allSatisfy({ ($1.place - $0.place) * width >= apart }) {
                return named
            }
        }
        return []
    }
}

/// The strip for a school's counted days, or nil where the file has none, where today is not after
/// its first day, and where a day counted is after today.
func seasonStrip(_ marks: [SeasonMark]?, file: SeasonFile, today: String, status: StatusKey?) -> SeasonStrip? {
    guard let counted = marks, let start = siteDayStart(file.since), let end = siteDayStart(today),
          let through = siteDayStart(file.through) else {
        return nil
    }
    let first = floorDivide(start, dayMs)
    let last = floorDivide(end, dayMs)
    guard last > first, counted.allSatisfy({ $0.day <= today }) else {
        return nil
    }
    let place: (Int64) -> Double = { Double($0 - first) / Double(last - first) }
    var pinned: Set<Int64> = []
    var pins: [SeasonStrip.Pin] = []
    for mark in counted {
        guard let at = siteDayStart(mark.day).map({ floorDivide($0, dayMs) }) else {
            return nil
        }
        pinned.insert(at)
        pins.append(SeasonStrip.Pin(place: place(at), status: statusKey(mark.status)))
    }
    var ticks: [Double] = []
    var months: [SeasonStrip.Month] = []
    for day in first..<last {
        let weekday = weekdayIndex(day)
        if weekday != 0, weekday != 6, !pinned.contains(day), day <= floorDivide(through, dayMs) {
            ticks.append(place(day))
        }
        if civilFromDays(day).day == 1, let text = isoDay(day * dayMs), let name = try? SiteFormat.month(text) {
            months.append(SeasonStrip.Month(name: name, place: place(day)))
        }
    }
    return SeasonStrip(ticks: ticks, pins: pins, today: status, months: months, end: SiteWords.daysToday, length: Int(last - first))
}
