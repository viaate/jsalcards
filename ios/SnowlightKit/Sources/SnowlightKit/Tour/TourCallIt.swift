// The Call it pictures of the tour (R36, lane CALLIT). Debug builds only.
//
//     -tour.callit picked   Monday evening, Tuesday's chance at 64% (the fixture tour-callit):
//                           Closed is picked in code, through the tiles' own call
//     -tour.callit waits    no pick can be made: a school closed today, with no chance on file
//                           (the fixture tour-closed)
//
// Both start from the made-up book below, kept in a settings store of the tour's own and read
// from there, as the app reads its own; the app's own game is never touched. The game stands at
// the fixture's moment. A launch that names another state, or whose parts do not read, shows
// the plain tab, so its words file does not match and the tour fails.

#if DEBUG

import Foundation
import SnowlightCore

enum TourCallIt {
    /// The game a launch asks for, made once; nil on every other launch.
    static let game: CallItStore? = TourCallIt.made()

    private static func made() -> CallItStore? {
        guard let plan = TourPlan.ofThisLaunch, plan.screen == ScreenID.callIt,
              let state = UserDefaults.standard.string(forKey: "tour.callit") else {
            return nil
        }
        guard state == "picked" || state == "waits" else {
            Tour.note("there is no tour Call it state named " + state)
            return nil
        }
        guard let bytes = TourFixtures.bytes(named: state == "picked" ? "tour-callit" : "tour-closed"),
              let input = MySchoolInput.decode(bytes, viewerZone: nil),
              let book = CallItBook.decode(Data(TourCallIt.book.utf8)),
              let store = UserDefaults(suiteName: "tour.callit.kept") else {
            Tour.note("the tour's Call it game does not read")
            return nil
        }
        book.keep(in: store)
        let game = CallItStore(store: store)
        game.see(fixture: input)
        if state == "picked" {
            game.pick(CallSide.closed)
        }
        Tour.note("the Call it game stands at " + state + " for the picture " + plan.name)
        return game
    }

    /// 1,340 flakes and a streak of 2, with four picks settled: Open and Closed won, a day given
    /// back, and one lost (the school is the fixtures' Synthetic Middle School B).
    private static let book = """
    {"version":1,"flakes":1340,"streak":2,"open":[],"past":[
    {"school":"000000000002","day":"2027-01-08","closed":false,"percent":12,"right":true},
    {"school":"000000000002","day":"2027-01-07","closed":true,"percent":71,"right":true},
    {"school":"000000000002","day":"2027-01-06","closed":true,"percent":55},
    {"school":"000000000002","day":"2027-01-05","closed":true,"percent":40,"right":false}]}
    """
}

#endif
