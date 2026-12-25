import Foundation

// The address a live update carries (the card a person texts once, Screens/LiveCard.swift): the site's own link to
// the school (Files/SchoolLink.swift) and, after it, the mark of the card's form and the one school day it is about.
// The site opens the school from it and passes over the rest, so the text is of use on a phone without the app;
// the app's card in Messages reads the school and the day back from it.
//
// A tap on the card in Messages opens the school in the app: iOS lets a part in Messages open its own app and nothing
// else, no page of the web either. So there is an address of the app's own too (`inApp`), of the school alone, which
// project-widget.yml has iOS bring to the app. Any app may send one, so it is taken only where it is that very form
// around a school's id, and all it does is open the page of that school.
//
// A card on another phone is text someone sent. It is taken only where the address, made again here from the school
// and the day read out of it, is that very text: nothing else is opened, asked for or shown.
// tools/check-ios.mjs holds this file to these forms (rule core.card).

/// What follows the site's link: the form of the card, and the day.
private let cardMark = "&card=1&day="

/// The app's own address of a school's page, before the school's id.
private let appPage = "snowlight://school/"

/// A live update's address: one school, one school day.
public struct CardLink: Equatable, Hashable, Sendable {
    public let school: HomeSchool
    /// YYYY-MM-DD, on the school's clock.
    let day: String
    /// What the message carries, and what a Mac opens.
    public let address: URL

    /// What a tap on the card opens: the school's page in the app.
    public var inApp: URL? {
        return CardLink.page(of: school)
    }

    /// The same of any school: what a tap on a widget opens too.
    public static func page(of school: HomeSchool) -> URL? {
        return URL(string: appPage + school.id)
    }

    /// The school an address the app was opened with is of; nil for any other address.
    public static func school(opened address: URL) -> HomeSchool? {
        return school(opened: address.absoluteString)
    }

    static func school(opened text: String) -> HomeSchool? {
        guard text.hasPrefix(appPage), let id = parseSchoolId(String(text.dropFirst(appPage.count))), appPage + id == text else {
            return nil
        }
        return HomeSchool(id: id)
    }

    init?(school: HomeSchool, day: String) {
        guard let link = SchoolLink(school: school.id), (try? parseLocalDate(day)) != nil, let address = URL(string: link.text + cardMark + day) else {
            return nil
        }
        self.school = school
        self.day = day
        self.address = address
    }

    /// The card a message's address is of; nil for any other address.
    public init?(message address: URL) {
        self.init(sent: address.absoluteString)
    }

    init?(sent text: String) {
        guard let mark = text.range(of: cardMark), let start = text[..<mark.lowerBound].lastIndex(of: "=") else {
            return nil
        }
        let id = String(text[text.index(after: start)..<mark.lowerBound])
        guard let link = CardLink(school: HomeSchool(id: id), day: String(text[mark.upperBound...])), link.address.absoluteString == text else {
            return nil
        }
        self = link
    }
}
