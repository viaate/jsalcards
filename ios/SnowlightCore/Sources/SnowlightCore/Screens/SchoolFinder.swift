import Foundation

// Which of the search's answers become rows on the Pick screen and in the Search tab, and in what
// order. The site's engine finds them (Search/SearchEngine.swift) and is asked as it is: every
// typed word must match, and its answers are the site's own. What this file adds is the app's:
//
//   - a school is a row, and nothing else is: a district, a city or a ZIP code is not a school to
//     pick;
//   - where the text names a town, the rows are up to five schools there whose own name has the
//     words, then the first five the text finds anywhere, then the nearest. A ZIP code's are the
//     nearest, after up to five there whose name has it;
//   - of several towns of one name, the text means the one whose schools have the most pupils, by
//     the schools' own addresses (SchoolTowns), not the one with the most people;
//   - where it finds no school at all but a district, the rows are the schools nearest it;
//   - people write a name another way than the directory does, so the text is asked again in its
//     plain words (Words/PlainWords.swift), and, while there are few rows, without the level of the
//     school too. What that finds goes under what the text itself found, but for a school whose name
//     is the plain words: it goes first, where the text found none of that name;
//   - where nothing at all is found, the text is asked with one word left out at a time, and the
//     reading that finds the fewest schools goes first;
//   - with "Use my location", the schools nearest the phone, ranked on the phone;
//   - with a place to search around, where the phone is or the home school's, the schools within 40 km
//     of it whose names have the words go first (the engine's `near`), one there goes before every other
//     of its name however it was found, and a town's name means the one there. Hundreds of schools
//     share a name, and the one that is meant is most often near. A place with none of the text's
//     schools or towns near it changes nothing.
//
// The letters marked in a name are the ones that what was typed matches in it, however the school
// was found. One finder answers one question at a time, as its engine does.

/// The schools found for one question, best first.
public struct PickList: Equatable, Sendable {
    public let rows: [PickRow]
    /// Every school that matches is a row, and none is one only for standing near a place. A list
    /// that was cut, or filled with the schools nearby, is not whole, and its count is not said.
    public let isWhole: Bool

    init(rows: [PickRow], isWhole: Bool) {
        self.rows = rows
        self.isWhole = isWhole
    }
}

/// The search over the site's list of schools, and the rows its answers make.
public final class SchoolFinder {
    private let engine: SearchEngine
    private let towns: SchoolTowns
    /// The most rows a question is answered with.
    private let most: Int

    /// `most` in the app. For a town typed alone, a school of that town is among the first 60 rows
    /// four times in five; among the first 20, three times in five.
    static let mostRows = 60
    /// Rows for the schools the text finds, at a place and then anywhere, before the nearest it.
    private static let namedRows = 5
    /// Fewer rows than this, and the text is asked again without the level of the school.
    private static let fewRows = 20
    /// How far around a place its schools go first: as far as the engine reads around a town.
    private static let aroundKilometres = SearchEngine.townKilometres

    /// The finder over an index's bytes, already inflated (`gzipBody`); nil for bytes that are not
    /// an index this app reads.
    public convenience init?(index: Data) {
        guard let engine = SearchEngine(index: index) else {
            return nil
        }
        self.init(engine)
    }

    init(_ engine: SearchEngine, most: Int = SchoolFinder.mostRows) {
        self.engine = engine
        self.most = most
        towns = SchoolTowns(engine.index)
    }

    // The question ---------------------------------------------------------------------

    /// The schools for what is typed, best first, those around `place` before others as good; none for a
    /// text with no word.
    public func schools(for query: SearchQuery, near place: PhonePlace? = nil) -> PickList {
        let near = place.map { NearView(latitude: $0.latitude, longitude: $0.longitude, kilometres: SchoolFinder.aroundKilometres) }
        let words = SearchText.tokenize(ParsedQuery.withoutPlusFour(Array(query.typed.utf16.prefix(ParsedQuery.mostUnits))))
        let typed = words.prefix(ParsedQuery.mostWords).map { PhraseWord(text: $0, budget: 0) }
        var found = asTyped(query.typed, words, typed, near)
        let plain = PlainWords.of(words)
        addPlain(plain, words, typed, near, to: &found)
        if found.schools.isEmpty {
            found = withOneWordLess(plain, typed, near)
        }
        if let around = near {
            found.schools = SchoolFinder.nearFirst(found.schools, around)
        }
        return list(found)
    }

    /// The schools nearest the phone, nearest first.
    public func schools(near place: PhonePlace) -> PickList {
        return list(Found(schools: nearest(place.latitude, place.longitude, []), isWhole: false))
    }

    /// Where a school of the list is; nil where the list has no such school. The builder writes the
    /// schools and districts first and by their ids (web/src/search/encode.ts), so it is found by
    /// halving, in a moment.
    public func place(of school: HomeSchool) -> PhonePlace? {
        var from = 0
        var to = engine.index.groups[SearchGroupName.schools.rawValue].size
        while from < to {
            let middle = (from + to) / 2
            guard let record = engine.index.record(middle) else {
                return nil
            }
            if record.id == school.id {
                return record.kind == .school ? PhonePlace(latitude: record.latitude, longitude: record.longitude) : nil
            }
            if record.id < school.id {
                from = middle + 1
            } else {
                to = middle
            }
        }
        return nil
    }

    // Finding --------------------------------------------------------------------------

    /// A school found, and the words its name is marked by; nil where the engine has marked it.
    private struct School {
        let hit: SearchHit
        let words: [PhraseWord]?
    }

    /// Schools found, best first, some perhaps twice, and whether they are all there are.
    private struct Found {
        var schools: [School]
        var isWhole: Bool

        mutating func add(_ other: Found) {
            schools += other.schools
            isWhole = isWhole && other.isWhole
        }
    }

    /// The schools of an answer; not all there are where the answer is as long as answers get.
    private static func schools(of results: SearchResults, markedBy words: [PhraseWord]? = nil) -> Found {
        let hits = results.schools.filter { $0.record.kind == .school }
        return Found(schools: hits.map { School(hit: $0, words: words) }, isWhole: results.schools.count < SearchEngine.mostLimit)
    }

    /// What the text itself finds.
    private func asTyped(_ text: String, _ words: [SearchWord], _ typed: [PhraseWord], _ around: NearView?) -> Found {
        let results = engine.search(text, limit: SearchEngine.mostLimit, near: around)
        let named = SchoolFinder.schools(of: results)
        let places = results.order.first == .zips ? results.zips : results.cities
        guard results.order.first != .schools, let place = places.first?.record else {
            if named.schools.isEmpty, let place = (results.schools.first ?? results.cities.first ?? results.zips.first)?.record {
                return Found(schools: nearest(place.latitude, place.longitude, typed), isWhole: false)
            }
            return named
        }
        let isZip = place.kind == .zip
        let town = isZip ? nil : towns.town(words, near: around)
        let latitude = town?.latitude ?? place.latitude
        let longitude = town?.longitude ?? place.longitude
        let near = NearView(latitude: latitude, longitude: longitude, kilometres: SearchEngine.townKilometres)
        let here = engine.search(text, limit: SearchEngine.mostLimit, near: near).schools.filter { hit in
            hit.record.kind == .school && near.holds(hit.record.latitude, hit.record.longitude)
                && !(hit.record.shown == nil ? hit.highlight : hit.shownHighlight).isEmpty
        }
        let nearby = nearest(latitude, longitude, typed)
        var schools = here.prefix(SchoolFinder.namedRows).map { School(hit: $0, words: nil) }
        if isZip {
            schools += nearby.prefix(most)
        } else {
            // The town is the person's own: its largest schools, and not those of its namesakes.
            let isOwn = around?.holds(latitude, longitude) ?? false
            let first = !isOwn ? named.schools : named.schools.filter { near.holds($0.hit.record.latitude, $0.hit.record.longitude) }
            // Room is left under the nearest for the other schools of the name.
            schools += first.prefix(SchoolFinder.namedRows) + nearby.prefix(most / 2)
        }
        return Found(schools: schools + named.schools + nearby, isWhole: false)
    }

    /// Adds what the text's plain words find, and, while there are few, what they find without the
    /// level of the school.
    private func addPlain(_ plain: [[SearchWord]], _ words: [SearchWord], _ typed: [PhraseWord], _ near: NearView?, to found: inout Found) {
        let name = Array(plain.joined())
        guard !name.isEmpty else {
            return
        }
        if name != words {
            let more = schools(name, typed, near)
            let same = more.schools.filter { SchoolFinder.isNamed($0.hit, name) }
            if !same.isEmpty, !found.schools.contains(where: { SchoolFinder.isNamed($0.hit, name) }) {
                found.schools.insert(contentsOf: same, at: 0)
            }
            found.add(more)
        }
        let bare = plain.filter { !PlainWords.isLevel($0) }
        if !bare.isEmpty, bare.count < plain.count, Set(found.schools.map { $0.hit.record.id }).count < SchoolFinder.fewRows {
            found.add(schools(Array(bare.joined()), typed, near))
        }
    }

    /// Whether a school's name, as written or as shown, is these plain words.
    private static func isNamed(_ hit: SearchHit, _ name: [SearchWord]) -> Bool {
        return Array(PlainWords.of(SearchText.tokenize(hit.record.name)).joined()) == name || shownName(hit) == name
    }

    /// The plain words of a school's name as it is shown.
    private static func shownName(_ hit: SearchHit) -> [SearchWord] {
        return Array(PlainWords.of(SearchText.tokenize(PickLines.whole(PickLines.name(hit)).drawnString)).joined())
    }

    /// The schools in their order, but that of those of one name the ones near go first: the places in
    /// the list that the name had stay the name's.
    private static func nearFirst(_ schools: [School], _ near: NearView) -> [School] {
        let isNear = schools.map { near.holds($0.hit.record.latitude, $0.hit.record.longitude) }
        guard isNear.contains(true), isNear.contains(false) else {
            return schools
        }
        var named: [[SearchWord]: [Int]] = [:]
        for (at, school) in schools.enumerated() {
            named[shownName(school.hit), default: []].append(at)
        }
        var ordered = schools
        for places in named.values {
            for (at, from) in zip(places, places.filter { isNear[$0] } + places.filter { !isNear[$0] }) {
                ordered[at] = schools[from]
            }
        }
        return ordered
    }

    /// What the plain words find with one of them left out, each in turn but the level of the
    /// school; the reading that finds the fewest first, since it says the most.
    private func withOneWordLess(_ plain: [[SearchWord]], _ typed: [PhraseWord], _ near: NearView?) -> Found {
        let read = Array(plain.prefix(ParsedQuery.mostWords))
        var readings: [Found] = []
        for left in read.indices where !PlainWords.isLevel(read[left]) {
            var rest = read
            rest.remove(at: left)
            guard rest.contains(where: { !PlainWords.isLevel($0) }) else {
                continue
            }
            let one = schools(Array(rest.joined()), typed, near)
            if !one.schools.isEmpty {
                readings.append(one)
            }
        }
        // Equals keep the order of the words left out.
        let ordered = readings.enumerated().sorted { one, other in
            (one.element.schools.count, one.offset) < (other.element.schools.count, other.offset)
        }
        return ordered.reduce(into: Found(schools: [], isWhole: true)) { all, reading in
            all.add(reading.element)
        }
    }

    /// The schools that other words than the ones typed find, marked by both.
    private func schools(_ words: [SearchWord], _ typed: [PhraseWord], _ near: NearView?) -> Found {
        let results = engine.search(String(decoding: ParsedQuery.joined(words), as: UTF16.self), limit: SearchEngine.mostLimit, near: near)
        let read = words.prefix(ParsedQuery.mostWords).map { PhraseWord(text: $0, budget: SearchText.typoBudget($0)) }
        return SchoolFinder.schools(of: results, markedBy: typed + read)
    }

    /// The schools nearest a point, nearest first, with what is typed marked in their names.
    private func nearest(_ latitude: Double, _ longitude: Double, _ typed: [PhraseWord]) -> [School] {
        // A few more than are shown, for those `list` leaves out.
        return engine.index.nearestSchools(latitude, longitude, most + 5).compactMap { engine.index.record($0) }.map { record in
            School(hit: SearchHit(record: record, match: .exact, highlight: [], shownHighlight: []), words: typed)
        }
    }

    // Rows -----------------------------------------------------------------------------

    /// Schools as rows, each once, `most` at most; a row that would read the same as one above it
    /// and is the same place is left out, as the site leaves it out (`sameRow`: the directory lists
    /// a few private schools twice), and so is one whose id is not a school's.
    private func list(_ found: Found) -> PickList {
        var rows: [PickRow] = []
        var kept: [(name: ShownText, record: SearchRecord)] = []
        var ids: Set<String> = []
        for school in found.schools {
            let record = school.hit.record
            guard ids.insert(record.id).inserted, let id = parseSchoolId(record.id), id == record.id else {
                continue
            }
            let name = PickLines.name(SchoolFinder.marked(school))
            let place = PickLines.place(record)
            let whole = PickLines.whole(name)
            let repeated = zip(rows, kept).contains { row, one in
                abs(one.record.latitude - record.latitude) < 0.01 && abs(one.record.longitude - record.longitude) < 0.01
                    && one.name == whole && row.place == place
            }
            if repeated {
                continue
            }
            if rows.count == most {
                return PickList(rows: rows, isWhole: false)
            }
            rows.append(PickRow(school: HomeSchool(id: id), name: name, place: place, spot: MapPlace(lat: record.latitude, lon: record.longitude)))
            kept.append((name: whole, record: record))
        }
        return PickList(rows: rows, isWhole: found.isWhole)
    }

    /// A school as its name is marked: by the engine, or by the words that found it.
    private static func marked(_ school: School) -> SearchHit {
        guard let words = school.words else {
            return school.hit
        }
        let record = school.hit.record
        return SearchHit(
            record: record,
            match: school.hit.match,
            highlight: SearchEngine.highlight(Array(record.name.utf16), words, school.hit.match),
            shownHighlight: record.shown.map { SearchEngine.highlight(Array($0.utf16), words, school.hit.match) } ?? []
        )
    }
}

/// The towns in the schools' own addresses: where the schools of each are, and about how many pupils
/// they have. Many towns share a name, and the one a person looking for a school means is most often
/// the one with the most pupils. The search's list of cities ranks them by the people who live there
/// and leaves out parts of a city, which addresses name as towns.
struct SchoolTowns {
    struct Town: Equatable {
        let state: String
        /// The middle of its schools, each as heavy as it has pupils.
        let latitude: Double
        let longitude: Double
        let pupils: Double
    }

    /// A weight's code in the index is 128 for each doubling (Search/SearchFile.swift).
    private static let doubling = 128.0
    private var byName: [SearchWord: [Town]] = [:]

    init(_ index: SearchIndex) {
        let group = index.groups[SearchGroupName.schools.rawValue]
        /// By name and state: an address may be written in more than one way.
        var sums: [SearchWord: [(state: String, pupils: Double, north: Double, east: Double)]] = [:]
        for place in 0..<max(0, group.placeOffsets.count - 1) {
            var pupils = 0.0
            var north = 0.0
            var east = 0.0
            var one: Int?
            for rank in group.placeRanks[Int(group.placeOffsets[place])..<Int(group.placeOffsets[place + 1])].map({ Int($0) })
            where group.kindState[rank] >> 6 == UInt8(SearchKind.school.rawValue) {
                let file = Int(group.file[rank])
                let weight = exp2(Double(group.weight[rank]) / SchoolTowns.doubling)
                pupils += weight
                north += weight * index.latitude(file)
                east += weight * index.longitude(file)
                one = one ?? file
            }
            guard let school = one.flatMap({ index.record($0) }) else {
                continue
            }
            let address = Array(school.sub.utf16)
            // "Wrenwood, PA": the town is before the last comma.
            let name = ParsedQuery.joined(SearchText.tokenize(Array(address.prefix(address.lastIndex(of: 0x2C) ?? address.count))))
            var towns = sums[name] ?? []
            if let at = towns.firstIndex(where: { $0.state == school.state }) {
                towns[at].pupils += pupils
                towns[at].north += north
                towns[at].east += east
            } else {
                towns.append((state: school.state, pupils: pupils, north: north, east: east))
            }
            sums[name] = towns
        }
        byName = sums.mapValues { towns in
            towns.map { Town(state: $0.state, latitude: $0.north / $0.pupils, longitude: $0.east / $0.pupils, pupils: $0.pupils) }
        }
    }

    /// The town whose name the words are, with or without its state after it: the one with the most
    /// pupils, of those `near` a place where any is. Nil where the text says anything else.
    func town(_ words: [SearchWord], near: NearView? = nil) -> Town? {
        if let named = byName[ParsedQuery.joined(words)] {
            let close = named.filter { town in near.map { $0.holds(town.latitude, town.longitude) } ?? false }
            return SchoolTowns.largest(close.isEmpty ? named : close)
        }
        for length in stride(from: min(ParsedQuery.mostStateWords, words.count - 1), through: 1, by: -1) {
            if let state = SchoolTowns.states[ParsedQuery.joined(Array(words.suffix(length)))],
               let town = SchoolTowns.largest((byName[ParsedQuery.joined(Array(words.dropLast(length)))] ?? []).filter({ $0.state == state })) {
                return town
            }
        }
        return nil
    }

    private static func largest(_ towns: [Town]) -> Town? {
        return towns.max { $0.pupils < $1.pupils }
    }

    /// Each state's code by its code and by its name, in search words.
    private static let states: [SearchWord: String] = {
        var found: [SearchWord: String] = [:]
        for state in SearchStates.all {
            found[SearchText.word(state.code.lowercased())] = state.code
            found[ParsedQuery.joined(SearchText.tokenize(state.name))] = state.code
        }
        return found
    }()
}
