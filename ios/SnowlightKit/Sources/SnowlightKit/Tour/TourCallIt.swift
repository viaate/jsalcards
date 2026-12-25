// The Call it pictures of the tour (R36, lane CALLIT). Debug builds only.
//
//     -tour.callit picked   Monday evening, Tuesday's chance at 64% (the fixture tour-callit):
//                           Closed is picked in code, through the tiles' own call
//     -tour.callit closed   the same pick at 9:05 PM at the school (the fixture tour-callit-night, the
//                           same evening's files made later): picks have closed and it waits
//     -tour.callit waits    no pick can be made: a school closed today, with no chance on file
//                           (the fixture tour-closed)
//     -tour.callit told     the same Monday evening before a pick is made: Monday's Closed was
//                           called wrong, so its result is told over the question
//     -tour.callit first    the same Monday evening for a person who has never picked: a new book,
//                           so How it works stands under the question
//
// Each starts from a made-up book below, kept in a settings store of the tour's own and read
// from there, as the app reads its own; the app's own game is never touched. The game stands at
// the fixture's moment, `closed` at the night fixture's. A launch that names another state, or whose
// parts do not read, shows the plain tab, so its words file does not match and the tour fails.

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
        let books = ["picked": TourCallIt.book, "closed": TourCallIt.book, "waits": TourCallIt.oldBook, "told": TourCallIt.lostBook, "first": TourCallIt.newBook]
        guard let kept = books[state] else {
            Tour.note("there is no tour Call it state named " + state)
            return nil
        }
        guard let bytes = TourFixtures.bytes(named: state == "waits" ? "tour-closed" : "tour-callit"),
              let input = MySchoolInput.decode(bytes, viewerZone: nil),
              let book = CallItBook.decode(Data(kept.utf8)),
              let store = UserDefaults(suiteName: "tour.callit.kept") else {
            Tour.note("the tour's Call it game does not read")
            return nil
        }
        book.keep(in: store)
        let game = CallItStore(store: store)
        game.see(fixture: input)
        if state == "picked" || state == "closed" {
            game.pick(CallSide.closed)
            // As the tab opened again since: Friday's result went with the pick.
            game.open()
        }
        if state == "closed" {
            guard let later = TourFixtures.bytes(named: "tour-callit-night"), let night = MySchoolInput.decode(later, viewerZone: nil) else {
                Tour.note("the tour's Call it game does not read at night")
                return nil
            }
            game.see(fixture: night)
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

    /// A person's first: 1,000 flakes and nothing else.
    private static let newBook = """
    {"version":1,"flakes":1000,"streak":0,"open":[],"past":[]}
    """

    /// The same picks before the winter break: tour-closed stands on January 12, and a result shows for a week,
    /// so this book has none to tell.
    private static let oldBook = """
    {"version":1,"flakes":1340,"streak":2,"open":[],"past":[
    {"school":"000000000002","day":"2026-12-17","closed":false,"percent":12,"right":true},
    {"school":"000000000002","day":"2026-12-16","closed":true,"percent":71,"right":true},
    {"school":"000000000002","day":"2026-12-15","closed":true,"percent":55},
    {"school":"000000000002","day":"2026-12-14","closed":true,"percent":40,"right":false}]}
    """

    /// The first book with one more pick, Monday's: Closed, called wrong, which ended the streak of 2.
    private static let lostBook = """
    {"version":1,"flakes":1240,"streak":0,"open":[],"past":[
    {"school":"000000000002","day":"2027-01-11","closed":true,"percent":58,"right":false,"ended":2},
    {"school":"000000000002","day":"2027-01-08","closed":false,"percent":12,"right":true},
    {"school":"000000000002","day":"2027-01-07","closed":true,"percent":71,"right":true},
    {"school":"000000000002","day":"2027-01-06","closed":true,"percent":55},
    {"school":"000000000002","day":"2027-01-05","closed":true,"percent":40,"right":false}]}
    """
}

#endif
