import Foundation

// The two addresses a group of friends brings into the app's hands: the invitation a person sends (the site's page /join/,
// which reads what follows the "#" on the friend's own phone and sends it nowhere), and the mail a person writes to us to
// report somebody. Neither is opened or sent by itself: the one goes to iOS's share sheet as text, the other is a mail that
// iOS opens and the person sends.
//
// tools/check-ios.mjs holds this file to these forms (rule core.card).

/// The site's page of an invitation, before the code.
private let invitePage = "https://snowlightmap.com/join/#"

/// Where a mail to us goes, as the site's support page has it (web/src/copy-legal.ts), and what stands before the server's
/// name for somebody in a group.
let reportAddress = "hello@snowlightmap.com"
private let reportMail = "mailto:" + reportAddress + "?subject=Report%20a%20friend&body=Code%3A%20"

/// The invitation to a group, as text: the group's code, a dot and the school it calls.
struct InviteLink: Equatable, Sendable {
    let text: String

    init?(code: String, school id: String) {
        guard isGroupCode(code), isSchoolId(id) else {
            return nil
        }
        text = invitePage + code + "." + id
    }
}

/// A mail that reports somebody by the code the server has for them, and by nothing else.
public struct FriendReport: Equatable, Sendable {
    /// What iOS is asked to open.
    public let address: URL

    init?(ref: String) {
        guard isFriendRef(ref), let address = URL(string: reportMail + ref) else {
            return nil
        }
        self.address = address
    }
}
