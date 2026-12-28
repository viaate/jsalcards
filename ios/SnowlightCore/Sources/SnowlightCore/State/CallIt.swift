import Foundation

// Call it: the game's rules and what it keeps on the phone (R36, lane CALLIT; the owner-approved
// draft 3's "Call it". There is no account. What a group of friends sees of it is State/FriendsBook.swift's; without a
// group nothing is sent but the few words a person sends a friend by their own hand).
//
// One pick a school a day: Closed or Open, for the school's next school day. That day is the
// day of the site's own chance (`headlineDay`) where it is the school's tomorrow, so where the
// site gives no chance (a Friday, a break, a file too old, a day already posted) there is no
// pick, nor for a day many schools take off (`isOffForMany`, State/CallItDays.swift), and the
// screen says when the next one shows (`callItNext`). Picks open with the first closings file made
// from 3:30 PM on, on the school's clock the day before: the file that settles that day, so the last
// pick is told before the next can be made. They close there at 9 PM, or once any row is posted for
// the day.
//
// A pick is free, whatever the chance, and changes sides for nothing until picks close. It counts for the streak and
// the record, whatever is done with flakes meanwhile.
//
// Flakes, the game's play points, can be put on it (`CallItBook.putting`) while the chance shown is 20% to 80%: 50,
// 100, 250 or 500 of them, a quarter of what the person has at most, once an evening over all their schools, and on
// 12 evenings a school year. A right pick brings the amount over the side's chance when they went on (100 at
// 64%: Closed brings 156, Open 278), a wrong one loses it. A quarter, because one snowy winter of always putting on
// the most leaves 9 people in 100 under 400 flakes with it, and 39 with a half.
//
// Until picks close they can be sold (`selling`), all at once, for the amount times the side's chance now over its
// chance then. That is what they are worth, so putting on and selling wins nothing by itself; a sale goes on when the
// chance has left 20% to 80%, and it does not give the evening back. While flakes are on, the side stands: a change
// of it after the chance has moved would be a sale at a price of the person's own.
//
// A tap on either counts only at the number that stood on the page, and only while the closings file is live by My
// School's own rule (`isLive`, 20 minutes): with no network, or the phone's clock set back, an old price would
// stand still while the storm moves. And no more once a closing for the day was seen, before the pick was made or after,
// though its row goes again and the picks open: the chance does not know of it, and the person does.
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
// The host's word that there is no such file says that no school anywhere showed a status that day, so nothing was
// found for this one. The way before there was a file (Dec 25, 2026) stands behind it, for a day whose file cannot
// be read:
//   3. a closings file made on the day from 3:30 PM with no such row: not no school. An emptied file is told
//      apart by the season file, emptied with it;
//   4. for a day gone by, the season file's count of the school's days closed or remote, against
//      its count from before the day: no new day, or as many as there were weekdays, tells the
//      day; anything between does not. The day before is one of those weekdays, unless a closing was seen on it: with
//      no row left in its evening it can still have been closed (below), and the one new day is then not the pick's.
// A day none of these tells gives the flakes on the pick back and leaves the streak as it was, and so
// does one still untold a week on (its directory gone, say). Until then a pick with flakes on it waits on for its day's
// file, which can still tell it.
//
// Where nothing was found for the day and flakes are on the pick, the person is asked whether their school was closed or
// remote (`asks`, `answering`), and their word settles it: flakes, streak and record. 96 schools in 100 have had
// nothing found this school year. At such places, on this season's own evenings at 20% to 80% (32 school days, 305
// district evenings), 100 on Open would have brought 138 and 100 on Closed 33, where a fair game brings 100 on both. A
// posted late start or early dismissal is found, so nobody is asked. A pick with no flakes on it settles by what
// was found alone: Open wins. A question not answered a week on gives the flakes back, as an untold day does.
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
// no list that is read, which no file tells: so a person whose free Closed was called wrong can say that
// their school was closed (`CallItBook.sayingClosed`): the streak comes back, and
// nothing is won, as nothing here can check it. Three times a school year (`CallIt.asideMost`), as
// without an end to it no streak would ever end: after those the button stands there dimmed. And not where a
// late start or an early dismissal was posted for the day. And the words say what was found, not what the school did.
//
// What is kept: the flakes, the streak and the best one, this school year's counts of picks right, the
// person's and the forecast's (State/CallItRecord.swift), the evenings of the school year flakes went on, the picks
// waiting and the last ones settled, by school id and day. A pick belongs to the school it was made for: it keeps that school's place in the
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
    /// The flakes a person starts with.
    static let start = 1_000
    /// What a person with fewer is put back to, with none on a pick: a quarter of it is the least amount, so there is
    /// always one to put on.
    static let least = 200
    /// How many flakes can be put on a pick.
    static let amounts = [50, 100, 250, 500]
    /// The amount is at most one part in this many of what the person has.
    static let quarter = 4
    /// The chances of no school at which flakes can be put on a pick, in the whole percent shown.
    static let chances = 20...80
    /// The most evenings of one school year that flakes can be put on.
    static let eveningsMost = 12
    /// What was on every pick made before there were amounts, which is kept with no number.
    static let oldAmount = 100
    /// The least a side's chance counts as in what a right pick brings and as the chance flakes went on at, in percent.
    /// Only an old pick can have been made under it: the 100 on one brings 1,000 at most, as when it was made.
    private static let shareLeast = 10
    /// More than any sale brings (500 put on at 20% and sold at 99% bring 2,475): a stored one past it is not ours.
    static let soldMost = 2_500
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
    /// The most closings seen for days to come that are kept.
    static let closingsMost = 40

    /// A chance in the whole percent the site shows it as, 1 to 99 (the files give no other).
    static func percent(of chance: Double) -> Int {
        return min(99, max(1, Int((chance * 100).rounded(.toNearestOrAwayFromZero))))
    }

    /// The amounts a person with so many flakes can put on a pick.
    static func amounts(of flakes: Int) -> [Int] {
        return amounts.filter { $0 * quarter <= flakes }
    }

    /// A side's own chance, in whole percent, at a chance of no school.
    private static func share(_ side: CallSide, _ percent: Int) -> Int {
        let held = min(99, max(1, percent))
        return side == CallSide.closed ? held : 100 - held
    }

    /// What a right pick brings, the amount put on it included: the amount over the side's chance when it went on, to
    /// the nearest whole flake.
    static func brings(_ amount: Int, on side: CallSide, percent: Int) -> Int {
        let then = max(shareLeast, share(side, percent))
        return (2 * amount * 100 + then) / (2 * then)
    }

    /// What the amount put on a side is sold for: the amount times the side's chance now over its chance then, rounded
    /// down, and never nothing. With the chance unchanged it is the amount.
    static func worth(_ amount: Int, on side: CallSide, then: Int, now: Int) -> Int {
        return max(1, amount * share(side, now) / max(shareLeast, share(side, then)))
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
    /// The day could not be told: the flakes on the pick came back.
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
    /// The chance of no school it was made at, in whole percent; with flakes on it, the one they went on at.
    var percent: Int
    /// The flakes put on it, one of `CallIt.amounts`; 0 for a free pick.
    var flakes = 0
    /// What they were sold for; nil while they are on, and with none.
    var sold: Int?
    /// True once the files had nothing for its day while flakes were on it: only the person's word is waited for, and
    /// its day's file is read no more. Kept, since the files of a later day say nothing of it.
    var isUnfound: Bool?
    /// The school's clock.
    let zone: String
    /// The school's place, and the directory it is a place in.
    var index: Int
    var directory: DirectoryStamp
    /// The newest season count seen from before the day.
    var before: CallItCount?
    /// True once the school was seen closed or remote on the day before. No row there that evening is no word of a
    /// school day, so it is not kept as one (a text kept before may have it as false, which counts as nil).
    var eve: Bool?
    /// True once a file made before the day began had the school closed or remote on it.
    var posted: Bool?
    /// True once the person looked at their friends' picks for its day: the side then stays (State/FriendsBook.swift).
    var looked: Bool?

    /// Whether flakes are on it: put on, and not sold.
    var isOn: Bool {
        return flakes > 0 && sold == nil
    }

    /// What it brings if it is right.
    var pays: Int {
        return CallIt.brings(flakes, on: side, percent: percent)
    }

    /// What the flakes on it are sold for at a chance shown now.
    func price(at percent: Int) -> Int {
        return CallIt.worth(flakes, on: side, then: self.percent, now: percent)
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

    /// The day whose own file is to be read for it now; nil while it cannot be told, and once that file has said that
    /// nothing was found.
    fileprivate func wants(_ closings: ClosingsFile?) -> LiveDay? {
        return isDue(closings) && isUnfound != true ? LiveDay(day) : nil
    }

    /// Whether the closings file was made a week or more after the day began, when nothing is waited for any longer.
    private func isAWeekOn(_ closings: ClosingsFile?) -> Bool {
        guard let file = closings, let start = atWall(day, 0, zone) else {
            return false
        }
        return file.generatedAtMs >= start + CallIt.waitMost
    }

    /// What the files say of the day (`answer`), and whether the person is to be asked: flakes are on it and nothing was
    /// found. Neither while the files cannot say yet.
    fileprivate func told(_ input: MySchoolInput) -> (answer: CallItAnswer?, asks: Bool) {
        let answer = self.answer(closings: input.closings, season: input.season, days: input.days)
        guard isOn, answer == .school || isUnfound == true && answer != .noSchool && answer != .shifted else {
            return (answer, false)
        }
        return isAWeekOn(input.closings) ? (.untold, false) : (nil, true)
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
    /// clock, by a file's own stamp, once a row is posted for its day, or where that is a day many schools take off
    /// (a pick kept from before those were left out). Else they have not: the phone has no fresh file to ask by.
    func wait(_ input: MySchoolInput) -> CallItWait {
        let newest = noEarlier(input)
        let isPosted = input.closings.map { sameStamp($0.directory, directory) && rowOn($0, day: day, school: index) != nil } ?? false
        let midnight = siteNextDay(day).flatMap { atWall($0, 0, zone) }
        return CallItWait(
            isClosed: isPosted || isOffForMany(day) || closesAt.map { newest >= $0 } ?? false,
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
        var isUnread = false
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
                isUnread = true
            case .failed(let isGivenUp)?:
                guard isGivenUp, isLate(closings) else {
                    return nil
                }
                isUnread = true
            case .absent?:
                guard isAWeekOn(closings) else {
                    return answerOfNoFile(closings: closings, season: season)
                }
            }
        }
        let told = answerWithoutTheDay(closings: closings, season: season, start: start)
        // A day the old way cannot tell is no reason to give flakes back while its file may still be read.
        return isOn && isUnread && told == .untold && !isAWeekOn(closings) ? nil : told
    }

    /// What the host's word that the day has no file says: no school anywhere showed a status on it, so nothing was
    /// found for this one. The season's count is not asked: what is new in it is another day's.
    private func answerOfNoFile(closings: ClosingsFile?, season: SeasonFile?) -> CallItAnswer? {
        // Files emptied on purpose have no word of any day, and the season file is the one that says so.
        guard let file = closings, let counts = season, counts.contentSha256 != nil else {
            return nil
        }
        return rowOn(file, day: day, school: index) == nil ? silence : .shifted
    }

    /// What nothing posted says: school was on, unless a closing was seen before the day began.
    private var silence: CallItAnswer {
        return posted == true ? .untold : .school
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
            return silence
        }
    }

    /// What the closings and the season file say alone: the old way.
    private func answerWithoutTheDay(closings: ClosingsFile?, season: SeasonFile?, start: Int64) -> CallItAnswer? {
        guard let over = overAt else {
            return .untold
        }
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
        return isAWeekOn(closings) ? .untold : nil
    }

    /// The day by the season file's two counts: what each weekday between them could be, less the day before where a
    /// closing was seen on it. A day before with no row in the evening is one of those that could be: its closing may
    /// have come and gone, and the one new day of the count is then not this pick's.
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
        if eve == true, last > from, isWeekday(last) {
            days -= 1
            noSchool -= 1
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
    /// The flakes put on it, and what they were sold for, as in the waiting pick.
    var flakes = 0
    var sold: Int?
    var end: CallItEnd
    /// The streak a wrong pick ended, kept with the last wrong ones of one day alone.
    var ended: Int?
    /// True for one told by a late start or an early dismissal posted for its day.
    var shifted: Bool?
    /// True for one that the person's own word settled, nothing having been found (`CallItBook.answering`).
    var said: Bool?

    /// Whether flakes were on it to the end.
    var isOn: Bool {
        return flakes > 0 && sold == nil
    }

    /// What it brought if it was right.
    var pays: Int {
        return CallIt.brings(flakes, on: side, percent: percent)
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

/// The moment it is at the least, whatever the phone's clock says: that clock, the two files' own stamps, and the
/// closings file's with as long as the phone has had it since. So a clock set back after the file came opens nothing
/// that has closed.
private func noEarlier(_ input: MySchoolInput) -> Int64 {
    let since = input.closings.map { $0.generatedAtMs + (input.reads?.closingsHeldMs ?? 0) } ?? 0
    return max(input.now, since, input.predictions?.generatedAtMs ?? 0)
}

/// The pick that can be made at the input's moment, or nil: the site gives a chance for the school's
/// tomorrow, which is no day many schools take off, the closings file is had and has no row for it,
/// 3:30 PM has struck by the phone's clock and by that file's stamp, and 9 PM has not by them, by
/// the chance file's, nor by how long that closings file has been had (`noEarlier`). A closings file from before 3:30 cannot tell today's pick yet, and the question
/// must not come before that result.
func callItOffer(_ input: MySchoolInput) -> CallItOffer? {
    guard let closings = input.closings, sameStamp(closings.directory, input.record.directory),
          let shown = callItChance(input),
          let today = localDay(input.now, shown.zone), siteNextDay(today) == shown.headline.day,
          !isOffForMany(shown.headline.day), rowOn(closings, day: shown.headline.day, school: input.school) == nil,
          let opensAt = atWall(today, CallIt.opensAtMinute, shown.zone), min(input.now, closings.generatedAtMs) >= opensAt,
          let closesAt = atWall(today, CallIt.closesAtMinute, shown.zone),
          noEarlier(input) < closesAt else {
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
          let outlook = callItOutlook(input),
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
    let isClosed = noEarlier(input) >= closesAt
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
    /// Whether they could, had they not said it as often as they can in its school year (`CallIt.asideMost`).
    let hasSaidAll: Bool
    /// When this may read another way by the clock alone: the reader's midnight.
    let turnsAt: Int64?
}

/// The evenings of one school year that flakes went on, each by the day its pick is for: two schools in two time zones
/// have one evening before one school day.
struct CallItEvenings: Equatable {
    /// The calendar year the school year begins in.
    let from: Int
    /// YYYY-MM-DD, each once.
    let days: [String]

    /// Those of the school year a day is in; none of another year's.
    static func used(_ kept: CallItEvenings?, for day: String) -> [String] {
        return kept.flatMap { $0.from == schoolYear(of: day) ? $0.days : nil } ?? []
    }

    /// With one more; the first of another school year starts them again.
    static func adding(_ day: String, to kept: CallItEvenings?) -> CallItEvenings? {
        return schoolYear(of: day).map { CallItEvenings(from: $0, days: used(kept, for: day) + [day]) }
    }
}

/// What there is to do about flakes on the evening's pick, or why there is nothing.
enum CallItCard: Equatable {
    /// None are on it yet: the amounts that can be put on.
    case amounts([Int])
    /// They are on: what they are sold for; nil while the closings file is not live, and once a closing was seen.
    case on(price: Int?)
    /// They were sold for this.
    case sold(Int)
    /// None can go on until the closings file is live again, or for good once a closing was seen.
    case paused
    /// Flakes went on another school's pick this evening.
    case elsewhere
    /// The school year's evenings are used up.
    case used
}

/// A school's day. Which pick a question is about: a tap on its buttons carries it, and nothing of it is drawn. And a
/// closing seen for a day to come (`CallItBook.closings`).
public struct CallItAsked: Equatable, Sendable {
    let school: String
    /// YYYY-MM-DD.
    let day: String
}

/// The pick a person is asked about: whether its school was closed or remote on its day.
struct CallItAsk: Equatable {
    let pick: CallItPick
    /// Whether the weekday alone tells the day, as with a result.
    let isNear: Bool
    /// When this may read another way by the clock alone: the reader's midnight.
    let turnsAt: Int64?
}

/// Whether the closings file of a screen's input is live by My School's own rule: flakes go on and are sold only then.
private func isLive(_ input: MySchoolInput) -> Bool {
    guard let file = input.closings else {
        return false
    }
    return isLive(generated: file.generatedAtMs, now: input.now, heldMs: input.reads?.closingsHeldMs ?? 0)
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
    /// The best streak there was before a day was told while an earlier one still waited: what a late answer leaves of
    /// `best`, with the rows, whichever it is. Nil while no told day has an earlier one waiting.
    private(set) var sure: Int?
    /// The evenings flakes went on, of the school year of the newest; nil before the first.
    private(set) var evenings: CallItEvenings?
    /// The days to come that the shown school was seen closed or remote for, a pick made or not: one made later is one
    /// that saw it (`CallItPick.posted`).
    private(set) var closings: [CallItAsked]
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
        sure = nil
        evenings = nil
        closings = []
        open = []
        past = []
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
        let isTheirs = isTheirsToSay(pick)
        let canSayClosed = isTheirs && canSetAside(inYearOf: pick)
        let stays = keeps || canSayClosed
        if open.contains(where: { $0.school == pick.school && $0.day > pick.day && (!stays || $0.wait(input).isClosed) }) {
            return nil
        }
        guard let seen = distance(to: pick.day, input), seen.from <= CallIt.toldMost else {
            return nil
        }
        return CallItTold(pick: pick, isNear: abs(seen.from) < 7 * dayMs, canSayClosed: canSayClosed, hasSaidAll: isTheirs && !canSayClosed, turnsAt: seen.turnsAt)
    }

    /// How the day the person was asked about went, by their word: the result to show in the question's place, whatever
    /// has settled or been picked for a later day since. Nil where that day is not settled so, and for another school.
    func told(_ input: MySchoolInput, answered: CallItAsked?) -> CallItTold? {
        guard let asked = answered, asked.school == input.record.id,
              let pick = past.first(where: { $0.school == asked.school && $0.day == asked.day && $0.said == true }) else {
            return nil
        }
        let seen = distance(to: pick.day, input)
        return CallItTold(pick: pick, isNear: seen.map { abs($0.from) < 7 * dayMs } ?? false, canSayClosed: false, hasSaidAll: false, turnsAt: seen?.turnsAt)
    }

    /// How far the reader's day at an input's moment is from a day gone by, from one midnight to another, and when
    /// that day of theirs ends.
    private func distance(to day: String, _ input: MySchoolInput) -> (from: Int64, turnsAt: Int64?)? {
        let (now, zone) = readersDay(input)
        guard let today = now, let from = siteDayStart(day), let to = siteDayStart(today) else {
            return nil
        }
        return (to - from, zone.flatMap { clock in siteNextDay(today).flatMap { atWall($0, 0, clock) } })
    }

    /// Whether a settled pick is one the person can say of that the school was closed on its day: a wrong Closed of the
    /// newest day that has settled at any school, with no late start or early dismissal posted, not settled by their own
    /// word already. How often they can is `canSetAside`.
    private func isTheirsToSay(_ pick: CallItPast) -> Bool {
        return pick.side == CallSide.closed && pick.end == CallItEnd.lost && pick.shifted != true && pick.said != true && pick.day == past.first?.day
    }

    /// Whether fewer than `CallIt.asideMost` picks are set aside in the school year of a settled one.
    private func canSetAside(inYearOf pick: CallItPast) -> Bool {
        let used = year.flatMap { $0.from == schoolYear(of: pick.day) ? $0.aside : nil } ?? 0
        return used < CallIt.asideMost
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
    /// can be on no list that is read, or gone from it. The streak the pick ended goes on; it never pays, as this
    /// cannot be checked, and its day leaves the year's counts, the
    /// person's and the forecast's. A wrong one with flakes on it was asked about, so none come back but the 100 of a
    /// pick settled before there was that question. The same book where the result has no such button
    /// (`isTheirsToSay`) or has it dimmed (`canSetAside`), and when said again.
    ///
    /// Two schools can be called wrong on one day. The streak then comes back with the last of them set aside:
    /// one set aside before leaves what it ended with the next wrong one.
    public func sayingClosed(in input: MySchoolInput) -> CallItBook {
        guard let shown = told(input), shown.canSayClosed, let at = past.firstIndex(of: shown.pick) else {
            return self
        }
        let pick = shown.pick
        var book = self
        book.past[at].end = CallItEnd.returned
        book.past[at].ended = nil
        book.flakes += pick.isOn ? pick.flakes : 0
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
        return open.compactMap { $0.wants(input.closings) }.reduce(into: []) { days, day in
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
            pick.school == input.record.id && pick.wants(input.closings) != nil && read.word(of: pick.day) == nil
                && pick.answer(closings: input.closings, season: input.season, days: read) == nil
        }
    }

    /// The pick that can be made or changed now: none while today's is on its way (`isAsking`).
    func offer(_ input: MySchoolInput) -> CallItOffer? {
        return isAsking(input) ? nil : callItOffer(input)
    }

    /// The book once the files of a screen's input have been read: every pick they tell, of
    /// whatever school, settled, earliest first, and what they say kept for the others. One that the person is to be
    /// asked about stays, until their word (`answering`) or a week has passed.
    public func seen(_ input: MySchoolInput) -> CallItBook {
        var book = self
        book.closings = seeing(input)
        book.open = []
        for pick in open {
            var held = pick
            if held.school == input.record.id {
                // The school's place in the directory read now.
                held.index = input.record.index
                held.directory = input.record.directory
            }
            held.remember(closings: input.closings, season: input.season)
            let told = held.told(input)
            if let answer = told.answer {
                book.settle(held, answer)
            } else {
                held.isUnfound = told.asks ? true : held.isUnfound
                book.open.append(held)
            }
        }
        book.fill()
        return book
    }

    /// The closings seen for days to come, with those the closings file of a screen's input has for its school, and
    /// without those of days that have begun by the file's stamp.
    private func seeing(_ input: MySchoolInput) -> [CallItAsked] {
        guard let file = input.closings, sameStamp(file.directory, input.record.directory),
              let today = input.schoolZone.flatMap({ localDay(file.generatedAtMs, $0) }) else {
            return closings
        }
        var seen = closings.filter { $0.day > today }
        for day in file.days.map({ $0.day }) where day > today && CallIt.isNoSchool(rowOn(file, day: day, school: input.school)) {
            let one = CallItAsked(school: input.record.id, day: day)
            if !seen.contains(one) {
                seen.append(one)
            }
        }
        return seen.suffix(CallIt.closingsMost)
    }

    /// Nobody is left without an amount to put on: with none on a pick, a person with fewer has `CallIt.least`.
    private mutating func fill() {
        if !open.contains(where: { $0.isOn }) {
            flakes = max(flakes, CallIt.least)
        }
    }

    /// The pick to ask the person about, of the school of a screen's input, once it has been seen (`seen`): the oldest
    /// with flakes on it for whose day nothing was found; nil for none.
    func asks(_ input: MySchoolInput) -> CallItAsk? {
        guard let pick = open.first(where: { $0.school == input.record.id && $0.isOn && $0.isUnfound == true }) else {
            return nil
        }
        let seen = distance(to: pick.day, input)
        return CallItAsk(pick: pick, isNear: seen.map { abs($0.from) < 7 * dayMs } ?? false, turnsAt: seen?.turnsAt)
    }

    /// Whether a pick with flakes on it at another school waits for the person's word: they come back alone after a week.
    func asksElsewhere(_ input: MySchoolInput) -> Bool {
        return open.contains { $0.school != input.record.id && $0.isOn && $0.isUnfound == true }
    }

    /// The book once the person has said whether their school was closed or remote on the day asked about (`asks`): it
    /// settles the pick as a file would, flakes, streak and record. `question` is what the button they tapped stood under.
    /// The same book where that is not what is asked any more: a second tap, or one as the page turned, tells no other day.
    public func answering(noSchool: Bool, for question: CallItAsked, in input: MySchoolInput) -> CallItBook {
        guard let asked = asks(input)?.pick, asked.school == question.school, asked.day == question.day else {
            return self
        }
        var book = self
        book.open.removeAll { $0 == asked }
        book.settle(asked, noSchool ? .noSchool : .school, said: true)
        book.fill()
        return book
    }

    /// Settles a pick. The streak is the days' own, not the order they are told in: a day the person is asked about can be
    /// told after a later one has been, and then counts where it stands among them.
    private mutating func settle(_ pick: CallItPick, _ answer: CallItAnswer, said: Bool = false) {
        let end: CallItEnd
        var ended: Int?
        if sure == nil, open.contains(where: { $0.day < pick.day }) {
            sure = best
        }
        switch answer {
        case .untold:
            end = CallItEnd.returned
            flakes += pick.isOn ? pick.flakes : 0
        case .noSchool, .school, .shifted:
            let right = (answer == .noSchool) == (pick.side == CallSide.closed)
            end = right ? CallItEnd.won : CallItEnd.lost
            ended = count(right: right, on: pick.day)
            flakes += right && pick.isOn ? pick.pays : 0
        }
        let settled = CallItPast(
            school: pick.school, day: pick.day, side: pick.side, percent: pick.percent, flakes: pick.flakes, sold: pick.sold, end: end, ended: ended,
            shifted: answer == .shifted ? true : nil, said: said ? true : nil
        )
        year = CallItYear.counting(settled, in: year)
        past.insert(settled, at: 0)
        // Latest day first; of one day, the last settled first.
        past = past.enumerated().sorted { $0.element.day == $1.element.day ? $0.offset < $1.offset : $0.element.day > $1.element.day }.map { $0.element }
        // A run that a late answer has cut is no best streak: what stands is what was sure before, and the runs there are.
        if let before = sure, past.contains(where: { $0.day > pick.day }) {
            best = max(before, longestRun(past), streak)
        }
        if let last = past.first?.day, !open.contains(where: { $0.day < last }) {
            sure = nil
        }
        past = Array(past.prefix(CallIt.pastMost))
    }

    /// Counts a pick told right or wrong for the streak, and gives what a wrong one ended. Of the picks told already for
    /// later days, `since` came right before the first wrong one, if any was: then a right pick is one more in the streak
    /// that wrong one ended, and a wrong pick leaves it those since. With no wrong one among them, that goes for the
    /// streak there is.
    private mutating func count(right: Bool, on day: String) -> Int? {
        let later = past.indices.reversed().filter { past[$0].day > day && past[$0].end != CallItEnd.returned }
        let since = later.prefix { past[$0].end == CallItEnd.won }.count
        if let next = later.dropFirst(since).first {
            past[next].ended = past[next].ended.map { right ? $0 + 1 : since }
            best = max(best, past[next].ended ?? 0)
            // Not kept: only a wrong pick of the last day told can be set aside, and its streak come back.
            return nil
        }
        guard !right else {
            streak += 1
            best = max(best, streak)
            return nil
        }
        // A streak that a wrong pick of another day ended would now be ended by this one.
        for at in past.indices where past[at].day != day {
            past[at].ended = nil
        }
        let ended = max(0, streak - since)
        streak = since
        return ended
    }

    /// The book with a side picked for the school of a screen's input, at its moment: a new pick,
    /// or the other side of the one made, at the chance shown now. It costs nothing. The same book where no pick
    /// can be made, and where flakes are on the one there is: its side stands until they are sold. And for good once the
    /// person looked at their friends' picks.
    public func picking(_ side: CallSide, in input: MySchoolInput) -> CallItBook {
        guard let offer = offer(input) else {
            return self
        }
        var book = self
        if let at = place(of: offer, input) {
            if open[at].side != side, !open[at].isOn, open[at].looked != true {
                book.open[at].side = side
                book.open[at].percent = offer.percent
            }
            return book
        }
        guard !past.contains(where: { $0.school == input.record.id && $0.day == offer.day }) else {
            return self
        }
        var pick = CallItPick(
            school: input.record.id,
            day: offer.day,
            side: side,
            percent: offer.percent,
            zone: offer.zone,
            index: input.record.index,
            directory: input.record.directory
        )
        pick.remember(closings: input.closings, season: input.season)
        if hasSeenClosing(for: offer, input) {
            pick.posted = true
        }
        book.open.append(pick)
        book.open.sort { $0.day < $1.day }
        return book
    }

    /// The book once the person has looked at their friends' picks for a school's day: the side stays from then on. It is
    /// the one the server has, which is what the friends see, but where flakes are on the other: they stand.
    func looking(_ side: CallSide, school: String, day: String) -> CallItBook {
        guard let at = open.firstIndex(where: { $0.school == school && $0.day == day }), open[at].looked != true else {
            return self
        }
        var book = self
        book.open[at].looked = true
        if !open[at].isOn {
            book.open[at].side = side
        }
        return book
    }

    /// Whether the shown school was seen closed or remote for the offered day, though its row has gone again.
    private func hasSeenClosing(for offer: CallItOffer, _ input: MySchoolInput) -> Bool {
        return closings.contains(CallItAsked(school: input.record.id, day: offer.day))
    }

    /// Where the shown school's pick for the offered day is among those that wait; nil with none made.
    private func place(of offer: CallItOffer, _ input: MySchoolInput) -> Int? {
        return open.firstIndex { $0.school == input.record.id && $0.day == offer.day }
    }

    /// What there is to do about flakes on the pick of an offered day, or why there is nothing; nil where nothing is
    /// said of them: a chance under 20% or over 80% with none on, and no amount that fits (under 200 left while another
    /// pick waits). Before a side is picked it says what there would be.
    ///
    /// Once a closing was seen for its day, by the pick (`CallItPick.posted`) or before it was made (`closings`), flakes are
    /// neither put on nor sold, also where the row has gone again and picks are open: the chance shown was made without it, so its price is not what they are worth.
    func card(_ offer: CallItOffer, _ input: MySchoolInput) -> CallItCard? {
        let pick = place(of: offer, input).map { open[$0] }
        let hasPrice = isLive(input) && pick?.posted != true && !hasSeenClosing(for: offer, input)
        if let made = pick, made.flakes > 0 {
            return made.sold.map { CallItCard.sold($0) } ?? .on(price: hasPrice ? made.price(at: offer.percent) : nil)
        }
        guard CallIt.chances.contains(offer.percent) else {
            return nil
        }
        let used = CallItEvenings.used(evenings, for: offer.day)
        // A pick kept from before there were evenings has flakes on it and is not among them.
        if used.contains(offer.day) || open.contains(where: { $0.day == offer.day && $0.flakes > 0 }) {
            return .elsewhere
        }
        guard used.count < CallIt.eveningsMost else {
            return .used
        }
        let amounts = CallIt.amounts(of: flakes)
        guard !amounts.isEmpty else {
            return nil
        }
        return hasPrice ? .amounts(amounts) : .paused
    }

    /// Whether the person has ever had flakes on a pick, as far as is kept.
    var hasPut: Bool {
        return evenings != nil || open.contains { $0.flakes > 0 } || past.contains { $0.flakes > 0 }
    }

    /// The book with an amount of flakes put on the pick of the school of a screen's input, at the chance shown now,
    /// which is then the pick's. `wins` is what the page said a right pick brings. The same book where that is not the
    /// number any more, and where the amount is none of those the card has (`card`).
    public func putting(_ amount: Int, for wins: Int, in input: MySchoolInput) -> CallItBook {
        guard let offer = offer(input), let at = place(of: offer, input), case .amounts(let amounts)? = card(offer, input), amounts.contains(amount),
              CallIt.brings(amount, on: open[at].side, percent: offer.percent) == wins else {
            return self
        }
        var book = self
        book.open[at].percent = offer.percent
        book.open[at].flakes = amount
        book.flakes -= amount
        book.evenings = CallItEvenings.adding(offer.day, to: evenings)
        return book
    }

    /// The book with the flakes on the shown school's pick sold, all of them. `price` is what stood on the button. The
    /// same book where that is not the price any more, and where nothing can be sold (`card`). The pick stays, free, and
    /// the evening is used.
    public func selling(for price: Int, in input: MySchoolInput) -> CallItBook {
        guard let offer = offer(input), let at = place(of: offer, input), card(offer, input) == .on(price: price) else {
            return self
        }
        var book = self
        book.open[at].sold = price
        book.flakes += price
        book.fill()
        return book
    }
}

// What is kept in the settings store --------------------------------------------------------

/// The book as it is kept: JSON, under one key. Not public, like every stored form. What was added since
/// the first form is optional (a pick's `posted`, `looked`, `flakes`, `sold` and `unfound`, a past one's `ended`, `shifted`,
/// `flakes`, `sold` and `said`, the record's `best`, `sure` and `year`, the `evenings`, the `closings`), so the version is still 1 and a text
/// kept before reads. A pick with no `flakes` is of before there were amounts and has 100; a free one is kept
/// with 0. What a pick pays is not kept: it is worked out from its percent and its flakes, by the rules now.
private struct KeptBook: Codable {
    let version: Int
    let flakes: Int
    let streak: Int
    /// The record; what is missing or does not read is made from the rows.
    let best: Kept<Int>?
    let sure: Kept<Int>?
    let year: Kept<KeptYear>?
    let evenings: Kept<KeptEvenings>?
    let closings: [Kept<KeptClosing>]?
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

private struct KeptEvenings: Codable {
    /// The calendar year their school year begins in.
    let from: Int
    let days: [String]
}

/// A closing seen for a day to come.
private struct KeptClosing: Codable {
    let school: String
    let day: String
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
    let looked: Bool?
    let flakes: Int?
    let sold: Int?
    let unfound: Bool?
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
    let flakes: Int?
    let sold: Int?
    let said: Bool?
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
                posted: pick.posted,
                looked: pick.looked,
                flakes: pick.flakes,
                sold: pick.sold,
                unfound: pick.isUnfound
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
                shifted: pick.shifted,
                flakes: pick.flakes,
                sold: pick.sold,
                said: pick.said
            ))
        }
        let counts = year.map { Kept(KeptYear(from: $0.from, told: $0.told, yours: $0.yours, forecasts: $0.forecasts, aside: $0.aside)) }
        return try? JSONEncoder().encode(
            KeptBook(
                version: CallItBook.version, flakes: flakes, streak: streak, best: Kept(best), sure: sure.map { Kept($0) }, year: counts,
                evenings: evenings.map { Kept(KeptEvenings(from: $0.from, days: $0.days)) },
                closings: closings.isEmpty ? nil : closings.map { Kept(KeptClosing(school: $0.school, day: $0.day)) }, open: picks, past: settled
            )
        )
    }

    /// The flakes put on a stored pick, waiting or settled; nil for ones that are not ours: no amount there is, or sold
    /// with none on, for nothing or for more than any sale brings.
    private static func amount(_ flakes: Int?, sold: Int?) -> Int? {
        let amount = flakes ?? CallIt.oldAmount
        guard amount == 0 || CallIt.amounts.contains(amount) else {
            return nil
        }
        if let price = sold, flakes == nil || amount == 0 || price < 1 || price > CallIt.soldMost {
            return nil
        }
        return amount
    }

    /// The evenings as they were kept, or nil for ones that are not ours: more than there can be, a day twice, or one of
    /// another school year.
    private static func evenings(_ kept: KeptEvenings) -> CallItEvenings? {
        guard kept.days.count <= CallIt.eveningsMost, Set(kept.days).count == kept.days.count, kept.days.allSatisfy({ schoolYear(of: $0) == kept.from }) else {
            return nil
        }
        return CallItEvenings(from: kept.from, days: kept.days)
    }

    /// The game in its stored form; nil for bytes that are not one, or whose flakes or streak are out of
    /// range. A pick that does not read, waiting or settled, is left out alone: the rest is still the
    /// person's. So is a part of the record, which is then made from the settled picks, as it is for a game kept
    /// before there was one; and the evenings, which are then none.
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
                  pick.before.map({ $0.noSchool >= 0 && $0.noSchool <= CallItBook.daysMost }) ?? true,
                  let amount = CallItBook.amount(pick.flakes, sold: pick.sold) else {
                continue
            }
            book.open.append(
                CallItPick(
                    school: pick.school,
                    day: pick.day,
                    side: pick.closed ? CallSide.closed : CallSide.open,
                    percent: pick.percent,
                    flakes: amount,
                    sold: pick.sold,
                    isUnfound: pick.unfound,
                    zone: pick.zone,
                    index: pick.index,
                    directory: DirectoryStamp(generatedOn: pick.directory.generatedOn, schools: pick.directory.schools, districts: pick.directory.districts),
                    before: pick.before.map { CallItCount(season: $0.season, since: $0.since, through: $0.through, noSchool: $0.noSchool) },
                    eve: pick.eve,
                    posted: pick.posted,
                    looked: pick.looked
                )
            )
        }
        for pick in kept.past.compactMap({ $0.item }) {
            guard isSchoolId(pick.school), siteDayStart(pick.day) != nil, pick.percent >= 1, pick.percent <= 99,
                  pick.ended.map({ $0 >= 0 && $0 <= CallItBook.flakesMost }) ?? true, let amount = CallItBook.amount(pick.flakes, sold: pick.sold) else {
                continue
            }
            book.past.append(
                CallItPast(
                    school: pick.school,
                    day: pick.day,
                    side: pick.closed ? CallSide.closed : CallSide.open,
                    percent: pick.percent,
                    flakes: amount,
                    sold: pick.sold,
                    end: pick.right.map { $0 ? CallItEnd.won : CallItEnd.lost } ?? CallItEnd.returned,
                    ended: pick.ended,
                    shifted: pick.shifted,
                    said: pick.said
                )
            )
        }
        let best = kept.best?.item.flatMap { $0 >= 0 && $0 <= CallItBook.flakesMost ? $0 : nil }
        book.best = max(best ?? longestRun(book.past), book.streak)
        book.sure = kept.sure?.item.flatMap { $0 >= 0 && $0 <= book.best ? $0 : nil }
        book.evenings = kept.evenings?.item.flatMap(CallItBook.evenings)
        book.closings = (kept.closings ?? []).compactMap { $0.item }.filter { isSchoolId($0.school) && siteDayStart($0.day) != nil }
            .prefix(CallIt.closingsMost).map { CallItAsked(school: $0.school, day: $0.day) }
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
