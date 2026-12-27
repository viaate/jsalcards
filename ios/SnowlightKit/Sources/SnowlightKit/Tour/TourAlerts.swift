// Alerts and the storm card on a launch of the picture tour. Debug builds only.
//
//     -tour.alerts <state>   the switch for alerts in Settings and on My School: off, asking, on, blocked, cannot or young. Without it there is no switch, as in an app built without alerts
//     -tour.storm <state>    a storm card of a made-up school, started by the app itself, which no other launch does: chance,
//                            low, closed, delayed, remote, early, open, none, stale or empty; or gone, which ends those there;
//                            or morning: a chance, which turns into closed eight seconds after the app left the front, ends eight later and goes half a minute after that
//     -tour.notice plain     an alert as the server sends it, as a notice of the phone's own
//
// Nothing here is asked of a server, and iOS is asked for nothing but leave to show that notice.

#if DEBUG

import ActivityKit
import Foundation
import SnowlightCore
import UIKit
import UserNotifications

@MainActor
enum TourAlerts {
    private nonisolated static func asked(_ key: String) -> String? {
        TourPlan.ofThisLaunch == nil ? nil : UserDefaults.standard.string(forKey: key)
    }

    static let stage: AlertsModel.Stage? = {
        switch asked("tour.alerts") {
        case "off":
            return .off
        case "asking":
            return .asking
        case "on":
            return .on
        case "blocked":
            return .blocked
        case "cannot":
            return .cannot
        case "young":
            return .young
        default:
            return nil
        }
    }()

    /// On, with the evening check too, so that every row is there.
    static let choices: AlertChoices = {
        var all = AlertChoices()
        all.evening = true
        return all
    }()

    /// Started once the app is in front, as iOS wants it.
    static func begin() {
        if let state = asked("tour.storm") {
            Task {
                try? await Task.sleep(for: .seconds(2))
                await storm(state)
            }
        }
        if asked("tour.notice") != nil {
            Task {
                try? await Task.sleep(for: .seconds(1))
                await notice()
            }
        }
    }

    // The storm card.

    private static func storm(_ state: String) async {
        for one in Activity<StormMorning>.activities {
            await one.end(nil, dismissalPolicy: .immediate)
        }
        guard state != "gone" else {
            return
        }
        let school = #"{"school":"130000000001","name":"Lincoln High","day":"2027-01-12","zone":"America/New_York"}"#
        guard let body = states[state == "morning" ? "chance" : state], let card = try? JSONDecoder().decode(StormMorning.self, from: Data(school.utf8)),
              let content = try? JSONDecoder().decode(StormMorning.ContentState.self, from: Data(body.utf8)) else {
            Tour.note("there is no storm card named " + state)
            return
        }
        // iOS starts one only for an app that is in front, which a slow start is not yet.
        for _ in 0..<10 {
            do {
                let shown = try Activity.request(attributes: card, content: ActivityContent(state: content, staleDate: state == "stale" ? Date(timeIntervalSinceNow: 8) : nil))
                Tour.note("started the storm card " + state)
                if state == "morning" {
                    await morning(shown)
                }
                return
            } catch {
                Tour.note("iOS started no storm card: " + String(describing: error))
                try? await Task.sleep(for: .seconds(1))
            }
        }
    }

    /// What the sender does to a card in one morning, with its own words: a change and the end.
    private static func morning(_ card: Activity<StormMorning>) async {
        for await _ in NotificationCenter.default.notifications(named: UIApplication.didEnterBackgroundNotification).map({ _ in true }) {
            break
        }
        // Without this iOS stops the app that left the front.
        let leave = UIApplication.shared.beginBackgroundTask()
        guard let body = states["closed"], let closed = try? JSONDecoder().decode(StormMorning.ContentState.self, from: Data(body.utf8)) else {
            return
        }
        try? await Task.sleep(for: .seconds(8))
        await card.update(ActivityContent(state: closed, staleDate: nil))
        Tour.note("changed the storm card")
        try? await Task.sleep(for: .seconds(8))
        // It stays for half a minute, however slow iOS draws the change, and then iOS takes it away itself.
        await card.end(ActivityContent(state: closed, staleDate: nil), dismissalPolicy: .after(Date(timeIntervalSinceNow: 30)))
        Tour.note("ended the storm card")
        UIApplication.shared.endBackgroundTask(leave)
    }

    private static func content(_ now: String, before: (evening: String, midnight: String) = ("64", "79"), near: Int = 3, call: String = "null", posted: String = "null", shift: String = "null", clock: String = "null") -> String {
        // What a school said is told after it was said.
        let at = posted == "null" ? "1799750820" : "1799751780"
        return #"{"v":1,"at":"# + at + #","evening":"# + before.evening + #","midnight":"# + before.midnight + #","now":"# + now + #","near":"# + String(near) + #","call":"# + call + #","posted":"# + posted
            + #","shift":"# + shift + #","clock":"# + clock + #","others":[]}"#
    }

    private static let states: [String: String] = [
        "chance": content("88"),
        "low": content("34", near: 1),
        "closed": content("88", call: #""closed""#, posted: "1799751720"),
        "delayed": content("88", call: #""delayed""#, posted: "1799751720", shift: "120", clock: "600"),
        "remote": content("88", call: #""remote""#, posted: "1799751720"),
        "early": content("88", call: #""early_dismissal""#, posted: "1799751720", clock: "750"),
        "open": content("41", call: #""open""#, posted: "1799751720"),
        "none": content("62", call: #""none""#),
        "stale": content("88"),
        "empty": content("null", before: ("null", "null"), near: 0),
    ]

    // The alert.

    private static func notice() async {
        let center = UNUserNotificationCenter.current()
        guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else {
            Tour.note("iOS shows no notice")
            return
        }
        let id = "130000000001"
        let name = "Lincoln High"
        let content = UNMutableNotificationContent()
        content.title = name
        content.body = "2-hour delay today. Buses run snow routes. No breakfast."
        content.userInfo = ["v": 1, "school": id, "name": name, "day": "2027-01-12", "zone": "America/New_York", "kind": "status", "status": "delayed"]
        let read = NoticeSchool.of(content)
        Tour.note("the notice's school was " + (read == nil ? "not read" : "read"))
        do {
            try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: 10, repeats: false)))
            Tour.note("the notice comes in ten seconds")
        } catch {
            Tour.note("iOS took no notice: " + String(describing: error))
        }
    }
}

#endif
