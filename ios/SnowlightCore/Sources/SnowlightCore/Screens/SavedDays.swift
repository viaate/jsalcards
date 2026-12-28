// Every saved school's day at a glance: a row for each, its name and under it what is known of its day,
// in the drawn "Saved schools" list, which My School's panel shows over the map (premium/d3t/map-light.html), in the panel that
// floats on the open iPhone Duo (duo/html/land-map-light.html), and, the home school left out, at My
// School's foot (lead ruling R39). Search has the same rows while nothing is typed (Screens/SearchStart.swift).
//
// What a row says is what the school's own page would lead with at that moment, by the very functions
// that make it (`mySchoolModel`, and MapCard.swift's rule for what may be said yet), so a row, a light, a
// card and a page never differ: "Closed today" and when it was posted; the other posted day; the chance;
// or that nothing is on file. Until its record and the first reads are had, a row has the name and the
// town that were kept when the school was picked, and says nothing of the day; one that is no longer
// listed says that. A day told from the phone's copies has its age after it ("Closed today · Posted 5:42 AM ·
// Offline · Updated 6:50 AM"), since a row has no update line (State/KeptPages.swift). At its end a row has what is
// outside the school now, where that is known (Words/OutsideLines.swift).
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

/// One saved school and its day.
public struct SavedDayRow: Equatable, Sendable {
    public let school: HomeSchool
    /// Its name, whole, with its campus: two schools of one name differ by it alone.
    public let name: ShownText?
    public let day: Day
    public let isHome: Bool
    /// What is outside the school now, at the row's end: its sign and its value are drawn, and VoiceOver reads its
    /// title too. Nil where that is not known, or nothing is said of the day.
    public var weather: MySchoolModel.Weather? = nil

    /// The line under the name.
    public enum Day: Equatable, Sendable {
        /// A posted status: the site's line, "Closed today", and after it " · Posted 5:42 AM", with what
        /// is known of a late start or an early dismissal first; nil for neither.
        case posted(StatusKey, line: ShownText, rest: ShownText?)
        /// The chance, 0 to 1, as "62%", and after it " · Chance of no school Tuesday".
        case chance(Double, line: ShownText, rest: ShownText?)
        /// One line in grey: that nothing is on file, that the data cannot be reached, that the school is
        /// no longer listed, or, while nothing is known of its day, its town.
        case line(ShownText)
        /// Nothing at all: its town is not known either.
        case none
    }
}

/// The saved schools and their days.
public struct SavedDays: Equatable, Sendable {
    /// "Saved schools", and "2 of 5" beside it.
    public let heading: ShownText
    public let aside: ShownText
    /// Every saved school, in the person's own order.
    public let rows: [SavedDayRow]
    /// "Add a school", and how many more there is room for; nil with five saved.
    public let add: ShownText?
    public let left: ShownText?
    /// The saved schools besides the one shown, for that one's own page: none that is no longer listed,
    /// which has its line over the page.
    let othersOf: Set<HomeSchool>
    /// Those whose row says something of the day: a posted status, a chance, or that nothing is on file.
    let toldOf: Set<HomeSchool>
    /// The next instant a row changes with no new file; nil for none.
    public let nextChange: Int64?

    /// The rows of the other schools, for My School's foot.
    public var others: [SavedDayRow] {
        return rows.filter { othersOf.contains($0.school) }
    }

    /// Those of them that say something of the day, for My School's foot while its own line says that the data
    /// cannot be reached: a row that says the same again, or has only a town, would hide the one that knows.
    public var othersTold: [SavedDayRow] {
        return others.filter { toldOf.contains($0.school) }
    }

    /// Whether the map has the sheet: from two saved schools on. With one, the map stays full
    /// (premium/d3t/map-full-light.html): its day is My School's.
    public var hasSheet: Bool {
        return rows.count > 1
    }
}

/// The rows while nothing is known of the days: each school's name, and its town, or that it is no longer
/// listed.
func savedRows(_ schools: ChosenSchools) -> [SavedDayRow] {
    return schools.all.map { school -> SavedDayRow in
        let said = schools.said(of: school)
        let isLost = schools.isLost(school)
        let line: ShownText? = isLost ? AppWords.noLongerListed : said.flatMap { PickLines.kept($0.place) }
        return SavedDayRow(
            school: school,
            name: said.flatMap { PickLines.kept($0.name) },
            day: line.map { SavedDayRow.Day.line($0) } ?? SavedDayRow.Day.none,
            isHome: school == schools.home && !isLost
        )
    }
}

/// The rows, or nil with no school saved. `records` are the records had, and `isOut` whether one that is
/// not had could not be reached.
public func savedDays(_ schools: ChosenSchools, records: [HomeSchool: SchoolRecord], isOut: (HomeSchool) -> Bool, _ input: MapCardInput) -> SavedDays? {
    guard let section = SavedSchoolsSection(schools) else {
        return nil
    }
    var next: Int64?
    var toldOf: Set<HomeSchool> = []
    let rows = schools.all.map { school -> SavedDayRow in
        let said = schools.said(of: school)
        let isLost = schools.isLost(school)
        let record = isLost ? nil : records[school]
        let kept = said.flatMap { PickLines.kept($0.name) }
        let town = said.flatMap { PickLines.kept($0.place) } ?? record.flatMap { SchoolLines.town($0) }
        var weather: MySchoolModel.Weather?
        var day = town.map { SavedDayRow.Day.line($0) } ?? SavedDayRow.Day.none
        if isLost {
            day = SavedDayRow.Day.line(AppWords.noLongerListed)
        } else if let known = record {
            let told = input.told(of: known)
            next = earlier(next, told.nextChange)
            if let said = says(told) {
                day = said
                switch told.lead {
                case .posted, .other, .chance, .nothing:
                    toldOf.insert(school)
                    weather = input.weather.outside(known, at: input.now).map { OutsideLines.now($0, known) }
                case .cantReach, .loading, .held:
                    break
                }
            }
        } else if isOut(school) {
            day = SavedDayRow.Day.line(AppWords.cantReach)
        }
        return SavedDayRow(
            school: school,
            name: record.flatMap { PickLines.row($0, at: nil) }.map { $0.whole } ?? kept,
            day: day,
            isHome: school == schools.home && !isLost,
            weather: weather
        )
    }
    return SavedDays(
        heading: section.heading,
        aside: section.aside,
        rows: rows,
        add: section.add,
        left: section.left,
        othersOf: Set(schools.all.filter { $0 != schools.home && !schools.isLost($0) }),
        toldOf: toldOf,
        nextChange: next
    )
}

/// What a school's page leads with, on one line; nil where nothing can be said of the day.
private func says(_ told: MapCardInput.Told) -> SavedDayRow.Day? {
    func after(_ parts: [ShownText?]) -> ShownText? {
        return AppFormat.trailing(parts.compactMap { $0 })
    }
    switch told.lead {
    case .posted(let shown):
        return SavedDayRow.Day.posted(shown.status, line: shown.spoken, rest: after([shown.fact, shown.posted, told.age]))
    case .other(let shown):
        return SavedDayRow.Day.posted(shown.status, line: shown.line, rest: after([shown.fact, shown.posted, told.age]))
    case .chance:
        return told.model.chance.map { SavedDayRow.Day.chance($0.fraction, line: $0.spoken, rest: after([$0.meaning, told.age])) }
    case .nothing(let shown):
        return SavedDayRow.Day.line(CardLines.nothing(shown.line, off: shown.off))
    case .cantReach(let line):
        return SavedDayRow.Day.line(line)
    case .loading, .held:
        return nil
    }
}
