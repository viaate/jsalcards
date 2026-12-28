// The home school, as the app leaves it for its widgets: a file with the school's id and nothing else, in the folder the
// two share (SnowlightKit's Net/SharedPlace.swift). A widget cannot see what else the app keeps. None is there where no
// school is picked.

import Foundation

/// What a widget finds of the home school.
public enum SharedHome: Equatable, Sendable {
    case school(HomeSchool)
    /// No school is picked.
    case nobody
    /// One may be, but its file cannot be read: a phone just started keeps every file closed until it is unlocked.
    case unreadable

    /// `data` is what the file holds, nil where it did not read; `isThere` whether there is one.
    public init(_ data: Data?, isThere: Bool) {
        if let school = data.flatMap({ HomeSchool.from($0) }) {
            self = .school(school)
        } else {
            self = isThere ? .unreadable : .nobody
        }
    }

    /// The file's place in the shared folder, beside the copies'.
    public static func file(in shared: URL) -> URL {
        return shared.appendingPathComponent("home")
    }

    /// What it holds.
    public static func bytes(of school: HomeSchool) -> Data {
        return Data(school.id.utf8)
    }

    /// What a widget shows with no school to read for; nil where there is one.
    public func plan(at now: Int64) -> GlancePlan? {
        switch self {
        case .school:
            return nil
        case .nobody:
            return GlancePlan(entries: [GlanceEntry(from: now, glance: GlanceLines.pick)], askAgain: nil)
        case .unreadable:
            let old = GlanceLines.old(school: nil, name: nil, since: nil, viewer: nil, now: now, isOffline: false)
            return GlancePlan(entries: [GlanceEntry(from: now, glance: old)], askAgain: now + 20 * minuteMs)
        }
    }
}
