// The end of this copy of the app on a launch of the picture tour (Shell/ThisInstall.swift). Debug
// builds only.
//
//     -tour.install ends   Settings says when this copy stops opening, with the button under it:
//                          Monday, December 28 at 11:19 PM on a clock in Chicago, two and a half
//                          days on
//
// Every other launch of the tour has no end, as the simulator's own app holds no profile. The bytes
// are made up and hold the two keys SnowlightCore looks for, with no phone in the list. Neither the phone's clock nor its notices
// are read, and the button does nothing.

#if DEBUG

import Foundation
import SnowlightCore

enum TourInstall {
    static let end: InstallEnd? = {
        guard let state = UserDefaults.standard.string(forKey: "tour.install") else {
            return nil
        }
        guard state == "ends" else {
            Tour.note("there is no tour install state named " + state)
            return nil
        }
        return InstallEnd(profile: Data("<key>ProvisionedDevices</key><array/><key>ExpirationDate</key>\n\t<date>2026-12-29T05:19:00Z</date>".utf8))
    }()

    /// Saturday, December 26 at noon in Chicago.
    static let clock = InstallClock(now: 1_798_308_000_000, zone: Data("America/Chicago".utf8), hours24: false)
}

#endif
