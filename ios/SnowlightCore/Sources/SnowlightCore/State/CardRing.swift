// How a live update's ring moves (Screens/LiveCard.swift), as values: from what the card last showed to what it says
// now, slowly, and only for a change it has shown both ends of.
//
//   - A new chance: the ring goes from the last number to the new one, on or back.
//   - A posted closing: the ring turns to the blue of a closing and fills to the whole, and then the card says
//     Closed. The number is gone as soon as the ring sets out, so no chance is ever said that nobody gave: only a
//     posted closing fills the ring, and 100% is said nowhere. A chance leaves a gap in it however high it is, one that
//     the two round ends of the line do not close.
//   - A closing taken back: the blue ring stands whole again, and falls back to the chance there is now.
//   - Any other word (a delayed start, nothing on file, a day that is over): one takes the other's place, and the
//     ring moves nowhere.
//
// The first thing a view draws moves nowhere either, and with Reduce Motion on nothing ever does.

/// One step of it: what is drawn, and how long it takes to get there from the step before.
public struct CardStep: Equatable, Sendable {
    /// How much of the ring is filled, 0 to 1; nil for no ring.
    public let ring: Double?
    /// Whether it is a posted closing that fills it, so it is in that blue.
    public let isClosing: Bool
    /// Whether the card's words are drawn: not while a ring fills to a closing or comes back from one.
    public let saysIt: Bool
    /// 0 for at once.
    public let seconds: Double
}

/// The steps from what a card said to what it says. `last` is nil for the first thing drawn; `isStill` is Reduce Motion.
public func cardSteps(from last: LiveCard.Says?, to next: LiveCard.Says, isStill: Bool) -> [CardStep] {
    let end = CardStep(ring: ring(of: next), isClosing: false, saysIt: true, seconds: 0)
    guard let before = last, before != next, !isStill else {
        return [end]
    }
    let from = ring(of: before)
    let to = ring(of: next)
    if let start = from, to == nil, isClosed(next) {
        return [
            CardStep(ring: 1, isClosing: true, saysIt: false, seconds: travel(1 - start)),
            CardStep(ring: nil, isClosing: false, saysIt: true, seconds: turnSeconds),
        ]
    }
    if let stop = to, isClosed(before) {
        return [
            CardStep(ring: 1, isClosing: true, saysIt: false, seconds: turnSeconds),
            CardStep(ring: stop, isClosing: false, saysIt: true, seconds: travel(1 - stop)),
        ]
    }
    if let start = from, let stop = to {
        return [CardStep(ring: stop, isClosing: false, saysIt: true, seconds: travel(stop - start))]
    }
    return [CardStep(ring: to, isClosing: false, saysIt: true, seconds: turnSeconds)]
}

/// How long one face takes to give way to another.
private let turnSeconds: Double = 0.4

/// How long the ring takes for a part of the whole: slow enough to be seen on its way.
private func travel(_ part: Double) -> Double {
    return 1.2 + 2.4 * abs(part)
}

/// The most of the ring a chance is drawn as. The line's two round ends reach past it by about 0.03 of the whole together
/// (Text/LiveCardView.swift: a line of 10 points round a middle of 112).
let mostOfAChance: Double = 0.95

private func ring(of says: LiveCard.Says) -> Double? {
    if case .chance(let chance) = says {
        return min(chance.fraction, mostOfAChance)
    }
    return nil
}

private func isClosed(_ says: LiveCard.Says) -> Bool {
    if case .posted(let posted) = says {
        return posted.status == .closed
    }
    return false
}
