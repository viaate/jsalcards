// What VoiceOver reads where the drawn words are short for the eye: "6 to 9 in" is read as "6 to 9
// inches", and "4h 46m" as "4 hours 46 minutes", and a chance is read with what it is a chance of. The
// words are the site's own (ChanceWords, SiteFormat, SiteWords) and the app's (AppWords).
//
// Not public but for what a view reads: no code outside SnowlightCore can make a word here.

extension ShownText {
    /// The same amount or time with its units in whole words, for VoiceOver. For the short amounts and
    /// times of the chance alone: in a sentence, "in" after a number can be another word.
    public var aloud: ShownText {
        let words = loose.drawnString.split(separator: " ").map { String($0) }
        var said: [String] = []
        for (at, word) in words.enumerated() {
            if word == "in", at > 0, Double(words[at - 1]) != nil {
                said.append(ChanceWords.inchWord(words[at - 1]))
            } else if let time = SpokenWords.time(word) {
                said.append(time)
            } else {
                said.append(word)
            }
        }
        return ShownText(said.joined(separator: " "))
    }
}

enum SpokenWords {
    /// "4 hours" for "4h", "1 minute" for "1m"; nil for any other word.
    static func time(_ word: String) -> String? {
        guard let unit = word.last, let count = Int(word.dropLast()), count >= 0 else {
            return nil
        }
        if unit == "h" {
            return try? SiteFormat.durationNoun(count * 60)
        }
        if unit == "m" {
            return try? SiteFormat.durationNoun(count)
        }
        return nil
    }

    /// "62% chance of no school Tuesday": the number, `spoken`, with what it is a chance of, for the day
    /// (YYYY-MM-DD). The number alone for a text that is no day.
    static func chance(_ spoken: ShownText, day: String) -> ShownText {
        guard let weekday = try? SiteFormat.weekday(day) else {
            return spoken
        }
        let pieces = [spoken, AppWords.callItChance, weekday]
        return ShownText(pieces.map { $0.drawnString }.joined(separator: AppWords.space.drawnString))
    }

    /// "Closed today", "Closed tomorrow" (`copy.statusLine.<status>`).
    static func status(_ status: StatusKey, isTomorrow: Bool) -> ShownText {
        let line: StatusLineWords
        switch status {
        case .closed:
            line = SiteWords.statusLineClosed
        case .delayed:
            line = SiteWords.statusLineDelayed
        case .remote:
            line = SiteWords.statusLineRemote
        case .earlyDismissal:
            line = SiteWords.statusLineEarlyDismissal
        }
        return isTomorrow ? line.tomorrow : line.today
    }
}
