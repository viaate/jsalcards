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
enum StormClass: String, Equatable, CaseIterable, Sendable {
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

    /// "winter advisory day".
    var day: String {
        switch self {
        case .advisory:
            return "winter advisory day"
        case .warning:
            return "storm warning day"
        case .cold:
            return "cold warning day"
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

    static func inchWord(_ said: String) -> String {
        return said == "1" ? "inch" : "inches"
    }

    /// "12 degrees", "1 degree", "5 degrees below zero" (`degreesSaid`).
    static func degreesSaid(_ feels: Int) -> String {
        let count = abs(feels) == 1 ? "1 degree" : "\(abs(feels)) degrees"
        return feels < 0 ? "\(count) below zero" : count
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

    /// How many of the past days had no school, inside a sentence: "fewer than 1 in 20", "half",
    /// "more than 3 in 10" (`shareWords`).
    private static func shareWords(_ points: Int) throws -> String {
        if points <= 1 {
            return "fewer than 1 in 20"
        }
        if points >= 99 {
            return "more than 19 in 20"
        }
        let found = try shareOf(points)
        let share = found.some == 1 && found.of == 2 ? "half" : "\(found.some) in \(found.of)"
        return found.more ? "more than \(share)" : share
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

    /// The way `moved` says; nil for "Same as" (`movedView`).
    static func way(_ previous: PreviousRun, current: Double) -> Way? {
        let before = siteRound(previous.noSchool * 100)
        let after = siteRound(current * 100)
        return before == after ? nil : before < after ? Way.up : Way.down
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
    /// The same, where a watch is out for the day.
    static let startWatch = "No warning or advisory for this day"
    static let startAfter = "Right after a day with no school"
    /// The first school day after days off that a winter storm was out over.
    static let startDaysOff = "First day back after a storm"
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
    /// with how often the alerts come where that did not move it either).
    static func still(ice: Bool, cold: Bool, usual: Bool = false, place: StormClass? = nil) -> String {
        let snow = "The National Weather Service forecast’s snow"
        let what = ice && cold ? "\(snow), ice or cold" : ice ? "\(snow) or ice" : cold ? "\(snow) or cold" : snow
        let about = usual ? " The snow is about usual here." : ""
        return place.map { "\(oftenStill($0)) \(what) does not change it.\(about)" } ?? "\(what) does not change the chance.\(about)"
    }

    static func oftenStill(_ storm: StormClass) -> String {
        return "How often \(storm.alerts) come here does not change the chance."
    }

    // The headline: the one plain reason --------------------------------------------------

    /// When the closing before `day` was, on a day right after one: "the day before", or "on
    /// Friday" for a Monday and for the Tuesday after a holiday Monday (`closedWhen`).
    private static func closedWhen(_ day: String) throws -> String {
        guard let closed = schoolDayBefore(day) else {
            throw SiteRefusal()
        }
        return try overDaysOff(day) ? "on \(SiteFormat.weekday(closed).drawnString)" : "the day before"
    }

    /// Whether days off lie between such a day and its closing.
    private static func overDaysOff(_ day: String) throws -> Bool {
        guard let closed = schoolDayBefore(day) else {
            throw SiteRefusal()
        }
        return try parseLocalDate(day) - parseLocalDate(closed) != dayMs
    }

    /// What such a day is to its closing: "the next day too", or over days off "the next school
    /// day" (`nextDaySaid`).
    private static func nextDaySaid(_ day: String) throws -> String {
        return try overDaysOff(day) ? "the next school day" : "the next day too"
    }

    /// "School was off the day before", "School was off on Friday".
    private static func wasOff(_ day: String) throws -> String {
        return try "School was off \(closedWhen(day))"
    }

    static func moreOwn(_ district: String, _ storm: StormClass) -> String {
        return "\(district) gets more \(storm.alerts) than a typical district. Places like that close less often when one comes."
    }

    static func fewerOwn(_ district: String, _ storm: StormClass) -> String {
        return "\(district) gets fewer \(storm.alerts) than a typical district. Places like that close more when one comes."
    }

    /// What the forecast has and does to the chance: "..., so the chance goes up." Right above it
    /// the page can say which way the chance moved since the forecast before ("Down from 41% ...").
    /// Where that line says the other way (`against`), the part keeps the chance where it is: "...
    /// That keeps the chance up." (`andMoves`).
    private static func andMoves(_ said: String, up: Bool, against: Bool) -> String {
        let way = up ? "up" : "down"
        return against ? "\(said). That keeps the chance \(way)." : "\(said), so the chance goes \(way)."
    }

    static func snowHeadline(_ up: Bool, against: Bool) -> String {
        return andMoves("The forecast has \(up ? "more" : "less") snow than usual here", up: up, against: against)
    }

    static func iceHeadline(against: Bool) -> String {
        return andMoves("The forecast has ice", up: true, against: against)
    }

    static func coldHeadline(_ day: String, against: Bool) -> String {
        return andMoves("It will be very cold at 7 AM\(day)", up: true, against: against)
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

    // An extreme cold warning day (`cold_start`) ----------------------------------------------------

    /// The feel at 7 AM (F) from which on such a start counts in full, and from which on it does not
    /// count (`COLD_FULL`, `COLD_NONE`).
    private static let coldFull = -5
    private static let coldNone = 15
    /// Where a first such day starts where they are rare, and one after a day off (`COLD_RARE`,
    /// `COLD_RARE_AFTER`).
    private static let coldRare = 80
    private static let coldRareAfter = 96
    private static let coldLow = "Cold warning days start low here, even after a day off."

    /// The quiet line of such a day: its forecast counts by the cold alone (`build.coldStill`).
    static let coldStill = "The \(weatherService) forecast’s snow and ice do not change this chance."

    /// What the start rests on, said under the chance (`coldRests`).
    private static func coldRests(_ cold: ColdStart) -> String {
        switch cold.rests {
        case .threeStates:
            return cold.after
                ? "We look at Illinois, Ohio and Missouri. Schools there stayed closed or remote on more than 9 in 10 days like this."
                : "We look at Illinois, Ohio and Missouri. Schools there closed or went remote on about 8 in 10 days like this."
        case .between:
            return "We don’t know yet how often schools \(cold.after ? "stay closed" : "close") on such days here."
        case .often:
            return cold.after ? coldLow : "Schools in North Dakota get many of them and rarely close for one."
        case .own:
            return cold.after ? coldLow : "Schools in North Dakota rarely close for one."
        case .winter:
            return "We set this start by what schools in this state did this winter."
        }
    }

    /// That a start is well away from the share of the three states said right before it
    /// (`coldApart`).
    private static func coldApart(_ points: Int, _ cold: ColdStart) -> String? {
        guard cold.rests == ColdRests.threeStates, cold.felt == nil else {
            return nil
        }
        let near = cold.after ? 90...100 : (coldRare - 5)...(coldRare + 5)
        return near.contains(points) ? nil : "This chance starts \(points < near.lowerBound ? "lower" : "higher") than that."
    }

    /// The cold warning days in a row with school on (`coldRun`); the file counts to 9.
    private static func coldRun(_ run: Int) -> String {
        return run == 1 ? "the last cold warning day" : "\(run == 9 ? "at least " : "")the last \(run) cold warning days"
    }

    /// The headline of such a day (`headline.coldStart`). `was`: as `alertSaid`'s, of the cold warning.
    /// A stronger alert beside it is the row's to say: the file does not tell whether that one is over.
    static func coldStart(_ day: String, _ points: Int, _ cold: ColdStart, was: String?) throws -> String {
        let alert = alertSaid(NamedAlert(DayWeather.cold), nil, was: was)
        let start = cold.after ? "\(try wasOff(day)). \(alert)" : alert
        if cold.felt == ColdFelt.warm {
            return "\(start) It will feel like \(degreesSaid(coldNone)) or warmer at 7 AM. So the chance starts low."
        }
        if cold.felt == ColdFelt.unread {
            return "\(start) We have no forecast of how cold it will feel at 7 AM. So the chance starts low."
        }
        if let run = cold.run {
            return "\(start) School was on for \(coldRun(run)). So this chance starts lower."
        }
        var said = [start, coldRests(cold)]
        if cold.felt == ColdFelt.part, cold.rests == ColdRests.threeStates || cold.rests == ColdRests.between {
            said.append("It will feel warmer than \(degreesSaid(coldFull)) at 7 AM. So this chance starts lower.")
        } else if let apart = coldApart(points, cold) {
            said.append(apart)
        }
        return said.joined(separator: " ")
    }

    /// How often cold warnings come here (`coldCount`), or nil where nothing is said of it.
    private static func coldCount(_ days: Double?, _ rests: ColdRests) -> String? {
        guard let winter = days else {
            switch rests {
            case .threeStates:
                return "Cold warnings are rare here."
            case .between:
                return "Cold warnings come now and then here."
            case .often:
                return "Cold warnings are common here."
            case .own, .winter:
                return nil
            }
        }
        guard let said = schoolDays(winter) else {
            return "Cold warnings almost never come here."
        }
        return "Cold warnings come on about \(said.count) school \(said.count == 1 ? "day" : "days") \(said.tenWinters ? "in 10 winters" : "a winter") here."
    }

    /// Where the number comes from, said after how often such days come (`COLD_FROM`).
    private static func coldFrom(_ rests: ColdRests) -> String {
        switch rests {
        case .threeStates:
            return "So we go by what schools did in Illinois, Ohio and Missouri."
        case .between:
            return "So we start between the numbers for places with few and places with many."
        case .often:
            return "So we go by what schools in North Dakota did."
        case .own:
            return "We go by what schools in North Dakota did."
        case .winter:
            return "This winter’s cold days in this state made us change our old start."
        }
    }

    /// The start of such a day (`row.coldStart`): how often they come here, what the number is where
    /// they come that often, and what else moved it. `beside`: the day's one name, the cold or the
    /// stronger alert. `county`: the district of only charter or online schools whose county they are.
    static func coldRow(_ points: Int, _ cold: ColdStart, beside: NamedAlert?, days: Double?, county: String?) -> String {
        if cold.felt == ColdFelt.warm || cold.felt == ColdFelt.unread {
            let lists = cold.run == nil ? "This start comes from past school closing lists. " : ""
            return lists + (cold.felt == ColdFelt.warm
                ? "It goes up only when it feels colder than \(degreesSaid(coldNone)) at 7 AM."
                : "A forecast for that hour can raise it.")
        }
        var said: [String] = []
        if let district = county {
            said.append(placeCountyWhy(district))
        }
        if let count = coldCount(days, cold.rests) {
            said.append(count)
        }
        said.append(coldFrom(cold.rests))
        // Only a start that counts in full, with no days in a row, is said against the three states'.
        if cold.rests == ColdRests.threeStates, cold.run == nil, cold.felt == nil {
            let moved = cold.after ? min(points - coldRareAfter, 0) : points - coldRare
            if abs(moved) > 2 {
                said.append(moved > 0 ? "This winter’s cold days moved it up." : "This winter’s cold days or our limit on days off moved it down.")
            }
        }
        if cold.felt == ColdFelt.part, cold.rests != ColdRests.often, cold.rests != ColdRests.own {
            said.append("The colder it feels at 7 AM, the more this counts. It counts in full at \(degreesSaid(coldFull)).")
        }
        if let other = beside, other.storm != StormClass.cold {
            said.append("\(other.sentenceStart) would start lower. So the cold sets this chance.")
        }
        return said.joined(separator: " ")
    }

    /// The snow or ice that raised a day with no alert of its own.
    static func snowOrIce(against: Bool) -> String {
        return andMoves("The forecast has snow or ice", up: true, against: against)
    }

    /// A day with no winter alert (`calm`; `calmOut` while one is out now).
    static func calm(_ points: Int, snowy: Bool, out: Bool, against: Bool) -> String? {
        if out {
            return snowy ? snowOrIce(against: against) : nil
        }
        if snowy {
            return "No winter warning or advisory is out. \(snowOrIce(against: against))"
        }
        return points <= 5
            ? "No winter warning or advisory is out, so the chance is low. Floods, thunderstorms, wind and fog do not change it."
            : "No winter warning or advisory is out. Floods, thunderstorms, wind and fog do not change this chance."
    }

    /// The day after a day off (`after`; `afterOut` while an alert is out now).
    static func after(_ day: String, _ points: Int, snowy: Bool, out: Bool, against: Bool) throws -> String {
        let off = try wasOff(day)
        if out {
            return snowy ? "\(off). \(snowOrIce(against: against))" : "\(off)."
        }
        if snowy {
            return "\(off). No winter warning or advisory is out now. \(snowOrIce(against: against))"
        }
        return points <= 5
            ? "\(off). No winter warning or advisory is out now, so the chance is low."
            : "\(off). No winter warning or advisory is out now."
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

    /// What a warning would do to a day with a watch out: raise it everywhere, or nearly so
    /// (`goes`, `can`).
    enum Rise {
        case goes
        case can
    }

    /// A day with no alert that counts, for which a watch is out (`watch`): which one, for which day,
    /// what it is about, and what the chance does if it turns into a warning; nothing of that where a
    /// warning would not raise the day. `snowy`: the forecast's snow or ice raised it already.
    static func watch(_ watch: WatchOut, _ day: String, rise: Rise?, snowy: Bool, against: Bool) throws -> String {
        let name: String
        let of: String
        switch watch.alert {
        case .winterStormWatch:
            name = "winter storm watch"
            of = "a big storm"
        case .extremeColdWatch:
            name = "cold watch"
            of = "very cold air"
        }
        var said = try ["A \(name) is out for \(SiteFormat.weekday(day).drawnString). The \(weatherService) is watching for \(of)."]
        if snowy {
            said.append(snowOrIce(against: against))
        }
        if let does = rise {
            let up = does == Rise.can ? "can go up" : "goes up"
            said.append("If the watch turns into a warning, \(snowy ? "it \(up) more" : "this chance \(up)").")
        }
        return said.joined(separator: " ")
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
    static func afterRecord(_ day: String, _ points: Int, borrowed: Bool, alert: NamedAlert?, was: String?) throws -> String {
        let before = try "School was closed or remote for winter weather \(closedWhen(day))."
        let lent = borrowed ? " We use Missouri’s number here." : ""
        let next = try "In Missouri, \(levelShare(points)) districts have no school \(nextDaySaid(day))."
        if let named = alert {
            return "\(before) \(alertSaid(named, nil, was: was)) \(next) The chance starts at least that high.\(lent)"
        }
        return "\(before) \(next)\(lent)"
    }

    /// Water freezes at this (F): the day after a winter closing is at its highest chance from this
    /// high down (`FREEZING`).
    private static let freezing = 32
    /// From this high on it is at its lowest (`THAW`).
    private static let thaw = 45
    private static let coldDays = "On cold days like this, more schools stay closed."
    /// Only where a colder day has a higher chance: over 32 and under 45 degrees.
    private static let colder = "The colder it stays, the higher the chance."

    private static func freezingSaid(_ high: Int) -> String {
        return high < freezing ? "and it stays below freezing" : "and it does not get above freezing"
    }

    /// The day after a winter closing by its forecast high (`afterHigh`): that school was off, how
    /// warm the day gets, and what that does. `snowy`: the forecast's snow or ice raised the day to
    /// a number of its own, where a degree colder need not add.
    static func afterHigh(_ day: String, _ high: Int?, snowy: Bool) throws -> String {
        let off = try wasOff(day)
        guard let most = high else {
            return try "\(off). We have no forecast high for \(SiteFormat.weekday(day).drawnString). So the chance starts at a set number."
        }
        if most <= freezing {
            return "\(off), \(freezingSaid(most)). The forecast high is \(degreesSaid(most)). \(coldDays)"
        }
        if most >= thaw {
            return "\(off), but it warms up to \(degreesSaid(most)). On days this warm, most schools open again."
        }
        let said = "\(off). The forecast high is \(degreesSaid(most))."
        return snowy ? said : "\(said) \(colder)"
    }

    /// An alert day right after a winter closing, held up by the chance of its forecast high
    /// (`highFloor`): the closing and the cold, and the alert.
    static func highFloor(_ day: String, _ high: Int, _ named: NamedAlert, was: String?) throws -> String {
        let off = try wasOff(day)
        let alert = was == nil ? "\(named.sentenceStart) is out too." : alertSaid(named, nil, was: was)
        if high <= freezing {
            return "\(off), \(freezingSaid(high)). \(alert) \(coldDays)"
        }
        let said = "\(off). The forecast high is \(degreesSaid(high)). \(alert)"
        return high < thaw ? "\(said) \(colder)" : said
    }

    private static func stormName(_ storm: DaysOffStorm) -> NamedAlert {
        switch storm {
        case .advisory:
            return NamedAlert(DayWeather.advisory)
        case .winterStormWarning:
            return NamedAlert(DayAlert.winterStormWarning)
        case .iceStormWarning:
            return NamedAlert(DayAlert.iceStormWarning)
        case .blizzardWarning:
            return NamedAlert(DayAlert.blizzardWarning)
        }
    }

    /// The first school day after days off that a winter storm was out over (`daysOff`).
    static func daysOff(_ storm: DaysOffStorm, _ points: Int) throws -> String {
        return try "\(stormName(storm).sentenceStart) was out over the days off. In Missouri, \(levelShare(points)) districts have no school the first day back."
    }

    /// An alert day from Missouri's own school records (`alertRecord`, `floorRecord`).
    static func alertRecord(_ day: String, _ alert: NamedAlert, after: Bool, floor: Bool, _ points: Int, was: String?) throws -> String {
        let share = try levelShare(points)
        let start = try "\(after ? "\(wasOff(day)). " : "")\(alertSaid(alert, nil, was: was))"
        return floor
            ? "\(start) We look at winter advisory days\(after ? " right after a day off" : ""). In Missouri, \(share) districts have no school on them. The chance starts at least that high."
            : "\(start) In Missouri, \(share) districts have no school on days like this."
    }

    // The rows' sentences -----------------------------------------------------------------

    /// The start of an alert's day, as the file gives it (`fallbackStart`), with where the district
    /// stands where the file says it.
    static func classStart(_ alert: NamedAlert, day: String, who: String, points: Int, standing: String?, over: Bool) -> String {
        let start = "\(alertSaid(alert, day, was: over ? day : nil)) For \(who), days like that start at \(points)%."
        return standing.map { "\(start) \($0)" } ?? start
    }

    // What the district did before, and the full rows of a storm-class day ---------------------

    /// The title of its row (`historyTitle`).
    static func historyTitle(_ district: String) -> String {
        return "What \(district) did before"
    }

    /// How its past moves the chance (`historyLine`). `beside`: under the block that says it closes
    /// about as much as the districts near it, or the other way.
    static func historyLine(_ up: Bool, beside: Bool) -> String {
        let moves = up ? "raises" : "lowers"
        return beside ? "Storm by storm, that still \(moves) this chance a bit." : "Next to districts nearby, storm by storm, that \(moves) this chance."
    }

    /// The same with its counts (`historyCounts`): its storm days with no school, then about how many
    /// of the same days the districts near it had none.
    static func historyCounts(_ habit: Habit) throws -> String {
        let (none, days, home, near) = (habit.none, habit.days, habit.home, habit.near)
        guard days >= 2, none >= 0, none <= days, home >= 0, home <= none, near >= 0, near <= days else {
            throw SiteRefusal()
        }
        let off = home > 0 ? "No school in the building" : "No school"
        let own = none == 0 ? "School was on for all \(days) storm days." : none == days ? "\(off) on all \(days) storm days." : "\(off) on \(none) of \(days) storm days."
        let nearby = near == 0 ? "almost none of them" : near == days ? "nearly all of them" : "about \(near) of the same \(days)"
        return "\(own) Nearby: \(nearby)."
    }

    /// The headline where it moved the chance more than any other part (`headline.history`).
    static func historyHeadline(_ district: String, _ up: Bool, against: Bool) -> String {
        return "\(district) had no school \(up ? "more" : "less") often than districts near it. \(moves(up, against: against))"
    }

    /// What the headline's part does to the chance (`moves`).
    private static func moves(_ up: Bool, against: Bool) -> String {
        return "\(against ? "That keeps the chance" : "So the chance goes") \(up ? "up" : "down")."
    }

    /// How a state's days of a kind compare with most states' (`LevelSide`).
    enum LevelSide {
        case more
        case fewer
        case same
    }

    /// An alert day from another state's own school records (`ordLevel`): how its days compare, then
    /// the start. `floor`: an ice storm or blizzard warning day at the state's winter advisory days'
    /// start. `over`: the alert is over and the headline does not say so.
    static func levelStart(_ state: String, _ side: LevelSide, _ points: Int, floor: Bool, over: Bool) throws -> String {
        guard let name = stateNames[state] else {
            throw SiteRefusal()
        }
        let many: String
        switch side {
        case .more:
            many = "more schools than in most states"
        case .fewer:
            many = "fewer schools than in most states"
        case .same:
            many = "about as many schools as in most states"
        }
        let said = "In \(name), \(floor ? "winter advisory days" : "days like this") close \(many)."
        if over {
            return "\(startOver(points)) \(said)"
        }
        return floor ? "\(said) They start at \(points)%, so this day does too." : "\(said) So the chance starts at \(points)%."
    }

    static func startOver(_ points: Int) -> String {
        return "This alert is over now, but the chance still starts at \(points)%."
    }

    static func startLine(_ storm: StormClass, _ points: Int) -> String {
        return "The chance starts at \(points)% on a \(storm.day)."
    }

    static func startMoved(_ prior: Int) -> String {
        return "This winter’s storms changed it from \(prior)%."
    }

    static func moreCounty(_ storm: StormClass) -> String {
        return "A typical district in this county gets lots of \(storm.alerts). Places like that close less often when one comes."
    }

    static func fewerCounty(_ storm: StormClass) -> String {
        return "A typical district in this county gets few \(storm.alerts). Places like that close more when one comes."
    }

    static func regionHeadline(_ storm: StormClass, _ up: Bool, against: Bool) -> String {
        return "Districts in this part of the country close \(up ? "more" : "less") on \(storm.day)s. \(moves(up, against: against))"
    }

    static let regionTitle = "This part of the country"

    static func placeRegion(less: Bool) -> String {
        return "Districts here close \(less ? "less" : "more") on days like this."
    }

    static func heldTitle(_ up: Bool) -> String {
        return up ? "Nearer to a typical district" : "A limit on days off"
    }

    static func heldLine(_ up: Bool) -> String {
        return up
            ? "We raise this chance to bring it nearer to a typical district’s."
            : "Chances this high all winter would mean too many days off. So we lower this one."
    }

    static func placeCountyWhy(_ district: String) -> String {
        return "\(district) has only charter or online schools. So we use the districts in its county."
    }

    static let placeMore = "Districts that get more of these alerts close less often when one comes."
    static let placeFewer = "Districts that get fewer of these alerts close more often when one comes."

    /// School days a winter: whole from 2, tenths under 2; nil at 0.0 (`perWinter`).
    static func perWinter(_ days: Double) -> Double? {
        let tenths = siteRound(days * 10) / 10
        return tenths == 0 ? nil : days >= 2 ? siteRound(days) : tenths
    }

    /// How often the kind of alert comes here (`placeTitle`): "common" and "rare" only at twice or
    /// half a typical district's.
    static func placeTitle(_ storm: StormClass, _ more: Bool, _ days: Double, _ ref: Double) -> String {
        if perWinter(days) == perWinter(ref) {
            return "How often \(storm.alerts) come here"
        }
        let what = capital(storm.alerts)
        return more
            ? (days >= 2 * ref ? "\(what) are common here" : "\(what) come more often here")
            : (days <= ref / 2 ? "\(what) are rare here" : "\(what) come less often here")
    }

    /// School days as a count a reader can picture (`schoolDays`): whole a winter from 2, or where the
    /// tenths are whole; else over 10 winters. Nil at 0.0.
    private static func schoolDays(_ days: Double) -> (count: Int, tenWinters: Bool)? {
        if perWinter(days) == nil {
            return nil
        }
        if days >= 2 {
            return (Int(siteRound(days)), false)
        }
        let ten = Int(siteRound(days * 10))
        return ten % 10 == 0 ? (ten / 10, false) : (ten, true)
    }

    /// How many school days a winter have such an alert, then the same of a typical district (`placeCount`).
    static func placeCount(_ days: Double, _ ref: Double) -> String {
        let own = schoolDays(days) ?? (0, ref < 2)
        let over = own.tenWinters ? "in 10 winters" : "a winter"
        let start = own.count == 0 ? "Almost none \(over)." : "About \(own.count) school \(own.count == 1 ? "day" : "days") \(over)."
        func than(_ many: String, _ named: String = "") -> String {
            return "\(start) That is \(many) \(named)a typical district gets."
        }
        let ratio = ref > 0 ? days / ref : 1
        if let said = perWinter(days) {
            if ratio >= 2 {
                let times = Int(siteRound(ratio))
                return than("\(times == 2 ? "twice" : "\(times) times") as many as")
            }
            if ratio < 0.5, said / (perWinter(ref) ?? 0) < 0.5 {
                return than("less than half as many as")
            }
            if ratio <= 0.5 {
                return than("half as many as")
            }
        }
        if days == ref {
            return than("about the same as")
        }
        let side = days > ref ? "more than" : "less than"
        var other: Int?
        if own.tenWinters {
            other = ref < 2 ? Int(siteRound(ref * 10)) : nil
        } else if let typical = schoolDays(ref), !typical.tenWinters {
            other = typical.count
        }
        if other == own.count {
            return than(own.count == 0 ? "about the same as" : "a bit \(side)")
        }
        return than(side, other.map { $0 == 0 ? "" : "the \($0) " } ?? "")
    }

    /// A gap of half an inch or more in plain inches (`snowGapSaid`).
    private static func gapSaid(_ gap: Double) -> String {
        return gap < 0.75 ? "half an inch" : inchesSaid(siteRound(gap))
    }

    static let mainOnly = "We leave out its charter and online schools."

    static func half(_ district: String, cold: Bool) -> String {
        return cold ? "At least half of \(district)’s schools get this cold." : "Half of \(district)’s schools get at least this much."
    }

    static func usualSnow(_ usual: Double, alone: Double?) -> String {
        let much = alone.map { "\(tenths($0)) to \(inchesSaid(usual))" } ?? inchesSaid(usual)
        return "About \(much) is usual here on days like this."
    }

    static func snowMoves(_ up: Bool) -> String {
        return "This snow \(up ? "raises" : "lowers") the chance."
    }

    static let sameSnow = "This forecast has about that much, so its snow does not change it."
    static let snowSmall = "The snow changes it by less than 1%."

    /// How the forecast differs from the usual, for the two amounts as they are shown, in tenths (`snowGap`).
    static func snowGap(_ snow: Double, _ usual: Double) -> String {
        let said = tenths(usual)
        let here = "\(said) \(inchWord(said)) usual here"
        let named = said != "0"
        let a = Int(siteRound(snow * 10))
        let b = Int(siteRound(usual * 10))
        let gap = Double(abs(a - b)) / 10
        if a == b {
            return named ? "About the \(here)." : "A bit less than usual here."
        }
        if a > b {
            if named, a >= 2 * b {
                return a > 2 * b ? "More than twice the \(here)." : "Twice the \(here)."
            }
            if named, 4 * a >= 7 * b {
                return "Almost twice the \(here)."
            }
            if gap >= 0.5 {
                return "About \(gapSaid(gap)) more than usual here."
            }
            return named ? "A bit more than the \(here)." : "A bit more than usual here."
        }
        if 2 * a <= b {
            return 2 * a < b ? "Less than half the \(here)." : "Half the \(here)."
        }
        return gap >= 0.5 ? "About \(gapSaid(gap)) less than usual here." : "A bit less than the \(here)."
    }

    static let high = "Each extra inch adds a little less."
    static let low = "The National Weather Service forecast can lower the chance only this far."
    static let capped = "Days like this never go higher than storm warning days with this forecast."
    static let floorSnow = "The National Weather Service forecast’s snow can lower the chance only this far."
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
        return "\(low) The \(what) not bring it back up."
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
            return "The National Weather Service forecast is left out of this chance. With it, a winter would have too many days off."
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
            who = privateSchools ? "private schools near here" : "districts near \(district)"
        case .county:
            who = privateSchools ? "private schools in this county" : "districts in this county"
        case .state:
            who = privateSchools ? "private schools in this state" : "districts in this state"
        case .region:
            who = privateSchools ? "private schools in this part of the country" : "districts in this part of the country"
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
        return try "\(capital(shareWords(points))) of \(own ? "them" : "those days") had no school."
    }

    /// How many of the days Missouri's list counts had no school (`ordRecordShare`). `again`: they
    /// are days right after a day off.
    static func recordShare(_ points: Int, again: Bool) throws -> String {
        return try "School was off \(again ? "again " : "")on \(shareWords(points)) of them."
    }

    private static let recordList = "This chance comes from Missouri’s list of school days lost to weather."
    private static let recordAfterDays = recordList + " We look at the school day after a day off for winter weather."

    /// The day after a winter closing, from Missouri's own school records (`ordRecord`). `late`: a
    /// winter alert starts on this day too late to count, and the page names it, so the days are not
    /// said to have none at all; `watch`: the same where the page names a watch.
    static func recordAfter(late: Bool, watch: Bool) -> String {
        return "\(recordAfterDays) No winter \(watch && !late ? "warning or advisory" : "alert") was out \(late ? "before school " : "")on those days."
    }

    /// The day after a winter closing by its forecast high (`ordHigh`). A high not read starts at the
    /// share of all those days; `lower`: a state that starts lower, and `ownList` where Missouri's list or the
    /// state's own calendars speak for it: they show no fewer second days there, so no such reason is given.
    static func highStart(_ points: Int, _ high: Int?, lower: Bool, ownList: Bool, late: Bool, watch: Bool) throws -> String {
        var said = [recordAfterDays]
        if high != nil {
            said.append("The chance is highest when the day’s high is \(freezing) degrees or less. It is lowest at \(thaw) degrees or more.")
        } else if !lower {
            said = try [recordAfter(late: late, watch: watch), recordShare(points, again: true)]
        }
        if lower {
            said.append(
                ownList
                    ? "We start lower here than that list says."
                    : "In most other states, fewer schools stay closed a second day, so we start lower."
            )
        }
        return said.joined(separator: " ")
    }

    /// `ordHighFloor`: what an alert day at the chance of its forecast high is held to.
    static func highStartFloor(_ alert: NamedAlert, _ points: Int) -> String {
        return "With no alert, this day starts at \(points)%. \(startsThatHigh(alert))"
    }

    /// `ordDaysOff`: first days back after days off a storm was out over, in Missouri's list.
    static func daysOffStart(_ storm: DaysOffStorm, late: Bool, watch: Bool) -> String {
        let was = storm == DaysOffStorm.advisory ? stormName(storm).withArticle : "a winter storm, ice storm or blizzard warning"
        let none = late
            ? "They had no winter alert before school."
            : watch ? "They had no winter warning or advisory." : "They had no winter alert."
        return "\(recordList) Those are first days back after \(was). \(none)"
    }

    static let recordLent = "We use Missouri’s list in other states too."

    /// `ordRecordAlert`: Missouri's list of an alert class's days.
    static func recordAlert(_ alert: NamedAlert, after: Bool) throws -> String {
        let days: String
        switch alert.name {
        case "winter storm warning":
            days = "winter storm warning days"
        case "winter advisory":
            days = "winter advisory days"
        case "cold warning":
            days = "cold warning days"
        default:
            throw SiteRefusal()
        }
        let tail = after ? ", right after a day with no school" : ""
        return "This chance comes from Missouri’s own list of school days lost to weather. We look at \(days)\(tail)."
    }

    /// That an alert's day starts at the share just said or higher (`startsThatHigh`).
    static func startsThatHigh(_ alert: NamedAlert) -> String {
        return "With \(alert.withArticle), the chance starts at least that high."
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
        /// The school's state, "MO", or nil where it is not known.
        let state: String?
        let now: Int64
        let zones: ChanceZones
        /// The night's chart shows: the snow line then says its comparison alone, or with none
        /// only that there is snow, never a second forecast's amount (`said.night`, `charted`).
        let night: Bool
        /// Which way the line over the headline says the chance moved; nil where it says neither or is not there.
        let moved: Way?

        /// What is known of the district's own past storm days.
        var past = PastSource.unread

        /// Whether that line says the other way than a part that takes the chance `up` (`against`).
        func against(up: Bool) -> Bool {
            return moved == (up ? Way.down : Way.up)
        }
    }

    /// The standing file as a why reads it (`StepsSource`), and the district's counts beside those nearby.
    enum PastSource: Equatable {
        /// Not read, or not of the directory the chances are of.
        case unread
        /// Read, and of a private school: nothing of a district's own past.
        case school
        case district(PastPlace)

        /// What a file says of a school by its district's position in the file's directory.
        init(_ file: StandingFile, district: Int?, habit: Habit?, told: Bool) {
            guard let at = district else {
                self = PastSource.school
                return
            }
            self = file.unit(at).map { PastSource.district(PastPlace(unit: $0, levels: file.levels, ref: file.ref, habit: habit, told: told)) } ?? PastSource.unread
        }
    }

    struct PastPlace: Equatable {
        let unit: StandingUnit
        let levels: [StormClass: StandingFile.Level]
        let ref: [StormClass: Double]
        /// The district's row of its habit file, where it is known.
        let habit: Habit?
        /// Whether the block on the page says that row's counts.
        let told: Bool
    }

    enum Way {
        case up
        case down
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
                // Under a twentieth of an inch the amount reads 0, and it does leave ice.
                said.append(tenths(amount) == "0" ? "It leaves a little ice." : "It leaves \(inchesOf(amount)) of ice.")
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
