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
//      clock that only moves forward, and a read given up for its time says nothing here, so a wall clock set
//      ahead opens nothing.
//   4. A copy is never "Live" (`heldMs`): the page tells it with its age, "Updated 6:50 AM" or "Offline ·
//      Updated 6:50 AM", in the same frame, and where no age can be told nothing is. A saved school's row and a
//      card, which have no line for it, say it after what they tell.
//   5. A copy never says that nothing is posted (`mayLead`), which is stricter than the site: something may
//      have been posted since. The page says that the data cannot be reached, or waits. Under the first it says how
//      old the copy is, in the same words, which is when Snowlight last got through (`KeptPages.lastTime`); a row, a
//      card and Call it do not.
//   6. A status is of its own day: nothing here says which, the page's own functions do (Days/, Screens/), so
//      yesterday's "Closed today" is gone at midnight.
//   7. A copy from later than now is as none (`isAhead`): the clock was set back since, or was ahead then, and
//      its day is not to be trusted.
//   8. Once the network answers for a file, its copy is the file held where it is still the newest, by the
//      rule of any file read, with the moment it was first had (`since`); else it is gone. So a newer closings
//      file with nothing in it clears everything, on the page and on the phone. Beside a file, only a copy made
//      later than now is as none (rule 7): one first had later than now, by a clock since set back, is
//      still the newer of the two, and an older file from a host that lags does not take its place. Its
//      moment is then no later than now (`had`): a clock that was ahead says nothing of how old a chance is.
//      The same is done for a file this launch read, at each answer the network gives for it, so a clock put
//      right while the app stays open hides no chance for longer than until the next one.
//   9. No chance is told before rule 3 lets a copy speak, and none 90 minutes after its file was made (`isOver`,
//      the site's `PREDICTIONS_FRESH_MS`), by the wall clock and by the one that only moves forward: a clock set
//      back while the app runs makes no chance young again. One exception: set back to before the file was
//      had, and the network answering since, the clock cannot be told from one that was ahead (rule 8). Then what
//      the file was old when it was had no longer counts, and the 90 minutes are counted from there.
//  10. A chance from a copy is told only where it leads the page or stands beside a status from a copy: a
//      status just read is never made to look old for it (`mayLead`). The page's age is the closings
//      file's, as on every page, and not "Live" even where that file was just read (rule 4).
//  11. A copy's tag goes only to the root that gave it (`tagGoes`), and to it alone.
//  12. While the site's school directory changes, the newest closings file can be of the new directory and a school's
//      record still of the old one, for minutes, or for as long as the site cannot be reached. That file then says
//      nothing of the school, since its place in it is not known. The last file of the record's own directory goes on
//      telling what it has posted for the school, as a copy does: with its age and never "Live" (rule 4), of its own day
//      (rule 6), and only where it has something posted (`tellsPosted`); a school with nothing in it has its page as
//      if there were no such file. No chance leads for a day it has posted. Once the record of the new
//      directory is had, that directory's file alone counts, so a closing taken back meanwhile may stay until then.
//      Where the record is the first to be of the new directory, the closings file tells the same by the place the
//      school had in the old one, until a newer file comes (`LiveHold.lastClosings`).
//  13. For the same time the phone's copy of a live file that goes with the record stays (`staysOnPhone`), so that a
//      launch in between has two that go together. The file held is written once the record of its directory is had: it
//      is read once more then, and with no tag, since the word that nothing changed would bring nothing to write.
//
// All of it holds for every school the app tells a day of, the home school or another (State/KeptPages.swift;
// lead ruling R40).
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

    /// Whether copies may speak: the first read of the closings file has `ended` by itself, or began 4 s ago (rule 3).
    static func maySpeak(ended: Bool, began: LiveMoment?, now: LiveMoment) -> Bool {
        return ended || began.map { now.monotonic - $0.monotonic >= wait } ?? false
    }

    /// How long the update line is told that a file was held: for one only the phone's copy, never so short
    /// that the line would call it live (rule 4).
    static func heldMs(_ held: Int64, isCopy: Bool) -> Int64 {
        return isCopy ? max(held, liveFreshMs + 1) : held
    }

    /// Whether a page told from copies may lead with this (rule 5). The other of today and tomorrow leads only
    /// once the chance's first read has ended too (`settled`), as on any page; and where the closings file is no
    /// copy (`closings`), the predictions file being one, only the chance does (rule 10).
    static func mayLead(_ lead: MySchoolModel.Lead, settled: Bool, closings: Bool) -> Bool {
        switch lead {
        case .chance:
            return true
        case .posted:
            return closings
        case .other:
            return closings && settled
        case .nothing, .held, .loading, .cantReach:
            return false
        }
    }

    /// Whether a page has something posted for the school (rule 12): a status that leads, or beside the chance of
    /// another day.
    static func tellsPosted(_ page: MySchoolModel) -> Bool {
        switch page.lead {
        case .posted, .other:
            return true
        case .chance:
            return !page.bands.isEmpty
        case .nothing, .held, .loading, .cantReach:
            return false
        }
    }

    /// Whether the phone's copy of a live file stays as a newer file is read (rule 13): the copy is of the directory of
    /// the record had, and the newer file is not.
    static func staysOnPhone(_ copy: DirectoryStamp?, record: DirectoryStamp?, newer: DirectoryStamp) -> Bool {
        guard let kept = copy, let had = record else {
            return false
        }
        return sameStamp(kept, had) && !sameStamp(newer, had)
    }

    /// Whether a copy is from later than now (rule 7).
    static func isAhead(held: Int64, made: Int64?, now: Int64) -> Bool {
        return untilNow(held: held, made: made, now: now) > 0
    }

    /// How long until the phone's clock has come up to a copy from later than now; 0 for any other.
    static func untilNow(held: Int64, made: Int64?, now: Int64) -> Int64 {
        return max(0, max(held, made ?? held) - ahead - now)
    }

    /// When a copy was first had, on both clocks (rule 8): the clock that only moves forward was another one's
    /// then, so it is counted back from now.
    static func since(held: Int64, now: LiveMoment) -> LiveMoment {
        return LiveMoment(wall: held, monotonic: now.monotonic - max(0, now.wall - held))
    }

    /// The moment the file held was first had (rule 8): none is had later than now, and one a clock ahead said so
    /// of would have rule 9 count that lead as the chance's age. It was then had as long ago as the clock that only
    /// moves forward says, and the wall clock's time for it is counted back from now.
    static func had(_ since: LiveMoment, now: LiveMoment) -> LiveMoment {
        guard since.wall > now.wall else {
            return since
        }
        return LiveMoment(wall: now.wall - max(0, now.monotonic - since.monotonic), monotonic: since.monotonic)
    }

    /// How long until a predictions file's chance is over (rule 9), 0 for one that is: `made` by its own
    /// stamp, and held since `since`.
    static func untilOver(made: Int64, since: LiveMoment, now: LiveMoment) -> Int64 {
        let then = max(0, since.wall - made)
        let age = max(now.wall - made, then + now.monotonic - since.monotonic)
        return max(0, predictionsFreshMs + 1 - age)
    }

    /// Whether a copy's tag goes with a request to a root (rule 11).
    static func tagGoes(_ copy: LiveRoot?, to root: LiveRoot) -> Bool {
        return copy == root
    }

    /// The copies on the phone that are of a school no longer saved (rule 2).
    static func leftOver(_ onPhone: [KeptItem], saved: [HomeSchool]) -> [KeptItem] {
        return onPhone.filter { item in
            switch item {
            case .record(let school):
                return !saved.contains(school)
            case .live(.part(let part)), .live(.habits(let part)):
                return !saved.contains { LivePart(of: $0) == part }
            case .live:
                return false
            }
        }
    }
}

/// The copies on the phone to delete, now that these schools are saved.
public func keptLeftOver(_ onPhone: [KeptItem], saved: [HomeSchool]) -> [KeptItem] {
    return KeptRules.leftOver(onPhone, saved: saved)
}
