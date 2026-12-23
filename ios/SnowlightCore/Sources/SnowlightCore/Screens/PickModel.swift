import Foundation

// What the Pick screen shows ("Pick your school", approved draft 3's onboarding-pick), and what
// the Search tab shows under its field: the schools found for what is typed, or nearest to the
// phone. The site's engine finds them (Search/SearchEngine.swift); this file says which of its
// answers become rows:
//
//   - a school is a row, and nothing else is: a district, a city or a ZIP code is not a school
//     to pick;
//   - where the text names a place before it names a school (a ZIP code, a city's name), the
//     rows are the schools there: those in or near it whose own name has the words too, then
//     the ones nearest it, then the other schools of that name;
//   - where it finds no school at all but a district, the rows are the schools nearest it;
//   - with "Use my location", the schools nearest the phone, ranked on the phone.
//
// Questions are numbered as they are asked (`PickState`), and an answer to an older question
// never takes the place of a newer one's, however late it comes.

/// One stretch of a school's name, stronger where it matched what was typed.
public struct NameRun: Equatable, Sendable {
    public let text: ShownText
    public let strong: Bool
}

/// A school to pick.
public struct PickRow: Equatable, Sendable {
    public let school: HomeSchool
    public let name: [NameRun]
    /// Where it is, "Wrenwood, PA"; nil where the index does not say.
    public let place: ShownText?
    /// The same on the map, as the index has it, for a map behind the rows (Screens/PickMap.swift).
    public let spot: MapPlace?

    init(school: HomeSchool, name: [NameRun], place: ShownText?, spot: MapPlace? = nil) {
        self.school = school
        self.name = name
        self.place = place
        self.spot = spot
    }

    /// The whole name, for VoiceOver.
    public var whole: ShownText {
        return PickLines.whole(name)
    }
}

/// Where the phone is, for one ranking on the phone. It is never kept and never sent: nothing
/// but `SearchEngine.schools(near:)` reads it.
public struct PhonePlace: Equatable, Sendable {
    let latitude: Double
    let longitude: Double

    /// Nil for numbers that are no place on Earth.
    public init?(latitude: Double, longitude: Double) {
        guard latitude.isFinite, longitude.isFinite, abs(latitude) <= 90, abs(longitude) <= 180 else {
            return nil
        }
        self.latitude = latitude
        self.longitude = longitude
    }
}

extension SearchEngine {
    /// The most rows a question is answered with.
    static let mostRows = 20
    /// Rows for the schools of a place's own name, before the ones nearest it.
    private static let namedRows = 5

    /// The schools for what is typed, best first; none for a text with no word.
    public func schools(for query: SearchQuery) -> [PickRow] {
        let results = search(query.typed, limit: SearchEngine.mostLimit)
        let named = results.schools.filter { $0.record.kind == .school }
        let places = results.order.first == .zips ? results.zips : results.cities
        guard results.order.first != .schools, let place = places.first?.record else {
            if named.isEmpty, let place = (results.schools.first ?? results.cities.first ?? results.zips.first)?.record {
                return rows(nearest(place.latitude, place.longitude, query))
            }
            return rows(named)
        }
        let near = NearView(latitude: place.latitude, longitude: place.longitude, kilometres: SearchEngine.townKilometres)
        let here = search(query.typed, limit: SearchEngine.mostLimit, near: near).schools.filter { hit in
            hit.record.kind == .school && near.holds(hit.record.latitude, hit.record.longitude)
                && !(hit.record.shown == nil ? hit.highlight : hit.shownHighlight).isEmpty
        }
        let nearby = nearest(place.latitude, place.longitude, query)
        // A ZIP code's schools fill the list; a city's leave room for the other schools of its name.
        let half = place.kind == .zip ? SearchEngine.mostRows : SearchEngine.mostRows / 2
        return rows(Array(here.prefix(SearchEngine.namedRows)) + Array(nearby.prefix(half)) + named + nearby)
    }

    /// The schools nearest the phone, nearest first.
    public func schools(near place: PhonePlace) -> [PickRow] {
        return rows(nearest(place.latitude, place.longitude, SearchQuery()))
    }

    /// The schools nearest a point, nearest first, with what is typed marked in their names.
    private func nearest(_ latitude: Double, _ longitude: Double, _ query: SearchQuery) -> [SearchHit] {
        let words = ParsedQuery(Array(query.typed.utf16)).words.map { PhraseWord(text: $0, budget: 0) }
        // A few more than are shown, for those `rows` leaves out.
        return index.nearestSchools(latitude, longitude, SearchEngine.mostRows + 5).compactMap { index.record($0) }.map { record in
            SearchHit(
                record: record,
                match: .exact,
                highlight: SearchEngine.highlight(Array(record.name.utf16), words, .exact),
                shownHighlight: record.shown.map { SearchEngine.highlight(Array($0.utf16), words, .exact) } ?? []
            )
        }
    }

    /// Hits as rows, each school once, `mostRows` at most; a row that would read the same as one
    /// above it and is the same place is left out, as the site leaves it out (`sameRow`: the
    /// directory lists a few private schools twice), and so is one whose id is not a school's.
    private func rows(_ hits: [SearchHit]) -> [PickRow] {
        var out: [(row: PickRow, record: SearchRecord)] = []
        for hit in hits {
            if out.count == SearchEngine.mostRows {
                break
            }
            guard let id = parseSchoolId(hit.record.id), id == hit.record.id else {
                continue
            }
            let row = PickRow(
                school: HomeSchool(id: id),
                name: PickLines.name(hit),
                place: PickLines.place(hit.record),
                spot: MapPlace(lat: hit.record.latitude, lon: hit.record.longitude)
            )
            let repeated = out.contains { one in
                one.row.school == row.school
                    || (one.row.whole == row.whole && one.row.place == row.place
                        && abs(one.record.latitude - hit.record.latitude) < 0.01 && abs(one.record.longitude - hit.record.longitude) < 0.01)
            }
            if !repeated {
                out.append((row: row, record: hit.record))
            }
        }
        return out.map { $0.row }
    }
}

/// What the Pick screen, or the Search tab, knows while it is open: the question last asked, the
/// newest answer that came, whether the list of schools is there, and the school tapped.
public struct PickState: Equatable, Sendable {
    /// The number of the last question; questions count from 1.
    private var asked = 0
    /// The number of the question the rows answer, or the last one withdrawn.
    private var answered = 0
    /// The rows of the newest answer; nil where nothing is asked.
    private var rows: [PickRow]?
    /// The list of schools could not be read, and is being asked for again.
    private var failed = false
    /// The list of schools is being read: the screen is open and it is not there yet.
    private var reading = false
    /// The phone does not let the app know where it is, and was asked by a tap.
    private var refused = false
    /// The school tapped.
    public private(set) var chosen: PickRow?

    public init() {}

    /// A question asked: gives its number, which its answer hands back.
    public mutating func ask() -> Int {
        refused = false
        asked += 1
        return asked
    }

    /// The question withdrawn (the field emptied, or the phone's place not given): nothing is
    /// shown, and no answer on its way will be.
    public mutating func withdraw() {
        refused = false
        asked += 1
        answered = asked
        rows = nil
        chosen = nil
    }

    /// "Use my location" was tapped, and the phone does not let the app have it: the question is
    /// withdrawn, and the screen says so until the next one, or until the phone does (`allowed`).
    /// Gives the line it says, for VoiceOver to say at each tap: a second one changes nothing seen.
    public mutating func refuse() -> ShownText {
        withdraw()
        refused = true
        return AppWords.locationOff
    }

    /// The phone may let the app know where it is now: what said that it does not goes.
    public mutating func allowed() {
        refused = false
    }

    /// Whether the screen says that the phone does not let the app know where it is.
    public var isRefused: Bool {
        return refused
    }

    /// An answer to question `number`: shown unless a newer one's is, or it was withdrawn. The
    /// school tapped stays tapped while it is still among the rows.
    public mutating func answer(_ found: [PickRow], to number: Int) {
        guard number > answered, number <= asked else {
            return
        }
        answered = number
        rows = found
        failed = false
        if let school = chosen?.school, !found.contains(where: { $0.school == school }) {
            chosen = nil
        }
    }

    /// The list of schools did not come; it is asked for again by the caller.
    public mutating func failedToLoad() {
        failed = true
    }

    /// The screen opened: the list of schools is asked for.
    public mutating func opened() {
        reading = true
    }

    /// The list of schools is there.
    public mutating func loaded() {
        failed = false
        reading = false
    }

    /// A row tapped.
    public mutating func choose(_ row: PickRow) {
        chosen = row
    }

    /// What is under the field now.
    var found: PickFound {
        let waits = asked > answered
        if let rows = rows {
            // The newest answer stays while a newer question is being answered.
            return rows.isEmpty ? (waits ? .looking : .none) : .rows(rows)
        }
        if waits {
            return failed ? .failed : .looking
        }
        if refused {
            return .refused
        }
        return reading ? .reading : .nothing
    }
}

/// What is under the field.
enum PickFound: Equatable {
    /// Nothing is asked.
    case nothing
    /// Nothing is asked, and the list of schools is still being read.
    case reading
    case looking
    case failed
    /// The phone does not let the app know where it is.
    case refused
    /// No school matches.
    case none
    case rows([PickRow])

    /// The schools found; none in any other state.
    var rows: [PickRow] {
        if case .rows(let rows) = self {
            return rows
        }
        return []
    }
}

/// What the screens draw under the field: nothing, one line, or the schools found.
public enum PickResults: Equatable, Sendable {
    case nothing
    /// Nothing is drawn, and VoiceOver reads the line: the list of schools is on its way and
    /// nothing is typed yet, so nothing on the screen says it (lead ruling R36d).
    case unseen(ShownText)
    case line(ShownText)
    /// The phone does not let the app know where it is: the line that says so, and the button that
    /// opens the app's own page in iOS Settings (lead R37).
    case refused(ShownText, open: ShownText)
    /// The heading, the count beside it and the rows.
    case found(heading: ShownText, count: ShownText, rows: [PickRow])

    /// Whether anything is drawn under "Use my location", which then has a line under it.
    public var isDrawn: Bool {
        switch self {
        case .nothing, .unseen:
            return false
        case .line, .refused, .found:
            return true
        }
    }

    public init(_ state: PickState) {
        switch state.found {
        case .nothing:
            self = .nothing
        case .reading:
            self = .unseen(AppWords.loadingSchools)
        case .looking:
            self = .line(AppWords.findingYourSchool)
        case .failed:
            self = .line(AppWords.couldntLoadSchools)
        case .refused:
            self = .refused(AppWords.locationOff, open: AppWords.openSettings)
        case .none:
            self = .line(AppWords.noSchoolsFound)
        case .rows(let rows):
            self = .found(heading: AppWords.results, count: PickLines.count(rows.count), rows: rows)
        }
    }
}

/// The Pick screen: its words, in the order drawn, and what is found.
public struct PickModel: Equatable, Sendable {
    /// The wordmark over the map's ground.
    public let brand: ShownText
    public let title: ShownText
    /// The line under the title: the drawing's, or that the picked school has left the list.
    public let lede: ShownText
    /// The empty field's prompt, the site's own.
    public let prompt: ShownText
    public let useMyLocation: ShownText
    public let neverSent: ShownText
    public let results: PickResults
    public let goOn: ShownText

    /// `gone` where the screen is back because the site's directory no longer has the school
    /// picked: the line under the title then says so, in place of the drawing's (lead ruling R36d).
    public init(_ state: PickState, gone: Bool = false) {
        brand = SiteWords.appName
        title = AppWords.pickYourSchool
        lede = gone ? AppWords.schoolGone : AppWords.opensToItEveryTime
        prompt = SiteWords.searchPlaceholder
        useMyLocation = AppWords.useMyLocation
        neverSent = AppWords.neverSentToUs
        results = PickResults(state)
        goOn = AppWords.goOn
    }

    /// VoiceOver's label of the button that empties the field.
    public static var clear: ShownText {
        return SiteWords.searchClear
    }
}
