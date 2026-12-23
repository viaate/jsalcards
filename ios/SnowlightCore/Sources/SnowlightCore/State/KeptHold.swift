// The phone's copies of the live files while the app runs (lead ruling R39): each stands here, apart from
// what this launch's reads brought (State/LiveHold.swift), until the network has answered for that
// file. Then it is either the newest there is, and goes into the hold as if it had been read at the
// moment the phone first had it, or it is gone.
//
// So whatever is in the hold is this launch's own, and only that is handed to the map, the game and the look
// for a new directory. A copy speaks of a school's day alone, on My School and in the other schools' rows,
// cards and pages, by State/KeptRules.swift and with its age (State/KeptPages.swift). State/LiveRun.swift
// keeps the one there is.

struct KeptHold: Equatable {
    /// A copy of a file, with when the phone first had it.
    struct Copy<File: Equatable & Sendable>: Equatable, Sendable {
        let file: File
        /// When it was made, where it says so.
        let made: Int64?
        /// When it was first had, on both clocks: the wall clock's is the one kept.
        let since: LiveMoment

        /// The same as the file held from `now` on (`KeptRules.had`).
        func held(at now: LiveMoment) -> Copy {
            return Copy(file: file, made: made, since: KeptRules.had(since, now: now))
        }
    }

    private(set) var closings: Copy<ClosingsFile>?
    private(set) var season: Copy<SeasonFile>?
    private(set) var predictions: Copy<PredictionsFile>?
    /// Whether the copies may speak (`KeptRules.maySpeak`): from then on they may, for this launch.
    private(set) var maySpeak = false

    /// A copy came from the phone at `now`.
    mutating func take(_ brought: KeptBrought, at now: LiveMoment) {
        let since = KeptRules.since(held: brought.copy.held, now: now)
        switch brought.what {
        case .closings(let file):
            closings = Copy(file: file, made: file.generatedAtMs, since: since)
        case .season(let file):
            season = Copy(file: file, made: nil, since: since)
        case .predictions(let file):
            predictions = Copy(file: file, made: file.generatedAtMs, since: since)
        case .record:
            break
        }
    }

    /// The network has answered for a file: its copy is taken out, to be held or not.
    mutating func takeClosings() -> Copy<ClosingsFile>? {
        defer { closings = nil }
        return closings
    }

    mutating func takeSeason() -> Copy<SeasonFile>? {
        defer { season = nil }
        return season
    }

    mutating func takePredictions() -> Copy<PredictionsFile>? {
        defer { predictions = nil }
        return predictions
    }

    /// Where the first read of the closings file stands: whether it has `ended` with an answer or a failure of its
    /// own, and when it `began`.
    mutating func listen(ended: Bool, began: LiveMoment?, at now: LiveMoment) {
        maySpeak = maySpeak || KeptRules.maySpeak(ended: ended, began: began, now: now)
    }

    /// How long until one of the copies may say something more by the clock alone; nil for none.
    func untilSpeaks(began: LiveMoment?, at now: LiveMoment) -> Int64? {
        var waits = [closings.map { ($0.made, $0.since) }, predictions.map { ($0.made, $0.since) }]
            .compactMap { $0 }
            .map { KeptRules.untilNow(held: $0.1.wall, made: $0.0, now: now.wall) }
        if !maySpeak, !waits.isEmpty, let since = began {
            waits.append(max(0, KeptRules.wait - (now.monotonic - since.monotonic)))
        }
        return waits.filter { $0 > 0 }.min()
    }

    /// Whether the closings file may be told from now, whatever its directory.
    func saysClosings(at now: LiveMoment) -> Bool {
        guard maySpeak, let kept = closings else {
            return false
        }
        return !KeptRules.isAhead(held: kept.since.wall, made: kept.made, now: now.wall)
    }

    /// Whether a chance may be told from the predictions file now, whatever its directory.
    func saysPredictions(at now: LiveMoment) -> Bool {
        guard maySpeak, let kept = predictions else {
            return false
        }
        return !KeptRules.isAhead(held: kept.since.wall, made: kept.made, now: now.wall)
            && KeptRules.untilOver(made: kept.file.generatedAtMs, since: kept.since, now: now) > 0
    }

    /// The closings file a page of this directory may be told from; nil for none.
    func saidClosings(_ directory: DirectoryStamp, at now: LiveMoment) -> ClosingsFile? {
        guard saysClosings(at: now), let kept = closings, sameStamp(kept.file.directory, directory) else {
            return nil
        }
        return kept.file
    }

    /// The predictions file a chance may be told from; nil for none.
    func saidPredictions(_ directory: DirectoryStamp, at now: LiveMoment) -> PredictionsFile? {
        guard saysPredictions(at: now), let kept = predictions, sameStamp(kept.file.directory, directory) else {
            return nil
        }
        return kept.file
    }
}
