import Foundation

// The two addresses a person may take out of a school's page (lead R39): the site's own link to the
// school, which the share button hands to whatever app they choose, and the telephone call to the school,
// which the phone asks about before it makes it. The app opens neither by itself and reads nothing from
// either: it is iOS that shares and calls, once a person has tapped.
//
// Each is made in one form: the link from an id the site's own check takes (State/SchoolID.swift), as the
// site writes it (web/src/state/url.ts `shareHref`), and the call from ten digits and nothing else, as the
// site's phone link (web/src/app/school.ts `factsOf`: `tel:+1` and the digits). Anything else gives no
// address. tools/check-ios.mjs holds this file to these forms (rule core.link).

/// The site's page, opened at a school.
private let schoolPage = "https://snowlightmap.com/?school="

/// A call to a number of the United States.
private let schoolCall = "tel:+1"

/// The site's link to a school. It is only ever text: no code makes a URL of it, so nothing reads it.
struct SchoolLink: Equatable, Sendable {
    let text: String

    init?(school id: String) {
        guard isSchoolId(id) else {
            return nil
        }
        text = schoolPage + id
    }
}

/// The call to a school's telephone.
public struct SchoolCall: Equatable, Hashable, Sendable {
    /// What iOS is asked to open.
    public let address: URL

    init?(phone digits: String) {
        guard isTenDigits(digits), let address = URL(string: schoolCall + digits) else {
            return nil
        }
        self.address = address
    }
}

/// `^\d{10}$`: ten digits, 0 to 9 (copy-format.ts `phone`).
func isTenDigits(_ text: String) -> Bool {
    let units = Array(text.utf16)
    return units.count == 10 && units.allSatisfy { $0 >= 0x30 && $0 <= 0x39 }
}
