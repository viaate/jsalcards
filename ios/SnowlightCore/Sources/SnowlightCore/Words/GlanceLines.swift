// The words of a widget's faces (Screens/Glance.swift), the app's own and the site's, joined: short, since a Lock
// Screen has room for some twenty letters a line, and each with its shorter forms after it.
//
// Not public: no code outside SnowlightCore can name this table.

enum GlanceLines {
    // The faces --------------------------------------------------------------------------------

    /// "41% tomorrow", "Chance of no school", the school.
    static func chance(_ chance: MySchoolModel.Chance, today: String, school: HomeSchool, name: ShownText?, made: Int64) -> Glance? {
        guard let tag = tag(chance.day), let day = try? AppFormat.dayLine(chance.day), let weekday = try? SiteFormat.weekday(chance.day) else {
            return nil
        }
        let when = chance.day == today ? AppWords.today : chance.day == siteNextDay(today) ? AppWords.tomorrow : weekday
        let number = joined(chance.number, chance.percent)
        return Glance(
            kind: .chance(chance.fraction),
            round: Glance.Round(ring: min(chance.fraction, mostOfAChance), word: number, tag: tag),
            lines: Glance.Lines(first: [spaced(number, when)], second: [SiteWords.chanceNoSchool], third: third(name, chance.day)),
            spoken: spoken([spaced(percent(chance.number), lowered(chance.meaning)), name]),
            school: name, day: day, made: made, opens: school,
            night: NightLines.chance(chance, fraction: min(chance.fraction, mostOfAChance), when: when)
        )
    }

    /// "Closed today", "Posted 5:42 AM", the school; the other statuses in the same way. With a chance for the day after
    /// (`next`), "Tomorrow 41%" stands in the second line, but not in the place of when a late start begins.
    static func posted(
        _ row: StatusRow, day: String, which: PostedDay, school: HomeSchool, name: ShownText?, made: Int64?, isOld: Bool, viewer: String?, now: Int64,
        around: NightPosted? = nil, next: MySchoolModel.Chance? = nil
    ) -> Glance? {
        guard let tag = tag(day), let dayLine = try? AppFormat.dayLine(day) else {
            return nil
        }
        let key = statusKey(row.status)
        let words = SiteWords.statusLine(row.status)
        let short = shortStatus(key)
        let isClosed = key == .closed
        let line = which == .today ? words.today : words.tomorrow
        var second: [ShownText] = []
        var secondSpoken: ShownText?
        var firsts = [line, spaced(short, which == .today ? AppWords.today : AppWords.tomorrow)] + (isClosed ? [] : [spaced(short, dayName(tag))])
        if isOld {
            second = made.map { stamped(SiteWords.liveUpdated, $0, viewer: viewer, now: now) } ?? []
        } else if let when = starts(row) {
            second = [ShownText([capital(which).drawnString, when.drawnString].joined(separator: AppWords.dayComma.drawnString))]
            // The day stands in the second line, so the first is the status alone, whole: "Early tomorrow" would say another
            // thing, and the day twice would leave the sign no room.
            firsts = [words.on]
        } else if let coming = next {
            second = [spaced(capital(.tomorrow), joined(coming.number, coming.percent))]
            secondSpoken = spaced(percent(coming.number), lowered(SiteWords.chanceNoSchool), AppWords.tomorrow)
        } else if let at = row.announcedAt {
            second = stamped(SiteWords.detailPosted, at, viewer: viewer, now: now)
        }
        if second.isEmpty {
            second = [dayLine] + [try? SiteFormat.day(day)].compactMap { $0 }
        }
        return Glance(
            kind: .posted(key, isOld: isOld),
            round: Glance.Round(ring: isClosed && !isOld ? 1 : nil, word: short, tag: tag),
            lines: Glance.Lines(first: firsts, second: second, third: third(name, day)),
            spoken: spoken([firsts.first, secondSpoken ?? second.first, name]),
            school: name, day: dayLine, made: made, opens: school,
            night: NightLines.posted(
                key, word: short, when: which == .today ? AppWords.today : AppWords.tomorrow, time: nightTime(row),
                posted: isOld ? made.flatMap { stamped(SiteWords.liveUpdated, $0, viewer: viewer, now: now).first } : row.announcedAt.flatMap { stamped(SiteWords.detailPosted, $0, viewer: viewer, now: now).first },
                isOld: isOld, count: isClosed && !isOld ? NightLines.count(around) : nil
            )
        )
    }

    /// "Nothing posted today", which My School says too over tomorrow's chance.
    static let nothingToday = spaced(AppWords.nothingPostedShort, AppWords.today)

    /// "Nothing posted today", "Updated 8:10 AM", the school.
    static func nothing(day: String, which: PostedDay, school: HomeSchool, name: ShownText?, made: Int64, viewer: String?, now: Int64) -> Glance? {
        guard let tag = tag(day), let dayLine = try? AppFormat.dayLine(day) else {
            return nil
        }
        let when = which == .today ? AppWords.today : AppWords.tomorrow
        let line = spaced(AppWords.nothingPostedShort, when)
        let updated = stamped(SiteWords.liveUpdated, made, viewer: viewer, now: now)
        guard !updated.isEmpty else {
            // With no time to say, it is not said.
            return nil
        }
        return Glance(
            kind: .nothing, round: Glance.Round(ring: nil, word: nil, tag: tag),
            lines: Glance.Lines(first: [line, spaced(AppWords.nothingPostedShort, dayName(tag))], second: updated, third: third(name, day)),
            spoken: spoken([line, updated.first, name]), school: name, day: dayLine, made: made, opens: school,
            night: NightLines.nothing(when)
        )
    }

    /// "No school today", "Next chance Sunday", the school: every Saturday and Sunday, in a break too. On the other days of a
    /// break, which are no school's own, the site's "Most schools" stands in it: "Most schools off Tue", "Next chance Sun, Jan 3".
    static func off(day: String, which: PostedDay, next: NextChance?, school: HomeSchool, name: ShownText?) -> Glance? {
        guard let tag = tag(day), let dayLine = try? AppFormat.dayLine(day), let short = try? SiteFormat.day(day) else {
            return nil
        }
        let isWeekend = isNoSchoolWeekend(day)
        let line = isWeekend
            ? spaced(AppWords.noSchool, which == .today ? AppWords.today : AppWords.tomorrow)
            : spaced(AppWords.mostSchoolsOff, ShownText(String(short.drawnString.prefix(3))))
        var second = [dayLine, short]
        if let coming = next, let when = coming.after == nil && isWeekend ? try? SiteFormat.weekday(coming.shows) : try? SiteFormat.day(coming.shows) {
            second = [spaced(AppWords.nextChance, when)]
        }
        guard let night = NightLines.off(day: day, isWeekend: isWeekend) else {
            return nil
        }
        return Glance(
            kind: .off, round: Glance.Round(ring: nil, word: nil, tag: tag),
            lines: Glance.Lines(first: [line], second: second, third: third(name, day)),
            spoken: spoken([line, second.first, name]), school: name, day: dayLine, made: nil, opens: school, night: night
        )
    }

    /// "No update", "since 6:12 PM", the school; "Offline" for the first where the phone is.
    static func old(school: HomeSchool?, name: ShownText?, since: Int64?, viewer: String?, now: Int64, isOffline: Bool) -> Glance {
        let line = isOffline ? SiteWords.liveOffline : AppWords.noUpdate
        let times = since.map { stamped(AppWords.since, $0, viewer: viewer, now: now) } ?? []
        let second = times.isEmpty ? [AppWords.tapToOpen] : times
        return Glance(
            kind: .old, round: Glance.Round(ring: nil, word: nil, tag: AppWords.noData),
            lines: Glance.Lines(first: [line], second: second, third: [name].compactMap { $0 } + [AppWords.yourSchool]),
            spoken: spoken([line, second.first, name]), school: name, day: nil, made: since, opens: school,
            night: NightLines.old(since: times.first, isOffline: isOffline)
        )
    }

    /// "Pick a school", "in Snowlight".
    static var pick: Glance {
        return Glance(
            kind: .pick, round: Glance.Round(ring: nil, word: nil, tag: AppWords.pick),
            lines: Glance.Lines(first: [AppWords.pickASchool], second: [AppWords.inSnowlight], third: []),
            spoken: spaced(AppWords.pickASchool, AppWords.inSnowlight), school: nil, day: nil, made: nil, opens: nil, night: NightLines.pick
        )
    }

    static var loading: Glance {
        return Glance(
            kind: .loading, round: Glance.Round(ring: nil, word: nil, tag: AppWords.loading),
            lines: Glance.Lines(first: [SiteWords.appName], second: [SiteWords.chanceNoSchool], third: [AppWords.yourSchool]),
            spoken: AppWords.loading, school: nil, day: nil, made: nil, opens: nil, night: NightLines.loading
        )
    }

    // The parts --------------------------------------------------------------------------------

    /// "TUE".
    private static func tag(_ day: String) -> ShownText? {
        return (try? SiteFormat.day(day)).map { ShownText($0.drawnString.prefix(3).uppercased()) }
    }

    /// "Tue", of its tag.
    private static func dayName(_ tag: ShownText) -> ShownText {
        return ShownText(tag.drawnString.prefix(1) + tag.drawnString.dropFirst().lowercased())
    }

    /// The school, or where its name is too long for the line, the date: a name is not cut.
    private static func third(_ name: ShownText?, _ day: String) -> [ShownText] {
        return [name, try? SiteFormat.day(day)].compactMap { $0 }
    }

    private static func capital(_ which: PostedDay) -> ShownText {
        let word = (which == .today ? AppWords.today : AppWords.tomorrow).drawnString
        return ShownText(word.prefix(1).uppercased() + word.dropFirst())
    }

    private static func lowered(_ words: ShownText) -> ShownText {
        return ShownText(words.drawnString.prefix(1).lowercased() + words.drawnString.dropFirst())
    }

    /// The status in one word, for the round face and the shorter line: "Closed", "Delayed", "Remote", "Early".
    private static func shortStatus(_ status: StatusKey) -> ShownText {
        switch status {
        case .closed:
            return SiteWords.status(.closed)
        case .delayed:
            return capitalized(AppWords.delayed)
        case .remote:
            return capitalized(SeasonWords.remote)
        case .earlyDismissal:
            return AppWords.early
        }
    }

    private static func capitalized(_ word: ShownText) -> ShownText {
        return ShownText(word.drawnString.prefix(1).uppercased() + word.drawnString.dropFirst())
    }

    /// When a late start begins or an early day ends, "10:00 AM", else by how much, in the site's words, "2-hour delay";
    /// nil where the row says neither.
    private static func starts(_ row: StatusRow) -> ShownText? {
        guard row.status == .delayed || row.status == .earlyDismissal else {
            return nil
        }
        if let minute = row.clockMinute {
            return try? SiteFormat.clock(Double(minute))
        }
        let shift = row.shiftMinutes.map { Double($0) }
        return row.status == .delayed ? (try? SiteFormat.delay(shift: shift, clock: nil)) ?? nil : (try? SiteFormat.dismissal(shift: shift, clock: nil)) ?? nil
    }

    /// "Starts at 10:00 AM", "Dismissal at 12:30 PM", else by how much, in the site's words; nil where the row says neither.
    private static func nightTime(_ row: StatusRow) -> ShownText? {
        let clock = row.clockMinute.map { Double($0) }
        let shift = clock == nil ? row.shiftMinutes.map { Double($0) } : nil
        switch row.status {
        case .delayed:
            return (try? SiteFormat.delay(shift: shift, clock: clock)) ?? nil
        case .earlyDismissal:
            return (try? SiteFormat.dismissal(shift: shift, clock: clock)) ?? nil
        case .closed, .remote:
            return nil
        }
    }

    /// A word and a time on the viewer's clock: "Posted 5:42 AM"; of another day, that day's short name in it, "Posted Mon
    /// 8:30 PM", or its date where that name would not say which. Empty where the clock cannot tell it.
    static func stamped(_ word: ShownText, _ at: Int64, viewer: String?, now: Int64) -> [ShownText] {
        guard let zone = viewer, let time = try? SiteFormat.time(at, zone: zone), let day = localDay(at, zone), let today = localDay(now, zone) else {
            return []
        }
        if day == today {
            return [spaced(word, time)]
        }
        guard let date = try? SiteFormat.day(day) else {
            return []
        }
        if now - at < 6 * dayMs {
            return [spaced(word, ShownText(String(date.drawnString.prefix(3))), time)]
        }
        return [spaced(word, date)]
    }

    /// "41 percent", "less than 1 percent", "more than 99 percent".
    static func percent(_ number: ShownText) -> ShownText {
        let said = number.drawnString
        let before = said.hasPrefix("<") ? AppWords.lessThan : said.hasPrefix(">") ? AppWords.moreThan : nil
        let digits = ShownText(before == nil ? said : String(said.dropFirst()))
        return spaced([before, digits, AppWords.percentSpoken].compactMap { $0 })
    }

    /// Parts with a comma between them, for VoiceOver.
    static func spoken(_ parts: [ShownText?]) -> ShownText {
        return ShownText(parts.compactMap { $0?.drawnString }.joined(separator: AppWords.dayComma.drawnString))
    }

    private static func joined(_ one: ShownText, _ other: ShownText) -> ShownText {
        return ShownText(one.drawnString + other.drawnString)
    }

    private static func spaced(_ words: ShownText...) -> ShownText {
        return spaced(words)
    }

    private static func spaced(_ words: [ShownText]) -> ShownText {
        return ShownText(words.map { $0.drawnString }.joined(separator: AppWords.space.drawnString))
    }
}
