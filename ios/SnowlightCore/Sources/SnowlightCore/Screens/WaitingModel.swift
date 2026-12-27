// My School while it waits (seam of version 4; State/LiveRun.swift asks): the page before the first
// reads have ended, and the page that says the data cannot be reached, each with the school's name
// where the phone has its record, kept or read (lead ruling R39). Sheet D's D5 draws both with no name,
// since nothing was kept when it was drawn; the name stands where every other page has it, with D5's
// shapes, or its line, in the place of what would lead.
//
// Neither says anything of the school's day: no marker on the map, no card and no season, which are
// as good as a word that nothing is posted. While only the chance is waited for, the closings file read
// with no row for the day, the page says how new that file is (`read`), and the shape under the name is a
// number's.
//
// Under the line stands what happens next, that the page comes back by itself, a button that has it tried at once,
// and at the foot, where the phone keeps a closings file the page may not answer from, when that one was made, in
// the update line's own words: when Snowlight last got through. Under shapes that have stood for 8 s stands one line
// that says so (`Waiting`). The two pages that show a school's whole day have all of it, My School and any other
// school's; Call it has the line and what happens next, and a card or a row the line alone.
//
// This file types no word (rule core.screenliteral).

/// The page that waits, or once `settled` the one that says the data cannot be reached; `record` where the
/// school's name is had, and `read` the page as the closings file read this launch alone would have it, where
/// only the chance is still to come. It does not say "Not posted yet" (lead ruling R40): on a day with no
/// chance the page that follows says something else, seconds later.
func waitingModel(_ record: SchoolRecord?, settled: Bool, read: MySchoolModel? = nil) -> MySchoolModel {
    return MySchoolModel(
        tabs: [AppWords.mySchool, AppWords.map, AppWords.callIt, AppWords.settings],
        callout: nil,
        header: record.flatMap { waitingHeader($0) },
        bands: [],
        lead: settled ? MySchoolModel.Lead.cantReach(AppWords.cantReach) : MySchoolModel.Lead.loading,
        chance: nil,
        chanceCard: nil,
        cards: [],
        season: nil,
        update: read?.update,
        rest: MySchoolModel.PanelRest.statusOnly,
        held: [],
        nextChange: read?.nextChange
    )
}

/// Where the reads of a page that waits stand (State/LiveRun.swift; Screens/SchoolPage.swift).
struct Waiting: Equatable, Sendable {
    /// Whether the phone is online, as the system says.
    let online: Bool
    /// Whether a try a person asked for is on its way.
    let isTrying: Bool
    /// Whether the shapes have stood for `LiveRun.slowAfter`.
    let isSlow: Bool
    /// When Snowlight last got through (`KeptPages.lastTime`).
    let last: ShownText?
}

extension MySchoolModel {
    /// The page with nothing posted, saying that more is on its way, where the site's own line would stand.
    var stillWaits: MySchoolModel {
        guard case .nothing(let said) = lead, said.wait == nil else {
            return self
        }
        var page = self
        page.lead = .nothing(Nothing(line: said.line, day: said.day, wait: AppWords.stillLoading, off: said.off))
        return page
    }

    /// The page with what stands under its line, or under its shapes; any other page as it is.
    func waiting(_ reads: Waiting) -> MySchoolModel {
        var page = self
        switch lead {
        case .cantReach:
            page.retry = Retry(next: reads.online ? AppWords.triesByItself : AppWords.phoneOffline, again: AppWords.tryAgain, isTrying: reads.isTrying)
            page.update = reads.last
        case .loading:
            page.slow = reads.isSlow ? AppWords.stillLoading : nil
        case .posted, .chance, .other, .nothing, .held:
            break
        }
        return page
    }
}

/// The same pages for a My School input, as the picture tour hands one: the shapes of what is coming, or the line
/// that the data cannot be reached, with the school's name where it is `named`. A closings file in the input is the
/// one the phone keeps, which says when Snowlight last got through.
public func waitingModel(_ input: MySchoolInput, named: Bool = true, settled: Bool, isSlow: Bool = false) -> MySchoolModel {
    let online = input.reads?.online ?? true
    var last: ShownText?
    if let file = input.closings, let zone = input.viewerZone {
        let state = try? updateState(generatedAt: file.generatedAt, online: online, zone: zone, now: input.now, heldMs: KeptRules.heldMs(0, isCopy: true))
        last = state?.text
    }
    return waitingModel(named ? input.record : nil, settled: settled).waiting(Waiting(online: online, isTrying: false, isSlow: isSlow, last: last))
}

/// The school's header; nil for a record with no name to show, where the page is D5's own.
private func waitingHeader(_ record: SchoolRecord) -> MySchoolModel.Header? {
    guard let named = SchoolLines.schoolName(record) else {
        return nil
    }
    return MySchoolModel.Header(districtLine: SchoolLines.districtLine(record), name: named.name, campus: named.campus, school: HomeSchool(id: record.id))
}
