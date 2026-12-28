import Foundation

// What the Home Screen's widget, the night map, shows of a school at one moment: the light on the school, the big word or
// number, the two lines under it, and which of the schools around are lit. It is a part of the one face every widget
// takes (Screens/Glance.swift), made in the same place from the same reads, so the Home Screen and the Lock Screen never
// differ.
//
// A school around is lit only where the closings file, as young as a chance may be, has a row that says it is closed
// or delayed on the very day the words are about. One that is remote or lets out early has no light here, as one with
// nothing posted.

/// The night map's own part of a face.
public struct Night: Equatable, Sendable {
    /// The light on the school.
    public enum Light: Equatable, Sendable {
        /// The ring, this full, 0 to 1 and never whole.
        case chance(Double)
        /// Its color; `isNew` for one a file of the last 90 minutes says.
        case posted(StatusKey, isNew: Bool)
        /// White: nothing posted, or no school that day.
        case plain
        /// Out: what is known is too old, or nothing is.
        case out
        /// No school is picked.
        case pick
    }

    public let light: Light
    /// "41", "Closed", and "%" after a number.
    public let word: ShownText
    public let sign: ShownText?
    /// The two lines under it, each in its forms, the longest first: on the small one, and on the wide ones.
    public let small: Lines
    public let wide: Lines
    /// "66 of 96 nearby schools", where it says so.
    var count: ShownText?
    /// The schools around that are lit, by their positions in the directory.
    public internal(set) var closed: Set<Int> = []
    public internal(set) var delayed: Set<Int> = []

    /// The word up to its first letter that reaches below the line, as the p of "No update"; nil where none does.
    public var beforeTail: ShownText? {
        return NightLines.beforeTail(word)
    }

    /// The school's name, for the wide ones: whole, then in two rows at each place it can be cut.
    public static func names(_ name: ShownText) -> [[ShownText]] {
        return NightLines.names(name)
    }

    public struct Lines: Equatable, Sendable {
        public let first: [ShownText]
        public let second: [ShownText]
    }
}

/// What the closings file says of the schools around, day by day.
struct NightPosted {
    let day: String
    let closed: Set<Int>
    let delayed: Set<Int>
    /// How many within 15 miles are closed, and how many there are, neither with the school itself.
    let nearClosed: Int
    let near: Int
}

/// The same for each day of the file; none where the ground is of another directory.
func nightPosted(_ ground: NightGround?, _ closings: ClosingsFile?) -> [NightPosted] {
    guard let ground = ground, let file = closings, ground.isFor(file.directory) else {
        return []
    }
    let near = Set(ground.near)
    let shown = Set((ground.places.map { $0.dots } + (ground.beams ?? []).map { $0.dots }).joined().map { $0.school })
    return file.days.map { group in
        var closed: Set<Int> = []
        var delayed: Set<Int> = []
        var nearClosed = 0
        let rows = decodeDay(group)
        for (at, position) in rows.schools.enumerated() {
            let school = Int(position)
            guard let status = element(rows.statuses, at) else {
                continue
            }
            if status == .closed, near.contains(school) {
                nearClosed += 1
            }
            if shown.contains(school) {
                if status == .closed {
                    closed.insert(school)
                } else if status == .delayed {
                    delayed.insert(school)
                }
            }
        }
        return NightPosted(day: group.day, closed: closed, delayed: delayed, nearClosed: nearClosed, near: near.count)
    }
}
