// The live files behind the cards on the screen, read once for all of them however many schools the chat has cards of:
// the closings and the chances are files of the whole country, and a school's own is only its record. So it is as in the
// app: one school is the live run's (Net/LiveSchool.swift), and the others' records are read beside it
// (Net/SchoolRecords.swift). It reads what the app reads and as often: at once when a card comes on the screen,
// the closings about once a minute and the chances about every five while one stays there, and nothing at all once the
// last has left it, when what was read is let go too. The copies it keeps are in this part's own folder, which the app
// cannot see, nor this part the app's: no school a person saved is known here, only those the cards name.

import Foundation
import SnowlightCore

@MainActor
final class CardReads {
    private static var shared: CardReads?
    private static var last = 0

    private let live: LiveSchool
    private let records = SchoolRecords()
    /// The cards on the screen: whoever is to hear of each step and the school it is of, by a number of its own.
    private var cards: [Int: (school: HomeSchool, hear: () -> Void)] = [:]
    /// The live run's own school: the one the first card was of, for as long as it has a card on the screen.
    private var first: HomeSchool?
    private var wasOnline = true

    private init() {
        let site = SiteFetcher()
        live = LiveSchool(site: site)
        live.stepped = { [weak self] in
            self?.step()
        }
        live.had = { [weak self] school in
            self?.records.run.record(of: school)
        }
        records.changed = { [weak self] in
            self?.tell()
        }
        records.openCopy = { [weak self] school in
            self?.live.keptRecord(of: school) ?? Task<KeptBrought?, Never> { nil }
        }
        records.keepCopy = { [weak self] copy in
            self?.live.keep(copy)
        }
        records.eraseCopy = { [weak self] school in
            self?.live.erase(school)
        }
        records.start(site: site)
        records.front(true)
        live.front(true)
    }

    /// Starts to read for a card, or joins the reads there are; gives the number to stop by.
    static func start(_ school: HomeSchool, _ hear: @escaping () -> Void) -> Int {
        let reads: CardReads = shared ?? CardReads()
        shared = reads
        last += 1
        reads.cards[last] = (school: school, hear: hear)
        reads.choose()
        hear()
        return last
    }

    static func stop(_ number: Int) {
        guard let reads = shared, reads.cards.removeValue(forKey: number) != nil else {
            return
        }
        if reads.cards.isEmpty {
            shared = nil
            reads.end()
        } else {
            reads.choose()
        }
    }

    /// Says whose records are wanted, after a card has come or gone.
    private func choose() {
        let schools: Set<HomeSchool> = Set(cards.values.map { card in card.school })
        if first.map({ school in !schools.contains(school) }) ?? true {
            first = cards.min { one, other in one.key < other.key }?.value.school
            live.show(first)
        }
        let others: [HomeSchool] = schools.filter { school in school != first }
        records.want(others, saved: others)
    }

    private func end() {
        live.stepped = nil
        records.changed = nil
        records.want([], saved: [])
        records.front(false)
        live.front(false)
        live.show(nil)
    }

    private func step() {
        if live.online, !wasOnline {
            records.online()
        }
        wasOnline = live.online
        records.hear(closings: live.closings, predictions: live.predictions, home: live.record)
        tell()
    }

    private func tell() {
        for card in cards.values {
            card.hear()
        }
    }

    /// What a card says now, by what has been read.
    static func card(_ link: CardLink, memory: CardMemory?) -> LiveCard {
        let reads: CardReads? = shared
        let live: LiveSchool? = reads?.live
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
        let isFirst: Bool = reads?.first == link.school
        let own: SchoolRecord? = isFirst ? live?.record : nil
        let isMissing: Bool = isFirst ? live?.directory.lost == link.school : reads?.records.run.isMissing(link.school) ?? false
        return liveCard(link, record: own ?? reads?.records.run.record(of: link.school), isMissing: isMissing, memory: memory, input)
    }
}
