import Foundation

// The schools picked in the app, kept only on this phone (lead ruling R36): SavedSchools' list
// of ids, the first the home school, in the app's settings store. Beside each id is the name
// and the place the search showed when the school was picked, so that Settings can list the
// saved schools at once and with no connection; they are shown there, and in the line that says a
// school is no longer listed, and nowhere else. No status, chance or time of a school is ever kept.
//
// Beside them is where each school stands, from the row it was picked by or from the map once that has
// found it (`spot`): the site tells it in one file of all its schools, which no launch should wait for
// before the map behind My School is seen.
//
// A saved school that leaves the site's directory (it closed, or its id changed) is not forgotten:
// it keeps its place in the list with a mark, and is passed over. The home school is the first that
// has none, so the next one is shown at once, with a line that names the one passed over
// (`noLongerListed`) for as long as it stands before it; Settings lists it as such. The mark goes
// when the directory has the school again (`hear`), or when the person picks it once more, and with
// it the list is as it was: a school that was home is home again. With every saved school marked
// the first stays home, so that it is still looked for, and Pick is back (`allLost`). A directory
// that was not read says nothing, and changes nothing here.
//
// "Not now" on Pick is kept beside them (lead, Dec 25, 2026): with no school to show, the app then opens on its
// map and not on Pick (`isLater`), until there is one, picked or back in the directory.
//
// Five can be saved. A sixth is made the home school all the same (`choose`): one that is no longer
// listed makes room for it, or else the last one, and never in silence: a line names it (lead ruling R38).
//
// The keys and the forms kept live here and nowhere else, as the appearance's do
// (AppearanceChoice.swift): the store is read and written only through `kept(in:)` and
// `keep(in:)`, and anything kept that this build does not know is left out.

/// What the site's directory, read whole, says of the saved schools asked for (LiveRun.directory).
/// Nothing at all until it is read, and nothing where it does not come.
public struct DirectoryWord: Equatable, Sendable {
    /// The school shown, where the directory does not have it.
    public let lost: HomeSchool?
    /// The schools it has: the one shown, and those lost before and looked for in it.
    public let found: [HomeSchool]

    public init(lost: HomeSchool? = nil, found: [HomeSchool] = []) {
        self.lost = lost
        self.found = found
    }
}

/// The schools picked on this phone: at most five, each once, the first the directory has the home
/// school.
public struct ChosenSchools: Equatable, Sendable {
    private var saved: SavedSchools
    /// The ids of the saved schools the site's directory no longer has.
    private var gone: Set<String>
    /// Each saved school's name and place as the search showed them, by its id.
    private var said: [String: Said]
    /// Where each saved school stands, by its id.
    private var spots: [String: MapPlace]
    /// Whether "Not now" was tapped since there was last a school to show.
    private var later = false

    /// A school's name and place, as the search showed them.
    struct Said: Equatable, Sendable {
        let name: String
        let place: String
    }

    /// The key of the settings store the ids are kept under, home first.
    static let storeKey = "schools"
    /// The key each school's name and place are kept under, by its id.
    static let saidKey = "schools.said"
    /// The key each school's latitude and longitude are kept under, by its id.
    static let spotKey = "schools.spot"
    /// The key the ids of the schools no longer in the directory are kept under.
    static let goneKey = "schools.gone"
    /// The key it is kept under that Pick was put off.
    static let laterKey = "schools.later"
    /// The longest name or place kept, in UTF-16 units: longer than any school's.
    private static let longest = 200

    /// No school.
    init() {
        saved = SavedSchools()
        gone = []
        said = [:]
        spots = [:]
    }

    /// The schools kept in a settings store; none where nothing is kept.
    public static func kept(in store: UserDefaults) -> ChosenSchools {
        var schools = ChosenSchools()
        schools.saved = SavedSchools(kept: store.stringArray(forKey: ChosenSchools.storeKey) ?? [])
        schools.gone = Set((store.stringArray(forKey: ChosenSchools.goneKey) ?? []).filter { schools.saved.holds($0) })
        for (id, value) in store.dictionary(forKey: ChosenSchools.saidKey) ?? [:] {
            if schools.saved.holds(id), let pair = value as? [String], pair.count == 2 {
                schools.said[id] = Said(name: pair[0], place: pair[1])
            }
        }
        for (id, value) in store.dictionary(forKey: ChosenSchools.spotKey) ?? [:] {
            if let pair = value as? [Double], pair.count == 2 {
                schools.put(id, at: MapPlace(lat: pair[0], lon: pair[1]))
            }
        }
        schools.later = store.bool(forKey: ChosenSchools.laterKey) && schools.hasNone
        return schools
    }

    /// Keeps these schools in a settings store.
    public func keep(in store: UserDefaults) {
        store.set(saved.ids, forKey: ChosenSchools.storeKey)
        store.set(saved.ids.filter { gone.contains($0) }, forKey: ChosenSchools.goneKey)
        store.set(said.mapValues { [$0.name, $0.place] }, forKey: ChosenSchools.saidKey)
        store.set(spots.mapValues { [$0.lat, $0.lon] }, forKey: ChosenSchools.spotKey)
        store.set(isLater, forKey: ChosenSchools.laterKey)
    }

    /// The school My School shows, or nil with none picked: the first the directory has, as far as is
    /// known; with every one of them lost, the first.
    public var home: HomeSchool? {
        return (saved.ids.first { !gone.contains($0) } ?? saved.home).map { HomeSchool(id: $0) }
    }

    /// Whether there are saved schools and the directory has none of them.
    public var allLost: Bool {
        return !saved.ids.isEmpty && saved.ids.allSatisfy { gone.contains($0) }
    }

    /// Whether there is no school to show: none is saved, or the directory has none of them.
    public var hasNone: Bool {
        return saved.ids.isEmpty || allLost
    }

    /// Whether there is none, and Pick was put off: the app opens on its map.
    public var isLater: Bool {
        return later && hasNone
    }

    /// Pick is put off, until there is a school to show.
    public mutating func notNow() {
        later = hasNone
    }

    /// The saved schools the directory no longer has, in the list's order.
    public var lost: [HomeSchool] {
        return saved.ids.filter { gone.contains($0) }.map { HomeSchool(id: $0) }
    }

    /// Whether a saved school is one of those.
    public func isLost(_ school: HomeSchool) -> Bool {
        return gone.contains(school.id)
    }

    /// The lines over the school shown, one for each lost school it is shown in place of; none with every
    /// school lost, when Pick says so itself.
    public var noLongerListed: [ShownText] {
        guard !allLost, let home = home else {
            return []
        }
        return saved.ids.prefix { $0 != home.id }.map { id in
            PickLines.noLongerListed(said[id].flatMap { PickLines.kept($0.name) })
        }
    }

    /// Takes what the directory says: a saved school it does not have is marked, one it has is so no
    /// more. Nothing is said of the others, and nothing of one that is not saved.
    public mutating func hear(_ word: DirectoryWord) {
        if let school = word.lost, saved.holds(school.id) {
            gone.insert(school.id)
        }
        for school in word.found {
            gone.remove(school.id)
        }
        later = isLater
    }

    /// Every saved school, in the person's own order.
    public var all: [HomeSchool] {
        return saved.ids.map { HomeSchool(id: $0) }
    }

    /// The saved schools as the widgets have them: home first, and none that is no longer listed.
    public var listed: [HomeSchool] {
        let rest = all.filter { !isLost($0) && $0 != home }
        return allLost ? [] : [home].compactMap { $0 } + rest
    }

    /// Whether five schools are saved.
    public var isFull: Bool {
        return saved.ids.count >= SavedSchools.most
    }

    /// Whether a school is saved.
    public func holds(_ school: HomeSchool) -> Bool {
        return saved.holds(school.id)
    }

    /// Makes a school the home school, saving it first where it is not saved. Where five are held one
    /// makes room for it: the last of those no longer listed, or with none of them the last. Gives the
    /// line that names that one; nil where none left. One that was lost is looked for again.
    @discardableResult
    public mutating func choose(_ school: HomeSchool) -> ShownText? {
        var line: ShownText?
        if !saved.holds(school.id) {
            if isFull, let leaves = saved.ids.last(where: { gone.contains($0) }) ?? saved.ids.last {
                line = PickLines.takenOff(said[leaves].flatMap { PickLines.kept($0.name) })
                remove(HomeSchool(id: leaves))
            }
            saved.add(school.id)
        }
        makeHome(school)
        return line
    }

    /// Saves a school at the end of the list. False, with nothing changed, for one already
    /// saved or a full list.
    @discardableResult
    public mutating func add(_ school: HomeSchool) -> Bool {
        defer {
            later = isLater
        }
        return saved.add(school.id)
    }

    /// Forgets a school. Forgetting the home school makes the next one home.
    public mutating func remove(_ school: HomeSchool) {
        saved.remove(school.id)
        gone.remove(school.id)
        said[school.id] = nil
        spots[school.id] = nil
    }

    /// Makes a saved school the home school, first in the list; nothing for one not saved. One that was
    /// lost is looked for again, and passed over again where the directory still does not have it.
    public mutating func makeHome(_ school: HomeSchool) {
        saved.makeHome(school.id)
        gone.remove(school.id)
        later = isLater
    }

    /// Moves the saved schools at `places` (positions in `all`) before the one at `target`, as
    /// the system's list hands a move over. The first the directory has is then the home school.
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

    /// Takes a saved school's name and place, and where it stands, from the row it was picked by.
    public mutating func learn(_ row: PickRow) {
        guard saved.holds(row.school.id) else {
            return
        }
        if let spot = row.spot {
            put(row.school.id, at: spot)
        }
        let name = PickLines.whole(row.name).drawnString
        let place = row.place?.drawnString ?? String()
        guard name.utf16.count <= ChosenSchools.longest, place.utf16.count <= ChosenSchools.longest else {
            return
        }
        said[row.school.id] = Said(name: name, place: place)
    }

    /// Takes where a saved school stands from the map that has found it: for one picked before that was
    /// kept, and for one that has moved.
    public mutating func learn(_ found: MapLive.School) {
        put(found.id, at: found.place)
    }

    /// Where a saved school stands, as last known; nil where it is not.
    public func spot(of school: HomeSchool) -> MapPlace? {
        return spots[school.id]
    }

    /// Keeps where a saved school stands; nothing for one not saved, or a place that is none.
    private mutating func put(_ id: String, at spot: MapPlace) {
        if saved.holds(id), abs(spot.lat) <= 90, abs(spot.lon) <= 180 {
            spots[id] = spot
        }
    }

    /// A saved school as the row it was picked by, without its place on the map; nil where nothing was kept. My School's
    /// lowered panel names the school by it while its page has no name yet (`schoolRow`).
    public func row(of school: HomeSchool) -> PickRow? {
        guard let kept = said[school.id], let name = PickLines.kept(kept.name) else {
            return nil
        }
        return PickRow(school: school, name: [NameRun(text: name, strong: false)], place: PickLines.kept(kept.place))
    }

    /// A saved school's name and place as they were shown when it was picked, or nil.
    func said(of school: HomeSchool) -> Said? {
        return said[school.id]
    }
}
