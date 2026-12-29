import Foundation

// What a forecast in predictions/latest.json says beyond its chances, read as the site reads it
// (web/src/data/forecast-detail.ts `forecastDetail`, web/src/data/night.ts `nightOf`): the run
// before, the night hour by hour, and how the chance adds up, each part checked on its own and
// against the rest. A part that is there and is not what the file's contract says reads as nil,
// and the rest still shows; a sum with one part that does not read is nil whole, since a sum
// with a part left out would be false.
//
// Read here: `previous`, `night`, `why` (its base, its reasons, `alert_out`, `alert_from`,
// `alert_over`, what the forecast step read) and the record, with `buses_at` and `hours` for the
// checks across parts, and `feels_7am`, the cold said beside a posted day's word, which stands apart
// from the sum: it is in no chance and no reason. `alert_from` changes the day's words alone, so one that does not read is
// left out and the rest of the sum stands. Not read:
// `announces_at` and `events` (the site's timeline, which no drawing of the app has), the
// record of few days (`thin`, which nothing says), and the night-before outlook's line
// (`outlook`), which the pipeline has switched off: a sum that holds one reads as nil here,
// where the site words it (README, "The chance's details").

/// The weather alerts a base can name its day by, or the weather of a day with no one alert.
enum DayAlert: String, Equatable, CaseIterable {
    case winterStormWarning = "winter_storm_warning"
    case winterWeatherAdvisory = "winter_weather_advisory"
    case iceStormWarning = "ice_storm_warning"
    case blizzardWarning = "blizzard_warning"
    case extremeColdWarning = "extreme_cold_warning"
}

/// The weather of a class with alerts but no one alert kind (`CountedWeather`).
enum DayWeather: String, Equatable, CaseIterable {
    case advisory
    case cold
    case lakeSnow = "lake_snow"
    case tropical
}

/// The winter alerts a day can name as starting too late for it (`LateAlert`).
enum LateAlert: String, Equatable, CaseIterable {
    case winterStormWarning = "winter_storm_warning"
    case iceStormWarning = "ice_storm_warning"
    case blizzardWarning = "blizzard_warning"
    case advisory
    case cold
    case lakeSnow = "lake_snow"
}

/// The winter alert that starts on a day too late to count for it (`LateAlertDetail`): which, and
/// when it starts.
struct LateStart: Equatable {
    let alert: LateAlert
    let at: Int64
}

/// The watches a day can name (`WatchKind`).
enum WatchAlert: String, Equatable, CaseIterable {
    case winterStormWatch = "winter_storm_watch"
    case extremeColdWatch = "extreme_cold_watch"
}

/// The watch out for a day with no alert of its own (`WatchDetail`): which, and when it starts.
struct WatchOut: Equatable {
    let alert: WatchAlert
    let at: Int64
}

/// What was out over the days off just before a first school day back (`DaysOffStorm`).
enum DaysOffStorm: String, Equatable, CaseIterable {
    case advisory
    case winterStormWarning = "winter_storm_warning"
    case iceStormWarning = "ice_storm_warning"
    case blizzardWarning = "blizzard_warning"
}

/// What stands behind the start of an extreme cold warning day (`ColdRests`): the records of
/// Illinois, Ohio and Missouri where such days are rare, North Dakota's where they are common (`own`
/// in the state itself), nothing anybody counted in between, or this winter's own days in the state.
enum ColdRests: String, Equatable, CaseIterable {
    case threeStates = "three_states"
    case between
    case often
    case own
    case winter
}

/// Why such a start does not count in full: the morning feels too warm for all of it or for any, or
/// was not read (`ColdFelt`).
enum ColdFelt: String, Equatable, CaseIterable {
    case part
    case warm = "none"
    case unread
}

/// An extreme cold warning day (`cold_start`), whose start follows how many of them the place gets.
struct ColdStart: Equatable {
    let rests: ColdRests
    /// The cold warning days in a row just before with school on (9: 9 or more), or nil.
    let run: Int?
    /// No school on the school day before.
    let after: Bool
    /// Nil: the start counts in full.
    let felt: ColdFelt?
}

/// Where the districts of a pooled base are, around the district (`PoolScope`).
enum PoolScope: String, Equatable, CaseIterable {
    case nearby
    case county
    case state
    case region
    case nation
}

/// How often a district gets a storm class's alerts against most districts (`ClassStanding`).
enum ClassStanding: String, Equatable, CaseIterable {
    case usual
    case more
    case fewer
}

/// What a state record's alert day starts no lower than (`floor`).
enum RecordFloor: String, Equatable {
    case advisory
    case dayAfter = "day_after"
}

/// Which days the chance is counted over (`BaseDetail['kind']`).
enum BaseKind: Equatable {
    /// The district's own days with the base's alert.
    case alert
    /// The district's own days right after a day with no school.
    case dayAfter
    /// The district's own days like this.
    case similarDays
    /// Other districts' days, or other private schools' (`privateSchools`).
    case pooled(PoolScope)
    /// Missouri's own school records, the one state whose days are counted (`RECORD_STATES`).
    case stateRecord(after: Bool, floor: RecordFloor?)
    /// An alert day from another state's own school records, by its code (`state_level`): how such
    /// days compare with most states', never a count of them.
    case stateLevel(String, after: Bool, floor: Bool)
    /// The day right after a winter closing by its forecast high, in whole degrees F, or nil where
    /// it was not read; `lower`: the school's state starts lower than Missouri, whose own school
    /// records the rule is counted from. With an alert or a weather, a day of that class, which
    /// starts no lower than this chance.
    case afterHigh(high: Int?, lower: Bool)
    /// The first school day after days off that a winter storm was out over, in Missouri's records.
    case daysOff(DaysOffStorm)
    /// An extreme cold warning day, by how many of them the place gets. Its alert or its weather is
    /// the day's one name: the cold, or the stronger alert out beside the cold warning.
    case coldStart(ColdStart)
    /// A storm-class day: the class's level for districts like this one.
    case stormClass(ClassStanding)
}

/// Where the chance starts (`BaseDetail`).
struct ChanceBase: Equatable {
    let kind: BaseKind
    let points: Int
    let alert: DayAlert?
    let weather: DayWeather?
    /// Counted over other recorded days than the day's own, or a record lent to another state.
    let borrowed: Bool
    /// The base is a private school's (`of`).
    let privateSchools: Bool
}

/// What a snow amount is weighed against (`against`).
enum SnowAgainst: String, Equatable {
    case storms
    case advisory
    case here
    case none
}

/// One reason that moved the chance (`ReasonDetail`).
enum ChanceReason: Equatable {
    case snowTotal(low: Double?, high: Double?, overnight: Bool, against: SnowAgainst, dated: Bool)
    case record
    case neighbors(count: Int, status: ClosingStatus)
    case timing(start: Int64, end: Int64)
    case snowHours(start: Int64, end: Int64)
    case windChill(feelsLike: Int?)
    case cold(feelsLike: Int)
    case snowStops(at: Int64)
    case sun
    case icyRoads(inches: Double)
    case ice(inches: Double?, dated: Bool)
    case saidOpen
    case trial(state: String, days: Int)

    /// The reason's kind, as the file names it.
    var kind: String {
        switch self {
        case .snowTotal:
            return "snow_total"
        case .record:
            return "record"
        case .neighbors:
            return "neighbors"
        case .timing:
            return "timing"
        case .snowHours:
            return "snow_hours"
        case .windChill:
            return "wind_chill"
        case .cold:
            return "cold"
        case .snowStops:
            return "snow_stops"
        case .sun:
            return "sun"
        case .icyRoads:
            return "icy_roads"
        case .ice:
            return "ice"
        case .saidOpen:
            return "said_open"
        case .trial:
            return "trial"
        }
    }
}

/// A reason and the points it moved the chance by.
struct ChancePart: Equatable {
    let reason: ChanceReason
    let points: Int
}

/// What a storm-class day's forecast step read (`ReadDetail`).
struct ForecastRead: Equatable {
    /// How the bound held the total (`held`).
    enum Held: String, Equatable {
        case low
        case high
        case cap
        case floor
    }

    /// Why the forecast is not in the chance, where it is not.
    let left: Int?
    let snow: Double?
    let feels: Int?
    let ice: Double?
    let held: Held?
}

/// How the chance adds up (`WhyDetail`).
struct ChanceWhy: Equatable {
    let base: ChanceBase
    let reasons: [ChancePart]
    /// A winter alert is out for the district now, though none counts for this day.
    let alertOut: Bool
    /// With `alertOut`: the alert that is out starts on this very day, at 9 AM or later on the
    /// school's clock, so it does not count for it. Nil: none does, or the file does not say.
    let alertFrom: LateStart?
    /// A winter storm watch or an extreme cold watch is out for this day, which has no alert that
    /// counts. It moves no chance. Nil: none is out, or the file does not say.
    let watch: WatchOut?
    /// The alert the base names for this day is over, though it still counts for the day: it was
    /// out, and is never said to be out.
    let alertOver: Bool
    let read: ForecastRead?
}

/// The run before this one (`PreviousRun`).
struct PreviousRun: Equatable {
    let noSchool: Double
    let at: Int64
}

/// The hours of the older hourly chart, for the check of a timing reason against them
/// (`HoursDetail`). The app draws the night chart alone.
struct HourlySeries: Equatable {
    let start: Int64
    let heavyFirst: Int?
    let heavyLast: Int?
}

/// The district's record in storms like this (`RecordDetail`), counted (`recordCount`).
struct StormRecord: Equatable {
    let proves: String
    let inches: Double?
    let closed: Int
    let remote: Int
    let days: Int
}

/// One night, read and checked (night.ts `NightDetail`): new snow from `start` to `end`, 7 AM on
/// its day, hour by hour. `least[k]` is the least new snow at any public school of the district
/// from the start to the end of hour k + 1.
struct NightSnow: Equatable {
    let day: String
    let timeZone: String
    let start: Int64
    let end: Int64
    let least: [Double]
    let low: Double
    let high: Double
    /// The heaviest span, by instants (3 or 4 hours apart), or nil.
    let heavyFirst: Int?
    let heavyLast: Int?
    /// The hourly forecast's own time.
    let nightAt: Int64
}

/// The parts of one forecast (`ForecastDetail`).
struct ForecastDetail: Equatable {
    let previous: PreviousRun?
    let busesAt: Int64?
    let why: ChanceWhy?
    let record: StormRecord?
    let night: NightSnow?
    /// How cold it is forecast to feel at 7 AM of the day, on the district's clock, in whole degrees F
    /// (`feels_7am`). The file gives it only for a day a school of the district is closed on. Nil: not given,
    /// or not a whole number from -80 to 130. It is no part of the chance or of why.
    let feelsAtSeven: Int?
}

/// What a forecast is read against (`DetailContext`).
struct DetailContext {
    /// The day it is for.
    let day: String
    /// The directory's district count.
    let districts: Int
    /// The file's own time.
    let generatedAt: Int64
    /// The district's neighbors, as the file lists them.
    let neighbors: [Int]
    /// The district's clock.
    let timeZone: String
    /// The hourly forecast every night of the file is from (`night_at`), or nil.
    let nightAt: Int64?
}

/// `Math.round`: half goes up.
func siteRound(_ value: Double) -> Double {
    return (value + 0.5).rounded(.down)
}

/// A measure in tenths within [min, max] (`isTenths`).
private func tenths(_ value: JSONValue?, _ min: Double, _ max: Double, _ near: Double = 1e-9) -> Double? {
    guard let number = value?.numeric, number.isFinite, number >= min, number <= max,
          abs(siteRound(number * 10) - number * 10) < near else {
        return nil
    }
    return number
}

/// `isInches`.
private func inches(_ value: JSONValue?) -> Double? {
    return tenths(value, 0, 120)
}

/// A key that is missing or null (`?? null`).
private func absent(_ value: JSONValue?) -> Bool {
    return value == nil || value == JSONValue.null
}

/// A flag that is missing, null or a boolean (`?? false`); nil for anything else.
private func flag(_ value: JSONValue?) -> Bool? {
    if absent(value) {
        return false
    }
    if case .some(.bool(let on)) = value {
        return on
    }
    return nil
}

/// A forecast's issue time: whether one is given; nil where it is there and is not one.
private func dated(_ value: JSONValue?) -> Bool? {
    if absent(value) {
        return false
    }
    return parseInstant(value) == nil ? nil : true
}

private func previousRun(_ value: JSONValue?) -> PreviousRun? {
    guard let run = value?.fields, let chance = run["p_no_school"]?.numeric, chance.isFinite,
          chance >= 0.01, chance <= 0.99, let at = parseInstant(run["at"]) else {
        return nil
    }
    return PreviousRun(noSchool: chance, at: at)
}

/// The hourly series, checked (`hoursOf`), of which only the heaviest hours are kept.
private func hourlySeries(_ value: JSONValue?, busesAt: Int64?) -> HourlySeries? {
    guard let series = value?.fields, let buses = busesAt,
          let kind = series["kind"]?.text, kind == "snow_total" || kind == "wind_chill",
          let start = parseInstant(series["start"]), start % hourMs == 0,
          let values = series["values"]?.items, values.count >= 2, values.count <= 36 else {
        return nil
    }
    var numbers: [Double] = []
    for item in values {
        guard let number = tenths(item, -80, 130) else {
            return nil
        }
        numbers.append(number)
    }
    // The last value is the bus hour's.
    guard let last = numbers.last, start + Int64(numbers.count - 1) * hourMs == floorDivide(buses, hourMs) * hourMs else {
        return nil
    }
    let bare = absent(series["low"]) && absent(series["high"])
    if kind == "wind_chill" {
        return bare && absent(series["heavy"]) ? HourlySeries(start: start, heavyFirst: nil, heavyLast: nil) : nil
    }
    var before = 0.0
    for number in numbers {
        if number < before {
            return nil
        }
        before = number
    }
    if !bare {
        guard let low = inches(series["low"]), let high = inches(series["high"]), low <= last, last <= high else {
            return nil
        }
    }
    if absent(series["heavy"]) {
        return HourlySeries(start: start, heavyFirst: nil, heavyLast: nil)
    }
    let most = Double(numbers.count - 1)
    guard let lit = series["heavy"]?.fields, let first = wholeValue(lit["first"], 1, most),
          let final = wholeValue(lit["last"], Double(first), most) else {
        return nil
    }
    return HourlySeries(start: start, heavyFirst: first, heavyLast: final)
}

/// Where the chance starts, checked as the contract states it (`baseOf`).
private func chanceBase(_ value: JSONValue?) -> ChanceBase? {
    guard let base = value?.fields, let points = wholeValue(base["points"], 0, 100),
          let borrowed = flag(base["borrowed"]), let live = flag(base["live"]) else {
        return nil
    }
    var weather: DayWeather?
    if !absent(base["weather"]) {
        guard let named = base["weather"]?.text, let known = DayWeather(rawValue: named) else {
            return nil
        }
        weather = known
    }
    let alertGiven = !absent(base["alert"])
    let alert = base["alert"]?.text.flatMap { DayAlert(rawValue: $0) }
    let of = absent(base["of"]) ? "districts" : base["of"]?.text
    let privateSchools = of == "private_schools"
    let ofRead = of == "districts" || privateSchools

    func made(_ kind: BaseKind, alert: DayAlert?, weather: DayWeather?, borrowed: Bool, privateSchools: Bool = false) -> ChanceBase {
        return ChanceBase(kind: kind, points: points, alert: alert, weather: weather, borrowed: borrowed, privateSchools: privateSchools)
    }

    switch base["kind"]?.text {
    case "alert":
        return alert == nil ? nil : made(BaseKind.alert, alert: alert, weather: nil, borrowed: borrowed)
    case "day_after":
        return made(BaseKind.dayAfter, alert: nil, weather: nil, borrowed: false)
    case "similar_days":
        return made(BaseKind.similarDays, alert: nil, weather: weather, borrowed: borrowed)
    case "pooled":
        guard let scope = base["scope"]?.text.flatMap({ PoolScope(rawValue: $0) }), ofRead,
              !(alertGiven && alert == nil), !(alertGiven && weather != nil) else {
            return nil
        }
        return made(BaseKind.pooled(scope), alert: alert, weather: weather, borrowed: borrowed, privateSchools: privateSchools)
    case "state_record":
        return recordBase(base, made: { kind, alert, weather, lent in
            made(kind, alert: alert, weather: weather, borrowed: lent)
        }, alert: alert, alertGiven: alertGiven, weather: weather, borrowed: borrowed, live: live)
    case "after_high":
        // The day's own name, its alert or its weather or none; a day held up by the chance of its
        // high has one.
        guard let lower = flag(base["lower"]), !borrowed, !live, !alertGiven || (alert.map { dayAfterAlerts.contains($0) } ?? false),
              alert == nil || weather == nil else {
            return nil
        }
        var high: Int?
        if !absent(base["high"]) {
            guard let read = wholeValue(base["high"], -70, 135) else {
                return nil
            }
            high = read
        }
        if high == nil, alert != nil || weather != nil {
            return nil
        }
        return made(BaseKind.afterHigh(high: high, lower: lower), alert: alert, weather: weather, borrowed: false)
    case "days_off":
        guard base["state"] == JSONValue.string("MO"), let storm = base["storm"]?.text.flatMap({ DaysOffStorm(rawValue: $0) }),
              !borrowed, !live else {
            return nil
        }
        return made(BaseKind.daysOff(storm), alert: nil, weather: nil, borrowed: false)
    case "cold_start":
        // What the number rests on must be known, or the sentence could name the wrong records. One
        // name for the day, and never a run of days with school after a day with none.
        let felt = base["felt"]?.text.flatMap { ColdFelt(rawValue: $0) }
        guard let rests = base["rests"]?.text.flatMap({ ColdRests(rawValue: $0) }), let after = flag(base["after"]), !borrowed, !live,
              alertGiven == (alert != nil), alertGiven != (weather != nil), alert.map({ dayAfterAlerts.contains($0) }) ?? (weather != DayWeather.advisory),
              absent(base["felt"]) || felt != nil else {
            return nil
        }
        var run: Int?
        if !absent(base["run"]) {
            guard let days = wholeValue(base["run"], 1, 9), !after else {
                return nil
            }
            run = days
        }
        return made(BaseKind.coldStart(ColdStart(rests: rests, run: run, after: after, felt: felt)), alert: alert, weather: weather, borrowed: false)
    case "class":
        let named = absent(base["standing"]) ? "usual" : base["standing"]?.text
        guard let standing = named.flatMap({ ClassStanding(rawValue: $0) }), ofRead,
              !(alertGiven && alert == nil), alertGiven != (weather != nil),
              !(privateSchools && standing != ClassStanding.usual), !borrowed, !live else {
            return nil
        }
        // A standing comes with the usual level it is said against, on its side of it.
        if absent(base["usual"]) != (standing == ClassStanding.usual) {
            return nil
        }
        if standing != ClassStanding.usual {
            guard let usual = wholeValue(base["usual"], 0, 100),
                  standing == ClassStanding.more ? points < usual : points > usual else {
                return nil
            }
        }
        return made(BaseKind.stormClass(standing), alert: alert, weather: weather, borrowed: false, privateSchools: privateSchools)
    default:
        return nil
    }
}

/// The alerts a day right after a closing names where it starts no lower than the day after
/// (`DAY_AFTER_ALERTS`): a class of one alert kind, else it names its weather.
private let dayAfterAlerts: [DayAlert] = [.winterStormWarning, .iceStormWarning, .blizzardWarning]

/// A base over a state's own school records (`baseOf`, `state_record`).
private func recordBase(
    _ base: [String: JSONValue],
    made: (BaseKind, DayAlert?, DayWeather?, Bool) -> ChanceBase,
    alert: DayAlert?, alertGiven: Bool, weather: DayWeather?, borrowed: Bool, live: Bool
) -> ChanceBase? {
    if let state = base["state"]?.text, levelStates.contains(state) {
        return levelBase(base, state, made: made, alert: alert, alertGiven: alertGiven, weather: weather, borrowed: borrowed, live: live)
    }
    guard base["state"] == JSONValue.string("MO"), !live else {
        return nil
    }
    if base["floor"] == JSONValue.string(RecordFloor.dayAfter.rawValue) {
        // An alert day right after a winter closing at the record of the day after: one name for
        // the day, its alert or its weather, never a later day's flag.
        guard absent(base["after"]) || base["after"] == JSONValue.bool(false) else {
            return nil
        }
        if alertGiven {
            guard let named = alert, dayAfterAlerts.contains(named), weather == nil else {
                return nil
            }
        } else if weather == nil {
            return nil
        }
        return made(BaseKind.stateRecord(after: false, floor: RecordFloor.dayAfter), alert, weather, borrowed)
    }
    var floor: RecordFloor?
    if !absent(base["floor"]) {
        guard base["floor"] == JSONValue.string(RecordFloor.advisory.rawValue) else {
            return nil
        }
        floor = RecordFloor.advisory
    }
    let known: [DayAlert] = floor == nil ? [.winterStormWarning] : [.iceStormWarning, .blizzardWarning]
    guard let after = flag(base["after"]) else {
        return nil
    }
    if alertGiven {
        guard let named = alert, known.contains(named), weather == nil else {
            return nil
        }
    }
    if let named = weather, named != DayWeather.advisory, named != DayWeather.cold {
        return nil
    }
    // A later day is an alert day's; a record lent to another state, the day after's.
    let plain = alert == nil && weather == nil
    if plain ? after : borrowed {
        return nil
    }
    if floor != nil, alert == nil {
        return nil
    }
    return made(BaseKind.stateRecord(after: after, floor: floor), alert, weather, borrowed)
}

/// The states other than Missouri whose alert days start from their own school records (`LEVEL_STATES`).
private let levelStates = ["IL", "ND", "OH", "RI", "SC"]
/// The kinds of weather such a day is named by (`LEVEL_WEATHERS`).
private let levelWeathers: [DayWeather] = [.advisory, .cold, .lakeSnow]

/// An alert day from another state's own school records, or nil where its names do not agree (`levelOf`).
private func levelBase(
    _ base: [String: JSONValue], _ state: String,
    made: (BaseKind, DayAlert?, DayWeather?, Bool) -> ChanceBase,
    alert: DayAlert?, alertGiven: Bool, weather: DayWeather?, borrowed: Bool, live: Bool
) -> ChanceBase? {
    let named = alert.flatMap { dayAfterAlerts.contains($0) ? $0 : nil }
    let floor = !absent(base["floor"])
    guard let after = flag(base["after"]), !borrowed, !live,
          !floor || base["floor"] == JSONValue.string(RecordFloor.advisory.rawValue),
          !alertGiven || named != nil, weather.map({ levelWeathers.contains($0) }) ?? true,
          // One name for the day, its alert or its weather.
          (named == nil) != (weather == nil),
          !floor || (named != nil && named != DayAlert.winterStormWarning) else {
        return nil
    }
    return made(BaseKind.stateLevel(state, after: after, floor: floor), named, weather, false)
}

/// One reason, checked as the contract states it (`reasonOf`), with the neighbors it names.
private func chancePart(_ value: JSONValue, _ context: DetailContext) -> (part: ChancePart, neighbors: [Int])? {
    guard let reason = value.fields, let points = wholeValue(reason["points"], -100, 100), points != 0,
          let kind = reason["kind"]?.text else {
        return nil
    }
    // A sign the weather cannot have: the sum would explain the chance with a false reason.
    if ["wind_chill", "cold", "icy_roads", "ice"].contains(kind), points < 0 {
        return nil
    }
    if ["sun", "said_open"].contains(kind), points > 0 {
        return nil
    }
    func made(_ reason: ChanceReason, _ neighbors: [Int] = []) -> (part: ChancePart, neighbors: [Int]) {
        return (ChancePart(reason: reason, points: points), neighbors)
    }
    /// A span of hours, its end after its start.
    func span() -> (start: Int64, end: Int64)? {
        guard let start = parseInstant(reason["start"]), let end = parseInstant(reason["end"]), start < end else {
            return nil
        }
        return (start, end)
    }
    switch kind {
    case "snow_total":
        let named = absent(reason["against"]) ? "storms" : reason["against"]?.text
        guard let against = named.flatMap({ SnowAgainst(rawValue: $0) }), let at = dated(reason["at"]),
              case .some(.bool(let overnight)) = reason["overnight"] else {
            return nil
        }
        if absent(reason["low"]), absent(reason["high"]) {
            // No amount: the line states only the comparison, never "overnight".
            return overnight || against == SnowAgainst.none
                ? nil
                : made(ChanceReason.snowTotal(low: nil, high: nil, overnight: false, against: against, dated: at))
        }
        guard let low = inches(reason["low"]), let high = inches(reason["high"]), low <= high else {
            return nil
        }
        return made(ChanceReason.snowTotal(low: low, high: high, overnight: overnight, against: against, dated: at))
    case "record":
        return made(ChanceReason.record)
    case "sun":
        return made(ChanceReason.sun)
    case "said_open":
        return made(ChanceReason.saidOpen)
    case "neighbors":
        guard let list = reason["districts"]?.items, !list.isEmpty,
              let code = wholeValue(reason["status"], 0, 3), let status = ClosingStatus(rawValue: code) else {
            return nil
        }
        var places: [Int] = []
        for item in list {
            guard let place = wholeValue(item, 0, min(Double(context.districts - 1), maxIndex)) else {
                return nil
            }
            places.append(place)
        }
        guard Set(places).count == places.count else {
            return nil
        }
        // A closing or a remote day next door only adds.
        if status == ClosingStatus.closed || status == ClosingStatus.remote, points < 0 {
            return nil
        }
        return made(ChanceReason.neighbors(count: places.count, status: status), places)
    case "timing":
        return span().map { made(ChanceReason.timing(start: $0.start, end: $0.end)) }
    case "snow_hours":
        return span().map { made(ChanceReason.snowHours(start: $0.start, end: $0.end)) }
    case "wind_chill":
        guard dated(reason["at"]) != nil else {
            return nil
        }
        if absent(reason["feels_like"]) {
            return made(ChanceReason.windChill(feelsLike: nil))
        }
        return wholeValue(reason["feels_like"], -80, 130).map { made(ChanceReason.windChill(feelsLike: $0)) }
    case "cold":
        return wholeValue(reason["feels_like"], -80, 130).map { made(ChanceReason.cold(feelsLike: $0)) }
    case "snow_stops":
        return parseInstant(reason["at"]).map { made(ChanceReason.snowStops(at: $0)) }
    case "icy_roads":
        return inches(reason["inches"]).map { made(ChanceReason.icyRoads(inches: $0)) }
    case "ice":
        guard let at = dated(reason["at"]) else {
            return nil
        }
        if absent(reason["inches"]) {
            return made(ChanceReason.ice(inches: nil, dated: at))
        }
        return inches(reason["inches"]).map { made(ChanceReason.ice(inches: $0, dated: at)) }
    case "trial":
        guard let state = reason["state"]?.text, isStateCode(state), let days = wholeValue(reason["days"], 0, 366) else {
            return nil
        }
        if !absent(reason["delay_before"]) {
            guard let before = reason["delay_before"]?.numeric, before >= 0, before <= 1,
                  siteRound(before * 100) / 100 == before else {
                return nil
            }
        }
        return made(ChanceReason.trial(state: state, days: days))
    default:
        // `outlook` too: the night-before outlook's line, which the app does not word.
        return nil
    }
}

/// Two capital letters (`/^[A-Z]{2}$/`).
private func isStateCode(_ text: String) -> Bool {
    let units = Array(text.utf16)
    return units.count == 2 && units.allSatisfy { $0 >= 0x41 && $0 <= 0x5A }
}

/// The why's forecast step, checked (`readOf`): nil where the file says none, or says it wrong.
private func forecastRead(_ why: [String: JSONValue]) -> ForecastRead? {
    let given = ["fc", "snow", "feels", "ice", "held"].filter { !absent(why[$0]) }.count
    let amount: (String) -> Double? = { key in
        guard let number = why[key]?.numeric, number.isFinite, number >= 0 else {
            return nil
        }
        return number
    }
    let left = wholeValue(why["fc"], 0, 9)
    let snow = amount("snow")
    let feels = wholeValue(why["feels"], -99, 15)
    let ice = amount("ice")
    let held = why["held"]?.text.flatMap { ForecastRead.Held(rawValue: $0) }
    let kept = [left != nil, snow != nil, feels != nil, ice != nil, held != nil].filter { $0 }.count
    // A field that does not read is a step the panel cannot say: none of them.
    guard given == kept, kept > 0, (left == nil) != (snow == nil) else {
        return nil
    }
    return ForecastRead(left: left, snow: snow, feels: feels, ice: ice, held: held)
}

/// An alert counts for a school day when it starts before this minute of it, on the school's clock:
/// 9 AM (`ALERT_COUNTS_UNTIL_HOUR`).
private let alertCountsUntilMinute = 9 * 60

/// The alert that starts on the day too late to count for it (`lateOf`), or nil for one that is not
/// what the contract says: another alert, another day, a start that would count.
private func lateStart(_ value: JSONValue?, _ context: DetailContext) -> LateStart? {
    guard let late = value?.fields, let alert = late["alert"]?.text.flatMap({ LateAlert(rawValue: $0) }),
          let at = parseInstant(late["at"]), let wall = wallTime(at, context.timeZone),
          wall.day == context.day, wall.minute >= alertCountsUntilMinute else {
        return nil
    }
    return LateStart(alert: alert, at: at)
}

/// The watch out for the day (`watchOf`), or nil for one that is not what the contract says:
/// another alert, or a start once the day's hours are over. The rest of the why stands.
private func watchOut(_ value: JSONValue?, _ context: DetailContext) -> WatchOut? {
    guard let watch = value?.fields, let alert = watch["alert"]?.text.flatMap({ WatchAlert(rawValue: $0) }),
          let at = parseInstant(watch["at"]), let wall = wallTime(at, context.timeZone),
          wall.day < context.day || (wall.day == context.day && wall.minute < alertCountsUntilMinute) else {
        return nil
    }
    return WatchOut(alert: alert, at: at)
}

/// The sum's parts, all of them read, or nil (`whyOf`).
private func chanceWhy(_ value: JSONValue?, _ context: DetailContext, busesAt: Int64?, hours: HourlySeries?) -> ChanceWhy? {
    guard let why = value?.fields, let base = chanceBase(why["base"]) else {
        return nil
    }
    let list: [JSONValue]
    if absent(why["reasons"]) {
        list = []
    } else if let items = why["reasons"]?.items {
        list = items
    } else {
        return nil
    }
    var reasons: [ChancePart] = []
    for item in list {
        guard let read = chancePart(item, context) else {
            return nil
        }
        // Whether the reason agrees with the rest of the forecast (`agrees`).
        guard read.neighbors.allSatisfy({ context.neighbors.contains($0) }) else {
            return nil
        }
        if case .snowStops(let at) = read.part.reason, let buses = busesAt, at < buses, read.part.points >= 0 {
            return nil
        }
        if case .timing(let start, let end) = read.part.reason, let series = hours,
           let first = series.heavyFirst, let last = series.heavyLast {
            guard start == series.start + Int64(first - 1) * hourMs, end == series.start + Int64(last) * hourMs else {
                return nil
            }
        }
        reasons.append(read.part)
    }
    let kinds = reasons.map { $0.reason.kind }
    guard Set(kinds).count == kinds.count else {
        return nil
    }
    // The test step is last, on a district's storm-class day or an alert day from a state's own
    // list or by its forecast high, never with a line that says school is on.
    if let step = kinds.firstIndex(of: "trial") {
        var stormy = false
        switch base.kind {
        case .stormClass:
            stormy = !base.privateSchools
        case .stateRecord, .stateLevel, .afterHigh:
            stormy = base.alert != nil || base.weather != nil
        case .alert, .dayAfter, .similarDays, .pooled, .daysOff, .coldStart:
            stormy = false
        }
        guard stormy, step == kinds.count - 1, !kinds.contains("said_open") else {
            return nil
        }
    }
    guard let out = flag(why["alert_out"]) else {
        return nil
    }
    if out, case .stormClass = base.kind {
        return nil
    }
    // An alert that is over is said only of a day whose base names one; one that starts too late for
    // the day, only of a day with one out whose base names none.
    let named = base.alert != nil || base.weather != nil
    guard let over = flag(why["alert_over"]), !over || (!out && named) else {
        return nil
    }
    var storm = false
    if case .stormClass = base.kind {
        storm = true
    }
    return ChanceWhy(
        base: base, reasons: reasons, alertOut: out, alertFrom: out && !named ? lateStart(why["alert_from"], context) : nil,
        watch: named || storm ? nil : watchOut(why["watch"], context), alertOver: over, read: forecastRead(why)
    )
}

/// The district's record, checked (`recordOf`) and counted (`recordCount`).
private func stormRecord(_ value: JSONValue?, day: String) -> StormRecord? {
    guard let record = value?.fields, let proves = record["proves"]?.text,
          ["base", "snow_total", "record"].contains(proves),
          let days = record["days"]?.items, days.count >= 1, days.count <= 8 else {
        return nil
    }
    let least = inches(record["inches"])
    if !absent(record["inches"]), least == nil {
        return nil
    }
    var closed = 0
    var remote = 0
    var before = ""
    for item in days {
        guard let past = item.fields, let date = past["day"]?.text, isPlainDay(date), date < day, date > before else {
            return nil
        }
        before = date
        let snow = inches(past["inches"])
        if !absent(past["inches"]), snow == nil {
            return nil
        }
        if !absent(past["status"]) {
            guard let status = wholeValue(past["status"], 0, 3) else {
                return nil
            }
            closed += status == 0 || status == 2 ? 1 : 0
            remote += status == 2 ? 1 : 0
        }
        if proves != "base" {
            guard let fell = snow, let floor = least, fell >= floor else {
                return nil
            }
        }
    }
    return StormRecord(proves: proves, inches: least, closed: closed, remote: remote, days: days.count)
}

/// `/^\d{4}-\d{2}-\d{2}$/`.
private func isPlainDay(_ text: String) -> Bool {
    let units = Array(text.utf16)
    guard units.count == 10 else {
        return false
    }
    for (at, unit) in units.enumerated() {
        let dash = at == 4 || at == 7
        if dash ? unit != 0x2D : (unit < 0x30 || unit > 0x39) {
            return false
        }
    }
    return true
}

// The night (web/src/data/night.ts) ---------------------------------------------------------

/// The phone shows the night while its hourly forecast is at most this old (`CHART_NBM_MAX_AGE_MS`).
let nightShownMs: Int64 = 195 * minuteMs
/// The pipeline makes it from one at most this old (`NIGHT_MAX_AGE_MS`).
private let nightMadeMs: Int64 = 150 * minuteMs
/// It is shown before 6 AM on its day (`NIGHT_CLOSE_HOUR`).
private let nightClose: Int64 = 6 * 60

/// The school day whose night a moment belongs to: its local date plus 17 hours of its clock
/// (`nightDay`).
func nightDay(_ moment: Int64, _ zone: String) -> String? {
    guard let wall = wallTime(moment, zone), let midnight = siteDayStart(wall.day) else {
        return nil
    }
    return isoDay(midnight + Int64(wall.minute) * minuteMs + moment - floorDivide(moment, minuteMs) * minuteMs + 17 * hourMs)
}

/// Whether a moment is before 6 AM on its night's day (`nightOpen`).
func nightOpen(_ moment: Int64, _ zone: String) -> Bool {
    guard let day = nightDay(moment, zone), let close = atWall(day, nightClose, zone) else {
        return false
    }
    return moment < close
}

/// One night, checked as the contract checks it (`nightOf`), or nil.
private func nightSnow(_ value: JSONValue?, _ context: DetailContext) -> NightSnow? {
    guard let night = value?.fields, let nightAt = context.nightAt, nightAt <= context.generatedAt,
          context.generatedAt - nightAt <= nightMadeMs,
          let bars = night["least"]?.items, bars.count >= 1, bars.count <= 13 else {
        return nil
    }
    var least: [Double] = []
    for bar in bars {
        guard let amount = tenths(bar, 0, 99.9, 1e-6), amount >= (least.last ?? 0) else {
            return nil
        }
        least.append(amount)
    }
    guard let last = least.last,
          let low = tenths(night["low"], -.greatestFiniteMagnitude, .greatestFiniteMagnitude, 1e-6),
          let high = tenths(night["high"], -.greatestFiniteMagnitude, .greatestFiniteMagnitude, 1e-6),
          low <= last, last <= high, high <= 99, high >= 1 else {
        return nil
    }
    // Whole inches from 2 up.
    if high >= 2, low.rounded() != low || high.rounded() != high {
        return nil
    }
    // Its window (`nightWindow`): from the first whole hour after the file's time, never before
    // 6 PM the evening before, to 7 AM on its day.
    let zone = context.timeZone
    guard let day = nightDay(context.generatedAt, zone), day == context.day, nightOpen(context.generatedAt, zone),
          let midnight = siteDayStart(day), let before = isoDay(midnight - dayMs),
          let evening = atWall(before, 18 * 60, zone), let end = atWall(day, 7 * 60, zone) else {
        return nil
    }
    let start = max(floorDivide(context.generatedAt, hourMs) * hourMs + hourMs, evening)
    guard siteRound(Double(end - start) / Double(hourMs)) == Double(least.count) else {
        return nil
    }
    var first: Int?
    var final: Int?
    if !absent(night["heavy"]) {
        guard let span = night["heavy"]?.items, span.count == 2,
              let from = wholeValue(span[0], 0, Double(least.count)), let to = wholeValue(span[1], 0, Double(least.count)),
              to - from == 3 || to - from == 4 else {
            return nil
        }
        first = from
        final = to
    }
    return NightSnow(
        day: day, timeZone: zone, start: start, end: end, least: least, low: low, high: high,
        heavyFirst: first, heavyLast: final, nightAt: nightAt
    )
}

/// Whether a night may show at `now` (`nightShows`).
func nightShows(_ night: NightSnow, now: Int64) -> Bool {
    if now - night.nightAt > nightShownMs || now >= night.start + hourMs {
        return false
    }
    return nightOpen(now, night.timeZone) && nightDay(now, night.timeZone) == night.day
}

/// The moment a night stops showing (`nightUntil`).
func nightUntil(_ night: NightSnow) -> Int64 {
    guard let close = atWall(night.day, nightClose, night.timeZone) else {
        return night.start
    }
    return min(night.nightAt + nightShownMs + 1, night.start + hourMs, close)
}

/// The parts of one forecast, each checked on its own and against the rest (`forecastDetail`).
func forecastDetail(_ value: JSONValue, _ context: DetailContext) -> ForecastDetail? {
    guard let forecast = value.fields else {
        return nil
    }
    var busesAt: Int64?
    if let at = parseInstant(forecast["buses_at"]), localDay(at, context.timeZone) == context.day {
        busesAt = at
    }
    let previous = previousRun(forecast["previous"])
    return ForecastDetail(
        previous: (previous?.at ?? Int64.max) < context.generatedAt ? previous : nil,
        busesAt: busesAt,
        why: chanceWhy(forecast["why"], context, busesAt: busesAt, hours: hourlySeries(forecast["hours"], busesAt: busesAt)),
        record: stormRecord(forecast["record"], day: context.day),
        night: nightSnow(forecast["night"], context),
        feelsAtSeven: wholeValue(forecast["feels_7am"], -80, 130)
    )
}

/// A place's own entry of the file: its days, and the districts next door, others of the directory (`neighborsOf`).
func forecastEntry(district: Int?, school: Int?, file: PredictionsFile) -> (days: [Forecast], neighbors: [Int]) {
    var days: [Forecast] = []
    var listed: JSONValue?
    if let wanted = district {
        let entry = file.districts.first(where: { $0.district == wanted })
        days = entry?.days ?? []
        listed = entry?.raw.fields?["neighbors"]
    } else if let wanted = school, let place = file.schools.firstIndex(where: { $0.school == wanted }) {
        days = (element(file.schools, place)?.days ?? []).compactMap { element(file.outlooks, $0) }
        listed = element(file.raw.fields?["schools"]?.items ?? [], place)?.fields?["neighbors"]
    }
    let neighbors = (listed?.items ?? []).compactMap { wholeValue($0, 0, Double(file.directory.districts - 1)) }.filter { $0 != district }
    return (days: days, neighbors: neighbors)
}

/// The detail of the day the chance is for, from the file and the school's own entry in it
/// (school-day.ts `dayOutlook` and `schoolOutlook`): nil where the file holds no forecast there.
func forecastDetail(district: Int?, school: Int?, day: String, zone: String, file: PredictionsFile) -> ForecastDetail? {
    guard let at = file.days.firstIndex(of: day) else {
        return nil
    }
    let (days, neighbors) = forecastEntry(district: district, school: school, file: file)
    guard case .some(.forecast(let value)) = element(days, at) else {
        return nil
    }
    let context = DetailContext(
        day: day,
        districts: file.directory.districts,
        generatedAt: file.generatedAtMs,
        neighbors: neighbors,
        timeZone: zone,
        nightAt: parseInstant(file.raw.fields?["night_at"])
    )
    return forecastDetail(value.raw, context)
}
