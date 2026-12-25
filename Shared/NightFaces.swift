// The states of the two maps with made-up numbers for a made-up school. The words are the app's own.
extension NightFace {
    /// One count for every size: the schools within 15 miles of the home school, and itself, whatever the picture shows.
    static let count = "66 of 96 nearby schools"

    static func chance(_ n: Int, _ id: String, _ more: String = "", school: String = "Maple Street School") -> NightFace {
        NightFace(id: id, kind: .chance(n), small: ("Chance of no school", "Tomorrow"), wide: ("Chance of no school", more.isEmpty ? "Tomorrow" : "Tomorrow · \(more)"), school: school)
    }
    static func closed(_ id: String, _ when: String, _ posted: String) -> NightFace {
        NightFace(id: id, kind: .closed, word: "Closed", small: (when, posted), wide: (count, "\(when) · \(posted)"))
    }
    static let all: [NightFace] = [
        chance(41, "s41"),
        chance(82, "s82", "5–8 in of snow"),
        chance(9, "s9"),
        chance(2, "s2"),
        closed("closed-today", "Today", "Posted 5:42 AM"),
        closed("closed-tomorrow", "Tomorrow", "Posted 8:30 PM"),
        NightFace(id: "delayed", kind: .delayed, word: "Delayed", small: ("Today", "Starts at 10:00 AM"), wide: ("Today", "Starts at 10:00 AM")),
        NightFace(id: "no-school", kind: .off, word: "No school", small: ("Saturday", "Back Monday"), wide: ("Saturday", "Back Monday")),
        NightFace(id: "waiting", kind: .waiting, word: "Not posted", small: ("Today", "No closing on file"), wide: ("Today", "No closing or delay on file")),
        NightFace(id: "old", kind: .old, word: "No update", small: ("Since 6:12 PM", ""), wide: ("Since 6:12 PM", "")),
        chance(41, "long-name", school: "Maple Street Science and Middle School"),
    ]
    static func named(_ id: String) -> NightFace { all.first { $0.id == id } ?? all[0] }
}
