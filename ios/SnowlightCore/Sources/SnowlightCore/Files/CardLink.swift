import Foundation

// The address a live update carries (the card a person texts once, Screens/LiveCard.swift): the site's own link to
// the school (Files/SchoolLink.swift) and, after it, the mark of the card's form and the one school day it is about.
// The site opens the school from it and passes over the rest, so the text is of use on a phone without the app;
// the app's card in Messages reads the school and the day back from it.
//
// A card on another phone is text someone sent. It is taken only where the address, made again here from the school
// and the day read out of it, is that very text: nothing else is opened, asked for or shown.
// tools/check-ios.mjs holds this file to these forms (rule core.card).

/// What follows the site's link: the form of the card, and the day.
private let cardMark = "&card=1&day="

/// A live update's address: one school, one school day.
public struct CardLink: Equatable, Hashable, Sendable {
    public let school: HomeSchool
    /// YYYY-MM-DD, on the school's clock.
    let day: String
    /// What the message carries, and what a tap opens where the app is not.
    public let address: URL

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
        let text = address.absoluteString
        guard let mark = text.range(of: cardMark), let start = text[..<mark.lowerBound].lastIndex(of: Character(equals)) else {
            return nil
        }
        let id = String(text[text.index(after: start)..<mark.lowerBound])
        guard let link = CardLink(school: HomeSchool(id: id), day: String(text[mark.upperBound...])), link.address.absoluteString == text else {
            return nil
        }
        self = link
    }
}

/// What stands before the id in the site's link.
private let equals = "="
