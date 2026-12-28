import Foundation

// "When were you born?", a month and a year, asked once before alerts or friends are turned on where iOS did not say
// (SnowlightKit's Age/AgeSheet.swift). It starts with neither picked and says nothing of an age, so that nobody is led to
// an answer. What is picked is worked out and let go (State/AgeAnswer.swift).

public struct AgeQuestion: Equatable, Sendable {
    /// A year to pick.
    public struct Year: Equatable, Hashable, Sendable {
        public let number: Int
        public let text: ShownText
    }

    public let title: ShownText
    /// That neither is kept or sent.
    public let note: ShownText
    /// What stands in the two fields until something is picked.
    public let month: ShownText
    public let year: ShownText
    public let go: ShownText
    public let notNow: ShownText
    /// January first.
    public let months: [ShownText]
    /// This year first.
    public let years: [Year]

    /// How many years back it goes.
    static let yearsBack: Int64 = 110

    /// Nil where the clock is no time at all.
    public init?(at now: Int64, zone: Data) {
        guard let parts = AgeAnswer.today(at: now, zone: zone) else {
            return nil
        }
        title = AppWords.ageAsks
        note = AppWords.ageNote
        month = AppWords.ageMonth
        year = AppWords.ageYear
        go = AppWords.ageGo
        notNow = AppWords.notNow
        months = AppWords.months
        years = (0...AgeQuestion.yearsBack).map { back in
            Year(number: Int(parts.year - back), text: AgeLines.year(parts.year - back))
        }
    }
}
