// What a widget can have to say, with made-up numbers for a made-up school.
import SwiftUI

struct Face {
    enum Kind: Equatable { case chance(Int), closed, delayed, off, old }
    let id: String
    let kind: Kind
    /// "TUE": the day it is about, for the tiny label.
    let tag: String
    /// "Tomorrow", or the day's name.
    let when: String
    let shortDay: String
    let longDate: String
    let shortDate: String
    /// The wide Lock Screen widget's lines.
    let lines: [String]
    /// The one line above the clock.
    let inline: String
    let second: String
    let third: String
    /// Snow by the hour, in inches, from 1 AM; empty where there is none to show.
    let snow: [Double]
    var school = "Maple Street School"
    /// The moment the picture is of.
    let clock: String
    let lockDate: String
    let lockShort: String

    static let night = [0.5, 0.9, 1.4, 1.2, 0.8, 0.4]
    static let light = [0.2, 0.3, 0.5, 0.6, 0.3, 0.1]

    static func chance(_ n: Int, _ id: String) -> Face {
        Face(id: id, kind: .chance(n), tag: "TUE", when: "Tomorrow", shortDay: "Tue", longDate: "Tuesday, January 12",
             shortDate: "Tue, Jan 12", lines: ["\(n)% tomorrow", "Chance of no school"], inline: "\(n)% no school Tue",
             second: "Snow 5 to 8 in", third: "by 7 AM", snow: night,
             clock: "8:41", lockDate: "Monday, January 11", lockShort: "Mon 11")
    }
    static let all: [Face] = [
        chance(41, "s41"),
        chance(72, "s72"),
        Face(id: "closed-today", kind: .closed, tag: "TUE", when: "Today", shortDay: "Tue", longDate: "Tuesday, January 12",
             shortDate: "Tue, Jan 12", lines: ["Closed today", "Posted 5:42 AM"], inline: "Closed today",
             second: "Posted 5:42 AM", third: "Snow 5 to 8 in", snow: night,
             clock: "6:12", lockDate: "Tuesday, January 12", lockShort: "Tue 12"),
        Face(id: "closed-tomorrow", kind: .closed, tag: "TUE", when: "Tomorrow", shortDay: "Tue", longDate: "Tuesday, January 12",
             shortDate: "Tue, Jan 12", lines: ["Closed tomorrow", "Posted 8:30 PM"], inline: "Closed tomorrow",
             second: "Posted 8:30 PM", third: "Snow 5 to 8 in", snow: night,
             clock: "8:55", lockDate: "Monday, January 11", lockShort: "Mon 11"),
        Face(id: "delayed", kind: .delayed, tag: "TUE", when: "Today", shortDay: "Tue", longDate: "Tuesday, January 12",
             shortDate: "Tue, Jan 12", lines: ["Delayed start", "Today, 10:00 AM"], inline: "Delayed start today",
             second: "Starts 10:00 AM", third: "2-hour delay", snow: light,
             clock: "6:12", lockDate: "Tuesday, January 12", lockShort: "Tue 12"),
        Face(id: "no-school", kind: .off, tag: "SAT", when: "Saturday", shortDay: "Sat", longDate: "Saturday, January 16",
             shortDate: "Sat, Jan 16", lines: ["No school today", "Next chance Sunday"], inline: "No school today",
             second: "Next chance Sunday", third: "for Monday", snow: [],
             clock: "9:20", lockDate: "Saturday, January 16", lockShort: "Sat 16"),
        Face(id: "old", kind: .old, tag: "TUE", when: "No update", shortDay: "Tue", longDate: "Tuesday, January 12",
             shortDate: "Tue, Jan 12", lines: ["No update", "since 6:12 PM"], inline: "No update since 6:12 PM",
             second: "since 6:12 PM", third: "Trying again", snow: [],
             clock: "10:41", lockDate: "Monday, January 11", lockShort: "Mon 11"),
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
        case .delayed: return "clock"
        case .off: return "calendar"
        case .old: return "icloud.slash"
        }
    }
    /// The big word, or nil where a number is the big thing.
    var word: String? {
        switch kind {
        case .chance: return nil
        case .closed: return "Closed"
        case .delayed: return "Delayed"
        case .off: return "No school"
        case .old: return "No update"
        }
    }
}
