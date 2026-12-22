// What the phone's copies of the live files may say of a school at a moment (lead rulings R39 and R40): one
// place for the home school, whose page State/LiveRun.swift makes, and for every other school's row, card
// and page (Screens/MapCard.swift, SavedDays.swift, SchoolPage.swift). So a copy speaks of any school by the
// very same rules (State/KeptRules.swift, 3 to 7, 9 and 10): not before this launch's first read of the closings
// file has ended, failed or gone on for 4 s; always with its age, and never "Live"; a chance no longer than
// 90 minutes; and never that nothing is posted.
//
// It holds what is had and what is kept as the run's last step left them, and reads no clock: the moment is
// handed to it. The run looks again at the moments a copy may begin or cease to speak, and hands out another
// one then (`mayClosings`, `mayPredictions`), so whoever holds one hears of it.

/// The phone's copies, for as long as this launch's reads have not answered for one of them.
public struct KeptPages: Equatable, Sendable {
    private let hold: LiveHold
    private let copies: KeptHold
    private let mayClosings: Bool
    private let mayPredictions: Bool

    /// Nil where the network has answered for both files, or the phone has no copy of the one it has not.
    init?(_ hold: LiveHold, _ copies: KeptHold, at now: LiveMoment) {
        guard (hold.closings == nil && copies.closings != nil) || (hold.predictions == nil && copies.predictions != nil) else {
            return nil
        }
        self.hold = hold
        self.copies = copies
        mayClosings = copies.saysClosings(at: now)
        mayPredictions = copies.saysPredictions(at: now)
    }

    /// The predictions file a school's clock may be told from, of any age: the clock is the same in every file of a
    /// directory (`LiveHold.input`, `zones`).
    var clocks: PredictionsFile? {
        return copies.predictions?.file
    }

    /// The page told from the copies of the closings and predictions files, where this launch's reads have
    /// brought none: by the very model of every page, with an age that is never "Live"; no page where they may
    /// say nothing, and then the school's page is as if there were none. `turn` is when the clock alone may
    /// change what they say, or have them say something.
    func said(of record: SchoolRecord, viewerZone: String?, at now: LiveMoment) -> (page: MySchoolModel?, turn: Int64?) {
        let closings = hold.closings == nil ? copies.saidClosings(record.directory, at: now) : nil
        let predictions = hold.predictions == nil ? copies.saidPredictions(record.directory, at: now) : nil
        guard closings != nil || predictions != nil else {
            return (page: nil, turn: nil)
        }
        var had = hold
        var input = had.input(
            school: record.index, record: record, viewerZone: viewerZone, at: now,
            closings: closings, season: copies.season?.file, predictions: predictions, zones: copies.predictions?.file
        )
        input.reads = had.reads(at: now).asCopy
        let page = mySchoolModel(input)
        guard page.update != nil, KeptRules.mayLead(page.lead, settled: had.settled(at: now), closings: closings != nil) else {
            return (page: nil, turn: page.nextChange)
        }
        return (page: page, turn: page.nextChange)
    }
}
