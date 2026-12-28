import Foundation

// Which school's record to read next, for every school whose day is shown besides the home school's:
// the other saved schools in the Map tab's sheet and at My School's foot, and the school whose page is
// open. All of it is a function of what happened and when, on the phone's two clocks (`LiveMoment`),
// as State/LiveRun.swift is for the home school; the kit's Net/SchoolRecords.swift only does what each
// step says. Held on fake clocks (RecordRunTests).
//
// What it holds to:
//
//   - a record is read as the home school's is: the site's list of its files, the details index, and the
//     shard the school is in, one after another, and all three of one directory. The files are the same
//     three, at the same addresses; which school was meant is in none of them. The list and the index
//     serve every school, and one shard every school in it;
//   - a record had is kept for the run of the app, and read no more, but where a live file is of another
//     edition of the directory than the record: a school's place in the directory is of one edition only;
//   - only schools asked for are read (`want`), and only in front;
//   - a try that brings nothing is made again 1 s after, then twice as long each time, at most 30 s
//     (app/tries.ts `TRY_TIMES`), each from the list read anew. One made with a list or an index kept
//     from before is no try: a newer deploy may have replaced the files it names, so it starts over at
//     once. Back in front, or back online, the next try is made at once;
//   - a shard that does not come holds no other school back: the other schools' shards are read first, and
//     then the try has failed, for its own schools alone;
//   - while the site still serves the edition a record is already of, it is looked for again a minute
//     later and twice as long each time, at most ten minutes. The first such look that brings no newer
//     record has the school's page say so, as My School does (State/LiveRun.swift);
//   - a school that a list read anew does not have is said to be missing, and not looked for again until
//     a live file is of another directory, or a person asks for it (`lookAgain`);
//   - the records of the saved schools are kept on the phone as the home school's is, by the rules of
//     State/KeptRules.swift (lead ruling R40). The phone is asked for its copy before the network is, and waited
//     for 2 s at most; with one had nothing is read, but where it is a week old or a live file is of another
//     directory, and until then it stands. A saved school with no copy whose record was read before it was saved
//     has its shard read once more, for the bytes a copy is made of. A school that is only looked at, on its page
//     or a card, has none kept; and the copy of one the directory no longer has is deleted.

/// A read the run asks for.
public struct RecordAsk: Equatable, Sendable {
    public let source: LiveSource
    /// How long the read may take, in seconds.
    public let seconds: Double
    /// Which read this is: an answer to another than the last asked for changes nothing.
    let ticket: Int
    let part: Part

    enum Part: Equatable, Sendable {
        case list
        case index
        /// The shard that holds these schools, by their ids.
        case shard([String])
    }

    /// What a read's bytes bring, read and checked, off the main thread; nil for bytes that are not the
    /// file.
    public func decode(_ data: Data) -> RecordBrought? {
        switch part {
        case .list:
            return SiteFiles.decode(data).map { RecordBrought($0) }
        case .index:
            return parseShardIndex(JSONValue.read(data)).map { RecordBrought(what: .index($0)) }
        case .shard(let ids):
            guard let shard = parseShard(JSONValue.read(data)) else {
                return nil
            }
            return RecordBrought(what: .shard(shard.directory, ids.compactMap { shard.record(of: $0) }))
        }
    }
}

/// What a read brought, checked.
public struct RecordBrought: Equatable, Sendable {
    enum What: Equatable, Sendable {
        case list(SiteFiles)
        case index(DetailsIndex)
        /// A shard's directory, and those of the schools asked for that it has.
        case shard(DirectoryStamp, [SchoolRecord])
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

/// What there is to do at a moment.
public struct RecordStep: Equatable, Sendable {
    /// The saved schools whose copies are to be read from the phone now.
    public let opens: [HomeSchool]
    /// The read to start now.
    public let ask: RecordAsk?
    /// How long until the next step, in milliseconds; nil where the next event is the next step.
    public let wake: Int64?
}

/// The run of the reads.
public struct RecordRun: Sendable {
    static let wait: Int64 = 1_000
    static let waitMost: Int64 = 30_000
    static let editionWait: Int64 = 60_000
    static let editionWaitMost: Int64 = 600_000
    /// How long a read may take: what the home school's may.
    private static let timeout: Int64 = LivePace.closingsTimeout

    /// A wait since a moment, over on whichever clock is first.
    private struct Wait: Equatable, Sendable {
        let since: LiveMoment
        let ms: Int64

        func left(at now: LiveMoment) -> Int64 {
            return max(0, min(ms - (now.monotonic - since.monotonic), ms - (now.wall - since.wall)))
        }
    }

    /// The schools asked for, the first the one to be had first.
    private var wanted: [String] = []
    /// The records had, by the school's id.
    private var held: [String: SchoolRecord] = [:]
    /// The schools a directory read anew does not have, and that directory.
    private var gone: [String: DirectoryStamp] = [:]
    /// The schools a person asked for again, and those of them the directory has.
    private var askedFor: Set<String> = []
    private var found: Set<String> = []
    /// The schools this run has found missing, until a shard brings one of them again: that is then handed on as for
    /// one asked for.
    private var missed: Set<String> = []
    /// The directories the live files held are of.
    private var live: [DirectoryStamp] = []
    private var inFront = false

    private var tickets = 0
    private var onWay: RecordAsk?
    private var list: SiteFiles?
    private var index: DetailsIndex?
    /// Whether the site's list is to be read anew, and not the one the kit keeps; and whether the list and
    /// the index held were, for the schools now needed.
    private var again = false
    private var isAnew = false
    private var failures = 0
    private var next: Wait?
    /// The looks for a newer edition that found the one already had, and the wait before the next.
    private var looks = 0
    private var nextLook: Wait?
    /// Whether the last try from a list read anew brought nothing.
    private var failed = false
    /// The schools whose shard did not come in this try: the others' are read before the next one.
    private var passed: Set<String> = []
    /// Whether a record of the directory the live files are of now was looked for, and none came.
    private var looked = false
    /// Whether a try asked for by hand (`tryAgain`) is on its way.
    public private(set) var isTrying: Bool = false

    /// The saved schools, whose records the phone keeps.
    private var saved: Set<String> = []
    /// Those whose copies were asked of the phone, and since when for those it has not given yet.
    private var opened: Set<String> = []
    private var opening: [String: Wait] = [:]
    /// Those the phone has a copy of, as far as is known.
    private var onPhone: Set<String> = []
    /// Those whose record is had and is to be read again all the same: the copy is a week old, or there is none.
    private var renewing: Set<String> = []
    /// The read that brought each record.
    private var ticketsOf: [String: Int] = [:]
    /// The saved schools a directory was just found not to have, whose copies are to be deleted.
    private var dropped: [HomeSchool] = []

    public init() {}

    // What is known ------------------------------------------------------------------------------

    /// A school's record; nil until it is read. One of an earlier edition stands until the newer one
    /// takes its place: what it says of the school is true, and no row of another edition is told by it.
    public func record(of school: HomeSchool) -> SchoolRecord? {
        return held[school.id]
    }

    /// The records had, for the rows.
    public var records: [HomeSchool: SchoolRecord] {
        var all: [HomeSchool: SchoolRecord] = [:]
        for (id, record) in held {
            all[HomeSchool(id: id)] = record
        }
        return all
    }

    /// The record of the school at a place in the directory, of that very edition; nil where it is not had.
    public func record(of school: TappedSchool) -> SchoolRecord? {
        return held.values.first { $0.index == school.index && sameStamp($0.directory, school.directory) }
    }

    /// Whether a school's record cannot be reached: it is not had, and the last try brought nothing; or the
    /// one had is of another edition than a live file's, and a look for the newer brought none.
    public func isOut(_ school: HomeSchool) -> Bool {
        guard gone[school.id] == nil else {
            return false
        }
        // The phone has not said yet whether it has a copy.
        return held[school.id].map { looked && isStale($0) } ?? (failed && opening[school.id] == nil)
    }

    /// Whether the directory has a school that was no longer listed, one a person asked for or one it did not
    /// have when it was read before: true until that is handed on (`told`), or a live file is of another
    /// directory.
    public func isFound(_ school: HomeSchool) -> Bool {
        return found.contains(school.id)
    }

    /// That a school was found again has been handed on. It is said once: said again after a later directory
    /// has lost the school, it would be home and lost by turns.
    public mutating func told(_ school: HomeSchool) {
        found.remove(school.id)
    }

    /// Whether the directory, read anew, has no school with this id.
    public func isMissing(_ school: HomeSchool) -> Bool {
        return gone[school.id] != nil
    }

    // What happens -------------------------------------------------------------------------------

    /// The schools whose records are to be had, the first the soonest.
    public mutating func want(_ schools: [HomeSchool]) {
        wanted = schools.map { $0.id }
    }

    /// The schools now saved. The phone's copy of any other's record is deleted (Net/KeptFiles.swift), so one
    /// saved again later is as one never saved.
    public mutating func save(_ schools: [HomeSchool]) {
        saved = Set(schools.map { $0.id })
        opened.formIntersection(saved)
        onPhone.formIntersection(saved)
        renewing.formIntersection(saved)
        opening = opening.filter { saved.contains($0.key) }
    }

    /// The phone's copy of a saved school's record came, or none that reads (nil). One read this launch stands
    /// before it, and so does the directory's word that it has no such school.
    public mutating func opened(_ school: HomeSchool, _ brought: KeptBrought?, at now: LiveMoment) {
        opening[school.id] = nil
        guard saved.contains(school.id), gone[school.id] == nil else {
            return
        }
        guard let copy = brought?.copy, copy.item == KeptItem.record(school), case .record(let record)? = brought?.what else {
            if held[school.id] != nil, !onPhone.contains(school.id) {
                renewing.insert(school.id)
            }
            return
        }
        onPhone.insert(school.id)
        if held[school.id] == nil, !askedFor.contains(school.id) {
            held[school.id] = record
            if KeptRules.renews(held: copy.held, now: now.wall) {
                renewing.insert(school.id)
            }
        }
    }

    /// The copies to keep of what a read brought, once `ended` has heard of it: one for each saved school it
    /// brought the record of.
    public func copies(of body: Data, from ask: RecordAsk, at now: LiveMoment) -> [KeptCopy] {
        guard case .shard(let ids) = ask.part else {
            return []
        }
        return ids.filter { saved.contains($0) && ticketsOf[$0] == ask.ticket }.map { id in
            KeptCopy(item: KeptItem.record(HomeSchool(id: id)), held: now.wall, made: nil, tag: nil, body: body)
        }
    }

    /// The saved schools a directory was found not to have since this was last asked: their copies go.
    public mutating func takeDropped() -> [HomeSchool] {
        defer { dropped = [] }
        return dropped
    }

    /// A person asks for a school that is no longer listed: it is looked for once more, in a list read
    /// anew, whatever was had of it.
    public mutating func lookAgain(for school: HomeSchool) {
        held[school.id] = nil
        gone[school.id] = nil
        found.remove(school.id)
        askedFor.insert(school.id)
        startOver()
        next = nil
    }

    /// The live files now held, whose rows are of one edition of the directory.
    public mutating func hold(closings: ClosingsFile?, predictions: PredictionsFile?) {
        live(of: [closings?.directory, predictions?.directory].compactMap { $0 })
    }

    mutating func live(of directories: [DirectoryStamp]) {
        guard directories != live else {
            return
        }
        if directories.contains(where: { one in !live.contains { sameStamp($0, one) } }) {
            looked = false
            found = []
        }
        live = directories
        looks = 0
        nextLook = nil
        gone = gone.filter { entry in live.allSatisfy { sameStamp($0, entry.value) } }
        let read = index?.directory ?? list?.directory
        if needed.contains(where: { held[$0].map { isStale($0) } ?? false }) || live.contains(where: { one in read.map { !sameStamp(one, $0) } ?? false }) {
            // The list kept is of the edition before.
            startOver()
        }
    }

    /// A record read elsewhere: the home school's, or a tapped school's.
    public mutating func took(_ record: SchoolRecord) {
        guard let id = parseSchoolId(record.id), id == record.id else {
            return
        }
        held[id] = record.following(held[id])
        gone[id] = nil
    }

    /// The app is in front or not. Put away, a read on its way is given up, and is no try.
    public mutating func front(_ now: Bool) {
        inFront = now
        onWay = nil
        if now {
            startAgain()
        }
    }

    /// The phone is back online: a read on its way may hang on the lost connection.
    public mutating func online() {
        onWay = nil
        startAgain()
    }

    /// A person asks for what is not had: the next try is made at once, and one on its way is that try. What it
    /// brings counts as any try's, so the waits after it are what they would have been.
    public mutating func tryAgain() {
        isTrying = true
        next = nil
        nextLook = nil
    }

    private mutating func startAgain() {
        failures = 0
        next = nil
        passed = []
        if failed {
            nextLook = nil
        }
    }

    /// From the list, read anew.
    private mutating func startOver() {
        onWay = nil
        list = nil
        index = nil
        isAnew = false
        again = true
        passed = []
    }

    // The step -----------------------------------------------------------------------------------

    /// The schools still to be read: with no record, or one of another edition than a live file's; and one to be read
    /// again for its age or its copy, but where the site is of a new edition and no live file is yet: the record had
    /// is then the one that goes with what is told of the day.
    private var needed: [String] {
        let read = index?.directory ?? list?.directory
        return wanted.filter { id in
            guard gone[id] == nil else {
                return false
            }
            return held[id].map { had in isStale(had) || (renewing.contains(id) && read.map { sameStamp($0, had.directory) } ?? true) } ?? true
        }
    }

    /// Asks the phone for the copies not asked for yet of the saved schools wanted, one ask for each.
    private mutating func open(at now: LiveMoment) -> [HomeSchool] {
        opening = opening.filter { $0.value.left(at: now) > 0 }
        let ids = wanted.filter { saved.contains($0) && !opened.contains($0) && gone[$0] == nil && !askedFor.contains($0) }
        for id in ids {
            opened.insert(id)
            opening[id] = Wait(since: now, ms: KeptRules.openWait)
        }
        return ids.map { HomeSchool(id: $0) }
    }

    private func isStale(_ record: SchoolRecord) -> Bool {
        return live.contains { !sameStamp($0, record.directory) }
    }

    /// What to do at `now`.
    public mutating func step(at now: LiveMoment) -> RecordStep {
        guard inFront else {
            return RecordStep(opens: [], ask: nil, wake: nil)
        }
        let opens = open(at: now)
        let read = self.read(at: now)
        // A copy the phone does not give is waited for no longer than its time.
        let left = onWay == nil ? opening.values.map { $0.left(at: now) }.min() : nil
        return RecordStep(opens: opens, ask: read.ask, wake: [read.wake, left].compactMap { $0 }.min())
    }

    /// The read to start at `now`, or how long until there may be one.
    private mutating func read(at now: LiveMoment) -> (ask: RecordAsk?, wake: Int64?) {
        guard onWay == nil else {
            return (ask: nil, wake: nil)
        }
        if let shards = index {
            // An id before every shard's first is in none, and costs no read.
            lose(self.needed.filter { shards.shard(of: $0) == nil }, in: shards.directory)
        }
        let needed = self.needed.filter { opening[$0] == nil }
        guard !needed.isEmpty else {
            // What is read next is for a school asked for later: these are kept from before then.
            isAnew = false
            passed = []
            isTrying = false
            return (ask: nil, wake: nil)
        }
        if needed.contains(where: { passed.contains($0) }), nextPart(needed) == nil {
            // Every other school's shard has been asked for.
            tryFailed(at: now)
        }
        let isNew = needed.contains { held[$0] == nil }
        if let left = (isNew ? next : nextLook)?.left(at: now), left > 0 {
            return (ask: nil, wake: left)
        }
        guard let named = nextPart(needed) else {
            // The site still serves the edition these records are of.
            waitForEdition(at: now)
            return (ask: nil, wake: nextLook?.left(at: now))
        }
        tickets += 1
        let ask = RecordAsk(source: named.source, seconds: Double(RecordRun.timeout) / 1000, ticket: tickets, part: named.part)
        onWay = ask
        return (ask: ask, wake: nil)
    }

    /// The next read for the schools needed; nil where the index held is of the edition they are had in, or
    /// their shards did not come.
    private func nextPart(_ needed: [String]) -> (part: RecordAsk.Part, source: LiveSource)? {
        if let shards = index {
            let left = needed.filter { id in
                !passed.contains(id) && (held[id].map { !sameStamp($0.directory, shards.directory) || renewing.contains(id) } ?? true)
            }
            guard let first = left.first, let file = shards.shard(of: first) else {
                return nil
            }
            return (RecordAsk.Part.shard(left.filter { shards.shard(of: $0) == file }), LiveSource.site(file))
        }
        if let files = list, let named = files.detailsIndex {
            return (RecordAsk.Part.index, LiveSource.site(named))
        }
        return (RecordAsk.Part.list, LiveSource.files(again: again))
    }

    /// A read ended: what it brought, or nil for nothing.
    public mutating func ended(_ ask: RecordAsk, _ brought: RecordBrought?, at now: LiveMoment) {
        guard let asked = onWay, asked.ticket == ask.ticket else {
            return
        }
        onWay = nil
        guard let what = brought?.what else {
            if isAnew, case .shard(let ids) = ask.part {
                passed.formUnion(ids)
            } else {
                tryFailed(at: now)
            }
            return
        }
        switch (what, ask.part) {
        case (.list(let files), .list):
            guard files.detailsIndex != nil else {
                tryFailed(at: now)
                return
            }
            isAnew = again
            again = false
            list = files
            index = nil
            let needed = self.needed
            if !needed.isEmpty, needed.allSatisfy({ id in !renewing.contains(id) && held[id].map { sameStamp($0.directory, files.directory) } ?? false }) {
                // Only a newer edition is looked for, and the site does not serve it yet.
                waitForEdition(at: now)
            }
        case (.index(let shards), .index):
            guard let named = list, sameStamp(shards.directory, named.directory) else {
                tryFailed(at: now)
                return
            }
            index = shards
        case (.shard(let directory, let had), .shard(let ids)):
            guard let shards = index, sameStamp(directory, shards.directory) else {
                tryFailed(at: now)
                return
            }
            for record in had {
                held[record.id] = record.following(held[record.id])
                ticketsOf[record.id] = ask.ticket
                renewing.remove(record.id)
                if saved.contains(record.id) {
                    onPhone.insert(record.id)
                }
                let wasAskedFor = askedFor.remove(record.id) != nil
                let wasMissed = missed.remove(record.id) != nil
                if wasAskedFor || wasMissed {
                    found.insert(record.id)
                }
            }
            if passed.isEmpty {
                failed = false
                failures = 0
                next = nil
            }
            lose(ids.filter { id in !had.contains { $0.id == id } }, in: directory)
        default:
            tryFailed(at: now)
        }
    }

    /// The directory read does not have these schools. Said only of a list read anew: the one kept may be
    /// older than the search a school was found by.
    private mutating func lose(_ ids: [String], in directory: DirectoryStamp) {
        guard !ids.isEmpty else {
            return
        }
        guard isAnew else {
            startOver()
            return
        }
        for id in ids {
            gone[id] = directory
            held[id] = nil
            renewing.remove(id)
            onPhone.remove(id)
            if saved.contains(id) {
                dropped.append(HomeSchool(id: id))
            }
            askedFor.remove(id)
            found.remove(id)
            missed.insert(id)
        }
    }

    private mutating func tryFailed(at now: LiveMoment) {
        // A list asked for anew that did not come is a try, and so is a read made by one that did.
        let isTry = isAnew || again
        startOver()
        guard isTry else {
            return
        }
        failed = true
        looked = true
        isTrying = false
        next = Wait(since: now, ms: RecordRun.doubled(RecordRun.wait, failures, most: RecordRun.waitMost))
        nextLook = Wait(since: now, ms: RecordRun.doubled(RecordRun.editionWait, looks, most: RecordRun.editionWaitMost))
        failures += 1
    }

    private mutating func waitForEdition(at now: LiveMoment) {
        startOver()
        looked = true
        isTrying = false
        nextLook = Wait(since: now, ms: RecordRun.doubled(RecordRun.editionWait, looks, most: RecordRun.editionWaitMost))
        looks += 1
    }

    private static func doubled(_ first: Int64, _ times: Int, most: Int64) -> Int64 {
        var ms = first
        for _ in 0..<times where ms < most {
            ms *= 2
        }
        return min(ms, most)
    }
}
