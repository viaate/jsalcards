// The storm card on the Lock Screen, as the server's sender writes it (docs/notify.md, "iPhones"): which school and day it is
// of, and what changes while it is there. iOS reads both by these very names out of what Apple hands it (SnowlightKit's
// Alerts/StormCards.swift makes it a Live Activity), so a name here is a name there. Times are whole seconds since 1970.

import Foundation

public struct StormMorning: Codable, Hashable, Sendable {
    let school: String
    let name: String
    /// YYYY-MM-DD, on the school's clock.
    let day: String
    let zone: String

    /// What changes. Anything the sender does not know is null.
    public struct ContentState: Codable, Hashable, Sendable {
        let v: Int
        /// When it was so.
        let at: Int64
        /// The chance in percent, the evening before, at midnight and now.
        let evening: Int?
        let midnight: Int?
        let now: Int?
        /// How many districts nearby have posted.
        let near: Int?
        /// What the school said: closed, remote, delayed, early_dismissal, open, or none for nothing by 7:30.
        let call: String?
        let posted: Int64?
        /// How much later, in minutes, and at which minute of the day.
        let shift: Int?
        let clock: Int?
        /// The schools that say something else than most of their district.
        let others: [Other]
    }

    public struct Other: Codable, Hashable, Sendable {
        let s: String
        let call: String?
        let posted: Int64?
        let shift: Int?
        let clock: Int?
    }

    /// The page a tap opens.
    public var page: URL? {
        return HomeSchool.from(Data(school.utf8)).flatMap { CardLink.page(of: $0) }
    }

    /// One card on the phone, as iOS lists them.
    public struct Shown: Equatable, Sendable {
        let card: StormMorning
        let at: Int64
        let isThere: Bool

        public init(_ card: StormMorning, _ state: ContentState, isThere: Bool) {
            self.card = card
            at = state.at
            self.isThere = isThere
        }
    }

    /// Which of them are to go, by their places in the list: all, where cards are off; else each but the newest of a school and
    /// a day, since the sender now and then starts a second.
    public static func extra(_ cards: [Shown], isOn: Bool) -> [Int] {
        var newest: [String: Int] = [:]
        for (at, one) in cards.enumerated() where one.isThere && isOn {
            let key = one.card.school + " " + one.card.day
            if let other = newest[key], cards[other].at > one.at {
                continue
            }
            newest[key] = at
        }
        return cards.indices.filter { cards[$0].isThere && !newest.values.contains($0) }
    }
}
