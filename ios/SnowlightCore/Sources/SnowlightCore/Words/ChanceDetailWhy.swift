import Foundation

// How the chance adds up, in plain words: the site's "Why 22%" (web/src/app/steps.ts
// `stepsView`, with web/src/app/chance.ts `whyView`'s checks): a storm-class day (`classView`,
// `fallbackView`), an extreme cold warning day (`coldView`), an alert day from a state's own school
// records (`levelView`, `unreadView`), any
// other day as it is (`ordinaryView`), and a day the test step moved (`trialView`). Every number is
// a field of the predictions file's sum or of the standing file it names; where the parts do not
// add up to the chance shown, or one of them cannot be said, there is no why at all.
//
// The app differs from the site in three things. The district is named whole, as the app's header
// names it ("Synthetic District One"), where the site says its short name, which it makes with a
// list of the districts of a state that read the same. And a storm-class day has the site's full
// rows (where the district stands, its part of the country, the limits, the usual snow) only where
// the district's own past storm days moved its start (`past`): on every other one the app says the
// start as the file gives it, as it did before it read the standing file at all. And the app does not
// read the standing file's rows of private schools: on an extreme cold warning day it says of one that
// such days are rare or common, where the site counts them for its county.
//
// Held to the site's `whyView`, string for string, by the golden family chance-details.json.
//
// Not public: no code outside SnowlightCore can name this table.

/// One step of the sum (`WhyRowView`): the start, or a part that moved the chance.
struct WhyRow: Equatable {
    /// The row's kind, as the site keys it: "start", "place", "history", "region", "held", "snow",
    /// "ice", "cold", "said-open", "trial", or "line-0-snow_total".
    let key: String
    let points: Int
    let title: String
    let text: String
    /// What a joined row adds together, each with its points, or empty.
    var parts: [(label: String, points: Int)] = []
    /// A row of 0 whose parts are not: it keeps its place.
    var holds = false
    /// Its words say how cold the morning will feel.
    var saysFeels = false

    /// "45%" for the start, "+12", "−8".
    var number: String {
        return key == "start" ? "\(points)%" : ChanceWords.points(points)
    }

    /// Whether the row moved the chance, or its parts did (`moves`).
    var moves: Bool {
        return points != 0 || holds || parts.contains { $0.points != 0 }
    }

    static func == (a: WhyRow, b: WhyRow) -> Bool {
        return a.key == b.key && a.points == b.points && a.title == b.title && a.text == b.text && a.holds == b.holds
            && a.parts.map { $0.label } == b.parts.map { $0.label } && a.parts.map { $0.points } == b.parts.map { $0.points }
    }
}

/// The why in plain words (`PlainWhyView`).
struct PlainWhy: Equatable {
    let title: String
    /// The one plain reason under the chance, or nil where none is true to say.
    let headline: String?
    /// The start, then each part that moved the chance: they add up to it.
    let rows: [WhyRow]
    /// The one quiet line for the parts that did not move it, or nil.
    let still: String?
    let totalLabel: String
    let totalNumber: String
}

enum ChanceSum {
    /// The why of a chance, or nil (`whyView`).
    static func why(chance: Double, _ context: ChanceWords.LineContext) -> PlainWhy? {
        guard let why = context.detail.why else {
            return nil
        }
        return view(why, percent: Int(siteRound(chance * 100)), context)
    }

    private static func view(_ why: ChanceWhy, percent: Int, _ context: ChanceWords.LineContext) -> PlainWhy? {
        guard percent >= 1, percent <= 99,
              why.base.points + why.reasons.reduce(0, { $0 + $1.points }) == percent else {
            return nil
        }
        let made: PlainWhy?
        if let step = why.reasons.last, case .trial = step.reason {
            made = try? trialView(why, step, percent: percent, context)
        } else if case .stormClass(let standing) = why.base.kind {
            let full = (try? classView(why, percent: percent, context)).flatMap { $0 }
            made = full.flatMap { adds($0, percent) ? $0 : nil } ?? (try? fallbackView(why, standing, percent: percent, context)).flatMap { $0 }
        } else if case .coldStart(let cold) = why.base.kind {
            made = try? coldView(why, cold, percent: percent, context)
        } else if case .stateLevel(let state, _, let floor) = why.base.kind {
            made = try? levelView(why, state, floor: floor, percent: percent, context)
        } else {
            made = try? ordinaryView(why, percent: percent, context)
        }
        return made.flatMap { adds($0, percent) ? $0 : nil }
    }

    /// The rows' amounts add to the chance, the start first (`adds`).
    private static func adds(_ shown: PlainWhy, _ percent: Int) -> Bool {
        return shown.rows.first?.key == "start" && shown.rows.reduce(0, { $0 + $1.points }) == percent
    }

    /// The view from its rows (`finish`): every row that moved the chance keeps its place, and
    /// the sentence of one that did not goes to the quiet line, after `still`.
    private static func finish(_ percent: Int, _ headline: String?, _ rows: [WhyRow], still: String?) -> PlainWhy {
        var quiet: [String] = []
        if let first = still {
            quiet.append(first)
        }
        for row in rows where row.key != "start" && !row.moves && !row.text.isEmpty {
            quiet.append(row.text)
        }
        return PlainWhy(
            title: ChanceWords.why(percent),
            headline: headline,
            rows: rows.filter { $0.key == "start" || $0.moves },
            still: quiet.isEmpty ? nil : quiet.joined(separator: " "),
            totalLabel: ChanceWords.total,
            totalNumber: "\(percent)%"
        )
    }

    /// A line of the file as a row (`lineRow`); it throws where it cannot be said.
    private static func lineRow(_ part: ChancePart, _ at: Int, _ context: ChanceWords.LineContext) throws -> WhyRow {
        if case .saidOpen = part.reason {
            return WhyRow(key: "said-open", points: part.points, title: ChanceWords.saidOpenTitle(context.district), text: ChanceWords.saidOpenLine)
        }
        return WhyRow(
            key: "line-\(at)-\(part.reason.kind)",
            points: part.points,
            title: ChanceWords.lineTitle(part.reason),
            text: try ChanceWords.line(part, context)
        )
    }

    // A day the test step moved (`trialView`) ------------------------------------------------

    private static func trialView(_ why: ChanceWhy, _ step: ChancePart, percent: Int, _ context: ChanceWords.LineContext) throws -> PlainWhy? {
        let without = ChanceWhy(base: why.base, reasons: Array(why.reasons.dropLast()), alertOut: why.alertOut, alertFrom: why.alertFrom, watch: why.watch, alertOver: why.alertOver, read: why.read)
        let text = try ChanceWords.line(step, context)
        guard let shown = view(without, percent: percent - step.points, context) else {
            return nil
        }
        let row = WhyRow(key: "trial", points: step.points, title: ChanceWords.lineTitle(step.reason), text: text)
        var headline = shown.headline
        // The step is never the headline's reason: where it moved the chance most, the headline
        // says that the parts add up.
        if case .stormClass = why.base.kind, shown.rows.dropFirst().allSatisfy({ abs($0.points) < abs(step.points) }) {
            guard let day = try classDay(why.base, context) else {
                return nil
            }
            headline = ChanceWords.partsHeadline(day.alert, day.weekday, over: why.alertOver)
        }
        return PlainWhy(
            title: ChanceWords.why(percent),
            headline: headline,
            rows: shown.rows + [row],
            still: shown.still,
            totalLabel: ChanceWords.total,
            totalNumber: "\(percent)%"
        )
    }

    // An extreme cold warning day (`coldView`) ----------------------------------------------------

    /// One start, which how often such days come here sets, with the days before and the feel at 7 AM
    /// in it. No row of the forecast's stands beside it but the word that school is on. How often they
    /// come is from the standing file; without it the row says the rest.
    private static func coldView(_ why: ChanceWhy, _ cold: ColdStart, percent: Int, _ context: ChanceWords.LineContext) throws -> PlainWhy {
        let was = why.alertOver ? try SiteFormat.weekday(context.day).drawnString : nil
        let saidOpen = why.reasons.contains { $0.reason.kind == "said_open" }
        var days: Double?
        var county: String?
        if case .district(let place) = context.past {
            days = StormClass.allCases.firstIndex(of: StormClass.cold).flatMap { at in place.unit.winter.map { $0[at] } }
            county = place.unit.borrowed ? context.district : nil
        }
        let start = WhyRow(
            key: "start",
            points: why.base.points,
            title: ChanceWords.capital(NamedAlert(DayWeather.cold).name),
            text: ChanceWords.coldRow(why.base.points, cold, beside: namedAlert(why.base), days: days, county: county)
        )
        let headline = try saidOpen
            ? ChanceWords.saidOpenHeadline(context.district)
            : ChanceWords.coldStart(context.day, why.base.points, cold, was: was)
        return finish(percent, headline, try [start] + lineRows(why, context), still: ChanceWords.coldStill)
    }

    // A storm-class day (`fallbackView`) -------------------------------------------------------

    private struct ClassDay {
        let alert: NamedAlert
        let weekday: String
        /// "1 PM", "1 PM Tue": the forecast window's end.
        let end: String
        /// The day its 7 AM names while today's is still to come: " Tuesday", or nothing.
        let on: String
        /// The same in a title: " Tue".
        let onShort: String
    }

    private static func classDay(_ base: ChanceBase, _ context: ChanceWords.LineContext) throws -> ClassDay? {
        guard let alert = namedAlert(base) else {
            return nil
        }
        let end = try ChanceWords.windowEnd(context.day)
        guard let seven = atWall(context.day, 7 * 60, context.zones.school) else {
            throw SiteRefusal()
        }
        return try ClassDay(
            alert: alert,
            weekday: SiteFormat.weekday(context.day).drawnString,
            end: ChanceWords.plainClock(end, context.zones) + ChanceWords.ahead(end, now: context.now, context.zones, short: true),
            on: ChanceWords.ahead(seven, now: context.now, context.zones),
            onShort: ChanceWords.ahead(seven, now: context.now, context.zones, short: true)
        )
    }

    /// The alert a base names its day by, or the weather, or nil for a day with none.
    static func namedAlert(_ base: ChanceBase) -> NamedAlert? {
        return base.alert.map { NamedAlert($0) } ?? base.weather.map { NamedAlert($0) }
    }

    /// The start as the predictions file gives it, then the forecast's rows (`fallbackView`).
    private static func fallbackView(_ why: ChanceWhy, _ standing: ClassStanding, percent: Int, _ context: ChanceWords.LineContext) throws -> PlainWhy? {
        let base = why.base
        guard let day = try classDay(base, context) else {
            return nil
        }
        let district = context.district
        var place: String?
        switch standing {
        case .more:
            place = ChanceWords.moreOwn(district, day.alert.storm)
        case .fewer:
            place = ChanceWords.fewerOwn(district, day.alert.storm)
        case .usual:
            place = nil
        }
        let start = WhyRow(
            key: "start",
            points: base.points,
            title: ChanceWords.capital(day.alert.name),
            text: ChanceWords.classStart(
                day.alert, day: day.weekday, who: base.privateSchools ? "this school" : district,
                points: base.points, standing: place, over: why.alertOver
            )
        )
        guard let forecast = try forecastRows(why, day, nil, context) else {
            return nil
        }
        let headline = partsReason(why, day, past: 0, after: forecast.rows, context)
        return finish(percent, headline, [start] + forecast.rows, still: quiet(forecast, day.alert.storm, place: false))
    }

    /// The headline of a day whose place is not weighed (`partsReason`): the forecast's part that
    /// moved it most, or the district's own past (`past`), else its alert. `after`: every row the
    /// start has after it.
    private static func partsReason(_ why: ChanceWhy, _ day: ClassDay, past: Int, after: [WhyRow], _ context: ChanceWords.LineContext) -> String {
        let parts = Parts(why)
        switch pick([(.snow, parts.snow), (.ice, parts.ice), (.cold, parts.cold), (.past, past)], saidOpen: parts.saidOpen) {
        case .snow:
            return ChanceWords.snowHeadline(parts.snow > 0, against: context.against(up: parts.snow > 0))
        case .ice:
            return ChanceWords.iceHeadline(against: context.against(up: true))
        case .cold:
            return ChanceWords.coldHeadline(day.on, against: context.against(up: true))
        case .past:
            return pastReason(past, others: after.filter { $0.key != "history" }, context)
                ?? ChanceWords.partsHeadline(day.alert, day.weekday, over: why.alertOver)
        case .saidOpen:
            return ChanceWords.saidOpenHeadline(context.district)
        case .standing, .region, .held, nil:
            return startOrParts(why, day, after)
        }
    }

    /// That the alert sets this chance only where nothing after the start moved it (`startOrParts`).
    private static func startOrParts(_ why: ChanceWhy, _ day: ClassDay, _ after: [WhyRow]) -> String {
        return after.contains { $0.moves }
            ? ChanceWords.partsHeadline(day.alert, day.weekday, over: why.alertOver)
            : ChanceWords.startHeadline(day.alert, day.weekday, over: why.alertOver)
    }

    /// The published parts a headline may name.
    private enum Pick {
        case standing
        case region
        case held
        case snow
        case ice
        case cold
        case past
        case saidOpen
    }

    /// The forecast's published parts of a day's lines (`forecastParts`).
    private struct Parts {
        let snow: Int
        let ice: Int
        let cold: Int
        let saidOpen: Int

        init(_ why: ChanceWhy) {
            func sum(_ kind: String) -> Int {
                return why.reasons.reduce(0) { $0 + ($1.reason.kind == kind ? $1.points : 0) }
            }
            snow = sum("snow_total")
            ice = sum("ice")
            cold = sum("wind_chill")
            saidOpen = sum("said_open")
        }
    }

    /// The part that moved the chance most, up or down, the first of a tie; nil where every one is 0
    /// (`pickOf`). The word that school is on always leaves 1%, so it is the reason whatever else
    /// moved more.
    private static func pick(_ parts: [(Pick, Int)], saidOpen: Int) -> Pick? {
        if saidOpen != 0 {
            return Pick.saidOpen
        }
        var found: (Pick, Int)?
        for part in parts where part.1 != 0 && abs(part.1) > abs(found?.1 ?? 0) {
            found = part
        }
        return found?.0
    }

    // What the district did before ---------------------------------------------------------------

    /// What the district's own past storm days add to the day's start, in points that are already in
    /// it (`pastPoints`); 0 where nothing is. A day of a state's own record has them by its alert and
    /// whether it comes right after a day off; a class day by its start less the one the file gives
    /// without them. A start that is neither throws: no row rather than a wrong one.
    private static func pastPoints(_ base: ChanceBase, _ context: ChanceWords.LineContext) throws -> Int {
        guard case .district(let place) = context.past, let row = place.unit.past,
              let alert = namedAlert(base), alert.storm != StormClass.cold, !alert.isTropical else {
            return 0
        }
        let light = alert.storm == StormClass.advisory
        func own(after: Bool, floor: Bool) -> Int {
            let rows = light || floor ? row.advisory : base.alert == DayAlert.winterStormWarning ? row.storm : row.other
            let points = rows[after ? 1 : 0]
            // An advisory day's number that holds a warning day up is never lowered by the past.
            return floor ? max(0, points) : points
        }
        switch base.kind {
        case .stormClass:
            let points = base.points - (light ? row.advisoryStart : row.warningStart)
            guard points == 0 || (light ? row.advisory : row.storm + row.other).contains(points) else {
                throw SiteRefusal()
            }
            return points
        case .stateRecord(let after, let floor):
            // The day after's own number holds the day up: nothing of the district's is in it.
            return floor == RecordFloor.dayAfter ? 0 : own(after: after, floor: floor == RecordFloor.advisory)
        case .stateLevel(_, let after, let floor):
            return own(after: after, floor: floor)
        case .alert, .dayAfter, .similarDays, .pooled, .afterHigh, .daysOff, .coldStart:
            return 0
        }
    }

    /// Its counts, where they are known and bear out the way its past moved the chance (`shownPast`).
    private static func shownPast(_ up: Bool, _ context: ChanceWords.LineContext) -> Habit? {
        guard case .district(let place) = context.past, let habit = place.habit,
              borneOut(up ? 4 : 2, days: habit.days, none: habit.none, near: habit.near) else {
            return nil
        }
        return habit
    }

    /// Its row (`pastRows`), right after how often the alerts come here; none where it moved nothing.
    /// Where the block on the page says the counts, the row leaves them out: it says nothing where
    /// they bear the move out, else that it is worked out storm by storm.
    private static func pastRows(_ points: Int, _ context: ChanceWords.LineContext) throws -> [WhyRow] {
        guard points != 0, case .district(let place) = context.past else {
            return []
        }
        let shown = shownPast(points > 0, context)
        let text: String
        if place.told, place.habit != nil {
            text = shown == nil ? ChanceWords.historyLine(points > 0, beside: true) : ""
        } else {
            text = try shown.map { try ChanceWords.historyCounts($0) } ?? ChanceWords.historyLine(points > 0, beside: false)
        }
        return [WhyRow(key: "history", points: points, title: ChanceWords.historyTitle(context.district), text: text)]
    }

    /// The fewest points of the district's own past that a headline names (`LEADS`).
    private static let leads = 3

    /// The headline of a day the district's own past moved more than any row beside it and by
    /// `leads` points, where the counts bear it out (`pastReason`); else nil.
    private static func pastReason(_ points: Int, others: [WhyRow], _ context: ChanceWords.LineContext) -> String? {
        let up = points > 0
        guard abs(points) >= leads, others.allSatisfy({ abs($0.points) < abs(points) }), shownPast(up, context) != nil else {
            return nil
        }
        return ChanceWords.historyHeadline(context.district, up, against: context.against(up: up))
    }

    /// Whether the headline says itself that the day's alert is over (`saysOver`).
    private static func saysOver(_ reason: String, _ day: ClassDay) -> Bool {
        return reason == ChanceWords.startHeadline(day.alert, day.weekday, over: true)
            || reason == ChanceWords.partsHeadline(day.alert, day.weekday, over: true)
    }

    // A storm-class day with the standing file (`classView`) ---------------------------------------

    /// The day's whole sum: where every such day starts, where the district stands, what it did
    /// before, its part of the country, the limits, and the forecast's rows. Nil where the district's
    /// own past did not move it, or where the file does not say all of it.
    private static func classView(_ why: ChanceWhy, percent: Int, _ context: ChanceWords.LineContext) throws -> PlainWhy? {
        let base = why.base
        guard !base.privateSchools, case .district(let place) = context.past, let day = try classDay(base, context) else {
            return nil
        }
        let past = try pastPoints(base, context)
        let storm = day.alert.storm
        guard past != 0, let level = place.levels[storm], let ref = place.ref[storm] else {
            return nil
        }
        let unit = place.unit
        let district = context.district
        let region = unit.region[storm] ?? 0
        let held = unit.held[storm] ?? 0
        let standing = base.points - level.now - region - held - past
        let days = StormClass.allCases.firstIndex(of: storm).flatMap { at in unit.winter.map { $0[at] } }
        if days == nil && standing != 0 || region != 0 && storm != StormClass.advisory {
            return nil
        }
        guard let forecast = try forecastRows(why, day, unit, context) else {
            return nil
        }
        // Whether the district's days against a typical one's, as they are said, agree with the part.
        let more = days.map { $0 > ref } ?? false
        var agrees = false
        if let own = days, ChanceWords.perWinter(own) != ChanceWords.perWinter(ref) {
            agrees = more ? standing < 0 : standing > 0
        }
        let parts = Parts(why)
        let whole = ChanceWords.partsHeadline(day.alert, day.weekday, over: why.alertOver)
        let picked = pick([
            (.standing, standing), (.region, region), (.held, held), (.snow, parts.snow), (.ice, parts.ice), (.cold, parts.cold), (.past, past),
        ], saidOpen: parts.saidOpen)
        let headline: String
        switch picked {
        case nil:
            headline = startOrParts(why, day, forecast.rows)
        case .standing:
            if !agrees {
                headline = whole
            } else if unit.borrowed {
                headline = more ? ChanceWords.moreCounty(storm) : ChanceWords.fewerCounty(storm)
            } else {
                headline = more ? ChanceWords.moreOwn(district, storm) : ChanceWords.fewerOwn(district, storm)
            }
        case .region:
            headline = ChanceWords.regionHeadline(storm, region > 0, against: context.against(up: region > 0))
        case .held:
            headline = ChanceWords.heldLine(held > 0)
        case .snow:
            headline = forecast.snowSide ? ChanceWords.snowHeadline(parts.snow > 0, against: context.against(up: parts.snow > 0)) : whole
        case .ice:
            headline = ChanceWords.iceHeadline(against: context.against(up: true))
        case .cold:
            headline = ChanceWords.coldHeadline(day.on, against: context.against(up: true))
        case .past:
            headline = pastReason(past, others: forecast.rows, context) ?? whole
        case .saidOpen:
            headline = ChanceWords.saidOpenHeadline(district)
        }
        // An alert that is over is said to be: by the headline where it names the alert, else here.
        let over = why.alertOver && !saysOver(headline, day)
        let first = over ? ChanceWords.startOver(level.now) : ChanceWords.startLine(storm, level.now)
        var rows = [WhyRow(
            key: "start", points: level.now, title: ChanceWords.capital(day.alert.name),
            text: level.prior == level.now ? first : first + " " + ChanceWords.startMoved(level.prior)
        )]
        if standing != 0, let own = days {
            var said: [String] = unit.borrowed ? [ChanceWords.placeCountyWhy(district)] : []
            said.append(ChanceWords.placeCount(own, ref))
            if picked != Pick.standing, agrees {
                said.append(more ? ChanceWords.placeMore : ChanceWords.placeFewer)
            }
            rows.append(WhyRow(key: "place", points: standing, title: ChanceWords.placeTitle(storm, more, own, ref), text: said.joined(separator: " ")))
        }
        rows += try pastRows(past, context)
        if region != 0 {
            rows.append(WhyRow(key: "region", points: region, title: ChanceWords.regionTitle, text: ChanceWords.placeRegion(less: region < 0)))
        }
        if held != 0 {
            rows.append(WhyRow(key: "held", points: held, title: ChanceWords.heldTitle(held > 0), text: ChanceWords.heldLine(held > 0)))
        }
        return finish(percent, headline, rows + forecast.rows, still: quiet(forecast, storm, place: standing == 0 && days != nil))
    }

    // The alert day of a state's own record --------------------------------------------------------

    /// An alert day whose start the standing file is needed to tell apart and is not read
    /// (`unreadView`): the start as published, with no word on where it comes from, then its lines.
    private static func unreadView(_ why: ChanceWhy, percent: Int, _ context: ChanceWords.LineContext) throws -> PlainWhy? {
        guard let day = try classDay(why.base, context) else {
            return nil
        }
        let start = WhyRow(
            key: "start", points: why.base.points, title: ChanceWords.capital(day.alert.name),
            text: ChanceWords.classStart(day.alert, day: day.weekday, who: context.district, points: why.base.points, standing: nil, over: why.alertOver)
        )
        let lines = try lineRows(why, context)
        return finish(percent, partsReason(why, day, past: 0, after: lines, context), [start] + lines, still: nil)
    }

    /// An alert day of a state other than Missouri that starts from its own school records
    /// (`levelView`): how its days like this compare with most states', by its start against the
    /// storm class's level; then the district's own past, then the forecast's lines.
    private static func levelView(_ why: ChanceWhy, _ state: String, floor: Bool, percent: Int, _ context: ChanceWords.LineContext) throws -> PlainWhy? {
        guard let day = try classDay(why.base, context) else {
            return nil
        }
        guard case .district(let place) = context.past else {
            return try unreadView(why, percent: percent, context)
        }
        guard let level = place.levels[floor ? StormClass.advisory : day.alert.storm] else {
            return nil
        }
        let most = level.now
        let past = try pastPoints(why.base, context)
        let start = why.base.points - past
        let after = try pastRows(past, context) + lineRows(why, context)
        let reason = partsReason(why, day, past: past, after: after, context)
        let text = try ChanceWords.levelStart(
            state, start > most ? ChanceWords.LevelSide.more : start < most ? ChanceWords.LevelSide.fewer : ChanceWords.LevelSide.same,
            start, floor: floor, over: why.alertOver && !saysOver(reason, day)
        )
        let row = WhyRow(key: "start", points: start, title: ChanceWords.capital(day.alert.name), text: text)
        return finish(percent, reason, [row] + after, still: nil)
    }

    /// Whether a day's base is Missouri's record of an alert day that the standing file says more of
    /// (`recordDay`): on a snow or ice alert's day, what of the start is the district's own past.
    private static func recordDay(_ base: ChanceBase) -> Bool {
        guard case .stateRecord(_, let floor) = base.kind, floor != RecordFloor.dayAfter, let alert = namedAlert(base) else {
            return false
        }
        return alert.storm != StormClass.cold
    }

    /// Whether a day is one the standing file says more of, so that the file is read for it (`stormDay`).
    static func standingSaysMore(_ base: ChanceBase) -> Bool {
        switch base.kind {
        case .stormClass, .stateLevel, .coldStart:
            return true
        case .stateRecord:
            return recordDay(base)
        case .alert, .dayAfter, .similarDays, .pooled, .afterHigh, .daysOff:
            return false
        }
    }

    /// Each line of the file as a row.
    private static func lineRows(_ why: ChanceWhy, _ context: ChanceWords.LineContext) throws -> [WhyRow] {
        return try why.reasons.enumerated().map { try lineRow($0.element, $0.offset, context) }
    }

    // The forecast's rows (`forecastRows`) -----------------------------------------------------------

    /// The forecast's rows of a storm-class day, and what a folded snow row leaves to the quiet line.
    private struct ForecastRows {
        var rows: [WhyRow]
        var folded: Folded?
        /// The snow's words may say more or less than usual: the amounts as shown agree.
        var snowSide = true

        /// A snow row that moved nothing: whether it is about usual here, what joined it, and whether it carried the cap's sentence.
        struct Folded {
            let usual: Bool
            let ice: Bool
            let cold: Bool
            let capped: Bool
        }
    }

    /// The quiet line's part: how often the alerts come, where that did not move the chance, and the folded snow (`quietOf`).
    private static func quiet(_ forecast: ForecastRows, _ storm: StormClass, place: Bool) -> String? {
        guard let folded = forecast.folded else {
            return place ? ChanceWords.oftenStill(storm) : nil
        }
        let said = ChanceWords.still(ice: folded.ice, cold: folded.cold, usual: folded.usual, place: place ? storm : nil)
        return folded.capped ? said + " " + ChanceWords.capped : said
    }

    /// With no `unit`, no usual snow is known here.
    private static func forecastRows(_ why: ChanceWhy, _ day: ClassDay, _ unit: StandingUnit?, _ context: ChanceWords.LineContext) throws -> ForecastRows? {
        let reasons = why.reasons
        func notIn(_ text: String) -> ForecastRows {
            return ForecastRows(rows: [WhyRow(key: "forecast", points: 0, title: "", text: text)])
        }
        func lines() throws -> ForecastRows {
            return try ForecastRows(rows: lineRows(why, context))
        }
        if why.base.privateSchools {
            return reasons.isEmpty ? notIn(ChanceWords.privateDay) : try lines()
        }
        if reasons.isEmpty {
            if day.alert.storm == StormClass.cold {
                return notIn(ChanceWords.coldDay)
            }
            if day.alert.isBlizzard {
                return notIn(ChanceWords.blizzard)
            }
            if day.alert.isTropical {
                return notIn(ChanceWords.tropical)
            }
        }
        // No forecast fields: the file says nothing of the forecast, so no row claims one.
        guard let read = why.read else {
            return try lines()
        }
        if let left = read.left {
            if !reasons.isEmpty {
                return try lines()
            }
            return ChanceWords.notIn(left).map { notIn($0) }
        }
        guard let amount = read.snow else {
            return nil
        }
        func points(_ kind: String) -> Int? {
            return reasons.first { $0.reason.kind == kind }?.points
        }
        let snowLine = points("snow_total")
        let iceLine = points("ice")
        let coldLine = points("wind_chill")
        if iceLine != nil && read.ice == nil || coldLine != nil && read.feels == nil {
            return nil
        }
        let snowPart = snowLine ?? 0
        let icePart = iceLine ?? 0
        let coldPart = coldLine ?? 0
        let bound = read.held == ForecastRead.Held.low || read.held == ForecastRead.Held.floor
        // At "low" or "floor" the ice and the cold join the snow; otherwise the ice joins only
        // where all three are published, and a part under 1% always joins. A snow that moved
        // nothing never takes a part that did.
        func alone(_ part: Int) -> Bool {
            return snowPart == 0 && part != 0
        }
        let iceJoins = read.ice != nil && (bound || iceLine == nil || (snowLine != nil && coldLine != nil)) && !alone(icePart)
        let coldJoins = read.feels != nil && (bound || coldLine == nil) && !alone(coldPart)
        let snow = (amount * 10 + 1e-9).rounded(.down) / 10
        var ice: String?
        if let fell = read.ice, fell != 0 {
            ice = ChanceWords.hundredths(fell)
        }
        let snowAmount = snowPart + (iceJoins ? icePart : 0) + (coldJoins ? coldPart : 0)
        // The snow and the usual in tenths as they are shown: "more" only where the shown snow is
        // over the shown usual, "less" only where it is under.
        let usual = unit?.usual[day.alert.storm]
        let shown = Int(siteRound(snow * 10))
        let shownUsual = usual.map { Int(siteRound($0.whole * 10)) }
        let snowSide = snowPart == 0 || (shownUsual.map { snowPart > 0 ? shown > $0 : shown < $0 } ?? true)
        let about = shownUsual.map { abs(shown - $0) < 5 } ?? false
        var said: [String] = []
        if let here = usual, let tenths = shownUsual {
            if snowPart == 0 {
                said += [ChanceWords.usualSnow(here.whole, alone: here.alone), about ? ChanceWords.sameSnow : ChanceWords.snowSmall]
            } else {
                if snowSide || shown == tenths {
                    said.append(ChanceWords.snowGap(snow, here.whole))
                }
                if !snowSide {
                    said.append(ChanceWords.snowMoves(snowPart > 0))
                }
            }
        } else if snowPart != 0 {
            said.append(ChanceWords.snowHeadline(snowPart > 0, against: context.against(up: snowPart > 0)))
        }
        if let here = unit, !here.one, here.mixed {
            said.append(ChanceWords.mainOnly)
        }
        if read.held == ForecastRead.Held.low {
            if iceJoins {
                said.append(ChanceWords.iceJoined(ice))
            }
            if coldJoins, let feels = read.feels {
                said.append(ChanceWords.coldLine(feels, day.on))
            }
            said.append(iceJoins || coldJoins ? ChanceWords.lowNoChange(ice: iceJoins, cold: coldJoins) : ChanceWords.low)
        } else {
            if read.held == ForecastRead.Held.floor {
                said.append(ChanceWords.floorSnow)
            }
            if read.held == ForecastRead.Held.high {
                said.append(ChanceWords.high)
            }
            if iceJoins {
                said += [ChanceWords.iceJoined(ice), icePart == 0 ? ChanceWords.iceSmall : ChanceWords.iceAdds]
            }
            if coldJoins, let feels = read.feels {
                said += [ChanceWords.coldLine(feels, day.on), coldPart == 0 ? ChanceWords.coldSmall : ChanceWords.coldAdds]
            }
        }
        /// Whose schools an amount of its own row is, where the district has more than one.
        func half(cold: Bool) -> [String] {
            guard let here = unit, !here.one else {
                return []
            }
            return [ChanceWords.half(context.district, cold: cold)] + (here.mixed ? [ChanceWords.mainOnly] : [])
        }
        // At "low" the row shows its total alone: no part is said to add.
        var parts: [(label: String, points: Int)] = []
        if read.held != ForecastRead.Held.low {
            if iceJoins, icePart != 0 {
                parts.append((ChanceWords.partIce, icePart))
            }
            if coldJoins, coldPart != 0 {
                parts.append((ChanceWords.partCold, coldPart))
            }
        }
        if !parts.isEmpty {
            parts = [(ChanceWords.snow, snowPart)] + parts + [(ChanceWords.partSum, snowAmount)]
        }
        var rows = [WhyRow(key: "snow", points: snowAmount, title: ChanceWords.snowTitle(snow, day.end), text: said.joined(separator: " "), parts: parts, saysFeels: coldJoins)]
        if !iceJoins, iceLine != nil {
            rows.append(WhyRow(key: "ice", points: icePart, title: ChanceWords.iceTitle(ice, day.end), text: (half(cold: false) + [ChanceWords.iceAdds]).joined(separator: " ")))
        }
        if !coldJoins, coldLine != nil, let feels = read.feels {
            rows.append(WhyRow(
                key: "cold", points: coldPart, title: ChanceWords.coldTitle(day.onShort),
                text: ([ChanceWords.coldLine(feels, day.on)] + half(cold: true) + [ChanceWords.coldRow]).joined(separator: " "), saysFeels: true
            ))
        }
        // The cap's sentence goes on the last amount row; a snow row that carries it and folds
        // leaves it to the quiet line.
        let capped = read.held == ForecastRead.Held.cap
        let capsSnow = capped && rows.count == 1
        if capped, let last = rows.popLast() {
            let text = last.text + " " + ChanceWords.capped
            rows.append(WhyRow(key: last.key, points: last.points, title: last.title, text: text, parts: last.parts, saysFeels: last.saysFeels))
        }
        for (at, part) in reasons.enumerated() where !["snow_total", "ice", "wind_chill"].contains(part.reason.kind) {
            rows.append(try lineRow(part, at, context))
        }
        let published = snowPart != 0 || (iceJoins && icePart != 0) || (coldJoins && coldPart != 0)
        if snowAmount == 0, published {
            rows[0].holds = true
        } else if snowAmount == 0, parts.isEmpty {
            rows.removeFirst()
            return ForecastRows(rows: rows, folded: ForecastRows.Folded(usual: about, ice: iceJoins, cold: coldJoins, capped: capsSnow), snowSide: snowSide)
        }
        return ForecastRows(rows: rows, snowSide: snowSide)
    }

    // Any other day (`ordinaryView`) -------------------------------------------------------------

    /// What a warning would do to a day with a watch out, at the forecast it has (`riseOf`). Nil, and
    /// nothing is said of it, where the district said that school is on, and where a cold warning
    /// would mostly not raise it: a day the forecast's snow or ice raised already, or one that starts
    /// at another state's number, or as high as that number by its forecast high.
    private static func rise(_ why: ChanceWhy, _ watch: WatchOut, snowy: Bool) -> ChanceWords.Rise? {
        if why.reasons.contains(where: { $0.reason.kind == "said_open" }) {
            return nil
        }
        var lent = false
        switch why.base.kind {
        case .stateRecord:
            lent = why.base.borrowed
        case .afterHigh:
            lent = why.base.points >= 32
        case .alert, .dayAfter, .similarDays, .pooled, .daysOff, .stormClass, .stateLevel, .coldStart:
            lent = false
        }
        if !snowy, !lent {
            return ChanceWords.Rise.goes
        }
        return watch.alert == WatchAlert.extremeColdWatch ? nil : ChanceWords.Rise.can
    }

    private static func ordinaryView(_ why: ChanceWhy, percent: Int, _ context: ChanceWords.LineContext) throws -> PlainWhy? {
        let base = why.base
        // How much of its start is the district's own past is not known: no count of its days.
        if context.past == ChanceWords.PastSource.unread, recordDay(base) {
            return try unreadView(why, percent: percent, context)
        }
        // Only an alert day of the state's own record holds something of the district's own past.
        let past = try pastPoints(base, context)
        let points = base.points - past
        let day = context.day
        let named = namedAlert(base)
        let snowy = why.reasons.contains { $0.reason.kind == "snow_total" || $0.reason.kind == "ice" }
        // The line over the headline says "Down from", while snow or ice in the forecast raises the day.
        let against = context.against(up: true)
        // The alert that is out starts on this very day, too late to count for it: which one, when,
        // and why the chance leaves it out. (The site holds it back beside an outlook's line; a sum
        // with one is not read here.)
        let late = try why.alertFrom.map { try ChanceWords.late($0, now: context.now, context.zones, snowy: snowy) }
        // A watch is out for this day: which, what it may bring, and that a warning would raise the
        // chance. Not where a late alert's line stands.
        let watch = late == nil ? why.watch : nil
        func watched(_ raised: Bool) throws -> String? {
            return try watch.map { try ChanceWords.watch($0, day, rise: rise(why, $0, snowy: snowy), snowy: raised, against: against) }
        }
        func joined(_ first: String, _ then: String?) -> String {
            return then.map { first + " " + $0 } ?? first
        }
        let timed = try late ?? watched(snowy)
        let calm = timed ?? ChanceWords.calm(points, snowy: snowy, out: why.alertOut, against: against)
        // Its own alert is over, though it still counts for the day: it was out for this weekday.
        let was = why.alertOver ? try SiteFormat.weekday(day).drawnString : nil
        let own = ChanceWords.ordinaryOwn(context.district) + " "
        // A chance counted over other days than the day's own says nothing of what is out today, but
        // for the late alert or the watch the file names. Nor does it say that school was off the day
        // before: every such day has a start of its own by its forecast high (`everyDayAfter`).
        let other = named == nil ? timed : nil
        var text: String
        var headline: String?
        var afterDay = false
        var daysOff = false
        switch base.kind {
        case .alert, .similarDays:
            text = try own + ChanceWords.ordinaryShare(points, own: true)
            headline = base.borrowed ? other : named.map { ChanceWords.alertDays($0, points, was: was) } ?? calm
        case .dayAfter:
            text = try own + ChanceWords.ordinaryAfter + " " + ChanceWords.ordinaryShare(points, own: true)
            // The day's own words say the forecast's raise, so the watch's leave it out.
            headline = try late.map { try ChanceWords.after(day, points, snowy: false, out: true, against: against) + " " + $0 }
                ?? joined(ChanceWords.after(day, points, snowy: snowy, out: why.alertOut, against: against), watched(false))
            afterDay = true
        case .pooled(let scope):
            text = try ChanceWords.ordinaryFrom(scope, context.district, privateSchools: base.privateSchools) + " "
                + ChanceWords.ordinaryShare(points, own: false)
            headline = base.borrowed ? other : named.map { ChanceWords.alertDays($0, points, was: was) } ?? calm
        case .stateRecord(let after, let floor):
            afterDay = true
            let lent = base.borrowed ? " " + ChanceWords.recordLent : ""
            if floor == RecordFloor.dayAfter {
                guard let alert = named else {
                    return nil
                }
                let list = try ChanceWords.recordAfter(late: false, watch: false) + " " + ChanceWords.recordShare(points, again: true)
                text = "\(list) \(ChanceWords.startsThatHigh(alert))\(lent)"
                headline = try ChanceWords.afterRecord(day, points, borrowed: base.borrowed, alert: alert, was: was)
            } else if let alert = named {
                let low = floor == RecordFloor.advisory
                let list = try ChanceWords.recordAlert(low ? NamedAlert(DayWeather.advisory) : alert, after: after) + " "
                    + ChanceWords.recordShare(points, again: false)
                text = low ? "\(list) \(ChanceWords.startsThatHigh(alert))" : list
                headline = try ChanceWords.alertRecord(day, alert, after: after, floor: low, points, was: was)
            } else {
                text = try ChanceWords.recordAfter(late: late != nil, watch: watch != nil) + " "
                    + ChanceWords.recordShare(points, again: true) + lent
                headline = try joined(ChanceWords.afterRecord(day, points, borrowed: base.borrowed, alert: nil, was: nil), timed)
            }
        case .afterHigh(let high, let lower):
            afterDay = true
            // The list is Missouri's, so another state at its level says that it is lent; one that
            // starts lower says why it does.
            let ownList = context.state == "MO" || context.state == "KY"
            let start = try ChanceWords.highStart(points, high, lower: lower, ownList: ownList, late: late != nil, watch: watch != nil)
            let lent = lower || context.state == "MO" ? "" : " " + ChanceWords.recordLent
            if let alert = named {
                guard let most = high else {
                    return nil
                }
                text = "\(start) \(ChanceWords.highStartFloor(alert, points))\(lent)"
                headline = try ChanceWords.highFloor(day, most, alert, was: was)
            } else {
                text = start + lent
                // Snow or ice that raised it is said once: by the late alert's line, the watch's, or alone.
                headline = try joined(ChanceWords.afterHigh(day, high, snowy: snowy), timed ?? (snowy ? ChanceWords.snowOrIce(against: against) : nil))
            }
        case .daysOff(let storm):
            daysOff = true
            text = try ChanceWords.daysOffStart(storm, late: late != nil, watch: watch != nil) + " " + ChanceWords.ordinaryShare(points, own: false)
            headline = try joined(ChanceWords.daysOff(storm, points), timed)
        case .stormClass, .stateLevel, .coldStart:
            return nil
        }
        // Its own past where it moved the day more than every line: then the start says that an alert
        // is over, as the headline does not.
        let lines = try lineRows(why, context)
        if let moved = pastReason(past, others: lines, context) {
            headline = moved
            if why.alertOver {
                text = ChanceWords.startOver(points) + " " + text
            }
        }
        // The district's own word leaves 1%: no other reason may argue for more under it.
        if why.reasons.contains(where: { $0.reason.kind == "said_open" }) {
            headline = ChanceWords.saidOpenHeadline(context.district)
        }
        let title: String
        if let alert = named {
            title = ChanceWords.capital(alert.name)
        } else if afterDay {
            title = ChanceWords.startAfter
        } else if daysOff {
            title = ChanceWords.startDaysOff
        } else if late != nil {
            title = ChanceWords.startLate
        } else if watch != nil {
            title = ChanceWords.startWatch
        } else {
            title = why.alertOut ? ChanceWords.startCalmOut : ChanceWords.startCalm
        }
        let rows = try [WhyRow(key: "start", points: points, title: title, text: text)] + pastRows(past, context) + lines
        return finish(percent, headline, rows, still: nil)
    }
}
