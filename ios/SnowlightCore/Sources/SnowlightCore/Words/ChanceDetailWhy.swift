import Foundation

// How the chance adds up, in plain words: the site's "Why 22%" (web/src/app/steps.ts
// `stepsView`, with web/src/app/chance.ts `whyView`'s checks), ported as the site shows it with
// no standing file read (`steps: null`): a storm-class day by its own fallback
// (`fallbackView`), any other day as it is (`ordinaryView`), and a day the test step moved
// (`trialView`). Every number is a field of the predictions file's sum; where the parts do not
// add up to the chance shown, or one of them cannot be said, there is no why at all.
//
// The app differs from the site in one word: the district is named whole, as the app's header
// names it ("Synthetic District One"), where the site says its short name, which it makes with a
// list of the districts of a state that read the same. With no standing file there is no habit
// box (the district's past days of the kind): the site's own panel shows none then.
//
// Held to the site's `whyView`, string for string, by the golden family chance-details.json.
//
// Not public: no code outside SnowlightCore can name this table.

/// One step of the sum (`WhyRowView`): the start, or a part that moved the chance.
struct WhyRow: Equatable {
    /// The row's kind, as the site keys it: "start", "snow", "ice", "cold", "said-open",
    /// "trial", or "line-0-snow_total".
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
            made = try? classView(why, standing, percent: percent, context)
        } else {
            made = try? ordinaryView(why, percent: percent, context)
        }
        // The rows' amounts add to the chance, the start first (`adds`).
        guard let shown = made, shown.rows.first?.key == "start",
              shown.rows.reduce(0, { $0 + $1.points }) == percent else {
            return nil
        }
        return shown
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

    private static func classView(_ why: ChanceWhy, _ standing: ClassStanding, percent: Int, _ context: ChanceWords.LineContext) throws -> PlainWhy? {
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
        guard let forecast = try forecastRows(why, day, context) else {
            return nil
        }
        // The headline: the forecast's part that moved the chance most, the first of a tie. The
        // word that school is on always leaves 1%, so it is the reason whatever else moved more
        // (`pickOf`).
        func sum(_ kind: String) -> Int {
            return why.reasons.reduce(0) { $0 + ($1.reason.kind == kind ? $1.points : 0) }
        }
        let snow = sum("snow_total")
        var pick = snow
        var headline: String? = snow == 0 ? nil : ChanceWords.snowHeadline(snow > 0, against: context.against(up: snow > 0))
        for (points, said) in [
            (sum("ice"), ChanceWords.iceHeadline(against: context.against(up: true))),
            (sum("wind_chill"), ChanceWords.coldHeadline(day.on, against: context.against(up: true))),
        ] where abs(points) > abs(pick) {
            pick = points
            headline = said
        }
        if sum("said_open") != 0 {
            headline = ChanceWords.saidOpenHeadline(district)
        }
        let whole = forecast.rows.contains { $0.moves }
            ? ChanceWords.partsHeadline(day.alert, day.weekday, over: why.alertOver)
            : ChanceWords.startHeadline(day.alert, day.weekday, over: why.alertOver)
        return finish(percent, headline ?? whole, [start] + forecast.rows, still: forecast.still)
    }

    /// The forecast's rows of a storm-class day, and what a folded snow row leaves to the quiet
    /// line (`forecastRows`, with no standing file: no usual snow known here).
    private static func forecastRows(_ why: ChanceWhy, _ day: ClassDay, _ context: ChanceWords.LineContext) throws -> (rows: [WhyRow], still: String?)? {
        let reasons = why.reasons
        func notIn(_ text: String) -> (rows: [WhyRow], still: String?) {
            return ([WhyRow(key: "forecast", points: 0, title: "", text: text)], nil)
        }
        func lines() throws -> (rows: [WhyRow], still: String?) {
            var rows: [WhyRow] = []
            for (at, part) in reasons.enumerated() {
                rows.append(try lineRow(part, at, context))
            }
            return (rows, nil)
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
        var said: [String] = []
        if snowPart != 0 {
            said.append(ChanceWords.snowHeadline(snowPart > 0, against: context.against(up: snowPart > 0)))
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
            rows.append(WhyRow(key: "ice", points: icePart, title: ChanceWords.iceTitle(ice, day.end), text: ChanceWords.iceAdds))
        }
        if !coldJoins, coldLine != nil, let feels = read.feels {
            rows.append(WhyRow(
                key: "cold", points: coldPart, title: ChanceWords.coldTitle(day.onShort),
                text: ChanceWords.coldLine(feels, day.on) + " " + ChanceWords.coldRow, saysFeels: true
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
            let still = ChanceWords.still(ice: iceJoins, cold: coldJoins)
            return (rows, capsSnow ? still + " " + ChanceWords.capped : still)
        }
        return (rows, nil)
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
        case .alert, .dayAfter, .similarDays, .pooled, .daysOff, .stormClass:
            lent = false
        }
        if !snowy, !lent {
            return ChanceWords.Rise.goes
        }
        return watch.alert == WatchAlert.extremeColdWatch ? nil : ChanceWords.Rise.can
    }

    private static func ordinaryView(_ why: ChanceWhy, percent: Int, _ context: ChanceWords.LineContext) throws -> PlainWhy? {
        let base = why.base
        let points = base.points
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
        let text: String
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
        case .stormClass:
            return nil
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
        var rows = [WhyRow(key: "start", points: points, title: title, text: text)]
        for (at, part) in why.reasons.enumerated() {
            rows.append(try lineRow(part, at, context))
        }
        return finish(percent, headline, rows, still: nil)
    }
}
