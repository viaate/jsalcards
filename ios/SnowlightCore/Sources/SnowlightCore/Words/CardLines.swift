// The words of a live update (Screens/LiveCard.swift, Screens/LiveText.swift): the app's own and the site's, joined.
//
// Not public: no code outside SnowlightCore can name this table.

enum CardLines {
    /// "41% at 5:02 PM": a number is never told alone where it may be an old one. On the viewer's clock, its day too
    /// when that is another; nil where the clock cannot tell it.
    static func at(_ said: ShownText, _ made: Int64, zone: String, now: Int64) -> ShownText? {
        return at(said, made, school: nil, viewer: zone, now: now, named: false)
    }

    /// The same in a text to somebody else: on the school's clock, named where the sender's reads otherwise.
    static func sent(_ said: ShownText, _ made: Int64, school: String?, viewer: String?, now: Int64) -> ShownText? {
        return at(said, made, school: school, viewer: viewer, now: now, named: true)
    }

    /// "Updated 5:02 PM", the same way.
    static func sentUpdated(_ made: Int64, school: String?, viewer: String?, now: Int64) -> ShownText? {
        return (try? ShareLines.clockSaid(made, school: school, viewer: viewer, now: now)).map { ShownText(SiteWords.liveUpdated.drawnString + " " + $0) }
    }

    private static func at(_ said: ShownText, _ made: Int64, school: String?, viewer: String?, now: Int64, named: Bool) -> ShownText? {
        // A clock that is the viewer's own needs no name beside it.
        guard let when = try? ShareLines.clockSaid(made, school: named ? school : viewer, viewer: viewer, now: now) else {
            return nil
        }
        return ShownText([said.drawnString, AppWords.at.drawnString, when].joined(separator: " "))
    }

    /// "41% chance of no school Tuesday", for VoiceOver, which reads the sign as "percent".
    static func chance(_ number: ShownText, _ percent: ShownText, _ meaning: ShownText) -> ShownText {
        let words = meaning.drawnString
        return ShownText(number.drawnString + percent.drawnString + " " + words.prefix(1).lowercased() + words.dropFirst())
    }

    /// "Snowlight. Maple Street School. 41% chance of no school Tuesday.": the card's parts after the app's name, a
    /// sentence each.
    static func spoken(_ parts: [ShownText]) -> ShownText {
        let sentences = ([SiteWords.appName] + parts).map { $0.drawnString.hasSuffix(".") ? $0.drawnString : $0.drawnString + "." }
        return ShownText(sentences.joined(separator: " "))
    }

    /// "Maple Street School: 41% at 5:02 PM", in the list of chats and in a notification.
    static func summary(_ school: ShownText?, _ line: ShownText) -> ShownText {
        return ShownText([school?.drawnString, line.drawnString].compactMap { $0 }.joined(separator: ": "))
    }
}
