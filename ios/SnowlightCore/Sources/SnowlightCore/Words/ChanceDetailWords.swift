import Foundation

// The words of the chance's details, ported from the site (web/src/copy-chance.ts): its times,
// amounts and shares, and the plain sentences of "Why 22%" (`chanceFormat.plain`). Held to the
// site's own code, string for string, by the golden family chance-details.json
// (ChanceDetailsTests).
//
// Every time is the school's wall clock, with its zone's short name after it where the phone's
// clock reads otherwise ("7 AM CT"), as everywhere in the site's chance section. Where a
// function of the site's throws, this one throws (`SiteRefusal`).
//
// Not public: no code outside SnowlightCore can name this table.

/// Where the section's times are said (`Zones`): the school's clock, and the phone's.
struct ChanceZones: Equatable {
    let school: String
    /// Nil where the phone's own zone is not on the app's list: then the zone is always named,
    /// since the phone's clock cannot be said to agree.
    let viewer: String?
}

/// The storm classes (`StepClass`).
enum StormClass: Equatable {
    case advisory
    case warning
    case cold

    /// "winter advisories" (`CLASS_WORDS`).
    var alerts: String {
        switch self {
        case .advisory:
            return "winter advisories"
        case .warning:
            return "storm warnings"
        case .cold:
            return "cold warnings"
        }
    }
}

/// The day's alert as the panel names it, by its alert or its weather (`STEP_ALERTS`), and its
/// class (`CLASS_OF`).
struct NamedAlert: Equatable {
    let name: String
    let storm: StormClass
    let isBlizzard: Bool
    let isTropical: Bool

    init(_ alert: DayAlert) {
        isBlizzard = alert == DayAlert.blizzardWarning
        isTropical = false
        switch alert {
        case .winterStormWarning:
            name = "winter storm warning"
            storm = StormClass.warning
        case .winterWeatherAdvisory:
            name = "winter advisory"
            storm = StormClass.advisory
        case .iceStormWarning:
            name = "ice storm warning"
            storm = StormClass.warning
        case .blizzardWarning:
            name = "blizzard warning"
            storm = StormClass.warning
        case .extremeColdWarning:
            name = "cold warning"
            storm = StormClass.cold
        }
    }

    init(_ weather: DayWeather) {
        isBlizzard = false
        isTropical = weather == DayWeather.tropical
        switch weather {
        case .advisory:
            name = "winter advisory"
            storm = StormClass.advisory
        case .cold:
            name = "cold warning"
            storm = StormClass.cold
        case .lakeSnow:
            name = "lake effect snow warning"
            storm = StormClass.warning
        case .tropical:
            name = "hurricane or tropical storm warning"
            storm = StormClass.warning
        }
    }

    /// An alert that starts too late for its day, by the same names.
    init(_ late: LateAlert) {
        switch late {
        case .winterStormWarning:
            self.init(DayAlert.winterStormWarning)
        case .iceStormWarning:
            self.init(DayAlert.iceStormWarning)
        case .blizzardWarning:
            self.init(DayAlert.blizzardWarning)
        case .advisory:
            self.init(DayWeather.advisory)
        case .cold:
            self.init(DayWeather.cold)
        case .lakeSnow:
            self.init(DayWeather.lakeSnow)
        }
    }

    /// "A winter storm warning", "An ice storm warning" (`anAlert`).
    var withArticle: String {
        let first = name.utf8.first.map { [0x61, 0x65, 0x69, 0x6F, 0x75].contains($0) } ?? false
        return (first ? "an " : "a ") + name
    }

    var sentenceStart: String {
        return ChanceWords.capital(withArticle)
    }
}

enum ChanceWords {
    private static let space = SiteFormat.noBreakSpace
    /// The site's minus sign (`MINUS`).
    static let minus = "\u{2212}"

    // Numbers and shares ----------------------------------------------------------------

    /// A number as JavaScript writes it (`String`), for the sizes a measure has.
    static func plain(_ value: Double) -> String {
        if value == value.rounded(.down), abs(value) < 1e15 {
            return "\(Int64(value))"
        }
        return "\(value)"
    }

    /// An amount to the hundredth as JavaScript's `toFixed(2)` rounds it, a trailing zero dropped:
    /// "0.15", "1". It rounds the number itself, not its product by 100, whose own rounding can
    /// reach a half the number does not: the product's error is read back and breaks that tie.
    static func hundredths(_ value: Double) -> String {
        let product = value * 100
        let error = (-product).addingProduct(value, 100)
        let whole = product.rounded(.down)
        let past = product - whole - 0.5
        return plain((past > 0 || (past == 0 && error >= 0) ? whole + 1 : whole) / 100)
    }

    static func capital(_ text: String) -> String {
        return text.prefix(1).uppercased() + text.dropFirst()
    }

    /// A measure in tenths without a trailing zero: 7.5, 8 (`tenths`).
    static func tenths(_ value: Double) -> String {
        return plain(siteRound(value * 10) / 10)
    }

    /// "8 inches", "6 to 9 inches", "1 inch" (`inchWords`).
    static func inchWords(_ low: Double, _ high: Double) -> String {
        let unit = tenths(high) == "1" ? "inch" : "inches"
        return low == high ? "\(tenths(high)) \(unit)" : "\(tenths(low)) to \(tenths(high)) \(unit)"
    }

    /// "7.5 in", "6 to 9 in" (`inches`).
    static func inches(_ low: Double, _ high: Double) -> String {
        return low == high ? "\(tenths(high))\(space)in" : "\(tenths(low)) to \(tenths(high))\(space)in"
    }

    /// "1 inch", "5.6 inches" (`inchesSaid`).
    private static func inchesSaid(_ value: Double) -> String {
        let said = tenths(value)
        return said == "1" ? "1 inch" : "\(said) inches"
    }

    private static func inchWord(_ said: String) -> String {
        return said == "1" ? "inch" : "inches"
    }

    /// "12 degrees", "5 degrees below zero" (`degreesSaid`).
    static func degreesSaid(_ feels: Int) -> String {
        return feels < 0 ? "\(-feels) degrees below zero" : "\(feels) degrees"
    }

    /// Whole points with their sign: "+16", "−3", "0" (`rowPoints`).
    static func points(_ points: Int) -> String {
        if points == 0 {
            return "0"
        }
        return points > 0 ? "+\(points)" : "\(minus)\(-points)"
    }

    /// The shares a rate is said as, the easiest to read first (`SHARES`).
    private static let shares: [(some: Int, of: Int)] = [
        (1, 2), (1, 3), (2, 3), (1, 4), (3, 4), (1, 5), (2, 5), (3, 5), (4, 5),
        (1, 10), (3, 10), (7, 10), (9, 10), (19, 20), (49, 50), (99, 100),
    ]

    /// A share true to the whole percent ("3 in 10"), else the largest plain one under it
    /// (`shareOf`).
    private static func shareOf(_ percent: Int) throws -> (some: Int, of: Int, more: Bool) {
        guard percent >= 1, percent <= 99 else {
            throw SiteRefusal()
        }
        let one = (some: 1, of: Int(siteRound(100 / Double(percent))))
        for share in shares + [one] where Int(siteRound(Double(share.some * 100) / Double(share.of))) == percent {
            return (share.some, share.of, false)
        }
        var below = (some: 1, of: 100)
        for share in shares + (2...100).map({ (some: 1, of: $0) }) {
            let value = Double(share.some) / Double(share.of)
            if Double(share.some * 100) / Double(share.of) <= Double(percent) - 0.5, value > Double(below.some) / Double(below.of) {
                below = share
            }
        }
        return (below.some, below.of, true)
    }

    /// "1 in 14", "half of", "more than 2 in 5" (`levelShare`).
    private static func levelShare(_ percent: Int) throws -> String {
        let found = try shareOf(percent)
        let share = found.some == 1 && found.of == 2 ? "half of" : "\(found.some) in \(found.of)"
        return found.more ? "more than \(share)" : share
    }

    /// How many of the past days had no school, as a sentence's start (`shareStart`).
    private static func shareStart(_ points: Int) throws -> String {
        if points <= 1 {
            return "Fewer than 1 in 20"
        }
        if points >= 99 {
            return "More than 19 in 20"
        }
        let found = try shareOf(points)
        let share = found.some == 1 && found.of == 2 ? "half" : "\(found.some) in \(found.of)"
        return capital(found.more ? "more than \(share)" : share)
    }

    // Times -----------------------------------------------------------------------------

    private static func wall(_ instant: Int64, _ zone: String) throws -> WallTime {
        guard let wall = wallTime(instant, zone) else {
            throw SiteRefusal()
        }
        return wall
    }

    /// "5 PM", "5:30 AM" (`shortTime`).
    private static func shortTime(_ instant: Int64, _ zone: String) throws -> String {
        let wall = try wall(instant, zone)
        let hour = wall.minute / 60
        if wall.minute % 60 != 0 {
            return SiteFormat.clockText(hour, wall.minute % 60).drawnString
        }
        return "\(hour % 12 == 0 ? 12 : hour % 12)\(space)\(hour < 12 ? "AM" : "PM")"
    }

    /// A US zone's short name, as the site's browser writes it (`zoneName`): "CT", "ET", "MST"
    /// where it keeps one time all year.
    private static let zoneNames: [String: String] = [
        "America/New_York": "ET", "America/Detroit": "ET", "America/Kentucky/Louisville": "ET",
        "America/Kentucky/Monticello": "ET", "America/Indiana/Indianapolis": "ET", "America/Indiana/Vincennes": "ET",
        "America/Indiana/Winamac": "ET", "America/Indiana/Marengo": "ET", "America/Indiana/Petersburg": "ET",
        "America/Indiana/Vevay": "ET", "America/Indiana/Tell_City": "CT", "America/Indiana/Knox": "CT",
        "America/Chicago": "CT", "America/Menominee": "CT", "America/North_Dakota/Center": "CT",
        "America/North_Dakota/New_Salem": "CT", "America/North_Dakota/Beulah": "CT", "America/Denver": "MT",
        "America/Boise": "MT", "America/Phoenix": "MST", "America/Los_Angeles": "PT", "America/Anchorage": "AKT",
        "America/Juneau": "AKT", "America/Sitka": "AKT", "America/Metlakatla": "AKT", "America/Yakutat": "AKT",
        "America/Nome": "AKT", "America/Adak": "HAT", "Pacific/Honolulu": "HST", "Pacific/Pago_Pago": "American Samoa Time",
        "Pacific/Guam": "Guam Time", "Pacific/Saipan": "Northern Mariana Islands Time", "America/Puerto_Rico": "AST",
        "America/St_Thomas": "AST",
    ]

    /// The school's zone after a time, where the phone's clock reads otherwise (`zoneAfter`).
    static func zoneAfter(_ instant: Int64, _ zones: ChanceZones) throws -> String {
        if zones.school == zones.viewer {
            return ""
        }
        if let viewer = zones.viewer, try wall(instant, zones.school) == wall(instant, viewer) {
            return ""
        }
        guard let name = zoneNames[zones.school] else {
            throw SiteRefusal()
        }
        return space + name
    }

    /// A school's time: "7 AM", "7 AM CT" (`clock`).
    static func clock(_ instant: Int64, _ zones: ChanceZones) throws -> String {
        return try shortTime(instant, zones.school) + zoneAfter(instant, zones)
    }

    /// The same, "noon" and "midnight" for 12 PM and 12 AM (`plainClock`).
    static func plainClock(_ instant: Int64, _ zones: ChanceZones) throws -> String {
        let said = try clock(instant, zones)
        for (hour, word) in [("12\(space)PM", "noon"), ("12\(space)AM", "midnight")] where said.hasPrefix(hour) {
            return word + said.dropFirst(hour.count)
        }
        return said
    }

    /// A moment to the minute on the school's clock: "8:14 PM", "8:14 PM CT", as the site's
    /// timeline says one (`momentTime`), its zone unbroken from it.
    static func minuteTime(_ instant: Int64, _ zones: ChanceZones) throws -> String {
        return try SiteFormat.time(instant, zone: zones.school).drawnString + zoneAfter(instant, zones)
    }

    /// "2 to 5 AM", "11 PM to 2 AM" (`hourSpan`).
    static func hourSpan(_ start: Int64, _ end: Int64, _ zones: ChanceZones) throws -> String {
        let from = try shortTime(start, zones.school)
        let to = try shortTime(end, zones.school)
        let first = from.suffix(2) == to.suffix(2) ? String(from.dropLast(3)) : from
        return try "\(first) to \(to)" + zoneAfter(end, zones)
    }

    /// The weekday a time falls on, " Tuesday" or " Tue", while it is a day off or more
    /// (`ahead`).
    static func ahead(_ at: Int64, now: Int64, _ zones: ChanceZones, short: Bool = false) throws -> String {
        if at - now < dayMs {
            return ""
        }
        let day = try SiteFormat.weekday(wall(at, zones.school).day).drawnString
        return " " + (short ? String(day.prefix(3)) : day)
    }

    /// How long until a moment: "8h 25m", "45m", "8h"; nil once it has come (`until`).
    static func until(_ at: Int64, now: Int64) -> String? {
        // Whole minutes still to go, rounded up: 30 seconds before is "1m".
        let whole = floorDivide(at - now + minuteMs - 1, minuteMs)
        guard whole > 0 else {
            return nil
        }
        let hours = whole / 60
        let rest = whole % 60
        if hours == 0 {
            return "\(rest)m"
        }
        return rest == 0 ? "\(hours)h" : "\(hours)h\(space)\(rest)m"
    }

    /// "in 4h 46m"; with its weekday when it is half a day or more away: "Wednesday, in 13h"
    /// (`countdown`).
    static func countdown(_ at: Int64, now: Int64, _ zones: ChanceZones) throws -> String? {
        guard let left = until(at, now: now) else {
            return nil
        }
        let span = "in " + left.replacingOccurrences(of: space, with: " ")
        if at - now <= 12 * hourMs - minuteMs {
            return span
        }
        return try "\(SiteFormat.weekday(wall(at, zones.school).day).drawnString), \(span)"
    }

    /// Which way the chance moved since the run before: "Up from 41% at 5 PM" (`moved`).
    static func moved(_ previous: PreviousRun, current: Double, now: Int64, _ zones: ChanceZones) throws -> String? {
        let day = try wall(previous.at, zones.school).day
        let days = try (parseLocalDate(wall(now, zones.school).day) - parseLocalDate(day)) / dayMs
        if days < 0 || days > 6 || previous.at > now {
            return nil
        }
        let when: String
        if days == 0 {
            when = try "at " + clock(previous.at, zones)
        } else if days == 1 {
            when = try wall(previous.at, zones.school).minute >= 17 * 60 ? "last night" : "yesterday"
        } else {
            when = try "on " + SiteFormat.weekday(day).drawnString
        }
        let before = siteRound(previous.noSchool * 100)
        let after = siteRound(current * 100)
        if before == after {
            return "Same as \(when)"
        }
        return try "\(before < after ? "Up" : "Down") from \(SiteFormat.chance(previous.noSchool).drawnString) \(when)"
    }

    // The night's chart -----------------------------------------------------------------

    /// "Heaviest snow 2 to 5 AM" (`heaviestKey`).
    static func heaviestKey(_ start: Int64, _ end: Int64, _ zones: ChanceZones) throws -> String {
        return try "\(heaviestSnow) " + hourSpan(start, end, zones)
    }

    /// "6 to 9 in by 7 AM" (`endKey`, its two parts as one).
    static func endKey(_ low: Double, _ high: Double, _ end: Int64, _ zones: ChanceZones) throws -> String {
        return try "\(inches(low, high)) by " + clock(end, zones)
    }

    /// The night in a sentence, for VoiceOver (`nightSummary`).
    static func nightSummary(_ night: NightSnow, _ zones: ChanceZones) throws -> String {
        return try "From \(clock(night.start, zones)) to \(clock(night.end, zones)), the forecast has "
            + "\(inchWords(night.low, night.high)) of new snow at the district’s public schools."
    }

    // The titles of the why -------------------------------------------------------------

    /// The site's word for going back (copy-flights.ts `flightsCopy.back`).
    static let back = "Back"
    /// `chanceCopy.now`.
    static let now = "Now"
    /// `chanceCopy.heaviest`.
    static let heaviestSnow = "Heaviest snow"
    /// `LINE_TITLES.snow_total`.
    static let snow = "Snow"
    /// `LINE_TITLES.wind_chill`.
    static let windChill = "Wind chill at the bus stop"
    /// `LINE_TITLES.cold`.
    static let coldAtStop = "Cold at the bus stop"
    static let total = "All together"
    /// The joined row's parts (`partWords`).
    static let partIce = "Ice"
    static let partCold = "Cold at 7 AM"
    static let partSum = "Together"
    static let startCalm = "No winter alert"
    static let startCalmOut = "No winter alert for this day"
    /// The same, where the alert out starts on the day itself, too late to count for it.
    static let startLate = "No winter alert before school"
    static let startAfter = "Right after a day with no school"
    /// The weather service, as every sentence of the site names it.
    static let weatherService = "National Weather Service"

    static func why(_ percent: Int) -> String {
        return "Why \(percent)%"
    }

    /// The kind of day a line is, as its short title (`LINE_TITLES`).
    static func lineTitle(_ reason: ChanceReason) -> String {
        switch reason {
        case .snowTotal:
            return snow
        case .record:
            return "Its own past closings"
        case .neighbors:
            return "Districts next door"
        case .timing:
            return heaviestSnow
        case .snowHours:
            return "Hours of snow"
        case .windChill:
            return windChill
        case .cold:
            return coldAtStop
        case .snowStops:
            return "When the snow ends"
        case .sun:
            return "Sun before the day"
        case .icyRoads:
            return "Icy side streets"
        case .ice:
            return "Ice"
        case .saidOpen:
            return "Said school is on"
        case .trial:
            return "This winter’s alert days"
        }
    }

    /// "About 5.6 inches of snow by 1 PM" (`build.snowTitle`).
    static func snowTitle(_ snow: Double, _ end: String) -> String {
        if snow == 0 {
            return "No snow by \(end)"
        }
        return snow < 1 ? "Under 1 inch of snow by \(end)" : "About \(inchesSaid(snow)) of snow by \(end)"
    }

    static func iceTitle(_ ice: String?, _ end: String) -> String {
        guard let amount = ice else {
            return "A little ice by \(end)"
        }
        return "At least \(amount) \(inchWord(amount)) of ice by \(end)"
    }

    static func coldTitle(_ day: String) -> String {
        return "Cold at 7 AM\(day)"
    }

    static func saidOpenTitle(_ district: String) -> String {
        return "\(district) said school is on"
    }

    static let saidOpenLine = "So the chance drops this far."

    /// The quiet line for the snow that did not move the chance, and what joined it (`still`,
    /// with no place said and no usual known).
    static func still(ice: Bool, cold: Bool) -> String {
        let snow = "the National Weather Service forecast’s snow"
        let what = ice && cold ? "\(snow), ice or cold" : ice ? "\(snow) or ice" : cold ? "\(snow) or cold" : snow
        return "No change from \(what)."
    }

    // The headline: the one plain reason --------------------------------------------------

    private static func recordStart(_ after: Bool) -> String {
        return after ? "School was off the day before. " : ""
    }

    static func moreOwn(_ district: String, _ storm: StormClass) -> String {
        return "\(district) gets more \(storm.alerts) than a typical district. Places like that close less often on each one."
    }

    static func fewerOwn(_ district: String, _ storm: StormClass) -> String {
        return "\(district) gets fewer \(storm.alerts) than a typical district. Places like that close more on each one."
    }

    static func snowHeadline(_ up: Bool) -> String {
        return up
            ? "The forecast has more snow than usual here, so the chance goes up."
            : "The forecast has less snow than usual here, so the chance goes down."
    }

    static let iceHeadline = "The forecast has ice, so the chance goes up."

    static func coldHeadline(_ day: String) -> String {
        return "It will be very cold at 7 AM\(day), so the chance goes up."
    }

    static func saidOpenHeadline(_ district: String) -> String {
        return "\(district) said school is on, so the chance is low."
    }

    /// That the day's alert is out, or, where it is over, that it was and is no more
    /// (`alertSaid`). `was`: the weekday it was out for, where it is over; else nil. With no day
    /// the sentence is of the day the chance is for.
    private static func alertSaid(_ alert: NamedAlert, _ day: String?, was: String?) -> String {
        if let gone = was {
            return "\(alert.sentenceStart) was out for \(gone). It is over now."
        }
        guard let named = day else {
            return "\(alert.sentenceStart) is out."
        }
        return "\(alert.sentenceStart) is out for \(named)."
    }

    static func startHeadline(_ alert: NamedAlert, _ day: String, over: Bool) -> String {
        return over
            ? "\(alert.sentenceStart) was out for \(day). It is over now, but it still sets this chance."
            : "\(alertSaid(alert, day, was: nil)) That sets this chance."
    }

    static func partsHeadline(_ alert: NamedAlert, _ day: String, over: Bool) -> String {
        return "\(alertSaid(alert, day, was: over ? day : nil)) The parts below add up to this chance."
    }

    /// A day with no winter alert (`calm`; `calmOut` while one is out now).
    static func calm(_ points: Int, snowy: Bool, out: Bool) -> String? {
        if out {
            return snowy ? "The forecast has snow or ice, so the chance goes up." : nil
        }
        if snowy {
            return "No winter warning or advisory is out. The forecast has snow or ice, so the chance goes up."
        }
        return points <= 5
            ? "No winter warning or advisory is out, so the chance is low. Floods, thunderstorms, wind and fog do not change it."
            : "No winter warning or advisory is out. Floods, thunderstorms, wind and fog do not change this chance."
    }

    /// The day after a day off (`after`; `afterOut` while an alert is out now).
    static func after(_ points: Int, snowy: Bool, out: Bool) -> String {
        if out {
            return snowy
                ? "School was off the day before. The forecast has snow or ice, so the chance goes up."
                : "School was off the day before."
        }
        if snowy {
            return "School was off the day before. No winter warning or advisory is out now. The forecast has snow or ice, so the chance goes up."
        }
        return points <= 5
            ? "School was off the day before. No winter warning or advisory is out now, so the chance is low."
            : "School was off the day before. No winter warning or advisory is out now."
    }

    /// From this minute on the school's clock, 4 PM, most schools are out: an alert that starts then
    /// is too late for the day whenever they decide (`SCHOOL_OUT_HOUR`).
    private static let schoolOutMinute = 16 * 60

    /// A day with no alert of its own on which a winter alert starts too late to count (`late`):
    /// which, when, and that the chance leaves it out. The words follow the school's clock: the
    /// weekday is named on every day but the alert's own, and from its own minute on it "started".
    /// `snowy`: the forecast's snow or ice raised the day.
    static func late(_ from: LateStart, now: Int64, _ zones: ChanceZones, snowy: Bool) throws -> String {
        let starts = try wall(from.at, zones.school)
        let on = try wall(now, zones.school).day == starts.day ? "" : " on " + SiteFormat.weekday(starts.day).drawnString
        let why = starts.minute >= schoolOutMinute ? "Most schools are out by then" : "Most schools decide before then"
        let said = try "\(NamedAlert(from.alert).sentenceStart) \(now >= from.at ? "started" : "starts") at \(plainClock(from.at, zones))\(on). "
            + "\(why), so it does not raise this chance."
        return snowy ? said + " The snow or ice in the forecast does raise it." : said
    }

    static func alertDays(_ alert: NamedAlert, _ points: Int, was: String?) -> String {
        let often: String
        if points <= 1 {
            often = "almost never close"
        } else if points <= 20 {
            often = "do not often close"
        } else if points <= 40 {
            often = "sometimes close"
        } else if points <= 60 {
            often = "close about half the time"
        } else if points <= 98 {
            often = "close most of the time"
        } else {
            often = "almost always close"
        }
        return "\(alertSaid(alert, nil, was: was)) Schools here \(often) on days like this."
    }

    /// The day after a winter closing, from Missouri's own school records (`afterRecord`), and
    /// the same with an alert out (`afterFloor`).
    static func afterRecord(_ points: Int, borrowed: Bool, alert: NamedAlert?, was: String?) throws -> String {
        let before = "School was closed or remote for winter weather the day before."
        let lent = borrowed ? " We use Missouri’s number here." : ""
        let share = try levelShare(points)
        if let named = alert {
            return "\(before) \(alertSaid(named, nil, was: was)) The chance starts no lower than with no alert. In Missouri, \(share) districts have no school the next day.\(lent)"
        }
        return "\(before) In Missouri, \(share) districts have no school the next day too.\(lent)"
    }

    /// An alert day from Missouri's own school records (`alertRecord`, `floorRecord`).
    static func alertRecord(_ alert: NamedAlert, after: Bool, floor: Bool, _ points: Int, was: String?) throws -> String {
        let share = try levelShare(points)
        let start = "\(recordStart(after))\(alertSaid(alert, nil, was: was))"
        let lower = was == nil ? "It starts no lower than" : "The chance starts no lower than on"
        return floor
            ? "\(start) \(lower) a winter advisory day like this. In Missouri, \(share) districts have no school on those days."
            : "\(start) In Missouri, \(share) districts have no school on days like this."
    }

    // The rows' sentences -----------------------------------------------------------------

    /// The start of a storm-class day, as the file gives it (`fallbackStart`, with where the
    /// district stands or `fallbackPlace`).
    static func classStart(_ alert: NamedAlert, day: String, who: String, points: Int, standing: String?, over: Bool) -> String {
        let place = standing ?? "That number already counts how often these alerts come here."
        return "\(alertSaid(alert, day, was: over ? day : nil)) For \(who), days like that start at \(points)%. \(place)"
    }

    static let high = "Each extra inch adds a little less."
    static let low = "That is as low as the National Weather Service forecast can take it here."
    static let capped = "Days like this never go higher than storm warning days with this forecast."
    static let floorSnow = "The National Weather Service forecast’s snow cannot lower it more than this here."
    static let iceSmall = "The ice adds less than 1%."
    static let iceAdds = "Ice adds to the chance."
    static let coldSmall = "The cold adds less than 1%."
    static let coldAdds = "That adds a little."
    static let coldRow = "Very cold mornings raise the chance a little."

    static func iceJoined(_ ice: String?) -> String {
        guard let amount = ice else {
            return "The forecast also shows a little ice."
        }
        return "The forecast also shows at least \(amount) \(inchWord(amount)) of ice."
    }

    static func coldLine(_ feels: Int, _ day: String) -> String {
        return "At 7 AM\(day) it will feel like \(degreesSaid(feels)) or colder."
    }

    static func lowNoChange(ice: Bool, cold: Bool) -> String {
        let what = ice && cold ? "ice and cold do" : ice ? "ice does" : "cold does"
        return "The National Weather Service forecast cannot lower it more here. So the \(what) not change it."
    }

    /// Why the forecast is not in a storm-class day's chance (`fc`, and the days it never is).
    static func notIn(_ left: Int) -> String? {
        switch left {
        case 0:
            return "The National Weather Service forecast is not in this chance yet."
        case 1, 7:
            return "The National Weather Service forecast is not in any chance right now."
        case 2, 3:
            return "The National Weather Service forecast did not come in this time. So it is not in this chance."
        case 4, 5:
            return "The National Weather Service forecast is left out of this chance. That keeps days off in one winter in a normal range."
        case 8, 9:
            return "We have no usual snow to compare with here. So the National Weather Service forecast is left out."
        default:
            return nil
        }
    }

    static let coldDay = "The National Weather Service forecast does not change a cold warning day. The cold is the warning."
    static let blizzard = "The National Weather Service forecast does not change a blizzard warning day. Wind matters as much as snow, and we do not count wind."
    static let tropical = "The National Weather Service forecast does not change a hurricane or tropical storm warning day. Its danger is not snow."
    static let privateDay = "The National Weather Service forecast does not change a private school’s chance."

    /// "This chance comes from past days like this. We look at districts near it." (`ordFrom`)
    static func ordinaryFrom(_ scope: PoolScope, _ district: String, privateSchools: Bool) -> String {
        let who: String
        switch scope {
        case .nearby:
            who = privateSchools ? "private schools near it" : "districts near \(district)"
        case .county:
            who = privateSchools ? "private schools in its county" : "districts in its county"
        case .state:
            who = privateSchools ? "private schools in its state" : "districts in its state"
        case .region:
            who = privateSchools ? "private schools in its part of the country" : "districts in its part of the country"
        case .nation:
            who = privateSchools ? "private schools across the country" : "districts across the country"
        }
        return "This chance comes from past days like this. We look at \(who)."
    }

    static func ordinaryOwn(_ district: String) -> String {
        return "This chance comes from \(district)’s own past days like this."
    }

    static let ordinaryAfter = "Those are days right after a day with no school for snow."

    static func ordinaryShare(_ points: Int, own: Bool) throws -> String {
        return try "\(shareStart(points)) of \(own ? "them" : "those days") had no school."
    }

    /// The day after a winter closing, from Missouri's own school records (`ordRecord`). `late`: a
    /// winter alert starts on this day too late to count, and the page names it, so the days are not
    /// said to have none at all.
    static func recordAfter(late: Bool) -> String {
        return "This chance comes from Missouri’s list of school days lost to weather. " + (late
            ? "Those are days right after a winter day with no school. They had no winter alert before school."
            : "Those are days with no winter alert, right after a winter day with no school.")
    }

    static let recordLent = "We use Missouri’s list in other states too."

    /// `ordRecordAlert`: Missouri's list of an alert class's days.
    static func recordAlert(_ alert: NamedAlert, after: Bool) throws -> String {
        let days: String
        switch alert.name {
        case "winter storm warning":
            days = "days with a winter storm warning"
        case "winter advisory":
            days = "winter advisory days"
        case "cold warning":
            days = "cold warning days"
        default:
            throw SiteRefusal()
        }
        let tail = after ? ", right after a day with no school" : ""
        return "This chance comes from Missouri’s own list of school days lost to weather. Those are \(days)\(tail)."
    }

    static func recordFloor(_ alert: NamedAlert) -> String {
        return "A day with \(alert.withArticle) starts no lower."
    }

    static func recordAfterFloor(_ alert: NamedAlert) -> String {
        return "With \(alert.withArticle), this day starts no lower."
    }

    // One line in plain words (`lineSaid`) --------------------------------------------------

    private static func inchesOf(_ value: Double) -> String {
        return inchWords(value, value)
    }

    /// When snow falls against the buses (`restSaid`).
    private static func against(_ buses: Int64, _ start: Int64, _ end: Int64) -> String {
        if start > buses {
            return "after the buses are out"
        }
        if end > buses {
            return "while the buses are out"
        }
        return buses - end <= 3 * hourMs ? "just before the buses go out" : "well before the buses go out"
    }

    /// The district's record in storms like this (`recordPlain`).
    private static func recordPlain(_ record: StormRecord, _ subject: String) throws -> String {
        guard let least = record.inches, record.closed <= record.days, record.remote <= record.closed else {
            throw SiteRefusal()
        }
        let did = record.remote == 0 ? "closed" : record.remote == record.closed ? "went remote" : "had no school"
        let snow = "\(inchesOf(least)) of snow or more"
        if record.days == 1 {
            return "\(subject) \(record.closed == 1 ? did : "stayed open") the last time it got \(snow)."
        }
        let whose = subject == "It" ? "its" : "\(subject)’s"
        let start = "We looked at \(whose) last \(record.days) days with \(snow)."
        if record.closed == 0 {
            return "\(start) It closed on none of them."
        }
        let count = record.closed == record.days ? (record.days == 2 ? "both" : "all of them") : "\(record.closed) of them"
        return "\(start) It \(did) on \(count)."
    }

    /// What the test step's line says it learned from (`trialSaid`).
    private static func trialSaid(_ state: String, _ days: Int) -> String {
        var place = "this state"
        if let name = stateNames[state] {
            place = state == "DC" ? "the \(name)" : name
        }
        let blend = "Its snow and ice come from a NOAA forecast that blends many other forecasts."
        if days < 1 {
            return "This test uses past winters’ alert days. \(blend) No alert day in \(place) has counted yet this winter."
        }
        let count = days == 1 ? "1 alert day" : "\(days) alert days"
        return "This test looks at \(count) in \(place) this winter. It sees how often schools there closed. It also uses past winters. \(blend)"
    }

    /// What a line is said with.
    struct LineContext {
        let detail: ForecastDetail
        let day: String
        let district: String
        let now: Int64
        let zones: ChanceZones
        /// The night's chart shows: the snow line then says its comparison alone, or with none
        /// only that there is snow, never a second forecast's amount (`said.night`, `charted`).
        let night: Bool
    }

    /// The forecast window's end on the day, 18:00 UTC, as it is said (`windowEnd`, "by 1 PM").
    static func windowEnd(_ day: String) throws -> Int64 {
        return try parseLocalDate(day) + 18 * hourMs
    }

    /// One line of the why in plain words, its way up or down said last.
    static func line(_ part: ChancePart, _ context: LineContext) throws -> String {
        let zones = context.zones
        let now = context.now
        var said: [String] = []
        switch part.reason {
        case .snowTotal(let low, let high, let overnight, let against, let dated):
            let than = part.points > 0 ? "more" : "less"
            let record = context.detail.record.flatMap { $0.proves == "snow_total" && $0.inches != nil ? $0 : nil }
            let until = try windowEnd(context.day)
            let by = try " by \(plainClock(until, zones))\(ahead(until, now: now, zones))"
            var most: String?
            switch against {
            case .advisory:
                most = "most winter advisory days"
            case .here:
                most = "is usual here"
            case .storms:
                most = "most storms"
            case .none:
                most = nil
            }
            if context.night || low == nil || high == nil {
                // The night's chart gives the amount, or the forecast leaves the range: the
                // comparison alone. With none, beside the chart, only that there is snow; with no
                // chart nothing can be said.
                let when = dated ? by : ""
                if let usual = most {
                    said.append("The forecast has \(than) snow\(when) than \(usual).")
                } else if context.night {
                    said.append(part.points < 0
                        ? "We count how much snow the forecast has\(when)."
                        : "The forecast has snow\(when).")
                } else {
                    throw SiteRefusal()
                }
            } else if let least = low, let top = high {
                if top == 0, overnight || most == nil {
                    throw SiteRefusal()
                }
                let when = overnight ? " overnight" : dated ? by : ""
                said.append("The forecast has \(top == 0 ? "no new snow" : "\(inchWords(least, top)) of snow")\(when).")
                if let usual = most {
                    said.append("That is \(than) than \(usual)\(against == SnowAgainst.here ? "" : " bring").")
                }
            }
            if let past = record {
                said.append(try recordPlain(past, "It"))
            }
        case .record:
            guard let past = context.detail.record, past.proves == "record" else {
                throw SiteRefusal()
            }
            said.append(try recordPlain(past, context.district))
        case .neighbors(let count, let status):
            let did: String
            switch status {
            case .closed:
                did = "closed"
            case .delayed:
                did = "started late"
            case .remote:
                did = "went remote"
            case .earlyDismissal:
                did = "let out early"
            }
            said.append(count == 1 ? "A district next door \(did)." : "\(count) districts next door \(did).")
        case .timing(let start, let end):
            said.append(try "The heaviest snow falls from \(hourSpan(start, end, zones))\(ahead(end, now: now, zones)).")
            if let buses = context.detail.busesAt {
                said.append("That is \(Self.against(buses, start, end)).")
            }
        case .snowHours(let start, let end):
            said.append(try "Snow falls from \(hourSpan(start, end, zones))\(ahead(end, now: now, zones)).")
            if let buses = context.detail.busesAt {
                said.append("That is \(Self.against(buses, start, end)).")
            }
        case .windChill(let feels):
            if let cold = feels {
                said.append("It will feel like \(degreesSaid(cold)) at the bus stop.")
            } else {
                said.append("It will be cold at the bus stop.")
            }
        case .cold(let feels):
            said.append(try "It will feel like \(degreesSaid(feels)) at the bus stop \(SiteFormat.weekday(context.day).drawnString) morning.")
        case .snowStops(let at):
            let time = try plainClock(at, zones)
            if at <= now {
                let full = try wall(at, zones.school).day < context.day
                said += ["The snow stopped at \(time).", full ? "The plows get a full day." : "The plows get a head start."]
            } else if let buses = context.detail.busesAt, at > buses {
                said += ["Snow keeps falling until \(time).", "That is after the buses go out."]
            } else if let buses = context.detail.busesAt, at == buses {
                said.append("The snow ends at \(time), as the buses go out.")
            } else {
                said += ["The snow ends by \(time).", "The plows get a head start."]
            }
        case .sun:
            let start = try parseLocalDate(context.day)
            guard let before = isoDay(start - dayMs) else {
                throw SiteRefusal()
            }
            let here = try wall(now, zones.school)
            let weekday = try SiteFormat.weekday(before).drawnString
            if here.day < before {
                said += ["The forecast has sun \(weekday) afternoon.", "Sun helps melt the ice."]
            } else if here.day > before {
                said.append("Sun \(here.day == context.day ? "yesterday" : weekday) afternoon helped melt the ice.")
            } else if here.minute < 15 * 60 {
                said += ["The forecast has sun this afternoon.", "Sun helps melt the ice."]
            } else {
                said.append("Sun earlier today helped melt the ice.")
            }
        case .icyRoads(let inches):
            said.append("Side streets stay icy after \(inchesOf(inches)) of snow.")
        case .ice(let inches, let dated):
            let until = try windowEnd(context.day)
            said.append(dated
                ? try "The forecast has freezing rain by \(plainClock(until, zones))\(ahead(until, now: now, zones))."
                : "The forecast has freezing rain.")
            if let amount = inches {
                said.append("It leaves \(inchesOf(amount)) of ice.")
            }
        case .saidOpen:
            said.append("\(context.district) said school is on.")
        case .trial(let state, let days):
            said.append(trialSaid(state, days))
        }
        said.append(part.points > 0 ? "So the chance goes up." : "So the chance goes down.")
        return said.joined(separator: " ")
    }

    /// The states by their codes (web/src/search/states.ts `STATES`).
    private static let stateNames: [String: String] = [
        "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California",
        "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia", "FL": "Florida",
        "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana",
        "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine",
        "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi",
        "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire",
        "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina", "ND": "North Dakota",
        "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island",
        "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah",
        "VT": "Vermont", "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin",
        "WY": "Wyoming", "PR": "Puerto Rico", "GU": "Guam", "VI": "Virgin Islands", "AS": "American Samoa",
        "MP": "Northern Mariana Islands",
    ]
}
