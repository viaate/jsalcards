// What a widget can have to say, with made-up numbers for a made-up school.
import SwiftUI

struct Face {
    enum Kind: Equatable { case chance(Int), closed, delayed, off, old, waiting }
    let id: String
    let kind: Kind
    /// "TUE": the day it is about, for the tiny label.
    let tag: String
    /// "Tomorrow", or the day's name: the small label over the big word.
    let when: String
    let day: String
    let shortDay: String
    let longDate: String
    let shortDate: String
    /// The wide Lock Screen widget's first two lines.
    let lines: [String]
    /// What stands beside the day: when it was posted, when school starts, or since when it is old.
    let second: String
    var school = "Maple Street School"
    /// The moment the picture is of.
    let clock: String
    let lockDate: String

    static func chance(_ n: Int, _ id: String) -> Face {
        Face(id: id, kind: .chance(n), tag: "TUE", when: "Tomorrow", day: "Tuesday", shortDay: "Tue", longDate: "Tuesday, January 12",
             shortDate: "Tue, Jan 12", lines: ["\(n)% tomorrow", "Chance of no school"], second: "", clock: "8:41", lockDate: monday)
    }
    static let monday = "Monday, January 11", tuesday = "Tuesday, January 12"
    static func tue(_ id: String, _ kind: Kind, _ when: String, _ lines: [String], _ second: String, _ clock: String, _ lockDate: String) -> Face {
        Face(id: id, kind: kind, tag: "TUE", when: when, day: "Tuesday", shortDay: "Tue", longDate: tuesday, shortDate: "Tue, Jan 12",
             lines: lines, second: second, clock: clock, lockDate: lockDate)
    }
    static let all: [Face] = [
        chance(41, "s41"),
        chance(72, "s72"),
        tue("closed-today", .closed, "Today", ["Closed today", "Posted 5:42 AM"], "Posted 5:42 AM", "6:12", tuesday),
        tue("closed-tomorrow", .closed, "Tomorrow", ["Closed tomorrow", "Posted 8:30 PM"], "Posted 8:30 PM", "8:55", monday),
        tue("delayed", .delayed, "Today", ["Delayed start", "Today, 10:00 AM"], "Starts 10:00 AM", "6:12", tuesday),
        tue("waiting", .waiting, "Today", ["Not posted yet", "No closing on file"], "No closing on file", "8:05", tuesday),
        Face(id: "no-school", kind: .off, tag: "SAT", when: "Saturday", day: "Saturday", shortDay: "Sat", longDate: "Saturday, January 16",
             shortDate: "Sat, Jan 16", lines: ["No school today", "Back Monday"], second: "Back Monday", clock: "9:20", lockDate: "Saturday, January 16"),
        tue("old", .old, "Tue, Jan 12", ["No update", "since 6:12 PM"], "since 6:12 PM", "10:41", monday),
        {
            var f = chance(41, "long-name")
            f.school = "Maple Street Science and Middle School" // 38 letters, the longest real length
            return f
        }(),
    ]
    static func named(_ id: String) -> Face { all.first { $0.id == id } ?? all[0] }

    var percent: Int? { if case .chance(let n) = kind { return n } else { return nil } }
    var symbol: String {
        switch kind {
        case .chance, .closed: return "snowflake"
        case .delayed, .waiting: return "clock"
        case .off: return "calendar"
        case .old: return "icloud.slash"
        }
    }
}
