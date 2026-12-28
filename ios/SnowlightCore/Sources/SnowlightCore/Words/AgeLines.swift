// The words of the one question about a person's age (Screens/AgeQuestion.swift), and the years it offers.
//
// Not public: no code outside SnowlightCore can name this table.

enum AgeLines {
    /// A year as it is written: "2009".
    static func year(_ number: Int64) -> ShownText {
        return ShownText("\(number)")
    }
}
