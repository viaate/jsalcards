import Foundation

// What a live update last said (Screens/LiveCard.swift), kept by the card's own part of the app, on this phone alone.
//
// Messages makes a card's view each time its chat is opened and takes it down when it is left, so without this
// every opening would begin with nothing, a phone with no connection would show nothing at all, and a card whose
// day is over, which reads no file any more, would have forgotten how it ended. It is one word of the files (a
// chance, a posted status, that nothing was on file) with when its file was made, the school's name and its clock,
// by the card's school and day. It is always told with that time, never as if it were new.
//
// The keys and the form kept live here and nowhere else (as State/ChosenSchools.swift's do), and anything kept that
// this build does not know is left out.

/// What the files say of one day of a school.
struct CardWord: Equatable, Sendable {
    enum Kind: Equatable, Sendable {
        /// The chance of no school, 0 to 1.
        case chance(Double)
        /// The day's posted row.
        case posted(StatusRow)
        /// No closing or delay is on file, and there is no chance.
        case nothing
        /// The chance for the day is not made yet.
        case waiting
    }

    let kind: Kind
    /// When the file that says it was made, as whole milliseconds.
    let made: Int64
}

/// A word with whose it is.
public struct CardMemory: Equatable, Sendable {
    let word: CardWord
    let name: String?
    let campus: String?
    /// The school's clock, a name the app's zone check accepts; nil where it was not known.
    let zone: String?

    /// The key of the settings store the cards are kept under.
    static let storeKey = "cards"
    /// The most cards kept: those of the latest days.
    static let most = 50

    /// What a card last said on this phone; nil for nothing kept, or nothing this build can read.
    public static func kept(of link: CardLink, in store: UserDefaults) -> CardMemory? {
        guard let cards = store.dictionary(forKey: storeKey), let entry = cards[key(link)] as? [String: Any] else {
            return nil
        }
        return CardMemory(entry)
    }

    /// Keeps it, and only the cards of the latest days with it.
    public func keep(of link: CardLink, in store: UserDefaults) {
        var cards = store.dictionary(forKey: CardMemory.storeKey) ?? [:]
        cards[CardMemory.key(link)] = entry
        // A key begins with its day, so the latest come last.
        for old in cards.keys.sorted().dropLast(CardMemory.most) {
            cards.removeValue(forKey: old)
        }
        store.set(cards, forKey: CardMemory.storeKey)
    }

    private static func key(_ link: CardLink) -> String {
        return link.day + " " + link.school.id
    }

    private var entry: [String: Any] {
        var kept: [String: Any] = ["made": Int(word.made)]
        kept["name"] = name
        kept["campus"] = campus
        kept["zone"] = zone
        switch word.kind {
        case .chance(let value):
            kept["chance"] = value
        case .nothing:
            kept["nothing"] = true
        case .waiting:
            kept["waiting"] = true
        case .posted(let row):
            kept["status"] = row.status.rawValue
            kept["posted"] = row.announcedAt.map { Int($0) }
            kept["shift"] = row.shiftMinutes
            kept["clock"] = row.clockMinute
        }
        return kept
    }

    private init?(_ kept: [String: Any]) {
        guard let made = kept["made"] as? Int else {
            return nil
        }
        let kind: CardWord.Kind
        if let value = kept["status"] as? Int {
            guard let status = ClosingStatus(rawValue: value) else {
                return nil
            }
            kind = CardWord.Kind.posted(StatusRow(
                status: status, reason: nil, announcedAt: (kept["posted"] as? Int).map { Int64($0) }, shiftMinutes: kept["shift"] as? Int,
                clockMinute: kept["clock"] as? Int, manual: false, details: []
            ))
        } else if let value = kept["chance"] as? Double {
            guard value >= 0, value <= 1 else {
                return nil
            }
            kind = CardWord.Kind.chance(value)
        } else if kept["nothing"] != nil {
            kind = CardWord.Kind.nothing
        } else if kept["waiting"] != nil {
            kind = CardWord.Kind.waiting
        } else {
            return nil
        }
        word = CardWord(kind: kind, made: Int64(made))
        name = kept["name"] as? String
        campus = kept["campus"] as? String
        zone = (kept["zone"] as? String).flatMap { isTimeZone($0) ? $0 : nil }
    }

    init(word: CardWord, name: String?, campus: String?, zone: String?) {
        self.word = word
        self.name = name
        self.campus = campus
        self.zone = zone
    }
}
