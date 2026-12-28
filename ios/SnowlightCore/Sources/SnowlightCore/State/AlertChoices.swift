// What a person wants to be told, as Settings lists it (Screens/AlertsModel.swift) and as the server keeps it with the phone
// (api/src/notify.ts has the same settings and the same first values). Kept in the app's settings store. Times are minutes after
// midnight on each school's own clock.

import Foundation

public struct AlertChoices: Equatable, Sendable, Codable {
    /// The chance from which on a chance is told.
    public enum Step: Int, CaseIterable, Codable, Sendable {
        case thirty = 30
        case fifty = 50
        case seventy = 70
    }

    /// Closings and delays.
    public var posted: Bool = true
    /// Chance alerts, from `step` on.
    public var chance: Bool = true
    public var step: Step = .fifty
    /// The evening check, and when it is sent.
    public var evening: Bool = false
    public private(set) var eveningAt: Int = 20 * 60
    /// No chance alert comes between these two.
    public private(set) var quietFrom: Int = 22 * 60
    public private(set) var quietTo: Int = 5 * 60
    /// The storm card on the Lock Screen.
    public var storm: Bool = true

    public init() {}

    /// The times the evening check can have: from 5 PM to 9:30 PM, each half hour. The server takes no other.
    public static let evenings: [Int] = Array(stride(from: 17 * 60, through: 21 * 60 + 30, by: 30))
    /// The times quiet hours can begin and end at: each whole hour.
    public static let hours: [Int] = Array(stride(from: 0, to: 24 * 60, by: 60))

    /// Each of these takes one of the times above, and passes over any other.
    public mutating func setEvening(_ minute: Int) {
        if AlertChoices.evenings.contains(minute) {
            eveningAt = minute
        }
    }

    public mutating func setQuiet(from minute: Int) {
        if AlertChoices.hours.contains(minute) {
            quietFrom = minute
        }
    }

    public mutating func setQuiet(to minute: Int) {
        if AlertChoices.hours.contains(minute) {
            quietTo = minute
        }
    }

    /// The key of the settings store they are kept under.
    static let storeKey = "alerts.choices"

    /// Those kept in a settings store; the first values where nothing is, or nothing this build knows.
    public static func kept(in store: UserDefaults) -> AlertChoices {
        guard let data = store.data(forKey: storeKey), let found = try? JSONDecoder().decode(AlertChoices.self, from: data),
              evenings.contains(found.eveningAt), hours.contains(found.quietFrom), hours.contains(found.quietTo) else {
            return AlertChoices()
        }
        return found
    }

    public func keep(in store: UserDefaults) {
        store.set(try? JSONEncoder().encode(self), forKey: AlertChoices.storeKey)
    }
}
