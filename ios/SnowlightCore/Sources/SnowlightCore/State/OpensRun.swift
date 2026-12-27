// The reads of live/opens.json (Files/OpensFile.swift), a run of its own beside the run of the live files, as a day's
// file has one (State/DayRun.swift). Nothing waits for it: no page, no first read and no picture.
//
//   - It is written with the closings file and is true only beside that one. So it is read when a closings file is held
//     that it was not written with, at once, and with the two of one publish in hand not again.
//   - A copy of another publish (the hosts may serve one some seconds old) and a read that brought nothing are followed
//     by one more after a minute, and then by one every five minutes, as long as the closings file stays the same. A
//     host that says "too many" is given longer each time.
//   - Only for a school shown, with the app in front, and only by the app: a widget and a card have no line for it.
//   - The same roots, the same time limit, the same tag (State/RootedRun.swift).
//
// Nothing of it is kept on the phone. No clock is read here and nothing fetched (OpensRunTests).

struct OpensRun {
    /// How long after a read that did not bring the file wanted the next one is made, the first time.
    static let soon: Int64 = minuteMs

    private struct OnWay {
        let ticket: Int
        let began: LiveMoment
        /// When the closings file it was asked for was made.
        let wanted: Int64
    }

    private var file: OpensFile?
    private var isReading = false
    /// When the closings file held was made.
    private var wanted: Int64?
    /// The closings file for which a read has ended, whatever it brought.
    private var tried: Int64?
    private var schedule = LiveSchedule()
    private var onWay: OnWay?
    /// The one read sooner than the pace.
    private var again: LiveRun.Wait?
    /// The number of the last read: far below those of the days' reads, which count down from 0.
    private var ticket = Int.min / 2

    init() {}

    /// What the screens are handed; nil before a file has come.
    var word: OpensWord? {
        return file.map { OpensWord(file: $0, isRenewing: wanted != nil && tried != wanted) }
    }

    /// Whether the app is in front with a school shown.
    mutating func read(_ now: Bool) {
        isReading = now
    }

    mutating func saves(_ isSaving: Bool) {
        schedule.isSaving = isSaving
    }

    /// The phone is on a network again: a read on its way may hang on the one before.
    mutating func online() {
        onWay = nil
        owe()
    }

    /// The closings file now held.
    mutating func beside(_ closings: ClosingsFile?) {
        guard wanted != closings?.generatedAtMs else {
            return
        }
        wanted = closings?.generatedAtMs
        onWay = nil
        owe()
        if let made = wanted, file?.generatedAtMs == made {
            tried = made
        }
    }

    /// A host that said "too many" is still given its time.
    private mutating func owe() {
        again = nil
        if (schedule.refused[.opens] ?? 0) == 0 {
            schedule.owe(.opens)
        }
    }

    private var isWanted: Bool {
        return isReading && wanted != nil && file?.generatedAtMs != wanted
    }

    private func untilRead(at now: LiveMoment) -> Int64 {
        let paced = schedule.untilDue(.opens, at: now)
        return again.map { min($0.left(at: now), paced) } ?? paced
    }

    private func untilGivenUp(_ read: OnWay, at now: LiveMoment) -> Int64 {
        return LiveRun.Wait(since: read.began, ms: LiveSchedule.timeout(.opens)).left(at: now)
    }

    /// The read to start at `now`.
    mutating func asks(at now: LiveMoment) -> [LiveAsk] {
        if let read = onWay, untilGivenUp(read, at: now) == 0 {
            close(read, ReadEnd.failed, at: now)
        }
        guard isWanted, onWay == nil, let made = wanted, untilRead(at: now) == 0 else {
            return []
        }
        ticket += 1
        again = nil
        schedule.begin(.opens, at: now)
        onWay = OnWay(ticket: ticket, began: now, wanted: made)
        return [LiveAsk(
            source: .live(.opens), seconds: Double(LiveSchedule.timeout(.opens)) / 1000, ticket: ticket, part: .live(.opens), isQuick: false
        )]
    }

    /// How long until `asks` has something to do; nil for nothing.
    func untilNext(at now: LiveMoment) -> Int64? {
        if let read = onWay {
            return untilGivenUp(read, at: now)
        }
        return isWanted ? untilRead(at: now) : nil
    }

    /// A read ended. True where the tag its host gave the file now stands for the file held (as `LiveRun.ended`).
    mutating func ended(_ ask: LiveAsk, _ end: LiveEnd, at now: LiveMoment) -> Bool {
        var stands = false
        if case .brought(let brought) = end, case .opens(let next) = brought.what {
            stands = file.map { $0.generatedAtMs <= next.generatedAtMs } ?? true
            if stands {
                file = next
            }
        }
        guard let read = onWay, read.ticket == ask.ticket else {
            return stands
        }
        let how: ReadEnd
        switch end {
        case .brought:
            how = ReadEnd.newer
        case .unchanged:
            how = ReadEnd.unchanged
        case .tooMany:
            how = ReadEnd.tooMany
        case .failed, .wrong:
            how = ReadEnd.failed
        }
        close(read, how, at: now)
        return stands
    }

    private mutating func close(_ read: OnWay, _ how: ReadEnd, at now: LiveMoment) {
        onWay = nil
        schedule.end(.opens, how)
        let isFirst = tried != read.wanted
        tried = read.wanted
        if isWanted, isFirst, how != ReadEnd.tooMany {
            again = LiveRun.Wait(since: now, ms: OpensRun.soon)
        }
    }
}
