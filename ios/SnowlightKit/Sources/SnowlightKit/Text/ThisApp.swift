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
}
