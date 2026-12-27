import Foundation

// What the app has read of the past: the standing file of the storm days (Files/StandingFile.swift) and the files that say how
// easily a school closes next to those nearby (Files/HabitFile.swift), and what a page has a use for of them. A page says nothing
// of what is not here. State/PastRun.swift reads both.

/// The stamp the predictions file names its standing file by (web/src/data/standing.ts `STAMP`): 12 hexadecimal digits, so that
/// nothing else a server sends can name a file.
public struct StandingStamp: Equatable, Hashable, Sendable {
    let text: String

    init?(_ text: String?) {
        guard let stamp = text, stamp.utf8.count == 12, stamp.utf8.allSatisfy({ ($0 >= 0x30 && $0 <= 0x39) || ($0 >= 0x61 && $0 <= 0x66) }) else {
            return nil
        }
        self.text = stamp
    }

    /// The stamp's own file in these bytes; nil for any other.
    func decode(_ data: Data) -> StandingFile? {
        return StandingFile(JSONValue.read(data), stamp: text)
    }
}

/// One of the 127 files of how easily schools close, as it came: what it says of a place is checked as it is asked (`habitRow`).
public struct HabitFile: Equatable, Sendable {
    let part: LivePart
    /// What the file calls itself: the predictions file names the newest one's.
    let stamp: String?
    let json: JSONValue

    /// The part's own file in these bytes; nil for any other.
    static func decode(_ data: Data, part: LivePart) -> HabitFile? {
        guard let value = JSONValue.read(data), let fields = value.fields, fields["part"] == JSONValue.number(Double(part.number)) else {
            return nil
        }
        return HabitFile(part: part, stamp: fields["stamp"]?.text, json: value)
    }
}

/// What a page has a use for of the past.
public struct PastWants: Equatable, Sendable {
    /// The file its school's row is in, and what the predictions file calls the newest one.
    var habits: (part: LivePart, stamp: String)?
    var standing: StandingStamp?

    public init() {}

    public static func == (a: PastWants, b: PastWants) -> Bool {
        return a.habits?.part == b.habits?.part && a.habits?.stamp == b.habits?.stamp && a.standing == b.standing
    }
}

/// What has been read of the past, for every page.
public struct PastFiles: Equatable, Sendable {
    var standing: StandingFile?
    var habits: [LivePart: HabitFile] = [:]
    /// Which school is whose, for the schools listed near a place; nil until the map has read it.
    var points: SchoolPoints?

    public init() {}

    /// The same files, by what each calls itself: this is asked at every step, and the standing file alone is most of a megabyte.
    public static func == (a: PastFiles, b: PastFiles) -> Bool {
        return a.standing?.stamp == b.standing?.stamp && a.points?.directory == b.points?.directory
            && a.habits.count == b.habits.count && a.habits.allSatisfy { part, file in
                b.habits[part].map { $0.stamp == file.stamp } ?? false
            }
    }

    /// A place's row, or nil where nothing is known.
    func habit(of place: HabitPlace) -> Habit? {
        return place.part.flatMap { habits[$0] }.flatMap { habitRow($0.json, place) }
    }
}

extension PredictionsFile {
    /// What the file calls the newest habit files; nil where it names none, and then nothing is said of any (`habitsRoot`).
    var habitsStamp: String? {
        return raw.fields?["habits"]?.text.flatMap { $0.isEmpty ? nil : $0 }
    }

    /// Its standing file.
    var standingStamp: StandingStamp? {
        return StandingStamp(raw.fields?["standing"]?.text)
    }
}
