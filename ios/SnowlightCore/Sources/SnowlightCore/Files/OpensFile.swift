import Foundation

// live/opens.json: the schools that said themselves that they run as normal on a day. It is written with the closings
// file, in the same publish, and carries that file's `generated_at` and directory: the two are told together or not at
// all. So "Open today" is said only while the closings file held is the very one this file was written with
// (`OpensWord.says`), and never because nothing is posted, which only says that nothing is posted.
//
// The file is the pipeline's (pipeline/snowlight/schemas/live.py `OpensFile`), and it is checked here as that schema
// checks it; one that does not match is not read at all. State/OpensRun.swift says when it is read.

/// live/opens.json, checked. Public as `ClosingsFile` is: the type, not what it holds.
public struct OpensFile: Equatable, Sendable {
    /// `generated_at` as whole milliseconds.
    let generatedAtMs: Int64
    let directory: DirectoryStamp
    /// The schools that said it, by their places in the directory, for each day.
    private let schools: [String: Set<Int>]

    /// The most bytes it is read of: every school of the directory on both days would be under this.
    static let bytesMost = 40_000_000

    /// The file in a read's bytes, checked; nil for bytes that are not the file.
    static func decode(_ data: Data) -> OpensFile? {
        return data.count <= bytesMost ? OpensFile(JSONValue.read(data)) : nil
    }

    /// Whether the school said that it is open on the day.
    func holds(_ school: Int, on day: String) -> Bool {
        return schools[day]?.contains(school) ?? false
    }

    init?(_ value: JSONValue?) {
        guard let file = value?.fields, file["schema_version"] == JSONValue.number(1),
              let made = parseInstant(file["generated_at"]),
              let directory = parseStamp(file["directory"]),
              let rows = file["opens"]?.items else {
            return nil
        }
        var schools: [String: Set<Int>] = [:]
        var last: (day: String, school: Int)?
        for row in rows {
            guard let said = row.fields, said["kind"]?.text == OpensFile.open,
                  let day = said["day"]?.text, siteDayStart(day).flatMap({ isoDay($0) }) == day,
                  let school = wholeValue(said["school"], 0, maxIndex), school < directory.schools,
                  let at = parseInstant(said["at"]), at <= made,
                  OpensFile.isShare(said["confidence"]) else {
                return nil
            }
            if let before = last, (before.day, before.school) >= (day, school) {
                return nil
            }
            last = (day: day, school: school)
            schools[day, default: []].insert(school)
        }
        generatedAtMs = made
        self.directory = directory
        self.schools = schools
    }

    private static let open = "open"

    /// The reader's confidence: null, or a number from 0 to 1.
    private static func isShare(_ value: JSONValue?) -> Bool {
        switch value {
        case .some(.null):
            return true
        case .some(.number(let share)):
            return share >= 0 && share <= 1
        default:
            return false
        }
    }
}

/// The opens file as the screens are handed it.
public struct OpensWord: Equatable, Sendable {
    let file: OpensFile
    /// Whether a newer closings file has just come and the opens file written with it is on its way: what this one says
    /// then stands for that moment, or a page would lose the line and get it back every few minutes.
    let isRenewing: Bool

    /// Whether the school said that it is open on the day, as far as the closings file held allows: both are of the
    /// school's own directory and of one publish, and that file has no status for the school on the day.
    func says(_ school: Int, on day: String, directory: DirectoryStamp, beside closings: ClosingsFile) -> Bool {
        guard sameStamp(file.directory, directory), sameStamp(closings.directory, directory) else {
            return false
        }
        let isPaired = file.generatedAtMs == closings.generatedAtMs
        guard isPaired || (isRenewing && file.generatedAtMs < closings.generatedAtMs) else {
            return false
        }
        return file.holds(school, on: day) && rowOn(closings, day: day, school: school) == nil
    }
}
