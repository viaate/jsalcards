// What the storm card says at one moment (State/StormMorning.swift): on the Lock Screen, beside the camera in the Dynamic
// Island, on a watch and in a car. ios/Widget/StormCard.swift draws it on the snow hill the app's widget and the live card in
// Messages have, by the same rules: a chance fills the snowflake but never whole, a posted closing makes it whole, every other
// posted status is its outline in its own color, and what nobody has said again for 90 minutes has lost its light.
//
// Its times are the school's own clock's. That districts nearby are posting closings is said for what it is, and only from two
// on; it is never told as a reason for the number.
//
// A screen model arranges words; it cannot type one. This file holds no text in quotes.

import Foundation

public struct StormFace: Equatable, Sendable {
    /// One of the four stops of the night.
    public struct Stop: Equatable, Sendable {
        public let name: ShownText
        /// The chance then, or what the school said; nil where nothing is known of it.
        public let value: ShownText?
        /// Whether the night has come this far.
        public let isPast: Bool
        /// Whether this is what the card tells.
        public let isNow: Bool
    }

    public let light: Night.Light
    /// How much of the snowflake is lit.
    public let level: Double
    public let name: ShownText
    /// "Storm morning · 5:47 AM", or "No update since 5:47 AM".
    public let line: ShownText
    /// "88" with its "%", and "no school" beside it; or the call, "Closed today".
    public let number: ShownText?
    public let percent: ShownText
    public let meaning: ShownText
    public let word: ShownText?
    /// Beside the number, or under the call.
    public let note: ShownText?
    /// The call in one word, for the Dynamic Island: "Closed"; nil where none is.
    public let short: ShownText?
    public let stops: [Stop]
    public let spoken: ShownText

    /// `isStale` where what the card says is too old to stand as new: iOS says so, by the sender's own word.
    public init(_ card: StormMorning, _ state: StormMorning.ContentState, isStale: Bool) {
        let own = state.others.first { $0.s == card.school }
        let call = own == nil ? state.call : own?.call
        let posted = own == nil ? state.posted : own?.posted
        let row = StormFace.row(call, shift: own == nil ? state.shift : own?.shift, clock: own == nil ? state.clock : own?.clock)
        let chance = state.now.flatMap { StormLines.percent($0) }
        let time = StormLines.time(state.at, zone: card.zone)

        name = StormLines.name(card.name)
        line = isStale ? StormLines.old(since: time) : StormLines.morning(at: time)
        percent = AppWords.percent
        meaning = StormLines.meaning
        var told = StormLines.called(row, call: call, posted: posted, zone: card.zone)
        if told == nil, chance == nil {
            told = (word: AppWords.noData, short: nil, note: nil)
        }
        word = told?.word
        short = told?.short
        number = told == nil ? chance : nil
        if told == nil {
            note = (state.near ?? 0) >= 2 && !isStale ? StormLines.nearby : nil
        } else {
            note = told?.note
        }

        if let found = row {
            light = .posted(statusKey(found.status), isNew: !isStale)
            level = found.status == .closed ? 1 : 0
        } else if told != nil {
            light = isStale || call == nil ? .out : .plain
            level = 0
        } else {
            let part = Double(state.now ?? 0) / 100
            light = isStale ? .out : .chance(part)
            level = min(part, mostOfAChance)
        }

        let isCalled = told != nil && call != nil
        stops = [
            Stop(name: StormLines.evening, value: StormLines.value(state.evening), isPast: true, isNow: false),
            Stop(name: StormLines.midnight, value: StormLines.value(state.midnight), isPast: true, isNow: false),
            Stop(name: StormLines.now, value: StormLines.value(state.now), isPast: true, isNow: !isCalled),
            Stop(name: StormLines.call, value: told?.short, isPast: isCalled, isNow: isCalled),
        ]
        spoken = StormLines.spoken(
            name: name, line: line, said: told?.word ?? chance.map { StormLines.chance($0) }, note: note
        )
    }

    /// The call as a row of the closings file has it; nil for one that is no status, and for none.
    private static func row(_ call: String?, shift: Int?, clock: Int?) -> StatusRow? {
        guard let status = StormLines.status(call) else {
            return nil
        }
        let minute = clock.flatMap { $0 >= 0 && $0 < 24 * 60 ? $0 : nil }
        let later = shift.flatMap { $0 > 0 && $0 < 24 * 60 ? $0 : nil }
        return StatusRow(status: status, reason: nil, announcedAt: nil, shiftMinutes: later, clockMinute: minute, manual: false, details: [])
    }
}
