import Foundation

// Call it: the game's rules and what it keeps on the phone (R36, lane CALLIT; the owner-approved
// draft 3's "Call it" for one person: no friends, no account, nothing sent).
//
// One pick a school a day: Closed or Open, for the school's next school day. That day is the
// day of the site's own chance (`headlineDay`) where it is the school's tomorrow, so where the
// site gives no chance (a Friday, a break, a file too old, a day already posted) there is no
// pick, nor for a day many schools take off (`isOffForMany`, State/CallItDays.swift), and the
// screen says when the next one shows (`callItNext`). Picks open at 3:30 PM on the school's clock
// the day before, the minute that day settles at, and close there at 9 PM, or once any row is
// posted for the day. Not sooner than 3:30: a pick can change sides for nothing until it closes,
// so one of Closed at 1% in the morning, before a storm's chance is out, would be a free ticket.
//
// A pick costs 100 flakes; a right one brings back 100 over the chance shown when it was made (at
// 64%, Closed brings 156 and Open 278), and 1,000 at most, what a side of 10% brings. At 1% the
// chance alone would bring 10,000, ten times what a person starts with.
//
// A pick is settled from what was posted, never from a guess and never by the phone's clock:
//   1. a closings file made on the day or after it, with the school closed or remote on that
//      day: no school (what the chance is a chance of), at once;
//   2. a closings file made on the day from 3:30 PM (the site's own end of a school day,
//      `mapDayTurnMinute`) with no such row: not no school. A row stays in the file until its
//      day is over at the school, so nothing posted by then is missing from it; an emptied
//      file is told apart by the season file, emptied with it;
//   3. for a day gone by with neither seen (the app was not opened), the season file's count of
//      the school's days closed or remote, against its count from before the day: no new day, or
//      as many as there were weekdays, tells the day; anything between does not.
// A day none of these tells gives the 100 flakes back and leaves the streak as it was, and so
// does one still untold a week on (its directory gone, say).
//
// What is kept: the flakes, the streak, the picks waiting and the last ones settled, by school
// id and day. A pick belongs to the school it was made for: it keeps that school's place in the
// directory and its zone, so it is settled while another school is shown. No name and no live
// file is kept here (what the phone keeps of those is State/KeptRules.swift's).
//
// The moment is always a parameter (README rule 4). Held by CallItTests, on made-up files.

/// The two sides of a pick.
public enum CallSide: Equatable, Hashable, Sendable, CaseIterable {
    case closed
    case open
}

/// The game's numbers.
enum CallIt {
    /// What a pick costs.
    static let stake = 100
    /// The flakes a person starts with.
    static let start = 1_000
    /// The most a right pick brings, its 100 included: what a side of 10% does.
    static let paysMost = 1_000
    /// When picks open, on the school's clock the day before: 3:30 PM, as minutes, when that day's
    /// own pick can settle.
    static let opensAtMinute = Int64(mapDayTurnMinute)
    /// When picks close, on the school's clock the evening before: 9 PM, as minutes.
    static let closesAtMinute: Int64 = 21 * 60
    /// How long after its day began a pick still untold gives its flakes back.
    static let waitMost: Int64 = 7 * dayMs
    /// The most settled picks kept.
    static let pastMost = 40

    /// A chance in the whole percent the site shows it as, 1 to 99 (the files give no other).
    static func percent(of chance: Double) -> Int {
        return min(99, max(1, Int((chance * 100).rounded(.toNearestOrAwayFromZero))))
    }

    /// What a right pick brings, its 100 included, at a chance of no school in whole percent.
    static func pays(_ side: CallSide, percent: Int) -> Int {
        return min(byTheChance(side, percent: percent), paysMost)
    }

    /// Whether a side brings less than its chance alone would, held to the most a pick brings.
    static func isCapped(_ side: CallSide, percent: Int) -> Bool {
        return byTheChance(side, percent: percent) > paysMost
    }

    /// 100 over the side's chance, to the nearest whole flake.
    private static func byTheChance(_ side: CallSide, percent: Int) -> Int {
        let held = min(99, max(1, percent))
        let share = side == CallSide.closed ? held : 100 - held
        return (2 * stake * 100 + share) / (2 * share)
    }

    /// Whether a row says there was no school: closed or remote, as the site's chance counts it.
    static func isNoSchool(_ row: StatusRow?) -> Bool {
        return row?.status == ClosingStatus.closed || row?.status == ClosingStatus.remote
    }
}

/// How a pick ended.
enum CallItEnd: Equatable {
    case won
    case lost
    /// The day could not be told: the flakes came back.
    case returned
}

/// What is known of a day that is over.
private enum CallItAnswer {
    case noSchool
    case school
    case untold
}

/// The season file's count of a school's days closed or remote, and the days it counts.
struct CallItCount: Equatable {
    let season: String
    let since: String
    let through: String
    let noSchool: Int

    init(season: String, since: String, through: String, noSchool: Int) {
        self.season = season
        self.since = since
        self.through = through
        self.noSchool = noSchool
    }

    /// The count for a school, or nil for a file of another directory or one emptied on purpose.
    /// A school the file does not list has no day counted.
    init?(_ file: SeasonFile, school: Int, directory: DirectoryStamp) {
        guard file.contentSha256 != nil, sameStamp(file.directory, directory) else {
            return nil
        }
        var days = 0
        var at = -1
        for (row, gap) in file.gaps.enumerated() {
            at += gap + 1
            if at == school {
                days = (element(file.closed, row) ?? 0) + (element(file.remote, row) ?? 0)
            }
            if at >= school {
                break
            }
        }
        self.init(season: file.season, since: file.since, through: file.through, noSchool: days)
    }
}

/// A pick waiting for its day.
struct CallItPick: Equatable {
    let school: String
    /// YYYY-MM-DD.
    let day: String
    var side: CallSide
    /// The chance of no school it was made at, in whole percent: what it pays.
    var percent: Int
    /// The school's clock.
    let zone: String
    /// The school's place, and the directory it is a place in.
    var index: Int
    var directory: DirectoryStamp
    /// The newest season count seen from before the day.
    var before: CallItCount?
    /// Whether the school had no school the day before, once that was seen to be settled.
    var eve: Bool?

    var pays: Int {
        return CallIt.pays(side, percent: percent)
    }

    /// Keeps what the files say of the time before the day.
    mutating func remember(closings: ClosingsFile?, season: SeasonFile?) {
        if let file = season, file.through < day, let count = CallItCount(file, school: index, directory: directory),
           before.map({ $0.through <= count.through }) ?? true {
            before = count
        }
        guard let file = closings, sameStamp(file.directory, directory), let last = dayBefore(day),
              localDay(file.generatedAtMs, zone) == last else {
            return
        }
        if CallIt.isNoSchool(rowOn(file, day: last, school: index)) {
            eve = true
        } else if let over = atWall(last, Int64(mapDayTurnMinute), zone), file.generatedAtMs >= over,
                  let counts = season, counts.contentSha256 != nil {
            // Not said from a file emptied on purpose (see `answer`).
            eve = false
        }
    }

    /// What the files say of the day, or nil while they cannot say yet.
    fileprivate func answer(closings: ClosingsFile?, season: SeasonFile?) -> CallItAnswer? {
        guard let start = atWall(day, 0, zone), let over = atWall(day, Int64(mapDayTurnMinute), zone) else {
            return .untold
        }
        if let file = closings, sameStamp(file.directory, directory), file.generatedAtMs >= start {
            if CallIt.isNoSchool(rowOn(file, day: day, school: index)) {
                return .noSchool
            }
            // A closings file emptied on purpose (an emergency stop) has no row either: the season
            // file is emptied with it, and says so, so one that is not is asked for.
            if file.generatedAtMs >= over, localDay(file.generatedAtMs, zone) == day, let counts = season, counts.contentSha256 != nil {
                return .school
            }
        }
        if let file = season, file.through >= day, let after = CallItCount(file, school: index, directory: directory) {
            return counted(after)
        }
        if let file = closings, file.generatedAtMs >= start + CallIt.waitMost {
            return .untold
        }
        return nil
    }

    /// The day by the season file's two counts: what each weekday between them could be, less
    /// the day before where it is known.
    private func counted(_ after: CallItCount) -> CallItAnswer {
        guard let base = before, base.season == after.season, base.since == after.since,
              let from = siteDayStart(base.through), let own = siteDayStart(day), let to = siteDayStart(after.through) else {
            return .untold
        }
        var days = 0
        var at = from + dayMs
        while at <= to {
            if at == own || isWeekday(at) {
                days += 1
            }
            at += dayMs
        }
        var noSchool = after.noSchool - base.noSchool
        let last = own - dayMs
        if let known = eve, last > from, isWeekday(last) {
            days -= 1
            noSchool -= known ? 1 : 0
        }
        if noSchool == 0 {
            return .school
        }
        return noSchool == days ? .noSchool : .untold
    }
}

/// The calendar day before a day.
private func dayBefore(_ day: String) -> String? {
    return siteDayStart(day).flatMap { isoDay($0 - dayMs) }
}

/// Whether a day, as its UTC midnight, is Monday to Friday. No weekend day has had a school in
/// the live files, so the season's counts are of weekdays.
private func isWeekday(_ midnight: Int64) -> Bool {
    let weekday = weekdayIndex(floorDivide(midnight, dayMs))
    return weekday >= 1 && weekday <= 5
}

/// A pick settled.
struct CallItPast: Equatable {
    let school: String
    let day: String
    let side: CallSide
    let percent: Int
    let end: CallItEnd

    var pays: Int {
        return CallIt.pays(side, percent: percent)
    }
}

/// The day a pick can be made for now, and the chance it is made at.
struct CallItOffer: Equatable {
    /// YYYY-MM-DD, the school's tomorrow.
    let day: String
    /// The chance of no school, 0 to 1, and the whole percent it is shown as.
    let chance: Double
    let percent: Int
    /// When picks for the day close.
    let closesAt: Int64
    let zone: String
}

/// What the predictions file says of the school of a screen's input; nil where the site would not
/// read a chance from it, or this launch's first reads are still on their way.
private func callItOutlook(_ input: MySchoolInput) -> Outlook? {
    if let reads = input.reads, !reads.settled {
        return nil
    }
    let record = input.record
    return schoolOutlook(
        district: record.district?.index,
        school: record.district == nil ? record.index : nil,
        directory: record.directory,
        shipped: true,
        predictions: input.predictions,
        now: input.now
    )
}

/// The site's chance section for a screen's input, and the clock its day is told on; nil where
/// the site gives none.
func callItChance(_ input: MySchoolInput) -> (headline: ChanceHeadline, zone: String)? {
    let record = input.record
    let now = input.now
    let outlook = callItOutlook(input)
    let status = schoolStatus(school: input.school, directory: record.directory, closings: input.closings, now: now, zone: input.schoolZone)
    let headline = ChanceLines.headline(outlook, decidedToday: status.today != nil, decidedTomorrow: status.tomorrow != nil, now: now)
    guard let zone = outlook?.timeZone, let found = headline else {
        return nil
    }
    return (found, zone)
}

/// The pick that can be made at the input's moment, or nil: the site gives a chance for the school's
/// tomorrow, which is no day many schools take off, the closings file is had and has no row for it,
/// 3:30 PM has struck by the phone's clock, and 9 PM has not by it nor by either file's own stamp.
func callItOffer(_ input: MySchoolInput) -> CallItOffer? {
    guard let closings = input.closings, sameStamp(closings.directory, input.record.directory),
          let predictions = input.predictions, let shown = callItChance(input),
          let today = localDay(input.now, shown.zone), siteNextDay(today) == shown.headline.day,
          !isOffForMany(shown.headline.day), rowOn(closings, day: shown.headline.day, school: input.school) == nil,
          let opensAt = atWall(today, CallIt.opensAtMinute, shown.zone), input.now >= opensAt,
          let closesAt = atWall(today, CallIt.closesAtMinute, shown.zone),
          max(input.now, closings.generatedAtMs, predictions.generatedAtMs) < closesAt else {
        return nil
    }
    let chance = shown.headline.noSchool
    return CallItOffer(day: shown.headline.day, chance: chance, percent: CallIt.percent(of: chance), closesAt: closesAt, zone: shown.zone)
}

/// When today's picks open on the school's clock, while that is ahead: the screen changes then by the
/// clock alone. Nil with no chance file that speaks for the school, as none opens then without a new one.
func callItOpens(_ input: MySchoolInput) -> Int64? {
    guard let zone = callItOutlook(input)?.timeZone, let today = localDay(input.now, zone),
          let opensAt = atWall(today, CallIt.opensAtMinute, zone), input.now < opensAt else {
        return nil
    }
    return opensAt
}

/// When the next pick shows, where none can be made now.
struct CallItNext: Equatable {
    /// The day it is up, YYYY-MM-DD: on the school's clock the one before the day it is for, and
    /// for a reader so far ahead that theirs is over when it comes, their next.
    let shows: String
    /// Whether that day is today for the reader.
    let isToday: Bool
    /// Whether its date is told with its weekday, which alone would not tell the day: a long break lies
    /// before it or is not over yet, or it is a week or more ahead of the reader's own day (Thanksgiving
    /// week has no pick at all).
    let isDated: Bool
    /// When this may read another way by the clock alone, besides the hour picks open (`callItOpens`).
    let turnsAt: Int64?
}

/// When the next pick shows, for an input that offers none (`callItOffer`): its day comes from the
/// calendar the chances are made by (`nextChance`), on the school's clock, as picks do. A pick is
/// for one school day and can be made on the day before it alone, from 3:30 to 9 PM. So with picks
/// for tomorrow closed the next is for the school day after it, and a day with any row posted, or one
/// many schools take off, has none.
///
/// What is today is the reader's: one west of the school may still be on the day before, and one
/// ahead of it be on the day itself, after the school's 9 PM or even its 3:30.
///
/// Nil where no day can be named: with no chance file that speaks for the school now (none, one
/// too old, one of another edition), whether a pick shows today is not known; with no closings
/// file of the school's edition, neither is which days are posted; and where the file and the
/// calendar differ on tomorrow, the calendar cannot be the one the file is made by.
func callItNext(_ input: MySchoolInput) -> CallItNext? {
    guard let closings = input.closings, sameStamp(closings.directory, input.record.directory),
          let predictions = input.predictions, let outlook = callItOutlook(input),
          let today = localDay(input.now, outlook.timeZone), let tomorrow = siteNextDay(today),
          let closesAt = atWall(today, CallIt.closesAtMinute, outlook.timeZone) else {
        return nil
    }
    let isSame: Bool
    switch outlook.tomorrow {
    case .none:
        // After the school's midnight and before the pass that writes its tomorrow.
        isSame = outlook.fileDay > 0
    case .some(.noThreat):
        isSame = !isSchoolDay(tomorrow)
    case .some(.forecast):
        isSame = isSchoolDay(tomorrow)
    }
    let isClosed = max(input.now, closings.generatedAtMs, predictions.generatedAtMs) >= closesAt
    guard isSame, var next = nextChance(today) else {
        return nil
    }
    var isAfterBreak = next.after != nil
    while (isClosed && next.day == tomorrow) || isOffForMany(next.day) || rowOn(closings, day: next.day, school: input.school) != nil,
          let following = nextChance(next.day) {
        next = following
        isAfterBreak = isAfterBreak || next.after != nil
    }
    let zone = input.viewerZone ?? outlook.timeZone
    guard let opensAt = atWall(next.shows, CallIt.opensAtMinute, outlook.timeZone),
          let opens = localDay(opensAt, zone), let reader = localDay(input.now, zone) else {
        return nil
    }
    // Never a day before the school's own: where 3:30 PM there is still the day before for a reader (one in
    // the states, of a school in Guam), the chance file holds that pick only from Los Angeles' midnight.
    let shows = max(next.shows, opens)
    guard let from = siteDayStart(reader), let to = siteDayStart(shows) else {
        return nil
    }
    return CallItNext(
        shows: shows,
        isToday: shows == reader,
        isDated: isAfterBreak || to - from >= 7 * dayMs,
        turnsAt: earlier(atWall(tomorrow, 0, outlook.timeZone), siteNextDay(reader).flatMap { atWall($0, 0, zone) })
    )
}

/// All the game keeps.
public struct CallItBook: Equatable, Sendable {
    private(set) var flakes: Int
    /// The right picks in a row.
    private(set) var streak: Int
    /// The picks waiting, earliest day first.
    private(set) var open: [CallItPick]
    /// The picks settled, latest day first.
    private(set) var past: [CallItPast]

    /// A person who has not played yet.
    init() {
        flakes = CallIt.start
        streak = 0
        open = []
        past = []
    }

    /// Whether the flakes reach for one more pick.
    var canPay: Bool {
        return flakes >= CallIt.stake
    }

    /// The pick waiting for a school's day, or nil.
    func pick(for school: String, day: String) -> CallItPick? {
        return open.first { $0.school == school && $0.day == day }
    }

    /// The book once the files of a screen's input have been read: every pick they tell, of
    /// whatever school, settled, earliest first, and what they say kept for the others.
    public func seen(_ input: MySchoolInput) -> CallItBook {
        var book = self
        book.open = []
        for pick in open {
            var held = pick
            if held.school == input.record.id {
                // The school's place in the directory read now.
                held.index = input.record.index
                held.directory = input.record.directory
            }
            held.remember(closings: input.closings, season: input.season)
            if let answer = held.answer(closings: input.closings, season: input.season) {
                book.settle(held, answer)
            } else {
                book.open.append(held)
            }
        }
        // Nobody is left without a pick to make.
        if book.open.isEmpty {
            book.flakes = max(book.flakes, CallIt.stake)
        }
        return book
    }

    private mutating func settle(_ pick: CallItPick, _ answer: CallItAnswer) {
        let end: CallItEnd
        switch answer {
        case .untold:
            end = CallItEnd.returned
            flakes += CallIt.stake
        case .noSchool, .school:
            let right = (answer == .noSchool) == (pick.side == CallSide.closed)
            end = right ? CallItEnd.won : CallItEnd.lost
            streak = right ? streak + 1 : 0
            flakes += right ? pick.pays : 0
        }
        past.insert(CallItPast(school: pick.school, day: pick.day, side: pick.side, percent: pick.percent, end: end), at: 0)
        // Latest day first; of one day, the last settled first.
        past = past.enumerated().sorted { $0.element.day == $1.element.day ? $0.offset < $1.offset : $0.element.day > $1.element.day }.map { $0.element }
        past = Array(past.prefix(CallIt.pastMost))
    }

    /// The book with a side picked for the school of a screen's input, at its moment: a new pick,
    /// or the other side of the one made, at the chance shown now. The same book where no pick
    /// can be made, or the flakes do not reach.
    public func picking(_ side: CallSide, in input: MySchoolInput) -> CallItBook {
        guard let offer = callItOffer(input) else {
            return self
        }
        var book = self
        if let at = open.firstIndex(where: { $0.school == input.record.id && $0.day == offer.day }) {
            if book.open[at].side != side {
                book.open[at].side = side
                book.open[at].percent = offer.percent
            }
            return book
        }
        guard canPay, !past.contains(where: { $0.school == input.record.id && $0.day == offer.day }) else {
            return self
        }
        var pick = CallItPick(
            school: input.record.id,
            day: offer.day,
            side: side,
            percent: offer.percent,
            zone: offer.zone,
            index: input.record.index,
            directory: input.record.directory,
            before: nil,
            eve: nil
        )
        pick.remember(closings: input.closings, season: input.season)
        book.flakes -= CallIt.stake
        book.open.append(pick)
        book.open.sort { $0.day < $1.day }
        return book
    }
}

// What is kept in the settings store --------------------------------------------------------

/// The book as it is kept: JSON, under one key. Not public, like every stored form.
private struct KeptBook: Codable {
    let version: Int
    let flakes: Int
    let streak: Int
    let open: [KeptPick]
    let past: [KeptPast]
}

private struct KeptPick: Codable {
    let school: String
    let day: String
    let closed: Bool
    let percent: Int
    let zone: String
    let index: Int
    let directory: KeptStamp
    let before: KeptCount?
    let eve: Bool?
}

private struct KeptStamp: Codable {
    let generatedOn: String
    let schools: Int
    let districts: Int
}

private struct KeptCount: Codable {
    let season: String
    let since: String
    let through: String
    let noSchool: Int
}

private struct KeptPast: Codable {
    let school: String
    let day: String
    let closed: Bool
    let percent: Int
    /// True for a right pick, false for a wrong one, none for flakes given back.
    let right: Bool?
}

extension CallItBook {
    /// The key of the app's settings store the game is kept under.
    static let storeKey = "callit"
    /// The stored form's version.
    private static let version = 1
    /// More flakes than any run of picks reaches: a stored number past it is not one of ours.
    private static let flakesMost = 1_000_000_000
    /// More days than any season counts, the same way.
    private static let daysMost = 1_000

    /// The game kept in a settings store. Nothing kept, or anything this build does not read,
    /// is a person who has not played yet.
    public static func kept(in store: UserDefaults) -> CallItBook {
        return store.data(forKey: CallItBook.storeKey).flatMap(CallItBook.decode) ?? CallItBook()
    }

    /// Keeps the game in a settings store.
    public func keep(in store: UserDefaults) {
        if let data = stored() {
            store.set(data, forKey: CallItBook.storeKey)
        }
    }

    /// The stored form.
    func stored() -> Data? {
        let picks = open.map { pick in
            KeptPick(
                school: pick.school,
                day: pick.day,
                closed: pick.side == CallSide.closed,
                percent: pick.percent,
                zone: pick.zone,
                index: pick.index,
                directory: KeptStamp(generatedOn: pick.directory.generatedOn, schools: pick.directory.schools, districts: pick.directory.districts),
                before: pick.before.map { KeptCount(season: $0.season, since: $0.since, through: $0.through, noSchool: $0.noSchool) },
                eve: pick.eve
            )
        }
        let settled = past.map { pick in
            KeptPast(
                school: pick.school,
                day: pick.day,
                closed: pick.side == CallSide.closed,
                percent: pick.percent,
                right: pick.end == CallItEnd.returned ? nil : pick.end == CallItEnd.won
            )
        }
        return try? JSONEncoder().encode(KeptBook(version: CallItBook.version, flakes: flakes, streak: streak, open: picks, past: settled))
    }

    /// The game in its stored form; nil for bytes that are not one, whole and in range.
    public static func decode(_ data: Data) -> CallItBook? {
        guard let kept = try? JSONDecoder().decode(KeptBook.self, from: data), kept.version == CallItBook.version,
              kept.flakes >= 0, kept.flakes <= CallItBook.flakesMost, kept.streak >= 0, kept.streak <= CallItBook.flakesMost else {
            return nil
        }
        var book = CallItBook()
        book.flakes = kept.flakes
        book.streak = kept.streak
        for pick in kept.open {
            guard isSchoolId(pick.school), siteDayStart(pick.day) != nil, isTimeZone(pick.zone), pick.index >= 0, pick.percent >= 1, pick.percent <= 99,
                  pick.before.map({ $0.noSchool >= 0 && $0.noSchool <= CallItBook.daysMost }) ?? true else {
                return nil
            }
            book.open.append(
                CallItPick(
                    school: pick.school,
                    day: pick.day,
                    side: pick.closed ? CallSide.closed : CallSide.open,
                    percent: pick.percent,
                    zone: pick.zone,
                    index: pick.index,
                    directory: DirectoryStamp(generatedOn: pick.directory.generatedOn, schools: pick.directory.schools, districts: pick.directory.districts),
                    before: pick.before.map { CallItCount(season: $0.season, since: $0.since, through: $0.through, noSchool: $0.noSchool) },
                    eve: pick.eve
                )
            )
        }
        for pick in kept.past {
            guard isSchoolId(pick.school), siteDayStart(pick.day) != nil, pick.percent >= 1, pick.percent <= 99 else {
                return nil
            }
            book.past.append(
                CallItPast(
                    school: pick.school,
                    day: pick.day,
                    side: pick.closed ? CallSide.closed : CallSide.open,
                    percent: pick.percent,
                    end: pick.right.map { $0 ? CallItEnd.won : CallItEnd.lost } ?? CallItEnd.returned
                )
            )
        }
        return book
    }
}
