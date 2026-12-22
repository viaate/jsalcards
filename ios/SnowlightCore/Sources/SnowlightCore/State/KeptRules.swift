import Foundation

// The rules of the copies the phone keeps (lead ruling R39, which lifts LR-7), every one a function
// here and nowhere else, each with its own test (KeptRulesTests). A wrong status on a school morning is
// the worst fault this app can have, and a copy is the one thing it holds that nobody has just said.
//
//   1. A school's record is shown at once, whatever its age: a name says nothing of a day. One had for a
//      week, or by a clock since set back, is read again all the same (`renews`), as the site's worker lets
//      its directory go after a week (web/src/pwa/config.ts `CACHE_LIMITS`).
//   2. A school taken off the list takes its record with it (`leftOver`).
//   3. No status is told from a copy until this launch's first read of the closings file has ended, with an answer
//      or a failure, or has gone on for 4 s (`maySpeak`), as the site's worker gives its copy of that file only
//      when the network has not answered in that time (config.ts `LIVE_TIMEOUT_SECONDS`). A status that was
//      taken back is then not shown on every launch until the read lands. The 4 s are counted on the
//      clock that only moves forward, so a wall clock set ahead opens nothing.
//   4. A copy is never "Live" (`heldMs`): the page tells it with its age, "Updated 6:50 AM" or "Offline ·
//      Updated 6:50 AM", in the same frame, and where no age can be told nothing is.
//   5. A copy never says that nothing is posted (`mayLead`), which is stricter than the site: something may
//      have been posted since. The page says that the data cannot be reached, or waits.
//   6. A status is of its own day: nothing here says which, the page's own functions do (Days/, Screens/), so
//      yesterday's "Closed today" is gone at midnight.
//   7. A copy from later than now is as none (`isAhead`): the clock was set back since, or was ahead then, and
//      its day is not to be trusted.
//   8. Once the network answers for a file, its copy is the file held where it is still the newest, by the
//      rule of any file read, with the moment it was first had (`since`); else it is gone. So a newer closings
//      file with nothing in it clears everything, on the page and on the phone.
//
// Held to nothing but what it is told: no clock is read here, no file touched.

enum KeptRules {
    /// How long the phone may take to read a copy before the network is asked without it.
    static let openWait: Int64 = 2_000
    /// How long the first read of the closings file is waited for before a copy speaks (rule 3).
    static let wait: Int64 = 4_000
    /// How far from the phone's clock a copy's times may be ahead and still be of now: two clocks are never one.
    static let ahead: Int64 = liveLeadMs
    /// How long a record is had before it is read again.
    static let recordAge: Int64 = 7 * dayMs

    /// Whether a record kept since `held` is to be read again (rule 1).
    static func renews(held: Int64, now: Int64) -> Bool {
        return now - held >= recordAge || held > now
    }

    /// Whether copies may speak: the first read of the closings file has `ended`, or began 4 s ago (rule 3).
    static func maySpeak(ended: Bool, began: LiveMoment?, now: LiveMoment) -> Bool {
        return ended || began.map { now.monotonic - $0.monotonic >= wait } ?? false
    }

    /// How long the update line is told that a file was held: for one only the phone's copy, never so short
    /// that the line would call it live (rule 4).
    static func heldMs(_ held: Int64, isCopy: Bool) -> Int64 {
        return isCopy ? max(held, liveFreshMs + 1) : held
    }

    /// Whether a page told from a copy of the closings file may lead with this (rule 5). The other of today
    /// and tomorrow leads only once the chance's first read has ended too (`settled`), as on any page.
    static func mayLead(_ lead: MySchoolModel.Lead, settled: Bool) -> Bool {
        switch lead {
        case .posted, .chance:
            return true
        case .other:
            return settled
        case .nothing, .held, .loading, .cantReach:
            return false
        }
    }

    /// Whether a copy is from later than now (rule 7).
    static func isAhead(held: Int64, made: Int64?, now: Int64) -> Bool {
        return max(held, made ?? held) > now + ahead
    }

    /// When a copy was first had, on both clocks (rule 8): the clock that only moves forward was another one's
    /// then, so it is counted back from now.
    static func since(held: Int64, now: LiveMoment) -> LiveMoment {
        return LiveMoment(wall: held, monotonic: now.monotonic - max(0, now.wall - held))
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
