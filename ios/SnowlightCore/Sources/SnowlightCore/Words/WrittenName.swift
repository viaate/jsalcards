import Foundation

// A school's name as the site shows it (web/src/text/names.ts), ported. The directory writes
// about four in ten names in capitals and shortens many; the site shows them in title case
// with the shortenings spelled out, and adds, drops or moves no word. The files the app reads
// for a school already carry its shown name (S3); the search index carries the written one, so
// a search result needs these rules. `shownRanges` carries a match in the written name over to
// the shown one. The words the rules read by are NameTables.swift's.
//
// The site also knows, from its build, a fix for a few hundred names the directory cut off
// (`NameFix`). The app has no such table: where the fix brings a word the written name has not,
// the index holds the shown name itself and that one is taken; where the fix only drops a cut
// off word, the app shows the word as written.
//
// Held to the site, name for name, by the golden family written-names.json (WrittenNameTests).

enum WrittenName {
    /// What is known about where a name is from (`NameHint`).
    struct Hint {
        /// The USPS code of the state the school or district is in, when known.
        var state: String?
        /// True for a district's name.
        var district = false
    }

    /// One stretch of a written name and how it is shown (`NamePiece`).
    struct Piece: Equatable {
        /// Its place in the written name, in UTF-16 units.
        let from: Int
        let to: Int
        /// The stretch as shown: the same letters in the shown case, or the words it stands for.
        let text: [UInt16]
        /// Whether `text` spells out a shortening.
        let spelled: Bool
    }

    /// A word of a name, for the shortenings (`Token`).
    private struct Part {
        let text: String
        let upper: String
        let from: Int
        let to: Int
    }

    /// The state of a public school (12 digits) or a district (7) by its id (`stateOfId`); nil
    /// for a private school, whose id does not say.
    static func state(ofID id: String) -> String? {
        let digits = Array(id.utf8)
        guard digits.count == 7 || digits.count == 12, digits.allSatisfy({ $0 >= 0x30 && $0 <= 0x39 }) else {
            return nil
        }
        return NameTables.stateByStart[String(decoding: digits.prefix(2), as: UTF8.self)]
    }

    // Letters --------------------------------------------------------------------------

    private static func category(_ unit: UInt16) -> Unicode.GeneralCategory? {
        return Unicode.Scalar(unit)?.properties.generalCategory
    }

    private static func isCapital(_ unit: UInt16) -> Bool {
        return unit < 128 ? unit >= 0x41 && unit <= 0x5A : category(unit) == .uppercaseLetter
    }

    private static func isSmall(_ unit: UInt16) -> Bool {
        return unit < 128 ? unit >= 0x61 && unit <= 0x7A : category(unit) == .lowercaseLetter
    }

    private static func isDigit(_ unit: UInt16?) -> Bool {
        guard let one = unit else {
            return false
        }
        return one >= 0x30 && one <= 0x39
    }

    private static func isALetter(_ unit: UInt16) -> Bool {
        if unit < 128 {
            return isCapital(unit) || isSmall(unit)
        }
        switch category(unit) {
        case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter:
            return true
        default:
            return false
        }
    }

    private static func isLetterOrDigit(_ unit: UInt16) -> Bool {
        return Unicode.Scalar(unit).map { SearchText.isLetterOrDigit($0) } ?? false
    }

    private static func isSpace(_ unit: UInt16?) -> Bool {
        return unit.map { isSiteSpace($0) } ?? false
    }

    // Case -----------------------------------------------------------------------------

    /// Small letters, one for one, any whose small form is longer left as it is (`lower`).
    private static func lower(_ units: ArraySlice<UInt16>) -> [UInt16] {
        return units.map { unit in
            if unit < 128 {
                return unit >= 0x41 && unit <= 0x5A ? unit + 32 : unit
            }
            let small = Array(String(decoding: [unit], as: UTF16.self).lowercased().utf16)
            return small.count == 1 ? small[0] : unit
        }
    }

    /// The first letter kept, the rest small (`title`).
    private static func title(_ units: ArraySlice<UInt16>) -> [UInt16] {
        return Array(units.prefix(1)) + lower(units.dropFirst())
    }

    /// `ROMAN`, a Roman numeral up to 39 (and nothing).
    private static func isRoman(_ word: String) -> Bool {
        var rest = Substring(word)
        for _ in 0..<3 where rest.hasPrefix("X") {
            rest = rest.dropFirst()
        }
        if rest == "IX" || rest == "IV" {
            return true
        }
        if rest.hasPrefix("V") {
            rest = rest.dropFirst()
        }
        return rest.utf8.count <= 3 && rest.utf8.allSatisfy { $0 == 0x49 }
    }

    /// `ACRONYM_ENDING`: Texas districts and their programs, by their letters.
    private static func isDistrictAcronym(_ word: String, _ units: Int) -> Bool {
        for ending in ["ISD", "JJAEP", "DAEP"] where word.hasSuffix(ending) {
            if units - ending.utf16.count <= 4 {
                return true
            }
        }
        return false
    }

    /// `VOWEL`, /[AEIOUYÀ-ÖØ-Ý]/.
    private static func isVowel(_ unit: UInt16) -> Bool {
        switch unit {
        case 0x41, 0x45, 0x49, 0x4F, 0x55, 0x59, 0x00C0...0x00D6, 0x00D8...0x00DD:
            return true
        default:
            return false
        }
    }

    /// A run of capitals in the shown case (`caseWord`).
    private static func cased(_ units: ArraySlice<UInt16>, before: UInt16?, after: UInt16?, first: Bool, hint: Hint) -> [UInt16] {
        let word = String(decoding: units, as: UTF16.self)
        if let mark = before, mark == 0x27 || mark == 0x2019 || mark == 0x60 {
            return units.count <= 2 ? lower(units) : title(units)
        }
        // The school's own state, by its code: not a word ("IN") or half of one ("CO-OP").
        if word == hint.state, !NameTables.smallWords.contains(word), after != 0x2D {
            return Array(units)
        }
        if isDigit(before) {
            return NameTables.ordinals.contains(word) ? lower(units) : Array(units)
        }
        if units.count == 1 {
            return Array(units)
        }
        // McKinley: the M, a small c, then the rest in title case.
        if units.count > 3, word.hasPrefix("MC") {
            return title(units.prefix(2)) + title(units.dropFirst(2))
        }
        if NameTables.acronyms.contains(word) || isDistrictAcronym(word, units.count) || isRoman(word) {
            return Array(units)
        }
        if NameTables.shortForms.contains(word) {
            return title(units)
        }
        if !units.contains(where: isVowel) {
            return Array(units)
        }
        if !first, NameTables.smallWords.contains(word) {
            return lower(units)
        }
        return title(units)
    }

    /// A name in the case the site shows (`casedName`): title case when it is written in
    /// capitals, else as written. The text keeps its length.
    static func cased(_ raw: [UInt16], _ hint: Hint = Hint()) -> [UInt16] {
        if raw.contains(where: isSmall) {
            return raw
        }
        var out = raw
        var first = true
        var at = 0
        while at < raw.count {
            if !isCapital(raw[at]) {
                at += 1
                continue
            }
            var end = at
            while end < raw.count, isCapital(raw[end]) {
                end += 1
            }
            let shown = cased(raw[at..<end], before: at > 0 ? raw[at - 1] : nil, after: end < raw.count ? raw[end] : nil, first: first, hint: hint)
            out.replaceSubrange(at..<end, with: shown)
            first = false
            at = end
        }
        return out
    }

    // Shortenings ----------------------------------------------------------------------

    /// The first character after a word that is not a space, past one period (`markAfter`).
    private static func markAfter(_ raw: [UInt16], _ part: Part) -> UInt16? {
        var at = part.to
        if element(raw, at) == 0x2E {
            at += 1
        }
        while isSpace(element(raw, at)) {
            at += 1
        }
        return element(raw, at)
    }

    /// Marks that end a part of a name (`PART_END`, /^[-/(),;]$/).
    private static func endsPart(_ mark: UInt16?) -> Bool {
        switch mark {
        case 0x2D, 0x2F, 0x28, 0x29, 0x2C, 0x3B:
            return true
        default:
            return false
        }
    }

    /// Words `at` and the next are "H S" or "H.S." after the start of a name (`highSchool`).
    private static func isHighSchool(_ raw: [UInt16], _ parts: [Part], _ at: Int) -> Bool {
        guard at > 0, parts[at].text == "H", let next = element(parts, at + 1), next.text == "S", next.from - parts[at].to == 1 else {
            return false
        }
        return raw[parts[at].to] == 0x20 || raw[parts[at].to] == 0x2E
    }

    /// What a word stands for where it is a shortening, else nil (`spellOut`).
    private static func spelled(_ raw: [UInt16], _ parts: [Part], _ at: Int, _ hint: Hint) -> String? {
        let part = parts[at]
        let upper = part.upper
        let next = element(parts, at + 1)
        let before = at > 0 ? parts[at - 1] : nil
        // A district's "Pub Sch" is its Public Schools.
        if hint.district, upper == "SCH", before?.upper == "PUB" {
            return "Schools"
        }
        if let always = NameTables.always[upper] {
            return always
        }
        let capitals = part.text == upper
        let first = at == 0
        let last = next == nil
        let after = next?.upper ?? ""
        let previous = before?.upper ?? ""
        let follows = element(raw, part.to)
        let leads = part.from > 0 ? raw[part.from - 1] : nil
        // "PS 15", "MS 45", "JHS 22": a numbered school keeps its letters.
        var numbered = false
        if let number = next, isDigit(element(raw, number.from)), number.from > part.to {
            numbered = raw[part.to..<number.from].allSatisfy { isSiteSpace($0) }
        }
        let nextIsLetter = next.map { isALetter(raw[$0.from]) } ?? false
        let endsHere = last || endsPart(markAfter(raw, part))
        // The school's own state by its code, where it stands for the state.
        if capitals, upper == hint.state, !NameTables.smallWords.contains(upper), follows != 0x2D,
           !NameTables.codesLeftAsWritten.contains(upper), let state = SearchStates.all.first(where: { $0.code == upper }) {
            return state.name
        }
        switch upper {
        case "EL":
            if first || NameTables.elAsName.contains(previous) {
                return nil
            }
            return endsHere || NameTables.elBefore.contains(after) ? "Elementary" : nil
        case "ES":
            return capitals && !first ? "Elementary School" : nil
        case "HS":
            return capitals && !numbered ? "High School" : nil
        case "MS":
            return capitals && !numbered && hint.state != "MS" && !NameTables.schoolWords.contains(after) ? "Middle School" : nil
        case "JHS":
            return capitals && !numbered ? "Junior High School" : nil
        case "JH":
            return capitals && !first ? "Junior High" : nil
        case "SHS":
            // "J-SHS" is a shortening of its own.
            return capitals && !first && isSpace(leads) ? "Senior High School" : nil
        case "JSHS":
            return capitals && !first ? "Junior-Senior High School" : nil
        case "CS":
            return capitals && !first && !numbered ? "Charter School" : nil
        case "PCS":
            return capitals && !first ? "Public Charter School" : nil
        case "INT":
            return capitals && last && follows != 0x27 && !first ? "Intermediate" : nil
        case "PRI":
            return NameTables.notPrimaryBefore.contains(after) ? nil : "Primary"
        case "PUB":
            return NameTables.publicBefore.contains(after) ? "Public" : nil
        case "COM", "COMM":
            // Not the end of a web address.
            if leads == 0x2E {
                return nil
            }
            return NameTables.notCommunityBefore.contains(after) ? nil : "Community"
        case "CO":
            // "Co-op" and "Co/..." are words of their own.
            return !first && !last && (follows == 0x2E || isSpace(follows)) ? "County" : nil
        case "SD":
            return capitals && !first ? "School District" : nil
        case "MT":
            return nextIsLetter && !NameTables.mountNotBefore.contains(after) ? "Mount" : nil
        case "BLVD":
            return first ? nil : "Boulevard"
        case "RD":
            // Not an ordinal's ending ("63RD").
            return !first && isSpace(leads) ? "Road" : nil
        case "CTY":
            return first ? nil : "County"
        case "ALTER":
            return (!first && last) || NameTables.alternativeBefore.contains(after) ? "Alternative" : nil
        case "JR":
            return NameTables.gradeLevelAfter.contains(after) && previous != "KING" ? "Junior" : nil
        case "SR":
            return NameTables.highWords.contains(after) && previous != "KING" ? "Senior" : nil
        case "HI":
            return NameTables.hiAfter.contains(previous) || NameTables.schoolWords.contains(after) ? "High" : nil
        case "FT":
            return nextIsLetter ? "Fort" : nil
        case "WM":
            return nextIsLetter ? "William" : nil
        case "CONS":
            return NameTables.schoolKind.contains(after) || NameTables.consolidatedAfter.contains(previous) ? "Consolidated" : nil
        case "AVE":
            return first ? nil : "Avenue"
        case "REG":
            return first || last ? nil : "Regional"
        case "ED":
            return NameTables.educationAfter.contains(previous) || (!first && NameTables.educationBefore.contains(after)) ? "Education" : nil
        case "SP", "SPEC":
            return NameTables.specialBefore.contains(after) ? "Special" : nil
        case "SERV":
            return ["SPECIAL", "SPEC", "SPECL"].contains(previous) ? "Services" : nil
        case "PERF":
            return after == "ARTS" || after == "ART" ? "Performing" : nil
        case "MID":
            return !first && (last || NameTables.middleBefore.contains(after)) ? "Middle" : nil
        case "SEC":
            return !first && (last || NameTables.secondaryBefore.contains(after)) ? "Secondary" : nil
        case "CORR":
            return !first && NameTables.facilityWords.contains(after) ? "Correctional" : nil
        case "DET":
            return NameTables.detentionAfter.contains(previous) ? "Detention" : nil
        case "SEV":
            return after == "DISABLED" ? "Severely" : nil
        case "CENT":
            return last || NameTables.centerAfter.contains(previous) ? "Center" : nil
        case "AC", "ACA", "ACADE":
            // A word cut off where a part of the name ends, or before a school's level.
            return !first && (endsHere || NameTables.levelWords.contains(after)) ? "Academy" : nil
        case "ELE":
            return first ? nil : "Elementary"
        case "SCHO", "SCHOO":
            return first ? nil : "School"
        case "SC":
            // SC is South Carolina's in its own schools' names.
            return last && hint.state != "SC" && NameTables.schoolAfter.contains(previous) ? "School" : nil
        case "KIND":
            return !first && (last || NameTables.kindergartenBefore.contains(after)) ? "Kindergarten" : nil
        case "FAC":
            return !first && endsHere ? "Facility" : nil
        case "TREAT":
            return NameTables.treatmentBefore.contains(after) ? "Treatment" : nil
        case "GR":
            if NameTables.ordinalWords.contains(previous) {
                return "Grade"
            }
            guard first, let word = next, word.to - word.from >= 2, isALetter(raw[word.from]), isALetter(raw[word.from + 1]) else {
                return nil
            }
            return "Greater"
        case "COL":
            return NameTables.collegeBefore.contains(after) ? "College" : nil
        case "SOC":
            return after == "JUST" ? "Social" : nil
        case "JUST":
            return previous == "SOC" ? "Justice" : nil
        case "IND":
            return after == "STDY" || after == "STUDY" ? "Independent" : nil
        case "VIS":
            return after == "IMPRD" || after == "IMPAIRED" ? "Visually" : nil
        case "PROF":
            return after == "DEV" || after == "DEVELOPMENT" ? "Professional" : nil
        case "PT":
            return nextIsLetter ? "Point" : nil
        default:
            return nil
        }
    }

    /// A name cut into the stretches the site shows it as (`nameLayout`, with no fix): the
    /// written text in its shown case, and each shortening spelled out, in order.
    static func layout(_ raw: [UInt16], _ hint: Hint = Hint()) -> [Piece] {
        let shown = cased(raw, hint)
        var parts: [Part] = []
        var start: Int?
        for at in 0...raw.count {
            let inside = at < raw.count && isLetterOrDigit(raw[at])
            if inside, start == nil {
                start = at
            } else if !inside, let from = start {
                let text = String(decoding: raw[from..<at], as: UTF16.self)
                parts.append(Part(text: text, upper: text.uppercased(), from: from, to: at))
                start = nil
            }
        }
        var pieces: [Piece] = []
        var at = 0
        var index = 0
        while index < parts.count {
            let part = parts[index]
            let pair = isHighSchool(raw, parts, index)
            guard let words = pair ? "High School" : spelled(raw, parts, index, hint) else {
                index += 1
                continue
            }
            // A shortening of two words ("H S") ends at the second.
            let end = pair ? parts[index + 1] : part
            index += pair ? 2 : 1
            // "ELEM." is "Elementary": the period goes with it, unless a word follows at once.
            var to = end.to
            if element(raw, to) == 0x2E, !(element(raw, to + 1).map { isLetterOrDigit($0) } ?? false) {
                to += 1
            }
            if part.from > at {
                pieces.append(Piece(from: at, to: part.from, text: Array(shown[at..<part.from]), spelled: false))
            }
            pieces.append(Piece(from: part.from, to: to, text: Array(words.utf16), spelled: true))
            at = to
        }
        if at < raw.count {
            pieces.append(Piece(from: at, to: raw.count, text: Array(shown[at...]), spelled: false))
        }
        return pieces
    }

    /// Whether `text` starts with `start`, both in capitals.
    private static func starts(_ text: [UInt16], with start: [UInt16]) -> Bool {
        let whole = String(decoding: text, as: UTF16.self).uppercased().utf16
        return whole.starts(with: String(decoding: start, as: UTF16.self).uppercased().utf16)
    }

    /// Stretches of a written name (where a search matched) as stretches of the shown one
    /// (`shownRanges`).
    static func shownRanges(_ layout: [Piece], _ raw: [UInt16], _ ranges: [Range<Int>]) -> [Range<Int>] {
        var out: [Range<Int>] = []
        for range in ranges {
            var place = 0
            for piece in layout {
                let from = max(range.lowerBound, piece.from)
                let to = min(range.upperBound, piece.to)
                if to > from {
                    if piece.spelled {
                        var written = Array(raw[piece.from..<piece.to])
                        if written.last == 0x2E {
                            written.removeLast()
                        }
                        let isStart = from == piece.from && to - from < written.count && starts(piece.text, with: written)
                        out.append(place..<(place + (isStart ? to - from : piece.text.count)))
                    } else {
                        out.append((place + from - piece.from)..<(place + to - piece.from))
                    }
                }
                place += piece.text.count
            }
        }
        out.sort { $0.lowerBound == $1.lowerBound ? $0.upperBound < $1.upperBound : $0.lowerBound < $1.lowerBound }
        var merged: [Range<Int>] = []
        for range in out where !range.isEmpty {
            if let last = merged.last, range.lowerBound <= last.upperBound {
                merged[merged.count - 1] = last.lowerBound..<max(last.upperBound, range.upperBound)
            } else {
                merged.append(range)
            }
        }
        return merged
    }
}
