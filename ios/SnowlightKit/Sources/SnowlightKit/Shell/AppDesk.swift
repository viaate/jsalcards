// What the parts of the app that stand on several pages need of it: the schools picked on this phone, the game, and the
// way to a school's page. The root view hands it down (Shell/RootView.swift), so that such a part (Alerts/, Friends/,
// Picture/) is put on a page without the page being told of it.

import SnowlightCore
import SwiftUI

struct AppDesk {
    let schools: SchoolStore
    let callIt: CallItStore
    /// The record of any school, read now where it is not had; nil where it did not come.
    let record: @MainActor (HomeSchool) async -> SchoolRecord?
    /// Opens a school's page, or My School for the home school.
    let open: (HomeSchool) -> Void
}

private struct AppDeskKey: EnvironmentKey {
    static var defaultValue: AppDesk? { nil }
}

extension EnvironmentValues {
    /// Nil in a drawing of a page by itself.
    var appDesk: AppDesk? {
        get { self[AppDeskKey.self] }
        set { self[AppDeskKey.self] = newValue }
    }
}
