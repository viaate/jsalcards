import Foundation

// The site's search (web/src/search/engine.ts), ported: it runs what was typed against the
// index, each group (schools with districts, cities, ZIP codes) ranked on its own. A record's
// level is the best of
//
//   0  its exact name: every word a whole word and together the whole name, as written or as
//      the site shows it;
//   then for each tier (whole words, then the starts of words, then typos): all words in the
//      name; some in the name and the rest in the place; all in the place;
//   last  the text is only a state's name;
//
// and within a level the heaviest first. Names that hold the words side by side in the order
// typed go first, and among those the ones that start with them. Text that finds no school and
// no place, but ends with a town's name or a ZIP code, is read as a name near that place. Every
// rule here is the site's and stands beside its name there; README's search section says how the
// app then uses the answer (Screens/PickModel.swift).
//
// Held to the site, answer for answer, by the golden family search.json (SearchTests).
//
// One engine answers one question at a time: it keeps what it has worked out about states and
// towns, so it is not for two threads at once (the kit keeps it inside one actor).

/// Where the person is, or a place that was typed: records within `kilometres` go first
/// (types.ts `NearView`).
struct NearView: Equatable {
    let latitude: Double
    let longitude: Double
    let kilometres: Double

    /// Whether a point is within the distance (`isNear`): flat-earth, fine at a region's scale.
    func holds(_ latitude: Double, _ longitude: Double) -> Bool {
        let north = (latitude - self.latitude) * NearView.kilometresPerDegree
        let east = (longitude - self.longitude) * NearView.kilometresPerDegree * cos((self.latitude * Double.pi) / 180)
        return east * east + north * north <= kilometres * kilometres
    }

    /// Kilometres in a degree of latitude, and of longitude at the equator.
    static let kilometresPerDegree = 111.2
}

/// One result (types.ts `SearchHit`): the record, how it matched, and where, as [start, end)
/// positions in its name (UTF-16).
struct SearchHit: Equatable {
    let record: SearchRecord
    let match: SearchTier
    let highlight: [Range<Int>]
    /// The same in its shown name; empty where it has none.
    let shownHighlight: [Range<Int>]
}

/// What a search answers (types.ts `SearchResults`).
struct SearchResults: Equatable {
    var schools: [SearchHit]
    var cities: [SearchHit]
    var zips: [SearchHit]
    /// The groups in the order the site suggests.
    var order: [SearchGroupName]
}

/// A set of one group's ranks.
private typealias Ranks = [UInt64]

public final class SearchEngine {
    let index: SearchIndex
    /// Who is in each state, by group and state, worked out when first asked (`StateMasks`).
    private var stateRanks: [Int: Ranks] = [:]
    /// Towns read for these words before (`townsNamed`).
    private var towns: [TownKey: [SearchRecord]] = [:]

    // The site's numbers (engine.ts).
    static let standardLimit = 5
    static let mostLimit = 50
    /// Whole words this common are taken as spelled right (`TYPO_RARE`).
    private static let typoRare = 3
    /// Records a level, heaviest first, checked for the order of their words.
    private static let phraseWindow = 64
    /// `START_CODES` and `LEAD_CODES`: how much heavier, in weight codes (128 a doubling), a
    /// name must be to go ahead of one starting with the words (4 times), and a name starting
    /// with them to go ahead of an exact one (20 times: Math.round(log2(20) * 128)).
    private static let startCodes = 256
    private static let leadCodes = 553
    private static let levelCount = 11
    private static let full = 0
    private static let inName = 1
    private static let stateOnly = 10
    /// Levels on which a record near the person goes first (`NEAR_LEVELS`).
    private static let nearLevels = [0, 1, 4]
    /// `TOWN_KM`: around a town the text ends with.
    static let townKilometres = 40.0
    private static let townWords = 3
    private static let townChoices = 3
    private static let townCache = 64
    private static let townJoiners: Set<SearchWord> = [SearchText.word("in"), SearchText.word("near"), SearchText.word("at")]
    /// `SCHOOL_WORDS`: words a name may be typed with that its record leaves out.
    private static let schoolWords: Set<SearchWord> = [SearchText.word("school"), SearchText.word("schools")]
    private static let nearMe = SearchText.words("near me")
    private static let the = SearchText.word("the")

    /// The engine over an index's bytes, already inflated (`gzipBody`); nil for bytes that are
    /// not an index this app reads.
    public init?(index: Data) {
        guard let read = SearchIndex.read(index) else {
            return nil
        }
        self.index = read
    }

    // Words ----------------------------------------------------------------------------

    /// One typed word and what it matches in the dictionary (`Word`), with the sets worked out
    /// for it in this search.
    private final class Word {
        let text: SearchWord
        let budget: Int
        let exact: Int?
        let prefix: Range<Int>
        /// The ids of each expansion whose words are all in the dictionary.
        let expansions: [[Int]]
        private var typoRanges: [Range<Int>]?
        /// By group, field (0 the name, 1 anywhere) and tier.
        var sets: [Int: Ranks] = [:]

        init(_ text: SearchWord, _ index: SearchIndex) {
            self.text = text
            budget = SearchText.typoBudget(text)
            exact = index.trie.exact(text)
            prefix = index.trie.prefix(text)
            expansions = SearchText.expansions(of: text).compactMap { words in
                let ids = words.compactMap { index.trie.exact($0) }
                return ids.count == words.count ? ids : nil
            }
        }

        /// Records and places that have exactly this word (`known`).
        private func known(_ index: SearchIndex) -> Int {
            guard let id = exact else {
                return 0
            }
            var count = Int(index.placeOffsets[id + 1] - index.placeOffsets[id])
            for group in index.groups {
                count += Int(group.nameOffsets[id + 1] - group.nameOffsets[id])
            }
            return count
        }

        /// How many of a group's records have a word starting with this one, about (`spread`).
        func spread(_ group: SearchGroup) -> Int {
            return Int(group.nameOffsets[prefix.upperBound]) - Int(group.nameOffsets[prefix.lowerBound])
        }

        /// The words within the typo budget; none where the word itself is common (`fuzzy`).
        func typos(_ index: SearchIndex) -> [Range<Int>] {
            if let found = typoRanges {
                return found
            }
            let found = budget == 0 || known(index) >= SearchEngine.typoRare ? [] : index.trie.fuzzy(text, most: budget)
            typoRanges = found
            return found
        }

        var phrase: PhraseWord {
            return PhraseWord(text: text, budget: budget)
        }
    }

    private struct Found {
        let rank: Int
        let level: Int
        var near = false
    }

    private static func tier(of level: Int) -> SearchTier {
        if level == full {
            return .exact
        }
        return SearchTier(rawValue: min(2, (level - 1) / 3)) ?? .fuzzy
    }

    /// Where a level's words may match: 0 all in the name, 1 some in the name, 2 anywhere.
    private static func field(of level: Int) -> Int {
        return (level - 1) % 3
    }

    // The search -----------------------------------------------------------------------

    /// What was typed, answered (`search`), `limit` results a group at most. Where that finds no
    /// school, it is read again with a word or two less (`looser`), and the schools found so are
    /// added to the places the text found as typed.
    func search(_ typed: String, limit: Int, near: NearView? = nil) -> SearchResults {
        let raw = Array(typed.utf16)
        let first = searchText(raw, limit: limit, near: near)
        if !first.schools.isEmpty || ParsedQuery(raw).numeric || namesPlace(raw) {
            return first
        }
        for text in SearchEngine.looser(raw) {
            let results = searchText(text, limit: limit, near: near)
            if results.schools.isEmpty {
                continue
            }
            if first.cities.isEmpty && first.zips.isEmpty {
                return results
            }
            return SearchResults(schools: results.schools, cities: first.cities, zips: first.zips, order: first.order)
        }
        return first
    }

    /// The text without the last word that joins a name to its town, then without the last
    /// "school" after a name as well (`looser`); none for "near me", whose "me" is never Maine.
    private static func looser(_ raw: [UInt16]) -> [[UInt16]] {
        var out: [[UInt16]] = []
        if Array(SearchText.tokenize(raw).suffix(2)) == nearMe {
            return out
        }
        for (drop, mayEnd) in [(townJoiners, false), (schoolWords, true)] {
            let text = out.last ?? raw
            var spans: [[Int]]? = []
            let words = SearchText.tokenize(text, spans: &spans)
            // A joining word stands between a name and a town; "school" may end the text.
            let end = mayEnd ? words.count : words.count - 1
            guard let at = words.indices.last(where: { $0 > 0 && $0 < end && drop.contains(words[$0]) }),
                  let span = spans?[at], let start = span.first, let stop = span.last else {
                continue
            }
            out.append(Array(text[..<start]) + Array(text[stop...]))
        }
        return out
    }

    /// One text, answered: as it stands, then as a name and the town it ends with (`searchText`).
    private func searchText(_ raw: [UInt16], limit: Int, near: NearView?) -> SearchResults {
        let first = searchOnce(raw, limit: limit, near: near)
        if !first.schools.isEmpty || ParsedQuery(raw).numeric || namesPlace(raw) {
            return first
        }
        // A name and the place it ends with, each reading once; a name no school has anywhere
        // has none near any town, so its towns are left out.
        var noSchool: Set<[UInt16]> = []
        for reading in townReadings(raw) {
            guard let town = reading.town else {
                if searchOnce(reading.typed, limit: limit, near: nil).schools.isEmpty {
                    noSchool.insert(reading.typed)
                }
                continue
            }
            if noSchool.contains(reading.typed) {
                continue
            }
            let view = NearView(latitude: town.latitude, longitude: town.longitude, kilometres: SearchEngine.townKilometres)
            let schools = searchOnce(reading.typed, limit: limit, near: view).schools.filter { hit in
                view.holds(hit.record.latitude, hit.record.longitude)
            }
            if schools.isEmpty {
                continue
            }
            // The town, or the ZIP code, first among the places the text found.
            let isZip = town.kind == .zip
            let places = isZip ? first.zips : first.cities
            let named = SearchHit(record: town, match: .exact, highlight: [0..<town.name.utf16.count], shownHighlight: [])
            let listed = Array(([named] + places.filter { $0.record.id != town.id }).prefix(SearchEngine.cap(limit)))
            return SearchResults(
                schools: schools,
                cities: isZip ? first.cities : listed,
                zips: isZip ? listed : first.zips,
                order: isZip ? [.schools, .zips, .cities] : [.schools, .cities, .zips]
            )
        }
        return first
    }

    private static func cap(_ limit: Int) -> Int {
        return max(1, min(mostLimit, limit == 0 ? standardLimit : limit))
    }

    /// Whether the text is a place's name, or the start of one with its last word still being
    /// typed, with or without its state after it (`namesPlace`).
    private func namesPlace(_ raw: [UInt16]) -> Bool {
        let words = SearchText.tokenize(raw)
        let count = words.count
        if count > 1, !townsNamed(words, typing: true).isEmpty {
            return true
        }
        for length in stride(from: min(ParsedQuery.mostStateWords, count - 2), through: 1, by: -1) {
            if let state = SearchEngine.state(Array(words[(count - length)...])),
               !townsNamed(Array(words[..<(count - length)]), typing: true, state: state).isEmpty {
                return true
            }
        }
        return false
    }

    /// A state's code by its code or its whole name in words (`STATE_WORDS`).
    private static func state(_ words: [SearchWord]) -> String? {
        return stateWords[ParsedQuery.joined(words)]
    }

    private static let stateWords: [SearchWord: String] = {
        var found: [SearchWord: String] = [:]
        for state in SearchStates.all {
            found[SearchText.word(state.code.lowercased())] = state.code
            found[ParsedQuery.joined(SearchText.tokenize(state.name))] = state.code
        }
        return found
    }()

    /// A way to read the text as a name near a place it ends with (`TownReading`); with no
    /// town, it only asks whether the name finds any school at all.
    private struct TownReading {
        let typed: [UInt16]
        let town: SearchRecord?
    }

    /// `townReadings`: a ZIP code at the end, a town with its state after it, then a town.
    private func townReadings(_ raw: [UInt16]) -> [TownReading] {
        var spans: [[Int]]? = []
        let words = SearchText.tokenize(raw, spans: &spans)
        let starts = (spans ?? []).map { $0.first ?? 0 }
        let count = words.count
        var out: [TownReading] = []
        if count > 1, SearchEngine.isZip(words[count - 1]) {
            placeReadings(raw, words, starts, end: count, length: 1, state: nil, &out)
        }
        for length in stride(from: min(ParsedQuery.mostStateWords, count - 2), through: 1, by: -1) {
            guard let state = SearchEngine.state(Array(words[(count - length)...])) else {
                continue
            }
            for town in stride(from: min(SearchEngine.townWords, count - length - 1), through: 1, by: -1) {
                placeReadings(raw, words, starts, end: count - length, length: town, state: state, &out)
            }
        }
        for town in stride(from: min(SearchEngine.townWords, count - 1), through: 1, by: -1) {
            placeReadings(raw, words, starts, end: count, length: town, state: nil, &out)
        }
        return out
    }

    private static func isZip(_ word: SearchWord) -> Bool {
        return word.count == 5 && SearchText.isNumeric(word)
    }

    /// `placeReadings`: the words before `end`, `length` of them, read as a place, and what
    /// was typed before them as the name.
    private func placeReadings(_ raw: [UInt16], _ words: [SearchWord], _ starts: [Int], end: Int, length: Int, state: String?, _ out: inout [TownReading]) {
        var stop = end - length
        while stop > 1, SearchEngine.townJoiners.contains(words[stop - 1]) {
            stop -= 1
        }
        let typed = Array(raw.prefix(stop < starts.count ? starts[stop] : raw.count))
        let place = Array(words[(end - length)..<end])
        let isZip = length == 1 && SearchEngine.isZip(place[0])
        let places = townsNamed(place, state: state, group: isZip ? .zips : .cities)
        if !places.isEmpty {
            out.append(TownReading(typed: typed, town: nil))
        }
        for one in places {
            out.append(TownReading(typed: typed, town: one))
        }
    }

    private struct TownKey: Hashable {
        let group: Int
        let state: String?
        let typing: Bool
        let words: [SearchWord]
    }

    /// The towns whose whole name is `words`, most populous first, three at most; with
    /// `typing`, those whose names start with them, the last word perhaps cut short
    /// (`townsNamed`).
    private func townsNamed(_ words: [SearchWord], typing: Bool = false, state: String? = nil, group name: SearchGroupName = .cities) -> [SearchRecord] {
        let key = TownKey(group: name.rawValue, state: state, typing: typing, words: words)
        if let known = towns[key] {
            return known
        }
        let group = index.groups[name.rawValue]
        var out: [SearchRecord] = []
        if let head = words.first, let first = index.trie.exact(head) {
            let last = words.count - 1
            let count = SearchText.canonicalLength(typing ? Array(words.dropLast()) : words) + (typing ? 1 : 0)
            var ranks: [Int] = []
            for at in Int(group.nameOffsets[first])..<Int(group.nameOffsets[first + 1]) {
                let rank = Int(group.namePosts[at])
                let canon = Int(group.canon[rank])
                if canon == count || (typing && canon > count) {
                    ranks.append(rank)
                }
            }
            for rank in ranks.sorted() {
                let file = Int(group.file[rank])
                let named = SearchText.tokenize(index.name(file))
                let fits = typing ? named.count >= words.count : named.count == words.count
                guard fits else {
                    continue
                }
                let same = words.indices.allSatisfy { at in
                    named[at] == words[at] || (typing && at == last && named[at].starts(with: words[at]))
                }
                if same, let record = index.record(file), state == nil || record.state == state {
                    out.append(record)
                }
                if out.count == SearchEngine.townChoices {
                    break
                }
            }
        }
        if towns.count >= SearchEngine.townCache {
            towns.removeAll()
        }
        towns[key] = out
        return out
    }

    /// One reading of the text (`searchOnce`).
    private func searchOnce(_ raw: [UInt16], limit: Int, near: NearView?) -> SearchResults {
        let parsed = ParsedQuery(raw)
        let numericOrder: [SearchGroupName] = [.zips, .schools, .cities]
        if parsed.readings.isEmpty {
            return SearchResults(schools: [], cities: [], zips: [], order: parsed.numeric ? numericOrder : SearchGroupName.allCases)
        }
        let words = parsed.words.map { Word($0, index) }
        let most = SearchEngine.cap(limit)
        let found = SearchGroupName.allCases.map { group in
            searchGroup(group.rawValue, parsed, words, most, near)
        }
        let hits = found.enumerated().map { entry in
            entry.element.compactMap { hit(entry.offset, $0, words) }
        }
        var order = numericOrder
        if !parsed.numeric {
            /// Places, then schools, then ZIP codes, where their best matches are as good.
            let tie = [1, 0, 2]
            func best(_ group: Int) -> Int {
                return found[group].map { $0.level }.min() ?? SearchEngine.levelCount
            }
            func far(_ group: Int) -> Int {
                return found[group].contains { $0.near } ? 0 : 1
            }
            order = SearchGroupName.allCases.sorted { one, other in
                let left = [far(one.rawValue), best(one.rawValue), tie[one.rawValue]]
                let right = [far(other.rawValue), best(other.rawValue), tie[other.rawValue]]
                return left.lexicographicallyPrecedes(right)
            }
        }
        return SearchResults(schools: hits[0], cities: hits[1], zips: hits[2], order: order)
    }

    private func hit(_ group: Int, _ found: Found, _ words: [Word]) -> SearchHit? {
        guard let record = index.record(Int(index.groups[group].file[found.rank])) else {
            return nil
        }
        let tier = found.level == SearchEngine.stateOnly ? SearchTier.exact : SearchEngine.tier(of: found.level)
        let phrases = words.map { $0.phrase }
        return SearchHit(
            record: record,
            match: tier,
            highlight: SearchEngine.highlight(Array(record.name.utf16), phrases, tier),
            shownHighlight: record.shown.map { SearchEngine.highlight(Array($0.utf16), phrases, tier) } ?? []
        )
    }

    // One group ------------------------------------------------------------------------

    /// Calls `use` with each rank of a set, lowest first, until it says to stop.
    private static func each(_ set: Ranks, _ use: (Int) -> Bool) {
        for (at, word) in set.enumerated() where word != 0 {
            var left = word
            while left != 0 {
                if !use(at * 64 + left.trailingZeroBitCount) {
                    return
                }
                left &= left - 1
            }
        }
    }

    /// The group's records near the person on NEAR_LEVELS, best level first (`nearGroup`).
    private func nearGroup(_ number: Int, _ parsed: ParsedQuery, _ words: [Word], _ most: Int, _ near: NearView) -> [Found] {
        let group = index.groups[number]
        var out: [Found] = []
        var seen: Set<Int> = []
        for level in SearchEngine.nearLevels {
            guard out.count < most, let set = levelSet(level, number, parsed.readings, words) else {
                continue
            }
            SearchEngine.each(set) { rank in
                let file = Int(group.file[rank])
                if !seen.contains(rank), near.holds(index.latitude(file), index.longitude(file)) {
                    seen.insert(rank)
                    out.append(Found(rank: rank, level: level, near: true))
                }
                return out.count < most
            }
        }
        return out
    }

    private func searchGroup(_ number: Int, _ parsed: ParsedQuery, _ words: [Word], _ most: Int, _ near: NearView?) -> [Found] {
        let group = index.groups[number]
        if group.size == 0 {
            return []
        }
        let nearby = near.map { nearGroup(number, parsed, words, most, $0) } ?? []
        var taken = Set(nearby.map { $0.rank })
        var out: [Found] = []
        for level in 0..<SearchEngine.levelCount {
            // After exact names the next level is read even when they fill the list: a far
            // heavier name starting with the words goes ahead of them.
            let leading = level == SearchEngine.inName && !out.isEmpty
            if out.count >= most, !leading {
                break
            }
            guard let set = levelSet(level, number, parsed.readings, words) else {
                continue
            }
            let room = leading ? most : most - out.count
            let ordered = orderReadings(level, parsed.readings)
            let want = ordered == nil ? room : max(SearchEngine.phraseWindow, room)
            var ranks: [Int] = []
            SearchEngine.each(set) { rank in
                if !taken.contains(rank) {
                    ranks.append(rank)
                }
                return ranks.count < want
            }
            var next: [Found] = []
            if let readings = ordered {
                let tier = SearchEngine.tier(of: level)
                var starting: [Int] = []
                var together: [Int] = []
                var apart: [Int] = []
                for rank in ranks {
                    switch wordsPlace(group, rank, readings, words, tier) {
                    case .start:
                        starting.append(rank)
                    case .together:
                        together.append(rank)
                    case .apart:
                        apart.append(rank)
                    }
                }
                let placed = SearchEngine.startFirst(group, starting, together) + apart
                next = placed.prefix(room).map { Found(rank: $0, level: level) }
            } else {
                next = ranks.map { Found(rank: $0, level: level) }
            }
            out = leading ? Array(lead(group, out, next, parsed.readings, words).prefix(most)) : out + next
            taken = Set(nearby.map { $0.rank }).union(out.map { $0.rank })
        }
        return nearby.isEmpty ? out : Array((nearby + out).prefix(most))
    }

    /// Exact names and the next level's in one order (`lead`): a name that starts with the
    /// typed words goes ahead of each exact one it outweighs 20 times over.
    private func lead(_ group: SearchGroup, _ exact: [Found], _ next: [Found], _ readings: [SearchReading], _ words: [Word]) -> [Found] {
        func weight(_ found: Found) -> Int {
            return Int(group.weight[found.rank])
        }
        let usable = readings.filter { !$0.words.isEmpty && $0.floor == .exact }
        let lightest = exact.map(weight).min() ?? Int.max / 2
        let leaders = next.filter { found in
            weight(found) - lightest >= SearchEngine.leadCodes && startsWithWords(group, found.rank, usable, words)
        }
        if leaders.isEmpty {
            return exact + next
        }
        var merged: [Found] = []
        var used = 0
        for name in exact {
            while used < leaders.count, weight(leaders[used]) - weight(name) >= SearchEngine.leadCodes {
                merged.append(leaders[used])
                used += 1
            }
            merged.append(name)
        }
        let placed = Set(merged.map { $0.rank })
        return merged + next.filter { !placed.contains($0.rank) }
    }

    /// Names that start with the words, and the rest, in one order (`startFirst`): the first
    /// kind first, unless the other is 4 times heavier or more.
    private static func startFirst(_ group: SearchGroup, _ starting: [Int], _ rest: [Int]) -> [Int] {
        var merged: [Int] = []
        var one = 0
        var other = 0
        while one < starting.count || other < rest.count {
            let takesStart = one < starting.count
                && (other >= rest.count || Int(group.weight[rest[other]]) - Int(group.weight[starting[one]]) < startCodes)
            if takesStart {
                merged.append(starting[one])
                one += 1
            } else {
                merged.append(rest[other])
                other += 1
            }
        }
        return merged
    }

    /// The readings to judge the order of names by at a level, or nil where order cannot
    /// matter (`orderReadings`).
    private func orderReadings(_ level: Int, _ readings: [SearchReading]) -> [SearchReading]? {
        if level != SearchEngine.full, level == SearchEngine.stateOnly || SearchEngine.field(of: level) != 0 {
            return nil
        }
        let tier = SearchEngine.tier(of: level)
        let usable = readings.filter { !$0.words.isEmpty && tier >= $0.floor }
        if usable.isEmpty || (level == SearchEngine.full && !usable.contains { $0.words.count > 1 }) {
            return nil
        }
        return usable
    }

    private enum WordsPlace {
        case start
        case together
        case apart
    }

    /// The typed words of each reading a record's state allows.
    private func lists(_ group: SearchGroup, _ rank: Int, _ readings: [SearchReading], _ words: [Word]) -> [[PhraseWord]] {
        let state = Int(group.kindState[rank] & 63)
        return readings.filter { $0.state == nil || $0.state == state }.map { reading in
            reading.words.map { words[$0].phrase }
        }
    }

    /// Where a record's name has the words (`wordsPlace`): where it starts, after a leading
    /// "the" too; side by side elsewhere; or apart.
    private func wordsPlace(_ group: SearchGroup, _ rank: Int, _ readings: [SearchReading], _ words: [Word], _ tier: SearchTier) -> WordsPlace {
        let lists = self.lists(group, rank, readings, words)
        var place = WordsPlace.apart
        for name in nameWords(group, rank) where !name.isEmpty {
            let rest = name[0] == SearchEngine.the ? Array(name.dropFirst()) : nil
            let starts = lists.contains { list in
                SearchPhrase.holds(name, list, tier, atStart: true) || (rest.map { SearchPhrase.holds($0, list, tier, atStart: true) } ?? false)
            }
            if starts {
                return .start
            }
            if lists.contains(where: { SearchPhrase.holds(name, $0, tier) }) {
                place = .together
            }
        }
        return place
    }

    /// Whether a record's name starts with the words of one of the readings, whole
    /// (`inPhrase`, as `lead` asks it).
    private func startsWithWords(_ group: SearchGroup, _ rank: Int, _ readings: [SearchReading], _ words: [Word]) -> Bool {
        let names = nameWords(group, rank)
        return lists(group, rank, readings, words).contains { list in
            names.contains { SearchPhrase.holds($0, list, .exact, atStart: true) }
        }
    }

    /// The words of a record's name, and of its shown name where it has one (`nameTokens`).
    private func nameWords(_ group: SearchGroup, _ rank: Int) -> [[SearchWord]] {
        let file = Int(group.file[rank])
        let name = SearchText.tokenize(index.name(file))
        return group.shownCanon[rank] > 0 ? [name, SearchText.tokenize(index.shownName(file))] : [name]
    }

    // Sets -----------------------------------------------------------------------------

    private static func isEmpty(_ set: Ranks) -> Bool {
        return !set.contains { $0 != 0 }
    }

    private static func add(_ other: Ranks, to set: inout Ranks) {
        for at in set.indices {
            set[at] |= other[at]
        }
    }

    private static func keep(_ other: Ranks, in set: inout Ranks) {
        for at in set.indices {
            set[at] &= other[at]
        }
    }

    /// The records at a level in any reading, or nil where none can be (`levelBits`).
    private func levelSet(_ level: Int, _ number: Int, _ readings: [SearchReading], _ words: [Word]) -> Ranks? {
        var all: Ranks?
        for reading in readings {
            guard let set = readingSet(level, number, reading, words) else {
                continue
            }
            if var have = all {
                SearchEngine.add(set, to: &have)
                all = have
            } else {
                all = set
            }
        }
        return all
    }

    /// `StateMasks`: who is in a state.
    private func ranks(inState state: Int, _ number: Int) -> Ranks {
        let key = number * 64 + state
        if let known = stateRanks[key] {
            return known
        }
        let group = index.groups[number]
        var set = Ranks(repeating: 0, count: group.words)
        for rank in 0..<group.size where Int(group.kindState[rank] & 63) == state {
            set[rank >> 6] |= 1 << UInt64(rank & 63)
        }
        stateRanks[key] = set
        return set
    }

    private func readingSet(_ level: Int, _ number: Int, _ reading: SearchReading, _ words: [Word]) -> Ranks? {
        let group = index.groups[number]
        if reading.words.isEmpty {
            // Only a state's name: its places, after all that matched as text. A bare code
            // lists nothing.
            guard level == SearchEngine.stateOnly, let state = reading.state, reading.named, number == SearchGroupName.cities.rawValue else {
                return nil
            }
            return ranks(inState: state, number)
        }
        if level == SearchEngine.stateOnly {
            return nil
        }
        let tier = SearchEngine.tier(of: level)
        if tier < reading.floor {
            return nil
        }
        if tier == .fuzzy, tier != reading.floor, !reading.words.contains(where: { !words[$0].typos(index).isEmpty }) {
            return nil
        }
        let field = level == SearchEngine.full ? 0 : SearchEngine.field(of: level)
        // Rarest word first, and stop as soon as nothing is left.
        let order = reading.words.map { words[$0] }.enumerated().sorted { one, other in
            let left = one.element.spread(group)
            let right = other.element.spread(group)
            return left == right ? one.offset < other.offset : left < right
        }
        var set: Ranks = []
        for (at, entry) in order.enumerated() {
            let one = wordSet(entry.element, number, field == 0 ? 0 : 1, tier)
            if at == 0 {
                set = one
            } else {
                SearchEngine.keep(one, in: &set)
            }
            if SearchEngine.isEmpty(set) {
                return nil
            }
        }
        if let state = reading.state {
            SearchEngine.keep(ranks(inState: state, number), in: &set)
        }
        if field == 1 {
            var anyName = Ranks(repeating: 0, count: group.words)
            for word in reading.words {
                SearchEngine.add(wordSet(words[word], number, 0, tier), to: &anyName)
            }
            SearchEngine.keep(anyName, in: &set)
        }
        if level == SearchEngine.full {
            // The whole name: as many words as it has, or as its shown name has.
            var whole = Ranks(repeating: 0, count: group.words)
            SearchEngine.each(set) { rank in
                if Int(group.canon[rank]) == reading.canon || Int(group.shownCanon[rank]) == reading.canon {
                    whole[rank >> 6] |= 1 << UInt64(rank & 63)
                }
                return true
            }
            set = whole
        }
        return SearchEngine.isEmpty(set) ? nil : set
    }

    /// The records a word matches at a tier, in the name (field 0) or anywhere (`wordBits`).
    private func wordSet(_ word: Word, _ number: Int, _ field: Int, _ tier: SearchTier) -> Ranks {
        let key = number * 6 + field * 3 + tier.rawValue
        if let known = word.sets[key] {
            return known
        }
        let group = index.groups[number]
        var set: Ranks
        if field == 1 {
            set = wordSet(word, number, 0, tier)
            if !group.placeOffsets.isEmpty {
                addPlaces(of: word, group, tier, to: &set)
            }
        } else {
            switch tier {
            case .exact:
                set = Ranks(repeating: 0, count: group.words)
                if let id = word.exact {
                    SearchEngine.addNames(group, id..<(id + 1), to: &set)
                }
                for ids in word.expansions {
                    addExpansion(ids, group, places: false, to: &set)
                }
            case .prefix:
                set = wordSet(word, number, 0, .exact)
                SearchEngine.addNames(group, word.prefix, to: &set)
            case .fuzzy:
                set = wordSet(word, number, 0, .prefix)
                for range in word.typos(index) {
                    SearchEngine.addNames(group, range, to: &set)
                }
            }
        }
        word.sets[key] = set
        return set
    }

    /// Adds the records whose names have a word of a range (`setPostings`).
    private static func addNames(_ group: SearchGroup, _ ids: Range<Int>, to set: inout Ranks) {
        if ids.isEmpty {
            return
        }
        for at in Int(group.nameOffsets[ids.lowerBound])..<Int(group.nameOffsets[ids.upperBound]) {
            let rank = Int(group.namePosts[at])
            set[rank >> 6] |= 1 << UInt64(rank & 63)
        }
    }

    /// Adds the records in places that have a word of a range (`setPlaces`).
    private func addPlaces(_ group: SearchGroup, _ ids: Range<Int>, to set: inout Ranks) {
        if ids.isEmpty || group.placeOffsets.isEmpty {
            return
        }
        for at in Int(index.placeOffsets[ids.lowerBound])..<Int(index.placeOffsets[ids.upperBound]) {
            let place = Int(index.placeOwners[at])
            for post in Int(group.placeOffsets[place])..<Int(group.placeOffsets[place + 1]) {
                let rank = Int(group.placeRanks[post])
                set[rank >> 6] |= 1 << UInt64(rank & 63)
            }
        }
    }

    /// Adds the records whose place matches a word at a tier (`placeBits`).
    private func addPlaces(of word: Word, _ group: SearchGroup, _ tier: SearchTier, to set: inout Ranks) {
        if let id = word.exact {
            addPlaces(group, id..<(id + 1), to: &set)
        }
        for ids in word.expansions {
            addExpansion(ids, group, places: true, to: &set)
        }
        if tier >= .prefix {
            addPlaces(group, word.prefix, to: &set)
        }
        if tier == .fuzzy {
            for range in word.typos(index) {
                addPlaces(group, range, to: &set)
            }
        }
    }

    /// Adds the records that have every word of an expansion, in names or in places
    /// (`addExpansion`).
    private func addExpansion(_ ids: [Int], _ group: SearchGroup, places: Bool, to set: inout Ranks) {
        var all: Ranks?
        for id in ids {
            var one = Ranks(repeating: 0, count: group.words)
            if places {
                addPlaces(group, id..<(id + 1), to: &one)
            } else {
                SearchEngine.addNames(group, id..<(id + 1), to: &one)
            }
            if var have = all {
                SearchEngine.keep(one, in: &have)
                all = have
            } else {
                all = one
            }
        }
        if let found = all {
            SearchEngine.add(found, to: &set)
        }
    }

    // Where a name matched --------------------------------------------------------------

    /// The [start, end) positions of a name that match the typed words, joined and in order
    /// (`highlight`).
    static func highlight(_ name: [UInt16], _ words: [PhraseWord], _ tier: SearchTier) -> [Range<Int>] {
        var spans: [[Int]]? = []
        let parts = SearchText.tokenize(name, spans: &spans)
        let places = spans ?? []
        var ranges: [Range<Int>] = []
        func mark(_ at: Int, _ units: Int) {
            guard units > 0, at < places.count, let start = places[at].first else {
                return
            }
            let end = places[at][min(units, places[at].count - 1)]
            if end > start {
                ranges.append(start..<end)
            }
        }
        // What each word of the name abbreviates, where it does.
        let abbreviates: [[[SearchWord]]] = parts.indices.map { at in
            SearchText.rules(startingWith: parts[at]).filter { rule in
                rule.short.count == 1 && SearchText.holds(rule, parts, from: 0, to: parts.count, at: at)
            }.map { $0.long }
        }
        for word in words {
            for (at, part) in parts.enumerated() {
                if part == word.text {
                    mark(at, part.count)
                } else if part.starts(with: word.text) {
                    mark(at, word.text.count)
                } else if abbreviates[at].contains(where: { long in long.contains { $0.starts(with: word.text) } }) {
                    mark(at, part.count)
                } else if tier == .fuzzy, word.budget > 0, !SearchText.isNumeric(word.text) {
                    let near = prefixDistance(word.text, part)
                    if near.distance <= word.budget {
                        mark(at, near.length)
                    }
                }
            }
            for expansion in SearchText.expansions(of: word.text) where expansion.count <= parts.count {
                for at in 0...(parts.count - expansion.count) where Array(parts[at..<(at + expansion.count)]) == expansion {
                    for step in expansion.indices {
                        mark(at + step, expansion[step].count)
                    }
                }
            }
        }
        ranges.sort { $0.lowerBound == $1.lowerBound ? $0.upperBound < $1.upperBound : $0.lowerBound < $1.lowerBound }
        var merged: [Range<Int>] = []
        for range in ranges {
            if let last = merged.last, range.lowerBound <= last.upperBound {
                merged[merged.count - 1] = last.lowerBound..<max(last.upperBound, range.upperBound)
            } else {
                merged.append(range)
            }
        }
        return merged
    }
}
