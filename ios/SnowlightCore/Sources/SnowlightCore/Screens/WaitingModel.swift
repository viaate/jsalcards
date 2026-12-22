// My School while it waits (seam of version 4; State/LiveRun.swift asks): the page before the first
// reads have ended, and the page that says the data cannot be reached, each with the school's name
// where the phone has its record, kept or read (lead ruling R39). Sheet D's D5 draws both with no name,
// since nothing was kept when it was drawn; the name stands where every other page has it, with D5's
// shapes, or its line, in the place of what would lead.
//
// Neither says anything of the school's day: no marker on the map, no card and no season, which are
// as good as a word that nothing is posted. While only the chance is waited for, the closings file read
// with no row for the day, the page says how new that file is (`read`), and the shape under the name is a
// number's. This file types no word (rule core.screenliteral).

/// The page that waits, or once `settled` the one that says the data cannot be reached; `record` where the
/// school's name is had, and `read` the page as the closings file read this launch alone would have it, where
/// only the chance is still to come.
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

/// The same pages for a My School input, as the picture tour hands one: the school's name over the shapes of
/// what is coming, or over the line that the data cannot be reached.
public func waitingModel(_ input: MySchoolInput, settled: Bool) -> MySchoolModel {
    return waitingModel(input.record, settled: settled)
}

/// The school's header; nil for a record with no name to show, where the page is D5's own.
private func waitingHeader(_ record: SchoolRecord) -> MySchoolModel.Header? {
    guard let named = SchoolLines.schoolName(record) else {
        return nil
    }
    return MySchoolModel.Header(districtLine: SchoolLines.districtLine(record), name: named.name, campus: named.campus)
}

/// A page that leads with the chance and was told from the phone's copy of the closings file: its details
/// are `other`'s, the same chance told with no closings file, which says of no day that it is not posted yet
/// (`KeptRules`, rule 5).
func copyModel(_ page: MySchoolModel, details other: MySchoolModel.Chance?) -> MySchoolModel {
    let isSameDay = other?.day == page.chance?.day
    var chance = page.chance
    chance?.details = isSameDay ? other?.details : nil
    return MySchoolModel(
        tabs: page.tabs,
        callout: page.callout,
        header: page.header,
        bands: page.bands,
        lead: page.lead,
        chance: chance,
        chanceCard: page.chanceCard,
        cards: page.cards,
        season: page.season,
        update: page.update,
        rest: page.rest,
        held: page.held,
        nextChange: page.nextChange
    )
}
