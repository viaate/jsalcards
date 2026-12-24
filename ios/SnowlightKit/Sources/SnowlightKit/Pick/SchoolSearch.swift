// One screen's search: what the Pick screen, or the Search tab, asks the list of schools and
// what is shown of its answers. Each question gets a number and the one before it is given up;
// SnowlightCore's PickState shows an answer only where no newer one is shown, so an old answer
// never takes a newer one's place. The search itself runs in Pick/SchoolList.swift, off the main
// thread: a key pressed does no more here than start a task.
//
// Where the list cannot be read, the list is asked for again after 1, 2, 4, 8 and then every 16
// seconds, while the screen is open. One task does it, started when the screen opens, and every
// question waits for that one, so typing with no connection never asks for the list more often.

import Combine
import Foundation
import SnowlightCore

@MainActor final class SchoolSearch: ObservableObject {
    @Published private(set) var state: PickState

    private let list: SchoolList?
    private let phone = PhoneLocation()
    /// The newest question's task.
    private var asking: Task<Void, Never>?
    /// The one read of the list, tried until it comes: true once the list is there, false where
    /// the screen closed first.
    private var loading: Task<Bool, Never>?
    /// The newest question is where the phone is, so an empty field asks nothing of its own.
    private var asksPlace = false

    init(list: SchoolList) {
        self.list = list
        state = PickState()
    }

    #if DEBUG
    /// A search that stands still, for a picture of the tour: it asks nothing and reads nothing.
    init(standing: PickState) {
        list = nil
        state = standing
    }
    #endif

    /// The screen opened: the list is read, so that the first letter typed finds it there.
    func open() {
        guard let list = self.list, loading == nil else {
            return
        }
        state.opened()
        loading = Task<Bool, Never> { [weak self] in
            await list.opened()
            return await self?.loaded(list) == true
        }
    }

    /// The screen closed: what it asked is given up, and the list may be let go.
    func close() {
        guard let list = self.list, loading != nil else {
            return
        }
        loading?.cancel()
        loading = nil
        asking?.cancel()
        asking = nil
        asksPlace = false
        state.withdraw()
        Task {
            await list.closed()
        }
    }

    /// What is typed changed.
    func ask(_ query: SearchQuery) {
        guard let list = self.list else {
            return
        }
        if query.isBlank {
            // Nor while the screen says that the phone keeps its place to itself: the tap that asked
            // for it emptied the field.
            if !asksPlace && !state.isRefused {
                asking?.cancel()
                state.withdraw()
            }
            return
        }
        asksPlace = false
        asking?.cancel()
        let number = state.ask()
        let ready = loading
        asking = Task { [weak self] in
            guard await ready?.value == true, let found = await list.schools(for: query), !Task.isCancelled else {
                return
            }
            self?.state.answer(found, to: number)
        }
    }

    /// "Use my location": one reading of where the phone is, then the schools nearest it. Where
    /// the phone cannot say, nothing is shown and `none` is called, unless something else was asked
    /// meanwhile; where the app may not have it, the screen says so (PickState.refuse).
    func askPlace(orElse none: @escaping () -> Void) {
        guard let list = self.list else {
            return
        }
        asksPlace = true
        asking?.cancel()
        // What was found for a name says nothing of the phone's place, which can take the system
        // some seconds: it goes at once, with the school tapped among it.
        state.withdraw()
        let number = state.ask()
        let ready = loading
        let phone = self.phone
        asking = Task { [weak self] in
            let reading: PhoneReading = await SchoolSearch.reading(of: phone)
            if Task.isCancelled {
                return
            }
            let here: PhonePlace
            switch reading {
            case .place(let place):
                here = place
            case .refused:
                self?.asksPlace = false
                if let line = self?.state.refuse() {
                    // Here and not where the line is drawn: a second tap finds it on the screen already.
                    sayAloud(line)
                }
                return
            case .none:
                self?.asksPlace = false
                self?.state.withdraw()
                none()
                return
            }
            guard await ready?.value == true, let found = await list.schools(near: here), !Task.isCancelled else {
                return
            }
            self?.state.answer(found, to: number)
        }
    }

    /// The one reading; on a UI test's launch that asks for it, a phone that refuses.
    private static func reading(of phone: PhoneLocation) async -> PhoneReading {
        #if DEBUG
        if Tour.refusesLocation {
            return PhoneReading.refused
        }
        #endif
        return await phone.read()
    }

    /// The app is in front again, perhaps from iOS Settings: where the phone lets it have its place
    /// now, the line that says it does not goes. Nothing is asked for until the next tap.
    func lookAgain() {
        #if DEBUG
        if Tour.refusesLocation {
            return
        }
        #endif
        if state.isRefused && !PhoneLocation.isRefused {
            state.allowed()
        }
    }

    /// A row tapped.
    func choose(_ row: PickRow) {
        state.choose(row)
    }

    /// Waits until the list is there, asking for it again while it does not come; false only
    /// where the task that waits is given up.
    private func loaded(_ list: SchoolList) async -> Bool {
        var wait = 1.0
        while !Task.isCancelled {
            if await list.load() {
                state.loaded()
                return true
            }
            if Task.isCancelled {
                return false
            }
            state.failedToLoad()
            try? await Task.sleep(for: .seconds(wait))
            wait = min(wait * 2, 16)
        }
        return false
    }
}
