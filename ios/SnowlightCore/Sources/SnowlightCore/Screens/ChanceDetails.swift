// The chance's details, as values (R36, lane CHANCE): what approved draft 3's chance page and
// its Why page (design/app/premium/d3t/myschool-chance-light.html, why-chance-light.html) show
// beside the big number, wherever the site itself gives the fact today. A chance beside a posted
// status has them too: its Why page is the same one, and its card draws a shorter night. A part the site has no
// fact for is nil or left out, never filled in, so a calm day's page holds one row and its why.
//
// Every word comes from Words/ChanceDetailLines.swift, which makes this model; this file holds
// no text in quotes and makes no ShownText. Amounts drawn as lengths (the night's bars) are
// numbers from 0 to 1.

/// The details of a chance (`MySchoolModel.Chance.details`).
public struct ChanceDetails: Equatable, Sendable {
    /// "High chance", from 50%; drawn in capitals with the chance's pie. Nil under it.
    public let badge: ShownText?
    /// How cold it feels at the bus stop, where the chance's own sum states it.
    public let cold: Cold?
    /// The temperature forecast for 7 AM of the day, in the cold's place: nil where that is said, so that a page never has
    /// two temperatures, and where the app does not have it.
    public let busHour: BusHour?
    /// "Snow forecast in" and how long, where the night's chart shows and its snow is ahead.
    public let countdown: Countdown?
    /// "Up from 41% at 5 PM": what the chance was at the run before (`chanceFormat.moved`).
    public let moved: ShownText?
    /// The night hour by hour, while the site shows its chart.
    public let night: Night?
    /// The rows under the chart, top to bottom.
    public let rows: [Row]
    /// The Why page; nil where the site gives no why.
    public let why: Why?
    /// The next instant these details change on their own, for the same file: the next whole
    /// minute and the moment the night's chart stops showing while it shows; the school's
    /// midnight, where the run before is said; and where the why's sentences drop the day they
    /// name, or say what was ahead as past.
    let nextChange: Int64?

    /// How cold it feels, "12°", and what it is, "Wind chill at the bus stop".
    public struct Cold: Equatable, Sendable {
        public let value: ShownText
        public let title: ShownText
        /// "12 degrees", read by VoiceOver in place of the value.
        public let spoken: ShownText
    }

    /// "19°" and "Bus hour, 7 AM".
    public struct BusHour: Equatable, Sendable {
        public let value: ShownText
        public let title: ShownText
        /// "19 degrees", read by VoiceOver in place of the value.
        public let spoken: ShownText
        /// The day has an inch of snow or more in its forecast: the sign is then the snow cloud.
        public let snows: Bool
    }

    /// "Snow forecast in ", its space with it, and "4h 46m": one line in two weights.
    public struct Countdown: Equatable, Sendable {
        public let lead: ShownText
        public let time: ShownText
    }

    /// The night's chart: from now, at 0, to 7 AM on the day, at 1.
    public struct Night: Equatable, Sendable {
        /// "8:14 PM", at the chart's start.
        public let now: ShownText
        /// "1 AM", where the snow starts, and its place; nil where it has started.
        public let snow: Mark?
        /// "7 AM", at its end.
        public let end: ShownText
        /// An hour of new snow a bar: how much the site's chart grows in that hour.
        public let bars: [Bar]
        /// The chart in a sentence, for VoiceOver (`chanceFormat.nightSummary`).
        public let spoken: ShownText
    }

    /// The night in the card of a chance beside a posted status (`MySchoolModel.ChanceCard`): from two
    /// hours before the snow starts, or from now where that is later, at 0, to 7 AM on the day, at 1.
    public struct CardNight: Equatable, Sendable {
        /// "9 PM", where the snow starts; nil where it has started.
        public let snow: Mark?
        /// "2 AM", halfway from there, or from now, to the end; nil with fewer than four hours to go.
        /// It is drawn where it touches neither of the other two.
        public let middle: Mark?
        /// "7 AM", at the end.
        public let end: ShownText
        /// An hour of new snow a bar, as `Night.bars`: its height is against the whole night's tallest.
        public let bars: [Bar]
        /// The night in a sentence, for VoiceOver (`chanceFormat.nightSummary`).
        public let spoken: ShownText
    }

    /// A time on the chart and its place, 0 to 1.
    public struct Mark: Equatable, Sendable {
        public let label: ShownText
        public let place: Double
    }

    /// One hour's bar: its sides' places, 0 to 1, and its height against the night's tallest.
    public struct Bar: Equatable, Sendable {
        public let from: Double
        public let to: Double
        public let height: Double
    }

    /// One row under the chart.
    public struct Row: Equatable, Sendable {
        public let icon: Icon
        public let title: ShownText
        public let line: ShownText?
        public let value: ShownText?
    }

    /// The drawing before a row's words, and the row's color with it.
    public enum Icon: Equatable, Hashable, Sendable, CaseIterable {
        case snow
        case ice
        case alert
        /// A day with no winter alert, and what else the site starts a chance from.
        case calm
        case saidOpen
    }

    /// The Why page.
    public struct Why: Equatable, Sendable {
        /// "Why 64%", the link on My School (`plain.why`).
        public let link: ShownText
        /// "Why 64%?", the page's title.
        public let title: ShownText
        /// The school's name at the page's top; nil where the record has none.
        public let school: ShownText?
        /// "Wednesday", under it.
        public let day: ShownText
        /// "Back", read by VoiceOver for the button that closes the page.
        public let back: ShownText
        /// The active alert, in a card over the page; nil on a day with none, or whose alert is over.
        public let alert: Alert?
        /// The first sentence of the one plain reason (`PlainWhyView.headline`), or nil where none is true to say.
        public let sentence: ShownText?
        /// The sentences after it, which a tap on it opens; nil where it is all of the reason.
        public let rest: ShownText?
        /// What comes, first to last: now, the snow, the cold, the day's own call.
        public let moments: [Moment]
        /// The start, then each part that moved the chance: they add up to it.
        public let parts: [Part]
        /// "All together", "64%"; its sentences are of the parts that did not move it.
        public let total: Part
    }

    /// The day's alert.
    public struct Alert: Equatable, Sendable {
        /// "Winter storm warning".
        public let title: ShownText
        /// "National Weather Service".
        public let line: ShownText
        /// "Counts toward Wednesday’s 64%".
        public let counts: ShownText
    }

    /// A row of the page's timeline.
    public struct Moment: Equatable, Sendable {
        public let kind: MomentKind
        public let title: ShownText
        public let line: ShownText?
        public let value: ShownText?
        /// What a tap on the row opens: what the bus hour is, and nil on every other row.
        public let more: ShownText?
    }

    public enum MomentKind: Equatable, Hashable, Sendable, CaseIterable {
        case present
        case ahead
        /// The day's own call, not posted yet.
        case call
    }

    /// A part of the sum: "About 5.6 inches of snow by 1 PM", its sentence, "+12". Its title and its value alone stand on the
    /// page; a tap on the row opens its sentence and its pieces.
    public struct Part: Equatable, Sendable {
        public let title: ShownText
        public let line: ShownText?
        public let value: ShownText
        /// What a joined part adds together, each with its amount; empty for any other.
        public let pieces: [Piece]
        /// It took the chance down.
        public let lowers: Bool
    }

    /// "Snow", "+12".
    public struct Piece: Equatable, Sendable {
        public let title: ShownText
        public let value: ShownText
    }
}
