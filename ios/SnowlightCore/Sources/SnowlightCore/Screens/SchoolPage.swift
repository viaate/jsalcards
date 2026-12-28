// The whole page of a school that is not the home school (lead ruling R39): both days, the note, the
// chance with its night and its Why, the season and how fresh it all is. It is My School's own model over
// the files the home school's reads already brought and the school's own record (State/RecordRun.swift),
// so it says what My School would say with that school as home, at the same moment; and opening it changes
// nothing about the home school, whose tab, map and reads go on as they were.
//
// A school the site's directory does not have any more has the one line that says so.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// What a school's page is made from, besides its record.
public struct SchoolPageInput: Sendable {
    let files: MapCardInput
    let season: SeasonFile?
    let online: Bool
    let heldMs: Int64
    let isTrying: Bool

    /// `heldMs` is how long the app has held the closings file, in milliseconds; `isTrying` whether a try a person
    /// asked for is on its way, of those files or of a school's record.
    public init(files: MapCardInput, season: SeasonFile?, online: Bool, heldMs: Int64, isTrying: Bool = false) {
        self.files = files
        self.season = season
        self.online = online
        self.heldMs = heldMs
        self.isTrying = isTrying
    }

    /// My School's model of a school, as the live run makes the home school's (LiveHold.input, LiveRun).
    /// Where this launch's reads have brought no file, the phone's copies may tell the page, by the rules they tell
    /// My School by (State/KeptPages.swift).
    fileprivate func model(of record: SchoolRecord, isOut: Bool) -> MySchoolModel {
        return files.copy(of: record).page ?? own(of: record, isOut: isOut)
    }

    private func own(of record: SchoolRecord, isOut: Bool) -> MySchoolModel {
        var input = MySchoolInput(
            // One of another directory says nothing of the school, not even that nothing is posted.
            closings: files.closings.flatMap { sameStamp($0.directory, record.directory) ? $0 : nil },
            predictions: files.chances,
            season: season,
            school: record.index,
            record: record,
            schoolZone: files.clock(of: record),
            viewerZone: files.viewerZone,
            now: files.now
        )
        let reads = LiveReads(settled: files.settled, online: online, closingsHeldMs: heldMs)
        input.reads = reads
        input.opens = files.opens
        input.weather = files.weather
        input.past = files.past
        let model = mySchoolModel(input)
        switch model.lead {
        case .loading:
            // A status posted for the day waits for nothing of the predictions file.
            let early = mySchoolModel(input.reading(reads.asSettled))
            if case .posted = early.lead {
                return early
            }
            return waitingModel(record, settled: false, read: early)
        case .nothing:
            guard files.saysNothing else {
                return waitingModel(record, settled: false)
            }
            return files.chances == nil && online ? model.stillWaits : model
        case .cantReach:
            // Its record of the new directory is on its way.
            let isStale = files.closings.map { !sameStamp($0.directory, record.directory) } ?? false
            return waitingModel(record, settled: !isStale || isOut)
        case .posted, .chance, .other, .held:
            return model
        }
    }
}

/// A school's page.
public struct SchoolPage: Equatable, Sendable {
    public let school: HomeSchool
    /// What is drawn, as My School's; nil for a school that is no longer listed.
    public let model: MySchoolModel?
    /// The one line of a school that is no longer listed.
    public let lost: [ShownText]
    /// The school as a row the search would have found, to save it or make it the home school: its
    /// record's, or the one it was opened by, or what was kept of it when it was saved; nil with none.
    public let row: PickRow?
    /// What can be done with it.
    public let offers: MapCardOffers
    /// The next instant the page changes with no new file; nil for none.
    public let nextChange: Int64?

    /// The button that closes the page, and the one that goes back in the open iPhone Duo's panel: the
    /// site's words for both.
    public static var close: ShownText {
        return SiteWords.mapClosePopup
    }

    public static var back: ShownText {
        return SiteWords.back
    }
}

/// The page of a school. `row` is the one it was opened by, `record` its record once it is had,
/// `isMissing` whether the directory was read and does not have it, and `isOut` whether it could not be
/// read. `shapesFor` is how long the page has been only shapes, in milliseconds: after `LiveRun.slowAfter` it says
/// that it is still loading.
public func schoolPage(_ school: HomeSchool, row: PickRow?, record: SchoolRecord?, isMissing: Bool, isOut: Bool, in schools: ChosenSchools,
                       shapesFor: Int64 = 0, _ input: SchoolPageInput) -> SchoolPage {
    if isMissing {
        let name = row?.whole ?? schools.said(of: school).flatMap { PickLines.kept($0.name) }
        return SchoolPage(school: school, model: nil, lost: [PickLines.noLongerListed(name)], row: nil, offers: MapCardOffers(nil, in: schools), nextChange: nil)
    }
    let slowIn = max(0, LiveRun.slowAfter - shapesFor)
    let page = record.map { input.model(of: $0, isOut: isOut) } ?? waitingModel(nil, settled: isOut)
    let model = page.waiting(Waiting(online: input.online, isTrying: input.isTrying, isSlow: slowIn == 0, last: input.files.lastTime))
    let slowAt = model.lead == MySchoolModel.Lead.loading && slowIn > 0 ? input.files.now + slowIn : nil
    let known = record.flatMap { PickLines.row($0, at: row?.spot) } ?? row ?? schools.row(of: school)
    return SchoolPage(
        school: school,
        model: model,
        lost: [],
        row: known,
        offers: MapCardOffers(known?.school, in: schools),
        nextChange: earlier(earlier(model.nextChange, slowAt), record.flatMap { input.files.copy(of: $0).turn })
    )
}

extension SchoolPageInput {
    /// The same files, for the saved schools' rows and a tapped school's card.
    public var forRows: MapCardInput {
        return files
    }
}
