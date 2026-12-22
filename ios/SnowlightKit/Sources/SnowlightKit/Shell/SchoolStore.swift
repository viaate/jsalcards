// The schools picked on this phone, as the app holds them while it runs: the home school, which
// My School shows and the live reads follow, and the other saved ones. SnowlightCore keeps them
// (ChosenSchools: the ids, and each school's name and place as the search showed them); this
// file holds the settings store and hands it over, as Shell/WindowStyle.swift does for the look.
//
// With no school picked, the app opens to the Pick screen (Shell/RootView.swift). A saved school
// that leaves the site's directory is kept, with a mark, and the next one is shown (`hear`).

import Combine
import Foundation
import SnowlightCore

@MainActor final class SchoolStore: ObservableObject {
    /// The schools now picked, home first.
    @Published private(set) var chosen: ChosenSchools

    private let store: UserDefaults

    init(store: UserDefaults = .standard) {
        self.store = store
        chosen = ChosenSchools.kept(in: store)
    }

    /// Makes a school the home school, saving it where it is not saved.
    func choose(_ school: HomeSchool) {
        change { schools in
            schools.choose(school)
        }
    }

    /// The same, for a school the search found: its name and place are kept for Settings' list.
    func choose(_ row: PickRow) {
        change { schools in
            schools.choose(row.school)
            schools.learn(row)
        }
    }

    /// Saves a school at the end of the list, while there is room.
    func add(_ school: HomeSchool) {
        change { schools in
            schools.add(school)
        }
    }

    /// The same, for a school the search found.
    func add(_ row: PickRow) {
        change { schools in
            schools.add(row.school)
            schools.learn(row)
        }
    }

    /// Forgets a school; the next one is then home where it was the home school.
    func remove(_ school: HomeSchool) {
        change { schools in
            schools.remove(school)
        }
    }

    /// What the site's directory says of them: one it has lost is passed over and kept, one it has
    /// again is as it was.
    func hear(_ word: DirectoryWord) {
        var next = chosen
        next.hear(word)
        if next != chosen {
            change { schools in
                schools.hear(word)
            }
        }
    }

    /// Makes a saved school the home school.
    func makeHome(_ school: HomeSchool) {
        change { schools in
            schools.makeHome(school)
        }
    }

    /// Moves saved schools in the list, as the system's list hands the move over.
    func move(from places: IndexSet, to target: Int) {
        change { schools in
            schools.move(from: places, to: target)
        }
    }

    /// One change: kept on the phone, then shown.
    private func change(_ edit: (inout ChosenSchools) -> Void) {
        var next = chosen
        edit(&next)
        next.keep(in: store)
        chosen = next
    }
}
