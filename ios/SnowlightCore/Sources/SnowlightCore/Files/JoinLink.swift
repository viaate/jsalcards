import Foundation

// The address a friend's invitation opens the app with: "snowlight://join/", the code of the group, a dot and the school
// the group calls. The invitation itself is a page of the site, https://snowlightmap.com/join/#<the same>, whose button
// opens this. Any app may send one, so it is taken only where it is that very form, and all it does is ask the person
// whether to join: nothing is sent before a tap.
//
// tools/check-ios.mjs holds this file to these forms (rule core.card).

/// The app's own address of an invitation, before the code.
private let joinPage = "snowlight://join/"

/// An invitation to a group of friends.
public struct JoinLink: Equatable, Hashable, Sendable {
    /// The group's code, which the server gave the friend.
    let code: String
    /// The school the group calls, which stays on the phones.
    public let school: HomeSchool

    /// The invitation an address the app was opened with is; nil for any other address.
    public init?(opened address: URL) {
        self.init(opened: address.absoluteString)
    }

    init?(opened text: String) {
        guard text.hasPrefix(joinPage) else {
            return nil
        }
        let parts = text.dropFirst(joinPage.count).split(separator: ".", omittingEmptySubsequences: false).map { String($0) }
        guard parts.count == 2, isGroupCode(parts[0]), let id = parseSchoolId(parts[1]), id == parts[1] else {
            return nil
        }
        code = parts[0]
        school = HomeSchool(id: id)
    }
}

/// `^[2-9BCDFGHJKMNPQRSTVWXYZ]{12}$` (api/src/friends.ts `CODE`).
func isGroupCode(_ text: String) -> Bool {
    let letters = Array("23456789BCDFGHJKMNPQRSTVWXYZ".utf8)
    let bytes = Array(text.utf8)
    return bytes.count == 12 && bytes.allSatisfy { letters.contains($0) }
}
