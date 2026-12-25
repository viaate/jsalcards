import Foundation

// Call it: the game's rules and what it keeps on the phone (R36, lane CALLIT; the owner-approved
// draft 3's "Call it" for one person: no friends, no account, and nothing sent but the few words a person
// sends a friend by their own hand).
//
// One pick a school a day: Closed or Open, for the school's next school day. That day is the
// day of the site's own chance (`headlineDay`) where it is the school's tomorrow, so where the
// site gives no chance (a Friday, a break, a file too old, a day already posted) there is no
// pick, nor for a day many schools take off (`isOffForMany`, State/CallItDays.swift), and the
// screen says when the next one shows (`callItNext`). Picks open with the first closings file made
// from 3:30 PM on, on the school's clock the day before: the file that settles that day, so the last
// pick is told before the next can be made. They close there at 9 PM, or once any row is posted for
// the day. Not sooner than 3:30: a pick can change sides for nothing until it closes, so one of Closed
// at 1% in the morning, before a storm's chance is out, would be a free ticket.
//
// A pick costs 100 flakes; a right one brings back 100 over the chance shown when it was made (at
// 64%, Closed brings 156 and Open 278), and 1,000 at most, what a side of 10% brings. At 1% the
// chance alone would bring 10,000, ten times what a person starts with.
//
// A pick is settled from what was posted, never from a guess and never by the phone's clock:
//   1. a closings file made on the day or after it, with the school closed or remote on that
//      day: no school (what the chance is a chance of), at once;
//   2. from a closings file made at 3:30 PM of the day or later (the site's own end of a school day,
//      `mapDayTurnMinute`) with no such row, the day's own file, live/days/<day>.json, which is
//      written in the same upload and is read then, once (`CallItBook.days`, State/DayRun.swift). It holds each
//      change of the day, and the pipeline's rule for what a school did reads it (Files/DayFile.swift):
//      a status up at 9:30 AM counts though it went later, one gone by 9:29 was taken back.
//      The file can be read for a month, so a pick whose day went by unseen is told by it too.
//
// The way before there was one (Dec 25, 2026) stands behind it, for a day whose file the host says it does not
// have, as for a day on which no school anywhere posted a thing, and for one whose file cannot be read:
//   3. a closings file made on the day from 3:30 PM with no such row: not no school. An emptied file is told
//      apart by the season file, emptied with it;
//   4. for a day gone by, the season file's count of the school's days closed or remote, against
//      its count from before the day: no new day, or as many as there were weekdays, tells the
//      day; anything between does not.
// A day none of these tells gives the 100 flakes back and leaves the streak as it was, and so
// does one still untold a week on (its directory gone, say).
//
// A file that cannot be read, or is no use (of another directory, emptied, made too early), is waited for until
// 9 PM of its day (`answer`): the old way is wrong about one closing in seven and nothing is lost by waiting, as
// the next evening's pick can be made meanwhile. From 9 PM on it takes over, and only once every quick
// read has failed too. That is when the next day's picks close, over five hours after the first try, when
// the longest the live host has been out of reach is under one; and it cannot be much later, since after
// midnight the closings file has no word of the day and only the season's count is left.
//
// No row is not proof of a school day. A row can leave the closings file before its day is over, when the
// list it was read from is cleared or turns to the next day: of 3,465 school-days closed or remote
// at 9:30 AM on 30 days (Nov 12 to Dec 24, 2026), 377 (11%) had none left at 3:30 PM and 604 (17%)
// at 7 PM. The day's file has every one of them. The old way does not, so there a day whose row was seen the
// evening before and is gone with nothing in its place is untold (`CallItPick.posted`). And some schools are on
// no list that is read, which no file tells: so a person whose Closed was called wrong can say that
// their school was closed (`CallItBook.sayingClosed`): the flakes and the streak come back, and
// nothing is won, as nothing here can check it. Three times a school year (`CallIt.asideMost`), as
// without an end to it every Closed would cost nothing, and not where a late start or an early
// dismissal was posted for the day. And the words say what was found, not what the school did.
//
// What is kept: the flakes, the streak and the best one, this school year's counts of picks right, the
// person's and the forecast's (State/CallItRecord.swift), the picks waiting and the last ones settled, by
// school id and day. A pick belongs to the school it was made for: it keeps that school's place in the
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
    /// The most picks a person can set aside in one school year ("My school was closed").
    static let asideMost = 3
    /// When picks open, on the school's clock the day before: 3:30 PM, as minutes, when that day's
    /// own pick can settle.
    static let opensAtMinute = Int64(mapDayTurnMinute)
    /// When picks close, on the school's clock the evening before: 9 PM, as minutes.
    static let closesAtMinute: Int64 = 21 * 60
    /// When a reader's own afternoon is over, as minutes: 6 PM.
    static let afternoonEndsAtMinute: Int64 = 18 * 60
    /// How long after its day began a pick still untold gives its flakes back.
    static let waitMost: Int64 = 7 * dayMs
    /// How long after its day a settled pick is told over the question, from one midnight to another.
    static let toldMost: Int64 = 7 * dayMs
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
    /// Nothing was posted.
    case school
    /// A late start or an early dismissal was: the school was on.
    case shifted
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
    /// True once a file made before the day began had the school closed or remote on it.
    var posted: Bool?

    var pays: Int {
        return CallIt.pays(side, percent: percent)
    }

    /// When picks for its day close: 9 PM on the school's clock the evening before.
    private var closesAt: Int64? {
        return dayBefore(day).flatMap { atWall($0, CallIt.closesAtMinute, zone) }
    }

    /// From when a file can tell its day: 3:30 PM on the school's clock.
    private var overAt: Int64? {
        return atWall(day, Int64(mapDayTurnMinute), zone)
    }

    /// Whether the closings file says that its day can be told: it is of the pick's directory and was made since. By
    /// no clock of the phone's, and the day's own file is then there, written in the same upload.
    private func isDue(_ closings: ClosingsFile?) -> Bool {
        guard let file = closings, let over = overAt else {
            return false
        }
        return sameStamp(file.directory, directory) && file.generatedAtMs >= over
    }

    /// The day whose own file is to be read for it now; nil while it cannot be told.
    fileprivate func asks(_ closings: ClosingsFile?) -> LiveDay? {
        return isDue(closings) ? LiveDay(day) : nil
    }

    /// Whether a reader's own afternoon of its day is over when the day can be told: it is evening there by
    /// 3:30 PM at the school, or the next day.
    func isToldAfterTheAfternoon(of reader: String?) -> Bool {
        guard let clock = reader, let ends = atWall(day, CallIt.afternoonEndsAtMinute, clock), let over = overAt else {
            return false
        }
        return over >= ends
    }

    /// Where it stands while its question shows with no pick to make. Its picks have closed by the phone's
    /// clock, by a file's own stamp, or once a row is posted for its day. Else they have not: the phone has no
    /// fresh file to ask by.
    func wait(_ input: MySchoolInput) -> CallItWait {
        let newest = max(input.now, input.closings?.generatedAtMs ?? 0, input.predictions?.generatedAtMs ?? 0)
        let isPosted = input.closings.map { sameStamp($0.directory, directory) && rowOn($0, day: day, school: index) != nil } ?? false
        let midnight = siteNextDay(day).flatMap { atWall($0, 0, zone) }
        return CallItWait(
            isClosed: isPosted || closesAt.map { newest >= $0 } ?? false,
            isOver: overAt.map { input.now >= $0 } ?? false,
            turnsAt: [closesAt, overAt, midnight].compactMap { $0 }.filter { $0 > input.now }.min()
        )
    }

    /// Keeps what the files say of the time before the day.
    mutating func remember(closings: ClosingsFile?, season: SeasonFile?) {
        if let file = season, file.through < day, let count = CallItCount(file, school: index, directory: directory),
           before.map({ $0.through <= count.through }) ?? true {
            before = count
        }
        guard let file = closings, sameStamp(file.directory, directory) else {
            return
        }
        if let start = atWall(day, 0, zone), file.generatedAtMs < start, CallIt.isNoSchool(rowOn(file, day: day, school: index)) {
            posted = true
        }
        guard let last = dayBefore(day), localDay(file.generatedAtMs, zone) == last else {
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

    /// What the files say of the day, or nil while they cannot say yet. `days` is what is known of the days' own
    /// files; nil where none is ever read.
    fileprivate func answer(closings: ClosingsFile?, season: SeasonFile?, days: DayWords?) -> CallItAnswer? {
        guard let start = atWall(day, 0, zone) else {
            return .untold
        }
        if let file = closings, sameStamp(file.directory, directory), file.generatedAtMs >= start,
           CallIt.isNoSchool(rowOn(file, day: day, school: index)) {
            return .noSchool
        }
        if let read = days, isDue(closings) {
            switch read.word(of: day) {
            case nil:
                return nil
            case .file(let file)?:
                if let told = told(by: file) {
                    return told
                }
                guard isLate(closings) else {
                    return nil
                }
            case .failed(let isGivenUp)?:
                guard isGivenUp, isLate(closings) else {
                    return nil
                }
            case .absent?:
                break
            }
        }
        return answerWithoutTheDay(closings: closings, season: season, start: start)
    }

    /// Whether the closings file was made so late that the day's own is waited for no longer: 9 PM of the day.
    private func isLate(_ closings: ClosingsFile?) -> Bool {
        guard let file = closings, let late = atWall(day, CallIt.closesAtMinute, zone) else {
            return false
        }
        return file.generatedAtMs >= late
    }

    /// What the day's own file says; nil for one that cannot tell it: of another directory, emptied on purpose, or
    /// made before the day could be told.
    private func told(by file: DayFile) -> CallItAnswer? {
        guard file.day.text == day, sameStamp(file.directory, directory), !file.isEmptied, let over = overAt,
              file.isFinal || file.generatedAtMs >= over else {
            return nil
        }
        switch file.did(index) {
        case .status(.closed)?, .status(.remote)?:
            return .noSchool
        case .status(.delayed)?, .status(.earlyDismissal)?:
            return .shifted
        case .taken?:
            return .school
        case nil:
            // A closing seen before the day began and in no change of it was struck out by hand.
            return posted == true ? .untold : .school
        }
    }

    /// What the closings and the season file say alone: the old way.
    private func answerWithoutTheDay(closings: ClosingsFile?, season: SeasonFile?, start: Int64) -> CallItAnswer? {
        guard let over = overAt else {
            return .untold
        }
        // What nothing posted says: school was on, unless a closing was seen before the day began.
        let silence: CallItAnswer = posted == true ? .untold : .school
        if let file = closings, sameStamp(file.directory, directory), file.generatedAtMs >= start {
            let row = rowOn(file, day: day, school: index)
            // A closings file emptied on purpose (an emergency stop) has no row either: the season
            // file is emptied with it, and says so, so one that is not is asked for.
            if file.generatedAtMs >= over, localDay(file.generatedAtMs, zone) == day, let counts = season, counts.contentSha256 != nil {
                return row == nil ? silence : .shifted
            }
        }
        if let file = season, file.through >= day, let after = CallItCount(file, school: index, directory: directory) {
            let told = counted(after)
            return told == .school ? silence : told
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

/// Where a waiting pick stands while its question shows with no pick to make.
struct CallItWait: Equatable {
    /// Whether picks for its day have closed.
    let isClosed: Bool
    /// Whether 3:30 PM of its day is past, so that only a file made since is waited for.
    let isOver: Bool
    /// When this turns by the clock alone, or its question goes with its day: 9 PM the evening before, 3:30 PM
    /// on the day, and the midnight after it, all the school's.
    let turnsAt: Int64?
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
    /// The streak a wrong pick ended, kept with the last wrong ones of one day alone.
    var ended: Int?
    /// True for one told by a late start or an early dismissal posted for its day.
    var shifted: Bool?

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
/// 3:30 PM has struck by the phone's clock and by that file's stamp, and 9 PM has not by them nor by
/// the chance file's. A closings file from before 3:30 cannot tell today's pick yet, and the question
/// must not come before that result.
func callItOffer(_ input: MySchoolInput) -> CallItOffer? {
    guard let closings = input.closings, sameStamp(closings.directory, input.record.directory),
          let predictions = input.predictions, let shown = callItChance(input),
          let today = localDay(input.now, shown.zone), siteNextDay(today) == shown.headline.day,
          !isOffForMany(shown.headline.day), rowOn(closings, day: shown.headline.day, school: input.school) == nil,
          let opensAt = atWall(today, CallIt.opensAtMinute, shown.zone), min(input.now, closings.generatedAtMs) >= opensAt,
          let closesAt = atWall(today, CallIt.closesAtMinute, shown.zone),
          max(input.now, closings.generatedAtMs, predictions.generatedAtMs) < closesAt else {
        return nil
    }
    let chance = shown.headline.noSchool
    return CallItOffer(day: shown.headline.day, chance: chance, percent: CallIt.percent(of: chance), closesAt: closesAt, zone: shown.zone)
}

/// When today's picks open on the school's clock, while that is ahead: with a closings file made since (a
/// phone whose clock is slow) the question comes then by the clock alone, else with the next one. Nil with no
/// chance file that speaks for the school, as none opens then without a new one.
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
    /// The school's tomorrow, YYYY-MM-DD, where 9 PM has closed its picks: a day a pick could be made for until
    /// then. Nil from the school's midnight on, and where tomorrow was no such day: one with no school, one
    /// many schools take off or one with a row posted.
    let closed: String?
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
    var hasChance = false
    switch outlook.tomorrow {
    case .none:
        // After the school's midnight and before the pass that writes its tomorrow.
        isSame = outlook.fileDay > 0
    case .some(.noThreat):
        isSame = !isSchoolDay(tomorrow)
    case .some(.forecast):
        isSame = isSchoolDay(tomorrow)
        hasChance = true
    }
    let isClosed = max(input.now, closings.generatedAtMs, predictions.generatedAtMs) >= closesAt
    guard isSame, var next = nextChance(today) else {
        return nil
    }
    let wasAsked = hasChance && !isOffForMany(tomorrow) && rowOn(closings, day: tomorrow, school: input.school) == nil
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
        closed: isClosed && wasAsked ? tomorrow : nil,
        turnsAt: earlier(atWall(tomorrow, 0, outlook.timeZone), siteNextDay(reader).flatMap { atWall($0, 0, zone) })
    )
}

/// The result shown over the question: a school's last settled pick, how its day is named and
/// whether the person can have it set aside.
struct CallItTold: Equatable {
    let pick: CallItPast
    /// Whether the weekday alone tells the day: within 6 days of it.
    let isNear: Bool
    /// Whether the person can say that their school was closed (`CallItBook.sayingClosed`).
    let canSayClosed: Bool
    /// When this may read another way by the clock alone: the reader's midnight.
    let turnsAt: Int64?
}

/// All the game keeps.
public struct CallItBook: Equatable, Sendable {
    private(set) var flakes: Int
    /// The right picks in a row.
    private(set) var streak: Int
    /// The most of them there have been, never less than the streak.
    private(set) var best: Int
    /// Who had the picks of a school year right: the year of the newest pick told; nil before the first.
    private(set) var year: CallItYear?
    /// The picks waiting, earliest day first.
    private(set) var open: [CallItPick]
    /// The picks settled, latest day first.
    private(set) var past: [CallItPast]

    /// A person who has not played yet.
    init() {
        flakes = CallIt.start
        streak = 0
        best = 0
        year = nil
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

    /// The result to show for the school of a screen's input, or nil: its newest settled pick, from when it
    /// settles until a pick for a later day of that school is made, and for 7 days after its day at most. Days are
    /// counted on the reader's clock, who reads the weekday.
    ///
    /// Two results stay after that pick, until picks for its day have closed: one the person can still set aside,
    /// and, with `keeps`, any. A screen that shows one asks for it so: the tap that makes the pick would else take
    /// the card from over the tiles, and the tiles from under the finger.
    func told(_ input: MySchoolInput, keeps: Bool = false) -> CallItTold? {
        guard let pick = past.first(where: { $0.school == input.record.id }) else {
            return nil
        }
        let canSayClosed = canSetAside(pick)
        let stays = keeps || canSayClosed
        if open.contains(where: { $0.school == pick.school && $0.day > pick.day && (!stays || $0.wait(input).isClosed) }) {
            return nil
        }
        let (day, zone) = readersDay(input)
        guard let today = day, let from = siteDayStart(pick.day), let to = siteDayStart(today), to - from <= CallIt.toldMost else {
            return nil
        }
        return CallItTold(
            pick: pick,
            isNear: abs(to - from) < 7 * dayMs,
            canSayClosed: canSayClosed,
            turnsAt: zone.flatMap { clock in siteNextDay(today).flatMap { atWall($0, 0, clock) } }
        )
    }

    /// Whether the person can say that the school was closed on a settled pick's day: a wrong Closed of the
    /// newest day that has settled at any school, with no late start or early dismissal posted, and fewer than
    /// `CallIt.asideMost` set aside in its school year.
    private func canSetAside(_ pick: CallItPast) -> Bool {
        let used = year.flatMap { $0.from == schoolYear(of: pick.day) ? $0.aside : nil } ?? 0
        return pick.side == CallSide.closed && pick.end == CallItEnd.lost && pick.shifted != true
            && pick.day == past.first?.day && used < CallIt.asideMost
    }

    /// The record to show at an input's moment: the best streak where it is longer than the one there is, which
    /// the flame says, and the counts of the school year it is for the reader, whichever school is shown.
    func record(_ input: MySchoolInput) -> CallItRecord {
        let (day, zone) = readersDay(input)
        let counts = year.flatMap { $0.told > 0 && $0.from == day.flatMap(schoolYear) ? $0 : nil }
        let july = counts.flatMap { siteDateUTC(Int64($0.from) + 1, 6, 1) }.flatMap(isoDay)
        return CallItRecord(year: counts, best: best > streak ? best : nil, turnsAt: july.flatMap { first in zone.flatMap { atWall(first, 0, $0) } })
    }

    /// The reader's day at an input's moment and the clock it is told on: their own, else the school's, else none
    /// and the day in UTC.
    private func readersDay(_ input: MySchoolInput) -> (day: String?, zone: String?) {
        let zone = [input.viewerZone, input.schoolZone].compactMap { $0 }.first { localDay(input.now, $0) != nil }
        return (zone.flatMap { localDay(input.now, $0) } ?? isoDay(input.now), zone)
    }

    /// The book once the person has said that the school of a screen's input was closed on the day whose
    /// result it shows, a Closed called wrong: the last word on their own school is theirs, since a closing
    /// can be on no list that is read, or gone from it. The pick's 100 flakes are given back and the streak
    /// it ended goes on; it never pays, as this cannot be checked, and its day leaves the year's counts, the
    /// person's and the forecast's. The same book where the result has no such button (`canSetAside`), and when
    /// said again.
    ///
    /// Two schools can be called wrong on one day. The streak then comes back with the last of them set aside:
    /// one set aside before leaves what it ended with the next wrong one.
    public func sayingClosed(in input: MySchoolInput) -> CallItBook {
        guard let shown = told(input), shown.canSayClosed, let at = past.firstIndex(of: shown.pick) else {
            return self
        }
        let pick = shown.pick
        var book = self
        book.past[at] = CallItPast(school: pick.school, day: pick.day, side: pick.side, percent: pick.percent, end: CallItEnd.returned, ended: nil)
        book.flakes += CallIt.stake
        let ended = pick.ended ?? 0
        if let next = past[..<at].lastIndex(where: { $0.ended != nil }) {
            book.past[next].ended = (past[next].ended ?? 0) + ended
        } else {
            book.streak += ended
        }
        book.best = max(book.best, book.streak)
        book.year = year?.settingAside(pick)
        return book
    }

    /// The days whose own files are to be read now: those of the picks that the closings file of a screen's input
    /// says can be told, of whatever school, once it has been seen (`seen`). None while no pick waits.
    public func days(_ input: MySchoolInput) -> [LiveDay] {
        return open.compactMap { $0.asks(input.closings) }.reduce(into: []) { days, day in
            if !days.contains(day) {
                days.append(day)
            }
        }
    }

    /// Whether the shown school's pick can be told and the first read of its day's file has not ended: no other
    /// pick is offered until it has.
    func isAsking(_ input: MySchoolInput) -> Bool {
        guard let read = input.days else {
            return false
        }
        return open.contains { pick in
            pick.school == input.record.id && pick.asks(input.closings) != nil && read.word(of: pick.day) == nil
                && pick.answer(closings: input.closings, season: input.season, days: read) == nil
        }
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
            if let answer = held.answer(closings: input.closings, season: input.season, days: input.days) {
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
        var ended: Int?
        switch answer {
        case .untold:
            end = CallItEnd.returned
            flakes += CallIt.stake
        case .noSchool, .school, .shifted:
            let right = (answer == .noSchool) == (pick.side == CallSide.closed)
            end = right ? CallItEnd.won : CallItEnd.lost
            if !right {
                // A streak that a wrong pick of another day ended would now be ended by this one.
                for at in past.indices where past[at].day != pick.day {
                    past[at].ended = nil
                }
                ended = streak
            }
            streak = right ? streak + 1 : 0
            best = max(best, streak)
            flakes += right ? pick.pays : 0
        }
        var settled = CallItPast(school: pick.school, day: pick.day, side: pick.side, percent: pick.percent, end: end, ended: ended)
        settled.shifted = answer == .shifted ? true : nil
        year = CallItYear.counting(settled, in: year)
        past.insert(settled, at: 0)
        // Latest day first; of one day, the last settled first.
        past = past.enumerated().sorted { $0.element.day == $1.element.day ? $0.offset < $1.offset : $0.element.day > $1.element.day }.map { $0.element }
        past = Array(past.prefix(CallIt.pastMost))
    }

    /// The book with a side picked for the school of a screen's input, at its moment: a new pick,
    /// or the other side of the one made, at the chance shown now. The same book where no pick
    /// can be made, or the flakes do not reach.
    public func picking(_ side: CallSide, in input: MySchoolInput) -> CallItBook {
        guard !isAsking(input), let offer = callItOffer(input) else {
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
            eve: nil,
            posted: nil
        )
        pick.remember(closings: input.closings, season: input.season)
        book.flakes -= CallIt.stake
        book.open.append(pick)
        book.open.sort { $0.day < $1.day }
        return book
    }
}

// What is kept in the settings store --------------------------------------------------------

/// The book as it is kept: JSON, under one key. Not public, like every stored form. What was added since
/// the first form is optional (a pick's `posted`, a past one's `ended` and `shifted`, the record's `best` and
/// `year`), so the version is still 1 and a text kept before reads. What a pick pays is not kept: it is worked
/// out from its percent, by the rules now.
private struct KeptBook: Codable {
    let version: Int
    let flakes: Int
    let streak: Int
    /// The record; what is missing or does not read is made from the rows.
    let best: Kept<Int>?
    let year: Kept<KeptYear>?
    let open: [Kept<KeptPick>]
    let past: [Kept<KeptPast>]
}

/// One of a kept list or a part of the record, or nil for one this build does not read, which then does not
/// stop the others.
private struct Kept<Item: Codable>: Codable {
    let item: Item?

    init(_ item: Item) {
        self.item = item
    }

    init(from decoder: Decoder) throws {
        item = try? Item(from: decoder)
    }

    func encode(to encoder: Encoder) throws {
        try item?.encode(to: encoder)
    }
}

private struct KeptYear: Codable {
    /// The calendar year it begins in.
    let from: Int
    let told: Int
    let yours: Int
    let forecasts: Int
    let aside: Int?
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
    let posted: Bool?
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
    let ended: Int?
    let shifted: Bool?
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
            Kept(KeptPick(
                school: pick.school,
                day: pick.day,
                closed: pick.side == CallSide.closed,
                percent: pick.percent,
                zone: pick.zone,
                index: pick.index,
                directory: KeptStamp(generatedOn: pick.directory.generatedOn, schools: pick.directory.schools, districts: pick.directory.districts),
                before: pick.before.map { KeptCount(season: $0.season, since: $0.since, through: $0.through, noSchool: $0.noSchool) },
                eve: pick.eve,
                posted: pick.posted
            ))
        }
        let settled = past.map { pick in
            Kept(KeptPast(
                school: pick.school,
                day: pick.day,
                closed: pick.side == CallSide.closed,
                percent: pick.percent,
                right: pick.end == CallItEnd.returned ? nil : pick.end == CallItEnd.won,
                ended: pick.ended,
                shifted: pick.shifted
            ))
        }
        let counts = year.map { Kept(KeptYear(from: $0.from, told: $0.told, yours: $0.yours, forecasts: $0.forecasts, aside: $0.aside)) }
        return try? JSONEncoder().encode(
            KeptBook(version: CallItBook.version, flakes: flakes, streak: streak, best: Kept(best), year: counts, open: picks, past: settled)
        )
    }

    /// The game in its stored form; nil for bytes that are not one, or whose flakes or streak are out of
    /// range. A pick that does not read, waiting or settled, is left out alone: the rest is still the
    /// person's. So is a part of the record, which is then made from the settled picks, as it is for a game kept
    /// before there was one.
    public static func decode(_ data: Data) -> CallItBook? {
        guard let kept = try? JSONDecoder().decode(KeptBook.self, from: data), kept.version == CallItBook.version,
              kept.flakes >= 0, kept.flakes <= CallItBook.flakesMost, kept.streak >= 0, kept.streak <= CallItBook.flakesMost else {
            return nil
        }
        var book = CallItBook()
        book.flakes = kept.flakes
        book.streak = kept.streak
        for pick in kept.open.compactMap({ $0.item }) {
            guard isSchoolId(pick.school), siteDayStart(pick.day) != nil, isTimeZone(pick.zone), pick.index >= 0, pick.percent >= 1, pick.percent <= 99,
                  pick.before.map({ $0.noSchool >= 0 && $0.noSchool <= CallItBook.daysMost }) ?? true else {
                continue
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
                    eve: pick.eve,
                    posted: pick.posted
                )
            )
        }
        for pick in kept.past.compactMap({ $0.item }) {
            guard isSchoolId(pick.school), siteDayStart(pick.day) != nil, pick.percent >= 1, pick.percent <= 99,
                  pick.ended.map({ $0 >= 0 && $0 <= CallItBook.flakesMost }) ?? true else {
                continue
            }
            book.past.append(
                CallItPast(
                    school: pick.school,
                    day: pick.day,
                    side: pick.closed ? CallSide.closed : CallSide.open,
                    percent: pick.percent,
                    end: pick.right.map { $0 ? CallItEnd.won : CallItEnd.lost } ?? CallItEnd.returned,
                    ended: pick.ended,
                    shifted: pick.shifted
                )
            )
        }
        let best = kept.best?.item.flatMap { $0 >= 0 && $0 <= CallItBook.flakesMost ? $0 : nil }
        book.best = max(best ?? longestRun(book.past), book.streak)
        book.year = kept.year?.item.flatMap { CallItBook.year($0, past: book.past) } ?? book.past.reversed().reduce(nil) { CallItYear.counting($1, in: $0) }
        return book
    }

    /// A school year's counts as they were kept, or nil for ones that are not ours: more right than were told,
    /// more set aside than can be, or of a year after the newest settled pick's.
    private static func year(_ kept: KeptYear, past: [CallItPast]) -> CallItYear? {
        let aside = kept.aside ?? 0
        guard kept.told >= 0, kept.told <= CallItBook.flakesMost, kept.yours >= 0, kept.yours <= kept.told, kept.forecasts >= 0, kept.forecasts <= kept.told,
              aside >= 0, aside <= CallIt.asideMost, kept.from > 0, kept.from <= past.first.flatMap({ schoolYear(of: $0.day) }) ?? kept.from else {
            return nil
        }
        return CallItYear(from: kept.from, told: kept.told, yours: kept.yours, forecasts: kept.forecasts, aside: aside)
    }
}
