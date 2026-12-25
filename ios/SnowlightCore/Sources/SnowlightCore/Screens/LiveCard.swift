import Foundation

// The live update: a card a person texts once, which then shows on both phones what the app would say of that school
// and that school day at any moment its chat is open (the app's part in Messages, ios/Card). It goes from the
// chance to a new chance, to the closing or the late start once one is posted, and back should that be taken back;
// and it stays about the day it was sent for. When that day is over it keeps its last word, with the day, and asks
// for nothing more.
//
// What it says is read from the files the app reads, by the rules the app reads them by: a row of the closings file
// for the day (`rowOn`), else the day's chance (`schoolOutlook`: a file at most 90 minutes old, a day not under way),
// else, where the closings file can speak for the school, that nothing is on file or when the chance shows up. While
// the first reads are on their way only a posted row is said, as on My School. Where the files say nothing, what this
// card last said on this phone stands in, always with its time (State/CardMemory.swift).
//
// A posted status this card gave is taken back by a closings file alone, one made no earlier than the one that said it:
// a chance read while the closings could not be is no word that school is on again. And no chance is told while no closings
// file has come (`MapCardInput.chances`), nor one drawn as new beside a file of another directory: it then has its own time,
// since a closing may have been posted that nobody could read.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// What a live update shows.
public struct LiveCard: Equatable, Sendable {
    /// "Snowlight", at the card's top.
    public static var app: ShownText {
        return SiteWords.appName
    }

    /// The school's name as My School shows it, its campus after it; nil until it is known.
    public let school: ShownText?
    public let says: Says
    /// The quiet line at the foot: how fresh it is, or that the day is over; nil for none.
    public let foot: ShownText?
    /// What VoiceOver says, whole.
    public let spoken: ShownText
    /// Whether the day is over: no file is read any more.
    public let isOver: Bool
    /// The next instant it changes with no new file; nil for none.
    public let nextChange: Int64?
    /// What is to be kept of it; nil where it says nothing new.
    public let memory: CardMemory?

    public enum Says: Equatable, Sendable {
        /// The files are on their way, and nothing was said before.
        case loading
        case chance(Chance)
        case posted(Posted)
        /// A plain line, and what it is about.
        case plain(ShownText, about: ShownText?)
    }

    public struct Chance: Equatable, Sendable {
        /// "41", or "<1" and ">99" at the ends.
        public let number: ShownText
        public let percent: ShownText
        /// "Chance of no school Tuesday".
        public let meaning: ShownText
        /// 0 to 1, drawn as an amount and never as words.
        public let fraction: Double
        /// Whether it is what the card last said, with nothing newer had yet, or could not be held against the posted
        /// closings: it is then drawn without its color.
        public let isOld: Bool
    }

    public struct Posted: Equatable, Sendable {
        public let status: StatusKey
        /// "Closed", "Delayed start".
        public let word: ShownText
        /// "2-hour delay · Starts at 10:00 AM"; nil where nothing is known of it.
        public let fact: ShownText?
        /// "Tuesday, January 12".
        public let day: ShownText
        /// "Posted 5:42 AM"; nil where the row has no time.
        public let posted: ShownText?
    }

    /// The card of an address this build cannot read.
    public static var unreadable: LiveCard {
        return line(AppWords.updateToSee)
    }

    /// The card of a bubble whose message iOS has not handed over: which school it is of is not known, and a tap opens it.
    public static var untold: LiveCard {
        return line(AppWords.tapToSee)
    }

    /// The cards a card's height is measured by.
    public static var tallest: [LiveCard] {
        return CardTeller.tallest
    }

    private static func line(_ line: ShownText) -> LiveCard {
        return LiveCard(
            school: nil, says: Says.plain(line, about: nil), foot: nil, spoken: CardLines.spoken([line]), isOver: true, nextChange: nil, memory: nil
        )
    }
}

/// The card of a day. `record` is the school's, once it is had; `isMissing` whether the directory was read and does not
/// have it; `memory` what the card last said on this phone.
public func liveCard(_ link: CardLink, record: SchoolRecord?, isMissing: Bool, memory: CardMemory?, _ input: SchoolPageInput) -> LiveCard {
    let files = input.files
    let now = files.now
    let known = record.flatMap { SchoolLines.schoolName($0) }
    let name = known.map { CardLines.whole($0.name, campus: $0.campus) } ?? CardLines.whole(memory)
    let clock = record.flatMap { files.clock(of: $0) } ?? memory?.zone
    let zone = clock.flatMap { isTimeZone($0) ? $0 : nil } ?? memory?.zone
    let teller = CardTeller(link: link, name: name, viewer: files.viewerZone, zone: zone, now: now, online: input.online)

    if let today = zone.flatMap({ localDay(now, $0) }) ?? todayEverywhere(now), link.day < today {
        return teller.over(memory)
    }
    guard let record = record, !isMissing else {
        if isMissing {
            return teller.plain(PickLines.noLongerListed(name))
        }
        return teller.last(memory, isWaiting: !files.settled)
    }
    let read = cardRead(on: link.day, input.reading(record))
    guard let word = read.word, !teller.stands(memory, against: read.closings), teller.maySay(word, files, knowsChance: read.knowsChance, memory: memory) else {
        return teller.last(memory, isWaiting: !files.settled)
    }
    let kept = CardMemory(word: word, name: known?.name.drawnString, campus: known?.campus?.drawnString, zone: zone)
    return teller.new(kept, hasClosings: read.closings != nil, update: read.update(input, viewer: files.viewerZone), turn: read.turn)
}

extension SchoolPageInput {
    /// A school's own input, as its page has it (`SchoolPage`): a closings file of another directory says nothing of it.
    func reading(_ record: SchoolRecord) -> MySchoolInput {
        return MySchoolInput(
            closings: files.closings.flatMap { sameStamp($0.directory, record.directory) ? $0 : nil },
            predictions: files.chances, season: nil, school: record.index, record: record, schoolZone: files.clock(of: record),
            viewerZone: files.viewerZone, now: files.now
        )
    }
}

/// What the files say of a day, and what of them is known.
struct CardRead {
    let word: CardWord?
    /// Whether the predictions file could be asked for the day's chance.
    let knowsChance: Bool
    let closings: ClosingsFile?
    /// The next instant the clock alone changes it.
    let turn: Int64?

    /// The app's update line of the closings file; `turn` is when it stops calling the file live.
    func update(_ input: SchoolPageInput, viewer: String?) -> (state: UpdateState, turn: Int64?)? {
        guard let file = closings, let zone = viewer,
              let state = try? updateState(generatedAt: file.generatedAt, online: input.online, zone: zone, now: input.files.now, heldMs: input.heldMs) else {
            return nil
        }
        return (state, liveTurn(state, generatedAt: file.generatedAtMs, heldMs: input.heldMs, now: input.files.now))
    }
}

/// Reads a day of a school: the posted row, else the chance, else what the closings file can say of it.
func cardRead(on day: String, _ input: MySchoolInput) -> CardRead {
    let record = input.record
    let outlook = schoolOutlook(
        district: record.district?.index, school: record.district == nil ? record.index : nil, directory: record.directory, shipped: true,
        predictions: input.predictions, now: input.now
    )
    let closings = input.closings.flatMap { sameStamp($0.directory, record.directory) ? $0 : nil }
    let zone = outlook?.timeZone ?? input.schoolZone
    var turn = nextTurn(outlook, zone: latestZone(record.state), now: input.now)
    if let clock = zone, isTimeZone(clock), let next = siteNextDay(day), let end = atWall(next, 0, clock), end > input.now {
        turn = earlier(turn, end)
    }
    func read(_ word: CardWord?) -> CardRead {
        return CardRead(word: word, knowsChance: outlook != nil, closings: closings, turn: turn)
    }

    if let file = closings, let row = rowOn(file, day: day, school: input.school) {
        return read(CardWord(kind: CardWord.Kind.posted(row), made: file.generatedAtMs))
    }
    if let found = outlook {
        for shown in [found.today, found.tomorrow] {
            if case .some(.forecast(let forecast)) = shown, forecast.day == day,
               !underWay(day, now: input.now, zone: found.timeZone, buses: forecast.busesAt) {
                turn = earlier(turn, found.generatedAt + predictionsFreshMs + 1)
                return read(CardWord(kind: CardWord.Kind.chance(forecast.noSchool), made: found.generatedAt))
            }
        }
    }
    guard let file = closings, let today = schoolToday(input.now, input.schoolZone) else {
        return read(nil)
    }
    // The chance of the next school day shows up later (`waitLine`), but where the file has tomorrow as no school day.
    let isOffTomorrow = siteNextDay(today) == day && outlook?.tomorrow == DayOutlook.noThreat
    let waits = outlook != nil && nextChance(today)?.day == day && !isOffTomorrow
    return read(CardWord(kind: waits ? CardWord.Kind.waiting : CardWord.Kind.nothing, made: file.generatedAtMs))
}

/// Makes the card of a word, for one card at one moment.
struct CardTeller {
    let link: CardLink
    let name: ShownText?
    let viewer: String?
    let zone: String?
    let now: Int64
    let online: Bool

    /// Whether a posted status this card gave still stands: where no closings file is had that was made at or after the
    /// one that said it.
    func stands(_ memory: CardMemory?, against closings: ClosingsFile?) -> Bool {
        guard let last = memory?.word, case .posted = last.kind else {
            return false
        }
        return closings.map { $0.generatedAtMs < last.made } ?? true
    }

    /// Whether a word of the files may be said yet, as on My School: before the first reads have ended only a posted
    /// row is; that nothing is on file not while what is held is of before a long time away; and not in the
    /// place of a chance this card gave, where only the chances could not be read.
    func maySay(_ word: CardWord, _ files: MapCardInput, knowsChance: Bool, memory: CardMemory?) -> Bool {
        switch word.kind {
        case .posted:
            return true
        case .chance:
            return files.settled
        case .nothing, .waiting:
            if !knowsChance, let last = memory, case .chance = last.word.kind, !hasBegun {
                return false
            }
            return files.settled && files.saysNothing
        }
    }

    /// Whether the card's day is under way, when no chance is given for it any more.
    private var hasBegun: Bool {
        return zone.map { underWay(link.day, now: now, zone: $0, buses: nil) } ?? false
    }

    /// The card of what the files say now.
    func new(_ memory: CardMemory, hasClosings: Bool, update: (state: UpdateState, turn: Int64?)?, turn: Int64?) -> LiveCard {
        let says = self.says(memory.word, isOld: !hasClosings)
        var foot = hasClosings ? update?.state.text : updated(memory.word)
        if case .posted = says, update?.state.live == true {
            // When it was posted says enough.
            foot = nil
        }
        return card(says, foot: foot, nextChange: earlier(turn, update?.turn), memory: memory)
    }

    /// The card of what it last said, with its time: `isWaiting` while the files are on their way.
    func last(_ memory: CardMemory?, isWaiting: Bool) -> LiveCard {
        guard let kept = memory else {
            return isWaiting ? card(LiveCard.Says.loading, foot: nil) : plain(AppWords.cantReach)
        }
        let stale = kept.word.made + predictionsFreshMs + 1
        if case .chance = kept.word.kind, !isWaiting, now >= stale || hasBegun {
            return card(past(kept.word), foot: online ? AppWords.cantReach : SiteWords.liveOffline)
        }
        return card(says(kept.word, isOld: true), foot: updated(kept.word), nextChange: now < stale ? stale : nil)
    }

    /// "Updated 5:02 PM", for a word that is not the newest there is; "Offline" before it while the phone is.
    private func updated(_ word: CardWord) -> ShownText? {
        return viewer.flatMap { try? online ? SiteFormat.updatedAt(word.made, zone: $0, now: now) : SiteFormat.offline(word.made, zone: $0, now: now) }
    }

    /// The card of a day that is over: its last word, with the day.
    func over(_ memory: CardMemory?) -> LiveCard {
        guard let kept = memory else {
            return LiveCard(over: card(LiveCard.Says.plain(day, about: nil), foot: AppWords.dayIsOver))
        }
        switch kept.word.kind {
        case .posted:
            return LiveCard(over: card(says(kept.word, isOld: true), foot: nil))
        case .chance:
            return LiveCard(over: card(past(kept.word), foot: AppWords.dayIsOver))
        case .nothing, .waiting:
            return LiveCard(over: card(LiveCard.Says.plain(AppWords.nothingPosted, about: day), foot: AppWords.dayIsOver))
        }
    }

    /// The card as it is sent (Screens/LiveText.swift): a picture that stays as it is on a phone without the app, so
    /// its foot says the time of what it shows, and nothing in it is still to come.
    func still(_ word: CardWord, when: ShownText?) -> LiveCard {
        if case .waiting = word.kind {
            return card(LiveCard.Says.plain(AppWords.nothingPosted, about: day), foot: when)
        }
        return card(says(word, isOld: false), foot: when)
    }

    /// The faces that need the most room, for a card that keeps one height through all it says (Text/LiveCardView.swift):
    /// a chance and each posted status with all its parts, of the longest day, under a name of two lines.
    static var tallest: [LiveCard] {
        let day = CardLines.longestDay
        guard let link = CardLink(school: HomeSchool(id: CardLines.anySchool), day: day), let noon = atWall(day, 12 * 60, CardLines.anyZone) else {
            return []
        }
        func teller(at now: Int64) -> CardTeller {
            return CardTeller(link: link, name: CardLines.twoLines, viewer: CardLines.anyZone, zone: CardLines.anyZone, now: now, online: false)
        }
        func told(_ kind: CardWord.Kind, at now: Int64) -> LiveCard {
            return teller(at: now).last(CardMemory(word: CardWord(kind: kind, made: now), name: nil, campus: nil, zone: nil), isWaiting: false)
        }
        let posted = [ClosingStatus.closed, .delayed, .remote, .earlyDismissal].map { status in
            told(CardWord.Kind.posted(StatusRow(
                status: status, reason: nil, announcedAt: noon, shiftMinutes: 120, clockMinute: 10 * 60, manual: false, details: []
            )), at: noon + 2 * dayMs)
        }
        // The longest plain line: when a chance shows after a long break.
        let waiting = (try? SiteFormat.waiting(today: CardLines.anotherDay, schoolToday: false, next: NextChance(day: day, shows: day, after: LongBreak.summer))).map {
            teller(at: noon).card(LiveCard.Says.plain($0, about: nil), foot: teller(at: noon).updated(CardWord(kind: CardWord.Kind.nothing, made: noon - 2 * dayMs)))
        }
        return [told(CardWord.Kind.chance(1), at: noon - dayMs)] + posted + [waiting].compactMap { $0 }
    }

    func plain(_ line: ShownText) -> LiveCard {
        return card(LiveCard.Says.plain(line, about: nil), foot: nil)
    }

    private var day: ShownText {
        return (try? AppFormat.dayLine(link.day)) ?? AppWords.nothingPosted
    }

    private func says(_ word: CardWord, isOld: Bool) -> LiveCard.Says {
        switch word.kind {
        case .chance(let value):
            guard let number = try? SiteFormat.chanceNumber(value), let meaning = try? SiteFormat.chanceOn(link.day) else {
                return LiveCard.Says.plain(AppWords.cantReach, about: nil)
            }
            return LiveCard.Says.chance(LiveCard.Chance(number: number, percent: AppWords.percent, meaning: meaning, fraction: value, isOld: isOld))
        case .posted(let row):
            let line = try? SchoolLines.statusLine(row, on: PostedDay.today, now: now, zone: viewer, date: link.day)
            return LiveCard.Says.posted(LiveCard.Posted(
                status: statusKey(row.status), word: SiteWords.statusLine(row.status).on, fact: line?.detail, day: day, posted: line?.posted
            ))
        case .nothing:
            return LiveCard.Says.plain(AppWords.nothingPosted, about: day)
        case .waiting:
            guard let clock = zone, let today = localDay(now, clock), let next = nextChance(today), next.day == link.day,
                  let line = try? SiteFormat.waiting(today: today, schoolToday: isSchoolDay(today), next: next) else {
                return LiveCard.Says.plain(AppWords.nothingPosted, about: day)
            }
            return LiveCard.Says.plain(line, about: nil)
        }
    }

    /// An old chance in words, with no ring: "41% at 5:02 PM".
    private func past(_ word: CardWord) -> LiveCard.Says {
        guard case .chance(let value) = word.kind, let meaning = try? SiteFormat.chanceOn(link.day), let chance = try? SiteFormat.chance(value) else {
            return LiveCard.Says.plain(day, about: nil)
        }
        let when = viewer.flatMap { CardLines.at(chance, word.made, zone: $0, now: now) }
        return LiveCard.Says.plain(when ?? chance, about: meaning)
    }

    private func card(_ says: LiveCard.Says, foot: ShownText?, nextChange: Int64? = nil, memory: CardMemory? = nil) -> LiveCard {
        return LiveCard(
            school: name, says: says, foot: foot, spoken: CardLines.spoken(LiveCard.words(name, says, foot)), isOver: false, nextChange: nextChange, memory: memory
        )
    }
}

extension LiveCard {
    /// A card whose day is over.
    fileprivate init(over card: LiveCard) {
        self.init(school: card.school, says: card.says, foot: card.foot, spoken: card.spoken, isOver: true, nextChange: nil, memory: nil)
    }

    /// What VoiceOver says of a card, part by part.
    fileprivate static func words(_ name: ShownText?, _ says: Says, _ foot: ShownText?) -> [ShownText] {
        var parts: [ShownText?] = [name]
        switch says {
        case .loading:
            parts.append(AppWords.loading)
        case .chance(let chance):
            parts.append(CardLines.chance(chance.number, chance.percent, chance.meaning))
            // The words "Updated 5:02 PM" only where it is not new: what is new needs no time read out.
            parts.append(chance.isOld ? foot : nil)
        case .posted(let posted):
            parts += [posted.word, posted.fact, posted.day, posted.posted, foot]
        case .plain(let line, let about):
            parts += [line, about, foot]
        }
        return parts.compactMap { $0 }
    }
}
