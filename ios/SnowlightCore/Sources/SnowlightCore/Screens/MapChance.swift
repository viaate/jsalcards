// The Map tab's second view of the schools: tomorrow's chance of no school, which the layers button turns to
// (getsnowlight.com's map has that button). It is made of the same two things the first is made of, the predictions file
// the app reads for My School and the schools' places, and drawn as the same lights, so nothing more is read for it.
//
// A school is lit where its chance for tomorrow, on its own clock, is 10% or more as the site rounds it, in three steps.
// One that has posted for tomorrow has no chance any more, as on My School (app/chance.ts `headlineDay`): its light is its
// status's. The pill says which day tomorrow is and when the chances were made, and the key says what each step means.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// What the Map tab's lights are of.
public enum MapLayer: CaseIterable, Hashable, Sendable {
    case closings
    case chance
}

/// How high a chance on the map is.
public enum ChanceStep: Int, CaseIterable, Hashable, Sendable {
    case some
    case more
    case most

    /// The chance it begins at, as a whole percentage.
    var from: Int {
        switch self {
        case .some:
            return 10
        case .more:
            return 30
        case .most:
            return 60
        }
    }

    /// The step of a chance; nil under the first.
    static func of(_ chance: Double) -> ChanceStep? {
        // As it is written on every page of the app (SiteFormat.chance).
        let percent = (chance * 100).rounded(.toNearestOrAwayFromZero)
        return allCases.last { percent >= Double($0.from) }
    }
}

extension MapLive {
    /// The schools of one step, lowest first: the last over the others.
    public struct Chances: Equatable, Sendable {
        public let step: ChanceStep
        public let places: [MapPlace]
        let schools: [Int]

        /// What the styles color them by: 4 to 6, after the four of the closings file's statuses.
        public var code: Int {
            return 4 + step.rawValue
        }
    }
}

/// A school's or a district's tomorrow: its day and its chance.
private struct Tomorrow {
    let day: String
    let chance: Double?
    var step: ChanceStep? {
        return chance.flatMap { ChanceStep.of($0) }
    }
}

/// The map of tomorrow's chances, over the map of the closings made from the same input.
public func mapChance(_ input: MapLiveInput, over live: MapLive) -> MapLive {
    var made = MapLive(lights: [], pill: nil, key: chanceKey(lit: [:]), school: live.school.map { $0.lit(nil) }, directory: live.directory, nextChange: live.nextChange, waits: false)
    made.tomorrow = MapLive.Tomorrow()
    let age = input.predictions.map { input.now - $0.generatedAtMs } ?? Int64.max
    let points = input.points
    guard let file = input.predictions, age <= predictionsFreshMs, age >= -predictionsAheadMs else {
        // None is had: the map says what it says of its lights then, that it is offline or cannot be reached.
        made.waits = !input.settled
        return made.saying(live.pill.flatMap { $0.update == nil ? $0 : nil })
    }

    // Each clock's tomorrow, once.
    var days: [String: String?] = [:]
    var zones: [String: [String?]] = [:]
    func tomorrow(in zone: String) -> String? {
        if let known = days[zone] {
            return known
        }
        let day = schoolToday(input.now, zone).flatMap { siteNextDay($0) }
        days[zone] = .some(day)
        if let named = day {
            zones[named, default: []].append(zone)
        }
        return day
    }
    func told(_ zone: String, _ forecasts: (Int) -> Forecast?) -> Tomorrow? {
        guard let day = tomorrow(in: zone) else {
            return nil
        }
        guard let at = file.days.firstIndex(of: day), case .forecast(let forecast)? = forecasts(at) else {
            return Tomorrow(day: day, chance: nil)
        }
        return Tomorrow(day: day, chance: forecast.noSchool)
    }
    var ofDistrict: [Int: Tomorrow] = [:]
    for entry in file.districts {
        ofDistrict[entry.district] = told(entry.timeZone) { element(entry.days, $0) }
    }
    var ofSchool: [Int: Tomorrow] = [:]
    for entry in file.schools {
        if let zone = element(file.zones, entry.zone) {
            ofSchool[entry.school] = told(zone) { at in element(entry.days, at).flatMap { element(file.outlooks, $0) } }
        }
    }

    let named = zones.keys.sorted(by: >).map { day in ShownDay(day: day, zones: (zones[day] ?? []).sorted { ($0 ?? String()) < ($1 ?? String()) }, today: false) }
    let day = (try? MapWords.days(named)) ?? nil
    let update = input.viewerZone.flatMap { zone in
        // Never called live: a chance is made every few hours.
        (try? updateState(generatedAt: file.generatedAt, online: input.online, zone: zone, now: input.now, liveWithinMs: -1))?.text
    }
    if day != nil || update != nil {
        made = made.saying(MapLive.Pill(live: false, day: day, update: update, updateAfterDay: day == nil ? nil : update.map { AppFormat.afterDot($0) }))
    }
    guard let held = points, sameStamp(held.directory, file.directory) else {
        made.waits = points == nil
        return made
    }

    // What was posted for tomorrow already.
    var posted: [Int: ClosingStatus] = [:]
    if let closings = input.closings, sameStamp(closings.directory, held.directory) {
        for group in closings.days where zones[group.day] != nil {
            let rows = decodeDay(group)
            for (at, position) in rows.schools.enumerated() {
                let school = Int(position)
                guard school < held.count, let status = element(rows.statuses, at) else {
                    continue
                }
                let own = ofDistrict[Int(held.districts[school])] ?? ofSchool[school]
                if own?.day == group.day {
                    posted[school] = status
                }
            }
        }
    }

    // The chosen school's own, beside its name.
    if let own = made.school, own.index < held.count {
        if let status = posted[own.index] {
            made.tomorrow = MapLive.Tomorrow(chip: SiteWords.status(status), form: .status(lightKey(status)), day: .tomorrow)
            made.school = own.lit(lightKey(status))
        } else if let next = ofDistrict[Int(held.districts[own.index])] ?? ofSchool[own.index], let chance = next.chance,
                  let word = try? SiteFormat.chance(chance) {
            made.tomorrow = MapLive.Tomorrow(chip: word, form: .chance(chance), day: .dated(next.day))
        }
    }

    var lit: [ChanceStep: (places: [MapPlace], schools: [Int])] = [:]
    var decided: [ClosingStatus: (places: [MapPlace], schools: [Int])] = [:]
    for school in 0..<held.count {
        if let status = posted[school] {
            if let place = held.place(of: school) {
                decided[status, default: ([], [])].places.append(place)
                decided[status, default: ([], [])].schools.append(school)
            }
            continue
        }
        guard let step = (ofDistrict[Int(held.districts[school])] ?? ofSchool[school])?.step, let place = held.place(of: school) else {
            continue
        }
        lit[step, default: ([], [])].places.append(place)
        lit[step, default: ([], [])].schools.append(school)
    }
    made.chances = ChanceStep.allCases.compactMap { step in
        lit[step].map { MapLive.Chances(step: step, places: $0.places, schools: $0.schools) }
    }
    // Early first, closed last, as on the map of the closings.
    let order: [ClosingStatus] = [.earlyDismissal, .remote, .delayed, .closed]
    let lights = order.compactMap { status in
        decided[status].map { MapLive.Lights(status: lightKey(status), places: $0.places, schools: $0.schools) }
    }
    made = made.lighting(lights)
    made.key = chanceKey(lit: decided.mapValues { $0.schools.count })
    if made.chances.isEmpty && lights.isEmpty {
        made.key.none = AppWords.noChanceTomorrow
    }
    return made
}

/// The key of the chances: their steps, and the statuses that were posted for tomorrow already.
private func chanceKey(lit: [ClosingStatus: Int]) -> MapLive.Key {
    let counts = [ClosingStatus.closed, .delayed, .remote, .earlyDismissal].map { lit[$0] ?? 0 }
    var key = MapLive.Key(label: SiteWords.legendLabel, items: mapKey(counts).items.filter { !$0.quiet })
    key.chances = MapLive.Key.Chances(title: SiteWords.chanceNoSchool, steps: ChanceStep.allCases.map { step in
        MapLive.Key.Chances.Step(step: step, name: AppFormat.atLeast(step.from))
    })
    return key
}
