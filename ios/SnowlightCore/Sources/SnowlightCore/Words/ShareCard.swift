// The picture the share button hands over: what it says. It is the site's own share card
// (web/src/app/share-card.ts `cardModel`, copy-share.ts), line for line: the school, the panel's status lines with the
// day each is for, or the chance, the season's line, and when it was so. One thing is the app's: where the list gave the
// status a time, the card says "Posted 5:42 AM" in the place of "As of 6:55 AM", on the same clock and by the same rule.
// Words/ShareCardLayout.swift lays it out; the kit draws it (Share/CardPicture.swift).
//
// It is made on the phone, from what the page already shows: nothing is read or sent for it.
//
// Held to the site by the golden family share-card. Not public but for what the kit draws.

import Foundation

/// The two shapes a card is made in, as on the site: a story's 9:16, and a post's 4:5.
public enum ShareShape: CaseIterable, Sendable {
    case story
    case post
}

/// What a card says.
struct ShareCardModel: Equatable, Sendable {
    /// Which poster: a status's, or the chance's.
    enum Tone: String, Sendable {
        case closed
        case delayed
        case remote
        case earlyDismissal
        case open
        case chance
    }

    struct Line: Equatable, Sendable {
        let tone: Tone
        let headline: String
        /// "Tuesday, Jan 12"; nil where the headline names its own date.
        let day: String?
        let detail: String?
        let reason: String?
        let said: String?
    }

    struct Chance: Equatable, Sendable {
        /// "64%".
        let number: String
        let meaning: String
        let day: String
    }

    let name: String
    let campus: String?
    let place: String?
    let lines: [Line]
    let chance: Chance?
    let season: String?
    /// "As of 6:55 AM", or "Posted 5:42 AM".
    var asOf: String
    /// What the site's card says there, where this one says "Posted".
    var asOfTheSite: String?
    /// "snowlightmap.com".
    let host: String

    /// The line the card is about: the first that is not open; with none, and no chance, the open line. Nil on a chance's.
    var lead: Int? {
        return lines.firstIndex { $0.tone != .open } ?? (chance == nil && !lines.isEmpty ? 0 : nil)
    }
}

extension ShareCardModel {
    /// The card of a school's page as it shows now, or nil where it says nothing of the school's day. `isOpen`: the school
    /// said itself that it is open today, which is then the card's first line, as on the site.
    init?(_ input: MySchoolInput, name: (name: ShownText, campus: ShownText?)?, lines: [SchoolStatusLine], chance: ChanceHeadline?, isOpen: Bool) {
        guard let school = name else {
            return nil
        }
        var said: [Line] = []
        var made: [Int64] = []
        if !lines.isEmpty || isOpen {
            guard let closings = input.closings else {
                return nil
            }
            made.append(closings.generatedAtMs)
        }
        if isOpen, let today = schoolToday(input.now, input.schoolZone) {
            said.append(Line(tone: .open, headline: SiteWords.openToday.drawnString, day: try? ShareLines.cardDay(today), detail: nil, reason: nil, said: nil))
        }
        for line in lines {
            said.append(Line(
                tone: Tone(line.tone), headline: line.headline.drawnString, day: line.dated ? nil : line.day.flatMap { try? ShareLines.cardDay($0) },
                detail: line.detail?.drawnString, reason: line.reason?.drawnString, said: line.said?.drawnString
            ))
        }
        var next: Chance?
        if let headline = chance {
            guard let predictions = input.predictions, let day = try? ShareLines.cardDay(headline.day) else {
                return nil
            }
            made.append(predictions.generatedAtMs)
            next = Chance(number: CardWords.percent(headline.number.drawnString), meaning: headline.meaning.drawnString, day: day)
        }
        guard let oldest = made.min(), let stamp = try? ShareLines.asOf(oldest, school: input.schoolZone, viewer: input.viewerZone, now: input.now) else {
            return nil
        }
        self.init(
            name: school.name.drawnString, campus: school.campus?.drawnString, place: ShareCardModel.place(input.record), lines: said, chance: next,
            season: (try? SchoolLines.seasonLine(input.season, record: input.record, now: input.now))?.drawnString, asOf: stamp, host: CardWords.host
        )
        // The card is about its first status: when the list gave it says more than when the file was made.
        if let at = lines.first?.announcedAt, let posted = try? CardWords.posted(at, school: input.schoolZone, viewer: input.viewerZone, now: input.now) {
            asOfTheSite = asOf
            asOf = posted
        }
    }

    /// "Sampleton, IN · Sample County" (school.ts `place`).
    private static func place(_ record: SchoolRecord) -> String? {
        let parts = [SchoolLines.town(record)?.drawnString, record.county].compactMap { $0 }
        return parts.isEmpty ? nil : parts.joined(separator: SiteFormat.dot)
    }
}

extension ShareCardModel.Tone {
    init(_ status: ClosingStatus) {
        switch status {
        case .closed:
            self = .closed
        case .delayed:
            self = .delayed
        case .remote:
            self = .remote
        case .earlyDismissal:
            self = .earlyDismissal
        }
    }
}

/// The site's words for a card (copy-share.ts), each a joining of what is said already.
enum CardWords {
    /// `shareCopy.cut`: after a line cut to its room.
    static let cut = "…"
    static let host = "snowlightmap.com"

    static func percent(_ number: String) -> String {
        return "\(number)%"
    }

    /// "Closed tomorrow too · Tuesday, Jan 13" (`secondDay`).
    static func secondDay(_ headline: String, same: Bool, day: String?) -> String {
        let said = same ? "\(headline) too" : headline
        return day.map { said + SiteFormat.dot + $0 } ?? said
    }

    static func chanceLine(_ chance: ShareCardModel.Chance) -> String {
        return chance.number + SiteFormat.dot + chance.meaning
    }

    /// "2-hour delay", then "Starts at 10:00 AM" (`facts`).
    static func facts(_ detail: String) -> [String] {
        return detail.components(separatedBy: SiteFormat.dot)
    }

    /// The school's plain details as its sentences (`sentences`).
    static func sentences(_ said: String) -> [String] {
        var out: [String] = []
        var words: [String] = []
        for word in said.components(separatedBy: " ") {
            words.append(word)
            if word.hasSuffix(".") {
                out.append(words.joined(separator: " "))
                words = []
            }
        }
        if !words.isEmpty {
            out.append(words.joined(separator: " "))
        }
        return out
    }

    /// "Ice · Buses run snow routes. No breakfast." (`paragraph`).
    static func paragraph(_ reason: String?, _ said: [String]) -> String {
        let words = said.joined(separator: " ")
        return reason.map { $0 + SiteFormat.dot + words } ?? words
    }

    /// "Posted 5:42 AM": when the list gave the status, on the clock and in the form of the card's "As of".
    static func posted(_ at: Int64, school: String?, viewer: String?, now: Int64) throws -> String {
        return "Posted " + (try ShareLines.clockSaid(at, school: school, viewer: viewer, now: now))
    }
}
