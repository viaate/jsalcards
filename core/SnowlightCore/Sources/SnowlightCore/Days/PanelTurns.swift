import Foundation

// The school panel's own clocks (web/src/app/school.ts `watchSchool`): the zone the school's
// day is told by, as the panel tells it from the predictions file, and the next instant the
// panel shows again by the clock alone. Held to the site by the golden family
// school-chance.json (MySchoolChanceTests).
//
// The app reads the predictions file always (it ships no build without one), and reads no
// directory on the route to the owner's phone (route-to-phone LR-18): the site's "no file
// shipped" (its null) never arises, and a nearby school's district is never known, so no
// nearby school's clock is told by a file.

/// The zones a school of `directory` has its day told by (data/live.ts `toldZones`,
/// :739-754, with the panel's own read as `own`): the file's, where it was read against that
/// directory; else none can be had yet (the site's undefined).
func toldZones(_ predictions: PredictionsFile?, _ directory: DirectoryStamp) -> ToldZones {
    if let file = predictions {
        let zones = zonesOf(file)
        if zonesFor(zones, directory) {
            return ToldZones.zones(zones)
        }
    }
    return ToldZones.unread
}

/// The clock the panel tells a school's day by (school.ts `watchSchool`, :1124-1132): its
/// zone from the file (nil where the file gives it none), else, while none can be had, the
/// unread mark of its state (`unreadZoneOf`: `unreadZone` in the contiguous US,
/// `unknownZone` outside it).
///
/// The app's rule beside the site's: a school's clock does not change with the directory. A file still
/// of the one before tells it by the place the school had there, where the app had its record of that one
/// (`SchoolRecord.place(in:)`), until a file of the new directory is read.
func toldSchoolZone(_ predictions: PredictionsFile?, record: SchoolRecord) -> String? {
    switch toldZones(predictions, record.directory) {
    case .noFile:
        return nil
    case .unread:
        if let file = predictions, let before = record.place(in: file.directory) {
            return zoneOf(zonesOf(file), school: before.school, district: before.district?.index ?? -1)
        }
        return unreadZoneOf(record.state)
    case .zones(let zones):
        return zoneOf(zones, school: record.index, district: record.district?.index ?? -1)
    }
}

/// The clock of a school from the first of these files that can tell it: one of the record's own directory, else one
/// of a directory the school had another place in.
func toldSchoolZone(_ files: [PredictionsFile], record: SchoolRecord) -> String? {
    let own = files.first { sameStamp($0.directory, record.directory) }
    return toldSchoolZone(own ?? files.first { record.place(in: $0.directory) != nil }, record: record)
}

/// The states that keep Eastern time alone (chance.ts `EASTERN_STATES`).
private let easternStates: Set<String> = [
    "CT", "DC", "DE", "GA", "MA", "MD", "ME", "NC", "NH", "NJ", "NY", "OH", "PA", "RI", "SC",
    "VA", "VT", "WV",
]

/// The latest clock each state keeps where it keeps one other than Eastern's, or more than
/// one (chance.ts `LATEST_ZONE`).
private let latestZones: [String: String] = [
    "AL": "America/Chicago",
    "AR": "America/Chicago",
    "FL": "America/Chicago",
    "IA": "America/Chicago",
    "IL": "America/Chicago",
    "IN": "America/Chicago",
    "KY": "America/Chicago",
    "LA": "America/Chicago",
    "MI": "America/Chicago",
    "MN": "America/Chicago",
    "MO": "America/Chicago",
    "MS": "America/Chicago",
    "OK": "America/Chicago",
    "TN": "America/Chicago",
    "WI": "America/Chicago",
    "CO": "America/Denver",
    "KS": "America/Denver",
    "MT": "America/Denver",
    "ND": "America/Denver",
    "NE": "America/Denver",
    "NM": "America/Denver",
    "SD": "America/Denver",
    "TX": "America/Denver",
    "UT": "America/Denver",
    "WY": "America/Denver",
    "AZ": "America/Phoenix",
    "CA": "America/Los_Angeles",
    "ID": "America/Los_Angeles",
    "NV": "America/Los_Angeles",
    "OR": "America/Los_Angeles",
    "WA": "America/Los_Angeles",
    "AK": "America/Adak",
    "HI": "Pacific/Honolulu",
    "AS": "Pacific/Pago_Pago",
    "GU": "Pacific/Guam",
    "MP": "Pacific/Saipan",
    "PR": "America/Puerto_Rico",
    "VI": "America/St_Thomas",
]

/// The names every object of the site's own has (Object.prototype's members): the site's
/// table, a plain object, hands back a function for one of these, not a clock.
private let objectMembers: Set<String> = [
    "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__", "__proto__",
    "constructor", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString",
    "toString", "valueOf",
]

/// The clock a school keeps where the predictions file gives it none (chance.ts
/// `latestZone`): the latest any part of its state keeps, Eastern's for a state that keeps it
/// alone, and for a state not known American Samoa's, the latest of any US clock. Nil for a
/// name every object of the site's has, which its table hands back as no clock at all.
func latestZone(_ state: String) -> String? {
    if easternStates.contains(state) {
        return "America/New_York"
    }
    if let zone = latestZones[state] {
        return zone
    }
    return objectMembers.contains(state) ? nil : "Pacific/Pago_Pago"
}

/// A day's buses, where its outlook gives them (chance.ts `busesOn`).
private func busesOn(_ outlook: Outlook?, _ day: String) -> Int64? {
    guard let found = outlook else {
        return nil
    }
    for on in [found.today, found.tomorrow] {
        if case .some(.forecast(let forecast)) = on, forecast.day == day {
            return forecast.busesAt
        }
    }
    return nil
}

/// The next instant after `now` a day turns under way on a school's clock (chance.ts
/// `nextTurn`): 7:30 AM there today or tomorrow, or a day's buses before that; nil where no
/// clock can be read. The clock is the outlook's, else `zone`.
func nextTurn(_ outlook: Outlook?, zone: String?, now: Int64) -> Int64? {
    guard let timeZone = outlook?.timeZone ?? zone,
          let today = localDay(now, timeZone),
          let tomorrow = siteNextDay(today) else {
        return nil
    }
    var turns: [Int64] = []
    for day in [today, tomorrow] {
        // The day's turn: 7:30 AM, or its buses where they run before that.
        guard let starts = atWall(day, underWayAtMinute, timeZone) else {
            return nil
        }
        if let buses = busesOn(outlook, day), buses < starts {
            turns.append(buses)
        } else {
            turns.append(starts)
        }
    }
    return turns.filter { $0 > now }.min()
}

/// The earlier of two instants, either of which may be none (school.ts `earlier`).
func earlier(_ one: Int64?, _ other: Int64?) -> Int64? {
    guard let first = one else {
        return other
    }
    guard let second = other else {
        return first
    }
    return first < second ? first : second
}

/// The next instant a light the panel shows can change by the clock alone (school.ts
/// `nearbyTurn`, with no directory read): the next map turn of the school's own clock and of
/// each nearby school's that can be told, which is a nearby school's only while no zones are
/// had (its unread mark by where it is), since its district is never known.
func nearbyTurn(_ record: SchoolRecord, zone: String?, told: ToldZones, now: Int64) -> Int64? {
    var clocks: [String?] = [zone]
    for near in record.nearby {
        switch told {
        case .zones:
            // Its district is not read: its clock cannot be told (the site's undefined).
            continue
        case .noFile, .unread:
            clocks.append(schoolZone(told, school: near.index, district: -1, lon: near.lon, lat: near.lat))
        }
    }
    return nextTurnOf(now, clocks)
}

/// The next instant the school panel shows again by the clock alone (school.ts
/// `watchSchool`, :1179-1183): the earlier of the chance's turn (7:30 AM on the clock the
/// outlook gives, else the latest of the school's state, or the buses) and the map's turn of
/// each light the panel shows.
func panelTurn(_ outlook: Outlook?, record: SchoolRecord, zone: String?, predictions: PredictionsFile?, now: Int64) -> Int64? {
    let lights = nearbyTurn(record, zone: zone, told: toldZones(predictions, record.directory), now: now)
    return earlier(nextTurn(outlook, zone: latestZone(record.state), now: now), lights)
}
