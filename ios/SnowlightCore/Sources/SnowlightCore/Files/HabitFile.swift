import Foundation

// How easily a district, or a private school with its own record, closes next to the districts
// nearby: one row of a habit file (predictions/habits/<k>.json, web/src/data/habit.ts). A row the
// site refuses is refused here, by the same checks in the same order, and a school without a row
// has nothing said of it at all. The tier comes ready-made: it is never worked out here.
//
// Held to the site's `habitOf` by the golden family habits.json.

/// Whose row a place has (`Whose`): a school's by its district, the district's own, or a private
/// school's own.
public enum HabitOwner: Equatable, Sendable {
    case publicSchool
    case district
    case privateSchool
}

/// Whose row, and which (`HabitPlace`): the district's id, or a private school's own.
public struct HabitPlace: Equatable, Sendable {
    public let id: String
    public let owner: HabitOwner
    public let charter: Bool

    init(id: String, owner: HabitOwner, charter: Bool) {
        self.id = id
        self.owner = owner
        self.charter = charter
    }

    /// The place of a school's page or of My School (app/school.ts `habitPlace`): none for a school
    /// that is online only, or one with neither a district nor a record of its own.
    init?(of record: SchoolRecord) {
        if record.virtual {
            return nil
        }
        if record.isPrivate {
            self.init(id: record.id, owner: HabitOwner.privateSchool, charter: false)
        } else if let district = record.district {
            self.init(id: district.id, owner: HabitOwner.publicSchool, charter: record.charter)
        } else {
            return nil
        }
    }

    /// The file its row is in (`habitPart`), or nil for an id with none.
    public var part: LivePart? {
        return LivePart(of: id)
    }
}

/// A row that adds up (`Habit`).
public struct Habit: Equatable, Sendable {
    /// The file's own number, which picks the ladder of phrases.
    let part: Int
    /// 1 closes least easily, 5 most.
    let tier: Int
    /// The storm days compared, those of them with no school, and those of these at home.
    let days: Int
    let none: Int
    let home: Int
    /// The days the districts nearby had no school on the same days, rounded.
    let near: Int
    /// The storms and the winters the days are from.
    let storms: Int
    let winters: Int
}

private let habitParts = 127
/// The fewest storms and days a row stands on.
private let habitLeast = 6
private let habitMost = 9999.0
/// The two states whose records are kept for a test, by a district's id: no row of theirs is read.
private let habitSealed = ["54", "35"]

/// The place's row of its file, or nil where there is none or it does not add up (`habitOf`).
func habitRow(_ file: JSONValue?, _ place: HabitPlace) -> Habit? {
    let ofDistricts = place.owner != HabitOwner.privateSchool
    guard let fields = file?.fields, let part = place.part?.number,
          fields["schema_version"] == JSONValue.number(1), fields["part"] == JSONValue.number(Double(part)),
          fields["parts"] == JSONValue.number(Double(habitParts)),
          let rows = fields[ofDistricts ? "districts" : "schools"]?.items,
          let row = rows.first(where: { $0.items?.first == JSONValue.string(place.id) })?.items, row.count == 9 else {
        return nil
    }
    let numbers = row.dropFirst().compactMap { wholeValue($0, 0, habitMost) }
    guard numbers.count == 8 else {
        return nil
    }
    let (tier, days, none, home) = (numbers[0], numbers[1], numbers[2], numbers[3])
    let (near, storms, winters, all) = (numbers[4], numbers[5], numbers[6], numbers[7])
    guard tier >= 1, tier <= 5, days >= storms, storms >= habitLeast, winters >= 1, all <= 1,
          none <= days, home <= none, near <= days else {
        return nil
    }
    // The big words and the counts under them never say two things, and none calls a charter
    // district strict: a closing nobody filed looks just like that.
    guard borneOut(tier, days: days, none: none, near: near), all == 0 || tier >= 3 else {
        return nil
    }
    if ofDistricts, habitSealed.contains(where: { place.id.hasPrefix($0) }) {
        return nil
    }
    // A regular district's row leaves its charter schools out, so it says nothing of one.
    if place.charter, all != 1 {
        return nil
    }
    return Habit(part: part, tier: tier, days: days, none: none, home: home, near: near, storms: storms, winters: winters)
}

// The rule the row and the why share (web/src/data/past.ts) ---------------------------------------

/// At least this many days, and those this share in 100 of the storm days or of the nearby number.
private struct HabitGap {
    let days: Int
    let ofDays: Int
    let ofNear: Int

    func reached(by more: Int, days all: Int, near: Int) -> Bool {
        return more >= days && (100 * more >= ofDays * all || 100 * more >= ofNear * near)
    }
}

private let habitShows = HabitGap(days: 2, ofDays: 5, ofNear: 15)
private let habitBig = HabitGap(days: 3, ofDays: 10, ofNear: 30)

/// Whether a row's two counts carry its tier (`borneOut`).
func borneOut(_ tier: Int, days: Int, none: Int, near: Int) -> Bool {
    if tier == 3 {
        return !habitShows.reached(by: abs(none - near), days: days, near: near)
    }
    let gap = tier == 1 || tier == 5 ? habitBig : habitShows
    return gap.reached(by: tier > 3 ? none - near : near - none, days: days, near: near)
}
