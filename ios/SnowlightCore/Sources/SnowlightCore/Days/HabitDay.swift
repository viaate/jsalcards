// Whether the block on how easily a school closes, which jokes about snow days, may stand on a page now (web/src/app/school.ts
// `habitFits`), held to the site by the golden family habits.
//
// It stands beside snow, ice and cold alone: not beside a day off for a flood, a hurricane, severe storms, heat, a power outage
// or a cause there are no words for; not where the forecast has the place under a hurricane or tropical storm warning or watch;
// and not where a school of its own district or of one next door is listed for a flood, a hurricane or severe storms today or
// tomorrow, which stands in for a flood alert.

/// Winter storm, ice, extreme cold.
private let winterReasons: Set<Int> = [0, 1, 2]
/// Flooding, hurricane, severe storms: the weather of an area, whichever district next door names it.
private let areaReasons: Set<Int> = [3, 4, 5]
/// The outlook line's heads-ups that are a hurricane or tropical storm watch.
private let tropicalWatches: Set<Int> = [4, 5]
/// How many heads-ups that line counts by.
private let headsUps = 6

struct HabitDay {
    let status: SchoolStatus
    let outlook: Outlook?
    let closings: ClosingsFile?
    let predictions: PredictionsFile?
    let record: SchoolRecord
    let zone: String?
    let now: Int64

    /// Whose row a page asks for, or nil where it says nothing of it: the predictions file names no such files, the school has no
    /// building or no row could be its, or the day is not one for it.
    func ask(_ fits: Bool?) -> HabitPlace? {
        return fits == true && predictions?.habitsStamp != nil ? HabitPlace(of: record) : nil
    }

    /// Nil while it is not known whose the schools listed are: the block waits.
    func fits(_ points: SchoolPoints?) -> Bool? {
        return fits(directory: points?.directory, districtOf: { school in points.flatMap { element($0.districts, school) }.map { Int($0) } ?? -1 })
    }

    /// The same by any word of whose a school is: `directory` is the one it speaks of, nil before it is read.
    func fits(directory: DirectoryStamp?, districtOf: (Int) -> Int) -> Bool? {
        let entry = outlook == nil ? nil : predictions.map {
            forecastEntry(district: record.district?.index, school: record.district == nil ? record.index : nil, file: $0)
        }
        if isUnderOtherAlert(entry?.days ?? []) {
            return false
        }
        let reasons = [status.today?.reason, status.tomorrow?.reason] + status.later.map { $0.row.reason }
        if reasons.contains(where: { $0.map { !winterReasons.contains($0) } ?? false }) {
            return false
        }
        let area = Set((entry?.neighbors ?? []) + [record.district?.index].compactMap { $0 })
        let listed = area.isEmpty ? [] : areaListed()
        if listed.isEmpty {
            return true
        }
        guard let known = directory else {
            return nil
        }
        // A file for another directory points at other schools: it says nothing of this place.
        if let file = closings, !sameStamp(file.directory, known) {
            return true
        }
        return !listed.contains { area.contains(districtOf($0)) }
    }

    private func isUnderOtherAlert(_ days: [Forecast]) -> Bool {
        guard let found = outlook else {
            return false
        }
        let named = [found.today, found.tomorrow].contains { day in
            guard case .some(.forecast(let forecast)) = day else {
                return false
            }
            return forecast.reasons.contains { !winterReasons.contains($0) }
        }
        // The night-before outlook's line, read as it stands in the file: a watch it names is one, whatever else the sum holds.
        return named || days.dropFirst(found.fileDay).prefix(2).contains { day in
            guard case .forecast(let forecast) = day else {
                return false
            }
            return (forecast.raw.fields?["why"]?.fields?["reasons"]?.items ?? []).contains { item in
                item.fields?["kind"] == JSONValue.string("outlook")
                    && (wholeValue(item.fields?["now"], 0, Double(2 * headsUps - 1)).map { tropicalWatches.contains($0 % headsUps) } ?? false)
            }
        }
    }

    /// The schools listed today or tomorrow, by the place's clock, for an area's other weather.
    private func areaListed() -> [Int] {
        guard let file = closings, let today = schoolToday(now, zone) else {
            return []
        }
        let days = [today, siteNextDay(today)].compactMap { $0 }
        return file.days.filter { days.contains($0.day) && $0.reasons.contains(where: isOfArea) }.flatMap { group in
            zip(decodeDay(group).schools, group.reasons).filter { isOfArea($0.1) }.map { Int($0.0) }
        }
    }

    private func isOfArea(_ reason: Int?) -> Bool {
        return reason.map { areaReasons.contains($0) } ?? false
    }

    /// Whether the school is closed today (`closedNow`).
    var isClosedToday: Bool {
        return status.today?.status == ClosingStatus.closed
    }
}
