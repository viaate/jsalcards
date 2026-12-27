// Whether the person is 13 or older, which alerts and friends ask once and nothing else does.
//
// What is kept is that one word, yes or no, in the app's settings store. The month and the year someone picks are not
// kept, not sent and not logged: they are here for as long as the answer is worked out from them. Nothing is kept for an
// answer not known. A no stays: nobody is asked again to get another answer.

import Foundation

public enum AgeAnswer: Equatable, Hashable, Sendable {
    /// Not asked yet, or not answered.
    case unknown
    /// 13 or older.
    case old
    /// Under 13.
    case young

    /// The age asked about.
    public static let least: Int = 13

    /// What the range iOS hands over says (Apple's Declared Age Range): one that starts at 13 or later is a yes, one that
    /// ends by then a no, and any other says nothing.
    public init(from lower: Int?, to upper: Int?) {
        if let lowest = lower, lowest >= AgeAnswer.least {
            self = .old
        } else if let highest = upper, highest <= AgeAnswer.least {
            self = .young
        } else {
            self = .unknown
        }
    }

    /// From the month and the year someone was born in, on the phone's own day. The day of the month is not asked, so in
    /// the month of the 13th birthday the answer is still a no: it may not have come yet. Unknown for a month that is
    /// none, one still to come, and a zone not known.
    public init(month: Int, year: Int, at now: Int64, zone: Data) {
        guard month >= 1, month <= 12, let name = String(data: zone, encoding: .utf8), let today = schoolToday(now, name),
              let parts = localDateParts(today) else {
            self = .unknown
            return
        }
        let months = (Int(parts.year) - year) * 12 + Int(parts.month) - month
        guard months >= 0 else {
            self = .unknown
            return
        }
        self = months > AgeAnswer.least * 12 ? .old : .young
    }

    /// The key of the settings store it is kept under.
    static let storeKey = "age13"

    /// The answer kept in a settings store; anything this build does not know reads as unknown.
    public static func kept(in store: UserDefaults) -> AgeAnswer {
        switch store.string(forKey: AgeAnswer.storeKey) {
        case "yes":
            return .old
        case "no":
            return .young
        default:
            return .unknown
        }
    }

    /// Keeps this answer; one not known changes nothing.
    public func keep(in store: UserDefaults) {
        switch self {
        case .old:
            store.set("yes", forKey: AgeAnswer.storeKey)
        case .young:
            store.set("no", forKey: AgeAnswer.storeKey)
        case .unknown:
            break
        }
    }
}
