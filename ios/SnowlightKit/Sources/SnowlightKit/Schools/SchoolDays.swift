// The saved schools' days, and the page of one school, as the screens draw them: SnowlightCore makes both
// (Screens/SavedDays.swift, Screens/SchoolPage.swift) from the files the home school's reads have brought
// and the schools' own records, and this object makes them again whenever one of those, the list of saved
// schools or a clock has changed. It says which schools' records are to be had: the open page's, and the
// other saved schools' while a screen that lists them is shown (My School, the Map tab and Search), from two
// saved schools on.
//
// One page is open at a time. Opening it changes no saved school, no tab and nothing of the home school's.
// Where it is drawn is the window's to say: in the panel that floats over the map on the open iPhone Duo
// (Panel/GlassPanel.swift), and wherever no such panel is shown, in the system's sheet
// (Schools/SchoolPageSheet.swift). The panels count themselves here, so a fold with a page open moves it
// from the one to the other, its Why and how far it was scrolled with it.
//
// The map feed makes the one there is and gives it what it stands on (Map/MapFeed.swift); a launch of the
// picture tour has its own (Tour/TourDays.swift).

import Combine
import Foundation
import SnowlightCore

@MainActor
final class SchoolDays: ObservableObject {
    /// The saved schools and what is known of their days; nil with none saved.
    @Published private(set) var days: SavedDays?
    /// The page last opened. It stays after it is closed, for the moment it takes to go away.
    @Published private(set) var page: SchoolPage?
    @Published private(set) var isOpen = false
    /// Whether the page's Why is open.
    @Published private(set) var showsWhy = false
    /// How many panels that float over the map are shown now.
    @Published private(set) var panels = 0
    /// How far the page and its Why are scrolled.
    private(set) var kept = KeptScroll()
    private(set) var keptWhy = KeptScroll()

    /// The files as they are now held, and the moment it is; nil while there are none to ask.
    var files: (() -> SchoolPageInput?)?
    /// What is known of the schools' records.
    var known: (() -> RecordRun)?
    /// Called with the schools whose records are to be had and all that are saved, and with one to be looked
    /// for again.
    var want: (([HomeSchool], [HomeSchool]) -> Void)?
    var lookAgain: ((HomeSchool) -> Void)?
    /// Called with whether the open page shows a chance, as that changes.
    var hasChance: ((Bool) -> Void)?
    /// Called with what the open page has a use for of what is known of the past, as that changes.
    var wantsPast: ((PastWants) -> Void)?
    /// Called with what the site's directory says of a saved school, and with one whose being found again
    /// has been handed on.
    var heard: ((DirectoryWord) -> Void)?
    var told: ((HomeSchool) -> Void)?
    /// Whether the saved schools' days are listed at all: false on the picture tour's launches that name
    /// saved schools whose days it does not know (Tour/TourDays.swift).
    var isListing = true

    private var schools: ChosenSchools?
    private var tab: ScreenID?
    /// The school whose page is open, and the row it was opened by.
    private var opened: HomeSchool?
    private var row: PickRow?
    /// A school whose record alone is waited for (`record`).
    private var named: HomeSchool?
    private var waking: Task<Void, Never>?
    private var saidChance = false
    private var saidPast = PastWants()
    /// Since when the open page has been only shapes, on the clock that only moves forward.
    private var shapesSince: Int64?

    // What the app tells it ---------------------------------------------------------------------

    /// The saved schools, as they are now.
    func see(_ schools: ChosenSchools) {
        self.schools = schools
        ask()
        renew()
    }

    /// The tab shown. A page is not taken along to another.
    func show(_ tab: ScreenID) {
        guard tab != self.tab else {
            return
        }
        if self.tab != nil {
            close()
        }
        self.tab = tab
        ask()
    }

    /// The page of a school; `row` as the search or the map found it, nil for a saved one.
    func open(_ school: HomeSchool, row: PickRow? = nil) {
        opened = school
        self.row = row
        kept = KeptScroll()
        showsWhy = false
        ask()
        if schools?.isLost(school) == true {
            lookAgain?(school)
        }
        page = nil
        shapesSince = nil
        renew()
        isOpen = true
    }

    func close() {
        guard isOpen else {
            return
        }
        isOpen = false
        showsWhy = false
        opened = nil
        row = nil
        ask()
        sayChance()
    }

    /// The record of any school, for its name on a friend's invitation: the one had, or read now. Nil after half a minute
    /// without it, and for one the site's directory does not have.
    func record(of school: HomeSchool) async -> SchoolRecord? {
        named = school
        ask()
        defer {
            named = nil
            ask()
        }
        for _ in 0..<120 {
            if let found = known?().record(of: school) {
                return found
            }
            if known?().isMissing(school) == true {
                return nil
            }
            do {
                try await Task.sleep(for: Duration.milliseconds(250))
            } catch {
                return nil
            }
        }
        return nil
    }

    func openWhy() {
        keptWhy = KeptScroll()
        showsWhy = true
    }

    func closeWhy() {
        showsWhy = false
    }

    /// A panel that floats over the map has come, or has gone.
    func panel(isShown: Bool) {
        panels = max(0, panels + (isShown ? 1 : -1))
    }

    /// The day's Why, where the page's is open and there is one.
    var why: (page: ChanceDetails.Why, chance: MySchoolModel.Chance)? {
        guard showsWhy, let chance = page?.model?.drawnChance, let why = chance.details?.why else {
            return nil
        }
        return (page: why, chance: chance)
    }

    // What is drawn -----------------------------------------------------------------------------

    /// Says whose records are to be had: on each change, and once there is someone to hear it.
    func ask() {
        var wanted: [HomeSchool] = []
        if let school = opened {
            wanted.append(school)
        }
        if let school = named, school != opened {
            wanted.append(school)
        }
        if let schools = schools, schools.all.count > 1, tab == ScreenID.mySchool || tab == ScreenID.map || tab == ScreenID.search {
            wanted += schools.all.filter { school in
                school != schools.home && !schools.isLost(school) && school != opened
            }
        }
        want?(wanted, schools?.all ?? [])
    }

    /// Makes the rows and the page again, and wakes when either changes by itself.
    func renew() {
        waking?.cancel()
        waking = nil
        guard let schools = schools, let known = known?(), let files = files?() else {
            return
        }
        let days: SavedDays? = isListing
            ? savedDays(schools, records: known.records, isOut: { school in known.isOut(school) }, files.forRows)
            : nil
        if days != self.days {
            self.days = days
        }
        if let school = opened {
            let forward: Int64 = DeviceClock.forward()
            let since: Int64 = shapesSince ?? forward
            let next = schoolPage(
                school,
                row: row,
                record: known.record(of: school),
                isMissing: known.isMissing(school),
                isOut: known.isOut(school),
                in: schools,
                shapesFor: forward - since,
                files
            )
            shapesSince = next.model?.lead == MySchoolModel.Lead.loading ? since : nil
            if next != page {
                page = next
            }
            if showsWhy && why == nil {
                showsWhy = false
            }
        }
        sayChance()
        tell(of: schools, known)
        guard let change = earliest(days?.nextChange, opened == nil ? nil : page?.nextChange) else {
            return
        }
        // From the moment it was made for.
        let wait = max(change - files.forRows.now, 1)
        waking = Task { [weak self] in
            do {
                try await Task.sleep(for: .milliseconds(wait))
            } catch {
                return
            }
            self?.renew()
        }
    }

    private func sayChance() {
        let now: Bool = opened != nil && page?.model?.chance != nil
        if now != saidChance {
            saidChance = now
            hasChance?(now)
        }
        let past: PastWants = opened == nil ? PastWants() : page?.model?.past ?? PastWants()
        if past != saidPast {
            saidPast = past
            wantsPast?(past)
        }
    }

    /// The app is not in front: nothing is drawn until it is again.
    func rest() {
        waking?.cancel()
        waking = nil
        shapesSince = nil
    }

    private func earliest(_ one: Int64?, _ other: Int64?) -> Int64? {
        guard let first = one, let second = other else {
            return one ?? other
        }
        return min(first, second)
    }

    /// Hands on what the directory said of the saved schools: that it does not have one, or that it has one
    /// that was no longer listed and was asked for. The home school is the live run's to say.
    private func tell(of schools: ChosenSchools, _ known: RecordRun) {
        for school in schools.all where school != schools.home {
            if !schools.isLost(school) && known.isMissing(school) {
                heard?(DirectoryWord(lost: school))
            } else if schools.isLost(school) && known.isFound(school) {
                told?(school)
                heard?(DirectoryWord(found: [school]))
            }
        }
    }
}
