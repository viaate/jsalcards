// The picture tour's key of the chance's Why page (R36, lane CHANCE). Debug builds only.
//
//     -tour.why open    with -tour.fixture only, and a fixture whose chance leads and has a why:
//                       open the Why page (MySchool/WhyPage.swift) as a tap on "Why 64%" does,
//                       as soon as My School's chance is shown
//     -tour.why rows    the same page with every row of it open that a tap opens

#if DEBUG
import SwiftUI

extension Tour {
    /// True on a launch that asks for the Why page.
    static var opensWhy: Bool {
        guard TourPlan.ofThisLaunch?.fixture != nil else {
            return false
        }
        return UserDefaults.standard.string(forKey: "tour.why") == "open" || opensTheWhysRows
    }

    /// True on a launch that asks for the page's rows open.
    static var opensTheWhysRows: Bool {
        return TourPlan.ofThisLaunch?.fixture != nil && UserDefaults.standard.string(forKey: "tour.why") == "rows"
    }
}
#endif
