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
// - The cold is the wind chill the chance's own sum states, never a temperature: the site
//   gives none.
// - The approved drawing's "Nights like this" waits: the site says it from its standing file,
//   which the app does not read.
//
// Not public: no code outside SnowlightCore can name this table.

enum ChanceDetailLines {
    /// The details of the headline's day; nil where the file holds no forecast for it. `notPosted`
    /// is whether the day is known to have no row yet (MySchoolModel's `posting`): the Why page says
    /// it in the very cases My School does.
    static func details(_ headline: ChanceHeadline, zone: String, input: MySchoolInput, notPosted: Bool) -> ChanceDetails? {
        guard let file = input.predictions, let detail = forecastDetail(
            district: input.record.district?.index,
            school: input.record.district == nil ? input.record.index : nil,
            day: headline.day,
            zone: zone,
            file: file
        ) else {
            return nil
        }
        // The school's district, named whole as the header names it; a school with none, itself.
        let named = SchoolLines.schoolName(input.record)?.name
        let who = input.record.district == nil ? named : SchoolLines.districtName(input.record)
        return details(
            headline, detail, school: named, district: who, zones: ChanceZones(school: zone, viewer: input.viewerZone),
            now: input.now, notPosted: notPosted
        )
    }

    /// The same from a forecast already read. `school` is the school's name and `district` its
    /// district's, or its own where it has none; with no `district` to name, there is no why.
    /// `notPosted`: a live closings file of the school's own directory has no row for the day, so its
    /// call can be said not to be posted yet.
    static func details(
        _ headline: ChanceHeadline, _ detail: ForecastDetail, school: ShownText?, district: ShownText?, zones: ChanceZones, now: Int64, notPosted: Bool
    ) -> ChanceDetails {
        let night = detail.night.flatMap { nightShows($0, now: now) ? $0 : nil }
        var why: PlainWhy?
        if let name = district {
            why = ChanceSum.why(chance: headline.noSchool, ChanceWords.LineContext(
                detail: detail, day: headline.day, district: name.drawnString, now: now, zones: zones, night: night != nil
            ))
        }
        let cold = coldOf(detail)
        let high = siteRound(headline.noSchool * 100) >= 50
        return ChanceDetails(
            badge: high ? AppWords.highChance : nil,
            cold: cold.map { feels in
                ChanceDetails.Cold(
                    value: degrees(feels.value),
                    title: ShownText(feels.title),
                    spoken: ShownText(ChanceWords.degreesSaid(feels.value))
                )
            },
            countdown: night.flatMap { countdown($0, now: now) },
            moved: detail.previous.flatMap { run in
                (try? ChanceWords.moved(run, current: headline.noSchool, now: now, zones)).flatMap { $0 }.map { ShownText($0) }
            },
            night: night.flatMap { try? nightOf($0, now: now, zones) },
            rows: rows(detail, why, night: night, day: headline.day, zones),
            why: why.flatMap { sum in
                try? whyPage(sum, detail, headline: headline, night: night, cold: cold, school: school, district: district, zones, now: now, notPosted: notPosted)
            },
            nextChange: nextChange(detail, why, night: night, day: headline.day, zones, now: now)
        )
    }

    /// "12°", "−8°": the drawing's degrees, with the site's minus.
    private static func degrees(_ value: Int) -> ShownText {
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

    private static func nightOf(_ night: NightSnow, now: Int64, _ zones: ChanceZones) throws -> ChanceDetails.Night {
        let length = Double(night.end - now)
        let place: (Int64) -> Double = { at in
            min(1, max(0, Double(at - now) / length))
        }
        let grown = growth(night)
        let most = grown.max() ?? 0
        var bars: [ChanceDetails.Bar] = []
        for (hour, amount) in grown.enumerated() where amount > 0 {
            let from = night.start + Int64(hour) * hourMs
            if from + hourMs > now {
                bars.append(ChanceDetails.Bar(from: place(from), to: place(from + hourMs), height: amount / most))
            }
        }
        var snow: ChanceDetails.Mark?
        if let start = snowStart(night), start > now {
            snow = try ChanceDetails.Mark(label: ShownText(ChanceWords.clock(start, zones)), place: place(start))
        }
        return try ChanceDetails.Night(
            now: ShownText(ChanceWords.minuteTime(now, zones)),
            snow: snow,
            end: ShownText(ChanceWords.clock(night.end, zones)),
            bars: bars,
            spoken: ShownText(ChanceWords.nightSummary(night, zones))
        )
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

    /// The snow, the ice, the day's alert (or that there is none), and that school was said to be on.
    private static func rows(_ detail: ForecastDetail, _ why: PlainWhy?, night: NightSnow?, day: String, _ zones: ChanceZones) -> [ChanceDetails.Row] {
        var rows: [ChanceDetails.Row] = []
        if let shown = night {
            let heavy = heaviest(shown).flatMap { try? ChanceWords.heaviestKey($0.from, $0.to, zones) }
            if let amount = try? ChanceWords.endKey(shown.low, shown.high, shown.end, zones) {
                rows.append(row(.snow, ChanceWords.snow, heavy, amount))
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
        case .stormClass, .stateRecord:
            return ChanceSum.namedAlert(base)
        case .alert, .similarDays, .pooled:
            return base.borrowed ? nil : ChanceSum.namedAlert(base)
        case .dayAfter:
            return nil
        }
    }

    // The Why page --------------------------------------------------------------------------

    private static func whyPage(
        _ sum: PlainWhy, _ detail: ForecastDetail, headline: ChanceHeadline, night: NightSnow?, cold: (value: Int, title: String)?,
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
        return ChanceDetails.Why(
            link: ShownText(sum.title),
            title: ShownText(sum.title + AppWords.question.drawnString),
            school: school,
            day: weekday,
            back: ShownText(ChanceWords.back),
            alert: alert,
            sentence: sum.headline.map { ShownText($0) },
            moments: try moments(headline.day, weekday, night: night, cold: cold, district: district, zones, now: now, notPosted: notPosted),
            parts: sum.rows.map { row in
                ChanceDetails.Part(
                    title: ShownText(row.title),
                    line: row.text.isEmpty ? nil : ShownText(row.text),
                    value: ShownText(row.number),
                    pieces: row.parts.map { ChanceDetails.Piece(title: ShownText($0.label), value: ShownText(ChanceWords.points($0.points))) },
                    lowers: row.points < 0
                )
            },
            total: ChanceDetails.Part(
                title: ShownText(sum.totalLabel), line: nil, value: ShownText(sum.totalNumber), pieces: [], lowers: false
            ),
            still: sum.still.map { ShownText($0) }
        )
    }

    private static func moments(
        _ day: String, _ weekday: ShownText, night: NightSnow?, cold: (value: Int, title: String)?,
        district: ShownText?, _ zones: ChanceZones, now: Int64, notPosted: Bool
    ) throws -> [ChanceDetails.Moment] {
        var found: [ChanceDetails.Moment] = []
        func add(_ kind: ChanceDetails.MomentKind, _ title: String, _ line: String?, _ value: String?) {
            found.append(ChanceDetails.Moment(
                kind: kind, title: ShownText(title), line: line.map { ShownText($0) }, value: value.map { ShownText($0) }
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
                add(.ahead, ChanceWords.snow, nil, amount)
            }
        }
        if let feels = cold, let seven = atWall(day, 7 * 60, zones.school) {
            add(.ahead, feels.title, ChanceWords.degreesSaid(feels.value), try ChanceWords.clock(seven, zones))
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
