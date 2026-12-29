// The words of a live update (Screens/LiveCard.swift, Screens/LiveText.swift): the app's own and the site's, joined.
//
// Not public: no code outside SnowlightCore can name this table.

enum CardLines {
    /// "41% at 5:02 PM": a number is never told alone where it may be an old one. On the viewer's clock, its day too
    /// when that is another; nil where the clock cannot tell it.
    static func at(_ said: ShownText, _ made: Int64, zone: String, now: Int64) -> ShownText? {
        // A clock that is the viewer's own needs no name beside it.
        guard let when = try? ShareLines.clockSaid(made, school: zone, viewer: zone, now: now) else {
            return nil
        }
        return ShownText([said.drawnString, AppWords.at.drawnString, when].joined(separator: " "))
    }

    /// The school as a card names it: "Maple Street School · North Campus".
    static func whole(_ name: ShownText, campus: ShownText?) -> ShownText {
        return SiteFormat.dotted([name] + [campus].compactMap { $0 }) ?? name
    }

    /// The same of what is kept on the phone; nil for a name not known.
    static func whole(_ memory: CardMemory?) -> ShownText? {
        return memory?.name.flatMap { PickLines.kept($0) }.map { whole($0, campus: memory?.campus.flatMap { PickLines.kept($0) }) }
    }

    /// What is said of a day with nothing posted and no chance: "No closing or delay on file", or "No school" of a
    /// Saturday or a Sunday, as the widgets say it (`isNoSchoolWeekend`). My School's line, the map's card's and the
    /// live card's.
    static func nothing(on day: String) -> ShownText {
        return isNoSchoolWeekend(day) ? AppWords.noSchool : AppWords.nothingPosted
    }

    /// The same where no day stands beside it, as in a row of the saved schools: "No school today", "No school tomorrow".
    /// From Friday afternoon on the day told is Saturday, and Friday was a school day.
    static func nothing(_ line: ShownText, off which: PostedDay?) -> ShownText {
        guard let day = which else {
            return line
        }
        return ShownText(AppWords.noSchool.drawnString + " " + (day == .today ? AppWords.today : AppWords.tomorrow).drawnString)
    }

    /// What is true of a day, for somebody with no more than these words: "41% chance of no school Tue"; the site's own
    /// form for a status of a dated day, "Delayed start Tue, Jan 12", which holds no hour a start could be read from; and
    /// "No closing on file · Tue, Jan 12", also where a chance is still to come. For VoiceOver the days are in full, and a chance has
    /// its date too: who hears it does not see the one on the picture.
    static func said(_ kind: CardWord.Kind, on day: String, isSpoken: Bool = false) -> ShownText {
        let date = [isSpoken ? try? AppFormat.dayLine(day) : try? SiteFormat.day(day)].compactMap { $0 }
        func after(_ words: ShownText, _ last: [ShownText]) -> ShownText {
            return ShownText(([words] + last).map { $0.drawnString }.joined(separator: AppWords.space.drawnString))
        }
        switch kind {
        case .chance(let value):
            guard let number = try? SiteFormat.chanceNumber(value), let weekday = try? SiteFormat.weekday(day) else {
                return AppWords.noClosingOnFile
            }
            return after(chance(number, AppWords.percent, SiteWords.chanceNoSchool), isSpoken ? date : [short(weekday: weekday)])
        case .posted(let row):
            return after(SiteWords.statusLine(row.status).on, date)
        case .nothing, .waiting:
            let line = isNoSchoolWeekend(day) ? AppWords.noSchool : AppWords.noClosingOnFile
            return isSpoken ? after(line, date) : SiteFormat.dotted([line] + date) ?? line
        }
    }

    /// "Mon".
    private static func short(weekday: ShownText) -> ShownText {
        return ShownText(String(weekday.drawnString.prefix(3)))
    }

    /// When what a text says of a day was so, on the school's clock, named where the sender's reads otherwise: "as of 5:42 AM" of
    /// the morning of that day itself. The text stays in the chat, so of any other day the time has its weekday, "as of Mon 9:20 PM",
    /// in full for VoiceOver; and where that would not say which week, the date stands there alone.
    static func asOf(_ made: Int64, for day: String, school: String?, viewer: String?, isSpoken: Bool = false) -> ShownText? {
        let own = school.flatMap { isTimeZone($0) ? $0 : nil }
        guard let clock = own ?? viewer, let that = localDay(made, clock), let time = try? SiteFormat.time(made, zone: clock),
              let zone = try? ChanceWords.zoneAfter(made, ChanceZones(school: clock, viewer: own == nil ? nil : viewer)),
              let from = siteDayStart(that), let to = siteDayStart(day), let weekday = try? SiteFormat.weekday(that) else {
            return nil
        }
        let said = time.drawnString + zone
        var parts = [AppWords.asOf.drawnString]
        if abs(to - from) >= 6 * dayMs {
            parts.append(isSpoken ? (try? AppFormat.dayLine(that))?.drawnString ?? said : date(that).drawnString)
        } else {
            parts += that == day ? [said] : [(isSpoken ? weekday : short(weekday: weekday)).drawnString, said]
        }
        return ShownText(parts.joined(separator: AppWords.space.drawnString))
    }

    /// "Tue, Jan 12".
    static func date(_ day: String) -> ShownText {
        return (try? SiteFormat.day(day)) ?? AppWords.over
    }

    /// The line under the picture: "Maple Street School: Delayed start Tue, Jan 12 as of Mon 9:20 PM". From somebody the phone does not
    /// know Messages may show the words alone, in a narrow bubble, and there it cuts them short after three lines: where the
    /// name is so long that the time would be lost, it stands last.
    static func told(_ school: ShownText?, _ said: ShownText, _ time: ShownText?) -> ShownText {
        let what = ShownText([said, time].compactMap { $0?.drawnString }.joined(separator: AppWords.space.drawnString))
        let whole = titled(school, what)
        guard let name = school, whole.drawnString.count > mostInNarrow else {
            return whole
        }
        return SiteFormat.dotted([what, name]) ?? whole
    }

    /// The letters three lines of that narrow bubble hold for sure: up to 28 in one, less the word that goes to the next.
    private static let mostInNarrow = 72

    /// "41% chance of no school Tuesday", for VoiceOver, which reads the sign as "percent".
    static func chance(_ number: ShownText, _ percent: ShownText, _ meaning: ShownText) -> ShownText {
        let words = meaning.drawnString
        return ShownText(number.drawnString + percent.drawnString + " " + words.prefix(1).lowercased() + words.dropFirst())
    }

    /// "Snowlight. Maple Street School. 41% chance of no school Tuesday.": the card's parts after the app's name, a
    /// sentence each.
    static func spoken(_ parts: [ShownText]) -> ShownText {
        let sentences = ([SiteWords.appName] + parts).map { $0.drawnString.hasSuffix(".") ? $0.drawnString : $0.drawnString + "." }
        return ShownText(sentences.joined(separator: " "))
    }

    /// "Maple Street School: 41% chance of no school Tuesday".
    static func titled(_ school: ShownText?, _ said: ShownText) -> ShownText {
        return ShownText([school?.drawnString, said.drawnString].compactMap { $0 }.joined(separator: ": "))
    }

    /// Parts as sentences, one after another: "As of 5:02 PM. Latest at snowlightmap.com"; `isClosed` for a stop after the
    /// last too.
    static func sentences(_ parts: [ShownText?], isClosed: Bool = false) -> ShownText {
        return ShownText(parts.compactMap { $0?.drawnString }.joined(separator: ". ") + (isClosed ? "." : ""))
    }

    // The face (Screens/CardHill.swift) ----------------------------------------------------------

    /// "Tomorrow" or "Today" where that is known, else "Tuesday".
    static func when(_ day: String, today: String?) -> ShownText? {
        if let known = today, day == known || day == siteNextDay(known) {
            return when(day == known ? PostedDay.today : PostedDay.tomorrow)
        }
        return try? SiteFormat.weekday(day)
    }

    /// The same of a day known as one of the two: "Today", "Tomorrow".
    static func when(_ which: PostedDay) -> ShownText {
        return capital(which == PostedDay.today ? AppWords.today : AppWords.tomorrow)
    }

    /// The status in one word, as the widgets have it: "Closed", "Delayed", "Remote", "Early".
    static func short(_ status: StatusKey) -> ShownText {
        switch status {
        case .closed:
            return SiteWords.status(.closed)
        case .delayed:
            return capital(AppWords.delayed)
        case .remote:
            return capital(SeasonWords.remote)
        case .earlyDismissal:
            return AppWords.early
        }
    }

    /// When a late start begins or an early day ends, "Starts at 10:00 AM", else by how much, "2-hour delay"; none where the
    /// row says neither, or has no such hour.
    static func hours(_ row: StatusRow) -> [ShownText] {
        let clock = row.clockMinute.map { Double($0) }
        let shift = clock == nil ? row.shiftMinutes.map { Double($0) } : nil
        switch row.status {
        case .delayed:
            return [try? SiteFormat.delay(shift: shift, clock: clock)].compactMap { $0 ?? nil }
        case .earlyDismissal:
            return [(try? SiteFormat.dismissal(shift: shift, clock: clock)) ?? nil ?? SiteWords.statusLine(row.status).on]
        case .closed, .remote:
            return []
        }
    }

    /// What stands after a posted status's day: its hours, or when it was posted, "Posted 5:42 AM"; or when it was last
    /// known, where nobody has said it again since: "Updated 5:49 AM".
    static func posted(_ row: StatusRow, viewer: String?, now: Int64, day: String, last: Int64?) -> [ShownText] {
        let hours = self.hours(row)
        if let made = last {
            return GlanceLines.stamped(SiteWords.liveUpdated, made, viewer: viewer, now: now)
        }
        guard hours.isEmpty, let at = row.announcedAt else {
            return hours
        }
        // On the day itself no day is named again, however long ago that is now.
        let isThatDay = viewer.flatMap { localDay(at, $0) } == day
        return GlanceLines.stamped(SiteWords.detailPosted, at, viewer: viewer, now: isThatDay ? at : now)
    }

    /// "Since 6:12 PM".
    static func since(_ made: Int64, viewer: String?, now: Int64) -> [ShownText] {
        let said = GlanceLines.stamped(AppWords.since, made, viewer: viewer, now: now).map(capital)
        return said.isEmpty ? [AppWords.tapToOpen] : said
    }

    /// "Next chance Sunday".
    static func next(_ day: String, today: String?) -> [ShownText]? {
        let named = day == today ? AppWords.today : try? SiteFormat.weekday(day)
        return named.map { [ShownText([AppWords.nextChance.drawnString, $0.drawnString].joined(separator: AppWords.space.drawnString))] }
    }

    /// "Today · Posted 5:42 AM", and "Today" alone where that has no room.
    static func after(_ day: ShownText?, _ lines: [ShownText]) -> [ShownText] {
        guard let first = day else {
            return lines
        }
        return lines.compactMap { SiteFormat.dotted([first, $0]) } + [first]
    }

    private static func capital(_ word: ShownText) -> ShownText {
        return ShownText(word.drawnString.prefix(1).uppercased() + word.drawnString.dropFirst())
    }
}
