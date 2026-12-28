import Foundation

// What the live files put on the map: a light at every school that is closed, delayed, remote
// or leaves early on the day its own clock shows, the key's counts of them, the day pill, and
// the chosen school's place. The same model is drawn wherever the map is.
//
// The lights are the site's (web/src/data/closings.ts `lightAndSee`, `countStatuses`), so a
// school's light here is always the big status of its My School page: its row on its map day
// (Days/MapDay.swift), told by its zone from the predictions file; while no predictions file
// for that directory is had, by the one day every contiguous US clock agrees on, and by none
// while they differ. The days named are the site's too (data/live.ts `planFor`), and so is
// when the file is shown at all: not while no school's day can be told, and not while the
// schools' places are not had, unless it lists nothing for the days shown.
//
// Closings posted for a day after the one shown are quiet rings on the site
// (map/later-rings.ts). The drawing has none, so they are not drawn here.
//
// Where nothing was read, or nothing new can be, one line in the day's place says so (`linePill`; lead, Dec 25,
// 2026): a map with no light must never be taken for a day on which no school is closed.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// What the map's live model is made from.
public struct MapLiveInput: Sendable {
    let closings: ClosingsFile?
    let predictions: PredictionsFile?
    let points: SchoolPoints?
    /// The chosen school's record, for its place; nil for none chosen or none had yet.
    let record: SchoolRecord?
    /// The phone's zone, or nil where the app's list does not hold it.
    let viewerZone: String?
    let now: Int64
    let online: Bool
    /// How long the app has held the closings file, in milliseconds.
    let heldMs: Int64
    /// Whether this launch's first reads of the live files have ended.
    let settled: Bool
    /// Whether what the lights are made from could not be read: the schools' places, or the live files the last
    /// time they were asked for (`LiveRun.isCut`).
    let isCut: Bool

    /// `zone` is the phone's zone as the bytes of its name (the kit's DeviceClock).
    public init(closings: ClosingsFile?, predictions: PredictionsFile?, points: SchoolPoints?, record: SchoolRecord?,
                zone: Data, now: Int64, online: Bool, heldMs: Int64, settled: Bool = false, isCut: Bool = false) {
        self.closings = closings
        self.predictions = predictions
        self.points = points
        self.record = record
        self.viewerZone = String(data: zone, encoding: .utf8).flatMap { MySchoolInput.viewerClock(phone: $0) }
        self.now = now
        self.online = online
        self.heldMs = heldMs
        self.settled = settled
        self.isCut = isCut
    }
}

/// What the live files put on the map.
public struct MapLive: Equatable, Sendable {
    /// The lit schools, status by status, in the order they are drawn: the last over the
    /// others (closed over delayed over remote over early, as the site's lights rank).
    public private(set) var lights: [Lights]
    /// The schools with a chance of no school tomorrow, on the map that shows those (Screens/MapChance.swift); drawn
    /// under the lights.
    public var chances: [Chances] = []
    /// The chances and the lights as the map draws them: each group of one color and one crowd, in the order drawn.
    public internal(set) var drawn: [Drawn] = []
    /// Every school with a light, by its position in the directory, which is its number in the archive of the plain dots too.
    public var everyLit: Set<Int> {
        return Set(drawn.flatMap { $0.schools })
    }
    /// The day pill; nil while there is nothing true to say in it.
    public private(set) var pill: Pill?
    /// The key under the map.
    public internal(set) var key: Key
    /// The chosen school's place and its light, or nil where it is not known.
    public internal(set) var school: School?
    /// What the map of tomorrow's chances says beside the chosen school's name; nil on the map of the closings.
    var tomorrow: Tomorrow?
    /// The directory the lights' schools are of; nil until the schools' places are had.
    let directory: DirectoryStamp?
    /// The next instant the model changes with no new file: a clock's 3:30 PM or midnight, or
    /// the moment the closings file stops being called live; nil where there is none.
    public let nextChange: Int64?
    /// Whether a file the lights need is still to come: the closings, or the schools' places.
    public var waits: Bool = false
    /// What stands in the pill's place once the lights have waited for 8 s. Never on a phone that is on no
    /// network: there the pill itself says so at once (`linePill`).
    public var slow: ShownText? {
        return waits ? AppWords.stillLoading : nil
    }

    /// The chip beside the chosen school's name on the map of tomorrow's chances, and the day it is of.
    struct Tomorrow: Equatable, Sendable {
        var chip: ShownText?
        var form = MySchoolModel.CalloutForm.unlit
        var day: MySchoolModel.CalloutDay?
    }

    /// My School's callout as it stands on this map: its chip is of the day the map shows.
    public func name(_ callout: MySchoolModel.Callout) -> MySchoolModel.Callout {
        guard let said = tomorrow else {
            return callout
        }
        return MySchoolModel.Callout(name: callout.name, chip: said.chip, form: said.form, day: said.day, school: callout.school)
    }

    /// The schools of one status.
    public struct Lights: Equatable, Sendable {
        public let status: StatusKey
        public let places: [MapPlace]
        /// Each one's position in the directory, in the order of `places`.
        let schools: [Int]
    }

    /// Lights that are drawn alike.
    public struct Drawn: Equatable, Sendable {
        /// What the styles color them by: a status's code in the closings file, or a chance's (`Chances.code`).
        public let light: Int
        /// How many others stand near each, chances among chances and lights among lights, which the styles size them by from far
        /// out (State/LightCrowd.swift).
        public let near: Int
        public let places: [MapPlace]
        /// Each one's position in the directory, in the order of `places`.
        let schools: [Int]
    }

    /// The day pill: "Tuesday, January 12 · Live 6:55 AM".
    public struct Pill: Equatable, Sendable {
        /// Whether the closings file is live: the dot is drawn.
        public let live: Bool
        /// The day the lights are for, or the site's line for a map that shows two.
        public let day: ShownText?
        /// "Live 6:55 AM", "Updated 6:42 AM" or "Offline · Updated 6:42 AM", on a line of its own.
        public let update: ShownText?
        /// The same after the day, on one line: " · Live 6:55 AM".
        public let updateAfterDay: ShownText?
        /// The pill's line where it tells of the connection, and of no day; nil elsewhere. My School's one row then says the
        /// school's town (`schoolRow`).
        public var connection: ShownText? {
            return day == AppWords.youreOffline || day == AppWords.cantReach ? day : nil
        }
    }

    /// The key: the four statuses, each with how many schools the map lights in it.
    public struct Key: Equatable, Sendable {
        /// The key's VoiceOver label ("Legend").
        public let label: ShownText
        /// Closed, Delayed, Remote, Early.
        public let items: [Item]
        /// "No closings on the map now.", where the files are read and light no school; nil elsewhere.
        public var none: ShownText? = nil
        /// What the lights of the map of tomorrow's chances mean; nil on the map of the closings.
        public var chances: Chances? = nil

        /// "Chance of no school", then each step's mark and what it begins at: "10%+".
        public struct Chances: Equatable, Sendable {
            public let title: ShownText
            public let steps: [Step]

            public struct Step: Equatable, Sendable {
                public let step: ChanceStep
                public let name: ShownText
            }
        }

        public struct Item: Equatable, Sendable {
            public let status: StatusKey
            public let name: ShownText
            /// How many schools; nil while the map lights none at all, as the site gives no
            /// count then.
            public let count: ShownText?
            /// Drawn quietly: other statuses are lit and this one is not.
            public let quiet: Bool
        }
    }

    /// The chosen school on the map.
    public struct School: Equatable, Sendable {
        let id: String
        /// Its position in the directory.
        let index: Int
        public let place: MapPlace
        /// Its light's status, or nil where it has none.
        public let status: StatusKey?

        /// The same with another light, or none.
        func lit(_ status: StatusKey?) -> School {
            return School(id: id, index: index, place: place, status: status)
        }
    }

    /// The same map with another pill, and with other lights.
    func saying(_ next: Pill?) -> MapLive {
        var made = self
        made.pill = next
        return made
    }

    func lighting(_ next: [Lights]) -> MapLive {
        var made = self
        made.lights = next
        // Each counted by itself: one school that has posted for tomorrow is not lost among the chances round it.
        made.drawn = MapLive.crowds(made.chances.map { ($0.code, $0.places, $0.schools) })
            + MapLive.crowds(next.map { ($0.status.light, $0.places, $0.schools) })
        return made
    }

    /// The lists as the map draws them, each split by how many of all their lights stand near.
    private static func crowds(_ lists: [(light: Int, places: [MapPlace], schools: [Int])]) -> [Drawn] {
        guard !lists.isEmpty else { return [] }
        return zip(lists, LightCrowd.near(lists.map { $0.places })).flatMap { list, near -> [Drawn] in
            var groups = [[Int]](repeating: [], count: LightCrowd.most + 1)
            for (at, crowd) in near.enumerated() {
                groups[crowd].append(at)
            }
            return groups.enumerated().filter { !$0.element.isEmpty }.map { group in
                Drawn(light: list.light, near: group.offset, places: group.element.map { list.places[$0] }, schools: group.element.map { list.schools[$0] })
            }
        }
    }

    /// The map with no live file yet: no light, no pill, the key's names alone.
    public static let empty: MapLive = MapLive(lights: [], pill: nil, key: mapKey(nil), school: nil, directory: nil, nextChange: nil, waits: true)
}

/// The words of the buttons over the map, the menu the first one opens and the credit the last one does. They are the
/// same whatever the live files say.
public struct MapControls: Equatable, Sendable {
    /// The round button's VoiceOver label: back to the school, or with no school on the map to the whole country.
    public let locate: ShownText
    /// The credit button's VoiceOver label: the site's `copy.map.attribution`.
    public let creditButton: ShownText
    /// Whose map data is drawn.
    public let credit: MapCredit
    /// The layers button's VoiceOver label, and its menu's words.
    public var layers: ShownText {
        return AppWords.mapLayers
    }

    public func layer(_ layer: MapLayer) -> ShownText {
        switch layer {
        case .closings:
            return AppWords.closingsToday
        case .chance:
            return AppWords.chanceForTomorrow
        }
    }

    public var roads: ShownText {
        return AppWords.roads
    }

    /// On the map behind My School and Call it.
    public static let behind: MapControls = MapControls(locate: AppWords.backToSchool, creditButton: SiteWords.mapAttribution, credit: MapWords.credit)
    /// The same with no school on the map.
    public static let country: MapControls = MapControls(locate: AppWords.wholeCountry, creditButton: SiteWords.mapAttribution, credit: MapWords.credit)
}

/// The schools the map lights now (closings.ts `Lit`), and whether each lit or listed school
/// has a zone.
struct LitSchools: Equatable {
    /// The school positions, ascending, and their statuses.
    var schools: [Int] = []
    var statuses: [ClosingStatus] = []
    /// Whether some listed school has no zone in the file read (live.ts `unzoned`).
    var unzoned = false

    /// How many of each status, by its code; nil when none is lit (`countStatuses`).
    var counts: [Int]? {
        if statuses.isEmpty {
            return nil
        }
        var counts = [0, 0, 0, 0]
        for status in statuses {
            counts[status.rawValue] += 1
        }
        return counts
    }
}

/// The schools to light now (closings.ts `lightAndSee`): each school with a row on its own map
/// day, with that row's status. None when the file or the zones are for another directory, or
/// any day of the file has a row past the directory's end.
func litSchools(_ closings: ClosingsFile, points: SchoolPoints, told: ToldZones, now: Int64) -> LitSchools {
    guard sameStamp(points.directory, closings.directory) else {
        return LitSchools()
    }
    if case .zones(let zones) = told, !zonesFor(zones, closings.directory) {
        return LitSchools()
    }
    // Each zone's map day, worked out once: a file names a handful of zones. No zone is kept
    // under the empty name, which no zone has.
    var days: [String: String?] = [:]
    func dayIn(_ zone: String?) -> String? {
        let key = zone ?? String()
        if let known = days[key] {
            return known
        }
        let day = mapDay(now, zone)
        days[key] = .some(day)
        return day
    }
    var picked: [(school: Int, status: ClosingStatus)] = []
    var lit = LitSchools()
    for group in closings.days {
        let rows = decodeDay(group)
        if Int(rows.schools.last ?? 0) >= points.count {
            return LitSchools()
        }
        for (at, position) in rows.schools.enumerated() {
            let school = Int(position)
            guard school < points.count, let place = points.place(of: school), let status = element(rows.statuses, at) else {
                return LitSchools()
            }
            let district = Int(points.districts[school])
            let zone = schoolZone(told, school: school, district: district, lon: place.lon, lat: place.lat)
            if zone == nil {
                lit.unzoned = true
            }
            if dayIn(zone) == group.day {
                picked.append((school: school, status: status))
            }
        }
    }
    // One row a school at most (its map day's), in school order.
    picked.sort { $0.school < $1.school }
    lit.schools = picked.map { $0.school }
    lit.statuses = picked.map { $0.status }
    return lit
}

/// The days the map shows for schools in these zones (map-day.ts `shownDays`): the latest
/// first, each with its zones in the order given.
func shownDays(_ now: Int64, _ zones: [String?]) -> [ShownDay] {
    var order: [String] = []
    var zonesOn: [String: [String?]] = [:]
    for zone in zones {
        guard let day = mapDay(now, zone) else {
            continue
        }
        if zonesOn[day] == nil {
            order.append(day)
        }
        zonesOn[day, default: []].append(zone)
    }
    return order.sorted(by: >).map { day in
        let list = zonesOn[day] ?? []
        return ShownDay(day: day, zones: list, today: list.allSatisfy { clockToday(now, $0) == day })
    }
}

/// The zones whose days the map shows, and those it names (live.ts `planFor`): with a file's
/// zones, each of them, and the schools with none where some are listed; with none to be had,
/// the day every contiguous US clock agrees on.
func mapZones(_ told: ToldZones, unzoned: Bool) -> (all: [String?], named: [String?]) {
    switch told {
    case .unread:
        return ([unreadZone], [unreadZone])
    case .noFile:
        return ([nil], [nil])
    case .zones(let zones):
        let names: [String?] = zones.names.map { Optional($0) }
        let all = names + [nil]
        return (all, unzoned || names.isEmpty ? all : names)
    }
}

extension StatusKey {
    /// The closings file's code of a status (the styles' colors are written by it).
    public var light: Int {
        switch self {
        case .closed:
            return ClosingStatus.closed.rawValue
        case .delayed:
            return ClosingStatus.delayed.rawValue
        case .remote:
            return ClosingStatus.remote.rawValue
        case .earlyDismissal:
            return ClosingStatus.earlyDismissal.rawValue
        }
    }
}

/// A light's status, as a view may know it.
func lightKey(_ status: ClosingStatus) -> StatusKey {
    switch status {
    case .closed:
        return StatusKey.closed
    case .delayed:
        return StatusKey.delayed
    case .remote:
        return StatusKey.remote
    case .earlyDismissal:
        return StatusKey.earlyDismissal
    }
}

/// The key for these counts (`countStatuses`), or with none of them.
func mapKey(_ counts: [Int]?) -> MapLive.Key {
    let statuses: [(status: ClosingStatus, name: ShownText)] = [
        (ClosingStatus.closed, SiteWords.statusClosed),
        (ClosingStatus.delayed, SiteWords.statusDelayed),
        (ClosingStatus.remote, SiteWords.statusRemote),
        (ClosingStatus.earlyDismissal, AppWords.early),
    ]
    let items = statuses.map { entry -> MapLive.Key.Item in
        let count = counts.flatMap { element($0, entry.status.rawValue) }
        return MapLive.Key.Item(
            status: lightKey(entry.status),
            name: entry.name,
            count: count.flatMap { try? SiteFormat.number(Double($0)) },
            quiet: count == 0
        )
    }
    return MapLive.Key(label: SiteWords.legendLabel, items: items)
}

/// The pill for the days shown and the closings file.
private func mapPill(_ closings: ClosingsFile, days: [ShownDay], input: MapLiveInput) -> MapLive.Pill? {
    let day = (try? MapWords.days(days)) ?? nil
    var update: ShownText?
    var live = false
    if let zone = input.viewerZone,
       let state = try? updateState(generatedAt: closings.generatedAt, online: input.online, zone: zone, now: input.now, heldMs: input.heldMs) {
        live = state.live
        update = state.live ? try? AppFormat.liveTime(closings.generatedAtMs, zone: zone) : state.text
    }
    if day == nil && update == nil {
        return nil
    }
    return MapLive.Pill(live: live, day: day, update: update, updateAfterDay: day == nil ? nil : update.map { AppFormat.afterDot($0) })
}

/// The pill as it is shown: the day's, or where that would leave a map with no light unexplained, one line in its
/// place. While the first reads are on their way, nothing: that is no answer yet.
private func linePill(_ pill: MapLive.Pill?, isDark: Bool, input: MapLiveInput) -> MapLive.Pill? {
    func line(_ words: ShownText) -> MapLive.Pill {
        return MapLive.Pill(live: false, day: words, update: nil, updateAfterDay: nil)
    }
    if let pill = pill {
        guard isDark, !pill.live else {
            return pill
        }
        if !input.online {
            return line(AppWords.youreOffline)
        }
        return input.isCut ? line(AppWords.cantReach) : pill
    }
    if !input.online {
        return line(AppWords.youreOffline)
    }
    return input.settled && input.isCut ? line(AppWords.cantReach) : nil
}

/// The map's live model for an input.
public func mapLive(_ input: MapLiveInput) -> MapLive {
    let now = input.now
    // The site ships a predictions file, so with none for this directory the zones are unread.
    var told = ToldZones.unread
    if let predictions = input.predictions, let closings = input.closings, sameStamp(predictions.directory, closings.directory) {
        told = ToldZones.zones(zonesOf(predictions))
    }
    let points = input.points.flatMap { held in
        input.closings.map { sameStamp(held.directory, $0.directory) } == false ? nil : held
    }

    var lit = LitSchools()
    if let closings = input.closings, let held = points {
        lit = litSchools(closings, points: held, told: told, now: now)
    }

    var school: MapLive.School?
    if let record = input.record, let held = input.points, sameStamp(held.directory, record.directory), let place = held.place(of: record.index) {
        let zone = schoolZone(told, school: record.index, district: record.district?.index ?? -1, lon: place.lon, lat: place.lat)
        let status = litStatus(input.closings, directory: record.directory, school: record.index, zone: zone, now: now)
        school = MapLive.School(id: record.id, index: record.index, place: place, status: status.map(lightKey))
    }

    guard let closings = input.closings else {
        return MapLive(lights: [], pill: linePill(nil, isDark: true, input: input), key: mapKey(nil), school: school, directory: input.points?.directory, nextChange: nil, waits: true)
    }

    // The days the map shows, and whether the file is shown over them.
    let zones = mapZones(told, unzoned: lit.unzoned)
    let days = Set(zones.all.compactMap { mapDay(now, $0) })
    let listed = closings.days.isEmpty == false
    let lights = closings.days.contains { days.contains($0.day) }
    let blind = listed && told == ToldZones.unread && days.isEmpty
    let shown = lights ? points != nil : !blind
    let pill = shown ? mapPill(closings, days: shownDays(now, zones.named), input: input) : nil

    // Early first, closed last: the last is drawn over the others.
    let order: [ClosingStatus] = [.earlyDismissal, .remote, .delayed, .closed]
    var groups: [MapLive.Lights] = []
    if let held = points {
        for status in order {
            var places: [MapPlace] = []
            var schools: [Int] = []
            for (at, position) in lit.schools.enumerated() where lit.statuses[at] == status {
                if let place = held.place(of: position) {
                    places.append(place)
                    schools.append(position)
                }
            }
            if places.isEmpty == false {
                groups.append(MapLive.Lights(status: lightKey(status), places: places, schools: schools))
            }
        }
    }

    var next = nextTurnOf(now, zones.all + (input.viewerZone.map { [Optional($0)] } ?? []))
    if let pill = pill, pill.live {
        next = earlier(next, liveEnds(generatedAt: closings.generatedAtMs, heldMs: input.heldMs, now: now))
    }
    var key = mapKey(lit.counts)
    if points != nil, pill?.live == true, groups.isEmpty {
        key.none = AppWords.noClosingsNow
    }
    let map = MapLive(lights: [], pill: linePill(pill, isDark: groups.isEmpty, input: input), key: key, school: school, directory: input.points?.directory, nextChange: next, waits: lights && points == nil)
    return map.lighting(groups)
}
