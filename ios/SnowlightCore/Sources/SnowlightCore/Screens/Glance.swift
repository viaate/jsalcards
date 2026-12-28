// What a widget shows of the home school at a glance, now and at each moment until it is asked again
// (ios/Widget). A widget is drawn ahead of time: iOS is handed all of its faces at once, each with the moment it is
// from, and asks for new ones when it likes, some 40 to 70 times a day. So each moment at which what is said would
// no longer be true has its own face here: the school's midnight and its 3:30 PM, the start of school, and the end of
// what was read. No old number can stand on a Lock Screen for longer than it would in the app.
//
// The rules are My School's, by the very same code: each face is read off the model of its page at that moment
// (`mySchoolModel`), and nothing is worked out a second time. What a widget has no room for is what differs: it has
// no line that says how old everything on it is. So
//
//   - a chance is said only while both files it stands on are at most 90 minutes old (`predictionsFreshMs`): the
//     chances', as in the app, and the closings', since a closing may have been posted that nobody could read. Then the
//     face says that there is no update, and since when;
//   - only a posted closing fills the ring, and only one of a file as young as that. An older one is still said, for
//     its own day, but with the time it was last known and no ring;
//   - that nothing is posted is said with the time it is of, always.
//
// The faces are values with no size: the two of the Lock Screen draw `round` and `lines`, and the
// Home Screen's draws `night` (Screens/Night.swift).
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

import Foundation

/// What a widget is told from.
struct GlanceInput {
    /// The home school; nil for none picked.
    let school: HomeSchool?
    /// Whether the site's directory, read whole, no longer has it.
    let isGone: Bool
    /// Its page's input at the moment of the reads; nil while its record is not had.
    let page: MySchoolInput?
    /// Whether the closings file is one of another directory than the newest: only what it has posted is said.
    let postedAlone: Bool
    /// Whether the phone was online at the reads.
    let online: Bool
    /// The schools around it, for the Home Screen's widget; nil where the app has not said them.
    var ground: NightGround? = nil
}

/// One face.
public struct Glance: Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        /// A chance of no school, 0 to 1.
        case chance(Double)
        /// A posted status; `isOld` for one that no file of the last 90 minutes has said again.
        case posted(StatusKey, isOld: Bool)
        /// Nothing is posted for a school day, and no chance is given for it.
        case nothing
        /// No school day.
        case off
        /// Nothing can be said: what was read is too old, or nothing was.
        case old
        /// No school is picked.
        case pick
        /// Not yet known.
        case loading
    }

    /// The round face: how much of its ring is filled (nil for no ring), its word and the day's short name.
    public struct Round: Equatable, Sendable {
        public let ring: Double?
        /// "41%", "Closed"; nil where a sign stands alone.
        public let word: ShownText?
        /// "TUE"; in the place of the day, "No data" where no day can be told.
        public let tag: ShownText?
    }

    /// The wide face's three lines, each the longest form first, for the first that fits.
    public struct Lines: Equatable, Sendable {
        public let first: [ShownText]
        public let second: [ShownText]
        public let third: [ShownText]
    }

    public let kind: Kind
    public let round: Round
    public let lines: Lines
    /// What VoiceOver says, whole.
    public internal(set) var spoken: ShownText
    /// The school's name, and the day it is about, "Tuesday, January 12"; nil where not known.
    public let school: ShownText?
    public let day: ShownText?
    /// When the files it is told from were made, the older of them; nil where it is told from none.
    public let made: Int64?
    /// What a tap opens: the school in the app; nil for the app as it opens.
    public let opens: HomeSchool?
    /// The Home Screen's own part (Screens/Night.swift).
    public internal(set) var night: Night

    /// The address a tap opens.
    public var page: URL? {
        return opens.flatMap { CardLink.page(of: $0) }
    }

    /// The widgets' own name and what they show, where a person adds one.
    public static var name: ShownText {
        return AppWords.widgetName
    }

    public static var about: ShownText {
        return AppWords.widgetAbout
    }

    /// What VoiceOver says of the Home Screen's: the same, and how many of the schools around are closed.
    public var nightSpoken: ShownText {
        return GlanceLines.spoken([spoken, night.count])
    }

    /// The face before anything is known: shapes, which the system draws in the place of the words.
    public static var loading: Glance {
        return GlanceLines.loading
    }
}

/// A face, and the moment it is from, in milliseconds since 1970.
public struct GlanceEntry: Equatable, Sendable {
    public let from: Int64
    public let glance: Glance
}

/// What iOS is handed.
public struct GlancePlan: Equatable, Sendable {
    /// In order; the first is of now.
    public let entries: [GlanceEntry]
    /// When to ask again; nil for never, until the app says so.
    public let askAgain: Int64?

    /// No face at all.
    public static let none: GlancePlan = GlancePlan(entries: [], askAgain: nil)

    /// Whether this one will do for whoever asks again at `now`: only if it had something to say, and was made less than
    /// three seconds before.
    public func answers(at now: Int64) -> Bool {
        guard let first = entries.first, first.glance.kind != .old else {
            return false
        }
        return (0 ..< glanceSharedMs).contains(now - first.from)
    }
}

/// How long a plan answers for the next who ask. The app waits longer than this before it has the widgets drawn anew.
private let glanceSharedMs: Int64 = 3_000

/// How far ahead faces are made: iOS asks again long before.
private let glanceAheadMs: Int64 = 30 * hourMs
/// The most faces made.
private let glanceMoments = 60

/// The faces from now on, and when to ask again.
func glancePlan(_ input: GlanceInput, now: Int64) -> GlancePlan {
    var entries: [GlanceEntry] = []
    var at = now
    let around = nightPosted(input.ground, input.page?.closings)
    while true {
        let face = GlanceTeller(input: input, now: at, isFirst: at == now, around: around)
        let glance = face.glance()
        if entries.last?.glance != glance {
            entries.append(GlanceEntry(from: at, glance: glance))
        }
        guard let next = face.nextTurn(), next > at else {
            break
        }
        guard next <= now + glanceAheadMs, entries.count < glanceMoments else {
            // The last one: however late iOS comes back, no "today" stands past its own day.
            if glance.kind != .old {
                entries.append(GlanceEntry(from: next, glance: face.end()))
            }
            break
        }
        at = next
    }
    return GlancePlan(entries: entries, askAgain: glanceAsk(input, now: now))
}

/// The face of one moment that is not the reads' own.
func glanceFace(_ input: GlanceInput, now: Int64) -> Glance {
    return GlanceTeller(input: input, now: now, isFirst: false, around: nightPosted(input.ground, input.page?.closings)).glance()
}

/// Says one face.
private struct GlanceTeller {
    let input: GlanceInput
    let now: Int64
    /// Whether it is the face of the moment of the reads.
    let isFirst: Bool
    /// What is posted for the schools around.
    let around: [NightPosted]

    func glance() -> Glance {
        guard let school = input.school, !input.isGone else {
            return GlanceLines.pick
        }
        guard let page = page else {
            return GlanceLines.old(school: school, name: nil, since: nil, viewer: nil, now: now, isOffline: isOffline)
        }
        let name = SchoolLines.schoolName(page.record)?.name
        let model = mySchoolModel(page)
        if let row = posted(model.lead, page), let said = GlanceLines.posted(
            row.row, day: row.day, which: row.which, school: school, name: name, made: page.closings?.generatedAtMs, isOld: !isFresh(page.closings?.generatedAtMs),
            viewer: page.viewerZone, now: now, around: posted(around: row.day), next: next(after: row, model, page)
        ) {
            return lit(said, on: row.day)
        }
        if !input.postedAlone, let today = schoolToday(now, page.schoolZone) {
            if case .chance = model.lead, let chance = model.chance, let made = chanceMade(page),
               let said = GlanceLines.chance(chance, today: today, school: school, name: name, made: made) {
                return lit(said, on: chance.day)
            }
            if let said = quiet(page, today: today, school: school, name: name) {
                return lit(said, on: mapDay(now, page.schoolZone))
            }
        }
        return GlanceLines.old(school: school, name: name, since: since(page), viewer: page.viewerZone, now: now, isOffline: isOffline)
    }

    /// The schools around that are posted for the day the face is about, by a file as young as a chance needs.
    private func lit(_ glance: Glance, on day: String?) -> Glance {
        guard let found = day.flatMap({ posted(around: $0) }) else {
            return glance
        }
        var face = glance
        face.night.closed = found.closed
        face.night.delayed = found.delayed
        return face
    }

    private func posted(around day: String) -> NightPosted? {
        return isFresh(input.page?.closings?.generatedAtMs) ? around.first { $0.day == day } : nil
    }

    /// The face after the last: that there is no update since then, by its date, which is right on any day.
    func end() -> Glance {
        let page = page
        return GlanceLines.old(
            school: input.school, name: page.flatMap { SchoolLines.schoolName($0.record)?.name }, since: page.flatMap { $0.closings?.generatedAtMs ?? $0.predictions?.generatedAtMs },
            viewer: page?.viewerZone, now: now + 7 * dayMs, isOffline: false
        )
    }

    /// Since when there is no update: when the file that is too old was made, never one that is not. Nil where the one
    /// that is missing was never had.
    private func since(_ page: MySchoolInput) -> Int64? {
        return [page.closings?.generatedAtMs, page.predictions?.generatedAtMs].compactMap { $0 }.first { !isFresh($0) && $0 <= now }
    }

    /// The page's input at this moment.
    private var page: MySchoolInput? {
        return input.page.map { had in
            MySchoolInput(
                // A file of another directory says nothing of the school, not even that nothing is posted.
                closings: had.closings.flatMap { sameStamp($0.directory, had.record.directory) ? $0 : nil }, predictions: had.predictions, season: nil, school: had.school, record: had.record,
                schoolZone: had.schoolZone, viewerZone: had.viewerZone, now: now
            )
        }
    }

    /// Whether the phone is offline is known at the reads alone.
    private var isOffline: Bool {
        return isFirst && !input.online
    }

    private func isFresh(_ made: Int64?) -> Bool {
        return made.map { now - $0 <= predictionsFreshMs && now - $0 >= -predictionsAheadMs } ?? false
    }

    /// When the older of the two files a chance stands on was made; nil where one is not young enough.
    private func chanceMade(_ page: MySchoolInput) -> Int64? {
        guard let closings = page.closings?.generatedAtMs, let chances = page.predictions?.generatedAtMs, isFresh(closings), isFresh(chances) else {
            return nil
        }
        return min(closings, chances)
    }

    /// The chance of the day after a day posted for today, where the page has one beside it and both files are as young as
    /// a chance needs.
    private func next(after row: (row: StatusRow, day: String, which: PostedDay), _ model: MySchoolModel, _ page: MySchoolInput) -> MySchoolModel.Chance? {
        guard !input.postedAlone, row.which == .today, let chance = model.chance, chance.day == siteNextDay(row.day), chanceMade(page) != nil else {
            return nil
        }
        return chance
    }

    /// The posted row the page leads with.
    private func posted(_ lead: MySchoolModel.Lead, _ page: MySchoolInput) -> (row: StatusRow, day: String, which: PostedDay)? {
        let days = mySchoolDays(closings: page.closings, directory: page.record.directory, school: page.school, zone: page.schoolZone, now: now)
        switch lead {
        case .posted:
            guard let row = days.hero, let day = days.statusDay, let today = schoolToday(now, page.schoolZone) else {
                return nil
            }
            return (row: row, day: day, which: day == today ? PostedDay.today : PostedDay.tomorrow)
        case .other:
            return days.others.first.map { (row: $0.row, day: $0.day, which: $0.which) }
        case .chance, .nothing, .loading, .cantReach, .held:
            return nil
        }
    }

    /// No status and no chance: a day without school, or nothing posted for one with.
    private func quiet(_ page: MySchoolInput, today: String, school: HomeSchool, name: ShownText?) -> Glance? {
        guard let day = mapDay(now, page.schoolZone), let next = nextChance(today) else {
            return nil
        }
        let which = day == today ? PostedDay.today : PostedDay.tomorrow
        let closings = page.closings?.generatedAtMs
        if !isSchoolDay(day) {
            // The calendar says it, and needs no file; but on the day the next chance shows, only a new file can
            // say that it does not show yet.
            let isDue = next.shows == today
            guard !isDue || chanceMade(page) != nil else {
                return nil
            }
            return GlanceLines.off(day: day, which: which, next: isDue ? nil : next, school: school, name: name)
        }
        guard isFresh(closings), let made = closings else {
            return nil
        }
        return GlanceLines.nothing(day: day, which: which, school: school, name: name, made: made, viewer: page.viewerZone, now: now)
    }

    /// The next moment another face may be due by the clock alone.
    func nextTurn() -> Int64? {
        guard input.school != nil, !input.isGone, let page = page else {
            return nil
        }
        var turns: [Int64?] = [mySchoolModel(page).nextChange, nextMapTurn(now, page.schoolZone)]
        for made in [page.closings?.generatedAtMs, page.predictions?.generatedAtMs] {
            turns.append(made.map { $0 + predictionsFreshMs + 1 })
        }
        // A time a person reads has its day beside it from their own midnight on.
        for zone in [page.viewerZone, page.schoolZone].compactMap({ $0 }) where isTimeZone(zone) {
            turns.append(localDay(now, zone).flatMap { siteNextDay($0) }.flatMap { atWall($0, 0, zone) })
        }
        return turns.compactMap { $0 }.filter { $0 > now }.min()
    }
}

// When to ask again -------------------------------------------------------------------------------------------

/// When schools decide, on the school's own clock: the evening before, and the early morning.
private let evening: Range<Int64> = 17 * 60 ..< 23 * 60
private let morning: Range<Int64> = 4 * 60 + 30 ..< 8 * 60

/// When to ask again. iOS gives a widget some 40 to 70 readings a day and promises none: a school day has about 18 in
/// the evening before it, 14 in its early morning and one an hour in between, before the chance read last is over. A day
/// off with none ahead has six.
private func glanceAsk(_ input: GlanceInput, now: Int64) -> Int64? {
    guard input.school != nil, !input.isGone else {
        return nil
    }
    let zone = input.page.flatMap { page in [page.schoolZone, page.viewerZone].compactMap { $0 }.first(where: isTimeZone) }
    guard let clock = zone, let wall = wallTime(now, clock), let tomorrow = siteNextDay(wall.day) else {
        // Nothing is known of the school yet.
        return now + 20 * minuteMs
    }
    let minute = Int64(wall.minute)
    if evening.contains(minute), isSchoolDay(tomorrow) {
        return now + 20 * minuteMs
    }
    if morning.contains(minute), isSchoolDay(wall.day) {
        return now + 15 * minuteMs
    }
    let isNear = isSchoolDay(wall.day) || isSchoolDay(tomorrow)
    var next = now + (isNear ? 60 * minuteMs : 4 * hourMs)
    if isNear, let page = input.page, let closings = page.closings?.generatedAtMs, let chances = page.predictions?.generatedAtMs {
        // Before what is said is over, but never in a hurry.
        next = max(now + 30 * minuteMs, min(next, min(closings, chances) + predictionsFreshMs - 10 * minuteMs))
    }
    // Never past the start of the hours when schools decide.
    let starts: [(day: String, minute: Int64, isFor: String)] = [
        (day: wall.day, minute: morning.lowerBound, isFor: wall.day), (day: wall.day, minute: evening.lowerBound, isFor: tomorrow),
        (day: tomorrow, minute: morning.lowerBound, isFor: tomorrow),
    ]
    for start in starts where isSchoolDay(start.isFor) {
        if let at = atWall(start.day, start.minute, clock), at > now + 5 * minuteMs {
            next = min(next, at)
        }
    }
    return next
}
