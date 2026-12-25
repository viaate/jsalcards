import Foundation

// A school of the app, as its id: the site's own check of an id (`parseSchoolId`,
// State/SchoolID.swift) taking it or not. The school My School shows is picked in the app, on
// the phone, and kept only there (lead ruling R36: the search on the Pick screen, State/
// ChosenSchools.swift); no school is built into the app.
//
// With no school the app reads no live file but the two of the whole country's map, where that is seen
// (`LiveRun.country`).

/// A school the app may show: an id the site's check takes.
public struct HomeSchool: Equatable, Hashable, Sendable {
    /// The id, as the site's check gives it back (a private school's upper-cased).
    let id: String

    /// The school for an id given as UTF-8 bytes; nil for none: no value, an empty one, bytes
    /// that are not UTF-8, or an id `parseSchoolId` refuses.
    public static func from(_ value: Data?) -> HomeSchool? {
        guard let bytes = value, let text = String(data: bytes, encoding: .utf8),
              let id = parseSchoolId(text) else {
            return nil
        }
        return HomeSchool(id: id)
    }
}
