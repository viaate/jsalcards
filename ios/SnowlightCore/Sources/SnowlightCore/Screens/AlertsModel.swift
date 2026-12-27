// The switch for alerts and what it asks for: Settings' section and the offer on My School (SnowlightKit's Alerts/). It says at
// all times what is so, and nothing in iOS is asked before a person tapped the button over the line that says what is kept.
// No screen has more than one short line of it: the rest is behind a "?".

import Foundation

public struct AlertsModel: Equatable, Sendable {
    /// Where the switch stands.
    public enum Stage: Equatable, Sendable {
        case off
        /// A question of iOS's is up, or an answer is waited for.
        case asking
        case on
        /// iOS shows none of the app's alerts, by the person's own word.
        case blocked
        /// They could not be turned on.
        case cannot
        /// Somebody under 13: nobody is asked again.
        case young

        /// `isAllowed` is iOS's own answer, nil where nobody was asked yet.
        public init(_ book: PhoneBook, isAsking: Bool, isAllowed: Bool?, asked: Bool, age: AgeAnswer) {
            if isAsking || book.isNew {
                self = .asking
            } else if age == .young {
                self = .young
            } else if isAllowed == false, book.isOn || asked {
                self = .blocked
            } else if book.isOn {
                self = .on
            } else {
                self = book.hasFailed && asked ? .cannot : .off
            }
        }
    }

    /// One time to pick.
    public struct Time: Equatable, Sendable {
        public let minute: Int
        public let text: ShownText
    }

    /// One chance to pick.
    public struct Step: Equatable, Sendable {
        public let step: AlertChoices.Step
        public let text: ShownText
    }

    /// The choices, while alerts are on.
    public struct Rows: Equatable, Sendable {
        public let posted: ShownText
        public let chance: ShownText
        public let reach: ShownText
        public let reachSpoken: ShownText
        public let steps: [Step]
        public let evening: ShownText
        public let sendAt: ShownText
        public let evenings: [Time]
        public let quiet: ShownText
        public let quietFrom: ShownText
        public let quietFromSpoken: ShownText
        public let quietTo: ShownText
        public let quietToSpoken: ShownText
        public let hours: [Time]
        public let storm: ShownText
        public let stormNote: ShownText
        public let turnOff: ShownText
    }

    public let stage: Stage
    public let title: ShownText
    /// "Turn on alerts"; nil where there is nothing to turn on.
    public let turnOn: ShownText?
    /// What is so: that they cannot be turned on, are for older people, are off in iPhone Settings, or are not saved yet.
    public let line: ShownText?
    /// "Open Settings", under that they are off there.
    public let openSettings: ShownText?
    /// What the server keeps, in one line under the button; nil where `line` stands, so that there is never more than one.
    public let note: ShownText?
    /// What is longer than a line, behind the "?", a paragraph each; none where there is nothing more to say.
    public let more: [ShownText]
    /// The "?" itself, for VoiceOver.
    public let moreName: ShownText
    public let rows: Rows?
    /// "Not now", on My School alone, or "Done" to somebody alerts are not for, who has nothing to put off.
    public let notNow: ShownText

    public init(_ stage: Stage, book: PhoneBook) {
        self.stage = stage
        title = AppWords.alertsTitle
        notNow = stage == .young ? AppWords.friendsDone : AppWords.notNow
        let offers = stage == .off || stage == .asking || stage == .cannot
        turnOn = offers ? AppWords.alertsTurnOn : nil
        openSettings = stage == .blocked ? AppWords.openSettings : nil
        switch stage {
        case .off:
            line = book.owes ? AppWords.alertsNotGone : nil
        case .asking:
            line = nil
        case .on:
            line = book.hasFailed ? AppWords.alertsNotSaved : nil
        case .blocked:
            line = AppWords.alertsBlocked
        case .cannot:
            line = AppWords.alertsCant
        case .young:
            line = AppWords.alertsYoung
        }
        note = offers && line == nil ? AppWords.alertsNote : nil
        rows = stage == .on || (stage == .blocked && book.isOn) ? AlertsModel.all : nil
        moreName = AppWords.alertsMore
        if rows != nil {
            more = [AppWords.alertsQuietHolds, AppWords.alertsStormMore, AppWords.alertsKept]
        } else if stage == .off, book.owes {
            more = [AppWords.alertsNotGoneMore]
        } else {
            more = offers ? [AppWords.alertsKept] : []
        }
    }

    private static let all = Rows(
        posted: AppWords.alertsPosted, chance: AppWords.alertsChance, reach: AppWords.alertsReach, reachSpoken: AppWords.alertsReachSpoken,
        steps: AlertChoices.Step.allCases.map { Step(step: $0, text: StormLines.value($0.rawValue) ?? AppWords.percent) },
        evening: AppWords.alertsEvening, sendAt: AppWords.alertsSendAt, evenings: times(AlertChoices.evenings), quiet: AppWords.alertsQuiet,
        quietFrom: AppWords.alertsQuietFrom, quietFromSpoken: AppWords.alertsQuietFromSpoken, quietTo: AppWords.alertsQuietTo,
        quietToSpoken: AppWords.alertsQuietToSpoken, hours: times(AlertChoices.hours),
        storm: AppWords.alertsStorm, stormNote: AppWords.alertsStormNote, turnOff: AppWords.alertsTurnOff
    )

    private static func times(_ minutes: [Int]) -> [Time] {
        return minutes.compactMap { minute in
            (try? SiteFormat.clock(Double(minute))).map { Time(minute: minute, text: $0) }
        }
    }

    /// What stands in place of an alert's words on a Lock Screen that hides them.
    public static var hidden: ShownText {
        return AppWords.alertsHidden
    }
}
