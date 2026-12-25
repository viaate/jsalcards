// One live card on the screen: what it says now, from the files read for all the cards (CardReads.swift), and what it
// last said on this phone, kept in this part's own settings store so that a chat opened again begins there and not
// with nothing. A card whose day is over starts no read.

import Combine
import Foundation
import SnowlightCore

@MainActor
final class CardStore: ObservableObject {
    @Published private(set) var card: LiveCard

    private let link: CardLink?
    private var memory: CardMemory?
    private var number: Int?
    /// The sleep until the card changes by the clock alone.
    private var sleeping: Task<Void, Never>?

    /// `address` is the message's; one this copy of the app cannot read has a line that says so.
    init(address: URL?) {
        link = address.flatMap { CardLink(message: $0) }
        if let link {
            memory = CardMemory.kept(of: link, in: UserDefaults.standard)
            card = CardReads.card(link, memory: memory)
        } else {
            card = LiveCard.unreadable
        }
    }

    /// The card is on the screen.
    func start() {
        // The phone's clock may have been wrong when the day was called over.
        if link != nil, number == nil, card.isOver {
            look()
        }
        guard let link, number == nil, !card.isOver else {
            return
        }
        number = CardReads.start(link.school) { [weak self] in
            self?.look()
        }
    }

    /// The card has left it.
    func stop() {
        sleeping?.cancel()
        sleeping = nil
        if let held = number {
            CardReads.stop(held)
        }
        number = nil
    }

    private func look() {
        guard let link else {
            return
        }
        let next: LiveCard = CardReads.card(link, memory: memory)
        if let said = next.memory, said != memory {
            memory = said
            said.keep(of: link, in: UserDefaults.standard)
        }
        if card != next {
            card = next
        }
        if next.isOver {
            stop()
            return
        }
        sleeping?.cancel()
        sleeping = nil
        if let turn = next.nextChange {
            sleeping = Task { [weak self] in
                do {
                    try await Task.sleep(for: .milliseconds(max(turn - DeviceClock.wall(), 0) + 250))
                } catch {
                    return
                }
                self?.look()
            }
        }
    }
}
