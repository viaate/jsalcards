import Foundation

// The standing file (predictions/standing/<stamp>.json, web/src/data/standing.ts): what a storm
// day's why is made of beyond the predictions file, which names it by its stamp. The app reads it
// only for a day of a storm, and keeps of it what its own rows say: each class's start, how often
// the alerts come to a district, its part of the country, the limits, the usual snow, and what the
// district's own past storm days add (`history`). A file that does not hold together is no file, and
// the why then says what it says without one.

/// One district's row of what its own past storm days add, in points (`HistoryRow`).
struct PastRow: Equatable, Sendable {
    let advisory: [Int]
    let storm: [Int]
    let other: [Int]
    /// The district's class starts without them.
    let advisoryStart: Int
    let warningStart: Int
}

/// What the file says of one district (`Unit`, and its usual snow).
struct StandingUnit: Equatable, Sendable {
    /// Its alert days a winter by class (advisory, warning, cold), or nil where they are not known.
    let winter: [Double]?
    /// It has only charter or online schools, so it goes by the districts of its county.
    let borrowed: Bool
    /// Its charter and online schools are left out of the forecast's amounts.
    let mixed: Bool
    /// It has one school.
    let one: Bool
    let region: [StormClass: Int]
    let held: [StormClass: Int]
    /// The usual snow of a kind of day, and its usual without what the storm brings, in inches.
    let usual: [StormClass: (whole: Double, alone: Double?)]
    let past: PastRow?

    static func == (a: StandingUnit, b: StandingUnit) -> Bool {
        return a.winter == b.winter && a.borrowed == b.borrowed && a.mixed == b.mixed && a.one == b.one && a.region == b.region
            && a.held == b.held && a.past == b.past && a.usual.mapValues { $0.whole } == b.usual.mapValues { $0.whole }
            && a.usual.mapValues { $0.alone } == b.usual.mapValues { $0.alone }
    }
}

public struct StandingFile: Equatable, Sendable {
    /// Where a class of day starts everywhere, now and before this winter's storms.
    struct Level: Equatable, Sendable {
        let now: Int
        let prior: Int
    }

    let stamp: String
    let directory: DirectoryStamp
    let levels: [StormClass: Level]
    /// A typical district's alert days a winter.
    let ref: [StormClass: Double]
    private let winter: [[Double]?]
    private let flags: [Int]
    private let region: [StormClass: [Int: Int]]
    private let held: [StormClass: [Int: Int]]
    private let usual: [StormClass: [Double?]]
    private let alone: [StormClass: [Double?]]
    private let past: [Int: PastRow]

    /// What the file says of the district at a position of its directory, or nil outside it.
    func unit(_ index: Int) -> StandingUnit? {
        guard index >= 0, index < winter.count, let mark = element(flags, index) else {
            return nil
        }
        var snow: [StormClass: (whole: Double, alone: Double?)] = [:]
        for (storm, amounts) in usual {
            if let amount = element(amounts, index).flatMap({ $0 }) {
                snow[storm] = (amount / 100, element(alone[storm] ?? [], index).flatMap { $0 }.map { $0 / 100 })
            }
        }
        return StandingUnit(
            winter: winter[index], borrowed: mark & 1 != 0, mixed: mark & 2 != 0, one: mark & 4 != 0,
            region: region.compactMapValues { $0[index] }, held: held.compactMapValues { $0[index] },
            usual: snow, past: past[index]
        )
    }

    /// The file of a stamp, or nil where it is another's or a part the rows need is not where it
    /// should be (`standingOf`).
    init?(_ value: JSONValue?, stamp: String) {
        guard let file = value?.fields, file["schema_version"] == JSONValue.number(1), file["stamp"] == JSONValue.string(stamp),
              let directory = parseStamp(file["directory"]),
              let winter = file["winter"]?.items, let flags = file["flags"]?.items,
              let usual = file["usual"]?.fields, let advisory = usual["advisory"]?.items, let warning = usual["warning"]?.items,
              [winter, flags, advisory, warning].allSatisfy({ $0.count == directory.districts }),
              let levels = file["levels"]?.fields, let ref = file["ref"]?.fields, file["record"]?.fields != nil else {
            return nil
        }
        self.stamp = stamp
        self.directory = directory
        var starts: [StormClass: Level] = [:]
        var typical: [StormClass: Double] = [:]
        var regions: [StormClass: [Int: Int]] = [:]
        var limits: [StormClass: [Int: Int]] = [:]
        for storm in StormClass.allCases {
            guard let level = levels[storm.rawValue]?.fields, let now = wholeValue(level["now"], 0, 100),
                  let prior = wholeValue(level["prior"], 0, 100), let days = ref[storm.rawValue]?.numeric, days >= 0 else {
                return nil
            }
            starts[storm] = Level(now: now, prior: prior)
            typical[storm] = days
            regions[storm] = StandingFile.rows(file["region"]?.fields?[storm.rawValue], of: 3).mapValues { $0[1] }
            limits[storm] = StandingFile.rows(file["held"]?.fields?[storm.rawValue], of: 5).mapValues { $0[1] + $0[2] + $0[3] }
        }
        self.levels = starts
        self.ref = typical
        region = regions
        held = limits
        self.winter = winter.map { row in
            let days = row.items?.compactMap { $0.numeric } ?? []
            return days.count == StormClass.allCases.count && days.allSatisfy { $0 >= 0 } ? days : nil
        }
        self.flags = flags.map { wholeValue($0, 0, 255) ?? 0 }
        self.usual = [.advisory: advisory.map { $0.numeric }, .warning: warning.map { $0.numeric }]
        let least = file["alone"]?.fields
        alone = [.advisory: (least?["advisory"]?.items ?? []).map { $0.numeric }, .warning: (least?["warning"]?.items ?? []).map { $0.numeric }]
        past = StandingFile.rows(file["history"], of: 9).mapValues { row in
            PastRow(advisory: [row[1], row[2]], storm: [row[3], row[4]], other: [row[5], row[6]], advisoryStart: row[7], warningStart: row[8])
        }
    }

    /// The rows of whole numbers of a list, by their first: the district's position. The first row of
    /// a district is its own, and a row that is not whole numbers is none.
    private static func rows(_ value: JSONValue?, of columns: Int) -> [Int: [Int]] {
        var found: [Int: [Int]] = [:]
        for item in value?.items ?? [] {
            guard let row = item.items, row.count >= columns else {
                continue
            }
            let numbers = row.prefix(columns).compactMap { wholeValue($0, -1_000_000, 1_000_000) }
            if numbers.count == columns, let index = numbers.first, found[index] == nil {
                found[index] = numbers
            }
        }
        return found
    }
}
