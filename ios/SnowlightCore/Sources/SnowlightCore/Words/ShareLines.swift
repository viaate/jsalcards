// What the share button says of a school, and the school's phone and address.
//
// The message is the text of the site's own share card, whole (web/src/copy-share.ts `alt`, made from the
// panel's lines by web/src/app/share-card.ts `cardModel`): "Synthetic Middle School B: Closed today ·
// Tuesday, Jan 12. As of 6:50 AM ET." It names the day each line is for and when the files it comes from
// were made, by the older of the two, so a message read tomorrow is not wrong; and the site's link to the
// school follows it. Where the site offers no card (nothing said of the school's day: app/share-offer.ts),
// or where the phone's clock and the school's are both unknown here, the link goes alone.
//
// The facts are two of those under the site's panel (app/school.ts `factsOf`): the address as the site
// cases it, and the phone in the site's own form. All of it is held to the site by the golden family
// school-share.
//
// Beside the message goes a picture of the same (Words/ShareCard.swift).
//
// Not public: no code outside SnowlightCore can name this table.

/// What the share button hands to the app a person picks: the site's own share card's text with its "As
/// of", then the site's link to the school. The page draws none of it, so it holds no `ShownText` for the
/// page's words to be read off (`shownTexts`): it makes them when the button asks.
public struct SchoolShare: Equatable, Sendable {
    private let name: String?
    private let message: String
    /// The picture that goes with it (Words/ShareCard.swift); nil where the site offers no card.
    let card: ShareCardModel?

    fileprivate init(name: String?, message: String, card: ShareCardModel?) {
        self.name = name
        self.message = message
        self.card = card
    }

    /// Whether there is a picture to share: else the link goes alone.
    public var hasCard: Bool {
        return card != nil
    }

    /// "Share", what VoiceOver says of the button.
    public static var button: ShownText {
        return SiteWords.share
    }

    /// The school's name: the subject of a mail; nil where the record has none.
    public var title: ShownText? {
        return name.map { ShownText($0) }
    }

    /// The message and the link, one text; the link alone where the site offers no card.
    public var text: ShownText {
        return ShownText(message)
    }
}

enum ShareLines {
    /// What the share button hands over, for a school whose page is shown; nil for an id the site's check
    /// refuses. `lines` are the site's status lines and `chance` its chance section's headline, as the
    /// page has them.
    static func share(_ input: MySchoolInput, lines: [SchoolStatusLine], chance: ChanceHeadline?, isOpen: Bool = false) -> SchoolShare? {
        guard let link = SchoolLink(school: input.record.id) else {
            return nil
        }
        let name = SchoolLines.schoolName(input.record)
        let said = message(input, name: name, lines: lines, chance: chance)
        let card = ShareCardModel(input, name: name, lines: lines, chance: chance, isOpen: isOpen)
        let text = said.map { "\($0) \(link.text)" } ?? link.text
        return SchoolShare(name: name?.name.drawnString, message: text, card: card)
    }

    /// The card's text, or nil where the site offers no card.
    static func message(_ input: MySchoolInput, name: (name: ShownText, campus: ShownText?)?, lines: [SchoolStatusLine], chance: ChanceHeadline?) -> String? {
        guard let school = name, !lines.isEmpty || chance != nil else {
            return nil
        }
        // A card is as current as its oldest line.
        var made: [Int64] = []
        if !lines.isEmpty {
            guard let closings = input.closings else {
                return nil
            }
            made.append(closings.generatedAtMs)
        }
        if chance != nil {
            guard let predictions = input.predictions else {
                return nil
            }
            made.append(predictions.generatedAtMs)
        }
        guard let oldest = made.min(), let stamp = try? asOf(oldest, school: input.schoolZone, viewer: input.viewerZone, now: input.now) else {
            return nil
        }
        var parts: [String] = []
        for line in lines {
            // A later day's headline names its own date: not again after it.
            let day = line.dated ? nil : line.day.flatMap { try? cardDay($0) }
            let said: [String?] = [line.headline.drawnString, day, line.detail?.drawnString]
            parts.append(said.compactMap { $0 }.joined(separator: SiteFormat.dot))
        }
        if let headline = chance {
            guard let day = try? cardDay(headline.day) else {
                return nil
            }
            parts.append([headline.number.drawnString + "%", headline.meaning.drawnString, day].joined(separator: SiteFormat.dot))
        }
        parts.append(stamp)
        let who = [school.name.drawnString, school.campus?.drawnString].compactMap { $0 }.joined(separator: SiteFormat.dot)
        let sentences = parts.map { $0.hasSuffix(".") || $0.hasSuffix(":") ? $0 : $0 + "." }
        return "\(who): \(sentences.joined(separator: " "))"
    }

    /// "Tuesday, Jan 12" (copy-share.ts `cardDay`).
    static func cardDay(_ localDate: String) throws -> String {
        return "\(try SiteFormat.weekday(localDate).drawnString), \(try SiteFormat.monthDay(localDate).drawnString)"
    }

    /// "As of 6:55 AM", its day too when that is not today there, and the zone where the viewer's clock
    /// reads otherwise; by the viewer's clock, always named, where the school's cannot be read
    /// (copy-share.ts `asOf`). It throws where neither clock is known here, and for a clock with no name.
    static func asOf(_ at: Int64, school: String?, viewer: String?, now: Int64) throws -> String {
        return "As of " + (try clockSaid(at, school: school, viewer: viewer, now: now))
    }

    /// The same without its first words, "6:55 AM": what a live update says after its number (Words/CardLines.swift).
    static func clockSaid(_ at: Int64, school: String?, viewer: String?, now: Int64) throws -> String {
        let own = school.flatMap { isTimeZone($0) ? $0 : nil }
        guard let clock = own ?? viewer, let day = localDay(at, clock), let today = localDay(now, clock) else {
            throw SiteRefusal()
        }
        let when = try SiteFormat.time(at, zone: clock).drawnString
        let stamp = day == today ? when : "\(try SiteFormat.day(day).drawnString), \(when)"
        // With no viewer beside it, a clock is always named.
        let zone = try ChanceWords.zoneAfter(at, ChanceZones(school: clock, viewer: own == nil ? nil : viewer))
        return stamp + zone
    }

    // Phone and address ------------------------------------------------------------------

    /// The school's phone, then its address; empty where the directory gives neither.
    static func facts(_ record: SchoolRecord) -> [MySchoolModel.Fact] {
        var facts: [MySchoolModel.Fact] = []
        if let digits = record.phone, let call = SchoolCall(phone: digits), let said = try? SiteFormat.phone(digits) {
            facts.append(MySchoolModel.Fact(kind: MySchoolModel.FactKind.phone(call), title: SiteWords.detailPhone, lines: [said]))
        }
        let lines = address(record)
        if !lines.isEmpty {
            facts.append(MySchoolModel.Fact(kind: MySchoolModel.FactKind.address, title: SiteWords.detailAddress, lines: lines))
        }
        return facts
    }

    /// "12 Sample St", then "Sampleton, GA 00501" (`factsOf`).
    private static func address(_ record: SchoolRecord) -> [ShownText] {
        var lines: [ShownText] = []
        if let street = record.street {
            lines.append(ShownText(String(decoding: WrittenName.cased(Array(street.utf16)), as: UTF16.self)))
        }
        if let town = SchoolLines.town(record) {
            lines.append(record.zip.map { ShownText("\(town.drawnString) \($0)") } ?? town)
        }
        return lines
    }
}
