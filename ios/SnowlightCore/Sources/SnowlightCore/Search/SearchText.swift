import Foundation

// The site's text normalization for search (web/src/search/normalize.ts), ported line for
// line: how a name or what was typed becomes words, the abbreviations school names use, and
// the words a typed word also stands for. The index is built by the site's code with the same
// rules and says their version (`SearchText.version`), and SearchFile.swift refuses an index
// of any other. Held to the site by the golden family search.json (SearchTests).
//
// A word is its UTF-16 units, as the site's strings are: positions, lengths and the order of
// the dictionary are all counted in them.

/// A word of a name or of what was typed: UTF-16 units, folded to lower case and to ASCII
/// where the site folds them.
typealias SearchWord = [UInt16]

/// An abbreviation and what it stands for, as words (normalize.ts `AbbreviationRule`). Generic
/// so that the index's reader runs the same rules over word ids.
struct AbbreviationRule<Item: Hashable> {
    let short: [Item]
    let long: [Item]
    /// For an abbreviation that is a word elsewhere: where in a name it stands for its words.
    let place: RulePlace<Item>?
}

/// Where in a name an abbreviation stands for its words (normalize.ts `RulePlace`).
struct RulePlace<Item: Hashable> {
    /// Where the name ends with the abbreviation, or one of these follows it.
    let endsOrBefore: [Item]
    /// Never first in a name, nor after one of these.
    let notAfter: [Item]
}

enum SearchText {
    /// `NORMALIZER_VERSION`: the version of these rules an index must have been built with.
    static let version = 2
    /// `MAX_TOKEN_LENGTH`: the longest word kept, in UTF-16 units; longer runs are cut.
    static let longestWord = 40

    /// The word "and", which "&" stands for.
    static let and: SearchWord = [0x61, 0x6E, 0x64]

    /// A word of this file's tables, or of the tests, as its units.
    static func word(_ text: String) -> SearchWord {
        return Array(text.utf16)
    }

    /// Words written with spaces between them.
    static func words(_ text: String) -> [SearchWord] {
        return text.split(separator: " ").map { word(String($0)) }
    }

    // Splitting ------------------------------------------------------------------------

    /// What an ASCII character does in a text (`ASCII_CLASS`).
    enum Kind {
        /// Splits words.
        case separator
        /// A digit or a small letter.
        case keep
        /// A capital letter.
        case upper
        /// An apostrophe, which joins the letters around it.
        case drop
        case period
        case ampersand
    }

    static func kind(_ ascii: UInt16) -> Kind {
        switch ascii {
        case 0x30...0x39, 0x61...0x7A:
            return .keep
        case 0x41...0x5A:
            return .upper
        case 0x27, 0x60:
            return .drop
        case 0x2E:
            return .period
        case 0x26:
            return .ampersand
        default:
            return .separator
        }
    }

    /// Code points that act as apostrophes (`APOSTROPHES`).
    private static let apostrophes: Set<UInt32> = [0x2018, 0x2019, 0x201B, 0x02BC, 0x02B9, 0x00B4, 0xFF07, 0x2032]

    /// Letters that Unicode's decomposition leaves alone and people type in ASCII
    /// (`SPECIAL_FOLDS`): ß ẞ æ œ ø ł đ ð þ ı ħ ŧ ŋ ĸ ſ.
    private static let specialFolds: [UInt32: String] = [
        0x00DF: "ss",
        0x1E9E: "ss",
        0x00E6: "ae",
        0x0153: "oe",
        0x00F8: "o",
        0x0142: "l",
        0x0111: "d",
        0x00F0: "d",
        0x00FE: "th",
        0x0131: "i",
        0x0127: "h",
        0x0167: "t",
        0x014B: "n",
        0x0138: "k",
        0x017F: "s",
    ]

    /// Whether a scalar is a mark (`\p{M}`).
    private static func isMark(_ scalar: Unicode.Scalar) -> Bool {
        switch scalar.properties.generalCategory {
        case .nonspacingMark, .spacingMark, .enclosingMark:
            return true
        default:
            return false
        }
    }

    /// Whether a scalar is a letter or a digit of any script (`[\p{L}\p{N}]`).
    static func isLetterOrDigit(_ scalar: Unicode.Scalar) -> Bool {
        switch scalar.properties.generalCategory {
        case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter,
             .decimalNumber, .letterNumber, .otherNumber:
            return true
        default:
            return false
        }
    }

    /// How one non-ASCII code point folds (`foldCodePoint`): the characters of words it gives,
    /// nothing where it vanishes (marks, joiners, apostrophes), a space where it splits words.
    private static func folded(_ scalar: Unicode.Scalar) -> String {
        if apostrophes.contains(scalar.value) || isMark(scalar) || scalar.properties.generalCategory == .format {
            return ""
        }
        var out = ""
        let parts = String(Character(scalar)).decomposedStringWithCompatibilityMapping.lowercased()
        for part in parts.unicodeScalars {
            if isMark(part) {
                continue
            }
            if let special = specialFolds[part.value] {
                out += special
            } else if isLetterOrDigit(part) {
                out.unicodeScalars.append(part)
            } else {
                out += " "
            }
        }
        return out.isEmpty ? " " : out
    }

    /// Splits a text into its words, in order, repeats kept (`tokenize`). `spans`, where asked
    /// for, gets for each word its start in the text and then, for each of its characters, the
    /// position just past the character it came from: how a match is carried back to the name.
    static func tokenize(_ text: [UInt16], spans: inout [[Int]]?) -> [SearchWord] {
        var words: [SearchWord] = []
        var word: SearchWord = []
        var map: [Int] = []
        /// Characters of words since the last split or joining period.
        var run = 0
        let wantsSpans = spans != nil

        func finish() {
            if !word.isEmpty {
                if word.count > longestWord {
                    words.append(Array(word.prefix(longestWord)))
                } else {
                    words.append(word)
                }
                if wantsSpans {
                    spans?.append(Array(map.prefix(longestWord + 1)))
                }
            }
            word.removeAll(keepingCapacity: true)
            map.removeAll(keepingCapacity: true)
            run = 0
        }
        func append(_ unit: UInt16, _ start: Int, _ end: Int) {
            if word.isEmpty, wantsSpans {
                map = [start]
            }
            word.append(unit)
            run += 1
            if wantsSpans {
                map.append(end)
            }
        }

        var at = 0
        while at < text.count {
            let unit = text[at]
            if unit < 128 {
                let next = at + 1
                switch kind(unit) {
                case .keep:
                    append(unit, at, next)
                case .upper:
                    append(unit + 32, at, next)
                case .period:
                    if run == 1 {
                        run = 0
                    } else {
                        finish()
                    }
                case .separator:
                    finish()
                case .ampersand:
                    finish()
                    words.append(and)
                    if wantsSpans {
                        spans?.append([at, next, next, next])
                    }
                case .drop:
                    break
                }
                at = next
                continue
            }
            var width = 1
            var code = UInt32(unit)
            if unit >= 0xD800, unit < 0xDC00, at + 1 < text.count, text[at + 1] >= 0xDC00, text[at + 1] < 0xE000 {
                width = 2
                code = 0x10000 + (UInt32(unit) - 0xD800) * 0x400 + (UInt32(text[at + 1]) - 0xDC00)
            }
            // Half a surrogate pair is no letter: it splits words.
            let parts = Unicode.Scalar(code).map { folded($0) } ?? " "
            for scalar in parts.unicodeScalars {
                if scalar.value == 0x20 {
                    finish()
                    continue
                }
                for part in String(Character(scalar)).utf16 {
                    append(part, at, at + width)
                }
            }
            at += width
        }
        finish()
        return words
    }

    /// The words of a text, with no spans.
    static func tokenize(_ text: [UInt16]) -> [SearchWord] {
        var none: [[Int]]?
        return tokenize(text, spans: &none)
    }

    /// The words of a text of the app's own.
    static func tokenize(_ text: String) -> [SearchWord] {
        return tokenize(Array(text.utf16))
    }

    /// Whether a word is all ASCII digits (`isNumericToken`).
    static func isNumeric(_ word: SearchWord) -> Bool {
        return !word.isEmpty && word.allSatisfy { $0 >= 0x30 && $0 <= 0x39 }
    }

    // Abbreviations --------------------------------------------------------------------

    /// `ABBREVIATION_RULES`, in the site's order: names are indexed with both forms.
    private static let abbreviationPairs: [(String, String)] = [
        ("hs", "high school"),
        ("ms", "middle school"),
        ("es", "elementary school"),
        ("jhs", "junior high school"),
        ("shs", "senior high school"),
        ("jshs", "junior senior high school"),
        ("el sch", "elementary school"),
        ("elem", "elementary"),
        ("sch", "school"),
        ("schl", "school"),
        ("ps", "public school"),
        ("is", "intermediate school"),
        ("cs", "charter school"),
        ("st", "saint"),
        ("st", "street"),
        ("ste", "sainte"),
        ("mt", "mount"),
        ("mtn", "mountain"),
        ("ft", "fort"),
        ("pt", "point"),
        ("jr", "junior"),
        ("sr", "senior"),
        ("acad", "academy"),
        ("ctr", "center"),
        ("cntr", "center"),
        ("intermed", "intermediate"),
        ("prep", "preparatory"),
        ("tech", "technical"),
        ("tech", "technology"),
        ("voc", "vocational"),
        ("alt", "alternative"),
        ("comm", "community"),
        ("educ", "education"),
        ("univ", "university"),
        ("hts", "heights"),
        ("twp", "township"),
        ("co", "county"),
        ("cnty", "county"),
        ("dist", "district"),
        ("sd", "school district"),
        ("isd", "independent school district"),
        ("usd", "unified school district"),
        ("cisd", "consolidated independent school district"),
        ("cusd", "community unit school district"),
        ("ccsd", "community consolidated school district"),
        ("pcs", "public charter school"),
        ("jh", "junior high"),
        ("schs", "schools"),
        ("chtr", "charter"),
        ("intrmd", "intermediate"),
        ("int", "intermediate"),
        ("pri", "primary"),
        ("lrng", "learning"),
        ("hgts", "heights"),
    ]

    /// `ABBREVIATIONS`: the pairs, then "El", which is Elementary where a name ends with it or
    /// a school word follows it ("Ross El Sch", "Drums El/MS"), and a word elsewhere.
    static let abbreviations: [AbbreviationRule<SearchWord>] = abbreviationPairs.map { pair in
        AbbreviationRule(short: words(pair.0), long: words(pair.1), place: nil)
    } + [
        AbbreviationRule(
            short: words("el"),
            long: words("elementary"),
            place: RulePlace(
                endsOrBefore: words("sch schl school ms hs jh middle primary"),
                notAfter: words("beth bet")
            )
        ),
    ]

    /// Rules by the first word of their short form (`RULES_BY_FIRST`).
    private static let rulesByFirst: [SearchWord: [AbbreviationRule<SearchWord>]] = {
        var found: [SearchWord: [AbbreviationRule<SearchWord>]] = [:]
        for rule in abbreviations {
            if let first = rule.short.first {
                found[first, default: []].append(rule)
            }
        }
        return found
    }()

    /// Abbreviation rules whose short form starts with a word (`rulesStartingWith`).
    static func rules(startingWith word: SearchWord) -> [AbbreviationRule<SearchWord>] {
        return rulesByFirst[word] ?? []
    }

    /// Whether a rule stands for its words at `at` of the name's words [from, to)
    /// (`ruleHolds`).
    static func holds<Item>(_ rule: AbbreviationRule<Item>, _ words: [Item], from: Int, to: Int, at: Int) -> Bool {
        guard at + rule.short.count <= to else {
            return false
        }
        for (offset, want) in rule.short.enumerated() where words[at + offset] != want {
            return false
        }
        guard let place = rule.place else {
            return true
        }
        if at <= from || place.notAfter.contains(words[at - 1]) {
            return false
        }
        let next = at + rule.short.count
        return next == to || place.endsOrBefore.contains(words[next])
    }

    /// The words a name is indexed under (`expandTokens`): its own, each once, and the full
    /// words of every abbreviation in it.
    static func expanded<Item>(_ words: [Item], from: Int, to: Int, rules: (Item) -> [AbbreviationRule<Item>]) -> [Item] {
        var out: [Item] = []
        for at in from..<to {
            let word = words[at]
            if !out.contains(word) {
                out.append(word)
            }
            for rule in rules(word) where holds(rule, words, from: from, to: to, at: at) {
                for full in rule.long where !out.contains(full) {
                    out.append(full)
                }
            }
        }
        return out
    }

    /// How many words [from, to) are once abbreviations are spelled out, at most 255
    /// (`expandedLength`).
    static func expandedLength<Item>(_ words: [Item], from: Int, to: Int, rules: (Item) -> [AbbreviationRule<Item>]) -> Int {
        var count = 0
        var at = from
        while at < to {
            var step = 1
            var full = 1
            for rule in rules(words[at]) where holds(rule, words, from: from, to: to, at: at) {
                step = rule.short.count
                full = rule.long.count
                break
            }
            count += full
            at += step
        }
        return min(count, 255)
    }

    /// The same count over words (`canonicalLength`).
    static func canonicalLength(_ words: [SearchWord]) -> Int {
        return expandedLength(words, from: 0, to: words.count) { rules(startingWith: $0) }
    }

    // What a typed word also stands for ------------------------------------------------

    /// One word abbreviations and the words they stand for (`QUERY_EXPANSIONS`).
    private static let abbreviatedQueries: [SearchWord: [[SearchWord]]] = {
        var found: [SearchWord: [[SearchWord]]] = [:]
        for rule in abbreviations where rule.short.count == 1 && rule.place == nil {
            found[rule.short[0], default: []].append(rule.long)
        }
        return found
    }()

    /// Spellings of one name people type for each other (`NAME_VARIANTS`).
    private static let variants: [SearchWord: [SearchWord]] = [
        word("ann"): [word("anne")],
        word("anne"): [word("ann")],
    ]

    /// The words a typed word also stands for (`queryExpansions`): an abbreviation's full
    /// words, a name's other spelling, and for such a name with a possessive "s" the name and
    /// its other spelling.
    static func expansions(of typed: SearchWord) -> [[SearchWord]] {
        var out = abbreviatedQueries[typed] ?? []
        for other in variants[typed] ?? [] {
            out.append([other])
        }
        if typed.count >= 4, typed.last == 0x73 {
            let stem = Array(typed.dropLast())
            if let others = variants[stem] {
                out.append([stem])
                for other in others {
                    out.append([other])
                }
            }
        }
        return out
    }

    /// How many typos a typed word may have (`typoBudget`): 1 from 4 characters, 2 from 8,
    /// none below 4 or for a number.
    static func typoBudget(_ word: SearchWord) -> Int {
        if isNumeric(word) {
            return 0
        }
        if word.count >= 8 {
            return 2
        }
        return word.count >= 4 ? 1 : 0
    }
}
