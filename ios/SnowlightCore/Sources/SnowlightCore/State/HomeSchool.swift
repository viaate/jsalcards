import Foundation

// The school My School shows, as the app is built with it (route-to-phone LR-17, LR-6): its
// id, the site's own check of an id (`parseSchoolId`, State/SchoolID.swift) taking it or not.
//
// With no school (no value, an empty one, or one the check refuses) My School is M0a's plain
// tab and the app reads no live file at all: no request leaves the phone (LR-17). Every CI
// build has no value, so every ordinary launch there is that plain tab. The value reaches the
// app from step 10 (the owner's git-ignored School.xcconfig, through the app's Info), read
// there as bytes; until then nothing hands this one, and the kit makes no read of its own
// (README rule 5: nothing calls the live fetcher before step 11).

/// The school My School shows: an id the site's check takes.
public struct HomeSchool: Equatable, Sendable {
    /// The id, as the site's check gives it back (a private school's upper-cased).
    let id: String

    /// The school for the value the app is built with, as UTF-8 bytes; nil for none: no
    /// value, an empty one, bytes that are not UTF-8, or an id `parseSchoolId` refuses. With
    /// nil, My School is the plain tab and nothing is read.
    public static func from(_ value: Data?) -> HomeSchool? {
        guard let bytes = value, let text = String(data: bytes, encoding: .utf8),
              let id = parseSchoolId(text) else {
            return nil
        }
        return HomeSchool(id: id)
    }
}
