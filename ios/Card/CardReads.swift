// The live files behind the cards on the screen: for each school the chat has a card of, one run of the reads the app
// has (Net/LiveSchool.swift), in the small form a widget reads by too: the closings, the school's own part of the chances
// (about 40 KB, where the whole country's file is over a megabyte) and its record. Two cards of one school have the one run.
// It reads as often as the app: at once when a card comes on the screen, the closings about once a minute and the
// chances about every five while one stays there, and nothing at all once the last has left it, when what was read is
// let go too. Where the host has no such part the run goes by the country's file instead (State/RootedRun.swift).
//
// The copies it keeps are in this part's own folder, which the app cannot see, nor this part the app's: no school
// a person saved is known here, only those the cards name. Those of schools with no card on the screen are deleted.

import Foundation
import SnowlightCore

@MainActor
final class CardReads {
    /// The run of each school with a card on the screen.
    private static var shared: [HomeSchool: CardReads] = [:]
    private static var last = 0
    /// The site's own files, whose list is read once for every school with a card on the screen.
    private static weak var site: SiteFetcher?

    private let school: HomeSchool
    private let live: LiveSchool
    /// Whoever is to hear of each step, by a number of its own.
    private var cards: [Int: () -> Void] = [:]

    private init(_ school: HomeSchool) {
        self.school = school
        let site: SiteFetcher = CardReads.site ?? SiteFetcher()
        CardReads.site = site
        live = LiveSchool(site: site, for: LiveReader.card)
        live.stepped = { [weak self] in
            self?.tell()
        }
    }

    /// Starts to read for a card, or joins the reads there are; gives the number to stop by.
    static func start(_ school: HomeSchool, _ hear: @escaping () -> Void) -> Int {
        last += 1
        let held: CardReads? = shared[school]
        let reads: CardReads = held ?? CardReads(school)
        shared[school] = reads
        reads.cards[last] = hear
        if held == nil {
            reads.live.saved(Array(shared.keys))
            reads.live.show(school)
            reads.live.front(true)
        }
        hear()
        return last
    }

    static func stop(_ number: Int) {
        guard let reads = shared.values.first(where: { reads in reads.cards[number] != nil }) else {
            return
        }
        reads.cards[number] = nil
        if reads.cards.isEmpty {
            shared[reads.school] = nil
            reads.end()
        }
    }

    private func end() {
        live.stepped = nil
        live.front(false)
        live.show(nil)
    }

    private func tell() {
        for hear in cards.values {
            hear()
        }
    }

    /// What a card says now, by what has been read.
    static func card(_ link: CardLink, memory: CardMemory?) -> LiveCard {
        let live: LiveSchool? = shared[link.school]?.live
        let files = MapCardInput(
            closings: live?.closings,
            predictions: live?.predictions,
            zone: DeviceClock.zone(),
            now: DeviceClock.wall(),
            // With no record yet nothing can be said of the school, whatever the files have: it is still on its way.
            settled: live.map { $0.record == nil ? $0.settled : $0.filesSettled } ?? false,
            saysNothing: !(live?.isFromBefore ?? false),
            kept: live?.keptPages,
            forward: DeviceClock.forward(),
            chanceIsOver: live?.chanceIsOver ?? false
        )
        let input = SchoolPageInput(files: files, season: nil, online: live?.online ?? true, heldMs: live?.closingsHeldMs ?? 0)
        let isMissing: Bool = live?.directory.lost == link.school
        return liveCard(link, record: live?.record, isMissing: isMissing, memory: memory, input)
    }
}
