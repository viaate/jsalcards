// The live files behind the cards on the screen: the app's own reads (Net/LiveSchool.swift), one for each school, however
// many of its cards a chat has. It reads what the app reads and as often: at once when a card comes on the screen,
// the closings about once a minute and the chances about every five while one stays there, and nothing at all once the
// last has left it. The copies it keeps are in this part's own folder, which the app cannot see, nor this part the
// app's: no school a person saved is known here, only the one a card names.

import Foundation
import SnowlightCore

@MainActor
final class CardReads {
    private static var all: [HomeSchool: CardReads] = [:]

    private let school: HomeSchool
    private let live = LiveSchool(site: SiteFetcher())
    /// Whoever is to hear of each step, by a number of its own.
    private var hears: [Int: () -> Void] = [:]
    private static var last = 0

    private init(_ school: HomeSchool) {
        self.school = school
    }

    /// Starts to read for a card, or joins the reads of another card of the same school; gives the number to stop by.
    static func start(_ school: HomeSchool, _ hear: @escaping () -> Void) -> Int {
        let reads: CardReads = all[school] ?? CardReads(school)
        all[school] = reads
        last += 1
        let isFirst: Bool = reads.hears.isEmpty
        reads.hears[last] = hear
        if isFirst {
            reads.live.stepped = { [weak reads] in
                reads?.tell()
            }
            reads.live.front(true)
            reads.live.show(school)
        } else {
            hear()
        }
        return last
    }

    static func stop(_ school: HomeSchool, _ number: Int) {
        guard let reads = all[school] else {
            return
        }
        reads.hears.removeValue(forKey: number)
        if reads.hears.isEmpty {
            reads.live.stepped = nil
            reads.live.front(false)
            reads.live.show(nil)
            all.removeValue(forKey: school)
        }
    }

    private func tell() {
        for hear in hears.values {
            hear()
        }
    }

    /// What a card says now, by what has been read.
    static func card(_ link: CardLink, memory: CardMemory?) -> LiveCard {
        let live: LiveSchool? = all[link.school]?.live
        let files = MapCardInput(
            closings: live?.closings,
            predictions: live?.predictions,
            zone: DeviceClock.zone(),
            now: DeviceClock.wall(),
            settled: live?.filesSettled ?? false,
            saysNothing: !(live?.isFromBefore ?? false),
            kept: live?.keptPages,
            forward: DeviceClock.forward(),
            chanceIsOver: live?.chanceIsOver ?? false
        )
        let input = SchoolPageInput(files: files, season: nil, online: live?.online ?? true, heldMs: live?.closingsHeldMs ?? 0)
        return liveCard(link, record: live?.record, isMissing: live?.directory.lost == link.school, memory: memory, input)
    }
}
