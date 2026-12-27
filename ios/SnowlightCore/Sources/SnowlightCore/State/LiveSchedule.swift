// When the app reads the live files and when My School shows again (route-to-phone step 1c,
// PLAN 3.3 "keep the site's numbers"): which of two files is kept (only a newer one), how often
// each file is read and how long a read may take, and when the screen shows again by the clock
// alone (the site's turn timer). All of it is a pure function of the reads so far, the model's
// next change and the moment, read on the phone's two clocks (`LiveMoment`): no clock is read
// here, no timer is set and nothing is fetched (the fetcher and the device's clocks come in
// step 3, which also gives up a read on its way past its timeout). Held to the site by the
// golden family newer.json and by fake clocks (LiveScheduleTests).
// The kit sees of it only the moment it makes and the files' names (State/LiveRun.swift asks).

/// The site's pace, in milliseconds.
enum LivePace {
    /// How often the closings file is read while the screen is in front (data/live.ts
    /// `LIVE_POLL_MS`).
    static let closingsEvery: Int64 = 60_000
    /// How long one read of it may take (`LIVE_READ_TIMEOUT_MS`).
    static let closingsTimeout: Int64 = 20_000
    /// How often the predictions file is read (`LIVE_SIDE_POLL_MS`); the first read of a
    /// screen just opened reads it afresh.
    static let chancesEvery: Int64 = 300_000
    /// How long one read of it may take (`PREDICTIONS_READ_TIMEOUT_MS`).
    static let chancesTimeout: Int64 = 60_000
    /// How often the season file is read while the screen is in front: the site's
    /// `SEASON_READ_MS` (data/season.ts:36), the time one read of it serves every panel opened
    /// after it (`readSeason`). The site itself reads the file only as a panel opens
    /// (app/school.ts:1499-1504) and never again while it is open: reading it again at this
    /// pace, with the closings file's timeout (`timeout(_:)`), is the app's rule (the route's
    /// "season 10 min"), as the back-off below is.
    static let seasonEvery: Int64 = 600_000
    /// The longest one wait of the turn timer (data/live.ts `MAX_TURN_WAIT_MS`): a turn
    /// further off is waited for again from then.
    static let turnWaitMost: Int64 = 6 * hourMs
    /// How long after its turn the timer runs, so the clock has passed it
    /// (`TURN_SLACK_MS`).
    static let turnSlack: Int64 = 250
    /// The most a run of the host's "too many" (429) may stretch a file's pace: six times it,
    /// as the site stretches its own retries of the zones (data/live.ts `ZONES_RETRY_MAX_MS`,
    /// six of `LIVE_SIDE_POLL_MS`). The site itself has no rule for a 429 (PLAN 3.3 asks for
    /// one): this one is the app's.
    static let backOffMost: Int64 = 6
    /// How many times its pace a file waits while the phone is in Low Data Mode: half as many reads (the app's
    /// rule; the site cannot know).
    static let savingTimes: Int64 = 2
}

/// The closings file to keep (data/live.ts `newerClosings`): `next` when its generated_at is
/// later, as text, than `prev`'s (or there is no `prev`), else `prev`. A failed read (nil)
/// keeps `prev`. Only the files' own stamps are compared, never the device's clock.
func newerClosings(_ prev: ClosingsFile?, _ next: ClosingsFile?) -> ClosingsFile? {
    guard let taken = next else {
        return prev
    }
    guard let held = prev else {
        return taken
    }
    // `next.generated_at > prev.generated_at`: JavaScript compares text unit by unit.
    return held.generatedAt.utf16.lexicographicallyPrecedes(taken.generatedAt.utf16) ? taken : held
}

/// The predictions file to keep (data/live.ts `newerPredictions`): `next` when it was made
/// later than `prev` (or there is no `prev`), by the files' own generated_at, else `prev`.
func newerPredictions(_ prev: PredictionsFile?, _ next: PredictionsFile?) -> PredictionsFile? {
    guard let taken = next else {
        return prev
    }
    guard let held = prev else {
        return taken
    }
    return taken.generatedAtMs > held.generatedAtMs ? taken : held
}

/// How long the site's turn timer waits for a turn at `now` (data/live.ts `turnTimer`): until
/// the turn (at once for one gone), at most `turnWaitMost`, and `turnSlack` more; nil for no
/// turn, and no timer.
func turnWait(_ turn: Int64?, now: Int64) -> Int64? {
    guard let at = turn else {
        return nil
    }
    return min(max(at - now, 0), LivePace.turnWaitMost) + LivePace.turnSlack
}

/// A moment on the phone's two clocks, in milliseconds (data/live.ts `Clocks`): the wall clock,
/// what the phone says the time is, which can be set back or jump ahead and goes on while the
/// phone sleeps; and a clock that only moves forward, whatever the wall clock is set to (from
/// any start: only how far it moved counts), which may stand still while the phone sleeps.
public struct LiveMoment: Equatable, Sendable {
    /// The wall clock: the instant, as every model and file reads it.
    let wall: Int64
    /// The clock that only moves forward.
    let monotonic: Int64

    public init(wall: Int64, monotonic: Int64) {
        self.wall = wall
        self.monotonic = monotonic
    }

    /// Whether the wall clock was set anew between an earlier moment and this one: by a minute or more, on either
    /// side of what the clock that only moves forward says has passed. What waits for a time of day, with
    /// that clock alone to count by, then waits for the wrong one.
    public func isSetAnew(since earlier: LiveMoment) -> Bool {
        return abs((wall - earlier.wall) - (monotonic - earlier.monotonic)) >= minuteMs
    }
}

/// A live file the app reads: three it reads again and again; one day's, only while a pick of the game waits for that
/// day (State/DayRun.swift); and some that a run of their own may read beside those: the schools that said they are
/// open, the weather outside, now and at the bus hour, and what is known of the past. Nothing here waits for one of them.
public enum LiveFile: Equatable, Hashable, Sendable {
    /// live/closings.json
    case closings
    /// predictions/latest.json
    case predictions
    /// live/season.json
    case season
    /// live/opens.json
    case opens
    /// weather/now.json
    case weatherNow
    /// weather/bus-hour.json
    case busHour
    /// predictions/habits/<number>.json (State/PastRun.swift)
    case habits(LivePart)
    /// predictions/standing/<stamp>.json
    case standing(StandingStamp)
    /// live/days/<day>.json
    case day(LiveDay)
    /// predictions/parts/<number>.json: a school's own part of the predictions file, read in its place by a widget
    /// (State/RootedRun.swift). To the run of the reads it is the predictions file.
    case part(LivePart)

    /// The three read for every school, in the order the screen asks for them. A day's is never one of them.
    static let always: [LiveFile] = [.closings, .predictions, .season]
}

/// How a read of a file ended.
enum ReadEnd: Equatable {
    /// A file newer than the one held: taken.
    case newer
    /// The file held is still the newest: the host said it has not changed (a 304), or sent
    /// a file no newer than the one held, which is not taken (`newerClosings`).
    case unchanged
    /// The host said too many (a 429): the next read of this file waits longer.
    case tooMany
    /// The read failed or took longer than its timeout: what is held stays.
    case failed
}

/// The reads so far, and from them which files are read and how long until the screen shows
/// again. A file's time is counted from its last read's start on both clocks, as the site
/// counts a poll's (data/live.ts `elapsed`, `pollWhileVisible`): it is due once its period has
/// passed on the clock that only moves forward or on the wall clock (which also counts the time
/// the phone slept). A wall clock set back counts nothing there, so it never holds a read off.
/// The model's next change is an instant on the wall clock, and the turn timer waits for it on
/// that clock, as the site's does (`turnWait`).
struct LiveSchedule: Equatable {
    /// When each file's last read began; none for a file never read, or (the closings file)
    /// owed a read since the phone came back online.
    private(set) var began: [LiveFile: LiveMoment] = [:]
    /// How many reads of each file in a row the host answered "too many".
    private(set) var refused: [LiveFile: Int] = [:]
    /// Whether the phone is in Low Data Mode on the network it is on, as the system says.
    var isSaving = false

    /// How often a file is read now: half as often in Low Data Mode.
    func pace(_ file: LiveFile) -> Int64 {
        return LiveSchedule.every(file) * (isSaving ? LivePace.savingTimes : 1)
    }

    /// How often a file is read.
    static func every(_ file: LiveFile) -> Int64 {
        switch file {
        case .closings:
            return LivePace.closingsEvery
        case .predictions, .part:
            return LivePace.chancesEvery
        case .day:
            // The live run writes a day's file again about every five minutes.
            return LivePace.chancesEvery
        case .opens, .weatherNow, .busHour, .habits, .standing:
            // Written with the closings file and with the chances: read as often as the chances are.
            return LivePace.chancesEvery
        case .season:
            return LivePace.seasonEvery
        }
    }

    /// How long one read of a file may take; the season file's, a day's and the three the app
    /// alone reads are the closings file's (the app's rule: the site's season read has no timeout of its own).
    static func timeout(_ file: LiveFile) -> Int64 {
        switch file {
        case .closings, .season, .day, .opens, .weatherNow, .busHour, .habits, .standing:
            return LivePace.closingsTimeout
        case .predictions, .part:
            return LivePace.chancesTimeout
        }
    }

    /// How long after its last read began a file is read again: its pace, doubled for each
    /// "too many" in a row, at most `backOffMost` times its pace.
    func period(_ file: LiveFile) -> Int64 {
        let pace = pace(file)
        var wait = pace
        for _ in 0..<(refused[file] ?? 0) where wait < pace * LivePace.backOffMost {
            wait *= 2
        }
        return min(wait, pace * LivePace.backOffMost)
    }

    /// How long from `now` until a file is due: none left (0) for a file never read or owed a
    /// read; else what is left of its period on whichever of the two clocks has less left.
    func untilDue(_ file: LiveFile, at now: LiveMoment) -> Int64 {
        guard let since = began[file] else {
            return 0
        }
        let period = period(file)
        let forward = period - (now.monotonic - since.monotonic)
        let wall = period - (now.wall - since.wall)
        return max(min(forward, wall), 0)
    }

    /// The files to read at `now`, in the order the screen asks for them.
    func reads(at now: LiveMoment) -> [LiveFile] {
        return LiveFile.always.filter { untilDue($0, at: now) == 0 }
    }

    /// A read of a file began.
    mutating func begin(_ file: LiveFile, at now: LiveMoment) {
        began[file] = now
    }

    /// A read of a file ended.
    mutating func end(_ file: LiveFile, _ how: ReadEnd) {
        if how == ReadEnd.tooMany {
            refused[file] = (refused[file] ?? 0) + 1
        } else {
            refused[file] = 0
        }
    }

    /// The phone came back online while the screen is in front (data/live.ts
    /// `pollWhileVisible`'s `online`, :386-392, which reads only while the page is seen): the
    /// closings file held may be older than a read could now get, so it is read at once,
    /// whatever is left of its period, as the site renews its one reader of that file and reads
    /// through it (`closingsReader`'s `renew`, :574-581, which also gives up a read of it on its
    /// way: that is the caller's to do). The predictions file keeps its own pace: the site's
    /// read on coming back passes the panel's five-minute gate and the reader's own
    /// (app/school.ts:1380-1404, data/live.ts:715-719), which coming back opens neither of. The
    /// season file keeps its own too: the site reads it only as a panel opens. A run of "too
    /// many" is kept: a 429 again stretches the closings file's period further. That is the site's rule: the app
    /// asks for the other two then as well (`LiveRun.online`, by `owe`).
    mutating func online() {
        owe(.closings)
    }

    /// A file is owed a read at once, whatever is left of its period (State/LiveRun.swift:
    /// when the app comes back to the front, the phone back online, or a person asks for it).
    mutating func owe(_ file: LiveFile) {
        began[file] = nil
    }

    /// How long from `now` until the screen is next woken: for the next read due, or to show
    /// again at the model's next change by the site's turn timer (`turnWait`, on the wall
    /// clock), whichever comes first; 0 when a file is due now. Each read shows the screen
    /// again too, as the site's poll does.
    func nextWake(nextChange: Int64?, now: LiveMoment) -> Int64 {
        var first: Int64?
        for file in LiveFile.always {
            let left = untilDue(file, at: now)
            if first.map({ left < $0 }) ?? true {
                first = left
            }
        }
        let read = first ?? 0
        if let wait = turnWait(nextChange, now: now.wall), wait < read {
            return wait
        }
        return read
    }
}
