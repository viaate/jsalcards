// What the phone's copies of the live files may say of a school at a moment (lead rulings R39 and R40): one
// place for the home school, whose page State/LiveRun.swift makes, and for every other school's row, card
// and page (Screens/MapCard.swift, SavedDays.swift, SchoolPage.swift). So a copy speaks of any school by the
// very same rules (State/KeptRules.swift, 3 to 7, 9 and 10): not before this launch's first read of the closings
// file has ended, failed or gone on for 4 s; always with its age, and never "Live"; a chance no longer than
// 90 minutes; and never that nothing is posted.
//
// While the site's school directory changes, the last closings file that has a school's place tells its day by the same
// rules (KeptRules, rule 12), for each school until its record and the newest file are of one directory again.
//
// It holds what is had and what is kept as the run's last step left them, and reads no clock: the moment is
// handed to it. The run looks again at the moments a copy may begin or cease to speak, and hands out another
// one then (`mayClosings`, `mayPredictions`), so whoever holds one hears of it.

/// The phone's copies, for as long as this launch's reads have not answered for one of them, and what was held of the
/// directory before.
public struct KeptPages: Equatable, Sendable {
    private let hold: LiveHold
    private let copies: KeptHold
    private let mayClosings: Bool
    private let mayPredictions: Bool

    /// Nil where the network has answered for both files, or the phone has no copy of the one it has not, and all that
    /// was held is of one directory.
    init?(_ hold: LiveHold, _ copies: KeptHold, at now: LiveMoment) {
        guard hold.isBetweenTwo || (hold.closings == nil && copies.closings != nil) || (hold.predictions == nil && copies.predictions != nil) else {
            return nil
        }
        self.hold = hold
        self.copies = copies
        mayClosings = copies.saysClosings(at: now)
        mayPredictions = copies.saysPredictions(at: now)
    }

    /// The predictions files a school's clock may be told from, of any age: the clock is the same in every file of a
    /// directory (`LiveHold.input`, `zones`).
    var clocks: [PredictionsFile] {
        return [copies.predictions?.file].compactMap { $0 } + hold.clocksBefore
    }

    /// When Snowlight last got through, as far as the phone's copy of the closings file says, where this launch's
    /// reads have brought none: how old that copy is, in the update line's own words and never "Live". It stands
    /// under a page that says its data cannot be reached, and says nothing of a school. From when the copy may
    /// speak (`KeptRules`, rules 3 and 7).
    func lastTime(viewerZone: String?, at now: LiveMoment) -> ShownText? {
        guard hold.closings == nil, let copy = copies.saidClosings(at: now), let zone = viewerZone else {
            return nil
        }
        let state = try? updateState(generatedAt: copy.generatedAt, online: hold.online, zone: zone, now: now.wall, heldMs: KeptRules.heldMs(0, isCopy: true))
        return state?.text
    }

    /// The page told from the copies of the closings and predictions files, where this launch's reads have
    /// brought none: by the very model of every page, with an age that is never "Live"; no page where they may
    /// say nothing, and then the school's page is as if there were none. `turn` is when the clock alone may
    /// change what they say, or have them say something. While the directory changes, also the page told from the last
    /// closings file that has the school's place (`KeptRules`, rule 12).
    /// `weather` is what is outside now, which no copy tells: it is read by this launch or not had.
    func said(of record: SchoolRecord, viewerZone: String?, weather: OutsideWeather = OutsideWeather(), past: PastFiles = PastFiles(), at now: LiveMoment) -> (page: MySchoolModel?, turn: Int64?) {
        let copy = hold.closings == nil ? copies.saidClosings(at: now) : nil
        let last = hold.lastClosings(for: record, copy: copy)
        let school = last?.school ?? record
        let closings = last?.file ?? copy.flatMap { sameStamp($0.directory, record.directory) ? $0 : nil }
        let predictions = hold.predictions == nil ? copies.saidPredictions(record.directory, at: now) : nil
        guard closings != nil || predictions != nil else {
            return (page: nil, turn: nil)
        }
        var had = hold
        var input = had.input(
            school: school.index, record: school, viewerZone: viewerZone, at: now,
            closings: closings, season: copies.season?.file, predictions: predictions, zones: [copies.predictions?.file].compactMap { $0 }
        )
        input.reads = had.reads(at: now).asCopy
        input.weather = weather
        input.past = past
        let page = mySchoolModel(input)
        if last != nil {
            guard KeptRules.tellsPosted(page) else {
                return (page: nil, turn: page.nextChange)
            }
            if page.update == nil, page.lead != MySchoolModel.Lead.chance {
                // No age can be told, and so no status; nor a chance of a day known to be posted.
                return (page: waitingModel(record, settled: had.settled(at: now)), turn: page.nextChange)
            }
        }
        guard page.update != nil, KeptRules.mayLead(page.lead, settled: had.settled(at: now), closings: closings != nil) else {
            return (page: nil, turn: page.nextChange)
        }
        return (page: page, turn: page.nextChange)
    }
}
