// The states of the night map with made-up numbers for a made-up school. The words are the app's own.
extension NightFace {
    /// 12 of 31 on the medium picture and 39 of 75 on the large one, the home school counted with them.
    private static let many: [NightSize: Int] = [.small: 7, .medium: 11, .large: 38]

    static func closed(_ id: String, _ when: String, _ posted: String) -> NightFace {
        NightFace(id: id, kind: .closed, word: "Closed", small: (when, posted), wide: ("12 of 31 schools near you closed", "\(when) · \(posted)"), lit: many)
    }
    static let all: [NightFace] = [
        NightFace(id: "s41", kind: .chance(41), small: ("Chance of no school", "Tomorrow"), wide: ("Chance of no school", "Tomorrow")),
        NightFace(id: "s82", kind: .chance(82), small: ("Chance of no school", "Tomorrow · heavy snow"),
                  wide: ("Chance of no school", "Tomorrow · 5–8 in of snow tonight"), snow: 1),
        closed("closed-today", "Today", "Posted 5:42 AM"),
        closed("closed-tomorrow", "Tomorrow", "Posted 8:30 PM"),
        NightFace(id: "delayed", kind: .delayed, word: "Delayed", small: ("2-hour delay", "Starts at 10:00 AM"), wide: ("2-hour delay", "Today · Starts at 10:00 AM"), lit: many),
        NightFace(id: "no-school", kind: .off, word: "No school", small: ("Saturday", "Back Monday"), wide: ("Saturday", "Back Monday")),
        NightFace(id: "waiting", kind: .waiting, word: "Not posted", small: ("Today", "No closing on file"), wide: ("Today", "No closing or delay on file")),
        NightFace(id: "old", kind: .old, word: "No update", small: ("Since 6:12 PM", ""), wide: ("Since 6:12 PM", "")),
        NightFace(id: "long-name", kind: .chance(41), small: ("Chance of no school", "Tomorrow"), wide: ("Chance of no school", "Tomorrow"),
                  school: "Maple Street Science and Middle School"),
    ]
    static func named(_ id: String) -> NightFace { all.first { $0.id == id } ?? all[0] }

    /// The large picture has its own count.
    func at(_ size: NightSize) -> NightFace {
        guard size == .large, kind == .closed else { return self }
        return NightFace(id: id, kind: kind, word: word, small: small, wide: ("39 of 75 schools near you closed", wide.1), school: school, snow: snow, lit: lit)
    }
}
