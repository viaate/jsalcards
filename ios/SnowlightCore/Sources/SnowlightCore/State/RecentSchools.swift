import Foundation

// The schools last opened from what Search found, newest first, for its page with nothing typed
// (Screens/SearchStart.swift). Which school it was is kept, with its name, its town and where it stands,
// so that its page can be opened again; never what was typed, and never when. They are kept only on this
// phone, in the app's settings store beside the saved schools (ChosenSchools.swift), and nothing sends them.
//
// The key and the form kept live here and nowhere else. Anything kept that this build does not know is as
// if it were not there.

/// The schools last opened from Search: at most five, each once.
public struct RecentSchools: Equatable, Sendable {
    /// Newest first.
    private var rows: [PickRow]

    /// The most that are kept.
    static let most = 5
    /// The key of the settings store they are kept under.
    static let storeKey = "schools.recent"
    /// The names of what is kept of each.
    private static let idKey = "id"
    private static let nameKey = "name"
    private static let placeKey = "place"
    private static let spotKey = "spot"
    /// The longest name or place kept, in UTF-16 units: longer than any school's.
    private static let longest = 200

    /// None.
    public init() {
        rows = []
    }

    /// The schools kept in a settings store; none where nothing is kept.
    public static func kept(in store: UserDefaults) -> RecentSchools {
        var recent = RecentSchools()
        for value in store.array(forKey: RecentSchools.storeKey) ?? [] {
            if recent.rows.count < RecentSchools.most, let row = RecentSchools.read(value), recent.row(of: row.school) == nil {
                recent.rows.append(row)
            }
        }
        return recent
    }

    /// Keeps these schools in a settings store; with none, nothing is left there.
    public func keep(in store: UserDefaults) {
        if rows.isEmpty {
            store.removeObject(forKey: RecentSchools.storeKey)
        } else {
            store.set(rows.map { RecentSchools.written($0) }, forKey: RecentSchools.storeKey)
        }
    }

    /// A school was opened: it is the first, and the oldest goes where there are more than five.
    public mutating func note(_ row: PickRow) {
        guard let plain = RecentSchools.plain(
            row.school,
            name: PickLines.whole(row.name).drawnString,
            place: row.place?.drawnString,
            spot: row.spot
        ) else {
            return
        }
        rows.removeAll { $0.school == plain.school }
        rows.insert(plain, at: 0)
        if rows.count > RecentSchools.most {
            rows.removeLast()
        }
    }

    /// The row of one of them, to open its page by; nil for any other school.
    public func row(of school: HomeSchool) -> PickRow? {
        return rows.first { $0.school == school }
    }

    /// Those that are not saved, which have rows of their own.
    func besides(_ saved: ChosenSchools?) -> [PickRow] {
        return rows.filter { saved?.holds($0.school) != true }
    }

    /// A row with no letters marked; nil without a name, or with one no school has.
    private static func plain(_ school: HomeSchool, name: String, place: String?, spot: MapPlace?) -> PickRow? {
        guard name.utf16.count <= RecentSchools.longest, (place ?? String()).utf16.count <= RecentSchools.longest,
              let shown = PickLines.kept(name) else {
            return nil
        }
        let stands = spot.flatMap { at -> MapPlace? in
            abs(at.lat) <= 90 && abs(at.lon) <= 180 ? at : nil
        }
        return PickRow(
            school: school,
            name: [NameRun(text: shown, strong: false)],
            place: place.flatMap { PickLines.kept($0) },
            spot: stands
        )
    }

    private static func read(_ value: Any) -> PickRow? {
        guard let parts = value as? [String: Any], let id = parts[RecentSchools.idKey] as? String, isSchoolId(id),
              let name = parts[RecentSchools.nameKey] as? String else {
            return nil
        }
        var spot: MapPlace?
        if let pair = parts[RecentSchools.spotKey] as? [Double], pair.count == 2 {
            spot = MapPlace(lat: pair[0], lon: pair[1])
        }
        return RecentSchools.plain(HomeSchool(id: id), name: name, place: parts[RecentSchools.placeKey] as? String, spot: spot)
    }

    private static func written(_ row: PickRow) -> [String: Any] {
        var parts: [String: Any] = [
            RecentSchools.idKey: row.school.id,
            RecentSchools.nameKey: row.whole.drawnString,
        ]
        if let place = row.place {
            parts[RecentSchools.placeKey] = place.drawnString
        }
        if let spot = row.spot {
            parts[RecentSchools.spotKey] = [spot.lat, spot.lon]
        }
        return parts
    }
}
