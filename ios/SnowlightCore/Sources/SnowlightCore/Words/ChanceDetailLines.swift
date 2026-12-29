import Foundation

// The details of the chance (Screens/ChanceDetails.swift), made from the predictions file as
// the site's chance section makes its own (web/src/app/chance.ts `chanceView`): which parts
// there are, and their words, each the site's (Words/ChanceDetailWords.swift, ChanceDetailWhy.swift)
// or an app word through the approved drawing (Words/AppWords.swift).
//
// - The night (web/src/data/night.ts) shows exactly while the site shows its chart. The site
//   draws, for each hour, the least new snow at any public school of the district by that
//   hour's end; the app draws, as the approved drawing does, how much that grows in the hour, so
//   an hour of heavy snow is a tall bar. It says no amount of an hour, only where one falls.
// - While the night's chart shows, the snow's reason says its comparison alone, as on the site
//   (`said.night`): two forecasts' amounts are never said side by side.
// - "Snow forecast in 4h 46m" counts to the start of the first hour in which every public school
//   of the district has new snow.
// - The cold is the wind chill the chance's own sum states and nothing else. How cold it feels at
//   7 AM (`feels_7am`) is no part of a chance: it is said beside a posted day's word alone
//   (Words/DayWeatherLines.swift).
// - The temperature at the bus hour (weather/bus-hour.json, Files/WeatherFiles.swift) is no part of the chance: it stands
//   where the cold would, and only where the chance states no cold. The Why page leaves it out too where a row of the sum
//   says how cold the morning will feel, though that adds less than 1%.
// - What the district did on past storm days is said from the site's standing file, read only for a storm day
//   (State/PastRun.swift). The approved drawing's "Nights like this" waits.
//
// A chance beside a posted status has the same details, for its Why page, and its card says two
// things of them (`beside`): one reason, and the night in fewer hours.
//
// Not public: no code outside SnowlightCore can name this table.

enum ChanceDetailLines {
    /// The details of the headline's day; nil where the file holds no forecast for it. `notPosted`
    /// is whether the day is known to have no row yet (MySchoolModel's `posting`): the Why page says
    /// it in the very cases My School does.
    static func details(
        _ headline: ChanceHeadline, zone: String, input: MySchoolInput, notPosted: Bool, past: ChanceWords.PastSource = ChanceWords.PastSource.unread
    ) -> ChanceDetails? {
        guard let file = input.predictions, let found = detail(headline.day, zone: zone, input: input, file: file) else {
            return nil
        }
        return details(headline, found, zone: zone, input: input, notPosted: notPosted, past: past)
    }

    /// What is known of the past storm days of the school's district, and what is still to be read of it: the standing file on
    /// a day it says more of (app/school.ts `stormDay`), and the row of how easily it closes for the block `asked` for, or
    /// for the district's own row of the why (`pastSteps`). `fits` is whether the block may stand on the page.
    static func past(_ input: MySchoolInput, outlook: Outlook?, asked: HabitPlace?, fits: Bool?) -> (source: ChanceWords.PastSource, wants: PastWants) {
        var wants = PastWants()
        guard let file = input.predictions else {
            return (source: ChanceWords.PastSource.unread, wants: wants)
        }
        func want(_ place: HabitPlace?) {
            if let part = place?.part, let stamp = file.habitsStamp {
                wants.habits = (part: part, stamp: stamp)
            }
        }
        want(asked)
        guard let found = outlook, let stamp = file.standingStamp, isStormDay(found, input: input, file: file) else {
            return (source: ChanceWords.PastSource.unread, wants: wants)
        }
        wants.standing = stamp
        guard let standing = input.past.standing, standing.stamp == stamp.text, sameStamp(standing.directory, file.directory) else {
            return (source: ChanceWords.PastSource.unread, wants: wants)
        }
        let district = input.record.district?.index
        var habit: Habit?
        if district.flatMap({ standing.unit($0)?.past }) != nil, file.habitsStamp != nil {
            let place = HabitPlace(of: input.record)
            want(place)
            habit = place.flatMap { input.past.habit(of: $0) }
        }
        return (source: ChanceWords.PastSource(standing, district: district, habit: habit, told: fits != false), wants: wants)
    }

    /// Whether today or tomorrow is a day the standing file says more of.
    private static func isStormDay(_ outlook: Outlook, input: MySchoolInput, file: PredictionsFile) -> Bool {
        return [outlook.today, outlook.tomorrow].contains { day in
            guard case .some(.forecast(let forecast)) = day,
                  let base = detail(forecast.day, zone: outlook.timeZone, input: input, file: file)?.why?.base else {
                return false
            }
            return ChanceSum.standingSaysMore(base)
        }
    }

    /// The forecast of a day, for the input's school: its district's, or a private school's own.
    static func detail(_ day: String, zone: String, input: MySchoolInput, file: PredictionsFile) -> ForecastDetail? {
        return forecastDetail(
            district: input.record.district?.index,
            school: input.record.district == nil ? input.record.index : nil,
            day: day,
            zone: zone,
            file: file
        )
    }

    private static func details(
        _ headline: ChanceHeadline, _ detail: ForecastDetail, zone: String, input: MySchoolInput, notPosted: Bool, past: ChanceWords.PastSource
    ) -> ChanceDetails {
        // The school's district, named whole as the header names it; a school with none, itself.
        let named = SchoolLines.schoolName(input.record)?.name
        let who = input.record.district == nil ? named : SchoolLines.districtName(input.record)
        return details(
            headline, detail, school: named, district: who, state: input.record.state, zones: ChanceZones(school: zone, viewer: input.viewerZone),
            now: input.now, notPosted: notPosted,
            atSeven: input.weather.atSeven(headline.day, input.record, clock: zone, at: input.now), past: past
        )
    }

    /// The same from a forecast already read. `school` is the school's name and `district` its
    /// district's, or its own where it has none; with no `district` to name, there is no why.
    /// `notPosted`: a live closings file of the school's own directory has no row for the day, so its
    /// call can be said not to be posted yet. `atSeven` is the temperature forecast for 7 AM of the day, and until when it
    /// is said.
    static func details(
        _ headline: ChanceHeadline, _ detail: ForecastDetail, school: ShownText?, district: ShownText?, state: String?, zones: ChanceZones, now: Int64, notPosted: Bool,
        atSeven: (degrees: Int, until: Int64)? = nil, past: ChanceWords.PastSource = ChanceWords.PastSource.unread
    ) -> ChanceDetails {
        let night = detail.night.flatMap { nightShows($0, now: now) ? $0 : nil }
        let moved: String? = detail.previous.flatMap { run in
            (try? ChanceWords.moved(run, current: headline.noSchool, now: now, zones)).flatMap { $0 }
        }
        var why: PlainWhy?
        if let name = district {
            why = ChanceSum.why(chance: headline.noSchool, ChanceWords.LineContext(
                detail: detail, day: headline.day, district: name.drawnString, state: state, now: now, zones: zones, night: night != nil,
                moved: moved == nil ? nil : detail.previous.flatMap { ChanceWords.way($0, current: headline.noSchool) },
                past: past
            ))
        }
        let feels = coldOf(detail)
        let high = siteRound(headline.noSchool * 100) >= 50
        let bus = feels == nil ? atSeven : nil
        let seven = atWall(headline.day, 7 * 60, zones.school).flatMap { try? ChanceWords.clock($0, zones) }
        return ChanceDetails(
            badge: high ? AppWords.highChance : nil,
            cold: cold(detail),
            busHour: bus.flatMap { found in seven.map { OutsideLines.busHour(found.degrees, seven: $0, snows: DayWeatherLines.snows(detail)) } },
            countdown: night.flatMap { countdown($0, now: now) },
            moved: moved.map { ShownText($0) },
            night: night.flatMap { try? nightOf($0, now: now, zones) },
            rows: rows(detail, why, night: night, day: headline.day, zones),
            why: why.flatMap { sum in
                try? whyPage(sum, detail, headline: headline, night: night, cold: feels, bus: sum.rows.contains { $0.saysFeels } ? nil : bus?.degrees, school: school, district: district, zones, now: now, notPosted: notPosted)
            },
            nextChange: earlier(nextChange(detail, why, night: night, day: headline.day, zones, now: now), bus?.until)
        )
    }

    /// How cold it feels at the bus stop, where the chance's sum states it.
    static func cold(_ detail: ForecastDetail) -> ChanceDetails.Cold? {
        return coldOf(detail).map { feels in
            ChanceDetails.Cold(
                value: degrees(feels.value),
                title: ShownText(feels.title),
                spoken: ShownText(ChanceWords.degreesSaid(feels.value))
            )
        }
    }

    /// "12°", "−8°": the drawing's degrees, with the site's minus.
    static func degrees(_ value: Int) -> ShownText {
        return ShownText("\(value < 0 ? ChanceWords.minus : "")\(abs(value))\(AppWords.degree.drawnString)")
    }

    /// The feel the sum states, and the site's title for it.
    private static func coldOf(_ detail: ForecastDetail) -> (value: Int, title: String)? {
        for part in detail.why?.reasons ?? [] {
            if case .windChill(let feels) = part.reason, let value = feels {
                return (value, ChanceWords.windChill)
            }
            if case .cold(let feels) = part.reason {
                return (feels, ChanceWords.coldAtStop)
            }
        }
        return nil
    }

    // The night ---------------------------------------------------------------------------

    /// How much the night's least total grows in each hour.
    private static func growth(_ night: NightSnow) -> [Double] {
        var before = 0.0
        return night.least.map { total in
            let grown = total - before
            before = total
            return grown
        }
    }

    /// When the snow starts: the start of the first hour in which the least total grows.
    private static func snowStart(_ night: NightSnow) -> Int64? {
        guard let first = growth(night).firstIndex(where: { $0 > 0 }) else {
            return nil
        }
        return night.start + Int64(first) * hourMs
    }

    private static func countdown(_ night: NightSnow, now: Int64) -> ChanceDetails.Countdown? {
        guard let start = snowStart(night), let left = ChanceWords.until(start, now: now) else {
            return nil
        }
        return ChanceDetails.Countdown(lead: ShownText(AppWords.snowForecastIn.drawnString + AppWords.space.drawnString), time: ShownText(left))
    }

    /// Where an instant stands on a chart from `from`, at 0, to the night's end, at 1.
    private static func place(_ at: Int64, _ night: NightSnow, from: Int64) -> Double {
        return min(1, max(0, Double(at - from) / Double(night.end - from)))
    }

    /// The hours with new snow that are not over at `from`, where the chart begins.
    private static func bars(_ night: NightSnow, from: Int64) -> [ChanceDetails.Bar] {
        let grown = growth(night)
        let most = grown.max() ?? 0
        var bars: [ChanceDetails.Bar] = []
        for (hour, amount) in grown.enumerated() where amount > 0 {
            let start = night.start + Int64(hour) * hourMs
            if start + hourMs > from {
                bars.append(ChanceDetails.Bar(
                    from: place(start, night, from: from), to: place(start + hourMs, night, from: from), height: amount / most
                ))
            }
        }
        return bars
    }

    /// An hour under a chart that begins at `from`: "1 AM".
    private static func mark(_ at: Int64, _ night: NightSnow, from: Int64, _ zones: ChanceZones) throws -> ChanceDetails.Mark {
        return try ChanceDetails.Mark(label: ShownText(ChanceWords.clock(at, zones)), place: place(at, night, from: from))
    }

    private static func nightOf(_ night: NightSnow, now: Int64, _ zones: ChanceZones) throws -> ChanceDetails.Night {
        var snow: ChanceDetails.Mark?
        if let start = snowStart(night), start > now {
            snow = try mark(start, night, from: now, zones)
        }
        return try ChanceDetails.Night(
            now: ShownText(ChanceWords.minuteTime(now, zones)),
            snow: snow,
            end: ShownText(ChanceWords.clock(night.end, zones)),
            bars: bars(night, from: now),
            spoken: ShownText(ChanceWords.nightSummary(night, zones))
        )
    }

    // The card beside a status --------------------------------------------------------------

    /// What a chance beside a posted status draws: its details, for the Why page, and what its card
    /// says of them.
    struct Beside {
        let details: ChanceDetails
        let reason: ShownText?
        let night: ChanceDetails.CardNight?
    }

    /// The same for the headline's day; nil where the file holds no forecast for it.
    static func beside(
        _ headline: ChanceHeadline, zone: String, input: MySchoolInput, notPosted: Bool, past: ChanceWords.PastSource = ChanceWords.PastSource.unread
    ) -> Beside? {
        guard let file = input.predictions, let found = detail(headline.day, zone: zone, input: input, file: file) else {
            return nil
        }
        let whole = details(headline, found, zone: zone, input: input, notPosted: notPosted, past: past)
        var night: ChanceDetails.CardNight?
        if whole.night != nil, let shown = found.night {
            night = (try? cardNight(shown, now: input.now, ChanceZones(school: zone, viewer: input.viewerZone))).flatMap { $0 }
        }
        // The district's word that school is on is the reason, whatever moved the chance more, as the
        // site's headline of the day has it (copy-chance.ts `saidOpen`), and beside a night that shows too.
        let saidOn = whole.rows.first { $0.icon == ChanceDetails.Icon.saidOpen }.map { $0.title }
        return Beside(details: whole, reason: saidOn ?? (night == nil ? reason(whole.rows, found) : AppWords.snowForecastOvernight), night: night)
    }

    /// The card's night: it begins two hours before the snow does, or now where that is later, so
    /// the bars fill the card. Under it stand the hour the snow starts, the hour halfway from there
    /// to the end, and the end. Nil where no hour ahead has new snow.
    static func cardNight(_ night: NightSnow, now: Int64, _ zones: ChanceZones) throws -> ChanceDetails.CardNight? {
        guard let start = snowStart(night) else {
            return nil
        }
        let from = max(now, start - 2 * hourMs)
        let ahead = bars(night, from: from)
        if ahead.isEmpty {
            return nil
        }
        // The first whole hour of the snow that is still ahead.
        let gone = max(0, floorDivide(now - night.start + hourMs - 1, hourMs))
        let first = max(start, night.start + gone * hourMs)
        let hours = (night.end - first) / hourMs
        return try ChanceDetails.CardNight(
            snow: start > now ? mark(start, night, from: from, zones) : nil,
            middle: hours >= 4 ? mark(first + hours / 2 * hourMs, night, from: from, zones) : nil,
            end: ShownText(ChanceWords.clock(night.end, zones)),
            bars: ahead,
            spoken: ShownText(ChanceWords.nightSummary(night, zones))
        )
    }

    /// The card's one reason where no night shows: the first of the details' rows, its amount after
    /// it ("Snow 1 to 2 in"), an alert by its name alone, or with "Over" where it is ("Winter
    /// advisory · Over"). A row that gives no reason is passed over: the snow or the ice with no
    /// amount to say, and a forecast of no snow.
    private static func reason(_ rows: [ChanceDetails.Row], _ detail: ForecastDetail) -> ShownText? {
        let bare = [ShownText(ChanceWords.snow), ShownText(ChanceWords.partIce)]
        let noSnow = detail.why?.read?.snow == 0
        let giving = rows.first { row in
            !(row.value == nil && (bare.contains(row.title) || (noSnow && row.icon == ChanceDetails.Icon.snow)))
        }
        guard let row = giving else {
            return nil
        }
        switch row.icon {
        case .snow, .ice:
            // The card's one line has no room for "overnight", and its amount says how heavy.
            let title = isSnow(row.title) ? ChanceWords.snow : row.title.drawnString
            return row.value.map { ShownText(title + AppWords.space.drawnString + $0.drawnString) } ?? row.title
        case .alert:
            return row.value == AppWords.over ? AppFormat.oneLine([row.title, AppWords.over]) : row.title
        case .calm, .saidOpen:
            return row.title
        }
    }

    /// The heaviest hours, "2 to 5 AM", or nil.
    private static func heaviest(_ night: NightSnow) -> (from: Int64, to: Int64)? {
        guard let first = night.heavyFirst, let last = night.heavyLast else {
            return nil
        }
        return (night.start + Int64(first) * hourMs, night.start + Int64(last) * hourMs)
    }

    // The rows ----------------------------------------------------------------------------

    private static func row(_ icon: ChanceDetails.Icon, _ title: String, _ line: String? = nil, _ value: String? = nil) -> ChanceDetails.Row {
        return ChanceDetails.Row(icon: icon, title: ShownText(title), line: line.map { ShownText($0) }, value: value.map { ShownText($0) })
    }

    /// The least snow by the bus hour that is heavy, in inches: at every public school of the district.
    private static let heavyFrom = 4.0

    /// "Snow", or "Heavy snow overnight".
    private static func snowTitle(_ night: NightSnow) -> String {
        return night.low >= heavyFrom ? AppWords.heavySnowOvernight.drawnString : ChanceWords.snow
    }

    /// Whether a row's title is the snow's own, in either form, and not that of a line of the chance.
    static func isSnow(_ title: ShownText) -> Bool {
        return title == ShownText(ChanceWords.snow) || title == AppWords.heavySnowOvernight
    }

    /// The snow, the ice, the day's alert (or that there is none), and that school was said to be on.
    private static func rows(_ detail: ForecastDetail, _ why: PlainWhy?, night: NightSnow?, day: String, _ zones: ChanceZones) -> [ChanceDetails.Row] {
        var rows: [ChanceDetails.Row] = []
        if let shown = night {
            let heavy = heaviest(shown).flatMap { try? ChanceWords.heaviestKey($0.from, $0.to, zones) }
            if let amount = try? ChanceWords.endKey(shown.low, shown.high, shown.end, zones) {
                rows.append(row(.snow, snowTitle(shown), heavy, amount))
            }
        }
        guard let sum = why, let whole = detail.why else {
            return rows
        }
        for part in sum.rows {
            if part.key == "snow", night == nil {
                rows.append(row(.snow, part.title))
            } else if part.key == "ice" {
                rows.append(row(.ice, part.title))
            }
        }
        // A day whose lines are said one by one: the amount beside the line's title.
        for (at, part) in whole.reasons.enumerated() {
            guard sum.rows.contains(where: { $0.key == "line-\(at)-\(part.reason.kind)" }) else {
                continue
            }
            if case .snowTotal(let low, let high, let overnight, _, let dated) = part.reason, night == nil {
                rows.append(row(.snow, ChanceWords.snow, nil, amount(low, high, dated: dated && !overnight, day, zones)))
            } else if case .ice(let inches, let dated) = part.reason {
                rows.append(row(.ice, ChanceWords.lineTitle(part.reason), nil, amount(inches, inches, dated: dated, day, zones)))
            }
        }
        if let alert = dayAlert(whole.base) {
            let state = whole.alertOver ? AppWords.over : AppWords.active
            rows.append(row(.alert, ChanceWords.capital(alert.name), ChanceWords.weatherService, state.drawnString))
        } else if let start = sum.rows.first, ChanceSum.namedAlert(whole.base) == nil {
            rows.append(row(.calm, start.title))
        }
        if let open = sum.rows.first(where: { $0.key == "said-open" }) {
            rows.append(row(.saidOpen, open.title))
        }
        return rows
    }

    /// "3 to 5 in by 1 PM", or "3 to 5 in" where the file gives the forecast no time.
    private static func amount(_ low: Double?, _ high: Double?, dated: Bool, _ day: String, _ zones: ChanceZones) -> String? {
        guard let least = low, let most = high, most > 0 else {
            return nil
        }
        if dated, let end = try? ChanceWords.windowEnd(day), let said = try? ChanceWords.endKey(least, most, end, zones) {
            return said
        }
        return ChanceWords.inches(least, most)
    }

    /// The alert the site says is out for the day, or was and is over (`alertOver`): not where the
    /// chance is counted over other days than the day's own, whose sentence claims no alert today.
    private static func dayAlert(_ base: ChanceBase) -> NamedAlert? {
        switch base.kind {
        case .stormClass, .stateRecord, .stateLevel, .afterHigh:
            return ChanceSum.namedAlert(base)
        case .alert, .similarDays, .pooled:
            return base.borrowed ? nil : ChanceSum.namedAlert(base)
        case .coldStart:
            // The cold warning alone: the file does not say whether a stronger alert beside it is over.
            return NamedAlert(DayWeather.cold)
        case .dayAfter, .daysOff:
            return nil
        }
    }

    // The Why page --------------------------------------------------------------------------

    private static func whyPage(
        _ sum: PlainWhy, _ detail: ForecastDetail, headline: ChanceHeadline, night: NightSnow?, cold: (value: Int, title: String)?, bus: Int?,
        school: ShownText?, district: ShownText?, _ zones: ChanceZones, now: Int64, notPosted: Bool
    ) throws -> ChanceDetails.Why {
        let weekday = try SiteFormat.weekday(headline.day)
        var alert: ChanceDetails.Alert?
        // An alert that is over has no card: the card says that one is out.
        if let whole = detail.why, !whole.alertOver, let named = dayAlert(whole.base) {
            alert = ChanceDetails.Alert(
                title: ShownText(ChanceWords.capital(named.name)),
                line: ShownText(ChanceWords.weatherService),
                counts: ShownText(AppWords.countsToward.drawnString + AppWords.space.drawnString + weekday.drawnString
                    + AppWords.possessive.drawnString + AppWords.space.drawnString + sum.totalNumber)
            )
        }
        let reason = sum.headline.map { parted($0) }
        return ChanceDetails.Why(
            link: ShownText(sum.title),
            title: ShownText(sum.title + AppWords.question.drawnString),
            school: school,
            day: weekday,
            back: ShownText(ChanceWords.back),
            alert: alert,
            sentence: reason.map { ShownText($0.first) },
            rest: reason?.rest.map { ShownText($0) },
            moments: try moments(headline.day, weekday, night: night, cold: cold, bus: bus, district: district, zones, now: now, notPosted: notPosted),
            parts: sum.rows.map { row in
                // The district's own row says too why it is worth more in one place than in another; and that alone where the
                // page has its counts already.
                let line = [row.text, row.key == "history" ? HabitWords.counts : ""].filter { !$0.isEmpty }.joined(separator: AppWords.space.drawnString)
                return ChanceDetails.Part(
                    title: ShownText(row.title),
                    line: line.isEmpty ? nil : ShownText(line),
                    value: ShownText(row.number),
                    pieces: row.parts.map { ChanceDetails.Piece(title: ShownText($0.label), value: ShownText(ChanceWords.points($0.points))) },
                    lowers: row.points < 0
                )
            },
            total: ChanceDetails.Part(
                title: ShownText(sum.totalLabel), line: sum.still.map { ShownText($0) }, value: ShownText(sum.totalNumber), pieces: [], lowers: false
            )
        )
    }

    /// The first sentence of a reason, and all after it. The site's sentences end in a full stop, a space and a capital.
    static func parted(_ reason: String) -> (first: String, rest: String?) {
        let letters = Array(reason)
        for at in letters.indices.dropLast(2) where letters[at] == "." && letters[at + 1] == " " && letters[at + 2].isUppercase {
            return (String(letters[...at]), String(letters[(at + 2)...]))
        }
        return (reason, nil)
    }

    private static func moments(
        _ day: String, _ weekday: ShownText, night: NightSnow?, cold: (value: Int, title: String)?, bus: Int?,
        district: ShownText?, _ zones: ChanceZones, now: Int64, notPosted: Bool
    ) throws -> [ChanceDetails.Moment] {
        var found: [ChanceDetails.Moment] = []
        func add(_ kind: ChanceDetails.MomentKind, _ title: String, _ line: String?, _ value: String?, more: ShownText? = nil) {
            found.append(ChanceDetails.Moment(
                kind: kind, title: ShownText(title), line: line.map { ShownText($0) }, value: value.map { ShownText($0) }, more: more
            ))
        }
        if let shown = night {
            add(ChanceDetails.MomentKind.present, try ChanceWords.now + AppWords.dayComma.drawnString + ChanceWords.minuteTime(now, zones), nil, nil)
            if let start = snowStart(shown), let left = try ChanceWords.countdown(start, now: now, zones) {
                add(.ahead, AppWords.snowForecastToStart.drawnString, ChanceWords.capital(left), try ChanceWords.clock(start, zones))
            }
            let amount = try ChanceWords.endKey(shown.low, shown.high, shown.end, zones)
            if let heavy = heaviest(shown) {
                add(.ahead, ChanceWords.heaviestSnow, amount, try ChanceWords.hourSpan(heavy.from, heavy.to, zones))
            } else {
                add(.ahead, snowTitle(shown), nil, amount)
            }
        }
        if let feels = cold, let seven = atWall(day, 7 * 60, zones.school) {
            add(.ahead, feels.title, ChanceWords.degreesSaid(feels.value), try ChanceWords.clock(seven, zones))
        } else if let degrees = bus, let seven = atWall(day, 7 * 60, zones.school) {
            add(.ahead, AppWords.busHour.drawnString, AppFormat.oneAfterOther([ChanceDetailLines.degrees(degrees), AppWords.atTheBusStop]).drawnString,
                try ChanceWords.clock(seven, zones), more: AppWords.busHourIsSeven)
        }
        if notPosted {
            add(.call, weekday.drawnString + AppWords.possessive.drawnString + AppWords.space.drawnString + AppWords.call.drawnString,
                district?.drawnString, AppWords.notPostedYet.drawnString)
        }
        return found
    }

    // When they change -----------------------------------------------------------------------

    /// The first moment after `now` at which a word of the details, or whether the night's chart
    /// shows, is not what it is now, for the same file.
    private static func nextChange(_ detail: ForecastDetail, _ why: PlainWhy?, night: NightSnow?, day: String, _ zones: ChanceZones, now: Int64) -> Int64? {
        var turns: [Int64] = []
        if let shown = night {
            turns += [floorDivide(now, minuteMs) * minuteMs + minuteMs, nightUntil(shown)]
        }
        let today = localDay(now, zones.school)
        if detail.previous != nil, let midnight = today.flatMap({ atWall($0, 24 * 60, zones.school) }) {
            // "at 5 PM" is "last night" from midnight on.
            turns.append(midnight)
        }
        if why != nil {
            // The sentences name the day of a time a day off or more, and drop it a moment after.
            if let end = try? ChanceWords.windowEnd(day) {
                turns.append(end - dayMs + 1)
            }
            if let seven = atWall(day, 7 * 60, zones.school) {
                turns.append(seven - dayMs + 1)
            }
            let reasons = detail.why?.reasons ?? []
            if let late = detail.why?.alertFrom, !reasons.contains(where: { $0.reason.kind == "said_open" }) {
                // (Where the district said school is on, the page says that and not the alert's start.)
                // "Starts at 10 AM on Tuesday": the weekday goes at the midnight its day begins and
                // comes back at the one it ends, and from its own minute the alert "started".
                turns += [atWall(day, 0, zones.school), late.at, atWall(day, 24 * 60, zones.school)].compactMap { $0 }
            }
            for part in reasons {
                switch part.reason {
                case .timing(_, let end), .snowHours(_, let end):
                    turns.append(end - dayMs + 1)
                case .snowStops(let at):
                    // "The snow ends by 6 AM", then "The snow stopped at 6 AM".
                    turns.append(at)
                case .sun:
                    // The sun is ahead until 3 PM of its day, and "today" until midnight.
                    turns += today.map { [atWall($0, 15 * 60, zones.school), atWall($0, 24 * 60, zones.school)].compactMap { $0 } } ?? []
                case .snowTotal, .record, .neighbors, .windChill, .cold, .icyRoads, .ice, .saidOpen, .trial:
                    break
                }
            }
        }
        return turns.filter { $0 > now }.min()
    }
}
