import Foundation

// How the site reads what was typed (web/src/search/query.ts), ported: the words to match,
// and the ways to read them where the last ones name a state ("lancaster pa"). Held to the
// site by the golden family search.json (SearchTests).

/// How a word matched, best first (`Tier`).
enum SearchTier: Int, Comparable {
    /// The whole word.
    case exact = 0
    /// The start of a word.
    case prefix = 1
    /// With a typo.
    case fuzzy = 2

    static func < (one: SearchTier, other: SearchTier) -> Bool {
        return one.rawValue < other.rawValue
    }
}

/// One way to read what was typed (`Reading`).
struct SearchReading: Equatable {
    /// Places in ParsedQuery.words of the words matched as text.
    let words: [Int]
    /// The state the reading filters by (SearchStates.all), or nil.
    let state: Int?
    /// The tier the state's words matched at: no match in this reading ranks above it.
    let floor: SearchTier
    /// How many words the text words are with abbreviations spelled out.
    let canon: Int
    /// The state was named in full rather than by its code.
    let named: Bool
}

/// What was typed, read (`ParsedQuery`).
struct ParsedQuery: Equatable {
    /// Each word once, in the order typed.
    let words: [SearchWord]
    /// Every word is a number, as when a ZIP code is typed.
    let numeric: Bool
    /// The plain reading first, then the state readings, best first.
    let readings: [SearchReading]

    /// `MAX_QUERY_CHARS`, in UTF-16 units: more is not read.
    static let mostUnits = 256
    /// `MAX_QUERY_WORDS`: more are not read.
    static let mostWords = 8
    /// `MAX_STATE_READINGS`.
    private static let mostStateReadings = 6
    /// `MAX_STATE_WORDS`: the longest state name, in words.
    static let mostStateWords = 3

    /// A state's place in the list, its code and its name in search words (`STATE_NAMES`).
    private static let stateNames: [(index: Int, code: SearchWord, name: SearchWord)] =
        SearchStates.all.enumerated().map { entry in
            (index: entry.offset, code: SearchText.word(entry.element.code.lowercased()), name: joined(SearchText.tokenize(entry.element.name)))
        }

    /// Words with one space between them.
    static func joined(_ words: [SearchWord]) -> SearchWord {
        return Array(words.joined(separator: [0x20]))
    }

    private struct Span {
        let state: Int
        let tier: SearchTier
        let named: Bool
        let from: Int
    }

    /// The states the last words can name (`statesFor`): a code, a full name, the start of a
    /// name still being typed (`open`), or a name with typos.
    private static func states(for text: SearchWord, words: Int, open: Bool, from: Int) -> [Span] {
        var found: [Span] = []
        let budget = SearchText.typoBudget(text.filter { $0 != 0x20 })
        for state in stateNames {
            if words == 1, text.count == 2, text == state.code {
                found.append(Span(state: state.index, tier: .exact, named: false, from: from))
            } else if text == state.name {
                found.append(Span(state: state.index, tier: .exact, named: true, from: from))
            } else if open, text.count >= 3, state.name.starts(with: text) {
                found.append(Span(state: state.index, tier: .prefix, named: true, from: from))
            } else if budget > 0, text.count >= 4, editDistance(text, state.name) <= budget {
                found.append(Span(state: state.index, tier: .fuzzy, named: true, from: from))
            }
        }
        return found
    }

    /// Whether a unit is one JavaScript's `\w` takes.
    private static func isWordUnit(_ unit: UInt16) -> Bool {
        return (unit >= 0x30 && unit <= 0x39) || (unit >= 0x41 && unit <= 0x5A) || (unit >= 0x61 && unit <= 0x7A) || unit == 0x5F
    }

    /// A ZIP+4 read as its ZIP code (`ZIP_PLUS_FOUR`, /\b(\d{5})-\d{4}\b/g).
    static func withoutPlusFour(_ text: [UInt16]) -> [UInt16] {
        func isDigit(_ at: Int) -> Bool {
            return at < text.count && text[at] >= 0x30 && text[at] <= 0x39
        }
        var out: [UInt16] = []
        var at = 0
        while at < text.count {
            let starts = at == 0 || !isWordUnit(text[at - 1])
            if starts, (0..<5).allSatisfy({ isDigit(at + $0) }), at + 5 < text.count, text[at + 5] == 0x2D,
               (6..<10).allSatisfy({ isDigit(at + $0) }), at + 10 == text.count || !isWordUnit(text[at + 10]) {
                out.append(contentsOf: text[at..<(at + 5)])
                at += 10
            } else {
                out.append(text[at])
                at += 1
            }
        }
        return out
    }

    /// Reads what was typed (`parseQuery`). Nothing, or only marks, gives no word and no
    /// reading.
    init(_ raw: [UInt16]) {
        let text = ParsedQuery.withoutPlusFour(Array(raw.prefix(ParsedQuery.mostUnits)))
        let all = Array(SearchText.tokenize(text).prefix(ParsedQuery.mostWords))
        var distinct: [SearchWord] = []
        /// Each typed word's place in `distinct`.
        var position: [Int] = []
        for word in all {
            if let at = distinct.firstIndex(of: word) {
                position.append(at)
            } else {
                position.append(distinct.count)
                distinct.append(word)
            }
        }
        words = distinct
        guard !all.isEmpty else {
            numeric = false
            readings = []
            return
        }
        numeric = all.allSatisfy { SearchText.isNumeric($0) }

        func reading(leavingOut left: Range<Int>, state: Int?, floor: SearchTier, named: Bool) -> SearchReading {
            var kept: [Int] = []
            var keptWords: [SearchWord] = []
            for at in all.indices where !left.contains(at) {
                keptWords.append(all[at])
                if !kept.contains(position[at]) {
                    kept.append(position[at])
                }
            }
            return SearchReading(words: kept, state: state, floor: floor, canon: SearchText.canonicalLength(keptWords), named: named)
        }

        var found = [reading(leavingOut: 0..<0, state: nil, floor: .exact, named: false)]
        // Input that ends in a separator: the last word is finished (`FINISHED`, /[\s,;.]$/u).
        var open = true
        if let last = text.last {
            open = !(isSiteSpace(last) || last == 0x2C || last == 0x3B || last == 0x2E)
        }
        var spans: [Span] = []
        for length in 1...min(ParsedQuery.mostStateWords, all.count) {
            let from = all.count - length
            let part = ParsedQuery.joined(Array(all[from...]))
            spans.append(contentsOf: ParsedQuery.states(for: part, words: length, open: open, from: from))
        }
        // Best tier first, then the longer span ("new york" before "york"); equals keep their
        // order, as JavaScript's sort does.
        let sorted = spans.enumerated().sorted { one, other in
            if one.element.tier != other.element.tier {
                return one.element.tier < other.element.tier
            }
            if one.element.from != other.element.from {
                return one.element.from < other.element.from
            }
            return one.offset < other.offset
        }.map { $0.element }
        // A code reads as a state only after a word of three characters or more.
        let usable = sorted.filter { span in
            span.named || all[..<span.from].contains { $0.count >= 3 }
        }
        for span in usable.prefix(ParsedQuery.mostStateReadings) {
            found.append(reading(leavingOut: span.from..<all.count, state: span.state, floor: span.tier, named: span.named))
        }
        readings = found
    }
}
