// Whether the live files held can say that nothing is on file for a school.
//
// Back in front after longer than a closings file counts as live (a night), what is held is of before
// the app was away. What it says was posted for today is still so; that it holds nothing for a school
// says nothing of today. My School therefore never says so of the home school until the first reads
// since have ended (State/LiveRun.swift, `heldFromBefore`), and no row, card or page of another school
// may either: a family with three schools would read it as "open". So it is as the app is opened: a home
// school that is closed is shown before the predictions file has come, by far the larger, and until it has,
// the others may have a chance still on its way. Here the same is known from the outside: both files are
// newer than those held as the app was opened or came back, or so long has passed in front that both
// first reads have ended, with an answer or without. The run's own word stands beside it (`saysNothing`): a file
// that came just as the app was put away can be told of only as it is back, newer than those held and of last night
// all the same.

public struct FilesFromBefore: Equatable, Sendable {
    /// The longest a first read of either file takes, in milliseconds, with the one that follows a read
    /// lost at once: then what is held is all there is.
    static let longest: Int64 = LivePace.chancesTimeout + LiveRun.lostWithin + 1_000

    /// Whether the app has been in front at all, when it left the front, and when it was opened or came back
    /// after too long away.
    private var isOpened = false
    private var left: LiveMoment?
    private var back: LiveMoment?
    /// When the files held were made, and those held as it came back.
    private var made: [Int64?] = [nil, nil]
    private var madeThen: [Int64?] = [nil, nil]

    public init() {}

    /// The app came to the front, or leaves it.
    public mutating func front(_ now: Bool, at moment: LiveMoment) {
        guard now else {
            left = moment
            return
        }
        let away = left.map { max(moment.wall - $0.wall, moment.monotonic - $0.monotonic) } ?? 0
        left = nil
        if away >= liveFreshMs || !isOpened {
            isOpened = true
            back = moment
            madeThen = made
        } else if back != nil {
            // Put away again before the reads had ended: they start over.
            back = moment
        }
    }

    /// The files now held.
    public mutating func hold(closings: ClosingsFile?, predictions: PredictionsFile?) {
        made = [closings?.generatedAtMs, predictions?.generatedAtMs]
    }

    /// Whether what is held may say that nothing is on file. `isFromBefore` is the run's own word that it is of
    /// before a long time away, with a first read since still to end (`LiveRun.isFromBefore`).
    public func saysNothing(isFromBefore: Bool, at moment: LiveMoment) -> Bool {
        return !isFromBefore && untilSaid(at: moment) == 0
    }

    /// How long until what is held may say that nothing is on file, in milliseconds; 0 where it may now.
    public func untilSaid(at moment: LiveMoment) -> Int64 {
        guard let since = back, zip(made, madeThen).contains(where: { $0 == $1 }) else {
            return 0
        }
        let passed = max(moment.wall - since.wall, moment.monotonic - since.monotonic)
        return max(0, FilesFromBefore.longest - passed)
    }
}
