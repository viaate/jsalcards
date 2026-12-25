// What My School holds of the live files and where its first reads stand (route-to-phone step
// 8): the screen's own form of the site's `settled` and of the update line's hold.
//
// The site's school panel draws nothing of a school until the record and the first read of
// the live files have ended (app/school.ts `watchSchool`: `settled`, :1524-1525, set once
// `reading.won` and `readFirst()` have both settled; `readFirst` awaits one `readLive`, which
// reads the closings and the predictions file together, `readLiveFiles`, :954, each given
// up after its timeout: 20 s for the closings file, data/live.ts `LIVE_READ_TIMEOUT_MS`, and
// 60 s for the predictions file, `PREDICTIONS_READ_TIMEOUT_MS`). Until then it shows its
// skeleton (`loadingView`, :787, :883; ui/DetailPanel.svelte:259-264). The app does the same: until
// the first read of both files has ended, with an answer, a failure or its timeout, the model
// leads with `loading` (sheet D's D5, approved in R28); the record is the input's own until
// route step 7 reads it. One page does not wait for the predictions file: a status posted for the
// day, which State/LiveRun.swift shows as soon as the closings file and the record are had.
//
// After that, a read that fails keeps what was read before, as the site's does ("A read that
// fails keeps what was read before", "it is still true as of its own time", school.ts, `take`):
// only a newer closings or predictions file is taken (`newerClosings`, `newerPredictions`,
// State/LiveSchedule.swift). What the update line says of the closings file is the site's
// `updateState` (State/Freshness.swift) over how long the app has held it: from when it was
// first taken, on both clocks (state/freshness.ts `heldSince`, `heldFor`, :102-128), so a file
// held past twenty minutes is no longer called live whatever the phone's clock says. Where no
// first read brought a file at all, the screen says it cannot reach its data (D5, the owner's
// line, R28 question 14), and that is all it says until a read brings one.
//
// The screen settles once, as the site's `settled` is set once and never unset: a first read
// seen run past its timeout is counted ended from then on (`giveUp`), so a wall clock set back
// after a jump ahead does not bring the loading back.
//
// Nothing here is kept past the app's life (what is, is State/KeptRules.swift's). All of it is a function of
// the reads and the moments it is told, on the phone's two clocks (`LiveMoment`): no clock is
// read here. Held by fake clocks (MySchoolReadsTests). Not public: State/LiveRun.swift keeps one.

/// Where the screen's reads of the live files stand, as the My School model reads them.
public struct LiveReads: Equatable, Sendable {
    /// The site's `settled`: the first read of both the closings file and the predictions
    /// file has ended, with an answer, a failure or its timeout.
    let settled: Bool
    /// Whether the phone is online (the site's `navigator.onLine`): the update line says
    /// "Offline" when it is not.
    let online: Bool
    /// How long the app has held the closings file it shows, in milliseconds, by its two
    /// clocks (freshness.ts `heldFor`): a file held longer than twenty minutes is not called
    /// live. 0 with no file.
    let closingsHeldMs: Int64

    /// Where the reads stand, as the picture tour hands them to a fixture's input (route step 8)
    /// and the app will from its reads (step 11).
    public init(settled: Bool, online: Bool, closingsHeldMs: Int64) {
        self.settled = settled
        self.online = online
        self.closingsHeldMs = max(0, closingsHeldMs)
    }

    /// The same reads as if the first ones had ended (State/LiveRun.swift: a status posted for the
    /// day is shown without waiting for the predictions file).
    var asSettled: LiveReads {
        return LiveReads(settled: true, online: online, closingsHeldMs: closingsHeldMs)
    }

    /// The reads of a page told from the phone's own copy, which no read of this launch has brought
    /// (`KeptRules.heldMs`).
    var asCopy: LiveReads {
        return LiveReads(settled: true, online: online, closingsHeldMs: KeptRules.heldMs(closingsHeldMs, isCopy: true))
    }
}

/// What the screen holds of the live files, in memory only, and where its first reads stand.
struct LiveHold: Equatable {
    /// The newest closings file taken, or none.
    private(set) var closings: ClosingsFile?
    /// The newest predictions file taken, or none.
    private(set) var predictions: PredictionsFile?
    /// While the directory changes: the last closings file held of each of the last two directories before the newest
    /// file's, the later one first, for the schools whose records are still of one of them (`KeptRules`, rule 12).
    private var closingsBefore: [ClosingsFile] = []
    /// The clocks of the same directories' last predictions files, with no chance in them.
    private(set) var clocksBefore: [PredictionsFile] = []
    /// The last season file read, or none.
    private(set) var season: SeasonFile?
    /// When each file held was first taken, on both clocks (freshness.ts `heldSince`).
    private(set) var since: [LiveFile: LiveMoment] = [:]
    /// When each file's first read began.
    private(set) var firstBegan: [LiveFile: LiveMoment] = [:]
    /// The files whose first read has ended: an answer, the file or not, a failure, or the read
    /// given up, by the fetcher or once seen past its timeout (`giveUp`).
    private(set) var firstEnded: Set<LiveFile> = []
    /// Whether the phone is online, as the system last said.
    var online = true

    /// The two files the site's `settled` waits for (`readLiveFiles` reads them together).
    static let settling: [LiveFile] = [.closings, .predictions]

    /// A read of a file began. Only the first is remembered: the screen settles once.
    mutating func began(_ file: LiveFile, at now: LiveMoment) {
        if firstBegan[file] == nil {
            firstBegan[file] = now
        }
    }

    /// A file's first read was cut off while the app was away (State/LiveRun.swift): the next
    /// one is its first, and its timeout is counted anew. One that had ended stays ended.
    mutating func startOver(_ file: LiveFile) {
        if !firstEnded.contains(file) {
            firstBegan[file] = nil
        }
    }

    /// A read of a file ended, whatever it brought: the file (taken first, with `take`), a
    /// 304, a 429, a failure, or the read given up after its timeout.
    mutating func ended(_ file: LiveFile) {
        firstEnded.insert(file)
    }

    /// A closings file a read brought, checked: taken when it is newer than the one held (or
    /// none is), and from then on held since `now`. True when it was taken.
    @discardableResult
    mutating func take(closings file: ClosingsFile, at now: LiveMoment) -> Bool {
        let kept = newerClosings(closings, file)
        guard kept == file, kept != closings else {
            return false
        }
        closingsBefore = LiveHold.before(file.directory, closings, closingsBefore) { $0.directory }
        closings = file
        since[.closings] = now
        return true
    }

    /// The files of other directories than the one of the file now taken: the last one held, and those before it.
    private static func before<File>(_ directory: DirectoryStamp, _ last: File?, _ all: [File], _ of: (File) -> DirectoryStamp) -> [File] {
        return Array(([last].compactMap { $0 } + all).filter { !sameStamp(of($0), directory) }.prefix(2))
    }

    /// Whether the directory changes or has changed: the files held are of two, or one of another was held before.
    var isBetweenTwo: Bool {
        guard closingsBefore.isEmpty, clocksBefore.isEmpty else {
            return true
        }
        return closings.flatMap { one in predictions.map { !sameStamp($0.directory, one.directory) } } ?? false
    }

    /// While the newest closings file (the phone's `copy`, where none was read) is of another directory than a school's
    /// record, the last one that can tell its day all the same, with the school as that file has it: the last file of
    /// the record's own directory, or, where the record is ahead of the files, one of a directory the school's place in
    /// is known. Nil for none.
    func lastClosings(for record: SchoolRecord, copy: ClosingsFile?) -> (file: ClosingsFile, school: SchoolRecord)? {
        guard let newest = closings ?? copy, !sameStamp(newest.directory, record.directory) else {
            return nil
        }
        if let own = closingsBefore.first(where: { sameStamp($0.directory, record.directory) }) {
            return (file: own, school: record)
        }
        return record.standing(in: newest.directory).map { (file: newest, school: $0) }
    }

    /// The phone's own copies, which the network's answer has shown to be the newest so far (State/
    /// KeptHold.swift): held from when the phone first had them.
    mutating func hold(_ copy: KeptHold.Copy<ClosingsFile>) {
        if closings == nil {
            closings = copy.file
            since[.closings] = copy.since
        }
    }

    mutating func hold(_ copy: KeptHold.Copy<PredictionsFile>) {
        if predictions == nil {
            predictions = copy.file
            since[.predictions] = copy.since
        }
    }

    mutating func hold(_ copy: KeptHold.Copy<SeasonFile>) {
        if season == nil {
            season = copy.file
            since[.season] = copy.since
        }
    }

    /// A predictions file a read brought, checked: taken when it was made later than the one
    /// held (or none is). True when it was taken.
    @discardableResult
    mutating func take(predictions file: PredictionsFile, at now: LiveMoment? = nil) -> Bool {
        let kept = newerPredictions(predictions, file)
        guard kept == file, kept != predictions else {
            return false
        }
        clocksBefore = LiveHold.before(file.directory, predictions.flatMap { sameStamp($0.directory, file.directory) ? nil : $0.clocksAlone }, clocksBefore) { $0.directory }
        predictions = file
        since[.predictions] = now
        return true
    }

    /// The network has answered for a file and the one held stands: it was had no later than now (`KeptRules.had`),
    /// whatever a clock said that has been put right since.
    mutating func stands(_ file: LiveFile, at now: LiveMoment) {
        since[file] = since[file].map { KeptRules.had($0, now: now) }
    }

    /// A season file a read brought, checked: it takes the place of the one held (the site
    /// reads one season file per panel and keeps it, data/season.ts `readSeason`). The file does
    /// not say when it was made, only the last day it counted: one of the same school year and
    /// directory whose counts end earlier is an older copy, and is not taken (the app's rule: it
    /// reads from two live roots). True when it was taken.
    @discardableResult
    mutating func take(season file: SeasonFile, at now: LiveMoment? = nil) -> Bool {
        if let held = season, file.contentSha256 != nil, file.season == held.season, file.directory == held.directory,
           file.through.utf8.lexicographicallyPrecedes(held.through.utf8) {
            return false
        }
        season = file
        since[.season] = now ?? since[.season]
        return true
    }

    /// Each first read seen run past its timeout at `now`, on either clock, is counted ended
    /// from then on, as the site's read is given up then and its `settled`, once set, stays set
    /// (school.ts:1524-1525). `reads(at:)` and `input` do this first, so every wake that shows
    /// the screen does.
    mutating func giveUp(at now: LiveMoment) {
        for file in LiveHold.settling where !firstEnded.contains(file) && untilGivenUp(file, at: now) == 0 {
            firstEnded.insert(file)
        }
    }

    /// Whether the first reads have settled at `now`: each of the two files' first read has
    /// ended (`firstEnded`, which `giveUp` adds to), or has run past its timeout
    /// (`LiveSchedule.timeout`) on either clock, as the site's read is given up then. A file
    /// whose first read has not begun has not settled.
    func settled(at now: LiveMoment) -> Bool {
        return LiveHold.settling.allSatisfy { file in
            firstEnded.contains(file) || untilGivenUp(file, at: now) == 0
        }
    }

    /// How long from `now` until the first reads settle by their timeouts alone: 0 when they
    /// have settled, nil while a file's first read has not begun (nothing can be counted yet).
    func untilSettled(at now: LiveMoment) -> Int64? {
        var longest: Int64 = 0
        for file in LiveHold.settling where !firstEnded.contains(file) {
            guard let left = untilGivenUp(file, at: now) else {
                return nil
            }
            longest = max(longest, left)
        }
        return longest
    }

    /// How long from `now` until a file's first read runs past its timeout, on whichever of
    /// the two clocks has less left; nil before it began.
    private func untilGivenUp(_ file: LiveFile, at now: LiveMoment) -> Int64? {
        guard let since = firstBegan[file] else {
            return nil
        }
        let timeout = LiveSchedule.timeout(file)
        let forward = timeout - (now.monotonic - since.monotonic)
        let wall = timeout - (now.wall - since.wall)
        return max(min(forward, wall), 0)
    }

    /// How long from `now` until the screen is next woken (route step 1c's pace, with the first
    /// reads): for the next read due or the model's next change (`LiveSchedule.nextWake`), or,
    /// while the first reads have not settled, for the moment their timeouts settle them,
    /// whichever comes first. Each wake shows the screen again.
    func nextWake(_ schedule: LiveSchedule, nextChange: Int64?, now: LiveMoment) -> Int64 {
        let wake = schedule.nextWake(nextChange: nextChange, now: now)
        guard !settled(at: now), let left = untilSettled(at: now) else {
            return wake
        }
        return min(wake, left)
    }

    /// How long the closings file held has been held at `now` (freshness.ts `heldFor`): the
    /// larger of what the two clocks say has passed, never less than 0; 0 with none.
    func closingsHeld(at now: LiveMoment) -> Int64 {
        guard let since = since[.closings] else {
            return 0
        }
        return max(0, now.monotonic - since.monotonic, now.wall - since.wall)
    }

    /// Where the reads stand at `now`, as the model reads them, each first read seen past its
    /// timeout given up first (`giveUp`).
    mutating func reads(at now: LiveMoment) -> LiveReads {
        giveUp(at: now)
        return LiveReads(settled: settled(at: now), online: online, closingsHeldMs: closingsHeld(at: now))
    }

    /// Whether the chance of the predictions file held is over: 90 minutes after the file was made, on either
    /// clock (`KeptRules.untilOver`), so a clock set back does not make it young again.
    func chanceIsOver(at now: LiveMoment) -> Bool {
        guard let file = predictions, let from = since[.predictions] else {
            return false
        }
        return KeptRules.untilOver(made: file.generatedAtMs, since: from, now: now) == 0
    }

    /// The My School input at `now`: the files held, the school's zone the panel tells from
    /// them (`toldSchoolZone`), the viewer's zone, and where the reads stand. The moment the
    /// model is told is the wall clock's, as every model reads it. A closings file of another
    /// directory than the record's says nothing of the school, not even that nothing is posted
    /// for it, so it is had as none (an edition change, State/LiveRun.swift).
    /// The files named after it are the phone's own copies, told where this launch's reads have brought none
    /// (State/KeptHold.swift), and `closings` also the last file of the record's own directory (`lastClosings`).
    /// `zones` are predictions files that may tell no chance: the school's clock is
    /// the same in every file of its directory, and in one of the directory before. No chance of a file is told that
    /// is over (`chanceIsOver`), and none at all while no closings file has come, of any directory: the day may well be
    /// called off (the site's `unheard`, app/school.ts). The site gives a chance where its server answers that there is
    /// no such file; the app does not tell that answer from none.
    mutating func input(
        school: Int, record: SchoolRecord, viewerZone: String?, at now: LiveMoment, closings kept: ClosingsFile? = nil, season keptSeason: SeasonFile? = nil,
        predictions keptPredictions: PredictionsFile? = nil, zones: [PredictionsFile] = []
    ) -> MySchoolInput {
        let isUntold = chanceIsOver(at: now) || (closings == nil && kept == nil)
        var input = MySchoolInput(
            closings: [closings, kept].compactMap { $0 }.first { sameStamp($0.directory, record.directory) },
            predictions: isUntold ? nil : predictions ?? keptPredictions,
            season: season ?? keptSeason,
            school: school,
            record: record,
            schoolZone: toldSchoolZone([predictions].compactMap { $0 } + zones + clocksBefore, record: record),
            viewerZone: viewerZone,
            now: now.wall
        )
        input.reads = reads(at: now)
        return input
    }
}
