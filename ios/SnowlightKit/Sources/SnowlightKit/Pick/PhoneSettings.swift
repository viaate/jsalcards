// The app's own page in iOS Settings, where a person may let it know where the phone is after all
// (lead R37). iOS gives its address as the one text below, and opens it; the app says nothing to it.
//
// tools/check-ios.mjs lets this file, and no other of the kit or the app, name UIApplication and
// make a URL of a text, in the one line below (rule view.settings).

import Foundation
import UIKit

enum PhoneSettings {
    /// The page's address; nil where iOS has none.
    @MainActor static var page: URL? {
        URL(string: UIApplication.openSettingsURLString)
    }
}
