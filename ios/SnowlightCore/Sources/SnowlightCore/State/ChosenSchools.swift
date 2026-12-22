import Foundation

// The schools picked in the app, kept only on this phone (lead ruling R36): SavedSchools' list
// of ids, the first the home school, in the app's settings store. Beside each id is the name
// and the place the search showed when the school was picked, so that Settings can list the
// saved schools at once and with no connection; they are shown there and nowhere else. No
// status, chance or time of a school is ever kept.
//
// The keys and the forms kept live here and nowhere else, as the appearance's do
// (AppearanceChoice.swift): the store is read and written only through `kept(in:)` and
// `keep(in:)`, and anything kept that this build does not know is left out.

/// The schools picked on this phone: at most five, each once, the first the home school.
public struct ChosenSchools: Equatable, Sendable {
    private var saved: SavedSchools
    /// Each saved school's name and place as the search showed them, by its id.
    private var said: [String: Said]

    /// A school's name and place, as the search showed them.
    struct Said: Equatable, Sendable {
        let name: String
        let place: String
    }

    /// The key of the settings store the ids are kept under, home first.
    static let storeKey = "schools"
    /// The key each school's name and place are kept under, by its id.
    static let saidKey = "schools.said"
    /// The longest name or place kept, in UTF-16 units: longer than any school's.
    private static let longest = 200

    /// No school.
    init() {
        saved = SavedSchools()
        said = [:]
    }

    /// The schools kept in a settings store; none where nothing is kept.
    public static func kept(in store: UserDefaults) -> ChosenSchools {
        var schools = ChosenSchools()
        schools.saved = SavedSchools(kept: store.stringArray(forKey: ChosenSchools.storeKey) ?? [])
        for (id, value) in store.dictionary(forKey: ChosenSchools.saidKey) ?? [:] {
            if schools.saved.holds(id), let pair = value as? [String], pair.count == 2 {
                schools.said[id] = Said(name: pair[0], place: pair[1])
            }
        }
        return schools
    }

    /// Keeps these schools in a settings store.
    public func keep(in store: UserDefaults) {
        store.set(saved.ids, forKey: ChosenSchools.storeKey)
        store.set(said.mapValues { [$0.name, $0.place] }, forKey: ChosenSchools.saidKey)
    }

    /// The school My School shows, or nil with none picked.
    public var home: HomeSchool? {
        return saved.home.map { HomeSchool(id: $0) }
    }

    /// Every saved school, home first.
    public var all: [HomeSchool] {
        return saved.ids.map { HomeSchool(id: $0) }
    }

    /// Whether five schools are saved.
    public var isFull: Bool {
        return saved.ids.count >= SavedSchools.most
    }

    /// Whether a school is saved.
    public func holds(_ school: HomeSchool) -> Bool {
        return saved.holds(school.id)
    }

    /// Makes a school the home school, saving it first where it is not saved; the last one
    /// leaves where five are held.
    public mutating func choose(_ school: HomeSchool) {
        if !saved.holds(school.id) {
            if isFull, let last = saved.ids.last {
                saved.remove(last)
                said[last] = nil
            }
            saved.add(school.id)
        }
        saved.makeHome(school.id)
    }

    /// Saves a school at the end of the list. False, with nothing changed, for one already
    /// saved or a full list.
    @discardableResult
    public mutating func add(_ school: HomeSchool) -> Bool {
        return saved.add(school.id)
    }

    /// Forgets a school. Forgetting the home school makes the next one home.
    public mutating func remove(_ school: HomeSchool) {
        saved.remove(school.id)
        said[school.id] = nil
    }

    /// Makes a saved school the home school; nothing for one not saved.
    public mutating func makeHome(_ school: HomeSchool) {
        saved.makeHome(school.id)
    }

    /// Moves the saved schools at `places` (positions in `all`) before the one at `target`, as
    /// the system's list hands a move over. The first is then the home school.
    public mutating func move(from places: IndexSet, to target: Int) {
        let ids = saved.ids
        guard places.allSatisfy({ $0 < ids.count }), target >= 0, target <= ids.count else {
            return
        }
        let moved = places.map { ids[$0] }
        let before = ids[..<target].filter { !moved.contains($0) }
        let after = ids[target...].filter { !moved.contains($0) }
        saved = SavedSchools(kept: before + moved + after)
    }

    /// Takes a saved school's name and place from the row it was picked by.
    public mutating func learn(_ row: PickRow) {
        guard saved.holds(row.school.id) else {
            return
        }
        let name = PickLines.whole(row.name).drawnString
        let place = row.place?.drawnString ?? String()
        guard name.utf16.count <= ChosenSchools.longest, place.utf16.count <= ChosenSchools.longest else {
            return
        }
        said[row.school.id] = Said(name: name, place: place)
    }

    /// A saved school's name and place as they were shown when it was picked, or nil.
    func said(of school: HomeSchool) -> Said? {
        return said[school.id]
    }
}
