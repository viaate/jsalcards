import Foundation

// Reads the site's search index (web/src/search/format.ts, decode.ts), ported: the file's
// layout, and the lists queries run on, built once when it is read. The file carries the
// names, the places and the dictionary, but no list of who has which word: those are made here
// by splitting every name again with the rules the builder used (SearchText.swift), which keeps
// the download small. Inside each group the records are ranked by weight, heaviest first, and
// every list of a group is by that rank, so the first matches in rank order are the heaviest.
//
// The file is untrusted: every length and every place in it is checked before it is used, and
// anything out of form refuses the whole file (`SearchIndex.read` gives nil). Held to the site
// by the golden family search.json (SearchTests), whose index the site's own builder wrote.

/// What a record is (`KIND_CODES`, in the order stored).
enum SearchKind: Int {
    case school = 0
    case district = 1
    case city = 2
    case zip = 3
}

/// The groups results rank in: schools with districts, cities, ZIP codes (`GROUP_NAMES`).
enum SearchGroupName: Int, CaseIterable {
    case schools = 0
    case cities = 1
    case zips = 2
}

/// The file is not an index this app reads.
private struct Refused: Error {}

/// One group's records, by rank (`GroupData`).
struct SearchGroup {
    let size: Int
    /// 64 bit words in a set of this group's ranks.
    let words: Int
    /// Rank to the record's place in the file.
    let file: [Int32]
    /// Rank to kind and state: kind << 6 | state.
    let kindState: [UInt8]
    /// Rank to how many words the name is with abbreviations spelled out.
    let canon: [UInt8]
    /// The same for its shown name; 0 where it has none.
    let shownCanon: [UInt8]
    /// Rank to its weight's code: log2(1 + weight) times 128.
    let weight: [UInt16]
    /// Word id to the start of its ranks in `namePosts` (one more than there are words).
    let nameOffsets: [Int32]
    /// Ranks of the records whose name has each word.
    let namePosts: [Int32]
    /// Place to the start of its ranks in `placeRanks`; empty where places are not searched.
    let placeOffsets: [Int32]
    let placeRanks: [Int32]
}

/// A record as an answer shows it (`RecordView`).
struct SearchRecord: Equatable {
    let kind: SearchKind
    let id: String
    let name: String
    /// The name as the site shows it, where the written one is not found by all its words.
    let shown: String?
    /// The second line, "Lancaster, PA"; may be empty.
    let sub: String
    /// The state's USPS code.
    let state: String
    let latitude: Double
    let longitude: Double
}

struct SearchIndex {
    let recordCount: Int
    let dictionary: SearchDictionary
    let trie: SearchTrie
    let groups: [SearchGroup]
    /// Word id to the start of its places in `placeOwners`.
    let placeOffsets: [Int32]
    /// The places (`subs`) whose name has each word.
    let placeOwners: [Int32]
    private let names: Lines
    private let shown: Lines
    private let subs: Lines
    private let recordSub: [Int32]
    private let kindState: [UInt8]
    private let latitudes: [Int32]
    private let longitudes: [Int32]
    private let scale: Double
    private let ids: IdColumn

    /// Reads an index's inflated bytes; nil for anything that is not one this app reads.
    static func read(_ data: Data) -> SearchIndex? {
        return try? SearchIndex([UInt8](data))
    }

    // Records --------------------------------------------------------------------------

    func name(_ file: Int) -> [UInt16] {
        return names.units(file)
    }

    /// A record's shown name, empty where it has none.
    func shownName(_ file: Int) -> [UInt16] {
        return shown.units(file)
    }

    func latitude(_ file: Int) -> Double {
        return Double(latitudes[file]) / scale
    }

    func longitude(_ file: Int) -> Double {
        return Double(longitudes[file]) / scale
    }

    func record(_ file: Int) -> SearchRecord? {
        let both = kindState[file]
        guard let kind = SearchKind(rawValue: Int(both >> 6)), let state = SearchStates.code(Int(both & 63)) else {
            return nil
        }
        let name = names.text(file)
        let shownName = shown.text(file)
        return SearchRecord(
            kind: kind,
            id: ids.id(file) ?? name,
            name: name,
            shown: shownName.isEmpty ? nil : shownName,
            sub: subs.text(Int(recordSub[file])),
            state: state,
            latitude: latitude(file),
            longitude: longitude(file)
        )
    }

    /// The places in the file of the `most` schools nearest a point, nearest first: flat-earth
    /// distance, as the site's own (NearView). Every school is looked at, districts are not.
    func nearestSchools(_ latitude: Double, _ longitude: Double, _ most: Int) -> [Int] {
        let group = groups[SearchGroupName.schools.rawValue]
        let across = cos((latitude * Double.pi) / 180)
        /// The nearest so far, nearest first.
        var best: [(distance: Double, file: Int)] = []
        for rank in 0..<group.size where group.kindState[rank] >> 6 == UInt8(SearchKind.school.rawValue) {
            let file = Int(group.file[rank])
            let north = Double(latitudes[file]) / scale - latitude
            let east = (Double(longitudes[file]) / scale - longitude) * across
            let distance = north * north + east * east
            if best.count == most, let last = best.last, distance >= last.distance {
                continue
            }
            let at = best.firstIndex { distance < $0.distance } ?? best.count
            best.insert((distance: distance, file: file), at: at)
            if best.count > most {
                best.removeLast()
            }
        }
        return best.map { $0.file }
    }

    // Reading the file -----------------------------------------------------------------

    /// `MAGIC`, 'SLSI' as a little-endian number.
    private static let magic = 0x49534C53
    /// `FORMAT_VERSION`.
    private static let format = 2
    private static let headerBytes = 40
    private static let sectionCount = 11
    private static let heaviest = 4095
    /// `GROUP_OF_KIND`.
    private static let groupOfKind = [0, 0, 1, 2]

    private init(_ bytes: [UInt8]) throws {
        let header = try Header(bytes)
        let count = header.records
        let tokens = header.tokens
        let dictionary = try SearchIndex.dictionary(shared: header.section(bytes, 8), suffixes: header.section(bytes, 9), count: tokens)
        guard let trie = SearchTrie(dictionary) else {
            throw Refused()
        }
        let names = try Lines(header.section(bytes, 0), count: count)
        let shown = try Lines(header.section(bytes, 10), count: count)
        let subs = try Lines(header.section(bytes, 1), count: header.subs)

        let subLengths = try SearchIndex.varints(header.section(bytes, 2), count: header.subs)
        let recordSub = try SearchIndex.recordSubs(header.section(bytes, 3), count: count, subs: header.subs)
        let kindState = Array(header.section(bytes, 4))
        let weights = Array(header.section(bytes, 5))
        guard kindState.count == count, weights.count == count * 2 else {
            throw Refused()
        }
        let places = try SearchIndex.coordinates(Array(header.section(bytes, 6)), count: count, recordSub: recordSub, subs: header.subs)

        var splitter = Splitter(dictionary)
        var starts = [Int32](repeating: 0, count: count + 1)
        var canon = [UInt8](repeating: 0, count: count)
        var shownCanon = [UInt8](repeating: 0, count: count)
        for record in 0..<count {
            let begin = splitter.ids.count
            canon[record] = try splitter.add(names.bytes, names.range(record))
            let also = shown.range(record)
            if !also.isEmpty {
                let own = splitter.ids.count
                shownCanon[record] = try splitter.add(shown.bytes, also)
                splitter.keepNew(from: begin, own: own)
            }
            starts[record + 1] = Int32(splitter.ids.count)
        }

        var rankOf = [Int32](repeating: 0, count: count)
        var groups: [SearchGroup] = []
        var from = 0
        for (group, size) in header.groups.enumerated() {
            let to = from + size
            groups.append(try SearchIndex.group(
                group, from: from, to: to, count: count, weights: weights, kindState: kindState, canon: canon, shownCanon: shownCanon,
                ids: splitter.ids, starts: starts, recordSub: recordSub, tokens: tokens, subs: header.subs, rankOf: &rankOf
            ))
            from = to
        }

        // The words of the part of each place that names it (`buildPlaces`).
        var owners: [Int32] = []
        var placeSplitter = Splitter(dictionary)
        for sub in 0..<header.subs {
            let length = Int(subLengths[sub])
            if length == 0 {
                continue
            }
            let units = subs.units(sub)
            guard length <= units.count else {
                throw Refused()
            }
            let before = placeSplitter.ids.count
            let part = Array(String(decoding: units.prefix(length), as: UTF16.self).utf8)
            _ = try placeSplitter.add(part, 0..<part.count)
            for _ in before..<placeSplitter.ids.count {
                owners.append(Int32(sub))
            }
        }
        let byWord = SearchIndex.inverted(placeSplitter.ids, keys: tokens)

        recordCount = count
        self.dictionary = dictionary
        self.trie = trie
        self.groups = groups
        placeOffsets = byWord.offsets
        placeOwners = byWord.values.map { owners[Int($0)] }
        self.names = names
        self.shown = shown
        self.subs = subs
        self.recordSub = recordSub
        self.kindState = kindState
        latitudes = places.latitudes
        longitudes = places.longitudes
        var scale = 1.0
        for _ in 0..<header.decimals {
            scale *= 10
        }
        self.scale = scale
        ids = try IdColumn(Array(header.section(bytes, 7)), groups: header.groups, flags: header.idFlags)
    }

    /// The file's header and where its sections lie (`readHeader`).
    private struct Header {
        let records: Int
        let subs: Int
        let tokens: Int
        let groups: [Int]
        let decimals: Int
        let idFlags: Int
        private let sections: [Range<Int>]

        init(_ bytes: [UInt8]) throws {
            guard bytes.count >= SearchIndex.headerBytes + SearchIndex.sectionCount * 8 else {
                throw Refused()
            }
            func u16(_ at: Int) -> Int {
                return Int(bytes[at]) | Int(bytes[at + 1]) << 8
            }
            func u32(_ at: Int) -> Int {
                return u16(at) | u16(at + 2) << 16
            }
            guard u32(0) == SearchIndex.magic, u16(4) == SearchIndex.format, u16(6) == SearchText.version, u16(34) == SearchIndex.sectionCount else {
                throw Refused()
            }
            records = u32(8)
            subs = u32(12)
            tokens = u32(16)
            groups = [u32(20), u32(24), u32(28)]
            decimals = Int(bytes[32])
            idFlags = Int(bytes[33])
            // A record, a place and a word each take at least a byte of the file.
            guard groups.reduce(0, +) == records, decimals <= 7, records <= bytes.count, subs <= bytes.count, tokens <= bytes.count else {
                throw Refused()
            }
            var found: [Range<Int>] = []
            for section in 0..<SearchIndex.sectionCount {
                let offset = u32(SearchIndex.headerBytes + section * 8)
                let length = u32(SearchIndex.headerBytes + section * 8 + 4)
                guard offset + length <= bytes.count else {
                    throw Refused()
                }
                found.append(offset..<(offset + length))
            }
            sections = found
        }

        func section(_ bytes: [UInt8], _ index: Int) -> ArraySlice<UInt8> {
            return bytes[sections[index]]
        }
    }

    /// Texts one after another, each ended by a line feed (`lineStarts`), kept as UTF-8.
    struct Lines {
        let bytes: [UInt8]
        private let starts: [Int32]

        fileprivate init(_ section: ArraySlice<UInt8>, count: Int) throws {
            // The site's decoder refuses bytes that are not UTF-8 (`fatal: true`).
            guard String(bytes: section, encoding: .utf8) != nil else {
                throw Refused()
            }
            let all = Array(section)
            var starts = [Int32](repeating: 0, count: count + 1)
            var line = 0
            for at in all.indices where all[at] == 0x0A {
                line += 1
                guard line <= count else {
                    throw Refused()
                }
                starts[line] = Int32(at + 1)
            }
            guard line == count, Int(starts[count]) == all.count else {
                throw Refused()
            }
            bytes = all
            self.starts = starts
        }

        func range(_ line: Int) -> Range<Int> {
            return Int(starts[line])..<(Int(starts[line + 1]) - 1)
        }

        func text(_ line: Int) -> String {
            return String(decoding: bytes[range(line)], as: UTF8.self)
        }

        func units(_ line: Int) -> [UInt16] {
            let part = bytes[range(line)]
            if part.allSatisfy({ $0 < 0x80 }) {
                return part.map { UInt16($0) }
            }
            return Array(String(decoding: part, as: UTF8.self).utf16)
        }
    }

    /// The dictionary, each word written as what it shares with the one before it and the rest
    /// (`readDictionary`).
    private static func dictionary(shared: ArraySlice<UInt8>, suffixes: ArraySlice<UInt8>, count: Int) throws -> SearchDictionary {
        guard shared.count == count else {
            throw Refused()
        }
        let rests = try Lines(suffixes, count: count)
        var units: [UInt16] = []
        var offsets: [Int32] = [0]
        offsets.reserveCapacity(count + 1)
        var before = 0..<0
        for (word, same) in shared.enumerated() {
            guard Int(same) <= before.count else {
                throw Refused()
            }
            let start = units.count
            for at in before.lowerBound..<(before.lowerBound + Int(same)) {
                units.append(units[at])
            }
            units.append(contentsOf: rests.units(word))
            before = start..<units.count
            guard units.count <= Int(Int32.max) else {
                throw Refused()
            }
            offsets.append(Int32(units.count))
        }
        return SearchDictionary(units: units, offsets: offsets)
    }

    /// One number of a section, 7 bits a byte, lowest first (`ByteReader.varint`).
    fileprivate static func varint(_ bytes: [UInt8], _ at: inout Int) throws -> Int {
        var value = 0
        var shift = 0
        while shift < 35 {
            guard at < bytes.count else {
                throw Refused()
            }
            let byte = Int(bytes[at])
            at += 1
            value |= (byte & 0x7F) << shift
            if byte < 0x80 {
                guard value <= Int(UInt32.max) else {
                    throw Refused()
                }
                return value
            }
            shift += 7
        }
        throw Refused()
    }

    private static func varints(_ section: ArraySlice<UInt8>, count: Int) throws -> [UInt32] {
        let bytes = Array(section)
        var out = [UInt32](repeating: 0, count: count)
        var at = 0
        for line in 0..<count {
            out[line] = UInt32(try varint(bytes, &at))
        }
        guard at == bytes.count else {
            throw Refused()
        }
        return out
    }

    /// A signed number written as an unsigned one (`unzigzag`).
    private static func unzigzag(_ value: Int) -> Int {
        return (value >> 1) ^ -(value & 1)
    }

    private static func recordSubs(_ section: ArraySlice<UInt8>, count: Int, subs: Int) throws -> [Int32] {
        let steps = try varints(section, count: count)
        var out = [Int32](repeating: 0, count: count)
        var here = 0
        for record in 0..<count {
            here += unzigzag(Int(steps[record]))
            guard here >= 0, here < subs else {
                throw Refused()
            }
            out[record] = Int32(here)
        }
        return out
    }

    /// Each record's place, written as its distance from the last record of the same place name,
    /// or from the record before it (`readCoords`), in three planes of bytes.
    private static func coordinates(_ planes: [UInt8], count: Int, recordSub: [Int32], subs: Int) throws -> (latitudes: [Int32], longitudes: [Int32]) {
        let plane = 2 * count
        guard planes.count == 3 * plane else {
            throw Refused()
        }
        var latitudes = [Int32](repeating: 0, count: count)
        var longitudes = [Int32](repeating: 0, count: count)
        /// The last record of each place name, or -1.
        var last = [Int32](repeating: -1, count: subs)
        for record in 0..<count {
            func step(_ at: Int) -> Int {
                return unzigzag(Int(planes[at]) | Int(planes[plane + at]) << 8 | Int(planes[2 * plane + at]) << 16)
            }
            let sub = Int(recordSub[record])
            let near = last[sub] >= 0 ? Int(last[sub]) : record - 1
            let latitude = (near < 0 ? 0 : Int(latitudes[near])) + step(2 * record)
            let longitude = (near < 0 ? 0 : Int(longitudes[near])) + step(2 * record + 1)
            guard let north = Int32(exactly: latitude), let east = Int32(exactly: longitude) else {
                throw Refused()
            }
            latitudes[record] = north
            longitudes[record] = east
            last[sub] = Int32(record)
        }
        return (latitudes, longitudes)
    }

    // Building the lists ---------------------------------------------------------------

    /// One group: its records ranked by weight, ties in file order (`rankGroup`), and the ranks
    /// that have each word (`buildPostings`) and each place (`invert`, schools only).
    private static func group(
        _ group: Int, from: Int, to: Int, count: Int, weights: [UInt8], kindState: [UInt8], canon: [UInt8], shownCanon: [UInt8],
        ids: [Int32], starts: [Int32], recordSub: [Int32], tokens: Int, subs: Int, rankOf: inout [Int32]
    ) throws -> SearchGroup {
        let size = to - from
        func weight(_ record: Int) -> Int {
            return Int(weights[record]) | Int(weights[count + record]) << 8
        }
        var next = [Int](repeating: 0, count: heaviest + 2)
        for record in from..<to {
            guard groupOfKind[Int(kindState[record] >> 6)] == group, weight(record) <= heaviest else {
                throw Refused()
            }
            next[heaviest - weight(record) + 1] += 1
        }
        for bucket in 0...heaviest {
            next[bucket + 1] += next[bucket]
        }
        var file = [Int32](repeating: 0, count: size)
        for record in from..<to {
            let bucket = heaviest - weight(record)
            file[next[bucket]] = Int32(record)
            rankOf[record] = Int32(next[bucket])
            next[bucket] += 1
        }

        var offsets = [Int32](repeating: 0, count: tokens + 1)
        for at in Int(starts[from])..<Int(starts[to]) {
            offsets[Int(ids[at]) + 1] += 1
        }
        for word in 0..<tokens {
            offsets[word + 1] += offsets[word]
        }
        var cursor = offsets
        var posts = [Int32](repeating: 0, count: Int(offsets[tokens]))
        for record in from..<to {
            for at in Int(starts[record])..<Int(starts[record + 1]) {
                let word = Int(ids[at])
                posts[Int(cursor[word])] = rankOf[record]
                cursor[word] += 1
            }
        }
        var places: (offsets: [Int32], values: [Int32]) = ([], [])
        if group == SearchGroupName.schools.rawValue {
            places = inverted(file.map { recordSub[Int($0)] }, keys: subs)
        }
        return SearchGroup(
            size: size,
            words: (size + 63) / 64,
            file: file,
            kindState: file.map { kindState[Int($0)] },
            canon: file.map { canon[Int($0)] },
            shownCanon: file.map { shownCanon[Int($0)] },
            weight: file.map { UInt16(weight(Int($0))) },
            nameOffsets: offsets,
            namePosts: posts,
            placeOffsets: places.offsets,
            placeRanks: places.values
        )
    }

    /// For each key, the positions whose key it is, in order (`invert`, a counting sort).
    private static func inverted(_ list: [Int32], keys: Int) -> (offsets: [Int32], values: [Int32]) {
        var offsets = [Int32](repeating: 0, count: keys + 1)
        for key in list {
            offsets[Int(key) + 1] += 1
        }
        for key in 0..<keys {
            offsets[key + 1] += offsets[key]
        }
        var cursor = offsets
        var values = [Int32](repeating: 0, count: list.count)
        for (at, key) in list.enumerated() {
            values[Int(cursor[Int(key)])] = Int32(at)
            cursor[Int(key)] += 1
        }
        return (offsets, values)
    }

    /// Splits names into the ids of the words they are indexed under (`IdTokenizer` and
    /// `TokenTable`): a word is found in the dictionary by its hash, with no text made for it.
    private struct Splitter {
        private(set) var ids: [Int32] = []
        private let units: [UInt16]
        private let offsets: [Int32]
        /// Word ids by hash, open addressing; -1 for an empty place.
        private let table: [Int32]
        private let mask: Int
        private var word: [UInt16] = []
        private let rules: [Int32: [AbbreviationRule<Int32>]]
        /// Whether each word starts some abbreviation.
        private let startsRule: [Bool]

        init(_ dictionary: SearchDictionary) {
            units = dictionary.units
            offsets = dictionary.offsets
            let count = dictionary.count
            var size = 1024
            while size < count * 2 {
                size *= 2
            }
            mask = size - 1
            var table = [Int32](repeating: -1, count: size)
            for id in 0..<count {
                var at = Splitter.hash(dictionary.units, Int(dictionary.offsets[id])..<Int(dictionary.offsets[id + 1])) & (size - 1)
                while table[at] >= 0 {
                    at = (at + 1) & (size - 1)
                }
                table[at] = Int32(id)
            }
            self.table = table
            var rules: [Int32: [AbbreviationRule<Int32>]] = [:]
            var startsRule = [Bool](repeating: false, count: count)
            func ids(_ words: [SearchWord]) -> [Int32] {
                return words.map { Splitter.find($0, table: table, units: dictionary.units, offsets: dictionary.offsets) }
            }
            for rule in SearchText.abbreviations {
                let short = ids(rule.short)
                // An abbreviation that is not in the dictionary is in no name.
                guard let first = short.first, !short.contains(-1) else {
                    continue
                }
                let place = rule.place.map { place in
                    RulePlace(endsOrBefore: ids(place.endsOrBefore).filter { $0 >= 0 }, notAfter: ids(place.notAfter).filter { $0 >= 0 })
                }
                rules[first, default: []].append(AbbreviationRule(short: short, long: ids(rule.long), place: place))
                startsRule[Int(first)] = true
            }
            self.rules = rules
            self.startsRule = startsRule
        }

        private static func hash(_ units: [UInt16], _ range: Range<Int>) -> Int {
            var value: UInt32 = 0x811C9DC5
            for at in range {
                value = (value ^ UInt32(units[at])) &* 0x01000193
            }
            return Int(value)
        }

        /// The id of a word, or -1.
        private static func find(_ word: SearchWord, table: [Int32], units: [UInt16], offsets: [Int32]) -> Int32 {
            let mask = table.count - 1
            var at = hash(word, 0..<word.count) & mask
            while table[at] >= 0 {
                let id = Int(table[at])
                let start = Int(offsets[id])
                if Int(offsets[id + 1]) - start == word.count {
                    var same = true
                    for place in 0..<word.count where units[start + place] != word[place] {
                        same = false
                        break
                    }
                    if same {
                        return table[at]
                    }
                }
                at = (at + 1) & mask
            }
            return -1
        }

        /// Adds the word gathered so far.
        private mutating func push() {
            if word.count > SearchText.longestWord {
                word.removeLast(word.count - SearchText.longestWord)
            }
            ids.append(Splitter.find(word, table: table, units: units, offsets: offsets))
            word.removeAll(keepingCapacity: true)
        }

        /// Splits an ASCII text (`scanAscii`); false at the first character that is not one.
        private mutating func scan(_ bytes: [UInt8], _ range: Range<Int>) -> Bool {
            word.removeAll(keepingCapacity: true)
            var run = 0
            for at in range {
                let byte = UInt16(bytes[at])
                if byte >= 128 {
                    return false
                }
                switch SearchText.kind(byte) {
                case .keep:
                    word.append(byte)
                    run += 1
                case .upper:
                    word.append(byte + 32)
                    run += 1
                case .drop:
                    break
                case .period where run == 1:
                    run = 0
                case .period, .separator, .ampersand:
                    if !word.isEmpty {
                        push()
                    }
                    run = 0
                    if byte == 0x26 {
                        word.append(contentsOf: SearchText.and)
                        push()
                    }
                }
            }
            if !word.isEmpty {
                push()
            }
            return true
        }

        /// Adds the ids a text is indexed under, and gives how many words it is with
        /// abbreviations spelled out. A word that is not in the dictionary refuses the file.
        mutating func add(_ bytes: [UInt8], _ range: Range<Int>) throws -> UInt8 {
            let begin = ids.count
            if !scan(bytes, range) {
                ids.removeLast(ids.count - begin)
                word.removeAll(keepingCapacity: true)
                for one in SearchText.tokenize(Array(String(decoding: bytes[range], as: UTF8.self).utf16)) {
                    ids.append(Splitter.find(one, table: table, units: units, offsets: offsets))
                }
            }
            let stop = ids.count
            var abbreviated = false
            var repeated = false
            for at in begin..<stop {
                let id = ids[at]
                if id < 0 {
                    throw Refused()
                }
                if startsRule[Int(id)] {
                    abbreviated = true
                }
                for before in begin..<at where ids[before] == id {
                    repeated = true
                }
            }
            if !abbreviated, !repeated {
                return UInt8(min(stop - begin, 255))
            }
            let own = Array(ids[begin..<stop])
            let full = SearchText.expanded(own, from: 0, to: own.count) { rules[$0] ?? [] }
            let count = SearchText.expandedLength(own, from: 0, to: own.count) { rules[$0] ?? [] }
            guard !full.contains(-1) else {
                throw Refused()
            }
            ids.removeLast(stop - begin)
            ids.append(contentsOf: full)
            return UInt8(count)
        }

        /// Drops from `own` on the ids already in [begin, own): the words of a record's shown
        /// name that its written name has too (`keepNew`).
        mutating func keepNew(from begin: Int, own: Int) {
            let first = ids[begin..<own]
            let new = ids[own...].filter { !first.contains($0) }
            ids.removeLast(ids.count - own)
            ids.append(contentsOf: new)
        }
    }

    /// The records' ids (`IdColumn`): each written as how far it is past the one before it, or
    /// as what it shares with it and the rest; read again from the nearest of a few kept places
    /// when an answer needs one.
    private struct IdColumn {
        private static let step = 64
        private let bytes: [UInt8]
        private let flags: Int
        private let starts: [Int]
        private var firstMark: [Int] = []
        private var positions: [Int32] = []
        private var before: [String] = []

        init(_ bytes: [UInt8], groups: [Int], flags: Int) throws {
            self.bytes = bytes
            self.flags = flags
            var starts: [Int] = []
            var file = 0
            var at = 0
            for (group, count) in groups.enumerated() {
                starts.append(file)
                firstMark.append(positions.count)
                if flags & (1 << group) == 0 {
                    var id = ""
                    for record in 0..<count {
                        if record % IdColumn.step == 0 {
                            positions.append(Int32(at))
                            before.append(id)
                        }
                        id = try IdColumn.next(bytes, &at, after: id)
                    }
                }
                file += count
            }
            guard at == bytes.count else {
                throw Refused()
            }
            self.starts = starts
        }

        /// The id written at `at`, after the one before it.
        private static func next(_ bytes: [UInt8], _ at: inout Int, after id: String) throws -> String {
            let step = try SearchIndex.varint(bytes, &at)
            if step > 0 {
                let digits = Array(id.utf8)
                guard !digits.isEmpty, digits.count <= 15, digits.allSatisfy({ $0 >= 0x30 && $0 <= 0x39 }) else {
                    throw Refused()
                }
                let number = String(digits.reduce(0) { $0 * 10 + Int($1 - 0x30) } + step)
                return String(repeating: "0", count: max(0, digits.count - number.utf8.count)) + number
            }
            let same = try SearchIndex.varint(bytes, &at)
            let length = try SearchIndex.varint(bytes, &at)
            let units = Array(id.utf16)
            guard same <= units.count, at + length <= bytes.count,
                  let rest = String(bytes: bytes[at..<(at + length)], encoding: .utf8) else {
                throw Refused()
            }
            at += length
            return String(decoding: units.prefix(same), as: UTF16.self) + rest
        }

        /// A record's id, or nil where its group's ids are its names.
        func id(_ file: Int) -> String? {
            guard let group = starts.lastIndex(where: { $0 <= file }), flags & (1 << group) == 0 else {
                return nil
            }
            let record = file - starts[group]
            let mark = firstMark[group] + record / IdColumn.step
            guard mark < positions.count else {
                return nil
            }
            var at = Int(positions[mark])
            var id = before[mark]
            for _ in 0...(record % IdColumn.step) {
                guard let next = try? IdColumn.next(bytes, &at, after: id) else {
                    return nil
                }
                id = next
            }
            return id
        }
    }
}
