// What the picture of a live update says to somebody without the app (State/SentPlan.swift): which school, which day, what was
// so and when, and that a tap shows it live.
//
// The picture never changes, so the time it was made stands right under the big word, with its weekday where that is another day than
// the one it is about: "Delayed" of an evening before must not read as what is true this morning. For the same reason it has no hour
// a late start begins at, no "tomorrow", and nothing that is still to come.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

public struct SentCard: Equatable, Sendable {
    public let light: Night.Light
    /// How much of the snowflake is lit: a chance never all of it.
    public let level: Double
    /// Beside the app's icon: the school, or the app where no school is known.
    public let name: ShownText
    /// "Tue, Jan 12", over the big thing.
    public let day: ShownText
    /// "41", "Closed".
    public let word: ShownText
    /// "%", after a number.
    public let sign: ShownText?
    /// Under it: "Chance of no school" of a number, and "as of Mon 9:20 PM".
    public let lines: [ShownText]
    /// "Tap to see it live".
    public let button: ShownText
}

extension CardTeller {
    /// The picture of a word; `time` is when it was so.
    func sent(_ word: CardWord, asOf time: ShownText?) -> SentCard {
        func card(_ light: Night.Light, level: Double = 0, _ big: ShownText, sign: ShownText? = nil, _ line: ShownText? = nil) -> SentCard {
            return SentCard(
                light: light, level: light == CardPlan.closing ? 1 : level, name: name ?? SiteWords.appName, day: CardLines.date(link.day), word: big, sign: sign,
                lines: [line, time].compactMap { $0 }, button: AppWords.tapToSeeLive
            )
        }
        switch word.kind {
        case .chance(let value):
            guard let number = try? SiteFormat.chanceNumber(value) else {
                return card(.plain, AppWords.notPosted, AppWords.noClosingOnFile)
            }
            return card(.chance(value), level: min(value, mostOfAChance), number, sign: AppWords.percent, SiteWords.chanceNoSchool)
        case .posted(let row):
            let key = statusKey(row.status)
            return card(.posted(key, isNew: true), CardLines.short(key))
        case .nothing, .waiting:
            let isWeekend = isNoSchoolWeekend(link.day)
            if !isSchoolDay(link.day), let off = NightLines.off(day: link.day, isWeekend: isWeekend) {
                return card(.plain, off.word, isWeekend ? nil : AppWords.mostSchoolsOff)
            }
            return card(.plain, AppWords.notPosted, AppWords.noClosingOnFile)
        }
    }
}
