// The card a tap on the map has opened: which school it is of, on which map, and what it says
// (SnowlightCore's MapTap and MapCard). Both maps tell it of a tap (Map/MapHost.swift), the pages
// draw it (Map/MapCardView.swift), and the map feed hands it the files it stands on and reads the
// school's record for it (Map/MapFeed.swift): the details index and the one shard the school is in,
// as for My School. A record that does not come is asked for again while the card is open, after 1
// second, then twice as long each time, at most 30, as My School's is.
//
// One card at a time. A tap on another school changes it; a tap where no school is, its close
// button, or leaving the page closes it. It is kept nowhere, and says nothing to anyone.

import Combine
import Foundation
import SnowlightCore

@MainActor
final class MapCards: ObservableObject {
    /// An open card.
    struct Open: Equatable {
        /// The map it was opened on.
        let page: MapHost.Place
        let school: TappedSchool
        var card: MapCard
    }

    @Published private(set) var open: Open?

    /// The files the card stands on and the moment it is; nil while there is none to ask.
    var input: (() -> MapCardInput?)?
    /// Reads a school's record; `again` for the site's list of files read anew.
    var read: ((TappedSchool, Bool) async -> SchoolRecord?)?
    /// Draws the ring round the school of a map, or takes it away.
    var ring: ((MapHost.Place, MapPlace?) -> Void)?

    private var record: SchoolRecord?
    private var failed = false
    private var reading: Task<Void, Never>?
    private var waking: Task<Void, Never>?

    /// A tap on a map: the school it means, or none.
    func tap(_ school: TappedSchool?, on page: MapHost.Place) {
        guard let tapped = school else {
            close()
            return
        }
        if let now = open, now.school == tapped, now.page == page {
            return
        }
        close()
        open = Open(page: page, school: tapped, card: MapCard.waiting(failed: false))
        ring?(page, tapped.place)
        start()
    }

    func close() {
        guard let now = open else {
            return
        }
        stop()
        record = nil
        failed = false
        ring?(now.page, nil)
        open = nil
    }

    /// The files, the clocks or the lights may have changed: the card is made again, and goes where
    /// the places are of another edition of the directory, which may name other schools by them.
    func renew(over live: MapLive) {
        guard let now = open else {
            return
        }
        if live.areOf(now.school) {
            make()
        } else {
            close()
        }
    }

    /// The app is in front or not: what is not had is read only while it is.
    func front(_ inFront: Bool) {
        guard open != nil else {
            return
        }
        if inFront {
            make()
            start()
        } else {
            stop()
        }
    }

    private func stop() {
        reading?.cancel()
        reading = nil
        waking?.cancel()
        waking = nil
    }

    private func start() {
        guard let school = open?.school, record == nil, reading == nil else {
            return
        }
        reading = Task { [weak self] in
            await self?.readOn(school)
        }
    }

    private func readOn(_ school: TappedSchool) async {
        var wait: Double = 1
        var again = false
        while !Task.isCancelled {
            let found: SchoolRecord? = await read?(school, again)
            if Task.isCancelled {
                return
            }
            if let record = found {
                self.record = record
                failed = false
                reading = nil
                make()
                return
            }
            // The first try may have used a list the site has replaced since: only one with the list read
            // anew says that the data cannot be reached.
            failed = again
            make()
            again = true
            try? await Task.sleep(for: .seconds(wait))
            wait = min(wait * 2, 30)
        }
    }

    /// Makes the card's words, and wakes when they change by themselves.
    private func make() {
        guard var next = open else {
            return
        }
        waking?.cancel()
        waking = nil
        if let record = record, let files = input?() {
            next.card = mapCard(record, at: next.school.place, files)
        } else {
            next.card = MapCard.waiting(failed: failed)
        }
        if next != open {
            open = next
        }
        guard let change = next.card.nextChange else {
            return
        }
        let wait = max(change - DeviceClock.wall(), 1)
        waking = Task { [weak self] in
            do {
                try await Task.sleep(for: .milliseconds(wait))
            } catch {
                return
            }
            self?.make()
        }
    }
}
