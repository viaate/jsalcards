// The words of a live update (Screens/LiveCard.swift, Screens/LiveText.swift): the app's own and the site's, joined.
//
// Not public: no code outside SnowlightCore can name this table.

enum CardLines {
    /// "41% at 5:02 PM": a number is never told alone where it may be an old one. On the viewer's clock, its day too
    /// when that is another; nil where the clock cannot tell it.
    static func at(_ said: ShownText, _ made: Int64, zone: String, now: Int64) -> ShownText? {
        // A clock that is the viewer's own needs no name beside it.
        guard let when = try? ShareLines.clockSaid(made, school: zone, viewer: zone, now: now) else {
            return nil
        }
        return ShownText([said.drawnString, AppWords.at.drawnString, when].joined(separator: " "))
    }

    /// The school as a card names it: "Maple Street School · North Campus".
    static func whole(_ name: ShownText, campus: ShownText?) -> ShownText {
        return SiteFormat.dotted([name] + [campus].compactMap { $0 }) ?? name
    }

    /// The same of what is kept on the phone; nil for a name not known.
    static func whole(_ memory: CardMemory?) -> ShownText? {
        return memory?.name.flatMap { PickLines.kept($0) }.map { whole($0, campus: memory?.campus.flatMap { PickLines.kept($0) }) }
    }

    /// What is true of a day, for somebody with no more than these words: "41% chance of no school Tuesday"; the site's own
    /// form for a status of a dated day, "Delayed start Tue, Jan 12", which holds no hour a start could be read from; and
    /// "No closing or delay on file · Tue, Jan 12", also where a chance is still to come.
    static func said(_ kind: CardWord.Kind, on day: String) -> ShownText {
        switch kind {
        case .chance(let value):
            guard let number = try? SiteFormat.chanceNumber(value), let meaning = try? SiteFormat.chanceOn(day) else {
                return AppWords.nothingPosted
            }
            return chance(number, AppWords.percent, meaning)
        case .posted(let row):
            let status = SiteWords.statusLine(row.status).on
            return (try? SiteFormat.day(day)).map { ShownText(status.drawnString + " " + $0.drawnString) } ?? status
        case .nothing, .waiting:
            return SiteFormat.dotted([AppWords.nothingPosted] + [try? SiteFormat.day(day)].compactMap { $0 }) ?? AppWords.nothingPosted
        }
    }

    /// When a text to somebody else is of, on the school's clock, named where the sender's reads otherwise: "As of 5:02 PM", or
    /// "Posted 5:42 AM" for a status that says when.
    static func when(_ made: Int64, posted: Int64?, school: String?, viewer: String?, now: Int64) -> ShownText? {
        if let at = posted {
            return (try? ShareLines.clockSaid(at, school: school, viewer: viewer, now: now)).map { ShownText(SiteWords.detailPosted.drawnString + " " + $0) }
        }
        return (try? ShareLines.asOf(made, school: school, viewer: viewer, now: now)).map { ShownText($0) }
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

    /// "Maple Street School: 41% chance of no school Tuesday".
    static func titled(_ school: ShownText?, _ said: ShownText) -> ShownText {
        return ShownText([school?.drawnString, said.drawnString].compactMap { $0 }.joined(separator: ": "))
    }

    /// Parts as sentences, one after another: "As of 5:02 PM. Latest at snowlightmap.com"; `isClosed` for a stop after the
    /// last too.
    static func sentences(_ parts: [ShownText?], isClosed: Bool = false) -> ShownText {
        return ShownText(parts.compactMap { $0?.drawnString }.joined(separator: ". ") + (isClosed ? "." : ""))
    }

    // What a card's height is measured by (`CardTeller.tallest`): the day with the longest name, a name that takes
    // two lines, and a school and a clock, neither of which is drawn.

    static let longestDay = "2026-09-30"
    static let anotherDay = "2026-09-01"
    static let twoLines = ShownText("Snowlight\nSnowlight")
    static let anySchool = "000000000002"
    static let anyZone = "America/New_York"
}
