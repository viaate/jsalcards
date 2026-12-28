import Foundation

// live/days/<day>.json: when each school's status for one local day changed, and from it what the
// school did that day. The game Call it settles a pick by it (State/CallIt.swift), since the
// closings file cannot tell a day that is over: rows leave it while the day is still on.
//
// The file is the pipeline's day timeline (pipeline/snowlight/schemas/live.py `DayTimeline`), and it is
// checked here as that schema checks it; one that does not match is not read at all. The rule is the
// pipeline's own for what a school did (pipeline/snowlight/predict/day_status.py, its reading 2):
//
//   - the last change shows a status: that one;
//   - it shows none (the row left the map): the last status shown, where one was up when the morning's
//     reading ended, 9:30 AM; else the status was taken back.
//
// Minutes are counted from the day's first one on the school's own clock, as the file counts them, so
// no zone is asked here; on the two Sundays the clocks change that is not 9:30 on the wall, as it is not
// in the pipeline. The golden file live/golden/day_statuses.json, written by the pipeline's
// own code over made-up days, holds this to it (DayFileTests).

/// The end of the morning's reading, as the minute of the day (pipeline/config/predict.yaml
/// `labels.read_until`): a status up then, and gone later, is what the school did.
private let readUntil = 570
/// How long before its day a change may be shown, in minutes (`MAX_LEAD_MINUTES`), and the end of the last
/// minute one may have.
private let mostLead: Double = 7 * 1_440
private let minutesEnd: Double = 2 * 1_440
/// The most a delay or an early dismissal is off by, and the minutes of a day.
private let mostShift: Double = 720
private let dayMinutes: Double = 1_440

/// live/days/<day>.json, checked. Public as `ClosingsFile` is: the type, not what it holds.
public struct DayFile: Equatable, Sendable {
    let day: LiveDay
    /// `generated_at` as whole milliseconds.
    let generatedAtMs: Int64
    let directory: DirectoryStamp
    /// Whether it was emptied on purpose (an emergency stop): it then says nothing of any school.
    let isEmptied: Bool
    /// Whether the day is over everywhere: the file is then written no more.
    let isFinal: Bool
    /// What each school that showed a status did; `taken` for one whose status was taken back.
    private let says: [Int: Did]

    /// What a school did on the day.
    enum Did: Equatable, Sendable {
        case status(ClosingStatus)
        /// Its status was taken back.
        case taken
    }

    /// The most bytes a day's file is read of. The largest of a snowy month was 115 kB; one with every
    /// school of the directory in it twice would be under this.
    static let bytesMost = 8_000_000

    /// The day's file in a read's bytes, checked; nil for bytes that are not that day's.
    static func decode(_ data: Data, of day: LiveDay) -> DayFile? {
        guard data.count <= DayFile.bytesMost, let file = DayFile(JSONValue.read(data)), file.day == day else {
            return nil
        }
        return file
    }

    /// What a school did, by its place in the file's directory; nil where it showed nothing all day.
    func did(_ school: Int) -> Did? {
        return says[school]
    }

    init?(_ value: JSONValue?) {
        guard let file = value?.fields, file["schema_version"] == JSONValue.number(1),
              let day = file["day"]?.text.flatMap({ LiveDay($0) }),
              let generatedAtMs = parseInstant(file["generated_at"]),
              let directory = parseStamp(file["directory"]),
              case .bool(let isFinal)? = file["final"],
              let gaps = numbers(file["gaps"], 0, maxIndex),
              let counts = numbers(file["counts"], 1, dayMinutes),
              let minutes = numbers(file["minutes"], -mostLead, minutesEnd - 1),
              let statuses = codes(file["statuses"], 3),
              let reasons = codes(file["reasons"], maxIndex),
              let shifts = codes(file["shifts"], mostShift),
              let clocks = codes(file["clocks"], dayMinutes - 1) else {
            return nil
        }
        switch file["content_sha256"] {
        case .some(.null):
            isEmptied = true
        case .some(.string(let text)) where isDigest(text):
            isEmptied = false
        default:
            return nil
        }
        let changes = counts.reduce(0, +)
        let shown = statuses.map { code in code.flatMap { ClosingStatus(rawValue: $0) } }
        let shifted = shown.filter { $0?.isShifted == true }.count
        guard counts.count == gaps.count, minutes.count == changes, statuses.count == changes, reasons.count == changes,
              shifts.count == shifted, clocks.count == shifted, !isEmptied || gaps.isEmpty else {
            return nil
        }
        var says: [Int: Did] = [:]
        var school = -1
        var start = 0
        for (gap, count) in zip(gaps, counts) {
            school += gap + 1
            let run = start..<(start + count)
            start += count
            guard shown[run.lowerBound] != nil, zip(run, run.dropFirst()).allSatisfy({ minutes[$0] <= minutes[$1] }) else {
                return nil
            }
            says[school] = DayFile.did(in: run, minutes: minutes, shown: shown)
        }
        guard school < directory.schools else {
            return nil
        }
        self.day = day
        self.generatedAtMs = generatedAtMs
        self.directory = directory
        self.isFinal = isFinal
        self.says = says
    }

    /// The pipeline's `last_statuses` for one school's changes.
    private static func did(in run: Range<Int>, minutes: [Int], shown: [ClosingStatus?]) -> Did {
        if let last = shown[run.upperBound - 1] {
            return Did.status(last)
        }
        let atTheEnd = run.last { minutes[$0] < readUntil }.flatMap { shown[$0] }
        guard atTheEnd != nil, let kept = run.reversed().compactMap({ shown[$0] }).first else {
            return Did.taken
        }
        return Did.status(kept)
    }
}

/// A list of whole numbers from `min` to `max`; nil for anything else.
private func numbers(_ value: JSONValue?, _ min: Double, _ max: Double) -> [Int]? {
    guard let items = value?.items else {
        return nil
    }
    let read = items.compactMap { wholeValue($0, min, max) }
    return read.count == items.count ? read : nil
}

/// A list of whole numbers from 0 to `max` or null, null as nil; nil for anything else.
private func codes(_ value: JSONValue?, _ max: Double) -> [Int?]? {
    guard let items = value?.items else {
        return nil
    }
    var read: [Int?] = []
    for item in items {
        if item == JSONValue.null {
            read.append(nil)
        } else if let whole = wholeValue(item, 0, max) {
            read.append(whole)
        } else {
            return nil
        }
    }
    return read
}
