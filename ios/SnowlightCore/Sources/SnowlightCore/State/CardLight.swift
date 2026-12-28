// How a live update's snowflake moves (Screens/LiveCard.swift), as values: from what the card last showed to what it says
// now, slowly, and only for a change it has shown both ends of.
//
//   - A new chance: the light climbs or sinks from the last number to the new one, and the number turns into the new one
//     on the way.
//   - A posted closing: the light runs up to the tip, teal turns to white and the green sky to blue, and then the card
//     says Closed. The number is gone as soon as the light sets out, so no chance is ever said that nobody gave: only a
//     posted closing fills the snowflake, and 100% is said nowhere. A chance leaves its tip dark, however high it is.
//   - A closing taken back: the word goes, and the light falls back to the chance there is now.
//   - Any other change (a delayed start, a day that is over, the first thing known): one picture takes the other's
//     place, and no light moves.
//
// The first thing a view draws moves nowhere either, and with Reduce Motion on nothing ever does.
//
// A move is one time from 0 to 1 and what is drawn at each moment of it, so a view has nothing to work out and a test can
// look at every moment.

/// What is drawn of a card at one moment.
public struct CardFrame: Equatable, Sendable {
    /// The sky and the snowflake there were, whole, under the new ones; nil once those are whole.
    public let under: Night.Light?
    /// How much of the new ones is there, 0 to 1.
    public let shown: Double
    public let light: Night.Light
    /// How much of the snowflake is lit, from its foot up, 0 to 1.
    public let level: Double
    /// How far the light and the sky have turned to a closing's white and blue on the way there, 0 to 1; a card at rest has
    /// the closing's own light and 0.
    public let closing: Double
    /// How much of the words before and of the new ones is there.
    public let last: Double
    public let next: Double
    /// How far one number has turned into the other, where both are chances; nil where the words change as a whole.
    public let turned: Double?

    /// A card at rest.
    static func still(_ hill: CardHill) -> CardFrame {
        return CardFrame(under: nil, shown: 1, light: hill.light, level: hill.level, closing: 0, last: 0, next: 1, turned: nil)
    }
}

/// A move from one card to the next.
public struct CardMove: Equatable, Sendable {
    /// What was shown before; nil for the first thing drawn.
    public let last: CardHill?
    public let next: CardHill
    /// 0 for at once.
    public let seconds: Double
    private let kind: Kind
    /// The part of the time in which the light moves, where the words take the rest.
    private let run: Double

    private enum Kind: Equatable {
        case none
        case climb
        case close
        case reopen
        case turn
    }

    /// A card at rest.
    public init(still hill: CardHill) {
        self.init(from: nil, to: hill, isStill: true)
    }

    /// `isStill` is Reduce Motion.
    public init(from last: CardHill?, to next: CardHill, isStill: Bool) {
        self.last = last
        self.next = next
        guard let before = last, before != next, !isStill else {
            (kind, seconds, run) = (.none, 0, 1)
            return
        }
        if next.isClosing, before.canClose {
            let light = travel(1 - before.level)
            (kind, seconds, run) = (.close, light + turnSeconds, light / (light + turnSeconds))
        } else if before.isClosing, next.isChance {
            let light = travel(1 - next.level)
            (kind, seconds, run) = (.reopen, light + turnSeconds, light / (light + turnSeconds))
        } else if before.isChance, next.isChance {
            (kind, seconds, run) = (.climb, travel(next.level - before.level), 1)
        } else {
            (kind, seconds, run) = (.turn, turnSeconds, 1)
        }
    }

    /// What is drawn when this part of the time is over.
    public func frame(at time: Double) -> CardFrame {
        guard let before = last, kind != .none, time < 1 else {
            return CardFrame.still(next)
        }
        let at = max(0, time)
        switch kind {
        case .none:
            return CardFrame.still(next)
        case .climb:
            let part = eased(at)
            return CardFrame(
                under: nil, shown: 1, light: next.light, level: between(before.level, next.level, part), closing: 0, last: 1, next: 1, turned: part
            )
        case .close:
            let light = min(1, at / run)
            // The sky follows the light: it begins to turn once the light is well on its way.
            return CardFrame(
                under: nil, shown: 1, light: before.light, level: between(before.level, 1, eased(light)), closing: eased(part(light, from: 0.3, to: 1)),
                last: 1 - part(at * seconds, from: 0, to: leaveSeconds), next: eased(part(at, from: run, to: 1)), turned: nil
            )
        case .reopen:
            let light = part(at, from: 1 - run, to: 1)
            return CardFrame(
                under: nil, shown: 1, light: next.light, level: between(1, next.level, eased(light)), closing: 1 - eased(part(light, from: 0, to: 0.7)),
                last: 1 - eased(min(1, at / (1 - run))), next: eased(part(light, from: 0, to: 0.25)), turned: nil
            )
        case .turn:
            let there = eased(at)
            // The old words are gone before the new ones come, so no two lie over each other.
            return CardFrame(
                under: before.light == next.light && before.level == next.level ? nil : before.light, shown: before.light == next.light && before.level == next.level ? 1 : there,
                light: next.light, level: next.level, closing: 0, last: 1 - part(there, from: 0, to: 0.5), next: part(there, from: 0.5, to: 1), turned: nil
            )
        }
    }
}

/// How long one picture takes to give way to another.
private let turnSeconds: Double = 0.4
/// How long a number takes to go when the light sets out for a closing.
private let leaveSeconds: Double = 0.2

/// How long the light takes for a part of the whole: slow enough to be seen on its way.
private func travel(_ part: Double) -> Double {
    return 1.2 + 2.4 * abs(part)
}

/// Slow at both ends, with no bounce.
private func eased(_ part: Double) -> Double {
    return part * part * (3 - 2 * part)
}

private func part(_ at: Double, from start: Double, to end: Double) -> Double {
    return end > start ? min(1, max(0, (at - start) / (end - start))) : 1
}

private func between(_ one: Double, _ other: Double, _ part: Double) -> Double {
    return one + (other - one) * part
}

/// The most of a gauge a chance is drawn as: the snowflake keeps its tip dark, and the ring of the Lock Screen's widget
/// (Screens/Glance.swift) a gap.
let mostOfAChance: Double = 0.95
