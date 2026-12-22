import Foundation

// The rules of the copies the phone keeps (lead ruling R39, which lifts LR-7), every one a function
// here and nowhere else, each with its own test (KeptRulesTests). A wrong status on a school morning is
// the worst fault this app can have, and a copy is the one thing it holds that nobody has just said.
//
//   1. A school's record is shown at once, whatever its age: a name says nothing of a day. One had for a
//      week, or by a clock since set back, is read again all the same (`renews`), as the site's worker lets
//      its directory go after a week (web/src/pwa/config.ts `CACHE_LIMITS`).
//   2. A school taken off the list takes its record with it (`leftOver`).
//
// Held to nothing but what it is told: no clock is read here, no file touched.

enum KeptRules {
    /// How long the phone may take to read a copy before the network is asked without it.
    static let openWait: Int64 = 2_000
    /// How long a record is had before it is read again.
    static let recordAge: Int64 = 7 * dayMs

    /// Whether a record kept since `held` is to be read again (rule 1).
    static func renews(held: Int64, now: Int64) -> Bool {
        return now - held >= recordAge || held > now
    }

    /// The copies on the phone that are of a school no longer saved (rule 2).
    static func leftOver(_ onPhone: [KeptItem], saved: [HomeSchool]) -> [KeptItem] {
        return onPhone.filter { item in
            if case .record(let school) = item {
                return !saved.contains(school)
            }
            return false
        }
    }
}

/// The copies on the phone to delete, now that these schools are saved.
public func keptLeftOver(_ onPhone: [KeptItem], saved: [HomeSchool]) -> [KeptItem] {
    return KeptRules.leftOver(onPhone, saved: saved)
}
