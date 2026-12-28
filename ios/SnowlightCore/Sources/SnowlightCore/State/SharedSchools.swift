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

    /// The names of the editor's own: what it asks for, and the first of its list, the school that is home in the app, by the name of its tab there.
    public static var what: ShownText {
        return AppWords.nightSchool
    }

    public static var home: ShownText {
        return AppWords.mySchool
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

/// The line of the widget's editor its owner chose, and the school it means. iOS keeps the line itself with the widget, as
/// plain words (ios/Widget/HomeWidget.swift says why). So the school each chosen line meant is kept beside it: a widget keeps its
/// school after the person takes that out of the app's list.
public enum SharedPicked {
    public static func file(in shared: URL) -> URL {
        return shared.appendingPathComponent("picked")
    }

    /// The editor's lines: whichever school is home in the app, then every saved one by its name. Of two with one name each says its place too.
    public static func lines(_ saved: [SharedSchool]) -> [ShownText] {
        return [SharedSchools.home] + named(saved).map { $0.line }
    }

    /// The school a line means; nil for the home school, and for a line nobody chose here.
    public static func school(_ chosen: Data, of saved: [SharedSchool], kept: Data?) -> HomeSchool? {
        let line = String(decoding: chosen, as: UTF8.self)
        guard line != SharedSchools.home.drawnString else {
            return nil
        }
        return named(saved).first { $0.line.drawnString == line }?.school ?? read(kept)[line].flatMap { HomeSchool.from(Data($0.utf8)) }
    }

    /// What is kept, with this line's school in it; nil where that is no change.
    public static func bytes(_ kept: Data?, _ chosen: Data, means school: HomeSchool) -> Data? {
        let line = String(decoding: chosen, as: UTF8.self)
        var all = read(kept)
        guard all[line] != school.id else {
            return nil
        }
        all[line] = school.id
        return try? JSONEncoder().encode(all)
    }

    private static func read(_ kept: Data?) -> [String: String] {
        return kept.flatMap { try? JSONDecoder().decode([String: String].self, from: $0) } ?? [:]
    }

    private static func named(_ saved: [SharedSchool]) -> [(line: ShownText, school: HomeSchool)] {
        var all: [(line: ShownText, school: HomeSchool)] = []
        for one in saved {
            let isAlone = saved.filter { $0.name == one.name }.count == 1
            let line = isAlone ? one.name : one.place.map { PickLines.chosen(one.name, $0) } ?? one.name
            if line != SharedSchools.home, !all.contains(where: { $0.line == line }) {
                all.append((line: line, school: one.school))
            }
        }
        return all
    }
}
