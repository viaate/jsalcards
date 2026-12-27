import Foundation

// The run of My School's reads (route-to-phone steps 7 and 11, R36): which file to read next, what
// an answer changes, what the screen shows and when to look again. All of it is a function of
// what happened and when, on the phone's two clocks (`LiveMoment`): no clock is read here, no
// timer set, nothing fetched. State/RootedRun.swift keeps the one there is and asks each live file
// of one of the two live roots; the kit's loop (Net/LiveSchool.swift) only does what each step
// says: start the reads it asks for, show its model, wake when it says, and hand every answer
// back. Held on fake clocks (LiveRunTests).
//
// What it holds to:
//
//   - with no school, nothing is read (LR-17); with one, only while the app is in front. The one
//     exception is a map of the whole country seen with no school picked, on the Map tab after "Not now"
//     or behind Pick on the open iPhone Duo (R36f): the two live files it draws are then read, at their own
//     pace, and nothing else is: not the site's list, not a record, and the season file only while a
//     school's page is open over it;
//   - the live files at the site's pace (State/LiveSchedule.swift), the first reads and what the
//     screen says until then as the site's `settled` (State/LiveHold.swift);
//   - one day's file, the fourth of the live files, is no concern of this run: State/DayRun.swift reads it, for the
//     game alone, while a pick waits for that day; nor is the weather outside, which State/WeatherRun.swift reads and
//     the pages are told beside the rest (`weather`); nor are the schools that said they are open;
//   - a live file still not had, because its read brought nothing, is read again 1, 2, 4, 8 and
//     16 s after (app/school.ts `readAgain`), beside its own pace; and again from the start when
//     the app comes back to the front or the phone back online with nothing held (the app's
//     rule: a person who turned the Wi-Fi on and came back sees the day at once);
//   - the chance comes back with the closings (lead, Dec 25, 2026): with the phone back online, and on "Try
//     again", every live file kept is asked for at once, held or not; so is, on coming to the front, each one
//     whose last answer is older than its own pace, however lately a read of it failed; and once the closings
//     file is had again after a read that failed, whatever else had failed with it. One read each: one on its
//     way is that read, or is given up for it, a host that said "too many" is given its time, and one that
//     brings nothing is tried again as one never had is;
//   - the school's record, in up to three reads, each naming the next: the site's list of
//     its files, the details index, the shard (Files/SiteFiles.swift, Files/DetailsFiles.swift).
//     Until one try brings it the tries go on, 1 s after one fails, then twice as long each time,
//     at most 30 s (app/tries.ts `TRY_TIMES`), each from the list again: a hashed file that is
//     gone is most often one a newer deploy has replaced. The three must be of one directory;
//   - a school the directory does not have, by a list read anew, is looked for again every ten
//     minutes: it may be in the next edition. Until then `schoolGone` says so; the next saved school
//     is then shown, or with none left the Pick screen (State/ChosenSchools.swift), and the same
//     one picked again is looked for at once;
//   - the saved schools a directory has lost before (`look(for:)`) are looked for once in each
//     directory the shown school's record is read of, in the index that read brought and with at most
//     one shard each, after that record and never in its way. One that does not come is not asked
//     for again until the next directory. `directory` tells the kit what was found and lost;
//   - an edition change: a closings or predictions file of another directory than the record's
//     says nothing of the school (its place is of one directory only), so the list and the record
//     are read again at once, then, while the site still serves the record's own directory,
//     a minute later and twice as long each time, at most ten minutes. The record held stays
//     until another takes its place, and a closings file of another directory is not shown: until then the last one
//     of the record's own directory goes on telling what it has posted for the school, with its age, and no chance
//     leads for that day (State/KeptRules.swift, rule 12). The school's clock goes on being told from the
//     predictions file held, though the new record comes before one of its directory. A record read again for its age
//     alone is not taken from another directory before a live file is of that one: the files held would then say
//     nothing of the school;
//   - an answer that comes late (the read was given up, or the school changed since) changes
//     nothing it is not about: a live file is taken whenever it is newer, whichever read brought
//     it; a record is taken only for the school now shown;
//   - a read still on its way past its timeout, on either clock (a night in the background),
//     is given up and asked for again when due;
//   - the system may end a read on its way when the app is put away. One for something never
//     had, begun before the app left the front and brought to nothing since, says nothing of the
//     network: it is no try, and starts over the moment the app is in front (the app's rule), so
//     a person who opens the app, puts it away and comes back is not told the data cannot be
//     reached before it was asked for again;
//   - a status posted for the school's day is shown as soon as the closings file and the record
//     have it, and does not wait for the predictions file, by far the larger of the two: on a
//     slow network the person sees "Closed" and not up to a minute of shapes (the app's rule; the
//     site's panel waits for both). The day is then the one that is every contiguous US clock's
//     (`unreadZone`), so what the predictions file brings never changes it;
//   - back after longer away than a file counts as live (a night), what is held says nothing of
//     today, so the app never says from it that nothing is on file: the shapes stand in that
//     line's place until the first reads since have ended, as when the app is opened (and where
//     one was lost at once with the phone online, the one a second after it). What was posted for
//     today is shown meanwhile;
//   - a read made on coming back, of a file held, that brings nothing is tried again 1, 2, 4, 8
//     and 16 s after as one never had is: a phone just woken often loses its first reads with the
//     connections of the night before, and a minute is long when the school may have closed.
//
// Nothing here is kept past the app's life but what State/KeptRules.swift lets the phone keep (lead ruling
// R39): the kit reads those copies as a school is shown (`opens`, `opened`), and keeps what the reads
// bring (`copy(of:)`). What they say of any school is State/KeptPages.swift's. The record of the school shown is one: with it the name is there at once and the
// closings file alone can say "Closed". While the directory changes, a copy that goes with the record stays until
// the new record is had, and the file held is then read once more, whole, to be kept (`comesWhole`; rule 13).

/// Where a read goes.
public enum LiveSource: Equatable, Sendable {
    /// One of the live files.
    case live(LiveFile)
    /// The site's list of its files; `again` for one read now, whatever list is kept.
    case files(again: Bool)
    /// A file of the site.
    case site(SiteFileName)
}

/// A read the run asks for.
public struct LiveAsk: Equatable, Sendable {
    public let source: LiveSource
    /// How long the read may take, in seconds.
    public let seconds: Double
    /// Which read this is: an answer to another than the last asked for is late.
    let ticket: Int
    /// What the read is for.
    let part: Part
    /// Whether it is one of the quick reads of a live file wanted, after one that brought nothing.
    let isQuick: Bool

    enum Part: Equatable, Sendable {
        case live(LiveFile)
        case list
        case index
        /// The shard of the school with this id.
        case shard(String)
        /// The shard of a saved school the directory had lost, by its id.
        case missing(String)
    }

    /// What a read's bytes bring, read and checked: the work of the read, to be done off the
    /// main thread; nil for bytes that are not the file (half a file, a page in its place).
    public func decode(_ data: Data) -> LiveBrought? {
        switch part {
        case .live(.closings):
            return ClosingsFile.decode(data).map { LiveBrought(what: .closings($0)) }
        case .live(.predictions):
            return PredictionsFile.decode(data).map { LiveBrought(what: .predictions($0)) }
        case .live(.season):
            return SeasonFile.decode(data).map { LiveBrought(what: .season($0)) }
        case .live(.day(let day)):
            return DayFile.decode(data, of: day).map { LiveBrought(what: .day($0)) }
        case .live(.opens):
            return OpensFile.decode(data).map { LiveBrought(what: .opens($0)) }
        case .live(.weatherNow):
            return WeatherNow.decode(data).map { LiveBrought(what: .weatherNow($0)) }
        case .live(.busHour):
            return BusHour.decode(data).map { LiveBrought(what: .busHour($0)) }
        case .live(.habits(let part)):
            return HabitFile.decode(data, part: part).map { LiveBrought(what: .habits($0)) }
        case .live(.standing(let stamp)):
            return stamp.decode(data).map { LiveBrought(what: .standing($0)) }
        case .live(.part):
            return nil
        case .list:
            return SiteFiles.decode(data).map { LiveBrought($0) }
        case .index:
            return parseShardIndex(JSONValue.read(data)).map { LiveBrought(what: .index($0)) }
        case .shard(let id), .missing(let id):
            guard let shard = parseShard(JSONValue.read(data)) else {
                return nil
            }
            return LiveBrought(what: .shard(shard.directory, shard.record(of: id)))
        }
    }
}

/// What a read brought, checked.
public struct LiveBrought: Equatable, Sendable {
    enum What: Equatable, Sendable {
        case closings(ClosingsFile)
        case predictions(PredictionsFile)
        case season(SeasonFile)
        case day(DayFile)
        case opens(OpensFile)
        case weatherNow(WeatherNow)
        case busHour(BusHour)
        case habits(HabitFile)
        case standing(StandingFile)
        case list(SiteFiles)
        case index(DetailsIndex)
        /// A shard's directory, and the record of the school asked for; nil where it has none.
        case shard(DirectoryStamp, SchoolRecord?)
    }

    let what: What

    init(what: What) {
        self.what = what
    }

    /// The site's list, which the kit's one reader of it hands on checked.
    public init(_ files: SiteFiles) {
        what = What.list(files)
    }
}

/// How a read ended, as the kit tells it.
public enum LiveEnd: Equatable, Sendable {
    /// A file, checked.
    case brought(LiveBrought)
    /// The host said the file held has not changed (a 304).
    case unchanged
    /// The host said too many (a 429).
    case tooMany
    /// All of an answer came, and it is not the file.
    case wrong
    /// Anything else: no answer, an error, or one cut off.
    case failed
}

/// Who a run of the reads reads for.
public enum LiveReader: Equatable, Sendable {
    /// The app: the files of the whole country.
    case app
    /// A widget, which has moments to read in and little room: the school's own part of the chances, and no season file.
    case widget
    /// A live card in Messages: the same, for as long as the card is on the screen. Where the host has no such part it
    /// goes by the whole file, so a card is never without its number for want of one.
    case card
}

/// What there is to do at a moment.
public struct LiveStep: Equatable, Sendable {
    /// The reads to start now.
    public let asks: [LiveAsk]
    /// What My School shows; nil only with no school.
    public let model: MySchoolModel?
    /// How long until the next step, in milliseconds, always more than 0; nil for none (no
    /// school, or the app not in front): the next event is the next step.
    public let wake: Int64?
}

/// The run of the reads.
public struct LiveRun {
    /// The waits of a live file still not had (school.ts `readAgain`).
    static let quickWaits: [Int64] = [1_000, 2_000, 4_000, 8_000, 16_000]
    /// How soon a read fails that was lost with its connection, and not given up or kept waiting.
    static let lostWithin: Int64 = 3_000
    /// The first and the longest wait between tries for the record (tries.ts `TRY_TIMES`).
    static let recordWait: Int64 = 1_000
    static let recordWaitMost: Int64 = 30_000
    /// How long until a school the directory does not have is looked for again.
    static let goneWait: Int64 = 600_000
    /// The first and the longest wait between looks for a new edition.
    static let editionWait: Int64 = 60_000
    static let editionWaitMost: Int64 = 600_000
    /// How long the shapes of a page stand before it says that it is still loading: each of the two live roots has
    /// then had its wait (LiveRoots.wait), so a network that blocks the first alone has most often brought the page by then.
    static let slowAfter: Int64 = 2 * LiveRoots.wait
    /// How long a try asked for by hand is shown at the least, and so how soon the next one may follow.
    static let againWait: Int64 = 2_000

    /// A read on its way.
    private struct OnWay: Equatable {
        let ask: LiveAsk
        let began: LiveMoment
        /// Whether the app has left the front since it began.
        var wasAway = false
    }

    /// A wait since a moment.
    struct Wait: Equatable {
        let since: LiveMoment
        let ms: Int64

        /// How long is left of it, on whichever clock has less left.
        func left(at now: LiveMoment) -> Int64 {
            return max(0, min(ms - (now.monotonic - since.monotonic), ms - (now.wall - since.wall)))
        }
    }

    /// The weather outside, as State/WeatherRun.swift has it: the pages say it, a widget (`told`) does not.
    var weather = OutsideWeather()
    /// What has been read of the past, as State/PastRun.swift has it: for the app's own pages alone.
    var past = PastFiles()
    private var hold = LiveHold()
    /// The phone's copies of the live files, each until the network has answered for it.
    private var copies = KeptHold()
    /// Whether a read of the closings file has ended by itself, with an answer or a failure. One only given up says
    /// nothing here: the wall clock alone may have run it past its time (`KeptRules`, rule 3).
    private var closingsAnswered = false
    /// When the copies may next say something else by the clock alone, where they say nothing now.
    private var copyTurn: Int64?
    /// The read that last brought each file held.
    private var stood: [LiveFile: Int] = [:]
    /// The directory the phone's copy of each live file is of, as far as this launch knows.
    private var onPhone: [LiveFile: DirectoryStamp] = [:]
    /// The files held that the phone has no copy of, since the one it has stays for now (`KeptRules`, rule 13).
    private var heldBack: Set<LiveFile> = []
    private var schedule = LiveSchedule()
    private var inFront = false
    /// The app has come to the front since the last step.
    private var returned = false
    /// When a step last found the app in front.
    private var lastInFront: LiveMoment?
    /// Back after longer away than a closings file counts as live: the files held from before
    /// whose first read since has not ended.
    private var heldFromBefore: Set<LiveFile> = []
    /// The files held that were asked for at once, on coming back or by hand, with no answer yet.
    private var unanswered: Set<LiveFile> = []
    /// When each file was last answered for, by itself or the word that it has not changed; and the files whose
    /// last read brought nothing.
    private var answered: [LiveFile: LiveMoment] = [:]
    private var failed: Set<LiveFile> = []
    private var tickets = 0
    private var onWay: [LiveFile: OnWay] = [:]
    /// The next quick read of a file not had, and how many were made.
    private var quick: [LiveFile: Wait] = [:]
    private var quickMade: [LiveFile: Int] = [:]

    private var school: HomeSchool?
    /// Whether the whole country's map is seen, and a school's page over it (`country`).
    private var seesCountry = false
    private var opensPage = false
    /// What the schools that said they are open have said: another run's reads (State/OpensRun.swift), for the page.
    var opens: OpensWord?
    private var list: SiteFiles?
    private var index: DetailsIndex?
    private var recordHeld: SchoolRecord?
    /// Whether the record held is the phone's own copy, which no read of this launch has brought, and
    /// whether it is to be read again for its age alone (`KeptRules.renews`).
    private var recordIsKept = false
    private var recordRenews = false
    /// Whether the site's list is still to be read, the record being the phone's copy: once a launch, for
    /// the roots it names (State/RootedRun.swift), which nothing else would tell, and as the way to the index
    /// where a saved school lost before is still to be looked for (`seeks`).
    private var listIsWanted = false
    /// The read that brought the record held.
    private var recordTicket: Int?
    /// The copies being read from the phone, and since when.
    private var opening: [KeptItem: LiveMoment] = [:]
    private var recordOnWay: OnWay?
    /// Whether a try for the record of the school shown has ended, with it or without.
    private var recordTried = false
    /// Whether the list is to be read anew: a list the kit kept, or has on its way, will do only
    /// for a school's first try, never after a failure, a change or a read given up.
    private var listAnew = false
    /// Whether the list or the index held was read for a school shown before this one: a newer
    /// deploy may have replaced the files they name since.
    private var isKept = false
    /// The tries that brought nothing since the last that did, and the wait before the next.
    private var recordFailures = 0
    private var recordNext: Wait?
    /// Whether the directory last read has no such school.
    private var gone = false
    /// The saved schools lost before, those looked for in the directory of `lookedIn`, and those it has.
    private var missing: [HomeSchool] = []
    private var looked: Set<String> = []
    private var lookedIn: DirectoryStamp?
    private var back: [HomeSchool] = []
    /// Whether a live file is of another directory than the record's, and which ones the list
    /// was read again for.
    private var stale = false
    private var staleFor: [DirectoryStamp] = []
    /// The last try asked for by hand (`again`), and whether it still waits for its closings file and its record.
    private var askedAgain: Wait?
    private var awaitsClosings = false
    private var awaitsRecord = false
    /// Since when the page has been only shapes, on the clock that only moves forward.
    private var shapesSince: Int64?

    /// Who it reads for (State/RootedRun.swift): the app alone has the season file.
    private let reader: LiveReader

    public init() {
        reader = LiveReader.app
    }

    init(for reader: LiveReader) {
        self.reader = reader
    }

    /// Whether its reading is over in moments, so the site's list and a record kept long are not read anew.
    private var isShort: Bool {
        return reader == LiveReader.widget
    }

    /// The newest closings file taken, for the map and the game; nil before one comes.
    public var closings: ClosingsFile? {
        return hold.closings
    }

    /// The newest predictions file taken.
    public var predictions: PredictionsFile? {
        return hold.predictions
    }

    /// The last season file taken.
    public var season: SeasonFile? {
        return hold.season
    }

    /// The record of the school shown; nil until it is read.
    public var record: SchoolRecord? {
        return recordHeld
    }

    /// Whether this launch's first reads of the closings and predictions files have ended, as at the last step:
    /// what every other school's row, card and page goes by, whatever is still on its way for the home school.
    /// Not what leads My School, which may be told from the phone's copies while the reads are still on their
    /// way. False with neither a school nor the country's map.
    public private(set) var filesSettled: Bool = false

    /// Whether the closings file could not be read when it was last asked for, or a predictions file never had could
    /// not: what the map lights by. Not from the network's return until a read since has failed too.
    public var isCut: Bool {
        return failed.contains(.closings) || (failed.contains(.predictions) && !has(.predictions))
    }

    /// Whether they have, and the page they alone give of the school shown no longer waits for anything: what
    /// the game goes by, which is that school's. False with no school.
    public private(set) var settled: Bool = false

    /// What the phone's copies may say of any school, and the last files of the directory before, as at the last step
    /// (State/KeptPages.swift); nil once the network has answered for them, or where there are none, and with neither a
    /// school nor the country's map.
    public private(set) var keptPages: KeptPages?

    /// Whether the chances of the predictions file held are over, as at the last step (`LiveHold.chanceIsOver`):
    /// what the other schools' rows, cards and pages go by too.
    public private(set) var chanceIsOver: Bool = false

    /// Whether a try asked for by hand is on its way, as at the last step: the page's button waits for its end.
    public private(set) var isTrying: Bool = false

    /// Whether a file held is of before a long time away, its first read since not ended: nothing held then says that
    /// nothing is on file, of the school shown (`shown`) or of any other (State/FilesFromBefore.swift).
    public var isFromBefore: Bool {
        return !heldFromBefore.isEmpty
    }

    /// How long the closings file held has been held, in milliseconds, from when the phone first had it: what My
    /// School's update line goes by. 0 with none.
    public func closingsHeld(at now: LiveMoment) -> Int64 {
        return hold.closingsHeld(at: now)
    }

    /// Whether the site's directory, read whole, has no school with the id shown.
    public var schoolGone: Bool {
        return gone
    }

    /// What the site's directory says of the saved schools asked for: nothing until it is read.
    public var directory: DirectoryWord {
        guard let shown = school else {
            return DirectoryWord()
        }
        // A copy is no word of the directory's: it was one, once.
        return DirectoryWord(lost: gone ? shown : nil, found: (recordHeld == nil || recordIsKept ? [] : [shown]) + back)
    }

    // What happens ----------------------------------------------------------------------------

    /// The school My School shows; nil for none, and then nothing is read. One shown already changes
    /// nothing, but where the directory had no such school: it was picked again, so it is looked
    /// for at once, as any school picked is.
    public mutating func show(_ next: HomeSchool?) {
        guard next != school || gone else {
            return
        }
        school = next
        recordHeld = nil
        recordIsKept = false
        recordRenews = false
        listIsWanted = false
        recordTicket = nil
        gone = false
        stale = false
        staleFor = []
        recordTried = false
        listAnew = false
        recordFailures = 0
        recordNext = nil
        askedAgain = nil
        shapesSince = nil
        // The list and the index are no school's own: a read of one goes on. A shard is.
        isKept = list != nil || index != nil
        switch recordOnWay?.ask.part {
        case .shard?, .missing?:
            recordOnWay = nil
        case .live?, .list?, .index?, nil:
            break
        }
        back = []
    }

    /// The saved schools an earlier directory had lost: each is looked for once in the next one read.
    public mutating func look(for lost: [HomeSchool]) {
        missing = lost
        back = back.filter { lost.contains($0) }
    }

    /// Whether a map of the whole country is seen, which has its lights with no school picked; `page` while any
    /// school's page is open over it, whose school year the season file tells.
    public mutating func country(_ now: Bool, page: Bool = false) {
        seesCountry = now
        opensPage = now && page
    }

    /// The live files to keep reading: all of them for a school, but for the season file where it is told a widget
    /// or a card alone; the country's two for its map alone.
    private var kept: [LiveFile] {
        if school != nil || opensPage {
            return reader == LiveReader.app ? LiveFile.always : LiveHold.settling
        }
        return seesCountry ? LiveHold.settling : []
    }

    /// The phone's copies the kit is about to read: the network is asked for what they are of once each has
    /// come, or `KeptRules.openWait` has passed.
    public mutating func opens(_ items: [KeptItem], at now: LiveMoment) {
        for item in items {
            opening[item] = now
        }
    }

    /// A copy the phone kept came, or none that reads (nil). False where it is not taken: something newer is
    /// had by now, or it is of a school no longer shown.
    @discardableResult
    public mutating func opened(_ item: KeptItem, _ brought: KeptBrought?, at now: LiveMoment) -> Bool {
        opening[item] = nil
        guard let found = brought, found.copy.item == item else {
            if isHanded, let shown = school, item == KeptItem.record(shown) {
                // The phone has no copy of it: its shard is read once more, for the bytes one is made of.
                recordRenews = true
            }
            return false
        }
        switch (item, found.what) {
        case (.record(let of), .record(let record)):
            guard of == school, recordHeld == nil, !gone else {
                if of == school, isHanded {
                    recordRenews = !isShort && KeptRules.renews(held: found.copy.held, now: now.wall)
                }
                return false
            }
            recordHeld = record
            recordIsKept = true
            // With a list or an index in hand the roots are known, and a school lost before is looked for in it. A widget's
            // short reading would be over before either came, each time anew: it reads the record again only where the
            // files are of another directory, and goes by the two roots the app was built with.
            listIsWanted = !isShort && list == nil && index == nil
            recordRenews = !isShort && KeptRules.renews(held: found.copy.held, now: now.wall)
            lookForEdition()
            return true
        case (.live(let file), .closings), (.live(let file), .predictions), (.live(let file), .season):
            guard !has(file) else {
                return false
            }
            copies.take(found, at: now)
            onPhone[file] = found.directory
            return true
        default:
            return false
        }
    }

    /// The record of the school just shown, which the app has from elsewhere: its page was open, or its row or
    /// card seen (State/RecordRun.swift). It takes the place a copy of the phone's would, so the school keeps
    /// its name and its day as it is made the home school. As a copy, it is no word of the directory's.
    public mutating func handed(_ record: SchoolRecord) {
        guard record.id == school?.id, recordHeld == nil, !gone else {
            return
        }
        recordHeld = record
        recordIsKept = true
        listIsWanted = list == nil && index == nil
        lookForEdition()
    }

    /// Whether the record held is one that was handed on, or the phone's copy: no read of this run has brought it.
    private var isHanded: Bool {
        return recordHeld != nil && recordIsKept
    }

    /// The copy to keep of what a read brought, once `ended` has heard of it; nil for nothing to keep.
    /// `tag` is the one its host gave it, with that root.
    func copy(of body: Data, tag: KeptTag?, from ask: LiveAsk, at now: LiveMoment) -> KeptCopy? {
        switch ask.part {
        case .shard(let id):
            guard recordTicket == ask.ticket, id == school?.id else {
                return nil
            }
            return KeptCopy(item: KeptItem.record(HomeSchool(id: id)), held: now.wall, made: nil, tag: nil, body: body)
        case .live(let file):
            guard stood[file] == ask.ticket, !heldBack.contains(file), let since = hold.since[file] else {
                return nil
            }
            return KeptCopy(item: KeptItem.live(file), held: since.wall, made: made(file), tag: tag, body: body)
        case .list, .index, .missing:
            return nil
        }
    }

    /// Whether the phone keeps the file just taken, or goes on with the copy it has (`KeptRules`, rule 13).
    private mutating func keep(_ file: LiveFile) {
        guard let directory = directory(of: file) else {
            return
        }
        if KeptRules.staysOnPhone(onPhone[file], record: recordHeld?.directory, newer: directory) {
            heldBack.insert(file)
        } else {
            heldBack.remove(file)
            onPhone[file] = directory
        }
    }

    /// Whether the next read of a file is to bring it whole, with no tag sent: the phone has no copy of the one held,
    /// and the reason it was held back for is gone.
    func comesWhole(_ file: LiveFile) -> Bool {
        guard heldBack.contains(file), let directory = directory(of: file) else {
            return false
        }
        return !KeptRules.staysOnPhone(onPhone[file], record: recordHeld?.directory, newer: directory)
    }

    /// The directory of the file held.
    private func directory(of file: LiveFile) -> DirectoryStamp? {
        switch file {
        case .closings:
            return hold.closings?.directory
        case .predictions:
            return hold.predictions?.directory
        case .season:
            return hold.season?.directory
        case .day, .part, .opens, .weatherNow, .busHour, .habits, .standing:
            return nil
        }
    }

    /// When the file held was made, where it says so.
    private func made(_ file: LiveFile) -> Int64? {
        switch file {
        case .closings:
            return hold.closings?.generatedAtMs
        case .predictions:
            return hold.predictions?.generatedAtMs
        case .season, .day, .part, .opens, .weatherNow, .busHour, .habits, .standing:
            return nil
        }
    }

    /// The network has answered for a file, with one or with the word that the one it was told of has not
    /// changed: the phone's copy is held as any file read before would be (`KeptRules`, rule 8), so that
    /// one brought is taken only where it is newer. Beside a file, a copy made later than now is as none; one only
    /// first had later than now, by a clock since set back, is still the newer of the two. True where there was one.
    private mutating func holdCopy(of file: LiveFile, unchanged: Bool, at now: LiveMoment) -> Bool {
        switch file {
        case .closings:
            guard let copy = copies.takeClosings(), unchanged || !KeptRules.isAhead(held: copy.made ?? copy.since.wall, made: nil, now: now.wall) else {
                return false
            }
            hold.hold(copy.held(at: now))
        case .season:
            guard let copy = copies.takeSeason() else {
                return false
            }
            hold.hold(copy.held(at: now))
        case .predictions:
            guard let copy = copies.takePredictions(), unchanged || !KeptRules.isAhead(held: copy.made ?? copy.since.wall, made: nil, now: now.wall) else {
                return false
            }
            hold.hold(copy.held(at: now))
        case .day, .part, .opens, .weatherNow, .busHour, .habits, .standing:
            return false
        }
        return true
    }

    /// How long a read still waits for the phone's own copy.
    private func opensIn(_ item: KeptItem, at now: LiveMoment) -> Int64 {
        return opening[item].map { Wait(since: $0, ms: KeptRules.openWait).left(at: now) } ?? 0
    }

    /// Whether the app is in front. Coming back, what was never had is read at once.
    public mutating func front(_ now: Bool) {
        let returns = now && !inFront
        inFront = now
        if returns {
            returned = true
            startAgain(givingUp: false)
        }
        if !now {
            for file in LiveFile.always {
                onWay[file]?.wasAway = true
            }
            recordOnWay?.wasAway = true
        }
    }

    /// Whether the phone is online, as the system says. Coming back online, every live file is read at once
    /// whatever is left of its wait (the closings file by LiveSchedule.online, as on the site; the others by the
    /// app's rule), and so is what was never had; a read on its way is given up, as it may hang on the lost
    /// connection.
    public mutating func online(_ now: Bool) {
        let returns = now && !hold.online
        hold.online = now
        if returns {
            // What failed with no network says nothing of now, and every file is asked for below.
            failed.removeAll()
            onWay[.closings] = nil
            schedule.online()
            unanswered.formUnion(LiveFile.always.filter { has($0) && (schedule.refused[$0] ?? 0) == 0 })
            startAgain(givingUp: true)
        }
    }

    /// Whether the phone is in Low Data Mode: the live files are then read half as often. The first reads, those made
    /// again after a failure and those of a phone back online are as ever; back in front, what is older than that longer
    /// pace is read at once.
    public mutating func saves(_ isSaving: Bool) {
        schedule.isSaving = isSaving
    }

    /// A person asks for what is not had: all of it is read at once, and with it every live file held, which may be
    /// as old. A read on its way is that read, a host that said "too many" is still given its time, and the tries the
    /// run makes by itself of a file not had are neither more nor sooner for it.
    /// False, and nothing asked for, while the last one asked for is on its way and for `againWait` from its
    /// start, however often it is tapped; and where nothing is read.
    @discardableResult
    public mutating func again(at now: LiveMoment) -> Bool {
        guard inFront, !kept.isEmpty, !tries(at: now) else {
            return false
        }
        askedAgain = Wait(since: now, ms: LiveRun.againWait)
        for file in kept where (schedule.refused[file] ?? 0) == 0 {
            if onWay[file] == nil {
                schedule.owe(file)
            }
            if has(file) {
                unanswered.insert(file)
            }
        }
        awaitsClosings = onWay[.closings] != nil || (schedule.refused[.closings] ?? 0) == 0
        awaitsRecord = true
        if lacksRecord {
            recordNext = nil
        }
        return true
    }

    /// Whether the record is still to be had: none is, or a live file is of another directory than its.
    private var lacksRecord: Bool {
        return school != nil && !gone && (recordHeld == nil || stale)
    }

    /// Whether the try last asked for by hand goes on: until the reads a page needs have ended, the closings file's
    /// and the record's, and for `againWait` where they end sooner.
    private func tries(at now: LiveMoment) -> Bool {
        guard let asked = askedAgain else {
            return false
        }
        return asked.left(at: now) > 0 || (awaitsClosings && hold.closings == nil) || (awaitsRecord && lacksRecord)
    }

    /// The first tries again, for whatever was never had, and with the network back, for what was
    /// asked for on coming back to the app and not answered.
    private mutating func startAgain(givingUp: Bool) {
        for file in LiveFile.always where givingUp ? isWanted(file) : !has(file) {
            quick[file] = nil
            quickMade[file] = 0
            if givingUp {
                onWay[file] = nil
            }
            // A read on its way is that read; a host that said "too many" is still given its time.
            if onWay[file] == nil, (schedule.refused[file] ?? 0) == 0 {
                schedule.owe(file)
            }
        }
        if recordHeld == nil, !gone {
            recordFailures = 0
            recordNext = nil
            if givingUp, recordOnWay != nil {
                recordStartsOver()
            }
        }
    }

    /// A read of a live file wanted, cut off while the app was away, is no try: it is owed
    /// again at once, and the screen waits for that one as it did for this.
    private mutating func startsOver(_ file: LiveFile) {
        onWay[file] = nil
        schedule.end(file, ReadEnd.failed)
        schedule.owe(file)
        hold.startOver(file)
    }

    /// The same for a read for the record: the try starts over from the list, read anew.
    private mutating func recordStartsOver() {
        listIsWanted = listIsWanted || seeks
        recordOnWay = nil
        list = nil
        index = nil
        listAnew = true
        isKept = false
    }

    /// A read ended. True where the tag its host gave the file now stands for the file held:
    /// the file was taken, or is the very one held, sent again (the same time stamp).
    @discardableResult
    public mutating func ended(_ ask: LiveAsk, _ end: LiveEnd, at now: LiveMoment) -> Bool {
        if case .live(let file) = ask.part {
            return ended(file, ask, end, at: now)
        }
        // A late answer for the record is no answer: another read is on its way, or none is
        // wanted. (One that brought a list or an index is asked for again: it is small.)
        guard let read = recordOnWay, read.ask.ticket == ask.ticket else {
            return false
        }
        recordOnWay = nil
        if case .missing(let id) = ask.part {
            tookMissing(id, end, wasAway: read.wasAway)
            return false
        }
        guard case .brought(let brought) = end else {
            if read.wasAway {
                recordStartsOver()
            } else {
                recordFailed(at: now)
            }
            return false
        }
        took(brought.what, for: ask, at: now)
        return false
    }

    private mutating func ended(_ file: LiveFile, _ ask: LiveAsk, _ end: LiveEnd, at now: LiveMoment) -> Bool {
        let asked = onWay[file]?.ask.ticket == ask.ticket
        var how = ReadEnd.failed
        var stands = false
        var wasCopy = false
        switch end {
        case .brought(let brought):
            wasCopy = holdCopy(of: file, unchanged: false, at: now)
            switch brought.what {
            case .closings(let next):
                stands = next.generatedAt == hold.closings?.generatedAt
                how = hold.take(closings: next, at: now) ? ReadEnd.newer : ReadEnd.unchanged
            case .predictions(let next):
                stands = next.generatedAt == hold.predictions?.generatedAt
                how = hold.take(predictions: next, at: now) ? ReadEnd.newer : ReadEnd.unchanged
            case .season(let next):
                how = hold.take(season: next, at: now) ? ReadEnd.newer : ReadEnd.unchanged
            case .day, .opens, .weatherNow, .busHour, .habits, .standing, .list, .index, .shard:
                break
            }
        case .unchanged:
            wasCopy = holdCopy(of: file, unchanged: true, at: now)
            how = has(file) ? ReadEnd.unchanged : ReadEnd.failed
        case .tooMany:
            how = ReadEnd.tooMany
        case .failed, .wrong:
            break
        }
        if how == ReadEnd.unchanged {
            hold.stands(file, at: now)
        }
        if how == ReadEnd.newer || wasCopy {
            lookForEdition()
        }
        if stands || how == ReadEnd.newer {
            stood[file] = ask.ticket
            keep(file)
        }
        if asked, how == ReadEnd.failed, isWanted(file), onWay[file]?.wasAway == true {
            startsOver(file)
            return false
        }
        if how == ReadEnd.newer || how == ReadEnd.unchanged {
            answered[file] = now
            if failed.remove(file) != nil, file == .closings {
                isBackAgain()
            }
        }
        if asked || has(file) {
            closingsAnswered = closingsAnswered || file == .closings
            close(file, how, asked: asked, at: now)
        }
        return stands || how == ReadEnd.newer
    }

    /// The closings file is had again after a read of it that failed: what failed with it is asked for now, and not
    /// up to five or ten minutes later at its own pace. One about to be tried again is left to that, and one on
    /// its way, which may hang since before, is tried again soon where it fails.
    private mutating func isBackAgain() {
        for file in LiveFile.always where failed.contains(file) && quick[file] == nil && (schedule.refused[file] ?? 0) == 0 {
            quickMade[file] = 0
            if onWay[file] == nil {
                schedule.owe(file)
            }
            if has(file) {
                unanswered.insert(file)
            }
        }
    }

    /// Whether the last answer for a file held is older than the file's own pace.
    private func isOld(_ file: LiveFile, at now: LiveMoment) -> Bool {
        return has(file) && (answered[file].map { Wait(since: $0, ms: schedule.pace(file)).left(at: now) == 0 } ?? false)
    }

    /// A read of a live file is over: `asked` for the one last asked for, whose end counts for
    /// the file's pace.
    private mutating func close(_ file: LiveFile, _ how: ReadEnd, asked: Bool, at now: LiveMoment) {
        if asked {
            // A read lost at once with the phone online was most often lost with its connection:
            // the one a second later is waited for too.
            let isLost = how == ReadEnd.failed && hold.online && (quickMade[file] ?? 0) == 0
                && (onWay[file].map { Wait(since: $0.began, ms: LiveRun.lostWithin).left(at: now) > 0 } ?? false)
            if !isLost {
                heldFromBefore.remove(file)
            }
            onWay[file] = nil
            schedule.end(file, how)
            if how == ReadEnd.newer || how == ReadEnd.unchanged {
                unanswered.remove(file)
            } else if how == ReadEnd.failed, !(isLost && isWanted(file)) {
                failed.insert(file)
            } else if how == ReadEnd.tooMany, has(file) {
                // A host that says so is given its time, and the file held stands meanwhile.
                unanswered.remove(file)
            }
        }
        hold.ended(file)
        if file == .closings {
            awaitsClosings = false
        }
        if !isWanted(file) {
            quick[file] = nil
            quickMade[file] = 0
        } else if asked, let ms = element(LiveRun.quickWaits, quickMade[file] ?? 0) {
            quick[file] = Wait(since: now, ms: ms)
        }
    }

    private func has(_ file: LiveFile) -> Bool {
        switch file {
        case .closings:
            return hold.closings != nil
        case .predictions:
            return hold.predictions != nil
        case .season:
            return hold.season != nil
        case .day, .part, .opens, .weatherNow, .busHour, .habits, .standing:
            return false
        }
    }

    /// Whether a file is read again soon after a read that brought nothing: one never had, or one
    /// held that was asked for on coming back to the app and not answered since.
    private func isWanted(_ file: LiveFile) -> Bool {
        return !has(file) || unanswered.contains(file)
    }

    // The record ------------------------------------------------------------------------------

    /// A try for the record brought nothing: the next one starts from the list again. One made
    /// with what was read for another school is no try: it starts over at once.
    private mutating func recordFailed(at now: LiveMoment) {
        if isKept {
            recordStartsOver()
            return
        }
        recordTried = true
        waitForRecord(at: now)
    }

    /// The wait before the next try, twice as long each time; it starts from the list again.
    private mutating func waitForRecord(at now: LiveMoment) {
        awaitsRecord = false
        listIsWanted = listIsWanted || seeks
        list = nil
        index = nil
        listAnew = true
        let first = recordHeld == nil ? LiveRun.recordWait : LiveRun.editionWait
        let most = recordHeld == nil ? LiveRun.recordWaitMost : LiveRun.editionWaitMost
        var ms = first
        for _ in 0..<recordFailures where ms < most {
            ms *= 2
        }
        recordFailures += 1
        recordNext = Wait(since: now, ms: min(ms, most))
    }

    private mutating func took(_ what: LiveBrought.What, for ask: LiveAsk, at now: LiveMoment) {
        switch (what, ask.part) {
        case (.list(let files), .list):
            listIsWanted = false
            if recordHeld != nil, !stale, !recordRenews {
                // Read for its roots alone, or on the way to a school lost before in the record's own
                // directory. A newer one is the live files' to tell of.
                if seeks, let held = recordHeld, files.detailsIndex != nil, sameStamp(files.directory, held.directory) {
                    list = files
                    index = nil
                }
                return
            }
            guard files.detailsIndex != nil else {
                recordFailed(at: now)
                return
            }
            if let held = recordHeld, !stale, !sameStamp(files.directory, held.directory) {
                // The site is of a new directory, and no live file is yet: the record held is the one that goes
                // with what is had of the day, and is read again once they are.
                recordFailed(at: now)
                return
            }
            if let held = recordHeld, !recordRenews, sameStamp(files.directory, held.directory) {
                // The site still serves the record's own edition: look again later.
                recordFailed(at: now)
                return
            }
            list = files
            index = nil
        case (.index(let shards), .index):
            guard let named = list, sameStamp(shards.directory, named.directory) else {
                recordFailed(at: now)
                return
            }
            index = shards
            if let id = school?.id, shards.shard(of: id) == nil {
                recordGone(at: now)
            }
        case (.shard(let directory, let found), .shard(let id)):
            guard let shards = index, sameStamp(directory, shards.directory), id == school?.id else {
                recordFailed(at: now)
                return
            }
            guard let record = found else {
                recordGone(at: now)
                return
            }
            if recordHeld == nil {
                recordFailures = 0
            }
            recordHeld = record.following(recordHeld)
            recordIsKept = false
            recordRenews = false
            recordTicket = ask.ticket
            for file in heldBack where comesWhole(file) && onWay[file] == nil && (schedule.refused[file] ?? 0) == 0 {
                schedule.owe(file)
            }
            gone = false
            recordTried = true
            listAnew = true
            isKept = false
            recordNext = nil
            if !lookForEdition(), stale {
                // Read again for every directory a live file is of, and one is still another:
                // wait, so two editions served in turn are never read in a loop.
                waitForRecord(at: now)
            }
        default:
            recordFailed(at: now)
        }
    }

    /// A look for a saved school lost before ended. Whatever came is the end of it in this directory, but
    /// for a read the system cut off while the app was away.
    private mutating func tookMissing(_ id: String, _ end: LiveEnd, wasAway: Bool) {
        guard case .brought(let brought) = end, case .shard(let directory, let found) = brought.what else {
            if !wasAway {
                looked.insert(id)
            }
            return
        }
        looked.insert(id)
        if found != nil, let read = lookedIn, sameStamp(directory, read), let school = missing.first(where: { $0.id == id }) {
            back.append(school)
        }
    }

    /// The looks for the schools lost before are of one directory: a new one starts them over.
    private mutating func lookIn(_ directory: DirectoryStamp) {
        if let read = lookedIn, sameStamp(directory, read) {
            return
        }
        lookedIn = directory
        looked = []
        back = []
    }

    /// Whether a saved school lost before is still to be looked for in the directory of the record held.
    private func isSought(_ one: HomeSchool, in held: SchoolRecord) -> Bool {
        let isAnother = lookedIn.map { !sameStamp($0, held.directory) } ?? true
        return one != school && (isAnother || !looked.contains(one.id))
    }

    /// Whether the index is wanted for a school lost before alone: the record held being the phone's copy, no read
    /// for it has brought one. With no such school the index is not read.
    private var seeks: Bool {
        guard recordIsKept, let held = recordHeld else {
            return false
        }
        return missing.contains { isSought($0, in: held) }
    }

    /// The next look for a saved school lost before: in the index of the record's own directory, once the
    /// record is there and no newer directory is asked for.
    private func missingPart() -> (part: LiveAsk.Part, source: LiveSource)? {
        guard let held = recordHeld, !stale else {
            return nil
        }
        guard let shards = index else {
            guard seeks, let named = list, sameStamp(named.directory, held.directory), let file = named.detailsIndex else {
                return nil
            }
            return (LiveAsk.Part.index, LiveSource.site(file))
        }
        guard sameStamp(shards.directory, held.directory) else {
            return nil
        }
        for one in missing where isSought(one, in: held) {
            // An id before every shard's first is in none, and costs no read.
            if let shard = shards.shard(of: one.id) {
                return (LiveAsk.Part.missing(one.id), LiveSource.site(shard))
            }
        }
        return nil
    }

    /// The directory has no such school: the record held, if any, was of an older one. Said only
    /// of a list read anew: the one kept may be older than the search the school was picked from.
    private mutating func recordGone(at now: LiveMoment) {
        guard listAnew, !isKept else {
            recordStartsOver()
            return
        }
        recordTried = true
        listAnew = true
        recordHeld = nil
        recordIsKept = false
        recordRenews = false
        gone = true
        if let read = index?.directory, let id = school?.id {
            // Looked for in this directory: not again there once another school is shown.
            lookIn(read)
            looked.insert(id)
        }
        stale = false
        staleFor = []
        list = nil
        index = nil
        recordFailures = 0
        recordNext = Wait(since: now, ms: LiveRun.goneWait)
    }

    /// Whether a live file held is of another directory than the record's: then the list is
    /// read again, at once (and true) for a directory it was not yet read again for.
    @discardableResult
    private mutating func lookForEdition() -> Bool {
        guard let held = recordHeld else {
            return false
        }
        let others = [hold.closings?.directory, hold.predictions?.directory]
            .compactMap { $0 }
            .filter { !sameStamp($0, held.directory) }
        stale = !others.isEmpty
        guard stale else {
            staleFor = []
            recordFailures = 0
            return false
        }
        let untried = others.filter { !staleFor.contains($0) }
        guard !untried.isEmpty else {
            return false
        }
        staleFor += untried
        switch recordOnWay?.ask.part {
        case .missing?, .index?:
            // Of the directory before: the list is read again first.
            recordOnWay = nil
        case .live?, .list?, .shard?, nil:
            break
        }
        list = nil
        index = nil
        recordFailures = 0
        recordNext = nil
        return true
    }

    /// The next read for the record of `wanted`; nil while none is wanted.
    private func recordPart(_ wanted: HomeSchool) -> (part: LiveAsk.Part, source: LiveSource)? {
        guard recordHeld == nil || stale || recordRenews else {
            if listIsWanted, hold.firstEnded.contains(.closings) {
                return (LiveAsk.Part.list, LiveSource.files(again: listAnew))
            }
            return missingPart()
        }
        if let shard = index?.shard(of: wanted.id) {
            return (LiveAsk.Part.shard(wanted.id), LiveSource.site(shard))
        }
        if index == nil, let named = list?.detailsIndex {
            return (LiveAsk.Part.index, LiveSource.site(named))
        }
        return (LiveAsk.Part.list, LiveSource.files(again: listAnew))
    }

    // The step ----------------------------------------------------------------------------------

    /// What to do at `now`: the reads to start, what My School shows (its times on the phone's
    /// own clock, `zone`, the UTF-8 bytes of its zone's name), and when to look again.
    public mutating func step(at now: LiveMoment, zone: Data) -> LiveStep {
        let asks = begin(at: now)
        isTrying = tries(at: now)
        let model = shown(at: now, zone: zone)
        return LiveStep(asks: asks, model: model, wake: wake(at: now, nextChange: model?.nextChange))
    }

    /// Starts what is due at `now`, with the reads past their timeouts given up first.
    private mutating func begin(at now: LiveMoment) -> [LiveAsk] {
        for file in LiveFile.always {
            if let read = onWay[file], left(of: read, at: now) == 0 {
                if read.wasAway, isWanted(file) {
                    startsOver(file)
                } else {
                    close(file, ReadEnd.failed, asked: true, at: now)
                }
            }
        }
        if let read = recordOnWay, left(of: read, at: now) == 0 {
            recordOnWay = nil
            if case .missing(let id) = read.ask.part {
                tookMissing(id, LiveEnd.failed, wasAway: read.wasAway)
            } else if read.wasAway {
                recordStartsOver()
            } else {
                recordFailed(at: now)
            }
        }
        // Away for longer than a closings file counts as live, on either clock.
        let wasLongAway = lastInFront.map { Wait(since: $0, ms: liveFreshMs).left(at: now) == 0 } ?? false
        if wasLongAway {
            heldFromBefore = Set(LiveHold.settling.filter { has($0) })
        }
        guard inFront else {
            return []
        }
        lastInFront = now
        let isBack = returned
        returned = false
        if isBack {
            // A read of it that failed a moment ago says nothing of now.
            for file in kept where onWay[file] == nil && isOld(file, at: now) && (schedule.refused[file] ?? 0) == 0 {
                schedule.owe(file)
            }
            // One still on its way for a file as old is that file's read, and is tried again soon where it fails: the
            // system may have cut it off meanwhile.
            for file in kept where onWay[file] != nil && isOld(file, at: now) {
                unanswered.insert(file)
                quickMade[file] = 0
            }
        }
        var asks: [LiveAsk] = []
        for file in kept where onWay[file] == nil && untilRead(file, at: now) == 0 && opensIn(KeptItem.live(file), at: now) == 0 {
            if isBack, has(file) {
                unanswered.insert(file)
                quick[file] = nil
                quickMade[file] = 0
            }
            let isQuick = quick[file]?.left(at: now) == 0
            if isQuick {
                quickMade[file] = (quickMade[file] ?? 0) + 1
            }
            quick[file] = nil
            schedule.begin(file, at: now)
            hold.began(file, at: now)
            let ask = made(LiveSource.live(file), LiveSchedule.timeout(file), LiveAsk.Part.live(file), isQuick: isQuick)
            onWay[file] = OnWay(ask: ask, began: now)
            asks.append(ask)
        }
        // Only a read on its way, or about to be tried again, is waited for (a host that said "too
        // many" may be left alone for longer).
        heldFromBefore = heldFromBefore.filter { onWay[$0] != nil || quick[$0] != nil }
        if let wanted = school, recordOnWay == nil, (recordNext?.left(at: now) ?? 0) == 0,
           opensIn(KeptItem.record(wanted), at: now) == 0, let next = recordPart(wanted) {
            recordNext = nil
            if case .missing = next.part, let read = recordHeld?.directory {
                lookIn(read)
            }
            let ask = made(next.source, LivePace.closingsTimeout, next.part)
            recordOnWay = OnWay(ask: ask, began: now)
            asks.append(ask)
        }
        return asks
    }

    private mutating func made(_ source: LiveSource, _ timeout: Int64, _ part: LiveAsk.Part, isQuick: Bool = false) -> LiveAsk {
        tickets += 1
        return LiveAsk(source: source, seconds: Double(timeout) / 1000, ticket: tickets, part: part, isQuick: isQuick)
    }

    /// How long until a live file is read: its own pace, or the quick read of one not had.
    private func untilRead(_ file: LiveFile, at now: LiveMoment) -> Int64 {
        let own = schedule.untilDue(file, at: now)
        return min(own, quick[file]?.left(at: now) ?? own)
    }

    /// How long a read on its way may still take.
    private func left(of read: OnWay, at now: LiveMoment) -> Int64 {
        return Wait(since: read.began, ms: Int64(read.ask.seconds * 1000)).left(at: now)
    }

    /// What My School shows at `now`: the page, and what stands under its shapes or its line while it waits
    /// (Screens/WaitingModel.swift).
    private mutating func shown(at now: LiveMoment, zone: Data) -> MySchoolModel? {
        let viewer = String(data: zone, encoding: .utf8).flatMap { MySchoolInput.viewerClock(phone: $0) }
        let page = self.page(at: now, viewerZone: viewer)
        let isShapes = inFront && page?.lead == MySchoolModel.Lead.loading
        shapesSince = isShapes ? shapesSince ?? now.monotonic : nil
        return page?.waiting(Waiting(
            online: hold.online,
            isTrying: isTrying,
            isSlow: slowIn(at: now) == 0,
            last: keptPages?.lastTime(viewerZone: viewer, at: now)
        ))
    }

    /// How long until the shapes have stood for `slowAfter`; nil with none.
    private func slowIn(at now: LiveMoment) -> Int64? {
        return shapesSince.map { max(0, LiveRun.slowAfter - (now.monotonic - $0)) }
    }

    private mutating func page(at now: LiveMoment, viewerZone viewer: String?) -> MySchoolModel? {
        settled = false
        filesSettled = false
        keptPages = nil
        chanceIsOver = hold.chanceIsOver(at: now)
        copyTurn = nil
        guard school != nil || seesCountry else {
            return nil
        }
        hold.giveUp(at: now)
        filesSettled = hold.settled(at: now)
        // Heard with no record of this school too: another school's may be on the phone.
        copies.listen(ended: closingsAnswered, began: hold.firstBegan[.closings], at: now)
        keptPages = KeptPages(hold, copies, at: now)
        guard school != nil else {
            // The country's map alone: no page, but its line and its cards go by these.
            return nil
        }
        guard let record = recordHeld else {
            // Nothing can be said of a school whose record is not had.
            settled = recordTried && filesSettled
            return waitingModel(nil, settled: settled)
        }
        let own = ownPage(record, viewerZone: viewer, at: now)
        // A status posted for the day leads before the predictions file has come: the game still waits for it.
        settled = filesSettled && own.lead != MySchoolModel.Lead.loading
        let told = keptPages?.said(of: record, viewerZone: viewer, weather: weather, past: past, at: now)
        copyTurn = told?.turn
        return told?.page ?? own
    }

    /// The page this launch's own reads give, the phone's copies aside.
    private mutating func ownPage(_ record: SchoolRecord, viewerZone viewer: String?, at now: LiveMoment) -> MySchoolModel {
        var input = hold.input(school: record.index, record: record, viewerZone: viewer, at: now, zones: [copies.predictions?.file].compactMap { $0 })
        input.opens = opens
        input.weather = weather
        input.past = past
        let model = mySchoolModel(input)
        switch model.lead {
        case .loading:
            // The predictions file is still on its way: a status posted for the day waits for
            // nothing of it, and every other lead waits.
            let early = mySchoolModel(input.reading(hold.reads(at: now).asSettled))
            if case .posted = early.lead {
                return early
            }
            return waitingModel(record, settled: false, read: early)
        case .nothing:
            // What is held is of before the app was away: it says nothing of the day yet.
            let isRead = !heldFromBefore.contains(.closings)
            guard heldFromBefore.isEmpty else {
                return waitingModel(record, settled: false, read: isRead ? model : nil)
            }
            // The chance's file has not come in its minute: the page would look like one whose school has no chance.
            return hold.predictions == nil && input.reads?.online != false ? model.stillWaits : model
        case .cantReach:
            // Or the record of the new directory is on its way for the first time.
            return waitingModel(record, settled: !(stale && recordFailures == 0))
        case .posted, .chance, .other, .held:
            return model
        }
    }

    /// What a widget is told from at `now` (Screens/Glance.swift): what the reads brought and, where one brought
    /// nothing, the phone's copy of that file, by the rules every page goes by (State/KeptPages.swift). While the
    /// site's directory changes, also the last closings file that has the school's place, for what it has posted alone
    /// (`KeptRules`, rule 12). Nil with no record of the school.
    func told(at now: LiveMoment, zone: Data) -> (page: MySchoolInput, postedAlone: Bool)? {
        guard let record = recordHeld else {
            return nil
        }
        let viewer = String(data: zone, encoding: .utf8).flatMap { MySchoolInput.viewerClock(phone: $0) }
        let copy = hold.closings == nil ? copies.saidClosings(at: now) : nil
        let last = hold.lastClosings(for: record, copy: copy)
        let own = last?.school ?? record
        var had = hold
        let page = had.input(
            school: own.index, record: own, viewerZone: viewer, at: now, closings: last?.file ?? copy,
            predictions: hold.predictions == nil ? copies.saidPredictions(record.directory, at: now) : nil,
            zones: [copies.predictions?.file].compactMap { $0 }
        )
        return (page: page, postedAlone: last != nil)
    }

    /// How long until the next step: the first of the next read, a read's timeout, the first
    /// reads' end and the model's own next change; nil with nothing to wait for.
    private func wake(at now: LiveMoment, nextChange: Int64?) -> Int64? {
        guard inFront, !kept.isEmpty else {
            return nil
        }
        var waits: [Int64] = []
        for file in kept {
            waits.append(onWay[file].map { left(of: $0, at: now) } ?? max(untilRead(file, at: now), opensIn(KeptItem.live(file), at: now)))
        }
        if let left = askedAgain?.left(at: now), left > 0 {
            waits.append(left)
        }
        if let left = slowIn(at: now), left > 0 {
            waits.append(left)
        }
        if let read = recordOnWay {
            waits.append(left(of: read, at: now))
        } else if let wanted = school, recordPart(wanted) != nil {
            waits.append(max(recordNext?.left(at: now) ?? 0, opensIn(KeptItem.record(wanted), at: now)))
        }
        if !hold.settled(at: now), let left = hold.untilSettled(at: now) {
            waits.append(left)
        }
        // A chance goes by the clock alone, whichever file it is told from.
        let chance = hold.predictions.flatMap { file in hold.since[.predictions].map { (file.generatedAtMs, $0) } }
            ?? copies.predictions.map { ($0.file.generatedAtMs, $0.since) }
        if let (made, since) = chance {
            let left = KeptRules.untilOver(made: made, since: since, now: now)
            if left > 0 {
                waits.append(left)
            }
        }
        if let left = copies.untilSpeaks(began: hold.firstBegan[.closings], at: now) {
            waits.append(left)
        }
        if let turn = turnWait(earlier(nextChange, copyTurn), now: now.wall) {
            waits.append(turn)
        }
        return max(waits.min() ?? 0, 1)
    }
}
