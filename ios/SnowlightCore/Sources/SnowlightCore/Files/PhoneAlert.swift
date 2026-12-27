// An alert as the server's sender made it (docs/notify.md, "iPhones"), read for the two things the app does with one: a tap opens
// its school, and the school's own picture is put beside it. Its words are iOS's to show and are not read.

import Foundation

public struct PhoneAlert: Equatable, Sendable {
    public let school: HomeSchool

    /// The alert's whole body as JSON; nil for one of another form, as the phone's own notice.
    public init?(_ body: Data) {
        guard let fields = JSONValue.read(body)?.fields, fields["v"]?.numeric == 1, let id = fields["school"]?.text,
              let school = HomeSchool.from(Data(id.utf8)) else {
            return nil
        }
        self.school = school
    }
}
