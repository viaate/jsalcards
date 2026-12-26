// The storm cards on this phone. The server's sender starts, changes and ends one through Apple; the app never does. What is done
// here is what only the phone can do:
//
//   - tell the server Apple's address to start one (`start`), while the person has them on and iOS allows them;
//   - end the older of two for one school and one day, which the sender starts once in a while;
//   - end all of them where alerts or "Storm mornings" is off.
//
// tools/check-ios.mjs lets this file, and no other of the kit, name a Live Activity (rule alerts.storm).

import ActivityKit
import Foundation
import SnowlightCore

@MainActor
enum StormCards {
    private static var isOn = false
    private static var watching: [Task<Void, Never>] = []

    /// Apple's address to start one here; nil for none yet, and where iOS shows none.
    static var start: Data? {
        ActivityAuthorizationInfo().areActivitiesEnabled ? Activity<StormMorning>.pushToStartToken : nil
    }

    /// Whether they are on: what is there and should not be goes at once.
    static func set(isOn next: Bool) {
        isOn = next
        tidy()
    }

    /// Hears of a new address and of each card that starts, for as long as the app runs.
    static func watch(_ changed: @escaping @MainActor () -> Void) {
        guard watching.isEmpty else {
            return
        }
        watching = [
            Task {
                for await _ in Activity<StormMorning>.pushToStartTokenUpdates {
                    changed()
                }
            },
            Task {
                for await _ in Activity<StormMorning>.activityUpdates {
                    tidy()
                }
            },
        ]
    }

    private static func tidy() {
        let there: [Activity<StormMorning>] = Activity<StormMorning>.activities
        let shown: [StormMorning.Shown] = there.map { one in
            StormMorning.Shown(one.attributes, one.content.state, isThere: one.activityState == ActivityState.active || one.activityState == ActivityState.stale)
        }
        for at in StormMorning.extra(shown, isOn: isOn) {
            let one = there[at]
            Task {
                await one.end(nil, dismissalPolicy: ActivityUIDismissalPolicy.immediate)
            }
        }
    }
}
