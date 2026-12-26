// The reads of a day's own file (live/days/<day>.json, Files/DayFile.swift), the fourth of the live files
// and the one the app does not read by itself: the game asks for a day's while a pick waits for it
// and the closings file says that it can be told (`CallItBook.days`), and for no other. With nothing asked
// for, nothing is read, so a phone with no pick makes no request more than it did.
//
//   - A day asked for is read at once, and most often once: the file settles the pick, and the game
//     asks no more. One that cannot settle it yet (made before the day could be told: the hosts may
//     serve a copy some minutes old) is asked for again every five minutes, by its tag.
//   - A read that brought nothing is made again 1, 2, 4, 8 and 16 s after, then every five minutes, as a
//     live file never had is (State/LiveRun.swift); a host that says "too many" is given longer each time.
//   - The same roots, the same time limit, the same tags (State/RootedRun.swift).
//   - The host's own word that there is no such file (`absent`) is an answer: no file is
//     written for a day on which no school anywhere showed a status.
//   - Only for a school shown, with the app in front. A read cut off as the app was put away is no try.
//
// Nothing of it is kept on the phone. No clock is read here and nothing fetched (DayRunTests).

/// What the reads of a day's file have come to.
enum DayWord: Equatable, Sendable {
    case file(DayFile)
    /// The host has no file for the day.
    case absent
    /// No read has brought an answer; `isGivenUp` once the quick ones have all failed too.
    case failed(isGivenUp: Bool)
}

/// What is known of the days asked for: nothing of one whose first read is still on its way. Public as the files
/// are: the type, not what it holds.
public struct DayWords: Equatable, Sendable {
    var said: [LiveDay: DayWord] = [:]

    public init() {}

    func word(of day: String) -> DayWord? {
        return LiveDay(day).flatMap { said[$0] }
    }
}

struct DayRun {
    /// A read on its way.
    private struct OnWay {
        let ticket: Int
        let began: LiveMoment
        /// Whether the app has left the front since it began.
        var wasAway = false

        init(ticket: Int, began: LiveMoment) {
            self.ticket = ticket
            self.began = began
        }
    }

    private(set) var words = DayWords()
    private var wanted: [LiveDay] = []
    private var isReading = false
    private var schedule = LiveSchedule()
    private var onWay: [LiveDay: OnWay] = [:]
    /// The next quick read of a day with no answer, and how many reads in a row brought none.
    private var quick: [LiveDay: LiveRun.Wait] = [:]
    private var failures: [LiveDay: Int] = [:]
    /// The number of the last read: below 0, where the run of the other files counts up from it.
    private var ticket = 0

    init() {}

    /// The days the game waits for. What is had of any other goes; those are given back.
    mutating func want(_ days: [LiveDay]) -> [LiveDay] {
        let gone = wanted.filter { !days.contains($0) }
        for day in gone {
            words.said[day] = nil
            onWay[day] = nil
            quick[day] = nil
            failures[day] = nil
            schedule.end(.day(day), ReadEnd.unchanged)
            schedule.owe(.day(day))
        }
        wanted = days
        return gone
    }

    /// Whether the app is in front with a school shown. Coming back, what has no answer is asked for at once.
    mutating func read(_ now: Bool) {
        let returns = now && !isReading
        isReading = now
        if returns {
            startAgain(givingUp: false)
        }
        if !now {
            for day in onWay.keys {
                onWay[day]?.wasAway = true
            }
        }
    }

    /// The phone is on a network again: a read on its way may hang on the one before.
    mutating func online() {
        startAgain(givingUp: true)
    }

    /// Whether the phone is in Low Data Mode (`LiveRun.saves`).
    mutating func saves(_ isSaving: Bool) {
        schedule.isSaving = isSaving
    }

    private mutating func startAgain(givingUp: Bool) {
        for day in wanted where !isAnswered(day) {
            if givingUp {
                onWay[day] = nil
            }
            quick[day] = nil
            failures[day] = 0
            // A host that said "too many" is still given its time.
            if onWay[day] == nil, (schedule.refused[.day(day)] ?? 0) == 0 {
                schedule.owe(.day(day))
            }
        }
    }

    private func isAnswered(_ day: LiveDay) -> Bool {
        switch words.said[day] {
        case .file?, .absent?:
            return true
        case .failed?, nil:
            return false
        }
    }

    /// How long until a day is read, with none on its way.
    private func untilRead(_ day: LiveDay, at now: LiveMoment) -> Int64 {
        let paced = schedule.untilDue(.day(day), at: now)
        return quick[day].map { min($0.left(at: now), paced) } ?? paced
    }

    private func untilGivenUp(_ read: OnWay, _ day: LiveDay, at now: LiveMoment) -> Int64 {
        return LiveRun.Wait(since: read.began, ms: LiveSchedule.timeout(.day(day))).left(at: now)
    }

    /// The reads to start at `now`.
    mutating func asks(at now: LiveMoment) -> [LiveAsk] {
        for day in wanted {
            if let read = onWay[day], untilGivenUp(read, day, at: now) == 0 {
                close(day, ReadEnd.failed, isAbsent: false, at: now)
            }
        }
        guard isReading else {
            return []
        }
        var asks: [LiveAsk] = []
        for day in wanted where onWay[day] == nil && untilRead(day, at: now) == 0 {
            ticket -= 1
            let file = LiveFile.day(day)
            asks.append(LiveAsk(
                source: .live(file), seconds: Double(LiveSchedule.timeout(file)) / 1000, ticket: ticket, part: .live(file),
                isQuick: quick[day] != nil
            ))
            quick[day] = nil
            schedule.begin(file, at: now)
            onWay[day] = OnWay(ticket: ticket, began: now)
        }
        return asks
    }

    /// How long until `asks` has something to do; nil for nothing.
    func untilNext(at now: LiveMoment) -> Int64? {
        guard isReading else {
            return nil
        }
        return wanted.map { day in onWay[day].map { untilGivenUp($0, day, at: now) } ?? untilRead(day, at: now) }.min()
    }

    /// A read of a day's file ended; `isAbsent` where the host said itself that it has none. True where the tag its
    /// host gave the file now stands for the file held (as `LiveRun.ended`).
    mutating func ended(_ day: LiveDay, _ ask: LiveAsk, _ end: LiveEnd, isAbsent: Bool, at now: LiveMoment) -> Bool {
        guard wanted.contains(day) else {
            return false
        }
        var stands = false
        if case .brought(let brought) = end, case .day(let next) = brought.what {
            var held: DayFile?
            if case .file(let file)? = words.said[day] {
                held = file
            }
            stands = held.map { $0.generatedAtMs <= next.generatedAtMs } ?? true
            if stands {
                words.said[day] = DayWord.file(next)
            }
        }
        guard let read = onWay[day], read.ticket == ask.ticket else {
            return stands
        }
        let how: ReadEnd
        switch end {
        case .brought:
            how = ReadEnd.newer
        case .unchanged:
            how = isAnswered(day) ? ReadEnd.unchanged : ReadEnd.failed
        case .tooMany:
            how = ReadEnd.tooMany
        case .failed, .wrong:
            how = isAbsent ? ReadEnd.unchanged : ReadEnd.failed
        }
        close(day, how, isAbsent: isAbsent, at: now)
        return stands
    }

    /// The read on its way is over.
    private mutating func close(_ day: LiveDay, _ how: ReadEnd, isAbsent: Bool, at now: LiveMoment) {
        guard let read = onWay.removeValue(forKey: day) else {
            return
        }
        schedule.end(.day(day), how)
        if isAbsent, !isAnswered(day) {
            words.said[day] = DayWord.absent
        }
        guard !isAnswered(day) else {
            quick[day] = nil
            failures[day] = 0
            return
        }
        if read.wasAway, how == ReadEnd.failed {
            schedule.owe(.day(day))
            return
        }
        let failed = failures[day] ?? 0
        failures[day] = failed + 1
        if how == ReadEnd.failed, let ms = element(LiveRun.quickWaits, failed) {
            quick[day] = LiveRun.Wait(since: now, ms: ms)
        }
        // One lost at once was most often lost with its connection: the one a second later is waited for too.
        let isLost = how == ReadEnd.failed && failed == 0 && LiveRun.Wait(since: read.began, ms: LiveRun.lostWithin).left(at: now) > 0
        if words.said[day] != nil || !isLost {
            words.said[day] = DayWord.failed(isGivenUp: failed >= LiveRun.quickWaits.count || words.said[day] == DayWord.failed(isGivenUp: true))
        }
    }
}
