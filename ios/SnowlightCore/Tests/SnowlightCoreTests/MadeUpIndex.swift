import Foundation
@testable import SnowlightCore

/// A search index of a test's own schools and towns, in the bytes the site's builder writes them in
/// (web/src/search/encode.ts), for what the made-up index of search.json is too small to show: a town
/// of more schools than are listed, and two towns of one name. Every name here is invented. The app's
/// reader checks every part of it as it checks the site's (Search/SearchFile.swift), so an index
/// written wrong is no index and fails its test.
struct MadeUpIndex {
    private struct Entry {
        let kind: SearchKind
        let id: String
        let name: String
        let sub: String
        let state: String
        let latitude: Double
        let longitude: Double
        let weight: Int
    }

    private var entries: [Entry] = []

    /// A school of the town "Town, ST"; its id is made of its place in the list.
    mutating func school(_ name: String, in town: String, at spot: (Double, Double), pupils: Int) {
        add(.school, String(990_000_000_001 + entries.count), name, town, String(town.suffix(2)), spot, pupils)
    }

    mutating func city(_ name: String, state: String, at spot: (Double, Double), people: Int) {
        let whole = SearchStates.all.first { $0.code == state }?.name ?? state
        add(.city, String(9_000_001 + entries.count), name, whole, state, spot, people)
    }

    private mutating func add(_ kind: SearchKind, _ id: String, _ name: String, _ sub: String, _ state: String, _ spot: (Double, Double), _ weight: Int) {
        entries.append(Entry(kind: kind, id: id, name: name, sub: sub, state: state, latitude: spot.0, longitude: spot.1, weight: weight))
    }

    /// The file, inflated.
    var bytes: Data {
        let groups: [[SearchKind]] = [[.school, .district], [.city], [.zip]]
        let records = groups.flatMap { kinds in entries.filter { kinds.contains($0.kind) } }
        let subs = Array(Set(records.map { $0.sub })).sorted()
        /// How much of a place's line names it: "Wrenwood" of "Wrenwood, PA"; nothing of a city's state.
        let named = subs.map { sub in
            records.contains { $0.kind == .school && $0.sub == sub } ? sub.utf16.count - ", PA".utf16.count : 0
        }
        var words: Set<SearchWord> = []
        for text in records.map({ $0.name }) + zip(subs, named).map({ String($0.prefix($1)) }) {
            let own = SearchText.tokenize(text)
            words.formUnion(SearchText.expanded(own, from: 0, to: own.count) { SearchText.rules(startingWith: $0) })
        }
        let dictionary = words.sorted { $0.lexicographicallyPrecedes($1) }

        var weights: [Int] = []
        var steps: [Int] = []
        var subSteps: [Int] = []
        var ids: [UInt8] = []
        var last: [String: (Int, Int)] = [:]
        var before = (0, 0)
        var subBefore = 0
        for record in records {
            weights.append(Int((log2(1 + Double(record.weight)) * 128).rounded()))
            let here = (Int((record.latitude * 10_000).rounded()), Int((record.longitude * 10_000).rounded()))
            let from = last[record.sub] ?? before
            steps += [MadeUpIndex.zigzag(here.0 - from.0), MadeUpIndex.zigzag(here.1 - from.1)]
            last[record.sub] = here
            before = here
            let sub = subs.firstIndex(of: record.sub) ?? 0
            subSteps.append(MadeUpIndex.zigzag(sub - subBefore))
            subBefore = sub
            ids += [0, 0] + MadeUpIndex.varint(record.id.utf8.count) + Array(record.id.utf8)
        }
        let codes = records.map { record in
            UInt8(record.kind.rawValue << 6 | (SearchStates.all.firstIndex { $0.code == record.state } ?? 0))
        }
        let sections: [[UInt8]] = [
            MadeUpIndex.lines(records.map { $0.name }),
            MadeUpIndex.lines(subs),
            named.flatMap { MadeUpIndex.varint($0) },
            subSteps.flatMap { MadeUpIndex.varint($0) },
            codes,
            MadeUpIndex.planes(weights, 2),
            MadeUpIndex.planes(steps, 3),
            ids,
            dictionary.map { _ in 0 },
            MadeUpIndex.lines(dictionary.map { String(decoding: $0, as: UTF16.self) }),
            MadeUpIndex.lines(records.map { _ in "" }),
        ]

        let counts = groups.map { kinds in records.filter { kinds.contains($0.kind) }.count }
        var out = Array("SLSI".utf8) + MadeUpIndex.little(2, 2) + MadeUpIndex.little(SearchText.version, 2)
        out += ([records.count, subs.count, dictionary.count] + counts).flatMap { MadeUpIndex.little($0, 4) }
        // Four decimals, no group whose ids are its names, and how many sections there are.
        out += [4, 0] + MadeUpIndex.little(sections.count, 2) + [0, 0, 0, 0]
        var offset = out.count + sections.count * 8
        for section in sections {
            out += MadeUpIndex.little(offset, 4) + MadeUpIndex.little(section.count, 4)
            offset += section.count
        }
        return Data(out + sections.joined())
    }

    private static func little(_ value: Int, _ bytes: Int) -> [UInt8] {
        return (0..<bytes).map { UInt8(value >> (8 * $0) & 0xFF) }
    }

    /// Numbers a byte at a time: every lowest byte, then every next one.
    private static func planes(_ values: [Int], _ bytes: Int) -> [UInt8] {
        return (0..<bytes).flatMap { plane in values.map { UInt8($0 >> (8 * plane) & 0xFF) } }
    }

    private static func lines(_ texts: [String]) -> [UInt8] {
        return Array(texts.map { $0 + "\n" }.joined().utf8)
    }

    private static func zigzag(_ value: Int) -> Int {
        return value >= 0 ? value * 2 : -value * 2 - 1
    }

    private static func varint(_ value: Int) -> [UInt8] {
        var left = value
        var out: [UInt8] = []
        while left >= 0x80 {
            out.append(UInt8(left & 0x7F | 0x80))
            left >>= 7
        }
        return out + [UInt8(left)]
    }
}
