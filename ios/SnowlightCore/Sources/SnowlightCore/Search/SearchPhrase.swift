// Phrase order (web/src/search/phrase.ts), ported: whether a name holds the typed words side
// by side, in the order typed, either side abbreviated. Held to the site by the golden family
// search.json (SearchTests).

/// A typed word as the engine holds it (`PhraseWord`).
struct PhraseWord: Equatable {
    let text: SearchWord
    /// Typos allowed at the fuzzy tier.
    let budget: Int
}

enum SearchPhrase {
    /// `STEP_BUDGET`: steps one check may take before it gives up.
    static let mostSteps = 4000

    /// One way to read a stretch of a name's words: the words it stands for.
    private struct Edge {
        let consume: Int
        let words: [SearchWord]
    }

    /// One way to read a typed word: itself, matched at the tier, or its full words, exactly.
    private struct Unit {
        let words: [SearchWord]
        let literal: Bool
    }

    /// Whether a typed word matches a name's word at a tier (`wordMatches`).
    static func matches(_ word: PhraseWord, _ name: SearchWord, _ tier: SearchTier) -> Bool {
        if name == word.text {
            return true
        }
        if tier == .exact {
            return false
        }
        if name.starts(with: word.text) {
            return true
        }
        if tier != .fuzzy || word.budget == 0 || SearchText.isNumeric(word.text) {
            return false
        }
        return prefixDistance(word.text, name).distance <= word.budget
    }

    /// Whether `words` match words of the name side by side in order, each at `tier` or better
    /// (`isPhrase`); with `atStart`, where the name starts.
    static func holds(_ name: [SearchWord], _ words: [PhraseWord], _ tier: SearchTier, atStart: Bool = false) -> Bool {
        if words.isEmpty {
            return true
        }
        if name.isEmpty {
            return false
        }
        let edges: [[Edge]] = name.indices.map { at in
            var found = [Edge(consume: 1, words: [name[at]])]
            for rule in SearchText.rules(startingWith: name[at]) where SearchText.holds(rule, name, from: 0, to: name.count, at: at) {
                found.append(Edge(consume: rule.short.count, words: rule.long))
            }
            return found
        }
        let units: [[Unit]] = words.map { word in
            [Unit(words: [word.text], literal: true)] + SearchText.expansions(of: word.text).map { Unit(words: $0, literal: false) }
        }
        var steps = 0

        // typed: the next typed word; unit, inUnit: the one being matched and how far;
        // place: the next word of the name; edge, inEdge: the one being matched and how far.
        func step(_ typed: Int, _ unit: Unit?, _ inUnit: Int, _ place: Int, _ edge: Edge?, _ inEdge: Int) -> Bool {
            steps += 1
            if steps > mostSteps {
                return false
            }
            guard let one = unit, inUnit < one.words.count else {
                // The typed words ran out, perhaps partway through a name's abbreviation.
                if typed == words.count {
                    return true
                }
                for next in units[typed] where step(typed + 1, next, 0, place, edge, inEdge) {
                    return true
                }
                return false
            }
            guard let part = edge, inEdge < part.words.count else {
                if place >= name.count {
                    return false
                }
                for next in edges[place] where step(typed, one, inUnit, place + next.consume, next, 0) {
                    return true
                }
                return false
            }
            let same = one.literal ? matches(words[typed - 1], part.words[inEdge], tier) : one.words[inUnit] == part.words[inEdge]
            return same && step(typed, one, inUnit + 1, place, part, inEdge + 1)
        }

        for start in 0..<(atStart ? 1 : name.count) {
            if step(0, nil, 0, start, nil, 0) {
                return true
            }
            if steps > mostSteps {
                return false
            }
        }
        return false
    }
}
