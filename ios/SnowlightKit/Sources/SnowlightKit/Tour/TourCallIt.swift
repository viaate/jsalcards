// The Call it pictures of the tour (R36, lane CALLIT). Debug builds only.
//
// One story of a made-up school, as the pictures with flakes tell it (December 25, 2026), every tap of it made in code
// through the page's own calls:
//
//     -tour.callit free     Sunday evening, Monday's chance at 3% (the fixture tour-callit-calm): nothing is picked and
//                           no flakes can go on
//     -tour.callit unpicked Monday at 5:10 PM, Tuesday's chance at 88% (tour-callit-sure), before a pick is made
//     -tour.callit sure     the same with Closed picked: no flakes can go on, so what follows the question stands close under it
//     -tour.callit picked   Monday at 5:10 PM, Tuesday's chance at 64% (tour-callit-storm): Closed is picked, and the
//                           amounts are there
//     -tour.callit chosen   the same with 100 chosen, and not put on
//     -tour.callit on       the 100 put on, at 8:20 PM: the chance is 79% now (tour-callit-rise)
//     -tour.callit sold     the same after they were sold for 123
//     -tour.callit won      Tuesday at 7:05 AM: the school is posted closed (tour-callit-after)
//     -tour.callit used     as picked, for a person who has put flakes on in twelve evenings: the one line that says so
//     -tour.callit how      as picked before the pick, with what the "?" opens over it
//     -tour.callit rules    the same, turned to all rules
//
// And another week of it:
//
//     -tour.callit closed   Monday evening, Tuesday's chance at 64% (tour-callit): Closed picked, and then 9:05 PM at
//                           the school (tour-callit-night, the same evening's files made later): picks have closed
//     -tour.callit waits    no pick can be made: a school closed today, with no chance on file
//                           (the fixture tour-closed)
//     -tour.callit told     the same Monday evening before a pick is made: Monday's Closed was
//                           called wrong, so its result is told over the question
//     -tour.callit detail   the same with the card of that result opened
//     -tour.callit back     the same with Monday given back, its 100 flakes with it
//     -tour.callit asks     the same with flakes on Monday's Closed, and nothing found for it: the person is asked
//     -tour.callit first    the same Monday evening for a person who has never picked: a new book
//     -tour.callit break    December 24, 8:20 PM (tour-callit-break): no pick until the winter break is over
//     -tour.callit town     a closed Tuesday at 5:14 PM, Wednesday's chance at 41% (tour-callit-town): Closed picked, for the
//                           picture over the made-up town, whose schools are that fixture's own
//
// Read with the screen callit, and on a launch with the made-up town behind My School (TourMap.swift), whose Call it tab
// then has the game over that same map.
//
// Each starts from a made-up book below, kept in a settings store of the tour's own and read
// from there, as the app reads its own; the app's own game is never touched. The game stands at its last
// fixture's moment. A launch that names another state, or whose
// parts do not read, shows the plain tab, so its words file does not match and the tour fails.
// SnowlightCore's TourWordsTests plays the same states with the same books, and holds the words files.

#if DEBUG

import Foundation
import SnowlightCore

enum TourCallIt {
    /// The game a launch asks for, made once; nil on every other launch.
    static let game: CallItStore? = TourCallIt.made()

    /// What is chosen or open on the page as it opens; nothing but for the states that show it. The game knows of none.
    static let start = CallItStart(chosen: TourCallIt.chosen, help: TourCallIt.help, showsDetail: TourCallIt.state == "detail")

    static let chosen: Int? = TourCallIt.state == "chosen" ? 100 : nil

    private static var help: CallItHelpPage? {
        switch TourCallIt.state {
        case "how":
            return CallItHelpPage.steps
        case "rules":
            return CallItHelpPage.rules
        default:
            return nil
        }
    }

    /// The words of the picture: the page's with the amount chosen, the friends' on it, and those of the sheet over it.
    @MainActor static var lines: [String]? {
        guard let store = game, let made = store.model?.choosing(chosen) else {
            return nil
        }
        let page = made.over(TourFriends.store?.model(store.friendsGame, TourFriends.schools)?.count)
        let open = help.map { page.howItWorks.words(allRules: $0 == CallItHelpPage.rules) } ?? []
        return shownTexts(in: page).map { $0.drawnString } + TourFriends.words(store) + open.map { $0.drawnString }
    }

    private static var state: String? {
        TourPlan.ofThisLaunch?.screen == ScreenID.callIt || Tour.showsTown ? UserDefaults.standard.string(forKey: "tour.callit") : nil
    }

    private static func made() -> CallItStore? {
        guard let plan = TourPlan.ofThisLaunch, let state = TourCallIt.state else {
            return nil
        }
        guard let kept = TourCallIt.books[state] else {
            Tour.note("there is no tour Call it state named " + state)
            return nil
        }
        guard let input = TourCallIt.input(TourCallIt.starts[state] ?? "tour-callit"),
              let book = CallItBook.decode(Data(kept.utf8)),
              let store = UserDefaults(suiteName: "tour.callit.kept") else {
            Tour.note("the tour's Call it game does not read")
            return nil
        }
        book.keep(in: store)
        let game = CallItStore(store: store)
        game.see(fixture: input)
        if ["sure", "picked", "chosen", "on", "sold", "won", "closed", "used", "town"].contains(state) {
            game.pick(CallSide.closed)
            if ["on", "sold", "won"].contains(state) {
                game.put(100, for: 156)
            }
            // As the tab opened again since: the last day's result went with the pick.
            game.open()
        }
        if let name = TourCallIt.ends[state] {
            guard let later = TourCallIt.input(name) else {
                Tour.note("the tour's Call it game does not read later on")
                return nil
            }
            game.see(fixture: later)
        }
        if state == "sold" {
            game.sell(for: 123)
        }
        // A group whose picks the person has looked at keeps theirs.
        let friends: FriendsBook? = MainActor.assumeIsolated { TourFriends.store?.book }
        if let looked = friends {
            game.hear(looked)
        }
        Tour.note("the Call it game stands at " + state + " for the picture " + plan.name)
        return game
    }

    private static func input(_ name: String) -> MySchoolInput? {
        TourFixtures.bytes(named: name).flatMap { MySchoolInput.decode($0, viewerZone: nil) }
    }

    private static let books = [
        "free": TourCallIt.calmBook, "unpicked": TourCallIt.stormBook, "sure": TourCallIt.stormBook,
        "picked": TourCallIt.stormBook, "chosen": TourCallIt.stormBook, "on": TourCallIt.stormBook,
        "sold": TourCallIt.stormBook, "won": TourCallIt.stormBook, "closed": TourCallIt.book, "waits": TourCallIt.oldBook,
        "told": TourCallIt.lostBook, "asks": TourCallIt.askedBook, "first": TourCallIt.newBook,
        "used": TourCallIt.usedBook, "how": TourCallIt.stormBook, "rules": TourCallIt.stormBook, "detail": TourCallIt.lostBook, "back": TourCallIt.backBook,
        "break": TourCallIt.breakBook, "town": TourCallIt.oldBook,
    ]

    /// The fixture a state begins on, where it is not tour-callit, and the later one it ends on, where there is one.
    private static let starts = [
        "free": "tour-callit-calm", "unpicked": "tour-callit-sure", "sure": "tour-callit-sure", "picked": "tour-callit-storm", "chosen": "tour-callit-storm", "on": "tour-callit-storm",
        "sold": "tour-callit-storm", "won": "tour-callit-storm", "waits": "tour-closed",
        "used": "tour-callit-storm", "how": "tour-callit-storm", "rules": "tour-callit-storm", "break": "tour-callit-break", "town": "tour-callit-town",
    ]
    private static let ends = [
        "on": "tour-callit-rise", "sold": "tour-callit-rise", "won": "tour-callit-after", "closed": "tour-callit-night",
    ]

    /// 1,240 flakes and a streak of 2 at the end of the winter break, with a record of 15 picks and the last three of them
    /// (the school is the fixtures' Synthetic Middle School B).
    private static let calmBook = """
    {"version":1,"flakes":1240,"streak":2,"best":6,"year":{"from":2026,"told":15,"yours":12,"forecasts":13},
    "evenings":{"from":2026,"days":["2026-12-16"]},"open":[],"past":[
    {"school":"000000000002","day":"2026-12-17","closed":false,"percent":12,"flakes":0,"right":true},
    {"school":"000000000002","day":"2026-12-16","closed":true,"percent":71,"flakes":100,"right":true},
    {"school":"000000000002","day":"2026-12-15","closed":true,"percent":40,"flakes":0,"right":false}]}
    """

    /// The same a day later: Monday's Open was right.
    private static let stormBook = """
    {"version":1,"flakes":1240,"streak":3,"best":6,"year":{"from":2026,"told":16,"yours":13,"forecasts":14},
    "evenings":{"from":2026,"days":["2026-12-16"]},"open":[],"past":[
    {"school":"000000000002","day":"2027-01-04","closed":false,"percent":3,"flakes":0,"right":true},
    {"school":"000000000002","day":"2026-12-17","closed":false,"percent":12,"flakes":0,"right":true},
    {"school":"000000000002","day":"2026-12-16","closed":true,"percent":71,"flakes":100,"right":true},
    {"school":"000000000002","day":"2026-12-15","closed":true,"percent":40,"flakes":0,"right":false}]}
    """

    /// The same with flakes put on in twelve evenings of the school year.
    private static let usedBook = """
    {"version":1,"flakes":1240,"streak":3,"best":6,"year":{"from":2026,"told":16,"yours":13,"forecasts":14},
    "evenings":{"from":2026,"days":["2026-11-02","2026-11-03","2026-11-04","2026-11-05","2026-11-09","2026-11-10",
    "2026-12-07","2026-12-08","2026-12-09","2026-12-10","2026-12-14","2026-12-15"]},"open":[],"past":[
    {"school":"000000000002","day":"2027-01-04","closed":false,"percent":3,"flakes":0,"right":true}]}
    """

    /// The first book in the winter break: its picks are older than a week, so none is news.
    private static let breakBook = """
    {"version":1,"flakes":1240,"streak":2,"best":6,"year":{"from":2026,"told":15,"yours":12,"forecasts":13},
    "evenings":{"from":2026,"days":["2026-12-14"]},"open":[],"past":[
    {"school":"000000000002","day":"2026-12-15","closed":false,"percent":12,"flakes":0,"right":true},
    {"school":"000000000002","day":"2026-12-14","closed":true,"percent":71,"flakes":100,"right":true},
    {"school":"000000000002","day":"2026-12-11","closed":true,"percent":40,"flakes":0,"right":false}]}
    """

    /// 1,340 flakes and a streak of 2, with four picks settled, kept as the app kept them while each pick had 100 flakes on
    /// it: Open and Closed won, a day given back, and one lost.
    private static let book = """
    {"version":1,"flakes":1340,"streak":2,"open":[],"past":[
    {"school":"000000000002","day":"2027-01-08","closed":false,"percent":12,"right":true},
    {"school":"000000000002","day":"2027-01-07","closed":true,"percent":71,"right":true},
    {"school":"000000000002","day":"2027-01-06","closed":true,"percent":55},
    {"school":"000000000002","day":"2027-01-05","closed":true,"percent":40,"right":false}]}
    """

    /// The first book with one more pick, Monday's: Closed at 58% with 100 flakes on it, and no answer yet.
    private static let askedBook = """
    {"version":1,"flakes":1240,"streak":2,"open":[
    {"school":"000000000002","day":"2027-01-11","closed":true,"percent":58,"zone":"America/Chicago","index":1,
    "directory":{"generatedOn":"2026-09-24","schools":6,"districts":2},"flakes":100}],"past":[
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

    /// The first book with one more pick, Monday's: it does not count, and its 100 flakes are back.
    private static let backBook = """
    {"version":1,"flakes":1340,"streak":2,"open":[],"past":[
    {"school":"000000000002","day":"2027-01-11","closed":true,"percent":58,"flakes":100},
    {"school":"000000000002","day":"2027-01-08","closed":false,"percent":12,"right":true},
    {"school":"000000000002","day":"2027-01-07","closed":true,"percent":71,"right":true},
    {"school":"000000000002","day":"2027-01-06","closed":true,"percent":55},
    {"school":"000000000002","day":"2027-01-05","closed":true,"percent":40,"right":false}]}
    """
}

#endif
