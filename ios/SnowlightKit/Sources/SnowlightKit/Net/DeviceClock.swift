// The one file of the app that reads the phone's clocks and its zone (README rule 4, route
// step 3): what the phone says the time is, a clock that only moves forward, and the zone the
// phone is set to. It hands them on as numbers and bytes, never as words: SnowlightCore says
// whether the zone is on the app's list (`MySchoolInput.viewerClock`), and where it is not, no
// time is told on the viewer's clock. The two clocks are the two the site keeps time by
// (web/src/data/live.ts `Clocks`), which the app's schedule reads (State/LiveSchedule.swift,
// `LiveMoment`).
//
// Net/LiveSchool.swift reads it for the live screen, and the debug tour's measure
// (Tour/TourMeasure.swift) for its seconds.
// tools/check-ios.mjs lets this file, and no other file of the kit or the app, read the
// device's clock and zone, and only in the three forms below (rule device.clock); every other
// rule of a view holds in it.

import Foundation

enum DeviceClock {
    /// The wall clock, as whole milliseconds since 1970 UTC: what the phone says the time is
    /// (the site's `Date.now()`). It can be set back or jump ahead, and it goes on while the
    /// phone sleeps.
    static func wall() -> Int64 {
        let seconds = Date().timeIntervalSince1970
        return Int64((seconds * 1000).rounded(.down))
    }

    /// A clock that only moves forward, as whole milliseconds the phone has been awake since it
    /// last started (the site's `performance.now()`, from another start: only how far it moved
    /// counts). It stands still while the phone sleeps, as the site's may.
    static func forward() -> Int64 {
        let seconds = ProcessInfo.processInfo.systemUptime
        return Int64((seconds * 1000).rounded(.down))
    }

    /// The zone the phone is set to, as the UTF-8 bytes of its name, read afresh each time: it
    /// follows the phone's setting as that changes.
    static func zone() -> Data {
        Data(TimeZone.autoupdatingCurrent.identifier.utf8)
    }
}
