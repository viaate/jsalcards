// Whether this copy of the app has its part in Messages inside it (ios/Card). A free Apple account may not sign it,
// and then tools/phone.sh puts the app on the phone without: the button that texts a live update is not shown.
//
// tools/check-ios.mjs lets this file, and no other of the kit, name the app's own bundle for this, in the one form
// below (rule card.extension).

import Foundation

enum ThisApp {
    static let hasCard: Bool = {
        guard let parts = Bundle.main.builtInPlugInsURL else {
            return false
        }
        return (try? parts.appending(component: "SnowlightCard.appex").checkResourceIsReachable()) == true
    }()

    /// Whether this app was built to get alerts: only then does it have the part that Apple hands them to, and the leave to
    /// ask for them (project-alerts.yml). Without it there is no switch, and nothing is asked or sent.
    static let hasAlerts: Bool = {
        guard let parts = Bundle.main.builtInPlugInsURL else { return false }
        return (try? parts.appending(component: "SnowlightAlerts.appex").checkResourceIsReachable()) == true
    }()
}
