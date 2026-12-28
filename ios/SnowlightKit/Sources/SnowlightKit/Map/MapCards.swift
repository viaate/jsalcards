// The card a tap on the map has opened: which school it is of, on which map, and what it says
// (SnowlightCore's MapTap and MapCard). Both maps tell it of a tap (Map/MapHost.swift), the pages
// draw it (Map/MapCardView.swift), and the map feed hands it the files it stands on and reads the
// school's record for it (Map/MapFeed.swift): the details index and the one shard the school is in,
// as for My School. A record that does not come is asked for again while the card is open, after 1
// second, then twice as long each time, at most 30, as My School's is.
//
// One card at a time. A tap on another school changes it; a tap where no school is, one that zooms the
// map in toward several (lead ruling R38), its close button, or leaving the page closes it. It is kept
// nowhere, and says nothing to anyone.
//
// What a tap does to the country behind the panels is told here too (`zoomed`), for what the pages draw over
// it: the pins of the schools found.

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
    /// Where a tap has zoomed the map behind the panels in to; nil while it stands where its page has it.
    @Published private(set) var zoomed: MapZoomed?

    /// The files the card stands on and the moment it is; nil while there is none to ask.
    var input: (() -> MapCardInput?)?
    /// Reads a school's record; `again` for the site's list of files read anew.
    var read: ((TappedSchool, Bool) async -> SchoolRecord?)?
    /// Draws the ring round the school of a map, or takes it away.
    var ring: ((MapHost.Place, MapPlace?) -> Void)?

    /// The map behind the panels.
    private weak var behind: MapHost?
    private var record: SchoolRecord?
    private var failed = false
    private var reading: Task<Void, Never>?
    private var waking: Task<Void, Never>?

    /// A tap on a map: it opens the one school it means, or zooms in toward several and opens none, or
    /// means none, which closes the open card, or, with none open, puts the country behind a panel that a tap
    /// has zoomed in back where it stood, and does what the page over a phone's panel has it do.
    func take(_ action: MapTapAction, on page: MapHost.Place, of map: MapHost) {
        switch action {
        case .open(let school):
            map.letDown()
            tap(school, on: page)
        case .zoom(let view):
            close()
            map.letDown()
            if let zoomed = map.zoomIn(to: view) {
                self.zoomed = zoomed
            }
        case .nothing:
            if open == nil {
                map.standAgain()
                map.tappedEmpty()
            } else {
                close()
            }
        }
    }

    /// Hears when the map behind the panels leaves the place a tap has zoomed it in to. It may leave as a
    /// page is laid out, when nothing may be published: it is told right after.
    func watch(_ map: MapHost) {
        behind = map
        map.cameBack = { [weak self] in
            Task { @MainActor [weak self] in
                self?.hearBack()
            }
        }
    }

    private func hearBack() {
        if behind?.isZoomed != true {
            zoomed = nil
        }
    }

    /// A tap on a school.
    func tap(_ tapped: TappedSchool, on page: MapHost.Place) {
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

    /// The phone is back online: a record that is not had is read now, and not at the next try.
    func online() {
        guard open != nil, record == nil else {
            return
        }
        stop()
        failed = false
        start()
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
        var now: Int64 = DeviceClock.wall()
        if let record = record, let files = input?() {
            // The moment the card was made for, the picture tour's own on its launches.
            now = files.now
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
        let wait = max(change - now, 1)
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
