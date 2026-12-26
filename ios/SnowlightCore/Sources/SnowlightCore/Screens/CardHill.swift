// The face of a live update (Screens/LiveCard.swift): which sky, how much of the snowflake is lit, and the few words in the
// snow, the same on the bubble, on the card over the chat and on the picture that is sent.
//
// It says the same as the card's own lines, in fewer words, and those lines are what VoiceOver reads. What the face has no
// room for is when it was read. So
//
//   - "Today" and "Tomorrow" stand on it only while they are true on the reader's clock and on the school's; else the
//     day's own name does, and a card whose day is over has the date;
//   - what nobody has said again for 90 minutes (`predictionsFreshMs`) is not on it as if it were new: a chance, or that
//     nothing is posted, gives way to "No update" with all light out, and a posted status, which stands until it is taken
//     back, says when it was last known and loses its fill, as on the widgets.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

public struct CardHill: Equatable, Sendable {
    public let light: Night.Light
    /// How much of the snowflake is lit: a chance never all of it.
    public let level: Double
    /// Beside Messages' own icon: the school, or the app where no school is known.
    public let name: ShownText
    /// "41", "Closed"; nil where a whole sentence stands there.
    public let word: ShownText?
    /// "%", after a number.
    public let sign: ShownText?
    /// "Tomorrow", beside a number.
    public let day: ShownText?
    /// The line under it in its forms, the longest first.
    public let line: [ShownText]
    /// The same in two rows, for large text, and for the picture that is sent at every size.
    public let rows: [[ShownText]]
    /// "Tap to see this.", in the big thing's place.
    public let sentence: ShownText?
    /// Whether it says something of the school; not where nothing is known of it.
    let isTold: Bool

    init(
        _ light: Night.Light, level: Double = 0, name: ShownText?, word: ShownText? = nil, sign: ShownText? = nil, day: ShownText? = nil, line: [ShownText] = [],
        rows: [[ShownText]] = [], sentence: ShownText? = nil, isTold: Bool = true
    ) {
        self.light = light
        self.level = light == .posted(.closed, isNew: true) ? 1 : level
        self.name = name ?? SiteWords.appName
        self.word = word
        self.sign = sign
        self.day = day
        self.line = line
        self.rows = rows
        self.sentence = sentence
        self.isTold = isTold
    }

    /// Whether it has its words in two rows alone, at every text size: the picture that is sent.
    public var isTwoRows: Bool {
        return line.isEmpty && !rows.isEmpty
    }

    /// What a room too low for the card has of it: the big thing, or the whole sentence, and the line under it. Never empty.
    public var few: (big: [ShownText], small: ShownText?) {
        let under = line.first ?? rows.first?.first
        let big = [sentence ?? word, sign].compactMap { $0 }
        return big.isEmpty ? ([under ?? name], nil) : (big, under)
    }

    /// Whether a chance is said.
    var isChance: Bool {
        if case .chance = light {
            return sign != nil
        }
        return false
    }

    /// Whether it is a posted closing, whole.
    var isClosing: Bool {
        return light == .posted(.closed, isNew: true)
    }

    /// Whether the light can run from here to a closing: from any card that said something of the school, but for a
    /// status that was posted.
    var canClose: Bool {
        switch light {
        case .chance:
            return isChance
        case .plain, .out:
            return level == 0 && isTold
        case .posted, .pick:
            return false
        }
    }
}

extension CardTeller {
    /// Whether what a file says still counts as new.
    func isFresh(_ made: Int64) -> Bool {
        return now - made <= predictionsFreshMs && now - made >= -predictionsAheadMs
    }

    /// The face of a word that counts as new, or of a posted status however old: `last` is when that was last known, where
    /// nobody has said it again.
    func hill(_ word: CardWord, last: Int64? = nil) -> CardHill {
        switch word.kind {
        case .chance(let value):
            guard let number = try? SiteFormat.chanceNumber(value) else {
                return noData
            }
            let line = SiteWords.chanceNoSchool
            return CardHill(
                .chance(value), level: min(value, mostOfAChance), name: name, word: number, sign: AppWords.percent, day: when, line: [line], rows: [[line], [when]]
            )
        case .posted(let row):
            let key = statusKey(row.status)
            let lines = CardLines.posted(row, viewer: viewer, now: now, day: link.day, last: last)
            return CardHill(
                .posted(key, isNew: last == nil), name: name, word: CardLines.short(key), line: CardLines.after(when, lines), rows: [[when], lines]
            )
        case .nothing:
            if !isSchoolDay(link.day), let off = NightLines.off(day: link.day, isWeekend: CardLines.isWeekend(link.day)) {
                return CardHill(.plain, name: name, word: off.word, line: CardLines.after(off.small.first.first, off.small.second), rows: [off.small.first, off.small.second])
            }
            return CardHill(
                .plain, name: name, word: AppWords.notPosted, line: CardLines.after(when, [AppWords.noClosingOnFile]), rows: [[when], [AppWords.noClosingOnFile]]
            )
        case .waiting:
            let next = zone.flatMap { localDay(now, $0) }.flatMap { nextChance($0) }.flatMap { $0.day == link.day ? CardLines.next($0.shows, today: today) : nil }
            let lines = next ?? [AppWords.noClosingOnFile]
            return CardHill(.plain, name: name, word: AppWords.notPosted, line: next == nil ? CardLines.after(when, lines) : lines, rows: [[when], lines])
        }
    }

    /// "No update", "Since 6:12 PM": all light out.
    func old(since made: Int64) -> CardHill {
        let lines = CardLines.since(made, viewer: viewer, now: now)
        return CardHill(.out, name: name, word: AppWords.noUpdate, line: lines, rows: [lines])
    }

    /// "No data", "Tap to open".
    var noData: CardHill {
        return CardHill(.out, name: name, word: AppWords.noData, line: [AppWords.tapToOpen], rows: [[AppWords.tapToOpen]], isTold: false)
    }

    /// The hill with nothing lit yet.
    var waits: CardHill {
        return CardHill(.chance(0), name: name, line: [AppWords.loading], rows: [[AppWords.loading]])
    }

    func sentence(_ words: ShownText) -> CardHill {
        return CardHill(.out, name: name, sentence: words, isTold: false)
    }

    /// The face of a day that is over: the last word there was, with the date. A posted status keeps its light; a chance
    /// has none any more.
    func past(_ word: CardWord?) -> CardHill {
        switch word?.kind {
        case .posted(let row):
            let key = statusKey(row.status)
            let lines = CardLines.posted(row, viewer: viewer, now: now, day: link.day, last: nil)
            return CardHill(
                .posted(key, isNew: true), name: name, word: CardLines.short(key), line: CardLines.after(date, lines), rows: [[date], lines]
            )
        case .chance(let value):
            let line = AppWords.dayIsOver
            return CardHill(.out, name: name, word: try? SiteFormat.chanceNumber(value), sign: AppWords.percent, day: date, line: [line], rows: [[line], [date]])
        case .nothing, .waiting:
            return CardHill(.out, name: name, word: AppWords.notPosted, line: CardLines.after(date, [AppWords.over]), rows: [[date], [AppWords.over]])
        case nil:
            return CardHill(.out, name: name, word: AppWords.over, line: [date], rows: [[date]])
        }
    }

    /// The face of the picture that is sent, which never changes: it has the date and no "tomorrow", and in its second row
    /// when it was so.
    func sent(_ word: CardWord, at time: ShownText?) -> CardHill {
        let last = [time].compactMap { $0 }
        switch word.kind {
        case .chance(let value):
            return CardHill(
                .chance(value), level: min(value, mostOfAChance), name: name, word: try? SiteFormat.chanceNumber(value), sign: AppWords.percent, day: date,
                rows: [[SiteWords.chanceNoSchool], last]
            )
        case .posted(let row):
            let key = statusKey(row.status)
            let hours = CardLines.hours(row)
            return CardHill(
                .posted(key, isNew: true), name: name, word: CardLines.short(key), rows: [CardLines.after(date, hours), last]
            )
        case .nothing, .waiting:
            return CardHill(.plain, name: name, word: AppWords.notPosted, rows: [CardLines.after(date, [AppWords.noClosingOnFile]), last])
        }
    }

    /// The next midnight of the reader or of the school, when a "tomorrow" may turn into a "today".
    var midnight: Int64? {
        let turns = [viewer, zone].compactMap { $0 }.filter { isTimeZone($0) }.compactMap { clock in
            localDay(now, clock).flatMap { siteNextDay($0) }.flatMap { atWall($0, 0, clock) }
        }
        return turns.filter { $0 > now }.min()
    }

    /// Today, where the reader's clock and the school's have the same.
    private var today: String? {
        guard let reader = viewer, let school = zone, let mine = localDay(now, reader), mine == localDay(now, school) else {
            return nil
        }
        return mine
    }

    /// "Tomorrow", "Today", or the day's name.
    private var when: ShownText {
        return CardLines.when(link.day, today: today) ?? date
    }

    /// "Tue, Jan 12".
    private var date: ShownText {
        return (try? SiteFormat.day(link.day)) ?? AppWords.over
    }
}
