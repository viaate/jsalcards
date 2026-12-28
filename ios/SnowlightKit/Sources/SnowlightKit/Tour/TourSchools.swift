// The schools of the UI tests on Pick, Search and Settings (ios/UITests/SchoolsTapTests.swift),
// and of one picture of Settings (R36d). Debug builds only.
//
//     -tour.schools none   no school is saved, so the app opens to the Pick screen
//     -tour.schools later  no school is saved and "Not now" was tapped on Pick; the app opens to the screen named
//     -tour.schools kept   those the launch before left, and "Not now" where it was tapped: the app starts as
//                          a person's second start does, whatever screen the launch names
//     -tour.schools two    two are saved, the first of them the home school
//     -tour.schools lost   the same two, the first of which the directory no longer has
//     -tour.schools five   those two and three more, the most that can be saved
//     -tour.schools storm  three of the made-up storm's own schools, whose days are known (TourDays.swift)
//     -tour.recent shown   with one of those: three schools of the made-up list were opened from Search before
//
// The screens work as on any launch, and only what they stand on is made up: the schools are kept
// in a settings store of the tour's own, emptied and filled again at each launch but a kept one, so the app's
// own are never touched; and Pick and Search search the made-up list the search's golden family
// is made over (Fixtures/tour/tour-search.bin, as TourPick.swift does) in place of the site's.
// It is a launch of the tour like every other: no live file and no file of the site is read, and
// My School shows the fixture the launch names, or its plain tab, whichever school is picked.

#if DEBUG

import Foundation
import SnowlightCore

enum TourSchools {
    /// The settings store the launch keeps its schools in; nil on every other launch.
    static let store: UserDefaults? = TourSchools.made()

    /// The made-up list Pick and Search search on such a launch; nil on every other.
    static let list: SchoolList? = {
        guard TourSchools.store != nil, let bytes = TourSchools.bytes else {
            return nil
        }
        return SchoolList(madeUp: bytes)
    }()

    /// The schools as they are now kept, for the words of a picture; nil on every other launch.
    static var kept: ChosenSchools? {
        TourSchools.store.map { store in ChosenSchools.kept(in: store) }
    }

    /// The schools opened from Search before, the same way; none on every other launch.
    static var recent: RecentSchools {
        TourSchools.store.map { store in RecentSchools.kept(in: store) } ?? RecentSchools()
    }

    /// Whether the schools saved are the storm's.
    static var isStorm: Bool {
        TourSchools.store != nil && UserDefaults.standard.string(forKey: "tour.schools") == "storm"
    }

    /// Whether the launch starts as a person's second start does, whatever screen it names.
    static var isSecondStart: Bool {
        TourSchools.store != nil && UserDefaults.standard.string(forKey: "tour.schools") == "kept"
    }

    private static var bytes: Data? {
        TourFixtures.bytes(named: "tour-search.bin")
    }

    private static func made() -> UserDefaults? {
        guard let plan = TourPlan.ofThisLaunch, let state = UserDefaults.standard.string(forKey: "tour.schools") else {
            return nil
        }
        guard state == "none" || state == "later" || state == "kept" || state == "two" || state == "lost" || state == "five" || state == "storm" else {
            Tour.note("there is no tour schools state named " + state)
            return nil
        }
        let suite = "tour.schools.kept"
        guard let bytes = TourSchools.bytes, let finder = SchoolFinder(index: bytes), let store = UserDefaults(suiteName: suite) else {
            Tour.note("the tour's list of schools does not read")
            return nil
        }
        if state != "kept" {
            store.removePersistentDomain(forName: suite)
        }
        if state == "storm" {
            var schools = ChosenSchools.kept(in: store)
            for one in Tour.stormSchools {
                schools.add(one.row.school)
                schools.learn(one.row)
            }
            schools.keep(in: store)
        } else if state == "later" {
            var schools = ChosenSchools.kept(in: store)
            schools.notNow()
            schools.keep(in: store)
        } else if state != "none" && state != "kept" {
            var schools = ChosenSchools.kept(in: store)
            var asked: [(typed: String, first: Int)] = [(typed: "brackenfell", first: 2)]
            if state == "five" {
                asked += [(typed: "wrenwood", first: 1), (typed: "hollin", first: 2)]
            }
            for one in asked {
                var query = SearchQuery()
                query.typed = one.typed
                for row in finder.schools(for: query).rows.prefix(one.first) {
                    schools.add(row.school)
                    schools.learn(row)
                }
            }
            if state == "lost" {
                schools.hear(DirectoryWord(lost: schools.home))
            }
            schools.keep(in: store)
        }
        if UserDefaults.standard.string(forKey: "tour.recent") == "shown" {
            var recent = RecentSchools()
            var query = SearchQuery()
            query.typed = "brackenfell"
            for row in finder.schools(for: query).rows.prefix(3).reversed() {
                recent.note(row)
            }
            recent.keep(in: store)
        }
        Tour.note("the schools saved on this launch are the tour's own, " + state + ", for " + plan.name)
        return store
    }
}

#endif
