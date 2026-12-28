import Foundation

// A typed name in its plain words, for the search's second question (Screens/SchoolFinder.swift).
// People write "school" after a name the directory writes without it, "hs" for High and "ps121" in
// one word, and the engine asks for every word as it is typed. None of these words is ever shown.

enum PlainWords {
    /// Words that say no more than that a school is meant.
    private static let empty: Set<SearchWord> = Set(SearchText.words("the my school schools"))
    /// Words, and what people write for them, that say which level a school is of.
    private static let levels: Set<SearchWord> = Set(SearchText.words(
        "elementary elem es grade grammar primary middle ms junior jr jhs jh intermediate high hs shs senior sr"
    ))
    /// Levels written short, without the "school" that these stand for in a name.
    private static let writtenOut: [SearchWord: SearchWord] = [
        SearchText.word("hs"): SearchText.word("high"),
        SearchText.word("ms"): SearchText.word("middle"),
        SearchText.word("es"): SearchText.word("elementary"),
    ]

    /// The words of a text or a name without the empty ones, the short levels written out, and a
    /// number written onto its letters apart from them ("ps121"), the two still one entry.
    static func of(_ words: [SearchWord]) -> [[SearchWord]] {
        return words.map { word in
            apart(word).map { writtenOut[$0] ?? $0 }
        }.filter { !$0.allSatisfy(empty.contains) }
    }

    /// Whether an entry says only which level a school is of.
    static func isLevel(_ entry: [SearchWord]) -> Bool {
        return entry.allSatisfy(levels.contains)
    }

    /// One to three letters with a number of up to four digits written onto them, as two words.
    private static func apart(_ word: SearchWord) -> [SearchWord] {
        let letters = word.prefix { $0 >= 0x61 && $0 <= 0x7A }
        let digits = Array(word[letters.count...])
        guard (1...3).contains(letters.count), (1...4).contains(digits.count), SearchText.isNumeric(digits) else {
            return [word]
        }
        return [Array(letters), digits]
    }
}
