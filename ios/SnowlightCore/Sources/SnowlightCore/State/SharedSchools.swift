// The saved schools, as the app leaves them for the Home Screen's widget: a file with each one's id, its name and its place,
// home first, beside the home school's (State/SharedHome.swift). The widget's own editor lists them, so that a person who
// saved two schools can have a widget of each. Nothing is in it that the app's Settings do not list.

import Foundation

/// A saved school, as the widget's editor lists it.
public struct SharedSchool: Equatable, Sendable {
    public let school: HomeSchool
    /// Its name and its place, as they were shown when it was picked.
    public let name: ShownText
    public let place: ShownText?
}

public enum SharedSchools {
    /// The file's place in the shared folder.
    public static func file(in shared: URL) -> URL {
        return shared.appendingPathComponent("schools")
    }

    /// What it holds.
    public static func bytes(of chosen: ChosenSchools) -> Data {
        let rows = chosen.listed.map { school -> [String] in
            let said = chosen.said(of: school)
            return [school.id, said?.name ?? String(), said?.place ?? String()]
        }
        return (try? JSONEncoder().encode(rows)) ?? Data()
    }

    /// The schools in it; none in what does not read.
    public static func read(_ data: Data?) -> [SharedSchool] {
        let rows = data.flatMap { try? JSONDecoder().decode([[String]].self, from: $0) } ?? []
        return rows.compactMap { row in
            guard row.count == 3, let school = HomeSchool.from(Data(row[0].utf8)) else {
                return nil
            }
            return SharedSchool(school: school, name: PickLines.kept(row[1]) ?? AppWords.yourSchool, place: PickLines.kept(row[2]))
        }
    }

    /// The names of the editor's own: what it asks for, and the first of its list, the school that is home in the app.
    public static var what: ShownText {
        return AppWords.nightSchool
    }

    public static var home: ShownText {
        return AppWords.homeSchool
    }
}

/// The schools the widgets were asked for lately, each with when: a widget keeps its school after the person takes that out of
/// the app's list, so what it last read of it stays too, until nothing has asked for a week.
public enum SharedAsked {
    static let stays: Int64 = 7 * dayMs

    public static func file(in shared: URL) -> URL {
        return shared.appendingPathComponent("asked")
    }

    /// The schools in it, in no order; one asked for by a clock since set back counts as now.
    public static func read(_ data: Data?, at now: Int64) -> [HomeSchool] {
        return times(data, at: now).compactMap { HomeSchool.from(Data($0.key.utf8)) }
    }

    /// The same with one more, asked for now.
    public static func bytes(_ data: Data?, with school: HomeSchool, at now: Int64) -> Data? {
        var all = times(data, at: now)
        all[school.id] = now
        return try? JSONEncoder().encode(all)
    }

    private static func times(_ data: Data?, at now: Int64) -> [String: Int64] {
        let all = data.flatMap { try? JSONDecoder().decode([String: Int64].self, from: $0) } ?? [:]
        return all.mapValues { min($0, now) }.filter { now - $0.value < stays }
    }
}

/// A school as one number, for iOS to keep with a widget: 1 to 13 digits, and the way back.
extension HomeSchool {
    private static let letters = 36
    /// Above every id of twelve digits.
    private static let above = 1_000_000_000_000

    public var number: Int {
        if id.utf8.count == 12, let digits = Int(id) {
            return digits
        }
        return HomeSchool.above + (Int(id, radix: HomeSchool.letters) ?? 0)
    }

    public init?(number: Int) {
        guard number >= 0, number < 10 * HomeSchool.above else {
            return nil
        }
        let isLong = number < HomeSchool.above
        let digits = isLong ? String(number) : String(number - HomeSchool.above, radix: HomeSchool.letters, uppercase: true)
        let whole = String(repeating: "0", count: max(0, (isLong ? 12 : 8) - digits.count)) + digits
        guard let school = HomeSchool.from(Data(whole.utf8)), school.number == number else {
            return nil
        }
        self = school
    }
}
