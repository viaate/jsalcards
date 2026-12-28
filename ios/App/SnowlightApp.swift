// The app's entry point. Everything it shows lives in SnowlightKit.

import SnowlightKit
import SwiftUI

@main
struct SnowlightApp: App {
    @UIApplicationDelegateAdaptor(SnowlightPhone.self) private var phone

    var body: some Scene {
        WindowGroup {
            RootView()
        }
    }
}
