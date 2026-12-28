import Foundation

// The schools around: how many of the map's lights stand within 10 miles of the page's school, and as
// what. They are the very lights of the map behind the page (Screens/MapLive.swift), each a school
// with something posted for the day its own clock shows, so the card says no more than the map does.
// The school itself is not counted. How many schools there are in all is not said: one with nothing
// posted is not known to be open.
//
// It is handed beside My School's model and not in it: the model is made on the main thread from the
// school's own files, and this from the map's.
//
// This file holds no text in quotes: its words are the site's and Words/AppWords.swift's.

/// How far around: 10 miles, in metres.
let nearbyMetres: Double = 16_093.44

/// The card of the schools around.
public struct Nearby: Equatable, Sendable {
    /// The card's key, "Nearby".
    public let key: ShownText
    /// "11 closed · 3 delayed ", its space with it: each status some school has, closed, delayed,
    /// remote and early in this order.
    public let counts: ShownText
    /// "within 10 miles", after the counts in a lighter weight.
    public let within: ShownText
    /// "Map", at the key's end: a tap on the card lets the panel down from the map.
    public let map: ShownText
    /// A dot a school, in the counts' order; empty for more than `ClosedBands.nearbyMost`. They are
    /// drawn where they fit on one line (`fits(in:)`).
    public let dots: [StatusKey]
    /// The counts as parts of one bar, drawn where the dots are not.
    public let parts: [Part]

    public struct Part: Equatable, Sendable {
        public let status: StatusKey
        /// Its share of all the schools counted, over 0 to 1.
        public let share: Double
    }

    /// Whether the dots stand on one line `width` points wide.
    public func fits(in width: Double) -> Bool {
        return !dots.isEmpty && Double(dots.count - 1) * ClosedBands.nearbyStep + ClosedBands.nearbyDot <= width
    }
}

/// The schools around the page of the map's own school; nil where no light stands within 10 miles,
/// where the two are not of one school in one edition of the directory (a home school just changed),
/// and under every lead but a status posted for the map's own day and nothing posted: the approved chance
/// page has its own rows there, a status of another day would stand over that day's counts as if they were
/// its own, and the others say nothing of the day.
public func nearby(_ live: MapLive, under model: MySchoolModel) -> Nearby? {
    guard let school = live.school, let place = model.place, school.index == place.school else {
        return nil
    }
    return nearby(live, at: school.place, under: model)
}

/// The same for any school's page, from the schools' places: a saved school's page.
public func nearby(_ live: MapLive, points: SchoolPoints, under model: MySchoolModel) -> Nearby? {
    guard let place = model.place, sameStamp(points.directory, place.directory), let at = points.place(of: place.school) else {
        return nil
    }
    return nearby(live, at: at, under: model)
}

private func nearby(_ live: MapLive, at place: MapPlace, under model: MySchoolModel) -> Nearby? {
    guard let school = model.place, let directory = live.directory, sameStamp(directory, school.directory) else {
        return nil
    }
    switch model.lead {
    case .posted, .nothing:
        break
    case .other, .chance, .loading, .cantReach, .held:
        return nil
    }
    var counts: [(status: StatusKey, count: Int)] = []
    for status in StatusKey.allCases {
        var count = 0
        for lights in live.lights where lights.status == status {
            for (at, index) in lights.schools.enumerated() where index != school.school {
                if let light = element(lights.places, at), metres(place, light) <= nearbyMetres {
                    count += 1
                }
            }
        }
        if count > 0 {
            counts.append((status: status, count: count))
        }
    }
    let all = counts.reduce(0) { $0 + $1.count }
    guard all > 0, let said = try? AppFormat.nearbyCounts(counts) else {
        return nil
    }
    return Nearby(
        key: AppWords.nearby,
        counts: said,
        within: AppWords.withinTenMiles,
        map: AppWords.map,
        dots: all > ClosedBands.nearbyMost ? [] : counts.flatMap { Array(repeating: $0.status, count: $0.count) },
        parts: counts.map { Nearby.Part(status: $0.status, share: Double($0.count) / Double(all)) }
    )
}

/// How far two places are, in metres, along the ground (the haversine on a sphere of the Earth's mean
/// radius, 6,371,008.8 metres): within half a percent of the true distance.
func metres(_ from: MapPlace, _ to: MapPlace) -> Double {
    let radians = Double.pi / 180
    let north = sin((to.lat - from.lat) * radians / 2)
    let east = sin((to.lon - from.lon) * radians / 2)
    let part = north * north + cos(from.lat * radians) * cos(to.lat * radians) * east * east
    return 2 * 6_371_008.8 * asin(min(1, part.squareRoot()))
}
