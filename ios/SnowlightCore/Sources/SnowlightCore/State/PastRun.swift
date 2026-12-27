import Foundation

// The reads of what is known of the past (Files/PastFiles.swift): how easily a school closes next to those nearby, for its page's
// block, and what the district did on past storm days, for the page behind its chance. Only the app reads them, no page waits for
// one, and a page without them says what it said before there were any.
//
//   - The file of how easily schools close is read for the school of a page only, My School's or the one open over it, and only
//     where the predictions file names such files and the day is one for the block. It changes about once a month: the predictions
//     file says what the newest is called, and one held under that name is not read again.
//   - It is kept on the phone (State/KeptFile.swift). The copy speaks at once and with no network, and is read again only where
//     the newest is called something else.
//   - The standing file is read only for a storm day of a page's school. It is about a megabyte and never changes under its
//     name, so it is read once while the app runs, and is not kept.
//   - A read that brought nothing is made once more a minute later, and then no more, until the phone is on a network again.
//   - The same roots, time limits and tags as every live file (State/RootedRun.swift).
//
// No clock is read here and nothing fetched (PastRunTests).

struct PastRun {
    /// How long after a read that brought nothing the one more try waits (data/habit.ts `HABIT_RETRY_MS`).
    static let again: Int64 = minuteMs
    /// How many reads a file has that brings nothing.
    private static let tries = 2
    /// Its tickets count up from here, past those of the weather's: these come after what else the pages show.
    private static let firstTicket = 2_000_000_000

    /// A file, and what the predictions file calls the one wanted.
    private struct Wanted: Hashable {
        let file: LiveFile
        let stamp: String
    }

    private struct OnWay {
        let ticket: Int
        let began: LiveMoment
        let wanted: Wanted
    }

    private(set) var had = PastFiles()
    private var wanted: [Wanted] = []
    private var isInFront = false
    private var onWay: [LiveFile: OnWay] = [:]
    /// The ones the host has answered for, and how many reads of the others brought nothing.
    private var done: Set<Wanted> = []
    private var failures: [Wanted: Int] = [:]
    private var next: [Wanted: LiveRun.Wait] = [:]
    /// The copies to read from the phone, those being read, and those read.
    private var toOpen: [LivePart] = []
    private var opening: [LivePart: LiveRun.Wait] = [:]
    private var opened: Set<LivePart> = []
    /// The last read of each file whose bytes were taken.
    private var stood: [LiveFile: Int] = [:]
    private var ticket = PastRun.firstTicket

    init() {}

    // What is wanted --------------------------------------------------------------------------

    /// What the pages shown have a use for.
    mutating func want(_ pages: [PastWants]) {
        wanted = []
        for page in pages {
            if let habits = page.habits {
                add(Wanted(file: .habits(habits.part), stamp: habits.stamp))
                if !opened.contains(habits.part), opening[habits.part] == nil, !toOpen.contains(habits.part) {
                    toOpen.append(habits.part)
                }
            }
            if let stamp = page.standing {
                add(Wanted(file: .standing(stamp), stamp: stamp.text))
            }
        }
    }

    private mutating func add(_ one: Wanted) {
        if !wanted.contains(one) {
            wanted.append(one)
        }
    }

    /// Which school is whose, once the map has read it.
    mutating func know(_ points: SchoolPoints) {
        had.points = points
    }

    mutating func front(_ now: Bool) {
        isInFront = now
    }

    /// The phone is on a network again: a read on its way may hang on the one before, and what failed says nothing of now.
    mutating func online() {
        onWay = [:]
        failures = [:]
        next = [:]
    }

    // The phone's copies ------------------------------------------------------------------------

    /// The copies to read now, each asked for once.
    mutating func opens(at now: LiveMoment) -> [KeptItem] {
        defer {
            toOpen = []
        }
        for part in toOpen {
            opening[part] = LiveRun.Wait(since: now, ms: KeptRules.openWait)
        }
        return toOpen.map { KeptItem.live(.habits($0)) }
    }

    /// A copy came, or none that reads (nil). False where it is not taken: a read brought the file meanwhile.
    mutating func opened(_ part: LivePart, _ brought: KeptBrought?) -> Bool {
        opening[part] = nil
        opened.insert(part)
        guard case .habits(let file)? = brought?.what, file.part == part, had.habits[part] == nil else {
            return false
        }
        had.habits[part] = file
        return true
    }

    /// The copy to keep of what a read brought; nil for nothing to keep.
    func copy(of body: Data, tag: KeptTag?, from ask: LiveAsk, at now: LiveMoment) -> KeptCopy? {
        guard case .live(let file) = ask.source, case .habits = file, stood[file] == ask.ticket else {
            return nil
        }
        return KeptCopy(item: .live(file), held: now.wall, made: nil, tag: tag, body: body)
    }

    // The reads -------------------------------------------------------------------------------

    private func has(_ one: Wanted) -> Bool {
        switch one.file {
        case .habits(let part):
            return had.habits[part]?.stamp == one.stamp
        default:
            return had.standing?.stamp == one.stamp
        }
    }

    /// How long until a file is read, with none of it on its way; nil for never.
    private func untilRead(_ one: Wanted, at now: LiveMoment) -> Int64? {
        if done.contains(one) || has(one) || (failures[one] ?? 0) >= PastRun.tries {
            return nil
        }
        var wait = next[one]?.left(at: now) ?? 0
        if case .habits(let part) = one.file {
            wait = max(wait, opening[part]?.left(at: now) ?? 0)
        }
        return wait
    }

    private func untilGivenUp(_ read: OnWay, at now: LiveMoment) -> Int64 {
        return LiveRun.Wait(since: read.began, ms: LiveSchedule.timeout(read.wanted.file)).left(at: now)
    }

    /// The reads to start at `now`.
    mutating func asks(at now: LiveMoment) -> [LiveAsk] {
        for (file, read) in onWay where untilGivenUp(read, at: now) == 0 {
            onWay[file] = nil
            failed(read.wanted, at: now)
        }
        guard isInFront else {
            return []
        }
        var asks: [LiveAsk] = []
        for one in wanted where onWay[one.file] == nil && untilRead(one, at: now) == 0 {
            ticket += 1
            asks.append(LiveAsk(
                source: .live(one.file), seconds: Double(LiveSchedule.timeout(one.file)) / 1000, ticket: ticket, part: .live(one.file), isQuick: false
            ))
            next[one] = nil
            onWay[one.file] = OnWay(ticket: ticket, began: now, wanted: one)
        }
        return asks
    }

    /// How long until there is something to do; nil for nothing.
    func untilNext(at now: LiveMoment) -> Int64? {
        guard isInFront else {
            return nil
        }
        let reads = onWay.values.map { untilGivenUp($0, at: now) }
        return (reads + wanted.filter { onWay[$0.file] == nil }.compactMap { untilRead($0, at: now) }).min()
    }

    /// A read ended. True where the tag its host gave the file now stands for the file held (as `LiveRun.ended`).
    mutating func ended(_ ask: LiveAsk, _ end: LiveEnd, at now: LiveMoment) -> Bool {
        guard case .live(let file) = ask.source else {
            return false
        }
        var stands = false
        if case .brought(let brought) = end {
            stands = take(brought.what)
        }
        if stands {
            stood[file] = ask.ticket
        }
        guard let read = onWay[file], read.ticket == ask.ticket else {
            return stands
        }
        onWay[file] = nil
        switch end {
        case .brought where stands, .unchanged:
            done.insert(read.wanted)
        case .brought, .tooMany, .wrong, .failed:
            failed(read.wanted, at: now)
        }
        return stands
    }

    private mutating func failed(_ one: Wanted, at now: LiveMoment) {
        failures[one] = (failures[one] ?? 0) + 1
        next[one] = LiveRun.Wait(since: now, ms: PastRun.again)
    }

    private mutating func take(_ what: LiveBrought.What) -> Bool {
        switch what {
        case .habits(let file):
            had.habits[file.part] = file
            return true
        case .standing(let file):
            had.standing = file
            return true
        case .closings, .predictions, .season, .day, .opens, .weatherNow, .busHour, .list, .index, .shard:
            return false
        }
    }
}
